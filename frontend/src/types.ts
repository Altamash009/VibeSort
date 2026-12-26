export type CommunityId =
  | 'coders'
  | 'entrepreneurs'
  | 'gamers'
  | 'content_creators'

export type IntentId =
  | 'team_up'
  | 'cofound'
  | 'learn_together'
  | 'seek_mentor'
  | 'offer_mentorship'
  | 'game_together'
  | 'create_together'

export type ModerationState = 'allowed' | 'blocked'

export type SparkStatus = 'draft' | 'published' | 'closed'

export interface DemoProfile {
  id: string
  display_name: string
  bio: string
  offered_skills: string[]
  seeking_skills: string[]
  interests: string[]
  goals: string
  intents: IntentId[]
  communities: CommunityId[]
  discoverable: boolean
  moderation_state: ModerationState
  created_at: number
  updated_at: number
  last_active_at: number | null
}

export interface ProfileResponse {
  profile: DemoProfile
}

export interface ProfileUpdateInput {
  display_name: string
  bio: string
  offered_skills: string[]
  seeking_skills: string[]
  interests: string[]
  goals: string
  intents: IntentId[]
  communities: CommunityId[]
  discoverable: boolean
}

export interface ProfilesResponse {
  profiles: DemoProfile[]
  count: number
}

export interface Spark {
  id: string
  owner_id: string
  title: string
  description: string
  needed_skills: string[]
  offered_skills: string[]
  topics: string[]
  intent: IntentId
  community: CommunityId
  status: SparkStatus
  moderation_state: ModerationState
  created_at: number
  updated_at: number
  published_at: number | null
}

export interface SparkCreateInput {
  title: string
  description: string
  needed_skills: string[]
  offered_skills: string[]
  topics: string[]
  intent: IntentId
  community: CommunityId
}

export interface SparkUpdateInput extends Partial<SparkCreateInput> {
  status?: SparkStatus
}

export interface SparkResponse {
  spark: Spark
}

export interface SparksResponse {
  sparks: Spark[]
  count: number
}

export type SessionResponse =
  | { authenticated: true; profile: DemoProfile }
  | { authenticated: false; profile: null }

export interface EmbeddingCoverage {
  total: number
  ready: number
  pending: number
  failed: number
  missing: number
}

export interface HealthResponse {
  status: 'ok'
  service: string
  database: {
    status: 'ok'
    schema_version: number
    profiles: number
    sparks: number
    published_sparks: number
    spark_status_counts: Record<string, number>
  }
  encoder: {
    status: string
    prepared: boolean
    model_id: string
    dimensions: number
    message: string
  }
  vector_search: {
    status: string
  }
  active_embedding_version_id: string | null
  embedding_coverage: {
    profiles: EmbeddingCoverage
    sparks: EmbeddingCoverage
  }
}

export interface ApiErrorPayload {
  error?: {
    code?: unknown
    message?: unknown
  }
}

export interface ComponentScoreData {
  value: number
  available: boolean
  evidence: string[]
  note: string | null
}

export interface LLMAssessment {
  compatibility_level: 'high' | 'medium' | 'low'
  alignment_summary: string
  shared_skills: string[]
  complementary_skills: string[]
  intent_alignment: string
  community_alignment: string
  potential_collaboration: string
  risks: string[]
  missing_information: string[]
  evidence: string[]
}

export interface RecommendationItem {
  target: DemoProfile | Spark
  target_ref: {
    kind: 'profile' | 'spark'
    id: string
  }
  compatibility_score: number | null
  components: Record<string, ComponentScoreData>
  reasons: string[]
  retrieval_sources: string[]
  base_compatibility_score: number | null
  llm_adjustment: number
  llm_assessment: LLMAssessment | null
  llm_status: string
}

export interface RecommendationPageResponse {
  request_id: string
  matching_mode: 'user_to_sparks' | 'spark_to_people' | 'spark_to_spark'
  ranking_mode: 'hybrid' | 'structured' | 'cold_start'
  embedding_version_id: string | null
  ranking_version: string
  items: RecommendationItem[]
  warnings: string[]
  metadata: Record<string, unknown>
}

export interface Message {
  id: string
  conversation_id: string
  sender_id: string
  body: string
  created_at: number
  read_at: number | null
}

export interface ConversationWorkspace {
  id: string
  name: string
  status: WorkspaceStatus
  updated_at: number
}

export interface Conversation {
  id: string
  other_participant: DemoProfile | null
  latest_message: Message | null
  unread_count: number
  workspace: ConversationWorkspace | null
  created_at: number
  updated_at: number
  last_message_at: number | null
}

