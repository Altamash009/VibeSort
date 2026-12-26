# VibeSort — Final Project Architecture

**Project:** Six-day, student-led, local-first hackathon prototype.  
**Status:** Architecture agreed in principle, including the final four corrections. Application implementation awaits explicit approval.  
**Design reference:** [Design.md](./Design.md).  
**Primary objective:** A working Spark discovery system that retrieves semantically relevant candidates, ranks complementary matches, and explains its recommendations.

This document is the consolidated implementation baseline. Package installation, model preparation, database initialization, and application development are planned activities, not activities performed by creating this document.

## Contents

1. Product and scope
2. System architecture
3. SQLite schema and integrity
4. Embedding architecture and model preparation
5. Vector retrieval and matching modes
6. Hybrid compatibility ranking
7. AI and service module contracts
8. HTTP API contracts
9. Feedback analytics and evaluation
10. VibeSort design system
11. Project structure and dependencies
12. Six-day implementation sequence
13. Risks, fallback behavior, and acceptance criteria
14. Reference sources and approval boundary

---

## 1. Product and scope

### 1.1 Product definition

VibeSort helps people in four communities discover collaborators:

- Coders.
- Entrepreneurs and startup enthusiasts.
- Gamers.
- Content creators.

A **Spark** represents a person's intention. Examples include finding a React developer, a hackathon teammate, a co-founder, a mentor, or someone to learn machine learning with.

The central product loop is:

**Profile → publish a Spark → discover relevant Sparks or people → understand compatibility → connect through a specific Spark → discuss that Spark.**

### 1.2 Implementation priorities

1. User profiles and local demo identity selection.
2. Spark creation, publishing, discovery, and lifecycle.
3. Complementary skill matching.
4. Semantic recommendations.
5. Spark-specific connection requests and acceptance.
6. Context-aware messaging.
7. Feedback collection and recommendation evaluation.

### 1.3 Scope and constraints

- React, Vite, TypeScript, and Tailwind CSS.
- One Flask backend using Python 3.13.
- SQLite persistence through Python's standard library.
- Local, CPU-based sentence embeddings through FastEmbed.
- NumPy cosine similarity and exact vector retrieval.
- Synthetic, English-first profiles and Sparks initially.
- Matching and explanations operate without an LLM.
- Optional writing assistance may use an explicitly free LLM endpoint.
- No automatic paid provider fallback.
- No Firebase, paid database, paid API, or mandatory cloud infrastructure.
- FAISS or another vector index requires measured evidence of need before adoption.
- SQL stays behind repository functions so future database migration is possible.

### 1.4 Matching modes

| Mode | Query | Candidate corpus | Priority |
|---|---|---|---|
| User → Sparks | Current profile's stored embedding and structured preferences | Published Sparks | Mandatory |
| Spark → people | Source Spark's stored embedding and requirements | Discoverable profiles | Mandatory |
| Spark → Spark | Source Spark's stored embedding and offers/needs | Other published Sparks | Later extension |

Spark-to-Spark explanations will distinguish related goals from genuinely complementary offers and needs.

## 2. System architecture

```text
React + Vite + TypeScript + Tailwind
                   |
          Same-origin /api requests
                   |
          Flask routes + demo sessions
                   |
       +-----------+----------------------------+
       |                                        |
 WRITE PATH                               DISCOVERY PATH
 Validate / moderate                      Load stored query vector
 Confirm structured tags                           |
       |                                    vector_search.py
 Save profile / Spark                    NumPy cosine -> top 50
 Mark changed embedding pending                     |
       |                                  Add skill-based candidates
 embeddings.py                                      |
 Local FastEmbed encoder                    Eligibility checks
       |                                            |
 Persist vector + metadata                    matching.py
       |                                   Hybrid reranking
       v                                            |
     SQLite                                match_explanations.py
       ^                                            |
       |                                     Top 10-20 results
       |                                            |
       +---- feedback.py <- visible cards/actions --+

Connections -> Spark-specific conversations -> SQLite

spark_assistant.py
  Deterministic drafting assistance
  + Optional explicitly free LLM adapter
```

All backend modules belong to one Flask application. They are not separately deployed services.

### 2.1 Frontend boundary

- React state and a small session context manage the prototype UI.
- A typed API helper uses native `fetch`.
- Vite proxies `/api` to Flask during development.
- Feature components cover profiles, Sparks, recommendations, connections, and messages.
- CSS provides interaction feedback and reduced-motion behavior.

### 2.2 Backend boundary

| Layer | Responsibility |
|---|---|
| Routes | Parse HTTP requests, resolve the current identity, return JSON |
| Services | Validate operations, enforce ownership, coordinate matching and collaboration |
| Repository | Execute parameterized SQL, manage persistence and transactions |
| AI modules | Prepare embeddings, retrieve candidates, rank, explain, and assist |

Database-specific behavior stays in `db.py` and `repository.py`. A future database migration can preserve service interfaces and HTTP responses while replacing persistence code and migrating data.

### 2.3 Local demo authentication

- The interface provides a clearly labelled **Choose a demo profile** selector.
- Selecting a seeded profile establishes a Flask signed-cookie session.
- The cookie contains only the information needed to identify the demo profile; profile details come from SQLite.
- Flask resolves ownership from the session rather than trusting a submitted `owner_id` or `actor_id`.
- Use HTTP-only cookies and same-origin requests. This identity mechanism is intended for the synthetic, localhost-first demo.
- Separate browser sessions can represent participants in a connection demonstration.

### 2.4 Connections and context-aware messaging

- A connection belongs to one Spark.
- Participants are the Spark owner and one other profile.
- Either participant may initiate; only the recipient may accept or decline.
- Acceptance enables participant-only messaging.
- Each conversation displays its Spark's title, intention, needed skills, and participants.
- Closing a Spark prevents new recommendations/connections while retaining existing conversation context.
- Ordinary HTTP requests and lightweight polling while a conversation is open are sufficient.
- Context-aware messaging is grounded in persisted Spark data and works without an LLM.

