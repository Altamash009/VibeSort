import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  FolderKanban,
  LoaderCircle,
  MessageSquare,
  Send,
  UserRound,
} from 'lucide-react'
import type {
  Conversation,
  Message,
  SessionResponse,
  WorkspaceDetail,
} from '../../types'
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
  if (match) {
    return match[1]
  }
  const queryIndex = hash.indexOf('?')
  if (queryIndex === -1) {
    return null
  }
  return new URLSearchParams(hash.slice(queryIndex + 1)).get('conv') || null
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

  const [activeId, setActiveId] = useState<string | null>(
    parseActiveConversationId(),
  )
  const [messages, setMessages] = useState<Message[]>([])
  const [loadingMessages, setLoadingMessages] = useState(false)
  const [messageError, setMessageError] = useState<string | null>(null)
  const [bodyInput, setBodyInput] = useState('')
  const [sending, setSending] = useState(false)
  const [createWorkspaceOpen, setCreateWorkspaceOpen] = useState(false)

  const messageListRef = useRef<HTMLDivElement>(null)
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
          error instanceof Error
            ? error.message
            : 'Could not load conversations.',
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

    setMessages([])
    setMessageError(null)
    loadMessages(true)

    const interval = setInterval(() => {
      loadMessages(false)
    }, 3000)

    return () => {
      cancelled = true
      clearInterval(interval)
    }
  }, [activeId, session.authenticated])

  // Keep the latest message visible inside the message list only.
  useEffect(() => {
    const list = messageListRef.current
    if (list) {
      list.scrollTop = list.scrollHeight
    }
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
      <section className="mx-auto max-w-2xl border-y border-line py-16 text-center">
        <MessageSquare
          className="mx-auto h-8 w-8 text-accent"
          aria-hidden="true"
        />
        <p className="mt-5 text-[0.68rem] font-semibold tracking-[0.22em] text-accent uppercase">
          Direct conversations
        </p>
        <h1 className="mt-3 font-display text-4xl leading-[1.03] text-strong sm:text-5xl">
          Choose a demo profile to start a conversation.
        </h1>
        <p className="mx-auto mt-4 max-w-md text-sm leading-7 text-body">
          Messages stay private to their two participants. Pick a seeded
          identity on the overview to talk with collaborators you meet through
          VibeSort.
        </p>
        <a href="#/" className={buttonClasses('primary', 'md', 'mt-8')}>
          Go to demo profiles
        </a>
      </section>
    )
  }

  return (
    <section className="space-y-8" aria-labelledby="messages-heading">
      <header className="flex flex-col gap-6 border-b border-line pb-8 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <p className="text-[0.68rem] font-semibold tracking-[0.22em] text-accent uppercase">
            Direct conversations
          </p>
          <h1
            id="messages-heading"
            className="mt-4 font-display text-[clamp(2.7rem,5.4vw,4.6rem)] leading-[0.96] font-normal tracking-[-0.028em] text-strong"
          >
            Messages
          </h1>
          <p className="mt-4 max-w-xl text-[0.95rem] leading-7 text-body">
            Direct 1-on-1 conversations with collaborators discovered through
            VibeSort.
          </p>
        </div>
        <p className="text-[0.64rem] font-semibold tracking-[0.16em] text-muted uppercase sm:pb-1">
          {conversations.length}{' '}
          {conversations.length === 1 ? 'conversation' : 'conversations'}
        </p>
      </header>

      <div className="grid grid-cols-1 overflow-hidden border border-line bg-card/70 lg:grid-cols-12">
        <div
          className={[
            'flex flex-col border-line lg:col-span-4 lg:border-r',
            activeId ? 'hidden lg:flex' : 'flex',
          ].join(' ')}
        >
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <h2 className="text-[0.64rem] font-semibold tracking-[0.2em] text-muted uppercase">
              Inbox
            </h2>
            {conversations.length > 0 && (
              <span className="text-xs text-muted">
                {conversations.length}
              </span>
            )}
          </div>

          <div
            tabIndex={0}
            role="region"
            aria-label="Conversation list"
            className="scrollbar-thin max-h-[620px] min-h-[420px] flex-1 overflow-y-auto focus:ring-1 focus:ring-accent/50 focus:outline-none focus:ring-inset"
          >
            {loadingList && conversations.length === 0 ? (
              <div className="flex h-56 items-center justify-center text-sm text-muted">
                <LoaderCircle
                  className="h-5 w-5 animate-spin text-accent"
                  aria-hidden="true"
                />
                <span className="ml-2">Loading conversations…</span>
              </div>
            ) : listError ? (
              <p className="p-6 text-center text-sm leading-6 text-[#8c3b2e]">
                {listError}
              </p>
            ) : conversations.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <span className="mx-auto flex h-12 w-12 items-center justify-center border border-line bg-panel text-accent">
                  <UserRound className="h-5 w-5" aria-hidden="true" />
                </span>
                <h3 className="mt-4 font-display text-2xl text-strong">
                  No conversations yet
                </h3>
                <p className="mt-2 text-xs leading-6 text-muted">
                  Explore Discover to find someone to start a conversation
                  with.
                </p>
                <a
                  href="#/discover"
                  className={buttonClasses('secondary', 'sm', 'mt-5')}
                >
                  Go to Discover
                </a>
              </div>
            ) : (
              conversations.map((conv) => {
                const isActive = conv.id === activeId
                const other = conv.other_participant
                const displayName = other?.display_name ?? 'Unknown user'
                const community = other?.communities?.[0]
                const preview =
                  conv.latest_message?.body ?? 'Started a conversation'
                const timeStr = conv.last_message_at
                  ? formatMessageTime(conv.last_message_at)
                  : ''

                return (
                  <a
                    key={conv.id}
                    href={`#/messages/${conv.id}`}
                    aria-current={isActive ? 'true' : undefined}
                    className={[
                      'relative flex items-start gap-3.5 border-b border-line/70 px-5 py-4 transition-colors last:border-b-0',
                      isActive
                        ? 'bg-panel'
                        : 'hover:bg-panel/50 focus-visible:bg-panel/50',
                    ].join(' ')}
                  >
                    {isActive && (
                      <span
                        className="absolute inset-y-0 left-0 w-0.5 bg-accent"
                        aria-hidden="true"
                      />
                    )}
                    <Avatar
                      name={displayName}
                      community={community}
                      size="md"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="truncate font-display text-lg leading-tight text-strong">
                          {displayName}
                        </span>
                        {timeStr && (
                          <span className="shrink-0 text-[0.64rem] tracking-[0.04em] text-muted">
                            {timeStr}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 truncate text-xs leading-5 text-muted">
                        {preview}
                      </p>
                      {conv.workspace && (
                        <span className="mt-1.5 inline-flex max-w-full items-center gap-1.5 text-[0.6rem] font-semibold tracking-[0.12em] text-accent uppercase">
                          <FolderKanban
                            className="h-3 w-3 shrink-0"
                            aria-hidden="true"
                          />
                          <span className="truncate">
                            {conv.workspace.name}
                          </span>
                        </span>
                      )}
                    </div>
                    {conv.unread_count > 0 && (
                      <span className="flex h-5 min-w-5 shrink-0 items-center justify-center bg-accent px-1.5 text-[0.66rem] font-semibold text-[#f8f1e8]">
                        {conv.unread_count}
                      </span>
                    )}
                  </a>
                )
              })
            )}
          </div>
        </div>

        <div
          className={[
            'flex min-h-[560px] flex-col lg:col-span-8',
            !activeId ? 'hidden lg:flex' : 'flex',
          ].join(' ')}
        >
          {!activeId ? (
            <div className="flex flex-1 flex-col items-center justify-center px-6 py-12 text-center">
              <MessageSquare
                className="h-8 w-8 text-accent"
                aria-hidden="true"
              />
              <h2 className="mt-5 font-display text-3xl text-strong">
                Select a conversation
              </h2>
              <p className="mt-2 max-w-sm text-sm leading-6 text-muted">
                Choose a conversation from the inbox, or find someone new in
                Discover.
              </p>
              <a
                href="#/discover"
                className={buttonClasses('secondary', 'sm', 'mt-6')}
              >
                Go to Discover
              </a>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-4 sm:px-6">
                <div className="flex min-w-0 items-center gap-3">
                  <a
                    href="#/messages"
                    aria-label="Back to conversations"
                    className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center border border-line text-muted transition-colors hover:border-line-strong hover:text-strong lg:hidden"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  </a>
                  {activeConversation?.other_participant ? (
                    <>
                      <Avatar
                        name={activeConversation.other_participant.display_name}
                        community={
                          activeConversation.other_participant.communities[0]
                        }
                        size="md"
                      />
                      <div className="min-w-0">
                        <h2 className="truncate font-display text-xl leading-tight text-strong sm:text-2xl">
                          {activeConversation.other_participant.display_name}
                        </h2>
                        {activeConversation.other_participant
                          .communities[0] && (
                          <p className="mt-1 truncate text-[0.6rem] font-semibold tracking-[0.16em] text-muted uppercase">
                            {activeConversation.other_participant.communities[0].replace(
                              '_',
                              ' ',
                            )}
                          </p>
                        )}
                      </div>
                    </>
                  ) : (
                    <h2 className="font-display text-xl text-strong">
                      Loading chat…
                    </h2>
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

              <div
                ref={messageListRef}
                tabIndex={0}
                role="region"
                aria-label="Message history"
                className="scrollbar-thin flex h-[440px] flex-col overflow-y-auto bg-canvas/50 px-4 py-6 focus:ring-1 focus:ring-accent/50 focus:outline-none focus:ring-inset sm:px-6"
              >
                {loadingMessages && messages.length === 0 ? (
                  <div className="flex flex-1 items-center justify-center text-sm text-muted">
                    <LoaderCircle
                      className="h-5 w-5 animate-spin text-accent"
                      aria-hidden="true"
                    />
                    <span className="ml-2">Loading messages…</span>
                  </div>
                ) : messageError ? (
                  <p className="my-auto text-center text-sm leading-6 text-[#8c3b2e]">
                    {messageError}
                  </p>
                ) : messages.length === 0 ? (
                  <div className="my-auto text-center">
                    <p className="font-display text-2xl text-strong">
                      Start the conversation.
                    </p>
                    <p className="mt-2 text-sm text-muted">
                      No messages here yet — send the first one below.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-5">
                    {messages.map((msg) => {
                      const isMe =
                        session.authenticated &&
                        msg.sender_id === session.profile.id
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
                              'max-w-[82%] px-4 py-3 text-sm leading-7',
                              isMe
                                ? 'bg-[#2b231f] font-medium text-[#f3eee6]'
                                : 'border border-line bg-panel text-strong',
                            ].join(' ')}
                          >
                            <p className="break-words whitespace-pre-wrap">
                              {msg.body}
                            </p>
                          </div>
                          <span className="mt-1.5 px-1 text-[0.62rem] tracking-[0.06em] text-muted">
                            {isMe ? 'You' : ''} {formatMessageTime(msg.created_at)}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>

              <form
                onSubmit={handleSend}
                className="flex items-center gap-3 border-t border-line bg-card p-4 sm:p-5"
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
                  aria-label="Message"
                  placeholder="Type a message… (Shift + Enter for new line)"
                  className="max-h-32 min-h-[48px] flex-1 resize-none border border-line bg-canvas px-4 py-3 text-sm text-strong placeholder:text-muted focus:border-accent focus:outline-none"
                />
                <Button
                  type="submit"
                  disabled={!bodyInput.trim() || sending}
                  className="min-h-[48px] px-4"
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
    </section>
  )
}

