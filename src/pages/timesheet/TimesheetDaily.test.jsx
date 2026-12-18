// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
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
    getMembers: vi.fn(),
    getTasks: vi.fn(),
  },
  timesheetApi: {
    getEmployeeDashboard: vi.fn(),
    getCompanySettings: vi.fn(),
    getTimezoneSchedule: vi.fn(),
    getSessions: vi.fn(),
    getDayView: vi.fn(),
    getWeeklySummary: vi.fn(),
    createSession: vi.fn(),
    updateSession: vi.fn(),
    deleteSession: vi.fn(),
    submitDay: vi.fn(),
    getOwnSubmissions: vi.fn(),
    getDiscrepancies: vi.fn().mockResolvedValue([]),
  },
}))

import { projectsApi, timesheetApi } from '../../services/api/index.js'

afterEach(cleanup)

describe('Timesheet Phase 2: Daily Logging & Day View', () => {
  const mockEmployee = {
    id: 101,
    name: 'Dev Rohan',
    role: 'EMPLOYEE',
  }

  const sampleProjects = [
    {
      id: 1,
      name: 'Alpha Project',
      status: 'ACTIVE',
      members: [
        { id: 101, name: 'Dev Rohan' },
        { id: 102, name: 'Other Dev' },
      ],
    },
    {
      id: 2,
      name: 'Beta Project',
      status: 'ACTIVE',
      members: [{ id: 102, name: 'Other Dev' }], // Rohan is not a member here
    },
  ]

  const sampleTasks = [
    {
      id: 501,
      name: 'Build Login API',
      title: 'Build Login API',
      status: 'IN_PROGRESS',
      assignee_id: 101,
      assignee_name: 'Dev Rohan',
    },
    {
      id: 502,
      name: 'Archived Task',
      title: 'Archived Task',
      status: 'COMPLETED', // Completed tasks are excluded from active log dropdown (TS-D-96)
      assignee_id: 101,
      assignee_name: 'Dev Rohan',
    },
    {
      id: 503,
      name: 'Other Task',
      title: 'Other Task',
      status: 'IN_PROGRESS',
      assignee_id: 102, // Assigned to someone else
      assignee_name: 'Other Dev',
    },
  ]

  const sampleDayView = {
    date: '2026-11-26',
    total_minutes: 120,
    budget: {
      budget_status: 'within_budget',
      budget_minutes: 480,
      logged_minutes: 120,
      warnings: [],
    },
    segments: [
      {
        id: 'sess-1',
        start_at: '2026-11-26T09:30:00+05:30',
        end_at: '2026-11-26T11:30:00+05:30',
        duration_minutes: 120,
        category: 'PROJECT',
        project_name: 'Alpha Project',
        task_name: 'Build Login API',
        description: 'Implemented authentication flow',
      },
    ],
  }

  beforeEach(() => {
    vi.clearAllMocks()
    timesheetApi.getEmployeeDashboard.mockResolvedValue({ date: '2026-11-26' })
    timesheetApi.getCompanySettings.mockResolvedValue({
      company_timezone: 'Asia/Kolkata',
      weekly_target_hours: 40,
      correction_sla_working_days: 2,
    })
    timesheetApi.getTimezoneSchedule.mockResolvedValue([])
    timesheetApi.getSessions.mockResolvedValue([])
    projectsApi.getProjects.mockResolvedValue({ results: sampleProjects })
    projectsApi.getMembers.mockResolvedValue({ results: [] })
    projectsApi.getTasks.mockResolvedValue({ results: sampleTasks })
    timesheetApi.getDayView.mockResolvedValue(sampleDayView)
    timesheetApi.getWeeklySummary.mockResolvedValue({ total_minutes: 120, target_minutes: 2400 })
    timesheetApi.getOwnSubmissions.mockResolvedValue([])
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

  it('initializes date from employee dashboard endpoint and filters active member projects (M-04)', async () => {
    renderTimesheet()

    await waitFor(() => {
      expect(timesheetApi.getEmployeeDashboard).toHaveBeenCalledTimes(1)
      expect(projectsApi.getProjects).toHaveBeenCalledTimes(1)
      expect(timesheetApi.getDayView).toHaveBeenCalledWith('2026-11-26')
    })

    // Rohan is only member of Alpha Project (id: 1), Beta Project must be filtered out
    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'Alpha Project' })).toBeDefined()
      expect(screen.queryByRole('option', { name: 'Beta Project' })).toBeNull()
    })
  })

  it('loads eligible tasks (TODO, IN_PROGRESS, BLOCKED assigned to user) on project change', async () => {
    renderTimesheet()

    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'Alpha Project' })).toBeDefined()
    })

    const projectSelect = screen.getByDisplayValue('Select Project')
    fireEvent.change(projectSelect, { target: { value: '1' } })

    await waitFor(() => {
      expect(projectsApi.getTasks).toHaveBeenCalledWith('1', { status: 'TODO', page: 1, page_size: 100 })
      expect(projectsApi.getTasks).toHaveBeenCalledWith('1', { status: 'IN_PROGRESS', page: 1, page_size: 100 })
      expect(projectsApi.getTasks).toHaveBeenCalledWith('1', { status: 'BLOCKED', page: 1, page_size: 100 })
    })

    // Eligible task (501) should appear, completed task (502) and other user's task (503) should not
    await waitFor(() => {
      expect(screen.getByRole('option', { name: /Build Login API/i })).toBeDefined()
      expect(screen.queryByRole('option', { name: /Archived Task/i })).toBeNull()
      expect(screen.queryByRole('option', { name: /Other Task/i })).toBeNull()
    })
  })

  it('creates work session with exact start/end time and +05:30 offset', async () => {
    timesheetApi.createSession.mockResolvedValue({ id: 'sess-2', status: 'created' })

    renderTimesheet()

    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'Alpha Project' })).toBeDefined()
    })

    // Select project & task
    const projectSelect = screen.getByDisplayValue('Select Project')
    fireEvent.change(projectSelect, { target: { value: '1' } })

    await waitFor(() => {
      expect(screen.getByRole('option', { name: /Build Login API/i })).toBeDefined()
    })

    const taskSelect = screen.getByDisplayValue('Select Task')
    fireEvent.change(taskSelect, { target: { value: '501' } })

    // Inputs for Start and End time
    const startTimeInput = screen.getByLabelText(/Start Time/i)
    const endTimeInput = screen.getByLabelText(/End Time/i)

    fireEvent.change(startTimeInput, { target: { value: '14:00' } })
    fireEvent.change(endTimeInput, { target: { value: '15:30' } })

    // Check live duration calculation: 1h 30m
    expect(screen.getByText('1h 30m')).toBeDefined()

    // Submit form
    const logButton = screen.getByRole('button', { name: /Save Entry/i })
    fireEvent.click(logButton)

    await waitFor(() => {
      expect(timesheetApi.createSession).toHaveBeenCalledWith({
        category: 'PROJECT',
        project_id: 1,
        task_id: 501,
        start_at: '2026-11-26T14:00:00+05:30',
        end_at: '2026-11-26T15:30:00+05:30',
        description: '',
      })
    })

    await waitFor(() => {
      expect(screen.getByText('Work session logged successfully.')).toBeDefined()
    })
  })

  it('displays API overlap error machine code mapping clearly (TS-D-107)', async () => {
    timesheetApi.createSession.mockRejectedValue({
      response: {
        status: 400,
        data: {
          code: 'overlap',
          message: 'Work session overlaps with an existing logged interval.',
        },
      },
    })

    renderTimesheet()

    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'Alpha Project' })).toBeDefined()
    })

    const projectSelect = screen.getByDisplayValue('Select Project')
    fireEvent.change(projectSelect, { target: { value: '1' } })

    await waitFor(() => {
      expect(screen.getByRole('option', { name: /Build Login API/i })).toBeDefined()
    })

    const taskSelect = screen.getByDisplayValue('Select Task')
    fireEvent.change(taskSelect, { target: { value: '501' } })

    const startTimeInput = screen.getByLabelText(/Start Time/i)
    const endTimeInput = screen.getByLabelText(/End Time/i)

    fireEvent.change(startTimeInput, { target: { value: '10:00' } })
    fireEvent.change(endTimeInput, { target: { value: '11:00' } })

    const logButton = screen.getByRole('button', { name: /Save Entry/i })
    fireEvent.click(logButton)

    await waitFor(() => {
      expect(screen.getByText(/Overlapping work sessions for the same employee are prohibited/i)).toBeDefined()
    })
  })

  it('displays informational warning banner when budget is over_budget without blocking submission', async () => {
    timesheetApi.getDayView.mockResolvedValue({
      date: '2026-11-26',
      total_minutes: 540,
      budget: {
        budget_status: 'over_budget',
        budget_minutes: 480,
        logged_minutes: 540,
        warnings: ['over_budget'],
      },
      segments: [],
    })

    renderTimesheet()

    await waitFor(() => {
      expect(screen.getByText(/Informational Notice: Over Budget/i)).toBeDefined()
      expect(screen.getByText(/Logged timesheet hours \(9h 0m\) exceed your attendance productive-hours budget/i)).toBeDefined()
    })
  })

  it('displays Attendance Shift Open notice instead of Missing Attendance when warnings include open_attendance', async () => {
    timesheetApi.getDayView.mockResolvedValue({
      date: '2026-12-01',
      total_minutes: 480,
      budget: {
        budget_minutes: null,
        logged_minutes: 480,
        warnings: ['open_attendance'],
      },
      segments: [],
    })

    renderTimesheet()

    await waitFor(() => {
      expect(screen.getByText(/Notice: Attendance Shift Open/i)).toBeDefined()
      expect(screen.queryByText(/Notice: Missing Attendance/i)).toBeNull()
    })
  })

  it('displays Missing Attendance notice when warnings include missing_attendance', async () => {
    timesheetApi.getDayView.mockResolvedValue({
      date: '2026-12-01',
      total_minutes: 480,
      budget: {
        budget_minutes: null,
        logged_minutes: 480,
        warnings: ['missing_attendance'],
      },
      segments: [],
    })

    renderTimesheet()

    await waitFor(() => {
      expect(screen.getByText(/Notice: Missing Attendance/i)).toBeDefined()
      expect(
        screen.getByText(/No attendance is recorded for the selected date \(a previous-day shift may still be open\)\. Productive hours comparison cannot be computed\./i)
      ).toBeDefined()
      expect(screen.queryByText(/No attendance shift is recorded for this date/i)).toBeNull()
      expect(screen.queryByText(/Notice: Attendance Shift Open/i)).toBeNull()
      expect(screen.getByRole('button', { name: /Submit Day's Timesheet/i }).disabled).toBe(false)
    })
  })

  it('clears Attendance Shift Open when transitioning from open attendance to checked-out attendance and hides it for clean/stale-excluded days', async () => {
    timesheetApi.getDayView
      .mockResolvedValueOnce({
        date: '2026-12-01',
        total_minutes: 240,
        budget: {
          budget_minutes: null,
          logged_minutes: 240,
          warnings: ['open_attendance'],
        },
        segments: [],
      })
      .mockResolvedValueOnce({
        date: '2026-12-01',
        total_minutes: 240,
        budget: {
          budget_minutes: 480,
          logged_minutes: 240,
          warnings: [],
        },
        segments: [],
      })

    const { unmount } = renderTimesheet()

    await waitFor(() => {
      expect(screen.getByText(/Notice: Attendance Shift Open/i)).toBeDefined()
    })

    // Simulate reload / revisit after checkout when backend omits open_attendance
    fireEvent.click(screen.getByRole('button', { name: 'Week View' }))
    fireEvent.click(screen.getByRole('button', { name: 'Day View' }))

    await waitFor(() => {
      expect(screen.queryByText(/Notice: Attendance Shift Open/i)).toBeNull()
    })
    unmount()

    // Previous-day stale attendance no longer emits open_attendance -> banner stays hidden
    timesheetApi.getDayView.mockResolvedValueOnce({
      date: '2026-12-01',
      total_minutes: 0,
      budget: {
        budget_minutes: null,
        logged_minutes: 0,
        warnings: [],
      },
      segments: [],
    })
    renderTimesheet()
    await waitFor(() => {
      expect(timesheetApi.getDayView).toHaveBeenCalled()
    })
    expect(screen.queryByText(/Notice: Attendance Shift Open/i)).toBeNull()
  })

  it('deletes an existing session when delete button is confirmed', async () => {
    timesheetApi.deleteSession.mockResolvedValue({})
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true)

    renderTimesheet()

    await waitFor(() => {
      expect(screen.getByTitle('Delete work session')).toBeDefined()
    })

    const deleteBtn = screen.getByTitle('Delete work session')
    fireEvent.click(deleteBtn)

    expect(confirmSpy).toHaveBeenCalled()

    await waitFor(() => {
      expect(timesheetApi.deleteSession).toHaveBeenCalledWith('sess-1')
    })

    confirmSpy.mockRestore()
  })

  it('edits an existing unlocked session and sends full PATCH payload (H-03)', async () => {
    timesheetApi.getDayView.mockResolvedValue({
      date: '2026-11-26',
      total_minutes: 120,
      budget: { budget_minutes: 480, logged_minutes: 120, warnings: [] },
      segments: [
        {
          id: 'sess-1',
          start_at: '2026-11-26T09:30:00+05:30',
          end_at: '2026-11-26T11:30:00+05:30',
          duration_minutes: 120,
          category: 'PROJECT',
          project_id: 1,
          project_name: 'Alpha Project',
          task_id: 501,
          task_name: 'Build Login API',
          description: 'Implemented authentication flow',
        },
      ],
    })
    timesheetApi.updateSession.mockResolvedValue({ id: 'sess-1' })

    renderTimesheet()

    await waitFor(() => {
      expect(screen.getByTitle('Edit work session')).toBeDefined()
    })

    fireEvent.click(screen.getByTitle('Edit work session'))

    await waitFor(() => {
      expect(screen.getByText('Edit Work Session')).toBeDefined()
      expect(screen.getByRole('button', { name: /Update Entry/i })).toBeDefined()
    })

    const endInput = screen.getByLabelText('End Time')
    fireEvent.change(endInput, { target: { value: '12:00' } })

    fireEvent.click(screen.getByRole('button', { name: /Update Entry/i }))

    await waitFor(() => {
      expect(timesheetApi.updateSession).toHaveBeenCalledWith('sess-1', {
        category: 'PROJECT',
        project_id: 1,
        task_id: 501,
        start_at: '2026-11-26T09:30:00+05:30',
        end_at: '2026-11-26T12:00:00+05:30',
        description: 'Implemented authentication flow',
      })
    })
  })

  it('displays incomplete_break notice when backend returns incomplete_break warning as plain string alongside over_budget without blocking submission (L-02)', async () => {
    timesheetApi.getDayView.mockResolvedValue({
      date: '2026-12-01',
      total_minutes: 540,
      budget: {
        budget_minutes: 480,
        logged_minutes: 540,
        warnings: ['incomplete_break', 'over_budget'],
      },
      segments: [],
    })

    renderTimesheet()

    await waitFor(() => {
      expect(screen.getByText(/Notice: Incomplete Break/i)).toBeDefined()
      expect(screen.getByText(/Informational Notice: Over Budget/i)).toBeDefined()
    })
    expect(screen.queryByText(/Failed to load day timesheet/i)).toBeNull()
    expect(screen.getByRole('button', { name: /Submit Day's Timesheet/i }).disabled).toBe(false)
  })

  it('displays Budget Unavailable / Not Configured on HTTP 200 company_settings_not_configured or null budget without triggering Missing Attendance or blocking submission', async () => {
    // 1. HTTP 200 with company_settings_not_configured and null budget values (even when sessions exist)
    timesheetApi.getDayView.mockResolvedValueOnce({
      date: '2026-12-01',
      total_minutes: 120,
      budget: {
        budget_minutes: null,
        logged_minutes: null,
        warnings: ['company_settings_not_configured'],
      },
      segments: [],
    })

    const { unmount } = renderTimesheet()

    await waitFor(() => {
      expect(screen.getByText(/Notice: Budget Unavailable \/ Not Configured/i)).toBeDefined()
      expect(
        screen.getByText(/Company settings are not configured yet, so attendance productive-hours budget is unavailable\./i)
      ).toBeDefined()
    })

    expect(screen.queryByText(/Notice: Missing Attendance/i)).toBeNull()
    expect(screen.queryByText(/Informational Notice: Over Budget/i)).toBeNull()
    expect(screen.queryByText(/Failed to load day timesheet/i)).toBeNull()
    expect(screen.queryByText(/NaN/i)).toBeNull()
    expect(screen.getByRole('button', { name: /Submit Day's Timesheet/i }).disabled).toBe(false)
    unmount()

    // 2. Both budget_minutes and logged_minutes null with empty warnings -> displays unavailable notice cleanly
    timesheetApi.getDayView.mockResolvedValueOnce({
      date: '2026-12-01',
      total_minutes: 90,
      budget: {
        budget_minutes: null,
        logged_minutes: null,
        warnings: [],
      },
      segments: [],
    })

    renderTimesheet()

    await waitFor(() => {
      expect(screen.getByText(/Notice: Budget Unavailable \/ Not Configured/i)).toBeDefined()
      expect(
        screen.getByText(/Productive-hours budget data is currently unavailable for this date\./i)
      ).toBeDefined()
    })
    expect(screen.queryByText(/Notice: Missing Attendance/i)).toBeNull()
    expect(screen.queryByText(/NaN/i)).toBeNull()
    expect(screen.getByRole('button', { name: /Submit Day's Timesheet/i }).disabled).toBe(false)
  })

  it('supports overnight sessions, rejects equal times, handles 00:00 boundaries, and enforces per-date 24h cap (P0-A)', async () => {
    timesheetApi.getEmployeeDashboard.mockResolvedValue({ date: '2026-11-27' })
    timesheetApi.getDayView.mockResolvedValue({ date: '2026-11-27', total_minutes: 0, segments: [], budget: null })
    timesheetApi.createSession.mockResolvedValue({ id: 'overnight-1' })

    renderTimesheet()

    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'Alpha Project' })).toBeDefined()
    })

    fireEvent.click(screen.getByRole('button', { name: /← Prev/i }))
    await waitFor(() => {
      expect(timesheetApi.getDayView).toHaveBeenCalledWith('2026-11-26')
    })

    fireEvent.change(screen.getByDisplayValue('Select Project'), { target: { value: '1' } })
    await waitFor(() => {
      expect(screen.getByRole('option', { name: /Build Login API/i })).toBeDefined()
    })
    fireEvent.change(screen.getByDisplayValue('Select Task'), { target: { value: '501' } })

    // 1. Equal start & end time rejected cleanly
    fireEvent.change(screen.getByLabelText(/Start Time/i), { target: { value: '09:00' } })
    fireEvent.change(screen.getByLabelText(/End Time/i), { target: { value: '09:00' } })
    expect(screen.getByText(/equal start and end times are ambiguous/i)).toBeDefined()
    expect(screen.getByRole('button', { name: /Save Entry/i }).disabled).toBe(true)

    // 2. Ends cleanly at midnight 00:00 (22:00 -> 00:00 next day)
    fireEvent.change(screen.getByLabelText(/Start Time/i), { target: { value: '22:00' } })
    fireEvent.change(screen.getByLabelText(/End Time/i), { target: { value: '00:00' } })
    expect(screen.getByText('2h 0m')).toBeDefined()
    expect(screen.getByText(/ends cleanly at midnight 00:00/i)).toBeDefined()

    // 3. Cross-midnight 22:00 -> 02:00 sends ONE session with next-day end_at and shows 2h + 2h split
    fireEvent.change(screen.getByLabelText(/End Time/i), { target: { value: '02:00' } })
    expect(screen.getByText('4h 0m')).toBeDefined()
    expect(screen.getByText(/2h 0m on 2026-11-26 \+ 2h 0m on 2026-11-27/i)).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: /Save Entry/i }))
    await waitFor(() => {
      expect(timesheetApi.createSession).toHaveBeenCalledTimes(1)
      expect(timesheetApi.createSession).toHaveBeenCalledWith({
        category: 'PROJECT',
        project_id: 1,
        task_id: 501,
        start_at: '2026-11-26T22:00:00+05:30',
        end_at: '2026-11-27T02:00:00+05:30',
        description: '',
      })
    })

    // 4. Per-date 24h cap after split rejects when Day 2 already has 23h logged
    timesheetApi.createSession.mockClear()
    timesheetApi.getSessions.mockResolvedValue([
      {
        id: 'day2-long',
        start_at: '2026-11-27T01:00:00+05:30',
        end_at: '2026-11-28T00:00:00+05:30',
      },
    ])
    fireEvent.click(screen.getByRole('button', { name: /Next →/i }))
    fireEvent.click(screen.getByRole('button', { name: /← Prev/i }))
    await waitFor(() => {
      expect(timesheetApi.getSessions).toHaveBeenCalled()
    })

    fireEvent.change(screen.getByDisplayValue('Select Project'), { target: { value: '1' } })
    await waitFor(() => {
      expect(screen.getByRole('option', { name: /Build Login API/i })).toBeDefined()
    })
    fireEvent.change(screen.getByDisplayValue('Select Task'), { target: { value: '501' } })
    fireEvent.change(screen.getByLabelText(/Start Time/i), { target: { value: '22:00' } })
    fireEvent.change(screen.getByLabelText(/End Time/i), { target: { value: '02:00' } })
    fireEvent.click(screen.getByRole('button', { name: /Save Entry/i }))

    await waitFor(() => {
      expect(screen.getByText(/cannot exceed 24 hours|Overlapping work sessions/i)).toBeDefined()
    })
    expect(timesheetApi.createSession).not.toHaveBeenCalled()
  })

  it('positions timeline cards strictly by timestamp without cascading or 8 AM floor, and rejects overlaps client-side (P0-B)', async () => {
    timesheetApi.getDayView.mockResolvedValue({
      date: '2026-11-26',
      total_minutes: 315,
      budget: null,
      segments: [
        // Out-of-order pre-8 AM, short 15m, adjacent 9:15 AM, and late night ending at midnight
        {
          id: 'late-night',
          session_id: 'late-night',
          category: 'PROJECT',
          project_name: 'Alpha Project',
          task_name: 'Night Deploy',
          start_at: '2026-11-26T22:00:00+05:30',
          end_at: '2026-11-27T00:00:00+05:30',
          duration_minutes: 120,
          timezone_name: 'Asia/Kolkata',
        },
        {
          id: 'early-bird',
          session_id: 'early-bird',
          category: 'PROJECT',
          project_name: 'Alpha Project',
          task_name: 'Pre-8 AM Sync',
          start_at: '2026-11-26T06:00:00+05:30',
          end_at: '2026-11-26T07:00:00+05:30',
          duration_minutes: 60,
          timezone_name: 'Asia/Kolkata',
        },
        {
          id: 'short-card',
          session_id: 'short-card',
          category: 'PROJECT',
          project_name: 'Alpha Project',
          task_name: 'Quick Checkin',
          start_at: '2026-11-26T09:00:00+05:30',
          end_at: '2026-11-26T09:15:00+05:30',
          duration_minutes: 15,
          timezone_name: 'Asia/Kolkata',
        },
        {
          id: 'adjacent-card',
          session_id: 'adjacent-card',
          category: 'PROJECT',
          project_name: 'Alpha Project',
          task_name: 'Next Slice',
          start_at: '2026-11-26T09:15:00+05:30',
          end_at: '2026-11-26T10:15:00+05:30',
          duration_minutes: 60,
          timezone_name: 'Asia/Kolkata',
        },
      ],
    })

    renderTimesheet()

    await waitFor(() => {
      expect(screen.getByTestId('timeline-card-early-bird')).toBeDefined()
    })

    const earlyCard = screen.getByTestId('timeline-card-early-bird')
    const shortCard = screen.getByTestId('timeline-card-short-card')
    const adjacentCard = screen.getByTestId('timeline-card-adjacent-card')
    const lateCard = screen.getByTestId('timeline-card-late-night')

    // Pre-8 AM card sits at 6 AM (6 * 76 + 4 = 460px), not clamped to 8 AM
    expect(earlyCard.style.top).toBe(`${6 * 76 + 4}px`)
    // Adjacent card sits strictly at 9:15 AM (9.25 * 76 + 4 = 707px), NOT displaced by 15m card's 50px minHeight
    expect(shortCard.style.top).toBe(`${9 * 76 + 4}px`)
    expect(adjacentCard.style.top).toBe(`${9.25 * 76 + 4}px`)
    expect(lateCard.style.top).toBe(`${22 * 76 + 4}px`)

    // Overlapping save attempt rejected locally without shifting timestamps or calling API
    fireEvent.change(screen.getByDisplayValue('Select Project'), { target: { value: '1' } })
    await waitFor(() => {
      expect(screen.getByRole('option', { name: /Build Login API/i })).toBeDefined()
    })
    fireEvent.change(screen.getByDisplayValue('Select Task'), { target: { value: '501' } })
    fireEvent.change(screen.getByLabelText(/Start Time/i), { target: { value: '06:30' } })
    fireEvent.change(screen.getByLabelText(/End Time/i), { target: { value: '07:30' } })
    fireEvent.click(screen.getByRole('button', { name: /Save Entry/i }))

    await waitFor(() => {
      expect(screen.getByText(/Overlapping work sessions for the same employee are prohibited/i)).toBeDefined()
    })
    expect(timesheetApi.createSession).not.toHaveBeenCalled()
  })

  it('uses company_timezone and B-9 future schedule, handles 503 missing settings safely, and navigates dates in America/Los_Angeles (P0-C, P0-D, P1-B)', async () => {
    timesheetApi.getCompanySettings.mockResolvedValue({ company_timezone: 'America/New_York' })
    timesheetApi.createSession.mockResolvedValue({ id: 'ny-1' })

    // Paginated projects + paginated single-status tasks + active member filter (TS-D-54)
    projectsApi.getProjects
      .mockResolvedValueOnce({
        next: 'http://testserver/api/v1/projects/?page=2',
        results: [
          {
            id: 1,
            name: 'Page 1 Inactive Member Proj',
            status: 'ACTIVE',
            members: [{ id: 101, name: 'Dev Rohan', is_active: false }],
          },
        ],
      })
      .mockResolvedValueOnce({
        next: null,
        results: [
          {
            id: 2,
            name: 'Page 2 Active Proj',
            status: 'ACTIVE',
            members: [{ id: 101, name: 'Dev Rohan', is_active: true }],
          },
        ],
      })
    projectsApi.getTasks.mockImplementation(async (_projId, params) => {
      if (params?.status === 'TODO') {
        if (params.page === 1) {
          return {
            next: 'http://testserver/api/v1/projects/2/tasks/?page=2',
            results: [{ id: 601, title: 'NY Task Page 1', status: 'TODO', assignee_id: 101 }],
          }
        }
        return {
          next: null,
          results: [{ id: 602, title: 'NY Task Page 2', status: 'TODO', assignee_id: 101 }],
        }
      }
      return { next: null, results: [] }
    })

    renderTimesheet()

    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'Page 2 Active Proj' })).toBeDefined()
    })
    expect(screen.queryByRole('option', { name: 'Page 1 Inactive Member Proj' })).toBeNull()

    // Select page 2 project -> loads paginated TODO tasks
    fireEvent.change(screen.getByDisplayValue('Select Project'), { target: { value: '2' } })
    await waitFor(() => {
      expect(screen.getByRole('option', { name: /NY Task Page 2/i })).toBeDefined()
    })
    fireEvent.change(screen.getByDisplayValue('Select Task'), { target: { value: '602' } })

    fireEvent.change(screen.getByLabelText(/Start Time/i), { target: { value: '09:00' } })
    fireEvent.change(screen.getByLabelText(/End Time/i), { target: { value: '11:00' } })
    fireEvent.click(screen.getByRole('button', { name: /Save Entry/i }))

    await waitFor(() => {
      expect(timesheetApi.createSession).toHaveBeenCalledWith({
        category: 'PROJECT',
        project_id: 2,
        task_id: 602,
        start_at: '2026-11-26T09:00:00-05:00',
        end_at: '2026-11-26T11:00:00-05:00',
        description: '',
      })
    })

    // Prev / Next civil navigation works without shifting in America/Los_Angeles
    fireEvent.click(screen.getByRole('button', { name: /← Prev/i }))
    await waitFor(() => {
      expect(timesheetApi.getDayView).toHaveBeenCalledWith('2026-11-25')
    })
    fireEvent.click(screen.getByRole('button', { name: /Next →/i }))
    await waitFor(() => {
      expect(timesheetApi.getDayView).toHaveBeenCalledWith('2026-11-26')
    })
  })

  it('respects HR B-9 future-dated timezone schedule across dates and fails safely on 503 missing settings', async () => {
    timesheetApi.getEmployeeDashboard.mockResolvedValue({ date: '2027-01-01' })
    timesheetApi.getDayView.mockResolvedValue({ date: '2027-01-01', total_minutes: 0, segments: [], budget: null })
    timesheetApi.getCompanySettings
      .mockRejectedValueOnce({
        response: { status: 503, data: { code: 'company_settings_not_configured', detail: 'Not configured' } },
      })
      .mockResolvedValue({ company_timezone: 'Asia/Kolkata' })
    timesheetApi.getTimezoneSchedule.mockResolvedValue([
      { id: 1, effective_date: '2026-01-01', previous_timezone: 'Asia/Kolkata', new_timezone: 'Asia/Kolkata' },
      { id: 2, effective_date: '2027-01-01', previous_timezone: 'Asia/Kolkata', new_timezone: 'America/New_York' },
    ])
    timesheetApi.createSession.mockResolvedValue({ id: 'hr-sched-1' })

    renderTimesheet({ id: 301, name: 'HR Priya', role: 'HR' })

    // 503 missing company settings -> blocks saving & shows error banner + Retry
    await waitFor(() => {
      expect(screen.getByText(/Company settings have not been configured yet\./i)).toBeDefined()
    })
    fireEvent.click(screen.getByRole('button', { name: /^Retry$/i }))

    await waitFor(() => {
      expect(screen.queryByText(/Company settings have not been configured yet\./i)).toBeNull()
    })

    // On 2027-01-01, effective timezone from B-9 schedule is America/New_York (-05:00)
    fireEvent.change(screen.getByLabelText(/Start Time/i), { target: { value: '09:00' } })
    fireEvent.change(screen.getByLabelText(/End Time/i), { target: { value: '10:00' } })
    fireEvent.click(screen.getByRole('button', { name: /Save Entry/i }))

    await waitFor(() => {
      expect(timesheetApi.createSession).toHaveBeenCalledWith({
        category: 'HR_VIRTUAL',
        project_id: null,
        task_id: null,
        start_at: '2027-01-01T09:00:00-05:00',
        end_at: '2027-01-01T10:00:00-05:00',
        description: '',
      })
    })
  })

  it('enforces HR active project membership, explicit Category switching, stale clearing, and CEO EXECUTIVE_GOVERNANCE', async () => {
    projectsApi.getProjects.mockResolvedValue({
      results: [
        { id: 10, name: 'Non-Member Project', status: 'ACTIVE', members: [{ id: 101, is_active: true }] },
        { id: 11, name: 'HR Enrolled Project', status: 'ACTIVE', members: [{ id: 301, is_active: true }] },
      ],
    })
    projectsApi.getTasks.mockImplementation((_pid, { status }) => {
      if (status === 'IN_PROGRESS') {
        return Promise.resolve({
          results: [
            { id: 701, title: 'HR Audit Task', status: 'IN_PROGRESS', assignee_id: 301 },
            { id: 702, title: 'Other Dev Task', status: 'IN_PROGRESS', assignee_id: 101 },
          ],
          next: null,
        })
      }
      return Promise.resolve({ results: [], next: null })
    })
    timesheetApi.createSession.mockResolvedValue({ id: 'sess-hr-proj' })

    const { unmount } = renderTimesheet({ id: 301, name: 'HR Priya', role: 'HR' })

    const categorySelect = await screen.findByLabelText(/Category/i)
    expect(categorySelect.value).toBe('HR_VIRTUAL')

    // Switch HR Category to PROJECT: must see ONLY HR Enrolled Project & ONLY HR Audit Task
    fireEvent.change(categorySelect, { target: { value: 'PROJECT' } })
    const projSelect = screen.getByLabelText(/^Project/i)
    await waitFor(() => {
      expect(screen.queryByRole('option', { name: 'Non-Member Project' })).toBeNull()
      expect(screen.getByRole('option', { name: 'HR Enrolled Project' })).toBeDefined()
    })

    fireEvent.change(projSelect, { target: { value: '11' } })
    const taskSelect = screen.getByLabelText(/^Task/i)
    await waitFor(() => {
      expect(screen.getByRole('option', { name: /HR Audit Task/i })).toBeDefined()
      expect(screen.queryByRole('option', { name: /Other Dev Task/i })).toBeNull()
    })
    fireEvent.change(taskSelect, { target: { value: '701' } })

    // Switch back to HR_VIRTUAL -> clears stale project & task and sends null IDs
    fireEvent.change(categorySelect, { target: { value: 'HR_VIRTUAL' } })
    fireEvent.change(screen.getByLabelText(/Start Time/i), { target: { value: '16:00' } })
    fireEvent.change(screen.getByLabelText(/End Time/i), { target: { value: '17:00' } })
    fireEvent.click(screen.getByRole('button', { name: /Save Entry/i }))

    await waitFor(() => {
      expect(timesheetApi.createSession).toHaveBeenCalledWith({
        category: 'HR_VIRTUAL',
        project_id: null,
        task_id: null,
        start_at: '2026-11-26T16:00:00+05:30',
        end_at: '2026-11-26T17:00:00+05:30',
        description: '',
      })
    })

    // Log PROJECT entry as HR when enrolled & assigned
    fireEvent.change(categorySelect, { target: { value: 'PROJECT' } })
    fireEvent.change(screen.getByLabelText(/^Project/i), { target: { value: '11' } })
    await waitFor(() => {
      expect(screen.getByRole('option', { name: /HR Audit Task/i })).toBeDefined()
    })
    fireEvent.change(screen.getByLabelText(/^Task/i), { target: { value: '701' } })
    fireEvent.change(screen.getByLabelText(/Start Time/i), { target: { value: '17:00' } })
    fireEvent.change(screen.getByLabelText(/End Time/i), { target: { value: '18:00' } })
    fireEvent.click(screen.getByRole('button', { name: /Save Entry/i }))

    await waitFor(() => {
      expect(timesheetApi.createSession).toHaveBeenLastCalledWith({
        category: 'PROJECT',
        project_id: 11,
        task_id: 701,
        start_at: '2026-11-26T17:00:00+05:30',
        end_at: '2026-11-26T18:00:00+05:30',
        description: '',
      })
    })
    unmount()

    // CEO logs EXECUTIVE_GOVERNANCE with zero Project/Task selectors
    renderTimesheet({ id: 401, name: 'CEO', role: 'CEO' })
    await waitFor(() => {
      expect(screen.getByText('Log Executive Governance Session')).toBeDefined()
      expect(screen.getByLabelText(/Start Time/i).disabled).toBe(false)
    })
    expect(screen.queryByLabelText(/^Project/i)).toBeNull()
    expect(screen.queryByLabelText(/^Task/i)).toBeNull()

    fireEvent.change(screen.getByLabelText(/Start Time/i), { target: { value: '18:00' } })
    fireEvent.change(screen.getByLabelText(/End Time/i), { target: { value: '19:00' } })
    fireEvent.click(screen.getByRole('button', { name: /Save Entry/i }))

    await waitFor(() => {
      expect(timesheetApi.createSession).toHaveBeenLastCalledWith({
        category: 'EXECUTIVE_GOVERNANCE',
        project_id: null,
        task_id: null,
        start_at: '2026-11-26T18:00:00+05:30',
        end_at: '2026-11-26T19:00:00+05:30',
        description: '',
      })
    })
  })

  it('guards stale async task fetches on rapid project change and renders delete failure inline without window.alert', async () => {
    projectsApi.getProjects.mockResolvedValue({
      results: [
        { id: 1, name: 'Project One', status: 'ACTIVE', members: [{ id: 101 }] },
        { id: 2, name: 'Project Two', status: 'ACTIVE', members: [{ id: 101 }] },
      ],
    })

    let resolveProj1Todo
    projectsApi.getTasks.mockImplementation((pid, { status }) => {
      if (String(pid) === '1' && status === 'TODO') {
        return new Promise((resolve) => {
          resolveProj1Todo = resolve
        })
      }
      if (String(pid) === '2' && status === 'TODO') {
        return Promise.resolve({
          results: [{ id: 202, title: 'Project Two Task', status: 'TODO', assignee_id: 101 }],
          next: null,
        })
      }
      return Promise.resolve({ results: [], next: null })
    })

    timesheetApi.getDayView.mockResolvedValue({
      date: '2026-11-26',
      total_minutes: 60,
      segments: [
        {
          session_id: 77,
          category: 'PROJECT',
          project_id: 2,
          project_name: 'Project Two',
          task_id: 202,
          task_name: 'Project Two Task',
          start_at: '2026-11-26T09:00:00+05:30',
          end_at: '2026-11-26T10:00:00+05:30',
          duration_minutes: 60,
        },
      ],
      budget: null,
    })
    timesheetApi.deleteSession.mockRejectedValue({
      response: { status: 400, data: { code: 'referenced_by_submission', detail: 'Locked by submission' } },
    })

    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {})

    renderTimesheet()

    await waitFor(() => expect(screen.getByRole('option', { name: 'Project One' })).toBeDefined())
    const projSelect = screen.getByLabelText(/^Project/i)
    fireEvent.change(projSelect, { target: { value: '1' } })
    fireEvent.change(projSelect, { target: { value: '2' } })

    await waitFor(() => expect(screen.getByRole('option', { name: /Project Two Task/i })).toBeDefined())
    // Late Project One resolution must NOT overwrite Project Two tasks
    resolveProj1Todo({
      results: [{ id: 1010, title: 'Stale Project One Task', status: 'TODO', assignee_id: 101 }],
      next: null,
    })
    await waitFor(() => expect(screen.getByRole('option', { name: /Project Two Task/i })).toBeDefined())
    expect(screen.queryByRole('option', { name: /Stale Project One Task/i })).toBeNull()

    // Inline delete error (never window.alert)
    fireEvent.click(screen.getByTitle('Delete work session'))
    await waitFor(() => {
      expect(screen.getByText(/Locked by submission/i)).toBeDefined()
    })
    expect(alertSpy).not.toHaveBeenCalled()

    confirmSpy.mockRestore()
    alertSpy.mockRestore()
  })

  it('F1: disables session logging and editing when getSessions fails instead of falling back to [], and recovers on Retry', async () => {
    timesheetApi.getSessions
      .mockRejectedValueOnce({ response: { status: 500, data: { detail: 'Sessions endpoint error' } } })
      .mockResolvedValueOnce([])

    renderTimesheet()

    const banner = await screen.findByTestId('day-status-error-banner')
    expect(banner.textContent).toContain('Session History Unavailable')
    expect(banner.textContent).toContain('Sessions endpoint error')
    expect(screen.getByLabelText(/Start Time/i).disabled).toBe(true)
    expect(screen.getByRole('button', { name: /Save Entry/i }).disabled).toBe(true)
    expect(screen.queryByTitle('Edit work session')).toBeNull()
    expect(screen.queryByTitle('Delete work session')).toBeNull()

    fireEvent.click(within(banner).getByRole('button', { name: 'Retry' }))
    await waitFor(() => {
      expect(screen.queryByTestId('day-status-error-banner')).toBeNull()
      expect(screen.getByLabelText(/Start Time/i).disabled).toBe(false)
      expect(screen.getByTitle('Edit work session')).toBeDefined()
    })
  })

  it('F1: disables controls when getDayView fails while submissions succeed and recovers via Retry', async () => {
    timesheetApi.getDayView
      .mockRejectedValueOnce({ response: { status: 500, data: { detail: 'Day view down' } } })
      .mockResolvedValueOnce(sampleDayView)
    timesheetApi.getOwnSubmissions.mockResolvedValue([])

    renderTimesheet()

    await waitFor(() => {
      expect(screen.getByText(/Day view down/i)).toBeDefined()
    })
    expect(screen.getByLabelText(/Start Time/i).disabled).toBe(true)
    expect(screen.getByRole('button', { name: /Save Entry/i }).disabled).toBe(true)
    expect(screen.getByRole('button', { name: /Submit Day's Timesheet/i }).disabled).toBe(true)

    fireEvent.click(screen.getAllByRole('button', { name: 'Retry' })[0])
    await waitFor(() => {
      expect(screen.queryByText(/Day view down/i)).toBeNull()
      expect(screen.getByLabelText(/Start Time/i).disabled).toBe(false)
      expect(screen.getByRole('button', { name: /Submit Day's Timesheet/i }).disabled).toBe(false)
    })
  })

  it('F1: keeps editable and submission controls disabled during initial loading until selected date status resolves', async () => {
    let resolveDayView
    let resolveSubs
    timesheetApi.getDayView.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveDayView = resolve
        })
    )
    timesheetApi.getOwnSubmissions.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveSubs = resolve
        })
    )

    renderTimesheet()

    await waitFor(() => {
      expect(screen.getByText(/Loading day and submission status for 2026-11-26/i)).toBeDefined()
    })
    expect(screen.getByLabelText(/Start Time/i).disabled).toBe(true)
    expect(screen.getByLabelText(/End Time/i).disabled).toBe(true)
    expect(screen.getByRole('button', { name: /Save Entry/i }).disabled).toBe(true)
    expect(screen.getByRole('button', { name: /Submit Day's Timesheet/i }).disabled).toBe(true)
    expect(screen.queryByTitle('Edit work session')).toBeNull()
    expect(screen.queryByTitle('Delete work session')).toBeNull()

    resolveDayView(sampleDayView)
    resolveSubs([])

    await waitFor(() => {
      expect(screen.getByLabelText(/Start Time/i).disabled).toBe(false)
      expect(screen.getByLabelText(/End Time/i).disabled).toBe(false)
      expect(screen.getByRole('button', { name: /Submit Day's Timesheet/i }).disabled).toBe(false)
      expect(screen.getByTitle('Edit work session')).toBeDefined()
    })
  })

  it('F1: protects handleSaveSession and handleDeleteSession against updating state after unmount', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true)

    let resolveCreate
    timesheetApi.createSession.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveCreate = resolve
        })
    )

    const { unmount: unmountSave } = renderTimesheet()
    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'Alpha Project' })).toBeDefined()
      expect(screen.getByLabelText(/Start Time/i).disabled).toBe(false)
    })

    fireEvent.change(screen.getByDisplayValue('Select Project'), { target: { value: '1' } })
    await waitFor(() => {
      expect(screen.getByRole('option', { name: /Build Login API/i })).toBeDefined()
    })
    fireEvent.change(screen.getByDisplayValue('Select Task'), { target: { value: '501' } })
    fireEvent.change(screen.getByLabelText(/Start Time/i), { target: { value: '14:00' } })
    fireEvent.change(screen.getByLabelText(/End Time/i), { target: { value: '15:00' } })
    fireEvent.click(screen.getByRole('button', { name: /Save Entry/i }))

    await waitFor(() => expect(timesheetApi.createSession).toHaveBeenCalledTimes(1))
    const callsBeforeSaveUnmount = timesheetApi.getDayView.mock.calls.length
    unmountSave()
    resolveCreate({ id: 'sess-after-unmount' })
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(timesheetApi.getDayView.mock.calls.length).toBe(callsBeforeSaveUnmount)

    let rejectDelete
    timesheetApi.deleteSession.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectDelete = reject
        })
    )

    const { unmount: unmountDelete } = renderTimesheet()
    await waitFor(() => {
      expect(screen.getByTitle('Delete work session')).toBeDefined()
    })
    fireEvent.click(screen.getByTitle('Delete work session'))
    await waitFor(() => expect(timesheetApi.deleteSession).toHaveBeenCalledTimes(1))
    const callsBeforeDeleteUnmount = timesheetApi.getDayView.mock.calls.length
    unmountDelete()
    rejectDelete(new Error('Delete error after unmount'))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(timesheetApi.getDayView.mock.calls.length).toBe(callsBeforeDeleteUnmount)
    expect(errorSpy).not.toHaveBeenCalled()

    confirmSpy.mockRestore()
    errorSpy.mockRestore()
  })

  it('F5: refreshes Day View on visibilitychange/focus restore and suppresses duplicate bursts or hidden/non-day calls', async () => {
    const initialDay = {
      ...sampleDayView,
      budget: { budget_minutes: null, logged_minutes: 60, warnings: ['open_attendance'] },
    }
    const refreshedDay = {
      ...sampleDayView,
      total_minutes: 120,
      budget: { budget_minutes: 480, logged_minutes: 120, warnings: [] },
    }
    timesheetApi.getDayView
      .mockResolvedValueOnce(initialDay)
      .mockResolvedValue(refreshedDay)

    renderTimesheet()

    await waitFor(() => {
      expect(screen.getByText(/Notice: Attendance Shift Open/i)).toBeDefined()
    })
    const callsAfterMount = timesheetApi.getDayView.mock.calls.length

    // Hidden tab events must NOT trigger refresh
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' })
    fireEvent(document, new Event('visibilitychange'))
    fireEvent(window, new Event('focus'))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(timesheetApi.getDayView).toHaveBeenCalledTimes(callsAfterMount)

    // Restoring visibility + immediate focus burst coalesces into ONE refresh
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' })
    fireEvent(document, new Event('visibilitychange'))
    fireEvent(window, new Event('focus'))

    await waitFor(() => {
      expect(screen.queryByText(/Notice: Attendance Shift Open/i)).toBeNull()
      expect(timesheetApi.getDayView).toHaveBeenCalledTimes(callsAfterMount + 1)
    })

    // Non-day views do not fire Day View refresh on window focus
    fireEvent.click(screen.getByRole('button', { name: 'Week View' }))
    await new Promise((resolve) => setTimeout(resolve, 120))
    fireEvent(window, new Event('focus'))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(timesheetApi.getDayView).toHaveBeenCalledTimes(callsAfterMount + 1)
  })

  it('F5: advances auto-selected current day on company-local date rollover while preserving user-selected historical dates', async () => {
    // 1. Auto-selected today (2026-11-26) advances to 2026-11-27 on rollover without redundant fetch for 2026-11-26
    timesheetApi.getEmployeeDashboard
      .mockResolvedValueOnce({ date: '2026-11-26' })
      .mockResolvedValueOnce({ date: '2026-11-27' })
    timesheetApi.getDayView.mockImplementation((dateStr) =>
      Promise.resolve({ ...sampleDayView, date: dateStr })
    )

    const { unmount } = renderTimesheet()
    await waitFor(() => {
      expect(screen.getByText(/November 26, 2026/i)).toBeDefined()
      expect(screen.getByLabelText(/Start Time/i).disabled).toBe(false)
    })
    const nov26CallsBeforeRollover = timesheetApi.getDayView.mock.calls.filter(([d]) => d === '2026-11-26').length

    fireEvent(window, new Event('focus'))
    await waitFor(() => {
      expect(screen.getByText(/November 27, 2026/i)).toBeDefined()
      expect(timesheetApi.getDayView).toHaveBeenCalledWith('2026-11-27')
    })
    expect(timesheetApi.getDayView.mock.calls.filter(([d]) => d === '2026-11-26').length).toBe(nov26CallsBeforeRollover)
    unmount()

    // 2. User-selected historical date (2026-11-25) is preserved across rollover and refreshes 2026-11-25
    timesheetApi.getDayView.mockClear()
    timesheetApi.getEmployeeDashboard
      .mockResolvedValueOnce({ date: '2026-11-26' })
      .mockResolvedValueOnce({ date: '2026-11-27' })

    const { unmount: unmountHist } = renderTimesheet()
    await waitFor(() => {
      expect(screen.getByLabelText(/Start Time/i).disabled).toBe(false)
    })
    fireEvent.click(screen.getByRole('button', { name: /← Prev/i }))
    await waitFor(() => {
      expect(screen.getByText(/November 25, 2026/i)).toBeDefined()
      expect(screen.getByLabelText(/Start Time/i).disabled).toBe(false)
    })

    const nov25CallsBeforeFocus = timesheetApi.getDayView.mock.calls.filter(([d]) => d === '2026-11-25').length
    fireEvent(window, new Event('focus'))
    await waitFor(() => {
      expect(timesheetApi.getDayView.mock.calls.filter(([d]) => d === '2026-11-25').length).toBe(nov25CallsBeforeFocus + 1)
    })
    expect(screen.getByText(/November 25, 2026/i)).toBeDefined()
    expect(screen.queryByText(/November 27, 2026/i)).toBeNull()
    unmountHist()

    // 3. Company-local midnight timer advances open Day View past midnight in company timezone
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      vi.setSystemTime(new Date('2026-11-26T23:59:50+05:30'))
      timesheetApi.getDayView.mockClear()
      timesheetApi.getEmployeeDashboard
        .mockResolvedValueOnce({ date: '2026-11-26' })
        .mockResolvedValueOnce({ date: '2026-11-27' })

      renderTimesheet()
      await waitFor(() => {
        expect(screen.getByText(/November 26, 2026/i)).toBeDefined()
      })

      await vi.advanceTimersByTimeAsync(15_000)

      await waitFor(() => {
        expect(screen.getByText(/November 27, 2026/i)).toBeDefined()
        expect(timesheetApi.getDayView).toHaveBeenCalledWith('2026-11-27')
      })
    } finally {
      vi.useRealTimers()
    }
  })

  it('F5: ignores stale resume refresh after user changes date mid-flight and preserves F1 fail-closed on refresh failure', async () => {
    let resolveDashResume
    timesheetApi.getEmployeeDashboard
      .mockResolvedValueOnce({ date: '2026-11-26' })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveDashResume = resolve
          })
      )
      .mockResolvedValue({ date: '2026-11-25' })

    renderTimesheet()
    await waitFor(() => {
      expect(screen.getByLabelText(/Start Time/i).disabled).toBe(false)
    })

    // Start focus refresh on 2026-11-26 while dashboard check stays pending
    fireEvent(window, new Event('focus'))
    await waitFor(() => expect(timesheetApi.getEmployeeDashboard).toHaveBeenCalledTimes(2))

    // User manually switches to 2026-11-25 while resume dashboard check is in-flight
    fireEvent.click(screen.getByRole('button', { name: /← Prev/i }))
    await waitFor(() => {
      expect(screen.getByText(/November 25, 2026/i)).toBeDefined()
      expect(screen.getByLabelText(/Start Time/i).disabled).toBe(false)
    })

    const nov25CallsBeforeStaleDash = timesheetApi.getDayView.mock.calls.filter(([d]) => d === '2026-11-25').length
    const nov26CallsBeforeStaleDash = timesheetApi.getDayView.mock.calls.filter(([d]) => d === '2026-11-26').length

    // Late dashboard resolution for 2026-11-27 must NOT hijack 2026-11-25 or re-fetch 2026-11-26
    resolveDashResume({ date: '2026-11-27' })
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(screen.getByText(/November 25, 2026/i)).toBeDefined()
    expect(timesheetApi.getDayView.mock.calls.filter(([d]) => d === '2026-11-25').length).toBe(nov25CallsBeforeStaleDash)
    expect(timesheetApi.getDayView.mock.calls.filter(([d]) => d === '2026-11-26').length).toBe(nov26CallsBeforeStaleDash)

    // Subsequent focus refresh on 2026-11-25 encountering getOwnSubmissions failure fails closed (F1)
    await new Promise((resolve) => setTimeout(resolve, 110))
    timesheetApi.getOwnSubmissions.mockRejectedValueOnce(new Error('Focus status check failed'))
    fireEvent(window, new Event('focus'))

    const banner = await screen.findByTestId('day-status-error-banner')
    expect(banner.textContent).toContain('Focus status check failed')
    expect(screen.getByLabelText(/Start Time/i).disabled).toBe(true)
    expect(screen.getByRole('button', { name: /Submit Day's Timesheet/i }).disabled).toBe(true)
  })

  it('F3: pauses Timesheet controls without Asia/Kolkata fallback while company settings are loading, fails closed on missing settings, and applies configured company_timezone once loaded', async () => {
    let resolveSettings
    timesheetApi.getCompanySettings.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveSettings = resolve
        })
    )
    timesheetApi.getEmployeeDashboard.mockResolvedValue({ date: '2026-11-26' })
    timesheetApi.getDiscrepancies.mockResolvedValue([
      {
        id: 88,
        employee_id: 101,
        local_date: '2026-11-26',
        affected_field: 'check_in',
        original_instant: '2026-11-26T14:00:00+05:30', // 2:00 PM IST == 3:30 AM EST (America/New_York)
        corrected_instant: '2026-11-26T15:00:00+05:30', // 3:00 PM IST == 4:30 AM EST (America/New_York)
        side: 'CORRECTED',
        resolved_at: null,
      },
    ])
    timesheetApi.getDayView.mockResolvedValue({
      date: '2026-11-26',
      total_minutes: 60,
      budget: null,
      segments: [
        {
          id: 'seg-no-tz',
          session_id: 'seg-no-tz',
          category: 'PROJECT',
          project_name: 'Alpha Project',
          task_name: 'Build Login API',
          start_at: '2026-11-26T14:00:00+05:30', // 2:00 PM IST == 3:30 AM EST
          end_at: '2026-11-26T15:00:00+05:30',
          duration_minutes: 60,
        },
      ],
    })

    const { unmount } = renderTimesheet()

    // While settings are still pending: Day View is paused and must not load Day View or show Asia/Kolkata times
    expect(screen.getByText(/Loading company date and submission status/i)).toBeDefined()
    const datePickerBtn = screen.getByRole('button', { name: 'Select date' })
    expect(datePickerBtn.disabled).toBe(true)
    fireEvent.click(datePickerBtn)
    expect(screen.queryByRole('button', { name: 'Previous month' })).toBeNull()
    expect(screen.getByLabelText(/Start Time/i).disabled).toBe(true)
    expect(screen.getByRole('button', { name: /Save Entry/i }).disabled).toBe(true)
    expect(timesheetApi.getDayView).not.toHaveBeenCalled()

    // Switching to Discrepancies before settings resolve must NOT format instants in Asia/Kolkata
    fireEvent.click(screen.getByRole('button', { name: 'Discrepancies' }))
    await waitFor(() => {
      expect(screen.getByText(/Flag #88/i)).toBeDefined()
    })
    expect(screen.queryByText(/2:00 PM/i)).toBeNull()
    expect(screen.queryByText(/3:00 PM/i)).toBeNull()

    // Resolve company settings with America/New_York -> immediately formats Discrepancies & Day View in America/New_York
    resolveSettings({ company_timezone: 'America/New_York' })
    await waitFor(() => {
      expect(screen.getByText(/3:30 AM/i)).toBeDefined()
      expect(screen.getByText(/4:30 AM/i)).toBeDefined()
    })
    expect(screen.queryByText(/2:00 PM/i)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Day View' }))
    await waitFor(() => {
      expect(timesheetApi.getDayView).toHaveBeenCalledWith('2026-11-26')
      expect(screen.getByLabelText(/Start Time/i).disabled).toBe(false)
      expect(screen.getByRole('button', { name: 'Select date' }).disabled).toBe(false)
    })
    fireEvent.click(screen.getByRole('button', { name: 'Select date' }))
    expect(screen.getByRole('button', { name: 'Previous month' })).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Select date' }))
    const timelineCard = screen.getByTestId('timeline-card-seg-no-tz')
    expect(timelineCard.dataset.startHour).toBe('3.5')
    expect(timelineCard.textContent).toContain('3:30 AM')
    expect(timelineCard.textContent).not.toContain('2:00 PM')
    unmount()

    // Unavailable / missing company_timezone (503 -> Retry -> America/New_York) fails closed without Asia/Kolkata
    timesheetApi.getDayView.mockClear()
    timesheetApi.getCompanySettings
      .mockResolvedValueOnce({ company_timezone: null })
      .mockResolvedValueOnce({ company_timezone: 'America/New_York' })

    renderTimesheet()
    await waitFor(() => {
      expect(screen.getByText(/Company timezone configuration is missing or invalid/i)).toBeDefined()
    })
    const cardWhileUnavailable = await screen.findByTestId('timeline-card-seg-no-tz')
    expect(screen.getByLabelText(/Start Time/i).disabled).toBe(true)
    expect(screen.getByRole('button', { name: /Save Entry/i }).disabled).toBe(true)
    expect(screen.getByRole('button', { name: /Submit Day's Timesheet/i }).disabled).toBe(true)
    expect(screen.queryByTitle('Edit work session')).toBeNull()
    expect(screen.queryByTitle('Delete work session')).toBeNull()
    expect(cardWhileUnavailable.textContent).not.toContain('2:00 PM')

    fireEvent.click(screen.getByRole('button', { name: /^Retry$/i }))
    await waitFor(() => {
      expect(screen.getByLabelText(/Start Time/i).disabled).toBe(false)
      expect(screen.getByRole('button', { name: /Submit Day's Timesheet/i }).disabled).toBe(false)
      expect(screen.getByTitle('Edit work session')).toBeDefined()
      expect(screen.getByTestId('timeline-card-seg-no-tz').textContent).toContain('3:30 AM')
    })
  })
})
