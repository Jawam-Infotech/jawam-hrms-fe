import { beforeEach, describe, expect, it, vi } from 'vitest'
import api from './axios.js'
import { timesheetApi } from './timesheet.api.js'
import { TIMESHEET_ENDPOINTS } from './endpoints.js'

vi.mock('./axios.js', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}))

describe('timesheetApi service', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('getCurrentDate calls company-timezone endpoint', async () => {
    api.get.mockResolvedValue({ data: { date: '2026-11-26', timezone: 'Asia/Kolkata' } })
    const result = await timesheetApi.getCurrentDate()
    expect(api.get).toHaveBeenCalledWith(TIMESHEET_ENDPOINTS.currentDate)
    expect(result.date).toBe('2026-11-26')
  })

  it('getSessions fetches list of caller sessions', async () => {
    const mockSessions = [{ id: 1, duration_minutes: 120 }]
    api.get.mockResolvedValue({ data: mockSessions })
    const result = await timesheetApi.getSessions()
    expect(api.get).toHaveBeenCalledWith(TIMESHEET_ENDPOINTS.sessions)
    expect(result).toEqual(mockSessions)
  })

  it('createSession posts session payload to endpoint', async () => {
    const payload = {
      category: 'PROJECT',
      project_id: 10,
      task_id: 20,
      start_at: '2026-11-26T09:00:00+05:30',
      end_at: '2026-11-26T11:00:00+05:30',
      description: 'Implementing timesheet API',
    }
    api.post.mockResolvedValue({ data: { id: 99, ...payload } })
    const result = await timesheetApi.createSession(payload)
    expect(api.post).toHaveBeenCalledWith(TIMESHEET_ENDPOINTS.sessions, payload)
    expect(result.id).toBe(99)
  })

  it('getDayView passes date in query params', async () => {
    api.get.mockResolvedValue({
      data: {
        date: '2026-11-26',
        total_minutes: 240,
        budget: { budget_minutes: 480, difference_minutes: 240 },
        segments: [],
      },
    })
    const result = await timesheetApi.getDayView('2026-11-26')
    expect(api.get).toHaveBeenCalledWith(TIMESHEET_ENDPOINTS.day, {
      params: { date: '2026-11-26' },
    })
    expect(result.total_minutes).toBe(240)
  })

  it('submitDay posts date payload', async () => {
    api.post.mockResolvedValue({
      data: {
        id: 5,
        date: '2026-11-26',
        status: 'PENDING_TL_REVIEW',
      },
    })
    const result = await timesheetApi.submitDay('2026-11-26')
    expect(api.post).toHaveBeenCalledWith(TIMESHEET_ENDPOINTS.submissions, {
      date: '2026-11-26',
    })
    expect(result.status).toBe('PENDING_TL_REVIEW')
  })

  it('getApprovalQueue fetches pending items for TL', async () => {
    api.get.mockResolvedValue({ data: [{ id: 10, employee_name: 'Alice' }] })
    const result = await timesheetApi.getApprovalQueue()
    expect(api.get).toHaveBeenCalledWith(TIMESHEET_ENDPOINTS.approvalQueue)
    expect(result.length).toBe(1)
  })

  it('decideSubmission sends decision and optional reason', async () => {
    api.post.mockResolvedValue({ data: { id: 12, status: 'REJECTED' } })
    await timesheetApi.decideSubmission(12, { decision: 'REJECT', reason: 'Missing descriptions' })
    expect(api.post).toHaveBeenCalledWith(TIMESHEET_ENDPOINTS.submissionDecision(12), {
      action: 'REJECT',
      decision: 'REJECT',
      reason: 'Missing descriptions',
    })
  })

  it('getWeeklySummary queries week endpoint with date', async () => {
    api.get.mockResolvedValue({
      data: {
        start_date: '2026-11-23',
        end_date: '2026-11-29',
        target_minutes: 2400,
        total_minutes: 1800,
      },
    })
    const result = await timesheetApi.getWeeklySummary('2026-11-26')
    expect(api.get).toHaveBeenCalledWith(TIMESHEET_ENDPOINTS.week, {
      params: { date: '2026-11-26' },
    })
    expect(result.target_minutes).toBe(2400)
  })

  it('createCorrection posts correction request with mandatory reason', async () => {
    api.post.mockResolvedValue({ data: { id: 14, status: 'PENDING' } })
    const payload = {
      date: '2026-11-26',
      reason: 'Forgot to log client sync session',
      entries: [{ change_type: 'ADDED', start_at: '2026-11-26T14:00:00+05:30', end_at: '2026-11-26T15:00:00+05:30' }],
    }
    const result = await timesheetApi.createCorrection(payload)
    expect(api.post).toHaveBeenCalledWith(TIMESHEET_ENDPOINTS.corrections, payload)
    expect(result.id).toBe(14)
  })

  it('decideCorrection sends decision action and mandatory rejection reason', async () => {
    api.post.mockResolvedValue({ data: { id: 14, status: 'REJECTED' } })
    await timesheetApi.decideCorrection(14, { action: 'REJECT', reason: 'Entries overlap with attendance' })
    expect(api.post).toHaveBeenCalledWith(TIMESHEET_ENDPOINTS.correctionDecision(14), {
      action: 'REJECT',
      decision: 'REJECT',
      reason: 'Entries overlap with attendance',
    })
  })

  it('getDiscrepancies queries discrepancy-flags endpoint', async () => {
    api.get.mockResolvedValue({ data: [{ id: 52, affected_field: 'check_out' }] })
    const result = await timesheetApi.getDiscrepancies({ local_date: '2026-11-26' })
    expect(api.get).toHaveBeenCalledWith(TIMESHEET_ENDPOINTS.discrepancyFlags, {
      params: { local_date: '2026-11-26' },
    })
    expect(result.length).toBe(1)
  })
})
