# VibeSort Frontend

Responsive React + TypeScript workspace for the VibeSort **Day 5 milestone**. The UI is a dark, local-first collaboration shell with a working demo-profile selector, persistent demo session, editable SQLite-backed profile, complete My Sparks lifecycle, AI-powered Discover workspace, direct 1-on-1 Messages, seeded data summary, and private Collaboration Workspaces with members, tasks, notes, resources, activity history, and an honest placeholder for Connections.

## Requirements

- Node.js 24+ (tested with 24.14.0) and npm 11+ (tested with 11.9.0)
- Running VibeSort backend on `http://127.0.0.1:5000` with seeded data, a prepared model, and backfilled embeddings:

```powershell
cd backend
uv run flask --app app setup-demo
uv run flask --app app prepare-model
uv run flask --app app backfill-embeddings
uv run flask --app app run --debug --port 5000
```

## Quick start

```powershell
cd frontend
npm install
npm run dev
```

Open <http://127.0.0.1:5173>. During development, Vite proxies `/api` to the backend so the HttpOnly demo-session cookie stays same-origin.

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Start Vite dev server with `/api` proxy |
| `npm run build` | Type-check with `tsc -b` and build production assets into `dist/` |
| `npm run lint` | Run oxlint over the frontend |
| `npm run preview` | Preview the production build locally |

## Environment

Copy `.env.example` to `.env` only if you need overrides:

| Variable | Default | Purpose |
|---|---|---|
| `VITE_API_PROXY_TARGET` | `http://127.0.0.1:5000` | Dev-server proxy target for `/api` |
| `VITE_API_BASE_URL` | `/api` | Base URL used by browser API calls; keep relative for same-origin cookies |

## Views and honest states

Views use hash routing so the prototype works with static hosting and simple local serving:

| Route | State |
|---|---|
| `#/` | Overview, hero, seeded stats, demo identity selection/switcher, how-it-works, module status cards (Profile, My Sparks, Discover, Messages, and Workspaces show Ready; Connections shows Planned) |
| `#/discover` | Discover workspace: **For you** (User → Sparks) and **Spark → People** tabs, filters, match cards, component evidence, reasons, LLM status, loading/error/empty/cold-start states, and signed-out prompts |
| `#/discover?spark=<spark_id>` | Deep link that opens the **Spark → People** tab for one of the signed-in profile's published Sparks |
| `#/my-sparks` | My Sparks workspace: All/Drafts/Published/Closed filters with counts, create/edit drafts, publish, edit published Sparks, close with confirmation, closed history, and loading/error/empty states |
| `#/messages` | Messages inbox: conversation list with previews/unread badges, new-conversation picker, empty state, and signed-out prompt |
| `#/messages/<conversation_id>` | Active 1-on-1 chat thread with message history, composer, unread/read state, polling, and workspace Create/Open action with a linked-workspace chip |
| `#/workspaces` | Workspace dashboard: cards/list of the signed-in profile's workspaces with status, progress, members, and a **New workspace** dialog sourced from existing conversations |
| `#/workspaces/<workspace_id>` | Membership-guarded workspace detail with Overview/Members, Tasks, Notes, Resources, and Activity; optional `?tab=tasks\|notes\|resources\|activity`; members can edit details, owners control completion/reopen, and non-members see an honest unavailable state |
| `#/connections` | Intentional placeholder — formal connection requests and notifications are not built (use Messages and Workspaces) |
| `#/profile` | Editable profile from SQLite plus profile view; prompts for a demo profile when signed out |

The selector calls `POST /api/session` with a seeded `profile_id`. The backend sets a signed, HttpOnly, `SameSite=Lax` cookie named `vibesort_session`; on reload, the app calls `GET /api/session` and restores the profile from SQLite. Overview copy and data refresh immediately when the profile or My Sparks change.

### Discover workspace