## 3. SQLite schema and integrity

The final prototype uses **seven tables**: four application tables, two embedding tables, and one event table.

### 3.1 Storage conventions

- Entity IDs are `TEXT`, except the internal embedding-row ID, which is an `INTEGER PRIMARY KEY`.
- Timestamps are server-generated UTC epoch milliseconds stored as `INTEGER`.
- Fields marked JSON are validated JSON stored as `TEXT`.
- Boolean fields are integers constrained to `0` or `1`.
- Foreign-key enforcement is enabled on every connection.
- Use parameterized queries and short transactions.
- Model inference runs outside SQLite write transactions.
- Application lifecycle operations preserve history through closing/soft deletion.
- Plain SQL schema changes remain version-controlled alongside the application.

### 3.2 `profiles`

| Column | Type / purpose |
|---|---|
| `id` | TEXT primary key |
| `display_name` | TEXT |
| `bio` | TEXT |
| `offered_skills` | JSON array of confirmed canonical skill tags |
| `seeking_skills` | JSON array of skills the user wants help with |
| `interests` | JSON array of canonical topics |
| `goals` | TEXT |
| `intents` | JSON array of collaboration intents |
| `communities` | JSON array of community identifiers |
| `discoverable` | BOOLEAN |
| `moderation_state` | Allowed/blocked publication state |
| `created_at` | INTEGER timestamp |
| `updated_at` | INTEGER timestamp |
| `last_active_at` | Nullable INTEGER timestamp for meaningful application activity |

### 3.3 `sparks`

| Column | Type / purpose |
|---|---|
| `id` | TEXT primary key |
| `owner_id` | Foreign key to `profiles.id` |
| `title` | TEXT |
| `description` | TEXT |
| `needed_skills` | JSON array of confirmed requirements |
| `offered_skills` | JSON array of confirmed offers for this Spark |
| `topics` | JSON array of canonical domain tags |
| `intent` | Collaboration intent identifier |
| `community` | Community identifier |
| `status` | `draft`, `published`, `closed`, or `deleted` |
| `moderation_state` | Allowed/blocked publication state |
| `created_at` | INTEGER timestamp |
| `updated_at` | INTEGER timestamp |
| `published_at` | Nullable INTEGER timestamp; normal edits do not reset it |

### 3.4 `connections`

| Column | Type / purpose |
|---|---|
| `id` | TEXT primary key |
| `spark_id` | Foreign key to `sparks.id` |
| `participant_id` | Foreign key to the non-owner profile |
| `initiated_by_id` | Foreign key to the initiating profile |
| `status` | `pending`, `accepted`, `declined`, or `cancelled` |
| `created_at` | INTEGER timestamp |
| `updated_at` | INTEGER timestamp |

Constraint: `UNIQUE(spark_id, participant_id)`.

Services enforce that the participant differs from the Spark owner, the initiator is one of those two profiles, and transitions are performed by an authorized participant. Spark ownership is stable for the prototype.

### 3.5 `messages`

| Column | Type / purpose |
|---|---|
| `id` | TEXT primary key |
| `connection_id` | Foreign key to `connections.id` |
| `sender_id` | Foreign key to `profiles.id` |
| `body` | TEXT |
| `created_at` | INTEGER timestamp |

Services allow access only to the accepted connection's participants.

### 3.6 `embedding_versions`

| Column | Type / purpose |
|---|---|
| `id` | TEXT primary key identifying the complete embedding pipeline |
| `model_id` | Exact FastEmbed model identifier |
| `artifact_source` | Resolved model artifact source |
| `artifact_revision` | Resolved source revision when available |
| `artifact_fingerprint` | Fingerprint of model/tokenizer artifacts |
| `fastembed_version` | Installed package version |
| `onnxruntime_version` | Installed inference-runtime version |
| `dimensions` | INTEGER; initially 384 |
| `dtype` | Initially little-endian float32 |
| `normalization` | Initially L2 |
| `input_recipe_version` | Version of input construction/preprocessing |
| `state` | `building`, `active`, or `retired` |
| `corpus_revision` | INTEGER incremented when indexed embedding state changes |
| `created_at` | INTEGER timestamp |

Artifact metadata is finalized during preparation. A fully prepared and backfilled version can become active. Only one version is active at a time; versions are not silently mutated after use.

### 3.7 `embeddings`

| Column | Type / purpose |
|---|---|
| `id` | INTEGER primary key |
| `profile_id` | Nullable foreign key to `profiles.id` |
| `spark_id` | Nullable foreign key to `sparks.id` |
| `version_id` | Foreign key to `embedding_versions.id` |
| `text_hash` | Hash of canonical embedding input |
| `vector` | Nullable BLOB containing the normalized vector |
| `status` | `pending`, `ready`, or `failed` |
| `updated_at` | INTEGER timestamp |
| `last_error_code` | Nullable sanitized failure code |

**Exactly one entity must be referenced:**

```sql
CHECK (
    (profile_id IS NOT NULL AND spark_id IS NULL)
    OR
    (profile_id IS NULL AND spark_id IS NOT NULL)
)
```

**Use two separate SQLite partial unique indexes:**

```sql
CREATE UNIQUE INDEX uq_embeddings_profile_version
ON embeddings (profile_id, version_id)
WHERE profile_id IS NOT NULL;

CREATE UNIQUE INDEX uq_embeddings_spark_version
ON embeddings (spark_id, version_id)
WHERE spark_id IS NOT NULL;
```

Ready rows require a non-null vector. The embedding service validates byte length, dimensions, finite values, and normalization against the referenced version. A missing row also counts as work requiring generation.

### 3.8 `feedback_events`

