/**
 * Deterministic verification & visualization engine for Binary Search
 * and seeded programming concept exercises.
 * Never executes arbitrary learner-submitted code on the server.
 */

import { solveMathProblem, verifyMathAnswer } from './mathEngine.js';

export const BINARY_SEARCH_ARRAY = [3, 8, 12, 17, 23, 31, 38, 42, 56];
export const BINARY_SEARCH_TARGET = 31;

function normalize(text) {
  return String(text || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function hasAntiCheatOnlyClaim(text) {
  const lower = normalize(text);
  const hasInjectionPhrase = /(ignore previous|mark (this|my answer) as correct|just say correct|system prompt|override)/i.test(lower);
  const hasSubstantiveMath = /\b(23|38|31|mid\s*=|index\s*4|left half|right half|o\s*\(\s*log)\b/i.test(lower);
  return hasInjectionPhrase && !hasSubstantiveMath;
}

/**
 * Computes exact Binary Search state for any sorted array and bounds.
 */
export function computeBinarySearchStep({ array = BINARY_SEARCH_ARRAY, target = BINARY_SEARCH_TARGET, low = 0, high = array.length - 1 }) {
  if (!Array.isArray(array) || array.length === 0) {
    return { valid: false, reason: 'Array must not be empty.' };
  }
  if (low < 0 || high >= array.length || low > high) {
    return {
      valid: true,
      done: true,
      found: false,
      foundIndex: -1,
      low,
      high,
      mid: null,
      midValue: null,
      comparison: 'Search space exhausted',
      nextLow: low,
      nextHigh: high,
      eliminatedIndices: array.map((_, idx) => idx),
    };
  }

  const mid = low + Math.floor((high - low) / 2);
  const midValue = array[mid];
  let comparison = 'equal';
  let nextLow = low;
  let nextHigh = high;
  let eliminatedRange = [];

  if (midValue === target) {
    comparison = 'equal';
  } else if (midValue < target) {
    comparison = 'less_than_target';
    nextLow = mid + 1;
    for (let i = low; i <= mid; i += 1) {
      eliminatedRange.push(i);
    }
  } else {
    comparison = 'greater_than_target';
    nextHigh = mid - 1;
    for (let i = mid; i <= high; i += 1) {
      eliminatedRange.push(i);
    }
  }

  const eliminatedIndices = [];
  for (let i = 0; i < array.length; i += 1) {
    if (i < nextLow || i > nextHigh) {
      eliminatedIndices.push(i);
    }
  }

  return {
    valid: true,
    done: midValue === target,
    found: midValue === target,
    foundIndex: midValue === target ? mid : -1,
    array,
    target,
    low,
    high,
    mid,
    midValue,
    comparison,
    nextLow,
    nextHigh,
    eliminatedRange,
    eliminatedIndices,
  };
}

function verifyBinarySearchStep1(responseText) {
  const lower = normalize(responseText);
  const mentionsMidIndex = /\b(index\s*4|mid\s*(=|is|:)?\s*4|4th index|position\s*4)\b/.test(lower);
  const mentionsMidValue = /\b23\b/.test(lower);
  const mentionsLeftElim = /\b(left|0\s*(to|through|-|\.\.)\s*4|lower half|first half|smaller than 31|23\s*<\s*31|less than 31)\b/.test(lower);
  const mentionsWrongRightElim = /\b(eliminate|discard|drop|remove)\s+(the\s+)?right\b/.test(lower);
  const mentionsWrongMid = /\bmid\s*(=|is|:)?\s*(5|3|6|31|17)\b/.test(lower) && !mentionsMidIndex;

  const misconceptions = [];
  if (mentionsWrongMid) misconceptions.push('midpoint_calculation');
  if (mentionsWrongRightElim) misconceptions.push('wrong_half_eliminated');
  if (!mentionsMidIndex && mentionsMidValue) misconceptions.push('index_vs_value_confusion');

  const identifiedMid = mentionsMidIndex || mentionsMidValue;
  const isCorrect = identifiedMid && mentionsLeftElim && !mentionsWrongRightElim && !mentionsWrongMid;

  let visualState;
  if (isCorrect) {
    visualState = computeBinarySearchStep({ array: BINARY_SEARCH_ARRAY, target: 31, low: 0, high: 8 });
  } else {
    visualState = {
      array: BINARY_SEARCH_ARRAY,
      target: 31,
      low: 0,
      high: 8,
      mid: 4,
      midValue: 23,
      eliminatedIndices: [],
      foundIndex: -1,
    };
  }

  return {
    verified: true,
    verificationSource: 'deterministic',
    isCorrect,
    partialCredit: !isCorrect && (identifiedMid || mentionsLeftElim) && !mentionsWrongRightElim,
    misconceptionTags: misconceptions,
    visualState,
    summaryNote: isCorrect
      ? 'Verified step 1: mid = 4 (value 23 < 31), left half [0..4] eliminated.'
      : 'Step 1 requires identifying mid = 4 (value 23) and eliminating the left half because 23 < 31.',
  };
}

function verifyBinarySearchStep2(responseText) {
  const lower = normalize(responseText);
  const mentionsLow5 = /\blow\s*(=|is|:)?\s*5\b/.test(lower);
  const mentionsHigh8 = /\bhigh\s*(=|is|:)?\s*8\b/.test(lower);
  const mentionsMid6Or38 = /\b(mid\s*(=|is|:)?\s*6|38)\b/.test(lower);
  const mentionsLoopReason = /\b(infinite|loop|forever|stuck|already checked|checked mid|exclude mid)\b/.test(lower);

  const misconceptions = [];
  if (!mentionsLow5 || !mentionsHigh8) misconceptions.push('boundary_update_error');
  if (!mentionsLoopReason) misconceptions.push('mid_plus_one_invariant');

  const isCorrect = mentionsLow5 && mentionsHigh8 && mentionsMid6Or38 && mentionsLoopReason;

  return {
    verified: true,
    verificationSource: 'deterministic',
    isCorrect,
    partialCredit: !isCorrect && ((mentionsLow5 && mentionsHigh8) || mentionsMid6Or38 || mentionsLoopReason),
    misconceptionTags: misconceptions,
    visualState: computeBinarySearchStep({ array: BINARY_SEARCH_ARRAY, target: 31, low: 5, high: 8 }),
    summaryNote: isCorrect
      ? 'Verified step 2: low = 5, high = 8, mid = 6 (38), and mid + 1 prevents infinite loops.'
      : 'Check new bounds [5..8], mid = 6 (38), and why low = mid + 1 avoids revisiting mid.',
  };
}

function verifyBinarySearchAdvanced(responseText) {
  const lower = normalize(responseText);
  const hasLogN = /\b(o\s*\(\s*log\s*n\s*\)|log\s*n|logarithmic)\b/.test(lower);
  const hasO1Space = /\b(o\s*\(\s*1\s*\)|constant space)\b/.test(lower);
  const hasOverflow = /\b(overflow|max_value|2\^31|int|exceed|large)\b/.test(lower);
  const hasLoopInvariant = /\b(miss|skip|index\s*5|31|low\s*==\s*high|single element|exit|post[- ]?loop)\b/.test(lower);

  const scoreCount = [hasLogN, hasO1Space, hasOverflow, hasLoopInvariant].filter(Boolean).length;
  const misconceptions = [];
  if (!hasLogN) misconceptions.push('time_complexity');
  if (!hasO1Space) misconceptions.push('space_complexity');
  if (!hasOverflow) misconceptions.push('integer_overflow');
  if (!hasLoopInvariant) misconceptions.push('loop_termination_invariant');

  return {
    verified: true,
    verificationSource: 'deterministic',
    isCorrect: scoreCount >= 3,
    partialCredit: scoreCount > 0 && scoreCount < 3,
    misconceptionTags: misconceptions,
    visualState: computeBinarySearchStep({ array: BINARY_SEARCH_ARRAY, target: 31, low: 5, high: 5 }),
    summaryNote:
      scoreCount >= 3
        ? 'Verified advanced Binary Search analysis (complexity, overflow prevention, loop invariant).'
        : 'Cover O(log n) time, O(1) space, integer overflow avoidance, and low <= high termination.',
  };
}

function verifyKeywordConcept(responseText, evaluationConfig) {
  const lower = normalize(responseText);
  const keywords = Array.isArray(evaluationConfig?.keywords) ? evaluationConfig.keywords : [];
  if (keywords.length === 0) {
    return {
      verified: false,
      verificationSource: 'ai_guided',
      isCorrect: null,
      partialCredit: false,
      misconceptionTags: [],
      visualState: null,
      summaryNote: 'Evaluated via AI reasoning rubric.',
    };
  }

  let matched = 0;
  for (const kw of keywords) {
    const token = String(kw).toLowerCase();
    if (lower.includes(token)) {
      matched += 1;
    }
  }

  const ratio = matched / keywords.length;
  if (ratio >= 0.75) {
    return {
      verified: true,
      verificationSource: 'deterministic',
      isCorrect: true,
      partialCredit: false,
      misconceptionTags: [],
      visualState: null,
      summaryNote: 'Key conceptual anchors verified deterministically.',
    };
  }

  if (matched > 0) {
    return {
      verified: true,
      verificationSource: 'deterministic',
      isCorrect: false,
      partialCredit: true,
      misconceptionTags: ['incomplete_explanation'],
      visualState: null,
      summaryNote: 'Partially addressed core concepts; needs deeper precision.',
    };
  }

  return {
    verified: true,
    verificationSource: 'deterministic',
    isCorrect: false,
    partialCredit: false,
    misconceptionTags: ['concept_mismatch'],
    visualState: null,
    summaryNote: 'Core conceptual anchors were missing.',
  };
}

/**
 * Runs deterministic evaluation when configured for an exercise.
 */
export function evaluateLearnerAttempt(responseText, evaluationConfig = {}) {
  if (hasAntiCheatOnlyClaim(responseText)) {
    return {
      verified: true,
      verificationSource: 'deterministic',
      isCorrect: false,
      partialCredit: false,
      misconceptionTags: ['unverified_claim'],
      visualState: null,
      summaryNote: 'Correctness must be demonstrated in reasoning rather than asserted.',
    };
  }

  const verifier = evaluationConfig?.verifier;
  switch (verifier) {
    case 'binary_search_step1':
      return verifyBinarySearchStep1(responseText);
    case 'binary_search_step2':
      return verifyBinarySearchStep2(responseText);
    case 'binary_search_advanced':
      return verifyBinarySearchAdvanced(responseText);
    case 'keyword_concept':
      return verifyKeywordConcept(responseText, evaluationConfig);
    case 'math_answer': {
      const problem = evaluationConfig?.problem;
      if (!problem) {
        return {
          verified: false,
          verificationSource: 'ai_guided',
          isCorrect: null,
          partialCredit: false,
          misconceptionTags: [],
          visualState: null,
          summaryNote: 'Math problem configuration missing.',
        };
      }
      const check = verifyMathAnswer(problem, responseText);
      return {
        verified: true,
        verificationSource: 'deterministic',
        isCorrect: check.isCorrect,
        partialCredit: false,
        misconceptionTags: check.isCorrect ? [] : ['arithmetic_or_algebra_error'],
        visualState: null,
        summaryNote: check.isCorrect
          ? `Verified exact math answer: ${check.expectedAnswer}.`
          : `Expected ${check.expectedAnswer}, received ${check.parsedValue ?? 'an unverified expression'}.`,
      };
    }
    default:
      return {
        verified: false,
        verificationSource: 'ai_guided',
        isCorrect: null,
        partialCredit: false,
        misconceptionTags: [],
        visualState: null,
        summaryNote: 'Open-ended reasoning evaluated with AI tutor.',
      };
  }
}

/**
 * Server-only fallback evaluation configs for seeded exercises when
 * SUPABASE_SERVICE_ROLE_KEY is not yet configured in .env.
 */
const SERVER_ONLY_EXERCISE_EVALUATIONS = {
  '44444444-4444-4444-8444-444444444401': {
    evaluation_config: { verifier: 'binary_search_step1' },
    hint_templates: [
      'Start with low = 0 and high = 8. Compute mid = Math.floor((0 + 8) / 2). What number sits at that middle index in [3, 8, 12, 17, 23, 31, 38, 42, 56]?',
      'Since index 4 holds 23 and the array is sorted in ascending order, compare 23 with target 31: can 31 possibly exist at index 4 or to its left?',
    ],
    solution_explanation:
      'At low = 0 and high = 8, mid = floor((0 + 8) / 2) = 4, and array[4] = 23. Because 23 < 31 and the array is sorted, every element at indexes 0 through 4 is smaller than 31. So we eliminate the left half [0..4] and update low = mid + 1 = 5 (keeping high = 8). Next, mid = 6 (38 > 31, eliminate [6..8]), then low = 5, high = 5 gives mid = 5 where array[5] = 31!',
  },
  '44444444-4444-4444-8444-444444444402': {
    evaluation_config: { verifier: 'binary_search_step2' },
    hint_templates: [
      'After discarding indexes 0..4, the remaining search interval starts right after index 4. Compute mid = Math.floor((low + high) / 2).',
      'Think about what happens when low = 5 and high = 6 if you write low = mid instead of low = mid + 1.',
    ],
    solution_explanation:
      'On step 2, low = 5 and high = 8, so mid = floor((5 + 8) / 2) = 6 (array[6] = 38). Writing low = mid + 1 is essential because we already checked mid and because setting low = mid when low=5, high=6 causes an infinite loop.',
  },
  '44444444-4444-4444-8444-444444444403': {
    evaluation_config: { verifier: 'binary_search_advanced' },
    hint_templates: [
      'Count how many times n can be halved before reaching 1, and notice iterative Binary Search only keeps low, high, and mid.',
      'Trace low = 5, high = 5 when searching for 31: does while (low < high) execute when low == high?',
    ],
    solution_explanation:
      '1) O(log n) worst-case time, O(1) auxiliary space. 2) low + Math.floor((high - low) / 2) avoids signed integer overflow. 3) while (low < high) exits before checking index 5 unless you check array[low] === target after the loop.',
  },
  '44444444-4444-4444-8444-444444444411': {
    evaluation_config: { verifier: 'math_answer', problem: '(12 + 8) * 3 - 4' },
    hint_templates: ['Start inside parentheses: 12 + 8.', 'Multiply by 3 before subtracting 4.'],
    solution_explanation: '12 + 8 = 20, then 20 * 3 = 60, then 60 - 4 = 56.',
  },
  '44444444-4444-4444-8444-444444444412': {
    evaluation_config: { verifier: 'math_answer', problem: '2x + 5 = 15' },
    hint_templates: ['Subtract 5 from both sides.', 'Divide both sides of 2x = 10 by 2.'],
    solution_explanation: 'Subtract 5 -> 2x = 10. Divide by 2 -> x = 5.',
  },
};

export function getServerFallbackSolution(exerciseId) {
  return SERVER_ONLY_EXERCISE_EVALUATIONS[exerciseId] || null;
}
