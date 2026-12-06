import { getResolvedIntegration } from '@/lib/integrations/credentials';
import { sanitizeExternalResearchText } from '@/lib/security/sanitize';
import { execute } from '@/lib/db';
import type { CompetitorVideoItem, ResearchSourceItem } from '@/types/wf13';

export interface SearchQuerySpec {
  kind: 'primary' | 'videos' | 'questions' | 'recent' | 'evergreen';
  query: string;
  freshness: '' | 'pm' | 'py';
  country_code: string;
  search_lang: string;
}

const COUNTRY_MAP: Record<string, string> = {
  india: 'IN',
  'united states': 'US',
  usa: 'US',
  'united kingdom': 'GB',
  uk: 'GB',
  canada: 'CA',
  australia: 'AU',
  germany: 'DE',
  france: 'FR',
  spain: 'ES',
  italy: 'IT',
  japan: 'JP',
  brazil: 'BR',
};

const LANG_MAP: Record<string, string> = {
  english: 'en',
  hindi: 'hi',
  spanish: 'es',
  french: 'fr',
  german: 'de',
  malayalam: 'ml',
  tamil: 'ta',
  telugu: 'te',
  italian: 'it',
  portuguese: 'pt-br',
};

export function buildWF13SearchQueries(params: {
  primaryKeyword: string;
  targetCountry: string;
  language: string;
}): SearchQuerySpec[] {
  const cc = COUNTRY_MAP[String(params.targetCountry || '').toLowerCase()] || 'ALL';
  const lc = LANG_MAP[String(params.language || '').toLowerCase()] || 'en';
  const k = params.primaryKeyword.trim();

  return [
    { kind: 'primary', query: k.slice(0, 380), freshness: '', country_code: cc, search_lang: lc },
    { kind: 'videos', query: `site:youtube.com ${k}`.slice(0, 380), freshness: '', country_code: cc, search_lang: lc },
    { kind: 'questions', query: `what is ${k} questions people ask`.slice(0, 380), freshness: '', country_code: cc, search_lang: lc },
    { kind: 'recent', query: `${k} latest developments`.slice(0, 380), freshness: 'pm', country_code: cc, search_lang: lc },
    { kind: 'evergreen', query: `${k} explained guide`.slice(0, 380), freshness: 'py', country_code: cc, search_lang: lc },
  ];
}

function isYoutubeUrl(u: string): boolean {
  const host = u.slice(8).split('/')[0].toLowerCase();
  return (
    host === 'www.youtube.com' ||
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'youtu.be'
  );
}

function extractYoutubeVideoId(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.hostname === 'youtu.be') {
      return parsed.pathname.slice(1) || null;
    }
    return parsed.searchParams.get('v');
  } catch {
    return null;
  }
}

export interface CompiledResearchResult {
  observed_at: string;
  queries: SearchQuerySpec[];
  sources: ResearchSourceItem[];
  youtube_competitors: CompetitorVideoItem[];
  paa_questions: string[];
  injection_flags: number;
  data_policy: string;
}

