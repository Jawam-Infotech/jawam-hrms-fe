// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import WorkUpdate from './WorkUpdate.jsx'

vi.mock('../../layouts/DashboardLayout', () => ({
  default: ({ children }) => <div data-testid="dashboard-layout">{children}</div>,
}))

vi.mock('../../services/api/index.js', () => ({
  hrOpsApi: {
    getDirectives: vi.fn(),
    getDirectiveById: vi.fn(),
    getWorkItems: vi.fn(),
    getWorkUpdates: vi.fn(),
    createWorkItem: vi.fn(),
    submitWorkUpdate: vi.fn(),
    amendWorkUpdate: vi.fn(),
    actOnDirective: vi.fn(),
    actOnWorkItem: vi.fn(),
    getMyPendingCancellations: vi.fn(),
    withdrawCancellation: vi.fn(),
    requestDirectiveCompletion: vi.fn(),
    getCompletionEvidence: vi.fn(),
    downloadEvidence: vi.fn(),
    getBlockers: vi.fn(),
    resolveBlocker: vi.fn(),
  },
  timesheetApi: {
    getEmployeeDashboard: vi.fn(),
  },
}))

import { hrOpsApi, timesheetApi } from '../../services/api/index.js'

vi.mock('../../services/api/employee.api.js', () => ({
  getEmployeeById: vi.fn(),
}))

import { getEmployeeById } from '../../services/api/employee.api.js'

afterEach(cleanup)

