import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { createApp } from '../src/app.js';

function createInMemorySupabaseProvider() {
  const users = new Map([
    ['token-user-a', { id: '11111111-aaaa-4111-8111-111111111111', email: 'alice@example.com', user_metadata: { display_name: 'Alice' } }],
    ['token-user-b', { id: '22222222-bbbb-4222-8222-222222222222', email: 'bob@example.com', user_metadata: { display_name: 'Bob' } }],
  ]);

  const tables = {
    profiles: [
      {
        id: '11111111-aaaa-4111-8111-111111111111',
        display_name: 'Alice',
        learning_level: 'beginner',
        preferred_language: 'python',
        preferred_explanation_style: 'step_by_step',
        learning_goal: 'Learn algorithms',
      },
      {
        id: '22222222-bbbb-4222-8222-222222222222',
        display_name: 'Bob',
        learning_level: 'intermediate',
        preferred_language: 'javascript',
        preferred_explanation_style: 'code_example',
        learning_goal: 'Interview prep',
      },
    ],
    learning_preferences: [
      { id: 'pref-a', user_id: '11111111-aaaa-4111-8111-111111111111', daily_goal_minutes: 20, preferred_learning_style: 'step_by_step', reminder_preference: 'none' },
    ],
    subjects: [
      { id: '11111111-1111-4111-8111-111111111101', name: 'Data Structures and Algorithms', slug: 'dsa', description: 'DSA', icon: 'layers', sort_order: 1, is_published: true },
    ],
    courses: [
      { id: '22222222-2222-4222-8222-222222222201', subject_id: '11111111-1111-4111-8111-111111111101', title: 'Searching & Core Algorithms', slug: 'searching-core-algorithms', description: 'Search', difficulty_level: 'all', availability_status: 'available', sort_order: 1, is_published: true },
    ],
    lessons: [
      {
        id: '33333333-3333-4333-8333-333333333301',
        course_id: '22222222-2222-4222-8222-222222222201',
        title: 'Binary Search: Divide and Conquer on Sorted Arrays',
        slug: 'binary-search',
        summary: 'Find 31 in sorted array',
        content: 'Binary Search explanation',
        content_by_level: { beginner: 'Beginner analogy', intermediate: 'Invariant', advanced: 'O(log n)' },
        difficulty_level: 'beginner',
        sequence_number: 1,
        estimated_minutes: 15,
        topic_slug: 'binary-search',
        prerequisite_topic_slug: null,
        is_published: true,
      },
    ],
    exercises: [
      {
        id: '44444444-4444-4444-8444-444444444401',
        lesson_id: '33333333-3333-4333-8333-333333333301',
        title: 'Beginner Trace: Finding 31',
        question: 'Find mid and eliminated half for [3, 8, 12, 17, 23, 31, 38, 42, 56] target 31.',
        exercise_type: 'interactive_trace',
        difficulty_level: 'beginner',
        starter_data: { array: [3, 8, 12, 17, 23, 31, 38, 42, 56], target: 31, initial_low: 0, initial_high: 8 },
        is_demo_available: true,
      },
    ],
    exercise_solutions: [
      {
        exercise_id: '44444444-4444-4444-8444-444444444401',
        expected_answer: 'SECRET_EXPECTED_ANSWER_DO_NOT_LEAK',
        evaluation_config: { verifier: 'binary_search_step1' },
        hint_templates: ['Compute mid = floor((0 + 8)/2)', 'Compare array[4] = 23 with 31'],
        solution_explanation: 'Full walkthrough: mid=4 (23 < 31), eliminate left half [0..4].',
      },
    ],
    enrollments: [],
    learning_sessions: [],
    learner_responses: [],
    session_hints: [],
    topic_mastery: [],
    achievements: [
      { id: '55555555-5555-4555-8555-555555555501', slug: 'first-session', name: 'First Concept Explored', description: 'Completed first session', criteria: { min_completed_sessions: 1 } },
    ],
    user_achievements: [],
  };

  function makeQuery(tableName, actorUserId = null, isAdmin = false) {
    let filters = [];
    let orderBy = null;
    let limitCount = null;
    let operation = 'select';
    let payload = null;
    let headCountOnly = false;

    const builder = {
      select(_cols, opts = {}) {
        if (opts.head) headCountOnly = true;
        return builder;
      },
      eq(col, val) {
        filters.push((row) => row[col] === val);
        return builder;
      },
      order(col, { ascending = true } = {}) {
        orderBy = { col, ascending };
        return builder;
      },
      limit(n) {
        limitCount = n;
        return builder;
      },
      insert(data) {
        operation = 'insert';
        payload = data;
        return builder;
      },
      upsert(data) {
        operation = 'upsert';
        payload = data;
        return builder;
      },
      update(data) {
        operation = 'update';
        payload = data;
        return builder;
      },
      async single() {
        const res = await builder.execute();
        return { data: Array.isArray(res.data) ? res.data[0] || null : res.data, error: res.error };
      },
      async maybeSingle() {
        const res = await builder.execute();
        return { data: Array.isArray(res.data) ? res.data[0] || null : res.data, error: res.error };
      },
      then(resolve, reject) {
        return builder.execute().then(resolve, reject);
      },
      async execute() {
        // Simulate RLS isolation on private tables
        const rlsOwnerTables = new Set([
          'enrollments',
          'learning_sessions',
          'learner_responses',
          'session_hints',
          'topic_mastery',
          'user_achievements',
          'learning_preferences',
        ]);

        const rows = tables[tableName] || [];

        if (operation === 'insert') {
          const item = { id: crypto.randomUUID(), created_at: new Date().toISOString(), started_at: new Date().toISOString(), last_activity_at: new Date().toISOString(), ...payload };
          rows.push(item);
          return { data: item, error: null };
        }

        if (operation === 'upsert') {
          let existing = null;
          if (tableName === 'profiles') existing = rows.find((r) => r.id === payload.id);
          else if (tableName === 'enrollments') existing = rows.find((r) => r.user_id === payload.user_id && r.course_id === payload.course_id);
          else if (tableName === 'topic_mastery') existing = rows.find((r) => r.user_id === payload.user_id && r.topic_slug === payload.topic_slug);
          else if (tableName === 'learning_preferences') existing = rows.find((r) => r.user_id === payload.user_id);

          if (existing) {
            Object.assign(existing, payload);
            return { data: existing, error: null };
          }
          const created = { id: crypto.randomUUID(), ...payload };
          rows.push(created);
          return { data: created, error: null };
        }

        if (operation === 'update') {
          const matched = rows.filter((r) => {
            if (!isAdmin && rlsOwnerTables.has(tableName) && r.user_id !== actorUserId) return false;
            if (!isAdmin && tableName === 'profiles' && r.id !== actorUserId) return false;
            return filters.every((fn) => fn(r));
          });
          matched.forEach((m) => Object.assign(m, payload));
          return { data: matched, error: null };
        }

        let result = rows.filter((r) => {
          if (!isAdmin && rlsOwnerTables.has(tableName) && r.user_id !== actorUserId) return false;
          if (!isAdmin && tableName === 'profiles' && r.id !== actorUserId) return false;
          return filters.every((fn) => fn(r));
        });

        // Attach simple joins expected by routes
        result = result.map((r) => {
          const copy = { ...r };
          if (tableName === 'courses') {
            copy.subjects = tables.subjects.find((s) => s.id === r.subject_id) || null;
            copy.lessons = tables.lessons.filter((l) => l.course_id === r.id);
          }
          if (tableName === 'lessons') {
            copy.courses = tables.courses.find((c) => c.id === r.course_id) || null;
          }
          if (tableName === 'learning_sessions') {
            copy.lessons = tables.lessons.find((l) => l.id === r.lesson_id) || null;
          }
          if (tableName === 'user_achievements') {
            copy.achievements = tables.achievements.find((a) => a.id === r.achievement_id) || null;
          }
          return copy;
        });

        if (orderBy) {
          result.sort((a, b) => (a[orderBy.col] > b[orderBy.col] ? 1 : -1) * (orderBy.ascending ? 1 : -1));
        }
        if (limitCount) {
          result = result.slice(0, limitCount);
        }
        if (headCountOnly) {
          return { count: result.length, data: null, error: null };
        }
        return { data: result, error: null };
      },
    };
    return builder;
  }

  function makeClient(actorUserId = null, isAdmin = false) {
    return {
      from: (table) => makeQuery(table, actorUserId, isAdmin),
      auth: {
        async getUser(token) {
          const user = users.get(token);
          return user ? { data: { user }, error: null } : { data: { user: null }, error: { message: 'Invalid token' } };
        },
        async signOut() {
          return { error: null };
        },
      },
    };
  }

  return {
    getPublicClient: () => makeClient(null, false),
    getUserClient: (token) => {
      const user = users.get(token);
      return makeClient(user?.id || null, false);
    },
    getAdminClient: () => makeClient(null, true),
  };
}

