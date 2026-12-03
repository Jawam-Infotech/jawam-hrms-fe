// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import WorkUpdate from './WorkUpdate.jsx'

vi.mock('../../layouts/DashboardLayout', () => ({
  default: ({ children }) => <div data-testid="dashboard-layout">{children}</div>,
}))

vi.mock('../../services/api/index.js', () => ({
  hrOpsApi: {
    getDirectives: vi.fn(),
    getWorkItems: vi.fn(),
    getWorkUpdates: vi.fn(),
    createWorkItem: vi.fn(),
    submitWorkUpdate: vi.fn(),
    amendWorkUpdate: vi.fn(),
    actOnDirective: vi.fn(),
    actOnWorkItem: vi.fn(),
    requestDirectiveCompletion: vi.fn(),
    getCompletionEvidence: vi.fn(),
    downloadEvidence: vi.fn(),
  },
  timesheetApi: {
    getEmployeeDashboard: vi.fn(),
  },
}))

import { hrOpsApi, timesheetApi } from '../../services/api/index.js'

afterEach(cleanup)

describe('WorkUpdate Page (C-01 Live HR Ops API Integration)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    timesheetApi.getEmployeeDashboard.mockResolvedValue({ date: '2026-12-01' })
    hrOpsApi.getDirectives.mockResolvedValue([
      {
        id: 9,
        title: 'Complete Q4 Audit',
        domain: 'HR',
        priority: 'HIGH',
        status: 'ASSIGNED',
        guidance: 'Finalize all records',
        due_date: '2026-12-15',
      },
    ])
    hrOpsApi.getWorkItems.mockResolvedValue([
      {
        id: 4,
        title: 'Improve HR Onboarding',
        description: 'Streamline checklist',
        status: 'ACTIVE',
      },
    ])
    hrOpsApi.getWorkUpdates.mockResolvedValue([])
  })

  it('loads directives, work items, and work updates from server APIs instead of localStorage', async () => {
    render(<WorkUpdate />)

    await waitFor(() => {
      expect(hrOpsApi.getDirectives).toHaveBeenCalledTimes(1)
      expect(hrOpsApi.getWorkItems).toHaveBeenCalledTimes(1)
      expect(hrOpsApi.getWorkUpdates).toHaveBeenCalledTimes(1)
      expect(screen.getByText('Complete Q4 Audit')).toBeDefined()
    })

    // Accept an ASSIGNED directive
    hrOpsApi.actOnDirective.mockResolvedValue({ status: 'ACCEPTED' })
    fireEvent.click(screen.getByRole('button', { name: 'Accept' }))
    await waitFor(() => {
      expect(hrOpsApi.actOnDirective).toHaveBeenCalledWith(9, 'accept')
    })

    // Switch to Work Items tab and verify work item renders
    fireEvent.click(screen.getByRole('button', { name: /HR Work Items/i }))
    await waitFor(() => {
      expect(screen.getByText('Improve HR Onboarding')).toBeDefined()
    })
  })

  it('submits and amends progress entries for every active directive including CLARIFICATION_REQUESTED', async () => {
    hrOpsApi.getDirectives.mockResolvedValue([
      {
        id: 9,
        title: 'Complete Q4 Audit',
        domain: 'HR',
        priority: 'HIGH',
        status: 'IN_PROGRESS',
        guidance: 'Finalize records',
      },
      {
        id: 10,
        title: 'Policy Handbook Update',
        domain: 'HR',
        priority: 'MEDIUM',
        status: 'CLARIFICATION_REQUESTED',
        guidance: 'Clarify leave carryover rules',
      },
      {
        id: 11,
        title: 'Archived Policy Task',
        domain: 'HR',
        priority: 'LOW',
        status: 'COMPLETED',
        guidance: 'Done',
      },
    ])
    hrOpsApi.submitWorkUpdate.mockResolvedValue({ date: '2026-12-01', late: false })
    hrOpsApi.amendWorkUpdate.mockResolvedValue({ date: '2026-12-01', late: false })

    render(<WorkUpdate />)

    await waitFor(() => {
      expect(screen.getByText('Complete Q4 Audit')).toBeDefined()
      expect(screen.getByText('Policy Handbook Update')).toBeDefined()
    })

    // Open daily update modal
    fireEvent.click(screen.getByRole('button', { name: /\+ Submit Daily Update/i }))

    await waitFor(() => {
      expect(screen.getByText(/Active Directive Progress Entries \(2\)/i)).toBeDefined()
    })

    fireEvent.change(screen.getByLabelText("Today's Summary"), {
      target: { value: 'Worked on both active HR directives' },
    })
    fireEvent.change(screen.getByLabelText('Percentage for Complete Q4 Audit'), { target: { value: '60' } })
    fireEvent.change(screen.getByLabelText('Work summary for Complete Q4 Audit'), {
      target: { value: 'Audited 60% of files' },
    })
    fireEvent.change(screen.getByLabelText('Percentage for Policy Handbook Update'), { target: { value: '35' } })
    fireEvent.change(screen.getByLabelText('Work summary for Policy Handbook Update'), {
      target: { value: 'Drafted clarification points' },
    })

    fireEvent.click(screen.getByRole('button', { name: 'Submit Update' }))

    await waitFor(() => {
      expect(hrOpsApi.submitWorkUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          date: '2026-12-01',
          today_summary: 'Worked on both active HR directives',
          progress_entries: [
            {
              directive_id: 9,
              percentage: 60,
              work_summary: 'Audited 60% of files',
              next_action: '',
            },
            {
              directive_id: 10,
              percentage: 35,
              work_summary: 'Drafted clarification points',
              next_action: '',
            },
          ],
        })
      )
    })

    // Amend Daily Update also includes both active directives (including CLARIFICATION_REQUESTED)
    fireEvent.click(screen.getByRole('button', { name: /Amend Daily Update/i }))
    await waitFor(() => {
      expect(screen.getByText(/Active Directive Progress Entries \(2\)/i)).toBeDefined()
    })
    fireEvent.change(screen.getByLabelText("Today's Summary"), {
      target: { value: 'Amended summary across active directives' },
    })
    fireEvent.change(screen.getByLabelText('Work summary for Complete Q4 Audit'), {
      target: { value: 'Audited 75% of files' },
    })
    fireEvent.change(screen.getByLabelText('Work summary for Policy Handbook Update'), {
      target: { value: 'Updated clarification response' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Amend Update' }))

    await waitFor(() => {
      expect(hrOpsApi.amendWorkUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          progress_entries: [
            expect.objectContaining({ directive_id: 9, work_summary: 'Audited 75% of files' }),
            expect.objectContaining({ directive_id: 10, work_summary: 'Updated clarification response' }),
          ],
        })
      )
    })
  })

  it('reads dir.latest_completion_request?.id & decision after completion-request reload and uses original_name for evidence download', async () => {
    hrOpsApi.getDirectives
      .mockResolvedValueOnce([
        {
          id: 9,
          title: 'Complete Q4 Audit',
          domain: 'HR',
          priority: 'HIGH',
          status: 'IN_PROGRESS',
          guidance: 'Finalize all records',
          due_date: '2026-12-15',
          latest_completion_request: null,
        },
      ])
      .mockResolvedValue([
        {
          id: 9,
          title: 'Complete Q4 Audit',
          domain: 'HR',
          priority: 'HIGH',
          status: 'REOPENED',
          guidance: 'Finalize all records',
          due_date: '2026-12-15',
          latest_completion_request: {
            id: 55,
            requested_at: '2026-12-01T14:00:00+05:30',
            decision: 'REOPENED',
          },
        },
      ])
    hrOpsApi.requestDirectiveCompletion.mockResolvedValue({
      id: 55,
      status: 'PENDING',
    })
    hrOpsApi.getCompletionEvidence.mockResolvedValue([
      { id: 12, original_name: 'q4-audit-proof.pdf' },
    ])
    const blob = new Blob(['pdf-content'], { type: 'application/pdf' })
    hrOpsApi.downloadEvidence.mockResolvedValue(blob)

    const origCreateObjectURL = window.URL.createObjectURL
    const origRevokeObjectURL = window.URL.revokeObjectURL
    window.URL.createObjectURL = vi.fn(() => 'blob:mock-url')
    window.URL.revokeObjectURL = vi.fn()

    const { unmount } = render(<WorkUpdate />)

    await waitFor(() => {
      expect(screen.getByText('Complete Q4 Audit')).toBeDefined()
    })

    // Before completion-request, no Evidence button exists
    expect(screen.queryByRole('button', { name: 'Evidence' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Request Completion' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))

    await waitFor(() => {
      expect(hrOpsApi.requestDirectiveCompletion).toHaveBeenCalledWith(9, { summary: '', files: [] })
      expect(screen.getByRole('button', { name: 'Evidence' })).toBeDefined()
      expect(screen.getByText('Completion: REOPENED')).toBeDefined()
    })

    // Simulate full page reload: fresh render reads dir.latest_completion_request?.id from GET /hr-ops/directives/
    unmount()
    render(<WorkUpdate />)
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Evidence' })).toBeDefined()
    })

    fireEvent.click(screen.getByRole('button', { name: 'Evidence' }))

    await waitFor(() => {
      expect(hrOpsApi.getCompletionEvidence).toHaveBeenCalledWith(55)
      expect(screen.getByText('q4-audit-proof.pdf')).toBeDefined()
    })

    const anchorClickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    fireEvent.click(screen.getByRole('button', { name: 'Download' }))

    await waitFor(() => {
      expect(hrOpsApi.downloadEvidence).toHaveBeenCalledWith(12)
      expect(anchorClickSpy).toHaveBeenCalled()
    })

    anchorClickSpy.mockRestore()
    window.URL.createObjectURL = origCreateObjectURL
    window.URL.revokeObjectURL = origRevokeObjectURL
  })

  it('separates directive actions cleanly for ASSIGNED Clarify, REOPENED, and terminal statuses (HIGH-2)', async () => {
    hrOpsApi.getDirectives.mockResolvedValue([
      { id: 1, title: 'Assigned Dir', status: 'ASSIGNED', latest_completion_request: null },
      { id: 7, title: 'Accepted Dir', status: 'ACCEPTED', latest_completion_request: null },
      { id: 8, title: 'InProgress Dir', status: 'IN_PROGRESS', latest_completion_request: null },
      { id: 2, title: 'Clarify Dir', status: 'CLARIFICATION_REQUESTED', latest_completion_request: null },
      { id: 3, title: 'Reopened Dir', status: 'REOPENED', latest_completion_request: { id: 44, decision: 'REOPENED' } },
      { id: 4, title: 'Completed Dir', status: 'COMPLETED', latest_completion_request: { id: 45, decision: 'APPROVED' } },
      { id: 5, title: 'Cancelled Dir', status: 'CANCELLED', latest_completion_request: null },
      { id: 6, title: 'Archived Dir', status: 'ARCHIVED', latest_completion_request: null },
    ])

    const { within } = await import('@testing-library/react')
    render(<WorkUpdate />)

    await waitFor(() => {
      expect(screen.getByText('Reopened Dir')).toBeDefined()
    })

    const cardFor = (title) => screen.getByText(title).closest('.rounded-\\[24px\\]')

    // ASSIGNED: Accept, Log Update, Clarify, Cancel Request (no Request Completion)
    const assigned = within(cardFor('Assigned Dir'))
    expect(assigned.getByRole('button', { name: 'Accept' })).toBeDefined()
    expect(assigned.getByRole('button', { name: 'Log Update' })).toBeDefined()
    expect(assigned.getByRole('button', { name: 'Clarify' })).toBeDefined()
    expect(assigned.getByRole('button', { name: 'Cancel Request' })).toBeDefined()
    expect(assigned.queryByRole('button', { name: 'Request Completion' })).toBeNull()

    // ACCEPTED & IN_PROGRESS: Log Update, Request Completion, Cancel Request (NO Clarify, NO Accept)
    for (const activeTitle of ['Accepted Dir', 'InProgress Dir']) {
      const card = within(cardFor(activeTitle))
      expect(card.getByRole('button', { name: 'Log Update' })).toBeDefined()
      expect(card.getByRole('button', { name: 'Request Completion' })).toBeDefined()
      expect(card.getByRole('button', { name: 'Cancel Request' })).toBeDefined()
      expect(card.queryByRole('button', { name: 'Clarify' })).toBeNull()
      expect(card.queryByRole('button', { name: 'Accept' })).toBeNull()
    }

    // CLARIFICATION_REQUESTED: Log Update, Cancel Request (NO Clarify, NO Request Completion)
    const clarify = within(cardFor('Clarify Dir'))
    expect(clarify.getByRole('button', { name: 'Log Update' })).toBeDefined()
    expect(clarify.getByRole('button', { name: 'Cancel Request' })).toBeDefined()
    expect(clarify.queryByRole('button', { name: 'Clarify' })).toBeNull()
    expect(clarify.queryByRole('button', { name: 'Request Completion' })).toBeNull()

    // REOPENED: Request Completion + Cancel Request + Evidence (NO Log Update, Clarify, or Accept)
    const reopened = within(cardFor('Reopened Dir'))
    expect(reopened.getByRole('button', { name: 'Request Completion' })).toBeDefined()
    expect(reopened.getByRole('button', { name: 'Cancel Request' })).toBeDefined()
    expect(reopened.getByRole('button', { name: 'Evidence' })).toBeDefined()
    expect(reopened.queryByRole('button', { name: 'Log Update' })).toBeNull()
    expect(reopened.queryByRole('button', { name: 'Clarify' })).toBeNull()
    expect(reopened.queryByRole('button', { name: 'Accept' })).toBeNull()

    // Terminal statuses (COMPLETED, CANCELLED, ARCHIVED): no mutation action buttons
    for (const termTitle of ['Completed Dir', 'Cancelled Dir', 'Archived Dir']) {
      const term = within(cardFor(termTitle))
      expect(term.queryByRole('button', { name: 'Accept' })).toBeNull()
      expect(term.queryByRole('button', { name: 'Log Update' })).toBeNull()
      expect(term.queryByRole('button', { name: 'Clarify' })).toBeNull()
      expect(term.queryByRole('button', { name: 'Request Completion' })).toBeNull()
      expect(term.queryByRole('button', { name: 'Cancel Request' })).toBeNull()
    }
  })

  it('sorts non-chronological history by recorded_at, shows previous revisions, prefills amend via directive_progress, and enforces 0-100 integer boundary validation', async () => {
    hrOpsApi.getDirectives.mockResolvedValue([
      {
        id: 9,
        title: 'Complete Q4 Audit',
        domain: 'HR',
        priority: 'HIGH',
        status: 'IN_PROGRESS',
        guidance: 'Finalize records',
      },
      {
        id: 10,
        title: 'Policy Handbook Update',
        domain: 'HR',
        priority: 'MEDIUM',
        status: 'CLARIFICATION_REQUESTED',
        guidance: 'Clarify rules',
      },
      {
        id: 12,
        title: 'Reopened Audit Followup',
        domain: 'HR',
        priority: 'LOW',
        status: 'REOPENED',
        guidance: 'Reopened directive should not be treated as active',
      },
    ])
    // Intentionally non-chronological history entries with recorded_at + directive_progress
    hrOpsApi.getWorkUpdates.mockResolvedValue([
      {
        id: 51,
        employee_id: 14,
        local_date: '2026-12-01',
        late: false,
        history: [
          {
            id: 2,
            kind: 'AMENDMENT',
            parent_id: 1,
            recorded_at: '2026-12-01T11:30:00Z',
            today_summary: 'Middle summary rev',
            tomorrow_plan: 'Middle plan rev',
            reason: 'Midday sync adjustment',
            directive_progress: [
              { directive_id: 9, percentage: 50, work_summary: 'Middle audit', next_action: 'Mid step' },
            ],
          },
          {
            id: 3,
            kind: 'AMENDMENT',
            parent_id: 2,
            recorded_at: '2026-12-01T13:45:00Z',
            today_summary: 'Newest summary by recorded_at',
            tomorrow_plan: 'Newest plan by recorded_at',
            reason: 'Final evening correction',
            directive_progress: [
              { directive_id: 9, percentage: 75, work_summary: 'v3 audit work', next_action: 'Finalize audit' },
              { directive_id: 10, percentage: 40, work_summary: 'Clarified policy items', next_action: 'Get signoff' },
            ],
          },
          {
            id: 1,
            kind: 'SUBMISSION',
            parent_id: null,
            recorded_at: '2026-12-01T09:30:00Z',
            today_summary: 'Earliest initial summary',
            tomorrow_plan: 'Initial plan',
            reason: '',
            directive_progress: [
              { directive_id: 9, percentage: 20, work_summary: 'Started audit', next_action: 'Continue' },
            ],
          },
        ],
      },
    ])
    hrOpsApi.submitWorkUpdate.mockResolvedValue({ date: '2026-12-01', late: false })
    hrOpsApi.amendWorkUpdate.mockResolvedValue({ date: '2026-12-01', late: false })

    render(<WorkUpdate />)

    await waitFor(() => {
      // Active Directives card shows 2 (IN_PROGRESS + CLARIFICATION_REQUESTED), excluding REOPENED
      expect(screen.getByText('Active Directives').parentElement.textContent).toContain('2')
    })

    // 1. Boundary validation tests for integer percentage 0-100: invalid (-1, 101, 45.5, empty '') vs valid (0, 100)
    fireEvent.click(screen.getByRole('button', { name: /\+ Submit Daily Update/i }))
    await waitFor(() => {
      expect(screen.getByText(/Active Directive Progress Entries \(2\)/i)).toBeDefined()
    })
    expect(screen.queryByLabelText('Percentage for Reopened Audit Followup')).toBeNull()

    fireEvent.change(screen.getByLabelText("Today's Summary"), { target: { value: 'Daily summary' } })
    fireEvent.change(screen.getByLabelText('Work summary for Complete Q4 Audit'), { target: { value: 'Halfway' } })
    fireEvent.change(screen.getByLabelText('Percentage for Policy Handbook Update'), { target: { value: '100' } })
    fireEvent.change(screen.getByLabelText('Work summary for Policy Handbook Update'), { target: { value: 'Drafted' } })

    for (const invalidPct of ['-1', '101', '45.5', '']) {
      fireEvent.change(screen.getByLabelText('Percentage for Complete Q4 Audit'), { target: { value: invalidPct } })
      fireEvent.submit(screen.getByRole('button', { name: 'Submit Update' }).closest('form'))
      await waitFor(() => {
        expect(screen.getAllByText(/must be an integer between 0 and 100/i).length).toBeGreaterThan(0)
      })
      expect(hrOpsApi.submitWorkUpdate).not.toHaveBeenCalled()
    }

    // Valid boundaries: 0 and 100 succeed
    fireEvent.change(screen.getByLabelText('Percentage for Complete Q4 Audit'), { target: { value: '0' } })
    fireEvent.submit(screen.getByRole('button', { name: 'Submit Update' }).closest('form'))
    await waitFor(() => {
      expect(hrOpsApi.submitWorkUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          progress_entries: [
            expect.objectContaining({ directive_id: 9, percentage: 0 }),
            expect.objectContaining({ directive_id: 10, percentage: 100 }),
          ],
        })
      )
    })

    // 2. Work Updates History tab shows newest recorded_at snapshot, amendment reason, AND previous revisions
    fireEvent.click(screen.getByRole('button', { name: /Work Updates \(1\)/i }))
    await waitFor(() => {
      expect(screen.getByText('2026-12-01')).toBeDefined()
      expect(screen.getByText('Newest summary by recorded_at')).toBeDefined()
      expect(screen.getByText('Final evening correction')).toBeDefined()
      expect(screen.getByText(/Previous Revisions \(2\)/i)).toBeDefined()
      expect(screen.getByText('Middle summary rev')).toBeDefined()
      expect(screen.getByText('Earliest initial summary')).toBeDefined()
    })

    // 3. Amend prefill populates from latest recorded_at directive_progress
    fireEvent.click(screen.getByRole('button', { name: 'Amend' }))
    await waitFor(() => {
      expect(screen.getByLabelText('Update Date').value).toBe('2026-12-01')
      expect(screen.getByLabelText("Today's Summary").value).toBe('Newest summary by recorded_at')
      expect(screen.getByLabelText('Percentage for Complete Q4 Audit').value).toBe('75')
      expect(screen.getByLabelText('Work summary for Complete Q4 Audit').value).toBe('v3 audit work')
      expect(screen.getByLabelText('Next action for Complete Q4 Audit').value).toBe('Finalize audit')
      expect(screen.getByLabelText('Percentage for Policy Handbook Update').value).toBe('40')
    })

    fireEvent.click(screen.getByRole('button', { name: 'Amend Update' }))
    await waitFor(() => {
      expect(hrOpsApi.amendWorkUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          date: '2026-12-01',
          today_summary: 'Newest summary by recorded_at',
          progress_entries: [
            expect.objectContaining({ directive_id: 9, percentage: 75, work_summary: 'v3 audit work' }),
            expect.objectContaining({ directive_id: 10, percentage: 40, work_summary: 'Clarified policy items' }),
          ],
        })
      )
    })
  })
})
