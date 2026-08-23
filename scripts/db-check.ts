/**
 * Proves the postgres-js connection path works against a real database — the one path the
 * PGlite test suite cannot exercise, since it uses a different driver.
 *
 *   npm run db:check
 */
import postgres from 'postgres'

async function main() {
  const url = process.env.DATABASE_URL
  if (!url) {
    console.error('DATABASE_URL is not set. Copy .env.example to .env and fill it in.')
    process.exit(1)
  }

  // Redact credentials before printing anything.
  const shown = url.replace(/\/\/([^:]+):([^@]+)@/, '//$1:***@')
  console.info(`Connecting with postgres-js to ${shown}`)

  const sql = postgres(url, { max: 1, idle_timeout: 5, prepare: false, connect_timeout: 10 })

  try {
    const [version] = await sql<{ version: string }[]>`SELECT version()`
    console.info(`  connected: ${version?.version.split(',')[0]}`)

    const tables = await sql<{ table_name: string }[]>`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' ORDER BY table_name
    `
    if (tables.length === 0) {
      console.warn('  no tables found — run: npm run db:migrate')
    } else {
      console.info(`  ${tables.length} tables: ${tables.map((t) => t.table_name).join(', ')}`)
    }

    // A round-trip through the driver's parameter binding and type parsing.
    const [roundTrip] = await sql<{ n: number; t: Date }[]>`SELECT ${42}::int AS n, now() AS t`
    console.info(`  round-trip ok: n=${roundTrip?.n}, server time=${roundTrip?.t.toISOString()}`)
    console.info('postgres-js path verified.')
  } catch (error) {
    console.error('  connection failed:', error instanceof Error ? error.message : error)
    process.exitCode = 1
  } finally {
    await sql.end({ timeout: 5 })
  }
}

void main()
