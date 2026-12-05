import { Router } from 'express';
import { getConfig, isGeminiConfigured, isSupabaseConfigured } from '../config/env.js';

export function createHealthRouter(config = getConfig()) {
  const router = Router();

  router.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'learnwise-ai-companion',
      timestamp: new Date().toISOString(),
      environment: config.nodeEnv,
      gemini_model: config.geminiModel,
      integrations: {
        supabase_configured: isSupabaseConfigured(config),
        gemini_configured: isGeminiConfigured(config),
      },
    });
  });

  return router;
}