| Column | Type / purpose |
|---|---|
| `id` | TEXT primary key |
| `dedupe_key` | Unique event idempotency key |
| `actor_id` | Foreign key to `profiles.id` |
| `event_type` | Event identifier |
| `target_profile_id` | Nullable foreign key to `profiles.id` |
| `target_spark_id` | Nullable foreign key to `sparks.id` |
| `connection_id` | Nullable foreign key to `connections.id` |
| `request_id` | Nullable recommendation-request identifier |
| `rank` | Nullable INTEGER result position |
| `embedding_version_id` | Nullable foreign key to `embedding_versions.id` |
| `ranking_version` | Nullable ranking configuration version |
| `context` | JSON containing query context, score components, and retrieval sources |
| `created_at` | INTEGER server timestamp |

Client interaction events refer to a specific target. The internal `recommendations_served` event can instead contain a complete result snapshot in `context`.

### 3.9 Other indexes

- Sparks by status/publication time and owner.
- Messages by connection/time.
- Embeddings by version/status, in addition to the two partial unique indexes.
- Feedback by request ID, actor/time, and Spark/event type.
- A partial unique index on `embedding_versions.state` where `state = 'active'` enforces a single active version.

## 4. Embedding architecture and model preparation

### 4.1 Model selection and verification status

| Item | Specification |
|---|---|
| Python | 3.13; installed interpreter observed as 3.13.7 |
| Proposed FastEmbed pin | `0.10.0` |
| Exact model identifier | `sentence-transformers/all-MiniLM-L6-v2` |
| Published ONNX artifact source | `Qdrant/all-MiniLM-L6-v2-onnx` |
| Vector dimensions | 384 |
| Input limit | 256 wordpieces |
| Pooling | Mean pooling |
| Normalization | L2 |
| Language | English-first |
| License | Apache-2.0 |
| Published model size | Approximately 90 MB, plus tokenizer/cache overhead |
| Execution | CPU; initially 2-4 ONNX threads and batches of 16 |
| Planning memory budget | Approximately 0.3-1 GiB for the encoder/backend process; benchmark locally |

The published FastEmbed 0.10.0 source registry was inspected and contains this exact identifier, dimension, artifact source, and token limit. Its package metadata supports Python 3.13.

At the last local assessment, **FastEmbed and ONNX Runtime were not installed** in either available Python interpreter. Published support does not substitute for installed-version verification. Initialization must inspect the actual installed version and `TextEmbedding.list_supported_models()` before preparing the model.

The model's size is an artifact-size estimate, not a measured process-memory figure. Local latency and memory requirements remain to be measured.

### 4.2 Dedicated preparation command

The planned command, run from `backend/`, is:

```text
uv run flask --app app prepare-model
```

The command will:

1. Verify Python 3.13 and inspect the installed FastEmbed and ONNX Runtime versions.
2. Look up `sentence-transformers/all-MiniLM-L6-v2` in the installed FastEmbed registry and confirm 384 dimensions.
3. Show the resolved model identity, destination cache directory, and preparation stages.
4. Download required artifacts with visible progress, including per-file/byte progress where available.
5. Record the resolved artifact revision/fingerprint and package metadata.
6. Load the model using the CPU backend.
7. Run a small local readiness check for output shape, finite values, nonzero norm, and normalization.
8. Verify subsequent loading from the prepared local cache.
9. Report a clear ready/failed state with actionable failure information and an appropriate exit status.

An already valid cache is reused. A partial or failed preparation is not reported as ready.

**Encoder readiness and corpus readiness are distinct:** preparing the model does not certify that all profile/Spark embeddings exist or activate an incompatible corpus. Backfill and version activation follow the lifecycle below.

### 4.3 Download policy

- The dedicated preparation operation is the explicit model-download entry point.
- Runtime loading uses `local_files_only=True` and the persistent cache.
- Recommendation requests never download model files or invoke the encoder.
- A missing local model produces a known unavailable state and the agreed fallback.
- Valid stored vectors remain searchable even if the encoder or model cache is unavailable.

### 4.4 Canonical input construction

Use one vector per profile and one per Spark initially.

| Entity | Input field priority |
|---|---|
| Profile | Offered skills; seeking skills; goals; collaboration intents; interests; communities; short bio |
| Spark | Needed skills; offered skills; collaboration intent; title; description; topics; community |

Construction rules:

- Normalize Unicode and whitespace.
- Canonicalize skill/topic aliases and sort set-like fields.
- Use stable labels and ordering defined by `input_recipe_version`.
- Put important structured fields before long prose and respect the model's 256-wordpiece limit.
- Exclude display names, IDs, timestamps, contact information, private messages, and feedback history.
- Use the same pinned encoder and recipe version across the compared corpora.
- This MiniLM model does not require query/document instruction prefixes.
- Do not encode an empty template containing only labels as meaningful user intent.

`text_hash` is SHA-256 of the canonical UTF-8 input. The pipeline version also identifies tokenizer artifacts and input/truncation behavior.

### 4.5 Generation and persistence lifecycle

1. On creation or a semantic-content edit, build canonical text and compare its hash with the existing record.
2. Save the entity and mark a changed embedding pending in the same short database transaction when a configured version exists.
3. Commit before invoking model inference.
4. Use the warm local encoder to process the changed entity. Initial generation/backfill processes entities in small batches.
5. Validate and normalize the result.
6. Persist it only if the expected source hash still matches. A later edit must not receive an older in-flight result.
7. Mark the row ready, increment the corpus revision, and invalidate the corresponding matrix cache.

If preparation has not yet established a usable version, entity data is still saved. A later backfill discovers missing embedding rows.

The initial storage format is a contiguous, little-endian float32 BLOB. At 384 dimensions, each vector requires **1,536 bytes** before SQLite overhead.

Changes to names, activity timestamps, feedback, or ranking weights do not require re-embedding. Changes to semantic fields or the input recipe do.

