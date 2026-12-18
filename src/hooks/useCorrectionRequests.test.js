/* @vitest-environment jsdom */

import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../services/attendanceService.js', () => ({
  getCorrectionRequests: vi.fn(),
  getAllCorrectionRequests: vi.fn(),
  getMyCorrectionRequests: vi.fn(),
  getCorrectionRequestById: vi.fn(),
  getCorrectionStatusMap: vi.fn(),
  approveCorrectionRequest: vi.fn(),
  rejectCorrectionRequest: vi.fn(),
}))

import {
  getCorrectionRequests,
  getCorrectionRequestById,
  approveCorrectionRequest,
  rejectCorrectionRequest,
} from '../services/attendanceService.js'
import useCorrectionRequests from './useCorrectionRequests.js'

describe('useCorrectionRequests HTTP 409 handling', () => {
  const pendingRow = { id: 42, status: 'PENDING', reason: 'Forgot punch' }

  beforeEach(() => {
    vi.clearAllMocks()
    getCorrectionRequests.mockResolvedValue({ results: [pendingRow], next: null })
    getCorrectionRequestById.mockResolvedValue(pendingRow)
  })

  it('preserves local correction state, surfaces backend detail, and resets actionLoading on 409 discrepancy_records_unavailable', async () => {
    const conflictError = {
      message: 'Request failed with status code 409',
      response: {
        status: 409,
        data: {
          code: 'discrepancy_records_unavailable',
          detail: 'Discrepancy records could not be loaded for this date.',
        },
      },
    }
    approveCorrectionRequest.mockRejectedValueOnce(conflictError)
    rejectCorrectionRequest.mockRejectedValueOnce({
      message: 'Request failed with status code 409',
      response: {
        status: 409,
        data: {
          code: 'discrepancy_records_unavailable',
        },
      },
    })

    const { result } = renderHook(() => useCorrectionRequests())

    await act(async () => {
      await result.current.loadRequests()
      await result.current.loadRequestDetail(42)
    })

    expect(result.current.requests).toEqual([pendingRow])
    expect(result.current.selectedRequest).toEqual(pendingRow)

    // 1. Approve fails with HTTP 409 + detail
    await act(async () => {
      await expect(
        result.current.approveRequest(42, { reviewComment: 'Approved' }),
      ).rejects.toBe(conflictError)
    })

    expect(result.current.actionError).toBe(
      'Discrepancy records could not be loaded for this date.',
    )
    expect(result.current.actionLoading).toBe(false)
    expect(result.current.selectedRequest).toEqual(pendingRow)
    expect(result.current.requests).toEqual([pendingRow])

    // 2. Reject fails with HTTP 409 without detail -> safe fallback, state preserved
    await act(async () => {
      await expect(
        result.current.rejectRequest(42, { reviewComment: 'Reject reason' }),
      ).rejects.toBeDefined()
    })

    expect(result.current.actionError).toBe(
      'Attendance discrepancy records are currently unavailable. Please try again.',
    )
    expect(result.current.actionLoading).toBe(false)
    expect(result.current.selectedRequest).toEqual(pendingRow)
    expect(result.current.requests).toEqual([pendingRow])
  })
})
