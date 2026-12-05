import { Router } from 'express';
import { getConfig, isGeminiConfigured } from '../config/env.js';
import { AppError, asyncHandler } from '../lib/errors.js';
import { sanitizeText, validatePreferredLanguage } from '../lib/sanitize.js';
import { solveMathProblem } from '../services/mathEngine.js';
import { analyzeAndFixCode, detectProblemIntent } from '../services/codeFixerEngine.js';

const BUILTIN_CONCEPT_ANSWERS = [
  {
    match: /\b(binary\s*search|o\s*\(\s*log\s*n\s*\)|sorted\s+array)\b/i,
    title: 'Binary Search & Logarithmic Complexity',
    answer: 'Binary Search finds a target in a sorted array in O(log n) time and O(1) iterative space by halving the search range each step.',
    fixed_code: `function binarySearch(arr, target) {\n  let low = 0;\n  let high = arr.length - 1;\n  while (low <= high) {\n    const mid = low + Math.floor((high - low) / 2);\n    if (arr[mid] === target) return mid;\n    if (arr[mid] < target) low = mid + 1;\n    else high = mid - 1;\n  }\n  return -1;\n}`,
    steps: [
      'Start with low = 0 and high = arr.length - 1.',
      'Compute mid = low + Math.floor((high - low) / 2) to prevent overflow.',
      'If arr[mid] === target, return mid; if arr[mid] < target, discard the left half (low = mid + 1); otherwise discard the right half (high = mid - 1).',
    ],
    follow_up_tip: 'Try the interactive Binary Search array visualizer above with [3, 8, 12, 17, 23, 31, 38, 42, 56] and target 31!',
  },
  {
    match: /\b(big[- ]?o|time\s+complexity|space\s+complexity)\b/i,
    title: 'Understanding Big-O Complexity',
    answer: 'Big-O measures how runtime or extra memory grows as input size n increases, ignoring constant factors.',
    fixed_code: '',
    steps: [
      'O(1) — Constant: accessing arr[index] directly regardless of array size.',
      'O(log n) — Logarithmic: Binary Search halves remaining elements on every step.',
      'O(n) — Linear: scanning an unsorted array once from start to end.',
      'O(n^2) — Quadratic: nested loops comparing every pair of elements.',
    ],
    follow_up_tip: 'For 1,048,576 sorted elements, O(log n) Binary Search takes ~20 steps while O(n) Linear Search can take over 1 million.',
  },
];