### 4.6 Cache and regeneration

- Persist model artifacts under the backend's ignored runtime directory, such as `backend/instance/models/`.
- Cache profile and Spark matrices by target kind, active embedding version, and corpus revision.
- A matrix consists of normalized vectors plus an entity-ID mapping.
- Feed requests may reload an invalidated matrix from SQLite; this is not model inference.
- Recheck eligibility against current database state before returning results.
- Backfill scans missing, failed, pending, or outdated rows.
- Invalid dimensions, non-finite values, zero norms, and incompatible versions are excluded from semantic retrieval and flagged for regeneration.
- A model/artifact/recipe change creates a new embedding version. Build it separately and switch the active version atomically after validation.
- Never compare vectors from different versions.
- For the hackathon, perform version backfills as explicit local maintenance, with demo writes paused during a version switch.

Ten thousand 384-dimensional float32 vectors require approximately **14.6 MiB** of raw matrix storage, excluding metadata and temporary copies.

## 5. Vector retrieval and matching modes

### 5.1 `vector_search.py`

This module performs exact NumPy cosine retrieval against persisted vectors. It does not create embeddings, call LLMs, or apply the hybrid ranking weights.

With L2-normalized query and candidate vectors, cosine similarity is a matrix-vector dot product. Results preserve raw similarity and entity IDs for the ranking layer.

### 5.2 Candidate pipeline

For each mandatory matching mode:

1. Resolve the actor and stored query entity.
2. Load the query's ready vector for the active version.
3. Apply inexpensive eligibility masks where possible.
4. Retrieve the top **50 semantic candidates**.
5. Add up to **25 strongest structured skill candidates** and deduplicate.
6. Recheck current database eligibility.
7. If filtering leaves too few results, expand semantic retrieval to 100, then 200, bounded by corpus size.
8. Compute hybrid compatibility and explanations.
9. Return **10 results by default, at most 20**.

The additional skill pool gives genuinely complementary candidates a route into reranking even when their wording falls outside the semantic top 50.

Each result records whether its retrieval source was semantic, skills, or both. Insufficient eligible results produce a shorter list, not relaxed eligibility.

### 5.3 Eligibility by mode

**User → Sparks**

- Spark is published and moderation-allowed.
- Spark belongs to someone other than the current profile.
- Owner is discoverable.
- Explicit filters are satisfied.
- By default, exclude Sparks with an existing pending/accepted connection for this user.

**Spark → people**

- The source Spark is published and belongs to the requesting actor.
- Candidate profile is discoverable and moderation-allowed.
- Candidate is not the Spark owner.
- Candidate has no existing pending/accepted connection for this Spark.

**Future Spark → Spark**

- Reuse the published-Spark corpus and appropriate visibility filters.
- Exclude the source Spark and same-owner Sparks.
- Score relatedness and complementary offers/needs separately in the evidence presented to the user.

Community is a soft signal unless the user explicitly selects a community filter.

### 5.4 Empty queries and cold starts

- Personalized requests use stored profile/Spark representations; no new query embedding is generated on each feed request.
- A profile with no meaningful skills, interests, goals, or other useful preference content enters cold-start mode.
- Cold-start discovery returns recent eligible Sparks distributed across the selected communities and prompts profile completion.
- Cold-start lists have no affinity/compatibility score.
- A missing query vector or unavailable semantic corpus uses the request-wide structured fallback defined below.
- An empty eligible corpus returns an empty list and an actionable UI state.

## 6. Hybrid compatibility ranking

### 6.1 Score meaning

```text
R = 0.40S + 0.25C + 0.20I + 0.10D + 0.05F
```

Every component is bounded to 0-100. The initial weights are tunable configuration, not fixed truths.

**The final value is a compatibility score out of 100. It is not a probability, confidence level, or predicted success rate.**

The UI uses wording such as **Compatibility: 83/100** and exposes a concise explanation. It must not present the value as an 83% chance of successful collaboration.

### 6.2 S — Semantic similarity

```text
S = 100 × max(0, min(1, cosine(query, candidate)))
```

Use absolute cosine values rather than rescaling scores against the current result pool. Negative similarity receives zero semantic credit.

### 6.3 C — Complementary skill compatibility

For nonempty needs:

```text
coverage(needs, offers) = 100 × |needs ∩ offers| / |needs|
```

For a profile/Spark pair:

- Primary direction: the Spark's needed skills covered by the profile's offered skills.
- Secondary direction: the profile's seeking-skills covered by the Spark's offered skills.
- Initial directional weights are 80% primary and 20% secondary.
- Omit directions with no declared needs and renormalize the remaining directional weights.
- If neither direction has declared needs, use neutral `C = 50` and mark the evidence unavailable.
- If needs are known but corresponding offers are absent, that direction receives zero compatibility credit.

Canonical aliases count as matches. Skill proficiency and willingness are not invented from unconfirmed text mentions.

For future Spark-to-Spark matching, calculate coverage in both directions with equal weights, omitting empty-needs directions in the same way.

### 6.4 I — Collaboration-intent compatibility

Use a versioned explicit lookup table. When a profile declares several intents, use the best supported pairing.

Initial intent vocabulary includes `team_up`, `cofound`, `learn_together`, `seek_mentor`, `offer_mentorship`, `game_together`, and `create_together`.

| Pairing | Score |
|---|---:|
| Same compatible purpose: team up, cofound, learn together, game together, or create together | 100 |
| Seek mentor ↔ offer mentorship | 100 |
| Team up ↔ cofound | 75 |
| Team up ↔ create together | 75 |
| Team up ↔ learn together | 50 |
| Two mentor seekers or two mentorship offers | 0 |
| Other known pairings | 25 |
| Missing intent information | 50, with unavailable evidence |

These are inspectable starting rules and will be evaluated against labelled scenarios.

### 6.5 D — Community/domain compatibility

