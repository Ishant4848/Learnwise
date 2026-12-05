import { Router } from 'express';
import { AppError, asyncHandler } from '../lib/errors.js';
import { assertUuid } from '../lib/sanitize.js';

export function createSessionsRouter({ tutorService, requireAuth, aiLimiter }) {
  const router = Router();

  // Direct concept Q&A endpoint (protected + AI rate-limited)
  router.post(
    '/tutor',
    requireAuth,
    aiLimiter,
    asyncHandler(async (req, res) => {
      const lessonId = req.body?.lesson_id ? assertUuid(req.body.lesson_id, 'lesson_id') : null;
      const result = await tutorService.quickConceptTutor({
        userDb: req.db,
        user: req.user,
        question: req.body?.question,
        lessonId,
      });
      res.json(result);
    })
  );

  // Start a new persistent learning session
  router.post(
    '/learning-sessions',
    requireAuth,
    asyncHandler(async (req, res) => {
      const lessonId = assertUuid(req.body?.lesson_id, 'lesson_id');
      const exerciseId = req.body?.exercise_id ? assertUuid(req.body.exercise_id, 'exercise_id') : null;
      const sessionMode = req.body?.session_mode === 'demo' ? 'demo' : 'standard';

      const detail = await tutorService.startSession({
        userDb: req.db,
        user: req.user,
        lessonId,
        exerciseId,
        sessionMode,
      });

      res.status(201).json(detail);
    })
  );

  // List authenticated learner's sessions
  router.get(
    '/learning-sessions',
    requireAuth,
    asyncHandler(async (req, res) => {
      const { data, error } = await req.db
        .from('learning_sessions')
        .select('id, lesson_id, exercise_id, status, session_mode, max_turns, max_hints, learning_level_snapshot, explanation_style_snapshot, turn_count, hints_used, duration_seconds, summary, started_at, completed_at, last_activity_at, lessons(id, title, slug, topic_slug)')
        .eq('user_id', req.user.id)
        .order('last_activity_at', { ascending: false })
        .limit(30);

      if (error) {
        throw new AppError(500, 'SESSIONS_LOAD_FAILED', 'Unable to load your learning sessions.');
      }

      res.json({ sessions: data || [] });
    })
  );

  // Get single session with responses & hints
  router.get(
    '/learning-sessions/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const sessionId = assertUuid(req.params.id, 'session_id');
      const detail = await tutorService.getSessionDetail({
        userDb: req.db,
        userId: req.user.id,
        sessionId,
      });
      res.json(detail);
    })
  );

  // Submit a learner response (enforces turn limits & updates mastery)
  router.post(
    '/learning-sessions/:id/responses',
    requireAuth,
    aiLimiter,
    asyncHandler(async (req, res) => {
      const sessionId = assertUuid(req.params.id, 'session_id');
      const result = await tutorService.submitResponse({
        userDb: req.db,
        user: req.user,
        sessionId,
        responseText: req.body?.response_text,
      });
      res.status(201).json(result);
    })
  );

  // Request a progressive hint (enforces hint limits)
  router.post(
    '/learning-sessions/:id/hint',
    requireAuth,
    aiLimiter,
    asyncHandler(async (req, res) => {
      const sessionId = assertUuid(req.params.id, 'session_id');
      const result = await tutorService.requestHint({
        userDb: req.db,
        user: req.user,
        sessionId,
      });
      res.status(201).json(result);
    })
  );

  // Reveal full solution explanation when requested
  router.post(
    '/learning-sessions/:id/solution',
    requireAuth,
    asyncHandler(async (req, res) => {
      const sessionId = assertUuid(req.params.id, 'session_id');
      const result = await tutorService.revealSolution({
        userDb: req.db,
        user: req.user,
        sessionId,
      });
      res.json(result);
    })
  );

  // Complete session & persist AI/verified summary
  router.post(
    '/learning-sessions/:id/complete',
    requireAuth,
    aiLimiter,
    asyncHandler(async (req, res) => {
      const sessionId = assertUuid(req.params.id, 'session_id');
      const result = await tutorService.completeSession({
        userDb: req.db,
        user: req.user,
        sessionId,
      });
      res.json(result);
    })
  );

  return router;
}
