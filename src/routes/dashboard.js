import { Router } from 'express';
import { AppError, asyncHandler } from '../lib/errors.js';
import {
  sanitizeText,
  validateExplanationStyle,
  validateLearningLevel,
  validatePreferredLanguage,
} from '../lib/sanitize.js';
import { buildRecommendations, MASTERY_CRITERIA } from '../services/adaptiveEngine.js';

function computeActiveDayStreak(sessions = []) {
  if (!Array.isArray(sessions) || sessions.length === 0) {
    return 0;
  }

  const daySet = new Set(
    sessions
      .map((s) => s.last_activity_at || s.started_at)
      .filter(Boolean)
      .map((ts) => new Date(ts).toISOString().slice(0, 10))
  );

  if (daySet.size === 0) return 0;

  let streak = 0;
  const cursor = new Date();
  const todayStr = cursor.toISOString().slice(0, 10);

  if (!daySet.has(todayStr)) {
    cursor.setUTCDate(cursor.getUTCDate() - 1);
    const yesterdayStr = cursor.toISOString().slice(0, 10);
    if (!daySet.has(yesterdayStr)) {
      return 0;
    }
  }

  while (true) {
    const dayStr = cursor.toISOString().slice(0, 10);
    if (!daySet.has(dayStr)) break;
    streak += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }

  return streak;
}

