/* @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import NotificationDropdown from './NotificationDropdown.jsx'

afterEach(cleanup)

describe('NotificationDropdown (§14, D-34, R-2, R-3)', () => {
  const sampleNotifications = [
    {
      id: 1,
      title: 'Critical HR Blocker',
      message: 'Payroll run blocked',
      verb: 'HR_BLOCKER_REPORTED',
      is_read: false,
      created_at: '2026-12-01T10:00:00Z',
    },
    {
      id: 2,
      title: 'Timesheet Approved',
      message: 'Week approved by TL',
      verb: 'TIMESHEET_APPROVED',
      is_read: true,
      created_at: '2026-12-01T09:00:00Z',
    },
  ]

  it('renders urgent priority badge, supports Enter-key selection, and filters unread locally when standalone', () => {
    const onSelectNotification = vi.fn()
    render(
      <NotificationDropdown
        notifications={sampleNotifications}
        loading={false}
        error={null}
        unreadCount={1}
        onMarkAsRead={vi.fn()}
        onMarkAllAsRead={vi.fn()}
        isMarkingAllRead={false}
        onClose={vi.fn()}
        onDelete={vi.fn()}
        deletingNotificationId={null}
        onClearAll={vi.fn()}
        isClearingAll={false}
        onSelectNotification={onSelectNotification}
      />
    )

    expect(screen.getByText('URGENT')).toBeDefined()
    expect(screen.getByText('Timesheet Approved')).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: 'Unread only' }))
    expect(screen.queryByText('Timesheet Approved')).toBeNull()
    expect(screen.getByText('Critical HR Blocker')).toBeDefined()

    const urgentRow = screen.getByText('Critical HR Blocker').closest('[role="button"]')
    fireEvent.keyDown(urgentRow, { key: 'Enter' })
    expect(onSelectNotification).toHaveBeenCalledWith(sampleNotifications[0])
  })

  it('calls external onToggleUnreadOnly when provided', () => {
    const onToggleUnreadOnly = vi.fn()
    render(
      <NotificationDropdown
        notifications={sampleNotifications}
        loading={false}
        error={null}
        unreadCount={1}
        onMarkAsRead={vi.fn()}
        onMarkAllAsRead={vi.fn()}
        isMarkingAllRead={false}
        onClose={vi.fn()}
        onDelete={vi.fn()}
        deletingNotificationId={null}
        onClearAll={vi.fn()}
        isClearingAll={false}
        unreadOnly={false}
        onToggleUnreadOnly={onToggleUnreadOnly}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Unread only' }))
    expect(onToggleUnreadOnly).toHaveBeenCalledTimes(1)
  })
})