- **For you (User → Sparks):** calls `GET /api/me/recommendations/sparks` with optional **Community** and **Intent** filters and a limit selector (5/10/20; default 10). Each `MatchCard` shows rank, ranking-mode badge (`Hybrid ranking`, `Structured fallback`, or `Cold-start discovery`), and **Compatibility: N/100** — always framed as a compatibility score, never a probability.
- **Component breakdown:** S semantic similarity, C complementary skills, I collaboration intent, D community & domain, and F freshness each render a labelled meter, numeric value out of 100 or **Unavailable**, and factual evidence/note. Unavailable evidence is never presented as a measured zero.
- **Reasons and sources:** up to three deterministic factual reasons plus retrieval source labels (`Semantic retrieval`, `Skill/structured retrieval`, or both) appear on each card.
- **LLM honesty:** when Gemma reranking is unavailable (for example no API key), the page reports the raw provider status and warning, and cards remain fully usable with deterministic scores. When a grounded assessment exists, the card shows the compatibility level, base score and bounded adjustment, alignment summary, shared/complementary skills, intent/community/potential collaboration, risks, missing information, and cited evidence. Cards outside the reranked top-K show `not_evaluated`.
- **Spark → People:** loads the signed-in profile's own Sparks, keeps published ones, and calls `GET /api/sparks/{id}/matches/people` for the selected Spark. Drafts/closed Sparks are not offered; no published Sparks shows a clear empty state with a link to My Sparks; non-owned Spark deep links surface the backend's `403 spark_not_owned` permission error, while unavailable own Sparks surface `404 spark_not_available`.
- **Deep links:** published Spark cards in My Sparks expose **Find people**, linking to `#/discover?spark=<spark_id>`. `useHashRoute` accepts query strings, and Discover reacts to hash changes by switching to the People tab and selecting that Spark.
- **Cold start:** unscored recent Sparks are labelled **Unscored** with a prompt to complete the profile, without fabricating affinity scores.
- **Responsive behavior:** tabs stack full-width on small screens; filters and limits use wrapping/min-width-safe layouts; no horizontal overflow or clipped controls at 375px, 768px, or 1440px.

### Profile editing

- Editable fields: display name, bio, goals, offered skills, seeking skills, interests, collaboration intents, communities, and discoverability.
- Client validation mirrors backend limits and focuses the first invalid field; the backend remains the source of truth. Tag actions support Enter, comma, Add, and blur, trim/collapse whitespace, deduplicate case-insensitively, and enforce 20 items / 60 characters per item.
- Dirty state enables **Reset changes** and **Save changes**; the status pill shows **Unsaved changes**, **Saving…**, or **Saved**.
- Saving writes to SQLite, updates the shared profile state from the API response, remounts tag inputs cleanly, and scrolls the success notice into view. Reloading the page restores the saved profile from SQLite.

### Spark lifecycle in My Sparks

- **New Spark** opens an inline editor with the title focused and intent/community defaulted from the profile. New Sparks always save as private drafts; drafts require a title, description, and valid intent/community, while skill and topic lists may be empty. The readiness notice explains exactly what is still needed to publish later.
- Drafts show **Edit**, **Publish**, and **Close**. Published Sparks show **Edit**, **Close**, and **Find people**. Edits to a published Spark must remain publish-ready. Cancel discards local edits without saving.
- **Close** asks for confirmation inline (**Keep it open** or **Close Spark**). Closed Sparks stay under a **History** label with no mutation actions and cannot be edited, reopened, published again, or deleted. Published timestamps are preserved by the API.
- Filters update counts and show honest empty states (for example, “No closed Sparks right now.” with **Show all Sparks**). Server and client errors render in dismissible alert banners, and focus returns to the updated Spark card after lifecycle actions.

### Direct messaging

