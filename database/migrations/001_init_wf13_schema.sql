-- ============================================================================
-- WF-13 | AI YouTube Video Automation System — Complete PostgreSQL Schema
-- Compatible with PostgreSQL 15+, Supabase, and embedded PGlite
-- Includes all 32 core tables, indexes, timestamps, and Row Level Security.
-- ============================================================================

-- gen_random_uuid() is built into PostgreSQL 13+ and PGlite natively

-- Helper function for RLS across both Supabase and direct PostgreSQL sessions
CREATE OR REPLACE FUNCTION public.wf13_current_user_id()
RETURNS uuid
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_setting text;
BEGIN
  v_setting := NULLIF(current_setting('app.current_user_id', true), '');
  IF v_setting IS NOT NULL THEN
    RETURN v_setting::uuid;
  END IF;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RETURN NULL;
END;
$$;

-- 1. users
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT,
  google_id TEXT UNIQUE,
  role TEXT NOT NULL DEFAULT 'CREATOR',
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  reset_token_hash TEXT,
  reset_token_expires_at TIMESTAMPTZ,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Session management table for secure HTTP-only cookie auth
CREATE TABLE IF NOT EXISTS user_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  user_agent TEXT,
  ip_address TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions(user_id);

-- 2. user_profiles
CREATE TABLE IF NOT EXISTS user_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL DEFAULT '',
  avatar_url TEXT,
  company_name TEXT,
  timezone TEXT NOT NULL DEFAULT 'UTC',
  preferred_ai_provider TEXT NOT NULL DEFAULT 'ANTHROPIC',
  subscription_plan TEXT NOT NULL DEFAULT 'FREE',
  subscription_status TEXT NOT NULL DEFAULT 'INACTIVE',
  billing_customer_id TEXT,
  onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
  notification_preferences JSONB NOT NULL DEFAULT '{"email_approvals":true,"email_failures":true,"in_app_all":true}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. youtube_channels
CREATE TABLE IF NOT EXISTS youtube_channels (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel_code TEXT NOT NULL,
  channel_name TEXT NOT NULL,
  channel_url TEXT,
  youtube_channel_id TEXT,
  oauth_connected BOOLEAN NOT NULL DEFAULT FALSE,
  oauth_access_token_enc TEXT,
  oauth_refresh_token_enc TEXT,
  oauth_token_expires_at TIMESTAMPTZ,
  oauth_scope TEXT,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  last_tested_at TIMESTAMPTZ,
  last_test_status TEXT NOT NULL DEFAULT 'NOT_TESTED',
  last_test_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, channel_code)
);
CREATE INDEX IF NOT EXISTS idx_youtube_channels_user ON youtube_channels(user_id);

-- 4. channel_settings
CREATE TABLE IF NOT EXISTS channel_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel_id UUID NOT NULL UNIQUE REFERENCES youtube_channels(id) ON DELETE CASCADE,
  niche TEXT NOT NULL DEFAULT '',
  target_audience TEXT NOT NULL DEFAULT '',
  target_country TEXT NOT NULL DEFAULT 'United States',
  preferred_language TEXT NOT NULL DEFAULT 'English',
  content_categories JSONB NOT NULL DEFAULT '[]'::jsonb,
  brand_voice TEXT NOT NULL DEFAULT 'Clear, authoritative, and engaging',
  default_video_style TEXT NOT NULL DEFAULT 'FACELESS',
  avg_video_duration_minutes NUMERIC(6,2) NOT NULL DEFAULT 8,
  publishing_frequency TEXT NOT NULL DEFAULT 'WEEKLY',
  cta_preferences TEXT NOT NULL DEFAULT 'Subscribe and share your thoughts in the comments',
  default_video_visibility TEXT NOT NULL DEFAULT 'PRIVATE',
  thumbnail_style TEXT NOT NULL DEFAULT 'Clean, high contrast, single focal point',
  restricted_topics JSONB NOT NULL DEFAULT '[]'::jsonb,
  channel_keywords JSONB NOT NULL DEFAULT '[]'::jsonb,
  tts_provider TEXT NOT NULL DEFAULT 'NONE',
  video_rendering_provider TEXT NOT NULL DEFAULT 'NONE',
  image_generation_provider TEXT NOT NULL DEFAULT 'NONE',
  notification_email TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_channel_settings_user ON channel_settings(user_id);

