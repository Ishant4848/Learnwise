// Learnwise — AI Learning Companion Frontend (Vanilla ES6+)
// Connects strictly to Express REST endpoints; never embeds API secrets.

const AUTH_STORAGE_KEY = 'learnwise_auth_session';
const BINARY_ARRAY_DEFAULT = [3, 8, 12, 17, 23, 31, 38, 42, 56];
const BINARY_TARGET_DEFAULT = 31;

const state = {
  auth: loadStoredAuth(),
  user: null,
  profile: null,
  preferences: null,
  subjects: [],
  courses: [],
  dashboard: null,
  diagnosticQuestions: [],
  currentView: 'landing',
  activeLesson: null,
  activeExercises: [],
  selectedExerciseId: null,
  activeSession: null,
  sessionResponses: [],
  sessionHints: [],
  revealedSolution: null,
  activeSubjectFilter: 'all',
  landingViz: {
    array: [...BINARY_ARRAY_DEFAULT],
    target: BINARY_TARGET_DEFAULT,
    low: 0,
    high: 8,
    mid: null,
    eliminatedIndices: [],
    foundIndex: -1,
    stepCount: 0,
    done: false,
  },
  workspaceViz: {
    array: [...BINARY_ARRAY_DEFAULT],
    target: BINARY_TARGET_DEFAULT,
    low: 0,
    high: 8,
    mid: null,
    eliminatedIndices: [],
    foundIndex: -1,
  },
};

function loadStoredAuth() {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.access_token ? parsed : null;
  } catch {
    return null;
  }
}

