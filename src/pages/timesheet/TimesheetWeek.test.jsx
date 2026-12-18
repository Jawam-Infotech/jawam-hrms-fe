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
    getCompanySettings: vi.fn(),
    getDayView: vi.fn(),
    getWeeklySummary: vi.fn(),
    createSession: vi.fn(),
    deleteSession: vi.fn(),
    submitDay: vi.fn(),
    getOwnSubmissions: vi.fn(),
    getApprovalQueue: vi.fn().mockResolvedValue([]),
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
    timesheetApi.getCompanySettings.mockResolvedValue({ company_timezone: 'Asia/Kolkata' })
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

  async function openWeekView() {
    renderTimesheet()
    await waitFor(() => {
      expect(screen.getByText('Log Work Session')).toBeDefined()
    })
    fireEvent.click(screen.getByRole('button', { name: /Week View/i }))
    await waitFor(() => {
      expect(timesheetApi.getWeeklySummary).toHaveBeenCalled()
    })
  }

  it('shows the logged total and no target for a role without target data (TL/EMPLOYEE)', async () => {
    // The backend omits target_minutes and difference_minutes for these roles (B4). Nothing may be guessed.
    const withoutTarget = { ...sampleWeekData }
    delete withoutTarget.target_minutes
    delete withoutTarget.difference_minutes
    timesheetApi.getWeeklySummary.mockResolvedValue(withoutTarget)

    await openWeekView()

    await waitFor(() => {
      expect(screen.getByText('This Week')).toBeDefined()
      expect(screen.getByText('logged this week')).toBeDefined()
      expect(screen.getByText('35h 0m')).toBeDefined()
    })
    expect(screen.queryByText(/Weekly Target Progress/)).toBeNull()
    expect(screen.queryByText(/\/ \d+h/)).toBeNull()
    expect(screen.queryByText(/On Target/)).toBeNull()
    expect(screen.queryByText(/remaining/)).toBeNull()
    expect(document.body.textContent).not.toMatch(/40h|NaN|undefined/)
  })

  it('does not invent a 40-hour target when the weekly summary is missing', async () => {
    timesheetApi.getWeeklySummary.mockResolvedValue(null)

    await openWeekView()

    await waitFor(() => {
      expect(screen.getByText('This Week')).toBeDefined()
    })
    expect(screen.queryByText(/\/ \d+h/)).toBeNull()
    expect(document.body.textContent).not.toMatch(/40h|NaN|undefined/)
  })

  it('derives the on-target label from the actual target instead of a fixed 40 hours', async () => {
    timesheetApi.getWeeklySummary.mockResolvedValue({
      ...sampleWeekData,
      total_minutes: 2160, // 36h
      target_minutes: 2160, // 36h
      difference_minutes: 0,
    })

    await openWeekView()

    await waitFor(() => {
      expect(screen.getByText('On Target (36h)')).toBeDefined()
      expect(screen.getByText(/36h 0m Target/)).toBeDefined()
    })
    expect(document.body.textContent).not.toMatch(/40h/)
  })

  it('renders a zero target as zero with no NaN, and no fabricated progress', async () => {
    timesheetApi.getWeeklySummary.mockResolvedValue({
      ...sampleWeekData,
      total_minutes: 0,
      target_minutes: 0,
      difference_minutes: 0,
    })

    await openWeekView()

    await waitFor(() => {
      expect(screen.getByText(/0h 0m Target/)).toBeDefined()
      expect(screen.getByText('On Target (0h)')).toBeDefined()
    })
    expect(document.body.textContent).not.toMatch(/40h|NaN|undefined/)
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

  it('displays dynamic configured weekly target (e.g. 45h) and navigates weeks cleanly via Prev/Next Week (TS-D-53, P0-D)', async () => {
    timesheetApi.getWeeklySummary.mockResolvedValue({
      week_start: '2026-11-23',
      week_end: '2026-11-29',
      total_minutes: 2700,
      target_minutes: 2700,
      difference_minutes: 0,
      informational: true,
      governance_minutes: 300,
      project_minutes: {},
    })

    renderTimesheet({ id: 401, name: 'CEO', role: 'CEO' })

    fireEvent.click(screen.getByRole('button', { name: /Week View/i }))

    await waitFor(() => {
      expect(screen.getByText('On Target (45h)')).toBeDefined()
      expect(screen.getByText(/45h 0m Target/)).toBeDefined()
      expect(screen.getByText('Executive Governance')).toBeDefined()
      expect(screen.getByText('5h 0m')).toBeDefined()
    })

    fireEvent.click(screen.getByRole('button', { name: /← Prev Week/i }))
    await waitFor(() => {
      expect(timesheetApi.getWeeklySummary).toHaveBeenCalledWith('2026-11-19')
    })

    // Semantic button navigation for week day cards
    expect(screen.getByRole('button', { name: /View Mon 2026-11-16/i })).toBeDefined()
  })

  it('shows Retry error banner on weekly summary failure and prevents stale week races', async () => {
    let resolveOlderWeek
    let resolveNewerWeek
    timesheetApi.getWeeklySummary
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveOlderWeek = resolve
          })
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveNewerWeek = resolve
          })
      )
      .mockRejectedValueOnce(new Error('Weekly service error'))
      .mockResolvedValueOnce(sampleWeekData)

    renderTimesheet()

    fireEvent.click(screen.getByRole('button', { name: /Week View/i }))
    await waitFor(() => expect(timesheetApi.getWeeklySummary).toHaveBeenCalledWith('2026-11-26'))

    fireEvent.click(screen.getByRole('button', { name: /← Prev Week/i }))
    await waitFor(() => expect(timesheetApi.getWeeklySummary).toHaveBeenCalledWith('2026-11-19'))

    // Resolve newer request (2026-11-19) first with 45h, then stale (2026-11-26) with 10h
    resolveNewerWeek({
      week_start: '2026-11-16',
      week_end: '2026-11-22',
      total_minutes: 2700,
      target_minutes: 2700,
      difference_minutes: 0,
      project_minutes: {},
    })
    await waitFor(() => expect(screen.getByText('45h 0m')).toBeDefined())

    resolveOlderWeek({
      week_start: '2026-11-23',
      week_end: '2026-11-29',
      total_minutes: 600,
      target_minutes: 2400,
      difference_minutes: -1800,
      project_minutes: {},
    })
    // Stale response must NOT overwrite newer week data
    await waitFor(() => expect(screen.getByText('45h 0m')).toBeDefined())

    // Next failed week load renders error banner + Retry recovery
    fireEvent.click(screen.getByRole('button', { name: /Next Week →/i }))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^Retry$/i })).toBeDefined()
    })

    fireEvent.click(screen.getByRole('button', { name: /^Retry$/i }))
    await waitFor(() => {
      expect(screen.getByText('35h 0m')).toBeDefined()
      expect(screen.queryByRole('button', { name: /^Retry$/i })).toBeNull()
    })
  })
})
