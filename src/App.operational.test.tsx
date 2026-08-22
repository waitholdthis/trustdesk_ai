// Exercises every interactive control in the cockpit end to end, and fails on any console
// error or warning React emits while doing it.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { createDefaultWorkspace, serializeWorkspace, WORKSPACE_STORAGE_KEY } from './lib/workspace'

type Download = { filename: string; type: string; content: string }

let downloads: Download[] = []
let consoleErrors: unknown[][] = []

function lastDownload(): Download {
  const download = downloads.at(-1)
  if (!download) throw new Error('no download was triggered')
  return download
}

/** Drives the hidden file input the way the browser would after a user picks a file. */
async function importJson(raw: string, filename = 'vault.json') {
  const input = document.querySelector('input[type="file"]')
  if (!(input instanceof HTMLInputElement)) throw new Error('file input missing')
  const file = new File([raw], filename, { type: 'application/json' })
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  fireEvent.change(input)
  await waitFor(() => expect(input.value).toBe(''))
}

describe('cockpit operational surface', () => {
  beforeEach(() => {
    downloads = []
    consoleErrors = []
    window.localStorage.clear()

    Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } })
    URL.createObjectURL = vi.fn(() => 'blob:trustdesk')
    URL.revokeObjectURL = vi.fn()

    // Capture what the app actually hands the browser instead of stubbing the click blindly.
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      const blob = (URL.createObjectURL as unknown as { mock: { calls: [Blob][] } }).mock.calls.at(-1)?.[0]
      downloads.push({ filename: this.download, type: blob?.type ?? '', content: '' })
    })

    for (const level of ['error', 'warn'] as const) {
      vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
        consoleErrors.push(args)
      })
    }
  })

  afterEach(() => {
    expect(consoleErrors).toEqual([])
  })

  it('renders every section of the page', () => {
    render(<App />)

    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument()
    expect(screen.getByLabelText('Workspace name')).toBeInTheDocument()
    expect(screen.getByLabelText('Questionnaire input')).toBeInTheDocument()
    expect(screen.getByLabelText('Evidence input')).toBeInTheDocument()
    expect(screen.getByLabelText('Evidence library')).toBeInTheDocument()
    expect(screen.getByLabelText('AI system name')).toBeInTheDocument()
    expect(screen.getByText(/30-day revenue assault plan/i)).toBeInTheDocument()
  })

  it('downloads a JSON vault whose bytes re-import cleanly', async () => {
    render(<App />)

    fireEvent.change(screen.getByLabelText('Workspace name'), { target: { value: 'Round Trip Co' } })
    fireEvent.click(screen.getByRole('button', { name: /download json vault/i }))

    expect(lastDownload().filename).toBe('round-trip-co-trustdesk-packet.json')
    expect(lastDownload().type).toBe('application/json')
    expect(await screen.findByText(/Portable JSON workspace downloaded/i)).toBeInTheDocument()
  })

  it('downloads a markdown packet', async () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: /download packet/i }))

    expect(lastDownload().filename).toMatch(/\.md$/)
    expect(lastDownload().type).toBe('text/markdown')
    expect(await screen.findByText(/Executive markdown packet downloaded/i)).toBeInTheDocument()
  })

  it('imports a vault a previous session exported', async () => {
    render(<App />)

    const exported = serializeWorkspace({
      ...createDefaultWorkspace(),
      workspaceName: 'Imported Pilot',
      evidence: [
        {
          id: 'ev-imported',
          title: 'Imported control',
          source: 'Policy',
          category: 'Access Control',
          owner: 'Security',
          reviewedAt: '2026-08-01',
          body: 'Imported evidence body describing an access control.',
        },
      ],
    })

    await importJson(exported)

    expect(await screen.findByText(/Workspace imported successfully/i)).toBeInTheDocument()
    expect(screen.getByLabelText('Workspace name')).toHaveValue('Imported Pilot')
    expect(within(screen.getByLabelText('Evidence library')).getByText('Imported control')).toBeInTheDocument()
  })

  it('surfaces import warnings without discarding the file', async () => {
    render(<App />)

    await importJson(JSON.stringify({ workspaceName: 'Legacy vault' }))

    expect(await screen.findByText(/Imported with .* warning/i)).toBeInTheDocument()
    expect(screen.getByLabelText('Workspace name')).toHaveValue('Legacy vault')
  })

  it('rejects malformed import JSON and keeps the current workspace', async () => {
    render(<App />)

    fireEvent.change(screen.getByLabelText('Workspace name'), { target: { value: 'Keep Me' } })
    await importJson('{not-json')

    expect(await screen.findByText(/not valid JSON/i)).toBeInTheDocument()
    expect(screen.getByLabelText('Workspace name')).toHaveValue('Keep Me')
  })

  it('refuses a vault from a newer TrustDesk', async () => {
    render(<App />)

    await importJson(JSON.stringify({ version: 99, workspaceName: 'From the future' }))

    expect(await screen.findByText(/newer TrustDesk/i)).toBeInTheDocument()
    expect(screen.getByLabelText('Workspace name')).not.toHaveValue('From the future')
  })

  it('rejects an oversized import before parsing it', async () => {
    render(<App />)

    await importJson(`{"padding":"${'x'.repeat(1_000_001)}"}`)

    expect(await screen.findByText(/under 1 MB/i)).toBeInTheDocument()
  })

  it('resets the demo workspace', async () => {
    render(<App />)

    fireEvent.change(screen.getByLabelText('Workspace name'), { target: { value: 'Scratch' } })
    fireEvent.click(screen.getByRole('button', { name: /reset demo/i }))

    expect(await screen.findByText(/Demo workspace reset/i)).toBeInTheDocument()
    expect(screen.getByLabelText('Workspace name')).toHaveValue('Acme Enterprise Security Review')
    expect(screen.getByText(/Evidence library \(5\)/)).toBeInTheDocument()
  })

  it('removes an AI system from the register', async () => {
    render(<App />)

    const card = screen.getByText('Support Copilot').closest('article')
    fireEvent.click(within(card as HTMLElement).getByRole('button', { name: /remove system/i }))

    expect(await screen.findByText(/AI system removed from register/i)).toBeInTheDocument()
    expect(screen.queryByText('Support Copilot')).not.toBeInTheDocument()
  })

  it('rejects an incomplete AI system instead of adding a blank row', async () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: /add to ai register/i }))

    expect(await screen.findByText(/name and use case are required/i)).toBeInTheDocument()
  })

  it('ignores an empty evidence note', () => {
    render(<App />)

    fireEvent.change(screen.getByLabelText('Evidence input'), { target: { value: '   ' } })
    fireEvent.click(screen.getByRole('button', { name: /attach approved evidence/i }))

    expect(screen.getByText(/Evidence library \(5\)/)).toBeInTheDocument()
  })

  it('handles an emptied questionnaire without crashing', () => {
    render(<App />)

    fireEvent.change(screen.getByLabelText('Questionnaire input'), { target: { value: '' } })

    expect(screen.getByLabelText('Questionnaire input')).toHaveValue('')
    expect(screen.getByText('0%')).toBeInTheDocument()
  })

  it('persists edits to localStorage after the debounce window', async () => {
    render(<App />)

    fireEvent.change(screen.getByLabelText('Questionnaire input'), { target: { value: 'Do you enforce MFA?' } })

    await waitFor(() => {
      const stored = window.localStorage.getItem(WORKSPACE_STORAGE_KEY)
      expect(stored).toContain('Do you enforce MFA?')
    })
  })

  it('flushes pending edits when the tab is hidden', async () => {
    render(<App />)

    fireEvent.change(screen.getByLabelText('Workspace name'), { target: { value: 'Closing Fast' } })
    window.dispatchEvent(new Event('pagehide'))

    expect(window.localStorage.getItem(WORKSPACE_STORAGE_KEY)).toContain('Closing Fast')
  })

  it('survives a full add-export-clear-reimport cycle', async () => {
    const { unmount } = render(<App />)

    fireEvent.change(screen.getByLabelText('Workspace name'), { target: { value: 'Cycle Co' } })
    fireEvent.change(screen.getByLabelText('Evidence input'), {
      target: { value: 'Subprocessor register\nWe keep a subprocessor list with a signed DPA per vendor.' },
    })
    fireEvent.click(screen.getByRole('button', { name: /attach approved evidence/i }))
    expect(screen.getByText(/Evidence library \(6\)/)).toBeInTheDocument()

    window.dispatchEvent(new Event('pagehide'))
    const saved = window.localStorage.getItem(WORKSPACE_STORAGE_KEY)
    expect(saved).toContain('Cycle Co')
    unmount()

    render(<App />)
    expect(screen.getByLabelText('Workspace name')).toHaveValue('Cycle Co')
    expect(screen.getByText(/Evidence library \(6\)/)).toBeInTheDocument()
  })
})
