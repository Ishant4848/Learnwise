/**
 * Adaptive Learning Engine
 * Calculates transparent topic mastery scores, recommends next lessons/difficulty,
 * and scores the optional placement diagnostic without locking learners into a level.
 */

export const MASTERY_CRITERIA = {
  notStarted: '0 verified attempts recorded yet.',
  inProgress: '1 or more attempts recorded, but accuracy is below 50% or fewer than 2 verified correct attempts.',
  developing: 'Accuracy 50%–79%, or high accuracy that still needs a second independent verification.',
  mastered: 'At least 2 verified attempts, at least 2 correct answers, and mastery score >= 80.',
};

/**
 * Computes updated topic mastery from real attempt outcomes.
 * Never marks a concept "Mastered" after a single attempt.
 */
export function calculateMasteryUpdate(currentRecord, { isCorrect, hintsUsed = 0, misconceptions = [] }) {
  const prevAttempts = currentRecord?.attempts_count ?? 0;
  const prevCorrect = currentRecord?.correct_count ?? 0;
  const prevHints = currentRecord?.hints_used_count ?? 0;
  const prevMisconceptions = Array.isArray(currentRecord?.recent_misconceptions)
    ? currentRecord.recent_misconceptions
    : [];

  const attemptsCount = prevAttempts + 1;
  const correctCount = prevCorrect + (isCorrect === true ? 1 : 0);
  const hintsUsedCount = prevHints + Math.max(0, hintsUsed);

  const accuracyRatio = attemptsCount > 0 ? correctCount / attemptsCount : 0;
  // Base score from accuracy (0..90), plus up to +10 independence bonus when average hints per attempt is low
  const avgHintsPerAttempt = attemptsCount > 0 ? hintsUsedCount / attemptsCount : 0;
  const independenceBonus = correctCount > 0 ? Math.max(0, Math.round(10 - avgHintsPerAttempt * 4)) : 0;
  const masteryScore = Math.max(0, Math.min(100, Math.round(accuracyRatio * 90 + independenceBonus)));

  let masteryStatus = 'In progress';
  if (attemptsCount >= 2 && correctCount >= 2 && masteryScore >= 80) {
    masteryStatus = 'Mastered';
  } else if (correctCount >= 1 && masteryScore >= 50) {
    masteryStatus = 'Developing';
  }

  const mergedMisconceptions = Array.from(
    new Set([
      ...(isCorrect === true ? [] : misconceptions),
      ...prevMisconceptions.filter((tag) => !misconceptions.includes(tag)),
    ])
  ).slice(0, 6);

  return {
    attempts_count: attemptsCount,
    correct_count: correctCount,
    hints_used_count: hintsUsedCount,
    mastery_score: masteryScore,
    mastery_status: masteryStatus,
    recent_misconceptions: isCorrect === true ? prevMisconceptions.slice(0, 3) : mergedMisconceptions,
    last_practiced_at: new Date().toISOString(),
  };
}

/**
 * Recommends next activity using actual DB progress, active sessions, and prerequisites.
 */
export function buildRecommendations({
  profile,
  topicMasteryList = [],
  lessons = [],
  activeSessions = [],
  completedSessions = [],
}) {
  const recommendations = [];
  const masteryBySlug = new Map(topicMasteryList.map((m) => [m.topic_slug, m]));
  const lessonBySlug = new Map(lessons.map((l) => [l.slug, l]));
  const lessonByTopic = new Map(lessons.map((l) => [l.topic_slug, l]));

  // 1. Unfinished session should always be easy to resume
  if (activeSessions.length > 0) {
    const latestActive = activeSessions[0];
    recommendations.push({
      type: 'resume_session',
      priority: 1,
      title: `Resume: ${latestActive.lesson_title || 'Active Lesson'}`,
      reason: `You have an active session (${latestActive.turn_count}/${latestActive.max_turns} turns used). Pick up right where you left off.`,
      session_id: latestActive.id,
      lesson_id: latestActive.lesson_id,
      difficulty_level: latestActive.learning_level_snapshot || profile?.learning_level || 'beginner',
    });
  }

  // 2. Check for struggling topics with a prerequisite lesson
  for (const mastery of topicMasteryList) {
    const accuracy = mastery.attempts_count > 0 ? mastery.correct_count / mastery.attempts_count : 1;
    if (mastery.attempts_count >= 2 && accuracy < 0.5) {
      const currentLesson = lessonByTopic.get(mastery.topic_slug);
      if (currentLesson?.prerequisite_topic_slug) {
        const prereqLesson = lessonByTopic.get(currentLesson.prerequisite_topic_slug);
        if (prereqLesson) {
          recommendations.push({
            type: 'prerequisite_review',
            priority: 2,
            title: `Strengthen Prerequisite: ${prereqLesson.title}`,
            reason: `Recent attempts in ${mastery.topic_name} (${Math.round(accuracy * 100)}% accuracy) suggest reviewing ${prereqLesson.title} first.`,
            lesson_id: prereqLesson.id,
            lesson_slug: prereqLesson.slug,
            difficulty_level: 'beginner',
          });
        }
      }
    }
  }

  // 3. Check if learner mastered a topic and is ready to level up
  const binaryMastery = masteryBySlug.get('binary-search');
  if (binaryMastery?.mastery_status === 'Mastered' && profile?.learning_level !== 'advanced') {
    const bigOLesson = lessonBySlug.get('big-o-complexity');
    if (bigOLesson) {
      recommendations.push({
        type: 'level_up',
        priority: 3,
        title: `Next Challenge: ${bigOLesson.title}`,
        reason: 'You reached Mastered status in Binary Search. Ready to analyze O(log n) scaling and tougher problems!',
        lesson_id: bigOLesson.id,
        lesson_slug: bigOLesson.slug,
        difficulty_level: 'intermediate',
      });
    }
  }

  // 4. Recommend Binary Search first sample lesson if not yet practiced
  const binaryLesson = lessonBySlug.get('binary-search');
  if (binaryLesson && !binaryMastery) {
    recommendations.push({
      type: 'starter_lesson',
      priority: 3,
      title: `Start Core Lesson: ${binaryLesson.title}`,
      reason: 'Interactive array visualizer + Socratic AI tutor tailored to your selected level.',
      lesson_id: binaryLesson.id,
      lesson_slug: binaryLesson.slug,
      difficulty_level: profile?.learning_level || 'beginner',
    });
  }

  // 5. Next unstarted lesson matching user level
  const completedLessonIds = new Set(completedSessions.map((s) => s.lesson_id));
  const nextUnfinished = lessons.find(
    (l) => !completedLessonIds.has(l.id) && !recommendations.some((r) => r.lesson_id === l.id)
  );
  if (nextUnfinished) {
    recommendations.push({
      type: 'next_lesson',
      priority: 4,
      title: `Explore: ${nextUnfinished.title}`,
      reason: `Aligned with your ${profile?.learning_level || 'beginner'} track (${nextUnfinished.estimated_minutes} min).`,
      lesson_id: nextUnfinished.id,
      lesson_slug: nextUnfinished.slug,
      difficulty_level: profile?.learning_level || nextUnfinished.difficulty_level,
    });
  }

  return recommendations.sort((a, b) => a.priority - b.priority).slice(0, 4);
}

