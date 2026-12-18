import { describe, expect, it, vi } from 'vitest'
import {
  addDaysToIsoDate,
  calculateMinutesFromInstants,
  calculateMinutesFromTimeStrings,
  computeTimelineCardsLayout,
  combineDateAndTime,
  doIntervalsOverlap,
  extractApiErrorInfo,
  fetchEligibleTasksForProject,
  formatCivilDateHeading,
  formatInstantRange,
  formatInstantTime,
  formatMinutes,
  getAllowedTimesheetCategories,
  getCivilDayHeaderDetails,
  getCompanyTodayDateString,
  getDateKeyInTimezone,
  getDefaultTimesheetCategory,
  getSessionMinutesOnDate,
  getTimePartsInTimezone,
  getTimesheetErrorMessage,
  getTimezoneOffsetForZone,
  getWeekDatesInCivilCalendar,
  getWeekDatesInTimezone,
  isActiveProjectMember,
  isTimesheetCategoryAllowedForRole,
  isValidIsoDate,
  mapTimesheetApiError,
  normalizeCategorySessionFields,
  resolveCompanyTimezoneForDate,
  resolveTimesheetSessionWindow,
  resolveZonedDateTime,
  shouldRefreshOnDirectiveError,
  TIMESHEET_ERROR_MESSAGES,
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

  it('maps HR Ops & invalid_field codes and determines directive refresh behaviour by status', () => {
    const conflictErr = {
      response: {
        status: 409,
        data: { detail: 'Already pending.', code: 'cancellation_pending' },
      },
    }
    const info409 = extractApiErrorInfo(conflictErr)
    expect(info409.status).toBe(409)
    expect(info409.code).toBe('cancellation_pending')
    expect(info409.message).toBe('A cancellation request is already pending.')
    expect(shouldRefreshOnDirectiveError(conflictErr)).toBe(true)

    expect(shouldRefreshOnDirectiveError({ response: { status: 403, data: { code: 'not_owner' } } })).toBe(true)
    expect(shouldRefreshOnDirectiveError({ response: { status: 404, data: { code: 'not_found' } } })).toBe(true)

    const validation400 = {
      response: {
        status: 400,
        data: {
          detail: 'Invalid field values.',
          code: 'invalid_payload',
          errors: { 'progress_entries[0].percentage': 'Must be integer 0..100' },
        },
      },
    }
    const info400 = extractApiErrorInfo(validation400)
    expect(info400.fieldErrors['progress_entries[0].percentage']).toBe('Must be integer 0..100')
    expect(shouldRefreshOnDirectiveError(validation400)).toBe(false)
    expect(
      getTimesheetErrorMessage({ response: { status: 403, data: { code: 'not_approver', detail: 'raw' } } })
    ).toContain('not authorized to approve or reject')
    expect(
      getTimesheetErrorMessage({ response: { status: 409, data: { code: 'stale_correction', detail: 'raw' } } })
    ).toContain('correction is stale')
    expect(
      getTimesheetErrorMessage({ response: { status: 400, data: { code: 'invalid_field', detail: 'bad' } } })
    ).toContain('valid text')
  })

  it('maps Phase 6 company settings and timezone schedule error codes and nested array field errors', () => {
    const invalidSettingsErr = {
      response: {
        status: 400,
        data: {
          detail: 'Validation failed.',
          code: 'invalid_settings',
          errors: {
            weekly_target_hours: ['Ensure this value is greater than or equal to 1.'],
          },
        },
      },
    }
    const info = extractApiErrorInfo(invalidSettingsErr)
    expect(info.status).toBe(400)
    expect(info.code).toBe('invalid_settings')
    expect(info.fieldErrors.weekly_target_hours).toBe('Ensure this value is greater than or equal to 1.')
    expect(shouldRefreshOnDirectiveError(invalidSettingsErr)).toBe(false)

    const invalidTzErr = extractApiErrorInfo({
      response: {
        status: 400,
        data: {
          detail: 'Timezone change validation failed.',
          code: 'invalid_timezone_change',
          errors: { effective_date: ['Date must be in the future.'] },
        },
      },
    })
    expect(invalidTzErr.code).toBe('invalid_timezone_change')
    expect(invalidTzErr.fieldErrors.effective_date).toBe('Date must be in the future.')

    expect(
      getTimesheetErrorMessage({ response: { status: 503, data: { code: 'company_settings_not_configured' } } })
    ).toContain('not been configured')
    expect(
      getTimesheetErrorMessage({ response: { status: 400, data: { code: 'use_timezone_schedule' } } })
    ).toContain('Timezone Schedule')
    expect(
      getTimesheetErrorMessage({ response: { status: 409, data: { code: 'segments_on_or_after_effective_date' } } })
    ).toContain('logged timesheet segments')
  })

  it('performs pure civil-date math and formatting independent of browser timezone (P0-D)', () => {
    expect(isValidIsoDate('2026-11-26')).toBe(true)
    expect(isValidIsoDate('2026-02-29')).toBe(false)
    expect(addDaysToIsoDate('2026-11-26', 1)).toBe('2026-11-27')
    expect(addDaysToIsoDate('2026-11-26', -1)).toBe('2026-11-25')
    expect(addDaysToIsoDate('2026-03-01', -1)).toBe('2026-02-28')
    expect(getWeekDatesInCivilCalendar('2026-11-26')).toEqual([
      '2026-11-23',
      '2026-11-24',
      '2026-11-25',
      '2026-11-26',
      '2026-11-27',
      '2026-11-28',
      '2026-11-29',
    ])
    expect(getCivilDayHeaderDetails('2026-11-26')).toEqual({ dayName: 'THU', dayNum: 26 })
    expect(formatCivilDateHeading('2026-11-26')).toContain('November 26, 2026')
    expect(getDateKeyInTimezone('2026-11-30T20:00:00Z', 'Asia/Kolkata')).toBe('2026-12-01')
    expect(getDateKeyInTimezone('2026-11-30T20:00:00Z', 'America/Los_Angeles')).toBe('2026-11-30')
  })

  it('handles IANA timezones, DST transitions (23h & 25h days), and B-9 schedule effective dates (P0-C)', () => {
    // Spring-forward DST in America/New_York: 2026-03-08 02:00 jumps to 03:00 (23h day)
    expect(getTimezoneOffsetForZone('America/New_York', '2026-03-08', '01:30:00')).toBe('-05:00')
    expect(getTimezoneOffsetForZone('America/New_York', '2026-03-08', '03:30:00')).toBe('-04:00')
    expect(combineDateAndTime('2026-03-08', '01:30', 'America/New_York')).toBe('2026-03-08T01:30:00-05:00')
    expect(combineDateAndTime('2026-03-08', '03:30', 'America/New_York')).toBe('2026-03-08T03:30:00-04:00')
    expect(resolveZonedDateTime('2026-03-08', '02:30', 'America/New_York')).toMatchObject({
      valid: false,
      reason: 'nonexistent_dst_time',
    })

    // Spring-forward elapsed session (01:30 EST -> 03:30 EDT is 60 elapsed minutes, not 120)
    const springWindow = resolveTimesheetSessionWindow({
      dateStr: '2026-03-08',
      startTime: '01:30',
      endTime: '03:30',
      companyTimezone: 'America/New_York',
    })
    expect(springWindow.valid).toBe(true)
    expect(springWindow.durationMinutes).toBe(60)

    // Full 25h fall-back day in America/New_York (2026-11-01 00:00 -> 2026-11-02 00:00 = 1500 min)
    const fallBackOvernight = resolveTimesheetSessionWindow({
      dateStr: '2026-11-01',
      startTime: '00:30',
      endTime: '00:00',
      companyTimezone: 'America/New_York',
    })
    expect(fallBackOvernight.valid).toBe(true)
    expect(fallBackOvernight.startAt).toBe('2026-11-01T00:30:00-04:00')
    expect(fallBackOvernight.endAt).toBe('2026-11-02T00:00:00-05:00')
    expect(fallBackOvernight.durationMinutes).toBe(1470)

    // B-9 timezone schedule resolution
    const schedule = [
      { id: 1, effective_date: '2026-01-01', previous_timezone: 'Asia/Kolkata', new_timezone: 'Asia/Kolkata' },
      { id: 2, effective_date: '2027-01-01', previous_timezone: 'Asia/Kolkata', new_timezone: 'America/New_York' },
    ]
    const resolver = (d) =>
      resolveCompanyTimezoneForDate(d, {
        companySettings: { company_timezone: 'Asia/Kolkata' },
        timezoneSchedule: schedule,
      })
    expect(resolver('2026-12-31')).toBe('Asia/Kolkata')
    expect(resolver('2027-01-01')).toBe('America/New_York')

    // Never silently fall back to browser timezone on invalid timezone
    expect(getTimePartsInTimezone('2026-12-01T04:00:00Z', 'Invalid/Zone')).toBeNull()
  })

  it('resolves overnight sessions, rejects equal start/end times, supports 00:00 boundaries, and checks overlaps (P0-A, P0-B)', () => {
    const resolveIST = () => 'Asia/Kolkata'

    // Equal start/end rejected
    const equalRes = resolveTimesheetSessionWindow({
      dateStr: '2026-11-26',
      startTime: '09:00',
      endTime: '09:00',
      resolveTimezoneForDate: resolveIST,
    })
    expect(equalRes.valid).toBe(false)
    expect(equalRes.error).toContain('ambiguous')

    // Cross-midnight 22:00 -> 02:00 splits 120m on Day 1 + 120m on Day 2
    const overnight = resolveTimesheetSessionWindow({
      dateStr: '2026-11-26',
      startTime: '22:00',
      endTime: '02:00',
      resolveTimezoneForDate: resolveIST,
    })
    expect(overnight.valid).toBe(true)
    expect(overnight.isOvernight).toBe(true)
    expect(overnight.startAt).toBe('2026-11-26T22:00:00+05:30')
    expect(overnight.endAt).toBe('2026-11-27T02:00:00+05:30')
    expect(overnight.durationMinutes).toBe(240)
    expect(overnight.day1Minutes).toBe(120)
    expect(overnight.day2Minutes).toBe(120)
    expect(overnight.segmentsByDate).toEqual({
      '2026-11-26': 120,
      '2026-11-27': 120,
    })

    // Ends exactly at midnight 00:00 (22:00 -> 00:00 next day, 120m on Day 1, 0m on Day 2)
    const endsAtMidnight = resolveTimesheetSessionWindow({
      dateStr: '2026-11-26',
      startTime: '22:00',
      endTime: '00:00',
      resolveTimezoneForDate: resolveIST,
    })
    expect(endsAtMidnight.valid).toBe(true)
    expect(endsAtMidnight.endAt).toBe('2026-11-27T00:00:00+05:30')
    expect(endsAtMidnight.durationMinutes).toBe(120)
    expect(endsAtMidnight.day1Minutes).toBe(120)
    expect(endsAtMidnight.day2Minutes).toBe(0)

    // Starts at 00:00 same day (00:00 -> 08:00, 480m on Day 1)
    const startsAtMidnight = resolveTimesheetSessionWindow({
      dateStr: '2026-11-26',
      startTime: '00:00',
      endTime: '08:00',
      resolveTimezoneForDate: resolveIST,
    })
    expect(startsAtMidnight.valid).toBe(true)
    expect(startsAtMidnight.isOvernight).toBe(false)
    expect(startsAtMidnight.startAt).toBe('2026-11-26T00:00:00+05:30')
    expect(startsAtMidnight.endAt).toBe('2026-11-26T08:00:00+05:30')
    expect(startsAtMidnight.durationMinutes).toBe(480)

    // Per-date attribution across midnight & overlap detection (adjacent vs overlapping)
    expect(getSessionMinutesOnDate(overnight.startAt, overnight.endAt, '2026-11-26', resolveIST)).toBe(120)
    expect(getSessionMinutesOnDate(overnight.startAt, overnight.endAt, '2026-11-27', resolveIST)).toBe(120)

    // Adjacent sessions (ending 00:00 and starting 00:00) do NOT overlap
    expect(
      doIntervalsOverlap(
        '2026-11-26T22:00:00+05:30',
        '2026-11-27T00:00:00+05:30',
        '2026-11-27T00:00:00+05:30',
        '2026-11-27T02:00:00+05:30'
      )
    ).toBe(false)

    // Cross-midnight overlap detected against next-day session
    expect(
      doIntervalsOverlap(
        overnight.startAt,
        overnight.endAt,
        '2026-11-27T01:00:00+05:30',
        '2026-11-27T03:00:00+05:30'
      )
    ).toBe(true)
  })

  it('positions timeline cards chronologically from timestamps without cascading or 8 AM minimum (P0-B)', () => {
    const cards = computeTimelineCardsLayout(
      [
        {
          id: 'late',
          start_at: '2026-11-26T22:00:00+05:30',
          end_at: '2026-11-27T00:00:00+05:30',
          duration_minutes: 120,
        },
        {
          id: 'early',
          start_at: '2026-11-26T05:30:00+05:30',
          end_at: '2026-11-26T07:00:00+05:30',
          duration_minutes: 90,
        },
        {
          id: 'short-900',
          start_at: '2026-11-26T09:00:00+05:30',
          end_at: '2026-11-26T09:15:00+05:30',
          duration_minutes: 15,
        },
        {
          id: 'adj-915',
          start_at: '2026-11-26T09:15:00+05:30',
          end_at: '2026-11-26T10:15:00+05:30',
          duration_minutes: 60,
        },
      ],
      80,
      'Asia/Kolkata',
      0
    )

    expect(cards.map((c) => c.sessionId)).toEqual(['early', 'short-900', 'adj-915', 'late'])
    expect(cards[0].renderedTop).toBe(5.5 * 80 + 4)
    expect(cards[1].renderedTop).toBe(9 * 80 + 4)
    expect(cards[2].renderedTop).toBe(9.25 * 80 + 4) // not displaced by short-900's 50px height
    expect(cards[3].renderedTop).toBe(22 * 80 + 4)
    expect(cards[3].endHour).toBe(24)
  })

  it('enforces explicit role categories, non-PROJECT null fields, and uniform project/task eligibility without privilege bypass', async () => {
    expect(getAllowedTimesheetCategories('EMPLOYEE')).toEqual(['PROJECT'])
    expect(getAllowedTimesheetCategories('TL')).toEqual(['PROJECT'])
    expect(getAllowedTimesheetCategories('HR')).toEqual(['HR_VIRTUAL', 'PROJECT'])
    expect(getAllowedTimesheetCategories('CEO')).toEqual(['EXECUTIVE_GOVERNANCE'])

    expect(getDefaultTimesheetCategory('HR')).toBe('HR_VIRTUAL')
    expect(getDefaultTimesheetCategory('CEO')).toBe('EXECUTIVE_GOVERNANCE')
    expect(getDefaultTimesheetCategory('TL')).toBe('PROJECT')

    expect(isTimesheetCategoryAllowedForRole('CEO', 'PROJECT')).toBe(false)
    expect(isTimesheetCategoryAllowedForRole('EMPLOYEE', 'HR_VIRTUAL')).toBe(false)
    expect(isTimesheetCategoryAllowedForRole('HR', 'EXECUTIVE_GOVERNANCE')).toBe(false)
    expect(isTimesheetCategoryAllowedForRole('HR', 'HR_VIRTUAL')).toBe(true)
    expect(isTimesheetCategoryAllowedForRole('HR', 'PROJECT')).toBe(true)

    expect(normalizeCategorySessionFields('HR_VIRTUAL', 99, 501)).toEqual({
      category: 'HR_VIRTUAL',
      project_id: null,
      task_id: null,
    })
    expect(normalizeCategorySessionFields('EXECUTIVE_GOVERNANCE', 99, 501)).toEqual({
      category: 'EXECUTIVE_GOVERNANCE',
      project_id: null,
      task_id: null,
    })
    expect(normalizeCategorySessionFields('PROJECT', '9', '41')).toEqual({
      category: 'PROJECT',
      project_id: 9,
      task_id: 41,
    })

    // Uniform active project membership (HR has no bypass)
    expect(
      isActiveProjectMember({ id: 1, members: [{ id: 301, is_active: true }] }, { id: 301, role: 'HR' })
    ).toBe(true)
    expect(
      isActiveProjectMember({ id: 1, members: [{ id: 301, is_active: false }] }, { id: 301, role: 'HR' })
    ).toBe(false)
    expect(
      isActiveProjectMember({ id: 1, members: [{ id: 101, is_active: true }] }, { id: 301, role: 'HR' })
    ).toBe(false)

    // HR task filtering still enforces assignee_id and eligible statuses; CEO gets []
    const projectsApiMock = {
      getTasks: vi.fn().mockImplementation((_pid, { status }) => {
        if (status === 'TODO') {
          return Promise.resolve({
            results: [
              { id: 1, status: 'TODO', assignee_id: 301 },
              { id: 2, status: 'TODO', assignee_id: 101 },
            ],
            next: null,
          })
        }
        if (status === 'IN_PROGRESS') {
          return Promise.resolve({
            results: [{ id: 3, status: 'COMPLETED', assignee_id: 301 }],
            next: null,
          })
        }
        return Promise.resolve({ results: [], next: null })
      }),
    }

    const hrTasks = await fetchEligibleTasksForProject(projectsApiMock, 1, {
      id: 301,
      name: 'HR Priya',
      role: 'HR',
    })
    expect(hrTasks.map((t) => t.id)).toEqual([1])

    const ceoTasks = await fetchEligibleTasksForProject(projectsApiMock, 1, {
      id: 401,
      name: 'CEO',
      role: 'CEO',
    })
    expect(ceoTasks).toEqual([])
  })

  it('F6: maps all newly added Timesheet API contract error codes and falls back safely for unmapped/unknown codes', () => {
    const newlyMappedCodes = [
      'missing_instant',
      'end_not_after_start',
      'future_date',
      'ceo_project_refused',
      'project_and_task_required',
      'project_not_found',
      'task_not_found',
      'task_not_in_project',
      'task_not_assigned',
      'hr_category_only',
      'hr_category_no_project',
      'ceo_only_category',
      'governance_no_project',
      'day_locked',
      'referenced_by_submission',
      'date_required',
      'snapshot_integrity',
      'unknown_action',
      'correction_raise_forbidden',
      'invalid_entry',
      'no_approved_submission',
      'naive_datetime',
      'entry_outside_date',
      'unknown_change_type',
      'added_has_original',
      'unknown_original',
      'duplicate_entry',
      'unknown_break_change',
      'break_reference_required',
      'duplicate_break_entry',
      'unknown_break',
      'break_outside_date',
      'invalid_status',
      'flag_closed',
      'listing_forbidden',
      'subject_not_ceo_report',
      'subject_not_tl',
      'designee_not_active_tl',
      'designee_is_subject',
      'not_proposed',
      'invalid_resolution',
      'not_active',
      'candidate_is_employee',
      'candidate_not_found',
      'candidate_inactive',
      'candidate_not_team_lead',
    ]

    for (const code of newlyMappedCodes) {
      expect(TIMESHEET_ERROR_MESSAGES[code]).toBeTypeOf('string')
      expect(TIMESHEET_ERROR_MESSAGES[code].length).toBeGreaterThan(0)
      const err = { response: { status: 400, data: { code, detail: 'Raw backend detail' } } }
      expect(getTimesheetErrorMessage(err, 'Fallback error')).toBe(TIMESHEET_ERROR_MESSAGES[code])
      expect(extractApiErrorInfo(err, 'Fallback error').message).toBe(TIMESHEET_ERROR_MESSAGES[code])
    }

    // Ambiguous/unmapped codes and unknown codes safely preserve backend detail or fallback message
    for (const unmappedCode of ['break_still_exists', 'break_not_deleted', 'reporting_manager_rejected', 'unrecognized_code']) {
      expect(TIMESHEET_ERROR_MESSAGES[unmappedCode]).toBeUndefined()
      expect(
        getTimesheetErrorMessage(
          { response: { status: 400, data: { code: unmappedCode, detail: 'Authoritative backend detail.' } } },
          'Safe fallback'
        )
      ).toBe('Authoritative backend detail.')
    }

    expect(getTimesheetErrorMessage({ response: { status: 500 } }, 'Safe fallback')).toBe('Safe fallback')
    expect(getTimesheetErrorMessage(null, 'Safe fallback')).toBe('Safe fallback')
  })

  it('F3: never silently falls back to Asia/Kolkata when timezone config is missing/unloaded, uses configured zone for today/date-keys/weeks, and preserves +05:30 timestamp serialization (§5.6)', () => {
    const utcBoundary = new Date('2026-12-01T03:00:00Z') // 2026-12-01 08:30 IST, but 2026-11-30 22:00 America/New_York
    const sampleIso = '2026-12-01T03:00:00Z'

    // 1. Settings missing / null / empty / undefined must fail closed without silent Asia/Kolkata fallback
    for (const missingTz of [null, '', undefined, 'Invalid/Zone']) {
      expect(getCompanyTodayDateString(missingTz, utcBoundary)).toBeNull()
      expect(getDateKeyInTimezone(sampleIso, missingTz)).toBeNull()
      expect(getWeekDatesInTimezone(utcBoundary, missingTz)).toEqual([])
      expect(getTimePartsInTimezone(sampleIso, missingTz)).toBeNull()
      expect(getTimezoneOffsetForZone(missingTz, '2026-12-01')).toBeNull()
    }
    for (const missingExplicitTz of [null, '', 'Invalid/Zone']) {
      expect(formatInstantTime(sampleIso, missingExplicitTz)).toBe('')
      expect(formatInstantRange(sampleIso, '2026-12-01T04:00:00Z', missingExplicitTz)).toBe('')
      expect(combineDateAndTime('2026-12-01', '09:30', missingExplicitTz)).toBeNull()
    }

    const cardsWithoutZone = computeTimelineCardsLayout(
      [{ id: 'seg-no-tz', start_at: sampleIso, end_at: '2026-12-01T04:00:00Z', duration_minutes: 60 }],
      80,
      null,
      0
    )
    expect(cardsWithoutZone[0].cardZone).toBeNull()
    expect(cardsWithoutZone[0].startHour).toBe(0)

    // 2. Configured company IANA timezone drives company-local today, date keys, and week boundaries
    expect(getCompanyTodayDateString('America/New_York', utcBoundary)).toBe('2026-11-30')
    expect(getCompanyTodayDateString('Asia/Kolkata', utcBoundary)).toBe('2026-12-01')
    expect(getDateKeyInTimezone(sampleIso, 'America/New_York')).toBe('2026-11-30')
    // 2026-11-30 is Monday -> week starts 2026-11-30 in America/New_York (whereas Dec 1 in IST spans same Mon..Sun)
    const sundayRollover = new Date('2026-12-06T20:00:00Z') // Mon 2026-12-07 01:30 IST, Sun 2026-12-06 15:00 NY
    expect(getWeekDatesInTimezone(sundayRollover, 'America/New_York')[0]).toBe('2026-11-30')
    expect(getWeekDatesInTimezone(sundayRollover, 'Asia/Kolkata')[0]).toBe('2026-12-07')
    expect(getTimePartsInTimezone(sampleIso, 'America/New_York')).toEqual({
      hour: 22,
      minute: 0,
      hhmm: '22:00',
    })

    // 3. Separate §5.6 API timestamp serialization convention (+05:30 / Asia/Kolkata) remains unchanged
    expect(DEFAULT_TIMEZONE_OFFSET).toBe('+05:30')
    expect(combineDateAndTime('2026-11-26', '09:30')).toBe('2026-11-26T09:30:00+05:30')
    expect(combineDateAndTime('2026-11-26', '09:30', '+05:30')).toBe('2026-11-26T09:30:00+05:30')
    // Existing HR Ops 1-arg formatter call (undefined 2nd arg) also preserved
    expect(formatInstantTime(sampleIso)).toContain('8:30')
  })
})