describe('WorkUpdate Page (C-01 Live HR Ops API Integration)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    hrOpsApi.getDirectives.mockReset()
    hrOpsApi.getDirectiveById.mockReset()
    hrOpsApi.actOnDirective.mockReset()
    hrOpsApi.getMyPendingCancellations.mockReset()
    hrOpsApi.withdrawCancellation.mockReset()
    hrOpsApi.requestDirectiveCompletion.mockReset()
    hrOpsApi.getBlockers.mockReset()
    hrOpsApi.resolveBlocker.mockReset()
    getEmployeeById.mockReset()
    getEmployeeById.mockResolvedValue(null)
    timesheetApi.getEmployeeDashboard.mockResolvedValue({ date: '2026-12-01' })
    hrOpsApi.getMyPendingCancellations.mockResolvedValue([])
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

    // Open daily update modal (normal mode must not show Amendment Reason)
    fireEvent.click(screen.getByRole('button', { name: /\+ Submit Daily Update/i }))

    await waitFor(() => {
      expect(screen.getByText(/Active Directive Progress Entries \(2\)/i)).toBeDefined()
    })
    expect(screen.queryByLabelText('Amendment Reason')).toBeNull()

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
    fireEvent.change(screen.getByLabelText('Amendment Reason'), {
      target: { value: '  Corrected afternoon progress  ' },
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
          reason: 'Corrected afternoon progress',
          progress_entries: [
            expect.objectContaining({ directive_id: 9, work_summary: 'Audited 75% of files' }),
            expect.objectContaining({ directive_id: 10, work_summary: 'Updated clarification response' }),
          ],
        })
      )
    })
    expect(hrOpsApi.amendWorkUpdate.mock.calls[0][0]).not.toHaveProperty('blockers')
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
    hrOpsApi.getDirectiveById.mockResolvedValueOnce({
      id: 9,
      evidence_required: false,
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
    await waitFor(() => {
      expect(hrOpsApi.getDirectiveById).toHaveBeenCalledWith(9)
      expect(screen.getByText(/Evidence Files \(Optional/i)).toBeDefined()
    })
    fireEvent.change(screen.getByLabelText(/Completion Summary \*/i), {
      target: { value: 'Audit completed with signed summary' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))

    await waitFor(() => {
      expect(hrOpsApi.requestDirectiveCompletion).toHaveBeenCalledWith(9, {
        summary: 'Audit completed with signed summary',
        files: [],
      })
      expect(screen.getByRole('button', { name: 'Evidence' })).toBeDefined()
      expect(screen.getByText('Completion reopened')).toBeDefined()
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

    // 3. Amend prefill populates from latest recorded_at directive_progress and starts with empty reason
    fireEvent.click(screen.getByRole('button', { name: 'Amend' }))
    await waitFor(() => {
      expect(screen.getByLabelText('Update Date').value).toBe('2026-12-01')
      expect(screen.getByLabelText("Today's Summary").value).toBe('Newest summary by recorded_at')
      expect(screen.getByLabelText('Amendment Reason').value).toBe('')
      expect(screen.getByLabelText('Percentage for Complete Q4 Audit').value).toBe('75')
      expect(screen.getByLabelText('Work summary for Complete Q4 Audit').value).toBe('v3 audit work')
      expect(screen.getByLabelText('Next action for Complete Q4 Audit').value).toBe('Finalize audit')
      expect(screen.getByLabelText('Percentage for Policy Handbook Update').value).toBe('40')
    })

    fireEvent.change(screen.getByLabelText('Amendment Reason'), {
      target: { value: 'Updated evening numbers' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Amend Update' }))
    await waitFor(() => {
      expect(hrOpsApi.amendWorkUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          date: '2026-12-01',
          today_summary: 'Newest summary by recorded_at',
          reason: 'Updated evening numbers',
          progress_entries: [
            expect.objectContaining({ directive_id: 9, percentage: 75, work_summary: 'v3 audit work' }),
            expect.objectContaining({ directive_id: 10, percentage: 40, work_summary: 'Clarified policy items' }),
          ],
        })
      )
    })
    expect(hrOpsApi.amendWorkUpdate.mock.calls[0][0]).not.toHaveProperty('blockers')
  })

  it('displays latest_cancellation_request reasons, mapped completion labels, and enforces FE-2 & FE-8 guards without Phase 3 actions', async () => {
    hrOpsApi.getDirectives.mockResolvedValue([
      {
        id: 21,
        title: 'Pending Cancel & Completion',
        status: 'IN_PROGRESS',
        latest_completion_request: { id: 61, decision: null },
        latest_cancellation_request: {
          id: 31,
          status: 'PENDING',
          decision: null,
          reason: 'Scope transferred externally',
          can_withdraw: true,
        },
      },
      {
        id: 22,
        title: 'Rejected Cancel Allowed Again',
        status: 'ACCEPTED',
        latest_completion_request: { id: 62, decision: 'SUPERSEDED' },
        latest_cancellation_request: {
          id: 32,
          status: 'REJECTED',
          decision: 'REJECTED',
          reason: 'Requested deferment',
          decision_reason: 'Priority deadline unchanged',
          can_withdraw: false,
        },
      },
      {
        id: 23,
        title: 'Withdrawn Cancel Visible',
        status: 'REOPENED',
        latest_completion_request: { id: 63, decision: 'REOPENED' },
        latest_cancellation_request: {
          id: 33,
          status: 'WITHDRAWN',
          decision: 'WITHDRAWN',
          reason: 'Paused temporarily',
          withdrawal_reason: 'Resumed with extra support',
          can_withdraw: false,
        },
      },
    ])

    render(<WorkUpdate />)

    await waitFor(() => {
      expect(screen.getByText('Pending Cancel & Completion')).toBeDefined()
    })

    const cardFor = (title) => screen.getByText(title).closest('.rounded-\\[24px\\]')

    // Directive 21: PENDING completion & cancellation hide Request Completion and Cancel Request; can_withdraw: true exposes Withdraw
    const pendingCard = within(cardFor('Pending Cancel & Completion'))
    expect(pendingCard.getByText('Completion pending')).toBeDefined()
    expect(pendingCard.getByText('Cancellation pending')).toBeDefined()
    expect(pendingCard.getByText(/Scope transferred externally/)).toBeDefined()
    expect(pendingCard.queryByRole('button', { name: 'Request Completion' })).toBeNull()
    expect(pendingCard.queryByRole('button', { name: 'Cancel Request' })).toBeNull()
    expect(pendingCard.getByRole('button', { name: 'Withdraw' })).toBeDefined()

    // Directive 22: REJECTED cancellation shows decision_reason, Completion superseded label, and allows Cancel Request + Request Completion
    const rejectedCard = within(cardFor('Rejected Cancel Allowed Again'))
    expect(rejectedCard.getByText('Completion superseded')).toBeDefined()
    expect(rejectedCard.getByText('Cancellation rejected')).toBeDefined()
    expect(rejectedCard.getByText(/Requested deferment/)).toBeDefined()
    expect(rejectedCard.getByText(/Priority deadline unchanged/)).toBeDefined()
    expect(rejectedCard.getByRole('button', { name: 'Cancel Request' })).toBeDefined()
    expect(rejectedCard.getByRole('button', { name: 'Request Completion' })).toBeDefined()

    // Directive 23: WITHDRAWN shows withdrawal_reason and allows Cancel Request + Request Completion
    const withdrawnCard = within(cardFor('Withdrawn Cancel Visible'))
    expect(withdrawnCard.getByText('Cancellation withdrawn')).toBeDefined()
    expect(withdrawnCard.getByText(/Resumed with extra support/)).toBeDefined()
    expect(withdrawnCard.getByRole('button', { name: 'Cancel Request' })).toBeDefined()
    expect(withdrawnCard.getByRole('button', { name: 'Request Completion' })).toBeDefined()
  })

  it('guards Accept against double-clicks and distinguishes 400 (keep modal open) vs 409 (close modal & reload)', async () => {
    let resolveAccept
    hrOpsApi.actOnDirective.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveAccept = resolve
        })
    )
    hrOpsApi.getDirectives.mockResolvedValue([
      {
        id: 9,
        title: 'Double Click Test Dir',
        status: 'ASSIGNED',
        latest_completion_request: null,
        latest_cancellation_request: null,
      },
    ])

    render(<WorkUpdate />)
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Accept' })).toBeDefined()
    })

    // Rapid double click triggers only 1 accept call while disabled/Accepting...
    const acceptBtn = screen.getByRole('button', { name: 'Accept' })
    fireEvent.click(acceptBtn)
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Accepting...' }).disabled).toBe(true)
    })
    fireEvent.click(screen.getByRole('button', { name: 'Accepting...' }))
    expect(hrOpsApi.actOnDirective).toHaveBeenCalledTimes(1)
    resolveAccept({ id: 9, status: 'ACCEPTED' })
    await waitFor(() => {
      expect(hrOpsApi.getDirectives).toHaveBeenCalledTimes(2)
    })

    // Open Cancel Request modal: Confirm stays disabled on blank text; 400 keeps modal open without reload
    fireEvent.click(screen.getByRole('button', { name: 'Cancel Request' }))
    expect(screen.getByRole('button', { name: 'Confirm' }).disabled).toBe(true)

    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Too brief' } })
    expect(screen.getByRole('button', { name: 'Confirm' }).disabled).toBe(false)

    hrOpsApi.actOnDirective.mockRejectedValueOnce({
      response: { status: 400, data: { code: 'reason_required', detail: 'Reason required.' } },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    await waitFor(() => {
      expect(screen.getByText(/rejection reason is mandatory/i)).toBeDefined()
    })
    // Modal stays open & no reload occurred on 400
    expect(screen.getByText('Request Directive Cancellation')).toBeDefined()
    expect(hrOpsApi.getDirectives).toHaveBeenCalledTimes(2)

    // 409 cancellation_pending closes modal, displays mapped error, and triggers directive reload
    hrOpsApi.actOnDirective.mockRejectedValueOnce({
      response: { status: 409, data: { code: 'cancellation_pending', detail: 'Already pending' } },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    await waitFor(() => {
      expect(screen.getByText('A cancellation request is already pending.')).toBeDefined()
       expect(screen.queryByText('Request Directive Cancellation')).toBeNull()
      expect(hrOpsApi.getDirectives).toHaveBeenCalledTimes(3)
    })
  })

  it('displays clarification question/answer on HR view, exposes Accept only after CEO response, and never renders CEO response controls', async () => {
    hrOpsApi.getDirectives
      .mockResolvedValueOnce([
        {
          id: 31,
          title: 'Unanswered Clarification Dir',
          domain: 'HR',
          priority: 'HIGH',
          status: 'CLARIFICATION_REQUESTED',
          open_clarification: {
            id: 501,
            note: 'Should contractors be included in Q4 audit?',
            raised_at: '2026-12-01T10:15:00+05:30',
            response: null,
            responded_at: null,
            response_present: false,
          },
        },
        {
          id: 32,
          title: 'Answered Clarification Dir',
          domain: 'Compliance',
          priority: 'MEDIUM',
          status: 'CLARIFICATION_REQUESTED',
          open_clarification: {
            id: 502,
            note: 'Which cutoff date should we use?',
            raised_at: '2026-12-01T09:00:00+05:30',
            response: 'Use 30 Nov cutoff date.',
            responded_at: '2026-12-01T15:30:00+05:30',
            response_present: true,
          },
        },
        {
          id: 33,
          title: 'Nullable Clarification Dir',
          domain: 'Ops',
          priority: 'LOW',
          status: 'ASSIGNED',
          open_clarification: {
            id: 503,
            note: null,
            raised_at: null,
            response: null,
            responded_at: null,
            response_present: false,
          },
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 32,
          title: 'Answered Clarification Dir',
          domain: 'Compliance',
          priority: 'MEDIUM',
          status: 'ACCEPTED',
          open_clarification: {
            id: 502,
            note: 'Which cutoff date should we use?',
            raised_at: '2026-12-01T09:00:00+05:30',
            response: 'Use 30 Nov cutoff date.',
            responded_at: '2026-12-01T15:30:00+05:30',
            response_present: true,
          },
        },
      ])

    render(<WorkUpdate />)

    await waitFor(() => {
      expect(screen.getByText('Unanswered Clarification Dir')).toBeDefined()
    })

    // HR must never see a CEO "Respond Clarification" control
    expect(screen.queryByRole('button', { name: /Respond Clarification/i })).toBeNull()

    const cardFor = (title) => screen.getByText(title).closest('.rounded-\\[24px\\]')

    // Unanswered clarification: shows question + raised_at + Awaiting CEO answer; Accept hidden
    const waitingCard = within(cardFor('Unanswered Clarification Dir'))
    expect(waitingCard.getByText('Awaiting CEO answer')).toBeDefined()
    expect(waitingCard.getByText(/Should contractors be included in Q4 audit\?/)).toBeDefined()
    expect(waitingCard.getByText(/Raised: 2026-12-01 10:15 AM/)).toBeDefined()
    expect(waitingCard.queryByText(/CEO Response:/i)).toBeNull()
    expect(waitingCard.queryByRole('button', { name: 'Accept' })).toBeNull()

    // Answered clarification: shows question, CEO response, responded_at, Answered badge & enables Accept
    const answeredCard = within(cardFor('Answered Clarification Dir'))
    expect(answeredCard.getByText('Answered')).toBeDefined()
    expect(answeredCard.getByText(/Which cutoff date should we use\?/)).toBeDefined()
    expect(answeredCard.getByText(/Use 30 Nov cutoff date\./)).toBeDefined()
    expect(answeredCard.getByText(/Responded: 2026-12-01 3:30 PM/)).toBeDefined()
    const acceptBtn = answeredCard.getByRole('button', { name: 'Accept' })
    expect(acceptBtn).toBeDefined()

    // Nullable fields do not produce misleading empty labels
    const nullableCard = within(cardFor('Nullable Clarification Dir'))
    expect(nullableCard.getByText('Awaiting CEO answer')).toBeDefined()
    expect(nullableCard.queryByText(/Question:/i)).toBeNull()
    expect(nullableCard.queryByText(/CEO Response:/i)).toBeNull()

    // Clicking Accept on answered clarification posts accept and refreshes directives
    hrOpsApi.actOnDirective.mockResolvedValueOnce({ id: 32, status: 'ACCEPTED' })
    fireEvent.click(acceptBtn)
    await waitFor(() => {
      expect(hrOpsApi.actOnDirective).toHaveBeenCalledWith(32, 'accept')
      expect(hrOpsApi.getDirectives).toHaveBeenCalledTimes(2)
    })
  })

  it('retrieves E15 pending cancellations, enforces authoritative can_withdraw (even across reassignment), trims reason, prevents duplicates, and handles 400/403/404/409/network errors', async () => {
    // Directive 41 IS assigned to current HR owner, status PENDING, yet backend sets can_withdraw: false (raised by another user)
    // Directive 42 WAS reassigned away (absent from getDirectives), yet E15 returns it with can_withdraw: true and request id 302
    hrOpsApi.getDirectives
      .mockResolvedValueOnce([
        {
          id: 41,
          title: 'Reassigned From Previous HR',
          domain: 'HR',
          priority: 'HIGH',
          status: 'IN_PROGRESS',
          latest_cancellation_request: {
            id: 301,
            status: 'PENDING',
            decision: null,
            reason: 'Previous owner requested cancel',
            can_withdraw: false,
          },
        },
        {
          id: 43,
          title: 'Own Pending Cancel On Card',
          domain: 'HR',
          priority: 'LOW',
          status: 'ACCEPTED',
          latest_cancellation_request: {
            id: 303,
            status: 'PENDING',
            decision: null,
            reason: 'Duplicate effort',
            can_withdraw: true,
          },
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 41,
          title: 'Reassigned From Previous HR',
          domain: 'HR',
          priority: 'HIGH',
          status: 'IN_PROGRESS',
          latest_cancellation_request: {
            id: 301,
            status: 'PENDING',
            decision: null,
            reason: 'Previous owner requested cancel',
            can_withdraw: false,
          },
        },
        {
          id: 43,
          title: 'Own Pending Cancel On Card',
          domain: 'HR',
          priority: 'LOW',
          status: 'ACCEPTED',
          latest_cancellation_request: {
            id: 303,
            status: 'WITHDRAWN',
            decision: 'WITHDRAWN',
            reason: 'Duplicate effort',
            withdrawal_reason: 'Keeping active',
            can_withdraw: false,
          },
        },
      ])
      .mockResolvedValue([
        {
          id: 43,
          title: 'Own Pending Cancel On Card',
          domain: 'HR',
          priority: 'LOW',
          status: 'ACCEPTED',
          latest_cancellation_request: {
            id: 303,
            status: 'PENDING',
            decision: null,
            reason: 'Duplicate effort',
            can_withdraw: true,
          },
        },
      ])

    hrOpsApi.getMyPendingCancellations
      .mockResolvedValueOnce([
        {
          id: 302,
          directive_id: 42,
          directive_title: 'Reassigned Away Directive',
          status: 'PENDING',
          reason: 'Original requester cancel reason',
          requested_at: '2026-12-01T10:15:00+05:30',
          can_withdraw: true,
        },
        {
          id: 304,
          directive_id: 44,
          directive_title: 'Blocked Flag Row',
          status: 'PENDING',
          reason: 'Server says false',
          requested_at: '2026-12-01T11:00:00+05:30',
          can_withdraw: false,
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 304,
          directive_id: 44,
          directive_title: 'Blocked Flag Row',
          status: 'PENDING',
          reason: 'Server says false',
          requested_at: '2026-12-01T11:00:00+05:30',
          can_withdraw: false,
        },
      ])
      .mockResolvedValue([])

    let resolveWithdraw
    hrOpsApi.withdrawCancellation.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveWithdraw = resolve
        })
    )

    render(<WorkUpdate />)

    await waitFor(() => {
      expect(hrOpsApi.getMyPendingCancellations).toHaveBeenCalledTimes(1)
      expect(screen.getByText('Reassigned Away Directive')).toBeDefined()
    })

    // HR must never see CEO decision buttons
    expect(screen.queryByRole('button', { name: 'Approve Request' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Reject Request' })).toBeNull()

    // Directive 41 (current owner = HR, status = PENDING, can_withdraw: false) MUST NOT show Withdraw
    const notRequesterCard = within(screen.getByText('Reassigned From Previous HR').closest('.rounded-\\[24px\\]'))
    expect(notRequesterCard.getByText('Cancellation pending')).toBeDefined()
    expect(notRequesterCard.queryByRole('button', { name: 'Withdraw' })).toBeNull()

    // Directive 43 (can_withdraw: true) DOES show Withdraw
    const ownCard = within(screen.getByText('Own Pending Cancel On Card').closest('.rounded-\\[24px\\]'))
    expect(ownCard.getByRole('button', { name: 'Withdraw' })).toBeDefined()

    // E15 list: row 302 (can_withdraw: true) shows Withdraw even though Directive 42 is NOT in getDirectives; row 304 (can_withdraw: false) hides Withdraw
    const mineSection = within(screen.getByTestId('my-pending-cancellations-section'))
    expect(mineSection.getByText(/My Pending Cancellation Requests \(2\)/)).toBeDefined()
    const reassignedMineRow = within(mineSection.getByText('Reassigned Away Directive').closest('.rounded-xl'))
    const blockedMineRow = within(mineSection.getByText('Blocked Flag Row').closest('.rounded-xl'))
    expect(reassignedMineRow.getByRole('button', { name: 'Withdraw' })).toBeDefined()
    expect(blockedMineRow.queryByRole('button', { name: 'Withdraw' })).toBeNull()

    // Open Withdraw modal from E15 row 302
    fireEvent.click(reassignedMineRow.getByRole('button', { name: 'Withdraw' }))
    expect(screen.getByText('Withdraw cancellation request')).toBeDefined()

    // Blank/whitespace-only reason keeps Confirm disabled & raw submit does not call API
    const textarea = screen.getByLabelText(/Withdrawal Reason \*/i)
    const confirmBtn = screen.getByRole('button', { name: 'Confirm' })
    expect(confirmBtn.disabled).toBe(true)
    fireEvent.change(textarea, { target: { value: '   ' } })
    expect(confirmBtn.disabled).toBe(true)
    fireEvent.submit(textarea.closest('form'))
    await waitFor(() => {
      expect(screen.getByText('Please enter a withdrawal reason.')).toBeDefined()
    })
    expect(hrOpsApi.withdrawCancellation).not.toHaveBeenCalled()

    // Valid reason trims whitespace, sends cancellation id 302 (NOT directive id 42), guards duplicates, and does NOT optimistically update before resolve
    fireEvent.change(textarea, { target: { value: '  Found a teammate to help  ' } })
    expect(confirmBtn.disabled).toBe(false)
    fireEvent.click(confirmBtn)

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Submitting...' }).disabled).toBe(true)
    })
    fireEvent.click(screen.getByRole('button', { name: 'Submitting...' }))
    fireEvent.submit(textarea.closest('form'))
    expect(hrOpsApi.withdrawCancellation).toHaveBeenCalledTimes(1)
    expect(hrOpsApi.withdrawCancellation).toHaveBeenCalledWith(302, {
      reason: 'Found a teammate to help',
    })
    // Still visible in E15 before backend responds
    expect(mineSection.getByText('Reassigned Away Directive')).toBeDefined()

    resolveWithdraw({ id: 302, directive_id: 42, status: 'WITHDRAWN' })
    await waitFor(() => {
      expect(screen.getByText(/Cancellation request withdrawn for "Reassigned Away Directive"/i)).toBeDefined()
      expect(hrOpsApi.getDirectives).toHaveBeenCalledTimes(2)
      expect(hrOpsApi.getMyPendingCancellations).toHaveBeenCalledTimes(2)
      expect(mineSection.queryByText('Reassigned Away Directive')).toBeNull()
    })
  })

  it('handles 400 (preserves modal & reason), network failure, 403, 404, and 409 errors on Withdraw', async () => {
    hrOpsApi.getDirectives.mockResolvedValue([
      {
        id: 43,
        title: 'Own Pending Cancel On Card',
        domain: 'HR',
        priority: 'LOW',
        status: 'ACCEPTED',
        latest_cancellation_request: {
          id: 303,
          status: 'PENDING',
          decision: null,
          reason: 'Duplicate effort',
          can_withdraw: true,
        },
      },
    ])
    hrOpsApi.getMyPendingCancellations.mockResolvedValue([])

    render(<WorkUpdate />)

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Withdraw' })).toBeDefined()
    })
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw' }))
    fireEvent.change(screen.getByLabelText(/Withdrawal Reason \*/i), {
      target: { value: 'Keep my draft text' },
    })

    // 400 keeps modal open, preserves entered text, no reload
    hrOpsApi.withdrawCancellation.mockRejectedValueOnce({
      response: { status: 400, data: { code: 'reason_required', detail: 'Reason required.' } },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    await waitFor(() => {
      expect(screen.getByText(/rejection reason is mandatory/i)).toBeDefined()
    })
    expect(screen.getByText('Withdraw cancellation request')).toBeDefined()
    expect(screen.getByLabelText(/Withdrawal Reason \*/i).value).toBe('Keep my draft text')
    expect(hrOpsApi.getDirectives).toHaveBeenCalledTimes(1)

    // Network error keeps modal open and preserves text
    hrOpsApi.withdrawCancellation.mockRejectedValueOnce(new Error('Withdraw Network Failure'))
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    await waitFor(() => {
      expect(screen.getByText('Withdraw Network Failure')).toBeDefined()
    })
    expect(screen.getByText('Withdraw cancellation request')).toBeDefined()
    expect(screen.getByLabelText(/Withdrawal Reason \*/i).value).toBe('Keep my draft text')
    expect(hrOpsApi.getDirectives).toHaveBeenCalledTimes(1)

    // 403 not_owner closes modal, displays error, and refreshes
    hrOpsApi.withdrawCancellation.mockRejectedValueOnce({
      response: { status: 403, data: { code: 'not_owner', detail: 'Not requester' } },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    await waitFor(() => {
      expect(screen.getByText(/Only the assigned owner or original requester/i)).toBeDefined()
      expect(screen.queryByText('Withdraw cancellation request')).toBeNull()
      expect(hrOpsApi.getDirectives).toHaveBeenCalledTimes(2)
    })

    // 404 not_found closes modal, displays error, and refreshes
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw' }))
    fireEvent.change(screen.getByLabelText(/Withdrawal Reason \*/i), { target: { value: 'Retry text' } })
    hrOpsApi.withdrawCancellation.mockRejectedValueOnce({
      response: { status: 404, data: { code: 'not_found', detail: 'Not found' } },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    await waitFor(() => {
      expect(screen.getByText(/could not be found/i)).toBeDefined()
      expect(screen.queryByText('Withdraw cancellation request')).toBeNull()
      expect(hrOpsApi.getDirectives).toHaveBeenCalledTimes(3)
    })

    // 409 cancellation_not_pending closes modal, displays error, and refreshes
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw' }))
    fireEvent.change(screen.getByLabelText(/Withdrawal Reason \*/i), { target: { value: 'Too late' } })
    hrOpsApi.withdrawCancellation.mockRejectedValueOnce({
      response: { status: 409, data: { code: 'cancellation_not_pending', detail: 'Already withdrawn' } },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    await waitFor(() => {
      expect(screen.getByText('This request was already decided or withdrawn.')).toBeDefined()
      expect(screen.queryByText('Withdraw cancellation request')).toBeNull()
      expect(hrOpsApi.getDirectives).toHaveBeenCalledTimes(4)
    })
  })

  it('surfaces E15 load error visibly with Retry rather than swallowing failures', async () => {
    hrOpsApi.getMyPendingCancellations.mockRejectedValueOnce(new Error('E15 Offline'))

    render(<WorkUpdate />)

    const mineSection = await screen.findByTestId('my-pending-cancellations-section')
    await waitFor(() => {
      expect(within(mineSection).getByText('E15 Offline')).toBeDefined()
      expect(within(mineSection).getByRole('button', { name: 'Retry' })).toBeDefined()
    })
  })

  it('enforces E12 evidence_required even when E11 omits it, validates <=5 files, prevents duplicates, and refreshes on 201', async () => {
    hrOpsApi.getDirectives
      .mockResolvedValueOnce([
        {
          id: 71,
          title: 'Evidence Mandatory Directive',
          domain: 'Compliance',
          priority: 'HIGH',
          status: 'ACCEPTED',
          // Omitted from E11 summary intentionally — UI must fetch E12
          latest_completion_request: null,
        },
        {
          id: 72,
          title: 'Assigned Ineligible Directive',
          domain: 'HR',
          priority: 'LOW',
          status: 'ASSIGNED',
          latest_completion_request: null,
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 71,
          title: 'Evidence Mandatory Directive',
          domain: 'Compliance',
          priority: 'HIGH',
          status: 'ACCEPTED',
          latest_completion_request: { id: 810, decision: null },
        },
        {
          id: 72,
          title: 'Assigned Ineligible Directive',
          domain: 'HR',
          priority: 'LOW',
          status: 'ASSIGNED',
          latest_completion_request: null,
        },
      ])

    hrOpsApi.getDirectiveById.mockResolvedValueOnce({
      id: 71,
      title: 'Evidence Mandatory Directive',
      status: 'ACCEPTED',
      evidence_required: true,
    })

    render(<WorkUpdate />)

    await waitFor(() => {
      expect(screen.getByText('Evidence Mandatory Directive')).toBeDefined()
    })

    const eligibleCard = within(
      screen.getByText('Evidence Mandatory Directive').closest('.rounded-\\[24px\\]')
    )
    const ineligibleCard = within(
      screen.getByText('Assigned Ineligible Directive').closest('.rounded-\\[24px\\]')
    )
    expect(eligibleCard.getByRole('button', { name: 'Request Completion' })).toBeDefined()
    expect(ineligibleCard.queryByRole('button', { name: 'Request Completion' })).toBeNull()

    fireEvent.click(eligibleCard.getByRole('button', { name: 'Request Completion' }))
    await waitFor(() => {
      expect(hrOpsApi.getDirectiveById).toHaveBeenCalledTimes(1)
      expect(hrOpsApi.getDirectiveById).toHaveBeenCalledWith(71)
      expect(screen.getByText(/Evidence Files \* \(Required/i)).toBeDefined()
    })

    const summaryInput = screen.getByLabelText(/Completion Summary \*/i)
    const confirmBtn = screen.getByRole('button', { name: 'Confirm' })
    expect(confirmBtn.disabled).toBe(true)

    // Whitespace summary blocked without API call
    fireEvent.change(summaryInput, { target: { value: '   ' } })
    expect(confirmBtn.disabled).toBe(true)
    fireEvent.submit(summaryInput.closest('form'))
    await waitFor(() => {
      expect(screen.getByText('A non-empty work summary is required.')).toBeDefined()
    })
    expect(hrOpsApi.requestDirectiveCompletion).not.toHaveBeenCalled()

    // Missing file when evidence_required === true is blocked client-side while preserving summary
    fireEvent.change(summaryInput, { target: { value: '  All compliance tasks wrapped up  ' } })
    fireEvent.click(confirmBtn)
    await waitFor(() => {
      expect(screen.getByText('At least one evidence file is required for this directive.')).toBeDefined()
    })
    expect(hrOpsApi.requestDirectiveCompletion).not.toHaveBeenCalled()
    expect(summaryInput.value).toBe('  All compliance tasks wrapped up  ')

    // Uploading >5 files is blocked client-side
    const fileInput = screen.getByLabelText(/Evidence Files \*/i)
    const sixFiles = [1, 2, 3, 4, 5, 6].map(
      (n) => new File(['data'], `proof-${n}.pdf`, { type: 'application/pdf' })
    )
    fireEvent.change(fileInput, { target: { files: sixFiles } })
    fireEvent.click(confirmBtn)
    await waitFor(() => {
      expect(screen.getByText('You can upload at most 5 evidence files.')).toBeDefined()
    })
    expect(hrOpsApi.requestDirectiveCompletion).not.toHaveBeenCalled()

    // Attach 1 valid file, guard double-click, avoid optimistic badge change, refresh on 201
    const oneFile = new File(['proof'], 'final-signoff.pdf', { type: 'application/pdf' })
    fireEvent.change(fileInput, { target: { files: [oneFile] } })

    let resolveReq
    hrOpsApi.requestDirectiveCompletion.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveReq = resolve
        })
    )
    fireEvent.click(confirmBtn)
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Submitting...' }).disabled).toBe(true)
    })
    fireEvent.click(screen.getByRole('button', { name: 'Submitting...' }))
    fireEvent.submit(summaryInput.closest('form'))
    expect(hrOpsApi.requestDirectiveCompletion).toHaveBeenCalledTimes(1)
    expect(hrOpsApi.requestDirectiveCompletion).toHaveBeenCalledWith(71, {
      summary: 'All compliance tasks wrapped up',
      files: [oneFile],
    })
    expect(eligibleCard.queryByText('Completion pending')).toBeNull()

    resolveReq({ id: 810, directive_id: 71 })
    await waitFor(() => {
      expect(screen.getByText(/Completion request submitted for "Evidence Mandatory Directive"/i)).toBeDefined()
      expect(hrOpsApi.getDirectives).toHaveBeenCalledTimes(2)
      expect(eligibleCard.getByText('Completion pending')).toBeDefined()
      expect(eligibleCard.queryByRole('button', { name: 'Request Completion' })).toBeNull()
    })
    // E12 fetched only once for opening (not repeatedly during renders/validation)
    expect(hrOpsApi.getDirectiveById).toHaveBeenCalledTimes(1)
  })

  it('blocks completion submission while E12 loads or has missing evidence_required, supports Retry preserving draft/files, and permits 0 files when E12 is false', async () => {
    hrOpsApi.getDirectives.mockResolvedValue([
      {
        id: 78,
        title: 'Omitted Evidence Flag Directive',
        domain: 'Operations',
        priority: 'MEDIUM',
        status: 'ACCEPTED',
        latest_completion_request: null,
      },
    ])

    let resolveInitialDetail
    hrOpsApi.getDirectiveById
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveInitialDetail = resolve
          })
      )
      .mockRejectedValueOnce(new Error('E12 Detail Unavailable'))
      .mockResolvedValueOnce({
        id: 78,
        title: 'Omitted Evidence Flag Directive',
        status: 'ACCEPTED',
        evidence_required: false,
      })

    render(<WorkUpdate />)

    await waitFor(() => {
      expect(screen.getByText('Omitted Evidence Flag Directive')).toBeDefined()
    })

    // 1) While E12 is loading: never assumes Optional, Confirm is disabled, submit blocked cleanly
    fireEvent.click(screen.getByRole('button', { name: 'Request Completion' }))
    expect(screen.getByText(/Loading directive requirements/i)).toBeDefined()
    expect(screen.getByText(/Evidence Files \(Checking requirement/i)).toBeDefined()
    expect(screen.queryByText(/Optional/i)).toBeNull()

    const summaryInput = screen.getByLabelText(/Completion Summary \*/i)
    const fileInput = document.getElementById('hr-completion-evidence-files')
    const draftFile = new File(['notes'], 'draft-notes.pdf', { type: 'application/pdf' })
    fireEvent.change(summaryInput, { target: { value: 'Draft completion summary to preserve' } })
    fireEvent.change(fileInput, { target: { files: [draftFile] } })

    expect(screen.getByRole('button', { name: 'Confirm' }).disabled).toBe(true)
    fireEvent.submit(summaryInput.closest('form'))
    await waitFor(() => {
      expect(screen.getByText(/Directive details are still loading/i)).toBeDefined()
    })
    expect(hrOpsApi.requestDirectiveCompletion).not.toHaveBeenCalled()

    // 2) Missing/invalid E12 evidence_required blocks submission and exposes Retry
    resolveInitialDetail({ id: 78, title: 'Omitted Evidence Flag Directive', evidence_required: null })
    await waitFor(() => {
      expect(screen.getByText(/missing or invalid evidence requirement/i)).toBeDefined()
    })
    expect(screen.getByText(/Requirement unavailable/i)).toBeDefined()
    expect(screen.getByRole('button', { name: 'Confirm' }).disabled).toBe(true)
    expect(screen.getByRole('button', { name: 'Retry' })).toBeDefined()
    fireEvent.submit(summaryInput.closest('form'))
    expect(hrOpsApi.requestDirectiveCompletion).not.toHaveBeenCalled()

    // 3) Retry failing preserves summary & selected files
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await waitFor(() => {
      expect(screen.getByText('E12 Detail Unavailable')).toBeDefined()
    })
    expect(summaryInput.value).toBe('Draft completion summary to preserve')
    expect(screen.getByText(/Selected: 1 file\(s\)\./i)).toBeDefined()
    expect(screen.getByRole('button', { name: 'Confirm' }).disabled).toBe(true)

    // 4) Retry succeeding with evidence_required: false preserves summary & files and allows 0-file submit
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await waitFor(() => {
      expect(screen.getByText(/Evidence Files \(Optional/i)).toBeDefined()
    })
    expect(hrOpsApi.getDirectiveById).toHaveBeenCalledTimes(3)
    expect(summaryInput.value).toBe('Draft completion summary to preserve')
    expect(screen.getByText(/Selected: 1 file\(s\)\./i)).toBeDefined()

    // Clear selected files to verify 0 files is permitted when E12 returned false
    fireEvent.change(fileInput, { target: { files: [] } })
    hrOpsApi.requestDirectiveCompletion.mockResolvedValueOnce({ id: 990, directive_id: 78 })
    expect(screen.getByRole('button', { name: 'Confirm' }).disabled).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))

    await waitFor(() => {
      expect(hrOpsApi.requestDirectiveCompletion).toHaveBeenCalledWith(78, {
        summary: 'Draft completion summary to preserve',
        files: [],
      })
    })
  })

  it('handles 400, network failure, and 409 on HR completion submission and loads E12 directive details with user resolution', async () => {
    hrOpsApi.getDirectives.mockResolvedValue([
      {
        id: 75,
        title: 'Reopened Completion Error & Detail Dir',
        domain: 'HR',
        priority: 'MEDIUM',
        status: 'REOPENED',
        latest_completion_request: { id: 820, decision: 'REOPENED' },
      },
    ])

    hrOpsApi.getDirectiveById
      .mockResolvedValueOnce({
        id: 75,
        title: 'Reopened Completion Error & Detail Dir',
        domain: 'HR',
        priority: 'MEDIUM',
        status: 'REOPENED',
        due_date: '2026-12-30',
        owner_id: 14,
        guidance: 'Ensure CEO signoff note is attached.',
        evidence_required: true,
        assigned_by_id: 1,
        created_at: '2026-12-01T09:00:00+05:30',
        latest_completion_request: { id: 820, decision: 'REOPENED' },
        latest_progress: {
          id: 301,
          history_id: 105,
          percentage: 90,
          work_summary: 'Prepared revised draft',
          next_action: 'Upload final PDF',
          recorded_at: '2026-12-03T16:00:00+05:30',
        },
        progress_history: [
          {
            id: 301,
            history_id: 105,
            percentage: 90,
            work_summary: 'Prepared revised draft',
            next_action: 'Upload final PDF',
            recorded_at: '2026-12-03T16:00:00+05:30',
          },
        ],
      })
      .mockResolvedValueOnce({
        id: 75,
        title: 'Reopened Completion Error & Detail Dir',
        status: 'REOPENED',
        evidence_required: false,
      })
    getEmployeeById.mockResolvedValueOnce({
      id: 1,
      first_name: 'Gaurav',
      last_name: 'Pandey',
      role: 'CEO',
    })

    render(<WorkUpdate />)

    await waitFor(() => {
      expect(screen.getByText('Reopened Completion Error & Detail Dir')).toBeDefined()
    })

    // 1) Open E12 Details modal and verify all 6 documented fields + resolved assigned_by_id
    fireEvent.click(screen.getByRole('button', { name: 'Details' }))
    const detailModal = await screen.findByTestId('directive-detail-modal')
    await waitFor(() => {
      expect(hrOpsApi.getDirectiveById).toHaveBeenCalledWith(75)
      expect(getEmployeeById).toHaveBeenCalledWith(1)
      expect(within(detailModal).getByText('Gaurav Pandey')).toBeDefined()
    })
    expect(within(detailModal).getByText('Ensure CEO signoff note is attached.')).toBeDefined()
    expect(within(detailModal).getByText('Required (attachments mandatory)')).toBeDefined()
    expect(within(detailModal).getByText('2026-12-01 9:00 AM')).toBeDefined()
    expect(within(detailModal).getByText('90%')).toBeDefined()
    expect(within(detailModal).getByText('Progress History (1)')).toBeDefined()
    fireEvent.click(within(detailModal).getByRole('button', { name: 'Close' }))

    // 2) Completion error handling: 400 preserves summary, network keeps modal open, 409 reloads
    fireEvent.click(screen.getByRole('button', { name: 'Request Completion' }))
    await waitFor(() => {
      expect(screen.getByText(/Evidence Files \(Optional/i)).toBeDefined()
    })
    fireEvent.change(screen.getByLabelText(/Completion Summary \*/i), {
      target: { value: 'Preserved completion draft' },
    })

    hrOpsApi.requestDirectiveCompletion.mockRejectedValueOnce({
      response: { status: 400, data: { code: 'evidence_required', detail: 'File required' } },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    await waitFor(() => {
      expect(screen.getByText('At least one evidence file is required for this directive.')).toBeDefined()
    })
    expect(screen.getByLabelText(/Completion Summary \*/i).value).toBe('Preserved completion draft')
    expect(hrOpsApi.getDirectives).toHaveBeenCalledTimes(1)

    hrOpsApi.requestDirectiveCompletion.mockRejectedValueOnce(new Error('Completion Upload Timeout'))
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    await waitFor(() => {
      expect(screen.getByText('Completion Upload Timeout')).toBeDefined()
    })
    expect(screen.getByLabelText(/Completion Summary \*/i).value).toBe('Preserved completion draft')
    expect(hrOpsApi.getDirectives).toHaveBeenCalledTimes(1)

    hrOpsApi.requestDirectiveCompletion.mockRejectedValueOnce({
      response: { status: 409, data: { code: 'completion_pending', detail: 'Pending exists' } },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    await waitFor(() => {
      expect(screen.getByText('A completion request is already waiting for the CEO.')).toBeDefined()
      expect(screen.queryByText('Request Directive Completion')).toBeNull()
      expect(hrOpsApi.getDirectives).toHaveBeenCalledTimes(2)
    })
  })

  it('guards HR E12 details modal against stale successes, stale getEmployeeById lookups, stale errors, and closed-modal late responses', async () => {
    hrOpsApi.getDirectives.mockResolvedValue([
      {
        id: 201,
        title: 'HR Detail Race A',
        domain: 'HR',
        priority: 'HIGH',
        status: 'IN_PROGRESS',
      },
      {
        id: 202,
        title: 'HR Detail Race B',
        domain: 'Ops',
        priority: 'LOW',
        status: 'ACCEPTED',
      },
    ])

    const createDeferred = () => {
      let resolve
      let reject
      const promise = new Promise((res, rej) => {
        resolve = res
        reject = rej
      })
      return { promise, resolve, reject }
    }

    const reqSlowA = createDeferred()
    const reqSlowB = createDeferred()
    const reqAForLookup = createDeferred()
    const empLookupA = createDeferred()
    const reqBForLookup = createDeferred()
    const reqPendingClosed = createDeferred()
    const reqStaleError = createDeferred()
    const reqFreshAfterError = createDeferred()

    hrOpsApi.getDirectiveById
      .mockImplementationOnce(() => reqSlowA.promise) // Scenario 1: slow A
      .mockImplementationOnce(() => reqSlowB.promise) // Scenario 1: newer B
      .mockImplementationOnce(() => reqAForLookup.promise) // Scenario 2: A enters slow getEmployeeById
      .mockImplementationOnce(() => reqBForLookup.promise) // Scenario 2: newer B
      .mockImplementationOnce(() => reqPendingClosed.promise) // Scenario 3: closed while pending
      .mockImplementationOnce(() => reqStaleError.promise) // Scenario 4: stale error A
      .mockImplementationOnce(() => reqFreshAfterError.promise) // Scenario 4: newer B

    getEmployeeById.mockImplementation((id) => {
      if (id === 401) return empLookupA.promise
      if (id === 402) {
        return Promise.resolve({ id: 402, first_name: 'Neha', last_name: 'Kapoor', role: 'CEO' })
      }
      return Promise.resolve(null)
    })

    render(<WorkUpdate />)

    await waitFor(() => {
      expect(screen.getByText('HR Detail Race A')).toBeDefined()
      expect(screen.getByText('HR Detail Race B')).toBeDefined()
    })

    const cardA = within(screen.getByText('HR Detail Race A').closest('.rounded-\\[24px\\]'))
    const cardB = within(screen.getByText('HR Detail Race B').closest('.rounded-\\[24px\\]'))

    // 1) Open Details for A, then B; resolve B first and A afterward — B remains displayed
    fireEvent.click(cardA.getByRole('button', { name: 'Details' }))
    expect(screen.getByTestId('directive-detail-modal')).toBeDefined()
    fireEvent.click(cardB.getByRole('button', { name: 'Details' }))

    reqSlowB.resolve({
      id: 202,
      title: 'HR Detail B Won Race',
      status: 'ACCEPTED',
      assigned_by_id: 402,
      guidance: 'B guidance',
      evidence_required: false,
    })
    const modalAfterB = await screen.findByTestId('directive-detail-modal')
    await waitFor(() => {
      expect(within(modalAfterB).getByText('HR Detail B Won Race')).toBeDefined()
      expect(within(modalAfterB).getByText('Neha Kapoor')).toBeDefined()
    })

    reqSlowA.resolve({
      id: 201,
      title: 'HR Detail A Lost Race',
      status: 'IN_PROGRESS',
      assigned_by_id: 402,
      guidance: 'A guidance',
      evidence_required: true,
    })
    await Promise.resolve()
    await Promise.resolve()
    expect(within(screen.getByTestId('directive-detail-modal')).getByText('HR Detail B Won Race')).toBeDefined()
    expect(within(screen.getByTestId('directive-detail-modal')).queryByText('HR Detail A Lost Race')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Close directive details' }))

    // 2) A's E12 resolves and starts slow getEmployeeById(401); B starts & finishes first; A lookup resolves afterward — B stays displayed
    fireEvent.click(cardA.getByRole('button', { name: 'Details' }))
    reqAForLookup.resolve({
      id: 201,
      title: 'HR Detail A Lookup Stale',
      status: 'IN_PROGRESS',
      assigned_by_id: 401,
      guidance: 'Stale lookup guidance',
      evidence_required: true,
    })
    await waitFor(() => {
      expect(getEmployeeById).toHaveBeenCalledWith(401)
    })

    fireEvent.click(cardB.getByRole('button', { name: 'Details' }))
    reqBForLookup.resolve({
      id: 202,
      title: 'HR Detail B Lookup Winner',
      status: 'ACCEPTED',
      assigned_by_id: 402,
      guidance: 'Winner lookup guidance',
      evidence_required: false,
    })
    const modalAfterLookupB = await screen.findByTestId('directive-detail-modal')
    await waitFor(() => {
      expect(within(modalAfterLookupB).getByText('HR Detail B Lookup Winner')).toBeDefined()
      expect(within(modalAfterLookupB).getByText('Neha Kapoor')).toBeDefined()
    })

    empLookupA.resolve({ id: 401, first_name: 'Old', last_name: 'Requester', role: 'CEO' })
    await Promise.resolve()
    await Promise.resolve()
    expect(within(screen.getByTestId('directive-detail-modal')).getByText('HR Detail B Lookup Winner')).toBeDefined()
    expect(within(screen.getByTestId('directive-detail-modal')).queryByText('HR Detail A Lookup Stale')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Close directive details' }))

    // 3) Close Details modal while E12 is pending; late resolution must leave modal closed
    fireEvent.click(cardA.getByRole('button', { name: 'Details' }))
    expect(screen.getByText('Loading directive details...')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Close directive details' }))
    expect(screen.queryByTestId('directive-detail-modal')).toBeNull()

    reqPendingClosed.resolve({
      id: 201,
      title: 'Should Never Reopen HR Detail',
      status: 'IN_PROGRESS',
      evidence_required: false,
    })
    await Promise.resolve()
    await Promise.resolve()
    expect(screen.queryByTestId('directive-detail-modal')).toBeNull()

    // 4) Stale request rejects after a newer request succeeds — newer details remain displayed without error
    fireEvent.click(cardA.getByRole('button', { name: 'Details' }))
    fireEvent.click(cardB.getByRole('button', { name: 'Details' }))

    reqFreshAfterError.resolve({
      id: 202,
      title: 'HR Detail B Survives Stale Error',
      status: 'ACCEPTED',
      assigned_by_id: 402,
      guidance: 'Survives error',
      evidence_required: false,
    })
    const modalAfterErrorB = await screen.findByTestId('directive-detail-modal')
    await waitFor(() => {
      expect(within(modalAfterErrorB).getByText('HR Detail B Survives Stale Error')).toBeDefined()
    })

    reqStaleError.reject(new Error('Stale HR E12 Rejection'))
    await Promise.resolve()
    await Promise.resolve()
    expect(within(screen.getByTestId('directive-detail-modal')).getByText('HR Detail B Survives Stale Error')).toBeDefined()
    expect(screen.queryByText('Stale HR E12 Rejection')).toBeNull()
  })

  it('enforces GAP-1 Amend reason validation, resets reason across opens, omits blockers on amend, and preserves blockers on normal submit', async () => {
    hrOpsApi.getDirectives.mockResolvedValue([
      {
        id: 9,
        title: 'Audit Policy',
        domain: 'HR',
        priority: 'HIGH',
        status: 'IN_PROGRESS',
        guidance: 'Review controls',
        progress: 50,
      },
    ])
    hrOpsApi.getWorkItems.mockResolvedValue([{ id: 77, title: 'Policy Review Item', status: 'ACTIVE' }])
    hrOpsApi.getWorkUpdates.mockResolvedValue([
      {
        id: 401,
        local_date: '2026-12-01',
        history: [
          {
            version: 1,
            kind: 'AMENDMENT',
            recorded_at: '2026-12-01T17:00:00Z',
            today_summary: 'Initial summary',
            tomorrow_plan: 'Next steps',
            reason: 'Old prior reason that must not prefill',
            directive_progress: [
              { directive_id: 9, percentage: 50, work_summary: 'Initial directive summary', next_action: 'Continue' },
            ],
          },
        ],
      },
    ])
    hrOpsApi.submitWorkUpdate.mockResolvedValue({ date: '2026-12-01', late: false })
    hrOpsApi.amendWorkUpdate.mockResolvedValue({ date: '2026-12-01', late: false })

    render(<WorkUpdate />)

    await waitFor(() => {
      expect(screen.getByText('Audit Policy')).toBeDefined()
    })

    // 1. Normal submission requires Today's Summary, has no Amendment Reason input, and preserves blockers payload
    fireEvent.click(screen.getByRole('button', { name: /\+ Submit Daily Update/i }))
    await waitFor(() => {
      expect(screen.getByLabelText("Today's Summary")).toBeDefined()
    })
    expect(screen.queryByLabelText('Amendment Reason')).toBeNull()
    const normalSummaryInput = screen.getByLabelText("Today's Summary")
    expect(normalSummaryInput.required).toBe(true)

    fireEvent.change(screen.getByLabelText('Work summary for Audit Policy'), {
      target: { value: 'Completed half of audit' },
    })
    const normalForm = screen.getByRole('button', { name: 'Submit Update' }).closest('form')
    fireEvent.submit(normalForm)
    await waitFor(() => {
      expect(within(normalForm).getByText("Today's summary is required.")).toBeDefined()
    })
    expect(hrOpsApi.submitWorkUpdate).not.toHaveBeenCalled()

    fireEvent.change(normalSummaryInput, {
      target: { value: 'Normal daily summary' },
    })
    fireEvent.change(screen.getByPlaceholderText('Describe any blocker requiring CEO attention...'), {
      target: { value: 'Waiting on finance sign-off' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Submit Update' }))

    await waitFor(() => {
      expect(hrOpsApi.submitWorkUpdate).toHaveBeenCalledTimes(1)
    })
    expect(await screen.findByText(/Daily work update submitted for 2026-12-01\./)).toBeDefined()
    expect(hrOpsApi.submitWorkUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        date: '2026-12-01',
        today_summary: 'Normal daily summary',
        blockers: [
          {
            summary: 'Waiting on finance sign-off',
            directive_id: null,
            work_item_id: null,
          },
        ],
      })
    )
    expect(hrOpsApi.submitWorkUpdate.mock.calls[0][0]).not.toHaveProperty('reason')

    // 2. Amend mode makes Amendment Reason optional per Contract §12.3, resets old snapshot reason, and accepts blank/whitespace reason
    fireEvent.click(screen.getByRole('button', { name: /Amend Daily Update/i }))
    const reasonInput = await screen.findByLabelText('Amendment Reason')
    expect(reasonInput.required).toBe(false)
    expect(reasonInput.value).toBe('')

    // Submit Amend with blank reason -> allowed per §12.3
    const amendForm = screen.getByRole('button', { name: 'Amend Update' }).closest('form')
    fireEvent.change(reasonInput, { target: { value: '   ' } })
    fireEvent.submit(amendForm)
    await waitFor(() => {
      expect(hrOpsApi.amendWorkUpdate).toHaveBeenCalledTimes(1)
    })
    const blankReasonPayload = hrOpsApi.amendWorkUpdate.mock.calls[0][0]
    expect(blankReasonPayload).toEqual({
      date: '2026-12-01',
      today_summary: 'Initial summary',
      tomorrow_plan: 'Next steps',
      progress_entries: [
        {
          directive_id: 9,
          percentage: 50,
          work_summary: 'Initial directive summary',
          next_action: 'Continue',
        },
      ],
      work_item_entries: [],
      reason: '',
    })
    expect(blankReasonPayload).not.toHaveProperty('blockers')

    // Reopen Amend after a drafted reason was cancelled -> resets draft reason cleanly
    fireEvent.click(screen.getByRole('button', { name: /Amend Daily Update/i }))
    const draftReasonInput = await screen.findByLabelText('Amendment Reason')
    fireEvent.change(draftReasonInput, { target: { value: 'Draft aborted reason' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.click(screen.getByRole('button', { name: /Amend Daily Update/i }))
    const reopenedReasonInput = await screen.findByLabelText('Amendment Reason')
    expect(reopenedReasonInput.value).toBe('')

    // 3. Valid amendment with populated reason sends trimmed reason and completely omits blockers (even if blocker input was touched)
    fireEvent.change(screen.getByPlaceholderText('Describe any blocker requiring CEO attention...'), {
      target: { value: 'Must not be sent on amend' },
    })
    fireEvent.change(reopenedReasonInput, {
      target: { value: '  Adjusted percentage after late verification  ' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Amend Update' }))

    await waitFor(() => {
      expect(hrOpsApi.amendWorkUpdate).toHaveBeenCalledTimes(2)
    })
    const amendPayload = hrOpsApi.amendWorkUpdate.mock.calls[1][0]
    expect(amendPayload).toEqual({
      date: '2026-12-01',
      today_summary: 'Initial summary',
      tomorrow_plan: 'Next steps',
      progress_entries: [
        {
          directive_id: 9,
          percentage: 50,
          work_summary: 'Initial directive summary',
          next_action: 'Continue',
        },
      ],
      work_item_entries: [],
      reason: 'Adjusted percentage after late verification',
    })
    expect(amendPayload).not.toHaveProperty('blockers')

    // 4. Amendment permits blank today_summary when other required validations pass and omits blockers
    expect(await screen.findByText(/Daily work update amended for 2026-12-01\./)).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: /Amend Daily Update/i }))
    const amendSummaryInput = await screen.findByLabelText("Today's Summary")
    expect(amendSummaryInput.required).toBe(false)

    fireEvent.change(amendSummaryInput, { target: { value: '   ' } })
    fireEvent.change(screen.getByLabelText('Amendment Reason'), {
      target: { value: 'Amend directive percentages only' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Amend Update' }))

    await waitFor(() => {
      expect(hrOpsApi.amendWorkUpdate).toHaveBeenCalledTimes(3)
    })
    const blankSummaryAmendPayload = hrOpsApi.amendWorkUpdate.mock.calls[2][0]
    expect(blankSummaryAmendPayload).toEqual({
      date: '2026-12-01',
      today_summary: '',
      tomorrow_plan: 'Next steps',
      progress_entries: [
        {
          directive_id: 9,
          percentage: 50,
          work_summary: 'Initial directive summary',
          next_action: 'Continue',
        },
      ],
      work_item_entries: [],
      reason: 'Amend directive percentages only',
    })
    expect(blankSummaryAmendPayload).not.toHaveProperty('blockers')
  })

  it('validates completion evidence file type and 10MB size client-side per B-10', async () => {
    hrOpsApi.getDirectives.mockResolvedValue([
      {
        id: 77,
        title: 'Upload Proof Directive',
        domain: 'HR',
        priority: 'HIGH',
        status: 'IN_PROGRESS',
        latest_completion_request: null,
        latest_cancellation_request: null,
      },
    ])
    hrOpsApi.getDirectiveById.mockResolvedValue({
      id: 77,
      title: 'Upload Proof Directive',
      evidence_required: true,
    })

    render(<WorkUpdate />)
    fireEvent.click(await screen.findByRole('button', { name: 'Request Completion' }))

    await waitFor(() => {
      expect(screen.getByText(/Evidence Files \* \(Required/i)).toBeDefined()
    })

    const fileInput = screen.getByLabelText(/Evidence Files/i)
    fireEvent.change(screen.getByLabelText(/Completion Summary \*/i), {
      target: { value: 'Completed with attachments' },
    })

    const badExtFile = new File(['hello'], 'notes.txt', { type: 'text/plain' })
    fireEvent.change(fileInput, { target: { files: [badExtFile] } })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    expect(await screen.findByText(/Unsupported file type/i)).toBeDefined()
    expect(hrOpsApi.requestDirectiveCompletion).not.toHaveBeenCalled()

    const oversizedFile = new File(['x'], 'huge.pdf', { type: 'application/pdf' })
    Object.defineProperty(oversizedFile, 'size', { value: 10 * 1024 * 1024 + 1 })
    fireEvent.change(fileInput, { target: { files: [oversizedFile] } })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    expect(await screen.findByText(/exceeds the maximum allowed size of 10 MB/i)).toBeDefined()
    expect(hrOpsApi.requestDirectiveCompletion).not.toHaveBeenCalled()
  })

  it('filters Daily Update Work Item dropdown to ACTIVE items, submits work_item_summary & blocker_directive_id, and shows Work Item modal errors inline', async () => {
    hrOpsApi.getDirectives.mockResolvedValue([
      { id: 9, title: 'Active Policy Directive', status: 'IN_PROGRESS', priority: 'HIGH', domain: 'HR' },
    ])
    hrOpsApi.getWorkItems.mockResolvedValue([
      { id: 31, title: 'Onboarding Checklist', status: 'ACTIVE' },
      { id: 32, title: 'Archived Initiative', status: 'COMPLETED' },
    ])
    hrOpsApi.submitWorkUpdate.mockResolvedValue({ id: 500, date: '2026-12-01', late: false })
    hrOpsApi.createWorkItem.mockRejectedValueOnce({
      response: { data: { detail: 'Duplicate work item title.' } },
    })

    render(<WorkUpdate />)
    fireEvent.click(await screen.findByRole('button', { name: /Submit Daily Update/i }))

    const workItemSelect = await screen.findByLabelText(/Work Item Entry \(Optional\)/i)
    expect(within(workItemSelect).getByText('Onboarding Checklist')).toBeDefined()
    expect(within(workItemSelect).queryByText('Archived Initiative')).toBeNull()

    fireEvent.change(screen.getByLabelText('Work summary for Active Policy Directive'), {
      target: { value: 'Reviewed handbook sections' },
    })
    fireEvent.change(workItemSelect, { target: { value: '31' } })
    fireEvent.change(screen.getByLabelText(/Work Item Summary \(Optional\)/i), {
      target: { value: 'Updated 5 new-hire folders' },
    })
    fireEvent.change(screen.getByLabelText(/Today's Summary/i), {
      target: { value: 'Completed onboarding audit' },
    })
    fireEvent.change(screen.getByLabelText(/Flagged Blocker \(Optional\)/i), {
      target: { value: 'Waiting on IT laptop dispatch' },
    })
    fireEvent.change(screen.getByLabelText(/Linked Directive for Blocker \(Optional\)/i), {
      target: { value: '9' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Submit Update' }))

    await waitFor(() => {
      expect(hrOpsApi.submitWorkUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          work_item_entries: [{ work_item_id: 31, work_summary: 'Updated 5 new-hire folders' }],
          blockers: [
            {
              summary: 'Waiting on IT laptop dispatch',
              directive_id: 9,
              work_item_id: 31,
            },
          ],
        })
      )
    })

    fireEvent.click(screen.getByRole('button', { name: /\+ New Work Item/i }))
    const workItemDialog = (await screen.findByText('New HR Work Item')).closest('div.fixed')
    const titleInput = workItemDialog.querySelector('input[type="text"]')
    fireEvent.change(titleInput, { target: { value: 'Onboarding Checklist' } })
    fireEvent.click(within(workItemDialog).getByRole('button', { name: 'Save Work Item' }))

    expect(await within(workItemDialog).findByText('Duplicate work item title.')).toBeDefined()
  })

  it('handles HR My Blockers tab: 403 ceo_only (without misleading empty state), error + Retry, missing IDs, and valid blocker resolution (TS-D-61)', async () => {
    hrOpsApi.getBlockers
      .mockRejectedValueOnce({
        response: { status: 403, data: { code: 'ceo_only', detail: 'Only CEO can view all blockers.' } },
      })
      .mockRejectedValueOnce(new Error('Network error loading blockers'))
      .mockResolvedValueOnce([
        { id: null, summary: 'Corrupt blocker row missing server ID', age_hours: 3 },
        { id: 501, summary: 'Payroll tax portal OTP failed', age_hours: 10, reported_at: '2026-12-05T09:00:00Z', directive_id: 9 },
      ])
      .mockResolvedValueOnce([])

    hrOpsApi.resolveBlocker.mockResolvedValueOnce({ id: 501, status: 'RESOLVED' })

    render(<WorkUpdate />)

    const blockersTab = await screen.findByRole('button', { name: /My Blockers/i })
    fireEvent.click(blockersTab)

    // 1. 403 ceo_only shows explicit permission-denied notice, NOT empty state
    const deniedBox = await screen.findByTestId('hr-blockers-permission-denied')
    expect(deniedBox).toBeDefined()
    expect(screen.queryByText('No open blockers reported.')).toBeNull()

    // 2. Retry hits transient error and surfaces error banner with Retry, NOT empty state
    fireEvent.click(within(deniedBox).getByRole('button', { name: 'Retry' }))
    const errBox = await screen.findByTestId('hr-blockers-load-error')
    expect(errBox).toBeDefined()
    expect(screen.queryByText('No open blockers reported.')).toBeNull()

    // 3. Retry succeeds: item without ID disables resolve with warning; item with ID resolves with trimmed note
    fireEvent.click(within(errBox).getByRole('button', { name: 'Retry' }))
    expect(await screen.findByText(/Blocker ID unavailable — resolution is disabled/i)).toBeDefined()
    expect(screen.getByText('Payroll tax portal OTP failed')).toBeDefined()

    const resolveButtons = screen.getAllByRole('button', { name: 'Resolve Blocker' })
    expect(resolveButtons[0].disabled).toBe(true)
    expect(resolveButtons[1].disabled).toBe(false)

    fireEvent.click(resolveButtons[1])
    const resolveModal = (await screen.findByText('Resolve Blocker #501')).closest('div.fixed')
    fireEvent.click(within(resolveModal).getByRole('button', { name: 'Confirm Resolve' }))
    expect(await within(resolveModal).findByText('A non-empty resolution note is required.')).toBeDefined()
    expect(hrOpsApi.resolveBlocker).not.toHaveBeenCalled()

    fireEvent.change(within(resolveModal).getByLabelText(/Resolution Note \*/i), {
      target: { value: '  Verified portal access restored  ' },
    })
    fireEvent.click(within(resolveModal).getByRole('button', { name: 'Confirm Resolve' }))

    await waitFor(() => {
      expect(hrOpsApi.resolveBlocker).toHaveBeenCalledWith(501, { note: 'Verified portal access restored' })
      expect(screen.getByText('No open blockers reported.')).toBeDefined()
    })
  })
})
