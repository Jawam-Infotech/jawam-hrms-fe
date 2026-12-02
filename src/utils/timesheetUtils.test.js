import { describe, expect, it } from 'vitest'
import {
  combineDateAndTime,
  calculateMinutesFromInstants,
  calculateMinutesFromTimeStrings,
  formatInstantRange,
  formatInstantTime,
  formatMinutes,
  getTimePartsInTimezone,
  getTimesheetErrorMessage,
  mapTimesheetApiError,
  DEFAULT_TIMEZONE_OFFSET,
} from './timesheetUtils.js'

describe('timesheetUtils', () => {
  it('combines date and time with offset', () => {
    expect(combineDateAndTime('2026-11-26', '09:30')).toBe(`2026-11-26T09:30:00${DEFAULT_TIMEZONE_OFFSET}`)
    expect(combineDateAndTime('2026-11-26', '14:45:00')).toBe(`2026-11-26T14:45:00${DEFAULT_TIMEZONE_OFFSET}`)
    expect(combineDateAndTime(null, '09:30')).toBeNull()
    expect(combineDateAndTime('2026-11-26', null)).toBeNull()
  })

  it('calculates duration in minutes between ISO instants', () => {
    const start = '2026-11-26T09:00:00+05:30'
    const end = '2026-11-26T11:30:00+05:30'
    expect(calculateMinutesFromInstants(start, end)).toBe(150)
    expect(calculateMinutesFromInstants(end, start)).toBe(0) // end before start
    expect(calculateMinutesFromInstants(null, end)).toBe(0)
  })

  it('calculates duration in minutes between HH:MM time strings on the same day', () => {
    expect(calculateMinutesFromTimeStrings('09:00', '11:30')).toBe(150)
    expect(calculateMinutesFromTimeStrings('14:15', '15:45')).toBe(90)
    expect(calculateMinutesFromTimeStrings('15:00', '14:00')).toBe(0) // invalid
    expect(calculateMinutesFromTimeStrings('', '14:00')).toBe(0)
  })

  it('formats minutes into human readable hours and minutes', () => {
    expect(formatMinutes(150)).toBe('2h 30m')
    expect(formatMinutes(60)).toBe('1h 0m')
    expect(formatMinutes(45)).toBe('0h 45m')
    expect(formatMinutes(0)).toBe('0h 0m')
    expect(formatMinutes(-10)).toBe('0h 0m')
  })

  it('maps timesheet API errors with detail and code', () => {
    const errWithCode = {
      response: {
        data: {
          detail: 'Cannot log overlapping time',
          code: 'overlap',
        },
      },
    }
    const res = mapTimesheetApiError(errWithCode)
    expect(res.message).toBe('Cannot log overlapping time')
    expect(res.code).toBe('overlap')
  })

  it('maps DRF field-level errors', () => {
    const drfError = {
      response: {
        data: {
          project_id: ['This field is required.'],
          task_id: ['This field is required.'],
        },
      },
    }
    const res = mapTimesheetApiError(drfError)
    expect(res.fieldErrors.project_id).toBe('This field is required.')
    expect(res.fieldErrors.task_id).toBe('This field is required.')
    expect(res.message).toContain('project_id')
  })

  it('extracts hour and minute in company timezone and maps new backend error codes (L-03, L-07)', () => {
    const parts = getTimePartsInTimezone('2026-12-01T04:00:00Z', 'Asia/Kolkata')
    expect(parts).toEqual({ hour: 9, minute: 30, hhmm: '09:30' })

    expect(
      getTimesheetErrorMessage({ response: { data: { code: 'reviewer_unavailable', detail: 'raw' } } })
    ).toContain('No reporting manager')
    expect(
      getTimesheetErrorMessage({ response: { data: { code: 'stale_reconciliation', detail: 'raw' } } })
    ).toContain('already been updated')
    expect(
      getTimesheetErrorMessage({ response: { data: { code: 'not_pending', detail: 'raw' } } })
    ).toContain('no longer in pending status')
  })

  it('parses timezone-aware ISO timestamps with six microsecond fractional digits (+05:30)', () => {
    const startIso = '2026-12-01T15:30:45.123456+05:30'
    const endIso = '2026-12-01T17:45:10.654321+05:30'

    expect(getTimePartsInTimezone(startIso, 'Asia/Kolkata')).toEqual({
      hour: 15,
      minute: 30,
      hhmm: '15:30',
    })
    expect(formatInstantTime(startIso, 'Asia/Kolkata')).toContain('3:30')
    expect(formatInstantRange(startIso, endIso, 'Asia/Kolkata')).toContain('5:45')
    expect(calculateMinutesFromInstants(startIso, endIso)).toBe(134)
  })
})