export async function executeBraveResearch(params: {
  userId: string;
  projectId?: string;
  primaryKeyword: string;
  targetCountry: string;
  language: string;
}): Promise<CompiledResearchResult> {
  const braveConn = await getResolvedIntegration(params.userId, 'BRAVE_SEARCH');
  if (braveConn.status !== 'CONNECTED' || !braveConn.secrets.api_key) {
    throw new Error(
      'BRAVE_SEARCH_NOT_CONNECTED: Brave Search API key is not configured. Connect Brave Search in Integrations to run live topic research.'
    );
  }

  const queries = buildWF13SearchQueries({
    primaryKeyword: params.primaryKeyword,
    targetCountry: params.targetCountry,
    language: params.language,
  });

  const apiKey = braveConn.secrets.api_key;
  const rawResponses: Array<{ kind: string; payload: Record<string, unknown> }> = [];

  for (const q of queries) {
    const url = new URL('https://api.search.brave.com/res/v1/web/search');
    url.searchParams.set('q', q.query);
    url.searchParams.set('count', '10');
    if (q.country_code && q.country_code !== 'ALL') {
      url.searchParams.set('country', q.country_code);
    }
    url.searchParams.set('search_lang', q.search_lang);
    if (q.freshness) url.searchParams.set('freshness', q.freshness);
    url.searchParams.set('result_filter', 'web,videos,faq');
    url.searchParams.set('text_decorations', 'false');

    let payload: Record<string, unknown> = {};
    for (let attempt = 1; attempt <= 3; attempt++) {
      const res = await fetch(url.toString(), {
        headers: {
          Accept: 'application/json',
          'X-Subscription-Token': apiKey,
        },
      });
      if (res.ok) {
        payload = (await res.json()) as Record<string, unknown>;
        break;
      }
      if (attempt < 3) {
        await new Promise((r) => setTimeout(r, 1200 * attempt));
      }
    }
    rawResponses.push({ kind: q.kind, payload });
  }

  await execute(
    `INSERT INTO usage_records (user_id, project_id, provider, operation, units, unit_type, estimated_cost_usd)
     VALUES ($1, $2, 'BRAVE_SEARCH', 'WF13_RESEARCH', $3, 'queries', $4)`,
    [params.userId, params.projectId || null, queries.length, queries.length * 0.003]
  );

  const sources: ResearchSourceItem[] = [];
  const yt: CompetitorVideoItem[] = [];
  const paa: string[] = [];
  const seen = new Set<string>();
  let flagged = 0;
  let n = 0;

  for (const item of rawResponses) {
    const j = item.payload as {
      web?: { results?: Array<Record<string, unknown>> };
      videos?: { results?: Array<Record<string, unknown>> };
      faq?: { results?: Array<Record<string, unknown>> };
    };

    const webResults = j.web?.results || [];
    for (const r of webResults) {
      const urlStr = String(r?.url || '');
      if (!urlStr.startsWith('https://') || seen.has(urlStr) || sources.length >= 40) continue;
      seen.add(urlStr);
      const t = sanitizeExternalResearchText(r.title, 160);
      const d = sanitizeExternalResearchText(r.description, 300);
      if (t.flagged || d.flagged) flagged += 1;
      n += 1;
      const src: ResearchSourceItem = {
        id: `S${n}`,
        url: urlStr,
        title: t.text,
        snippet: d.text,
        age: (r.page_age as string) || (r.age as string) || null,
        kind: item.kind,
        retrieved_at: new Date().toISOString(),
        injection_flagged: t.flagged || d.flagged,
      };
      sources.push(src);

      if (isYoutubeUrl(urlStr) && yt.length < 15) {
        yt.push({
          source_id: src.id,
          title: src.title,
          url: urlStr,
          description_snippet: src.snippet,
          published_hint: src.age,
          public_view_count: null,
          duration: null,
          channel_name: null,
          data_note:
            'Metrics not available from search results; enrich with the YouTube Data API when credentials exist',
        });
      }
    }

    const videoResults = j.videos?.results || [];
    for (const v of videoResults) {
      const urlStr = String(v?.url || '');
      if (!urlStr.startsWith('https://') || seen.has(urlStr) || yt.length >= 15) continue;
      seen.add(urlStr);
      const t = sanitizeExternalResearchText(v.title, 160);
      const d = sanitizeExternalResearchText(v.description, 300);
      if (t.flagged || d.flagged) flagged += 1;
      n += 1;
      const vid = (v.video || {}) as {
        views?: number;
        duration?: string;
        creator?: string;
        publisher?: string;
      };
      const src: ResearchSourceItem = {
        id: `S${n}`,
        url: urlStr,
        title: t.text,
        snippet: d.text,
        age: (v.age as string) || (v.page_age as string) || null,
        kind: 'video',
        retrieved_at: new Date().toISOString(),
        injection_flagged: t.flagged || d.flagged,
      };
      sources.push(src);
      yt.push({
        source_id: src.id,
        title: src.title,
        url: urlStr,
        description_snippet: src.snippet,
        published_hint: src.age,
        public_view_count: vid.views !== undefined && vid.views !== null ? Number(vid.views) : null,
        duration: vid.duration || null,
        channel_name: vid.creator || vid.publisher || null,
        data_note: 'Values copied from the search provider response only when present',
      });
    }

    const faqResults = j.faq?.results || [];
    for (const f of faqResults) {
      if (f?.question && paa.length < 15) {
        paa.push(sanitizeExternalResearchText(f.question, 200).text);
      }
    }
  }

  // Optional enrichment via YouTube Data API v3 when connected (strictly real metrics, never invented)
  const googleConn = await getResolvedIntegration(params.userId, 'GOOGLE_OAUTH');
  const ytApiKey = googleConn.secrets.youtube_api_key;
  if (ytApiKey && yt.length > 0) {
    const ids = yt
      .map((item) => extractYoutubeVideoId(item.url))
      .filter((id): id is string => Boolean(id));
    if (ids.length > 0) {
      try {
        const ytRes = await fetch(
          `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics,contentDetails&id=${encodeURIComponent(
            ids.slice(0, 15).join(',')
          )}&key=${encodeURIComponent(ytApiKey)}`
        );
        if (ytRes.ok) {
          const ytJson = (await ytRes.json()) as {
            items?: Array<{
              id: string;
              snippet?: { channelTitle?: string; publishedAt?: string };
              statistics?: { viewCount?: string };
              contentDetails?: { duration?: string };
            }>;
          };
          const byId = new Map((ytJson.items || []).map((x) => [x.id, x]));
          for (const comp of yt) {
            const vidId = extractYoutubeVideoId(comp.url);
            if (!vidId) continue;
            const info = byId.get(vidId);
            if (info) {
              comp.public_view_count = info.statistics?.viewCount
                ? Number(info.statistics.viewCount)
                : comp.public_view_count;
              comp.duration = info.contentDetails?.duration || comp.duration;
              comp.channel_name = info.snippet?.channelTitle || comp.channel_name;
              comp.published_hint = info.snippet?.publishedAt || comp.published_hint;
              comp.data_note = 'Enriched with YouTube Data API v3 public statistics';
            }
          }
        }
      } catch {
        // Keep Brave results if YouTube enrichment fails
      }
    }
  }

  if (sources.length < 3) {
    throw new Error(
      'INSUFFICIENT_RESEARCH_DATA: fewer than 3 usable search results were retrieved'
    );
  }

  return {
    observed_at: new Date().toISOString(),
    queries,
    sources,
    youtube_competitors: yt,
    paa_questions: paa,
    injection_flags: flagged,
    data_policy:
      'No trend, volume or view metrics are invented; null means not available from the source.',
  };
}
