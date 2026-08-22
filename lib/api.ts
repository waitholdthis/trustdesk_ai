import { NextResponse } from 'next/server'
import { z } from 'zod'
import { DraftUnavailableError } from './ai/draft'
import { ConfigurationError } from './env'
import { TenantAccessError } from './tenancy'

/**
 * One place that turns a thrown error into a status code. Anything unrecognised becomes a
 * generic 500 — internal messages never reach the client.
 */
export function toErrorResponse(error: unknown): NextResponse {
  if (error instanceof TenantAccessError) {
    return NextResponse.json({ error: error.message }, { status: error.status })
  }
  if (error instanceof DraftUnavailableError) {
    return NextResponse.json({ error: error.message }, { status: error.status })
  }
  if (error instanceof ConfigurationError) {
    // Safe to surface: it names a missing environment variable, never a secret value.
    return NextResponse.json({ error: error.message }, { status: error.status })
  }
  if (error instanceof z.ZodError) {
    return NextResponse.json(
      { error: 'Invalid request body.', issues: error.issues.map((i) => `${i.path.join('.')}: ${i.message}`) },
      { status: 422 },
    )
  }
  console.error('Unhandled route error:', error)
  return NextResponse.json({ error: 'Something went wrong.' }, { status: 500 })
}

export async function route<T>(handler: () => Promise<T>): Promise<NextResponse> {
  try {
    return NextResponse.json(await handler())
  } catch (error) {
    return toErrorResponse(error)
  }
}

export async function parseBody<S extends z.ZodType>(request: Request, schema: S): Promise<z.infer<S>> {
  let raw: unknown
  try {
    raw = await request.json()
  } catch {
    throw new z.ZodError([{ code: 'custom', path: [], message: 'Body must be valid JSON' }])
  }
  return schema.parse(raw)
}