function createMockGeminiService() {
  return {
    async generateTutorFeedback({ deterministicResult }) {
      return {
        praise: 'Good effort on your trace!',
        diagnosis: deterministicResult.summaryNote,
        explanation: 'Binary Search compares the midpoint and discards half of the sorted range.',
        follow_up_question: deterministicResult.isCorrect ? '' : 'What is at index 4?',
        misconception_tags: deterministicResult.misconceptionTags || [],
        ai_assessed_correct: Boolean(deterministicResult.isCorrect),
      };
    },
    async generateHint({ hintsUsed }) {
      return {
        hint: `Mock hint #${hintsUsed + 1}: compute floor((low + high) / 2).`,
        concept_focus: 'midpoint',
      };
    },
    async generateSessionSummary({ lesson, hintsUsed, verifiedSolved }) {
      return {
        practiced: lesson.title,
        understood_correctly: verifiedSolved ? ['Correctly traced step 1'] : [],
        needs_improvement: verifiedSolved ? [] : ['Practice index calculation'],
        next_steps: ['Continue to intermediate boundaries'],
        encouragement: 'Great progress!',
        hints_used: hintsUsed,
        verified: verifiedSolved,
      };
    },
    async answerConceptQuestion({ question }) {
      return {
        explanation: `Concept answer for: ${question}`,
        check_understanding_question: 'Can Binary Search run on unsorted arrays?',
        key_takeaway: 'Sorted order enables halving.',
      };
    },
    async solveOrFixAssistant({ promptText, mode, language, staticAnalysis }) {
      return {
        title: `Mock AI ${mode} solution (${language})`,
        answer: mode === 'code' ? 'Fixed the code bugs.' : `Answered: ${promptText}`,
        what_was_wrong: staticAnalysis?.issues || [],
        fixed_code: staticAnalysis?.fixedCode || '',
        steps: ['Step 1: Analyzed input', 'Step 2: Verified solution'],
        follow_up_tip: 'Test edge cases carefully.',
      };
    },
  };
}

