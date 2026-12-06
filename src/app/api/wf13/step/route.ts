import { NextRequest, NextResponse } from 'next/server';
import { query, queryOne, execute } from '@/lib/db';
import { withAuth, badRequest } from '@/lib/api/http';
import { executeBraveResearch } from '@/lib/research/brave';
import { generateAICompletion } from '@/lib/ai/provider';
import { loadUserChannelConfig } from '@/lib/wf13/engine';
import {
  WF13_SYSTEM_PROMPT,
  buildMetadataPrompt,
  buildScriptPrompt,
  buildShortsPrompt,
  buildStoryboardPrompt,
  buildStrategyPrompt,
  buildSubtitles,
  normalizeAndValidateRequest,
  parseMetadataOutput,
  parseScriptOutput,
  parseShortsOutput,
  parseStoryboardOutput,
  parseStrategyOutput,
  runQualityValidation,
  validateChannelContext,
} from '@/lib/wf13/stages';
import type { ContentStrategy, ResearchSourceItem, ScriptScene } from '@/types/wf13';

export async function POST(req: NextRequest) {
  return withAuth(async (user) => {
    const body = (await req.json()) as Record<string, unknown>;
    const step = String(body.step || '');

    if (!step) return badRequest('step is required');

    // Step A: Research + Ideas + Strategy
    if (step === 'research_and_ideas') {
      const validation = normalizeAndValidateRequest({
        ...body,
        discovery_only: body.discovery_only ?? true,
      });
      if (!validation.valid) {
        return badRequest(`INVALID_INPUT: ${validation.errors.join(', ')}`, validation.errors);
      }
      const channel = await loadUserChannelConfig(user.id, validation.request.channel_id);
      const ctx = validateChannelContext(validation.request, channel);
      if (!ctx.configOk || !channel) {
        return badRequest(ctx.rejectReason);
      }

      const normReq = ctx.enrichedRequest;
      const reqRow = await queryOne<{ id: string }>(
        `INSERT INTO video_requests (
           user_id, channel_id, request_code, dedupe_key, topic, primary_keyword,
           content_type, target_duration_minutes, language, target_audience,
           video_style, tone, target_country, cta, publishing_mode,
           discovery_only, generate_shorts, status, source
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,'RESEARCHING','wizard')
         RETURNING id`,
        [
          user.id,
          channel.id,
          normReq.request_id,
          normReq.dedupe_key,
          normReq.topic,
          normReq.primary_keyword,
          normReq.content_type,
          normReq.target_duration_minutes,
          normReq.language,
          normReq.target_audience,
          normReq.video_style,
          normReq.tone,
          normReq.target_country,
          normReq.cta,
          normReq.publishing_mode,
          normReq.discovery_only,
          normReq.generate_shorts,
        ]
      );
      const requestId = reqRow!.id;

      const research = await executeBraveResearch({
        userId: user.id,
        primaryKeyword: normReq.primary_keyword,
        targetCountry: normReq.target_country,
        language: normReq.language,
      });

      for (const s of research.sources) {
        await execute(
          `INSERT INTO research_sources (user_id, request_id, source_ref, url, title, snippet, page_age, query_kind, injection_flagged, retrieved_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [
            user.id,
            requestId,
            s.id,
            s.url,
            s.title,
            s.snippet,
            s.age,
            s.kind,
            Boolean(s.injection_flagged),
            s.retrieved_at,
          ]
        );
      }

      for (const c of research.youtube_competitors) {
        await execute(
          `INSERT INTO competitor_videos (user_id, request_id, source_ref, title, url, description_snippet, published_hint, public_view_count, duration, channel_name, data_note)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
          [
            user.id,
            requestId,
            c.source_id,
            c.title,
            c.url,
            c.description_snippet,
            c.published_hint,
            c.public_view_count,
            c.duration,
            c.channel_name,
            c.data_note,
          ]
        );
      }

      const stratPrompt = buildStrategyPrompt({
        request: normReq,
        channel,
        sources: research.sources,
        competitors: research.youtube_competitors,
        paaQuestions: research.paa_questions,
      });

      const stratAI = await generateAICompletion({
        userId: user.id,
        operation: 'WIZARD_STRATEGY_IDEAS',
        systemPrompt: WF13_SYSTEM_PROMPT,
        userPrompt: stratPrompt,
        maxTokens: 6000,
        temperature: 0.3,
      });

      const parsed = parseStrategyOutput({
        aiText: stratAI.text,
        request: normReq,
        sources: research.sources,
      });

      for (const idea of parsed.ideas) {
        await execute(
          `INSERT INTO video_ideas (user_id, request_id, idea_code, topic, content_category, search_intent, target_audience, trend_status, trend_basis, source_urls, recommended_format, production_complexity, score, priority, dimension_scores, score_evidence, research_timestamp)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,$13,$14,$15::jsonb,$16::jsonb,$17)`,
          [
            user.id,
            requestId,
            idea.idea_id,
            idea.topic,
            idea.content_category,
            idea.search_intent,
            idea.audience,
            idea.trend_status,
            idea.trend_basis,
            JSON.stringify(idea.source_urls),
            idea.recommended_format,
            idea.production_complexity,
            idea.score,
            idea.priority,
            JSON.stringify(idea.dimension_scores),
            JSON.stringify(idea.reasoning),
            idea.research_timestamp,
          ]
        );
      }

      await execute(
        `INSERT INTO video_strategies (user_id, request_id, main_objective, target_audience, viewer_problem, main_message, unique_angle, key_takeaways, suggested_duration_minutes, recommended_format, opening_hook_strategy, cta_strategy, supporting_source_ids, keyword_research, competitor_analysis)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12,$13::jsonb,$14::jsonb,$15::jsonb)`,
        [
          user.id,
          requestId,
          parsed.strategy.main_objective,
          parsed.strategy.target_audience,
          parsed.strategy.viewer_problem,
          parsed.strategy.main_message,
          parsed.strategy.unique_angle,
          JSON.stringify(parsed.strategy.key_takeaways || []),
          parsed.strategy.suggested_duration_minutes || normReq.target_duration_minutes,
          parsed.strategy.recommended_format || normReq.content_type,
          parsed.strategy.opening_hook_strategy || '',
          parsed.strategy.cta_strategy || '',
          JSON.stringify(parsed.strategy.supporting_source_ids || []),
          JSON.stringify(parsed.keyword_research),
          JSON.stringify(parsed.competitor_analysis),
        ]
      );

      await execute(`UPDATE video_requests SET status = 'IDEA_PENDING', updated_at = NOW() WHERE id = $1`, [
        requestId,
      ]);

      return NextResponse.json({
        requestId,
        requestCode: normReq.request_id,
        research,
        ideas: parsed.ideas,
        strategy: parsed.strategy,
        keyword_research: parsed.keyword_research,
        competitor_analysis: parsed.competitor_analysis,
        scoring_note: parsed.scoring_note,
      });
    }

    // Step B: Save / Approve Strategy & Initialize Project
    if (step === 'approve_strategy') {
      const requestId = String(body.requestId || '');
      const strategy = body.strategy as ContentStrategy;
      const selectedTopic = String(body.selectedTopic || '');
      if (!requestId || !strategy) return badRequest('requestId and strategy are required');

      const reqRow = await queryOne<Record<string, unknown>>(
        `SELECT * FROM video_requests WHERE id = $1 AND user_id = $2`,
        [requestId, user.id]
      );
      if (!reqRow) return badRequest('Video request not found');

      await execute(
        `UPDATE video_strategies
         SET main_objective = $2, target_audience = $3, viewer_problem = $4,
             main_message = $5, unique_angle = $6, key_takeaways = $7::jsonb,
             suggested_duration_minutes = $8, recommended_format = $9,
             opening_hook_strategy = $10, cta_strategy = $11,
             approved = TRUE, approved_at = NOW(), updated_at = NOW()
         WHERE request_id = $1 AND user_id = $12`,
        [
          requestId,
          strategy.main_objective,
          strategy.target_audience,
          strategy.viewer_problem,
          strategy.main_message,
          strategy.unique_angle,
          JSON.stringify(strategy.key_takeaways || []),
          strategy.suggested_duration_minutes || Number(reqRow.target_duration_minutes),
          strategy.recommended_format || String(reqRow.content_type),
          strategy.opening_hook_strategy || '',
          strategy.cta_strategy || '',
          user.id,
        ]
      );

      let project = await queryOne<{ id: string; package_code: string }>(
        `SELECT id, package_code FROM video_projects WHERE request_id = $1 AND user_id = $2`,
        [requestId, user.id]
      );
      if (!project) {
        const pkgCode = `PKG-${reqRow.request_code}`;
        project = await queryOne<{ id: string; package_code: string }>(
          `INSERT INTO video_projects (
             user_id, channel_id, request_id, package_code, project_name, topic,
             content_type, target_duration_minutes, production_status, production_mode
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'IN_PROGRESS','PACKAGE_ONLY')
           RETURNING id, package_code`,
          [
            user.id,
            reqRow.channel_id,
            requestId,
            pkgCode,
            selectedTopic || String(reqRow.topic) || String(reqRow.primary_keyword),
            selectedTopic || String(reqRow.topic) || String(reqRow.primary_keyword),
            reqRow.content_type,
            reqRow.target_duration_minutes,
          ]
        );
      }

      return NextResponse.json({ ok: true, projectId: project!.id, packageCode: project!.package_code });
    }

    // Step C: Generate Script for a Project
    if (step === 'generate_script') {
      const projectId = String(body.projectId || '');
      if (!projectId) return badRequest('projectId is required');

      const proj = await queryOne<Record<string, unknown>>(
        `SELECT * FROM video_projects WHERE id = $1 AND user_id = $2`,
        [projectId, user.id]
      );
      if (!proj || !proj.request_id) return badRequest('Project or linked request not found');

      const reqRow = await queryOne<Record<string, unknown>>(
        `SELECT * FROM video_requests WHERE id = $1 AND user_id = $2`,
        [proj.request_id, user.id]
      );
      const channel = await loadUserChannelConfig(user.id, String(proj.channel_id));
      const stratRow = await queryOne<ContentStrategy>(
        `SELECT * FROM video_strategies WHERE request_id = $1 AND user_id = $2`,
        [proj.request_id, user.id]
      );
      const srcRows = await query<ResearchSourceItem>(
        `SELECT source_ref AS id, url, title, snippet, page_age AS age, query_kind AS kind, retrieved_at
         FROM research_sources WHERE request_id = $1 AND user_id = $2`,
        [proj.request_id, user.id]
      );

      if (!reqRow || !channel || !stratRow) return badRequest('Missing request, channel, or strategy');

      const normReq = normalizeAndValidateRequest({
        ...reqRow,
        request_id: reqRow.request_code,
        channel_id: channel.channel_id,
        topic: proj.topic,
      }).request;

      const { userPrompt, targetWords } = buildScriptPrompt({
        request: normReq,
        channel,
        strategy: stratRow,
        sources: srcRows.rows,
      });

      const ai = await generateAICompletion({
        userId: user.id,
        projectId,
        operation: 'WIZARD_SCRIPT',
        systemPrompt: WF13_SYSTEM_PROMPT,
        userPrompt,
        maxTokens: 12000,
        temperature: 0.6,
      });

      const parsed = parseScriptOutput({
        rawText: ai.text,
        contentType: normReq.content_type,
        targetWords,
      });

      const existingScript = await queryOne<{ id: string; current_version: number }>(
        `SELECT id, current_version FROM video_scripts WHERE project_id = $1 AND user_id = $2`,
        [projectId, user.id]
      );

      let scriptId: string;
      if (existingScript) {
        const nextVer = existingScript.current_version + 1;
        await execute(
          `UPDATE video_scripts
           SET title = $2, sections = $3::jsonb, markdown = $4, word_count = $5,
               estimated_seconds = $6, fact_check_notes = $7::jsonb, current_version = $8, updated_at = NOW()
           WHERE id = $1`,
          [
            existingScript.id,
            parsed.title,
            JSON.stringify(parsed.sections),
            parsed.markdown,
            parsed.word_count,
            parsed.est_seconds,
            JSON.stringify(parsed.fact_check_notes),
            nextVer,
          ]
        );
        scriptId = existingScript.id;
        await execute(
          `INSERT INTO script_versions (user_id, script_id, version_number, title, markdown, word_count, change_note)
           VALUES ($1,$2,$3,$4,$5,$6,'AI regenerated script')`,
          [user.id, scriptId, nextVer, parsed.title, parsed.markdown, parsed.word_count]
        );
      } else {
        const inserted = await queryOne<{ id: string }>(
          `INSERT INTO video_scripts (user_id, project_id, title, sections, markdown, word_count, estimated_seconds, timing_source, fact_check_notes, language, tone)
           VALUES ($1,$2,$3,$4::jsonb,$5,$6,$7,$8,$9::jsonb,$10,$11) RETURNING id`,
          [
            user.id,
            projectId,
            parsed.title,
            JSON.stringify(parsed.sections),
            parsed.markdown,
            parsed.word_count,
            parsed.est_seconds,
            parsed.timing_source,
            JSON.stringify(parsed.fact_check_notes),
            normReq.language,
            normReq.tone,
          ]
        );
        scriptId = inserted!.id;
        await execute(
          `INSERT INTO script_versions (user_id, script_id, version_number, title, markdown, word_count, change_note)
           VALUES ($1,$2,1,$3,$4,$5,'Initial script')`,
          [user.id, scriptId, parsed.title, parsed.markdown, parsed.word_count]
        );
      }

      await execute(
        `UPDATE video_projects SET actual_duration_seconds = $2, production_status = 'SCRIPT_PENDING', updated_at = NOW() WHERE id = $1`,
        [projectId, parsed.est_seconds]
      );

      return NextResponse.json({ scriptId, script: parsed });
    }

    // Step D: Generate Storyboard
    if (step === 'generate_storyboard') {
      const projectId = String(body.projectId || '');
      if (!projectId) return badRequest('projectId is required');

      const proj = await queryOne<Record<string, unknown>>(
        `SELECT * FROM video_projects WHERE id = $1 AND user_id = $2`,
        [projectId, user.id]
      );
      const scriptRow = await queryOne<Record<string, unknown>>(
        `SELECT * FROM video_scripts WHERE project_id = $1 AND user_id = $2`,
        [projectId, user.id]
      );
      if (!proj || !scriptRow) return badRequest('Project or script not found');
      const channel = await loadUserChannelConfig(user.id, String(proj.channel_id));
      if (!channel) return badRequest('Channel not found');

      const parsedScript = parseScriptOutput({
        rawText: String(scriptRow.markdown),
        contentType: proj.content_type as never,
        targetWords: 100,
        enforceMinWords: false,
      });

      const normReq = normalizeAndValidateRequest({
        request_id: proj.package_code,
        channel_id: channel.channel_id,
        topic: proj.topic,
        primary_keyword: proj.topic,
        content_type: proj.content_type,
        target_duration_minutes: proj.target_duration_minutes,
        video_style: channel.video_style,
      }).request;

      const sbPrompt = buildStoryboardPrompt({
        request: normReq,
        channel,
        scenes: parsedScript.scenes,
      });

      const ai = await generateAICompletion({
        userId: user.id,
        projectId,
        operation: 'WIZARD_STORYBOARD',
        systemPrompt: WF13_SYSTEM_PROMPT,
        userPrompt: sbPrompt,
        maxTokens: 14000,
        temperature: 0.5,
      });

      const parsedSb = parseStoryboardOutput({
        aiText: ai.text,
        request: normReq,
        channel,
        scriptScenes: parsedScript.scenes,
      });

      await execute(`DELETE FROM storyboard_scenes WHERE project_id = $1 AND user_id = $2`, [
        projectId,
        user.id,
      ]);
      for (let i = 0; i < parsedSb.storyboard.length; i++) {
        const sc = parsedSb.storyboard[i];
        await execute(
          `INSERT INTO storyboard_scenes (user_id, project_id, scene_number, section, start_sec, end_sec, start_time, end_time, narration, visual_description, camera_direction, on_screen_text, asset_type, asset_prompt, transition, license_note, visual_source, sort_order)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
          [
            user.id,
            projectId,
            sc.scene_number,
            sc.section,
            sc.start_sec,
            sc.end_sec,
            sc.start_time,
            sc.end_time,
            sc.narration,
            sc.visual_description,
            sc.camera_direction,
            sc.on_screen_text,
            sc.asset_type,
            sc.asset_prompt,
            sc.transition,
            sc.license_note,
            sc.visual_source,
            i,
          ]
        );
      }

      await execute(`DELETE FROM generated_assets WHERE project_id = $1 AND user_id = $2`, [
        projectId,
        user.id,
      ]);
      for (const ast of parsedSb.asset_plan) {
        await execute(
          `INSERT INTO generated_assets (user_id, project_id, asset_code, scene_number, asset_type, prompt, provider, asset_url, generation_status, license_info)
           VALUES ($1,$2,$3,$4,$5,$6,$7,'','PROMPT_ONLY_NOT_GENERATED',$8)`,
          [
            user.id,
            projectId,
            `${ast.asset_id}-${Date.now().toString(36).slice(-4)}`,
            ast.scene_number,
            ast.asset_type,
            ast.prompt.slice(0, 1500),
            ast.provider,
            ast.license_info,
          ]
        );
      }

      return NextResponse.json(parsedSb);
    }

    // Step E: Generate Metadata, Thumbnails, Shorts, Subtitles & Quality
    if (step === 'generate_packaging') {
      const projectId = String(body.projectId || '');
      if (!projectId) return badRequest('projectId is required');

      const proj = await queryOne<Record<string, unknown>>(
        `SELECT * FROM video_projects WHERE id = $1 AND user_id = $2`,
        [projectId, user.id]
      );
      const scriptRow = await queryOne<Record<string, unknown>>(
        `SELECT * FROM video_scripts WHERE project_id = $1 AND user_id = $2`,
        [projectId, user.id]
      );
      const sbRows = await query<ScriptScene & { section: string }>(
        `SELECT scene_number, section, narration, start_sec, end_sec, start_time, end_time,
                array_length(regexp_split_to_array(trim(narration), '\\s+'), 1) AS word_count
         FROM storyboard_scenes WHERE project_id = $1 AND user_id = $2 ORDER BY sort_order ASC`,
        [projectId, user.id]
      );
      if (!proj || !scriptRow) return badRequest('Project or script not found');
      const channel = await loadUserChannelConfig(user.id, String(proj.channel_id));
      if (!channel) return badRequest('Channel not found');

      const reqRow = proj.request_id
        ? await queryOne<Record<string, unknown>>(
            `SELECT * FROM video_requests WHERE id = $1 AND user_id = $2`,
            [proj.request_id, user.id]
          )
        : null;
      const stratRow = proj.request_id
        ? await queryOne<ContentStrategy & { keyword_research?: unknown[] }>(
            `SELECT * FROM video_strategies WHERE request_id = $1 AND user_id = $2`,
            [proj.request_id, user.id]
          )
        : null;

      const normReq = normalizeAndValidateRequest({
        ...(reqRow || {}),
        request_id: proj.package_code,
        channel_id: channel.channel_id,
        topic: proj.topic,
        primary_keyword: reqRow?.primary_keyword || proj.topic,
        content_type: proj.content_type,
        target_duration_minutes: proj.target_duration_minutes,
        video_style: reqRow?.video_style || channel.video_style,
      }).request;

      const scenes: ScriptScene[] = sbRows.rows.length
        ? sbRows.rows
        : parseScriptOutput({
            rawText: String(scriptRow.markdown),
            contentType: normReq.content_type,
            targetWords: 100,
            enforceMinWords: false,
          }).scenes;

      const metaPrompt = buildMetadataPrompt({
        request: normReq,
        channel,
        strategy: stratRow || {
          main_objective: String(proj.topic),
          target_audience: channel.target_audience,
          viewer_problem: '',
          main_message: String(proj.topic),
          unique_angle: '',
          key_takeaways: [],
          suggested_duration_minutes: normReq.target_duration_minutes,
          recommended_format: normReq.content_type,
          opening_hook_strategy: '',
          cta_strategy: channel.cta_preferences,
          supporting_source_ids: [],
        },
        keywords: stratRow?.keyword_research || [],
        scriptTitle: String(scriptRow.title),
        scenes,
      });

      const metaAI = await generateAICompletion({
        userId: user.id,
        projectId,
        operation: 'WIZARD_METADATA_THUMBNAILS',
        systemPrompt: WF13_SYSTEM_PROMPT,
        userPrompt: metaPrompt,
        maxTokens: 7000,
        temperature: 0.6,
      });

      const parsedMeta = parseMetadataOutput({
        aiText: metaAI.text,
        request: normReq,
        channel,
      });

      await execute(`DELETE FROM video_metadata WHERE project_id = $1 AND user_id = $2`, [
        projectId,
        user.id,
      ]);
      await execute(
        `INSERT INTO video_metadata (user_id, project_id, title_alternatives, recommended_title, description, main_topics, primary_tags, secondary_tags, long_tail_tags, hashtags, cta_text, channel_info_line, disclosures, category_hint, primary_keyword)
         VALUES ($1,$2,$3::jsonb,$4,$5,$6::jsonb,$7::jsonb,$8::jsonb,$9::jsonb,$10::jsonb,$11,$12,$13::jsonb,$14,$15)`,
        [
          user.id,
          projectId,
          JSON.stringify(parsedMeta.metadata.titles),
          parsedMeta.metadata.recommended_title,
          parsedMeta.metadata.description,
          JSON.stringify(parsedMeta.metadata.main_topics),
          JSON.stringify(parsedMeta.metadata.primary_tags),
          JSON.stringify(parsedMeta.metadata.secondary_tags),
          JSON.stringify(parsedMeta.metadata.long_tail_tags),
          JSON.stringify(parsedMeta.metadata.hashtags),
          parsedMeta.metadata.cta_text,
          parsedMeta.metadata.channel_info_line,
          JSON.stringify(parsedMeta.metadata.disclosures),
          parsedMeta.metadata.category_hint,
          parsedMeta.metadata.primary_keyword,
        ]
      );

      await execute(`DELETE FROM thumbnails WHERE project_id = $1 AND user_id = $2`, [
        projectId,
        user.id,
      ]);
      for (const th of parsedMeta.thumbnails) {
        await execute(
          `INSERT INTO thumbnails (user_id, project_id, concept_code, concept_name, main_subject, background, composition, facial_expression, main_text, typography_style, color_direction, visual_hierarchy, image_prompt, provider, generation_status)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'PROMPT_ONLY_NOT_GENERATED')`,
          [
            user.id,
            projectId,
            th.concept_id,
            th.concept_name,
            th.main_subject,
            th.background,
            th.composition,
            th.facial_expression,
            th.main_text,
            th.typography_style,
            th.color_direction,
            th.visual_hierarchy,
            th.image_prompt,
            channel.image_provider,
          ]
        );
      }

      // Shorts
      let shorts = [] as ReturnType<typeof parseShortsOutput>;
      if (normReq.generate_shorts && normReq.content_type !== 'YOUTUBE_SHORT') {
        const shortsPrompt = buildShortsPrompt({ request: normReq, channel, scenes });
        const shortsAI = await generateAICompletion({
          userId: user.id,
          projectId,
          operation: 'WIZARD_SHORTS',
          systemPrompt: WF13_SYSTEM_PROMPT,
          userPrompt: shortsPrompt,
          maxTokens: 5000,
          temperature: 0.7,
        });
        shorts = parseShortsOutput({
          aiText: shortsAI.text,
          requestId: normReq.request_id,
          scenes,
        });
        await execute(`DELETE FROM shorts WHERE project_id = $1 AND user_id = $2`, [
          projectId,
          user.id,
        ]);
        for (const sh of shorts) {
          await execute(
            `INSERT INTO shorts (user_id, project_id, short_code, unique_angle, hook, script, duration_class, est_seconds, title, description, caption_text, vertical_storyboard, cta, source_scene_numbers, warnings, status)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13,$14::jsonb,$15::jsonb,$16)`,
            [
              user.id,
              projectId,
              `${sh.short_id}-${Date.now().toString(36).slice(-4)}`,
              sh.angle,
              sh.hook,
              sh.script,
              sh.duration_class,
              sh.est_seconds,
              sh.title,
              sh.description,
              sh.caption_text,
              JSON.stringify(sh.vertical_storyboard),
              sh.cta,
              JSON.stringify(sh.source_scene_numbers),
              JSON.stringify(sh.warnings),
              sh.status,
            ]
          );
        }
      }

      // Subtitles
      const subtitles = buildSubtitles({
        storyboard: scenes,
        language: normReq.language,
      });
      await execute(
        `INSERT INTO subtitles (user_id, project_id, language, srt_content, vtt_content, transcript_text, chapters_estimated, cue_count, timing_source, note)
         VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10)
         ON CONFLICT (project_id) DO UPDATE
         SET srt_content = EXCLUDED.srt_content, vtt_content = EXCLUDED.vtt_content,
             transcript_text = EXCLUDED.transcript_text, chapters_estimated = EXCLUDED.chapters_estimated,
             cue_count = EXCLUDED.cue_count, updated_at = NOW()`,
        [
          user.id,
          projectId,
          subtitles.language,
          subtitles.srt,
          subtitles.vtt,
          subtitles.transcript,
          JSON.stringify(subtitles.chapters_estimated),
          subtitles.cue_count,
          subtitles.timing_source,
          subtitles.note,
        ]
      );

      // Quality checks
      const quality = runQualityValidation({
        request: normReq,
        channel,
        script: {
          has_required_sections: true,
          scenes,
          sections: (scriptRow.sections as string[]) || [],
          est_seconds: Number(scriptRow.estimated_seconds || 0),
          markdown: String(scriptRow.markdown || ''),
          fact_check_notes: (scriptRow.fact_check_notes as string[]) || [],
        },
        storyboardDefaultedCount: 0,
        metadata: parsedMeta.metadata,
        thumbnails: parsedMeta.thumbnails,
        injectionFlags: 0,
        shorts,
      });

      await execute(`DELETE FROM quality_checks WHERE project_id = $1 AND user_id = $2`, [
        projectId,
        user.id,
      ]);
      for (const qc of quality.checks) {
        await execute(
          `INSERT INTO quality_checks (user_id, project_id, check_name, status, detail, overall_status)
           VALUES ($1,$2,$3,$4,$5,$6)`,
          [user.id, projectId, qc.check, qc.status, qc.detail, quality.overall]
        );
      }

      await execute(
        `UPDATE video_projects SET quality_status = $2, project_name = $3, updated_at = NOW() WHERE id = $1`,
        [projectId, quality.overall, parsedMeta.metadata.recommended_title]
      );

      return NextResponse.json({
        metadata: parsedMeta.metadata,
        thumbnails: parsedMeta.thumbnails,
        voiceover: parsedMeta.voiceover,
        shorts,
        subtitles,
        quality,
      });
    }

    return badRequest(`Unsupported step: ${step}`);
  });
}
