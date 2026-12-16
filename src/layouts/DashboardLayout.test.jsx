/* @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import DashboardLayout from './DashboardLayout.jsx'
import { UserContext } from '../context/UserContext.jsx'

const navigate = vi.fn()

vi.mock('react-router-dom', () => ({
  useNavigate: () => navigate,
  useLocation: () => ({ pathname: '/dashboard' }),
}))

const markAsReadMock = vi.fn()
const toggleUnreadOnlyMock = vi.fn()
let mockedNotifications = []

vi.mock('../hooks/useNotifications.js', () => ({
  default: () => ({
    notifications: mockedNotifications,
    unreadCount: 2,
    loading: false,
    error: null,
    isMarkingAllRead: false,
    markAsRead: markAsReadMock,
    markAllAsRead: vi.fn(),
    removeNotification: vi.fn(),
    deletingNotificationId: null,
    clearAll: vi.fn(),
    isClearingAll: false,
    unreadOnly: false,
    toggleUnreadOnly: toggleUnreadOnlyMock,
  }),
}))

function renderLayout(role) {
  return render(<UserContext.Provider value={{ user: { id: 1, name: 'Test User', role }, logout: vi.fn() }}><DashboardLayout><div>Content</div></DashboardLayout></UserContext.Provider>)
}

describe('DashboardLayout announcement topbar control', () => {
  beforeEach(() => {
    navigate.mockClear()
    markAsReadMock.mockClear()
    toggleUnreadOnlyMock.mockClear()
    mockedNotifications = []
  })
  afterEach(() => cleanup())

  it.each(['CEO', 'HR'])('%s sees the announcement icon and can navigate', (role) => {
    renderLayout(role)
    const button = screen.getByRole('button', { name: 'Announcements' })
    expect(button.getAttribute('title')).toBe('Announcements')
    fireEvent.click(button)
    expect(navigate).toHaveBeenCalledWith('/announcements')
    expect(screen.getByRole('button', { name: 'Notifications' })).toBeTruthy()
  })

  it.each(['TL', 'EMPLOYEE'])('%s does not see the announcement icon', (role) => {
    renderLayout(role)
    expect(screen.queryByRole('button', { name: 'Announcements' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Notifications' })).toBeTruthy()
  })

  it('preserves notification behavior and unread count', () => {
    renderLayout('HR')
    expect(screen.getByRole('button', { name: 'Notifications' })).toBeTruthy()
    expect(screen.getByText('2')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Notifications' }))
    expect(screen.getByText('Notifications')).toBeTruthy()
  })

  it('navigates and marks notification read on click inside dropdown', () => {
    mockedNotifications = [
      {
        id: 101,
        title: 'Urgent Blocker',
        message: 'Check HR Ops blocker',
        verb: 'HR_BLOCKER_REPORTED',
        related_object_type: 'hr_blocker',
        is_read: false,
        created_at: '2026-12-01T10:00:00Z',
      },
    ]
    renderLayout('CEO')
    fireEvent.click(screen.getByRole('button', { name: 'Notifications' }))
    expect(screen.getByText('URGENT')).toBeTruthy()
    fireEvent.click(screen.getByText('Urgent Blocker'))
    expect(markAsReadMock).toHaveBeenCalledWith(101)
    expect(navigate).toHaveBeenCalledWith('/dashboard/ceo')
    expect(screen.queryByText('Urgent Blocker')).toBeNull()
  })
})
