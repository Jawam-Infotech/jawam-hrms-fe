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
    getCurrentDate: vi.fn(),
    getDayView: vi.fn(),
    getWeeklySummary: vi.fn(),
    createSession: vi.fn(),
    deleteSession: vi.fn(),
    submitDay: vi.fn(),
    getOwnSubmissions: vi.fn(),
    getApprovalQueue: vi.fn(),
    decideSubmission: vi.fn(),
  },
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
    timesheetApi.getCurrentDate.mockResolvedValue({ date: '2026-11-26' })
    projectsApi.getProjects.mockResolvedValue({ results: [] })
    projectsApi.getTasks.mockResolvedValue({ results: [] })
    timesheetApi.getDayView.mockResolvedValue(sampleDayWithSessions)
    timesheetApi.getWeeklySummary.mockResolvedValue({ total_minutes: 480, target_minutes: 2400 })
    timesheetApi.getOwnSubmissions.mockResolvedValue([])
    timesheetApi.getApprovalQueue.mockResolvedValue(sampleApprovalQueue)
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
})
