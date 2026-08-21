// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { WORKSPACE_STORAGE_KEY } from './lib/workspace'

describe('App product cockpit', () => {
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  beforeEach(() => {
    window.localStorage.clear()
    Object.assign(navigator, {
      clipboard: {
        writeText: vi.fn().mockResolvedValue(undefined),
      },
    })
    URL.createObjectURL = vi.fn(() => 'blob:trustdesk')
    URL.revokeObjectURL = vi.fn()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
  })

  it('persists a named local workspace and exports a response packet', async () => {
    render(<App />)

    fireEvent.change(screen.getByLabelText('Workspace name'), { target: { value: 'Northwind Enterprise Review' } })
    fireEvent.click(screen.getByRole('button', { name: /copy response packet/i }))

    expect(await screen.findByText(/Response packet copied to clipboard/i)).toBeTruthy()
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(expect.stringContaining('TrustDesk AI Response Packet'))
    expect(window.localStorage.getItem(WORKSPACE_STORAGE_KEY)).toContain('Northwind Enterprise Review')
  })

  it('falls back to a markdown download when clipboard access is blocked', async () => {
    Object.assign(navigator, {
      clipboard: {
        writeText: vi.fn().mockRejectedValue(new Error('denied')),
      },
    })

    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: /copy response packet/i }))

    expect(await screen.findByText(/Markdown packet downloaded instead/i)).toBeTruthy()
    expect(URL.createObjectURL).toHaveBeenCalledWith(expect.any(Blob))
  })

  it('adds evidence and moves vendor-risk questionnaire answers from blocked to ready', () => {
    render(<App />)

    expect(screen.getAllByText(/blocked by proof/i)[0].previousSibling?.textContent).toBe('1')
    fireEvent.change(screen.getByLabelText('Evidence input'), {
      target: {
        value: 'Subprocessor register\nWe maintain a current subprocessor list and vendor review cadence with DPAs for all critical vendors.',
      },
    })
    fireEvent.click(screen.getByRole('button', { name: /attach approved evidence/i }))

    expect(screen.getByText(/Attached evidence: Subprocessor register/i)).toBeTruthy()
    expect(screen.getAllByText(/blocked by proof/i)[0].previousSibling?.textContent).toBe('0')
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
    expect(within(card as HTMLElement).getByText(/Customer-data training opt-out confirmation/i)).toBeTruthy()
  })
})
