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
    createCorrection: vi.fn(),
    getCorrections: vi.fn(),
    getDiscrepancies: vi.fn(),
    createReconciliation: vi.fn(),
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
    timesheetApi.getCurrentDate.mockResolvedValue({ date: '2026-11-26' })
    projectsApi.getProjects.mockResolvedValue({
      results: [{ id: 1, name: 'Alpha Project', status: 'ACTIVE', members: [{ id: 101 }] }],
    })
    projectsApi.getTasks.mockResolvedValue({ results: [] })
    timesheetApi.getDayView.mockResolvedValue(sampleDayWithSegments)
    timesheetApi.getWeeklySummary.mockResolvedValue({ total_minutes: 120, target_minutes: 2400 })
    timesheetApi.getOwnSubmissions.mockResolvedValue(sampleApprovedSubmission)
    timesheetApi.getCorrections.mockResolvedValue([])
    timesheetApi.getDiscrepancies.mockResolvedValue([])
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

    // Add session to make change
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
})