function saveStoredAuth(session) {
  state.auth = session;
  try {
    if (session?.access_token) {
      localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
    } else {
      localStorage.removeItem(AUTH_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

function el(tag, className = '', textContent = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (textContent !== undefined && textContent !== null && textContent !== '') {
    node.textContent = String(textContent);
  }
  return node;
}

function showToast(message) {
  const region = document.getElementById('toast-region');
  if (!region) return;
  const toast = el('div', 'toast', message);
  region.appendChild(toast);
  setTimeout(() => {
    toast.remove();
  }, 4000);
}

async function apiFetch(path, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };

  if (state.auth?.access_token) {
    headers.Authorization = `Bearer ${state.auth.access_token}`;
  }

  let res = await fetch(path, {
    ...options,
    headers,
  });

  // Attempt transparent token refresh once on 401
  if (res.status === 401 && state.auth?.refresh_token && !options._retried) {
    const refreshRes = await fetch('/api/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: state.auth.refresh_token }),
    });
    if (refreshRes.ok) {
      const refreshData = await refreshRes.json();
      saveStoredAuth(refreshData.session);
      headers.Authorization = `Bearer ${refreshData.session.access_token}`;
      res = await fetch(path, { ...options, headers, _retried: true });
    } else {
      saveStoredAuth(null);
      state.user = null;
      state.profile = null;
    }
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errMsg = data?.error?.message || `Request failed (${res.status})`;
    const error = new Error(errMsg);
    error.status = res.status;
    error.code = data?.error?.code;
    throw error;
  }

  return data;
}

function renderArrayVisualizer(container, vizState) {
  if (!container) return;
  container.replaceChildren();
  const { array, low, high, mid, eliminatedIndices = [], foundIndex = -1 } = vizState;
  const elimSet = new Set(eliminatedIndices);

  array.forEach((value, idx) => {
    const cell = el('div', 'array-cell');
    if (elimSet.has(idx)) cell.classList.add('is-eliminated');
    if (idx === mid) cell.classList.add('is-mid');
    if (idx === foundIndex) cell.classList.add('is-found');
    if (idx === low || idx === high) cell.classList.add('is-bound');

    const labels = [];
    if (idx === foundIndex) {
      labels.push('FOUND');
    } else {
      if (idx === low) labels.push('L');
      if (idx === mid) labels.push('MID');
      if (idx === high) labels.push('H');
    }

    cell.title = `Index ${idx}: value ${value}${idx === low ? ' (low)' : ''}${idx === mid ? ' (mid)' : ''}${idx === high ? ' (high)' : ''}${idx === foundIndex ? ' (FOUND)' : ''}`;
    cell.appendChild(el('span', 'cell-idx', `[${idx}]`));
    cell.appendChild(el('span', 'cell-val', String(value)));
    cell.appendChild(el('span', 'cell-ptr', labels.join('/')));
    container.appendChild(cell);
  });
}

function updateLandingVisualizerUI() {
  const container = document.getElementById('landing-array-visualizer');
  const readout = document.getElementById('landing-visualizer-readout');
  const status = document.getElementById('preview-step-status');
  const stepBtn = document.getElementById('landing-viz-step-btn');

  renderArrayVisualizer(container, state.landingViz);
  if (status) {
    status.textContent = state.landingViz.done
      ? `Found in ${state.landingViz.stepCount} steps`
      : `Step ${state.landingViz.stepCount} of 3`;
  }
  if (stepBtn) {
    stepBtn.disabled = state.landingViz.done;
  }
  if (readout) {
    if (state.landingViz.done && state.landingViz.foundIndex >= 0) {
      readout.textContent = `Target 31 found at index ${state.landingViz.foundIndex}! Only ${state.landingViz.stepCount} comparisons needed instead of 9.`;
    } else if (state.landingViz.mid === null) {
      readout.textContent = 'Initial range: low = 0, high = 8. Click "Next Step" to compute mid.';
    } else {
      readout.textContent = `Checked mid = ${state.landingViz.mid} (value ${state.landingViz.array[state.landingViz.mid]}). Updated search window to low = ${state.landingViz.low}, high = ${state.landingViz.high}.`;
    }
  }
}

async function stepLandingVisualizer() {
  const viz = state.landingViz;
  if (viz.done) return;

  try {
    const step = await apiFetch('/api/binary-search/step', {
      method: 'POST',
      body: JSON.stringify({
        array: viz.array,
        target: viz.target,
        low: viz.low,
        high: viz.high,
      }),
    });

    viz.stepCount += 1;
    viz.mid = step.mid;
    viz.eliminatedIndices = step.eliminatedIndices || [];
    viz.foundIndex = step.foundIndex;
    viz.done = Boolean(step.done);
    if (!step.done) {
      viz.low = step.nextLow;
      viz.high = step.nextHigh;
    }
    updateLandingVisualizerUI();
  } catch (err) {
    showToast(err.message);
  }
}

function resetLandingVisualizer() {
  state.landingViz = {
    array: [...BINARY_ARRAY_DEFAULT],
    target: BINARY_TARGET_DEFAULT,
    low: 0,
    high: 8,
    mid: null,
    eliminatedIndices: [],
    foundIndex: -1,
    stepCount: 0,
    done: false,
  };
  updateLandingVisualizerUI();
}

// ---------------------------------------------------------------------------
// Auth Modal Management
// ---------------------------------------------------------------------------
let authMode = 'login';

function openAuthModal(mode = 'login') {
  authMode = mode;
  const modal = document.getElementById('auth-modal');
  const title = document.getElementById('auth-modal-title');
  const subtitle = document.getElementById('auth-modal-subtitle');
  const nameGroup = document.getElementById('auth-name-group');
  const pwGroup = document.getElementById('auth-password-group');
  const pwInput = document.getElementById('auth-password');
  const submitBtn = document.getElementById('auth-submit-btn');
  const alertBox = document.getElementById('auth-alert');

  alertBox.className = 'alert hidden';
  alertBox.textContent = '';

  document.querySelectorAll('.auth-tab').forEach((tab) => {
    tab.classList.toggle('active', tab.dataset.authTab === mode);
  });

  if (mode === 'signup') {
    title.textContent = 'Create your Learnwise account';
    subtitle.textContent = 'Personalize your learning level, language, and AI tutor style.';
    nameGroup.classList.remove('hidden');
    pwGroup.classList.remove('hidden');
    pwInput.required = true;
    pwInput.autocomplete = 'new-password';
    submitBtn.textContent = 'Create Account';
  } else if (mode === 'reset') {
    title.textContent = 'Reset your password';
    subtitle.textContent = 'Enter your email and we will send a password reset link.';
    nameGroup.classList.add('hidden');
    pwGroup.classList.add('hidden');
    pwInput.required = false;
    submitBtn.textContent = 'Send Reset Link';
  } else {
    title.textContent = 'Sign in to Learnwise';
    subtitle.textContent = 'Resume your saved lessons, hints, and mastery progress.';
    nameGroup.classList.add('hidden');
    pwGroup.classList.remove('hidden');
    pwInput.required = true;
    pwInput.autocomplete = 'current-password';
    submitBtn.textContent = 'Log In';
  }

  modal.classList.remove('hidden');
  document.getElementById('auth-email').focus();
}

function closeAuthModal() {
  document.getElementById('auth-modal').classList.add('hidden');
}

function showAuthAlert(type, message) {
  const alertBox = document.getElementById('auth-alert');
  alertBox.className = `alert alert-${type}`;
  alertBox.textContent = message;
}

async function handleAuthSubmit(event) {
  event.preventDefault();
  const submitBtn = document.getElementById('auth-submit-btn');
  const email = document.getElementById('auth-email').value.trim();
  const password = document.getElementById('auth-password').value;
  const displayName = document.getElementById('auth-display-name').value.trim();

  submitBtn.disabled = true;
  const originalLabel = submitBtn.textContent;
  submitBtn.textContent = 'Please wait...';

  try {
    if (authMode === 'reset') {
      const res = await apiFetch('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      showAuthAlert('success', res.message);
    } else if (authMode === 'signup') {
      const res = await apiFetch('/api/auth/signup', {
        method: 'POST',
        body: JSON.stringify({ email, password, display_name: displayName }),
      });
      if (res.session?.access_token) {
        saveStoredAuth(res.session);
        state.user = res.user;
        state.profile = res.profile;
        closeAuthModal();
        showToast('Welcome to Learnwise!');
        await enterAuthenticatedApp('dashboard');
      } else {
        showAuthAlert('info', res.message);
      }
    } else {
      const res = await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      saveStoredAuth(res.session);
      state.user = res.user;
      state.profile = res.profile;
      closeAuthModal();
      showToast('Signed in successfully.');
      await enterAuthenticatedApp('dashboard');
    }
  } catch (err) {
    showAuthAlert('error', err.message);
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = originalLabel;
  }
}

// ---------------------------------------------------------------------------
// Public Catalog Rendering
// ---------------------------------------------------------------------------
async function loadPublicCatalog() {
  const grid = document.getElementById('public-courses-grid');
  try {
    const [subjData, courseData] = await Promise.all([
      apiFetch('/api/subjects'),
      apiFetch('/api/courses'),
    ]);
    state.subjects = subjData.subjects || [];
    state.courses = courseData.courses || [];
    renderPublicCoursesGrid();
  } catch (err) {
    if (grid) {
      grid.replaceChildren();
      const box = el('div', 'card');
      box.appendChild(el('h3', '', 'Curriculum Unavailable'));
      box.appendChild(
        el(
          'p',
          'section-subtitle',
          `Connect Supabase in .env and run migrations/seed SQL to load courses. (${err.message})`
        )
      );
      grid.appendChild(box);
    }
  }
}

function renderPublicCoursesGrid() {
  const grid = document.getElementById('public-courses-grid');
  if (!grid) return;
  grid.replaceChildren();

  if (state.courses.length === 0) {
    grid.appendChild(el('div', 'empty-state', 'No published courses found yet.'));
    return;
  }

  state.courses.forEach((course) => {
    const card = el('article', 'card');
    const topRow = el('div', 'action-row');
    topRow.style.justifyContent = 'space-between';
    topRow.style.marginBottom = '0.5rem';

    topRow.appendChild(el('span', 'pill pill-blue', course.subjects?.name || 'Computer Science'));
    const lessonCount = course.lessons.length;
    const statusPill =
      course.availability_status === 'available'
        ? el('span', 'pill pill-emerald', `${lessonCount} Lesson${lessonCount === 1 ? '' : 's'} Available`)
        : el('span', 'pill pill-muted', 'Coming Soon');
    topRow.appendChild(statusPill);

    card.appendChild(topRow);
    card.appendChild(el('h3', '', course.title));
    card.appendChild(el('p', 'section-subtitle', course.description));

    if (course.lessons.length > 0) {
      const list = el('ul', 'check-list');
      course.lessons.slice(0, 3).forEach((lesson) => {
        list.appendChild(el('li', '', `${lesson.title} (${lesson.difficulty_level})`));
      });
      card.appendChild(list);
    }

    const footer = el('div', 'action-row');
    footer.style.marginTop = '1rem';
    const actionBtn = el(
      'button',
      course.availability_status === 'available' ? 'btn btn-primary btn-sm' : 'btn btn-outline btn-sm',
      course.availability_status === 'available' ? 'Start Course' : 'View Curriculum'
    );
    actionBtn.type = 'button';
    actionBtn.addEventListener('click', () => {
      if (state.user) {
        if (course.lessons[0]) {
          openLessonInWorkspace(course.lessons[0].id);
        } else {
          enterAuthenticatedApp('catalog');
        }
      } else {
        openAuthModal('signup');
      }
    });
    footer.appendChild(actionBtn);
    card.appendChild(footer);
    grid.appendChild(card);
  });
}

// ---------------------------------------------------------------------------
// Authenticated App Shell & Navigation
// ---------------------------------------------------------------------------
function showPublicHome() {
  document.getElementById('public-header').classList.remove('hidden');
  document.getElementById('main-content').classList.remove('hidden');
  document.getElementById('app-shell').classList.add('hidden');
  updatePublicHeaderButtons();
}

function updatePublicHeaderButtons() {
  const actions = document.getElementById('public-header-actions');
  if (!actions) return;
  actions.replaceChildren();
  if (state.user) {
    const dashBtn = el('button', 'btn btn-primary', 'Go to Dashboard');
    dashBtn.type = 'button';
    dashBtn.addEventListener('click', () => enterAuthenticatedApp('dashboard'));
    actions.appendChild(dashBtn);
  } else {
    const loginBtn = el('button', 'btn btn-ghost', 'Log In');
    loginBtn.type = 'button';
    loginBtn.addEventListener('click', () => openAuthModal('login'));
    const signupBtn = el('button', 'btn btn-primary', 'Start Learning');
    signupBtn.type = 'button';
    signupBtn.addEventListener('click', () => openAuthModal('signup'));
    actions.appendChild(loginBtn);
    actions.appendChild(signupBtn);
  }
}

async function enterAuthenticatedApp(initialView = 'dashboard') {
  document.getElementById('public-header').classList.add('hidden');
  document.getElementById('main-content').classList.add('hidden');
  document.getElementById('app-shell').classList.remove('hidden');

  if (!state.profile) {
    const me = await apiFetch('/api/auth/me');
    state.user = me.user;
    state.profile = me.profile;
    state.preferences = me.preferences;
  }

  updateSidebarUserUI();
  await switchAppView(initialView);
}

function updateSidebarUserUI() {
  const nameEl = document.getElementById('sidebar-user-name');
  const levelEl = document.getElementById('sidebar-level-badge');
  const styleEl = document.getElementById('topbar-style-pill');
  if (nameEl) nameEl.textContent = state.profile?.display_name || state.user?.email || 'Learner';
  if (levelEl) levelEl.textContent = capitalize(state.profile?.learning_level || 'beginner');
  if (styleEl) {
    styleEl.textContent = `Style: ${formatStyleLabel(state.profile?.preferred_explanation_style || 'step_by_step')} · ${capitalize(state.profile?.preferred_language || 'python')}`;
  }
}

function capitalize(str) {
  if (!str) return '';
  return str.charAt(0).toUpperCase() + str.slice(1);
}

function formatStyleLabel(style) {
  const map = {
    simple: 'Simple',
    step_by_step: 'Step-by-step',
    analogy: 'Analogy',
    code_example: 'Code example',
    visual: 'Visual',
    practice_first: 'Practice-first',
  };
  return map[style] || style;
}

async function switchAppView(viewName) {
  if (viewName === 'landing') {
    showPublicHome();
    return;
  }

  state.currentView = viewName;
  document.getElementById('app-sidebar').classList.remove('is-open');
  document.querySelectorAll('.sidebar-link[data-view]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === viewName);
  });

  const titles = {
    dashboard: 'Student Dashboard',
    catalog: 'Courses & Lessons',
    workspace: 'AI Learning Studio',
    qa: 'Question & Answer Window',
    math: 'Math Problem Solver',
    progress: 'Progress & Session History',
    diagnostic: 'Learning Level Diagnostic',
    preferences: 'Preferences & Learning Profile',
  };
  document.getElementById('app-page-title').textContent = titles[viewName] || 'Learnwise';

  const container = document.getElementById('app-views');
  container.replaceChildren(el('div', 'card', 'Loading...'));

  try {
    if (viewName === 'dashboard') {
      await renderDashboardView(container);
    } else if (viewName === 'catalog') {
      await renderCatalogView(container);
    } else if (viewName === 'workspace') {
      await renderWorkspaceView(container);
    } else if (viewName === 'qa') {
      renderQAView(container);
    } else if (viewName === 'math') {
      renderMathSolverView(container);
    } else if (viewName === 'progress') {
      await renderProgressView(container);
    } else if (viewName === 'diagnostic') {
      await renderDiagnosticView(container);
    } else if (viewName === 'preferences') {
      await renderPreferencesView(container);
    }
  } catch (err) {
    container.replaceChildren();
    const errCard = el('div', 'card');
    errCard.appendChild(el('h3', '', 'Could not load view'));
    errCard.appendChild(el('p', 'section-subtitle', err.message));
    container.appendChild(errCard);
  }
}

// ---------------------------------------------------------------------------
// Dashboard View
// ---------------------------------------------------------------------------
async function renderDashboardView(container) {
  const data = await apiFetch('/api/dashboard');
  state.dashboard = data;
  state.profile = data.profile;
  state.preferences = data.preferences;
  updateSidebarUserUI();

  container.replaceChildren();

  // Welcome banner
  const welcomeCard = el('section', 'card');
  const headerRow = el('div', 'action-row');
  headerRow.style.justifyContent = 'space-between';

  const left = el('div');
  left.appendChild(
    el('h2', '', `Welcome back, ${data.profile.display_name || 'Learner'}`)
  );
  left.appendChild(
    el(
      'p',
      'section-subtitle',
      `Goal: ${data.profile.learning_goal} · Current Level: ${capitalize(data.profile.learning_level)}`
    )
  );
  headerRow.appendChild(left);

  const rightBtns = el('div', 'action-row');
  const diagBtn = el('button', 'btn btn-outline btn-sm', 'Take Level Diagnostic');
  diagBtn.type = 'button';
  diagBtn.addEventListener('click', () => switchAppView('diagnostic'));
  const prefBtn = el('button', 'btn btn-gold btn-sm', 'Customize Style & Level');
  prefBtn.type = 'button';
  prefBtn.addEventListener('click', () => switchAppView('preferences'));
  rightBtns.appendChild(diagBtn);
  rightBtns.appendChild(prefBtn);
  headerRow.appendChild(rightBtns);
  welcomeCard.appendChild(headerRow);
  container.appendChild(welcomeCard);

  // Honest DB Stats
  const statsGrid = el('section', 'stats-grid');
  const statItems = [
    {
      label: 'Overall Progress',
      value: `${data.stats.overall_progress_percent}%`,
      sub: `${data.stats.completed_lessons_count} of ${data.stats.total_available_lessons} available lessons completed`,
      progress: data.stats.overall_progress_percent,
    },
    {
      label: 'Mastered Topics',
      value: String(data.stats.mastered_topics_count),
      sub: 'Requires 2+ verified attempts & >= 80% score',
    },
    {
      label: 'Daily Goal',
      value: `${data.stats.today_minutes} / ${data.stats.daily_goal_minutes}m`,
      sub: `Current active streak: ${data.stats.streak_days} day(s)`,
    },
    {
      label: 'Learning Sessions',
      value: String(data.stats.total_sessions),
      sub: `${data.stats.active_sessions_count} in progress · ${data.stats.completed_sessions_count} completed`,
    },
  ];

  statItems.forEach((item) => {
    const card = el('article', 'stat-card');
    card.appendChild(el('div', 'stat-label', item.label));
    card.appendChild(el('div', 'stat-value', item.value));
    card.appendChild(el('div', 'stat-sub', item.sub));
    if (typeof item.progress === 'number') {
      const track = el('div', 'progress-bar-track');
      const fill = el('div', 'progress-bar-fill');
      fill.style.width = `${item.progress}%`;
      track.appendChild(fill);
      card.appendChild(track);
    }
    statsGrid.appendChild(card);
  });
  container.appendChild(statsGrid);

  // Recommendations + Recent Sessions
  const twoCol = el('section', 'grid-2');

  const recCard = el('div', 'card');
  recCard.appendChild(el('h3', '', 'Recommended Next Steps'));
  if (data.recommendations.length === 0) {
    recCard.appendChild(el('div', 'empty-state', 'Explore the catalog to start your first lesson.'));
  } else {
    const recList = el('div', 'form-stack');
    recList.style.marginTop = '0.8rem';
    data.recommendations.forEach((rec) => {
      const item = el('div', 'turn-bubble');
      item.appendChild(el('span', 'pill pill-gold', rec.type.replace(/_/g, ' ')));
      item.appendChild(el('h4', '', rec.title));
      item.appendChild(el('p', 'section-subtitle', rec.reason));
      const btn = el('button', 'btn btn-primary btn-sm', rec.session_id ? 'Resume Session' : 'Open Lesson');
      btn.type = 'button';
      btn.style.marginTop = '0.5rem';
      btn.addEventListener('click', () => {
        if (rec.session_id) {
          resumeSessionInWorkspace(rec.session_id);
        } else if (rec.lesson_id) {
          openLessonInWorkspace(rec.lesson_id);
        }
      });
      item.appendChild(btn);
      recList.appendChild(item);
    });
    recCard.appendChild(recList);
  }
  twoCol.appendChild(recCard);

  const recentCard = el('div', 'card');
  recentCard.appendChild(el('h3', '', 'Recent Learning Sessions'));
  if (data.recent_sessions.length === 0) {
    recentCard.appendChild(
      el('div', 'empty-state', 'No learning sessions recorded yet. Start Binary Search to begin!')
    );
  } else {
    const sessList = el('div', 'form-stack');
    sessList.style.marginTop = '0.8rem';
    data.recent_sessions.slice(0, 5).forEach((sess) => {
      const row = el('div', 'turn-bubble');
      const top = el('div', 'turn-meta');
      top.appendChild(el('strong', '', sess.lesson_title || 'Lesson'));
      top.appendChild(
        el(
          'span',
          sess.status === 'completed' ? 'pill pill-emerald' : 'pill pill-gold',
          sess.status === 'completed' ? 'Completed' : 'In Progress'
        )
      );
      row.appendChild(top);
      row.appendChild(
        el(
          'p',
          'section-subtitle',
          `Turns: ${sess.turn_count}/${sess.max_turns} · Hints: ${sess.hints_used}/${sess.max_hints} · Level: ${capitalize(sess.learning_level_snapshot)}`
        )
      );
      const btn = el(
        'button',
        'btn btn-outline btn-sm',
        sess.status === 'active' ? 'Resume' : 'Review Summary'
      );
      btn.type = 'button';
      btn.style.marginTop = '0.45rem';
      btn.addEventListener('click', () => resumeSessionInWorkspace(sess.id));
      row.appendChild(btn);
      sessList.appendChild(row);
    });
    recentCard.appendChild(sessList);
  }
  twoCol.appendChild(recentCard);
  container.appendChild(twoCol);

  // Topic Mastery & Strengths / Needs Attention
  const masteryGrid = el('section', 'grid-2');

  const strengthsCard = el('div', 'card');
  strengthsCard.appendChild(el('h3', '', 'Strengths & Developing Topics'));
  if (data.strengths.length === 0) {
    strengthsCard.appendChild(
      el('div', 'empty-state', 'Complete verified practice attempts to reveal your strengths.')
    );
  } else {
    data.strengths.forEach((m) => {
      const box = el('div', 'turn-bubble');
      box.style.marginTop = '0.6rem';
      box.appendChild(el('strong', '', `${m.topic_name} — ${m.mastery_status} (${m.mastery_score}%)`));
      box.appendChild(el('p', 'section-subtitle', `${m.correct_count}/${m.attempts_count} verified correct`));
      strengthsCard.appendChild(box);
    });
  }
  masteryGrid.appendChild(strengthsCard);

  const improveCard = el('div', 'card');
  improveCard.appendChild(el('h3', '', 'Topics Requiring Improvement'));
  if (data.needs_attention.length === 0) {
    improveCard.appendChild(
      el('div', 'empty-state', 'No struggling topics flagged yet. Misconceptions from practice will appear here.')
    );
  } else {
    data.needs_attention.forEach((m) => {
      const box = el('div', 'turn-bubble');
      box.style.marginTop = '0.6rem';
      box.appendChild(el('strong', '', `${m.topic_name} — ${m.mastery_status} (${m.mastery_score}%)`));
      if (m.recent_misconceptions?.length) {
        box.appendChild(
          el('p', 'section-subtitle', `Focus areas: ${m.recent_misconceptions.join(', ').replace(/_/g, ' ')}`)
        );
      }
      improveCard.appendChild(box);
    });
  }
  masteryGrid.appendChild(improveCard);
  container.appendChild(masteryGrid);
}

// ---------------------------------------------------------------------------
// Catalog View
// ---------------------------------------------------------------------------
async function renderCatalogView(container) {
  const [subjRes, courseRes] = await Promise.all([
    apiFetch('/api/subjects'),
    apiFetch('/api/courses'),
  ]);
  state.subjects = subjRes.subjects || [];
  state.courses = courseRes.courses || [];

  container.replaceChildren();

  const filterBar = el('div', 'filter-pills');
  const allBtn = el(
    'button',
    `filter-pill ${state.activeSubjectFilter === 'all' ? 'active' : ''}`,
    'All Subjects'
  );
  allBtn.type = 'button';
  allBtn.addEventListener('click', () => {
    state.activeSubjectFilter = 'all';
    renderCatalogView(container);
  });
  filterBar.appendChild(allBtn);

  state.subjects.forEach((subj) => {
    const btn = el(
      'button',
      `filter-pill ${state.activeSubjectFilter === subj.slug ? 'active' : ''}`,
      subj.name
    );
    btn.type = 'button';
    btn.addEventListener('click', () => {
      state.activeSubjectFilter = subj.slug;
      renderCatalogView(container);
    });
    filterBar.appendChild(btn);
  });
  container.appendChild(filterBar);

  const visibleCourses =
    state.activeSubjectFilter === 'all'
      ? state.courses
      : state.courses.filter((c) => c.subjects?.slug === state.activeSubjectFilter);

  const grid = el('div', 'grid-2');
  visibleCourses.forEach((course) => {
    const card = el('article', 'card');
    const header = el('div', 'action-row');
    header.style.justifyContent = 'space-between';
    header.appendChild(el('span', 'pill pill-blue', course.subjects?.name || 'Subject'));
    header.appendChild(
      el(
        'span',
        course.availability_status === 'available' ? 'pill pill-emerald' : 'pill pill-muted',
        course.availability_status === 'available' ? 'Available Now' : 'Coming Soon'
      )
    );
    card.appendChild(header);
    card.appendChild(el('h3', '', course.title));
    card.appendChild(el('p', 'section-subtitle', course.description));

    if (course.lessons.length > 0) {
      const lessonList = el('div', 'form-stack');
      lessonList.style.marginTop = '0.9rem';
      course.lessons.forEach((lesson) => {
        const lRow = el('div', 'turn-bubble');
        const meta = el('div', 'turn-meta');
        meta.appendChild(el('strong', '', `${lesson.sequence_number}. ${lesson.title}`));
        meta.appendChild(el('span', 'pill pill-muted', `${lesson.estimated_minutes} min`));
        lRow.appendChild(meta);

        const openBtn = el('button', 'btn btn-primary btn-sm', 'Open in AI Studio');
        openBtn.type = 'button';
        openBtn.addEventListener('click', () => openLessonInWorkspace(lesson.id));
        lRow.appendChild(openBtn);
        lessonList.appendChild(lRow);
      });
      card.appendChild(lessonList);
    } else {
      const comingBox = el('div', 'empty-state');
      comingBox.style.marginTop = '0.9rem';
      comingBox.textContent = 'Lessons for this track are planned and not yet published.';
      card.appendChild(comingBox);
    }

    grid.appendChild(card);
  });

  container.appendChild(grid);
}

// ---------------------------------------------------------------------------
// AI Learning Workspace (Main Feature)
// ---------------------------------------------------------------------------
async function openLessonInWorkspace(lessonIdOrSlug) {
  const data = await apiFetch(`/api/lessons/${encodeURIComponent(lessonIdOrSlug)}`);
  state.activeLesson = data.lesson;
  state.activeExercises = data.exercises || [];
  const preferredEx =
    state.activeExercises.find((e) => e.difficulty_level === state.profile?.learning_level) ||
    state.activeExercises[0] ||
    null;
  state.selectedExerciseId = preferredEx?.id || null;
  state.activeSession = null;
  state.sessionResponses = [];
  state.sessionHints = [];
  state.revealedSolution = null;

  resetWorkspaceVisualizerFromExercise(preferredEx);
  await enterAuthenticatedApp('workspace');
}

async function resumeSessionInWorkspace(sessionId) {
  const detail = await apiFetch(`/api/learning-sessions/${sessionId}`);
  const lessonRes = await apiFetch(`/api/lessons/${detail.lesson.id}`);
  state.activeLesson = lessonRes.lesson;
  state.activeExercises = lessonRes.exercises || [];
  state.selectedExerciseId = detail.exercise?.id || state.activeExercises[0]?.id || null;
  state.activeSession = detail.session;
  state.sessionResponses = detail.responses || [];
  state.sessionHints = detail.hints || [];
  state.revealedSolution = null;

  resetWorkspaceVisualizerFromExercise(detail.exercise);
  const lastVisual = [...state.sessionResponses].reverse().find((r) => r.feedback?.visual_state)?.feedback?.visual_state;
  if (lastVisual) {
    state.workspaceViz = { ...state.workspaceViz, ...lastVisual };
  }
  await switchAppView('workspace');
}

function resetWorkspaceVisualizerFromExercise(exercise) {
  const arr = exercise?.starter_data?.array || BINARY_ARRAY_DEFAULT;
  const target = exercise?.starter_data?.target ?? BINARY_TARGET_DEFAULT;
  const low = exercise?.starter_data?.initial_low ?? 0;
  const high = exercise?.starter_data?.initial_high ?? arr.length - 1;
  state.workspaceViz = {
    array: [...arr],
    target,
    low,
    high,
    mid: null,
    eliminatedIndices: Array.from({ length: arr.length }, (_, i) => i).filter((i) => i < low || i > high),
    foundIndex: -1,
  };
}

async function renderWorkspaceView(container) {
  if (!state.activeLesson) {
    // Load the preserved Binary Search sample lesson by default
    const data = await apiFetch('/api/lessons/binary-search');
    state.activeLesson = data.lesson;
    state.activeExercises = data.exercises || [];
    const match =
      state.activeExercises.find((e) => e.difficulty_level === state.profile?.learning_level) ||
      state.activeExercises[0];
    state.selectedExerciseId = match?.id || null;
    resetWorkspaceVisualizerFromExercise(match);
  }

  const lesson = state.activeLesson;
  const exercise =
    state.activeExercises.find((e) => e.id === state.selectedExerciseId) ||
    state.activeExercises[0] ||
    null;

  container.replaceChildren();

  const workspaceGrid = el('div', 'workspace-grid');

  // LEFT COLUMN: Lesson Material + Interactive Visualizer
  const leftCol = el('div', 'form-stack');

  const lessonCard = el('section', 'card');
  const metaRow = el('div', 'action-row');
  metaRow.style.justifyContent = 'space-between';
  metaRow.appendChild(el('span', 'pill pill-blue', lesson.courses?.title || 'Lesson'));
  metaRow.appendChild(el('span', 'pill pill-gold', `Your Level: ${capitalize(state.profile?.learning_level || 'beginner')}`));
  lessonCard.appendChild(metaRow);

  lessonCard.appendChild(el('h2', '', lesson.title));
  lessonCard.appendChild(el('p', 'section-subtitle', lesson.summary));

  const userLevel = state.profile?.learning_level || 'beginner';
  const adaptedNote = lesson.content_by_level?.[userLevel];
  if (adaptedNote) {
    const callout = el('div', 'level-callout');
    callout.appendChild(el('strong', '', `${capitalize(userLevel)} Perspective: `));
    callout.appendChild(document.createTextNode(adaptedNote));
    lessonCard.appendChild(callout);
  }

  lessonCard.appendChild(el('div', 'lesson-content-box', lesson.content));
  leftCol.appendChild(lessonCard);

  // Interactive Array Visualizer (when exercise includes an array)
  if (Array.isArray(exercise?.starter_data?.array)) {
    const vizCard = el('section', 'card');
    vizCard.appendChild(el('h3', '', `Interactive Array Visualizer (Target: ${state.workspaceViz.target})`));
    vizCard.appendChild(
      el(
        'p',
        'section-subtitle',
        'Observe low (L), midpoint (MID), high (H), and eliminated indices as Binary Search narrows the window.'
      )
    );
    const vizBox = el('div', 'array-visualizer');
    vizBox.style.margin = '1rem 0';
    renderArrayVisualizer(vizBox, state.workspaceViz);
    vizCard.appendChild(vizBox);

    const vizReadout = el(
      'div',
      'alert alert-info',
      state.workspaceViz.foundIndex >= 0
        ? `Target ${state.workspaceViz.target} located at index ${state.workspaceViz.foundIndex}!`
        : `Active search bounds: low = ${state.workspaceViz.low}, high = ${state.workspaceViz.high}${state.workspaceViz.mid !== null ? `, mid = ${state.workspaceViz.mid} (value ${state.workspaceViz.array[state.workspaceViz.mid]})` : ''}.`
    );
    vizCard.appendChild(vizReadout);

    const vizBtns = el('div', 'action-row');
    const stepBtn = el('button', 'btn btn-outline btn-sm', 'Step Midpoint');
    stepBtn.type = 'button';
    stepBtn.disabled = state.workspaceViz.foundIndex >= 0;
    stepBtn.addEventListener('click', async () => {
      try {
        const res = await apiFetch('/api/binary-search/step', {
          method: 'POST',
          body: JSON.stringify({
            array: state.workspaceViz.array,
            target: state.workspaceViz.target,
            low: state.workspaceViz.low,
            high: state.workspaceViz.high,
          }),
        });
        state.workspaceViz.mid = res.mid;
        state.workspaceViz.eliminatedIndices = res.eliminatedIndices || [];
        state.workspaceViz.foundIndex = res.foundIndex;
        if (!res.done) {
          state.workspaceViz.low = res.nextLow;
          state.workspaceViz.high = res.nextHigh;
        }
        renderWorkspaceView(container);
      } catch (err) {
        showToast(err.message);
      }
    });

    const resetBtn = el('button', 'btn btn-ghost btn-sm', 'Reset Array');
    resetBtn.type = 'button';
    resetBtn.addEventListener('click', () => {
      resetWorkspaceVisualizerFromExercise(exercise);
      renderWorkspaceView(container);
    });

    vizBtns.appendChild(stepBtn);
    vizBtns.appendChild(resetBtn);
    vizCard.appendChild(vizBtns);
    leftCol.appendChild(vizCard);
  }

  // Ask Quick Concept Question Card
  const qaCard = el('section', 'card');
  qaCard.appendChild(el('h3', '', 'Ask a Quick Concept Question'));
  qaCard.appendChild(
    el(
      'p',
      'section-subtitle',
      'Stuck on a term or concept? Ask the AI companion without giving up on your main exercise.'
    )
  );
  const qaForm = el('form', 'form-stack');
  qaForm.style.marginTop = '0.8rem';
  const qaGroup = el('div', 'form-group');
  const qaInput = el('input');
  qaInput.type = 'text';
  qaInput.placeholder = 'e.g., Why does Binary Search require a sorted array?';
  qaInput.required = true;
  qaGroup.appendChild(qaInput);
  qaForm.appendChild(qaGroup);

  const qaBtn = el('button', 'btn btn-outline btn-sm', 'Ask Learnwise AI');
  qaBtn.type = 'submit';
  qaForm.appendChild(qaBtn);
  const qaResult = el('div');

  qaForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    qaBtn.disabled = true;
    qaBtn.textContent = 'Thinking...';
    try {
      const res = await apiFetch('/api/tutor', {
        method: 'POST',
        body: JSON.stringify({
          question: qaInput.value.trim(),
          lesson_id: lesson.id,
        }),
      });
      qaResult.replaceChildren();
      const ans = el('div', 'turn-bubble turn-bubble-ai');
      ans.style.marginTop = '0.75rem';
      ans.appendChild(el('p', '', res.explanation));
      if (res.key_takeaway) {
        ans.appendChild(el('p', 'section-subtitle', `Key takeaway: ${res.key_takeaway}`));
      }
      if (res.check_understanding_question) {
        ans.appendChild(el('strong', '', `Quick check: ${res.check_understanding_question}`));
      }
      qaResult.appendChild(ans);
    } catch (err) {
      showToast(err.message);
    } finally {
      qaBtn.disabled = false;
      qaBtn.textContent = 'Ask Learnwise AI';
    }
  });
  qaCard.appendChild(qaForm);
  qaCard.appendChild(qaResult);
  leftCol.appendChild(qaCard);

  // RIGHT COLUMN: Exercise + Session Controls + AI Feedback Thread
  const rightCol = el('div', 'form-stack');
  const tutorCard = el('section', 'card');

  // Exercise selector & session start bar
  if (state.activeExercises.length > 1) {
    const exTabs = el('div', 'filter-pills');
    state.activeExercises.forEach((ex) => {
      const exBtn = el(
        'button',
        `filter-pill ${ex.id === exercise?.id ? 'active' : ''}`,
        `${capitalize(ex.difficulty_level)} Exercise`
      );
      exBtn.type = 'button';
      exBtn.disabled = Boolean(state.activeSession && state.activeSession.status === 'active');
      exBtn.addEventListener('click', () => {
        state.selectedExerciseId = ex.id;
        resetWorkspaceVisualizerFromExercise(ex);
        renderWorkspaceView(container);
      });
      exTabs.appendChild(exBtn);
    });
    tutorCard.appendChild(exTabs);
  }

  if (exercise) {
    tutorCard.appendChild(el('h3', '', exercise.title));
    tutorCard.appendChild(el('p', '', exercise.question));
  }

  if (!state.activeSession) {
    const startBox = el('div', 'turn-bubble');
    startBox.style.marginTop = '1rem';
    startBox.appendChild(
      el(
        'p',
        'section-subtitle',
        'Start a tracked AI tutoring session to submit your reasoning, use adaptive hints, and save a verified summary.'
      )
    );

    const modeSelectWrap = el('div', 'form-group');
    modeSelectWrap.style.margin = '0.75rem 0';
    const modeLabel = el('label', '', 'Session Policy Mode');
    modeLabel.htmlFor = 'session-mode-select';
    const modeSelect = el('select');
    modeSelect.id = 'session-mode-select';
    const optStd = el('option', '', 'Standard Learning Mode (up to 10 turns, 5 hints)');
    optStd.value = 'standard';
    modeSelect.appendChild(optStd);
    if (exercise?.is_demo_available) {
      const optDemo = el('option', '', 'Guided Demo Mode (max 3 turns, max 2 hints)');
      optDemo.value = 'demo';
      modeSelect.appendChild(optDemo);
    }
    modeSelectWrap.appendChild(modeLabel);
    modeSelectWrap.appendChild(modeSelect);
    startBox.appendChild(modeSelectWrap);

    const startBtn = el('button', 'btn btn-primary', 'Start Guided Session');
    startBtn.type = 'button';
    startBtn.addEventListener('click', async () => {
      startBtn.disabled = true;
      startBtn.textContent = 'Starting session...';
      try {
        const res = await apiFetch('/api/learning-sessions', {
          method: 'POST',
          body: JSON.stringify({
            lesson_id: lesson.id,
            exercise_id: exercise?.id || null,
            session_mode: modeSelect.value,
          }),
        });
        state.activeSession = res.session;
        state.sessionResponses = res.responses || [];
        state.sessionHints = res.hints || [];
        state.revealedSolution = null;
        renderWorkspaceView(container);
      } catch (err) {
        showToast(err.message);
        startBtn.disabled = false;
        startBtn.textContent = 'Start Guided Session';
      }
    });
    startBox.appendChild(startBtn);
    tutorCard.appendChild(startBox);
  } else {
    const sess = state.activeSession;
    const statusBar = el('div', 'session-status-bar');
    statusBar.appendChild(
      el(
        'span',
        '',
        `Mode: ${capitalize(sess.session_mode)} · Turns: ${sess.turn_count}/${sess.max_turns} · Hints: ${sess.hints_used}/${sess.max_hints}`
      )
    );
    statusBar.appendChild(
      el(
        'span',
        sess.status === 'completed' ? 'pill pill-emerald' : 'pill pill-gold',
        sess.status === 'completed' ? 'Completed' : 'Active Session'
      )
    );
    tutorCard.appendChild(statusBar);

    // Conversation Thread
    const thread = el('div', 'conversation-thread');
    if (state.sessionResponses.length === 0 && state.sessionHints.length === 0) {
      thread.appendChild(
        el(
          'div',
          'empty-state',
          'Explain your thinking below! Tell the AI tutor what step, index, or logic you would apply first.'
        )
      );
    }

    state.sessionHints.forEach((hint) => {
      const hBubble = el('div', 'turn-bubble turn-bubble-hint');
      hBubble.appendChild(el('div', 'turn-meta', `Hint ${hint.hint_number} of ${sess.max_hints}`));
      hBubble.appendChild(el('p', '', hint.hint_text));
      thread.appendChild(hBubble);
    });

    state.sessionResponses.forEach((resp) => {
      const userBubble = el('div', 'turn-bubble');
      const uMeta = el('div', 'turn-meta');
      uMeta.appendChild(el('strong', '', `Your Attempt #${resp.attempt_number}`));
      if (resp.is_correct === true) {
        uMeta.appendChild(
          el(
            'span',
            'pill pill-emerald',
            resp.verification_source === 'deterministic' ? 'Verified Correct' : 'AI Assessed Correct'
          )
        );
      } else if (resp.is_correct === false) {
        uMeta.appendChild(el('span', 'pill pill-gold', 'Needs Refinement'));
      }
      userBubble.appendChild(uMeta);
      userBubble.appendChild(el('p', '', resp.response_text));
      thread.appendChild(userBubble);

      const fb = resp.feedback || {};
      const aiBubble = el('div', 'turn-bubble turn-bubble-ai');
      const aMeta = el('div', 'turn-meta');
      aMeta.appendChild(el('strong', '', 'Learnwise AI Tutor'));
      aMeta.appendChild(
        el(
          'span',
          'pill pill-muted',
          fb.ai_status === 'fallback' ? 'Deterministic Fallback' : 'Gemini Tutor'
        )
      );
      aiBubble.appendChild(aMeta);
      if (fb.ai_warning) {
        aiBubble.appendChild(el('div', 'alert alert-info', `AI notice: ${fb.ai_warning}`));
      }
      if (fb.praise) aiBubble.appendChild(el('p', '', fb.praise));
      if (fb.diagnosis) aiBubble.appendChild(el('p', '', fb.diagnosis));
      if (fb.explanation) aiBubble.appendChild(el('p', '', fb.explanation));
      if (fb.follow_up_question) {
        const fq = el('p', '', `Next thought: ${fb.follow_up_question}`);
        fq.style.fontWeight = '600';
        aiBubble.appendChild(fq);
      }
      thread.appendChild(aiBubble);
    });

    if (state.revealedSolution) {
      const solBubble = el('div', 'turn-bubble turn-bubble-solution');
      solBubble.appendChild(el('strong', '', 'Full Solution Walkthrough'));
      solBubble.appendChild(el('p', '', state.revealedSolution));
      thread.appendChild(solBubble);
    }

    tutorCard.appendChild(thread);

    // Response Form if active
    if (sess.status === 'active') {
      const respForm = el('form', 'form-stack');
      const respGroup = el('div', 'form-group');
      const respLabel = el('label', '', 'Your Reasoning / Answer');
      respLabel.htmlFor = 'learner-response-input';
      const respTextarea = el('textarea');
      respTextarea.id = 'learner-response-input';
      respTextarea.rows = 3;
      respTextarea.maxLength = 2000;
      respTextarea.placeholder =
        'Explain your reasoning step by step (e.g., mid index, comparison result, and which half to eliminate)...';
      respTextarea.disabled = sess.turn_count >= sess.max_turns;
      respGroup.appendChild(respLabel);
      respGroup.appendChild(respTextarea);
      respForm.appendChild(respGroup);

      const actionRow = el('div', 'action-row');
      const submitBtn = el('button', 'btn btn-primary', 'Submit Reasoning');
      submitBtn.type = 'submit';
      submitBtn.disabled = sess.turn_count >= sess.max_turns;

      const hintBtn = el(
        'button',
        'btn btn-gold',
        `Get Hint (${sess.hints_used}/${sess.max_hints})`
      );
      hintBtn.type = 'button';
      hintBtn.disabled = sess.hints_used >= sess.max_hints;

      const solutionBtn = el('button', 'btn btn-outline', 'Show Solution');
      solutionBtn.type = 'button';

      const completeBtn = el('button', 'btn btn-outline', 'Finish & Summarize');
      completeBtn.type = 'button';

      actionRow.appendChild(submitBtn);
      actionRow.appendChild(hintBtn);
      actionRow.appendChild(solutionBtn);
      actionRow.appendChild(completeBtn);
      respForm.appendChild(actionRow);

      respForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const text = respTextarea.value.trim();
        if (!text) {
          showToast('Please enter your reasoning before submitting.');
          return;
        }
        submitBtn.disabled = true;
        submitBtn.textContent = 'Evaluating...';
        try {
          const res = await apiFetch(`/api/learning-sessions/${sess.id}/responses`, {
            method: 'POST',
            body: JSON.stringify({ response_text: text }),
          });
          state.activeSession = res.session;
          state.sessionResponses.push(res.response);
          if (res.response?.feedback?.visual_state) {
            state.workspaceViz = { ...state.workspaceViz, ...res.response.feedback.visual_state };
          }
          if (res.newly_earned_achievements?.length) {
            res.newly_earned_achievements.forEach((a) => showToast(`Achievement unlocked: ${a.name}!`));
          }
          renderWorkspaceView(container);
        } catch (err) {
          showToast(err.message);
          submitBtn.disabled = false;
          submitBtn.textContent = 'Submit Reasoning';
        }
      });

      hintBtn.addEventListener('click', async () => {
        hintBtn.disabled = true;
        hintBtn.textContent = 'Generating hint...';
        try {
          const res = await apiFetch(`/api/learning-sessions/${sess.id}/hint`, {
            method: 'POST',
          });
          state.activeSession = res.session;
          state.sessionHints = res.hints;
          renderWorkspaceView(container);
        } catch (err) {
          showToast(err.message);
          hintBtn.disabled = false;
          hintBtn.textContent = `Get Hint (${sess.hints_used}/${sess.max_hints})`;
        }
      });

      solutionBtn.addEventListener('click', async () => {
        solutionBtn.disabled = true;
        try {
          const res = await apiFetch(`/api/learning-sessions/${sess.id}/solution`, {
            method: 'POST',
          });
          state.revealedSolution = res.solution_explanation;
          renderWorkspaceView(container);
        } catch (err) {
          showToast(err.message);
          solutionBtn.disabled = false;
        }
      });

      completeBtn.addEventListener('click', async () => {
        completeBtn.disabled = true;
        completeBtn.textContent = 'Creating Summary...';
        try {
          const res = await apiFetch(`/api/learning-sessions/${sess.id}/complete`, {
            method: 'POST',
          });
          state.activeSession = res.session;
          if (res.newly_earned_achievements?.length) {
            res.newly_earned_achievements.forEach((a) => showToast(`Achievement unlocked: ${a.name}!`));
          }
          renderWorkspaceView(container);
        } catch (err) {
          showToast(err.message);
          completeBtn.disabled = false;
          completeBtn.textContent = 'Finish & Summarize';
        }
      });

      tutorCard.appendChild(respForm);
    } else if (sess.summary) {
      // Completed Session Summary Card
      const sumBox = el('div', 'card');
      sumBox.style.background = '#F8FAFC';
      sumBox.style.marginTop = '1rem';
      sumBox.appendChild(el('h3', '', 'Session Learning Summary'));
      sumBox.appendChild(el('p', '', `Practiced: ${sess.summary.practiced || lesson.title}`));
      sumBox.appendChild(
        el(
          'p',
          'section-subtitle',
          `Verified Outcome: ${sess.summary.verified ? 'Verified Correct' : 'Needs Follow-up Practice'} · Hints Used: ${sess.summary.hints_used ?? sess.hints_used}`
        )
      );

      if (sess.summary.understood_correctly?.length) {
        sumBox.appendChild(el('h4', '', 'What You Understood'));
        const ul = el('ul', 'check-list');
        sess.summary.understood_correctly.forEach((item) => ul.appendChild(el('li', '', item)));
        sumBox.appendChild(ul);
      }
      if (sess.summary.needs_improvement?.length) {
        sumBox.appendChild(el('h4', '', 'Concepts to Strengthen'));
        const ul = el('ul', 'check-list');
        sess.summary.needs_improvement.forEach((item) => ul.appendChild(el('li', '', item)));
        sumBox.appendChild(ul);
      }
      if (sess.summary.next_steps?.length) {
        sumBox.appendChild(el('h4', '', 'Recommended Next Steps'));
        const ul = el('ul', 'check-list');
        sess.summary.next_steps.forEach((item) => ul.appendChild(el('li', '', item)));
        sumBox.appendChild(ul);
      }

      const newSessBtn = el('button', 'btn btn-primary btn-sm', 'Practice Again');
      newSessBtn.type = 'button';
      newSessBtn.style.marginTop = '0.9rem';
      newSessBtn.addEventListener('click', () => {
        state.activeSession = null;
        state.sessionResponses = [];
        state.sessionHints = [];
        state.revealedSolution = null;
        resetWorkspaceVisualizerFromExercise(exercise);
        renderWorkspaceView(container);
      });
      sumBox.appendChild(newSessBtn);
      tutorCard.appendChild(sumBox);
    }
  }

  rightCol.appendChild(tutorCard);
  workspaceGrid.appendChild(leftCol);
  workspaceGrid.appendChild(rightCol);
  container.appendChild(workspaceGrid);
}

