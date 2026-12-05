import rateLimit from 'express-rate-limit';

export function createRateLimiters({ disabled = false } = {}) {
  const skip = () => disabled;
  const validate = { xForwardedForHeader: false };
  const keyGenerator = (req) =>
    req.ip || String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'client';

  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
    validate,
    keyGenerator,
    skip,
    message: {
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many requests from this client. Please wait a moment and try again.',
      },
    },
  });

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    validate,
    keyGenerator,
    skip,
    message: {
      error: {
        code: 'AUTH_RATE_LIMITED',
        message: 'Too many authentication attempts. Please wait a few minutes before retrying.',
      },
    },
  });

  const aiLimiter = rateLimit({
    windowMs: 5 * 60 * 1000,
    max: 40,
    standardHeaders: true,
    legacyHeaders: false,
    validate,
    keyGenerator,
    skip,
    message: {
      error: {
        code: 'AI_RATE_LIMITED',
        message: 'AI tutor rate limit reached. Please pause briefly and review your feedback.',
      },
    },
  });

  return { apiLimiter, authLimiter, aiLimiter };
}
