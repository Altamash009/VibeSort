-- VibeSort SQLite schema, version 1.
-- This plain SQL file is the canonical schema for the prototype. It is applied
-- idempotently by `flask --app app init-db` / `setup-demo`. Future schema
-- changes should add a numbered migration rather than editing history in place.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS profiles (
    id TEXT PRIMARY KEY,
    display_name TEXT NOT NULL,
    bio TEXT NOT NULL DEFAULT '',
    offered_skills TEXT NOT NULL DEFAULT '[]',
    seeking_skills TEXT NOT NULL DEFAULT '[]',
    interests TEXT NOT NULL DEFAULT '[]',
    goals TEXT NOT NULL DEFAULT '',
    intents TEXT NOT NULL DEFAULT '[]',
    communities TEXT NOT NULL DEFAULT '[]',
    discoverable INTEGER NOT NULL DEFAULT 1 CHECK (discoverable IN (0, 1)),
    moderation_state TEXT NOT NULL DEFAULT 'allowed'
        CHECK (moderation_state IN ('allowed', 'blocked')),
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    last_active_at INTEGER,
    CONSTRAINT ck_profiles_display_name_nonempty CHECK (length(trim(display_name)) > 0),
    CONSTRAINT ck_profiles_offered_skills_array
        CHECK (json_valid(offered_skills) AND json_type(offered_skills) = 'array'),
    CONSTRAINT ck_profiles_seeking_skills_array
        CHECK (json_valid(seeking_skills) AND json_type(seeking_skills) = 'array'),
    CONSTRAINT ck_profiles_interests_array
        CHECK (json_valid(interests) AND json_type(interests) = 'array'),
    CONSTRAINT ck_profiles_intents_array
        CHECK (json_valid(intents) AND json_type(intents) = 'array'),
    CONSTRAINT ck_profiles_communities_array
        CHECK (json_valid(communities) AND json_type(communities) = 'array')
);

CREATE INDEX IF NOT EXISTS idx_profiles_discoverable
    ON profiles (discoverable, moderation_state);

