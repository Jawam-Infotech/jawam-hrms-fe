// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BrowserRouter } from 'react-router-dom'
import { UserContext } from '../../context/UserContext.jsx'
import Timesheet from './Timesheet.jsx'

vi.mock('../../layouts/DashboardLayout', () => ({
  default: ({ children }) => <div data-testid="dashboard-layout">{children}</div>,
}))

vi.mock('../../services/api/index.js', () => ({
  projectsApi: {
    getProjects: vi.fn(),
    getTasks: vi.fn(),
  },
  timesheetApi: {
    getEmployeeDashboard: vi.fn(),
    getDayView: vi.fn(),
    getWeeklySummary: vi.fn(),
    createSession: vi.fn(),
    deleteSession: vi.fn(),
    submitDay: vi.fn(),
    getOwnSubmissions: vi.fn(),
    getApprovalQueue: vi.fn(),
    getCorrections: vi.fn(),
    getReconciliations: vi.fn(),
    decideSubmission: vi.fn(),
    decideCorrection: vi.fn(),
    decideReconciliation: vi.fn(),
    proposeDesignation: vi.fn(),
    confirmDesignation: vi.fn(),
    getDesignations: vi.fn(),
    getMissingManagerFlags: vi.fn(),
    resolveMissingManagerFlag: vi.fn(),
  },
}))

vi.mock('../../services/api/employee.api.js', () => ({
  getEmployees: vi.fn().mockResolvedValue({
    results: [
      { id: 21, name: 'Emp Arjun', role: 'EMPLOYEE' },
      { id: 25, name: 'Lead Kavita', role: 'TL' },
    ],
  }),
}))

import { projectsApi, timesheetApi } from '../../services/api/index.js'

afterEach(cleanup)

