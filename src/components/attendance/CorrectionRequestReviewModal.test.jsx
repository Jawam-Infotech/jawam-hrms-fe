/* @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import CorrectionRequestReviewModal from './CorrectionRequestReviewModal.jsx'

afterEach(cleanup)

const request = (id, checkIn, checkOut) => ({
  id,
  date: '2026-11-27',
  status: 'PENDING',
  proposed_check_in: checkIn,
  proposed_check_out: checkOut,
  reason: 'Missed attendance punch',
})

describe('CorrectionRequestReviewModal', () => {
  it('populates requested times when detail data arrives after the modal opens', async () => {
    const { rerender } = render(
      <CorrectionRequestReviewModal isOpen correctionRequest={null} />,
    )

    rerender(
      <CorrectionRequestReviewModal
        isOpen
        correctionRequest={request(
          1,
          '2026-11-27T10:00:00+05:30',
          '2026-11-27T19:00:00+05:30',
        )}
      />,
    )

    await waitFor(() => {
      expect(screen.getByDisplayValue('10:00')).toBeTruthy()
      expect(screen.getByDisplayValue('19:00')).toBeTruthy()
    })
  })

  it('allows HR to edit both requested times and submits the edited values', async () => {
    const onApprove = vi.fn().mockResolvedValue(undefined)
    render(
      <CorrectionRequestReviewModal
        isOpen
        correctionRequest={request(
          1,
          '2026-11-27T10:00:00+05:30',
          '2026-11-27T19:00:00+05:30',
        )}
        onApprove={onApprove}
      />,
    )

    const checkIn = await screen.findByDisplayValue('10:00')
    const checkOut = screen.getByDisplayValue('19:00')
    fireEvent.change(checkIn, { target: { value: '10:30' } })
    fireEvent.change(checkOut, { target: { value: '19:30' } })
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }))

    await waitFor(() => expect(onApprove).toHaveBeenCalledWith(1, expect.objectContaining({
      checkIn: '10:30',
      checkOut: '19:30',
    })))
  })

  it('replaces values when switching to another correction request', async () => {
    const { rerender } = render(
      <CorrectionRequestReviewModal
        isOpen
        correctionRequest={request(1, '2026-11-27T10:00:00+05:30', '2026-11-27T19:00:00+05:30')}
      />,
    )

    await screen.findByDisplayValue('10:00')
    rerender(
      <CorrectionRequestReviewModal
        isOpen
        correctionRequest={request(2, '2026-11-28T08:15:00+05:30', '2026-11-28T17:45:00+05:30')}
      />,
    )

    await waitFor(() => {
      expect(screen.getByDisplayValue('08:15')).toBeTruthy()
      expect(screen.getByDisplayValue('17:45')).toBeTruthy()
      expect(screen.queryByDisplayValue('10:00')).toBeNull()
    })
  })

  it('displays backend detail on HTTP 409 discrepancy_records_unavailable without closing, showing success, losing form edits, or leaving loading stuck', async () => {
    const conflictError = {
      message: 'Request failed with status code 409',
      response: {
        status: 409,
        data: {
          code: 'discrepancy_records_unavailable',
          detail: 'Timesheet discrepancy records are unavailable; retry shortly.',
        },
      },
    }
    const onApprove = vi.fn().mockRejectedValueOnce(conflictError)
    const onReject = vi.fn().mockRejectedValueOnce({
      message: 'Request failed with status code 409',
      response: {
        status: 409,
        data: {
          code: 'discrepancy_records_unavailable',
        },
      },
    })
    const onClose = vi.fn()
    const onSuccess = vi.fn()

    render(
      <CorrectionRequestReviewModal
        isOpen
        correctionRequest={{
          ...request(9, '2026-11-27T09:00:00+05:30', '2026-11-27T18:00:00+05:30'),
          break_items: [
            {
              id: 31,
              proposed_break_start: '2026-11-27T13:00:00+05:30',
              proposed_break_end: '2026-11-27T13:30:00+05:30',
            },
          ],
        }}
        onApprove={onApprove}
        onReject={onReject}
        onClose={onClose}
        onSuccess={onSuccess}
      />,
    )

    fireEvent.change(await screen.findByDisplayValue('09:00'), { target: { value: '09:15' } })
    fireEvent.change(screen.getByDisplayValue('18:00'), { target: { value: '18:30' } })
    fireEvent.change(screen.getByDisplayValue('13:30'), { target: { value: '13:45' } })
    fireEvent.change(screen.getByPlaceholderText('Add a comment...'), {
      target: { value: 'Verified shift adjustment' },
    })

    // 1. Approve fails with HTTP 409 + backend detail
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }))

    await waitFor(() => {
      expect(
        screen.getByText('Timesheet discrepancy records are unavailable; retry shortly.'),
      ).toBeTruthy()
    })
    expect(onSuccess).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByDisplayValue('09:15')).toBeTruthy()
    expect(screen.getByDisplayValue('18:30')).toBeTruthy()
    expect(screen.getByDisplayValue('13:45')).toBeTruthy()
    expect(screen.getByDisplayValue('Verified shift adjustment')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Approve' }).disabled).toBe(false)
    expect(screen.getByRole('button', { name: 'Reject' }).disabled).toBe(false)
    expect(screen.getByRole('button', { name: 'Cancel' }).disabled).toBe(false)

    // 2. Reject fails with HTTP 409 when detail is omitted -> displays safe fallback instead of Axios 409 text
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }))

    await waitFor(() => {
      expect(
        screen.getByText(
          'Attendance discrepancy records are currently unavailable. Please try again.',
        ),
      ).toBeTruthy()
    })
    expect(screen.queryByText(/Request failed with status code 409/i)).toBeNull()
    expect(onSuccess).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByDisplayValue('09:15')).toBeTruthy()
    expect(screen.getByDisplayValue('Verified shift adjustment')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Reject' }).disabled).toBe(false)
  })
})