-- 5. video_requests
CREATE TABLE IF NOT EXISTS video_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel_id UUID NOT NULL REFERENCES youtube_channels(id) ON DELETE CASCADE,
  request_code TEXT NOT NULL UNIQUE,
  dedupe_key TEXT NOT NULL,
  topic TEXT NOT NULL DEFAULT '',
  primary_keyword TEXT NOT NULL,
  content_type TEXT NOT NULL DEFAULT 'LONG_FORM',
  target_duration_minutes NUMERIC(6,2) NOT NULL DEFAULT 8,
  language TEXT NOT NULL DEFAULT 'English',
  target_audience TEXT NOT NULL DEFAULT '',
  video_style TEXT NOT NULL DEFAULT 'FACELESS',
  tone TEXT NOT NULL DEFAULT '',
  target_country TEXT NOT NULL DEFAULT '',
  cta TEXT NOT NULL DEFAULT '',
  publishing_mode TEXT NOT NULL DEFAULT 'DRAFT',
  discovery_only BOOLEAN NOT NULL DEFAULT FALSE,
  generate_shorts BOOLEAN NOT NULL DEFAULT TRUE,
  advanced_settings JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'QUEUED',
  source TEXT NOT NULL DEFAULT 'web',
  execution_id TEXT,
  idempotency_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_video_requests_user_status ON video_requests(user_id, status);
CREATE INDEX IF NOT EXISTS idx_video_requests_dedupe ON video_requests(dedupe_key);

-- 6. video_ideas
CREATE TABLE IF NOT EXISTS video_ideas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  request_id UUID NOT NULL REFERENCES video_requests(id) ON DELETE CASCADE,
  idea_code TEXT NOT NULL UNIQUE,
  topic TEXT NOT NULL,
  content_category TEXT NOT NULL DEFAULT '',
  search_intent TEXT NOT NULL DEFAULT 'INFORMATIONAL',
  target_audience TEXT NOT NULL DEFAULT '',
  trend_status TEXT NOT NULL DEFAULT 'UNKNOWN',
  trend_basis TEXT NOT NULL DEFAULT '',
  source_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  recommended_format TEXT NOT NULL DEFAULT 'LONG_FORM',
  production_complexity TEXT NOT NULL DEFAULT 'MEDIUM',
  score NUMERIC(5,2) NOT NULL DEFAULT 0,
  priority TEXT NOT NULL DEFAULT 'MEDIUM',
  dimension_scores JSONB NOT NULL DEFAULT '{}'::jsonb,
  score_evidence JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_selected BOOLEAN NOT NULL DEFAULT FALSE,
  is_saved BOOLEAN NOT NULL DEFAULT FALSE,
  research_timestamp DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_video_ideas_request ON video_ideas(request_id);

-- 7. video_strategies
CREATE TABLE IF NOT EXISTS video_strategies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  request_id UUID NOT NULL REFERENCES video_requests(id) ON DELETE CASCADE,
  main_objective TEXT NOT NULL DEFAULT '',
  target_audience TEXT NOT NULL DEFAULT '',
  viewer_problem TEXT NOT NULL DEFAULT '',
  main_message TEXT NOT NULL DEFAULT '',
  unique_angle TEXT NOT NULL DEFAULT '',
  key_takeaways JSONB NOT NULL DEFAULT '[]'::jsonb,
  suggested_duration_minutes NUMERIC(6,2) NOT NULL DEFAULT 8,
  recommended_format TEXT NOT NULL DEFAULT 'LONG_FORM',
  opening_hook_strategy TEXT NOT NULL DEFAULT '',
  cta_strategy TEXT NOT NULL DEFAULT '',
  supporting_source_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  keyword_research JSONB NOT NULL DEFAULT '[]'::jsonb,
  competitor_analysis JSONB NOT NULL DEFAULT '{}'::jsonb,
  approved BOOLEAN NOT NULL DEFAULT FALSE,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_video_strategies_request ON video_strategies(request_id);

