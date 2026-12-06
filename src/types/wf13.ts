export type ContentType =
  | 'LONG_FORM'
  | 'YOUTUBE_SHORT'
  | 'EDUCATIONAL'
  | 'TUTORIAL'
  | 'PRODUCT_REVIEW'
  | 'EXPLAINER'
  | 'DOCUMENTARY'
  | 'STORYTELLING'
  | 'NEWS_COMMENTARY'
  | 'LISTICLE';

export type VideoStyle = 'FACELESS' | 'PRESENTER_LED';
export type PublishingMode = 'DRAFT' | 'SCHEDULED' | 'PUBLISH';
export type VideoVisibility = 'PRIVATE' | 'UNLISTED' | 'PUBLIC';

export type RequestStatus =
  | 'QUEUED'
  | 'IN_PROGRESS'
  | 'RESEARCHING'
  | 'IDEA_PENDING'
  | 'SCRIPT_PENDING'
  | 'REVIEW_REQUIRED'
  | 'SCRIPT_APPROVED'
  | 'PRODUCTION_PENDING'
  | 'RENDERING'
  | 'VIDEO_READY'
  | 'APPROVED'
  | 'SCHEDULED'
  | 'PUBLISHING'
  | 'PUBLISHED'
  | 'FAILED';

export type AssetType =
  | 'STOCK_FOOTAGE'
  | 'AI_IMAGE'
  | 'AI_VIDEO'
  | 'SCREEN_RECORDING'
  | 'CHART'
  | 'ANIMATION'
  | 'TEXT_OVERLAY'
  | 'PRESENTER_FOOTAGE';

export type TransitionType = 'CUT' | 'FADE' | 'DISSOLVE' | 'SLIDE' | 'ZOOM';

export type AssetGenerationStatus =
  | 'PROMPT_ONLY_NOT_GENERATED'
  | 'GENERATION_QUEUED'
  | 'GENERATION_IN_PROGRESS'
  | 'GENERATED'
  | 'FAILED';

export type QualityCheckStatus = 'PASS' | 'WARN' | 'FAIL' | 'INFO';
export type OverallQualityStatus = 'PASS' | 'PASS_WITH_WARNINGS' | 'FAIL';

export type ApprovalStage =
  | 'IDEA_REVIEW'
  | 'STRATEGY_REVIEW'
  | 'SCRIPT_REVIEW'
  | 'STORYBOARD_REVIEW'
  | 'PRODUCTION_REVIEW'
  | 'FINAL_VIDEO_REVIEW'
  | 'PUBLISHING_APPROVAL';

export type ApprovalDecision = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CHANGES_REQUESTED';

export interface NormalizedWF13Request {
  request_id: string;
  dedupe_key: string;
  channel_id: string;
  topic: string;
  primary_keyword: string;
  content_type: ContentType;
  target_duration_minutes: number;
  language: string;
  target_audience: string;
  video_style: VideoStyle;
  tone: string;
  target_country: string;
  cta: string;
  publishing_mode: PublishingMode;
  discovery_only: boolean;
  generate_shorts: boolean;
  source: string;
}

export interface ChannelConfig {
  id: string;
  channel_id: string;
  channel_name: string;
  channel_url: string;
  youtube_channel_id: string;
  niche: string;
  target_audience: string;
  target_country: string;
  language: string;
  content_categories: string[];
  brand_voice: string;
  video_style: VideoStyle;
  avg_duration_minutes: number;
  publishing_frequency: string;
  cta_preferences: string;
  default_visibility: VideoVisibility;
  thumbnail_style: string;
  restricted_topics: string[];
  channel_keywords: string[];
  tts_provider: string;
  video_render_provider: string;
  image_provider: string;
  notify_email: string;
  active: boolean;
}

export interface ResearchSourceItem {
  id: string;
  url: string;
  title: string;
  snippet: string;
  age: string | null;
  kind: string;
  retrieved_at: string;
  injection_flagged?: boolean;
}

export interface CompetitorVideoItem {
  source_id: string;
  title: string;
  url: string;
  description_snippet: string;
  published_hint: string | null;
  public_view_count: number | null;
  duration: string | null;
  channel_name: string | null;
  data_note: string;
}

export interface IdeaDimensionScores {
  audience_relevance: number;
  topic_relevance: number;
  search_intent_alignment: number;
  channel_fit: number;
  originality_potential: number;
  production_feasibility: number;
}

export interface ScoredVideoIdea {
  idea_id: string;
  topic: string;
  content_category: string;
  search_intent: string;
  audience: string;
  trend_status: 'EMERGING' | 'EVERGREEN' | 'ESTABLISHED' | 'DECLINING' | 'UNKNOWN';
  trend_basis: string;
  source_urls: string[];
  research_timestamp: string;
  score: number;
  priority: 'HIGH' | 'MEDIUM' | 'LOW';
  dimension_scores: IdeaDimensionScores;
  reasoning: Record<string, string>;
  recommended_format: string;
  production_complexity: 'LOW' | 'MEDIUM' | 'HIGH';
}

export interface ContentStrategy {
  main_objective: string;
  target_audience: string;
  viewer_problem: string;
  main_message: string;
  unique_angle: string;
  key_takeaways: string[];
  suggested_duration_minutes: number;
  recommended_format: string;
  opening_hook_strategy: string;
  cta_strategy: string;
  supporting_source_ids: string[];
}

export interface ScriptScene {
  scene_number: number;
  section: string;
  narration: string;
  word_count: number;
  start_sec: number;
  end_sec: number;
  start_time: string;
  end_time: string;
}

export interface StoryboardScene extends ScriptScene {
  visual_description: string;
  camera_direction: string;
  on_screen_text: string;
  asset_type: AssetType;
  asset_prompt: string;
  transition: TransitionType;
  license_note: string;
  visual_source: 'AI_GENERATED_PROMPT' | 'DEFAULTED';
}

export interface AssetPlanItem {
  asset_id: string;
  scene_number: number;
  asset_type: AssetType;
  prompt: string;
  provider: string;
  asset_url: string;
  generation_status: AssetGenerationStatus;
  license_info: string;
}

export interface ThumbnailConcept {
  concept_id: string;
  concept_name: string;
  main_subject: string;
  background: string;
  composition: string;
  facial_expression: string;
  main_text: string;
  typography_style: string;
  color_direction: string;
  visual_hierarchy: string;
  image_prompt: string;
  image_url?: string;
  generation_status: AssetGenerationStatus;
}

export interface ShortDraft {
  short_id: string;
  angle: string;
  hook: string;
  source_scene_numbers: number[];
  duration_class: string;
  script: string;
  est_seconds: number;
  title: string;
  description: string;
  caption_text: string;
  vertical_storyboard: Array<{
    beat: number;
    visual: string;
    on_screen_text: string;
    seconds: number;
  }>;
  cta: string;
  warnings: string[];
  status: string;
}

export interface QualityCheckResult {
  check: string;
  status: QualityCheckStatus;
  detail: string;
}

export interface QualityReport {
  overall: OverallQualityStatus;
  checks: QualityCheckResult[];
  counts: {
    pass: number;
    warn: number;
    fail: number;
  };
  note: string;
}

export type SubscriptionPlan = 'FREE' | 'STARTER' | 'PRO' | 'BUSINESS';
