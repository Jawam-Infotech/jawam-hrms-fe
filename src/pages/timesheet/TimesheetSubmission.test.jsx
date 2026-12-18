// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BrowserRouter } from 'react-router-dom'
import { UserContext } from '../../context/UserContext.jsx'
import Timesheet from './Timesheet.jsx'
import { createReviewDecisionHandlers } from '../../utils/timesheetUtils.js'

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
    getCompanySettings: vi.fn(),
    getDayView: vi.fn(),
    getWeeklySummary: vi.fn(),
    createSession: vi.fn(),
    deleteSession: vi.fn(),
    submitDay: vi.fn(),
    getOwnSubmissions: vi.fn(),
    getApprovalQueue: vi.fn(),
    getCorrections: vi.fn(),
    createCorrection: vi.fn(),
    withdrawCorrection: vi.fn(),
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
      { id: 401, name: 'CEO Boss', role: 'CEO', is_active: true },
    ],
  }),
  getEmployeeById: vi.fn().mockResolvedValue(null),
}))

import { projectsApi, timesheetApi } from '../../services/api/index.js'
import { getEmployeeById, getEmployees } from '../../services/api/employee.api.js'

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
    getEmployees.mockReset()
    getEmployees.mockResolvedValue({
      results: [
        { id: 21, name: 'Emp Arjun', role: 'EMPLOYEE' },
        { id: 25, name: 'Lead Kavita', role: 'TL', is_active: true },
        { id: 401, name: 'CEO Boss', role: 'CEO', is_active: true },
      ],
    })
    getEmployeeById.mockReset()
    getEmployeeById.mockResolvedValue(null)
    timesheetApi.getEmployeeDashboard.mockResolvedValue({ date: '2026-11-26' })
    timesheetApi.getCompanySettings.mockResolvedValue({ company_timezone: 'Asia/Kolkata' })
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
        can_decide: true,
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
        can_decide: true,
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
    fireEvent.change(screen.getByLabelText('Resolution note for flag 7'), {
      target: { value: '  Assigned direct TL manager  ' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Assign & Resolve/i }))

    await waitFor(() => {
      expect(timesheetApi.resolveMissingManagerFlag).toHaveBeenCalledWith(7, {
        new_reporting_manager_id: 25,
        note: 'Assigned direct TL manager',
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
        can_decide: true,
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

  it('Phase 5 TA-1: scopes CEO queue & corrections strictly to active direct-reporting TLs, excludes inactive TLs/direct reports/reconciliations, and resolves names', async () => {
    const ceoA = { id: 401, name: 'CEO Alpha', role: 'CEO', is_active: true }
    const activeDirectTL = {
      id: 201,
      first_name: 'Priya',
      last_name: 'Nair',
      username: 'pnair',
      role: 'TL',
      is_active: true,
      reporting_manager: 401,
    }
    const noFullNameTL = {
      id: 204,
      first_name: '',
      last_name: '',
      username: 'tl_username_only',
      role: 'TL',
      is_active: true,
      reporting_manager: 401,
    }
    const inactiveDirectTL = {
      id: 202,
      name: 'Inactive TL',
      role: 'TL',
      is_active: false,
      reporting_manager: 401,
    }
    const otherCeoTL = {
      id: 203,
      name: 'Other CEO TL',
      role: 'TL',
      is_active: true,
      reporting_manager: 402,
    }
    const tlDirectReport = {
      id: 105,
      name: 'TL Direct Report Emp',
      role: 'EMPLOYEE',
      is_active: true,
      reporting_manager: 201,
    }

    getEmployees.mockResolvedValue({
      results: [ceoA, activeDirectTL, noFullNameTL, inactiveDirectTL, otherCeoTL, tlDirectReport],
    })

    // Queue submissions returned by backend TA-1 endpoint (includes older pending date + historical frozen total_minutes)
    timesheetApi.getApprovalQueue.mockResolvedValue([
      {
        id: 801,
        employee_id: 201,
        employee_name: 'Priya Nair',
        local_date: '2026-10-01', // pending of any age
        version: 1,
        status: 'SUBMITTED',
        total_minutes: 180,
        segments: [
          {
            session_id: 91,
            project_name: 'Historical Snapshot Project',
            task_name: 'Historical Task',
            duration_minutes: 180,
            start_at: '2026-10-01T09:00:00+05:30',
            end_at: '2026-10-01T12:00:00+05:30',
          },
        ],
      },
      {
        id: 802,
        employee_id: 204,
        employee_name: 'tl_username_only',
        local_date: '2026-11-26',
        version: 1,
        status: 'SUBMITTED',
        total_minutes: 0, // preserve 0 without recalculating
        segments: [],
      },
    ])

    // Company-wide PENDING corrections returned to CEO read visibility:
    // Backend marks decidable CEO-reporting TL corrections with can_decide: true and read-only ones with can_decide: false.
    timesheetApi.getCorrections.mockResolvedValue([
      {
        id: 901,
        employee_id: 201,
        local_date: '2026-10-15',
        status: 'PENDING',
        can_decide: true,
        reason: 'TL missed client sync',
        entries: [
          {
            id: 11,
            change_type: 'ADDED',
            project_name: 'Audit',
            task_name: 'Sync',
            duration_minutes: 60,
            start_at: '2026-10-15T14:00:00+05:30',
            end_at: '2026-10-15T15:00:00+05:30',
          },
        ],
      },
      {
        id: 902,
        employee_id: 105, // TL's direct report -> read-only for CEO
        local_date: '2026-11-20',
        status: 'PENDING',
        can_decide: false,
        reason: 'Direct report correction',
        entries: [],
      },
      {
        id: 903,
        employee_id: 202, // Inactive TL -> read-only for CEO
        local_date: '2026-11-21',
        status: 'PENDING',
        can_decide: false,
        reason: 'Inactive TL correction',
        entries: [],
      },
      {
        id: 904,
        employee_id: 203, // Reports to CEO 402 -> read-only for CEO 401
        local_date: '2026-11-22',
        status: 'PENDING',
        can_decide: false,
        reason: 'Other CEO TL correction',
        entries: [],
      },
    ])

    // Reconciliation must never be fetched or actionable for CEO (TS-D-93 / TA-1)
    timesheetApi.getReconciliations.mockResolvedValue([
      {
        id: 777,
        employee_id: 201,
        local_date: '2026-11-20',
        status: 'PENDING',
        can_decide: false,
        reason: 'Should stay outside CEO reconciliation decisions',
      },
    ])

    renderTimesheet(ceoA)

    const approvalsBtn = await screen.findByRole('button', { name: /Approvals Queue/i })
    fireEvent.click(approvalsBtn)

    await waitFor(() => {
      expect(timesheetApi.getCorrections).toHaveBeenCalledWith({ status: 'PENDING' })
      expect(screen.getByText('Team Lead Approvals Queue')).toBeDefined()
      // Active eligible TL submission (any age) + username fallback + active eligible TL correction rendered
      expect(screen.getAllByText('Priya Nair').length).toBe(2)
      expect(screen.getByText('tl_username_only')).toBeDefined()
      expect(screen.getByText('2026-10-01')).toBeDefined()
      expect(screen.getByText(/TL missed client sync/)).toBeDefined()
    })

    // Non-decidable corrections remain visible read-only (View Only) without Approve Correction controls
    expect(screen.getByText(/Direct report correction/)).toBeDefined()
    expect(screen.getByText(/Inactive TL correction/)).toBeDefined()
    expect(screen.getByText(/Other CEO TL correction/)).toBeDefined()
    expect(screen.getAllByRole('button', { name: /Approve Correction/i }).length).toBe(1)
    expect(screen.getAllByText('View Only').length).toBe(3)
    expect(screen.queryByText(/Pending Reconciliation Requests/i)).toBeNull()
    expect(timesheetApi.getReconciliations).not.toHaveBeenCalled()

    // Frozen segment metadata preserved on View Details
    const expandButtons = screen.getAllByRole('button', { name: /View Details/i })
    fireEvent.click(expandButtons[0])
    expect(screen.getByText('Historical Snapshot Project')).toBeDefined()
  })

  it('Phase 5 TA-1: handles inactive CEO, empty CEO queue state, reporting-manager reassignment, 403/404/409/400 errors, and duplicate-decision guards', async () => {
    // 1. Inactive CEO qualifies for 0 decision actions; read-only corrections carry no Approve/Reject controls
    const inactiveCEO = { id: 401, name: 'Inactive CEO', role: 'CEO', is_active: false }
    timesheetApi.getApprovalQueue.mockResolvedValue([
      { id: 99, employee_id: 201, employee_name: 'Priya Nair', status: 'SUBMITTED', segments: [] },
    ])
    timesheetApi.getCorrections.mockResolvedValue([
      { id: 901, employee_id: 201, status: 'PENDING', can_decide: false, reason: 'Blocked for inactive CEO', entries: [] },
    ])

    const { unmount } = renderTimesheet(inactiveCEO)
    fireEvent.click(await screen.findByRole('button', { name: /Approvals Queue/i }))
    await waitFor(() => {
      expect(screen.queryByText('Priya Nair')).toBeNull()
      expect(screen.getByText(/Blocked for inactive CEO/)).toBeDefined()
      expect(screen.getByText('View Only')).toBeDefined()
    })
    expect(screen.queryByRole('button', { name: /Approve Day/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /Approve Correction/i })).toBeNull()
    unmount()

    // 2. Active CEO with no decidable items sees empty queue state when backend returns empty
    const ceoEmpty = { id: 409, name: 'CEO No TLs', role: 'CEO', is_active: true }
    getEmployees.mockResolvedValue({ results: [ceoEmpty] })
    timesheetApi.getApprovalQueue.mockResolvedValue([])
    timesheetApi.getCorrections.mockResolvedValue([])
    const { unmount: unmountEmpty } = renderTimesheet(ceoEmpty)
    fireEvent.click(await screen.findByRole('button', { name: /Approvals Queue/i }))
    await waitFor(() => {
      expect(screen.getByText('Approvals Queue is Clear')).toBeDefined()
    })
    unmountEmpty()

    // 3. Reporting-manager change (CEO-A loses authority with 403 not_approver + queue refresh; CEO-B gains authority),
    //    duplicate decision guard, trimmed rejection reason, and 400 vs 404/409 error handling
    const ceoA = { id: 401, name: 'CEO-A', role: 'CEO', is_active: true }
    const ceoB = { id: 402, name: 'CEO-B', role: 'CEO', is_active: true }
    const tlBeforeMove = { id: 201, name: 'Lead Priya', role: 'TL', is_active: true, reporting_manager: 401 }
    const tlAfterMove = { id: 201, name: 'Lead Priya', role: 'TL', is_active: true, reporting_manager: 402 }

    // CEO-A initially sees submission 801 & correction 901, then TL moves to CEO-B before CEO-A clicks Approve
    getEmployees.mockReset()
    getEmployees
      .mockResolvedValueOnce({ results: [ceoA, tlBeforeMove] }) // CEO-A initial
      .mockResolvedValueOnce({ results: [ceoA, tlBeforeMove] }) // CEO-A tab click
      .mockResolvedValueOnce({ results: [ceoA, tlAfterMove] }) // CEO-A refresh after 403 not_approver
      .mockResolvedValue({ results: [ceoB, tlAfterMove] }) // CEO-B session

    timesheetApi.getApprovalQueue.mockReset()
    timesheetApi.getApprovalQueue
      .mockResolvedValueOnce([{ id: 801, employee_id: 201, employee_name: 'Lead Priya', local_date: '2026-11-26', version: 1, status: 'SUBMITTED', total_minutes: 120, segments: [] }])
      .mockResolvedValueOnce([{ id: 801, employee_id: 201, employee_name: 'Lead Priya', local_date: '2026-11-26', version: 1, status: 'SUBMITTED', total_minutes: 120, segments: [] }])
      .mockResolvedValueOnce([]) // After reassignment, CEO-A queue is empty!
      .mockResolvedValue([{ id: 801, employee_id: 201, employee_name: 'Lead Priya', local_date: '2026-11-26', version: 1, status: 'SUBMITTED', total_minutes: 120, segments: [] }])

    timesheetApi.getCorrections.mockReset()
    timesheetApi.getCorrections
      .mockResolvedValueOnce([{ id: 901, employee_id: 201, local_date: '2026-11-26', status: 'PENDING', can_decide: true, reason: 'Reassigned TL correction', entries: [] }])
      .mockResolvedValueOnce([{ id: 901, employee_id: 201, local_date: '2026-11-26', status: 'PENDING', can_decide: true, reason: 'Reassigned TL correction', entries: [] }])
      .mockResolvedValueOnce([]) // CEO-A loses correction too after reassignment
      .mockResolvedValue([{ id: 901, employee_id: 201, local_date: '2026-11-26', status: 'PENDING', can_decide: true, reason: 'Reassigned TL correction', entries: [] }])

    timesheetApi.decideSubmission.mockRejectedValueOnce({
      response: { status: 403, data: { code: 'not_approver', detail: 'Reporting manager changed.' } },
    })

    const { unmount: unmountCeoA } = renderTimesheet(ceoA)
    fireEvent.click(await screen.findByRole('button', { name: /Approvals Queue/i }))
    await waitFor(() => {
      expect(screen.getByText(/Reassigned TL correction/)).toBeDefined()
    })

    // Former CEO-A attempts Approve Day -> backend returns 403 not_approver -> displays error & refreshes queue removing item
    fireEvent.click(screen.getByRole('button', { name: /Approve Day/i }))
    await waitFor(() => {
      expect(screen.getByText(/not authorized to approve or reject/i)).toBeDefined()
      expect(screen.getByText('Approvals Queue is Clear')).toBeDefined()
    })
    unmountCeoA()

    // New CEO-B now sees both submission 801 and correction 901, guards duplicate approval click, and refreshes
    let resolveApproveCorrection
    timesheetApi.decideCorrection
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveApproveCorrection = resolve
          })
      )
      .mockRejectedValueOnce({
        response: { status: 400, data: { code: 'reason_required', detail: 'Reason required' } },
      })
      .mockRejectedValueOnce({
        response: { status: 409, data: { code: 'stale_correction', detail: 'Stale' } },
      })

    renderTimesheet(ceoB)
    fireEvent.click(await screen.findByRole('button', { name: /Approvals Queue/i }))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Approve Correction/i })).toBeDefined()
    })

    const callsBeforeApprove = timesheetApi.getCorrections.mock.calls.length
    const approveCorrBtn = screen.getByRole('button', { name: /Approve Correction/i })
    fireEvent.click(approveCorrBtn)
    fireEvent.click(approveCorrBtn) // synchronous second click blocked!
    expect(timesheetApi.decideCorrection).toHaveBeenCalledTimes(1)
    expect(timesheetApi.decideCorrection).toHaveBeenCalledWith(901, { action: 'APPROVE' })

    resolveApproveCorrection({ id: 901, status: 'APPROVED', resulting_submission_id: 805 })
    await waitFor(() => {
      expect(timesheetApi.getCorrections).toHaveBeenCalledTimes(callsBeforeApprove + 1)
    })

    // Open Reject on Correction: 400 keeps modal & reason open; trimmed reason sent; 409 stale_correction closes modal & refreshes
    const rejectBtns = screen.getAllByRole('button', { name: 'Reject' })
    fireEvent.click(rejectBtns[1])
    const reasonBox = screen.getByPlaceholderText(/State clear, actionable reasons/i)
    fireEvent.change(reasonBox, { target: { value: '   ' } })
    fireEvent.click(screen.getByRole('button', { name: /Confirm Rejection/i }))
    expect(screen.getByText(/A specific rejection reason is mandatory/i)).toBeDefined()

    fireEvent.change(reasonBox, { target: { value: '  Hours need proof  ' } })
    fireEvent.click(screen.getByRole('button', { name: /Confirm Rejection/i }))
    await waitFor(() => {
      expect(timesheetApi.decideCorrection).toHaveBeenLastCalledWith(901, {
        action: 'REJECT',
        reason: 'Hours need proof',
      })
      expect(screen.getAllByText(/A specific rejection reason is mandatory/i).length).toBeGreaterThanOrEqual(1)
      // 400 keeps modal & typed reason open
      expect(screen.getByPlaceholderText(/State clear, actionable reasons/i).value).toBe('  Hours need proof  ')
    })

    // 409 stale_correction closes modal, shows mapped message, and refreshes queue
    fireEvent.click(screen.getByRole('button', { name: /Confirm Rejection/i }))
    await waitFor(() => {
      expect(screen.getByText(/correction is stale because an original entry is no longer current/i)).toBeDefined()
      expect(screen.queryByRole('button', { name: /Confirm Rejection/i })).toBeNull()
    })
  })

  it('Phase 5 TA-1: HR never sees Approvals Queue or submission/correction decision controls, and API queue failure clears stale items', async () => {
    // 1. HR has zero approval access or controls
    const { unmount } = renderTimesheet(mockHR)
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Governance/i })).toBeDefined()
    })
    expect(screen.queryByRole('button', { name: /Approvals Queue/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /Approve Day/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /Approve Correction/i })).toBeNull()
    expect(timesheetApi.getApprovalQueue).not.toHaveBeenCalled()
    expect(timesheetApi.decideSubmission).not.toHaveBeenCalled()
    expect(timesheetApi.decideCorrection).not.toHaveBeenCalled()
    unmount()

    // 2. CEO queue API failure clears stale items rather than showing fabricated/stale queue rows
    timesheetApi.getApprovalQueue
      .mockResolvedValueOnce([
        { id: 810, employee_id: 201, employee_name: 'Stale Lead Entry', status: 'SUBMITTED', total_minutes: 60, segments: [] },
      ])
      .mockResolvedValueOnce([
        { id: 810, employee_id: 201, employee_name: 'Stale Lead Entry', status: 'SUBMITTED', total_minutes: 60, segments: [] },
      ])
      .mockRejectedValueOnce(new Error('Queue Backend Unavailable'))

    renderTimesheet(mockCEO)
    fireEvent.click(await screen.findByRole('button', { name: /Approvals Queue/i }))
    await waitFor(() => {
      expect(screen.getByText('Stale Lead Entry')).toBeDefined()
    })

    fireEvent.click(screen.getByRole('button', { name: /Refresh Queue/i }))
    await waitFor(() => {
      expect(screen.getByText('Queue Backend Unavailable')).toBeDefined()
      expect(screen.queryByText('Stale Lead Entry')).toBeNull()
    })
  })

  it('Phase 5 correction: paginates employee lookup beyond 5 pages until next is null, guards duplicate/loop pages, and handles confirmed is_active rules', async () => {
    const activeCEO = { id: 401, name: 'CEO Primary', first_name: 'CEO', last_name: 'Primary', role: 'CEO', is_active: true }

    // 7 pages of { count, next, previous, results } — pages 1..5 have EMPLOYEE/HR without is_active,
    // page 6 has an inactive TL + duplicate employee record, page 7 (next: null) has the active direct TL
    getEmployees.mockImplementation(async ({ page = 1 } = {}) => {
      if (page === 1) {
        return {
          count: 7,
          next: 'https://api.test/api/v1/users/?page=2&page_size=100',
          previous: null,
          results: [
            activeCEO,
            { id: 501, first_name: 'Emp', last_name: 'One', role: 'EMPLOYEE', reporting_manager: 607 },
          ],
        }
      }
      if (page >= 2 && page <= 5) {
        return {
          count: 7,
          next: `https://api.test/api/v1/users/?page=${page + 1}&page_size=100`,
          previous: `https://api.test/api/v1/users/?page=${page - 1}&page_size=100`,
          results: [
            { id: 500 + page, first_name: 'HR', last_name: `Staff${page}`, role: 'HR', reporting_manager: null },
          ],
        }
      }
      if (page === 6) {
        return {
          count: 7,
          next: 'https://api.test/api/v1/users/?page=7&page_size=100',
          previous: 'https://api.test/api/v1/users/?page=5&page_size=100',
          results: [
            // Duplicate EMPLOYEE record (no is_active) must be deduplicated cleanly
            { id: 501, first_name: 'Emp', last_name: 'One', role: 'EMPLOYEE', reporting_manager: 607 },
            // Inactive TL on page 6 must stay excluded
            { id: 606, first_name: 'Inactive', last_name: 'PageSixTL', role: 'TL', is_active: false, reporting_manager: 401 },
          ],
        }
      }
      return {
        count: 7,
        next: null,
        previous: 'https://api.test/api/v1/users/?page=6&page_size=100',
        results: [
          { id: 607, first_name: 'PageSeven', last_name: 'ActiveTL', role: 'TL', is_active: true, reporting_manager: 401 },
        ],
      }
    })

    timesheetApi.getApprovalQueue.mockResolvedValue([])
    timesheetApi.getCorrections.mockResolvedValue([
      {
        id: 950,
        employee_id: 607,
        local_date: '2026-12-01',
        status: 'PENDING',
        can_decide: true,
        reason: 'Page 7 active TL correction',
        entries: [],
      },
      {
        id: 951,
        employee_id: 606,
        local_date: '2026-12-01',
        status: 'PENDING',
        can_decide: false,
        reason: 'Page 6 inactive TL correction',
        entries: [],
      },
      {
        id: 952,
        employee_id: 501,
        local_date: '2026-12-01',
        status: 'PENDING',
        can_decide: false,
        reason: 'EMPLOYEE without is_active correction',
        entries: [],
      },
    ])

    const { unmount } = renderTimesheet(activeCEO)
    fireEvent.click(await screen.findByRole('button', { name: /Approvals Queue/i }))

    await waitFor(() => {
      expect(screen.getByText('PageSeven ActiveTL')).toBeDefined()
      expect(screen.getByText(/Page 7 active TL correction/)).toBeDefined()
    })

    // Requested page_size: 100 across all 7 pages and stopped cleanly at page 7 (next: null)
    const pagesRequested = getEmployees.mock.calls.map(([arg]) => `${arg.page}:${arg.page_size}`)
    expect(pagesRequested.slice(0, 7)).toEqual([
      '1:100',
      '2:100',
      '3:100',
      '4:100',
      '5:100',
      '6:100',
      '7:100',
    ])
    expect(pagesRequested.some((p) => p.startsWith('8:'))).toBe(false)

    // Non-decidable records remain View Only without decision controls
    expect(screen.getByText(/Page 6 inactive TL correction/)).toBeDefined()
    expect(screen.getByText(/EMPLOYEE without is_active correction/)).toBeDefined()
    expect(screen.getAllByRole('button', { name: /Approve Correction/i }).length).toBe(1)
    expect(screen.getAllByText('View Only').length).toBe(2)
    unmount()

    // Loop & inactive CEO guard: repeated `next` URL stops immediately without hanging, and inactive API CEO sees empty submission queue
    getEmployees.mockReset()
    getEmployees.mockResolvedValue({
      count: 999,
      next: 'https://api.test/api/v1/users/?page=2&page_size=100',
      previous: null,
      results: [
        { id: 401, first_name: 'CEO', last_name: 'DeactivatedInApi', role: 'CEO', is_active: false },
        { id: 607, first_name: 'PageSeven', last_name: 'ActiveTL', role: 'TL', is_active: true, reporting_manager: 401 },
      ],
    })
    timesheetApi.getApprovalQueue.mockResolvedValue([
      { id: 954, employee_id: 607, employee_name: 'PageSeven ActiveTL', local_date: '2026-12-01', version: 1, status: 'SUBMITTED', segments: [] },
    ])
    timesheetApi.getCorrections.mockResolvedValue([])

    renderTimesheet({ id: 401, name: 'CEO Stale Context', role: 'CEO' })
    fireEvent.click(await screen.findByRole('button', { name: /Approvals Queue/i }))

    await waitFor(() => {
      expect(screen.getByText('Approvals Queue is Clear')).toBeDefined()
      expect(screen.queryByText('PageSeven ActiveTL')).toBeNull()
    })
    // Each loadApprovalQueue invocation breaks cleanly instead of looping past repeated next URL (2 loads = 4 calls, never unbounded)
    expect(getEmployees.mock.calls.length).toBeLessThanOrEqual(4)
  })

  it('Phase 5 final eligibility: requires verified active CEO API record for submissions and uses can_decide for corrections', async () => {
    const subItem = {
      id: 970,
      employee_id: 201,
      employee_name: 'Priya Nair',
      local_date: '2026-12-01',
      version: 1,
      status: 'SUBMITTED',
      total_minutes: 120,
      segments: [],
    }
    const pendingCorrections = [
      {
        id: 980,
        employee_id: 201,
        employee: { id: 201, name: 'Priya Embedded Only' },
        local_date: '2026-12-01',
        status: 'PENDING',
        can_decide: true,
        reason: 'Eligible TL partial embedded correction',
        entries: [],
      },
      {
        id: 981,
        employee_id: 202,
        employee: { id: 202, name: 'Inactive Embedded' },
        local_date: '2026-12-01',
        status: 'PENDING',
        can_decide: false,
        reason: 'Inactive TL stale embedded correction',
        entries: [],
      },
    ]

    // 1) CEO missing from employee lookup & getEmployeeById -> submissions excluded (never defaults to active)
    getEmployees.mockResolvedValue({
      results: [
        { id: 201, first_name: 'Priya', last_name: 'Nair', role: 'TL', is_active: true, reporting_manager: 401 },
      ],
    })
    getEmployeeById.mockResolvedValue(null)
    timesheetApi.getApprovalQueue.mockResolvedValue([subItem])
    timesheetApi.getCorrections.mockResolvedValue([])

    const { unmount: unmountMissingCeo } = renderTimesheet({ id: 401, name: 'CEO Missing', role: 'CEO' })
    fireEvent.click(await screen.findByRole('button', { name: /Approvals Queue/i }))
    await waitFor(() => {
      expect(screen.getByText('Approvals Queue is Clear')).toBeDefined()
      expect(screen.queryByText('Priya Nair')).toBeNull()
    })
    unmountMissingCeo()

    // 2) CEO API record present but missing `is_active` -> treated as unverified/inactive (submissions excluded)
    getEmployees.mockResolvedValue({
      results: [
        { id: 401, first_name: 'CEO', last_name: 'UndefinedActive', role: 'CEO' },
        { id: 201, first_name: 'Priya', last_name: 'Nair', role: 'TL', is_active: true, reporting_manager: 401 },
      ],
    })
    const { unmount: unmountUndefinedActiveCeo } = renderTimesheet({ id: 401, name: 'CEO Unverified', role: 'CEO', is_active: true })
    fireEvent.click(await screen.findByRole('button', { name: /Approvals Queue/i }))
    await waitFor(() => {
      expect(screen.getByText('Approvals Queue is Clear')).toBeDefined()
      expect(screen.queryByText('Priya Nair')).toBeNull()
    })
    unmountUndefinedActiveCeo()

    // 3) CEO API record explicitly inactive (`is_active: false`) -> submissions excluded
    getEmployees.mockResolvedValue({
      results: [
        { id: 401, first_name: 'CEO', last_name: 'Inactive', role: 'CEO', is_active: false },
        { id: 201, first_name: 'Priya', last_name: 'Nair', role: 'TL', is_active: true, reporting_manager: 401 },
      ],
    })
    const { unmount: unmountExplicitInactiveCeo } = renderTimesheet({ id: 401, name: 'CEO Inactive', role: 'CEO', is_active: true })
    fireEvent.click(await screen.findByRole('button', { name: /Approvals Queue/i }))
    await waitFor(() => {
      expect(screen.getByText('Approvals Queue is Clear')).toBeDefined()
    })
    unmountExplicitInactiveCeo()

    // 4) Verified active CEO API record (`is_active: true`):
    //    - submission 970 SHOWN, correction 980 (can_decide: true) shows Approve Correction, correction 981 (can_decide: false) stays View Only
    getEmployees.mockResolvedValue({
      results: [
        { id: 401, first_name: 'CEO', last_name: 'Verified', role: 'CEO', is_active: true },
        { id: 201, first_name: 'Priya', last_name: 'Nair', role: 'TL', is_active: true, reporting_manager: 401 },
        { id: 202, first_name: 'Inactive', last_name: 'TL', role: 'TL', is_active: false, reporting_manager: 401 },
      ],
    })
    timesheetApi.getCorrections.mockResolvedValue(pendingCorrections)
    renderTimesheet({ id: 401, name: 'CEO Verified', role: 'CEO' })
    fireEvent.click(await screen.findByRole('button', { name: /Approvals Queue/i }))
    await waitFor(() => {
      expect(screen.getByText('Priya Nair')).toBeDefined() // submission 970
      expect(screen.getByText('Priya Embedded Only')).toBeDefined() // correction 980
      expect(screen.getByText(/Eligible TL partial embedded correction/)).toBeDefined()
    })
    expect(screen.getByText(/Inactive TL stale embedded correction/)).toBeDefined()
    expect(screen.getAllByRole('button', { name: /Approve Correction/i }).length).toBe(1)
    expect(screen.getByText('View Only')).toBeDefined()
  })

  it('Phase 5 CEO identity check: rejects mismatched getEmployeeById fallback CEO record for submissions and gates corrections via can_decide', async () => {
    getEmployees.mockResolvedValue({
      results: [
        { id: 201, first_name: 'Priya', last_name: 'Nair', role: 'TL', is_active: true, reporting_manager: 402 },
        { id: 205, first_name: 'Arun', last_name: 'Rao', role: 'TL', is_active: true, reporting_manager: 401 },
      ],
    })
    // Signed-in CEO is 401, not in getEmployees; fallback mistakenly returns another active CEO (402)
    getEmployeeById.mockResolvedValue({
      id: 402,
      first_name: 'Other',
      last_name: 'CEO',
      role: 'CEO',
      is_active: true,
    })
    timesheetApi.getApprovalQueue.mockResolvedValue([
      {
        id: 990,
        employee_id: 205,
        employee_name: 'Arun Rao Submission',
        local_date: '2026-12-01',
        version: 1,
        status: 'SUBMITTED',
        total_minutes: 120,
        segments: [],
      },
    ])
    timesheetApi.getCorrections.mockResolvedValue([
      {
        id: 991,
        employee_id: 201,
        local_date: '2026-12-01',
        status: 'PENDING',
        can_decide: false,
        reason: 'TL reporting to CEO 402 correction',
        entries: [],
      },
      {
        id: 992,
        employee_id: 205,
        local_date: '2026-12-01',
        status: 'PENDING',
        can_decide: false,
        reason: 'TL reporting to CEO 401 correction',
        entries: [],
      },
    ])

    renderTimesheet({ id: 401, name: 'Signed In CEO', role: 'CEO' })
    fireEvent.click(await screen.findByRole('button', { name: /Approvals Queue/i }))

    await waitFor(() => {
      expect(getEmployeeById).toHaveBeenCalledWith(401)
      expect(screen.queryByText('Arun Rao Submission')).toBeNull()
      expect(screen.getAllByText('View Only').length).toBe(2)
    })
    expect(screen.queryByRole('button', { name: /Approve Day/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /Approve Correction/i })).toBeNull()
  })

  it('renders break_entries in TLApprovalsQueue and displays prior submission history on Day View (P1-A, TS-D-49)', async () => {
    timesheetApi.getOwnSubmissions.mockResolvedValue([
      {
        id: 50,
        employee_id: 101,
        local_date: '2026-11-26',
        version: 1,
        status: 'REJECTED',
        rejection_reason: 'Fix morning session time',
      },
      {
        id: 51,
        employee_id: 101,
        local_date: '2026-11-26',
        version: 2,
        status: 'SUBMITTED',
        rejection_reason: '',
      },
    ])

    const { unmount } = renderTimesheet({ id: 101, name: 'Dev Rohan', role: 'EMPLOYEE' })

    await waitFor(() => {
      expect(screen.getByText(/Submission History for 2026-11-26 \(2\)/i)).toBeDefined()
      expect(screen.getByText(/Fix morning session time/i)).toBeDefined()
    })
    unmount()

    getEmployees.mockResolvedValue({
      results: [{ id: 101, first_name: 'Dev', last_name: 'Rohan', role: 'EMPLOYEE', reporting_manager: 201 }],
    })
    timesheetApi.getApprovalQueue.mockResolvedValue([])
    timesheetApi.getCorrections.mockResolvedValue([
      {
        id: 300,
        employee_id: 101,
        local_date: '2026-11-26',
        status: 'PENDING',
        reason: 'Attach break removal reference',
        entries: [],
        break_entries: [
          {
            change_type: 'REMOVED',
            source_break_session_id: 3341,
            original_break_start: '2026-11-26T13:00:00+05:30',
            original_break_end: '2026-11-26T13:30:00+05:30',
          },
        ],
      },
    ])

    renderTimesheet({ id: 201, name: 'Lead Shivani', role: 'TL' })
    fireEvent.click(await screen.findByRole('button', { name: /Approvals Queue/i }))
    fireEvent.click(await screen.findByRole('button', { name: /View Details/i }))

    await waitFor(() => {
      expect(screen.getByText(/Break Reference Entries \(1\)/i)).toBeDefined()
      expect(screen.getByText(/Attendance BreakSession #3341/i)).toBeDefined()
    })
  })

  it('refreshes submission history on resubmission, guards duplicate submitDay clicks, and supports accessible Escape dismissal on rejection modal', async () => {
    timesheetApi.getOwnSubmissions
      .mockResolvedValueOnce([
        {
          id: 50,
          employee_id: 101,
          local_date: '2026-11-26',
          version: 1,
          status: 'REJECTED',
          rejection_reason: 'Fix morning session time',
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 50,
          employee_id: 101,
          local_date: '2026-11-26',
          version: 1,
          status: 'REJECTED',
          rejection_reason: 'Fix morning session time',
        },
        {
          id: 51,
          employee_id: 101,
          local_date: '2026-11-26',
          version: 2,
          status: 'SUBMITTED',
          rejection_reason: '',
        },
      ])

    let resolveSubmit
    timesheetApi.submitDay.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveSubmit = resolve
        })
    )

    const { unmount } = renderTimesheet({ id: 101, name: 'Dev Rohan', role: 'EMPLOYEE' })

    const submitBtn = await screen.findByRole('button', { name: /Submit Day's Timesheet/i })
    await waitFor(() => expect(submitBtn.disabled).toBe(false))
    fireEvent.click(submitBtn)
    fireEvent.click(submitBtn)
    expect(timesheetApi.submitDay).toHaveBeenCalledTimes(1)

    resolveSubmit({ id: 51, version: 2, status: 'SUBMITTED' })
    await waitFor(() => {
      expect(screen.getByText(/Submission History for 2026-11-26 \(2\)/i)).toBeDefined()
    })
    unmount()

    // Rejection modal exposes dialog role and closes on Escape
    timesheetApi.getApprovalQueue.mockResolvedValue([
      {
        id: 88,
        employee_id: 101,
        employee_name: 'Dev Rohan',
        date: '2026-11-26',
        version: 1,
        status: 'SUBMITTED',
        segments: [],
      },
    ])
    getEmployees.mockResolvedValue({
      results: [{ id: 101, first_name: 'Dev', last_name: 'Rohan', role: 'EMPLOYEE', reporting_manager: 201 }],
    })
    renderTimesheet({ id: 201, name: 'Lead Shivani', role: 'TL' })
    fireEvent.click(await screen.findByRole('button', { name: /Approvals Queue/i }))
    fireEvent.click(await screen.findByRole('button', { name: /^Reject$/i }))

    const dialog = await screen.findByRole('dialog')
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('F1: distinguishes empty submission response vs API failure, fails closed when submission or correction status fails, and recovers on Retry', async () => {
    // 1. Successful empty response keeps editing and submission unlocked
    timesheetApi.getOwnSubmissions.mockResolvedValueOnce([])
    const { unmount } = renderTimesheet({ id: 101, name: 'Dev Rohan', role: 'EMPLOYEE' })

    const unlockedSubmit = await screen.findByRole('button', { name: /Submit Day's Timesheet/i })
    await waitFor(() => expect(unlockedSubmit.disabled).toBe(false))
    expect(screen.queryByTestId('day-status-error-banner')).toBeNull()
    expect(screen.getByTitle('Edit work session')).toBeDefined()
    expect(screen.getByTitle('Delete work session')).toBeDefined()
    unmount()

    // 2. Submission fetch failure shows fail-closed error, disables form/timeline edits & submit, and recovers to SUBMITTED on Retry
    timesheetApi.getOwnSubmissions
      .mockRejectedValueOnce({ response: { status: 503, data: { detail: 'Submission service unavailable' } } })
      .mockResolvedValueOnce([
        { id: 77, employee_id: 101, local_date: '2026-11-26', version: 1, status: 'SUBMITTED', rejection_reason: '' },
      ])

    const { unmount: unmountFailSubmitted } = renderTimesheet({ id: 101, name: 'Dev Rohan', role: 'EMPLOYEE' })

    const errBanner = await screen.findByTestId('day-status-error-banner')
    expect(errBanner.textContent).toContain('Submission Status Unavailable')
    expect(errBanner.textContent).toContain('Submission service unavailable')
    expect(screen.queryByText(/Timesheet Submitted/i)).toBeNull()

    // All editing and submission actions are disabled while submission status is unknown
    expect(screen.getByRole('button', { name: /Submit Day's Timesheet/i }).disabled).toBe(true)
    expect(screen.getByRole('button', { name: /Save Entry/i }).disabled).toBe(true)
    expect(screen.getByLabelText(/Start Time/i).disabled).toBe(true)
    expect(screen.getByLabelText(/End Time/i).disabled).toBe(true)
    expect(screen.queryByTitle('Edit work session')).toBeNull()
    expect(screen.queryByTitle('Delete work session')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /Submit Day's Timesheet/i }))
    expect(timesheetApi.submitDay).not.toHaveBeenCalled()

    // Successful Retry loads SUBMITTED status cleanly and removes error banner
    fireEvent.click(within(errBanner).getByRole('button', { name: 'Retry' }))
    await waitFor(() => {
      expect(screen.queryByTestId('day-status-error-banner')).toBeNull()
      expect(screen.getByText(/Timesheet Submitted \(v1\) — Pending TL Review/i)).toBeDefined()
    })
    unmountFailSubmitted()

    // 3. Submission failure retrying into empty [] unlocks editing and submission; correction failure locks Request Correction until Retry
    timesheetApi.getOwnSubmissions
      .mockRejectedValueOnce(new Error('Network timeout'))
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: 88, employee_id: 101, local_date: '2026-11-26', version: 1, status: 'APPROVED' }])
    timesheetApi.getCorrections
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockRejectedValueOnce(new Error('Corrections timeout'))
      .mockResolvedValueOnce([])

    const { unmount: unmountRetryEmpty } = renderTimesheet({ id: 101, name: 'Dev Rohan', role: 'EMPLOYEE' })

    const retryBanner = await screen.findByTestId('day-status-error-banner')
    expect(retryBanner).toBeDefined()
    expect(screen.getByRole('button', { name: /Submit Day's Timesheet/i }).disabled).toBe(true)
    expect(screen.queryByTitle('Edit work session')).toBeNull()

    fireEvent.click(within(retryBanner).getByRole('button', { name: 'Retry' }))
    await waitFor(() => {
      expect(screen.queryByTestId('day-status-error-banner')).toBeNull()
      expect(screen.getByRole('button', { name: /Submit Day's Timesheet/i }).disabled).toBe(false)
      expect(screen.getByTitle('Edit work session')).toBeDefined()
      expect(screen.getByTitle('Delete work session')).toBeDefined()
    })
    unmountRetryEmpty()

    renderTimesheet({ id: 101, name: 'Dev Rohan', role: 'EMPLOYEE' })
    const corrErrBanner = await screen.findByTestId('day-status-error-banner')
    expect(corrErrBanner.textContent).toContain('Correction Status Unavailable')
    expect(screen.getByRole('button', { name: 'Request Correction' }).disabled).toBe(true)
  })

  it('F1: blocks previous-date state while switching dates, ignores stale overlapping responses, preserves success on failed post-submit refresh, and handles malformed payloads', async () => {
    // Helper deferred promise
    const createDeferred = () => {
      let resolve
      let reject
      const promise = new Promise((res, rej) => {
        resolve = res
        reject = rej
      })
      return { promise, resolve, reject }
    }

    // 1. Date-switch race + overlapping stale responses
    const nov25SubsDeferred = createDeferred()
    timesheetApi.getDayView.mockImplementation((dateStr) =>
      Promise.resolve({ ...sampleDayWithSessions, date: dateStr })
    )
    timesheetApi.getOwnSubmissions.mockImplementation((dateStr) => {
      if (dateStr === '2026-11-25') {
        return nov25SubsDeferred.promise
      }
      if (timesheetApi.getOwnSubmissions.mock.calls.filter(([d]) => d === '2026-11-26').length <= 1) {
        return Promise.resolve([])
      }
      return Promise.resolve([
        { id: 120, employee_id: 101, local_date: '2026-11-26', version: 1, status: 'SUBMITTED', rejection_reason: '' },
      ])
    })

    const { unmount: unmountRace } = renderTimesheet({ id: 101, name: 'Dev Rohan', role: 'EMPLOYEE' })
    const submitBtnDay1 = await screen.findByRole('button', { name: /Submit Day's Timesheet/i })
    await waitFor(() => expect(submitBtnDay1.disabled).toBe(false))
    expect(screen.getByTitle('Edit work session')).toBeDefined()

    // Switch from 2026-11-26 -> 2026-11-25 while 2026-11-25 getOwnSubmissions stays pending
    fireEvent.click(screen.getByRole('button', { name: /Prev/i }))
    await waitFor(() => {
      expect(screen.getByText(/Loading day and submission status for 2026-11-25/i)).toBeDefined()
    })
    expect(screen.getByRole('button', { name: /Submit Day's Timesheet/i }).disabled).toBe(true)
    expect(screen.getByRole('button', { name: /Save Entry/i }).disabled).toBe(true)
    expect(screen.queryByTitle('Edit work session')).toBeNull()

    // Switch back to 2026-11-26 before 2026-11-25 finishes -> 2026-11-26 resolves SUBMITTED
    fireEvent.click(screen.getByRole('button', { name: /Next/i }))
    await waitFor(() => {
      expect(screen.getByText(/Timesheet Submitted \(v1\) — Pending TL Review/i)).toBeDefined()
    })

    // Now older 2026-11-25 request rejects -> must NOT overwrite 2026-11-26 state or raise stale error banner
    nov25SubsDeferred.reject(new Error('Stale 2026-11-25 timeout'))
    await waitFor(() => {
      expect(screen.getByText(/Timesheet Submitted \(v1\) — Pending TL Review/i)).toBeDefined()
      expect(screen.queryByTestId('day-status-error-banner')).toBeNull()
    })
    unmountRace()

    // 2. Successful submission followed by failed post-submit getDayView & getOwnSubmissions refresh
    timesheetApi.getDayView
      .mockResolvedValueOnce(sampleDayWithSessions)
      .mockRejectedValueOnce(new Error('Refresh day view failed'))
    timesheetApi.getOwnSubmissions
      .mockResolvedValueOnce([])
      .mockRejectedValueOnce(new Error('Refresh submissions failed'))
    timesheetApi.submitDay.mockResolvedValueOnce({
      id: 91,
      employee_id: 101,
      local_date: '2026-11-26',
      version: 1,
      status: 'SUBMITTED',
      rejection_reason: '',
    })

    const { unmount: unmountPostSubmit } = renderTimesheet({ id: 101, name: 'Dev Rohan', role: 'EMPLOYEE' })
    const postBtn = await screen.findByRole('button', { name: /Submit Day's Timesheet/i })
    await waitFor(() => expect(postBtn.disabled).toBe(false))
    fireEvent.click(postBtn)

    await waitFor(() => {
      expect(screen.getByText(/Timesheet submitted successfully for reporting TL review\./i)).toBeDefined()
      expect(screen.getByText(/Timesheet Submitted \(v1\) — Pending TL Review/i)).toBeDefined()
    })
    expect(screen.queryByText(/Failed to submit timesheet\./i)).toBeNull()
    expect(screen.queryByTestId('day-status-error-banner')).toBeNull()
    unmountPostSubmit()

    // 3. Malformed getOwnSubmissions response fails closed, blocks direct form submission, and clears stale formError on Retry
    timesheetApi.getDayView.mockResolvedValue(sampleDayWithSessions)
    timesheetApi.getOwnSubmissions
      .mockResolvedValueOnce({ unexpected: true })
      .mockResolvedValueOnce([])

    renderTimesheet({ id: 101, name: 'Dev Rohan', role: 'EMPLOYEE' })

    const malformedBanner = await screen.findByTestId('day-status-error-banner')
    expect(malformedBanner.textContent).toContain('invalid server response')
    expect(screen.getByRole('button', { name: /Save Entry/i }).disabled).toBe(true)

    const sessionForm = screen.getByRole('button', { name: /Save Entry/i }).closest('form')
    fireEvent.submit(sessionForm)
    await waitFor(() => {
      expect(screen.getByText(/Day or submission status could not be verified/i)).toBeDefined()
    })
    expect(timesheetApi.createSession).not.toHaveBeenCalled()

    fireEvent.click(within(malformedBanner).getByRole('button', { name: 'Retry' }))
    await waitFor(() => {
      expect(screen.queryByTestId('day-status-error-banner')).toBeNull()
      expect(screen.queryByText(/Day or submission status could not be verified/i)).toBeNull()
      expect(screen.getByRole('button', { name: /Submit Day's Timesheet/i }).disabled).toBe(false)
    })
  })

  it('F1: hides previous-date Day View data, banners, histories, and budget warnings immediately on date change before fetch resolves, and ignores stale successful responses', async () => {
    const createDeferred = () => {
      let resolve
      let reject
      const promise = new Promise((res, rej) => {
        resolve = res
        reject = rej
      })
      return { promise, resolve, reject }
    }

    const nov25DayDeferred = createDeferred()
    const nov25SubsDeferred = createDeferred()
    const nov25CorrsDeferred = createDeferred()
    let nov26CallCount = 0

    timesheetApi.getDayView.mockImplementation((dateStr) => {
      if (dateStr === '2026-11-25') {
        return nov25DayDeferred.promise
      }
      nov26CallCount += 1
      if (nov26CallCount === 1) {
        return Promise.resolve({
          date: '2026-11-26',
          total_minutes: 120,
          budget: {
            budget_status: 'over_budget',
            budget_minutes: 60,
            logged_minutes: 120,
            warnings: ['over_budget'],
          },
          segments: [
            {
              id: 'sess-prev',
              session_id: 'sess-prev',
              category: 'PROJECT',
              project_id: 1,
              project_name: 'Core System',
              task_id: 501,
              task_name: 'Pre-Switch Task',
              start_at: '2026-11-26T09:00:00+05:30',
              end_at: '2026-11-26T11:00:00+05:30',
              duration_minutes: 120,
            },
          ],
        })
      }
      return Promise.resolve({
        date: '2026-11-26',
        total_minutes: 60,
        budget: null,
        segments: [
          {
            id: 'sess-fresh',
            session_id: 'sess-fresh',
            category: 'PROJECT',
            project_id: 1,
            project_name: 'Core System',
            task_id: 501,
            task_name: 'Fresh Nov 26 Task',
            start_at: '2026-11-26T10:00:00+05:30',
            end_at: '2026-11-26T11:00:00+05:30',
            duration_minutes: 60,
          },
        ],
      })
    })

    timesheetApi.getOwnSubmissions.mockImplementation((dateStr) => {
      if (dateStr === '2026-11-25') {
        return nov25SubsDeferred.promise
      }
      if (timesheetApi.getOwnSubmissions.mock.calls.filter(([d]) => d === '2026-11-26').length <= 1) {
        return Promise.resolve([
          { id: 401, employee_id: 101, local_date: '2026-11-26', version: 1, status: 'REJECTED', rejection_reason: 'Old issue' },
          { id: 402, employee_id: 101, local_date: '2026-11-26', version: 2, status: 'SUBMITTED', rejection_reason: '' },
        ])
      }
      return Promise.resolve([])
    })

    timesheetApi.getCorrections.mockImplementation(({ local_date } = {}) => {
      if (local_date === '2026-11-25') {
        return nov25CorrsDeferred.promise
      }
      return Promise.resolve([
        { id: 801, employee_id: 101, local_date: '2026-11-26', status: 'WITHDRAWN', reason: 'Old withdrawn corr' },
        { id: 802, employee_id: 101, local_date: '2026-11-26', status: 'REJECTED', rejection_reason: 'Old corr note' },
      ])
    })

    renderTimesheet({ id: 101, name: 'Dev Rohan', role: 'EMPLOYEE' })

    await waitFor(() => {
      expect(screen.getByTestId('timeline-card-sess-prev')).toBeDefined()
      expect(screen.getByText(/Informational Notice: Over Budget/i)).toBeDefined()
      expect(screen.getByText(/Timesheet Submitted \(v2\) — Pending TL Review/i)).toBeDefined()
      expect(screen.getByText(/Submission History for 2026-11-26 \(2\)/i)).toBeDefined()
      expect(screen.getByText(/Correction History for 2026-11-26 \(2\)/i)).toBeDefined()
    })

    // Switch to 2026-11-25 while 2026-11-25 requests remain pending -> previous-date data/banners must vanish immediately
    fireEvent.click(screen.getByRole('button', { name: /← Prev/i }))

    expect(screen.queryByTestId('timeline-card-sess-prev')).toBeNull()
    expect(screen.queryByText(/Informational Notice: Over Budget/i)).toBeNull()
    expect(screen.queryByText(/Timesheet Submitted/i)).toBeNull()
    expect(screen.queryByText(/Day Locked/i)).toBeNull()
    expect(screen.queryByText(/Submission History/i)).toBeNull()
    expect(screen.queryByText(/Correction History/i)).toBeNull()
    expect(screen.getByText(/Loading day and submission status for 2026-11-25/i)).toBeDefined()
    expect(screen.getByRole('button', { name: /Submit Day's Timesheet/i }).disabled).toBe(true)
    expect(screen.getByRole('button', { name: /Save Entry/i }).disabled).toBe(true)

    // Switch back to 2026-11-26 which resolves with fresh data while 2026-11-25 is still pending
    fireEvent.click(screen.getByRole('button', { name: /Next →/i }))
    await waitFor(() => {
      expect(screen.getByTestId('timeline-card-sess-fresh')).toBeDefined()
      expect(screen.getByText('Fresh Nov 26 Task')).toBeDefined()
      expect(screen.getByRole('button', { name: /Submit Day's Timesheet/i }).disabled).toBe(false)
    })

    // Older 2026-11-25 request resolves with valid SUCCESS data -> must NOT overwrite 2026-11-26
    nov25DayDeferred.resolve({
      date: '2026-11-25',
      total_minutes: 180,
      budget: null,
      segments: [
        {
          id: 'sess-stale-nov25',
          session_id: 'sess-stale-nov25',
          category: 'PROJECT',
          project_name: 'Core System',
          task_name: 'Stale Nov 25 Task',
          start_at: '2026-11-25T09:00:00+05:30',
          end_at: '2026-11-25T12:00:00+05:30',
          duration_minutes: 180,
        },
      ],
    })
    nov25SubsDeferred.resolve([
      { id: 499, employee_id: 101, local_date: '2026-11-25', version: 1, status: 'APPROVED' },
    ])
    nov25CorrsDeferred.resolve([])

    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(screen.getByTestId('timeline-card-sess-fresh')).toBeDefined()
    expect(screen.getByText('Fresh Nov 26 Task')).toBeDefined()
    expect(screen.queryByTestId('timeline-card-sess-stale-nov25')).toBeNull()
    expect(screen.queryByText('Stale Nov 25 Task')).toBeNull()
    expect(screen.queryByText(/Timesheet Approved/i)).toBeNull()
  })

  it('F1: prevents duplicate withdrawal calls, rejects blocked correction actions & modal opening, and rejects mismatched-date handleCorrectionSuccess', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true)

    // 1. Duplicate withdrawal click while pending fires withdrawCorrection only once
    let resolveWithdraw
    timesheetApi.withdrawCorrection.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveWithdraw = resolve
        })
    )
    timesheetApi.getOwnSubmissions.mockResolvedValue([
      { id: 901, employee_id: 101, local_date: '2026-11-26', version: 1, status: 'APPROVED' },
    ])
    timesheetApi.getCorrections
      .mockResolvedValueOnce([
        { id: 700, employee_id: 101, local_date: '2026-11-26', status: 'PENDING', reason: 'Fix break' },
      ])
      .mockResolvedValueOnce([])

    const { unmount: unmountDup } = renderTimesheet({ id: 101, name: 'Dev Rohan', role: 'EMPLOYEE' })
    const withdrawBtn = await screen.findByRole('button', { name: /Withdraw Correction/i })
    fireEvent.click(withdrawBtn)
    fireEvent.click(withdrawBtn)

    await waitFor(() => expect(timesheetApi.withdrawCorrection).toHaveBeenCalledTimes(1))
    expect(screen.getByRole('button', { name: /Withdrawing\.\.\./i }).disabled).toBe(true)

    resolveWithdraw({ id: 700, status: 'WITHDRAWN' })
    await waitFor(() => {
      expect(screen.getByText(/Correction request withdrawn successfully\./i)).toBeDefined()
    })
    unmountDup()

    // 2. Blocked withdrawal & blocked correction modal opening when dayError / correctionsStatusError exist
    timesheetApi.withdrawCorrection.mockClear()
    timesheetApi.getDayView.mockRejectedValueOnce(new Error('Day status failed'))
    timesheetApi.getCorrections.mockResolvedValueOnce([
      { id: 701, employee_id: 101, local_date: '2026-11-26', status: 'PENDING', reason: 'Blocked withdraw' },
    ])
    const { unmount: unmountBlockedWithdraw } = renderTimesheet({ id: 101, name: 'Dev Rohan', role: 'EMPLOYEE' })
    const blockedWithdrawBtn = await screen.findByRole('button', { name: /Withdraw Correction/i })
    expect(blockedWithdrawBtn.disabled).toBe(true)
    fireEvent.click(blockedWithdrawBtn)
    expect(timesheetApi.withdrawCorrection).not.toHaveBeenCalled()
    unmountBlockedWithdraw()

    timesheetApi.getDayView.mockResolvedValue(sampleDayWithSessions)
    timesheetApi.getCorrections.mockRejectedValueOnce(new Error('Corrections unavailable'))
    const { unmount: unmountBlockedModal } = renderTimesheet({ id: 101, name: 'Dev Rohan', role: 'EMPLOYEE' })
    const blockedReqBtn = await screen.findByRole('button', { name: 'Request Correction' })
    expect(blockedReqBtn.disabled).toBe(true)
    fireEvent.click(blockedReqBtn)
    expect(screen.queryByRole('dialog')).toBeNull()
    unmountBlockedModal()

    // 3. Mismatched-date handleCorrectionSuccess rejection when selectedDate changes before createCorrection settles
    let resolveCreateCorr
    timesheetApi.createCorrection.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveCreateCorr = resolve
        })
    )
    timesheetApi.getCorrections.mockResolvedValue([])
    timesheetApi.getOwnSubmissions.mockImplementation((dateStr) => {
      if (dateStr === '2026-11-26') {
        return Promise.resolve([
          { id: 902, employee_id: 101, local_date: '2026-11-26', version: 1, status: 'APPROVED' },
        ])
      }
      return Promise.resolve([])
    })

    renderTimesheet({ id: 101, name: 'Dev Rohan', role: 'EMPLOYEE' })
    fireEvent.click(await screen.findByRole('button', { name: 'Request Correction' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByTitle('Remove from correction'))
    fireEvent.change(
      within(dialog).getByPlaceholderText(/Explain why this approved timesheet needs correction/i),
      { target: { value: 'Mismatch test' } }
    )
    fireEvent.click(within(dialog).getByRole('button', { name: /Submit Correction Request/i }))
    await waitFor(() => expect(timesheetApi.createCorrection).toHaveBeenCalledTimes(1))

    // Switch to 2026-11-25 while createCorrection is still in flight
    fireEvent.click(screen.getByRole('button', { name: /← Prev/i }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(screen.getByText(/November 25, 2026/i)).toBeDefined()
    })

    resolveCreateCorr({ id: 888, status: 'PENDING' })
    await waitFor(() => {
      expect(screen.getByText(/Correction status or selected date changed before completion/i)).toBeDefined()
    })
    expect(screen.queryByText(/Post-approval correction submitted successfully/i)).toBeNull()

    confirmSpy.mockRestore()
  })

  it('F1: keeps controls disabled on A -> B (pending) -> A (pending) until returned date status resolves', async () => {
    const createDeferred = () => {
      let resolve
      let reject
      const promise = new Promise((res, rej) => {
        resolve = res
        reject = rej
      })
      return { promise, resolve, reject }
    }

    const nov25DayDeferred = createDeferred()
    const nov25SubsDeferred = createDeferred()
    const nov26ReturnDayDeferred = createDeferred()
    const nov26ReturnSubsDeferred = createDeferred()
    let nov26DayCalls = 0
    let nov26SubCalls = 0

    timesheetApi.getDayView.mockImplementation((dateStr) => {
      if (dateStr === '2026-11-25') {
        return nov25DayDeferred.promise
      }
      nov26DayCalls += 1
      if (nov26DayCalls === 1) {
        return Promise.resolve(sampleDayWithSessions)
      }
      return nov26ReturnDayDeferred.promise
    })

    timesheetApi.getOwnSubmissions.mockImplementation((dateStr) => {
      if (dateStr === '2026-11-25') {
        return nov25SubsDeferred.promise
      }
      nov26SubCalls += 1
      if (nov26SubCalls === 1) {
        return Promise.resolve([])
      }
      return nov26ReturnSubsDeferred.promise
    })

    renderTimesheet({ id: 101, name: 'Dev Rohan', role: 'EMPLOYEE' })

    // Initial A (2026-11-26) loads unlocked
    await waitFor(() => {
      expect(screen.getByLabelText(/Start Time/i).disabled).toBe(false)
      expect(screen.getByRole('button', { name: /Submit Day's Timesheet/i }).disabled).toBe(false)
      expect(screen.getByTitle('Edit work session')).toBeDefined()
    })

    // Switch A -> B (2026-11-25), keeping B pending
    fireEvent.click(screen.getByRole('button', { name: /← Prev/i }))
    await waitFor(() => {
      expect(screen.getByText(/Loading day and submission status for 2026-11-25/i)).toBeDefined()
    })
    expect(screen.getByRole('button', { name: /Save Entry/i }).disabled).toBe(true)

    // Switch B -> A before B resolves, while A's fresh fetch is ALSO pending
    fireEvent.click(screen.getByRole('button', { name: /Next →/i }))
    await waitFor(() => {
      expect(screen.getByText(/Loading day and submission status for 2026-11-26/i)).toBeDefined()
    })
    expect(screen.getByLabelText(/Start Time/i).disabled).toBe(true)
    expect(screen.getByLabelText(/End Time/i).disabled).toBe(true)
    expect(screen.getByRole('button', { name: /Save Entry/i }).disabled).toBe(true)
    expect(screen.getByRole('button', { name: /Submit Day's Timesheet/i }).disabled).toBe(true)
    expect(screen.queryByTitle('Edit work session')).toBeNull()
    expect(screen.queryByTitle('Delete work session')).toBeNull()

    // Even if stale B settles while A-return is still pending, A controls MUST stay disabled
    nov25DayDeferred.resolve({ ...sampleDayWithSessions, date: '2026-11-25' })
    nov25SubsDeferred.resolve([{ id: 555, employee_id: 101, local_date: '2026-11-25', version: 1, status: 'APPROVED' }])
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(screen.getByLabelText(/Start Time/i).disabled).toBe(true)
    expect(screen.getByRole('button', { name: /Submit Day's Timesheet/i }).disabled).toBe(true)
    expect(screen.queryByText(/Timesheet Approved/i)).toBeNull()

    // Once A-return resolves as SUBMITTED, A locks cleanly without ever having been exposed editable
    nov26ReturnDayDeferred.resolve(sampleDayWithSessions)
    nov26ReturnSubsDeferred.resolve([
      { id: 556, employee_id: 101, local_date: '2026-11-26', version: 1, status: 'SUBMITTED', rejection_reason: '' },
    ])
    await waitFor(() => {
      expect(screen.getByText(/Timesheet Submitted \(v1\) — Pending TL Review/i)).toBeDefined()
      expect(screen.getByText(/Day Locked \(SUBMITTED\)/i)).toBeDefined()
    })
  })

  it('F1: suppresses withdrawal success and error feedback when selectedDate changes before withdrawal settles', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true)

    // 1. Resolve after switching dates -> no success banner and no wrong-date refresh
    let resolveWithdraw
    timesheetApi.withdrawCorrection.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveWithdraw = resolve
        })
    )
    timesheetApi.getOwnSubmissions.mockImplementation((dateStr) => {
      if (dateStr === '2026-11-26') {
        return Promise.resolve([{ id: 910, employee_id: 101, local_date: '2026-11-26', version: 1, status: 'APPROVED' }])
      }
      return Promise.resolve([])
    })
    timesheetApi.getCorrections.mockImplementation(({ local_date } = {}) => {
      if (local_date === '2026-11-26') {
        return Promise.resolve([
          { id: 710, employee_id: 101, local_date: '2026-11-26', status: 'PENDING', reason: 'Switch during withdraw' },
        ])
      }
      return Promise.resolve([])
    })

    const { unmount } = renderTimesheet({ id: 101, name: 'Dev Rohan', role: 'EMPLOYEE' })
    fireEvent.click(await screen.findByRole('button', { name: /Withdraw Correction/i }))
    await waitFor(() => expect(timesheetApi.withdrawCorrection).toHaveBeenCalledWith(710))

    fireEvent.click(screen.getByRole('button', { name: /← Prev/i }))
    await waitFor(() => expect(screen.getByText(/November 25, 2026/i)).toBeDefined())
    const nov26CallsBeforeResolve = timesheetApi.getDayView.mock.calls.filter(([d]) => d === '2026-11-26').length

    resolveWithdraw({ id: 710, status: 'WITHDRAWN' })
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(screen.queryByText(/Correction request withdrawn successfully\./i)).toBeNull()
    expect(timesheetApi.getDayView.mock.calls.filter(([d]) => d === '2026-11-26').length).toBe(nov26CallsBeforeResolve)
    unmount()

    // 2. Reject after switching dates -> no error banner leaks onto new date
    let rejectWithdraw
    timesheetApi.withdrawCorrection.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectWithdraw = reject
        })
    )
    renderTimesheet({ id: 101, name: 'Dev Rohan', role: 'EMPLOYEE' })
    fireEvent.click(await screen.findByRole('button', { name: /Withdraw Correction/i }))
    await waitFor(() => expect(timesheetApi.withdrawCorrection).toHaveBeenCalledWith(710))

    fireEvent.click(screen.getByRole('button', { name: /← Prev/i }))
    await waitFor(() => expect(screen.getByText(/November 25, 2026/i)).toBeDefined())

    rejectWithdraw(new Error('Late withdraw error'))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(screen.queryByText(/Late withdraw error/i)).toBeNull()
    expect(screen.queryByText(/Failed to withdraw correction request\./i)).toBeNull()

    confirmSpy.mockRestore()
  })

  it('F2: gates correction and reconciliation Approve/Reject buttons strictly on PENDING + can_decide === true while preserving View Only visibility', async () => {
    timesheetApi.getApprovalQueue.mockResolvedValue([
      {
        id: 501,
        employee_id: 101,
        employee_name: 'Ordinary Sub Emp',
        local_date: '2026-11-26',
        version: 1,
        status: 'SUBMITTED',
        total_minutes: 60,
        segments: [],
      },
    ])
    timesheetApi.getCorrections.mockResolvedValue([
      {
        id: 601,
        employee_id: 101,
        employee_name: 'Corr Allowed',
        local_date: '2026-11-26',
        status: 'PENDING',
        can_decide: true,
        reason: 'Corr pending decidable',
        entries: [],
      },
      {
        id: 602,
        employee_id: 102,
        employee_name: 'Corr Forbidden False',
        local_date: '2026-11-26',
        status: 'PENDING',
        can_decide: false,
        reason: 'Corr pending can_decide false',
        entries: [],
      },
      {
        id: 603,
        employee_id: 103,
        employee_name: 'Corr Forbidden Null',
        local_date: '2026-11-26',
        status: 'PENDING',
        can_decide: null,
        reason: 'Corr pending can_decide null',
        entries: [],
      },
      {
        id: 604,
        employee_id: 104,
        employee_name: 'Corr Missing Flag',
        local_date: '2026-11-26',
        status: 'PENDING',
        reason: 'Corr pending missing can_decide',
        entries: [],
      },
      {
        id: 605,
        employee_id: 105,
        employee_name: 'Corr NonPending Approved',
        local_date: '2026-11-26',
        status: 'APPROVED',
        can_decide: true,
        reason: 'Corr approved even with can_decide true',
        entries: [],
      },
    ])
    timesheetApi.getReconciliations.mockResolvedValue([
      {
        id: 701,
        employee_id: 101,
        employee_name: 'Rec Allowed',
        local_date: '2026-11-26',
        status: 'PENDING',
        can_decide: true,
        reason: 'Rec pending decidable',
      },
      {
        id: 702,
        employee_id: 102,
        employee_name: 'Rec Forbidden False',
        local_date: '2026-11-26',
        status: 'PENDING',
        can_decide: false,
        reason: 'Rec pending can_decide false',
      },
      {
        id: 703,
        employee_id: 103,
        employee_name: 'Rec Forbidden Null',
        local_date: '2026-11-26',
        status: 'PENDING',
        can_decide: null,
        reason: 'Rec pending can_decide null',
      },
      {
        id: 704,
        employee_id: 104,
        employee_name: 'Rec Missing Flag',
        local_date: '2026-11-26',
        status: 'PENDING',
        reason: 'Rec pending missing can_decide',
      },
      {
        id: 705,
        employee_id: 105,
        employee_name: 'Rec NonPending Approved',
        local_date: '2026-11-26',
        status: 'APPROVED',
        can_decide: true,
        reason: 'Rec approved even with can_decide true',
      },
    ])

    renderTimesheet(mockTL)
    fireEvent.click(await screen.findByRole('button', { name: /Approvals Queue/i }))

    await waitFor(() => {
      expect(screen.getByText('Ordinary Sub Emp')).toBeDefined()
      expect(screen.getByText('Corr Allowed')).toBeDefined()
      expect(screen.getByText('Corr Forbidden False')).toBeDefined()
      expect(screen.getByText('Corr Forbidden Null')).toBeDefined()
      expect(screen.getByText('Corr Missing Flag')).toBeDefined()
      expect(screen.getByText('Corr NonPending Approved')).toBeDefined()
      expect(screen.getByText('Rec Allowed')).toBeDefined()
      expect(screen.getByText('Rec Forbidden False')).toBeDefined()
      expect(screen.getByText('Rec Forbidden Null')).toBeDefined()
      expect(screen.getByText('Rec Missing Flag')).toBeDefined()
      expect(screen.getByText('Rec NonPending Approved')).toBeDefined()
    })

    // Ordinary submission keeps Approve Day; only 601 gets Approve Correction; only 701 gets Approve Reconciliation
    expect(screen.getAllByRole('button', { name: /Approve Day/i }).length).toBe(1)
    expect(screen.getAllByRole('button', { name: /Approve Correction/i }).length).toBe(1)
    expect(screen.getAllByRole('button', { name: /Approve Reconciliation/i }).length).toBe(1)
    expect(screen.getAllByRole('button', { name: /^Reject$/i }).length).toBe(3)
    expect(screen.getAllByText('View Only').length).toBe(8)
  })

  it('F2: non-TL employee with read-only pending reconciliation (can_decide: false) does not infer decision permission, while can_decide: true enables decision actions', async () => {
    // 1. Another employee's PENDING reconciliation with can_decide: false -> NO Approvals Queue inferred
    timesheetApi.getApprovalQueue.mockResolvedValue([])
    timesheetApi.getReconciliations.mockResolvedValueOnce([
      {
        id: 811,
        employee_id: 999,
        employee_name: 'Other Employee',
        local_date: '2026-12-01',
        status: 'PENDING',
        can_decide: false,
        reason: 'Read-only pending reconciliation',
      },
    ])

    const { unmount } = renderTimesheet(mockEmployee)
    await waitFor(() => {
      expect(timesheetApi.getReconciliations).toHaveBeenCalledTimes(1)
    })
    expect(screen.queryByRole('button', { name: /Approvals Queue/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /Approve Reconciliation/i })).toBeNull()
    unmount()

    // 2. Non-TL designee with can_decide: true (and a second read-only can_decide: false row) -> Approvals Queue shows actionable + View Only
    timesheetApi.getReconciliations.mockResolvedValue([
      {
        id: 812,
        employee_id: 998,
        employee_name: 'Designee Subject One',
        local_date: '2026-12-01',
        status: 'PENDING',
        can_decide: true,
        reason: 'Actionable designee reconciliation',
      },
      {
        id: 813,
        employee_id: 999,
        employee_name: 'Designee Subject Two',
        local_date: '2026-12-01',
        status: 'PENDING',
        can_decide: false,
        reason: 'Read-only designee reconciliation',
      },
    ])
    timesheetApi.decideReconciliation.mockResolvedValue({ id: 812, status: 'APPROVED' })

    renderTimesheet(mockEmployee)
    fireEvent.click(await screen.findByRole('button', { name: /Approvals Queue/i }))

    await waitFor(() => {
      expect(screen.getByText('Designee Subject One')).toBeDefined()
      expect(screen.getByText('Designee Subject Two')).toBeDefined()
    })
    expect(screen.getAllByRole('button', { name: /Approve Reconciliation/i }).length).toBe(1)
    expect(screen.getAllByRole('button', { name: /^Reject$/i }).length).toBe(1)
    expect(screen.getAllByText('View Only').length).toBe(1)

    fireEvent.click(screen.getByRole('button', { name: /Approve Reconciliation/i }))
    await waitFor(() => {
      expect(timesheetApi.decideReconciliation).toHaveBeenCalledWith(812, { action: 'APPROVE', reason: '' })
    })
  })

  it('F2: correction and reconciliation Approve/Reject handlers independently reject unauthorized items before calling APIs', async () => {
    const isDecidingRef = { current: false }
    const setIsDecidingSubmission = vi.fn()
    const setDecisionError = vi.fn()
    const loadApprovalQueue = vi.fn().mockResolvedValue()
    const unauthorizedItems = [
      { id: 1, isCorrection: true, backendStatus: 'PENDING', status: 'CORRECTION_PENDING', can_decide: false },
      { id: 2, isCorrection: true, backendStatus: 'PENDING', status: 'CORRECTION_PENDING', can_decide: null },
      { id: 3, isCorrection: true, backendStatus: 'PENDING', status: 'CORRECTION_PENDING' },
      { id: 4, isCorrection: true, backendStatus: 'APPROVED', status: 'APPROVED', can_decide: true },
    ]
    const unauthorizedRecs = [
      { id: 11, status: 'PENDING', can_decide: false },
      { id: 12, status: 'PENDING', can_decide: null },
      { id: 13, status: 'PENDING' },
      { id: 14, status: 'APPROVED', can_decide: true },
    ]

    const handlers = createReviewDecisionHandlers({
      timesheetApiClient: timesheetApi,
      getIsDeciding: () => isDecidingRef.current,
      setIsDeciding: (value) => {
        isDecidingRef.current = value
      },
      setIsDecidingSubmission,
      setDecisionError,
      loadApprovalQueue,
      getApprovalQueueItems: () => unauthorizedItems,
      getPendingReconciliations: () => unauthorizedRecs,
      getIsMounted: () => true,
    })

    for (const corr of unauthorizedItems) {
      await handlers.handleApproveSubmission(corr.id, corr)
      const rejectRes = await handlers.handleRejectSubmission(corr.id, 'Not allowed', corr)
      expect(rejectRes).toBe(false)
    }
    for (const rec of unauthorizedRecs) {
      await handlers.handleApproveReconciliation(rec.id, rec)
      const rejectRes = await handlers.handleRejectReconciliation(rec.id, 'Not allowed', rec)
      expect(rejectRes).toBe(false)
    }
    // Missing reconciliation record also fails closed
    await handlers.handleApproveReconciliation(999, null)
    expect(await handlers.handleRejectReconciliation(999, 'Missing', null)).toBe(false)

    expect(timesheetApi.decideCorrection).not.toHaveBeenCalled()
    expect(timesheetApi.decideReconciliation).not.toHaveBeenCalled()
    expect(loadApprovalQueue).not.toHaveBeenCalled()
    expect(setDecisionError).toHaveBeenCalledTimes(18)
  })

  it('F2: handles HTTP 403 not_approver and HTTP 409 reviewer_unavailable on correction and reconciliation decisions with queue refresh and error banner', async () => {
    let keepCorrection = true
    let keepReconciliation = true

    timesheetApi.getApprovalQueue.mockResolvedValue([])
    timesheetApi.getCorrections.mockImplementation(async ({ local_date } = {}) => {
      if (local_date || !keepCorrection) return []
      return [
        {
          id: 920,
          employee_id: 101,
          employee_name: 'Dev Rohan',
          local_date: '2026-11-26',
          status: 'PENDING',
          can_decide: true,
          reason: 'Corr error check',
          entries: [],
        },
      ]
    })

    timesheetApi.decideCorrection
      .mockRejectedValueOnce({
        response: { status: 403, data: { code: 'not_approver', detail: 'Not authorized' } },
      })
      .mockImplementationOnce(async () => {
        keepCorrection = false
        throw {
          response: { status: 409, data: { code: 'reviewer_unavailable', detail: 'No reporting manager' } },
        }
      })

    timesheetApi.getReconciliations.mockImplementation(async () => {
      if (!keepReconciliation) return []
      return [
        {
          id: 930,
          employee_id: 101,
          employee_name: 'Dev Rohan',
          local_date: '2026-11-26',
          status: 'PENDING',
          can_decide: true,
          reason: 'Rec error check',
        },
      ]
    })

    timesheetApi.decideReconciliation
      .mockRejectedValueOnce({
        response: { status: 403, data: { code: 'not_approver', detail: 'Not authorized' } },
      })
      .mockImplementationOnce(async () => {
        keepReconciliation = false
        throw {
          response: { status: 409, data: { code: 'reviewer_unavailable', detail: 'No eligible designee' } },
        }
      })

    renderTimesheet(mockTL)
    fireEvent.click(await screen.findByRole('button', { name: /Approvals Queue/i }))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Approve Correction/i })).toBeDefined()
      expect(screen.getByRole('button', { name: /Approve Reconciliation/i })).toBeDefined()
    })

    // 1. Correction 403 not_approver on Approve
    const corrCountBeforeApprove = timesheetApi.getCorrections.mock.calls.length
    fireEvent.click(screen.getByRole('button', { name: /Approve Correction/i }))
    await waitFor(() => {
      expect(screen.getByText(/not authorized to approve or reject requests/i)).toBeDefined()
      expect(timesheetApi.getCorrections.mock.calls.length).toBe(corrCountBeforeApprove + 1)
    })

    // 2. Correction 409 reviewer_unavailable on Reject -> closes modal, preserves error, refreshes queue
    fireEvent.click(screen.getAllByRole('button', { name: /^Reject$/i })[0])
    fireEvent.change(screen.getByPlaceholderText(/State clear, actionable reasons/i), {
      target: { value: 'Reviewer check' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Confirm Rejection/i }))
    await waitFor(() => {
      expect(screen.getByText(/No reporting manager is currently assigned/i)).toBeDefined()
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(screen.queryByRole('button', { name: /Approve Correction/i })).toBeNull()
    })

    // 3. Reconciliation 403 not_approver on Approve
    const recCountBeforeApprove = timesheetApi.getReconciliations.mock.calls.length
    fireEvent.click(screen.getByRole('button', { name: /Approve Reconciliation/i }))
    await waitFor(() => {
      expect(screen.getByText(/not authorized to approve or reject requests/i)).toBeDefined()
      expect(timesheetApi.getReconciliations.mock.calls.length).toBe(recCountBeforeApprove + 1)
    })

    // 4. Reconciliation 409 reviewer_unavailable on Reject -> closes modal, preserves error, refreshes queue
    fireEvent.click(screen.getByRole('button', { name: /^Reject$/i }))
    fireEvent.change(screen.getByPlaceholderText(/State clear, actionable reasons/i), {
      target: { value: 'Rec reviewer unavailable' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Confirm Rejection/i }))
    await waitFor(() => {
      expect(screen.getByText(/No reporting manager is currently assigned/i)).toBeDefined()
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(screen.getByText('Approvals Queue is Clear')).toBeDefined()
    })
  })
})
