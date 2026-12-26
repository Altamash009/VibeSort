import type {
  ApiErrorPayload,
  Conversation,
  ConversationWorkspaceResponse,
  ConversationsResponse,
  HealthResponse,
  Message,
  MessagesResponse,
  ProfileResponse,
  ProfilesResponse,
  ProfileUpdateInput,
  RecommendationPageResponse,
  SessionResponse,
  SparkCreateInput,
  SparkResponse,
  SparksResponse,
  SparkUpdateInput,
  WorkspaceActivityParams,
  WorkspaceActivityResponse,
  WorkspaceCreateInput,
  WorkspaceDetailResponse,
  WorkspaceNoteInput,
  WorkspaceNoteResponse,
  WorkspaceNotesResponse,
  WorkspaceResourceCreateInput,
  WorkspaceResourceResponse,
  WorkspaceResourcesResponse,
  WorkspaceTaskCreateInput,
  WorkspaceTaskResponse,
  WorkspaceTasksResponse,
  WorkspaceTaskUpdateInput,
  WorkspaceUpdateInput,
  WorkspacesResponse,
} from './types'

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/+$/, '')

export class ApiRequestError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = 'ApiRequestError'
    this.status = status
    this.code = code
  }
}

function parseErrorPayload(
  payload: unknown,
  status: number,
): { code: string; message: string } {
  if (typeof payload === 'object' && payload !== null && 'error' in payload) {
    const { error } = payload as ApiErrorPayload
    if (typeof error === 'object' && error !== null) {
      const code =
        typeof error.code === 'string' && error.code ? error.code : 'request_failed'
      const message =
        typeof error.message === 'string' && error.message
          ? error.message
          : `The request failed with HTTP ${status}.`
      return { code, message }
    }
  }

  return {
    code: 'request_failed',
    message: `The request failed with HTTP ${status}.`,
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response

  try {
    response = await fetch(`${API_BASE}${path}`, {
      credentials: 'same-origin',
      ...init,
      headers: {
        Accept: 'application/json',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      },
    })
  } catch {
    throw new ApiRequestError(
      0,
      'network_error',
      'Could not reach the VibeSort API. Make sure the backend is running on port 5000.',
    )
  }

  const contentType = response.headers.get('content-type') ?? ''
  let payload: unknown = null

  if (contentType.includes('application/json')) {
    try {
      payload = await response.json()
    } catch {
      payload = null
    }
  }

  if (!response.ok) {
    const { code, message } = parseErrorPayload(payload, response.status)
    throw new ApiRequestError(response.status, code, message)
  }

  return payload as T
}

export function formatApiError(error: unknown, fallback: string): string {
  if (error instanceof ApiRequestError) {
    return error.message
  }
  if (error instanceof Error && error.message) {
    return error.message
  }
  return fallback
}

export function getSession(): Promise<SessionResponse> {
  return request<SessionResponse>('/session')
}

export function selectDemoProfile(profileId: string): Promise<SessionResponse> {
  return request<SessionResponse>('/session', {
    method: 'POST',
    body: JSON.stringify({ profile_id: profileId }),
  })
}

export function clearDemoSession(): Promise<SessionResponse> {
  return request<SessionResponse>('/session', { method: 'DELETE' })
}

export function getProfiles(): Promise<ProfilesResponse> {
  return request<ProfilesResponse>('/profiles')
}

export function getHealth(): Promise<HealthResponse> {
  return request<HealthResponse>('/health')
}

export function updateMyProfile(
  input: ProfileUpdateInput,
): Promise<ProfileResponse> {
  return request<ProfileResponse>('/me/profile', {
    method: 'PATCH',
    body: JSON.stringify(input),
  })
}

export function getMySparks(): Promise<SparksResponse> {
  return request<SparksResponse>('/me/sparks')
}

export function createSpark(input: SparkCreateInput): Promise<SparkResponse> {
  return request<SparkResponse>('/sparks', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function updateSpark(
  sparkId: string,
  input: SparkUpdateInput,
): Promise<SparkResponse> {
  return request<SparkResponse>(`/sparks/${encodeURIComponent(sparkId)}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  })
}

export function getSparkDetail(sparkId: string): Promise<SparkResponse> {
  return request<SparkResponse>(`/sparks/${encodeURIComponent(sparkId)}`)
}

export function getSparkRecommendations(params?: {
  limit?: number
  community?: string
  intent?: string
}): Promise<RecommendationPageResponse> {
  const query = new URLSearchParams()
  if (params?.limit !== undefined) {
    query.set('limit', String(params.limit))
  }
  if (params?.community) {
    query.set('community', params.community)
  }
  if (params?.intent) {
    query.set('intent', params.intent)
  }
  const suffix = query.toString() ? `?${query.toString()}` : ''
  return request<RecommendationPageResponse>(`/me/recommendations/sparks${suffix}`)
}

export function getPeopleMatches(
  sparkId: string,
  params?: { limit?: number },
): Promise<RecommendationPageResponse> {
  const query = new URLSearchParams()
  if (params?.limit !== undefined) {
    query.set('limit', String(params.limit))
  }
  const suffix = query.toString() ? `?${query.toString()}` : ''
  return request<RecommendationPageResponse>(
    `/sparks/${encodeURIComponent(sparkId)}/matches/people${suffix}`,
  )
}

export function listConversations(): Promise<ConversationsResponse> {
  return request<ConversationsResponse>('/conversations')
}

export function startConversation(recipientId: string): Promise<Conversation> {
  return request<Conversation>('/conversations', {
    method: 'POST',
    body: JSON.stringify({ recipient_id: recipientId }),
  })
}

export function getConversation(conversationId: string): Promise<Conversation> {
  return request<Conversation>(`/conversations/${encodeURIComponent(conversationId)}`)
}

export function getMessages(
  conversationId: string,
  params?: { limit?: number; before_created_at?: number; before_id?: string },
): Promise<MessagesResponse> {
  const query = new URLSearchParams()
  if (params?.limit !== undefined) {
    query.set('limit', String(params.limit))
  }
  if (params?.before_created_at !== undefined) {
    query.set('before_created_at', String(params.before_created_at))
  }
  if (params?.before_id) {
    query.set('before_id', params.before_id)
  }
  const suffix = query.toString() ? `?${query.toString()}` : ''
  return request<MessagesResponse>(
    `/conversations/${encodeURIComponent(conversationId)}/messages${suffix}`,
  )
}

export function sendMessage(conversationId: string, body: string): Promise<Message> {
  return request<Message>(`/conversations/${encodeURIComponent(conversationId)}/messages`, {
    method: 'POST',
    body: JSON.stringify({ body }),
  })
}

export function markConversationRead(
  conversationId: string,
): Promise<{ conversation_id: string; read_count: number; unread_count: number }> {
  return request(`/conversations/${encodeURIComponent(conversationId)}/read`, {
    method: 'POST',
  })
}

export function getUnreadSummary(): Promise<{ unread_count: number }> {
  return request<{ unread_count: number }>('/conversations/unread')
}

export function getConversationWorkspace(
  conversationId: string,
): Promise<ConversationWorkspaceResponse> {
  return request<ConversationWorkspaceResponse>(
    `/conversations/${encodeURIComponent(conversationId)}/workspace`,
  )
}

export function listWorkspaces(): Promise<WorkspacesResponse> {
  return request<WorkspacesResponse>('/workspaces')
}

export function createWorkspace(
  input: WorkspaceCreateInput,
): Promise<WorkspaceDetailResponse> {
  return request<WorkspaceDetailResponse>('/workspaces', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function getWorkspace(workspaceId: string): Promise<WorkspaceDetailResponse> {
  return request<WorkspaceDetailResponse>(
    `/workspaces/${encodeURIComponent(workspaceId)}`,
  )
}

export function updateWorkspace(
  workspaceId: string,
  input: WorkspaceUpdateInput,
): Promise<WorkspaceDetailResponse> {
  return request<WorkspaceDetailResponse>(
    `/workspaces/${encodeURIComponent(workspaceId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(input),
    },
  )
}

export function listWorkspaceTasks(
  workspaceId: string,
): Promise<WorkspaceTasksResponse> {
  return request<WorkspaceTasksResponse>(
    `/workspaces/${encodeURIComponent(workspaceId)}/tasks`,
  )
}

export function createWorkspaceTask(
  workspaceId: string,
  input: WorkspaceTaskCreateInput,
): Promise<WorkspaceTaskResponse> {
  return request<WorkspaceTaskResponse>(
    `/workspaces/${encodeURIComponent(workspaceId)}/tasks`,
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
  )
}

export function updateWorkspaceTask(
  workspaceId: string,
  taskId: string,
  input: WorkspaceTaskUpdateInput,
): Promise<WorkspaceTaskResponse> {
  return request<WorkspaceTaskResponse>(
    `/workspaces/${encodeURIComponent(workspaceId)}/tasks/${encodeURIComponent(taskId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(input),
    },
  )
}

export function deleteWorkspaceTask(
  workspaceId: string,
  taskId: string,
): Promise<{ deleted: boolean; task_id: string }> {
  return request(
    `/workspaces/${encodeURIComponent(workspaceId)}/tasks/${encodeURIComponent(taskId)}`,
    { method: 'DELETE' },
  )
}

export function listWorkspaceNotes(
  workspaceId: string,
): Promise<WorkspaceNotesResponse> {
  return request<WorkspaceNotesResponse>(
    `/workspaces/${encodeURIComponent(workspaceId)}/notes`,
  )
}

export function createWorkspaceNote(
  workspaceId: string,
  input: WorkspaceNoteInput,
): Promise<WorkspaceNoteResponse> {
  return request<WorkspaceNoteResponse>(
    `/workspaces/${encodeURIComponent(workspaceId)}/notes`,
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
  )
}

export function updateWorkspaceNote(
  workspaceId: string,
  noteId: string,
  input: WorkspaceNoteInput,
): Promise<WorkspaceNoteResponse> {
  return request<WorkspaceNoteResponse>(
    `/workspaces/${encodeURIComponent(workspaceId)}/notes/${encodeURIComponent(noteId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(input),
    },
  )
}

export function deleteWorkspaceNote(
  workspaceId: string,
  noteId: string,
): Promise<{ deleted: boolean; note_id: string }> {
  return request(
    `/workspaces/${encodeURIComponent(workspaceId)}/notes/${encodeURIComponent(noteId)}`,
    { method: 'DELETE' },
  )
}

export function listWorkspaceResources(
  workspaceId: string,
): Promise<WorkspaceResourcesResponse> {
  return request<WorkspaceResourcesResponse>(
    `/workspaces/${encodeURIComponent(workspaceId)}/resources`,
  )
}

export function createWorkspaceResource(
  workspaceId: string,
  input: WorkspaceResourceCreateInput,
): Promise<WorkspaceResourceResponse> {
  return request<WorkspaceResourceResponse>(
    `/workspaces/${encodeURIComponent(workspaceId)}/resources`,
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
  )
}

export function deleteWorkspaceResource(
  workspaceId: string,
  resourceId: string,
): Promise<{ deleted: boolean; resource_id: string }> {
  return request(
    `/workspaces/${encodeURIComponent(workspaceId)}/resources/${encodeURIComponent(resourceId)}`,
    { method: 'DELETE' },
  )
}

export function listWorkspaceActivity(
  workspaceId: string,
  params?: WorkspaceActivityParams,
): Promise<WorkspaceActivityResponse> {
  const query = new URLSearchParams()
  if (params?.limit !== undefined) {
    query.set('limit', String(params.limit))
  }
  if (params?.before_created_at !== undefined) {
    query.set('before_created_at', String(params.before_created_at))
  }
  if (params?.before_id) {
    query.set('before_id', params.before_id)
  }
  const suffix = query.toString() ? `?${query.toString()}` : ''
  return request<WorkspaceActivityResponse>(
    `/workspaces/${encodeURIComponent(workspaceId)}/activity${suffix}`,
  )
}

export function getConnections(params?: {
  filter?: string
  q?: string
  limit?: number
  cursor?: string
}): Promise<import('./types').ConnectionsResponse> {
  const query = new URLSearchParams()
  if (params?.filter) query.set('filter', params.filter)
  if (params?.q) query.set('q', params.q)
  if (params?.limit !== undefined) query.set('limit', String(params.limit))
  if (params?.cursor) query.set('cursor', params.cursor)
  const suffix = query.toString() ? `?${query.toString()}` : ''
  return request(`/connections${suffix}`)
}

export function getConnectionsSummary(): Promise<import('./types').ConnectionsSummaryResponse> {
  return request('/connections/summary')
}

export function getSimilarPeople(params?: {
  limit?: number
  community?: string
  q?: string
  min_score?: number
  min_similarity?: number
  include_existing?: boolean
  refresh?: boolean
}): Promise<import('./types').SimilarPeopleResponse> {
  const query = new URLSearchParams()
  if (params?.limit !== undefined) query.set('limit', String(params.limit))
  if (params?.community) query.set('community', params.community)
  if (params?.q) query.set('q', params.q)
  if (params?.min_score !== undefined) query.set('min_score', String(params.min_score))
  if (params?.min_similarity !== undefined) query.set('min_similarity', String(params.min_similarity))
  if (params?.include_existing) query.set('include_existing', 'true')
  if (params?.refresh) query.set('refresh', 'true')
  const suffix = query.toString() ? `?${query.toString()}` : ''
  return request(`/connections/similar${suffix}`)
}

export function workspaceOverview(
  workspaceId: string,
  refresh?: boolean,
): Promise<import('./types').WorkspaceAIOverviewResponse> {
  return request(`/workspaces/${encodeURIComponent(workspaceId)}/ai/overview`, {
    method: 'POST',
    body: JSON.stringify({ refresh: Boolean(refresh) }),
  })
}

export function workspaceTaskPlan(
  workspaceId: string,
  refresh?: boolean,
): Promise<import('./types').WorkspaceAITaskPlanResponse> {
  return request(`/workspaces/${encodeURIComponent(workspaceId)}/ai/task-plan`, {
    method: 'POST',
    body: JSON.stringify({ refresh: Boolean(refresh) }),
  })
}

export function workspaceAssignment(
  workspaceId: string,
  taskId: string,
  refresh?: boolean,
): Promise<import('./types').WorkspaceAIAssignmentResponse> {
  return request(`/workspaces/${encodeURIComponent(workspaceId)}/ai/assignments`, {
    method: 'POST',
    body: JSON.stringify({ task_id: taskId, refresh: Boolean(refresh) }),
  })
}

export function workspaceProgress(
  workspaceId: string,
  refresh?: boolean,
): Promise<import('./types').WorkspaceAIProgressResponse> {
  return request(`/workspaces/${encodeURIComponent(workspaceId)}/ai/progress`, {
    method: 'POST',
    body: JSON.stringify({ refresh: Boolean(refresh) }),
  })
}

export function workspaceAssistant(
  workspaceId: string,
  question: string,
  history?: Array<{ role: string; content: string }>,
  refresh?: boolean,
): Promise<import('./types').WorkspaceAIAssistantResponse> {
  return request(`/workspaces/${encodeURIComponent(workspaceId)}/ai/assistant`, {
    method: 'POST',
    body: JSON.stringify({ question, history: history ?? [], refresh: Boolean(refresh) }),
  })
}
