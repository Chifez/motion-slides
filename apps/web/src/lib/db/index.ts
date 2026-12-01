import { AsyncLocalStorage } from 'node:async_hooks'
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import * as schema from './schema'
import { getDatabaseErrorCode, isTransientDatabaseError } from './errors'

type SqlClient = ReturnType<typeof postgres>
type DrizzleDb = ReturnType<typeof drizzle<typeof schema>>

interface RequestDbContext {
  client?: SqlClient
  db?: DrizzleDb
}

const requestDbStorage = new AsyncLocalStorage<RequestDbContext>()

function getConnectionString(): string {
  const connectionString = process.env.DATABASE_URL
  if (!connectionString) {
    console.warn('DATABASE_URL is not set. Database features will be unavailable.')
  }
  return connectionString || ''
}

function createSqlClient(): SqlClient {
  // Disable prefetch as it is not supported for serverless PgBouncer environments.
  // Use max: 1 per request so each Cloudflare Worker request owns its own socket
  // and cleanly closes it when the request finishes.
  return postgres(getConnectionString(), {
    prepare: false,
    max: 1,
    idle_timeout: 5,
    connect_timeout: 10,
  })
}

let fallbackClient: SqlClient | undefined
let fallbackDb: DrizzleDb | undefined

function getActiveContext(): { client: SqlClient; db: DrizzleDb } {
  const requestCtx = requestDbStorage.getStore()
  if (requestCtx) {
    if (!requestCtx.client || !requestCtx.db) {
      const activeClient = createSqlClient()
      requestCtx.client = activeClient
      requestCtx.db = drizzle(activeClient, { schema })
    }
    return { client: requestCtx.client, db: requestCtx.db }
  }

  if (!fallbackClient || !fallbackDb) {
    fallbackClient = createSqlClient()
    fallbackDb = drizzle(fallbackClient, { schema })
  }
  return { client: fallbackClient, db: fallbackDb }
}

async function closeRequestContext(requestCtx: RequestDbContext): Promise<void> {
  const activeClient = requestCtx.client
  requestCtx.client = undefined
  requestCtx.db = undefined
  if (!activeClient) return
  try {
    await activeClient.end({ timeout: 2 })
  } catch {
    // Ignore close errors on already-terminated serverless sockets.
  }
}

export async function resetActiveDbConnection(): Promise<void> {
  const requestCtx = requestDbStorage.getStore()
  if (requestCtx) {
    await closeRequestContext(requestCtx)
    return
  }

  if (fallbackClient) {
    const oldClient = fallbackClient
    fallbackClient = undefined
    fallbackDb = undefined
    try {
      await oldClient.end({ timeout: 0 })
    } catch {
      // Ignore close errors on already-terminated sockets.
    }
  }
}

/**
 * Executes an HTTP request handler inside an isolated, request-scoped Postgres
 * client context. On Cloudflare Workers, TCP sockets and internal timers cannot
 * safely cross request boundaries; closing the client per request eliminates
 * cross-request I/O exceptions (Cloudflare Error 1101) across SSR, Better Auth,
 * OAuth, and MCP endpoints.
 */
export async function runWithRequestDb<T>(fn: () => T | Promise<T>): Promise<T> {
  const context: RequestDbContext = {}
  return requestDbStorage.run(context, async () => {
    try {
      const result = await fn()
      if (
        result instanceof Response &&
        result.body &&
        result.headers.get('content-type')?.includes('text/html')
      ) {
        const reader = result.body.getReader()
        const wrappedBody = new ReadableStream<Uint8Array>({
          async pull(controller) {
            try {
              const { done, value } = await reader.read()
              if (done) {
                controller.close()
                await closeRequestContext(context)
                return
              }
              controller.enqueue(value)
            } catch (error) {
              await closeRequestContext(context)
              controller.error(error)
            }
          },
          async cancel(reason) {
            try {
              await reader.cancel(reason)
            } finally {
              await closeRequestContext(context)
            }
          },
        })
        return new Response(wrappedBody, {
          status: result.status,
          statusText: result.statusText,
          headers: result.headers,
        }) as T
      }

      await closeRequestContext(context)
      return result
    } catch (error) {
      await closeRequestContext(context)
      throw error
    }
  })
}

export const db: DrizzleDb = new Proxy({} as DrizzleDb, {
  get(_target, prop) {
    const activeDb = getActiveContext().db
    const value = Reflect.get(activeDb, prop, activeDb)
    return typeof value === 'function' ? value.bind(activeDb) : value
  },
})

export const client: SqlClient = new Proxy((() => {}) as unknown as SqlClient, {
  apply(_target, thisArg, argArray) {
    const activeClient = getActiveContext().client
    return Reflect.apply(activeClient as unknown as (...args: unknown[]) => unknown, thisArg, argArray)
  },
  get(_target, prop) {
    const activeClient = getActiveContext().client
    const value = Reflect.get(activeClient, prop, activeClient)
    return typeof value === 'function' ? value.bind(activeClient) : value
  },
})

/**
 * Executes a database operation with automatic retry on transient socket errors,
 * resetting the active client so the retry opens a fresh TCP connection.
 */
export async function withDbRetry<T>(fn: () => Promise<T>, maxRetries = 1): Promise<T> {
  let attempt = 0
  while (true) {
    try {
      return await fn()
    } catch (err: unknown) {
      attempt++
      if (attempt <= maxRetries && isTransientDatabaseError(err)) {
        const databaseCode = getDatabaseErrorCode(err) ?? 'TRANSIENT_DB_ERROR'
        console.warn(`Database transient error on attempt ${attempt}, retrying with fresh client...`, { databaseCode })
        await resetActiveDbConnection()
        await new Promise((resolve) => setTimeout(resolve, 60 * attempt))
        continue
      }
      throw err
    }
  }
}