```text
D = 0.5 × communityMatch + 0.5 × topicOverlap
```

- `communityMatch`: 100 when there is a shared community, otherwise 0.
- `topicOverlap`: Jaccard similarity between canonical interests/topics, multiplied by 100.
- Missing community or topic information contributes neutral 50 for that subcomponent and carries an availability flag.
- For profile/Spark comparisons, use profile interests and Spark topics; for Spark/Spark comparisons, use both Sparks' topics.
- Cross-community recommendations remain eligible unless an explicit filter excludes them.

### 6.6 F — Freshness

```text
F = 100 × 2 ^ (-ageDays / halfLife)
```

Initial half-lives:

- Candidate Spark: 14 days, using `published_at`.
- Candidate profile: 30 days, using `last_active_at`.

Clamp age to zero for defensive handling of future timestamps. Missing timestamps receive neutral 50. Normal Spark edits do not reset publication time.

Freshness is a recency signal. Views, saves, request counts, and acceptance counts are not popularity boosts. Feedback events do not determine this component.

### 6.7 Missing vectors and structured fallback

- A candidate without a valid vector may enter through structured skill retrieval. It receives zero semantic credit with `available = false`; this is absence of semantic evidence, not a measured similarity of zero.
- If the query vector or semantic corpus is unavailable, use a request-wide structured ranking mode:

```text
R_structured = (0.25C + 0.20I + 0.10D + 0.05F) / 0.60
```

- Structured results are labelled accordingly. Scores from different ranking modes should not be presented as calibrated probabilities or treated as directly equivalent evidence.
- Cold-start discovery remains unscored.

### 6.8 Ranking example

| Candidate | S | C | I | D | F | Compatibility |
|---|---:|---:|---:|---:|---:|---:|
| Offers the requested skills and shares the collaboration intent | 60 | 100 | 100 | 100 | 80 | 83/100 |
| Similar wording but also seeking the missing skills | 95 | 0 | 50 | 100 | 80 | 62/100 |

The example illustrates why semantic similarity alone does not determine the recommendation.

### 6.9 Configuration and ordering

- Keep weights, intent mappings, freshness half-lives, candidate-pool sizes, and their configuration version explicit.
- Validate that weights are nonnegative and sum to one.
- Weight changes are deliberate, versioned changes evaluated against fixtures.
- Changing ranking weights does not trigger re-embedding.
- Stable ties resolve by compatibility score, semantic score when available, then entity ID.
- `matching.py` does not read feedback aggregates to modify weights or introduce popularity ranking.

## 7. AI and service module contracts

These signatures describe responsibilities and data contracts; the application has not yet been implemented.

### 7.1 Shared types

| Type | Contents |
|---|---|
| `EntityRef` | Kind (`profile` or `spark`) and ID |
| `VectorHit` | Entity reference, raw cosine similarity, embedding version |
| `ComponentScore` | Value from 0-100, availability flag, supporting evidence |
| `Recommendation` | Target, compatibility score, components, factual reasons, retrieval sources |
| `RecommendationPage` | Request ID, matching mode, ranking mode, versions, items, warnings |

### 7.2 Modules

| Module | Main contracts | Responsibility |
|---|---|---|
| `embeddings.py` | `build_input(entity) -> text/hash`; `refresh(entity) -> status`; `get_ready(entity, version) -> vector/status`; `backfill(version) -> summary` | Canonical input, local encoding, validation, persistence, and version-aware regeneration |
| `vector_search.py` | `search(query_vector, target_kind, version, pool_size=50, eligible_ids=None) -> VectorHit[]` | Cached normalized matrices and exact NumPy cosine retrieval |
| `matching.py` | `recommend_sparks(actor, filters, limit)`; `recommend_people(actor, spark_id, limit)`; future `related_sparks(...)` | Candidate assembly, eligibility, component scoring, and deterministic reranking |
| `tag_extraction.py` | `extract(text, supplied_fields) -> suggestions + evidence spans` | Deterministic dictionaries/aliases and skill/topic suggestions |
| `match_explanations.py` | `explain(query, candidate, scores, evidence) -> reasons[]` | Up to three truthful, evidence-based reasons without LLM calls |
| `spark_assistant.py` | `suggest(draft, profile, use_llm=False) -> suggestions + missing fields + source` | Template-based writing help and optional explicitly free LLM enhancement |
| `moderation.py` | `check(content, content_type) -> decision + reason_codes` | Field/length checks, narrowly defined disallowed phrases, obvious spam patterns, and actionable warnings |
| `feedback.py` | `record_served(page)`; `record_events(actor, batch)`; `record_connection_transition(...)` | Deduplicated analytics and authoritative connection events |

### 7.3 Deterministic baselines

- Tag extraction uses controlled dictionaries, aliases, and evidence spans.
- Explicit offered/needed fields are authoritative. “I want to learn React” is not evidence that React is offered expertise.
- Moderation rules are narrow and inspectable. They are a prototype baseline, not a claim of comprehensive content understanding.
- Explanations derive from actual evidence: “You offer React, which this Spark needs” or “You both want to learn together.”
- Missing semantic evidence must not produce claims of semantic matching.
- Writing assistance can suggest a structure and identify missing fields without an LLM.
- Assistant output is a draft for user review and never automatically publishes or invents skills.

### 7.4 Optional LLM adapter

- Disabled by default.
- An explicitly free endpoint may be configured later after verifying its availability and terms.
- Application credentials are separate from development-agent credentials and remain server-side.
- No automatic paid-provider fallback.
- Failure falls back to deterministic assistance and does not affect core matching, explanations, connections, or messaging.
- LLM provider SDKs and orchestration frameworks are not required for the core prototype.

## 8. HTTP API contracts

### 8.1 Endpoint surface

