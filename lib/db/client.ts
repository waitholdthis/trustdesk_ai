import type { ExtractTablesWithRelations } from 'drizzle-orm'
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core'
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import { serverEnv } from '../env'
import * as schema from './schema'

/** Structural type satisfied by both the postgres-js driver and PGlite (used in tests). */
export type Database = PgDatabase<PgQueryResultHKT, typeof schema, ExtractTablesWithRelations<typeof schema>>

let cached: Database | undefined

export function getDb(): Database {
  if (cached) return cached
  // Serverless invocations reuse the module scope, so keep the pool small and idle-friendly.
  const sql = postgres(serverEnv().DATABASE_URL, { max: 1, idle_timeout: 20, prepare: false })
  cached = drizzle(sql, { schema }) as unknown as Database
  return cached
}

/** Test-only: point the query layer at an in-process database. */
export function setDb(database: Database) {
  cached = database
}