- **Inbox:** lists conversations for the signed-in profile with the other participant's avatar, latest-message preview/time, unread badge, and linked workspace indicator. Empty and signed-out states are explicit.
- **New conversation:** pick another seeded profile (not yourself); the backend reuses an existing direct conversation if one already exists.
- **Thread:** messages are plain text, newest at the bottom, grouped with sender names and timestamps; the composer trims, rejects empty input, shows a character counter, and keeps the newest message visible. Opening/reading marks incoming messages read; polling refreshes new messages and unread counts while preserving the active draft.
- **Workspace actions:** a conversation without a workspace offers **Create workspace** in a dialog (name, description, objective) and the API rejects duplicates as a safety net; once linked, the header shows a **Workspace** chip and **Open workspace** navigates to the workspace. The shared Modal handles Escape/backdrop close and keeps actions in view on short mobile viewports.

### Collaboration workspaces

- **Dashboard:** cards show workspace name, status (`Active` / `Completed`), description/objective preview, task progress, member avatars, and last-updated time. **New workspace** is enabled only when the signed-in profile has at least one conversation and explains the dependency otherwise.
- **Overview tab:** metadata with inline **Edit details** for all members while active, completed read-only notice, **Members** list with roles/goals, and a task progress summary. **Complete workspace** / **Reopen workspace** are owner-only, behind a confirmation dialog; members see an honest owner-only note.
- **Tasks tab:** create/edit/delete in dialogs with title, description, priority (`Low`/`Medium`/`High`), status (`To do`/`In progress`/`Done`), and assignee (workspace member or Unassigned). Inline status changes also work from the task list. Moving to Done records completion; leaving Done clears it. Completed workspaces hide all mutation controls and show a read-only notice.
- **Notes tab:** newest-updated first, plain-text notes up to 5000 characters with create/edit/delete; deleting asks for confirmation. Notes are ordered by `updated_at DESC`, so a newly added note appears first.
- **Resources tab:** link-only resources with title, validated `http`/`https` URL, optional description, hostname display, safe external link attributes (`target="_blank"`, `rel="noopener noreferrer"`), and delete confirmation. There is no upload UI.
- **Activity tab:** newest-first timeline with actor, action text, relative/exact time, and **Load more** using the backend cursor (`has_more`/`next_cursor`). The end of history is stated explicitly.
- **Access states:** signed-out visitors get a sign-in prompt; non-members who navigate directly to a workspace ID see **Workspace unavailable** / “You do not belong to this workspace.” with navigation back; unknown IDs show the backend's not-found state. All workspace data is revalidated against the session on every request.
- **Responsive behavior:** tab strip scrolls horizontally on narrow screens; toolbars wrap and dialog footers stay within the viewport; no horizontal overflow at 375px, 390px, 768px, or 1440px, including with long goals and member labels.

## Design system

The interface follows the approved dark enterprise direction rather than an off-the-shelf dashboard template:

- **Surfaces:** `#060B1A` canvas, `#0B1330` panels, `#111B3F` cards, `#1A2554` elevated elements
- **Brand/actions:** indigo `#5B6CFF`, button fill `#4252E6` (white text contrast 5.86:1), cyan accent `#22D3EE`
- **Text:** white headings, `#C8D0E8` body, `#8A94B8` muted metadata
- **Type:** Plus Jakarta Sans Variable for display/headings, Inter Variable for body; bundled locally through `@fontsource-variable` packages with `font-display: swap`
- **Shape:** rounded panels, skill chips as compact outlined labels, hairlines, subtle backdrop glows, and a faint grid at the top
- **Navigation:** sticky blurred header with seven sections (Overview, Discover, My Sparks, Messages, Workspaces, Connections, Profile); mobile uses a horizontally scrollable navigation row that automatically brings the active section into view; desktop navigation uses the `xl` breakpoint
- **State language:** warm orange chips mean “Needed”; indigo chips mean “Offered”; module status badges say **Ready** or **Planned**; Spark badges show **Draft / Published / Closed** with **Private / Live / History** labels; discovery badges distinguish hybrid, structured fallback, cold start, and unscored states; workspace badges distinguish **Active** and **Completed**, roles show **Owner** and **Member**, task priorities/statuses use labelled chips, and irreversible actions (close Spark, complete workspace, delete task/note/resource) use distinct danger buttons with confirmation
- **Dialog system:** shared `Modal` and `ConfirmDialog` render through a portal with a fixed overlay, `max-h` panel capped to the dynamic viewport, fixed header/footer, and internally scrolling body so primary actions remain reachable on short mobile screens
- **Forms:** shared field labels, hints, counters, error styles, tag chips, and checkbox pill groups keep profile and Spark editors consistent