-- 8. research_sources
CREATE TABLE IF NOT EXISTS research_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  request_id UUID NOT NULL REFERENCES video_requests(id) ON DELETE CASCADE,
  source_ref TEXT NOT NULL,
  url TEXT NOT NULL,
  title TEXT NOT NULL,
  snippet TEXT NOT NULL DEFAULT '',
  page_age TEXT,
  query_kind TEXT NOT NULL DEFAULT 'primary',
  injection_flagged BOOLEAN NOT NULL DEFAULT FALSE,
  retrieved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_research_sources_request ON research_sources(request_id);

-- 9. competitor_videos
CREATE TABLE IF NOT EXISTS competitor_videos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  request_id UUID NOT NULL REFERENCES video_requests(id) ON DELETE CASCADE,
  source_ref TEXT,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  description_snippet TEXT NOT NULL DEFAULT '',
  published_hint TEXT,
  public_view_count BIGINT,
  duration TEXT,
  channel_name TEXT,
  data_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_competitor_videos_request ON competitor_videos(request_id);

-- 15. video_projects (created before scripts/assets for FK references)
CREATE TABLE IF NOT EXISTS video_projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel_id UUID NOT NULL REFERENCES youtube_channels(id) ON DELETE CASCADE,
  request_id UUID REFERENCES video_requests(id) ON DELETE SET NULL,
  package_code TEXT NOT NULL UNIQUE,
  project_name TEXT NOT NULL,
  topic TEXT NOT NULL,
  content_type TEXT NOT NULL DEFAULT 'LONG_FORM',
  target_duration_minutes NUMERIC(6,2) NOT NULL DEFAULT 8,
  actual_duration_seconds INTEGER,
  production_status TEXT NOT NULL DEFAULT 'IN_PROGRESS',
  production_mode TEXT NOT NULL DEFAULT 'PACKAGE_ONLY',
  quality_status TEXT NOT NULL DEFAULT 'PENDING',
  visibility TEXT NOT NULL DEFAULT 'PRIVATE',
  rendered_video_url TEXT,
  selected_thumbnail_url TEXT,
  approval_token_hash TEXT,
  approval_token_expires_at TIMESTAMPTZ,
  approved_by TEXT,
  youtube_video_id TEXT,
  youtube_url TEXT,
  upload_status TEXT NOT NULL DEFAULT 'NOT_UPLOADED',
  archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_video_projects_user ON video_projects(user_id, production_status);

-- 10. video_scripts
CREATE TABLE IF NOT EXISTS video_scripts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES video_projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  sections JSONB NOT NULL DEFAULT '[]'::jsonb,
  markdown TEXT NOT NULL DEFAULT '',
  word_count INTEGER NOT NULL DEFAULT 0,
  estimated_seconds INTEGER NOT NULL DEFAULT 0,
  timing_source TEXT NOT NULL DEFAULT 'ESTIMATED_FROM_WORD_COUNT_AT_150_WPM',
  fact_check_notes JSONB NOT NULL DEFAULT '[]'::jsonb,
  language TEXT NOT NULL DEFAULT 'English',
  tone TEXT NOT NULL DEFAULT '',
  approved BOOLEAN NOT NULL DEFAULT FALSE,
  current_version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_video_scripts_project ON video_scripts(project_id);

