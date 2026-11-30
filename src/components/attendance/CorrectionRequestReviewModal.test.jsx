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
})
