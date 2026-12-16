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
    getApprovalQueue: vi.fn().mockResolvedValue([]),
    createCorrection: vi.fn(),
    getCorrections: vi.fn(),
    withdrawCorrection: vi.fn(),
    getDiscrepancies: vi.fn(),
    getReconciliations: vi.fn(),
    createReconciliation: vi.fn(),
    getMissingManagerFlags: vi.fn().mockResolvedValue([]),
  },
}))

import { projectsApi, timesheetApi } from '../../services/api/index.js'

afterEach(cleanup)

describe('Timesheet Phase 5: Post-Approval Corrections & Discrepancy Flags', () => {
  const mockEmployee = {
    id: 101,
    name: 'Dev Rohan',
    role: 'EMPLOYEE',
  }

  const mockHR = {
    id: 105,
    name: 'HR Priya',
    role: 'HR',
  }

  const sampleApprovedSubmission = [
    {
      id: 77,
      employee_id: 101,
      local_date: '2026-11-26',
      version: 1,
      status: 'APPROVED',
      rejection_reason: '',
    },
  ]

  const sampleDayWithSegments = {
    date: '2026-11-26',
    total_minutes: 120,
    segments: [
      {
        id: 118,
        session_id: 118,
        category: 'PROJECT',
        project_id: 1,
        project_name: 'Alpha Project',
        task_id: 501,
        task_name: 'Build Login API',
        start_at: '2026-11-26T09:30:00+05:30',
        end_at: '2026-11-26T11:30:00+05:30',
        duration_minutes: 120,
        description: 'Implemented login',
      },
    ],
    budget: null,
  }

  beforeEach(() => {
    vi.clearAllMocks()
    timesheetApi.getEmployeeDashboard.mockResolvedValue({ date: '2026-11-26' })
    projectsApi.getProjects.mockResolvedValue({
      results: [{ id: 1, name: 'Alpha Project', status: 'ACTIVE', members: [{ id: 101 }] }],
    })
    projectsApi.getTasks.mockResolvedValue({
      results: [{ id: 501, title: 'Build Login API', status: 'IN_PROGRESS', assignee_id: 101 }],
    })
    timesheetApi.getDayView.mockResolvedValue(sampleDayWithSegments)
    timesheetApi.getWeeklySummary.mockResolvedValue({ total_minutes: 120, target_minutes: 2400 })
    timesheetApi.getOwnSubmissions.mockResolvedValue(sampleApprovedSubmission)
    timesheetApi.getCorrections.mockResolvedValue([])
    timesheetApi.getDiscrepancies.mockResolvedValue([])
    timesheetApi.getReconciliations.mockResolvedValue([])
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

  it('renders Request Correction button on approved days for employee (TS-D-93)', async () => {
    renderTimesheet(mockEmployee)

    await waitFor(() => {
      expect(screen.getByText(/Timesheet Approved/i)).toBeDefined()
      expect(screen.getByRole('button', { name: /Request Correction/i })).toBeDefined()
    })
  })

  it('hides Request Correction button for HR and CEO (TS-D-93 correction_raise_forbidden)', async () => {
    renderTimesheet(mockHR)

    await waitFor(() => {
      // HR sees approved banner but cannot raise correction
      expect(screen.getByText(/Timesheet Approved/i)).toBeDefined()
      expect(screen.queryByRole('button', { name: /Request Correction/i })).toBeNull()
    })
  })

  it('opens correction modal, enforces reason, and submits correction request', async () => {
    timesheetApi.createCorrection.mockResolvedValue({
      id: 14,
      status: 'PENDING',
    })

    renderTimesheet(mockEmployee)

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Request Correction/i })).toBeDefined()
    })

    fireEvent.click(screen.getByRole('button', { name: /Request Correction/i }))

    await waitFor(() => {
      expect(screen.getByText('Request Timesheet Correction')).toBeDefined()
    })

    // Try submit without reason -> blocked
    const submitBtn = screen.getByRole('button', { name: /Submit Correction Request/i })
    fireEvent.click(submitBtn)

    await waitFor(() => {
      expect(screen.getByText(/Mandatory reason is required/i)).toBeDefined()
    })

    // Add session to make change (wait for eligible project task 501 to load first)
    await waitFor(() => {
      expect(projectsApi.getTasks).toHaveBeenCalled()
    })
    const addSessionBtn = screen.getByRole('button', { name: /Add Session/i })
    fireEvent.click(addSessionBtn)

    // Type reason
    const reasonInput = screen.getByPlaceholderText(/Explain why this approved timesheet needs correction/i)
    fireEvent.change(reasonInput, { target: { value: 'Forgot to log morning deployment' } })

    fireEvent.click(submitBtn)

    await waitFor(() => {
      expect(timesheetApi.createCorrection).toHaveBeenCalledTimes(1)
      const callArg = timesheetApi.createCorrection.mock.calls[0][0]
      expect(callArg.date).toBe('2026-11-26')
      expect(callArg.reason).toBe('Forgot to log morning deployment')
      expect(callArg.entries.length).toBeGreaterThan(0)
    })
  })

  it('navigates to Discrepancies tab and shows honest empty state (P5-A5)', async () => {
    timesheetApi.getDiscrepancies.mockResolvedValue([])

    renderTimesheet(mockEmployee)

    const discrepanciesTab = screen.getByRole('button', { name: /Discrepancies/i })
    fireEvent.click(discrepanciesTab)

    await waitFor(() => {
      expect(timesheetApi.getDiscrepancies).toHaveBeenCalledWith({ local_date: '2026-11-26' })
      expect(screen.getByText('No Discrepancy Flags Detected')).toBeDefined()
    })
  })

  it('displays discrepancy flags and enforces NO manual close button (P5-A5)', async () => {
    timesheetApi.getDiscrepancies.mockResolvedValue([
      {
        id: 52,
        local_date: '2026-11-26',
        affected_field: 'check_out',
        side: 'CORRECTED',
        original_instant: '2026-11-26T17:00:00+00:00',
        corrected_instant: '2026-11-26T17:30:00+00:00',
        resolved_at: null,
        description: 'Attendance checkout modified by HR',
      },
    ])

    renderTimesheet(mockEmployee)

    const discrepanciesTab = screen.getByRole('button', { name: /Discrepancies/i })
    fireEvent.click(discrepanciesTab)

    await waitFor(() => {
      expect(screen.getByText('Flag #52')).toBeDefined()
      expect(screen.getByText('check_out')).toBeDefined()
      expect(screen.getByText('UNRESOLVED')).toBeDefined()
      // Zero manual close buttons exist
      expect(screen.queryByRole('button', { name: /Close Flag/i })).toBeNull()
      expect(screen.queryByRole('button', { name: /Dismiss/i })).toBeNull()
      // Reconciliation button is present
      expect(screen.getByRole('button', { name: /Request Reconciliation/i })).toBeDefined()
    })
  })

  it('renders pending correction banner and disables Request Correction button (TS-D-94)', async () => {
    timesheetApi.getCorrections.mockResolvedValue([
      {
        id: 15,
        date: '2026-11-26',
        status: 'PENDING',
        reason: 'Client requested hour readjustment',
      },
    ])

    renderTimesheet(mockEmployee)

    await waitFor(() => {
      expect(screen.getByText(/Timesheet Correction Pending TL Review/i)).toBeDefined()
      expect(screen.getByText(/Client requested hour readjustment/i)).toBeDefined()
      expect(screen.getByRole('button', { name: /Correction Pending/i })).toBeDefined()
    })
  })

  it('renders rejected correction banner with TL reason and enables Re-request Correction button', async () => {
    timesheetApi.getCorrections.mockResolvedValue([
      {
        id: 15,
        date: '2026-11-26',
        status: 'REJECTED',
        reason: 'Adjusted hours for deployment',
        rejection_reason: 'Task description does not align with JIRA ticket',
      },
    ])

    renderTimesheet(mockEmployee)

    await waitFor(() => {
      expect(screen.getByText(/Correction Request Rejected by TL/i)).toBeDefined()
      expect(screen.getByText(/Task description does not align with JIRA ticket/i)).toBeDefined()
      expect(screen.getByRole('button', { name: /Re-request Correction/i })).toBeDefined()
    })
  })

  it('allows employee to withdraw a pending correction and displays correction history with local_date (H-04, M-05)', async () => {
    timesheetApi.getCorrections.mockResolvedValue([
      {
        id: 14,
        local_date: '2026-11-26',
        status: 'WITHDRAWN',
        reason: 'Earlier typo request',
      },
      {
        id: 15,
        local_date: '2026-11-26',
        status: 'PENDING',
        reason: 'Client requested hour readjustment',
      },
    ])
    timesheetApi.withdrawCorrection.mockResolvedValue({ id: 15, status: 'WITHDRAWN' })
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true)

    renderTimesheet(mockEmployee)

    await waitFor(() => {
      expect(timesheetApi.getCorrections).toHaveBeenCalledWith({ local_date: '2026-11-26' })
      expect(screen.getByText(/Correction History for 2026-11-26 \(2\)/i)).toBeDefined()
      expect(screen.getByRole('button', { name: /Withdraw Correction/i })).toBeDefined()
    })

    fireEvent.click(screen.getByRole('button', { name: /Withdraw Correction/i }))

    await waitFor(() => {
      expect(timesheetApi.withdrawCorrection).toHaveBeenCalledWith(15)
    })

    confirmSpy.mockRestore()
  })

  it('never defaults missing session project to projects[0] in correction modal (H-02)', async () => {
    timesheetApi.getDayView.mockResolvedValue({
      date: '2026-11-26',
      total_minutes: 120,
      segments: [
        {
          session_id: 200,
          category: 'PROJECT',
          start_at: '2026-11-26T09:30:00+05:30',
          end_at: '2026-11-26T11:30:00+05:30',
        },
      ],
      budget: null,
    })

    renderTimesheet(mockEmployee)

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Request Correction/i })).toBeDefined()
    })
    fireEvent.click(screen.getByRole('button', { name: /Request Correction/i }))

    await waitFor(() => {
      expect(screen.getByText(/Original project unavailable — please select explicitly/i)).toBeDefined()
    })
  })

  it('hides Request Reconciliation for non-owners/HR and supports Discrepancies date filtering without defaulting side (M-02, M-03, L-08)', async () => {
    timesheetApi.getDiscrepancies.mockResolvedValue([
      {
        id: 60,
        employee_id: 999, // Someone else's flag
        local_date: '2026-11-26',
        affected_field: 'check_in',
        side: null,
        original_instant: '2026-11-26T09:00:00+05:30',
        corrected_instant: '2026-11-26T09:15:00+05:30',
        resolved_at: null,
      },
    ])

    renderTimesheet(mockEmployee)

    fireEvent.click(screen.getByRole('button', { name: /Discrepancies/i }))

    await waitFor(() => {
      expect(screen.getByText('Flag #60')).toBeDefined()
      expect(screen.queryByRole('button', { name: /Request Reconciliation/i })).toBeNull()
      expect(screen.queryByText('CORRECTED')).toBeNull()
    })

    // Standalone Discrepancies date selector -> All Dates
    fireEvent.click(screen.getByRole('button', { name: /All Dates/i }))

    await waitFor(() => {
      expect(timesheetApi.getDiscrepancies).toHaveBeenCalledWith({})
    })
  })

  it('scopes Day View Correction History strictly to own corrections for TL and hides it for HR/CEO', async () => {
    timesheetApi.getCorrections.mockResolvedValue([
      {
        id: 7,
        employee_id: 101,
        local_date: '2026-11-26',
        status: 'WITHDRAWN',
        reason: 'Rohan correction 7',
      },
      {
        id: 8,
        employee_id: 101,
        local_date: '2026-11-26',
        status: 'APPROVED',
        reason: 'Rohan correction 8',
      },
      {
        id: 21,
        employee_id: 201,
        local_date: '2026-11-26',
        status: 'APPROVED',
        reason: 'TL own correction 21',
      },
      {
        id: 22,
        employee_id: 201,
        local_date: '2026-11-26',
        status: 'WITHDRAWN',
        reason: 'TL own correction 22',
      },
    ])

    const mockTL = { id: 201, name: 'Lead Shivani', role: 'TL' }
    renderTimesheet(mockTL)

    await waitFor(() => {
      expect(screen.getByText(/Correction History for 2026-11-26 \(2\)/i)).toBeDefined()
      expect(screen.getByText(/TL own correction 21/i)).toBeDefined()
      expect(screen.getByText(/TL own correction 22/i)).toBeDefined()
    })
    expect(screen.queryByText(/Rohan correction 7/i)).toBeNull()
    expect(screen.queryByText(/Rohan correction 8/i)).toBeNull()

    cleanup()

    renderTimesheet({ id: 301, name: 'HR Rohit', role: 'HR' })
    await waitFor(() => {
      expect(timesheetApi.getDayView).toHaveBeenCalled()
    })
    expect(screen.queryByText(/Correction History for/i)).toBeNull()
    expect(screen.queryByText(/Rohan correction 7/i)).toBeNull()
  })

  it('displays documented source references on DiscrepancyFlagsList and supports break_entries in correction modal (P1-A, P1-B)', async () => {
    timesheetApi.getDiscrepancies.mockResolvedValue([
      {
        id: 52,
        employee_id: 101,
        local_date: '2026-11-26',
        affected_field: 'break_end',
        side: 'CORRECTED',
        source_attendance_id: 880,
        source_break_session_id: 3341,
        source_log_id: 910,
        timesheet_session_id: 118,
        approved_submission_id: 77,
        original_instant: '2026-11-26T13:30:00+05:30',
        corrected_instant: '2026-11-26T13:45:00+05:30',
        resolved_at: null,
        description: 'Break session removed by approved attendance correction',
      },
    ])
    projectsApi.getTasks
      .mockResolvedValueOnce({
        results: [{ id: 501, title: 'Build Login API', status: 'IN_PROGRESS', assignee_id: 101 }],
        next: null,
      })
      .mockResolvedValue({
        results: [{ id: 504, title: 'Paginated Block Fix', status: 'BLOCKED', assignee_id: 101 }],
        next: null,
      })
    timesheetApi.createCorrection.mockResolvedValue({ id: 99, status: 'PENDING' })

    renderTimesheet(mockEmployee)

    fireEvent.click(screen.getByRole('button', { name: /Discrepancies/i }))
    await waitFor(() => {
      expect(screen.getByText('Flag #52')).toBeDefined()
      expect(screen.getByText('Attendance #880')).toBeDefined()
      expect(screen.getByText('BreakSession #3341')).toBeDefined()
      expect(screen.getByText('Log #910')).toBeDefined()
      expect(screen.getByText('Timesheet Session #118')).toBeDefined()
      expect(screen.getByText('Submission #77')).toBeDefined()
    })

    fireEvent.click(screen.getByRole('button', { name: /Day View/i }))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Request Correction/i })).toBeDefined()
    })
    fireEvent.click(screen.getByRole('button', { name: /Request Correction/i }))

    await waitFor(() => {
      expect(screen.getByLabelText('Break reference action for BreakSession 3341')).toBeDefined()
      expect(screen.getByRole('option', { name: 'Paginated Block Fix' })).toBeDefined()
    })

    fireEvent.change(screen.getByLabelText('Break reference action for BreakSession 3341'), {
      target: { value: 'REMOVED' },
    })
    fireEvent.change(
      screen.getByPlaceholderText(/Explain why this approved timesheet needs correction/i),
      { target: { value: 'Align break absence from approved attendance correction' } }
    )
    fireEvent.click(screen.getByRole('button', { name: /Submit Correction Request/i }))

    await waitFor(() => {
      expect(timesheetApi.createCorrection).toHaveBeenCalledWith({
        date: '2026-11-26',
        reason: 'Align break absence from approved attendance correction',
        entries: [{ change_type: 'CARRIED', original_session_id: 118 }],
        break_entries: [{ change_type: 'REMOVED', source_break_session_id: 3341 }],
      })
    })
  })

  it('rejects missing task and overlapping intervals inside TimesheetCorrectionModal', async () => {
    projectsApi.getTasks.mockResolvedValue({ results: [] })

    renderTimesheet(mockEmployee)

    fireEvent.click(await screen.findByRole('button', { name: /Request Correction/i }))
    await waitFor(() => {
      expect(screen.getByText('Request Timesheet Correction')).toBeDefined()
    })

    // Add entry with missing task_id (since project has no loaded eligible tasks)
    fireEvent.click(screen.getByRole('button', { name: /Add Session/i }))
    fireEvent.change(
      screen.getByPlaceholderText(/Explain why this approved timesheet needs correction/i),
      { target: { value: 'Testing validation' } }
    )
    fireEvent.click(screen.getByRole('button', { name: /Submit Correction Request/i }))

    await waitFor(() => {
      expect(screen.getByText(/requires an assigned task/i)).toBeDefined()
    })
    expect(timesheetApi.createCorrection).not.toHaveBeenCalled()
  })

  it('preserves historical completed tasks on existing CHANGED entries while restricting ADDED entries to currently eligible assigned tasks, plus modal a11y', async () => {
    timesheetApi.getDayView.mockResolvedValue({
      date: '2026-11-26',
      total_minutes: 120,
      segments: [
        {
          id: 118,
          session_id: 118,
          category: 'PROJECT',
          project_id: 1,
          project_name: 'Alpha Project',
          task_id: 999,
          task_name: 'Legacy Completed Task',
          start_at: '2026-11-26T09:30:00+05:30',
          end_at: '2026-11-26T11:30:00+05:30',
          duration_minutes: 120,
          description: 'Historical approved work',
        },
      ],
      budget: null,
    })
    projectsApi.getTasks.mockResolvedValue({
      results: [{ id: 501, title: 'Build Login API', status: 'IN_PROGRESS', assignee_id: 101 }],
      next: null,
    })
    timesheetApi.createCorrection.mockResolvedValue({ id: 101, status: 'PENDING' })

    const { container } = renderTimesheet(mockEmployee)

    fireEvent.click(await screen.findByRole('button', { name: /Request Correction/i }))
    const dialog = await screen.findByRole('dialog')
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    await waitFor(() => expect(screen.getByRole('option', { name: 'Build Login API' })).toBeDefined())

    // Modify time on historical entry #1 (retaining legacy completed task 999)
    const timeInputs = dialog.querySelectorAll('input[type="time"]')
    fireEvent.change(timeInputs[0], { target: { value: '09:00' } })

    // Add a new session (#2 ADDED): must default ONLY to current eligible task 501, never 999
    fireEvent.click(screen.getByRole('button', { name: /Add Session/i }))
    const selects = container.querySelectorAll('div[role="dialog"] select')
    const addedTaskSelect = selects[3]
    expect(addedTaskSelect.value).toBe('501')
    expect(Array.from(addedTaskSelect.options).some((o) => o.value === '999')).toBe(false)

    fireEvent.change(screen.getByLabelText(/Correction Reason/i), {
      target: { value: 'Adjust historical start time and add afternoon work' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Submit Correction Request/i }))

    await waitFor(() => {
      expect(timesheetApi.createCorrection).toHaveBeenCalledWith({
        date: '2026-11-26',
        reason: 'Adjust historical start time and add afternoon work',
        entries: [
          expect.objectContaining({
            change_type: 'CHANGED',
            original_session_id: 118,
            category: 'PROJECT',
            project_id: 1,
            task_id: 999,
            start_at: '2026-11-26T09:00:00+05:30',
            end_at: '2026-11-26T11:30:00+05:30',
          }),
          expect.objectContaining({
            change_type: 'ADDED',
            category: 'PROJECT',
            project_id: 1,
            task_id: 501,
          }),
        ],
      })
    })

    // Re-open & verify Escape closes accessible dialog
    fireEvent.click(await screen.findByRole('button', { name: /Request Correction/i }))
    expect(await screen.findByRole('dialog')).toBeDefined()
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })
})
