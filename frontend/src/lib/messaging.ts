import { startConversation } from '../api'

export async function handleStartConversation(
  recipientId: string,
  onError?: (message: string) => void,
) {
  try {
    const conv = await startConversation(recipientId)
    window.location.hash = `#/messages/${conv.id}`
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Could not start conversation.'
    if (onError) {
      onError(msg)
    } else {
      window.alert(msg)
    }
  }
}
