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
    updateSession: vi.fn(),
    deleteSession: vi.fn(),
    submitDay: vi.fn(),
    getOwnSubmissions: vi.fn(),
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
    projectsApi.getProjects.mockResolvedValue({ results: sampleProjects })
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
      expect(projectsApi.getTasks).toHaveBeenCalledWith('1')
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
      expect(screen.queryByText(/Notice: Attendance Shift Open/i)).toBeNull()
    })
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

  it('displays incomplete_break notice when backend returns incomplete_break warning (L-02)', async () => {
    timesheetApi.getDayView.mockResolvedValue({
      date: '2026-12-01',
      total_minutes: 240,
      budget: {
        budget_minutes: 480,
        logged_minutes: 240,
        warnings: ['incomplete_break'],
      },
      segments: [],
    })

    renderTimesheet()

    await waitFor(() => {
      expect(screen.getByText(/Notice: Incomplete Break/i)).toBeDefined()
    })
  })
})
