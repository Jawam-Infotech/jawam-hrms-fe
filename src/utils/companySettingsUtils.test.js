import { describe, expect, it } from 'vitest'
import {
  canEditCompanySettings,
  canEditTimezoneSchedule,
  canViewTimezoneSchedule,
  getIanaTimezoneOptions,
  getTodayDateInTimezone,
  isValidIanaTimezone,
  validateAndBuildCompanySettingsPayload,
  validateTimezoneScheduleInput,
} from './companySettingsUtils.js'

const BASE_SETTINGS = {
  effective_from: '2026-11-01T00:00:00+05:30',
  weekly_target_hours: 40,
  workload_threshold_directives: 5,
  project_request_sla_working_days: 3,
  correction_sla_working_days: 2,
  company_timezone: 'Asia/Kolkata',
}

describe('companySettingsUtils', () => {
  it('enforces exact role permissions for settings and timezone schedule', () => {
    expect(canEditCompanySettings('CEO')).toBe(true)
    expect(canEditCompanySettings('HR')).toBe(false)
    expect(canEditCompanySettings('TL')).toBe(false)
    expect(canEditCompanySettings('EMPLOYEE')).toBe(false)

    expect(canViewTimezoneSchedule('CEO')).toBe(true)
    expect(canViewTimezoneSchedule('HR')).toBe(true)
    expect(canViewTimezoneSchedule('TL')).toBe(false)
    expect(canViewTimezoneSchedule('TEAM_LEAD')).toBe(false)
    expect(canViewTimezoneSchedule('EMPLOYEE')).toBe(false)

    expect(canEditTimezoneSchedule('CEO')).toBe(true)
    expect(canEditTimezoneSchedule('HR')).toBe(false)
  })

  it('validates IANA timezone identifiers and generates deduplicated options', () => {
    expect(isValidIanaTimezone('Asia/Kolkata')).toBe(true)
    expect(isValidIanaTimezone('America/New_York')).toBe(true)
    expect(isValidIanaTimezone('UTC')).toBe(true)
    expect(isValidIanaTimezone('Invalid/Zone')).toBe(false)
    expect(isValidIanaTimezone('IST')).toBe(false)
    expect(isValidIanaTimezone('')).toBe(false)

    const options = getIanaTimezoneOptions(['Asia/Kolkata', 'America/New_York'])
    expect(options[0]).toBe('Asia/Kolkata')
    expect(new Set(options).size).toBe(options.length)
  })

  it('validates general company settings constraints and builds changed-only payload without company_timezone', () => {
    const fixedNow = new Date('2026-12-01T10:00:00Z')
    const validResult = validateAndBuildCompanySettingsPayload(
      {
        weekly_target_hours: '45',
        workload_threshold_directives: '0',
        project_request_sla_working_days: '3',
        correction_sla_working_days: '2',
        effective_from: '2027-01-15T09:00',
        company_timezone: 'America/New_York',
      },
      BASE_SETTINGS,
      fixedNow
    )

    expect(validResult.valid).toBe(true)
    expect(validResult.payload).toEqual({
      weekly_target_hours: 45,
      workload_threshold_directives: 0,
      effective_from: new Date('2027-01-15T09:00').toISOString(),
    })
    expect('company_timezone' in validResult.payload).toBe(false)
    expect('project_request_sla_working_days' in validResult.payload).toBe(false)

    const minInvalid = validateAndBuildCompanySettingsPayload(
      {
        weekly_target_hours: '0',
        workload_threshold_directives: '-1',
        project_request_sla_working_days: '0',
        correction_sla_working_days: '0',
        effective_from: '2026-11-30T10:00',
      },
      BASE_SETTINGS,
      fixedNow
    )
    expect(minInvalid.valid).toBe(false)
    expect(minInvalid.fieldErrors.weekly_target_hours).toBeTruthy()
    expect(minInvalid.fieldErrors.workload_threshold_directives).toBeTruthy()
    expect(minInvalid.fieldErrors.project_request_sla_working_days).toBeTruthy()
    expect(minInvalid.fieldErrors.correction_sla_working_days).toBeTruthy()
    expect(minInvalid.fieldErrors.effective_from).toBeTruthy()

    const noChanges = validateAndBuildCompanySettingsPayload(
      {
        weekly_target_hours: '40',
        workload_threshold_directives: '5',
        project_request_sla_working_days: '3',
        correction_sla_working_days: '2',
        effective_from: '2027-01-15T09:00',
      },
      BASE_SETTINGS,
      fixedNow
    )
    expect(noChanges.valid).toBe(false)
    expect(noChanges.formError).toContain('modify at least one setting')
  })

  it('validates timezone schedule date in company timezone and exact payload shape', () => {
    const fixedNow = new Date('2026-12-01T10:00:00Z')
    expect(getTodayDateInTimezone('Asia/Kolkata', fixedNow)).toBe('2026-12-01')

    const valid = validateTimezoneScheduleInput(
      { effectiveDate: '2027-01-01', timezone: 'America/New_York' },
      'Asia/Kolkata',
      fixedNow
    )
    expect(valid.valid).toBe(true)
    expect(valid.payload).toEqual({
      effective_date: '2027-01-01',
      timezone: 'America/New_York',
    })

    const sameDay = validateTimezoneScheduleInput(
      { effectiveDate: '2026-12-01', timezone: 'America/New_York' },
      'Asia/Kolkata',
      fixedNow
    )
    expect(sameDay.valid).toBe(false)
    expect(sameDay.fieldErrors.effective_date).toContain('strictly after')

    const invalidZone = validateTimezoneScheduleInput(
      { effectiveDate: '2027-01-01', timezone: 'Invalid/Zone' },
      'Asia/Kolkata',
      fixedNow
    )
    expect(invalidZone.valid).toBe(false)
    expect(invalidZone.payload).toBeNull()
    expect(invalidZone.fieldErrors.timezone).toBeTruthy()
  })

  it('determines current calendar date using active company timezone at UTC boundary and rejects missing/invalid active timezone or invalid calendar dates', () => {
    const boundaryInstant = new Date('2026-11-30T20:00:00Z')

    expect(getTodayDateInTimezone('Asia/Kolkata', boundaryInstant)).toBe('2026-12-01')
    expect(getTodayDateInTimezone('America/Los_Angeles', boundaryInstant)).toBe('2026-11-30')
    expect(getTodayDateInTimezone('Invalid/Zone', boundaryInstant)).toBeNull()
    expect(getTodayDateInTimezone('', boundaryInstant)).toBeNull()

    // 2026-12-01 is today in Asia/Kolkata (rejected) but tomorrow in America/Los_Angeles (accepted)
    const allowedInLA = validateTimezoneScheduleInput(
      { effectiveDate: '2026-12-01', timezone: 'UTC' },
      'America/Los_Angeles',
      boundaryInstant
    )
    expect(allowedInLA.valid).toBe(true)
    expect(allowedInLA.payload).toEqual({
      effective_date: '2026-12-01',
      timezone: 'UTC',
    })

    const rejectedAsTodayInKolkata = validateTimezoneScheduleInput(
      { effectiveDate: '2026-12-01', timezone: 'UTC' },
      'Asia/Kolkata',
      boundaryInstant
    )
    expect(rejectedAsTodayInKolkata.valid).toBe(false)
    expect(rejectedAsTodayInKolkata.payload).toBeNull()
    expect(rejectedAsTodayInKolkata.fieldErrors.effective_date).toBe('Effective date must be strictly after 2026-12-01.')

    const rejectedAsTodayInLA = validateTimezoneScheduleInput(
      { effectiveDate: '2026-11-30', timezone: 'UTC' },
      'America/Los_Angeles',
      boundaryInstant
    )
    expect(rejectedAsTodayInLA.valid).toBe(false)
    expect(rejectedAsTodayInLA.payload).toBeNull()
    expect(rejectedAsTodayInLA.fieldErrors.effective_date).toBe('Effective date must be strictly after 2026-11-30.')

    // Missing or invalid active company timezone must fail without falling back to Asia/Kolkata
    for (const badActiveTz of [undefined, null, '', 'Invalid/Zone', 'IST']) {
      const res = validateTimezoneScheduleInput(
        { effectiveDate: '2027-01-01', timezone: 'America/New_York' },
        badActiveTz,
        boundaryInstant
      )
      expect(res.valid).toBe(false)
      expect(res.payload).toBeNull()
      expect(res.formError).toContain('Current company timezone is unavailable or invalid')
    }

    // Invalid calendar date (February 30)
    const invalidCalendarDate = validateTimezoneScheduleInput(
      { effectiveDate: '2027-02-30', timezone: 'America/New_York' },
      'America/Los_Angeles',
      boundaryInstant
    )
    expect(invalidCalendarDate.valid).toBe(false)
    expect(invalidCalendarDate.payload).toBeNull()
    expect(invalidCalendarDate.fieldErrors.effective_date).toBe('Effective date must be a valid YYYY-MM-DD date.')
  })
})
