import { describe, expect, it } from 'vitest'
import { getDatabaseErrorCode, getDatabaseErrorMessage, isDatabaseSchemaError } from './errors'

describe('database error helpers', () => {
  it('finds PostgreSQL schema codes nested under a Drizzle query error', () => {
    const error = new Error('Failed query') as Error & { cause?: unknown }
    error.cause = { name: 'PostgresError', code: '42703', message: 'column "captions" does not exist' }

    expect(getDatabaseErrorCode(error)).toBe('42703')
    expect(isDatabaseSchemaError(error)).toBe(true)
    expect(getDatabaseErrorMessage(error)).toBe(
      'Database schema is out of date. Apply the latest Drizzle schema update before syncing.',
    )
  })

  it('preserves useful messages for non-schema failures', () => {
    expect(isDatabaseSchemaError({ code: 'ECONNRESET' })).toBe(false)
    expect(getDatabaseErrorMessage(new Error('Connection terminated'))).toBe('Connection terminated')
  })
})