/**
 * Diagnostic quiz questions and deterministic scorer.
 * Recommends a learning level without forcing the user to accept it.
 */
export const DIAGNOSTIC_QUESTIONS = [
  {
    id: 'q1',
    prompt: 'In an array nums = [3, 8, 12, 17], what is the value at index 1?',
    options: [
      { id: 'a', label: '3' },
      { id: 'b', label: '8' },
      { id: 'c', label: '12' },
      { id: 'd', label: 'Not sure yet' },
    ],
    correctOption: 'b',
    weight: 1,
  },
  {
    id: 'q2',
    prompt: 'What does a return statement inside a function do?',
    options: [
      { id: 'a', label: 'Prints text to the screen and continues running the function' },
      { id: 'b', label: 'Sends a value back to the caller and exits the function' },
      { id: 'c', label: 'Restarts the loop inside the function' },
      { id: 'd', label: 'Not sure yet' },
    ],
    correctOption: 'b',
    weight: 1,
  },
  {
    id: 'q3',
    prompt: 'Why must an array be sorted before running Binary Search?',
    options: [
      { id: 'a', label: 'So comparing the middle item reliably rules out half the array' },
      { id: 'b', label: 'Because unsorted arrays cannot be indexed' },
      { id: 'c', label: 'To make the array use less RAM' },
      { id: 'd', label: 'Not sure yet' },
    ],
    correctOption: 'a',
    weight: 2,
  },
  {
    id: 'q4',
    prompt: 'What is the worst-case time complexity of Binary Search on n sorted elements?',
    options: [
      { id: 'a', label: 'O(1)' },
      { id: 'b', label: 'O(log n)' },
      { id: 'c', label: 'O(n)' },
      { id: 'd', label: 'O(n^2)' },
    ],
    correctOption: 'b',
    weight: 2,
  },
  {
    id: 'q5',
    prompt: 'Why is mid = low + Math.floor((high - low) / 2) preferred in fixed-width integer languages?',
    options: [
      { id: 'a', label: 'It runs in O(1) instead of O(n)' },
      { id: 'b', label: 'It avoids signed integer overflow when low + high exceeds max int' },
      { id: 'c', label: 'It makes Binary Search work on unsorted arrays' },
      { id: 'd', label: 'Not sure yet' },
    ],
    correctOption: 'b',
    weight: 2,
  },
];

export function evaluateDiagnosticAnswers(answers = {}) {
  let score = 0;
  let maxScore = 0;
  let correctCount = 0;

  for (const question of DIAGNOSTIC_QUESTIONS) {
    maxScore += question.weight;
    if (answers[question.id] === question.correctOption) {
      score += question.weight;
      correctCount += 1;
    }
  }

  let recommendedLevel = 'beginner';
  if (score >= 6) {
    recommendedLevel = 'advanced';
  } else if (score >= 3) {
    recommendedLevel = 'intermediate';
  }

  return {
    score,
    maxScore,
    correctCount,
    totalQuestions: DIAGNOSTIC_QUESTIONS.length,
    recommendedLevel,
    explanation:
      recommendedLevel === 'advanced'
        ? 'You demonstrated strong familiarity with indexing, Binary Search invariants, and complexity analysis.'
        : recommendedLevel === 'intermediate'
          ? 'You understand programming fundamentals and core search concepts. Intermediate guided practice is recommended.'
          : 'Beginner mode will build strong foundations step by step with analogies and guided examples.',
  };
}
