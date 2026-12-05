import { createClient } from '@supabase/supabase-js';
import { getConfig, isAdminSupabaseConfigured, isSupabaseConfigured } from '../config/env.js';
import { AppError } from './errors.js';

export function createSupabaseProvider(config = getConfig()) {
  let publicClient = null;
  let adminClient = null;

  function ensurePublicConfigured() {
    if (!isSupabaseConfigured(config)) {
      throw new AppError(
        503,
        'SUPABASE_NOT_CONFIGURED',
        'Supabase URL and anon key are not configured on the server.'
      );
    }
  }

  function getPublicClient() {
    ensurePublicConfigured();
    if (!publicClient) {
      publicClient = createClient(config.supabaseUrl, config.supabaseAnonKey, {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
          detectSessionInUrl: false,
        },
      });
    }
    return publicClient;
  }

  function getUserClient(accessToken) {
    ensurePublicConfigured();
    if (!accessToken) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication token is required.');
    }
    return createClient(config.supabaseUrl, config.supabaseAnonKey, {
      global: {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
      },
    });
  }

  function getAdminClient() {
    if (!isAdminSupabaseConfigured(config)) {
      throw new AppError(
        503,
        'SUPABASE_ADMIN_NOT_CONFIGURED',
        'Supabase service role key is not configured on the server.'
      );
    }
    if (!adminClient) {
      adminClient = createClient(config.supabaseUrl, config.supabaseServiceRoleKey, {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
          detectSessionInUrl: false,
        },
      });
    }
    return adminClient;
  }

  return {
    getPublicClient,
    getUserClient,
    getAdminClient,
  };
}