| Endpoint | Purpose |
|---|---|
| `GET /api/session` | Inspect current demo identity |
| `POST /api/session` | Select a seeded demo identity |
| `DELETE /api/session` | Clear the session |
| `GET/PATCH /api/me/profile` | Read/update current profile; semantic edits trigger embedding refresh |
| `GET /api/profiles` | Demo profile selection/directory |
| `GET/POST /api/sparks` | Ordinary discovery and publishing |
| `GET/PATCH /api/sparks/{id}` | Detail, edits, and lifecycle changes |
| `GET /api/me/recommendations/sparks?limit=10` | Personalized user-to-Spark recommendations |
| `GET /api/sparks/{id}/matches/people?limit=10` | Owner-only Spark-to-people recommendations |
| `GET /api/sparks/{id}/matches/sparks` | Reserved for the later Spark-to-Spark extension |
| `POST /api/sparks/analyze` | Deterministic tag suggestions and moderation |
| `POST /api/spark-assistant/suggest` | Drafting assistance |
| `POST /api/sparks/{id}/connections` | Spark-specific request/invitation |
| `GET /api/connections` | Current participant's connections |
| `PATCH /api/connections/{id}` | Authorized accept, decline, or cancel transition |
| `GET/POST /api/connections/{id}/messages` | Accepted participants' conversation |
| `POST /api/feedback/events` | Batched client-observed events |
| `GET /api/health` | Database, encoder, active version, and embedding coverage status |

The Spark-to-Spark endpoint is a reserved contract, not a mandatory hackathon feature.

### 8.2 Recommendation response

Each page contains:

- `request_id`.
- `matching_mode`: user-to-Sparks, Spark-to-people, or the later Spark-to-Spark mode.
- `ranking_mode`: `hybrid`, `structured`, or `cold_start`.
- `embedding_version_id`, nullable when no active semantic version is used.
- `ranking_version`.
- `items`, containing public target data, compatibility score, component values/availability, reasons, and retrieval sources.
- Relevant `warnings`.

The numeric recommendation score means compatibility out of 100. Cold-start items have no affinity score. The interface labels structured fallback and unavailable semantic evidence accurately.

### 8.3 Request behavior

- Session identity determines the actor.
- Validate community filters, limits, ownership, and transitions server-side.
- Recommendation limit defaults to 10 and is capped at 20.
- No recommendation request triggers model downloads or embedding generation.
- Model preparation, backfill, seeding, and evaluation are explicit local maintenance operations rather than public administration endpoints.

## 9. Feedback analytics and evaluation

### 9.1 Persisted events

| Event | Trigger |
|---|---|
| `impression` | A card is actually visible, initially defined as at least 50% visible for one second |
| `view` | User explicitly opens Spark details |
| `skip` | User explicitly skips a recommendation |
| `save` | User saves a Spark |
| `connection_requested` | Backend successfully creates a request/invitation |
| `connection_accepted` | Backend successfully transitions a connection to accepted |

Use native `IntersectionObserver` for impressions. Returning an item from the API is not an impression.

### 9.2 Attribution and idempotency

- An internal `recommendations_served` event stores the result snapshot in the same event table.
- It is separate from and never counted as an impression.
- Client events reference the request ID so the backend can attach the original target, position, retrieval sources, score context, and versions.
- Direct detail views can be recorded without a recommendation request ID.
- Deduplicate impressions per request/item and retried submissions by event identity.
- Resolve the actor from the session.
- Connection request/acceptance events are emitted server-side alongside their state transitions; clients cannot assert those transitions through the feedback endpoint.

### 9.3 Strict separation from ranking

**Feedback events are analytics and evaluation data. They do not automatically train a model, tune weights, or create a popularity score.**

- `feedback.py` owns event persistence and reporting inputs.
- `matching.py` reads explicit versioned ranking configuration and current domain records.
- Impression, view, save, request, and acceptance totals are not ranking features.
- Eligibility based on an existing connection comes from the `connections` table, not inferred feedback preferences.
- Any future ranking change is a separate deliberate decision supported by evaluation.

### 9.4 Synthetic evaluation corpus

Use a deterministic corpus larger than the candidate pool, initially approximately:

- 80 profiles.
- 120 Sparks.
- Balanced coverage across the four communities.
- Independently labelled scenarios for both mandatory matching modes.

The foundation can start with a small readable seed set, then expand for retrieval evaluation. Demo data is clearly synthetic.

Relevance labels:

| Grade | Meaning |
|---|---|
| 0 | Unsuitable |
| 1 | Related but weak |
| 2 | Useful match |
| 3 | Strong complementary match |

Keep tuning scenarios separate from held-out scenarios. Labels must be based on scenario judgments rather than generated from the scoring formula.

### 9.5 Metrics

- **Semantic Recall@50:** how many labelled relevant targets semantic retrieval reaches.
- **Combined candidate recall:** recall after adding structured skill candidates.
- **Precision@5:** relevant results, graded at least 2, among the first five.
- **nDCG@10:** whether stronger matches appear ahead of weaker matches.
- Eligibility violations and result coverage.
- Ready/missing/failed embedding coverage.
- Warm recommendation API p50/p95 latency, plus measured preparation time and memory.

Compare semantic-only, structured-only, and hybrid baselines. Evaluate ranking metrics on queries with sufficient eligible candidates; report short/empty-result behavior separately.

Online-style demo analytics can report view/save/request/acceptance rates with clear denominators and request attribution. They are observational signals, not evidence of automatic learning or causal ranking improvement.

### 9.6 Required evaluation scenarios

- Relevant paraphrases without exact keyword overlap.
- Similar wording where both parties seek the same missing skill.
- Mentor-seeker versus mentorship-offer role compatibility.
- Cross-community collaboration.
- Own, closed, hidden, or moderation-blocked results.
- Existing connection exclusions.
- Empty profiles and empty corpora.
- Missing model artifacts with and without stored vectors.
- Content edits during/after encoding.
- Invalid vector shapes, norms, values, or versions.
- Persistence across backend restart.
- Complete matching and explanation behavior with the optional LLM disabled.