Tokens live in `src/styles/tokens.css` and are mapped into Tailwind v4 theme utilities in `src/styles/app.css`.

### Accessibility

- One `h1` per view and semantic landmarks (`header`, `nav`, `main`, `footer`)
- Skip-to-content link; visible cyan focus outlines on all interactive controls
- Primary buttons, nav items, filter buttons, tab buttons, tag actions, and checkboxes have at least a 44px touch target
- Status is communicated with text as well as color; active profile, Spark lifecycle status, privacy, saved state, ranking mode, compatibility level, and evidence availability all use text labels
- `aria-current="page"` on active navigation (auto-scrolled into view on mobile), `aria-expanded`/`aria-controls` on the profile switcher, component meters use `role="meter"` with min/max/now labels, and live regions announce loading/status/error messages
- Form controls are explicitly labelled, invalid fields use `aria-invalid` with described error/hint IDs, and submit errors focus the first invalid field; the profile success notice is scrolled into view
- Tag lists and checkbox groups use fieldset/legend or labelled lists and accessible remove-button names; close confirmation is a labelled group inside the Spark card
- Dialogs use `role="dialog"`, `aria-modal="true"`, labelled titles/descriptions, a focus trap, Escape and backdrop dismissal, scroll locking, focus restore to the trigger, and optional initial focus on the first field; pending submits disable actions and show progress
- Workspace tabs expose `role="tablist"`, `role="tab"`, `aria-selected`, `aria-controls`, and `role="tabpanel"`; task progress uses an accessible labelled meter, member/role/task/note/resource lists are semantically structured, and icon-only controls have `aria-label`s
- `prefers-reduced-motion` disables animations, transitions, and smooth scrolling
- Verified no horizontal overflow at 375px, 390px, 768px, and 1440px widths across Overview, Discover, Profile, My Sparks, Messages, Workspaces, dialogs, and workspace tabs; E2E includes a strict check that no visible text-bearing or interactive element extends outside the viewport

### Fonts and licenses

Fonts are installed as local npm packages and bundled into the build; the browser downloads only the subsets it needs. License texts are committed under `public/fonts/licenses/`:

- `PlusJakartaSans-OFL.txt`
- `Inter-OFL.txt`

## Project structure