// ---------------------------------------------------------------------------
// Progress & Session History View
// ---------------------------------------------------------------------------
async function renderProgressView(container) {
  const data = await apiFetch('/api/progress');
  container.replaceChildren();

  const masteryCard = el('section', 'card');
  masteryCard.appendChild(el('h2', '', 'Topic Mastery Breakdown'));
  masteryCard.appendChild(
    el('p', 'section-subtitle', data.mastery_criteria?.mastered || 'Mastery requires multiple verified attempts.')
  );

  if (data.topic_mastery.length === 0) {
    masteryCard.appendChild(
      el('div', 'empty-state', 'No topic attempts recorded yet. Practice a lesson to track mastery.')
    );
  } else {
    const grid = el('div', 'grid-2');
    grid.style.marginTop = '1rem';
    data.topic_mastery.forEach((m) => {
      const box = el('div', 'turn-bubble');
      const top = el('div', 'turn-meta');
      top.appendChild(el('strong', '', m.topic_name));
      const badgeClass =
        m.mastery_status === 'Mastered'
          ? 'pill pill-emerald'
          : m.mastery_status === 'Developing'
            ? 'pill pill-gold'
            : 'pill pill-blue';
      top.appendChild(el('span', badgeClass, `${m.mastery_status} (${m.mastery_score}%)`));
      box.appendChild(top);
      box.appendChild(
        el(
          'p',
          'section-subtitle',
          `Attempts: ${m.attempts_count} · Correct: ${m.correct_count} · Hints Used: ${m.hints_used_count}`
        )
      );
      const track = el('div', 'progress-bar-track');
      const fill = el('div', 'progress-bar-fill');
      fill.style.width = `${m.mastery_score}%`;
      track.appendChild(fill);
      box.appendChild(track);
      grid.appendChild(box);
    });
    masteryCard.appendChild(grid);
  }
  container.appendChild(masteryCard);

  const histCard = el('section', 'card');
  histCard.appendChild(el('h2', '', 'All Learning Sessions'));
  if (data.sessions.length === 0) {
    histCard.appendChild(el('div', 'empty-state', 'You have not started any learning sessions yet.'));
  } else {
    const stack = el('div', 'form-stack');
    stack.style.marginTop = '1rem';
    data.sessions.forEach((sess) => {
      const row = el('div', 'turn-bubble');
      const meta = el('div', 'turn-meta');
      meta.appendChild(el('strong', '', sess.lessons?.title || 'Lesson'));
      meta.appendChild(
        el(
          'span',
          sess.status === 'completed' ? 'pill pill-emerald' : 'pill pill-gold',
          capitalize(sess.status)
        )
      );
      row.appendChild(meta);
      row.appendChild(
        el(
          'p',
          'section-subtitle',
          `Started: ${new Date(sess.started_at).toLocaleString()} · Turns: ${sess.turn_count}/${sess.max_turns} · Hints: ${sess.hints_used}/${sess.max_hints}`
        )
      );
      const btn = el(
        'button',
        'btn btn-outline btn-sm',
        sess.status === 'active' ? 'Resume Session' : 'View Session'
      );
      btn.type = 'button';
      btn.style.marginTop = '0.45rem';
      btn.addEventListener('click', () => resumeSessionInWorkspace(sess.id));
      row.appendChild(btn);
      stack.appendChild(row);
    });
    histCard.appendChild(stack);
  }
  container.appendChild(histCard);
}