export interface ConversationsResponse {
  conversations: Conversation[]
  count: number
  unread_count: number
}

export interface MessagesResponse {
  messages: Message[]
  count: number
  has_more: boolean
  next_cursor: { before_created_at: number; before_id: string } | null
}

export type WorkspaceStatus = 'active' | 'completed'
export type WorkspaceRole = 'owner' | 'member'
export type WorkspaceTaskStatus = 'todo' | 'in_progress' | 'done'
export type WorkspaceTaskPriority = 'low' | 'medium' | 'high'

export interface WorkspaceTaskCounts {
  total: number
  todo: number
  in_progress: number
  done: number
}

export interface WorkspaceActivity {
  id: string
  workspace_id: string
  actor_id: string
  actor: DemoProfile | null
  activity_type: string
  description: string
  created_at: number
}

export interface WorkspaceMember {
  id: string
  workspace_id: string
  user_id: string
  role: WorkspaceRole
  joined_at: number
  profile: DemoProfile | null
}

export interface WorkspaceSummary {
  id: string
  name: string
  description: string
  objective: string
  status: WorkspaceStatus
  created_by: string
  conversation_id: string
  created_at: number
  updated_at: number
  role: WorkspaceRole | null
  other_participant: DemoProfile | null
  task_counts: WorkspaceTaskCounts
  progress_percent: number
  latest_activity: WorkspaceActivity | null
}

export interface WorkspaceDetail extends WorkspaceSummary {
  members: WorkspaceMember[]
  recent_activity: WorkspaceActivity[]
}

export interface WorkspaceTask {
  id: string
  workspace_id: string
  title: string
  description: string
  status: WorkspaceTaskStatus
  priority: WorkspaceTaskPriority
  assigned_to: string | null
  assigned_to_profile: DemoProfile | null
  created_by: string
  created_by_profile: DemoProfile | null
  created_at: number
  updated_at: number
  completed_at: number | null
}

export interface WorkspaceNote {
  id: string
  workspace_id: string
  content: string
  created_by: string
  created_by_profile: DemoProfile | null
  created_at: number
  updated_at: number
}

export interface WorkspaceResource {
  id: string
  workspace_id: string
  title: string
  url: string
  description: string
  added_by: string
  added_by_profile: DemoProfile | null
  created_at: number
}

export interface WorkspacesResponse {
  workspaces: WorkspaceSummary[]
  count: number
}

export interface WorkspaceDetailResponse {
  workspace: WorkspaceDetail
}

export interface ConversationWorkspaceResponse {
  workspace: WorkspaceSummary | null
}

export interface WorkspaceTasksResponse {
  tasks: WorkspaceTask[]
  count: number
}

export interface WorkspaceTaskResponse {
  task: WorkspaceTask
}

export interface WorkspaceNotesResponse {
  notes: WorkspaceNote[]
  count: number
}

export interface WorkspaceNoteResponse {
  note: WorkspaceNote
}

export interface WorkspaceResourcesResponse {
  resources: WorkspaceResource[]
  count: number
}

export interface WorkspaceResourceResponse {
  resource: WorkspaceResource
}

export interface WorkspaceActivityResponse {
  activity: WorkspaceActivity[]
  count: number
  has_more: boolean
  next_cursor: { before_created_at: number; before_id: string } | null
}

export interface WorkspaceActivityParams {
  limit?: number
  before_created_at?: number
  before_id?: string
}

export interface WorkspaceCreateInput {
  conversation_id: string
  name: string
  description?: string
  objective?: string
}

export interface WorkspaceUpdateInput {
  name?: string
  description?: string
  objective?: string
  status?: WorkspaceStatus
}

export interface WorkspaceTaskCreateInput {
  title: string
  description?: string
  status?: WorkspaceTaskStatus
  priority?: WorkspaceTaskPriority
  assigned_to?: string | null
}

export interface WorkspaceTaskUpdateInput {
  title?: string
  description?: string
  status?: WorkspaceTaskStatus
  priority?: WorkspaceTaskPriority
  assigned_to?: string | null
}

export interface WorkspaceNoteInput {
  content: string
}

export interface ConnectionWorkspaceBrief {
  id: string
  name: string
  status: WorkspaceStatus
  role: WorkspaceRole | null
  updated_at: number
}

export interface ConnectionItem {
  id: string
  profile_id: string
  conversation_id: string
  profile: DemoProfile
  other_participant: DemoProfile
  latest_message: Message | null
  last_message_preview: string | null
  unread_count: number
  workspace: ConnectionWorkspaceBrief | null
  shared_workspace_count: number
  shared_workspaces: ConnectionWorkspaceBrief[]
  is_active: boolean
  is_collaborator: boolean
  conversation_created_at: number
  last_message_at: number | null
  last_interaction_at: number
  created_at: number
  updated_at: number
}

