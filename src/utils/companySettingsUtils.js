const FALLBACK_IANA_TIMEZONES = [
  'Asia/Kolkata',
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Europe/Paris',
  'Asia/Dubai',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
]

export const DEFAULT_COMPANY_TIMEZONE = 'Asia/Kolkata'

export const COMPANY_SETTING_FIELD_SPECS = [
  {
    key: 'weekly_target_hours',
    label: 'Weekly Timesheet Target (hours)',
    min: 1,
    hint: 'Informational weekly hours target (minimum 1). Does not block timesheet entry or submission.',
  },
  {
    key: 'workload_threshold_directives',
    label: 'HR Directive Workload Threshold',
    min: 0,
    hint: 'Warning threshold for active HR directives (minimum 0). Never blocks assignment.',
  },
  {
    key: 'project_request_sla_working_days',
    label: 'TL Project-Request Review SLA (working days)',
    min: 1,
    hint: 'Configured review turnaround target in working days (minimum 1).',
  },
  {
    key: 'correction_sla_working_days',
    label: 'Timesheet Correction Review SLA (working days)',
    min: 1,
    hint: 'Configured correction review turnaround target in working days (minimum 1).',
  },
]

export function normalizeSettingsRole(role) {
  const normalized = String(role || '').trim().toUpperCase()
  return normalized === 'TEAM_LEAD' ? 'TL' : normalized
}

export function canEditCompanySettings(role) {
  return normalizeSettingsRole(role) === 'CEO'
}

export function canViewTimezoneSchedule(role) {
  const normalized = normalizeSettingsRole(role)
  return normalized === 'CEO' || normalized === 'HR'
}

export function canEditTimezoneSchedule(role) {
  return normalizeSettingsRole(role) === 'CEO'
}

/**
 * Validates an IANA timezone identifier (e.g., "Asia/Kolkata", "America/New_York").
 */
export function isValidIanaTimezone(timezone) {
  const trimmed = typeof timezone === 'string' ? timezone.trim() : ''
  if (!trimmed) return false
  if (trimmed !== 'UTC' && !trimmed.includes('/')) return false

  try {
    new Intl.DateTimeFormat('en-US', { timeZone: trimmed })
    return true
  } catch {
    return false
  }
}

/**
 * Returns deduplicated IANA timezone options, keeping Asia/Kolkata and common zones first.
 */
export function getIanaTimezoneOptions(extraZones = []) {
  let supported = []
  if (typeof Intl !== 'undefined' && typeof Intl.supportedValuesOf === 'function') {
    try {
      supported = Intl.supportedValuesOf('timeZone')
    } catch {
      supported = []
    }
  }

  const ordered = []
  const seen = new Set()
  const appendZone = (zone) => {
    const trimmed = typeof zone === 'string' ? zone.trim() : ''
    if (!trimmed || seen.has(trimmed)) return
    seen.add(trimmed)
    ordered.push(trimmed)
  }

  FALLBACK_IANA_TIMEZONES.forEach(appendZone)
  extraZones.forEach(appendZone)
  supported.forEach(appendZone)

  return ordered
}

/**
 * Returns today's YYYY-MM-DD calendar date in a valid IANA timezone.
 * Returns null if an invalid or empty timezone is supplied so callers do not silently fall back.
 */
export function getTodayDateInTimezone(timezone = DEFAULT_COMPANY_TIMEZONE, now = new Date()) {
  const trimmedZone = typeof timezone === 'string' ? timezone.trim() : ''
  if (!isValidIanaTimezone(trimmedZone)) {
    return null
  }
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: trimmedZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now)
    const year = parts.find((p) => p.type === 'year')?.value
    const month = parts.find((p) => p.type === 'month')?.value
    const day = parts.find((p) => p.type === 'day')?.value
    if (year && month && day) {
      return `${year}-${month}-${day}`
    }
  } catch {
    return null
  }
  return null
}

function isValidIsoDateString(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const dt = new Date(Date.UTC(year, month - 1, day))
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  )
}

