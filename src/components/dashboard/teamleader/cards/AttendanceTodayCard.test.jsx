/* @vitest-environment jsdom */

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import AttendanceTodayCard from './AttendanceTodayCard.jsx'

const teamAttendanceMock = vi.fn()

vi.mock('../../../../hooks/useTeamAttendance.js', () => ({
  default: () => teamAttendanceMock(),
}))

describe('Team Leader AttendanceTodayCard', () => {
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('renders normalized team attendance statistics', () => {
    teamAttendanceMock.mockReturnValue({
      summary: { totalMembers: 20, presentToday: 17, absentToday: 2, lateArrival: 1 },
      loading: false,
      error: null,
    })

    render(<AttendanceTodayCard />)

    expect(screen.getByText('● 85%')).toBeTruthy()
    expect(screen.getByText('20')).toBeTruthy()
    expect(screen.getByText('17')).toBeTruthy()
    expect(screen.getByText('2')).toBeTruthy()
    expect(screen.getByText('1')).toBeTruthy()
  })

  it('handles loading and authorization errors without showing dummy values', () => {
    teamAttendanceMock.mockReturnValue({
      summary: {},
      loading: false,
      error: { response: { status: 403 } },
    })

    render(<AttendanceTodayCard />)

    expect(screen.getAllByText('—')).toHaveLength(4)
    expect(screen.getByText('● —')).toBeTruthy()
    expect(screen.getByText('Unable to load team attendance.')).toBeTruthy()
    expect(screen.queryByText('95%')).toBeNull()
  })
})