describe('Timesheet Phase 3: Daily Submission & TL Approval Queue', () => {
  const mockEmployee = {
    id: 101,
    name: 'Dev Rohan',
    role: 'EMPLOYEE',
  }

  const mockTL = {
    id: 201,
    name: 'Lead Priya',
    role: 'TL',
  }

  const mockHR = {
    id: 301,
    name: 'HR Maya',
    role: 'HR',
  }

  const mockCEO = {
    id: 401,
    name: 'CEO Boss',
    role: 'CEO',
  }

  const sampleDayWithSessions = {
    date: '2026-11-26',
    total_minutes: 480,
    budget: {
      budget_status: 'within_budget',
      budget_minutes: 480,
      logged_minutes: 480,
      warnings: [],
    },
    segments: [
      {
        id: 'sess-101',
        start_at: '2026-11-26T09:00:00+05:30',
        end_at: '2026-11-26T17:00:00+05:30',
        duration_minutes: 480,
        category: 'PROJECT',
        project_name: 'Core System',
        task_name: 'Database Migration',
        description: 'Completed migration scripts',
      },
    ],
  }

  const sampleApprovalQueue = [
    {
      id: 77,
      employee_id: 101,
      employee_name: 'Dev Rohan',
      date: '2026-11-26',
      version: 1,
      status: 'SUBMITTED',
      total_minutes: 480,
      submitted_at: '2026-11-26T18:00:00+05:30',
      segments: [
        {
          id: 'sess-101',
          start_at: '2026-11-26T09:00:00+05:30',
          end_at: '2026-11-26T17:00:00+05:30',
          duration_minutes: 480,
          category: 'PROJECT',
          project_name: 'Core System',
          task_name: 'Database Migration',
          description: 'Completed migration scripts',
        },
      ],
    },
  ]

  beforeEach(() => {
    vi.clearAllMocks()
    timesheetApi.getEmployeeDashboard.mockResolvedValue({ date: '2026-11-26' })
    projectsApi.getProjects.mockResolvedValue({ results: [] })
    projectsApi.getTasks.mockResolvedValue({ results: [] })
    timesheetApi.getDayView.mockResolvedValue(sampleDayWithSessions)
    timesheetApi.getWeeklySummary.mockResolvedValue({ total_minutes: 480, target_minutes: 2400 })
    timesheetApi.getOwnSubmissions.mockResolvedValue([])
    timesheetApi.getApprovalQueue.mockResolvedValue(sampleApprovalQueue)
    timesheetApi.getCorrections.mockResolvedValue([])
    timesheetApi.getReconciliations.mockResolvedValue([])
    timesheetApi.getDesignations.mockResolvedValue([])
    timesheetApi.getMissingManagerFlags.mockResolvedValue([])
  })

  function renderTimesheet(user = mockEmployee) {
    return render(
      <UserContext.Provider value={{ user }}>
        <BrowserRouter>
          <Timesheet />
        </BrowserRouter>
      </UserContext.Provider>
    )
  }

  it('submits day timesheet and locks the day for reviews (TS-D-49)', async () => {
    timesheetApi.submitDay.mockResolvedValue({
      id: 77,
      date: '2026-11-26',
      version: 1,
      status: 'SUBMITTED',
      submitted_at: '2026-11-26T18:00:00+05:30',
    })

    renderTimesheet(mockEmployee)

    await waitFor(() => {
      expect(timesheetApi.getDayView).toHaveBeenCalledWith('2026-11-26')
      expect(screen.getByRole('button', { name: /Submit Day's Timesheet/i })).toBeDefined()
    })

    const submitBtn = screen.getByRole('button', { name: /Submit Day's Timesheet/i })
    fireEvent.click(submitBtn)

    await waitFor(() => {
      expect(timesheetApi.submitDay).toHaveBeenCalledWith('2026-11-26')
    })

    await waitFor(() => {
      expect(screen.getByText(/Timesheet submitted successfully for reporting TL review/i)).toBeDefined()
      expect(screen.getByText(/Day Locked \(SUBMITTED\)/i)).toBeDefined()
    })
  })

  it('displays rejection reason from TL and unlocks form for revision (TS-D-49)', async () => {
    timesheetApi.getOwnSubmissions.mockResolvedValue([
      {
        id: 77,
        date: '2026-11-26',
        version: 1,
        status: 'REJECTED',
        rejection_reason: 'Please split 8h into specific subtask deliverables.',
      },
    ])

    renderTimesheet(mockEmployee)

    await waitFor(() => {
      expect(screen.getByText(/Timesheet Rejected \(v1\)/i)).toBeDefined()
      expect(screen.getByText(/Please split 8h into specific subtask deliverables/i)).toBeDefined()
    })

    // Form remains active so employee can revise
    expect(screen.getByRole('button', { name: /Save Entry/i })).toBeDefined()
    expect(screen.getByRole('button', { name: /Submit Day's Timesheet/i })).toBeDefined()
  })

  it('hides Submit Day button for HR and CEO roles (G-10, P5 Amendment A)', async () => {
    // 1. CEO
    const { unmount } = renderTimesheet(mockCEO)
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /Submit Day's Timesheet/i })).toBeNull()
    })
    unmount()

    // 2. HR
    renderTimesheet(mockHR)
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /Submit Day's Timesheet/i })).toBeNull()
    })
  })

  it('renders TL Approvals Queue tab and allows approving a direct report submission (TS-D-52)', async () => {
    timesheetApi.decideSubmission.mockResolvedValue({
      id: 77,
      status: 'APPROVED',
    })

    renderTimesheet(mockTL)

    // TL should see Approvals Queue tab with badge 1
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Approvals Queue/i })).toBeDefined()
      expect(screen.getByText('1')).toBeDefined()
    })

    const queueTab = screen.getByRole('button', { name: /Approvals Queue/i })
    fireEvent.click(queueTab)

    await waitFor(() => {
      expect(screen.getByText('Dev Rohan')).toBeDefined()
      expect(screen.getByRole('button', { name: /Approve Day/i })).toBeDefined()
      expect(screen.getByRole('button', { name: /Reject/i })).toBeDefined()
    })

    // Expand details to view segments
    const viewDetailsBtn = screen.getByRole('button', { name: /View Details/i })
    fireEvent.click(viewDetailsBtn)

    await waitFor(() => {
      expect(screen.getByText('Core System')).toBeDefined()
    })

    const approveBtn = screen.getByRole('button', { name: /Approve Day/i })
    fireEvent.click(approveBtn)

    await waitFor(() => {
      expect(timesheetApi.decideSubmission).toHaveBeenCalledWith(77, {
        action: 'APPROVE',
      })
    })
  })

  it('enforces mandatory rejection reason when rejecting a submission (Register D-08, TS-D-49)', async () => {
    timesheetApi.decideSubmission.mockResolvedValue({
      id: 77,
      status: 'REJECTED',
    })

    renderTimesheet(mockTL)

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Approvals Queue/i })).toBeDefined()
    })

    const queueTab = screen.getByRole('button', { name: /Approvals Queue/i })
    fireEvent.click(queueTab)

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Reject/i })).toBeDefined()
    })

    const rejectBtn = screen.getByRole('button', { name: /Reject/i })
    fireEvent.click(rejectBtn)

    // Modal opens
    await waitFor(() => {
      expect(screen.getByText(/Reject Timesheet Submission/i)).toBeDefined()
    })

    // Attempt confirming with empty reason
    const confirmRejectBtn = screen.getByRole('button', { name: /Confirm Rejection/i })
    fireEvent.click(confirmRejectBtn)

    expect(screen.getByText(/A specific rejection reason is mandatory/i)).toBeDefined()
    expect(timesheetApi.decideSubmission).not.toHaveBeenCalled()

    // Type valid reason
    const textarea = screen.getByPlaceholderText(/State clear, actionable reasons/i)
    fireEvent.change(textarea, { target: { value: 'Hours exceed agreed sprint allocation.' } })

    fireEvent.click(confirmRejectBtn)

    await waitFor(() => {
      expect(timesheetApi.decideSubmission).toHaveBeenCalledWith(77, {
        action: 'REJECT',
        reason: 'Hours exceed agreed sprint allocation.',
      })
    })
  })

  it('displays prohibited error when self-approval is attempted (TS-D-52)', async () => {
    timesheetApi.decideSubmission.mockRejectedValue({
      response: {
        status: 403,
        data: {
          code: 'self_approval',
          detail: 'Self-approval is prohibited.',
        },
      },
    })

    renderTimesheet(mockTL)

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Approvals Queue/i })).toBeDefined()
    })

    const queueTab = screen.getByRole('button', { name: /Approvals Queue/i })
    fireEvent.click(queueTab)

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Approve Day/i })).toBeDefined()
    })

    const approveBtn = screen.getByRole('button', { name: /Approve Day/i })
    fireEvent.click(approveBtn)

    await waitFor(() => {
      expect(screen.getByText(/Self-approval is strictly prohibited \(TS-D-52\)/i)).toBeDefined()
    })
  })

  it('allows CEO to access Approvals Queue and review TL submissions', async () => {
    timesheetApi.getApprovalQueue.mockResolvedValue([
      {
        id: 88,
        employee_id: 201,
        employee_name: 'Lead Shivani',
        date: '2026-11-26',
        version: 1,
        status: 'SUBMITTED',
        total_minutes: 480,
        segments: [],
      },
    ])
    timesheetApi.decideSubmission.mockResolvedValue({ id: 88, status: 'APPROVED' })

    renderTimesheet(mockCEO)

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Approvals Queue/i })).toBeDefined()
    })

    const queueTab = screen.getByRole('button', { name: /Approvals Queue/i })
    fireEvent.click(queueTab)

    await waitFor(() => {
      expect(screen.getByText('Lead Shivani')).toBeDefined()
      expect(screen.getByText('Team Lead Approvals Queue')).toBeDefined()
      expect(screen.getByRole('button', { name: /Approve Day/i })).toBeDefined()
    })

    fireEvent.click(screen.getByRole('button', { name: /Approve Day/i }))

    await waitFor(() => {
      expect(timesheetApi.decideSubmission).toHaveBeenCalledWith(88, { action: 'APPROVE' })
    })
  })

  it('uses distinct composite keys for same-ID submission and correction items and renders change_type badges (H-08, M-06)', async () => {
    timesheetApi.getApprovalQueue.mockResolvedValue([
      {
        id: 1,
        employee_id: 101,
        employee_name: 'Dev Rohan',
        date: '2026-11-26',
        version: 1,
        status: 'SUBMITTED',
        total_minutes: 120,
        segments: [
          {
            id: 10,
            project_name: 'Submission Project',
            task_name: 'Submission Task',
            start_at: '2026-11-26T09:00:00+05:30',
            end_at: '2026-11-26T11:00:00+05:30',
            duration_minutes: 120,
          },
        ],
      },
    ])
    timesheetApi.getCorrections.mockResolvedValue([
      {
        id: 1,
        employee_id: 102,
        employee_name: 'Dev Meera',
        date: '2026-11-26',
        status: 'PENDING',
        reason: 'Adjusted deployment time',
        entries: [
          {
            id: 20,
            change_type: 'CHANGED',
            project_name: 'Correction Project',
            task_name: 'Correction Task',
            start_at: '2026-11-26T12:00:00+05:30',
            end_at: '2026-11-26T14:00:00+05:30',
          },
        ],
      },
    ])

    renderTimesheet(mockTL)

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Approvals Queue/i })).toBeDefined()
    })

    fireEvent.click(screen.getByRole('button', { name: /Approvals Queue/i }))

    await waitFor(() => {
      expect(screen.getByText('Dev Rohan')).toBeDefined()
      expect(screen.getByText('Dev Meera')).toBeDefined()
    })

    // Expand only the first card (Submission #1) -> Correction #1 must remain collapsed!
    const viewDetailsButtons = screen.getAllByRole('button', { name: /View Details/i })
    fireEvent.click(viewDetailsButtons[0])

    await waitFor(() => {
      expect(screen.getByText('Submission Project')).toBeDefined()
      expect(screen.queryByText('Correction Project')).toBeNull()
    })

    // Now expand Correction #1 and verify change_type badge renders
    fireEvent.click(screen.getByRole('button', { name: /View Details/i }))

    await waitFor(() => {
      expect(screen.getByText('Correction Project')).toBeDefined()
      expect(screen.getByText('CHANGED')).toBeDefined()
    })
  })

  it('allows TL to decide pending reconciliations and hides reconciliation decisions from CEO (H-05)', async () => {
    timesheetApi.getApprovalQueue.mockResolvedValue([])
    timesheetApi.getReconciliations.mockResolvedValue([
      {
        id: 4,
        employee_id: 21,
        local_date: '2026-11-10',
        discrepancy_flag_id: 12,
        status: 'PENDING',
        reason: 'Checked out late for production hotfix',
      },
    ])
    timesheetApi.decideReconciliation.mockResolvedValue({ id: 4, status: 'APPROVED' })

    renderTimesheet(mockTL)

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Approvals Queue/i })).toBeDefined()
    })

    fireEvent.click(screen.getByRole('button', { name: /Approvals Queue/i }))

    await waitFor(() => {
      expect(screen.getByText(/Pending Reconciliation Requests \(1\)/i)).toBeDefined()
      expect(screen.getByText('Emp Arjun')).toBeDefined()
      expect(screen.getByRole('button', { name: /Approve Reconciliation/i })).toBeDefined()
    })

    fireEvent.click(screen.getByRole('button', { name: /Approve Reconciliation/i }))

    await waitFor(() => {
      expect(timesheetApi.decideReconciliation).toHaveBeenCalledWith(4, { action: 'APPROVE', reason: '' })
    })
  })

  it('allows HR to propose designations and CEO to confirm designation & resolve missing manager flag (H-07)', async () => {
    timesheetApi.proposeDesignation.mockResolvedValue({
      id: 3,
      subject_employee_id: 21,
      designee_id: 25,
      status: 'PROPOSED',
    })
    timesheetApi.confirmDesignation.mockResolvedValue({
      id: 3,
      subject_employee_id: 21,
      designee_id: 25,
      status: 'CONFIRMED',
    })
    timesheetApi.getMissingManagerFlags.mockResolvedValue([
      {
        id: 7,
        employee_id: 21,
        detected_at: '2026-11-10T03:30:00+00:00',
        resolved_at: null,
        resolution_note: '',
      },
    ])
    timesheetApi.resolveMissingManagerFlag.mockResolvedValue({ id: 7, resolved_at: '2026-12-01T10:00:00Z' })

    // 1. HR proposes designation
    const { unmount } = renderTimesheet(mockHR)
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Governance/i })).toBeDefined()
    })
    fireEvent.click(screen.getByRole('button', { name: /Governance/i }))

    await waitFor(() => {
      expect(screen.getByLabelText('Subject Employee')).toBeDefined()
    })

    fireEvent.change(screen.getByLabelText('Subject Employee'), { target: { value: '21' } })
    fireEvent.change(screen.getByLabelText('Designee Reviewer'), { target: { value: '25' } })
    fireEvent.click(screen.getByRole('button', { name: /Propose Designation/i }))

    await waitFor(() => {
      expect(timesheetApi.proposeDesignation).toHaveBeenCalledWith({
        subject_employee_id: 21,
        designee_id: 25,
      })
      expect(screen.getByText(/Designation #3 proposed/i)).toBeDefined()
    })

    unmount()

    // 2. CEO confirms designation by ID and resolves missing manager flag
    renderTimesheet(mockCEO)
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Governance/i })).toBeDefined()
    })
    fireEvent.click(screen.getByRole('button', { name: /Governance/i }))

    await waitFor(() => {
      expect(screen.getByLabelText('Designation ID')).toBeDefined()
    })

    fireEvent.change(screen.getByLabelText('Designation ID'), { target: { value: '3' } })
    fireEvent.click(screen.getByRole('button', { name: /Confirm Designation/i }))

    await waitFor(() => {
      expect(timesheetApi.confirmDesignation).toHaveBeenCalledWith(3)
      expect(screen.getByText(/Designation #3 confirmed/i)).toBeDefined()
    })

    fireEvent.change(screen.getByLabelText('New reporting manager for flag 7'), { target: { value: '25' } })
    fireEvent.click(screen.getByRole('button', { name: /Assign & Resolve/i }))

    await waitFor(() => {
      expect(timesheetApi.resolveMissingManagerFlag).toHaveBeenCalledWith(7, {
        new_reporting_manager_id: 25,
        note: '',
      })
    })
  })

  it('lists designations via GET, supports CEO one-click confirm, displays flag employee_name, and enables Approvals Queue for non-TL designee reviewers', async () => {
    timesheetApi.getDesignations.mockResolvedValue([
      {
        id: 8,
        subject_employee_id: 21,
        designee_id: 25,
        status: 'PROPOSED',
        created_at: '2026-12-01T15:30:45.123456+05:30',
        confirmed_at: null,
      },
    ])
    timesheetApi.getMissingManagerFlags.mockResolvedValue([
      {
        id: 9,
        employee_id: 999,
        employee_name: 'Direct Report Neha',
        detected_at: '2026-12-01T15:30:45.123456+05:30',
        resolved_at: null,
        resolution_note: '',
      },
    ])
    timesheetApi.confirmDesignation.mockResolvedValue({ id: 8, status: 'CONFIRMED' })

    const { unmount } = renderTimesheet(mockCEO)
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Governance/i })).toBeDefined()
    })
    fireEvent.click(screen.getByRole('button', { name: /Governance/i }))

    await waitFor(() => {
      expect(timesheetApi.getDesignations).toHaveBeenCalled()
      expect(screen.getByText('Designation #8')).toBeDefined()
      expect(screen.getByText('Direct Report Neha')).toBeDefined()
      expect(screen.getByRole('button', { name: 'Confirm' })).toBeDefined()
    })

    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    await waitFor(() => {
      expect(timesheetApi.confirmDesignation).toHaveBeenCalledWith(8)
    })

    unmount()

    // Non-TL confirmed employee designee sees Approvals Queue when backend returns another employee's pending reconciliation
    timesheetApi.getApprovalQueue.mockResolvedValue([])
    timesheetApi.getReconciliations.mockResolvedValue([
      {
        id: 14,
        employee_id: 999,
        employee_name: 'Direct Report Neha',
        local_date: '2026-12-01',
        discrepancy_flag_id: 19,
        status: 'PENDING',
        reason: 'Approved attendance adjustment check',
        requested_at: '2026-12-01T15:30:45.123456+05:30',
        decided_at: null,
      },
    ])
    timesheetApi.decideReconciliation.mockResolvedValue({ id: 14, status: 'APPROVED' })

    renderTimesheet(mockEmployee)
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Approvals Queue/i })).toBeDefined()
    })
    fireEvent.click(screen.getByRole('button', { name: /Approvals Queue/i }))

    await waitFor(() => {
      expect(screen.getByText(/Pending Reconciliation Requests \(1\)/i)).toBeDefined()
      expect(screen.getByText('Direct Report Neha')).toBeDefined()
      expect(screen.getByText(/Requested:/i)).toBeDefined()
    })

    fireEvent.click(screen.getByRole('button', { name: /Approve Reconciliation/i }))
    await waitFor(() => {
      expect(timesheetApi.decideReconciliation).toHaveBeenCalledWith(14, { action: 'APPROVE', reason: '' })
    })
  })

  it('renders TL approval queue segment description when provided by backend', async () => {
    timesheetApi.getApprovalQueue.mockResolvedValue([
      {
        id: 88,
        employee_id: 101,
        employee_name: 'Dev Rohan',
        date: '2026-11-26',
        version: 1,
        status: 'SUBMITTED',
        total_minutes: 120,
        segments: [
          {
            id: 501,
            start_at: '2026-11-26T09:00:00.123456+05:30',
            end_at: '2026-11-26T11:00:00.123456+05:30',
            duration_minutes: 120,
            category: 'PROJECT',
            project_name: 'Core System',
            task_name: 'Queue Contract',
            description: 'Added queue segment description field verification',
          },
        ],
      },
    ])

    renderTimesheet(mockTL)

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Approvals Queue/i })).toBeDefined()
    })
    fireEvent.click(screen.getByRole('button', { name: /Approvals Queue/i }))

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /View Details/i })).toBeDefined()
    })
    fireEvent.click(screen.getByRole('button', { name: /View Details/i }))

    await waitFor(() => {
      expect(screen.getByText('Added queue segment description field verification')).toBeDefined()
    })
    expect(screen.queryByText(/Submitted:/i)).toBeNull()
  })

  it('prevents stale post-submit day-view refresh from overwriting a newly selected date and resets submitting state', async () => {
    let resolveStalePostSubmitDayView
    const nov25Day = {
      date: '2026-11-25',
      total_minutes: 60,
      budget: null,
      segments: [
        {
          session_id: 901,
          start_at: '2026-11-25T10:00:00+05:30',
          end_at: '2026-11-25T11:00:00+05:30',
          duration_minutes: 60,
          category: 'PROJECT',
          project_name: 'Nov 25 Project',
          task_name: 'Nov 25 Task',
          description: 'Nov 25 session',
        },
      ],
    }

    timesheetApi.getDayView.mockImplementation((dateStr) => {
      if (dateStr === '2026-11-25') {
        return Promise.resolve(nov25Day)
      }
      if (timesheetApi.submitDay.mock.calls.length > 0) {
        return new Promise((resolve) => {
          resolveStalePostSubmitDayView = resolve
        })
      }
      return Promise.resolve(sampleDayWithSessions)
    })
    timesheetApi.submitDay.mockResolvedValue({ id: 77, date: '2026-11-26', status: 'SUBMITTED' })

    renderTimesheet(mockEmployee)

    await waitFor(() => {
      expect(screen.getByText('Core System')).toBeDefined()
    })

    fireEvent.click(screen.getByRole('button', { name: /Submit Day's Timesheet/i }))

    await waitFor(() => {
      expect(timesheetApi.submitDay).toHaveBeenCalledWith('2026-11-26')
    })

    // User switches to 2026-11-25 while post-submit refresh for 2026-11-26 is still pending
    fireEvent.click(screen.getByRole('button', { name: /← Prev/i }))

    await waitFor(() => {
      expect(screen.getByText('Nov 25 Project')).toBeDefined()
    })

    // Resolve stale 2026-11-26 response AFTER 2026-11-25 has loaded
    resolveStalePostSubmitDayView(sampleDayWithSessions)

    await waitFor(() => {
      expect(screen.getByText('Nov 25 Project')).toBeDefined()
      expect(screen.queryByText('Core System')).toBeNull()
      // isSubmittingDay must be reset even though the date changed mid-request
      expect(screen.getByRole('button', { name: /Submit Day's Timesheet/i }).disabled).toBe(false)
    })
  })
})
