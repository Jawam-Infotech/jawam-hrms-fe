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
  },
}))

import { projectsApi, timesheetApi } from '../../services/api/index.js'

afterEach(cleanup)

describe('Timesheet Phase 4: Week View & Target Summary', () => {
  const mockUser = {
    id: 101,
    name: 'Dev Rohan',
    role: 'EMPLOYEE',
  }

  const sampleProjects = [
    {
      id: 9,
      name: 'Project Orion',
      status: 'ACTIVE',
      members: [{ id: 101, name: 'Dev Rohan' }],
    },
    {
      id: 12,
      name: 'Billing Engine',
      status: 'ACTIVE',
      members: [{ id: 101, name: 'Dev Rohan' }],
    },
  ]

  const sampleWeekData = {
    week_start: '2026-11-23',
    week_end: '2026-11-29',
    total_minutes: 2100, // 35h
    target_minutes: 2400, // 40h
    difference_minutes: -300, // -5h
    informational: true,
    governance_minutes: 0,
    project_minutes: {
      '9': 1200, // 20h
      '12': 900, // 15h
    },
  }

  beforeEach(() => {
    vi.clearAllMocks()
    timesheetApi.getEmployeeDashboard.mockResolvedValue({ date: '2026-11-26' })
    projectsApi.getProjects.mockResolvedValue({ results: sampleProjects })
    projectsApi.getTasks.mockResolvedValue({ results: [] })
    timesheetApi.getDayView.mockResolvedValue({
      date: '2026-11-26',
      total_minutes: 0,
      segments: [],
      budget: null,
    })
    timesheetApi.getOwnSubmissions.mockResolvedValue([])
    timesheetApi.getWeeklySummary.mockResolvedValue(sampleWeekData)
  })

  function renderTimesheet(user = mockUser) {
    return render(
      <UserContext.Provider value={{ user }}>
        <BrowserRouter>
          <Timesheet />
        </BrowserRouter>
      </UserContext.Provider>
    )
  }

  it('toggles to Week View and renders weekly summary against 40h target (TS-D-53)', async () => {
    renderTimesheet()

    await waitFor(() => {
      expect(screen.getByText('Log Work Session')).toBeDefined()
    })

    const weekTabBtn = screen.getByRole('button', { name: /Week View/i })
    fireEvent.click(weekTabBtn)

    await waitFor(() => {
      expect(timesheetApi.getWeeklySummary).toHaveBeenCalledWith('2026-11-26')
      expect(screen.getByText(/Weekly Target Progress/i)).toBeDefined()
      expect(screen.getByText('Informational (TS-D-53)')).toBeDefined()
      expect(screen.getByText('35h 0m')).toBeDefined()
      expect(screen.getByText(/40h 0m Target/)).toBeDefined()
      expect(screen.getByText('5h 0m remaining')).toBeDefined()
    })
  })

  it('renders deliverable project hours distribution breakdown', async () => {
    renderTimesheet()

    const weekTabBtn = screen.getByRole('button', { name: /Week View/i })
    fireEvent.click(weekTabBtn)

    await waitFor(() => {
      expect(screen.getByText('Hours Breakdown by Deliverable')).toBeDefined()
      expect(screen.getByText('Project Orion')).toBeDefined()
      expect(screen.getByText('20h 0m')).toBeDefined()
      expect(screen.getByText('Billing Engine')).toBeDefined()
      expect(screen.getByText('15h 0m')).toBeDefined()
    })
  })

  it('navigates to a specific day in Day View when clicking a day card in Week View', async () => {
    renderTimesheet()

    const weekTabBtn = screen.getByRole('button', { name: /Week View/i })
    fireEvent.click(weekTabBtn)

    await waitFor(() => {
      expect(screen.getByText(/Weekly Target Progress/i)).toBeDefined()
    })

    // Click on Monday
    const clickViews = screen.getAllByText('Click to View')
    fireEvent.click(clickViews[0])

    await waitFor(() => {
      // Switched back to Day View
      expect(screen.getByText('Log Work Session')).toBeDefined()
    })
  })
})