// ---------------------------------------------------------------------------
// Diagnostic Assessment View
// ---------------------------------------------------------------------------
async function renderDiagnosticView(container) {
  const res = await apiFetch('/api/diagnostic');
  state.diagnosticQuestions = res.questions || [];
  container.replaceChildren();

  const card = el('section', 'card');
  card.appendChild(el('h2', '', 'Optional Learning Level Diagnostic'));
  card.appendChild(
    el(
      'p',
      'section-subtitle',
      'Answer 5 quick questions so Learnwise can recommend a starting level. You always stay in control and can pick any level manually.'
    )
  );

  const form = el('form', 'form-stack');
  form.style.marginTop = '1.2rem';

  state.diagnosticQuestions.forEach((q, idx) => {
    const qBox = el('div', 'turn-bubble');
    qBox.appendChild(el('strong', '', `${idx + 1}. ${q.prompt}`));
    const opts = el('div', 'form-stack');
    opts.style.marginTop = '0.6rem';
    q.options.forEach((opt) => {
      const label = el('label');
      label.style.display = 'flex';
      label.style.gap = '0.5rem';
      label.style.alignItems = 'center';
      label.style.fontWeight = '400';
      const radio = el('input');
      radio.type = 'radio';
      radio.name = q.id;
      radio.value = opt.id;
      radio.style.width = 'auto';
      label.appendChild(radio);
      label.appendChild(document.createTextNode(opt.label));
      opts.appendChild(label);
    });
    qBox.appendChild(opts);
    form.appendChild(qBox);
  });

  const submitBtn = el('button', 'btn btn-primary', 'Check Recommended Level');
  submitBtn.type = 'submit';
  form.appendChild(submitBtn);

  const resultContainer = el('div');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const answers = {};
    state.diagnosticQuestions.forEach((q) => {
      const checked = form.querySelector(`input[name="${q.id}"]:checked`);
      if (checked) answers[q.id] = checked.value;
    });

    submitBtn.disabled = true;
    submitBtn.textContent = 'Scoring...';
    try {
      const evalRes = await apiFetch('/api/diagnostic', {
        method: 'POST',
        body: JSON.stringify({ answers, apply_recommended: false }),
      });
      resultContainer.replaceChildren();
      const box = el('div', 'alert alert-info');
      box.style.marginTop = '1rem';
      box.appendChild(
        el(
          'p',
          '',
          `Score: ${evalRes.evaluation.correctCount}/${evalRes.evaluation.totalQuestions} · Recommended Level: ${capitalize(evalRes.evaluation.recommendedLevel)}. ${evalRes.evaluation.explanation}`
        )
      );
      const applyBtn = el(
        'button',
        'btn btn-gold btn-sm',
        `Switch My Level to ${capitalize(evalRes.evaluation.recommendedLevel)}`
      );
      applyBtn.type = 'button';
      applyBtn.style.marginTop = '0.5rem';
      applyBtn.addEventListener('click', async () => {
        const updated = await apiFetch('/api/profile', {
          method: 'PATCH',
          body: JSON.stringify({ learning_level: evalRes.evaluation.recommendedLevel }),
        });
        state.profile = updated.profile;
        updateSidebarUserUI();
        showToast(`Learning level updated to ${capitalize(updated.profile.learning_level)}.`);
      });
      box.appendChild(applyBtn);
      resultContainer.appendChild(box);
    } catch (err) {
      showToast(err.message);
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Check Recommended Level';
    }
  });

  card.appendChild(form);
  card.appendChild(resultContainer);
  container.appendChild(card);
}