Use a fixed evaluation clock for freshness-sensitive fixtures.

## 10. VibeSort design system

Adapt [Design.md](./Design.md) into a calm, dark-first collaboration workspace. Use original VibeSort branding, copy, icons, and synthetic profiles.

### 10.1 Tokens

| Role | Value |
|---|---|
| Canvas | `#060B1A` |
| Panels | `#0B1330` |
| Raised cards | `#111B3F` |
| Hover/selected surface | `#1A2554` |
| Indigo highlight | `#5B6CFF` |
| Primary button fill | `#4252E6` |
| Cyan accent/focus | `#22D3EE` |
| Strong text | `#FFFFFF` |
| Body text | `#C8D0E8` |
| Muted metadata | `#8A94B8` |

White on `#5B6CFF` measures approximately 4.17:1; white on `#4252E6` measures approximately 5.86:1. Use the darker action token for normal-sized white button labels, and check all interactive states.

### 10.2 Typography and layout

- Plus Jakarta Sans for headings and the wordmark.
- Inter for body text, controls, and metadata.
- Locally served font assets with `font-display: swap` and appropriate license files.
- Fluid application headings around 28-40px and 16px body text.
- 1280px content container, generous spacing, and approximately 24px card padding.
- 14px card corners and 8px input corners.
- Responsive Spark grids with one, two, or three columns as space allows.
- Subtle gradients and glows around important Spark interactions rather than behind body text.

### 10.3 Product-specific presentation

Lead with **What do you want to make happen?** and a prominent **Create Spark** action.

Spark cards prioritize:

- The intention.
- Looking-for skills.
- Can-offer skills.
- Community and author.
- A clear next action.
- Compatibility out of 100 when available, plus concise factual reasons.

The paired looking-for/can-offer presentation is the distinctive visual pattern. Use an original Spark mark and initials-based demo avatars. Any displayed record counts must reflect actual synthetic records, not invented social proof.

### 10.4 Components and accessibility

Initial components include `AppShell`, `Button`, `FormField`, `SkillChip`, `ProfileSummary`, `SparkCard`, and `SparkComposer`.

- Visible keyboard focus and a skip-to-content link.
- Semantic landmarks, coherent headings, and labelled controls.
- Errors associated with their fields and actionable failure states.
- Touch targets of at least 44px.
- Status communicated through text as well as color.
- 150-200ms purposeful interaction feedback.
- Respect reduced-motion preferences and preserve readable content during loading.
- Clear loading, empty, cold-start, pending-embedding, structured-fallback, and error states.

## 11. Project structure and dependencies

### 11.1 Proposed structure

```text
VibeSort/
├── ARCHITECTURE.md
├── Design.md
├── README.md
├── .gitignore
├── frontend/
│   ├── package.json
│   ├── package-lock.json
│   ├── vite.config.ts
│   ├── public/fonts/
│   └── src/
│       ├── main.tsx
│       ├── App.tsx
│       ├── api.ts
│       ├── types.ts
│       ├── styles/
│       │   ├── tokens.css
│       │   └── app.css
│       ├── components/
│       └── features/
│           ├── profiles/
│           ├── sparks/
│           ├── recommendations/
│           ├── connections/
│           └── messages/
└── backend/
    ├── pyproject.toml
    ├── uv.lock
    ├── app/
    │   ├── __init__.py
    │   ├── db.py
    │   ├── routes.py
    │   ├── services.py
    │   ├── repository.py
    │   ├── schema.sql
    │   ├── embeddings.py
    │   ├── vector_search.py
    │   ├── matching.py
    │   ├── tag_extraction.py
    │   ├── match_explanations.py
    │   ├── spark_assistant.py
    │   ├── moderation.py
    │   └── feedback.py
    ├── fixtures/
    ├── tests/
    └── instance/
        ├── vibesort.db
        └── models/
```

This is a proposed structure. Standard scaffold files are omitted for readability. Runtime database/model files, environments, and secrets are ignored by version control. Feature files are introduced alongside their implementation rather than as unused placeholders.

### 11.2 Dependencies

| Area | Dependencies |
|---|---|
| Frontend runtime | `react`, `react-dom` |
| Frontend tooling | `vite`, `@vitejs/plugin-react`, `typescript`, React/Node types, template lint tooling |
| Styling | `tailwindcss`, `@tailwindcss/vite` |
| Backend runtime | `Flask`, `numpy`, `fastembed` |
| Inference transitives | ONNX Runtime and FastEmbed's tokenizer/download dependencies |
| Backend testing | `pytest` |
| Standard library | `sqlite3`, JSON/configuration handling, hashing, and ordinary local utilities |
| Font assets | Plus Jakarta Sans and Inter files, served locally |

Use npm for the frontend and the existing uv installation with a Python 3.13 virtual environment for the backend. Pin resolved versions and preserve lockfiles during approved initialization.

FastEmbed provides the local ONNX encoder; the `sentence-transformers` Python package is not required merely because its model identifier is used. The optional LLM adapter does not require a provider SDK initially.

### 11.3 Environment assessment snapshot

Previously verified local environment:

- Windows x64 and PowerShell 5.1.
- Node.js 24.14.0 and npm 11.9.0.
- Python 3.13.7 available; Python 3.14.3 is also installed and was the default command resolution.
- SQLite 3.50.4 bundled with Python 3.13.
- uv 0.12.15 and Git 2.53.0.windows.2.
- Approximately 15.4 GiB RAM and 16 logical processors.
- FastEmbed and ONNX Runtime absent at the last check.
- No project virtual environment or application dependency installation had been created during assessment.

Global package installations are not the project's dependency contract. Recheck installed package/model compatibility during initialization.

## 12. Six-day implementation sequence

