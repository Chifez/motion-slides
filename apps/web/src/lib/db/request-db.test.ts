import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const createdClients: Array<{ id: number; end: ReturnType<typeof vi.fn> }> = []
  let nextId = 1
  const postgresFactory = vi.fn(() => {
    const client = {
      id: nextId++,
      end: vi.fn().mockResolvedValue(undefined),
    }
    createdClients.push(client)
    return client
  })
  const drizzleFactory = vi.fn((client: { id: number }) => ({
    __clientId: client.id,
    query: {
      projects: {
        findFirst: vi.fn().mockResolvedValue({ id: `proj-from-${client.id}` }),
      },
    },
  }))
  return {
    createdClients,
    reset() {
      createdClients.length = 0
      nextId = 1
    },
    postgresFactory,
    drizzleFactory,
  }
})

vi.mock('postgres', () => ({ default: mocks.postgresFactory }))
vi.mock('drizzle-orm/postgres-js', () => ({ drizzle: mocks.drizzleFactory }))

import { db, runWithRequestDb, withDbRetry } from './index'

describe('request-scoped database lifecycle', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.reset()
  })

  it('does not open a postgres client for requests that never touch db', async () => {
    const res = await runWithRequestDb(async () => new Response('ok'))
    expect(await res.text()).toBe('ok')
    expect(mocks.postgresFactory).not.toHaveBeenCalled()
  })

  it('isolates clients across concurrent requests and closes each when finished', async () => {
    const seenClientIds: number[] = []
    await Promise.all([
      runWithRequestDb(async () => {
        const first = (db as unknown as { __clientId: number }).__clientId
        await new Promise(resolve => setTimeout(resolve, 15))
        const second = (db as unknown as { __clientId: number }).__clientId
        expect(second).toBe(first)
        seenClientIds.push(first)
        return new Response(JSON.stringify({ ok: true }), {
          headers: { 'Content-Type': 'application/json' },
        })
      }),
      runWithRequestDb(async () => {
        const first = (db as unknown as { __clientId: number }).__clientId
        await new Promise(resolve => setTimeout(resolve, 5))
        const second = (db as unknown as { __clientId: number }).__clientId
        expect(second).toBe(first)
        seenClientIds.push(first)
        return new Response(JSON.stringify({ ok: true }), {
          headers: { 'Content-Type': 'application/json' },
        })
      }),
    ])

    expect(new Set(seenClientIds).size).toBe(2)
    expect(mocks.createdClients).toHaveLength(2)
    expect(mocks.createdClients[0].end).toHaveBeenCalledTimes(1)
    expect(mocks.createdClients[1].end).toHaveBeenCalledTimes(1)
  })

  it('keeps the client open until an HTML SSR stream completes, then closes it', async () => {
    const response = await runWithRequestDb(async () => {
      void (db as unknown as { __clientId: number }).__clientId
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('<html>ok</html>'))
          controller.close()
        },
      })
      return new Response(stream, {
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      })
    })

    expect(mocks.createdClients).toHaveLength(1)
    expect(mocks.createdClients[0].end).not.toHaveBeenCalled()
    expect(await response.text()).toBe('<html>ok</html>')
    expect(mocks.createdClients[0].end).toHaveBeenCalledTimes(1)
  })

  it('resets the active client on transient error so withDbRetry uses a fresh connection', async () => {
    const clientIds: number[] = []
    const result = await runWithRequestDb(async () =>
      withDbRetry(async () => {
        const id = (db as unknown as { __clientId: number }).__clientId
        clientIds.push(id)
        if (clientIds.length === 1) {
          const err = new Error('Failed query') as Error & { cause?: unknown }
          err.cause = { code: 'CONNECTION_DESTROYED', message: 'write CONNECTION_DESTROYED' }
          throw err
        }
        return 'recovered'
      }),
    )

    expect(result).toBe('recovered')
    expect(clientIds).toHaveLength(2)
    expect(clientIds[1]).not.toBe(clientIds[0])
    expect(mocks.createdClients[0].end).toHaveBeenCalledTimes(1)
    expect(mocks.createdClients[1].end).toHaveBeenCalledTimes(1)
  })
})
