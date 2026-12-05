import { AppError, asyncHandler } from '../lib/errors.js';

export function extractBearerToken(req) {
  const authHeader = req.headers.authorization;
  if (!authHeader || typeof authHeader !== 'string') {
    return null;
  }
  const [scheme, token] = authHeader.split(' ');
  if (!scheme || scheme.toLowerCase() !== 'bearer' || !token) {
    return null;
  }
  return token.trim();
}

export function createAuthMiddleware(supabaseProvider) {
  const requireAuth = asyncHandler(async (req, _res, next) => {
    const token = extractBearerToken(req);
    if (!token) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required. Please sign in to continue.');
    }

    const publicClient = supabaseProvider.getPublicClient();
    const { data, error } = await publicClient.auth.getUser(token);

    if (error || !data?.user) {
      throw new AppError(401, 'INVALID_TOKEN', 'Your session has expired or is invalid. Please sign in again.');
    }

    req.user = data.user;
    req.accessToken = token;
    req.db = supabaseProvider.getUserClient(token);
    next();
  });

  const optionalAuth = asyncHandler(async (req, _res, next) => {
    const token = extractBearerToken(req);
    if (!token) {
      req.user = null;
      req.accessToken = null;
      req.db = supabaseProvider.getPublicClient();
      return next();
    }

    try {
      const publicClient = supabaseProvider.getPublicClient();
      const { data, error } = await publicClient.auth.getUser(token);
      if (!error && data?.user) {
        req.user = data.user;
        req.accessToken = token;
        req.db = supabaseProvider.getUserClient(token);
      } else {
        req.user = null;
        req.accessToken = null;
        req.db = publicClient;
      }
    } catch {
      req.user = null;
      req.accessToken = null;
    }

    next();
  });

  return { requireAuth, optionalAuth };
}
