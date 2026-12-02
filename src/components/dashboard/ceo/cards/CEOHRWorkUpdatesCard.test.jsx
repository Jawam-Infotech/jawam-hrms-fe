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
      results: [{ id: 14, name: 'HR Rohit', role: 'HR' }],
    })
    // Matches actual backend GET /hr-ops/work-updates/ root shape (no root today_summary, tomorrow_plan, employee_name)
    // and non-chronological history sorted by recorded_at
    hrOpsApi.getWorkUpdates.mockResolvedValue([
      {
        id: 1,
        employee_id: 14,
        local_date: '2026-12-01',
        late: false,
        history: [
          {
            id: 10,
            recorded_at: '2026-12-01T14:00:00+05:30',
            today_summary: 'Initial HR submission summary',
            tomorrow_plan: 'Initial tomorrow plan',
            directive_progress: [
              { directive_id: 3, percentage: 50, work_summary: 'Half done', next_action: 'Finish tomorrow' },
            ],
          },
          {
            id: 11,
            recorded_at: '2026-12-01T18:15:00+05:30',
            today_summary: 'Latest amended HR summary',
            tomorrow_plan: 'Updated next day plan',
            amendment_reason: 'Added EOD audit signoff',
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
      expect(screen.getByText(/HR Rohit/)).toBeDefined()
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
})
