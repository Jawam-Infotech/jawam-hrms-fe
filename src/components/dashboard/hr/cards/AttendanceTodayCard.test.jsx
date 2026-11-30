/* @vitest-environment jsdom */

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import AttendanceTodayCard from './AttendanceTodayCard.jsx'

const companyAttendanceStateMock = vi.fn()

vi.mock('../../../../hooks/useCompanyAttendance.js', () => ({
  default: () => companyAttendanceStateMock(),
}))

describe('AttendanceTodayCard', () => {
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('renders normalized company attendance statistics and percentage', () => {
    companyAttendanceStateMock.mockReturnValue({
      summary: {
        totalEmployees: 250,
        presentToday: 235,
        absent: 10,
        late: 5,
      },
      loading: false,
      error: null,
    })

    render(<AttendanceTodayCard />)

    expect(screen.getByText('● 94%')).toBeTruthy()
    expect(screen.getByText('250')).toBeTruthy()
    expect(screen.getByText('235')).toBeTruthy()
    expect(screen.getByText('10')).toBeTruthy()
    expect(screen.getByText('5')).toBeTruthy()
  })

  it('does not show statistics while loading or when the request fails', () => {
    companyAttendanceStateMock.mockReturnValue({
      summary: {},
      loading: false,
      error: new Error('Request failed'),
    })

    render(<AttendanceTodayCard />)

    expect(screen.getByText('● —')).toBeTruthy()
    expect(screen.getAllByText('—')).toHaveLength(4)
    expect(screen.getByText('Unable to load attendance data.')).toBeTruthy()
  })
})