export function createAssistantRouter({
  geminiService,
  optionalAuth,
  aiLimiter,
  config = getConfig(),
}) {
  const router = Router();

  router.post(
    '/assistant/solve',
    aiLimiter,
    optionalAuth,
    asyncHandler(async (req, res) => {
      const promptText = sanitizeText(req.body?.question, {
        fieldName: 'question',
        minLength: 1,
        maxLength: 3500,
      });

      const requestedMode = ['auto', 'math', 'code', 'concept'].includes(req.body?.mode)
        ? req.body.mode
        : 'auto';

      const language = req.body?.language
        ? validatePreferredLanguage(req.body.language)
        : 'javascript';

      let learningLevel = 'beginner';
      let explanationStyle = 'step_by_step';
      if (req.user && req.db) {
        try {
          const { data: profile } = await req.db
            .from('profiles')
            .select('learning_level, preferred_explanation_style')
            .eq('id', req.user.id)
            .maybeSingle();
          if (profile) {
            learningLevel = profile.learning_level || learningLevel;
            explanationStyle = profile.preferred_explanation_style || explanationStyle;
          }
        } catch {
          // Use defaults if profile lookup is unavailable
        }
      }

      const detectedMode = detectProblemIntent(promptText, requestedMode);

      // 1. Math mode -> Deterministic solver
      if (detectedMode === 'math') {
        try {
          const solved = solveMathProblem(promptText);
          return res.json({
            mode: 'math',
            source: 'deterministic',
            title: 'Verified Math Solution',
            answer: solved.answer,
            what_was_wrong: [],
            fixed_code: '',
            steps: solved.steps,
            follow_up_tip: 'Double-check by plugging the answer back into your original expression or equation.',
          });
        } catch (mathErr) {
          if (requestedMode === 'math') {
            throw new AppError(400, 'INVALID_MATH_PROBLEM', mathErr.message);
          }
          // If auto-detected math failed parsing, fall through to AI/concept handling
        }
      }

      // 2. Code fixing mode -> Static analyzer + Gemini (when configured)
      if (detectedMode === 'code') {
        const staticRes = analyzeAndFixCode(promptText, language);

        if (isGeminiConfigured(config) || config.nodeEnv === 'test') {
          try {
            const aiResult = await geminiService.solveOrFixAssistant({
              promptText,
              mode: 'code',
              language,
              learningLevel,
              explanationStyle,
              staticAnalysis: staticRes,
            });
            return res.json({
              mode: 'code',
              language,
              source: 'gemini_and_static',
              title: aiResult.title,
              answer: aiResult.answer,
              what_was_wrong:
                aiResult.what_was_wrong.length > 0 ? aiResult.what_was_wrong : staticRes.issues,
              fixed_code: aiResult.fixed_code || staticRes.fixedCode,
              steps: aiResult.steps,
              follow_up_tip: aiResult.follow_up_tip,
              syntax_check: staticRes.syntaxAfter,
            });
          } catch (err) {
            if (staticRes.issues.length > 0 || staticRes.syntaxBefore?.valid === false) {
              return res.json({
                mode: 'code',
                language,
                source: 'static_analyzer',
                ai_notice: err.message,
                title: `Static Code Analysis (${language})`,
                answer:
                  staticRes.issues.length > 0
                    ? `Found and fixed ${staticRes.issues.length} issue(s) in your ${language} code.`
                    : `Syntax check reported an issue: ${staticRes.syntaxBefore?.error}`,
                what_was_wrong: staticRes.issues,
                fixed_code: staticRes.fixedCode,
                steps: [
                  ...staticRes.issues,
                  staticRes.syntaxAfter?.valid === true
                    ? 'Verified that the updated code passes JavaScript syntax parsing.'
                    : 'Review the highlighted line(s) and test the corrected code.',
                ],
                follow_up_tip:
                  'Compare the original code with the corrected version line by line to see why the bug occurred.',
              });
            }
            throw err;
          }
        }

        // Gemini not configured yet -> honest static analyzer response
        const hasIssues = staticRes.issues.length > 0;
        const syntaxFailed = staticRes.syntaxBefore?.valid === false;
        return res.json({
          mode: 'code',
          language,
          source: 'static_analyzer',
          ai_notice:
            'Static analyzer is active. Add GEMINI_API_KEY in .env for deep AI debugging on any arbitrary program.',
          title: hasIssues
            ? `Fixed Common ${language.toUpperCase()} Bug(s)`
            : syntaxFailed
              ? `${language.toUpperCase()} Syntax Error Detected`
              : `${language.toUpperCase()} Static Check`,
          answer: hasIssues
            ? `Detected and corrected ${staticRes.issues.length} common bug(s) in your ${language} snippet.`
            : syntaxFailed
              ? `Syntax error: ${staticRes.syntaxBefore.error}`
              : `No syntax errors or common off-by-one/assignment bugs were detected by the static analyzer.`,
          what_was_wrong: staticRes.issues,
          fixed_code: staticRes.fixedCode,
          steps: hasIssues
            ? [
                ...staticRes.issues,
                'Applied safe static fixes without changing your surrounding logic.',
                staticRes.syntaxAfter?.valid
                  ? 'Confirmed the fixed code parses with valid syntax.'
                  : 'Review the corrected code in the Answer Window.',
              ]
            : [
                syntaxFailed
                  ? `Parser message: ${staticRes.syntaxBefore.error}`
                  : 'Checked syntax, array bounds (.length - 1), loop updates (low = mid + 1), and condition equality.',
                'Add GEMINI_API_KEY in .env for full semantic logic explanations on complex algorithms.',
              ],
          follow_up_tip:
            'Trace your inputs line by line and check boundary conditions like 0-based indexing and equality operators.',
        });
      }

      // 3. Concept / general problem mode
      if (isGeminiConfigured(config) || config.nodeEnv === 'test') {
        const aiResult = await geminiService.solveOrFixAssistant({
          promptText,
          mode: 'concept',
          language,
          learningLevel,
          explanationStyle,
        });
        return res.json({
          mode: 'concept',
          language,
          source: 'gemini',
          ...aiResult,
        });
      }

      const builtin = BUILTIN_CONCEPT_ANSWERS.find((item) => item.match.test(promptText));
      if (builtin) {
        return res.json({
          mode: 'concept',
          language,
          source: 'builtin_reference',
          title: builtin.title,
          answer: builtin.answer,
          what_was_wrong: [],
          fixed_code: builtin.fixed_code,
          steps: builtin.steps,
          follow_up_tip: builtin.follow_up_tip,
        });
      }

      throw new AppError(
        503,
        'GEMINI_NOT_CONFIGURED',
        'Add GEMINI_API_KEY in .env to answer open-ended conceptual questions. Math problems and common code fixes work immediately without an API key.'
      );
    })
  );

  return router;
}