// ---------------------------------------------------------------------------
// Preferences & Learning Level View
// ---------------------------------------------------------------------------
async function renderPreferencesView(container) {
  const me = await apiFetch('/api/auth/me');
  state.profile = me.profile;
  state.preferences = me.preferences || { daily_goal_minutes: 20, reminder_preference: 'none' };

  container.replaceChildren();
  const card = el('section', 'card');
  card.appendChild(el('h2', '', 'Personalize Your Learning Companion'));
  card.appendChild(
    el(
      'p',
      'section-subtitle',
      'Changes here are saved to Supabase and immediately shape how the AI tutor explains concepts to you.'
    )
  );

  const form = el('form', 'form-stack');
  form.style.marginTop = '1.2rem';

  const row1 = el('div', 'form-row');
  row1.innerHTML = '';

  const nameGroup = el('div', 'form-group');
  nameGroup.appendChild(el('label', '', 'Display Name'));
  const nameInput = el('input');
  nameInput.type = 'text';
  nameInput.required = true;
  nameInput.value = state.profile.display_name || '';
  nameGroup.appendChild(nameInput);
  row1.appendChild(nameGroup);

  const levelGroup = el('div', 'form-group');
  levelGroup.appendChild(el('label', '', 'Learning Level'));
  const levelSelect = el('select');
  [
    ['beginner', 'Level 1 — Beginner'],
    ['intermediate', 'Level 2 — Intermediate'],
    ['advanced', 'Level 3 — Advanced'],
  ].forEach(([val, label]) => {
    const opt = el('option', '', label);
    opt.value = val;
    if (state.profile.learning_level === val) opt.selected = true;
    levelSelect.appendChild(opt);
  });
  levelGroup.appendChild(levelSelect);
  row1.appendChild(levelGroup);
  form.appendChild(row1);

  const row2 = el('div', 'form-row');
  const langGroup = el('div', 'form-group');
  langGroup.appendChild(el('label', '', 'Preferred Programming Language'));
  const langSelect = el('select');
  [
    ['python', 'Python'],
    ['javascript', 'JavaScript'],
    ['java', 'Java'],
    ['cpp', 'C++'],
    ['c', 'C'],
  ].forEach(([val, label]) => {
    const opt = el('option', '', label);
    opt.value = val;
    if (state.profile.preferred_language === val) opt.selected = true;
    langSelect.appendChild(opt);
  });
  langGroup.appendChild(langSelect);
  row2.appendChild(langGroup);

  const styleGroup = el('div', 'form-group');
  styleGroup.appendChild(el('label', '', 'Preferred Explanation Style'));
  const styleSelect = el('select');
  [
    ['simple', 'Simple explanation'],
    ['step_by_step', 'Step-by-step explanation'],
    ['analogy', 'Real-world analogy'],
    ['code_example', 'Code example'],
    ['visual', 'Visual or diagram-based explanation'],
    ['practice_first', 'Practice-first learning'],
  ].forEach(([val, label]) => {
    const opt = el('option', '', label);
    opt.value = val;
    if (state.profile.preferred_explanation_style === val) opt.selected = true;
    styleSelect.appendChild(opt);
  });
  styleGroup.appendChild(styleSelect);
  row2.appendChild(styleGroup);
  form.appendChild(row2);

  const row3 = el('div', 'form-row');
  const goalGroup = el('div', 'form-group');
  goalGroup.appendChild(el('label', '', 'Learning Goal'));
  const goalInput = el('input');
  goalInput.type = 'text';
  goalInput.maxLength = 240;
  goalInput.value = state.profile.learning_goal || '';
  goalGroup.appendChild(goalInput);
  row3.appendChild(goalGroup);

  const dailyGroup = el('div', 'form-group');
  dailyGroup.appendChild(el('label', '', 'Daily Goal (minutes)'));
  const dailyInput = el('input');
  dailyInput.type = 'number';
  dailyInput.min = 5;
  dailyInput.max = 240;
  dailyInput.value = String(state.preferences.daily_goal_minutes || 20);
  dailyGroup.appendChild(dailyInput);
  row3.appendChild(dailyGroup);
  form.appendChild(row3);

  const saveBtn = el('button', 'btn btn-primary', 'Save Preferences');
  saveBtn.type = 'submit';
  form.appendChild(saveBtn);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving...';
    try {
      const [profRes, prefRes] = await Promise.all([
        apiFetch('/api/profile', {
          method: 'PATCH',
          body: JSON.stringify({
            display_name: nameInput.value.trim(),
            learning_level: levelSelect.value,
            preferred_language: langSelect.value,
            preferred_explanation_style: styleSelect.value,
            learning_goal: goalInput.value.trim(),
          }),
        }),
        apiFetch('/api/preferences', {
          method: 'PATCH',
          body: JSON.stringify({
            daily_goal_minutes: Number.parseInt(dailyInput.value, 10),
            preferred_learning_style: styleSelect.value,
          }),
        }),
      ]);
      state.profile = profRes.profile;
      state.preferences = prefRes.preferences;
      updateSidebarUserUI();
      showToast('Preferences saved to your profile!');
    } catch (err) {
      showToast(err.message);
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Save Preferences';
    }
  });

  card.appendChild(form);
  container.appendChild(card);
}