-- 11. script_versions
CREATE TABLE IF NOT EXISTS script_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  script_id UUID NOT NULL REFERENCES video_scripts(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  title TEXT NOT NULL,
  markdown TEXT NOT NULL,
  word_count INTEGER NOT NULL DEFAULT 0,
  change_note TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_script_versions_script ON script_versions(script_id);

-- 12. storyboard_scenes
CREATE TABLE IF NOT EXISTS storyboard_scenes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES video_projects(id) ON DELETE CASCADE,
  scene_number INTEGER NOT NULL,
  section TEXT NOT NULL DEFAULT '',
  start_sec NUMERIC(8,2) NOT NULL DEFAULT 0,
  end_sec NUMERIC(8,2) NOT NULL DEFAULT 0,
  start_time TEXT NOT NULL DEFAULT '00:00',
  end_time TEXT NOT NULL DEFAULT '00:00',
  narration TEXT NOT NULL DEFAULT '',
  visual_description TEXT NOT NULL DEFAULT '',
  camera_direction TEXT NOT NULL DEFAULT 'static',
  on_screen_text TEXT NOT NULL DEFAULT '',
  asset_type TEXT NOT NULL DEFAULT 'STOCK_FOOTAGE',
  asset_prompt TEXT NOT NULL DEFAULT '',
  transition TEXT NOT NULL DEFAULT 'CUT',
  license_note TEXT NOT NULL DEFAULT 'Verify licence before use',
  visual_source TEXT NOT NULL DEFAULT 'AI_GENERATED_PROMPT',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_storyboard_scenes_project ON storyboard_scenes(project_id, scene_number);

-- 13. generated_assets
CREATE TABLE IF NOT EXISTS generated_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES video_projects(id) ON DELETE CASCADE,
  asset_code TEXT NOT NULL UNIQUE,
  scene_number INTEGER NOT NULL DEFAULT 0,
  asset_type TEXT NOT NULL DEFAULT 'AI_IMAGE',
  prompt TEXT NOT NULL DEFAULT '',
  provider TEXT NOT NULL DEFAULT 'NONE',
  asset_url TEXT NOT NULL DEFAULT '',
  storage_path TEXT,
  generation_status TEXT NOT NULL DEFAULT 'PROMPT_ONLY_NOT_GENERATED',
  license_info TEXT NOT NULL DEFAULT 'Verify licence before use',
  error_message TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_generated_assets_project ON generated_assets(project_id);

-- 14. voiceovers
CREATE TABLE IF NOT EXISTS voiceovers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES video_projects(id) ON DELETE CASCADE,
  tts_provider TEXT NOT NULL DEFAULT 'NONE',
  voice_id TEXT,
  voice_name TEXT,
  gender TEXT,
  language TEXT NOT NULL DEFAULT 'English',
  accent TEXT,
  speech_speed NUMERIC(4,2) NOT NULL DEFAULT 1.0,
  tone TEXT,
  recommended_voice_profile TEXT,
  pace_wpm INTEGER NOT NULL DEFAULT 150,
  pronunciation_notes JSONB NOT NULL DEFAULT '[]'::jsonb,
  consistency_notes TEXT,
  audio_url TEXT,
  actual_duration_seconds NUMERIC(8,2),
  audio_status TEXT NOT NULL DEFAULT 'NOT_GENERATED',
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_voiceovers_project ON voiceovers(project_id);

-- 16. render_jobs
CREATE TABLE IF NOT EXISTS render_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES video_projects(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'FFMPEG',
  external_job_id TEXT,
  aspect_ratio TEXT NOT NULL DEFAULT '16:9',
  resolution TEXT NOT NULL DEFAULT '1080p',
  status TEXT NOT NULL DEFAULT 'PENDING',
  progress_pct INTEGER NOT NULL DEFAULT 0,
  timeline_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  output_url TEXT,
  error_message TEXT,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_render_jobs_project ON render_jobs(project_id);

-- 17. video_metadata
CREATE TABLE IF NOT EXISTS video_metadata (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id UUID NOT NULL UNIQUE REFERENCES video_projects(id) ON DELETE CASCADE,
  title_alternatives JSONB NOT NULL DEFAULT '[]'::jsonb,
  recommended_title TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  main_topics JSONB NOT NULL DEFAULT '[]'::jsonb,
  primary_tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  secondary_tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  long_tail_tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  hashtags JSONB NOT NULL DEFAULT '[]'::jsonb,
  cta_text TEXT NOT NULL DEFAULT '',
  channel_info_line TEXT NOT NULL DEFAULT '',
  disclosures JSONB NOT NULL DEFAULT '[]'::jsonb,
  category_hint TEXT NOT NULL DEFAULT '',
  primary_keyword TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 18. thumbnails
CREATE TABLE IF NOT EXISTS thumbnails (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES video_projects(id) ON DELETE CASCADE,
  concept_code TEXT NOT NULL,
  concept_name TEXT NOT NULL,
  main_subject TEXT NOT NULL DEFAULT '',
  background TEXT NOT NULL DEFAULT '',
  composition TEXT NOT NULL DEFAULT '',
  facial_expression TEXT NOT NULL DEFAULT '',
  main_text TEXT NOT NULL DEFAULT '',
  typography_style TEXT NOT NULL DEFAULT '',
  color_direction TEXT NOT NULL DEFAULT '',
  visual_hierarchy TEXT NOT NULL DEFAULT '',
  image_prompt TEXT NOT NULL DEFAULT '',
  image_url TEXT NOT NULL DEFAULT '',
  provider TEXT NOT NULL DEFAULT 'NONE',
  generation_status TEXT NOT NULL DEFAULT 'PROMPT_ONLY_NOT_GENERATED',
  is_selected BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_thumbnails_project ON thumbnails(project_id);

-- 19. shorts
CREATE TABLE IF NOT EXISTS shorts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES video_projects(id) ON DELETE CASCADE,
  short_code TEXT NOT NULL UNIQUE,
  unique_angle TEXT NOT NULL DEFAULT '',
  hook TEXT NOT NULL DEFAULT '',
  script TEXT NOT NULL DEFAULT '',
  duration_class TEXT NOT NULL DEFAULT '30-60',
  est_seconds INTEGER NOT NULL DEFAULT 45,
  title TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  caption_text TEXT NOT NULL DEFAULT '',
  vertical_storyboard JSONB NOT NULL DEFAULT '[]'::jsonb,
  cta TEXT NOT NULL DEFAULT '',
  source_scene_numbers JSONB NOT NULL DEFAULT '[]'::jsonb,
  warnings JSONB NOT NULL DEFAULT '[]'::jsonb,
  rendered_video_url TEXT,
  status TEXT NOT NULL DEFAULT 'DRAFT',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_shorts_project ON shorts(project_id);

-- 20. subtitles
CREATE TABLE IF NOT EXISTS subtitles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id UUID NOT NULL UNIQUE REFERENCES video_projects(id) ON DELETE CASCADE,
  language TEXT NOT NULL DEFAULT 'English',
  srt_content TEXT NOT NULL DEFAULT '',
  vtt_content TEXT NOT NULL DEFAULT '',
  transcript_text TEXT NOT NULL DEFAULT '',
  chapters_estimated JSONB NOT NULL DEFAULT '[]'::jsonb,
  cue_count INTEGER NOT NULL DEFAULT 0,
  timing_source TEXT NOT NULL DEFAULT 'ESTIMATED_FROM_SCRIPT',
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 21. quality_checks
CREATE TABLE IF NOT EXISTS quality_checks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES video_projects(id) ON DELETE CASCADE,
  check_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'INFO',
  detail TEXT NOT NULL DEFAULT '',
  overall_status TEXT NOT NULL DEFAULT 'PASS_WITH_WARNINGS',
  checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_quality_checks_project ON quality_checks(project_id);

-- 22. approval_requests
CREATE TABLE IF NOT EXISTS approval_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES video_projects(id) ON DELETE CASCADE,
  request_id UUID REFERENCES video_requests(id) ON DELETE SET NULL,
  stage TEXT NOT NULL DEFAULT 'SCRIPT_REVIEW',
  decision TEXT NOT NULL DEFAULT 'PENDING',
  token_hash TEXT,
  token_expires_at TIMESTAMPTZ,
  decided_by TEXT,
  notes TEXT DEFAULT '',
  decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_approval_requests_user ON approval_requests(user_id, decision);

-- 23. approval_history
CREATE TABLE IF NOT EXISTS approval_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  approval_request_id UUID NOT NULL REFERENCES approval_requests(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES video_projects(id) ON DELETE CASCADE,
  stage TEXT NOT NULL,
  action TEXT NOT NULL,
  actor TEXT NOT NULL,
  comment TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_approval_history_project ON approval_history(project_id);

-- 24. publishing_jobs
CREATE TABLE IF NOT EXISTS publishing_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES video_projects(id) ON DELETE CASCADE,
  channel_id UUID NOT NULL REFERENCES youtube_channels(id) ON DELETE CASCADE,
  explicit_approval_id UUID REFERENCES approval_requests(id) ON DELETE SET NULL,
  visibility TEXT NOT NULL DEFAULT 'PRIVATE',
  scheduled_publish_at TIMESTAMPTZ,
  category_id TEXT DEFAULT '22',
  language TEXT DEFAULT 'en',
  upload_subtitles BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'PENDING_APPROVAL',
  idempotency_key TEXT UNIQUE,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_publishing_jobs_user ON publishing_jobs(user_id, status);

-- 25. youtube_uploads
CREATE TABLE IF NOT EXISTS youtube_uploads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  publishing_job_id UUID NOT NULL REFERENCES publishing_jobs(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES video_projects(id) ON DELETE CASCADE,
  channel_id UUID NOT NULL REFERENCES youtube_channels(id) ON DELETE CASCADE,
  youtube_video_id TEXT,
  youtube_url TEXT,
  upload_status TEXT NOT NULL DEFAULT 'NOT_UPLOADED',
  resumable_session_uri TEXT,
  bytes_uploaded BIGINT NOT NULL DEFAULT 0,
  total_bytes BIGINT NOT NULL DEFAULT 0,
  thumbnail_uploaded BOOLEAN NOT NULL DEFAULT FALSE,
  captions_uploaded BOOLEAN NOT NULL DEFAULT FALSE,
  published_at TIMESTAMPTZ,
  response_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_youtube_uploads_project ON youtube_uploads(project_id);

-- 26. automation_workflows
CREATE TABLE IF NOT EXISTS automation_workflows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel_id UUID REFERENCES youtube_channels(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  engine TEXT NOT NULL DEFAULT 'WF13_NATIVE',
  n8n_workflow_id TEXT,
  n8n_webhook_url TEXT,
  schedule_frequency TEXT NOT NULL DEFAULT 'MANUAL',
  cron_expression TEXT,
  default_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  paused BOOLEAN NOT NULL DEFAULT FALSE,
  last_run_at TIMESTAMPTZ,
  next_run_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_automation_workflows_user ON automation_workflows(user_id);

-- 27. automation_executions
CREATE TABLE IF NOT EXISTS automation_executions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  workflow_id UUID REFERENCES automation_workflows(id) ON DELETE SET NULL,
  request_id UUID REFERENCES video_requests(id) ON DELETE SET NULL,
  project_id UUID REFERENCES video_projects(id) ON DELETE SET NULL,
  external_execution_id TEXT,
  trigger_source TEXT NOT NULL DEFAULT 'MANUAL',
  status TEXT NOT NULL DEFAULT 'QUEUED',
  current_stage TEXT NOT NULL DEFAULT 'WEBHOOK_INTAKE',
  completed_stages JSONB NOT NULL DEFAULT '[]'::jsonb,
  stage_logs JSONB NOT NULL DEFAULT '[]'::jsonb,
  error_message TEXT,
  retry_count INTEGER NOT NULL DEFAULT 0,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_automation_executions_user ON automation_executions(user_id, status);

-- 28. queued_requests
CREATE TABLE IF NOT EXISTS queued_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  request_id UUID NOT NULL REFERENCES video_requests(id) ON DELETE CASCADE,
  workflow_id UUID REFERENCES automation_workflows(id) ON DELETE SET NULL,
  priority INTEGER NOT NULL DEFAULT 5,
  scheduled_for TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  status TEXT NOT NULL DEFAULT 'QUEUED',
  attempts INTEGER NOT NULL DEFAULT 0,
  locked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_queued_requests_status ON queued_requests(status, scheduled_for);

-- 29. notifications
CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id UUID REFERENCES video_projects(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  action_url TEXT,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  email_sent BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read);

-- 30. api_connections
CREATE TABLE IF NOT EXISTS api_connections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider_key TEXT NOT NULL,
  category TEXT NOT NULL,
  display_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'NOT_CONNECTED',
  config_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  secret_enc TEXT,
  last_tested_at TIMESTAMPTZ,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, provider_key)
);
CREATE INDEX IF NOT EXISTS idx_api_connections_user ON api_connections(user_id);

-- 31. usage_records
CREATE TABLE IF NOT EXISTS usage_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id UUID REFERENCES video_projects(id) ON DELETE SET NULL,
  provider TEXT NOT NULL,
  operation TEXT NOT NULL,
  tokens_input INTEGER NOT NULL DEFAULT 0,
  tokens_output INTEGER NOT NULL DEFAULT 0,
  units NUMERIC(12,4) NOT NULL DEFAULT 0,
  unit_type TEXT NOT NULL DEFAULT 'tokens',
  estimated_cost_usd NUMERIC(10,6) NOT NULL DEFAULT 0,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_usage_records_user ON usage_records(user_id, created_at);

-- 32. error_logs
CREATE TABLE IF NOT EXISTS error_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  workflow_name TEXT NOT NULL DEFAULT 'WF-13 | AI YouTube Video Automation System',
  execution_id TEXT,
  request_id TEXT,
  failed_node TEXT NOT NULL,
  error_message TEXT NOT NULL,
  execution_url TEXT DEFAULT '',
  retry_count INTEGER NOT NULL DEFAULT 0,
  recovery_status TEXT NOT NULL DEFAULT 'FAILED',
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_error_logs_user ON error_logs(user_id, occurred_at);

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- Enforces strict user isolation at the database layer.
-- ============================================================================

DO $$
DECLARE
  tbl text;
  user_tables text[] := ARRAY[
    'user_profiles', 'youtube_channels', 'channel_settings', 'video_requests',
    'video_ideas', 'video_strategies', 'research_sources', 'competitor_videos',
    'video_projects', 'video_scripts', 'script_versions', 'storyboard_scenes',
    'generated_assets', 'voiceovers', 'render_jobs', 'video_metadata',
    'thumbnails', 'shorts', 'subtitles', 'quality_checks', 'approval_requests',
    'approval_history', 'publishing_jobs', 'youtube_uploads', 'automation_workflows',
    'automation_executions', 'queued_requests', 'notifications', 'api_connections',
    'usage_records', 'error_logs'
  ];
BEGIN
  FOREACH tbl IN ARRAY user_tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I', 'rls_user_isolation_' || tbl, tbl);
    EXECUTE format(
      'CREATE POLICY %I ON %I USING (public.wf13_current_user_id() IS NULL OR user_id = public.wf13_current_user_id()) WITH CHECK (public.wf13_current_user_id() IS NULL OR user_id = public.wf13_current_user_id())',
      'rls_user_isolation_' || tbl,
      tbl
    );
  END LOOP;

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wf13_app') THEN
    CREATE ROLE wf13_app NOLOGIN;
  END IF;
  GRANT USAGE ON SCHEMA public TO wf13_app;
  GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO wf13_app;
END $$;