CREATE TABLE IF NOT EXISTS sparks (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    needed_skills TEXT NOT NULL DEFAULT '[]',
    offered_skills TEXT NOT NULL DEFAULT '[]',
    topics TEXT NOT NULL DEFAULT '[]',
    intent TEXT NOT NULL,
    community TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft', 'published', 'closed', 'deleted')),
    moderation_state TEXT NOT NULL DEFAULT 'allowed'
        CHECK (moderation_state IN ('allowed', 'blocked')),
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    published_at INTEGER,
    CONSTRAINT fk_sparks_owner
        FOREIGN KEY (owner_id) REFERENCES profiles (id) ON DELETE RESTRICT,
    CONSTRAINT ck_sparks_title_nonempty CHECK (length(trim(title)) > 0),
    CONSTRAINT ck_sparks_description_nonempty CHECK (length(trim(description)) > 0),
    CONSTRAINT ck_sparks_needed_skills_array
        CHECK (json_valid(needed_skills) AND json_type(needed_skills) = 'array'),
    CONSTRAINT ck_sparks_offered_skills_array
        CHECK (json_valid(offered_skills) AND json_type(offered_skills) = 'array'),
    CONSTRAINT ck_sparks_topics_array
        CHECK (json_valid(topics) AND json_type(topics) = 'array'),
    CONSTRAINT ck_sparks_intent_valid CHECK (
        intent IN (
            'team_up',
            'cofound',
            'learn_together',
            'seek_mentor',
            'offer_mentorship',
            'game_together',
            'create_together'
        )
    ),
    CONSTRAINT ck_sparks_community_valid CHECK (
        community IN ('coders', 'entrepreneurs', 'gamers', 'content_creators')
    ),
    CONSTRAINT ck_sparks_published_at
        CHECK (status <> 'published' OR published_at IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_sparks_status_published_at
    ON sparks (status, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_sparks_owner_created_at
    ON sparks (owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sparks_community_status
    ON sparks (community, status, published_at DESC);

CREATE TABLE IF NOT EXISTS connections (
    id TEXT PRIMARY KEY,
    spark_id TEXT NOT NULL,
    participant_id TEXT NOT NULL,
    initiated_by_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'accepted', 'declined', 'cancelled')),
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    CONSTRAINT fk_connections_spark
        FOREIGN KEY (spark_id) REFERENCES sparks (id) ON DELETE RESTRICT,
    CONSTRAINT fk_connections_participant
        FOREIGN KEY (participant_id) REFERENCES profiles (id) ON DELETE RESTRICT,
    CONSTRAINT fk_connections_initiator
        FOREIGN KEY (initiated_by_id) REFERENCES profiles (id) ON DELETE RESTRICT,
    CONSTRAINT uq_connections_spark_participant UNIQUE (spark_id, participant_id)
);

CREATE INDEX IF NOT EXISTS idx_connections_participant_status
    ON connections (participant_id, status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_connections_spark_status
    ON connections (spark_id, status);

CREATE TABLE IF NOT EXISTS conversations (
    id TEXT PRIMARY KEY,
    participant_one_id TEXT NOT NULL,
    participant_two_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    last_message_at INTEGER,
    CONSTRAINT fk_conversations_p1
        FOREIGN KEY (participant_one_id) REFERENCES profiles (id) ON DELETE RESTRICT,
    CONSTRAINT fk_conversations_p2
        FOREIGN KEY (participant_two_id) REFERENCES profiles (id) ON DELETE RESTRICT,
    CONSTRAINT ck_conversations_distinct CHECK (participant_one_id < participant_two_id),
    CONSTRAINT uq_conversations_participants UNIQUE (participant_one_id, participant_two_id)
);

CREATE INDEX IF NOT EXISTS idx_conversations_p1_updated
    ON conversations (participant_one_id, updated_at DESC, last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_conversations_p2_updated
    ON conversations (participant_two_id, updated_at DESC, last_message_at DESC);

CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL,
    sender_id TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    read_at INTEGER,
    CONSTRAINT fk_messages_conversation
        FOREIGN KEY (conversation_id) REFERENCES conversations (id) ON DELETE CASCADE,
    CONSTRAINT fk_messages_sender
        FOREIGN KEY (sender_id) REFERENCES profiles (id) ON DELETE RESTRICT,
    CONSTRAINT ck_messages_body_nonempty CHECK (length(trim(body)) > 0),
    CONSTRAINT ck_messages_body_length CHECK (length(body) <= 5000)
);

CREATE INDEX IF NOT EXISTS idx_messages_conversation_created_at
    ON messages (conversation_id, created_at, id);
CREATE INDEX IF NOT EXISTS idx_messages_unread
    ON messages (conversation_id, sender_id, read_at);

CREATE TABLE IF NOT EXISTS embedding_versions (
    id TEXT PRIMARY KEY,
    model_id TEXT NOT NULL,
    artifact_source TEXT NOT NULL,
    artifact_revision TEXT,
    artifact_fingerprint TEXT,
    fastembed_version TEXT NOT NULL,
    onnxruntime_version TEXT NOT NULL,
    dimensions INTEGER NOT NULL CHECK (dimensions > 0),
    dtype TEXT NOT NULL CHECK (dtype = 'float32_le'),
    normalization TEXT NOT NULL CHECK (normalization = 'l2'),
    input_recipe_version TEXT NOT NULL,
    state TEXT NOT NULL DEFAULT 'building'
        CHECK (state IN ('building', 'active', 'retired')),
    corpus_revision INTEGER NOT NULL DEFAULT 0 CHECK (corpus_revision >= 0),
    created_at INTEGER NOT NULL,
    CONSTRAINT ck_embedding_versions_model_id_nonempty
        CHECK (length(trim(model_id)) > 0),
    CONSTRAINT ck_embedding_versions_artifact_source_nonempty
        CHECK (length(trim(artifact_source)) > 0),
    CONSTRAINT ck_embedding_versions_fastembed_version_nonempty
        CHECK (length(trim(fastembed_version)) > 0),
    CONSTRAINT ck_embedding_versions_onnxruntime_version_nonempty
        CHECK (length(trim(onnxruntime_version)) > 0),
    CONSTRAINT ck_embedding_versions_recipe_nonempty
        CHECK (length(trim(input_recipe_version)) > 0)
);

CREATE INDEX IF NOT EXISTS idx_embedding_versions_state
    ON embedding_versions (state);
CREATE UNIQUE INDEX IF NOT EXISTS uq_embedding_versions_one_active
    ON embedding_versions (state)
    WHERE state = 'active';

CREATE TABLE IF NOT EXISTS embeddings (
    id INTEGER PRIMARY KEY,
    profile_id TEXT,
    spark_id TEXT,
    version_id TEXT NOT NULL,
    text_hash TEXT NOT NULL,
    vector BLOB,
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'ready', 'failed')),
    updated_at INTEGER NOT NULL,
    last_error_code TEXT,
    CONSTRAINT fk_embeddings_profile
        FOREIGN KEY (profile_id) REFERENCES profiles (id) ON DELETE CASCADE,
    CONSTRAINT fk_embeddings_spark
        FOREIGN KEY (spark_id) REFERENCES sparks (id) ON DELETE CASCADE,
    CONSTRAINT fk_embeddings_version
        FOREIGN KEY (version_id) REFERENCES embedding_versions (id) ON DELETE RESTRICT,
    CONSTRAINT ck_embeddings_exactly_one_entity CHECK (
        (profile_id IS NOT NULL AND spark_id IS NULL)
        OR
        (profile_id IS NULL AND spark_id IS NOT NULL)
    ),
    CONSTRAINT ck_embeddings_ready_requires_vector
        CHECK (status <> 'ready' OR vector IS NOT NULL),
    CONSTRAINT ck_embeddings_vector_blob
        CHECK (vector IS NULL OR (typeof(vector) = 'blob' AND length(vector) > 0)),
    CONSTRAINT ck_embeddings_text_hash_nonempty CHECK (length(trim(text_hash)) > 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_embeddings_profile_version
    ON embeddings (profile_id, version_id)
    WHERE profile_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_embeddings_spark_version
    ON embeddings (spark_id, version_id)
    WHERE spark_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_embeddings_version_status
    ON embeddings (version_id, status);

CREATE TABLE IF NOT EXISTS feedback_events (
    id TEXT PRIMARY KEY,
    dedupe_key TEXT NOT NULL UNIQUE,
    actor_id TEXT NOT NULL,
    event_type TEXT NOT NULL,
    target_profile_id TEXT,
    target_spark_id TEXT,
    connection_id TEXT,
    request_id TEXT,
    rank INTEGER CHECK (rank IS NULL OR rank >= 0),
    embedding_version_id TEXT,
    ranking_version TEXT,
    context TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL,
    CONSTRAINT fk_feedback_actor
        FOREIGN KEY (actor_id) REFERENCES profiles (id) ON DELETE RESTRICT,
    CONSTRAINT fk_feedback_target_profile
        FOREIGN KEY (target_profile_id) REFERENCES profiles (id) ON DELETE RESTRICT,
    CONSTRAINT fk_feedback_target_spark
        FOREIGN KEY (target_spark_id) REFERENCES sparks (id) ON DELETE RESTRICT,
    CONSTRAINT fk_feedback_connection
        FOREIGN KEY (connection_id) REFERENCES connections (id) ON DELETE RESTRICT,
    CONSTRAINT fk_feedback_embedding_version
        FOREIGN KEY (embedding_version_id) REFERENCES embedding_versions (id) ON DELETE RESTRICT,
    CONSTRAINT ck_feedback_dedupe_key_nonempty CHECK (length(trim(dedupe_key)) > 0),
    CONSTRAINT ck_feedback_event_type_nonempty CHECK (length(trim(event_type)) > 0),
    CONSTRAINT ck_feedback_context_object
        CHECK (json_valid(context) AND json_type(context) = 'object')
);

CREATE INDEX IF NOT EXISTS idx_feedback_request_id
    ON feedback_events (request_id);
CREATE INDEX IF NOT EXISTS idx_feedback_actor_created_at
    ON feedback_events (actor_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_feedback_spark_event
    ON feedback_events (target_spark_id, event_type);

-- Day 5: Collaboration Workspaces.
-- These tables are additive and idempotent, so existing local databases keep
-- their data and gain the workspace tables when `init-db` / `setup-demo` runs.

CREATE TABLE IF NOT EXISTS workspaces (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    objective TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'completed')),
    created_by TEXT NOT NULL,
    conversation_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    CONSTRAINT fk_workspaces_creator
        FOREIGN KEY (created_by) REFERENCES profiles (id) ON DELETE RESTRICT,
    CONSTRAINT fk_workspaces_conversation
        FOREIGN KEY (conversation_id) REFERENCES conversations (id) ON DELETE RESTRICT,
    CONSTRAINT uq_workspaces_conversation UNIQUE (conversation_id),
    CONSTRAINT ck_workspaces_name_nonempty CHECK (length(trim(name)) > 0),
    CONSTRAINT ck_workspaces_name_length CHECK (length(name) <= 120),
    CONSTRAINT ck_workspaces_description_length CHECK (length(description) <= 2000),
    CONSTRAINT ck_workspaces_objective_length CHECK (length(objective) <= 2000)
);

CREATE INDEX IF NOT EXISTS idx_workspaces_updated_at
    ON workspaces (updated_at DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_workspaces_created_by
    ON workspaces (created_by);

CREATE TABLE IF NOT EXISTS workspace_members (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('owner', 'member')),
    joined_at INTEGER NOT NULL,
    CONSTRAINT fk_workspace_members_workspace
        FOREIGN KEY (workspace_id) REFERENCES workspaces (id) ON DELETE CASCADE,
    CONSTRAINT fk_workspace_members_user
        FOREIGN KEY (user_id) REFERENCES profiles (id) ON DELETE RESTRICT,
    CONSTRAINT uq_workspace_members_workspace_user UNIQUE (workspace_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_workspace_members_user
    ON workspace_members (user_id, workspace_id);

CREATE TABLE IF NOT EXISTS workspace_tasks (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'todo'
        CHECK (status IN ('todo', 'in_progress', 'done')),
    priority TEXT NOT NULL DEFAULT 'medium'
        CHECK (priority IN ('low', 'medium', 'high')),
    assigned_to TEXT,
    created_by TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    completed_at INTEGER,
    CONSTRAINT fk_workspace_tasks_workspace
        FOREIGN KEY (workspace_id) REFERENCES workspaces (id) ON DELETE CASCADE,
    CONSTRAINT fk_workspace_tasks_assigned
        FOREIGN KEY (assigned_to) REFERENCES profiles (id) ON DELETE RESTRICT,
    CONSTRAINT fk_workspace_tasks_creator
        FOREIGN KEY (created_by) REFERENCES profiles (id) ON DELETE RESTRICT,
    CONSTRAINT ck_workspace_tasks_title_nonempty CHECK (length(trim(title)) > 0),
    CONSTRAINT ck_workspace_tasks_title_length CHECK (length(title) <= 160),
    CONSTRAINT ck_workspace_tasks_description_length CHECK (length(description) <= 2000),
    CONSTRAINT ck_workspace_tasks_completed_at CHECK (
        (status = 'done' AND completed_at IS NOT NULL)
        OR (status <> 'done' AND completed_at IS NULL)
    )
);

CREATE INDEX IF NOT EXISTS idx_workspace_tasks_workspace_status
    ON workspace_tasks (workspace_id, status, created_at);
CREATE INDEX IF NOT EXISTS idx_workspace_tasks_assigned
    ON workspace_tasks (workspace_id, assigned_to);

CREATE TABLE IF NOT EXISTS workspace_notes (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL,
    content TEXT NOT NULL,
    created_by TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    CONSTRAINT fk_workspace_notes_workspace
        FOREIGN KEY (workspace_id) REFERENCES workspaces (id) ON DELETE CASCADE,
    CONSTRAINT fk_workspace_notes_creator
        FOREIGN KEY (created_by) REFERENCES profiles (id) ON DELETE RESTRICT,
    CONSTRAINT ck_workspace_notes_content_nonempty CHECK (length(trim(content)) > 0),
    CONSTRAINT ck_workspace_notes_content_length CHECK (length(content) <= 5000)
);

CREATE INDEX IF NOT EXISTS idx_workspace_notes_workspace_updated
    ON workspace_notes (workspace_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS workspace_resources (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL,
    title TEXT NOT NULL,
    url TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    added_by TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    CONSTRAINT fk_workspace_resources_workspace
        FOREIGN KEY (workspace_id) REFERENCES workspaces (id) ON DELETE CASCADE,
    CONSTRAINT fk_workspace_resources_adder
        FOREIGN KEY (added_by) REFERENCES profiles (id) ON DELETE RESTRICT,
    CONSTRAINT ck_workspace_resources_title_nonempty CHECK (length(trim(title)) > 0),
    CONSTRAINT ck_workspace_resources_title_length CHECK (length(title) <= 160),
    CONSTRAINT ck_workspace_resources_url_nonempty CHECK (length(trim(url)) > 0),
    CONSTRAINT ck_workspace_resources_url_length CHECK (length(url) <= 2048),
    CONSTRAINT ck_workspace_resources_description_length CHECK (length(description) <= 1000)
);

CREATE INDEX IF NOT EXISTS idx_workspace_resources_workspace_created
    ON workspace_resources (workspace_id, created_at DESC);

CREATE TABLE IF NOT EXISTS workspace_activity (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL,
    actor_id TEXT NOT NULL,
    activity_type TEXT NOT NULL,
    description TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    CONSTRAINT fk_workspace_activity_workspace
        FOREIGN KEY (workspace_id) REFERENCES workspaces (id) ON DELETE CASCADE,
    CONSTRAINT fk_workspace_activity_actor
        FOREIGN KEY (actor_id) REFERENCES profiles (id) ON DELETE RESTRICT,
    CONSTRAINT ck_workspace_activity_type_nonempty CHECK (length(trim(activity_type)) > 0),
    CONSTRAINT ck_workspace_activity_description_nonempty CHECK (length(trim(description)) > 0)
);

CREATE INDEX IF NOT EXISTS idx_workspace_activity_workspace_created
    ON workspace_activity (workspace_id, created_at DESC, id DESC);