// ---------------------------------------------------------------------------
// Math Problem Solver & Checker (Shared Public + Logged-in Widget)
// ---------------------------------------------------------------------------
function mountMathSolver(mountNode, { showIntroHeader = false } = {}) {
  if (!mountNode) return;
  mountNode.replaceChildren();

  const grid = el('div', 'grid-2');

  const inputCard = el('div', 'card');
  if (showIntroHeader) {
    inputCard.appendChild(el('h2', '', 'Math Problem Solver & Answer Checker'));
    inputCard.appendChild(
      el(
        'p',
        'section-subtitle',
        'Enter arithmetic, percentages, averages, roots, or linear equations (e.g., 2x + 5 = 15) to verify your answer and see every step.'
      )
    );
  } else {
    inputCard.appendChild(el('h3', '', 'Enter a Math Problem'));
  }

  const samples = [
    '2x + 5 = 15',
    '(12 + 8) * 3 - 4',
    'sqrt(144) + 5^2',
    '25% of 200',
    'average of 4, 8, 12, 16',
  ];

  const sampleBar = el('div', 'filter-pills');
  sampleBar.style.marginTop = '0.75rem';
  const form = el('form', 'form-stack');

  const probGroup = el('div', 'form-group');
  const probLabel = el('label', '', 'Math Expression or Equation');
  const probInput = el('input');
  probInput.type = 'text';
  probInput.required = true;
  probInput.maxLength = 300;
  probInput.placeholder = 'e.g., 2x + 5 = 15 or (12 + 8) * 3 - 4';
  probInput.value = '2x + 5 = 15';
  probGroup.appendChild(probLabel);
  probGroup.appendChild(probInput);

  const ansGroup = el('div', 'form-group');
  const ansLabel = el('label', '', 'Your Answer (optional — check if you are right)');
  const ansInput = el('input');
  ansInput.type = 'text';
  ansInput.maxLength = 120;
  ansInput.placeholder = 'e.g., 5 or x = 5';
  ansGroup.appendChild(ansLabel);
  ansGroup.appendChild(ansInput);

  samples.forEach((sampleText) => {
    const chip = el('button', 'filter-pill', sampleText);
    chip.type = 'button';
    chip.addEventListener('click', () => {
      probInput.value = sampleText;
      ansInput.value = '';
    });
    sampleBar.appendChild(chip);
  });

  const submitBtn = el('button', 'btn btn-primary', 'Solve & Show Steps');
  submitBtn.type = 'submit';

  form.appendChild(probGroup);
  form.appendChild(ansGroup);
  form.appendChild(submitBtn);

  inputCard.appendChild(sampleBar);
  inputCard.appendChild(form);

  const outputCard = el('div', 'card');
  outputCard.appendChild(el('h3', '', 'Verified Solution & Steps'));
  const resultArea = el('div');
  resultArea.appendChild(
    el(
      'div',
      'empty-state',
      'Click "Solve & Show Steps" or pick an example to see the exact verified answer and step-by-step working.'
    )
  );
  outputCard.appendChild(resultArea);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    submitBtn.disabled = true;
    submitBtn.textContent = 'Solving...';
    try {
      const data = await apiFetch('/api/math/solve', {
        method: 'POST',
        body: JSON.stringify({
          problem: probInput.value.trim(),
          learner_answer: ansInput.value.trim() || undefined,
        }),
      });

      resultArea.replaceChildren();

      const badgeRow = el('div', 'action-row');
      badgeRow.style.marginBottom = '0.75rem';
      badgeRow.appendChild(el('span', 'pill pill-emerald', 'Verified Exact Answer'));
      badgeRow.appendChild(el('span', 'pill pill-blue', data.problem_type.replace(/_/g, ' ')));
      resultArea.appendChild(badgeRow);

      if (data.verification) {
        const checkBanner = el(
          'div',
          data.verification.is_correct ? 'alert alert-success' : 'alert alert-error',
          data.verification.message
        );
        resultArea.appendChild(checkBanner);
      }

      const answerBox = el('div', 'level-callout');
      answerBox.appendChild(el('strong', '', 'Right Answer: '));
      answerBox.appendChild(el('code', '', data.answer));
      resultArea.appendChild(answerBox);

      resultArea.appendChild(el('h4', '', 'Step-by-Step Working'));
      const stepList = el('ul', 'check-list');
      (data.steps || []).forEach((st) => stepList.appendChild(el('li', '', st)));
      resultArea.appendChild(stepList);
    } catch (err) {
      resultArea.replaceChildren(el('div', 'alert alert-error', err.message));
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Solve & Show Steps';
    }
  });

  grid.appendChild(inputCard);
  grid.appendChild(outputCard);
  mountNode.appendChild(grid);
}

