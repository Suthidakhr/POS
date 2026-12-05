import { useEffect, useRef, useState } from 'react'

/**
 * Subscribes to the server's live change feed (`GET /api/events`).
 *
 * Each event carries the change itself, so handlers merge a payload into state
 * rather than refetching — a busy counter with three devices would otherwise
 * re-download the whole order history on every status tap.
 *
 * `EventSource` reconnects on its own after a dropped connection, but it
 * cannot replay what it missed while offline. `onResync` is called on every
 * reconnection (not the first connect) so the caller can reload once and be
 * certain nothing was lost.
 */
export type ConnectionState = 'connecting' | 'live' | 'offline'

export function useServerEvents(
  enabled: boolean,
  handlers: Record<string, (data: any) => void>,
  onResync?: () => void,
) {
  const [state, setState] = useState<ConnectionState>('connecting')

  // Kept in refs so a re-render with new closures never tears down the stream.
  const handlersRef = useRef(handlers)
  const resyncRef = useRef(onResync)
  handlersRef.current = handlers
  resyncRef.current = onResync

  useEffect(() => {
    if (!enabled) {
      setState('offline')
      return
    }

    let hasConnectedBefore = false
    const source = new EventSource('/api/events')

    source.addEventListener('connected', () => {
      setState('live')
      // A second 'connected' means EventSource silently reconnected, so there
      // is a gap in what this client saw.
      if (hasConnectedBefore) resyncRef.current?.()
      hasConnectedBefore = true
    })

    source.onerror = () => {
      // ReadyState CLOSED means it gave up; CONNECTING means it is retrying.
      setState(source.readyState === EventSource.CLOSED ? 'offline' : 'connecting')
    }

    const listeners = Object.keys(handlersRef.current).map(event => {
      const listener = (e: MessageEvent) => {
        try {
          handlersRef.current[event]?.(JSON.parse(e.data))
        } catch {
          // A malformed frame must not kill the stream.
        }
      }
      source.addEventListener(event, listener as EventListener)
      return [event, listener] as const
    })

    return () => {
      for (const [event, listener] of listeners) {
        source.removeEventListener(event, listener as EventListener)
      }
      source.close()
    }
  }, [enabled])

  return state
}
