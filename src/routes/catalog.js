import { Router } from 'express';
import { AppError, asyncHandler } from '../lib/errors.js';
import { assertUuid } from '../lib/sanitize.js';
import { computeBinarySearchStep } from '../services/binarySearchEngine.js';
import { DIAGNOSTIC_QUESTIONS, evaluateDiagnosticAnswers } from '../services/adaptiveEngine.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function createCatalogRouter({ supabaseProvider, requireAuth, tutorService }) {
  const router = Router();

  router.get(
    '/subjects',
    asyncHandler(async (_req, res) => {
      const db = supabaseProvider.getPublicClient();
      const { data, error } = await db
        .from('subjects')
        .select('id, name, slug, description, icon, sort_order')
        .eq('is_published', true)
        .order('sort_order', { ascending: true });

      if (error) {
        throw new AppError(500, 'CATALOG_ERROR', 'Unable to load subjects.');
      }

      res.json({ subjects: data || [] });
    })
  );

  router.get(
    '/courses',
    asyncHandler(async (req, res) => {
      const db = supabaseProvider.getPublicClient();
      const subjectSlug = typeof req.query.subject === 'string' ? req.query.subject.trim() : '';

      let query = db
        .from('courses')
        .select('id, subject_id, title, slug, description, difficulty_level, availability_status, sort_order, subjects(id, name, slug), lessons(id, title, slug, difficulty_level, sequence_number, estimated_minutes, topic_slug)')
        .eq('is_published', true)
        .order('sort_order', { ascending: true });

      const { data, error } = await query;
      if (error) {
        throw new AppError(500, 'CATALOG_ERROR', 'Unable to load courses.');
      }

      let courses = (data || []).map((course) => ({
        ...course,
        lessons: Array.isArray(course.lessons)
          ? [...course.lessons].sort((a, b) => a.sequence_number - b.sequence_number)
          : [],
      }));

      if (subjectSlug) {
        courses = courses.filter((c) => c.subjects?.slug === subjectSlug);
      }

      res.json({ courses });
    })
  );

  router.get(
    '/courses/:id',
    asyncHandler(async (req, res) => {
      const db = supabaseProvider.getPublicClient();
      const key = String(req.params.id || '').trim();
      const column = UUID_PATTERN.test(key) ? 'id' : 'slug';

      const { data: course, error } = await db
        .from('courses')
        .select('id, subject_id, title, slug, description, difficulty_level, availability_status, subjects(id, name, slug)')
        .eq(column, key)
        .eq('is_published', true)
        .maybeSingle();

      if (error || !course) {
        throw new AppError(404, 'COURSE_NOT_FOUND', 'Course not found.');
      }

      const { data: lessons } = await db
        .from('lessons')
        .select('id, course_id, title, slug, summary, difficulty_level, sequence_number, estimated_minutes, topic_slug, prerequisite_topic_slug')
        .eq('course_id', course.id)
        .eq('is_published', true)
        .order('sequence_number', { ascending: true });

      res.json({ course, lessons: lessons || [] });
    })
  );

  router.get(
    '/lessons/:id',
    asyncHandler(async (req, res) => {
      const db = supabaseProvider.getPublicClient();
      const key = String(req.params.id || '').trim();
      const column = UUID_PATTERN.test(key) ? 'id' : 'slug';

      const { data: lesson, error } = await db
        .from('lessons')
        .select('id, course_id, title, slug, summary, content, content_by_level, difficulty_level, sequence_number, estimated_minutes, topic_slug, prerequisite_topic_slug, courses(id, title, slug, subject_id)')
        .eq(column, key)
        .eq('is_published', true)
        .maybeSingle();

      if (error || !lesson) {
        throw new AppError(404, 'LESSON_NOT_FOUND', 'Lesson not found.');
      }

      // Only public exercise metadata is queried; private solutions live in exercise_solutions
      const { data: exercises } = await db
        .from('exercises')
        .select('id, lesson_id, title, question, exercise_type, difficulty_level, starter_data, is_demo_available')
        .eq('lesson_id', lesson.id)
        .order('difficulty_level', { ascending: true });

      res.json({
        lesson,
        exercises: exercises || [],
      });
    })
  );

  router.post(
    '/courses/:id/enroll',
    requireAuth,
    asyncHandler(async (req, res) => {
      const courseId = assertUuid(req.params.id, 'course_id');

      const { data: course } = await req.db
        .from('courses')
        .select('id, title, availability_status')
        .eq('id', courseId)
        .eq('is_published', true)
        .maybeSingle();

      if (!course) {
        throw new AppError(404, 'COURSE_NOT_FOUND', 'Course not found.');
      }

      const { data: enrollment, error } = await req.db
        .from('enrollments')
        .upsert(
          {
            user_id: req.user.id,
            course_id: course.id,
            status: 'active',
          },
          { onConflict: 'user_id,course_id' }
        )
        .select('*')
        .single();

      if (error) {
        throw new AppError(500, 'ENROLL_FAILED', 'Could not enroll in course.');
      }

      res.status(201).json({ enrollment, course });
    })
  );

  router.get('/diagnostic', (_req, res) => {
    const publicQuestions = DIAGNOSTIC_QUESTIONS.map(({ id, prompt, options }) => ({
      id,
      prompt,
      options,
    }));
    res.json({ questions: publicQuestions });
  });

  router.post(
    '/diagnostic',
    requireAuth,
    asyncHandler(async (req, res) => {
      const answers = req.body?.answers;
      if (!answers || typeof answers !== 'object' || Array.isArray(answers)) {
        throw new AppError(400, 'VALIDATION_ERROR', 'answers object is required.');
      }

      await tutorService.ensureUserProfile(req.db, req.user);
      const evaluation = evaluateDiagnosticAnswers(answers);
      const applyRecommended = Boolean(req.body?.apply_recommended);

      const updates = {
        diagnostic_score: evaluation.score,
        diagnostic_recommended_level: evaluation.recommendedLevel,
        diagnostic_completed_at: new Date().toISOString(),
      };
      if (applyRecommended) {
        updates.learning_level = evaluation.recommendedLevel;
      }

      const { data: profile, error } = await req.db
        .from('profiles')
        .update(updates)
        .eq('id', req.user.id)
        .select('*')
        .single();

      if (error) {
        throw new AppError(500, 'DIAGNOSTIC_SAVE_FAILED', 'Unable to save diagnostic results.');
      }

      res.json({
        evaluation,
        profile,
      });
    })
  );

  router.post(
    '/binary-search/step',
    asyncHandler(async (req, res) => {
      const array = Array.isArray(req.body?.array) ? req.body.array : undefined;
      const target = typeof req.body?.target === 'number' ? req.body.target : undefined;
      const low = Number.isInteger(req.body?.low) ? req.body.low : 0;
      const high = Number.isInteger(req.body?.high) ? req.body.high : (array ? array.length - 1 : 8);

      const result = computeBinarySearchStep({ array, target, low, high });
      if (!result.valid) {
        throw new AppError(400, 'INVALID_ARRAY', result.reason);
      }
      res.json(result);
    })
  );

  return router;
}