function parseStrictNonNegativeInt(rawValue) {
  const str = String(rawValue ?? '').trim()
  if (!/^-?\d+$/.test(str)) return null
  return Number.parseInt(str, 10)
}

/**
 * Validates CEO general company settings inputs and builds the exact POST /company-settings/ payload.
 * Never includes company_timezone and only includes modified numeric settings plus future effective_from.
 */
export function validateAndBuildCompanySettingsPayload(formValues, currentSettings, now = new Date()) {
  const fieldErrors = {}
  const payload = {}
  let changedCount = 0

  COMPANY_SETTING_FIELD_SPECS.forEach(({ key, label, min }) => {
    const parsed = parseStrictNonNegativeInt(formValues?.[key])
    if (parsed === null || parsed < min) {
      fieldErrors[key] = `${label} must be an integer greater than or equal to ${min}.`
      return
    }
    if (parsed !== currentSettings?.[key]) {
      payload[key] = parsed
      changedCount += 1
    }
  })

  const rawEffectiveFrom = typeof formValues?.effective_from === 'string' ? formValues.effective_from.trim() : ''
  if (!rawEffectiveFrom) {
    fieldErrors.effective_from = 'Effective date and time is required.'
  } else {
    const parsedDate = new Date(rawEffectiveFrom)
    if (Number.isNaN(parsedDate.getTime()) || parsedDate.getTime() <= now.getTime()) {
      fieldErrors.effective_from = 'Effective timestamp must be strictly in the future.'
    } else {
      payload.effective_from = parsedDate.toISOString()
    }
  }

  let formError = ''
  if (Object.keys(fieldErrors).length === 0 && changedCount === 0) {
    formError = 'Please modify at least one setting before saving.'
  }

  return {
    valid: Object.keys(fieldErrors).length === 0 && !formError,
    fieldErrors,
    formError,
    payload,
  }
}

/**
 * Validates CEO timezone schedule form inputs and builds the exact POST /company-timezone/schedule/ payload.
 * Requires a valid, explicitly supplied activeCompanyTimezone (never silently falls back to Asia/Kolkata).
 */
export function validateTimezoneScheduleInput(
  { effectiveDate, timezone },
  activeCompanyTimezone,
  now = new Date()
) {
  const fieldErrors = {}
  const trimmedActiveTimezone =
    typeof activeCompanyTimezone === 'string' ? activeCompanyTimezone.trim() : ''

  if (!isValidIanaTimezone(trimmedActiveTimezone)) {
    return {
      valid: false,
      formError:
        'Current company timezone is unavailable or invalid. Load valid company settings before scheduling a timezone change.',
      fieldErrors,
      payload: null,
    }
  }

  const todayCompanyDate = getTodayDateInTimezone(trimmedActiveTimezone, now)
  if (!todayCompanyDate) {
    return {
      valid: false,
      formError:
        'Unable to determine the current calendar date for the active company timezone.',
      fieldErrors,
      payload: null,
    }
  }

  const trimmedDate = typeof effectiveDate === 'string' ? effectiveDate.trim() : ''
  const trimmedTimezone = typeof timezone === 'string' ? timezone.trim() : ''

  if (!trimmedDate) {
    fieldErrors.effective_date = 'Effective date is required.'
  } else if (!isValidIsoDateString(trimmedDate)) {
    fieldErrors.effective_date = 'Effective date must be a valid YYYY-MM-DD date.'
  } else if (trimmedDate <= todayCompanyDate) {
    fieldErrors.effective_date = `Effective date must be strictly after ${todayCompanyDate}.`
  }

  if (!trimmedTimezone) {
    fieldErrors.timezone = 'Please select an IANA timezone.'
  } else if (!isValidIanaTimezone(trimmedTimezone)) {
    fieldErrors.timezone = 'Please select a valid IANA timezone identifier (e.g., Asia/Kolkata).'
  }

  const valid = Object.keys(fieldErrors).length === 0

  return {
    valid,
    formError: '',
    fieldErrors,
    payload: valid
      ? {
          effective_date: trimmedDate,
          timezone: trimmedTimezone,
        }
      : null,
  }
}
