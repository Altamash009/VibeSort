# VibeSort Frontend

The React 19 + TypeScript + Vite + Tailwind CSS v4 client for VibeSort. It uses a warm, editorial, photography-led design: terracotta and parchment tones, sharp corners, Cormorant Garamond display type, Manrope body type, and a single responsive layout shared by every route.

The frontend talks to the Flask API under `/api`. In development Vite proxies `/api` to `http://127.0.0.1:5000` by default. For Render Static Site deployment, set `VITE_API_BASE_URL=https://vibesort-api.onrender.com/api` at build time; see [`.env.example`](.env.example).

## Run locally

```powershell
cd frontend
npm install
npm run dev        # http://localhost:5173
npm run build      # TypeScript project build + production Vite bundle
npm run preview    # preview the production build
npm run lint       # oxlint
```

- Start the backend first (`uv run flask --app app run --port 5000` from `backend/`); see the root [README](../README.md) and [backend/README.md](../backend/README.md).
- `VITE_API_PROXY_TARGET` overrides the Vite dev proxy target (default `http://127.0.0.1:5000`).
- No frontend API key or secret is needed. The demo session is a cookie managed by the backend, so API requests use `credentials: 'include'`.
- Local default: `VITE_API_BASE_URL=/api`. Production (Render): set `VITE_API_BASE_URL=https://vibesort-api.onrender.com/api` in the Static Site environment. Build command: `npm ci && npm run build`; publish directory: `dist`; add a Render rewrite rule `/*` to `/index.html` (Rewrite) for client-side routes.

## Design system

Tokens live in `src/styles/tokens.css`; Tailwind theme mapping and base rules live in `src/styles/app.css`.

| Role | Token / value |
|---|---|
| Canvas / page | `--canvas: #F3EEE6` (panna) |
| Panel | `--panel: #E9E0D5` |
| Card / paper | `--card: #F9F5EF` |
| Elevated fill | `--elevated: #E2D7CA` |
| Primary accent | `--terra: #9A5B3F` |
| Secondary accent | `--mocha: #7A5C4C` |
| Ink | `--ebano: #2B231F`; body `#463A33`; muted `#6B5F57` |
| Lines | translucent ink (`--line`, `--line-strong`) |
| Display type | Cormorant Garamond Variable |
| Body / UI type | Manrope Variable |
| Shape | zero radius (`--radius-*: 0px`) |
| Elevation | no shadows (`--shadow-*: none`) |
| Content width | `--content-max: 1440px` with an 80px header |

Fonts are loaded locally in `src/main.tsx` from `@fontsource-variable/cormorant-garamond` and `@fontsource-variable/manrope`. Legacy `public/fonts/licenses/` texts remain for earlier font files; active font packages ship their own license files.

Photography assets (WebP) live in `public/images/` and are served from `/images/...`. Source and license notes are recorded in [`public/images/CREDITS.md`](public/images/CREDITS.md). The homepage and community section are the only places with intentional photographic/gradient readability overlays; UI surfaces remain flat and bordered.

Style rules for new UI:

- Prefer warm tokens (`terra`, `mocha`, `ebano`, `panna`, panels, lines) over raw Tailwind palette colors.
- Avoid rounded cards, pill-shaped controls, drop shadows, glow, blur, and decorative gradients.
- Use serif display type for editorial headlines and large numerals, with Manrope for controls, metadata, and body copy.
- Keep interactive targets keyboard-accessible, visibly focused, and labeled.

## Routes

All navigation uses hash routing (`src/hooks/useHashRoute.ts`), with query-string support for state.

| Route | View |
|---|---|
| `#/` | Homepage: photography-led hero, active demo profile or chooser, feature pillars, community panel, demo-profile directory, collaboration call-to-action. Anchors: `#demo-profiles` and `#communities` scroll beneath the sticky header. |
| `#/discover` | Discover: **Recommended Sparks** and **People for my Spark** tabs, community/intent/limit filters, match cards, factual explanations, cached/fallback LLM states. Deep link: `#/discover?spark=<spark_id>`. |
| `#/my-sparks` | Signed-out prompt or the signed-in profile's Sparks with status filters (All, Draft, Published, Closed), Spark cards, create/edit, publish, close, and link to find people. |
| `#/connections` | Connections hub: summary cards (total connections, active in 30 days, collaborators, unread messages), **All connections / Active / Collaborators / Similar people** tabs, search, open conversation, open workspace, or start a direct conversation. |
| `#/messages` and `#/messages/<conversation_id>` | Signed-out prompt or split inbox: conversation list with unread badges and read receipts, thread history, composer, and create-workspace action. Also accepts `#/messages?conv=<id>`. |
| `#/workspaces` and `#/workspaces/<workspace_id>` | Signed-out/empty prompts, workspace dashboard, and membership-guarded workspace detail with header, status controls, and the Workspace Intelligence panel. Detail tabs: `overview`, `tasks`, `notes`, `resources`, `activity` via `?tab=`. Also accepts `#/workspaces?ws=<id>`. |
| `#/profile` | Signed-in profile summary and editor, demo-profile switcher, contact/skills/interests, and Spark/AI visibility settings. |

