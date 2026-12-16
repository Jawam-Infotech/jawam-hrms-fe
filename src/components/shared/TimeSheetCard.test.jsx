// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BrowserRouter } from 'react-router-dom'
import TimeSheetCard from './TimeSheetCard.jsx'

vi.mock('../../services/api/index.js', () => ({
  timesheetApi: {
    getEmployeeDashboard: vi.fn(),
  },
}))

import { timesheetApi } from '../../services/api/index.js'

afterEach(cleanup)

describe('TimeSheetCard Component (Phase 4 Dashboard Widget)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders live employee timesheet stats from getEmployeeDashboard', async () => {
    timesheetApi.getEmployeeDashboard.mockResolvedValue({
      date: '2026-11-26',
      total_minutes: 480, // 8h
      segment_count: 3,
      week: {
        total_minutes: 1920, // 32h
        target_minutes: 2400, // 40h
      },
    })

    render(
      <BrowserRouter>
        <TimeSheetCard />
      </BrowserRouter>
    )

    await waitFor(() => {
      expect(timesheetApi.getEmployeeDashboard).toHaveBeenCalledTimes(1)
      expect(screen.getByText('3 sessions today')).toBeDefined()
      expect(screen.getByText('8h 0m')).toBeDefined()
      expect(screen.getByText(/32h 0m/)).toBeDefined()
      expect(screen.getByText(/\/ 40h 0m/)).toBeDefined()
    })
  })

  it('renders provided initialData without triggering api call', () => {
    const mockData = {
      date: '2026-11-26',
      total_minutes: 300, // 5h
      segment_count: 1,
      week: {
        total_minutes: 1200, // 20h
        target_minutes: 2400,
      },
    }

    render(
      <BrowserRouter>
        <TimeSheetCard initialData={mockData} />
      </BrowserRouter>
    )

    expect(timesheetApi.getEmployeeDashboard).not.toHaveBeenCalled()
    expect(screen.getByText('1 session today')).toBeDefined()
    expect(screen.getByText('5h 0m')).toBeDefined()
  })

  it('shows explicit error state with Retry button when API fails instead of misleading 0h 0m (M-01)', async () => {
    timesheetApi.getEmployeeDashboard
      .mockRejectedValueOnce({ response: { data: { detail: 'Service unavailable' } } })
      .mockResolvedValueOnce({
        date: '2026-11-26',
        total_minutes: 240,
        segment_count: 1,
        week: { total_minutes: 240, target_minutes: 2400 },
      })

    render(
      <BrowserRouter>
        <TimeSheetCard />
      </BrowserRouter>
    )

    await waitFor(() => {
      expect(screen.getByText('Service unavailable')).toBeDefined()
      expect(screen.getByText('Unavailable')).toBeDefined()
      expect(screen.queryByText('0h 0m')).toBeNull()
    })

    fireEvent.click(screen.getByRole('button', { name: /Retry/i }))

    await waitFor(() => {
      expect(timesheetApi.getEmployeeDashboard).toHaveBeenCalledTimes(2)
      expect(screen.getByText('1 session today')).toBeDefined()
    })
  })

  it('shows no weekly target when the backend sent none (TL/EMPLOYEE), and no 40-hour default', () => {
    render(
      <BrowserRouter>
        <TimeSheetCard
          initialData={{ date: '2026-11-26', total_minutes: 300, segment_count: 1, week: { total_minutes: 1200 } }}
        />
      </BrowserRouter>
    )

    expect(screen.getByText('20h 0m')).toBeDefined()
    expect(screen.queryByText(/\/ \d+h/)).toBeNull()
    expect(document.body.textContent).not.toMatch(/40h|NaN|undefined/)
  })

  it('shows no weekly target when there is no week data at all', () => {
    render(
      <BrowserRouter>
        <TimeSheetCard initialData={{ date: '2026-11-26', total_minutes: 0, segment_count: 0 }} />
      </BrowserRouter>
    )

    expect(screen.queryByText(/\/ \d+h/)).toBeNull()
    expect(document.body.textContent).not.toMatch(/40h|NaN|undefined/)
  })

  it('renders a zero weekly target as zero, not as the 40-hour default', () => {
    render(
      <BrowserRouter>
        <TimeSheetCard
          initialData={{ date: '2026-11-26', total_minutes: 0, segment_count: 0, week: { total_minutes: 0, target_minutes: 0 } }}
        />
      </BrowserRouter>
    )

    expect(screen.getByText(/\/ 0h 0m/)).toBeDefined()
    expect(document.body.textContent).not.toMatch(/40h|NaN|undefined/)
  })
})