export interface ConnectionsResponse {
  items: ConnectionItem[]
  connections: ConnectionItem[]
  count: number
  total: number
  has_more: boolean
  next_cursor: string | null
  filter: string
  q: string | null
  limit: number
  active_window_days: number
  generated_at: number
}

export interface ConnectionsSummaryResponse {
  total_connections: number
  active_conversations: number
  collaborators: number
  unread_messages: number
  active_window_days: number
  generated_at: number
}

export interface SimilarPersonItem {
  id: string
  profile: DemoProfile
  target_ref: { kind: 'profile'; id: string }
  compatibility_score: number | null
  base_compatibility_score: number | null
  llm_adjustment: number
  score_meaning: string
  components: Record<string, ComponentScoreData>
  shared_skills: string[]
  shared_interests: string[]
  shared_communities: string[]
  shared_goal_themes: string[]
  reasons: string[]
  allowed_grounded_signals: string[]
  retrieval_sources: string[]
  semantic_similarity: number | null
  embedding_status: string
  llm_status: string
  llm_assessment: {
    relevance_level: 'high' | 'medium' | 'low'
    summary: string
    grounded_signals: string[]
    collaboration_angle: string
    considerations: string[]
    missing_information: string[]
  } | null
  explanation_source: string
}

export interface SimilarPeopleResponse {
  items: SimilarPersonItem[]
  count: number
  total: number
  limit: number
  has_more: boolean
  matching_mode: string
  ranking_mode: string
  ranking_version: string
  embedding_version_id: string | null
  weights: Record<string, number>
  score_meaning: string
  filters: {
    community: string | null
    search: string | null
    min_score: number | null
    min_similarity: number | null
    include_existing: boolean
  }
  warnings: string[]
  metadata: Record<string, unknown>
  llm: Record<string, unknown>
}

export interface WorkspaceAIOverviewResponse {
  operation: string
  workspace_id: string
  source: string
  llm_status: string
  message: string | null
  llm: Record<string, unknown>
  project_summary: string
  objective_summary: string
  suggested_milestones: string[]
  collaboration_considerations: string[]
  risks: string[]
  missing_information: string[]
}

export interface WorkspaceAITaskProposal {
  title: string
  description: string
  priority: WorkspaceTaskPriority
  suggested_assignee_id: string | null
  reason: string
}

export interface WorkspaceAITaskPlanResponse {
  operation: string
  workspace_id: string
  source: string
  llm_status: string
  message: string | null
  llm: Record<string, unknown>
  tasks: WorkspaceAITaskProposal[]
  count: number
  disclaimer: string
}

export interface WorkspaceAIAssigneeRecommendation {
  assignee_id: string
  assignee_name?: string
  suitability: 'high' | 'medium' | 'low'
  reasons: string[]
  considerations: string[]
}

export interface WorkspaceAIAssignmentResponse {
  operation: string
  workspace_id: string
  source: string
  llm_status: string
  message: string | null
  llm: Record<string, unknown>
  task: {
    id: string
    title: string
    description: string
    status: WorkspaceTaskStatus
    priority: WorkspaceTaskPriority
    assigned_to: string | null
    assignee_name: string | null
  }
  recommended_assignee_id: string | null
  recommendations: WorkspaceAIAssigneeRecommendation[]
  insufficient_information: boolean
  suggestion_message: string
  disclaimer: string
}

export interface WorkspaceAIProgressResponse {
  operation: string
  workspace_id: string
  source: string
  llm_status: string
  message: string | null
  llm: Record<string, unknown>
  facts: {
    total_tasks: number
    completed_tasks: number
    in_progress_tasks: number
    pending_tasks: number
    open_tasks: number
    completion_percent: number
    tasks_by_priority: Record<string, number>
    open_tasks_by_priority: Record<string, number>
    unassigned_open_tasks: number
    workload: Array<{ user_id: string; display_name: string; open: number; in_progress: number }>
    recent_completed: Array<any>
    outstanding_tasks: Array<any>
    bottlenecks: string[]
  }
  summary: string
  observations: string[]
  bottlenecks: string[]
  next_steps: string[]
  note: string
}

export interface WorkspaceAIAssistantResponse {
  operation: string
  workspace_id: string
  source: string
  llm_status: string
  message: string | null
  llm: Record<string, unknown>
  question: string
  answer: string
  grounded_in: string[]
  insufficient_information: boolean
  suggested_follow_up: string[]
  disclaimer: string
}

export interface WorkspaceResourceCreateInput {
  title: string
  url: string
  description?: string
}
