import 'dotenv/config';

const VALID_LEVELS = new Set(['beginner', 'intermediate', 'advanced']);
const VALID_LANGUAGES = new Set(['c', 'cpp', 'java', 'python', 'javascript']);
const VALID_STYLES = new Set([
  'simple',
  'step_by_step',
  'analogy',
  'code_example',
  'visual',
  'practice_first',
]);

function parsePositiveInt(value, fallback) {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function getConfig() {
  return {
    port: parsePositiveInt(process.env.PORT, 3000),
    nodeEnv: process.env.NODE_ENV || 'development',
    corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:3000',
    appBaseUrl: process.env.APP_BASE_URL || 'http://localhost:3000',
    geminiApiKey: process.env.GEMINI_API_KEY || '',
    geminiModel: process.env.GEMINI_MODEL || 'gemini-4-hydrogen',
    supabaseUrl: process.env.SUPABASE_URL || '',
    supabaseAnonKey: process.env.SUPABASE_ANON_KEY || '',
    supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
    defaultMaxTurns: parsePositiveInt(process.env.DEFAULT_MAX_TURNS, 10),
    defaultMaxHints: parsePositiveInt(process.env.DEFAULT_MAX_HINTS, 5),
    demoMaxTurns: parsePositiveInt(process.env.DEMO_MAX_TURNS, 3),
    demoMaxHints: parsePositiveInt(process.env.DEMO_MAX_HINTS, 2),
    aiRequestTimeoutMs: parsePositiveInt(process.env.AI_REQUEST_TIMEOUT_MS, 20000),
  };
}

export function isSupabaseConfigured(cfg = getConfig()) {
  return Boolean(
    cfg.supabaseUrl &&
      cfg.supabaseAnonKey &&
      cfg.supabaseUrl !== 'your_supabase_project_url' &&
      cfg.supabaseAnonKey !== 'your_supabase_publishable_or_anon_key'
  );
}

export function isAdminSupabaseConfigured(cfg = getConfig()) {
  return Boolean(
    cfg.supabaseUrl &&
      cfg.supabaseServiceRoleKey &&
      cfg.supabaseUrl !== 'your_supabase_project_url' &&
      cfg.supabaseServiceRoleKey !== 'your_server_only_service_role_key'
  );
}

export function isGeminiConfigured(cfg = getConfig()) {
  return Boolean(cfg.geminiApiKey && cfg.geminiApiKey !== 'your_gemini_api_key');
}

export { VALID_LEVELS, VALID_LANGUAGES, VALID_STYLES };
