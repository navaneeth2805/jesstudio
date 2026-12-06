import { query, queryOne, execute } from '@/lib/db';
import { generateAICompletion, type AIProviderType } from '@/lib/ai/provider';
import { executeBraveResearch } from '@/lib/research/brave';
import { generateRandomToken } from '@/lib/security/crypto';
import { isValidHttpsExternalUrl, escapeHtml } from '@/lib/security/sanitize';
import { createNotification, buildApprovalEmailHtml } from '@/lib/notifications/email';
import {
  BLOCKING_REQUEST_STATUSES,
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
import type { ChannelConfig, NormalizedWF13Request } from '@/types/wf13';

export interface RunWF13Input {
  userId: string;
  rawRequest: Record<string, unknown>;
  preferredAiProvider?: AIProviderType;
  workflowId?: string;
  executionId?: string;
}

export interface RunWF13Output {
  success: boolean;
  requestId?: string;
  requestCode: string;
  projectId?: string;
  packageCode?: string;
  executionId: string;
  status: string;
  discoveryOnly?: boolean;
  error?: string;
  completedStages: string[];
}

export async function loadUserChannelConfig(
  userId: string,
  channelIdOrCode: string
): Promise<ChannelConfig | null> {
  const row = await queryOne<Record<string, unknown>>(
    `SELECT c.id, c.channel_code, c.channel_name, c.channel_url, c.youtube_channel_id, c.active,
            s.niche, s.target_audience, s.target_country, s.preferred_language,
            s.content_categories, s.brand_voice, s.default_video_style,
            s.avg_video_duration_minutes, s.publishing_frequency, s.cta_preferences,
            s.default_video_visibility, s.thumbnail_style, s.restricted_topics,
            s.channel_keywords, s.tts_provider, s.video_rendering_provider,
            s.image_generation_provider, s.notification_email
     FROM youtube_channels c
     LEFT JOIN channel_settings s ON s.channel_id = c.id
     WHERE c.user_id = $1 AND (c.id::text = $2 OR c.channel_code = $2)
     LIMIT 1`,
    [userId, channelIdOrCode]
  );

  if (!row) return null;

  return {
    id: String(row.id),
    channel_id: String(row.channel_code),
    channel_name: String(row.channel_name || ''),
    channel_url: String(row.channel_url || ''),
    youtube_channel_id: String(row.youtube_channel_id || ''),
    niche: String(row.niche || ''),
    target_audience: String(row.target_audience || ''),
    target_country: String(row.target_country || 'United States'),
    language: String(row.preferred_language || 'English'),
    content_categories: Array.isArray(row.content_categories)
      ? (row.content_categories as string[])
      : [],
    brand_voice: String(row.brand_voice || 'Clear and engaging'),
    video_style: (String(row.default_video_style || 'FACELESS') as ChannelConfig['video_style']),
    avg_duration_minutes: Number(row.avg_video_duration_minutes || 8),
    publishing_frequency: String(row.publishing_frequency || 'WEEKLY'),
    cta_preferences: String(row.cta_preferences || ''),
    default_visibility: String(row.default_video_visibility || 'PRIVATE').toUpperCase() as ChannelConfig['default_visibility'],
    thumbnail_style: String(row.thumbnail_style || 'Clean, high contrast'),
    restricted_topics: Array.isArray(row.restricted_topics)
      ? (row.restricted_topics as string[])
      : [],
    channel_keywords: Array.isArray(row.channel_keywords)
      ? (row.channel_keywords as string[])
      : [],
    tts_provider: String(row.tts_provider || 'NONE').toUpperCase(),
    video_render_provider: String(row.video_rendering_provider || 'NONE'),
    image_provider: String(row.image_generation_provider || 'NONE').toUpperCase(),
    notify_email: String(row.notification_email || ''),
    active: row.active !== false,
  };
}

async function logWF13Error(params: {
  userId: string;
  executionId: string;
  requestCode: string;
  failedNode: string;
  errorMessage: string;
  recoveryStatus: string;
}) {
  await execute(
    `INSERT INTO error_logs (user_id, workflow_name, execution_id, request_id, failed_node, error_message, recovery_status)
     VALUES ($1, 'WF-13 | AI YouTube Video Automation System', $2, $3, $4, $5, $6)`,
    [
      params.userId,
      params.executionId,
      params.requestCode,
      params.failedNode,
      params.errorMessage.slice(0, 900),
      params.recoveryStatus,
    ]
  );
}

async function updateExecutionStage(params: {
  executionId: string;
  currentStage: string;
  completedStages: string[];
  status?: string;
  logEntry?: Record<string, unknown>;
  errorMessage?: string;
  projectId?: string;
}) {
  await execute(
    `UPDATE automation_executions
     SET current_stage = $2,
         completed_stages = $3::jsonb,
         status = COALESCE($4, status),
         stage_logs = CASE WHEN $5::jsonb IS NOT NULL THEN stage_logs || jsonb_build_array($5::jsonb) ELSE stage_logs END,
         error_message = COALESCE($6, error_message),
         project_id = COALESCE($7::uuid, project_id),
         completed_at = CASE WHEN $4 IN ('COMPLETED','FAILED','IDEA_PENDING') THEN NOW() ELSE completed_at END,
         updated_at = NOW()
     WHERE id = $1`,
    [
      params.executionId,
      params.currentStage,
      JSON.stringify(params.completedStages),
      params.status || null,
      params.logEntry ? JSON.stringify(params.logEntry) : null,
      params.errorMessage || null,
      params.projectId || null,
    ]
  );
}

export async function runWF13Pipeline(input: RunWF13Input): Promise<RunWF13Output> {
  const completedStages: string[] = [];
  let currentStage = 'NORMALIZE_AND_VALIDATE';

  // 1. Normalize & Validate
  const validation = normalizeAndValidateRequest(input.rawRequest);
  const reqCode = validation.request.request_id;

  // Create execution record if not provided
  let executionId = input.executionId;
  if (!executionId) {
    const execRow = await queryOne<{ id: string }>(
      `INSERT INTO automation_executions (user_id, workflow_id, trigger_source, status, current_stage)
       VALUES ($1, $2, $3, 'IN_PROGRESS', 'NORMALIZE_AND_VALIDATE')
       RETURNING id`,
      [input.userId, input.workflowId || null, validation.request.source || 'web']
    );
    executionId = execRow!.id;
  }

  // 2. Load channel & check duplicate
  const channel = await loadUserChannelConfig(input.userId, validation.request.channel_id);

  const dupRows = await query<{ request_code: string; status: string }>(
    `SELECT request_code, status FROM video_requests
     WHERE user_id = $1 AND dedupe_key = $2 AND status = ANY($3::text[])`,
    [input.userId, validation.request.dedupe_key, BLOCKING_REQUEST_STATUSES]
  );

  if (!validation.valid || dupRows.rows.length > 0) {
    const reason = !validation.valid
      ? `INVALID_INPUT: ${validation.errors.join(',')}`
      : `DUPLICATE_OF:${dupRows.rows[0].request_code}`;

    await logWF13Error({
      userId: input.userId,
      executionId,
      requestCode: reqCode,
      failedNode: 'Input Validation / Duplicate Gate',
      errorMessage: reason,
      recoveryStatus: 'REJECTED',
    });
    await updateExecutionStage({
      executionId,
      currentStage: 'EVALUATE_GATE',
      completedStages,
      status: 'FAILED',
      errorMessage: reason,
    });
    return {
      success: false,
      requestCode: reqCode,
      executionId,
      status: 'FAILED',
      error: reason,
      completedStages,
    };
  }

  // 3. Validate channel context & restricted topics
  const channelCtx = validateChannelContext(validation.request, channel);
  if (!channelCtx.configOk || !channel) {
    await logWF13Error({
      userId: input.userId,
      executionId,
      requestCode: reqCode,
      failedNode: 'Channel Configuration / Restricted Topic Guard',
      errorMessage: channelCtx.rejectReason,
      recoveryStatus: 'REJECTED',
    });
    await updateExecutionStage({
      executionId,
      currentStage: 'BUILD_CONTEXT',
      completedStages,
      status: 'FAILED',
      errorMessage: channelCtx.rejectReason,
    });
    return {
      success: false,
      requestCode: reqCode,
      executionId,
      status: 'FAILED',
      error: channelCtx.rejectReason,
      completedStages,
    };
  }

  const req: NormalizedWF13Request = channelCtx.enrichedRequest;
  completedStages.push('VALIDATION_AND_CHANNEL_CONTEXT');

  // 4. Register Request in video_requests
  const reqRow = await queryOne<{ id: string }>(
    `INSERT INTO video_requests (
       user_id, channel_id, request_code, dedupe_key, topic, primary_keyword,
       content_type, target_duration_minutes, language, target_audience,
       video_style, tone, target_country, cta, publishing_mode,
       discovery_only, generate_shorts, status, source, execution_id
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,'IN_PROGRESS',$18,$19)
     ON CONFLICT (request_code) DO UPDATE SET status = 'IN_PROGRESS', updated_at = NOW()
     RETURNING id`,
    [
      input.userId,
      channel.id,
      req.request_id,
      req.dedupe_key,
      req.topic,
      req.primary_keyword,
      req.content_type,
      req.target_duration_minutes,
      req.language,
      req.target_audience,
      req.video_style,
      req.tone,
      req.target_country,
      req.cta,
      req.publishing_mode,
      req.discovery_only,
      req.generate_shorts,
      req.source,
      executionId,
    ]
  );
  const requestDbId = reqRow!.id;
  await execute(`UPDATE automation_executions SET request_id = $1 WHERE id = $2`, [
    requestDbId,
    executionId,
  ]);
  completedStages.push('REGISTER_REQUEST');

  try {
    // 5. Brave Research
    currentStage = 'BRAVE_RESEARCH';
    await execute(`UPDATE video_requests SET status = 'RESEARCHING', updated_at = NOW() WHERE id = $1`, [
      requestDbId,
    ]);
    await updateExecutionStage({
      executionId,
      currentStage,
      completedStages,
      status: 'RESEARCHING',
    });

    const research = await executeBraveResearch({
      userId: input.userId,
      primaryKeyword: req.primary_keyword,
      targetCountry: req.target_country,
      language: req.language,
    });

    for (const s of research.sources) {
      await execute(
        `INSERT INTO research_sources (user_id, request_id, source_ref, url, title, snippet, page_age, query_kind, injection_flagged, retrieved_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [
          input.userId,
          requestDbId,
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
          input.userId,
          requestDbId,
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

    completedStages.push('RESEARCH_COMPILED');
    await createNotification({
      userId: input.userId,
      eventType: 'RESEARCH_COMPLETED',
      title: `Research completed: ${req.primary_keyword}`,
      message: `Collected ${research.sources.length} verified HTTPS sources and ${research.youtube_competitors.length} competitor references.`,
      actionUrl: `/research?requestId=${requestDbId}`,
    });

    // 6. Strategy & Idea Scoring
    currentStage = 'AI_STRATEGY_AND_SCORING';
    await updateExecutionStage({
      executionId,
      currentStage,
      completedStages,
      logEntry: { stage: 'RESEARCH_COMPILED', sources: research.sources.length, at: new Date().toISOString() },
    });

    const strategyPrompt = buildStrategyPrompt({
      request: req,
      channel,
      sources: research.sources,
      competitors: research.youtube_competitors,
      paaQuestions: research.paa_questions,
    });
    const strategyAI = await generateAICompletion({
      userId: input.userId,
      operation: 'WF13_STRATEGY_SCORING',
      systemPrompt: WF13_SYSTEM_PROMPT,
      userPrompt: strategyPrompt,
      maxTokens: 6000,
      temperature: 0.3,
      preferredProvider: input.preferredAiProvider,
    });
    const parsedStrategy = parseStrategyOutput({
      aiText: strategyAI.text,
      request: req,
      sources: research.sources,
    });

    for (const idea of parsedStrategy.ideas) {
      await execute(
        `INSERT INTO video_ideas (user_id, request_id, idea_code, topic, content_category, search_intent, target_audience, trend_status, trend_basis, source_urls, recommended_format, production_complexity, score, priority, dimension_scores, score_evidence, research_timestamp)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,$13,$14,$15::jsonb,$16::jsonb,$17)`,
        [
          input.userId,
          requestDbId,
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
        input.userId,
        requestDbId,
        parsedStrategy.strategy.main_objective,
        parsedStrategy.strategy.target_audience,
        parsedStrategy.strategy.viewer_problem,
        parsedStrategy.strategy.main_message,
        parsedStrategy.strategy.unique_angle,
        JSON.stringify(parsedStrategy.strategy.key_takeaways || []),
        parsedStrategy.strategy.suggested_duration_minutes || req.target_duration_minutes,
        parsedStrategy.strategy.recommended_format || req.content_type,
        parsedStrategy.strategy.opening_hook_strategy || '',
        parsedStrategy.strategy.cta_strategy || '',
        JSON.stringify(parsedStrategy.strategy.supporting_source_ids || []),
        JSON.stringify(parsedStrategy.keyword_research),
        JSON.stringify(parsedStrategy.competitor_analysis),
      ]
    );
    completedStages.push('STRATEGY_AND_IDEAS');

    // 7. Discovery Only Gate
    if (req.discovery_only) {
      await execute(
        `UPDATE video_requests SET status = 'IDEA_PENDING', updated_at = NOW() WHERE id = $1`,
        [requestDbId]
      );
      await updateExecutionStage({
        executionId,
        currentStage: 'DISCOVERY_ONLY_COMPLETE',
        completedStages,
        status: 'IDEA_PENDING',
      });

      const ideaRowsHtml = parsedStrategy.ideas
        .map(
          (i) =>
            `<li><b>${escapeHtml(i.idea_id)}</b> ${escapeHtml(i.topic)} - score ${i.score} (${i.priority}), trend: ${i.trend_status}</li>`
        )
        .join('');

      await createNotification({
        userId: input.userId,
        eventType: 'IDEAS_READY',
        title: `Video ideas ready: ${req.primary_keyword}`,
        message: `${parsedStrategy.ideas.length} scored ideas generated in Discovery Only mode.`,
        actionUrl: `/research?requestId=${requestDbId}`,
        recipientEmail: channel.notify_email || undefined,
        emailSubject: `[WF-13] Video ideas ready: ${req.primary_keyword}`,
        emailHtml: `<h2>New video ideas for ${escapeHtml(channel.channel_name)}</h2><p>Request: ${escapeHtml(req.request_id)}</p><ul>${ideaRowsHtml}</ul><p>Scores are a deterministic weighting of AI-assessed sub-scores. They do not predict views.</p>`,
      });

      return {
        success: true,
        requestId: requestDbId,
        requestCode: req.request_id,
        executionId,
        status: 'IDEA_PENDING',
        discoveryOnly: true,
        completedStages,
      };
    }

    // 8. Script Generation
    currentStage = 'AI_SCRIPT_GENERATION';
    await updateExecutionStage({ executionId, currentStage, completedStages });
    const { userPrompt: scriptPrompt, targetWords } = buildScriptPrompt({
      request: req,
      channel,
      strategy: parsedStrategy.strategy,
      sources: research.sources,
    });
    const scriptAI = await generateAICompletion({
      userId: input.userId,
      operation: 'WF13_SCRIPT_GENERATION',
      systemPrompt: WF13_SYSTEM_PROMPT,
      userPrompt: scriptPrompt,
      maxTokens: 12000,
      temperature: 0.6,
      preferredProvider: input.preferredAiProvider,
    });
    const parsedScript = parseScriptOutput({
      rawText: scriptAI.text,
      contentType: req.content_type,
      targetWords,
    });
    completedStages.push('SCRIPT_GENERATED');

    // 9. Storyboard Generation
    currentStage = 'AI_STORYBOARD_GENERATION';
    await updateExecutionStage({ executionId, currentStage, completedStages });
    const sbPrompt = buildStoryboardPrompt({
      request: req,
      channel,
      scenes: parsedScript.scenes,
    });
    const sbAI = await generateAICompletion({
      userId: input.userId,
      operation: 'WF13_STORYBOARD_GENERATION',
      systemPrompt: WF13_SYSTEM_PROMPT,
      userPrompt: sbPrompt,
      maxTokens: 14000,
      temperature: 0.5,
      preferredProvider: input.preferredAiProvider,
    });
    const parsedStoryboard = parseStoryboardOutput({
      aiText: sbAI.text,
      request: req,
      channel,
      scriptScenes: parsedScript.scenes,
    });
    completedStages.push('STORYBOARD_GENERATED');

    // 10. Metadata & Thumbnails
    currentStage = 'AI_METADATA_AND_THUMBNAILS';
    await updateExecutionStage({ executionId, currentStage, completedStages });
    const metaPrompt = buildMetadataPrompt({
      request: req,
      channel,
      strategy: parsedStrategy.strategy,
      keywords: parsedStrategy.keyword_research,
      scriptTitle: parsedScript.title,
      scenes: parsedScript.scenes,
    });
    const metaAI = await generateAICompletion({
      userId: input.userId,
      operation: 'WF13_METADATA_THUMBNAILS',
      systemPrompt: WF13_SYSTEM_PROMPT,
      userPrompt: metaPrompt,
      maxTokens: 7000,
      temperature: 0.6,
      preferredProvider: input.preferredAiProvider,
    });
    const parsedMeta = parseMetadataOutput({
      aiText: metaAI.text,
      request: req,
      channel,
    });
    completedStages.push('METADATA_AND_THUMBNAILS');

    // 11. Shorts Generation (when enabled & not already a Short)
    let shorts = [] as ReturnType<typeof parseShortsOutput>;
    if (req.generate_shorts && req.content_type !== 'YOUTUBE_SHORT') {
      currentStage = 'AI_SHORTS_GENERATION';
      await updateExecutionStage({ executionId, currentStage, completedStages });
      const shortsPrompt = buildShortsPrompt({
        request: req,
        channel,
        scenes: parsedScript.scenes,
      });
      const shortsAI = await generateAICompletion({
        userId: input.userId,
        operation: 'WF13_SHORTS_GENERATION',
        systemPrompt: WF13_SYSTEM_PROMPT,
        userPrompt: shortsPrompt,
        maxTokens: 5000,
        temperature: 0.7,
        preferredProvider: input.preferredAiProvider,
      });
      shorts = parseShortsOutput({
        aiText: shortsAI.text,
        requestId: req.request_id,
        scenes: parsedScript.scenes,
      });
      completedStages.push('SHORTS_GENERATED');
    }

    // 12. Build Subtitles (SRT, VTT, Transcript, Estimated Chapters)
    currentStage = 'BUILD_SUBTITLES';
    const subtitles = buildSubtitles({
      storyboard: parsedStoryboard.storyboard,
      language: req.language,
      timingSource: 'ESTIMATED_FROM_SCRIPT',
    });
    completedStages.push('SUBTITLES_BUILT');

    // 13. Quality Validation (14 checks)
    currentStage = 'QUALITY_VALIDATION';
    const quality = runQualityValidation({
      request: req,
      channel,
      script: parsedScript,
      storyboardDefaultedCount: parsedStoryboard.storyboard_defaulted_count,
      metadata: parsedMeta.metadata,
      thumbnails: parsedMeta.thumbnails,
      injectionFlags: research.injection_flags,
      shorts,
    });
    completedStages.push('QUALITY_VALIDATED');

    // 14. Production Gate (Optional External Render Service)
    currentStage = 'PRODUCTION_GATE';
    const renderOk = isValidHttpsExternalUrl(channel.video_render_provider);
    let renderJobId = '';
    let renderStatus = 'NOT_CONFIGURED';
    let productionMode: 'PACKAGE_ONLY' | 'RENDER_SUBMITTED' = 'PACKAGE_ONLY';
    const packageCode = `PKG-${req.request_id}`;

    if (renderOk) {
      try {
        const renderPayload = {
          package_ref: packageCode,
          request_id: req.request_id,
          channel_id: channel.channel_id,
          title: parsedMeta.metadata.recommended_title,
          language: req.language,
          video_style: req.video_style,
          scenes: parsedStoryboard.storyboard.map((s) => ({
            scene_number: s.scene_number,
            start_sec: s.start_sec,
            end_sec: s.end_sec,
            narration: s.narration,
            asset_type: s.asset_type,
            asset_prompt: s.asset_prompt,
            on_screen_text: s.on_screen_text,
            transition: s.transition,
          })),
          voiceover: parsedMeta.voiceover,
          captions_srt: subtitles.srt,
        };
        const renderRes = await fetch(channel.video_render_provider, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(renderPayload),
        });
        if (renderRes.ok) {
          const rJson = (await renderRes.json()) as Record<string, unknown>;
          renderJobId = String(rJson.job_id || rJson.jobId || rJson.id || '');
          renderStatus = renderJobId ? 'SUBMITTED' : 'REQUEST_FAILED_OR_NO_JOB_ID';
          if (renderJobId) productionMode = 'RENDER_SUBMITTED';
        } else {
          renderStatus = 'REQUEST_FAILED_OR_NO_JOB_ID';
        }
      } catch {
        renderStatus = 'REQUEST_FAILED_OR_NO_JOB_ID';
      }
    }
    completedStages.push('PRODUCTION_GATE');

    // 15. Final Package & Database Persistence
    currentStage = 'PERSIST_PACKAGE';
    const { token, tokenHash } = generateRandomToken(24);
    const tokenExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const finalStatus = quality.overall === 'FAIL' ? 'REVIEW_REQUIRED' : 'SCRIPT_PENDING';

    const projRow = await queryOne<{ id: string }>(
      `INSERT INTO video_projects (
         user_id, channel_id, request_id, package_code, project_name, topic,
         content_type, target_duration_minutes, actual_duration_seconds,
         production_status, production_mode, quality_status, visibility,
         approval_token_hash, approval_token_expires_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
       RETURNING id`,
      [
        input.userId,
        channel.id,
        requestDbId,
        packageCode,
        parsedMeta.metadata.recommended_title || req.topic || req.primary_keyword,
        req.topic || req.primary_keyword,
        req.content_type,
        req.target_duration_minutes,
        parsedScript.est_seconds,
        finalStatus,
        productionMode,
        quality.overall,
        channel.default_visibility,
        tokenHash,
        tokenExpiresAt.toISOString(),
      ]
    );
    const projectId = projRow!.id;

    // Script + initial version
    const scriptRow = await queryOne<{ id: string }>(
      `INSERT INTO video_scripts (user_id, project_id, title, sections, markdown, word_count, estimated_seconds, timing_source, fact_check_notes, language, tone)
       VALUES ($1,$2,$3,$4::jsonb,$5,$6,$7,$8,$9::jsonb,$10,$11)
       RETURNING id`,
      [
        input.userId,
        projectId,
        parsedScript.title,
        JSON.stringify(parsedScript.sections),
        parsedScript.markdown,
        parsedScript.word_count,
        parsedScript.est_seconds,
        parsedScript.timing_source,
        JSON.stringify(parsedScript.fact_check_notes),
        req.language,
        req.tone,
      ]
    );
    await execute(
      `INSERT INTO script_versions (user_id, script_id, version_number, title, markdown, word_count, change_note)
       VALUES ($1,$2,1,$3,$4,$5,'Initial WF-13 AI generation')`,
      [input.userId, scriptRow!.id, parsedScript.title, parsedScript.markdown, parsedScript.word_count]
    );

    // Storyboard scenes
    for (let i = 0; i < parsedStoryboard.storyboard.length; i++) {
      const sc = parsedStoryboard.storyboard[i];
      await execute(
        `INSERT INTO storyboard_scenes (user_id, project_id, scene_number, section, start_sec, end_sec, start_time, end_time, narration, visual_description, camera_direction, on_screen_text, asset_type, asset_prompt, transition, license_note, visual_source, sort_order)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
        [
          input.userId,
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

    // Asset plan rows (all strictly PROMPT_ONLY_NOT_GENERATED)
    for (const ast of parsedStoryboard.asset_plan) {
      await execute(
        `INSERT INTO generated_assets (user_id, project_id, asset_code, scene_number, asset_type, prompt, provider, asset_url, generation_status, license_info)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'','PROMPT_ONLY_NOT_GENERATED',$8)`,
        [
          input.userId,
          projectId,
          ast.asset_id,
          ast.scene_number,
          ast.asset_type,
          ast.prompt.slice(0, 1500),
          ast.provider,
          ast.license_info,
        ]
      );
    }

    // Voiceover prep
    await execute(
      `INSERT INTO voiceovers (user_id, project_id, tts_provider, language, tone, recommended_voice_profile, pace_wpm, pronunciation_notes, consistency_notes, audio_status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,'NOT_GENERATED')`,
      [
        input.userId,
        projectId,
        parsedMeta.voiceover.tts_provider,
        parsedMeta.voiceover.language,
        parsedMeta.voiceover.tone,
        parsedMeta.voiceover.recommended_voice_profile,
        parsedMeta.voiceover.pace_wpm,
        JSON.stringify(parsedMeta.voiceover.pronunciation_notes),
        parsedMeta.voiceover.consistency_notes,
      ]
    );

    // Video metadata
    await execute(
      `INSERT INTO video_metadata (user_id, project_id, title_alternatives, recommended_title, description, main_topics, primary_tags, secondary_tags, long_tail_tags, hashtags, cta_text, channel_info_line, disclosures, category_hint, primary_keyword)
       VALUES ($1,$2,$3::jsonb,$4,$5,$6::jsonb,$7::jsonb,$8::jsonb,$9::jsonb,$10::jsonb,$11,$12,$13::jsonb,$14,$15)`,
      [
        input.userId,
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

    // Thumbnails (PROMPT_ONLY_NOT_GENERATED)
    for (const th of parsedMeta.thumbnails) {
      await execute(
        `INSERT INTO thumbnails (user_id, project_id, concept_code, concept_name, main_subject, background, composition, facial_expression, main_text, typography_style, color_direction, visual_hierarchy, image_prompt, provider, generation_status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'PROMPT_ONLY_NOT_GENERATED')`,
        [
          input.userId,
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
    for (const sh of shorts) {
      await execute(
        `INSERT INTO shorts (user_id, project_id, short_code, unique_angle, hook, script, duration_class, est_seconds, title, description, caption_text, vertical_storyboard, cta, source_scene_numbers, warnings, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13,$14::jsonb,$15::jsonb,$16)`,
        [
          input.userId,
          projectId,
          sh.short_id,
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

    // Subtitles
    await execute(
      `INSERT INTO subtitles (user_id, project_id, language, srt_content, vtt_content, transcript_text, chapters_estimated, cue_count, timing_source, note)
       VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10)`,
      [
        input.userId,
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
    for (const qc of quality.checks) {
      await execute(
        `INSERT INTO quality_checks (user_id, project_id, check_name, status, detail, overall_status)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [input.userId, projectId, qc.check, qc.status, qc.detail, quality.overall]
      );
    }

    // Render job record if submitted
    if (renderJobId) {
      await execute(
        `INSERT INTO render_jobs (user_id, project_id, provider, external_job_id, status, progress_pct, started_at)
         VALUES ($1,$2,$3,$4,'SUBMITTED',10,NOW())`,
        [input.userId, projectId, channel.video_render_provider, renderJobId]
      );
    }

    // Update request status
    await execute(`UPDATE video_requests SET status = $2, updated_at = NOW() WHERE id = $1`, [
      requestDbId,
      finalStatus,
    ]);

    // Record approval request
    await execute(
      `INSERT INTO approval_requests (user_id, project_id, request_id, stage, decision, token_hash, token_expires_at, notes)
       VALUES ($1,$2,$3,'SCRIPT_REVIEW','PENDING',$4,$5,$6)`,
      [
        input.userId,
        projectId,
        requestDbId,
        tokenHash,
        tokenExpiresAt.toISOString(),
        `Quality: ${quality.overall}`,
      ]
    );

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
    const approveUrl = `${appUrl}/api/approvals/token?package=${encodeURIComponent(
      packageCode
    )}&token=${token}&action=approve_script`;
    const rejectUrl = `${appUrl}/api/approvals/token?package=${encodeURIComponent(
      packageCode
    )}&token=${token}&action=reject`;

    const productionNote =
      productionMode === 'PACKAGE_ONLY'
        ? 'No audio, images or video were generated. This is a production package: script, storyboard, asset prompts, narration, subtitles and editing notes.'
        : 'Render job submitted to the configured service. Completion must be confirmed by that service before the video is attached.';

    await createNotification({
      userId: input.userId,
      projectId,
      eventType: 'APPROVAL_REQUIRED',
      title: `Review needed: ${parsedMeta.metadata.recommended_title}`,
      message: `WF-13 generated ${parsedScript.scenes.length} scenes, ${parsedMeta.thumbnails.length} thumbnail concepts, ${shorts.length} Shorts, and quality status ${quality.overall}.`,
      actionUrl: `/projects/${projectId}`,
      recipientEmail: channel.notify_email || undefined,
      emailSubject: `[WF-13] Review needed: ${parsedMeta.metadata.recommended_title}`,
      emailHtml: buildApprovalEmailHtml({
        title: parsedMeta.metadata.recommended_title,
        packageCode,
        requestCode: req.request_id,
        channelName: channel.channel_name,
        productionMode,
        productionNote,
        scriptPreview: parsedScript.scenes
          .slice(0, 4)
          .map((s) => s.narration)
          .join(' ')
          .slice(0, 700),
        thumbnails: parsedMeta.thumbnails,
        sources: research.sources,
        qualityOverall: quality.overall,
        warnings: quality.checks.filter((x) => x.status === 'WARN' || x.status === 'FAIL'),
        approveUrl,
        rejectUrl,
      }),
    });

    completedStages.push('PACKAGE_PERSISTED_AND_NOTIFIED');
    await updateExecutionStage({
      executionId,
      currentStage: 'COMPLETED',
      completedStages,
      status: 'COMPLETED',
      projectId,
      logEntry: {
        stage: 'COMPLETED',
        packageCode,
        renderStatus,
        quality: quality.overall,
        at: new Date().toISOString(),
      },
    });

    return {
      success: true,
      requestId: requestDbId,
      requestCode: req.request_id,
      projectId,
      packageCode,
      executionId,
      status: finalStatus,
      completedStages,
    };
  } catch (err) {
    const message = (err as Error).message || 'Unknown WF-13 pipeline error';
    await logWF13Error({
      userId: input.userId,
      executionId,
      requestCode: req.request_id,
      failedNode: currentStage,
      errorMessage: message,
      recoveryStatus: 'FAILED_COMPLETED_STAGES_PRESERVED_IN_EXECUTION',
    });
    await execute(`UPDATE video_requests SET status = 'FAILED', updated_at = NOW() WHERE id = $1`, [
      requestDbId,
    ]);
    await updateExecutionStage({
      executionId,
      currentStage,
      completedStages,
      status: 'FAILED',
      errorMessage: message,
      logEntry: { stage: currentStage, error: message, at: new Date().toISOString() },
    });

    await createNotification({
      userId: input.userId,
      eventType: 'AUTOMATION_FAILED',
      title: `WF-13 pipeline failed at ${currentStage}`,
      message,
      actionUrl: `/automation`,
      recipientEmail: channel.notify_email || undefined,
      emailSubject: `[WF-13] Pipeline Failed: ${req.primary_keyword}`,
      emailHtml: `<p>Request <b>${escapeHtml(req.request_id)}</b> failed at stage <b>${escapeHtml(
        currentStage
      )}</b>: ${escapeHtml(message)}</p>`,
    });

    return {
      success: false,
      requestId: requestDbId,
      requestCode: req.request_id,
      executionId,
      status: 'FAILED',
      error: message,
      completedStages,
    };
  }
}
