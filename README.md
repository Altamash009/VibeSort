# VibeSort

VibeSort helps coders, entrepreneurs, gamers, and content creators find collaborators around a **Spark** — a specific thing they want to build, learn, or play.

VibeSort is a complete, runnable local prototype implementing the full planned product: persistent demo identities, SQLite-backed profile editing, the full Spark lifecycle, local FastEmbed embeddings, exact NumPy vector search, deterministic hybrid compatibility ranking, factual match explanations, optional Gemma 4 reranking with truthful fallback, **Direct 1-on-1 Messaging & Conversations**, a **Connections hub**, **Collaboration Workspaces** with members, tasks, notes, resources, activity history and owner-controlled lifecycle, and an advisory **Workspace Intelligence** panel. The frontend uses a photography-led, warm editorial design across the overview and every workspace view. It runs locally with demo authentication and is not a production deployment.

> **Prototype authentication only:** demo identities use a signed cookie with no passwords and are not suitable for real users.

## Status at a glance

The complete planned feature set is implemented end to end across the API, SQLite database, and frontend:

| Area | Delivered |
|---|---|
| Data and demo session | Fourteen-table SQLite schema with version check; idempotent seed of 8 profiles and 14 Sparks (12 published, 1 draft, 1 closed); persistent signed-cookie demo session; honest health statuses |
| Profiles | SQLite-backed read/edit with validation, Reset, Save, reload persistence, skills/interests, collaboration preferences, communities, and discoverability |
| Sparks | Draft creation, editing, publishing, published edits, and closing into read-only history; My Sparks filters (All/Drafts/Published/Closed) with counts and ownership checks |
| Matching and discovery | Local FastEmbed model preparation and embedding backfill (8/8 profiles, 14/14 Sparks ready); exact NumPy cosine retrieval; deterministic hybrid ranking (`hybrid`, `structured`, `cold_start`); factual explanations; User → Sparks and Spark → People APIs with responsive Discover UI, filters, deep links, and cold-start handling |
| Optional AI reranking | Gemini Gemma 4 bounded reranking with strict grounding, validation retry, cache, and deterministic fallback |
| Messaging | Direct 1-on-1 inbox, active chat thread, unread counts, read marking, pagination, and polling |
| Collaboration workspaces | Creation from existing conversations; dashboard and Overview/Tasks/Notes/Resources/Activity tabs; member and owner permissions; complete/reopen lifecycle with read-only gating |
| Workspace Intelligence | Grounded **Overview**, **Task ideas**, **Progress check**, **Assignment**, and **Ask** modes with membership-scoped context and advisory/read-only output |
| Connections hub | Aggregates real conversations, active collaborators, unread counts, and Similar People with search, filters, and direct links into messages and workspaces |
| Frontend | Warm editorial design with local photography, sharp corners, serif/sans typography, accessible responsive layouts verified at 1440, 768, and 390 px, and clear loading/error/empty/permission states |

No Firebase, paid service, cloud database, or mandatory external API is used. Embeddings run locally with the prepared FastEmbed model; Gemma is optional and disabled when `GEMINI_API_KEY` is absent. Features outside this prototype are clearly labeled rather than mocked.

## Stack

- **Frontend:** React 19, Vite 8, TypeScript, Tailwind CSS v4, Lucide icons, local variable fonts via Fontsource
- **Backend:** Python 3.13, uv, Flask, SQLAlchemy 2.x
- **Storage:** local SQLite (`backend/instance/vibesort.db`)
- **Local AI retrieval:** FastEmbed 0.10.0 / ONNX Runtime with `sentence-transformers/all-MiniLM-L6-v2` (384 dimensions, L2-normalized, CPU), NumPy 2.5.5 exact cosine search
- **Optional LLM reranking:** `google-genai` with Gemini `gemma-4-26b-a4b-it`, server-side only, strict JSON grounding, deterministic fallback

## Quick start (PowerShell)