```text
frontend/
├── public/
│   ├── favicon.svg
│   └── fonts/licenses/        # Font license texts
├── src/
│   ├── components/
│   │   ├── AlertBanner.tsx    # Success/info/error banners with optional dismiss
│   │   ├── AppShell.tsx       # Header, sticky nav auto-scroll, identity control, footer
│   │   ├── Avatar.tsx         # Deterministic initials avatar by community
│   │   ├── BrandMark.tsx      # Original SVG mark + wordmark
│   │   ├── Button.tsx         # Button component
│   │   ├── CheckboxPills.tsx  # Accessible checkbox pill groups
│   │   ├── FieldError.tsx     # Linked field error text
│   │   ├── Modal.tsx          # Portal Modal + ConfirmDialog with focus trap, Escape, scroll lock
│   │   ├── SkillChip.tsx      # Offer/need/neutral chips
│   │   └── TagListInput.tsx   # Keyboard/paste tag entry with limits and dedupe
│   ├── features/
│   │   ├── discover/
│   │   │   ├── DiscoverView.tsx    # Tabs, filters, deep links, loading/error/empty states
│   │   │   └── MatchCard.tsx       # Compatibility score, component evidence, reasons, LLM assessment
│   │   ├── messaging/
│   │   │   └── MessagesView.tsx    # Inbox, thread, composer, polling, read state, workspace creation/link
│   │   ├── workspaces/
│   │   │   ├── WorkspacesView.tsx      # Hash subroute for dashboard/detail and signed-out states
│   │   │   ├── WorkspaceDashboard.tsx  # Workspace cards/list, create dialog, empty/error states
│   │   │   ├── WorkspaceDetail.tsx     # Detail loading, lifecycle actions, tab routing, activity pagination
│   │   │   ├── WorkspaceTabs.tsx       # Overview/Members, Tasks, Notes, Resources, Activity
│   │   │   ├── WorkspaceForms.tsx      # Workspace/task/note/resource dialogs and validation
│   │   │   └── WorkspaceActivityList.tsx # Activity timeline and load-more cursor
│   │   ├── overview/
│   │   │   ├── Overview.tsx   # Landing + authenticated overview
│   │   │   └── PlaceholderView.tsx
│   │   ├── profiles/
│   │   │   ├── DemoProfileSelector.tsx
│   │   │   ├── ProfileEditor.tsx   # Validated profile form
│   │   │   ├── ProfileSummary.tsx
│   │   │   └── ProfileView.tsx     # Editor + profile summary/read view
│   │   └── sparks/
│   │       ├── MySparksView.tsx    # Filters, lifecycle orchestration, notices
│   │       ├── SparkCard.tsx       # Status, details, actions, close confirmation, Find people
│   │       ├── SparkEditor.tsx     # Create/edit form + readiness guidance
│   │       └── SparkStatusBadge.tsx
│   ├── hooks/useHashRoute.ts       # Hash route + query-string parsing
│   ├── lib/
│   │   ├── buttonStyles.ts
│   │   ├── formStyles.ts
│   │   ├── messaging.ts       # Conversation/message formatting helpers
│   │   ├── profile.ts         # Community/intent labels, initials, relative time
│   │   ├── spark.ts           # Spark status metadata and date formatting
│   │   ├── validation.ts      # Shared profile/Spark validation + limits
│   │   └── workspaces.ts      # Workspace/task/note/resource labels, URL validation, formatting
│   ├── styles/
│   │   ├── tokens.css
│   │   └── app.css            # Tailwind import, @theme mapping, base/effects
│   ├── api.ts                 # Typed fetch client + error normalization
│   ├── App.tsx                # Session/data loading, session actions, routing
│   ├── main.tsx               # Entry point + local font CSS imports
│   └── types.ts               # Shared API/domain types
├── .env.example
├── index.html
├── package.json
├── tsconfig.app.json          # strict TypeScript
├── tsconfig.node.json         # strict TypeScript
└── vite.config.ts             # React + Tailwind plugins, /api proxy
```

## Not built yet

The frontend deliberately does not fake unfinished behavior:

- No Spark → Spark discovery
- No tag suggestions, Spark assistant, moderation workflows, or feedback analytics
- No formal connection requests or notifications (Connections is a placeholder; Messages and Workspaces are fully wired)
- No workspace invites/add-member UI, file uploads, rich-text notes, or real-time push; notes are plain text, resources are validated links, and conversations poll
- No Spark deletion or reopening of closed Sparks (intentional lifecycle rules)
- No claim of live Gemma grounding when no API key is configured; the UI reports provider fallback status honestly

Discover, Messages, Workspaces, Profile, and My Sparks are fully wired to the local Flask/SQLite API. Connections shows what the module will do and links back to the overview.

## Verification

- `npm run build` succeeds (TypeScript project build + Vite production bundle).
- `npm run lint` reports no errors and 3 pre-existing `react(set-state-in-effect)` warnings in `App.tsx` and `MessagesView.tsx`.
- Browser E2E via headless Chrome CDP passed the Day 5 workspace script (16 step groups, including 1440px/768px/390px/375px layouts, strict no-overflow assertions, and zero console errors/exceptions) against an isolated E2E SQLite database, so the live DB stays clean.