export function createDashboardRouter({ requireAuth, tutorService }) {
  const router = Router();

  router.get(
    '/dashboard',
    requireAuth,
    asyncHandler(async (req, res) => {
      const profile = await tutorService.ensureUserProfile(req.db, req.user);

      const [
        { data: preferences },
        { data: enrollments },
        { data: topicMastery },
        { data: sessions },
        { data: lessons },
        { data: userAchievements },
      ] = await Promise.all([
        req.db.from('learning_preferences').select('*').eq('user_id', req.user.id).maybeSingle(),
        req.db
          .from('enrollments')
          .select('id, course_id, status, enrolled_at, completed_at, courses(id, title, slug, description, difficulty_level, availability_status)')
          .eq('user_id', req.user.id),
        req.db
          .from('topic_mastery')
          .select('*')
          .eq('user_id', req.user.id)
          .order('updated_at', { ascending: false }),
        req.db
          .from('learning_sessions')
          .select('id, lesson_id, exercise_id, status, session_mode, max_turns, max_hints, learning_level_snapshot, turn_count, hints_used, duration_seconds, summary, started_at, completed_at, last_activity_at, lessons(id, title, slug, topic_slug)')
          .eq('user_id', req.user.id)
          .order('last_activity_at', { ascending: false })
          .limit(25),
        req.db
          .from('lessons')
          .select('id, course_id, title, slug, summary, difficulty_level, sequence_number, estimated_minutes, topic_slug, prerequisite_topic_slug')
          .eq('is_published', true)
          .order('sequence_number', { ascending: true }),
        req.db
          .from('user_achievements')
          .select('id, earned_at, achievements(id, slug, name, description)')
          .eq('user_id', req.user.id)
          .order('earned_at', { ascending: false }),
      ]);

      const allSessions = (sessions || []).map((s) => ({
        ...s,
        lesson_title: s.lessons?.title || 'Lesson',
      }));
      const activeSessions = allSessions.filter((s) => s.status === 'active');
      const completedSessions = allSessions.filter((s) => s.status === 'completed');

      const completedLessonIds = new Set(completedSessions.map((s) => s.lesson_id));
      const totalLessons = (lessons || []).length;
      const overallProgressPct =
        totalLessons > 0 ? Math.round((completedLessonIds.size / totalLessons) * 100) : 0;

      const masteryList = topicMastery || [];
      const strengths = masteryList.filter(
        (m) => m.mastery_status === 'Mastered' || (m.mastery_status === 'Developing' && m.mastery_score >= 65)
      );
      const needsAttention = masteryList.filter(
        (m) => m.mastery_status === 'In progress' || (m.attempts_count >= 1 && m.mastery_score < 60)
      );

      const todayStr = new Date().toISOString().slice(0, 10);
      const todayMinutes = Math.round(
        allSessions
          .filter((s) => (s.last_activity_at || s.started_at || '').slice(0, 10) === todayStr)
          .reduce((sum, s) => sum + (s.duration_seconds || 0), 0) / 60
      );

      const recommendations = buildRecommendations({
        profile,
        topicMasteryList: masteryList,
        lessons: lessons || [],
        activeSessions,
        completedSessions,
      });

      res.json({
        profile,
        preferences: preferences || {
          daily_goal_minutes: 20,
          preferred_learning_style: profile.preferred_explanation_style,
          reminder_preference: 'none',
        },
        stats: {
          enrolled_courses: (enrollments || []).length,
          completed_lessons_count: completedLessonIds.size,
          total_available_lessons: totalLessons,
          overall_progress_percent: overallProgressPct,
          total_sessions: allSessions.length,
          completed_sessions_count: completedSessions.length,
          active_sessions_count: activeSessions.length,
          mastered_topics_count: masteryList.filter((m) => m.mastery_status === 'Mastered').length,
          streak_days: computeActiveDayStreak(allSessions),
          today_minutes: todayMinutes,
          daily_goal_minutes: preferences?.daily_goal_minutes ?? 20,
        },
        enrollments: enrollments || [],
        topic_mastery: masteryList,
        strengths,
        needs_attention: needsAttention,
        active_sessions: activeSessions,
        recent_sessions: allSessions.slice(0, 10),
        recommendations,
        achievements: userAchievements || [],
        mastery_criteria: MASTERY_CRITERIA,
      });
    })
  );

  router.get(
    '/progress',
    requireAuth,
    asyncHandler(async (req, res) => {
      const [{ data: mastery }, { data: sessions }, { data: achievements }] = await Promise.all([
        req.db
          .from('topic_mastery')
          .select('*')
          .eq('user_id', req.user.id)
          .order('last_practiced_at', { ascending: false }),
        req.db
          .from('learning_sessions')
          .select('id, lesson_id, exercise_id, status, session_mode, turn_count, max_turns, hints_used, max_hints, duration_seconds, summary, started_at, completed_at, last_activity_at, lessons(id, title, slug, topic_slug)')
          .eq('user_id', req.user.id)
          .order('last_activity_at', { ascending: false })
          .limit(50),
        req.db
          .from('user_achievements')
          .select('id, earned_at, achievements(id, slug, name, description)')
          .eq('user_id', req.user.id),
      ]);

      res.json({
        topic_mastery: mastery || [],
        sessions: sessions || [],
        achievements: achievements || [],
        mastery_criteria: MASTERY_CRITERIA,
      });
    })
  );

  router.patch(
    '/profile',
    requireAuth,
    asyncHandler(async (req, res) => {
      await tutorService.ensureUserProfile(req.db, req.user);
      const updates = {};

      if (req.body?.display_name !== undefined) {
        updates.display_name = sanitizeText(req.body.display_name, {
          fieldName: 'display_name',
          minLength: 1,
          maxLength: 80,
        });
      }
      if (req.body?.learning_level !== undefined) {
        updates.learning_level = validateLearningLevel(req.body.learning_level);
      }
      if (req.body?.preferred_language !== undefined) {
        updates.preferred_language = validatePreferredLanguage(req.body.preferred_language);
      }
      if (req.body?.preferred_explanation_style !== undefined) {
        updates.preferred_explanation_style = validateExplanationStyle(req.body.preferred_explanation_style);
      }
      if (req.body?.learning_goal !== undefined) {
        updates.learning_goal = sanitizeText(req.body.learning_goal, {
          fieldName: 'learning_goal',
          minLength: 2,
          maxLength: 240,
        });
      }

      if (Object.keys(updates).length === 0) {
        throw new AppError(400, 'VALIDATION_ERROR', 'No valid profile fields provided to update.');
      }

      const { data: profile, error } = await req.db
        .from('profiles')
        .update(updates)
        .eq('id', req.user.id)
        .select('*')
        .single();

      if (error) {
        throw new AppError(500, 'PROFILE_UPDATE_FAILED', 'Could not update profile.');
      }

      if (updates.preferred_explanation_style) {
        await req.db
          .from('learning_preferences')
          .upsert(
            {
              user_id: req.user.id,
              preferred_learning_style: updates.preferred_explanation_style,
            },
            { onConflict: 'user_id' }
          );
      }

      res.json({ profile });
    })
  );

  router.patch(
    '/preferences',
    requireAuth,
    asyncHandler(async (req, res) => {
      await tutorService.ensureUserProfile(req.db, req.user);
      const updates = { user_id: req.user.id };

      if (req.body?.daily_goal_minutes !== undefined) {
        const mins = Number(req.body.daily_goal_minutes);
        if (!Number.isInteger(mins) || mins < 5 || mins > 240) {
          throw new AppError(400, 'VALIDATION_ERROR', 'daily_goal_minutes must be an integer between 5 and 240.');
        }
        updates.daily_goal_minutes = mins;
      }

      if (req.body?.preferred_learning_style !== undefined) {
        updates.preferred_learning_style = validateExplanationStyle(req.body.preferred_learning_style);
      }

      if (req.body?.reminder_preference !== undefined) {
        if (!['none', 'daily', 'weekdays'].includes(req.body.reminder_preference)) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Invalid reminder_preference.');
        }
        updates.reminder_preference = req.body.reminder_preference;
      }

      const { data: preferences, error } = await req.db
        .from('learning_preferences')
        .upsert(updates, { onConflict: 'user_id' })
        .select('*')
        .single();

      if (error) {
        throw new AppError(500, 'PREFERENCES_UPDATE_FAILED', 'Could not update learning preferences.');
      }

      if (updates.preferred_learning_style) {
        await req.db
          .from('profiles')
          .update({ preferred_explanation_style: updates.preferred_learning_style })
          .eq('id', req.user.id);
      }

      res.json({ preferences });
    })
  );

  return router;
}
