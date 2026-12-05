import { getConfig, isAdminSupabaseConfigured } from '../config/env.js';
import { AppError } from '../lib/errors.js';
import { sanitizeText } from '../lib/sanitize.js';
import { evaluateLearnerAttempt, getServerFallbackSolution } from './binarySearchEngine.js';
import { calculateMasteryUpdate } from './adaptiveEngine.js';

export function createTutorService({ supabaseProvider, geminiService, config = getConfig() }) {
  async function ensureUserProfile(userDb, user) {
    const { data: existing, error: selectErr } = await userDb
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .maybeSingle();

    if (selectErr) {
      throw new AppError(500, 'PROFILE_LOAD_FAILED', 'Unable to load your learner profile.');
    }

    if (existing) {
      return existing;
    }

    const fallbackName =
      user.user_metadata?.display_name ||
      (user.email ? user.email.split('@')[0] : 'Learner');

    const { data: created, error: insertErr } = await userDb
      .from('profiles')
      .upsert(
        {
          id: user.id,
          display_name: fallbackName,
        },
        { onConflict: 'id' }
      )
      .select('*')
      .single();

    if (insertErr) {
      throw new AppError(500, 'PROFILE_CREATE_FAILED', 'Unable to initialize your learner profile.');
    }

    await userDb
      .from('learning_preferences')
      .upsert({ user_id: user.id }, { onConflict: 'user_id' });

    return created;
  }

  async function getPrivateExerciseSolution(exerciseId) {
    if (!exerciseId) {
      return null;
    }
    if (!isAdminSupabaseConfigured(config)) {
      return getServerFallbackSolution(exerciseId);
    }
    const adminDb = supabaseProvider.getAdminClient();
    const { data, error } = await adminDb
      .from('exercise_solutions')
      .select('exercise_id, expected_answer, evaluation_config, hint_templates, solution_explanation')
      .eq('exercise_id', exerciseId)
      .maybeSingle();

    if (error || !data) {
      return getServerFallbackSolution(exerciseId);
    }
    return data;
  }

  async function maybeAwardAchievements(userDb, userId, context = {}) {
    const { data: allAchievements } = await userDb.from('achievements').select('*');
    if (!Array.isArray(allAchievements) || allAchievements.length === 0) {
      return [];
    }

    const { data: earnedRows } = await userDb
      .from('user_achievements')
      .select('achievement_id')
      .eq('user_id', userId);

    const earnedIds = new Set((earnedRows || []).map((r) => r.achievement_id));
    const newlyEarned = [];

    for (const ach of allAchievements) {
      if (earnedIds.has(ach.id)) continue;
      const criteria = ach.criteria || {};
      let qualifies = false;

      if (criteria.min_completed_sessions && context.completedSessionsCount >= criteria.min_completed_sessions) {
        qualifies = true;
      }
      if (
        criteria.topic_slug &&
        context.topicSlug === criteria.topic_slug &&
        context.isCorrect === true
      ) {
        qualifies = true;
      }
      if (
        criteria.correct_without_hints &&
        context.isCorrect === true &&
        context.hintsUsed === 0
      ) {
        qualifies = true;
      }
      if (
        criteria.min_mastered_topics &&
        context.masteryStatus === 'Mastered'
      ) {
        qualifies = true;
      }

      if (qualifies) {
        const { error } = await userDb
          .from('user_achievements')
          .insert({ user_id: userId, achievement_id: ach.id });
        if (!error) {
          newlyEarned.push(ach);
        }
      }
    }

    return newlyEarned;
  }

  async function startSession({ userDb, user, lessonId, exerciseId = null, sessionMode = 'standard' }) {
    const profile = await ensureUserProfile(userDb, user);

    const { data: lesson, error: lessonErr } = await userDb
      .from('lessons')
      .select('*, courses(id, title, slug, subject_id)')
      .eq('id', lessonId)
      .eq('is_published', true)
      .maybeSingle();

    if (lessonErr || !lesson) {
      throw new AppError(404, 'LESSON_NOT_FOUND', 'The requested lesson could not be found.');
    }

    const { data: exercises } = await userDb
      .from('exercises')
      .select('*')
      .eq('lesson_id', lesson.id)
      .order('created_at', { ascending: true });

    let chosenExercise = null;
    if (exerciseId) {
      chosenExercise = (exercises || []).find((ex) => ex.id === exerciseId) || null;
      if (!chosenExercise) {
        throw new AppError(404, 'EXERCISE_NOT_FOUND', 'The selected exercise does not belong to this lesson.');
      }
    } else if (Array.isArray(exercises) && exercises.length > 0) {
      chosenExercise =
        exercises.find((ex) => ex.difficulty_level === profile.learning_level) || exercises[0];
    }

    const mode = sessionMode === 'demo' ? 'demo' : 'standard';
    const maxTurns = mode === 'demo' ? config.demoMaxTurns : config.defaultMaxTurns;
    const maxHints = mode === 'demo' ? config.demoMaxHints : config.defaultMaxHints;

    // Auto-enroll in course when starting a session
    await userDb
      .from('enrollments')
      .upsert(
        {
          user_id: user.id,
          course_id: lesson.course_id,
          status: 'active',
        },
        { onConflict: 'user_id,course_id' }
      );

    const { data: session, error: sessionErr } = await userDb
      .from('learning_sessions')
      .insert({
        user_id: user.id,
        lesson_id: lesson.id,
        exercise_id: chosenExercise?.id || null,
        status: 'active',
        session_mode: mode,
        max_turns: maxTurns,
        max_hints: maxHints,
        learning_level_snapshot: profile.learning_level,
        explanation_style_snapshot: profile.preferred_explanation_style,
        preferred_language_snapshot: profile.preferred_language,
        turn_count: 0,
        hints_used: 0,
      })
      .select('*')
      .single();

    if (sessionErr || !session) {
      throw new AppError(500, 'SESSION_CREATE_FAILED', 'Unable to start a learning session.');
    }

    return {
      session,
      lesson,
      exercise: chosenExercise,
      responses: [],
      hints: [],
    };
  }

  async function getSessionDetail({ userDb, userId, sessionId }) {
    const { data: session, error } = await userDb
      .from('learning_sessions')
      .select('*')
      .eq('id', sessionId)
      .eq('user_id', userId)
      .maybeSingle();

    if (error || !session) {
      throw new AppError(404, 'SESSION_NOT_FOUND', 'Learning session not found.');
    }

    const [{ data: lesson }, { data: exercise }, { data: responses }, { data: hints }] = await Promise.all([
      userDb.from('lessons').select('*, courses(id, title, slug)').eq('id', session.lesson_id).maybeSingle(),
      session.exercise_id
        ? userDb.from('exercises').select('*').eq('id', session.exercise_id).maybeSingle()
        : Promise.resolve({ data: null }),
      userDb
        .from('learner_responses')
        .select('*')
        .eq('session_id', session.id)
        .eq('user_id', userId)
        .order('attempt_number', { ascending: true }),
      userDb
        .from('session_hints')
        .select('*')
        .eq('session_id', session.id)
        .eq('user_id', userId)
        .order('hint_number', { ascending: true }),
    ]);

    return {
      session,
      lesson,
      exercise,
      responses: responses || [],
      hints: hints || [],
    };
  }

  async function submitResponse({ userDb, user, sessionId, responseText }) {
    const cleanedResponse = sanitizeText(responseText, {
      fieldName: 'response_text',
      minLength: 1,
      maxLength: 2000,
    });

    const detail = await getSessionDetail({ userDb, userId: user.id, sessionId });
    const { session, lesson, exercise, responses } = detail;

    if (session.status !== 'active') {
      throw new AppError(
        409,
        'SESSION_CLOSED',
        'This learning session is already completed. Start a new session to keep practicing.'
      );
    }

    if (session.turn_count >= session.max_turns) {
      throw new AppError(
        409,
        'TURN_LIMIT_REACHED',
        `You have reached the maximum of ${session.max_turns} turns for this ${session.session_mode} session. View the solution or complete the session to generate your summary.`
      );
    }

    const solutionData = await getPrivateExerciseSolution(exercise?.id);
    const deterministicResult = evaluateLearnerAttempt(
      cleanedResponse,
      solutionData?.evaluation_config || {}
    );

    const attemptNumber = session.turn_count + 1;

    let aiFeedback = null;
    let aiStatus = 'ok';
    let aiWarning = null;

    try {
      aiFeedback = await geminiService.generateTutorFeedback({
        lesson,
        exercise: exercise || { title: lesson.title, question: lesson.summary },
        learnerResponse: cleanedResponse,
        deterministicResult,
        learningLevel: session.learning_level_snapshot,
        explanationStyle: session.explanation_style_snapshot,
        preferredLanguage: session.preferred_language_snapshot,
        previousTurns: responses,
        hintsUsed: session.hints_used,
        maxHints: session.max_hints,
        turnNumber: attemptNumber,
        maxTurns: session.max_turns,
      });
    } catch (err) {
      // If deterministic verification ran, preserve objective feedback and warn cleanly instead of failing the turn
      if (deterministicResult.verified) {
        aiStatus = 'fallback';
        aiWarning = err.message;
        aiFeedback = {
          praise: deterministicResult.isCorrect
            ? 'Nice work — your reasoning matches the verified check.'
            : 'Thank you for submitting your reasoning.',
          diagnosis: deterministicResult.summaryNote,
          explanation: deterministicResult.isCorrect
            ? 'You correctly applied the core concept for this step.'
            : 'Review the lesson notes or request a hint to adjust your boundary or midpoint reasoning.',
          follow_up_question: deterministicResult.isCorrect
            ? ''
            : 'Which part of the step would you like to revise on your next attempt?',
          misconception_tags: deterministicResult.misconceptionTags,
          ai_assessed_correct: deterministicResult.isCorrect,
        };
      } else {
        throw err;
      }
    }

    const finalIsCorrect = deterministicResult.verified
      ? deterministicResult.isCorrect
      : aiFeedback.ai_assessed_correct;

    const verificationSource = deterministicResult.verified ? 'deterministic' : 'ai_guided';
    const misconceptionTags = Array.from(
      new Set([
        ...(deterministicResult.misconceptionTags || []),
        ...(aiFeedback.misconception_tags || []),
      ])
    ).slice(0, 6);

    const feedbackPayload = {
      praise: aiFeedback.praise,
      diagnosis: aiFeedback.diagnosis,
      explanation: aiFeedback.explanation,
      follow_up_question: aiFeedback.follow_up_question,
      verification_source: verificationSource,
      verified_note: deterministicResult.summaryNote,
      visual_state: deterministicResult.visualState || null,
      ai_status: aiStatus,
      ai_warning: aiWarning,
    };

    const { data: savedResponse, error: respErr } = await userDb
      .from('learner_responses')
      .insert({
        session_id: session.id,
        user_id: user.id,
        exercise_id: exercise?.id || null,
        response_text: cleanedResponse,
        is_correct: finalIsCorrect,
        verification_source: verificationSource,
        feedback: feedbackPayload,
        misconception_tags: misconceptionTags,
        attempt_number: attemptNumber,
      })
      .select('*')
      .single();

    if (respErr || !savedResponse) {
      throw new AppError(500, 'RESPONSE_SAVE_FAILED', 'Failed to persist your response to the database.');
    }

    const elapsedSec = Math.max(
      session.duration_seconds || 0,
      Math.round((Date.now() - new Date(session.started_at).getTime()) / 1000)
    );

    const { data: updatedSession, error: updateErr } = await userDb
      .from('learning_sessions')
      .update({
        turn_count: attemptNumber,
        last_activity_at: new Date().toISOString(),
        duration_seconds: elapsedSec,
      })
      .eq('id', session.id)
      .eq('user_id', user.id)
      .select('*')
      .single();

    if (updateErr) {
      throw new AppError(500, 'SESSION_UPDATE_FAILED', 'Failed to update session progress.');
    }

    // Update topic_mastery deterministically
    const { data: existingMastery } = await userDb
      .from('topic_mastery')
      .select('*')
      .eq('user_id', user.id)
      .eq('topic_slug', lesson.topic_slug)
      .maybeSingle();

    const masteryUpdate = calculateMasteryUpdate(existingMastery, {
      isCorrect: finalIsCorrect,
      hintsUsed: session.hints_used,
      misconceptions: misconceptionTags,
    });

    const { data: savedMastery } = await userDb
      .from('topic_mastery')
      .upsert(
        {
          user_id: user.id,
          topic_slug: lesson.topic_slug,
          topic_name: lesson.title,
          subject_id: lesson.courses?.subject_id || null,
          ...masteryUpdate,
        },
        { onConflict: 'user_id,topic_slug' }
      )
      .select('*')
      .single();

    const newlyEarnedAchievements = await maybeAwardAchievements(userDb, user.id, {
      topicSlug: lesson.topic_slug,
      isCorrect: finalIsCorrect,
      hintsUsed: session.hints_used,
      masteryStatus: savedMastery?.mastery_status,
    });

    return {
      session: updatedSession,
      response: savedResponse,
      mastery: savedMastery,
      newly_earned_achievements: newlyEarnedAchievements,
    };
  }

  async function requestHint({ userDb, user, sessionId }) {
    const detail = await getSessionDetail({ userDb, userId: user.id, sessionId });
    const { session, lesson, exercise, responses, hints } = detail;

    if (session.status !== 'active') {
      throw new AppError(409, 'SESSION_CLOSED', 'Cannot request hints on a completed session.');
    }

    if (session.hints_used >= session.max_hints) {
      throw new AppError(
        409,
        'HINT_LIMIT_REACHED',
        `You have used all ${session.max_hints} hints allowed in this ${session.session_mode} session.`
      );
    }

    const solutionData = await getPrivateExerciseSolution(exercise?.id);
    const hintTemplates = Array.isArray(solutionData?.hint_templates)
      ? solutionData.hint_templates
      : [];

    const nextHintNumber = session.hints_used + 1;
    let hintData;

    try {
      hintData = await geminiService.generateHint({
        lesson,
        exercise: exercise || { title: lesson.title, question: lesson.summary },
        learningLevel: session.learning_level_snapshot,
        explanationStyle: session.explanation_style_snapshot,
        hintsUsed: session.hints_used,
        maxHints: session.max_hints,
        previousTurns: responses,
        hintTemplates,
      });
    } catch (err) {
      const templateFallback = hintTemplates[session.hints_used] || hintTemplates[0];
      if (templateFallback) {
        hintData = {
          hint: templateFallback,
          concept_focus: lesson.topic_slug,
        };
      } else {
        throw err;
      }
    }

    const { data: savedHint, error: hintErr } = await userDb
      .from('session_hints')
      .insert({
        session_id: session.id,
        user_id: user.id,
        hint_number: nextHintNumber,
        hint_text: hintData.hint,
      })
      .select('*')
      .single();

    if (hintErr || !savedHint) {
      throw new AppError(500, 'HINT_SAVE_FAILED', 'Unable to save hint.');
    }

    const { data: updatedSession, error: updateErr } = await userDb
      .from('learning_sessions')
      .update({
        hints_used: nextHintNumber,
        last_activity_at: new Date().toISOString(),
      })
      .eq('id', session.id)
      .eq('user_id', user.id)
      .select('*')
      .single();

    if (updateErr) {
      throw new AppError(500, 'SESSION_UPDATE_FAILED', 'Failed to update hint counter.');
    }

    return {
      session: updatedSession,
      hint: savedHint,
      concept_focus: hintData.concept_focus,
      hints: [...hints, savedHint],
    };
  }

  async function revealSolution({ userDb, user, sessionId }) {
    const detail = await getSessionDetail({ userDb, userId: user.id, sessionId });
    const { session, lesson, exercise } = detail;

    const solutionData = await getPrivateExerciseSolution(exercise?.id);
    const explanation =
      solutionData?.solution_explanation ||
      lesson.content_by_level?.[session.learning_level_snapshot] ||
      lesson.content;

    return {
      session_id: session.id,
      exercise_id: exercise?.id || null,
      solution_explanation: explanation,
      note: 'Review each step carefully and test your understanding with another exercise.',
    };
  }

  async function completeSession({ userDb, user, sessionId }) {
    const detail = await getSessionDetail({ userDb, userId: user.id, sessionId });
    const { session, lesson, exercise, responses } = detail;

    if (session.status === 'completed' && session.summary) {
      return { session, summary: session.summary, already_completed: true };
    }

    const verifiedSolved = responses.some((r) => r.is_correct === true);
    let summary;

    try {
      summary = await geminiService.generateSessionSummary({
        lesson,
        exercise,
        responses,
        hintsUsed: session.hints_used,
        learningLevel: session.learning_level_snapshot,
        verifiedSolved,
      });
    } catch {
      const misconceptions = Array.from(
        new Set(responses.flatMap((r) => r.misconception_tags || []))
      );
      summary = {
        practiced: `${lesson.title}${exercise ? ` — ${exercise.title}` : ''}`,
        understood_correctly: verifiedSolved
          ? ['Demonstrated verified understanding of the target concept.']
          : responses.length > 0
            ? ['Engaged actively with the problem and tested your reasoning.']
            : ['Reviewed the lesson material.'],
        needs_improvement:
          misconceptions.length > 0
            ? misconceptions.map((m) => `Review concept: ${m.replace(/_/g, ' ')}`)
            : verifiedSolved
              ? []
              : ['Complete a verified attempt before advancing.'],
        next_steps: [
          verifiedSolved
            ? 'Try the next difficulty tier or next lesson in the course.'
            : 'Retry the exercise with a step-by-step trace.',
        ],
        encouragement: 'Every attempt sharpens your problem-solving intuition.',
        hints_used: session.hints_used,
        verified: verifiedSolved,
      };
    }

    const durationSeconds = Math.max(
      session.duration_seconds || 0,
      Math.round((Date.now() - new Date(session.started_at).getTime()) / 1000)
    );

    const { data: updatedSession, error: updateErr } = await userDb
      .from('learning_sessions')
      .update({
        status: 'completed',
        completed_at: new Date().toISOString(),
        last_activity_at: new Date().toISOString(),
        duration_seconds: durationSeconds,
        summary,
      })
      .eq('id', session.id)
      .eq('user_id', user.id)
      .select('*')
      .single();

    if (updateErr || !updatedSession) {
      throw new AppError(500, 'SESSION_COMPLETE_FAILED', 'Unable to save session summary.');
    }

    const { count: completedCount } = await userDb
      .from('learning_sessions')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('status', 'completed');

    const newlyEarned = await maybeAwardAchievements(userDb, user.id, {
      completedSessionsCount: completedCount || 1,
    });

    return {
      session: updatedSession,
      summary,
      newly_earned_achievements: newlyEarned,
    };
  }

  async function quickConceptTutor({ userDb, user, question, lessonId = null }) {
    const cleanedQuestion = sanitizeText(question, {
      fieldName: 'question',
      minLength: 2,
      maxLength: 1500,
    });

    const profile = await ensureUserProfile(userDb, user);

    let lesson = null;
    if (lessonId) {
      const { data } = await userDb
        .from('lessons')
        .select('id, title, summary, topic_slug')
        .eq('id', lessonId)
        .eq('is_published', true)
        .maybeSingle();
      lesson = data;
    }

    const answer = await geminiService.answerConceptQuestion({
      question: cleanedQuestion,
      lesson,
      learningLevel: profile.learning_level,
      explanationStyle: profile.preferred_explanation_style,
      preferredLanguage: profile.preferred_language,
    });

    return {
      ...answer,
      adapted_to: {
        learning_level: profile.learning_level,
        explanation_style: profile.preferred_explanation_style,
        preferred_language: profile.preferred_language,
      },
    };
  }

  return {
    ensureUserProfile,
    startSession,
    getSessionDetail,
    submitResponse,
    requestHint,
    revealSolution,
    completeSession,
    quickConceptTutor,
  };
}