function renderMathSolverView(container) {
  container.replaceChildren();
  const wrap = el('div');
  mountMathSolver(wrap, { showIntroHeader: true });
  container.appendChild(wrap);
}

// ---------------------------------------------------------------------------
// Question Window & Answer Window (Problems, Math & Wrong Code Fixer)
// ---------------------------------------------------------------------------
function mountQAWindows(mountNode, { showIntroHeader = false } = {}) {
  if (!mountNode) return;
  mountNode.replaceChildren();

  let selectedMode = 'auto';
  const grid = el('div', 'grid-2');

  // LEFT: Question Window
  const qCard = el('section', 'card');
  qCard.setAttribute('aria-label', 'Question Window');
  const qHead = el('div', 'action-row');
  qHead.style.justifyContent = 'space-between';
  qHead.appendChild(el('h3', '', showIntroHeader ? 'Question Window — Ask or Paste Wrong Code' : 'Question Window'));
  qHead.appendChild(el('span', 'pill pill-blue', 'Input'));
  qCard.appendChild(qHead);

  const modeBar = el('div', 'filter-pills');
  modeBar.style.marginTop = '0.75rem';
  const modes = [
    ['auto', 'Auto-Detect'],
    ['code', 'Fix Wrong Code'],
    ['math', 'Math Problem'],
    ['concept', 'Concept Q&A'],
  ];

  const modeButtons = [];
  modes.forEach(([val, label]) => {
    const btn = el('button', `filter-pill ${val === selectedMode ? 'active' : ''}`, label);
    btn.type = 'button';
    btn.addEventListener('click', () => {
      selectedMode = val;
      modeButtons.forEach((b) => b.classList.toggle('active', b.dataset.mode === val));
    });
    btn.dataset.mode = val;
    modeButtons.push(btn);
    modeBar.appendChild(btn);
  });
  qCard.appendChild(modeBar);

  const form = el('form', 'form-stack');

  const langGroup = el('div', 'form-group');
  const langLabel = el('label', '', 'Programming Language (for code fixes & examples)');
  const langSelect = el('select');
  [
    ['javascript', 'JavaScript'],
    ['python', 'Python'],
    ['java', 'Java'],
    ['cpp', 'C++'],
    ['c', 'C'],
  ].forEach(([val, label]) => {
    const opt = el('option', '', label);
    opt.value = val;
    if (state.profile?.preferred_language === val) opt.selected = true;
    langSelect.appendChild(opt);
  });
  langGroup.appendChild(langLabel);
  langGroup.appendChild(langSelect);

  const qGroup = el('div', 'form-group');
  const qLabel = el('label', '', 'Your Question, Math Problem, or Wrong Code');
  const qTextarea = el('textarea', 'qa-textarea');
  qTextarea.rows = 8;
  qTextarea.required = true;
  qTextarea.maxLength = 3500;
  qTextarea.placeholder =
    'Paste wrong code (e.g. broken Binary Search), ask a math problem (e.g. 3(x - 2) = 12), or ask any programming question...';
  qTextarea.value = `function binarySearch(arr, target) {\n  let low = 0;\n  let high = arr.length;\n  while (low <= high) {\n    const mid = (low + high) / 2;\n    if (arr[mid] = target) return mid;\n    if (arr[mid] < target) low = mid;\n    else high = mid - 1;\n  }\n  return -1;\n}`;
  qGroup.appendChild(qLabel);
  qGroup.appendChild(qTextarea);

  const presets = [
    {
      label: 'Broken JS Binary Search',
      mode: 'code',
      lang: 'javascript',
      text: `function binarySearch(arr, target) {\n  let low = 0;\n  let high = arr.length;\n  while (low <= high) {\n    const mid = (low + high) / 2;\n    if (arr[mid] = target) return mid;\n    if (arr[mid] < target) low = mid;\n    else high = mid - 1;\n  }\n  return -1;\n}`,
    },
    {
      label: 'Broken Python Code',
      mode: 'code',
      lang: 'python',
      text: `def find_index(nums, target)\n  low = 0\n  high = len(nums)\n  while low <= high:\n    mid = (low + high) / 2\n    if nums[mid] = target:\n      return mid\n    elif nums[mid] < target:\n      low = mid\n    else:\n      high = mid - 1\n  return -1`,
    },
    {
      label: 'Solve 3(x - 2) = 12',
      mode: 'math',
      lang: 'python',
      text: '3(x - 2) = 12',
    },
    {
      label: 'Explain Binary Search O(log n)',
      mode: 'concept',
      lang: 'javascript',
      text: 'Why is Binary Search O(log n)?',
    },
  ];

  const presetRow = el('div', 'filter-pills');
  presets.forEach((p) => {
    const chip = el('button', 'filter-pill', p.label);
    chip.type = 'button';
    chip.addEventListener('click', () => {
      selectedMode = p.mode;
      modeButtons.forEach((b) => b.classList.toggle('active', b.dataset.mode === p.mode));
      langSelect.value = p.lang;
      qTextarea.value = p.text;
    });
    presetRow.appendChild(chip);
  });

  const btnRow = el('div', 'action-row');
  const solveBtn = el('button', 'btn btn-primary', 'Solve / Fix Code');
  solveBtn.type = 'submit';
  const clearBtn = el('button', 'btn btn-outline', 'Clear');
  clearBtn.type = 'button';
  clearBtn.addEventListener('click', () => {
    qTextarea.value = '';
    qTextarea.focus();
  });
  btnRow.appendChild(solveBtn);
  btnRow.appendChild(clearBtn);

  form.appendChild(langGroup);
  form.appendChild(presetRow);
  form.appendChild(qGroup);
  form.appendChild(btnRow);
  qCard.appendChild(form);

  // RIGHT: Answer Window
  const aCard = el('section', 'card');
  aCard.setAttribute('aria-label', 'Answer Window');
  const aHead = el('div', 'action-row');
  aHead.style.justifyContent = 'space-between';
  aHead.appendChild(el('h3', '', 'Answer Window'));
  aHead.appendChild(el('span', 'pill pill-gold', 'Solution & Explanation'));
  aCard.appendChild(aHead);

  const answerBody = el('div');
  answerBody.style.marginTop = '0.85rem';
  answerBody.appendChild(
    el(
      'div',
      'empty-state',
      'Click "Solve / Fix Code" in the Question Window to get the exact answer, corrected code, and step-by-step explanation here.'
    )
  );
  aCard.appendChild(answerBody);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const questionText = qTextarea.value.trim();
    if (!questionText) {
      showToast('Please enter a problem, question, or code snippet first.');
      return;
    }

    solveBtn.disabled = true;
    solveBtn.textContent = 'Analyzing & Solving...';
    answerBody.replaceChildren(el('div', 'empty-state', 'Solving your problem and verifying steps...'));

    try {
      const res = await apiFetch('/api/assistant/solve', {
        method: 'POST',
        body: JSON.stringify({
          question: questionText,
          mode: selectedMode,
          language: langSelect.value,
        }),
      });

      answerBody.replaceChildren();

      const badges = el('div', 'action-row');
      badges.style.marginBottom = '0.75rem';
      badges.appendChild(el('span', 'pill pill-emerald', res.mode === 'math' ? 'Verified Math Answer' : res.mode === 'code' ? 'Code Fix & Explanation' : 'Concept Answer'));
      if (res.language) badges.appendChild(el('span', 'pill pill-blue', capitalize(res.language)));
      if (res.source) badges.appendChild(el('span', 'pill pill-muted', res.source.replace(/_/g, ' ')));
      answerBody.appendChild(badges);

      if (res.ai_notice) {
        answerBody.appendChild(el('div', 'alert alert-info', res.ai_notice));
      }

      answerBody.appendChild(el('h4', '', res.title || 'Solution'));

      if (res.answer) {
        const ansCallout = el('div', 'level-callout');
        ansCallout.appendChild(el('strong', '', 'Answer: '));
        ansCallout.appendChild(document.createTextNode(res.answer));
        answerBody.appendChild(ansCallout);
      }

      if (Array.isArray(res.what_was_wrong) && res.what_was_wrong.length > 0) {
        answerBody.appendChild(el('h4', '', 'What Was Wrong'));
        const wrongUl = el('ul', 'check-list');
        res.what_was_wrong.forEach((w) => wrongUl.appendChild(el('li', '', w)));
        answerBody.appendChild(wrongUl);
      }

      if (res.fixed_code) {
        const codeWrap = el('div', 'code-output-wrap');
        const codeHeader = el('div', 'code-output-header');
        codeHeader.appendChild(el('span', '', `Right / Fixed Code (${capitalize(res.language || langSelect.value)})`));
        const copyBtn = el('button', 'btn btn-outline-light btn-sm', 'Copy Code');
        copyBtn.type = 'button';
        copyBtn.addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(res.fixed_code);
            showToast('Fixed code copied to clipboard!');
          } catch {
            showToast('Select the code block to copy.');
          }
        });
        codeHeader.appendChild(copyBtn);
        codeWrap.appendChild(codeHeader);

        const pre = el('pre', 'code-output-pre');
        pre.appendChild(el('code', '', res.fixed_code));
        codeWrap.appendChild(pre);
        answerBody.appendChild(codeWrap);
      }

      if (Array.isArray(res.steps) && res.steps.length > 0) {
        answerBody.appendChild(el('h4', '', 'Step-by-Step Explanation'));
        const stepUl = el('ul', 'check-list');
        res.steps.forEach((st) => stepUl.appendChild(el('li', '', st)));
        answerBody.appendChild(stepUl);
      }

      if (res.follow_up_tip) {
        const tip = el('div', 'turn-bubble');
        tip.style.marginTop = '0.85rem';
        tip.appendChild(el('strong', '', 'Learning Tip: '));
        tip.appendChild(document.createTextNode(res.follow_up_tip));
        answerBody.appendChild(tip);
      }
    } catch (err) {
      answerBody.replaceChildren(el('div', 'alert alert-error', err.message));
    } finally {
      solveBtn.disabled = false;
      solveBtn.textContent = 'Solve / Fix Code';
    }
  });

  grid.appendChild(qCard);
  grid.appendChild(aCard);
  mountNode.appendChild(grid);
}

