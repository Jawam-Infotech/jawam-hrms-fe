import { beforeEach, describe, expect, it, vi } from 'vitest'
import api from './axios.js'
import {
  approveCorrectionRequest,
  rejectCorrectionRequest,
  correctAttendance,
  correctAttendanceBulk,
  overrideAttendance,
  createCorrectionRequest,
} from './attendance.api.js'
import { ATTENDANCE_ENDPOINTS } from './endpoints.js'

vi.mock('./axios.js', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
}))

describe('attendance.api correction HTTP methods', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('uses HTTP PATCH for attendance/{id}/correct/, attendance/{id}/correct-bulk/, and attendance/correction-requests/{request_id}/approve/', async () => {
    expect(ATTENDANCE_ENDPOINTS.correct(88)).toBe('attendance/88/correct/')
    expect(ATTENDANCE_ENDPOINTS.correctionBulk(88)).toBe('attendance/88/correct-bulk/')
    expect(ATTENDANCE_ENDPOINTS.approveCorrectionRequest(12)).toBe(
      'attendance/correction-requests/12/approve/',
    )
    expect(ATTENDANCE_ENDPOINTS.rejectCorrectionRequest(12)).toBe(
      'attendance/correction-requests/12/reject/',
    )

    api.patch.mockResolvedValue({ data: { id: 12, status: 'APPROVED' } })

    await approveCorrectionRequest(12, { review_comment: 'Verified' })
    expect(api.patch).toHaveBeenCalledWith(
      'attendance/correction-requests/12/approve/',
      { review_comment: 'Verified' },
    )

    api.patch.mockResolvedValue({ data: { id: 12, status: 'REJECTED' } })
    await rejectCorrectionRequest(12, { review_comment: 'Invalid proof' })
    expect(api.patch).toHaveBeenCalledWith(
      'attendance/correction-requests/12/reject/',
      { review_comment: 'Invalid proof' },
    )

    api.patch.mockResolvedValue({ data: { id: 88 } })
    await correctAttendance(88, { check_out: '2026-12-01T18:00:00+05:30' })
    expect(api.patch).toHaveBeenCalledWith(
      'attendance/88/correct/',
      { check_out: '2026-12-01T18:00:00+05:30' },
    )

    await correctAttendanceBulk(88, { check_in: '2026-12-01T09:00:00+05:30' })
    expect(api.patch).toHaveBeenCalledWith(
      'attendance/88/correct-bulk/',
      { check_in: '2026-12-01T09:00:00+05:30' },
    )

    await overrideAttendance(88, { reason: 'Admin fix' })
    expect(api.patch).toHaveBeenCalledWith(
      ATTENDANCE_ENDPOINTS.override(88),
      { reason: 'Admin fix' },
    )

    expect(api.post).not.toHaveBeenCalled()
    expect(api.put).not.toHaveBeenCalled()
  })

  it('uses HTTP POST for createCorrectionRequest', async () => {
    const payload = { date: '2026-12-01', reason: 'Missed check-out' }
    api.post.mockResolvedValue({ data: { id: 55, status: 'PENDING' } })

    const res = await createCorrectionRequest(payload)
    expect(api.post).toHaveBeenCalledWith(
      ATTENDANCE_ENDPOINTS.correctionRequests,
      payload,
    )
    expect(res).toEqual({ id: 55, status: 'PENDING' })
  })
})
