// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import CEOHRWorkUpdatesCard from './CEOHRWorkUpdatesCard.jsx'

vi.mock('../../../../services/api/index.js', () => ({
  hrOpsApi: {
    getDirectives: vi.fn(),
    getWorkUpdates: vi.fn(),
    getBlockers: vi.fn(),
    getCEOWorkload: vi.fn(),
    getCompletionEvidence: vi.fn(),
    downloadEvidence: vi.fn(),
  },
}))

vi.mock('../../../../services/api/employee.api.js', () => ({
  getEmployees: vi.fn(),
}))

import { hrOpsApi } from '../../../../services/api/index.js'
import { getEmployees } from '../../../../services/api/employee.api.js'

afterEach(cleanup)

describe('CEOHRWorkUpdatesCard (C-01 & Real Backend Contract Shapes)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getEmployees.mockResolvedValue({
      count: 1,
      next: null,
      previous: null,
      results: [{ id: 14, first_name: 'Rohit', last_name: 'Sharma', username: 'rsharma', role: 'HR' }],
    })
    // Matches actual backend GET /hr-ops/work-updates/ root shape (no root today_summary, tomorrow_plan, employee_name)
    // and non-chronological history sorted by UTC recorded_at with `reason`
    hrOpsApi.getWorkUpdates.mockResolvedValue([
      {
        id: 1,
        employee_id: 14,
        local_date: '2026-12-01',
        late: false,
        history: [
          {
            id: 10,
            kind: 'SUBMISSION',
            parent_id: null,
            recorded_at: '2026-12-01T08:30:00Z',
            today_summary: 'Initial HR submission summary',
            tomorrow_plan: 'Initial tomorrow plan',
            reason: '',
            directive_progress: [
              { directive_id: 3, percentage: 50, work_summary: 'Half done', next_action: 'Finish tomorrow' },
            ],
          },
          {
            id: 11,
            kind: 'AMENDMENT',
            parent_id: 10,
            recorded_at: '2026-12-01T12:45:00Z',
            today_summary: 'Latest amended HR summary',
            tomorrow_plan: 'Updated next day plan',
            reason: 'Added EOD audit signoff',
            directive_progress: [
              { directive_id: 3, percentage: 90, work_summary: 'Nearly complete', next_action: 'Submit final proof' },
            ],
          },
        ],
      },
    ])
    hrOpsApi.getBlockers.mockResolvedValue([])
    hrOpsApi.getCEOWorkload.mockResolvedValue([])
  })

  it('derives CEO feed, details modal, previous revisions, and employee lookup from history & getEmployees without root assumptions', async () => {
    hrOpsApi.getDirectives.mockResolvedValue([
      { id: 1, title: 'D1', status: 'ASSIGNED', latest_completion_request: null },
      { id: 2, title: 'D2', status: 'ACCEPTED', latest_completion_request: null },
      {
        id: 3,
        title: 'D3 Complete Audit',
        status: 'IN_PROGRESS',
        latest_completion_request: {
          id: 77,
          requested_at: '2026-12-01T18:30:00+05:30',
          decision: null,
        },
      },
      { id: 4, title: 'D4', status: 'CLARIFICATION_REQUESTED', latest_completion_request: null },
      { id: 5, title: 'D5', status: 'REOPENED', latest_completion_request: null },
      { id: 6, title: 'D6', status: 'COMPLETED', latest_completion_request: { id: 88, decision: 'APPROVED' } },
    ])
    hrOpsApi.getCompletionEvidence.mockResolvedValue([
      { id: 91, original_name: 'ceo-evidence-file.pdf' },
    ])
    const blob = new Blob(['ceo-proof'], { type: 'application/pdf' })
    hrOpsApi.downloadEvidence.mockResolvedValue(blob)

    const origCreateObjectURL = window.URL.createObjectURL
    const origRevokeObjectURL = window.URL.revokeObjectURL
    window.URL.createObjectURL = vi.fn(() => 'blob:ceo-url')
    window.URL.revokeObjectURL = vi.fn()

    render(<CEOHRWorkUpdatesCard />)

    await waitFor(() => {
      // Total Directives = 6, Active = 4 (excludes REOPENED and COMPLETED)
      expect(screen.getByText('Active').parentElement.textContent).toContain('4')
      expect(screen.getByText('2026-12-01')).toBeDefined()
      expect(screen.getByText(/Rohit Sharma/)).toBeDefined()
      expect(screen.getByText('Latest amended HR summary')).toBeDefined()
      expect(screen.getByText('Submit final proof')).toBeDefined()
    })

    // Open Work Update Details modal and verify history + previous revisions + directive_progress
    fireEvent.click(screen.getByRole('button', { name: /View Details/i }))
    await waitFor(() => {
      expect(screen.getByText('HR Work Update Details')).toBeDefined()
      expect(screen.getByText('Updated next day plan')).toBeDefined()
      expect(screen.getByText('Added EOD audit signoff')).toBeDefined()
      expect(screen.getByText('D3 Complete Audit')).toBeDefined()
      expect(screen.getByText('90%')).toBeDefined()
      expect(screen.getByText(/Previous Revisions \(1\)/i)).toBeDefined()
      expect(screen.getByText('Initial HR submission summary')).toBeDefined()
    })
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))

    // Switch to Directives tab and verify latest_completion_request.id + decision + original_name download
    fireEvent.click(screen.getByRole('button', { name: /Assigned Directives \(6\)/i }))
    await waitFor(() => {
      expect(screen.getByText('Completion: PENDING')).toBeDefined()
      expect(screen.getByText('Completion: APPROVED')).toBeDefined()
      expect(screen.getAllByRole('button', { name: 'Evidence' }).length).toBe(2)
    })

    fireEvent.click(screen.getAllByRole('button', { name: 'Evidence' })[0])
    await waitFor(() => {
      expect(hrOpsApi.getCompletionEvidence).toHaveBeenCalledWith(77)
      expect(screen.getByText('ceo-evidence-file.pdf')).toBeDefined()
    })

    const anchorClickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    fireEvent.click(screen.getByRole('button', { name: 'Download' }))
    await waitFor(() => {
      expect(hrOpsApi.downloadEvidence).toHaveBeenCalledWith(91)
      expect(anchorClickSpy).toHaveBeenCalled()
    })

    anchorClickSpy.mockRestore()
    window.URL.createObjectURL = origCreateObjectURL
    window.URL.revokeObjectURL = origRevokeObjectURL
  })

  it('fetches paginated HR users and resolves first_name + last_name, username fallback, and missing employee fallback', async () => {
    getEmployees.mockImplementation(async ({ page } = {}) => {
      if (page === 2) {
        return {
          count: 2,
          next: null,
          previous: '/api/v1/users/?page=1&role=HR',
          results: [{ id: 15, first_name: '', last_name: '', username: 'priya.hr', role: 'HR' }],
        }
      }
      return {
        count: 2,
        next: '/api/v1/users/?page=2&role=HR',
        previous: null,
        results: [{ id: 14, first_name: 'Rohit', last_name: 'Sharma', username: 'rsharma', role: 'HR' }],
      }
    })
    hrOpsApi.getDirectives.mockResolvedValue([])
    hrOpsApi.getWorkUpdates.mockResolvedValue([
      {
        id: 1,
        employee_id: 14,
        local_date: '2026-12-01',
        late: false,
        history: [{ id: 10, recorded_at: '2026-12-01T08:00:00Z', today_summary: 'Update A', directive_progress: [] }],
      },
      {
        id: 2,
        employee_id: 15,
        local_date: '2026-12-01',
        late: false,
        history: [{ id: 11, recorded_at: '2026-12-01T09:00:00Z', today_summary: 'Update B', directive_progress: [] }],
      },
      {
        id: 3,
        employee_id: 99,
        local_date: '2026-12-01',
        late: false,
        history: [{ id: 12, recorded_at: '2026-12-01T10:00:00Z', today_summary: 'Update C', directive_progress: [] }],
      },
    ])

    render(<CEOHRWorkUpdatesCard />)

    await waitFor(() => {
      expect(getEmployees).toHaveBeenCalledWith({ page: 1, role: 'HR' })
      expect(getEmployees).toHaveBeenCalledWith({ page: 2, role: 'HR' })
      expect(screen.getByText(/Rohit Sharma/)).toBeDefined()
      expect(screen.getByText(/priya\.hr/)).toBeDefined()
      expect(screen.getByText(/HR #99/)).toBeDefined()
    })

    // Also verify Assign Directive dropdown lists HR users from both pages
    fireEvent.click(screen.getByRole('button', { name: /Assign Directive to HR/i }))
    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'Rohit Sharma' })).toBeDefined()
      expect(screen.getByRole('option', { name: 'priya.hr' })).toBeDefined()
    })
  })

  it('falls back safely to HR #<id> when getEmployees API fails', async () => {
    getEmployees.mockRejectedValue(new Error('Network error'))
    hrOpsApi.getDirectives.mockResolvedValue([
      { id: 1, title: 'Fallback Dir', status: 'ASSIGNED', owner_id: 14, latest_completion_request: null },
    ])

    render(<CEOHRWorkUpdatesCard />)

    await waitFor(() => {
      expect(screen.getByText(/HR #14/)).toBeDefined()
      expect(screen.getByText('Latest amended HR summary')).toBeDefined()
    })
  })
})
