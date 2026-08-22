import Link from 'next/link'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { createWorkspace, listWorkspaces } from '@/lib/db/queries'
import { requireTenant } from '@/lib/session'
import { TenantAccessError } from '@/lib/tenancy'
import { sampleQuestionnaire } from '@/lib/trustEngine'

export const dynamic = 'force-dynamic'

export default async function WorkspacesPage() {
  let context
  try {
    context = await requireTenant()
  } catch (error) {
    if (error instanceof TenantAccessError && error.status === 401) redirect('/sign-in')
    throw error
  }

  const workspaces = await listWorkspaces(context)

  async function create(formData: FormData) {
    'use server'
    const tenant = await requireTenant()
    const name = String(formData.get('name') ?? '').trim()
    if (!name) return
    await createWorkspace(tenant, { name, questionnaire: sampleQuestionnaire })
    revalidatePath('/workspaces')
  }

  return (
    <main className="app-shell">
      <header className="app-header">
        <div>
          <div className="eyebrow">TrustDesk AI</div>
          <h1>Security reviews</h1>
        </div>
        <span className="role-chip">{context.role}</span>
      </header>

      <section className="panel">
        <h2>Start a review</h2>
        <form action={create} className="inline-form">
          <label htmlFor="workspace-name" className="sr-only">Buyer or review name</label>
          <input id="workspace-name" name="name" placeholder="Acme Enterprise Security Review" required maxLength={120} />
          <button type="submit">Create workspace</button>
        </form>
      </section>

      <section className="workspace-list">
        {workspaces.length === 0 && (
          <p className="empty-state">No reviews yet. Create one to start mapping questions to evidence.</p>
        )}
        {workspaces.map((workspace) => (
          <article className="mini-card" key={workspace.id}>
            <div>
              <strong>{workspace.name}</strong>
              <span>updated {new Date(workspace.updatedAt).toLocaleDateString()}</span>
            </div>
            <Link className="ghost-button" href={`/workspaces/${workspace.id}`}>
              Open
            </Link>
          </article>
        ))}
      </section>
    </main>
  )
}
