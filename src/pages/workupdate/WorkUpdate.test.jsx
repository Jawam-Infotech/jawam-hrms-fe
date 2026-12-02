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

  it('reads dir.latest_completion_request?.id after completion-request reload and uses original_name for evidence download', async () => {
    hrOpsApi.getDirectives
      .mockResolvedValueOnce([
        {
          id: 9,
          title: 'Complete Q4 Audit',
          domain: 'HR',
          priority: 'HIGH',
          status: 'ASSIGNED',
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
          status: 'IN_PROGRESS',
          guidance: 'Finalize all records',
          due_date: '2026-12-15',
          latest_completion_request: { id: 55 },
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

  it('excludes REOPENED from active directives, enforces integer 0-100 percentage, and prefills amend from local_date & history', async () => {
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
    hrOpsApi.getWorkUpdates.mockResolvedValue([
      {
        id: 51,
        local_date: '2026-12-01',
        late: false,
        history: [
          {
            version: 1,
            today_summary: 'Initial summary v1',
            tomorrow_plan: 'Initial plan v1',
            progress_entries: [
              { directive_id: 9, percentage: 30, work_summary: 'v1 audit work', next_action: 'Step 1' },
            ],
          },
          {
            version: 2,
            today_summary: 'Latest summary from history v2',
            tomorrow_plan: 'Latest plan from history v2',
            progress_entries: [
              { directive_id: 9, percentage: 75, work_summary: 'v2 audit work', next_action: 'Finalize audit' },
              { directive_id: 10, percentage: 40, work_summary: 'Clarified policy items', next_action: 'Get signoff' },
            ],
          },
        ],
      },
    ])
    hrOpsApi.amendWorkUpdate.mockResolvedValue({ date: '2026-12-01', late: false })

    render(<WorkUpdate />)

    await waitFor(() => {
      // Active Directives card shows 2 (IN_PROGRESS + CLARIFICATION_REQUESTED), excluding REOPENED
      expect(screen.getByText('Active Directives').parentElement.textContent).toContain('2')
    })

    // 1. Open Submit modal and test integer 0-100 percentage validation + REOPENED exclusion
    fireEvent.click(screen.getByRole('button', { name: /\+ Submit Daily Update/i }))
    await waitFor(() => {
      expect(screen.getByText(/Active Directive Progress Entries \(2\)/i)).toBeDefined()
    })
    expect(screen.queryByLabelText('Percentage for Reopened Audit Followup')).toBeNull()

    fireEvent.change(screen.getByLabelText("Today's Summary"), { target: { value: 'Daily summary' } })
    fireEvent.change(screen.getByLabelText('Percentage for Complete Q4 Audit'), { target: { value: '45.5' } })
    fireEvent.change(screen.getByLabelText('Work summary for Complete Q4 Audit'), { target: { value: 'Halfway' } })
    fireEvent.change(screen.getByLabelText('Percentage for Policy Handbook Update'), { target: { value: '50' } })
    fireEvent.change(screen.getByLabelText('Work summary for Policy Handbook Update'), { target: { value: 'Drafted' } })

    fireEvent.submit(screen.getByRole('button', { name: 'Submit Update' }).closest('form'))

    await waitFor(() => {
      expect(screen.getAllByText(/must be an integer between 0 and 100/i).length).toBeGreaterThan(0)
    })
    expect(hrOpsApi.submitWorkUpdate).not.toHaveBeenCalled()

    // Close modal and test Work Updates tab Amend prefill from local_date & history
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.click(screen.getByRole('button', { name: /Work Updates \(1\)/i }))

    await waitFor(() => {
      expect(screen.getByText('2026-12-01')).toBeDefined()
      expect(screen.getByText('Latest summary from history v2')).toBeDefined()
    })

    fireEvent.click(screen.getByRole('button', { name: 'Amend' }))

    await waitFor(() => {
      expect(screen.getByLabelText('Update Date').value).toBe('2026-12-01')
      expect(screen.getByLabelText("Today's Summary").value).toBe('Latest summary from history v2')
      expect(screen.getByLabelText('Percentage for Complete Q4 Audit').value).toBe('75')
      expect(screen.getByLabelText('Work summary for Complete Q4 Audit').value).toBe('v2 audit work')
      expect(screen.getByLabelText('Next action for Complete Q4 Audit').value).toBe('Finalize audit')
      expect(screen.getByLabelText('Percentage for Policy Handbook Update').value).toBe('40')
    })

    fireEvent.click(screen.getByRole('button', { name: 'Amend Update' }))
    await waitFor(() => {
      expect(hrOpsApi.amendWorkUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          date: '2026-12-01',
          today_summary: 'Latest summary from history v2',
          progress_entries: [
            expect.objectContaining({ directive_id: 9, percentage: 75, work_summary: 'v2 audit work' }),
            expect.objectContaining({ directive_id: 10, percentage: 40, work_summary: 'Clarified policy items' }),
          ],
        })
      )
    })
  })
})
