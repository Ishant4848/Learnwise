import { Router } from 'express';
import { getConfig } from '../config/env.js';
import { AppError, asyncHandler } from '../lib/errors.js';
import { sanitizeText, validateEmail } from '../lib/sanitize.js';

export function createAuthRouter({ supabaseProvider, requireAuth, tutorService, authLimiter, config = getConfig() }) {
  const router = Router();

  router.post(
    '/signup',
    authLimiter,
    asyncHandler(async (req, res) => {
      const email = validateEmail(req.body?.email);
      const password = sanitizeText(req.body?.password, {
        fieldName: 'password',
        minLength: 8,
        maxLength: 128,
      });
      const displayName = sanitizeText(req.body?.display_name || email.split('@')[0], {
        fieldName: 'display_name',
        minLength: 1,
        maxLength: 80,
        required: false,
      });

      const publicClient = supabaseProvider.getPublicClient();
      const { data, error } = await publicClient.auth.signUp({
        email,
        password,
        options: {
          data: { display_name: displayName },
          emailRedirectTo: `${config.appBaseUrl}/#auth-confirmed`,
        },
      });

      if (error) {
        if (error.status === 429 || error.code === 'over_email_send_rate_limit') {
          throw new AppError(
            429,
            'EMAIL_RATE_LIMIT',
            'Supabase email confirmation rate limit reached. Wait a few minutes or disable "Confirm email" in Supabase Authentication -> Providers -> Email.'
          );
        }
        throw new AppError(400, 'SIGNUP_FAILED', error.message || 'Unable to create account.');
      }

      const session = data.session
        ? {
            access_token: data.session.access_token,
            refresh_token: data.session.refresh_token,
            expires_at: data.session.expires_at,
          }
        : null;

      let profile = null;
      if (session && data.user) {
        const userDb = supabaseProvider.getUserClient(session.access_token);
        profile = await tutorService.ensureUserProfile(userDb, data.user);
      }

      res.status(201).json({
        user: data.user ? { id: data.user.id, email: data.user.email } : null,
        session,
        profile,
        email_confirmation_required: !session,
        message: session
          ? 'Account created and signed in.'
          : 'Account created! Please check your email to confirm your address before signing in.',
      });
    })
  );

  router.post(
    '/login',
    authLimiter,
    asyncHandler(async (req, res) => {
      const email = validateEmail(req.body?.email);
      const password = sanitizeText(req.body?.password, {
        fieldName: 'password',
        minLength: 1,
        maxLength: 128,
      });

      const publicClient = supabaseProvider.getPublicClient();
      const { data, error } = await publicClient.auth.signInWithPassword({
        email,
        password,
      });

      if (error || !data?.session || !data?.user) {
        throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
      }

      const userDb = supabaseProvider.getUserClient(data.session.access_token);
      const profile = await tutorService.ensureUserProfile(userDb, data.user);

      res.json({
        user: {
          id: data.user.id,
          email: data.user.email,
        },
        session: {
          access_token: data.session.access_token,
          refresh_token: data.session.refresh_token,
          expires_at: data.session.expires_at,
        },
        profile,
      });
    })
  );

  router.post(
    '/refresh',
    authLimiter,
    asyncHandler(async (req, res) => {
      const refreshToken = sanitizeText(req.body?.refresh_token, {
        fieldName: 'refresh_token',
        minLength: 10,
        maxLength: 500,
      });

      const publicClient = supabaseProvider.getPublicClient();
      const { data, error } = await publicClient.auth.refreshSession({
        refresh_token: refreshToken,
      });

      if (error || !data?.session) {
        throw new AppError(401, 'REFRESH_FAILED', 'Session could not be refreshed. Please log in again.');
      }

      res.json({
        session: {
          access_token: data.session.access_token,
          refresh_token: data.session.refresh_token,
          expires_at: data.session.expires_at,
        },
      });
    })
  );

  router.post(
    '/logout',
    requireAuth,
    asyncHandler(async (req, res) => {
      try {
        await req.db.auth.signOut();
      } catch {
        // Client clears local session even if token already expired upstream
      }
      res.json({ ok: true, message: 'Signed out successfully.' });
    })
  );

  router.post(
    '/reset-password',
    authLimiter,
    asyncHandler(async (req, res) => {
      const email = validateEmail(req.body?.email);
      const publicClient = supabaseProvider.getPublicClient();
      const { error } = await publicClient.auth.resetPasswordForEmail(email, {
        redirectTo: `${config.appBaseUrl}/#reset-password`,
      });

      if (error) {
        throw new AppError(400, 'RESET_FAILED', error.message || 'Unable to send password reset email.');
      }

      res.json({
        ok: true,
        message: 'If an account matches that email, a password reset link has been sent.',
      });
    })
  );

  router.get(
    '/me',
    requireAuth,
    asyncHandler(async (req, res) => {
      const profile = await tutorService.ensureUserProfile(req.db, req.user);
      const { data: preferences } = await req.db
        .from('learning_preferences')
        .select('*')
        .eq('user_id', req.user.id)
        .maybeSingle();

      res.json({
        user: {
          id: req.user.id,
          email: req.user.email,
        },
        profile,
        preferences,
      });
    })
  );

  return router;
}
