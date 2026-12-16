import { beforeEach, describe, expect, it, vi } from 'vitest'
import api from './axios.js'
import { timesheetApi } from './timesheet.api.js'
import { COMPANY_SETTINGS_ENDPOINTS, TIMESHEET_ENDPOINTS } from './endpoints.js'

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

  it('getEmployeeDashboard returns company date and timesheet summary (M-04)', async () => {
    api.get.mockResolvedValue({ data: { date: '2026-11-26', total_minutes: 120 } })
    const result = await timesheetApi.getEmployeeDashboard()
    expect(api.get).toHaveBeenCalledWith(TIMESHEET_ENDPOINTS.employeeDashboard)
    expect(result.date).toBe('2026-11-26')
  })

  it('reconciliations list & decision use exact verified contract (H-05)', async () => {
    api.get.mockResolvedValue({ data: [{ id: 4, status: 'PENDING' }] })
    const list = await timesheetApi.getReconciliations({ local_date: '2026-11-10' })
    expect(api.get).toHaveBeenCalledWith(TIMESHEET_ENDPOINTS.reconciliations, {
      params: { local_date: '2026-11-10' },
    })
    expect(list.length).toBe(1)

    api.post.mockResolvedValue({ data: { id: 4, status: 'REJECTED' } })
    await timesheetApi.decideReconciliation(4, { action: 'REJECT', reason: 'Mismatch' })
    expect(api.post).toHaveBeenCalledWith(TIMESHEET_ENDPOINTS.reconciliationDecision(4), {
      action: 'REJECT',
      reason: 'Mismatch',
    })
  })

  it('designations & missing manager flags use exact verified routes & payloads (H-07)', async () => {
    api.get.mockResolvedValue({
      data: [
        {
          id: 3,
          subject_employee_id: 21,
          designee_id: 25,
          status: 'PROPOSED',
          created_at: '2026-12-01T15:30:45.123456+05:30',
          confirmed_at: null,
        },
      ],
    })
    const designationsList = await timesheetApi.getDesignations()
    expect(api.get).toHaveBeenCalledWith(TIMESHEET_ENDPOINTS.designations)
    expect(designationsList.length).toBe(1)

    api.post.mockResolvedValue({ data: { id: 3, status: 'PROPOSED' } })
    await timesheetApi.proposeDesignation({ subject_employee_id: 21, designee_id: 25 })
    expect(api.post).toHaveBeenCalledWith(TIMESHEET_ENDPOINTS.designations, {
      subject_employee_id: 21,
      designee_id: 25,
    })

    api.post.mockResolvedValue({ data: { id: 3, status: 'CONFIRMED' } })
    await timesheetApi.confirmDesignation(3)
    expect(api.post).toHaveBeenCalledWith(TIMESHEET_ENDPOINTS.designationConfirm(3))

    api.post.mockResolvedValue({ data: { id: 3, resolved_at: '2026-11-10T10:00:00Z' } })
    await timesheetApi.resolveMissingManagerFlag(3, {
      new_reporting_manager_id: 25,
      note: 'Assigning a new reporting manager',
    })
    expect(api.post).toHaveBeenCalledWith(TIMESHEET_ENDPOINTS.missingManagerResolve(3), {
      new_reporting_manager_id: 25,
      note: 'Assigning a new reporting manager',
    })

    await expect(
      timesheetApi.resolveMissingManagerFlag(3, {
        new_reporting_manager_id: 25,
        note: '   ',
      })
    ).rejects.toThrow('Resolution note is required.')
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

  it('decideSubmission sends exact APPROVE / REJECT contract payloads and enforces trimmed rejection reason', async () => {
    api.post.mockResolvedValueOnce({ data: { id: 12, status: 'APPROVED' } })
    await timesheetApi.decideSubmission(12, { action: 'APPROVE', reason: 'ignored' })
    expect(api.post).toHaveBeenCalledWith(TIMESHEET_ENDPOINTS.submissionDecision(12), {
      action: 'APPROVE',
    })

    api.post.mockResolvedValueOnce({ data: { id: 12, status: 'REJECTED' } })
    await timesheetApi.decideSubmission(12, { decision: 'REJECT', reason: '  Missing descriptions  ' })
    expect(api.post).toHaveBeenCalledWith(TIMESHEET_ENDPOINTS.submissionDecision(12), {
      action: 'REJECT',
      reason: 'Missing descriptions',
    })

    await expect(
      timesheetApi.decideSubmission(12, { action: 'REJECT', reason: '   ' })
    ).rejects.toThrow('Rejection reason is required.')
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

  it('decideCorrection sends exact APPROVE / REJECT contract payloads and enforces trimmed rejection reason', async () => {
    api.post.mockResolvedValueOnce({ data: { id: 14, status: 'APPROVED' } })
    await timesheetApi.decideCorrection(14, { action: 'APPROVE' })
    expect(api.post).toHaveBeenCalledWith(TIMESHEET_ENDPOINTS.correctionDecision(14), {
      action: 'APPROVE',
    })

    api.post.mockResolvedValueOnce({ data: { id: 14, status: 'REJECTED' } })
    await timesheetApi.decideCorrection(14, { action: 'REJECT', reason: '  Entries overlap with attendance  ' })
    expect(api.post).toHaveBeenCalledWith(TIMESHEET_ENDPOINTS.correctionDecision(14), {
      action: 'REJECT',
      reason: 'Entries overlap with attendance',
    })

    await expect(
      timesheetApi.decideCorrection(14, { action: 'REJECT', reason: '' })
    ).rejects.toThrow('Rejection reason is required.')
  })

  it('withdrawCorrection posts to withdraw endpoint (H-04)', async () => {
    api.post.mockResolvedValue({ data: { id: 14, status: 'WITHDRAWN' } })
    const result = await timesheetApi.withdrawCorrection(14)
    expect(api.post).toHaveBeenCalledWith(TIMESHEET_ENDPOINTS.correctionWithdraw(14))
    expect(result.status).toBe('WITHDRAWN')
  })

  it('getDiscrepancies queries discrepancy-flags endpoint', async () => {
    api.get.mockResolvedValue({ data: [{ id: 52, affected_field: 'check_out' }] })
    const result = await timesheetApi.getDiscrepancies({ local_date: '2026-11-26' })
    expect(api.get).toHaveBeenCalledWith(TIMESHEET_ENDPOINTS.discrepancyFlags, {
      params: { local_date: '2026-11-26' },
    })
    expect(result.length).toBe(1)
  })

  it('company settings and timezone schedule endpoints match contract §11', async () => {
    api.get.mockResolvedValueOnce({ data: { weekly_target_hours: 40, company_timezone: 'Asia/Kolkata' } })
    const settings = await timesheetApi.getCompanySettings()
    expect(api.get).toHaveBeenCalledWith(COMPANY_SETTINGS_ENDPOINTS.settings)
    expect(settings.weekly_target_hours).toBe(40)

    const updatePayload = { effective_from: '2027-01-01T00:00:00+05:30', weekly_target_hours: 45 }
    api.post.mockResolvedValueOnce({ data: { new: { weekly_target_hours: 45 } } })
    await timesheetApi.updateCompanySettings(updatePayload)
    expect(api.post).toHaveBeenCalledWith(COMPANY_SETTINGS_ENDPOINTS.settings, updatePayload)

    api.get.mockResolvedValueOnce({
      data: [
        {
          id: 1,
          effective_date: '2026-01-01',
          previous_timezone: 'Asia/Kolkata',
          new_timezone: 'Asia/Kolkata',
          changed_by_id: 1,
          created_at: '2026-01-01T00:00:00Z',
        },
      ],
    })
    const schedule = await timesheetApi.getTimezoneSchedule()
    expect(api.get).toHaveBeenCalledWith(COMPANY_SETTINGS_ENDPOINTS.timezoneSchedule)
    expect(schedule).toHaveLength(1)

    api.post.mockResolvedValueOnce({ data: { id: 2, new_timezone: 'America/New_York' } })
    await timesheetApi.updateTimezoneSchedule({
      effective_date: '2027-02-01',
      timezone: 'America/New_York',
    })
    expect(api.post).toHaveBeenCalledWith(COMPANY_SETTINGS_ENDPOINTS.timezoneSchedule, {
      effective_date: '2027-02-01',
      timezone: 'America/New_York',
    })
  })

  it('decideReconciliation sends clean APPROVE / REJECT payloads and enforces mandatory rejection reason (§8.6)', async () => {
    api.post.mockResolvedValueOnce({ data: { id: 14, status: 'APPROVED' } })
    await timesheetApi.decideReconciliation(14, { action: 'APPROVE', reason: '' })
    expect(api.post).toHaveBeenCalledWith(TIMESHEET_ENDPOINTS.reconciliationDecision(14), {
      action: 'APPROVE',
    })

    api.post.mockResolvedValueOnce({ data: { id: 14, status: 'REJECTED' } })
    await timesheetApi.decideReconciliation(14, { action: 'REJECT', reason: '  Needs timesheet correction instead  ' })
    expect(api.post).toHaveBeenCalledWith(TIMESHEET_ENDPOINTS.reconciliationDecision(14), {
      action: 'REJECT',
      reason: 'Needs timesheet correction instead',
    })

    await expect(
      timesheetApi.decideReconciliation(14, { action: 'REJECT', reason: '   ' })
    ).rejects.toThrow('Rejection reason is required.')
  })
})