function dispatchRequest(app, { method = 'GET', url, headers = {}, body = null }) {
  return new Promise((resolve, reject) => {
    const req = new PassThrough();
    req.method = method;
    req.url = url;
    req.originalUrl = url;
    req.headers = { host: 'localhost', ...Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])) };
    req.socket = { remoteAddress: '127.0.0.1' };
    req.connection = req.socket;

    const bodyStr = body ? JSON.stringify(body) : null;
    if (bodyStr && !req.headers['content-length']) {
      req.headers['content-length'] = String(Buffer.byteLength(bodyStr));
    }

    const resHeaders = {};
    const chunks = [];
    const res = new EventEmitter();
    res.statusCode = 200;
    res.setHeader = (k, v) => {
      resHeaders[k.toLowerCase()] = v;
    };
    res.getHeader = (k) => resHeaders[k.toLowerCase()];
    res.removeHeader = (k) => {
      delete resHeaders[k.toLowerCase()];
    };
    res.writeHead = (code, hdrs = {}) => {
      res.statusCode = code;
      Object.entries(hdrs).forEach(([k, v]) => {
        resHeaders[k.toLowerCase()] = v;
      });
    };
    res.write = (chunk) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      return true;
    };
    res.end = (chunk) => {
      if (chunk) res.write(chunk);
      const raw = Buffer.concat(chunks).toString('utf8');
      resolve({
        status: res.statusCode,
        headers: resHeaders,
        text: async () => raw,
        json: async () => JSON.parse(raw),
      });
    };

    if (bodyStr) {
      req.push(Buffer.from(bodyStr));
    }
    req.push(null);

    app.handle(req, res, (err) => {
      if (err) reject(err);
    });
  });
}

