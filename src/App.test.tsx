import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { createDefaultWorkspace, serializeWorkspace, WORKSPACE_STORAGE_KEY } from './lib/workspace'

function metricValue(label: RegExp): string | undefined {
  return screen.getAllByText(label)[0]?.previousSibling?.textContent ?? undefined
}

describe('App product cockpit', () => {
  beforeEach(() => {
    window.localStorage.clear()
    Object.assign(navigator, {
      clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
    })
    URL.createObjectURL = vi.fn(() => 'blob:trustdesk')
    URL.revokeObjectURL = vi.fn()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
  })

  it('persists a named local workspace and exports a response packet', async () => {
    render(<App />)

    fireEvent.change(screen.getByLabelText('Workspace name'), { target: { value: 'Northwind Enterprise Review' } })
    fireEvent.click(screen.getByRole('button', { name: /copy response packet/i }))

    expect(await screen.findByText(/Response packet copied to clipboard/i)).toBeInTheDocument()
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(expect.stringContaining('TrustDesk AI Response Packet'))
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(expect.stringContaining('AI Governance Register'))
    // The write is debounced, so wait for it rather than assuming it already landed.
    await waitFor(() => expect(window.localStorage.getItem(WORKSPACE_STORAGE_KEY)).toContain('Northwind Enterprise Review'))
  })

  it('falls back to a markdown download when clipboard access is blocked', async () => {
    Object.assign(navigator, {
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
    })

    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: /copy response packet/i }))

    expect(await screen.findByText(/Markdown packet downloaded instead/i)).toBeInTheDocument()
    expect(URL.createObjectURL).toHaveBeenCalledWith(expect.any(Blob))
  })

  it('adds evidence and moves vendor-risk questionnaire answers from blocked to ready', () => {
    render(<App />)

    expect(metricValue(/blocked by proof/i)).toBe('1')
    fireEvent.change(screen.getByLabelText('Evidence input'), {
      target: {
        value: 'Subprocessor register\nWe maintain a current subprocessor list and vendor review cadence with DPAs for all critical vendors.',
      },
    })
    fireEvent.click(screen.getByRole('button', { name: /attach approved evidence/i }))

    expect(screen.getByText(/Attached evidence: Subprocessor register/i)).toBeInTheDocument()
    expect(metricValue(/blocked by proof/i)).toBe('0')
  })

  it('never drafts an unsupported "Yes" for a question the evidence does not cover', () => {
    render(<App />)

    fireEvent.change(screen.getByLabelText('Questionnaire input'), {
      target: { value: 'Do you allow customers to bring their own encryption keys (BYOK)?' },
    })

    const card = screen.getByRole('heading', { name: /bring their own encryption keys/i }).closest('article')
    expect(card).toBeTruthy()
    expect(within(card as HTMLElement).getByText(/not in evidence: byok/i)).toBeInTheDocument()
    expect(within(card as HTMLElement).queryByText(/^Yes\./)).not.toBeInTheDocument()
    expect(within(card as HTMLElement).getByText(/confirm accuracy before sending/i)).toBeInTheDocument()
  })

  it('adds an AI system to the governance register and scores missing controls', () => {
    render(<App />)

    fireEvent.change(screen.getByLabelText('AI system name'), { target: { value: 'Proposal Writer' } })
    fireEvent.change(screen.getByLabelText('AI system owner'), { target: { value: 'Revenue Ops' } })
    fireEvent.change(screen.getByLabelText('AI system use case'), {
      target: { value: 'Drafts customer-facing proposal text from CRM and call notes.' },
    })
    fireEvent.change(screen.getByLabelText('Data sensitivity'), { target: { value: 'high' } })
    fireEvent.click(screen.getByLabelText('EU exposure'))
    fireEvent.click(screen.getByLabelText('Customer impact'))
    fireEvent.click(screen.getByRole('button', { name: /add to ai register/i }))

    const card = screen.getByText('Proposal Writer').closest('article')
    expect(card).toBeTruthy()
    expect(within(card as HTMLElement).getAllByText(/DPA \/ vendor contract evidence/i).length).toBeGreaterThan(0)
    expect(within(card as HTMLElement).getByText(/Customer-data training opt-out confirmation/i)).toBeInTheDocument()
  })

  it('keeps every evidence record removable, not just the first eight', async () => {
    const workspace = {
      ...createDefaultWorkspace(),
      evidence: Array.from({ length: 12 }, (_, index) => ({
        id: `ev-${index}`,
        title: `Control ${index}`,
        source: 'Policy',
        category: 'Access Control',
        owner: 'Security',
        reviewedAt: '2026-08-01',
        body: `Unique control body number ${index}.`,
      })),
    }
    window.localStorage.setItem(WORKSPACE_STORAGE_KEY, serializeWorkspace(workspace))

    render(<App />)

    const library = screen.getByLabelText('Evidence library')
    expect(within(library).getByText('Control 11')).toBeInTheDocument()

    const lastCard = within(library).getByText('Control 11').closest('article')
    fireEvent.click(within(lastCard as HTMLElement).getByRole('button', { name: /remove/i }))

    expect(within(library).queryByText('Control 11')).not.toBeInTheDocument()
    expect(screen.getByText(/Evidence library \(11\)/)).toBeInTheDocument()
  })

  it('keeps a cleared evidence library empty across a reload', async () => {
    const cleared = { ...createDefaultWorkspace(), evidence: [], aiVendors: [] }
    window.localStorage.setItem(WORKSPACE_STORAGE_KEY, serializeWorkspace(cleared))

    render(<App />)

    expect(screen.getByText(/Evidence library \(0\)/)).toBeInTheDocument()
    expect(screen.getByText(/No evidence attached/i)).toBeInTheDocument()
  })

  it('still boots when localStorage is unavailable', () => {
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    const removeItem = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('blocked')
    })

    expect(() => render(<App />)).not.toThrow()
    expect(screen.getAllByText(/Browser storage is unavailable/i).length).toBeGreaterThan(0)
    expect(removeItem).not.toHaveBeenCalled()
    getItem.mockRestore()
  })

  it('reports a corrupted vault without wiping it', () => {
    window.localStorage.setItem(WORKSPACE_STORAGE_KEY, '{not-json')

    render(<App />)

    expect(screen.getByText(/not valid JSON/i)).toBeInTheDocument()
    expect(window.localStorage.getItem(WORKSPACE_STORAGE_KEY)).toBe('{not-json')
  })
})