Unknown routes fall back to the overview. Query-route compatibility keeps old `?conv=` and `?ws=` links working alongside path links.

## Main views and behaviors

### Overview

- Signed-out: hero with local photography, demo-profile chooser, community cards, feature summary, and links to public discovery.
- Signed-in: identity-aware hero with active profile summary, quick links to Discover, My Sparks, Messages, Workspaces, and Profile, plus the shared community and demo-profile sections.
- The header is transparent over the home hero at the top of the page and becomes solid after scrolling. On smaller screens it collapses into a menu with Escape-to-close and body scroll lock.

### Discover (`src/features/discover/`)

- **Recommended Sparks** calls the signed-in profile's Spark recommendation endpoint with optional `community`, `intent`, and `limit` filters. **People for my Spark** calls the owner-only Spark → people endpoint for the selected published Spark.
- `MatchCard` shows relative compatibility (never a probability), expandable score breakdown (`S`/`C`/`I`/`D`/`F` with value, evidence, and notes), factual reasons, retrieval sources, warnings, and LLM status/adjustment.
- Cold-start profiles receive unscored matches and a profile-completion prompt. Invalid/unauthorized Spark deep links render honest permission or unavailable states.
- Match cards can open the owner Spark, start/reuse a conversation, or in People mode link toward messaging. Message-start errors render inline through `AlertBanner` with a loading/disabled button state.

### Connections (`src/features/connections/ConnectionsView.tsx`)

- Aggregates existing direct conversations and matching: no fabricated connections.
- Summary cards show total connections, active conversations in the last 30 days, collaborators, and unread messages.
- Tabs filter existing conversations (`All connections`, `Active`, `Collaborators`) or load `Similar people`; text search applies to both conversation and Similar People queries.
- Each conversation row can open the thread or its linked workspace; people results can start/reuse a conversation. Errors and empty states are bordered and inline, with retry affordances where applicable.
- Formal connection requests and notifications are intentionally not implemented; the backend `connections` table remains reserved.

### Messages (`src/features/messaging/MessagesView.tsx`)

- Split inbox on wide screens; stacked conversation/thread presentation on mobile.
- Conversation list refreshes every 5 seconds and the active thread every 3 seconds while authenticated (not real-time push).
- Supports sending, read receipts, unread counts, loading older messages, and creating a workspace from an existing conversation.
- The route works with both path IDs and legacy query links; missing/inaccessible conversations show an explanatory state instead of an empty thread.
- `src/lib/messaging.ts` contains formatting helpers and a retained fallback alert only for consumers that do not pass `onError`; active UI components provide inline error handling.

### My Sparks (`src/features/sparks/`)

- Signed-out gate, loading/error/empty states, and filter pills with counts.
- `SparkCard` shows status, summary, community/intent, skills, large serif title, and actions: edit, publish, close, and find people. Deletion and reopening closed Sparks are intentionally unsupported.
- `SparkEditor` validates title, summary, offers/needs, and status rules against the API. Publishing requires a complete profile; closed Sparks are read-only history and cannot be reopened.

### Workspaces (`src/features/workspaces/`)

- `WorkspaceDashboard` provides the editorial header, bordered stat strip (total, active, completed), one-column empty states, and two-column workspace cards linking to detail.
- `WorkspaceDetail` loads a membership-guarded workspace and exposes tabs:
  - **Overview**: objective, workspace metadata, owner/member roles, counts, and the Workspace Intelligence panel (plus recent activity).
  - **Tasks**: create/edit/delete tasks, assign workspace members, and cycle `todo` / `in_progress` / `done`; blocked while completed.
  - **Notes**: create/edit/delete plain-text notes; blocked while completed.
  - **Resources**: add http/https links and remove them; blocked while completed.
  - **Activity**: reverse-chronological audit trail with cursor pagination.
- Owners can edit details and complete/reopen; members can edit while active and see read-only gating when completed. Non-members see `Workspace unavailable`; signed-out visitors see the sign-in prompt.
- Invitees/members come only from existing conversation participants. There are no workspace invites, uploads, or rich-text fields.
- `WorkspaceAiPanel` calls the workspace AI endpoints for five advisory modes: Overview, Task ideas, Progress check, Assignment, and Ask. Results are displayed as grounded, read-only guidance with source/freshness badges and loading/fallback states; they never save tasks, notes, or other workspace data automatically.

### Profile (`src/features/profiles/`)