describe('Learnwise API Security, Session Limits & Persistence Flow', () => {
  const app = createApp({
    config: {
      port: 0,
      nodeEnv: 'test',
      corsOrigin: '*',
      appBaseUrl: 'http://localhost:3000',
      geminiApiKey: 'mock-key',
      geminiModel: 'gemini-4-hydrogen',
      supabaseUrl: 'https://mock.supabase.co',
      supabaseAnonKey: 'mock-anon',
      supabaseServiceRoleKey: 'mock-service-role',
      defaultMaxTurns: 10,
      defaultMaxHints: 5,
      demoMaxTurns: 3,
      demoMaxHints: 2,
      aiRequestTimeoutMs: 5000,
    },
    supabaseProvider: createInMemorySupabaseProvider(),
    geminiService: createMockGeminiService(),
    disableRateLimit: true,
  });

  it('exposes health without leaking API keys', async () => {
    const res = await dispatchRequest(app, { url: '/api/health' });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, 'ok');
    assert.equal(JSON.stringify(body).includes('mock-key'), false);
    assert.equal(JSON.stringify(body).includes('mock-service-role'), false);
  });

  it('rejects unauthenticated access to protected routes', async () => {
    for (const route of ['/api/dashboard', '/api/learning-sessions', '/api/auth/me']) {
      const res = await dispatchRequest(app, { url: route });
      assert.equal(res.status, 401);
    }
  });

  it('never leaks private expected answers on public lesson endpoints', async () => {
    const res = await dispatchRequest(app, { url: '/api/lessons/binary-search' });
    assert.equal(res.status, 200);
    const text = await res.text();
    assert.equal(text.includes('SECRET_EXPECTED_ANSWER_DO_NOT_LEAK'), false);
    assert.equal(text.includes('evaluation_config'), false);
  });

  it('enforces demo mode 3-turn and 2-hint limits on the backend and isolates users', async () => {
    // 1. Start demo session as User A
    const startRes = await dispatchRequest(app, {
      method: 'POST',
      url: '/api/learning-sessions',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: {
        lesson_id: '33333333-3333-4333-8333-333333333301',
        exercise_id: '44444444-4444-4444-8444-444444444401',
        session_mode: 'demo',
      },
    });
    assert.equal(startRes.status, 201);
    const startBody = await startRes.json();
    const sessionId = startBody.session.id;
    assert.equal(startBody.session.max_turns, 3);
    assert.equal(startBody.session.max_hints, 2);

    // 2. User B cannot access User A's session
    const crossRes = await dispatchRequest(app, {
      url: `/api/learning-sessions/${sessionId}`,
      headers: { Authorization: 'Bearer token-user-b' },
    });
    assert.equal(crossRes.status, 404);

    // 3. Enforce 2 hints max
    for (let i = 0; i < 2; i += 1) {
      const hRes = await dispatchRequest(app, {
        method: 'POST',
        url: `/api/learning-sessions/${sessionId}/hint`,
        headers: { Authorization: 'Bearer token-user-a' },
      });
      assert.equal(hRes.status, 201);
    }
    const thirdHint = await dispatchRequest(app, {
      method: 'POST',
      url: `/api/learning-sessions/${sessionId}/hint`,
      headers: { Authorization: 'Bearer token-user-a' },
    });
    assert.equal(thirdHint.status, 409);

    // 4. Enforce 3 turns max
    for (let t = 1; t <= 3; t += 1) {
      const rRes = await dispatchRequest(app, {
        method: 'POST',
        url: `/api/learning-sessions/${sessionId}/responses`,
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer token-user-a',
        },
        body: {
          response_text:
            t === 3
              ? 'mid is index 4 value 23, eliminate the left half because 23 < 31'
              : 'Maybe index 2?',
        },
      });
      assert.equal(rRes.status, 201);
      const rBody = await rRes.json();
      assert.equal(rBody.response.is_correct, t === 3);
    }
    const fourthTurn = await dispatchRequest(app, {
      method: 'POST',
      url: `/api/learning-sessions/${sessionId}/responses`,
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: { response_text: 'extra turn' },
    });
    assert.equal(fourthTurn.status, 409);

    // 5. Complete session & verify dashboard reflects persisted DB progress
    const compRes = await dispatchRequest(app, {
      method: 'POST',
      url: `/api/learning-sessions/${sessionId}/complete`,
      headers: { Authorization: 'Bearer token-user-a' },
    });
    assert.equal(compRes.status, 200);
    const compBody = await compRes.json();
    assert.equal(compBody.session.status, 'completed');
    assert.equal(compBody.summary.verified, true);

    const dashRes = await dispatchRequest(app, {
      url: '/api/dashboard',
      headers: { Authorization: 'Bearer token-user-a' },
    });
    assert.equal(dashRes.status, 200);
    const dash = await dashRes.json();
    assert.equal(dash.stats.completed_sessions_count, 1);
    assert.equal(dash.topic_mastery.length, 1);
  });

  it('updates learning level, preferences, diagnostic, and validates empty responses', async () => {
    // Update profile & preferences
    const profRes = await dispatchRequest(app, {
      method: 'PATCH',
      url: '/api/profile',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: {
        learning_level: 'intermediate',
        preferred_language: 'javascript',
        preferred_explanation_style: 'analogy',
      },
    });
    assert.equal(profRes.status, 200);
    const profBody = await profRes.json();
    assert.equal(profBody.profile.learning_level, 'intermediate');
    assert.equal(profBody.profile.preferred_explanation_style, 'analogy');

    const prefRes = await dispatchRequest(app, {
      method: 'PATCH',
      url: '/api/preferences',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: { daily_goal_minutes: 35 },
    });
    assert.equal(prefRes.status, 200);
    const prefBody = await prefRes.json();
    assert.equal(prefBody.preferences.daily_goal_minutes, 35);

    // Diagnostic does not force level change when apply_recommended is false
    const diagRes = await dispatchRequest(app, {
      method: 'POST',
      url: '/api/diagnostic',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: {
        answers: { q1: 'b', q2: 'b', q3: 'a', q4: 'b', q5: 'b' },
        apply_recommended: false,
      },
    });
    assert.equal(diagRes.status, 200);
    const diagBody = await diagRes.json();
    assert.equal(diagBody.evaluation.recommendedLevel, 'advanced');
    assert.equal(diagBody.profile.learning_level, 'intermediate');

    // Quick AI concept tutor adapts to updated profile
    const tutorRes = await dispatchRequest(app, {
      method: 'POST',
      url: '/api/tutor',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: { question: 'Why is Binary Search O(log n)?' },
    });
    assert.equal(tutorRes.status, 200);
    const tutorBody = await tutorRes.json();
    assert.equal(tutorBody.adapted_to.learning_level, 'intermediate');
    assert.equal(tutorBody.adapted_to.explanation_style, 'analogy');

    // Start standard session and verify empty response is rejected + solution reveal works
    const sessRes = await dispatchRequest(app, {
      method: 'POST',
      url: '/api/learning-sessions',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: { lesson_id: '33333333-3333-4333-8333-333333333301', session_mode: 'standard' },
    });
    assert.equal(sessRes.status, 201);
    const sessBody = await sessRes.json();
    assert.equal(sessBody.session.max_turns, 10);

    const emptyResp = await dispatchRequest(app, {
      method: 'POST',
      url: `/api/learning-sessions/${sessBody.session.id}/responses`,
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: { response_text: '   ' },
    });
    assert.equal(emptyResp.status, 400);

    const solResp = await dispatchRequest(app, {
      method: 'POST',
      url: `/api/learning-sessions/${sessBody.session.id}/solution`,
      headers: { Authorization: 'Bearer token-user-a' },
    });
    assert.equal(solResp.status, 200);
    const solBody = await solResp.json();
    assert.ok(solBody.solution_explanation.includes('mid=4'));
  });

  it('solves math problems and checks learner answers via /api/math/solve', async () => {
    const res = await dispatchRequest(app, {
      method: 'POST',
      url: '/api/math/solve',
      headers: { 'Content-Type': 'application/json' },
      body: { problem: '2x + 5 = 15', learner_answer: '5' },
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.answer, 'x = 5');
    assert.equal(body.verification.is_correct, true);

    const badRes = await dispatchRequest(app, {
      method: 'POST',
      url: '/api/math/solve',
      headers: { 'Content-Type': 'application/json' },
      body: { problem: '10 / 0' },
    });
    assert.equal(badRes.status, 400);
  });

  it('handles math, broken code fixing, and concept questions via /api/assistant/solve', async () => {
    const mathRes = await dispatchRequest(app, {
      method: 'POST',
      url: '/api/assistant/solve',
      headers: { 'Content-Type': 'application/json' },
      body: { question: '3(x - 2) = 12', mode: 'auto' },
    });
    assert.equal(mathRes.status, 200);
    const mathBody = await mathRes.json();
    assert.equal(mathBody.mode, 'math');
    assert.equal(mathBody.answer, 'x = 6');

    const codeRes = await dispatchRequest(app, {
      method: 'POST',
      url: '/api/assistant/solve',
      headers: { 'Content-Type': 'application/json' },
      body: {
        question: 'let high = arr.length;\nif (arr[0] = 3) { low = mid; }',
        mode: 'code',
        language: 'javascript',
      },
    });
    assert.equal(codeRes.status, 200);
    const codeBody = await codeRes.json();
    assert.equal(codeBody.mode, 'code');
    assert.ok(codeBody.what_was_wrong.length >= 2);
    assert.ok(codeBody.fixed_code.includes('arr.length - 1'));
    assert.ok(codeBody.fixed_code.includes('==='));
  });

  it('exports working Vercel serverless Express handler from api/index.js', async () => {
    const { default: serverlessApp } = await import('../api/index.js');
    assert.equal(typeof serverlessApp, 'function');
    const res = await dispatchRequest(serverlessApp, { url: '/api/health' });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, 'ok');
  });

  it('contains no server secrets in public browser files', async () => {
    const publicDir = path.resolve(process.cwd(), 'public');
    for (const file of ['index.html', 'app.js', 'style.css']) {
      const content = await fs.readFile(path.join(publicDir, file), 'utf8');
      assert.equal(content.includes('GEMINI_API_KEY'), false);
      assert.equal(content.includes('SUPABASE_SERVICE_ROLE_KEY'), false);
    }
  });
});