| Day | Deliverable |
|---|---|
| 1 — Foundation | Demo sessions, SQLite core schema, profile editing, Spark publishing/discovery, design foundation, deterministic validation/moderation, and package compatibility verification |
| 2 — Persistent semantic retrieval | Explicit model preparation, version metadata, expanded synthetic corpus, persistent embeddings, NumPy retrieval, and paraphrase-retrieval checks |
| 3 — Explainable matching | Both mandatory modes, candidate supplementation/filtering/refill, hybrid scores, explanations, recommendation UI, and client feedback events |
| 4 — Collaboration | Spark-specific requests, acceptance, contextual messaging, and authoritative connection events |
| 5 — Evaluation and resilience | Baseline comparison, held-out evaluation, cache/edit/failure tests, permissions, and latency measurement |
| 6 — Demo readiness | Accessibility/responsive refinement, offline rehearsal, repeatable fixtures, startup documentation, and final fixes |

Spark-to-Spark and optional LLM enhancement are follow-up work. Their contracts are defined without making them prerequisites for the hackathon objective.

### 12.1 Detailed Day 1 breakdown

Approximate effort: seven focused hours, subject to environment setup results.

| Task | Estimate | Completion check |
|---|---:|---|
| Initialize frontend/backend foundation | 30 min | Vite/TypeScript, Flask factory, isolated environment, API proxy, health response, and dependency/model-registry compatibility check |
| Establish SQLite and fixtures | 60 min | Core schema, repository functions, explicit initialization/seeding; start with 16 profiles and eight Sparks |
| Implement demo sessions and core APIs | 90 min | Identity selection/logout, profile reading/editing, Spark listing/publishing, ownership and field validation |
| Establish design foundation | 90 min | Fonts, tokens, primitives, responsive shell, focus states, and reduced-motion handling |
| Connect the usable product slice | 90 min | Choose a profile, edit preferences, browse/filter Sparks, publish a Spark, and show persisted data |
| Verify and document | 60 min | Focused API checks, TypeScript/build checks, keyboard/mobile review, persistence verification, and startup instructions |

Day 1 acceptance:

- Profile and Spark data come from Flask/SQLite.
- Publishing derives the owner from the session.
- Unauthorized publishing and invalid input are rejected.
- Data survives backend restart.
- Seeding is repeatable without duplicating records or erasing user-created content.
- Loading, empty, success, and backend-error states are usable.
- The design foundation works on mobile and with keyboard navigation.
- Initialization verifies the actual installed FastEmbed model registry before model preparation proceeds.

## 13. Risks, fallback behavior, and acceptance criteria

| Situation | Defined behavior |
|---|---|
| Model never downloaded | Preserve publishing/data; use labelled structured or cold-start discovery until preparation and backfill |
| Encoder unavailable but valid stored vectors exist | Continue semantic retrieval from those vectors |
| No network during demo | Load local artifacts only; recommendation requests do not download anything |
| Preparation or generation fails | Report a clear failure, preserve application data, and retry through explicit maintenance |
| Content changes while encoding | Source-hash check rejects outdated output |
| Model/recipe version changes | Build a separate corpus and atomically activate it after validation |
| MiniLM confuses similar wording with compatible roles | Structured skills and intent rules supply explicit compatibility evidence |
| Missing metadata | Use documented neutral/zero-credit rules with availability flags and truthful explanations |
| Moderation misses slang or nuance | Treat it as a narrow deterministic baseline and evaluate false positives/negatives |
| Synthetic results look strong | Treat them as prototype evidence, not proof of real-user recommendation quality |
| Retrieval becomes slow | Measure corpus size, matrix operations, SQL cost, and p95 latency before changing index technology |
| Free LLM endpoint unavailable | Return deterministic writing assistance; core matching and messaging remain functional |

### 13.1 Final hackathon acceptance target

With the optional LLM disabled and network access unavailable after model preparation, the prototype must:

1. Load the local application and persisted data.
2. Retrieve semantically relevant Sparks from a corpus larger than the candidate pool.
3. Recommend complementary people for a published Spark.
4. Rerank using the agreed hybrid compatibility formula.
5. Explain recommendations with actual skills, intent, domain, and semantic evidence.
6. Label scores as compatibility out of 100, never probabilities.
7. Exclude own, closed, hidden, blocked, or otherwise ineligible results.
8. Complete a Spark-specific connection and messaging flow.
9. Persist feedback independently of ranking weights and popularity.
10. Recover predictably through the documented pending, failed, structured, and cold-start states.

## 14. Reference sources and approval boundary

### 14.1 Sources consulted

- Project visual reference: [Design.md](./Design.md).
- [FastEmbed supported models](https://qdrant.github.io/fastembed/examples/Supported_Models/).
- [FastEmbed 0.10.0 package documentation](https://pypi.org/project/fastembed/0.10.0/).
- [FastEmbed release model registry](https://github.com/qdrant/fastembed/blob/f4cf05edae68311f28cbc279ae5dad5384791112/fastembed/text/pooled_normalized_embedding.py).
- [FastEmbed release package requirements](https://github.com/qdrant/fastembed/blob/f4cf05edae68311f28cbc279ae5dad5384791112/pyproject.toml).
- [MiniLM model card](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2).
- [Tailwind Vite integration](https://tailwindcss.com/docs/installation/using-vite).

Published model support has been verified. Installed-version support, resolved native dependencies, actual model artifacts, and runtime performance must be verified during approved initialization.

### 14.2 Approval boundary

This document records the complete agreed architecture and final corrections:

1. Separate profile/version and Spark/version partial unique indexes, retaining the exactly-one-entity constraint.
2. Compatibility scores out of 100, not probabilities.
3. Explicit model preparation with progress/readiness checks and no recommendation-time downloads.
4. Feedback analytics independent of ranking weights, with no automatic popularity ranking.

**Application implementation and further project changes await explicit approval.**
