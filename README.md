# Learnwise — AI Learning Companion

**Learnwise** is a full-stack educational web application designed to help students deeply understand programming and computer science concepts with AI instead of simply handing them the final answer.

---

## Core Mission & Features

- **Socratic AI Tutoring (Google Gemini):** Evaluates learner reasoning, identifies correct parts and misconceptions, provides level-appropriate hints, asks guiding follow-up questions, and generates structured session summaries.
- **Three Learning Levels:**
  - **Level 1 — Beginner:** Simple language, everyday analogies, one concept at a time, guided hints.
  - **Level 2 — Intermediate:** Algorithm logic, boundary updates, off-by-one debugging, justification prompts.
  - **Level 3 — Advanced:** Time & space complexity (`O(log n)`, `O(1)`), integer overflow safety, loop invariants.
- **Optional Diagnostic Assessment:** A 5-question placement quiz recommends a starting level without locking learners into it — levels, preferred languages (`Python`, `JavaScript`, `Java`, `C++`, `C`), and explanation styles (`Simple`, `Step-by-step`, `Real-world analogy`, `Code example`, `Visual`, `Practice-first`) can be changed anytime.
- **Preserved Binary Search Interactive Lesson:** Features `[3, 8, 12, 17, 23, 31, 38, 42, 56]` with target `31`, an interactive array visualizer (`low`, `mid`, `high`, eliminated indexes), Beginner/Intermediate/Advanced exercises, and configurable **Demo Mode** (max 3 turns, max 2 hints enforced by the backend) alongside **Standard Mode**.
- **Adaptive Learning Engine & Honest Mastery:** Calculates transparent mastery (`Not started`, `In progress`, `Developing`, `Mastered`) across multiple verified attempts — never claiming mastery from a single answer — and recommends prerequisite reviews or harder challenges.
- **Persistent Database & Security (Supabase PostgreSQL + RLS):** User profiles, preferences, enrollments, learning sessions, learner responses, hints, topic mastery, and achievements persist in Supabase with strict Row Level Security. Private expected answers live in `exercise_solutions` with zero public/authenticated SELECT policies.

---

## Technology Stack

- **Frontend:** HTML5, CSS3 (Flexbox & CSS Grid), Vanilla ES6+ JavaScript, Fetch API
- **Backend:** Node.js (`>=20`), Express.js, Helmet, CORS, `express-rate-limit`
- **AI:** Google Gemini API (`@google/genai`, configurable `GEMINI_MODEL`, default `gemini-4-hydrogen`)
- **Database & Auth:** Supabase Auth + Supabase PostgreSQL with Row Level Security (RLS)

---

## Project Structure

```text
.
├── public/
│   ├── index.html          # Landing page, auth modal, dashboard shell
│   ├── style.css           # Learnwise design system & responsive styles
│   └── app.js              # ES6+ frontend client & Binary Search visualizer
├── src/
│   ├── config/env.js       # Environment configuration & validation
│   ├── lib/
│   │   ├── errors.js       # Centralized AppError & Express error handler
│   │   ├── sanitize.js     # Input validation & prompt-injection fencing
│   │   └── supabase.js     # Anon, user-scoped JWT, and server-only admin clients
│   ├── middleware/
│   │   ├── auth.js         # Supabase JWT verification middleware
│   │   └── rateLimit.js    # Rate limits for general, auth, and AI endpoints
│   ├── routes/
│   │   ├── auth.js         # /api/auth/* (signup, login, logout, reset, refresh, me)
│   │   ├── catalog.js      # /api/subjects, /api/courses, /api/lessons, /api/diagnostic
│   │   ├── dashboard.js    # /api/dashboard, /api/progress, /api/profile, /api/preferences
│   │   ├── health.js       # /api/health
│   │   └── sessions.js     # /api/tutor & /api/learning-sessions/*
│   ├── services/
│   │   ├── adaptiveEngine.js      # Mastery calculation, recommendations & diagnostic
│   │   ├── binarySearchEngine.js  # Deterministic verification & array stepper
│   │   ├── geminiService.js       # Google Gemini Interactions API integration
│   │   └── tutorService.js        # Session orchestration, limits & persistence
│   └── app.js              # Express app factory
├── supabase/
│   ├── migrations/
│   │   └── 001_initial_schema.sql # Complete schema, indexes, triggers & RLS policies
│   └── seed.sql            # Initial subjects, courses, lessons, Binary Search & achievements
├── tests/
│   ├── api.test.js         # HTTP API security, session limits & persistence tests
│   └── engines.test.js     # Deterministic Binary Search & adaptive mastery unit tests
├── .env.example
├── .gitignore
├── package.json
└── server.js
```

---

## Prerequisites

