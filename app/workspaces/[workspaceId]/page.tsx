import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import Cockpit from '@/components/cockpit'
import { isDraftConfigured } from '@/lib/ai/draft'
import { getWorkspace, listAnswers, listEvidence, listVendors } from '@/lib/db/queries'
import { requireTenant } from '@/lib/session'
import { hasRole, TenantAccessError, type TenantContext } from '@/lib/tenancy'

export const dynamic = 'force-dynamic'

/** Data loading only — nothing here constructs JSX, so the catch cannot swallow a render error. */
async function load(workspaceId: string) {
  let context: TenantContext
  try {
    context = await requireTenant()
  } catch (error) {
    if (error instanceof TenantAccessError && error.status === 401) redirect('/sign-in')
    throw error
  }

  try {
    const [workspace, evidence, vendors, answers] = await Promise.all([
      getWorkspace(context, workspaceId),
      listEvidence(context, workspaceId),
      listVendors(context, workspaceId),
      listAnswers(context, workspaceId),
    ])
    return { context, workspace, evidence, vendors, answers }
  } catch (error) {
    if (error instanceof TenantAccessError && error.status === 404) notFound()
    throw error
  }
}

export default async function WorkspacePage({ params }: { params: Promise<{ workspaceId: string }> }) {
  const { workspaceId } = await params
  const { context, workspace, evidence, vendors, answers } = await load(workspaceId)

  return (
    <main className="app-shell">
      <header className="app-header">
        <div>
          <Link href="/workspaces" className="eyebrow">← All reviews</Link>
          <h1>{workspace.name}</h1>
        </div>
        <span className="role-chip">{context.role}</span>
      </header>
      <Cockpit
        workspace={workspace}
        initialEvidence={evidence}
        initialVendors={vendors}
        initialAnswers={answers}
        aiEnabled={isDraftConfigured()}
        canEdit={hasRole(context, 'member')}
      />
    </main>
  )
}