function renderQAView(container) {
  container.replaceChildren();
  const wrap = el('div');
  mountQAWindows(wrap, { showIntroHeader: true });
  container.appendChild(wrap);
}

// ---------------------------------------------------------------------------
// Initialization & Event Wiring
// ---------------------------------------------------------------------------
async function bootstrap() {
  // Landing page event listeners
  document.getElementById('landing-viz-step-btn')?.addEventListener('click', stepLandingVisualizer);
  document.getElementById('landing-viz-reset-btn')?.addEventListener('click', resetLandingVisualizer);
  document.getElementById('landing-viz-open-tutor-btn')?.addEventListener('click', () => {
    if (state.user) {
      openLessonInWorkspace('binary-search');
    } else {
      openAuthModal('signup');
    }
  });

  document.getElementById('hero-start-btn')?.addEventListener('click', () => {
    if (state.user) {
      enterAuthenticatedApp('dashboard');
    } else {
      openAuthModal('signup');
    }
  });

  document.getElementById('hero-binary-btn')?.addEventListener('click', () => {
    if (state.user) {
      openLessonInWorkspace('binary-search');
    } else {
      document.getElementById('binary-preview')?.scrollIntoView({ behavior: 'smooth' });
    }
  });

  document.querySelectorAll('[data-open-auth]').forEach((btn) => {
    btn.addEventListener('click', () => openAuthModal(btn.dataset.openAuth));
  });

  document.querySelectorAll('.auth-tab').forEach((tab) => {
    tab.addEventListener('click', () => openAuthModal(tab.dataset.authTab));
  });

  document.getElementById('auth-modal-close')?.addEventListener('click', closeAuthModal);
  document.getElementById('auth-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'auth-modal') closeAuthModal();
  });
  document.getElementById('auth-form')?.addEventListener('submit', handleAuthSubmit);

  // Sidebar & topbar navigation
  document.querySelectorAll('.sidebar-link[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => switchAppView(btn.dataset.view));
  });
  document.getElementById('sidebar-open-btn')?.addEventListener('click', () => {
    document.getElementById('app-sidebar').classList.add('is-open');
  });
  document.getElementById('sidebar-close-btn')?.addEventListener('click', () => {
    document.getElementById('app-sidebar').classList.remove('is-open');
  });
  document.getElementById('topbar-quick-binary-btn')?.addEventListener('click', () => {
    openLessonInWorkspace('binary-search');
  });

  document.getElementById('logout-btn')?.addEventListener('click', async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Clear local session regardless
    }
    saveStoredAuth(null);
    state.user = null;
    state.profile = null;
    state.dashboard = null;
    state.activeSession = null;
    showPublicHome();
    showToast('Signed out.');
  });

  updateLandingVisualizerUI();
  mountQAWindows(document.getElementById('landing-qa-windows-mount'));
  mountMathSolver(document.getElementById('landing-math-solver-mount'));
  await loadPublicCatalog();

  // Restore active session if token is still valid
  if (state.auth?.access_token) {
    try {
      const me = await apiFetch('/api/auth/me');
      state.user = me.user;
      state.profile = me.profile;
      state.preferences = me.preferences;
      await enterAuthenticatedApp('dashboard');
      return;
    } catch {
      saveStoredAuth(null);
    }
  }

  showPublicHome();
}

bootstrap();