- `ProfileSummary` renders the signed-in identity, headline, bio, communities, offers, seeking, and links with complete/incomplete profile cues.
- `ProfileEditor` handles validation, skills/tags, and the discoverable setting; `lib/validation.ts` mirrors API constraints as a first line of defense.
- `DemoProfileSelector` lets the user switch seeded demo identities or clear the local session; ownership is always enforced server-side from the session cookie.

## Shared components and libraries

- `src/components/AppShell.tsx`: transparent-to-solid header, primary nav, mobile menu, identity/demo-profile control, footer.
- `src/components/Modal.tsx`: portal dialog with focus trap, Escape close, body scroll lock, backdrop handling, and focus restoration.
- `src/components/AlertBanner.tsx`: inline bordered status/error banner used in place of browser alerts for active flows.
- `src/components/FieldError.tsx`, `TagListInput.tsx`, `CheckboxPills.tsx`, `SkillChip.tsx`: accessible form helpers; `Button.tsx` / `src/lib/buttonStyles.ts` share a flat, sharp-corner action style.
- `src/lib/buttonStyles.ts`, `formStyles.ts`: shared Tailwind class recipes for the editorial system.
- `src/lib/messaging.ts`, `profile.ts`, `spark.ts`, `validation.ts`, `workspaces.ts`: formatting, validation, status metadata, and typed API helper logic.
- `src/api.ts`: fetch wrapper (`ApiError` with status, code, message, details/field errors), credentials included, and typed calls for every endpoint.
- `src/types.ts`: API request/response and domain types.

## Accessibility and interaction

- Skip link to `#main-content`, semantic landmarks, one `h1` per view, and visible focus outlines.
- Mobile menu traps Escape, locks background scroll while open, exposes an expanded state, and returns focus to its trigger.
- Modals trap Tab focus, close on Escape/backdrop as appropriate, and restore focus to the trigger.
- Icon-only controls have accessible names; tabs use `role="tablist"` / `role="tab"` and `aria-selected`; status chips pair icons/color with text; errors use `role="alert"` / field associations.
- Form fields use labels, `aria-invalid`, and `aria-describedby`; `FieldError` is rendered only for active validation errors.
- `prefers-reduced-motion` removes smooth scrolling and animations.
- Responsive QA is verified at 1440 px, 768 px, and 390 px; at 390 px there is no horizontal overflow, and images/buttons/links/controls are labeled.

## Verification

```powershell
cd frontend
npm run lint
npm run build
```

Latest local results:

- `npm run build`: passes (TypeScript + Vite).
- `npm run lint`: 0 errors; 7 advisory React hook warnings in `AppShell.tsx`, `App.tsx`, `ConnectionsView.tsx`, and `MessagesView.tsx`.
- Browser QA (headless Chrome via CDP against the local backend): all routes reviewed at 1440/768/390 px; nine-route 390 px audit reported 0 overflow, one `h1` per view, and no missing image alt text or unlabeled controls. Functional checks covered Connections links, query-route fallbacks, workspace tabs, create-workspace modal/Escape, Discover tabs and deep links, mobile menu, header-offset anchors, and the Workspace Intelligence overview panel.
- Backend contract checks live in `backend/`; run `uv run pytest -q` there (85 passing at last check).

## Scope boundaries

The frontend presents unfinished areas honestly and does not fake them:

- No real authentication/signup; demo identities are selected through the backend session.
- No formal connection requests, notifications, or workspace invites; Connections is an aggregate of real conversations plus Similar People results.
- No Spark → Spark matching UI, Spark deletion, or reopening closed Sparks.
- No file uploads, rich text, or workspace real-time push; resources are validated links, notes are plain text, and messages/workspaces refresh by request or polling.
- Gemma-backed Discover/Workspace Intelligence output depends on provider availability. Cached grounded results, deterministic fallbacks, and `provider_unavailable` states are surfaced instead of hidden.

## File map

```text
frontend/
├── index.html
├── vite.config.ts                 # React + Tailwind v4 plugins, /api proxy
├── package.json
├── public/
│   ├── fonts/licenses/            # Legacy font license texts
│   └── images/                    # Local WebP photography + CREDITS.md
└── src/
    ├── main.tsx                   # Fontsource imports + React root
    ├── App.tsx                    # Session/route orchestration and cross-view refresh
    ├── api.ts                     # Fetch wrapper + typed endpoint calls
    ├── types.ts
    ├── hooks/useHashRoute.ts
    ├── styles/tokens.css          # Warm editorial tokens
    ├── styles/app.css             # Tailwind, base styles, reduced motion
    ├── components/                # Shell, modal, alert, buttons, forms, avatars, chips
    ├── features/
    │   ├── overview/
    │   ├── discover/
    │   ├── connections/
    │   ├── messaging/
    │   ├── sparks/
    │   ├── workspaces/            # Dashboard, detail, tabs, forms, activity, WorkspaceAiPanel
    │   └── profiles/
    └── lib/                       # Styles, validation, formatting, domain helpers
```