Requirements: Python 3.13 with [uv](https://docs.astral.sh/uv/), plus Node.js 24+ and npm. Commands were verified with uv 0.12.15, Python 3.13.7, Node 24.14.0, and npm 11.9.0.

### 1. Prepare the backend, data, and local embeddings

```powershell
cd backend
uv sync
Copy-Item .env.example .env   # optional; defaults work without it
uv run flask --app app setup-demo
uv run flask --app app prepare-model
uv run flask --app app backfill-embeddings
uv run flask --app app run --debug --port 5000
```

- `setup-demo` initializes the schema and inserts the synthetic demo data. It is safe to rerun: existing rows are preserved and only missing fixtures are inserted.
- `prepare-model` is the explicit one-time download/validation step. It fetches the ONNX model (about 90 MB) into `backend/instance/models` and registers an embedding version. It verifies output shape, finite values, and normalization.
- `backfill-embeddings` generates and persists vectors for all profiles and Sparks, then activates the version. It is safe to rerun for missing/outdated rows. Recommendation requests never download models or run the encoder.
- Existing active version from the verified run: `embedv_4b1ffb6388454e539f9154cc`.

Optional Gemma grounding: set `GEMINI_API_KEY` in `backend/.env` or the process environment. Without a key, discovery still works with deterministic hybrid ranking and reports `llm_status: "not_configured"` with a truthful warning. There is no automatic paid provider fallback.

### 2. Start the frontend

In a second terminal, from the repository root:

```powershell
cd frontend
npm install
npm run dev
```

Open <http://127.0.0.1:5173>. Vite proxies `/api` to `http://127.0.0.1:5000`.

### Try the demo session

1. On the overview, choose any seeded profile under **Start with a demo profile**.
2. Refresh the page — the same identity is restored from the persistent cookie.
3. Use **Switch demo profile** or **Clear session** to test the other states.
4. Open **Profile** to edit the display name, bio, goals, skills, interests, collaboration preferences, communities, and discoverability. Save changes, then reload to confirm persistence from SQLite; **Reset changes** discards unsaved edits.
5. Open **My Sparks** to create a private draft, edit it, publish it, edit the published Spark, and close it with confirmation. Closed Sparks stay in history and cannot be edited, reopened, published again, or deleted.
6. Open **Discover**. The **Recommended Sparks** tab shows compatible published Sparks for the active profile. Filter by community or intent; cards show a relative **Compatibility /100** signal (never a probability), an expandable score breakdown with S/C/I/D/F evidence, factual reasons, retrieval sources, and honest LLM status. **Cold start** profiles get unscored recent Sparks plus a prompt to complete their profile.
7. Switch to **People for my Spark**, pick one of your published Sparks (or use **Find people** on a Spark card), and see compatible discoverable people. Deep links use `#/discover?spark=<spark_id>`. A Spark that is not yours returns an owner-only permission state.
8. Open **Messages** with another demo profile, start a 1-on-1 conversation, send messages, and check unread badges and read receipts. Open a conversation and choose **Create workspace**, or open **Workspaces** and use **New workspace** to pick an existing conversation. An empty dashboard invites you to start one.
9. Inside a workspace, open **Overview** to review its objective, member goals, and counts, and use **Workspace Intelligence** for a grounded summary, task suggestions, progress check, assignment advice, or a workspace-scoped question. Use **Tasks** to create tasks, assign them to members, cycle statuses, edit, and delete; **Notes** for shared plain-text notes; **Resources** for link-only resources (http/https); and **Activity** for the reverse-chronological audit trail with pagination.
10. As the owner, use **Mark completed** or **Reopen workspace**. Completed workspaces block task/note/resource changes for everyone, including the owner, while owners can still complete/reopen. Switch to another demo profile (for example Omar) to see the member view; a signed-in non-member who opens the URL directly gets **Workspace unavailable**.
11. Open **Connections** to review overall activity, filter **All connections**, **Active**, **Collaborators**, or **Similar people**, open an existing conversation, or jump directly to a linked workspace. Formal connection requests and notifications sit outside this prototype's scope; Connections is derived from real conversations and Similar People results.

Seeded demo profiles: Aisha Bello, Diego Santos, Ethan Brooks, Hana Kim, Lucas Moreno, Maya Chen, Omar Haddad, and Priya Nair. A fresh seed has 14 Sparks: 12 published, Maya's private draft, and Diego's closed Spark.

## How matching works

```text
R = 0.40S + 0.25C + 0.20I + 0.10D + 0.05F
```

- **S** semantic similarity: clamped cosine between stored profile/Spark vectors, multiplied by 100.
- **C** complementary skills: Spark needs covered by profile offers (80%) plus profile seeking skills covered by Spark offers (20%), with missing directions omitted and renormalized.
- **I** collaboration-intent compatibility from an explicit versioned lookup table.
- **D** community/domain compatibility: half shared community, half topic/interest Jaccard overlap.
- **F** freshness: exponential decay (14-day half-life for Sparks, 30-day for profiles).

Compatibility is a bounded 0–100 score, not a probability or predicted success rate. If the query vector or semantic corpus is unavailable, matching uses a request-wide **structured** fallback `(0.25C + 0.20I + 0.10D + 0.05F) / 0.60`. Cold-start profiles get recent eligible Sparks distributed across communities with no score. Candidates missing a vector may still enter through structured skill matching and show semantic evidence as unavailable.

Eligibility is enforced in queries and rechecked before scoring: published and allowed Sparks, owner discoverability, exclusion of the viewer's own Sparks/self, explicit filters, and no own/hidden/closed/blocked targets. The Spark → People source Spark must be published and owned by the signed-in actor.

Optional Gemma reranking runs only on the top `LLM_MATCHING_TOP_K` (default 15) items after deterministic scoring. It can adjust compatibility by `+2`, `0`, or `-2` for `high`, `medium`, or `low` grounded compatibility levels, preserving `base_compatibility_score`, exposing `llm_adjustment`, `llm_assessment`, and `llm_status`. Invalid or ungrounded output is retried once, then falls back deterministically. Gemma never sees invalid targets, cannot change eligibility, and its failure never blocks discovery.

## Verification

```powershell
# Backend tests (95 passing)
cd backend
uv run pytest -q

# Frontend lint and production build
cd frontend
npm run lint
npm run build
```

Verified in this environment:

- Backend suite: **95 passed** — coverage across the full feature set, including profiles, Sparks, discovery, matching, optional LLM grounding/fallback/cache, messaging, workspaces, Connections, Workspace Intelligence permissions and resilience, and deployment configuration (exact credentialed CORS, cross-origin session cookies, safe local defaults).
- Frontend: `npm run build` succeeds (TypeScript + Vite); `npm run lint` reports **no errors** and 7 advisory React hook warnings in `AppShell.tsx`, `App.tsx`, `ConnectionsView.tsx`, and `MessagesView.tsx`.
- Local model and embeddings: `prepare-model` succeeded; `backfill-embeddings` processed and activated version `embedv_4b1ffb6388454e539f9154cc` with 8/8 profile and 14/14 Spark vectors ready.
- Live hybrid API (through Vite proxy, Maya session): `ranking_mode: "hybrid"`, first Spark compatibility `62.0`, first match `Technical co-founder for a climate logistics startup`; `metadata.llm.status` reported `not_configured` when no key was configured.
- Workspace browser E2E (headless Chrome CDP against an isolated E2E SQLite database): 16 step groups passed for workspace prompts, conversation-to-workspace creation, dashboard, tasks, notes, resources, activity, details editing, owner complete/reopen and read-only gating, member (Omar) permissions, non-member (Hana) denial, and responsive layouts at 1440 px, 768 px, 390 px, and 375 px, with zero console errors/exceptions.
- Discover and messaging browser E2E (headless Chrome CDP): **25/25 checks passed** at 1440 px, 768 px, and 375 px.
- Editorial restyle browser QA (headless Chrome CDP): overview, Discover, Connections, Messages, Workspaces, Workspace detail, My Sparks, and Profile reviewed at **1440 px, 768 px, and 390 px**; automated 390 px audits across nine routes found **0 horizontal overflow**, one `h1` per view, and no missing image alt text or unlabeled buttons, links, or form controls. Flows rechecked: Connections openings, query-route fallbacks, workspace tabs, create-workspace dialog/Escape close, Discover tabs and deep link, mobile menu focus/scroll lock/Escape, anchor scrolling under the fixed header, and the Workspace Intelligence Overview panel.
- Workspace Intelligence live check: the workspace Overview returned a cached grounded Gemma result through the running backend; a live Discover request exercised the deterministic fallback state when the provider was unavailable. Gemma calls remain provider-dependent; no API key is committed, and grounding/adjustment/cache/fallback behavior is covered with mocked provider tests.

Quick API checks while both servers are running:

```powershell
Invoke-RestMethod http://127.0.0.1:5000/api/health

$session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:5000/api/session `
  -WebSession $session -ContentType application/json `
  -Body '{"profile_id":"profile_maya_chen"}' | Out-Null
Invoke-RestMethod "http://127.0.0.1:5000/api/me/recommendations/sparks?limit=3" `
  -WebSession $session
```

## Project structure

```text
VibeSort/
├── ARCHITECTURE.md          # Approved architecture baseline
├── Design.md                # Supplied visual design reference
├── backend/
│   ├── app/
│   │   ├── __init__.py      # App factory, error handlers, CLI commands
│   │   ├── config.py        # Environment settings (DB, model cache, optional Gemma)
│   │   ├── constants.py     # Shared vocabulary, embedding, and matching constants
│   │   ├── contracts.py     # Typed service/AI contracts
│   │   ├── db.py            # SQLAlchemy models, engine, schema initialization
│   │   ├── embeddings.py    # FastEmbed preparation, versioning, canonical inputs, backfill
│   │   ├── vector_search.py # NumPy cosine retrieval and matrix cache
│   │   ├── matching.py      # Candidate assembly, eligibility, hybrid/structured/cold-start ranking
│   │   ├── match_explanations.py # Deterministic factual reasons
│   │   ├── llm_provider.py, gemini_provider.py # Optional Gemma adapter
│   │   ├── llm_prompts.py, llm_schemas.py # Strict prompt and response grounding
│   │   ├── llm_matching.py  # Bounded reranking, caching, retry, deterministic fallback
│   │   ├── connections.py   # Connections hub summaries derived from conversations
│   │   ├── similar_people.py # User → People similarity and ranking
│   │   ├── workspace_ai.py, workspace_ai_schemas.py # Grounded Workspace Intelligence and strict schemas
│   │   ├── matching_cache.py
│   │   ├── errors.py        # Structured API and database errors
│   │   ├── repository.py    # Queries and idempotent inserts for profiles, Sparks, messaging, workspaces
│   │   ├── routes.py        # Health, session, profile, Spark, discovery, connections, messaging, workspace, and Workspace Intelligence routes
│   │   ├── services.py      # Validation, lifecycle, seeding, serialization, health, workspace authorization
│   │   ├── schema.sql       # Canonical versioned DDL (14 tables)
│   │   └── tag_extraction.py, spark_assistant.py, moderation.py, feedback.py # Out-of-scope future-module stubs
│   ├── fixtures/            # Synthetic profiles and Sparks
│   ├── tests/               # Backend tests (95 passing)
│   ├── README.md            # Backend details, API, and schema/auth notes
│   └── uv.lock
├── frontend/
│   ├── src/
│   │   ├── components/      # Shell, modal/dialog, form primitives, tag/checkbox inputs, alerts, chips, error banner
│   │   ├── features/        # Overview, Discover, Connections, Messages, My Sparks, Profile, Workspaces (+ Workspace Intelligence)
│   │   ├── hooks/           # Hash routing with query-string support
│   │   ├── lib/             # Validation, button/form styles, API helpers, workspace/spark/profile utilities
│   │   ├── styles/          # Tailwind entry, warm editorial tokens, base styles
│   │   ├── api.ts           # Fetch wrapper and typed API calls
│   │   ├── App.tsx          # Session/data loading, routes, cross-view refresh
│   │   ├── main.tsx         # Entry point and local font imports
│   │   └── types.ts         # Shared API/domain types
│   ├── public/
│   │   ├── fonts/licenses/  # Legacy font license texts (new fonts ship via Fontsource packages)
│   │   └── images/          # Local WebP photography assets and CREDITS.md
│   ├── README.md            # Frontend design, routes, and checks
│   └── vite.config.ts       # React + Tailwind plugins and /api proxy
└── README.md
```

## API surface

| Endpoint | Purpose |
|---|---|
| `GET /api/health` | Schema status, actual counts, encoder/vector-search status, active embedding version, and coverage |
| `GET /api/profiles` | Seeded demo-profile directory |
| `GET /api/session` | Current demo identity, reloaded from SQLite |
| `POST /api/session` | Select a profile; body `{"profile_id":"profile_maya_chen"}` |
| `DELETE /api/session` | Clear the demo session |
| `GET`, `PATCH /api/me/profile` | Read or update the signed-in profile |
| `GET`, `POST /api/sparks` | List published Sparks (optional `community`/`intent` filters) or create a draft |
| `GET`, `PATCH /api/sparks/{id}` | Read a visible Spark or edit/publish/close it as its owner |
| `GET /api/me/sparks` | Owner's non-deleted Sparks; optional `status=draft\|published\|closed` filter |
| `GET /api/me/recommendations/sparks` | Signed-in profile → published Sparks. Alias: `/api/discover/sparks`. Optional `community`, `intent`, `limit` (1–20, default 10) |
| `GET /api/sparks/{id}/matches/people` | Owner-only published Spark → discoverable people. Alias: `/api/sparks/{id}/matches`. Optional `limit` (1–20, default 10) |
| `GET`, `POST /api/conversations` | List the signed-in profile's 1-on-1 conversations (each includes `workspace` or `null`) or start/reuse a direct conversation with another discoverable profile |
| `GET`, `POST /api/conversations/{id}/messages` | Paginated message history or send a message as the signed-in profile |
| `POST /api/conversations/{id}/read` | Mark conversation messages read for the signed-in profile |
| `GET /api/conversations/unread` | Unread badge counts for the inbox |
| `GET /api/conversations/{id}/workspace` | Return the workspace for a conversation, or `null` |
| `POST /api/workspaces` | Create a workspace from an existing conversation as its owner; the other participant becomes a member |
| `GET /api/workspaces`, `GET /api/workspaces/{id}` | List the signed-in profile's workspaces or load one membership-guarded workspace |
| `PATCH /api/workspaces/{id}` | Members edit name/description/objective while active; only the owner can complete or reopen |
| `GET`, `POST /api/workspaces/{id}/tasks` | List tasks or create one (assignee must be a workspace member) |
| `PATCH`, `DELETE /api/workspaces/{id}/tasks/{task_id}` | Update status/assignee/fields or delete a task while the workspace is active |
| `GET`, `POST /api/workspaces/{id}/notes` | List notes (newest updated first) or create a plain-text note |
| `PATCH`, `DELETE /api/workspaces/{id}/notes/{note_id}` | Edit or delete a note while the workspace is active |
| `GET`, `POST /api/workspaces/{id}/resources` | List link resources or add a validated `http`/`https` URL |
| `DELETE /api/workspaces/{id}/resources/{resource_id}` | Remove a resource while the workspace is active |
| `GET /api/workspaces/{id}/activity` | Reverse-chronological activity with `limit` and `before_created_at`/`before_id` cursor pagination |
| `POST /api/workspaces/{id}/ai/overview`, `/ai/task-plan`, `/ai/progress`, `/ai/assignments`, `/ai/assistant` | Membership-scoped, grounded Workspace Intelligence responses (advisory and read-only; they never mutate workspace resources) |

Workspace access is private to members: signed-out calls return `401 authentication_required`; non-members get `403 workspace_forbidden`; members attempting to complete/reopen get `403 owner_required`; missing or cross-workspace task/note/resource IDs return `404`. Validation failures use `400 validation_error`, blocked writes in a completed workspace return `409 workspace_completed`, duplicate conversation workspaces return `409 workspace_exists`, and illegal lifecycle transitions return `409 invalid_workspace_transition`. Protected fields (IDs, actor/creator, timestamps, counts, activity) are derived server-side and rejected if supplied.

Recommendation pages return `request_id`, `matching_mode`, `ranking_mode`, `embedding_version_id`, `ranking_version`, `items`, `warnings`, and `metadata` (including `llm` provider status/counts). Each item includes public target data, `target_ref`, `compatibility_score` (nullable for cold start), `components` keyed `S`/`C`/`I`/`D`/`F` with `value`/`available`/`evidence`/`note`, factual `reasons`, `retrieval_sources`, `base_compatibility_score`, `llm_adjustment`, `llm_assessment`, and `llm_status`.

Errors use `{"error":{"code":"...","message":"..."}}`; validation errors include `details.field` where applicable. Discovery errors include `authentication_required` (401), `invalid_limit` (400), `invalid_filter` (400), `spark_not_found` (404), `spark_not_owned` (403), and `spark_not_available` (404). Ownership always comes from the signed demo-session cookie. Supported Spark transitions are `draft → published`, `draft → closed`, and `published → closed`; closed Sparks are terminal, history is preserved, and deletion is unsupported.

## Scope boundaries

The planned feature set is complete. The following capabilities sit deliberately outside this local prototype's scope, and the UI/API does not pretend otherwise:

- Real accounts, passwords, account recovery, and production multi-user security boundaries (demo identities use a signed cookie)
- Formal connection requests and notifications (`connections` stays reserved; the Connections hub is derived from existing conversations and Similar People)
- Spark → Spark matching
- Tag extraction, a general Spark assistant, moderation workflows, and feedback analytics (out-of-scope extension stubs remain in the backend)
- Spark deletion or reopening closed Sparks
- File uploads, rich-text notes, workspace invites, and real-time push (resources are validated links, notes are plain text, and messaging/workspace data refreshes by polling or request)
- Guaranteed live Gemma availability (the external provider can be unreachable; the UI and API fall back deterministically and cache successful grounded output, with no paid provider fallback)

`/api/health` reports `encoder.status = "ok"` and `vector_search.status = "ok"` once the local model is prepared and vectors are ready; fresh environments report `not_prepared`/`not_implemented` honestly until `prepare-model` and `backfill-embeddings` are run.

## Documentation

- [`ARCHITECTURE.md`](ARCHITECTURE.md) — approved architecture, data model, matching policy, and roadmap
- [`backend/README.md`](backend/README.md) — backend setup, schema details, auth notes, AI module map, and Render deployment settings
- [`frontend/README.md`](frontend/README.md) — frontend setup, warm editorial design system, routes, and accessibility
- [`Design.md`](Design.md) — supplied visual design reference for the warm editorial direction
