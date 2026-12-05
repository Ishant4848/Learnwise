import { Router } from 'express';
import { AppError, asyncHandler } from '../lib/errors.js';
import { sanitizeText } from '../lib/sanitize.js';
import { solveMathProblem, verifyMathAnswer } from '../services/mathEngine.js';

export function createMathRouter({ apiLimiter }) {
  const router = Router();

  router.post(
    '/math/solve',
    apiLimiter,
    asyncHandler(async (req, res) => {
      const problem = sanitizeText(req.body?.problem, {
        fieldName: 'problem',
        minLength: 1,
        maxLength: 300,
      });

      let solved;
      try {
        solved = solveMathProblem(problem);
      } catch (err) {
        throw new AppError(400, 'INVALID_MATH_PROBLEM', err.message);
      }

      let check = null;
      if (typeof req.body?.learner_answer === 'string' && req.body.learner_answer.trim()) {
        const cleanedAnswer = sanitizeText(req.body.learner_answer, {
          fieldName: 'learner_answer',
          minLength: 1,
          maxLength: 120,
        });
        const verification = verifyMathAnswer(solved, cleanedAnswer);
        check = {
          learner_answer: cleanedAnswer,
          is_correct: verification.isCorrect,
          message: verification.isCorrect
            ? `Correct! ${solved.answer} is the exact answer.`
            : `Not quite — your answer (${verification.parsedValue ?? cleanedAnswer}) differs from the exact verified answer (${solved.answer}).`,
        };
      }

      res.json({
        ...solved,
        verification: check,
      });
    })
  );

  return router;
}
