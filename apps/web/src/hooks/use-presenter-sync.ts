import { useEffect, useRef } from 'react'

interface PresenterSyncMessage {
  type: 'slide' | 'request-sync'
  slideIndex?: number
  senderId: string
}

/**
 * Keeps a Presenter View window and a popped-out Audience Window synchronized
 * on the same slide in real time using the browser's BroadcastChannel API.
 */
export function usePresenterSync({
  projectId,
  enabled,
  activeSlideIndex,
  onRemoteSlideChange,
}: {
  projectId: string | null | undefined
  enabled: boolean
  activeSlideIndex: number
  onRemoteSlideChange: (index: number) => void
}) {
  const senderIdRef = useRef<string>(
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2),
  )
  const channelRef = useRef<BroadcastChannel | null>(null)
  const lastRemoteIndexRef = useRef<number | null>(null)
  const onRemoteSlideChangeRef = useRef(onRemoteSlideChange)
  onRemoteSlideChangeRef.current = onRemoteSlideChange

  useEffect(() => {
    if (!enabled || !projectId || typeof BroadcastChannel === 'undefined') return

    const channel = new BroadcastChannel(`ms-presenter-${projectId}`)
    channelRef.current = channel

    channel.onmessage = (event: MessageEvent<PresenterSyncMessage>) => {
      const msg = event.data
      if (!msg || msg.senderId === senderIdRef.current) return
      if (msg.type === 'slide' && typeof msg.slideIndex === 'number') {
        lastRemoteIndexRef.current = msg.slideIndex
        onRemoteSlideChangeRef.current(msg.slideIndex)
      }
    }

    return () => {
      channel.close()
      channelRef.current = null
    }
  }, [enabled, projectId])

  // Broadcast local slide changes to sibling audience/presenter windows
  useEffect(() => {
    if (!enabled || !channelRef.current) return
    if (lastRemoteIndexRef.current === activeSlideIndex) {
      lastRemoteIndexRef.current = null
      return
    }
    const payload: PresenterSyncMessage = {
      type: 'slide',
      slideIndex: activeSlideIndex,
      senderId: senderIdRef.current,
    }
    channelRef.current.postMessage(payload)
  }, [enabled, activeSlideIndex])
}
