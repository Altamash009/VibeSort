# VibeSort Backend

Local-first Flask API for VibeSort, a Spark discovery and collaboration prototype. The backend uses Python 3.13, uv, SQLite, SQLAlchemy models, and a small canonical SQL schema. The current **Day 5 milestone** serves persistent demo identities, editable profiles, the full Spark lifecycle, explainable hybrid discovery backed by local FastEmbed embeddings and exact NumPy vector search, direct 1-on-1 conversations with unread tracking, and private collaboration workspaces (members, tasks, notes, link resources, and activity history). Optional Gemma 4 reranking is bounded and falls back deterministically; connection requests and other later modules remain honest stubs.

> **Prototype authentication only:** the “demo identity” cookie is not production authentication. There are no passwords, no account recovery, and no security boundary suitable for real users.

## Requirements

- Python 3.13 (the project pins `3.13.7` in `.python-version`)
- [uv](https://docs.astral.sh/uv/)
- Network access once for `prepare-model` to download the FastEmbed ONNX artifacts (about 90 MB). Discovery itself runs offline from local artifacts and stored vectors.
- No paid services, Firebase, cloud database, or mandatory external API is required.

## Quick start (PowerShell)

```powershell
cd backend
uv sync
Copy-Item .env.example .env   # optional; defaults work without it
uv run flask --app app setup-demo
uv run flask --app app prepare-model
uv run flask --app app backfill-embeddings
uv run flask --app app run --debug --port 5000
```

- `setup-demo` initializes the SQLite schema and inserts the synthetic demo data. It is safe to run again: existing rows are kept and missing fixture rows are inserted.
- `prepare-model` explicitly downloads/validates the local FastEmbed model, records artifact metadata, and registers an embedding version. Already valid caches are reused.
- `backfill-embeddings` encodes missing or outdated profiles/Sparks into persisted vectors and activates the version once ready. It is safe to rerun.
- Verified active version: `embedv_4b1ffb6388454e539f9154cc` (model `sentence-transformers/all-MiniLM-L6-v2`, 384 dimensions, L2 normalized).

Verify the API:

```powershell
Invoke-RestMethod http://127.0.0.1:5000/api/health
Invoke-RestMethod http://127.0.0.1:5000/api/profiles
```

The frontend dev server proxies `/api` to `http://127.0.0.1:5000`.

## Configuration

Settings come from process environment variables, an optional ignored `backend/.env` file, or explicit test overrides. Existing environment variables take precedence. Empty values mean “use the default”.

| Variable | Default | Purpose |
|---|---|---|
| `VIBESORT_INSTANCE_DIR` | `backend/instance` | Directory for the SQLite file, generated secret key, model cache, and LLM cache. Useful for isolated test instances. |
| `VIBESORT_SECRET_KEY` | generated in `instance/secret_key` | Signs the demo-session cookie. The generated key is reused so sessions survive a backend restart. |
| `VIBESORT_DATABASE_PATH` | `instance/vibesort.db` | SQLite database file. |
| `VIBESORT_MODEL_CACHE_DIR` | `instance/models` | Persistent local cache used by `prepare-model`, backfill, and vector search metadata. |
| `VIBESORT_FIXTURES_DIR` | `fixtures/` | Synthetic demo profile/Spark fixtures. |
| `VIBESORT_SESSION_COOKIE_SECURE` | `false` | Marks the demo-session cookie `Secure`. Set `true` on HTTPS deployments; local HTTP dev keeps it `false`. |
| `VIBESORT_SESSION_COOKIE_SAMESITE` | `Lax` | `Lax`, `Strict`, or `None`. Use `None` with `VIBESORT_SESSION_COOKIE_SECURE=true` for a cross-origin HTTPS frontend. `None` without `Secure` is rejected. |
| `VIBESORT_SESSION_LIFETIME_DAYS` | `7` | Persistent demo-session lifetime. |
| `VIBESORT_CORS_ORIGINS` | empty | Comma-separated exact frontend origins allowed to make credentialed `/api/*` requests. Empty disables CORS. Wildcards, credentials, paths, queries, and fragments are rejected. |
| `LLM_PROVIDER` | `gemini` | Optional reranking provider. Only `gemini` is accepted. |
| `LLM_MODEL` | `gemma-4-26b-a4b-it` | Gemma model identifier used for grounded reranking. |
| `GEMINI_API_KEY` | empty | Optional server-side key. When absent, discovery runs deterministically and reports `llm_status: "not_configured"`. |
| `LLM_MATCHING_ENABLED` | `true` | Enables optional LLM reranking when a key is configured. |
| `LLM_MATCHING_TOP_K` | `15` | Number of top deterministic results considered by Gemma; integer 1–20. |
| `LLM_MATCHING_CACHE_ENABLED` | `true` | Cache grounded LLM assessments in `instance/cache/llm_matches.json` keyed by request context. |
| `LLM_MATCHING_TIMEOUT_SECONDS` | `20` | Per-request provider timeout; failures fall back deterministically. |

All runtime files live under `backend/instance/`, which is ignored by Git.

## Deploying the backend on Render

The API can run as a free Render Web Service. The WSGI entry point is `wsgi:app` (`backend/wsgi.py` calls `create_app()`).

- **Root directory:** `backend`
- **Runtime:** Python
- **Build command:**

  ```bash
  uv sync --locked --no-dev && uv run --no-sync flask --app app setup-demo && uv run --no-sync flask --app app prepare-model && uv run --no-sync flask --app app backfill-embeddings
  ```

- **Start command:**

  ```bash
  uv run --no-sync flask --app app setup-demo && uv run --no-sync flask --app app prepare-model && uv run --no-sync flask --app app backfill-embeddings && uv run --no-sync gunicorn --bind 0.0.0.0:$PORT --workers 1 --threads 2 --timeout 120 wsgi:app
  ```

- **Health check path:** `/api/health`
- **Environment variables:**

  | Variable | Value | Notes |
  |---|---|---|
  | `PYTHON_VERSION` | `3.13.7` | Required. `prepare-model` rejects other Python versions. |
  | `UV_VERSION` | `0.12.15` | Pins the uv version used by the build and start commands. |
  | `VIBESORT_SECRET_KEY` | generated secret | Long random value used to sign session cookies. Set it explicitly so sessions survive restarts. |
  | `VIBESORT_SESSION_COOKIE_SECURE` | `true` | Render serves HTTPS. |
  | `VIBESORT_SESSION_COOKIE_SAMESITE` | `None` | Allows the session cookie on cross-origin frontend requests when paired with `Secure`. |
  | `VIBESORT_CORS_ORIGINS` | `https://<frontend-service>.onrender.com` | Exact frontend origin(s), comma-separated if more than one. No wildcard or trailing path. |
  | `GEMINI_API_KEY` | optional secret | Backend-only. Leave unset to keep deterministic fallback behavior. Never expose it to the frontend. |

- **Startup behavior:** `setup-demo`, `prepare-model`, and `backfill-embeddings` are safe to repeat. Re-running them preserves existing rows, reuses the local model cache, and reports zero new rows once setup is complete. The start chain repeats the preparation steps so a replacement instance can rebuild its database and vectors on boot.
- **Cross-origin frontend follow-up (not changed in this backend pass):** point the frontend API base at `https://<backend-service>.onrender.com/api` and send fetch requests with credentials included (`credentials: "include"`). Credentialed CORS is limited to `/api/*` for the exact `VIBESORT_CORS_ORIGINS` origins, with `GET`, `HEAD`, `POST`, `PATCH`, `DELETE`, and `OPTIONS` allowed and `Accept`/`Content-Type` allowed request headers. A same-origin `/api` proxy does not need CORS.
- **Free-tier storage limit:** Render free web services have an ephemeral filesystem and spin down after inactivity. User-created or edited data and the SQLite database do not survive a restart, redeploy, or spin-down; the start chain restores the seeded demo state. Persistent storage requires a paid disk or external database and is outside this free demo setup.
- **Memory note:** one Gunicorn worker with two threads fits the free 512 MB tier; if memory is tight, use `--threads 1`.

## Maintenance commands

Run from `backend/`:

```powershell
uv run flask --app app init-db             # initialize/verify the versioned schema
uv run flask --app app seed-demo           # initialize if needed, insert missing fixtures
uv run flask --app app setup-demo          # init-db + seed-demo in one command
uv run flask --app app prepare-model       # explicitly download/validate/register FastEmbed model
uv run flask --app app backfill-embeddings # encode missing/outdated rows and activate the version
uv run flask --app app routes              # inspect registered routes
```

To explicitly reset the demo database, stop the backend and delete `backend/instance/vibesort.db`, then run `setup-demo`, `prepare-model`, and `backfill-embeddings` again. Seeding itself never erases user-created content.

## API surface (Day 5)

| Endpoint | Behavior |
|---|---|
| `GET /api/health` | Database/schema status, actual record counts and Spark status counts, encoder status, vector-search status, active embedding version, and embedding coverage. Reports `ok` once prepared/backfilled, or honest `not_prepared`/`not_implemented` states on fresh environments. |
| `GET /api/profiles` | Seeded demo-profile directory used by the identity selector. |
| `GET /api/session` | Reads the signed-cookie demo identity and returns the current profile from SQLite. |
| `POST /api/session` | Body `{"profile_id": "profile_maya_chen"}`. Selects a seeded profile, refreshes `last_active_at`, and sets a persistent, HTTP-only signed cookie. Local development defaults to `SameSite=Lax`; cross-origin HTTPS deployments use `SameSite=None` and `Secure`. |
| `DELETE /api/session` | Clears the demo session. |
| `GET /api/me/profile` | Requires a session; returns `{"profile": ...}` loaded from SQLite. |
| `PATCH /api/me/profile` | Requires a session; validates and normalizes editable profile fields, saves them, and updates `last_active_at`. Returns the updated profile. Semantic edits make the stored embedding outdated; rerun `backfill-embeddings` to refresh it. |
| `GET /api/sparks` | Lists published, moderation-allowed Sparks (`{"sparks": [...], "count": n}`), newest publication first. Optional `community` and `intent` filters; invalid or empty filter values are rejected. |
| `POST /api/sparks` | Requires a session; creates a private draft owned by the session profile and returns `201 {"spark": ...}`. |
| `GET /api/sparks/{id}` | Owners can view their own non-deleted Spark; others can view only published, moderation-allowed Sparks. Deleted or unknown IDs return `404 spark_not_found`. |
| `PATCH /api/sparks/{id}` | Requires a session and ownership; edits fields and/or changes lifecycle status. Non-owners get `403 spark_not_owner`; closed Sparks are immutable (`409 spark_closed`); publishing an incomplete Spark returns `400 spark_incomplete` with `details.missing`. |
| `GET /api/me/sparks` | Requires a session; returns the owner's non-deleted Sparks (`draft`, `published`, `closed`). Optional `status` filter accepts only those three values. Newest updates first. |
| `GET /api/me/recommendations/sparks` | Requires a session. Personalized **User → Sparks** recommendations over eligible published Sparks. Alias: `/api/discover/sparks`. Optional `community`, `intent`, and `limit` (integer 1–20, default 10). |
| `GET /api/sparks/{id}/matches/people` | Requires a session. Owner-only **Spark → People** recommendations for a published Spark. Alias: `/api/sparks/{id}/matches`. Optional `limit` (integer 1–20, default 10). Unknown/deleted Sparks get `404 spark_not_found`; non-owners get `403 spark_not_owned`; owned drafts/closed or disallowed Sparks get `404 spark_not_available`. |
| `GET /api/conversations` | Requires a session. Lists the profile's direct conversations with last-message previews, unread counts, and `workspace` (`{...}` or `null`), plus total `unread_count`. |
| `GET /api/conversations/unread` | Requires a session. Unread totals for the inbox badge. |
| `POST /api/conversations` | Requires a session. Body includes the other participant's `recipient_id` (cannot be self); starts or returns the existing direct conversation and refreshes it into the inbox. |
| `GET /api/conversations/{id}` | Requires a session and membership; returns conversation detail and participant/workspace metadata. |
| `GET /api/conversations/{id}/messages` | Requires membership. Paginated message history (limit/before cursor). |
| `POST /api/conversations/{id}/messages` | Requires membership. Plain-text body (trimmed, non-empty, max length); sender is always the session profile. |
| `POST /api/conversations/{id}/read` | Requires membership. Marks messages from the other participant as read for the session profile. |
| `GET /api/conversations/{id}/workspace` | Requires membership. Returns the workspace linked to the conversation, or `null`. |
| `POST /api/workspaces` | Requires a session. Creates a workspace from an existing conversation (`conversation_id`, `name`, optional `description`, `objective`); the session profile becomes `owner`, the other conversation participant becomes `member`, and initial activity is recorded. Duplicate returns `409 workspace_exists` with `details.workspace_id`. |
| `GET /api/workspaces` | Requires a session. Lists the profile's workspaces (active and completed) with summary counts. |
| `GET /api/workspaces/{id}` | Requires membership. Returns full workspace detail: status, metadata, members with roles/goals, counts, and permissions. Non-members get `403 workspace_forbidden`. |
| `PATCH /api/workspaces/{id}` | Requires membership. Active workspaces accept `name`, `description`, and `objective` from members. Only the owner may change `status` (`active` ↔ `completed`); members attempting it get `403 owner_required`. Completed workspaces reject content edits with `409 workspace_completed`; invalid transitions get `409 invalid_workspace_transition`, and mixing a lifecycle change with content edits is rejected. |
| `GET`, `POST /api/workspaces/{id}/tasks` | Requires membership. Lists tasks or creates one from `title`, optional `description`, `status` (`todo`/`in_progress`/`done`), `priority` (`low`/`medium`/`high`), and `assigned_to` (a workspace member or `null`). Canonical values and human labels are accepted. |
| `PATCH`, `DELETE /api/workspaces/{id}/tasks/{task_id}` | Requires membership. Updates fields/status/assignee or deletes a task. Moving to `done` sets `completed_at`; moving off `done` clears it. Completed workspaces return `409 workspace_completed`; cross-workspace/missing IDs return `404 task_not_found`. |
| `GET`, `POST /api/workspaces/{id}/notes` | Requires membership. Lists notes ordered by `updated_at DESC` or creates a plain-text note (`content`, 1–5000 chars). |
| `PATCH`, `DELETE /api/workspaces/{id}/notes/{note_id}` | Requires membership. Edits note content or deletes the note; blocked in completed workspaces with `409 workspace_completed`. |
| `GET`, `POST /api/workspaces/{id}/resources` | Requires membership. Lists link resources or adds `title`, `url`, optional `description`. URLs must be `http`/`https` with a hostname, no credentials/whitespace/control characters, max 2048 chars. No upload endpoint exists. |
| `DELETE /api/workspaces/{id}/resources/{resource_id}` | Requires membership. Removes a resource; blocked in completed workspaces. |
| `GET /api/workspaces/{id}/activity` | Requires membership. Newest-first activity feed with `limit` (default 50, max 100) and cursor `before_created_at` + `before_id`; returns `items`, `has_more`, and `next_cursor`. |

Errors use a consistent JSON shape: `{"error": {"code": "...", "message": "..."}}`; validation errors also include `details.field` where applicable. Discovery errors include `authentication_required` (401), `invalid_limit` (400), `invalid_filter` (400), `spark_not_found` (404), `spark_not_owned` (403), and `spark_not_available` (404). Workspace errors include `authentication_required` (401), `workspace_forbidden` (403, non-member), `owner_required` (403, member changing lifecycle status), `workspace_not_found`/`task_not_found`/`note_not_found`/`resource_not_found` (404), `workspace_exists` (409), `workspace_completed` (409), `invalid_workspace_transition` (409), and `validation_error` (400) with field details. Empty update bodies are rejected, and protected fields (`id`, `owner_id`, actor/creator, timestamps, counts, activity, and server-managed statuses on create) cannot be set by clients; protected or unknown fields are rejected rather than silently applied.

### Collaboration workspace rules

- One workspace per conversation. Creation requires an existing conversation the session profile belongs to; both conversation participants become members (`owner` = creator, `member` = other participant). There is no invite or add-member endpoint.
- Workspace access is private to members. Signed-out calls return `401 authentication_required`; non-members get `403 workspace_forbidden`; direct object access to another workspace's task/note/resource returns `404`, never leaking existence.
- Workspace fields: `name` (1–120 chars), `description` and `objective` (each up to 2000 chars). Task fields: `title` (1–160), `description` (up to 2000), `status` (`todo`, `in_progress`, `done`), `priority` (`low`, `medium`, `high`), `assigned_to` (member or null). Note content: 1–5000 chars. Resource title 1–160, description up to 1000, validated URL up to 2048.
- Lifecycle: `active` → `completed` and `completed` → `active` (reopen), owner only. Completed workspaces are read-only for tasks, notes, and resources for all members; only the owner can reopen. Reopen cannot be combined with content edits in one request.
- Activity entries record workspace creation, metadata/lifecycle changes, and task/note/resource creates, updates, and deletes, with actor and timestamp. Pagination uses `(created_at, id)` descending cursors. Activity is append-only from the API's perspective and is never accepted from clients.
- Conversation messages and workspace content are plain text; no HTML rendering, file uploads, rich text, or real-time push (the frontend polls conversations and refreshes workspace data on request).

### Recommendation response

Each recommendation page contains:

- `request_id`, `matching_mode` (`user_to_sparks` or `spark_to_people`), and `ranking_mode` (`hybrid`, `structured`, or `cold_start`).
- `embedding_version_id` (nullable when no active semantic version is used), `ranking_version`, `items`, and `warnings`.
- `metadata`, including `llm`: enabled/configured state, provider, model, status, message, `top_k`, evaluated count, cache hits, provider calls, and fallback count.

Each item contains `target` (public Spark or profile data), `target_ref`, `compatibility_score` (0–100 or `null` for cold start), `components` keyed `S`, `C`, `I`, `D`, `F` with `value`, `available`, `evidence`, and `note`, factual `reasons`, `retrieval_sources` (`semantic`, `skills`), `base_compatibility_score`, `llm_adjustment`, `llm_assessment`, and `llm_status`.

### Hybrid matching rules

```text
R = 0.40S + 0.25C + 0.20I + 0.10D + 0.05F
```

- **S:** clamped cosine similarity from stored vectors, multiplied by 100. Negative similarity gets zero credit. A missing candidate vector is shown as semantic evidence unavailable, not as a measured zero.
- **C:** Spark needs covered by profile offers (80%) plus profile seeking skills covered by Spark offers (20%). Directions with no declared needs are omitted and remaining weights renormalized; if neither direction has needs, `C = 50` with unavailable evidence.
- **I:** explicit versioned intent lookup table (`team_up`, `cofound`, `learn_together`, `seek_mentor`, `offer_mentorship`, `game_together`, `create_together`); missing intent is neutral 50 with unavailable evidence.
- **D:** half shared-community match, half Jaccard overlap of profile interests and Spark topics; missing parts contribute neutral 50 with availability flags.
- **F:** exponential decay using `published_at` (14-day half-life for Sparks) or `last_active_at` (30-day half-life for profiles); missing timestamps are neutral 50.

Eligibility is enforced before scoring and rechecked against current state: published and allowed Sparks, discoverable owners/candidates, no own Sparks or self, explicit community/intent filters, and no existing pending/accepted connection (connections table is present but its workflow is deferred). Retrieval combines top semantic hits with up to 25 structured skill candidates, deduplicated. Results default to 10 and cap at 20; short lists are not filled by relaxing eligibility.

If the query vector or semantic corpus is unavailable, the request uses **structured** ranking:

```text
R_structured = (0.25C + 0.20I + 0.10D + 0.05F) / 0.60
```

A profile with no meaningful semantic content enters **cold_start** mode: recent eligible Sparks are returned unscored (`compatibility_score: null`) with a warning prompting profile completion. Structured fallback is labelled distinctly and scores from different modes are not treated as equivalent evidence.

### Optional Gemma reranking

- Runs only on the top `LLM_MATCHING_TOP_K` items after deterministic hybrid scoring; all other items keep their deterministic score.
- Uses strict JSON schema validation and grounding: skills, evidence, and claims must be supported by the target/query data. Compatibility level must be `high`, `medium`, or `low`, producing `+2`, `0`, or `-2` adjustment.
- `base_compatibility_score` is preserved; the final `compatibility_score` includes the bounded adjustment. `llm_assessment` and `llm_status` (`ok`, `cached`, `fallback`, `not_evaluated`, `not_configured`, etc.) are exposed per item.
- Invalid output is retried once; provider errors, timeouts, missing keys, or repeated invalid output fall back deterministically and add truthful warnings. LLM output never changes eligibility or invents targets.
- Cache keys cover the provider/model, matching mode, ranking mode/version, embedding version, and relevant item/query context.

### Profile editing rules

- Editable fields: `display_name`, `bio`, `goals`, `offered_skills`, `seeking_skills`, `interests`, `intents`, `communities`, and `discoverable`.
- Length limits: display name 80 characters; bio and goals 600 each; list fields at most 20 items with each item at most 60 characters.
- Single-line values and list items are trimmed and whitespace-collapsed; list items are deduplicated case-insensitively. Intents and communities must use the canonical vocabulary in `app/constants.py`.
- Updates only persist the signed-in profile; there is no endpoint for editing another profile.

### Spark lifecycle rules

- Spark fields: `title`, `description`, `needed_skills`, `offered_skills`, `topics`, `intent`, and `community`; the server manages `status`, timestamps, ownership, and moderation state.
- New Sparks always start as `draft` with `moderation_state = "allowed"`, `published_at = null`, and the session profile as owner. Draft creation requires a title, description, and valid intent/community; skill arrays may be empty.
- Publishing requires a title, description, valid intent/community, at least one needed skill, and at least one offered skill. Publish validation is atomic; failed validation changes nothing.
- Supported transitions are `draft → published`, `draft → closed`, and `published → closed`. Unknown status values fail validation with `400`; transitions outside this set return `409 invalid_status_transition`, and any mutation of a closed Spark returns `409 spark_closed`. Closed Sparks are terminal and cannot be reopened, edited, or deleted; no `DELETE` endpoint exists.
- Editing a published Spark keeps it publish-ready and preserves `published_at`. Publishing for the first time sets `published_at`; edits preserve it. Closing keeps the Spark in history with `published_at` intact and updates `updated_at`.
- Ownership is always derived from the signed demo session; client-supplied owner fields are rejected. Visibility is enforced in queries, not only in the UI.

### Not implemented in Day 5 (later milestones)

Spark → Spark matching (`related_sparks` is reserved), tag suggestions, Spark assistant, moderation workflows, analytics feedback events, formal connection requests/notifications, workspace invitations, file uploads, rich-text notes, real-time push, real authentication, and Spark deletion. Direct 1-on-1 conversations and collaboration workspaces are implemented; the `connections` table stays reserved for future request workflows. The frontend and API mark unfinished areas honestly instead of faking them. A live Gemma network call is also unverified in this environment because no key is configured; mocked tests cover grounding, adjustment, caching, retry, and fallback.

### Demo authentication details

- Identity selection is a prototype convenience for synthetic localhost demos.
- The session cookie contains only the selected profile identifier; profile details are always loaded from SQLite.
- Ownership must always be derived from the session, never from a client-supplied `owner_id` or `actor_id`.
- Separate browser sessions/profiles can represent different participants in a later connection demo.

## Database foundation

`app/schema.sql` is the canonical versioned DDL. `app/db.py` mirrors the fourteen tables with SQLAlchemy 2.x models and applies the SQL through `init_db()`. Foreign keys are enabled on every SQLAlchemy connection.

Fourteen tables:

1. `profiles`
2. `sparks`
3. `connections` (reserved for future connection-request workflows)
4. `conversations`
5. `messages`
6. `embedding_versions`
7. `embeddings`
8. `feedback_events`
9. `workspaces`
10. `workspace_members`
11. `workspace_tasks`
12. `workspace_notes`
13. `workspace_resources`
14. `workspace_activity`

Integrity highlights:

- `PRAGMA foreign_keys = ON` and `busy_timeout = 5000` on every connection.
- JSON columns are `TEXT` with `json_valid(...)` array/object checks.
- `embeddings` has the exactly-one-entity check (`profile_id` XOR `spark_id`), a ready-requires-vector check, and two **separate** partial unique indexes:
  - `uq_embeddings_profile_version` on `(profile_id, version_id) WHERE profile_id IS NOT NULL`
  - `uq_embeddings_spark_version` on `(spark_id, version_id) WHERE spark_id IS NOT NULL`
- `uq_embedding_versions_one_active` on `embedding_versions(state) WHERE state = 'active'` enforces at most one active embedding version.
- `connections` has `UNIQUE(spark_id, participant_id)`.
- Spark status/community/intent, moderation states, JSON shapes, and publication timestamp rules are constrained.
- `workspaces` enforces `UNIQUE(conversation_id)` (one workspace per conversation), status in `active|completed`, non-empty names up to 120 chars, description/objective up to 2000 chars, and restrict-referenced creator/conversation foreign keys.
- `workspace_members` enforces `UNIQUE(workspace_id, user_id)` and roles `owner|member`; membership rows cascade only when the workspace itself is deleted.
- `workspace_tasks` constrains status (`todo|in_progress|done`), priority (`low|medium|high`), title/description lengths, and requires `completed_at` present exactly when status is `done`.
- `workspace_notes` and `workspace_resources` enforce non-empty/length-bounded text; `workspace_resources.url` is capped at 2048 chars and app services enforce the `http`/`https` rules.
- `workspace_activity` requires non-empty type/description and indexes `(workspace_id, created_at DESC, id DESC)` for cursor pagination. Activity rows are server-generated only.

### Migration strategy for the prototype

- The schema is versioned with `PRAGMA user_version` (currently `1`).
- `schema.sql` uses `CREATE ... IF NOT EXISTS`, so initialization is repeatable.
- An unknown newer schema version is refused rather than overwritten.
- Future changes should be numbered SQL migration files applied before raising `SCHEMA_VERSION`; do not rewrite applied history in place.
- The architecture deliberately keeps SQL in `db.py` and `repository.py` so a future database migration can replace persistence without changing service/API contracts.

## Demo data

`fixtures/profiles.json` contains 8 synthetic profiles and `fixtures/sparks.json` contains 14 synthetic Sparks (12 published, 1 draft, 1 closed) across Coders, Entrepreneurs, Gamers, and Content Creators. They include complementary offers/needs, cross-community goals, and mentorship pairings. All names and stories are synthetic.

Seeding is idempotent: deterministic IDs are inserted with `ON CONFLICT DO NOTHING`, so rerunning it does not duplicate rows or overwrite user edits.

## AI module structure

### Operational in Day 5

Direct messaging, workspace authorization, validation, lifecycle, serialization, and activity recording live in `app/services.py`; workspace and conversation queries/persistence live in `app/repository.py`; both are exposed through `app/routes.py`. Conversation and workspace writes update SQLite immediately, and owner/member checks always derive the actor from the signed demo session.

The discovery/matching modules remain:

| Module | Responsibility |
|---|---|
| `app/embeddings.py` | Canonical embedding input, FastEmbed model preparation/verification, version metadata, vector validation, version-aware refresh/backfill |
| `app/vector_search.py` | Exact NumPy cosine retrieval over persisted normalized vectors with matrix caching by version/corpus revision |
| `app/matching.py` | Candidate assembly, eligibility, semantic + structured candidate pools, hybrid/structured/cold-start ranking for User → Sparks and Spark → People |
| `app/match_explanations.py` | Up to three truthful, evidence-based reasons without an LLM |
| `app/llm_provider.py`, `gemini_provider.py`, `llm_prompts.py`, `llm_schemas.py`, `llm_matching.py`, `matching_cache.py` | Optional Gemma 4 bounded reranking with strict schema/grounding, cache, one retry, and deterministic fallback |

Embeddings use `sentence-transformers/all-MiniLM-L6-v2` via FastEmbed 0.10.0 (ONNX Runtime CPU), 384 float32 dimensions, L2-normalized, stored as little-endian BLOBs. Model artifacts live under `backend/instance/models`; the LLM cache lives under `backend/instance/cache/llm_matches.json`. Recommendation requests never download model files or invoke the encoder.

### Deferred (typed stubs only)

These modules still raise `NotImplementedError` rather than pretending to work:

| Module | Planned responsibility |
|---|---|
| `app/tag_extraction.py` | Deterministic dictionary/alias tag suggestions with evidence spans |
| `app/spark_assistant.py` | Deterministic drafting help; optional free LLM disabled by default |
| `app/moderation.py` | Narrow, inspectable moderation baseline |
| `app/feedback.py` | Deduplicated analytics, strictly separate from ranking |

## Tests

```powershell
uv run pytest
```

The suite currently has **95 passing tests**. Coverage includes profiles, Sparks, discovery, matching, conversations, messages, unread state, workspaces, Connections, Workspace Intelligence, permissions, resilience, and backend deployment configuration: exact CORS origin matching, preflight handling, credentialed cross-origin session cookies, secure local defaults, and rejection of unsafe deployment values.

## Project layout

```text
backend/
├── pyproject.toml
├── uv.lock
├── .python-version
├── .env.example
├── wsgi.py               # production WSGI entry point (app = create_app())
├── app/
│   ├── __init__.py       # app factory, error handlers, CLI commands
│   ├── config.py         # environment settings
│   ├── constants.py      # shared vocabulary, model, and matching constants
│   ├── contracts.py      # typed AI/service contracts
│   ├── db.py             # SQLAlchemy models, engine, schema initialization
│   ├── errors.py         # structured API/database errors
│   ├── repository.py     # SQLAlchemy queries/inserts for all domains
│   ├── routes.py         # health, session, profile, Spark, discovery, messaging, workspace routes
│   ├── services.py       # validation, lifecycle, seeding, serialization, health, authorization
│   ├── schema.sql        # canonical versioned DDL (14 tables)
│   ├── embeddings.py     # FastEmbed preparation and backfill
│   ├── vector_search.py  # NumPy cosine retrieval
│   ├── matching.py       # hybrid/structured/cold-start matcher
│   ├── match_explanations.py
│   ├── llm_provider.py, gemini_provider.py
│   ├── llm_prompts.py, llm_schemas.py
│   ├── llm_matching.py, matching_cache.py
│   ├── tag_extraction.py # interface stub
│   ├── spark_assistant.py    # interface stub
│   ├── moderation.py         # interface stub
│   └── feedback.py           # interface stub
├── fixtures/
│   ├── profiles.json
│   └── sparks.json
├── tests/
└── instance/             # ignored runtime DB, secret key, model cache, LLM cache
```
