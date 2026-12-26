import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  FolderKanban,
  LoaderCircle,
  MessageSquare,
  Send,
  UserRound,
} from 'lucide-react'
import type { Conversation, Message, SessionResponse, WorkspaceDetail } from '../../types'
import {
  listConversations,
  getMessages,
  markConversationRead,
  sendMessage,
} from '../../api'
import { Avatar } from '../../components/Avatar'
import { Button } from '../../components/Button'
import { buttonClasses } from '../../lib/buttonStyles'
import { CreateWorkspaceModal } from '../workspaces/WorkspaceForms'

interface MessagesViewProps {
  session: SessionResponse
}

function parseActiveConversationId(): string | null {
  const hash = window.location.hash
  const match = /^#\/messages\/([a-zA-Z0-9_-]+)(?:\?[^#]*)?\/?$/.exec(hash)
  return match ? match[1] : null
}

function formatMessageTime(timestamp: number): string {
  const date = new Date(timestamp)
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

export function MessagesView({ session }: MessagesViewProps) {
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [, setTotalUnread] = useState(0)
  const [loadingList, setLoadingList] = useState(true)
  const [listError, setListError] = useState<string | null>(null)

  const [activeId, setActiveId] = useState<string | null>(parseActiveConversationId())
  const [messages, setMessages] = useState<Message[]>([])
  const [loadingMessages, setLoadingMessages] = useState(false)
  const [messageError, setMessageError] = useState<string | null>(null)
  const [bodyInput, setBodyInput] = useState('')
  const [sending, setSending] = useState(false)
  const [createWorkspaceOpen, setCreateWorkspaceOpen] = useState(false)

  const messagesEndRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  // Listen to hash changes for conversation selection
  useEffect(() => {
    const handleHashChange = () => {
      setActiveId(parseActiveConversationId())
      setCreateWorkspaceOpen(false)
    }
    window.addEventListener('hashchange', handleHashChange)
    return () => window.removeEventListener('hashchange', handleHashChange)
  }, [])

  // Fetch conversation list
  const fetchConversations = async (silent = false) => {
    if (!silent) {
      setLoadingList(true)
    }
    try {
      const res = await listConversations()
      setConversations(res.conversations)
      setTotalUnread(res.unread_count)
      setListError(null)
    } catch (error: unknown) {
      if (!silent) {
        setListError(
          error instanceof Error ? error.message : 'Could not load conversations.',
        )
      }
    } finally {
      if (!silent) {
        setLoadingList(false)
      }
    }
  }

  useEffect(() => {
    if (!session.authenticated) {
      return
    }
    fetchConversations()
    const interval = setInterval(() => {
      fetchConversations(true)
    }, 5000)
    return () => clearInterval(interval)
  }, [session.authenticated])

  // Fetch messages for active conversation and mark as read
  useEffect(() => {
    if (!activeId || !session.authenticated) {
      setMessages([])
      return
    }

    let cancelled = false

    const loadMessages = async (isInitial = false) => {
      if (isInitial) {
        setLoadingMessages(true)
      }
      try {
        const res = await getMessages(activeId, { limit: 50 })
        if (!cancelled) {
          setMessages(res.messages)
          setMessageError(null)
        }
        // Mark as read
        await markConversationRead(activeId)
        fetchConversations(true)
      } catch (error: unknown) {
        if (!cancelled && isInitial) {
          setMessageError(
            error instanceof Error ? error.message : 'Could not load messages.',
          )
        }
      } finally {
        if (!cancelled && isInitial) {
          setLoadingMessages(false)
        }
      }
    }

    loadMessages(true)

    const interval = setInterval(() => {
      loadMessages(false)
    }, 3000)

    return () => {
      cancelled = true
      clearInterval(interval)
    }
  }, [activeId, session.authenticated])

  // Scroll to bottom when messages update
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const activeConversation = conversations.find((c) => c.id === activeId)
  const activeWorkspace = activeConversation?.workspace ?? null

  const handleWorkspaceCreated = (workspace: WorkspaceDetail) => {
    setCreateWorkspaceOpen(false)
    window.location.hash = `#/workspaces/${workspace.id}`
  }

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeId || !bodyInput.trim() || sending) {
      return
    }
    const text = bodyInput.trim()
    setSending(true)
    try {
      const newMsg = await sendMessage(activeId, text)
      setMessages((prev) => {
        if (prev.some((m) => m.id === newMsg.id)) {
          return prev
        }
        return [...prev, newMsg]
      })
      setBodyInput('')
      fetchConversations(true)
      inputRef.current?.focus()
    } catch (error: unknown) {
      setMessageError(
        error instanceof Error ? error.message : 'Could not send message.',
      )
    } finally {
      setSending(false)
    }
  }

  if (!session.authenticated) {
    return (
      <div className="mx-auto max-w-xl rounded-panel border border-line bg-card/80 p-8 text-center shadow-card backdrop-blur-xl">
        <MessageSquare className="mx-auto h-12 w-12 text-accent" aria-hidden="true" />
        <h1 className="mt-4 font-display text-2xl font-bold text-strong">
          Sign in to view messages
        </h1>
        <p className="mt-2 text-sm text-body">
          Choose a demo profile to chat directly with other creators and founders.
        </p>
        <div className="mt-6">
          <a
            href="#demo-profiles"
            className="inline-flex min-h-11 items-center justify-center rounded-full bg-accent px-6 text-sm font-semibold text-canvas transition-colors hover:bg-accent/90"
          >
            Choose demo profile
          </a>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <span className="inline-flex items-center gap-2 rounded-full border border-accent/30 bg-accent/10 px-3 py-1 text-xs font-semibold tracking-wider text-[#FFC59E] uppercase">
          <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
          Direct Conversations
        </span>
        <h1 className="mt-3 font-display text-3xl font-bold tracking-tight text-strong sm:text-4xl">
          Messages
        </h1>
        <p className="mt-2 text-base text-body">
          Direct 1-on-1 conversations with collaborators discovered through VibeSort.
        </p>
      </div>

      <div className="grid grid-cols-1 overflow-hidden rounded-panel border border-line bg-card/80 shadow-card backdrop-blur-xl lg:grid-cols-12">
        {/* Conversation List Sidebar */}
        <div
          className={[
            'flex flex-col border-r border-line lg:col-span-4 xl:col-span-3',
            activeId ? 'hidden lg:flex' : 'flex',
          ].join(' ')}
        >
          <div className="border-b border-line p-4">
            <h2 className="text-sm font-semibold text-strong">Inbox</h2>
          </div>

          <div
            tabIndex={0}
            role="region"
            aria-label="Conversation list"
            className="scrollbar-thin max-h-[600px] min-h-[400px] overflow-y-auto divide-y divide-line/60 focus:outline-none focus:ring-1 focus:ring-accent/50"
          >
            {loadingList && conversations.length === 0 ? (
              <div className="flex h-48 items-center justify-center text-sm text-muted">
                <LoaderCircle className="h-5 w-5 animate-spin text-accent" />
                <span className="ml-2">Loading conversations…</span>
              </div>
            ) : listError ? (
              <div className="p-4 text-center text-sm text-[#FF8A3D]">
                {listError}
              </div>
            ) : conversations.length === 0 ? (
              <div className="p-8 text-center">
                <UserRound className="mx-auto h-8 w-8 text-muted" />
                <p className="mt-3 text-sm font-medium text-strong">No conversations yet</p>
                <p className="mt-1 text-xs text-muted">
                  Explore Discover or profiles to start chatting with potential partners.
                </p>
                <div className="mt-4">
                  <a
                    href="#/discover"
                    className="inline-flex min-h-9 items-center justify-center rounded-full bg-white/[0.08] px-4 text-xs font-semibold text-strong transition-colors hover:bg-white/[0.12]"
                  >
                    Go to Discover
                  </a>
                </div>
              </div>
            ) : (
              conversations.map((conv) => {
                const isActive = conv.id === activeId
                const other = conv.other_participant
                const displayName = other?.display_name ?? 'Unknown user'
                const community = other?.communities?.[0]
                const preview = conv.latest_message?.body ?? 'Started a conversation'
                const timeStr = conv.last_message_at
                  ? formatMessageTime(conv.last_message_at)
                  : ''

                return (
                  <a
                    key={conv.id}
                    href={`#/messages/${conv.id}`}
                    className={[
                      'flex items-start gap-3 p-4 transition-colors hover:bg-white/[0.04]',
                      isActive ? 'bg-white/[0.08]' : '',
                    ].join(' ')}
                  >
                    <Avatar name={displayName} community={community} size="md" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-medium text-strong">
                          {displayName}
                        </span>
                        {timeStr && (
                          <span className="shrink-text text-[0.7rem] text-muted">
                            {timeStr}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 truncate text-xs text-muted">{preview}</p>
                      {conv.workspace && (
                        <span className="mt-1.5 inline-flex max-w-full items-center gap-1 rounded-full border border-accent/20 bg-accent/[0.08] px-1.5 py-0.5 text-[0.62rem] font-semibold text-[#B9F3FC]">
                          <FolderKanban className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span className="truncate">{conv.workspace.name}</span>
                        </span>
                      )}
                    </div>
                    {conv.unread_count > 0 && (
                      <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-accent px-1.5 text-[0.68rem] font-semibold text-canvas">
                        {conv.unread_count}
                      </span>
                    )}
                  </a>
                )
              })
            )}
          </div>
        </div>

        {/* Active Chat Area */}
        <div
          className={[
            'flex flex-col lg:col-span-8 xl:col-span-9',
            !activeId ? 'hidden lg:flex' : 'flex',
          ].join(' ')}
        >
          {!activeId ? (
            <div className="flex h-[550px] flex-col items-center justify-center p-8 text-center">
              <MessageSquare className="h-12 w-12 text-muted/50" />
              <h2 className="mt-4 font-display text-xl font-bold text-strong">
                Select a conversation
              </h2>
              <p className="mt-1 text-sm text-muted">
                Choose a conversation from the left inbox or start one from Discover.
              </p>
            </div>
          ) : (
            <>
              {/* Chat Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-6">
                <div className="flex min-w-0 items-center gap-3">
                  <a
                    href="#/messages"
                    aria-label="Back to conversations"
                    className="inline-flex min-h-9 min-w-9 shrink-0 items-center justify-center rounded-full border border-line bg-white/[0.04] text-muted transition-colors hover:text-strong lg:hidden"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </a>
                  {activeConversation?.other_participant ? (
                    <>
                      <Avatar
                        name={activeConversation.other_participant.display_name}
                        community={activeConversation.other_participant.communities[0]}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <h2 className="truncate text-sm font-semibold text-strong">
                          {activeConversation.other_participant.display_name}
                        </h2>
                        {activeConversation.other_participant.communities[0] && (
                          <p className="truncate text-xs text-muted capitalize">
                            {activeConversation.other_participant.communities[0].replace(
                              '_',
                              ' ',
                            )}
                          </p>
                        )}
                      </div>
                    </>
                  ) : (
                    <h2 className="text-sm font-semibold text-strong">Loading chat…</h2>
                  )}
                </div>

                {activeConversation && (
                  <div className="shrink-0">
                    {activeWorkspace ? (
                      <a
                        href={`#/workspaces/${activeWorkspace.id}`}
                        aria-label={`Open workspace ${activeWorkspace.name}`}
                        className={buttonClasses(
                          'secondary',
                          'sm',
                          'px-3 text-xs sm:px-4 sm:text-sm',
                        )}
                      >
                        <FolderKanban className="h-4 w-4" aria-hidden="true" />
                        Open workspace
                      </a>
                    ) : (
                      <Button
                        size="sm"
                        className="px-3 text-xs sm:px-4 sm:text-sm"
                        onClick={() => setCreateWorkspaceOpen(true)}
                      >
                        <FolderKanban className="h-4 w-4" aria-hidden="true" />
                        Create workspace
                      </Button>
                    )}
                  </div>
                )}
              </div>

              {/* Message List */}
              <div
                tabIndex={0}
                role="region"
                aria-label="Message history"
                className="scrollbar-thin flex h-[420px] flex-col overflow-y-auto p-4 sm:p-6 focus:outline-none focus:ring-1 focus:ring-accent/50"
              >
                {loadingMessages && messages.length === 0 ? (
                  <div className="flex flex-1 items-center justify-center text-sm text-muted">
                    <LoaderCircle className="h-5 w-5 animate-spin text-accent" />
                    <span className="ml-2">Loading messages…</span>
                  </div>
                ) : messageError ? (
                  <div className="my-auto text-center text-sm text-[#FF8A3D]">
                    {messageError}
                  </div>
                ) : messages.length === 0 ? (
                  <div className="my-auto text-center text-sm text-muted">
                    No messages in this conversation yet. Send the first message below!
                  </div>
                ) : (
                  <div className="space-y-4">
                    {messages.map((msg) => {
                      const isMe =
                        session.authenticated && msg.sender_id === session.profile.id
                      return (
                        <div
                          key={msg.id}
                          className={[
                            'flex flex-col',
                            isMe ? 'items-end' : 'items-start',
                          ].join(' ')}
                        >
                          <div
                            className={[
                              'max-w-[80%] rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-sm',
                              isMe
                                ? 'bg-accent text-canvas font-medium rounded-br-xs'
                                : 'bg-panel border border-line text-strong rounded-bl-xs',
                            ].join(' ')}
                          >
                            <p className="whitespace-pre-wrap break-words">{msg.body}</p>
                          </div>
                          <span className="mt-1 text-[0.68rem] text-muted px-1">
                            {formatMessageTime(msg.created_at)}
                          </span>
                        </div>
                      )
                    })}
                    <div ref={messagesEndRef} />
                  </div>
                )}
              </div>

              {/* Message Composer */}
              <form
                onSubmit={handleSend}
                className="flex items-center gap-3 border-t border-line bg-panel/50 p-4 sm:p-5"
              >
                <textarea
                  ref={inputRef}
                  rows={1}
                  value={bodyInput}
                  onChange={(e) => setBodyInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault()
                      handleSend(e)
                    }
                  }}
                  placeholder="Type a message… (Shift + Enter for new line)"
                  className="max-h-32 min-h-[44px] flex-1 resize-none rounded-xl border border-line bg-canvas/80 px-4 py-2.5 text-sm text-strong placeholder:text-muted focus:border-accent focus:outline-none"
                />
                <Button
                  type="submit"
                  disabled={!bodyInput.trim() || sending}
                  className="min-h-[44px] px-4"
                >
                  <Send className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden sm:inline">Send</span>
                </Button>
              </form>
            </>
          )}
        </div>
      </div>

      {createWorkspaceOpen && activeConversation && (
        <CreateWorkspaceModal
          conversations={[activeConversation]}
          initialConversationId={activeConversation.id}
          lockConversation
          onClose={() => setCreateWorkspaceOpen(false)}
          onCreated={handleWorkspaceCreated}
        />
      )}
    </div>
  )
}
