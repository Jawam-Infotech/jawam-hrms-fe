// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import MyCancellationRequests from './MyCancellationRequests.jsx'

vi.mock('../../layouts/DashboardLayout', () => ({
  default: ({ children }) => <div data-testid="dashboard-layout">{children}</div>,
}))

vi.mock('../../services/api/index.js', () => ({
  hrOpsApi: {
    getMyPendingCancellations: vi.fn(),
    withdrawCancellation: vi.fn(),
  },
}))

import { hrOpsApi } from '../../services/api/index.js'

afterEach(cleanup)

describe('MyCancellationRequests Page (Role-Independent E15 & E4)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    hrOpsApi.getMyPendingCancellations.mockReset()
    hrOpsApi.withdrawCancellation.mockReset()
  })

  it('displays E15 requests for any authenticated user, hides Withdraw when can_withdraw is false or id is missing, and never exposes HR/CEO directive controls', async () => {
    hrOpsApi.getMyPendingCancellations.mockResolvedValue([
      {
        id: 701,
        directive_id: 91,
        directive_title: 'Withdrawable Role-Changed Request',
        status: 'PENDING',
        reason: 'Role transitioned to TL',
        requested_at: '2026-12-01T10:15:00+05:30',
        can_withdraw: true,
      },
      {
        id: 702,
        directive_id: 92,
        directive_title: 'False Flag Request',
        status: 'PENDING',
        reason: 'Backend says false',
        requested_at: '2026-12-01T11:00:00+05:30',
        can_withdraw: false,
      },
      {
        id: null,
        directive_id: 93,
        directive_title: 'Missing ID Request',
        status: 'PENDING',
        reason: 'Missing request id',
        requested_at: '2026-12-01T12:00:00+05:30',
        can_withdraw: true,
      },
    ])

    render(<MyCancellationRequests />)

    const mineSection = await screen.findByTestId('my-pending-cancellations-section')
    await waitFor(() => {
      expect(hrOpsApi.getMyPendingCancellations).toHaveBeenCalledTimes(1)
      expect(within(mineSection).getByText('Withdrawable Role-Changed Request')).toBeDefined()
    })

    // Never exposes HR directive actions or CEO decision controls
    for (const forbiddenBtn of [
      'Accept',
      'Clarify',
      'Request Completion',
      'Cancel Request',
      'Approve Request',
      'Reject Request',
    ]) {
      expect(screen.queryByRole('button', { name: forbiddenBtn })).toBeNull()
    }

    const row701 = within(
      within(mineSection).getByText('Withdrawable Role-Changed Request').closest('.rounded-xl')
    )
    expect(row701.getByText('Cancellation pending')).toBeDefined()
    expect(row701.getByText(/Role transitioned to TL/)).toBeDefined()
    expect(row701.getByRole('button', { name: 'Withdraw' })).toBeDefined()

    const row702 = within(
      within(mineSection).getByText('False Flag Request').closest('.rounded-xl')
    )
    expect(row702.queryByRole('button', { name: 'Withdraw' })).toBeNull()

    const rowMissingId = within(
      within(mineSection).getByText('Missing ID Request').closest('.rounded-xl')
    )
    expect(rowMissingId.queryByRole('button', { name: 'Withdraw' })).toBeNull()
  })

  it('submits E4 with cancellation id and trimmed reason, guards duplicates, avoids optimistic removal, and refreshes E15', async () => {
    hrOpsApi.getMyPendingCancellations
      .mockResolvedValueOnce([
        {
          id: 801,
          directive_id: 55,
          directive_title: 'Moved Employee Pending Cancel',
          status: 'PENDING',
          reason: 'Requested before transfer',
          requested_at: '2026-12-01T09:30:00+05:30',
          can_withdraw: true,
        },
      ])
      .mockResolvedValueOnce([])

    let resolveWithdraw
    hrOpsApi.withdrawCancellation.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveWithdraw = resolve
        })
    )

    render(<MyCancellationRequests />)

    const withdrawBtn = await screen.findByRole('button', { name: 'Withdraw' })
    fireEvent.click(withdrawBtn)
    expect(screen.getByText('Withdraw cancellation request')).toBeDefined()

    const textarea = screen.getByLabelText(/Withdrawal Reason \*/i)
    const confirmBtn = screen.getByRole('button', { name: 'Confirm' })
    expect(confirmBtn.disabled).toBe(true)

    fireEvent.change(textarea, { target: { value: '   ' } })
    expect(confirmBtn.disabled).toBe(true)
    fireEvent.submit(textarea.closest('form'))
    await waitFor(() => {
      expect(screen.getByText('Please enter a withdrawal reason.')).toBeDefined()
    })
    expect(hrOpsApi.withdrawCancellation).not.toHaveBeenCalled()

    fireEvent.change(textarea, { target: { value: '  Resumed ownership coordination  ' } })
    expect(confirmBtn.disabled).toBe(false)
    fireEvent.click(confirmBtn)

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Submitting...' }).disabled).toBe(true)
    })
    fireEvent.click(screen.getByRole('button', { name: 'Submitting...' }))
    fireEvent.submit(textarea.closest('form'))
    expect(hrOpsApi.withdrawCancellation).toHaveBeenCalledTimes(1)
    expect(hrOpsApi.withdrawCancellation).toHaveBeenCalledWith(801, {
      reason: 'Resumed ownership coordination',
    })
    // Row stays visible before backend resolves
    expect(
      within(screen.getByTestId('my-pending-cancellations-section')).getByText(
        'Moved Employee Pending Cancel'
      )
    ).toBeDefined()

    resolveWithdraw({ id: 801, directive_id: 55, status: 'WITHDRAWN' })
    await waitFor(() => {
      expect(
        screen.getByText(/Cancellation request withdrawn for "Moved Employee Pending Cancel"/i)
      ).toBeDefined()
      expect(hrOpsApi.getMyPendingCancellations).toHaveBeenCalledTimes(2)
      expect(screen.getByText('No pending cancellation requests raised by you.')).toBeDefined()
    })
  })

  it('handles 400 (preserves modal & reason), network failure, 403, 404, 409, and E15 load error', async () => {
    hrOpsApi.getMyPendingCancellations.mockResolvedValue([
      {
        id: 901,
        directive_id: 66,
        directive_title: 'Error Path Role Request',
        status: 'PENDING',
        reason: 'Old cancel note',
        requested_at: '2026-12-01T14:00:00+05:30',
        can_withdraw: true,
      },
    ])

    render(<MyCancellationRequests />)

    const withdrawBtn = await screen.findByRole('button', { name: 'Withdraw' })
    fireEvent.click(withdrawBtn)
    fireEvent.change(screen.getByLabelText(/Withdrawal Reason \*/i), {
      target: { value: 'Preserved withdrawal draft' },
    })

    // 400 keeps modal open, preserves entered reason, does not reload
    hrOpsApi.withdrawCancellation.mockRejectedValueOnce({
      response: { status: 400, data: { code: 'reason_required', detail: 'Reason required.' } },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    await waitFor(() => {
      expect(screen.getByText(/rejection reason is mandatory/i)).toBeDefined()
    })
    expect(screen.getByText('Withdraw cancellation request')).toBeDefined()
    expect(screen.getByLabelText(/Withdrawal Reason \*/i).value).toBe('Preserved withdrawal draft')
    expect(hrOpsApi.getMyPendingCancellations).toHaveBeenCalledTimes(1)

    // Network error keeps modal open and preserves text
    hrOpsApi.withdrawCancellation.mockRejectedValueOnce(new Error('Network Offline'))
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    await waitFor(() => {
      expect(screen.getByText('Network Offline')).toBeDefined()
    })
    expect(screen.getByLabelText(/Withdrawal Reason \*/i).value).toBe('Preserved withdrawal draft')
    expect(hrOpsApi.getMyPendingCancellations).toHaveBeenCalledTimes(1)

    // 403 closes modal, surfaces permission error, refreshes E15
    hrOpsApi.withdrawCancellation.mockRejectedValueOnce({
      response: { status: 403, data: { code: 'not_owner', detail: 'Not original requester' } },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    await waitFor(() => {
      expect(
        screen.getByText('Only the original requester may withdraw this cancellation request.')
      ).toBeDefined()
      expect(screen.queryByText('Withdraw cancellation request')).toBeNull()
      expect(hrOpsApi.getMyPendingCancellations).toHaveBeenCalledTimes(2)
    })

    // 404 closes modal, surfaces error, refreshes E15
    fireEvent.click(await screen.findByRole('button', { name: 'Withdraw' }))
    fireEvent.change(screen.getByLabelText(/Withdrawal Reason \*/i), { target: { value: 'Retry text' } })
    hrOpsApi.withdrawCancellation.mockRejectedValueOnce({
      response: { status: 404, data: { code: 'not_found', detail: 'Not found' } },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    await waitFor(() => {
      expect(screen.getByText(/could not be found/i)).toBeDefined()
      expect(screen.queryByText('Withdraw cancellation request')).toBeNull()
      expect(hrOpsApi.getMyPendingCancellations).toHaveBeenCalledTimes(3)
    })

    // 409 closes modal, surfaces error, refreshes E15
    fireEvent.click(await screen.findByRole('button', { name: 'Withdraw' }))
    fireEvent.change(screen.getByLabelText(/Withdrawal Reason \*/i), { target: { value: 'Stale text' } })
    hrOpsApi.withdrawCancellation.mockRejectedValueOnce({
      response: { status: 409, data: { code: 'cancellation_not_pending', detail: 'Already withdrawn' } },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    await waitFor(() => {
      expect(screen.getByText('This request was already decided or withdrawn.')).toBeDefined()
      expect(screen.queryByText('Withdraw cancellation request')).toBeNull()
      expect(hrOpsApi.getMyPendingCancellations).toHaveBeenCalledTimes(4)
    })
  })

  it('surfaces E15 load error with Retry', async () => {
    hrOpsApi.getMyPendingCancellations.mockRejectedValueOnce(new Error('Failed loading E15'))

    render(<MyCancellationRequests />)

    expect(await screen.findByText('Failed loading E15')).toBeDefined()
    expect(screen.getByRole('button', { name: 'Retry' })).toBeDefined()
  })
})
