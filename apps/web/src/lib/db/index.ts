import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import * as schema from './schema'
import { getDatabaseErrorCode, isTransientDatabaseError } from './errors'

const connectionString = process.env.DATABASE_URL

if (!connectionString) {
  console.warn('DATABASE_URL is not set. Database features will be unavailable.')
}

// Disable prefetch as it is not supported for some "serverless" postgres environments.
// Set max: 1 to prevent edge worker isolates from holding multiple open connections.
// Keep idle_timeout > typical multi-step tool compute (e.g. ELK layout) so postgres.js
// does not self-close the socket mid-request between read and write queries.
export const client = postgres(connectionString || '', {
  prepare: false,
  max: 1,
  idle_timeout: 5,
  connect_timeout: 10,
})

export const db = drizzle(client, { schema })

/**
 * Executes a database operation with automatic retry on transient socket errors
 * (e.g. ECONNRESET or socket closure caused by serverless isolate pausing).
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
        console.warn(`Database transient error on attempt ${attempt}, retrying...`, { databaseCode })
        await new Promise((resolve) => setTimeout(resolve, 60 * attempt))
        continue
      }
      throw err
    }
  }
}