- **Node.js** `20.0.0` or newer (tested on Node `v24`)
- A **Supabase** project ([supabase.com](https://supabase.com))
- A **Google Gemini API key** from Google AI Studio ([aistudio.google.com](https://aistudio.google.com))

---

## Setup Instructions

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Supabase Database & Auth

1. Create a new project in the [Supabase Dashboard](https://supabase.com/dashboard).
2. Open **SQL Editor** in your Supabase project.
3. **Run Schema Migration:** Copy the entire contents of [`supabase/migrations/001_initial_schema.sql`](supabase/migrations/001_initial_schema.sql) into the SQL Editor and execute it.
   - This creates all tables (`profiles`, `learning_preferences`, `subjects`, `courses`, `lessons`, `exercises`, `exercise_solutions`, `enrollments`, `learning_sessions`, `learner_responses`, `session_hints`, `topic_mastery`, `achievements`, `user_achievements`), triggers, indexes, and RLS policies.
   - Note on `exercise_solutions`: RLS is enabled with **no** `anon` or `authenticated` SELECT policies, ensuring expected answers and evaluation configs are only readable by the Express backend using `SUPABASE_SERVICE_ROLE_KEY`.
4. **Run Seed Data:** Copy the entire contents of [`supabase/seed.sql`](supabase/seed.sql) into the SQL Editor and execute it.
   - This seeds the 4 subjects, available vs. upcoming courses, 8 real lessons (including the preserved Binary Search lesson on `[3, 8, 12, 17, 23, 31, 38, 42, 56]` target `31`), 10 exercises, server-only `exercise_solutions`, and 4 achievements.
5. **Configure Authentication:**
   - In Supabase Dashboard → **Authentication → Providers → Email**, ensure Email provider is enabled.
   - Under **Authentication → URL Configuration**, set **Site URL** to `http://localhost:3000` for local development (or your production HTTPS URL when deployed), and add redirect URLs such as `http://localhost:3000/#auth-confirmed` and `http://localhost:3000/#reset-password`.

### 3. Configure Environment Variables

Copy `.env.example` to `.env` and fill in your actual keys:

```bash
cp .env.example .env
```

```env
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-4-hydrogen

SUPABASE_URL=https://your-project-ref.supabase.co
SUPABASE_ANON_KEY=your_supabase_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key

PORT=3000
NODE_ENV=development
CORS_ORIGIN=http://localhost:3000
APP_BASE_URL=http://localhost:3000

DEFAULT_MAX_TURNS=10
DEFAULT_MAX_HINTS=5
DEMO_MAX_TURNS=3
DEMO_MAX_HINTS=2
AI_REQUEST_TIMEOUT_MS=20000
```

> **Security:** Never commit `.env`. `GEMINI_API_KEY` and `SUPABASE_SERVICE_ROLE_KEY` must remain strictly on the backend server and never appear in `public/`.

### 4. Start the Server

```bash
npm start
```

Or with automatic reload during development:

```bash
npm run dev
```

Visit `http://localhost:3000` in your browser, and check `GET http://localhost:3000/api/health` to verify configuration status.

---

## Testing

Run syntax checks and the automated unit + API test suite:

```bash
npm run check
npm test
```

The automated test suite (`tests/engines.test.js` and `tests/api.test.js`) uses Node's built-in test runner with an in-memory Supabase RLS simulator and mock Gemini service to verify:
- Binary Search deterministic step tracing (`[3, 8, 12, 17, 23, 31, 38, 42, 56]`, target `31`).
- Prompt-injection / anti-cheat rejection on deterministic evaluations.
- Multi-attempt topic mastery criteria and prerequisite recommendations.
- Protected route `401` enforcement and cross-user session isolation (`404`).
- Server-enforced Demo Mode limits (`max_turns = 3`, `max_hints = 2`).
- Zero leakage of `expected_answer` or server secrets in API responses or `public/` files.

> **Note:** End-to-end live testing against your actual Supabase database and Google Gemini API requires populating `.env` with valid credentials and running the SQL scripts in your Supabase project.

---

## Deployment Guide

Learnwise is ready for deployment on Node.js hosting platforms such as **Render**, **Railway**, **Fly.io**, or a Docker/Node VPS alongside **Supabase** for PostgreSQL & Auth.

1. **Deploy Backend & Static Frontend:**
   - Connect your repository to your Node.js host (build command: `npm install`, start command: `npm start`).
   - Node.js hosts automatically supply `PORT`; Express serves both `/api/*` and `public/`.
2. **Configure Production Environment Variables:**
   - Set `NODE_ENV=production`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.
   - Set `CORS_ORIGIN=https://your-domain.com` and `APP_BASE_URL=https://your-domain.com` (strictly HTTPS).
3. **Update Supabase Auth Redirects:**
   - In Supabase Dashboard → **Authentication → URL Configuration**, update **Site URL** to `https://your-domain.com` and add `https://your-domain.com/#auth-confirmed` and `https://your-domain.com/#reset-password` to **Redirect URLs**.
4. **Verify Production Health & Persistence:**
   - `GET https://your-domain.com/api/health` → verify `status: "ok"`, `supabase_configured: true`, `gemini_configured: true`.
   - Sign up a test user, complete a Binary Search demo turn, log out, log back in, and verify dashboard progress persists from Supabase.

---

## Known Limitations

- **No arbitrary code execution sandbox:** Exercises evaluate conceptual traces, debugging reasoning, and deterministic step checks rather than executing arbitrary learner-submitted C/C++/Java/Python/JS code on the server (intentional security design).
- **Upcoming Courses:** Two courses (*Trees, Graphs & Dynamic Programming* and *C, C++ & Java Systems Foundations*) are intentionally seeded with `availability_status = 'coming_soon'` and zero lessons to transparently show current vs. planned content.
- **Browser Automation Verification:** Local live-Supabase and live-Gemini verification requires your own `.env` credentials and Supabase project setup.
