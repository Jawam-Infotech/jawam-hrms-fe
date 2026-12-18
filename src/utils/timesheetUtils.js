/**
 * Timesheet Module Utility Functions
 * Follows frontend-api-contract.md and owner-decisions-v2.1.md
 */

export const COMPANY_TIMEZONE = 'Asia/Kolkata'
export const DEFAULT_TIMEZONE_OFFSET = '+05:30'

function formatOffsetFromMinutes(totalOffsetMinutes) {
  if (!Number.isFinite(totalOffsetMinutes)) return DEFAULT_TIMEZONE_OFFSET
  if (totalOffsetMinutes === 0) return '+00:00'
  const sign = totalOffsetMinutes >= 0 ? '+' : '-'
  const abs = Math.abs(Math.round(totalOffsetMinutes))
  const hours = String(Math.floor(abs / 60)).padStart(2, '0')
  const mins = String(abs % 60).padStart(2, '0')
  return `${sign}${hours}:${mins}`
}

/**
 * Validates whether a value is a real YYYY-MM-DD civil calendar date.
 */
export function isValidIsoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const dt = new Date(Date.UTC(year, month - 1, day))
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  )
}

/**
 * Adds deltaDays to a YYYY-MM-DD civil date using UTC calendar math (immune to browser TZ/DST).
 */
export function addDaysToIsoDate(dateStr, deltaDays) {
  if (!isValidIsoDate(dateStr) || !Number.isInteger(deltaDays)) return ''
  const [year, month, day] = dateStr.split('-').map(Number)
  const dt = new Date(Date.UTC(year, month - 1, day + deltaDays))
  const y = dt.getUTCFullYear()
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0')
  const d = String(dt.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/**
 * Returns the Monday..Sunday YYYY-MM-DD dates for the week containing centerDate.
 */
export function getWeekDatesInCivilCalendar(centerDate) {
  if (!isValidIsoDate(centerDate)) return []
  const [year, month, day] = centerDate.split('-').map(Number)
  const utcDate = new Date(Date.UTC(year, month - 1, day))
  const utcDay = utcDate.getUTCDay() // 0 Sun .. 6 Sat
  const mondayOffset = utcDay === 0 ? -6 : 1 - utcDay
  return Array.from({ length: 7 }, (_, i) => addDaysToIsoDate(centerDate, mondayOffset + i))
}

/**
 * Formats a YYYY-MM-DD civil date string safely without shifting across browser timezones.
 */
export function formatCivilDateHeading(dateStr, options = {
  weekday: 'long',
  month: 'long',
  day: 'numeric',
  year: 'numeric',
}) {
  if (!isValidIsoDate(dateStr)) return ''
  const [year, month, day] = dateStr.split('-').map(Number)
  const utcMidnight = new Date(Date.UTC(year, month - 1, day))
  return utcMidnight.toLocaleDateString('en-US', { ...options, timeZone: 'UTC' })
}

/**
 * Extracts short weekday + numeric day for a civil YYYY-MM-DD date string.
 */
export function getCivilDayHeaderDetails(dateStr) {
  if (!isValidIsoDate(dateStr)) {
    return { dayName: 'MON', dayNum: 1 }
  }
  const [year, month, day] = dateStr.split('-').map(Number)
  const utcMidnight = new Date(Date.UTC(year, month - 1, day))
  const dayName = utcMidnight
    .toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' })
    .toUpperCase()
  return { dayName, dayNum: day }
}

/**
 * Validates an IANA timezone identifier ('UTC' or 'Area/Location').
 */
export function isValidTimesheetTimezone(timeZone) {
  const trimmed = typeof timeZone === 'string' ? timeZone.trim() : ''
  if (!trimmed) return false
  if (trimmed !== 'UTC' && !trimmed.includes('/')) return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: trimmed })
    return true
  } catch {
    return false
  }
}

function getZonedDateTimeParts(epochMs, timeZone) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
  const parts = formatter.formatToParts(new Date(epochMs))
  const lookup = {}
  for (const p of parts) {
    if (p.type !== 'literal') lookup[p.type] = p.value
  }
  const year = Number(lookup.year)
  const month = Number(lookup.month)
  const day = Number(lookup.day)
  const rawHour = Number(lookup.hour)
  const hour = rawHour === 24 ? 0 : rawHour
  const minute = Number(lookup.minute)
  const second = Number(lookup.second)
  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    dateStr: `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    asUtcMs: Date.UTC(year, month - 1, day, hour, minute, second),
  }
}

/**
 * Resolves exact UTC instant and numeric offset for a local civil date & time in an IANA timezone,
 * accurately handling DST transitions and B-9 schedule boundaries.
 */
export function resolveZonedDateTime(dateStr, timeStr, timeZone) {
  if (!isValidIsoDate(dateStr)) {
    return { valid: false, reason: 'invalid_date', iso: null, offset: null, epochMs: NaN }
  }
  if (!isValidTimesheetTimezone(timeZone)) {
    return { valid: false, reason: 'invalid_timezone', iso: null, offset: null, epochMs: NaN }
  }
  if (typeof timeStr !== 'string' || !/^\d{2}:\d{2}(:\d{2})?$/.test(timeStr.trim())) {
    return { valid: false, reason: 'invalid_time', iso: null, offset: null, epochMs: NaN }
  }

  const cleanTime = timeStr.trim().length === 5 ? `${timeStr.trim()}:00` : timeStr.trim()
  const [year, month, day] = dateStr.split('-').map(Number)
  const [hour, minute, second] = cleanTime.split(':').map(Number)
  if (hour > 23 || minute > 59 || second > 59) {
    return { valid: false, reason: 'invalid_time', iso: null, offset: null, epochMs: NaN }
  }

  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, second)
  const firstParts = getZonedDateTimeParts(utcGuess, timeZone)
  const offset1Ms = firstParts.asUtcMs - utcGuess
  const utcCandidate1 = utcGuess - offset1Ms

  const secondParts = getZonedDateTimeParts(utcCandidate1, timeZone)
  const offset2Ms = secondParts.asUtcMs - utcCandidate1
  const finalUtcMs = utcGuess - offset2Ms
  const verifiedParts = getZonedDateTimeParts(finalUtcMs, timeZone)

  const matchesTargetWallTime =
    verifiedParts.dateStr === dateStr &&
    verifiedParts.hour === hour &&
    verifiedParts.minute === minute

  if (!matchesTargetWallTime) {
    return {
      valid: false,
      reason: 'nonexistent_dst_time',
      iso: null,
      offset: null,
      epochMs: NaN,
    }
  }

  const finalOffsetMs = verifiedParts.asUtcMs - finalUtcMs
  const offset = formatOffsetFromMinutes(Math.round(finalOffsetMs / 60000))
  return {
    valid: true,
    reason: null,
    iso: `${dateStr}T${cleanTime}${offset}`,
    offset,
    epochMs: finalUtcMs,
  }
}

/**
 * Resolves the effective IANA timezone for a specific YYYY-MM-DD date from B-9 timezone schedule
 * entries and company settings. Returns null when valid timezone configuration is unavailable.
 */
export function resolveCompanyTimezoneForDate(
  dateStr,
  { companySettings = null, timezoneSchedule = [], defaultTimezone = null } = {}
) {
  const validSchedule = Array.isArray(timezoneSchedule)
    ? timezoneSchedule
        .filter((row) => row && isValidIsoDate(row.effective_date))
        .sort((a, b) => {
          if (a.effective_date !== b.effective_date) {
            return a.effective_date < b.effective_date ? -1 : 1
          }
          return (Number(a.id) || 0) - (Number(b.id) || 0)
        })
    : []

  if (validSchedule.length > 0 && isValidIsoDate(dateStr)) {
    let matchedRow = null
    for (const row of validSchedule) {
      if (row.effective_date <= dateStr) {
        matchedRow = row
      }
    }
    if (matchedRow) {
      const candidate = matchedRow.new_timezone || matchedRow.timezone
      if (isValidTimesheetTimezone(candidate)) {
        return candidate.trim()
      }
    } else if (validSchedule[0]?.previous_timezone) {
      const earliestPrev = validSchedule[0].previous_timezone
      if (isValidTimesheetTimezone(earliestPrev)) {
        return earliestPrev.trim()
      }
    }
  }

  const settingsTz = companySettings?.company_timezone
  if (isValidTimesheetTimezone(settingsTz)) {
    return settingsTz.trim()
  }

  if (isValidTimesheetTimezone(defaultTimezone)) {
    return defaultTimezone.trim()
  }

  return null
}

/**
 * Returns the YYYY-MM-DD calendar date of an ISO instant in the target IANA timezone.
 * Never falls back to Asia/Kolkata when timeZone is missing or invalid.
 */
export function getDateKeyInTimezone(isoInstant, timeZone) {
  if (!isoInstant) return null
  const date = new Date(isoInstant)
  if (isNaN(date.getTime()) || !isValidTimesheetTimezone(timeZone)) return null
  try {
    return getZonedDateTimeParts(date.getTime(), timeZone.trim()).dateStr
  } catch {
    return null
  }
}

/**
 * Returns today's YYYY-MM-DD calendar date in the configured company IANA timezone.
 * Returns null when timezone configuration is missing or invalid.
 */
export function getCompanyTodayDateString(companyTimezone, now = new Date()) {
  if (!isValidTimesheetTimezone(companyTimezone)) return null
  const refDate = now instanceof Date ? now : new Date(now)
  if (isNaN(refDate.getTime())) return null
  return getDateKeyInTimezone(refDate.toISOString(), companyTimezone.trim())
}

/**
 * Returns Monday..Sunday YYYY-MM-DD week boundaries in the configured company IANA timezone
 * from either a civil YYYY-MM-DD date or an ISO instant/Date. Returns [] if unavailable.
 */
export function getWeekDatesInTimezone(dateOrInstant, companyTimezone) {
  if (isValidIsoDate(dateOrInstant)) {
    return getWeekDatesInCivilCalendar(dateOrInstant)
  }
  const iso = dateOrInstant instanceof Date ? dateOrInstant.toISOString() : dateOrInstant
  const dateKey = getDateKeyInTimezone(iso, companyTimezone)
  return dateKey ? getWeekDatesInCivilCalendar(dateKey) : []
}

/**
 * Resolves the numeric UTC offset string (e.g. '+05:30') for an IANA timezone at a date/time.
 * Returns null when timeZone is missing or invalid.
 */
export function getTimezoneOffsetForZone(timeZone, dateStr = null, timeStr = '12:00:00') {
  if (!isValidTimesheetTimezone(timeZone)) return null
  const zone = timeZone.trim()
  if (dateStr && isValidIsoDate(dateStr)) {
    const resolved = resolveZonedDateTime(dateStr, timeStr, zone)
    if (resolved.valid && resolved.offset) return resolved.offset
  }
  try {
    const nowParts = getZonedDateTimeParts(Date.now(), zone)
    return formatOffsetFromMinutes(Math.round((nowParts.asUtcMs - Math.floor(Date.now() / 1000) * 1000) / 60000))
  } catch {
    return null
  }
}

/**
 * Extracts { hour, minute, hhmm } from an ISO instant in the target company timezone.
 * Never falls back to the browser's local timezone or Asia/Kolkata when timeZone is missing/invalid.
 */
export function getTimePartsInTimezone(isoInstant, timeZone) {
  if (!isoInstant) return null
  const date = new Date(isoInstant)
  if (isNaN(date.getTime()) || !isValidTimesheetTimezone(timeZone)) return null

  const zone = timeZone.trim()

  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: zone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(date)
    const rawHour = Number(parts.find((p) => p.type === 'hour')?.value)
    const minute = Number(parts.find((p) => p.type === 'minute')?.value)
    if (!Number.isNaN(rawHour) && !Number.isNaN(minute)) {
      const hour = rawHour === 24 ? 0 : rawHour
      const pad = (n) => String(n).padStart(2, '0')
      return { hour, minute, hhmm: `${pad(hour)}:${pad(minute)}` }
    }
  } catch {
    return null
  }
  return null
}

/**
 * Formats a single ISO instant into '9:30 AM' in the target timezone.
 * Defaults to COMPANY_TIMEZONE only when timeZone is omitted (undefined);
 * explicit null/empty/invalid timezone values return '' without silent fallback.
 */
export function formatInstantTime(isoInstant, timeZone = COMPANY_TIMEZONE) {
  if (!isoInstant || !isValidTimesheetTimezone(timeZone)) return ''
  try {
    const d = new Date(isoInstant)
    if (isNaN(d.getTime())) return ''
    return d.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      timeZone: timeZone.trim(),
    })
  } catch {
    return ''
  }
}

/**
 * Formats a start..end instant range in the target company timezone.
 */
export function formatInstantRange(startInstant, endInstant, timeZone = COMPANY_TIMEZONE) {
  const startText = formatInstantTime(startInstant, timeZone)
  const endText = formatInstantTime(endInstant, timeZone)
  if (!startText || !endText) return ''
  return `${startText} - ${endText}`
}

/**
 * Creates an offset-aware ISO 8601 timestamp with explicit timezone offset.
 * Accepts either an explicit offset ('+05:30') or an IANA timezone ('Asia/Kolkata').
 * Preserves the §5.6 '+05:30' serialization default when offsetOrZone is omitted (undefined);
 * explicit null/empty/invalid values return null without silent fallback.
 */
export function combineDateAndTime(dateStr, timeStr, offsetOrZone = COMPANY_TIMEZONE) {
  if (!dateStr || !timeStr) return null
  const cleanTime = timeStr.length === 5 ? `${timeStr}:00` : timeStr
  if (typeof offsetOrZone === 'string' && /^[+-]\d{2}:\d{2}$/.test(offsetOrZone)) {
    return `${dateStr}T${cleanTime}${offsetOrZone}`
  }
  const resolved = resolveZonedDateTime(dateStr, cleanTime, offsetOrZone)
  return resolved.valid ? resolved.iso : null
}

/**
 * Resolves a session start/end wall-clock range (including cross-midnight and 00:00 boundaries)
 * into offset-aware instants, true elapsed duration, and midnight-split minutes per company date.
 * Rejects equal start and end times as ambiguous.
 */
export function resolveTimesheetSessionWindow({
  dateStr,
  startTime,
  endTime,
  companyTimezone = null,
  resolveTimezoneForDate = null,
} = {}) {
  if (!isValidIsoDate(dateStr)) {
    return { valid: false, error: 'Please select a valid calendar date.', durationMinutes: 0 }
  }
  if (!startTime || !endTime) {
    return { valid: false, error: 'Both Start Time and End Time are required.', durationMinutes: 0 }
  }
  if (!/^\d{2}:\d{2}$/.test(startTime) || !/^\d{2}:\d{2}$/.test(endTime)) {
    return { valid: false, error: 'Start Time and End Time must use HH:MM format.', durationMinutes: 0 }
  }
  if (endTime === startTime) {
    return {
      valid: false,
      error: 'End time must be different from start time (equal start and end times are ambiguous).',
      durationMinutes: 0,
    }
  }

  const isOvernight = endTime < startTime
  const nextDate = addDaysToIsoDate(dateStr, 1)
  const endDate = isOvernight ? nextDate : dateStr

  const startZone =
    typeof resolveTimezoneForDate === 'function' ? resolveTimezoneForDate(dateStr) : companyTimezone
  const endZone =
    typeof resolveTimezoneForDate === 'function' ? resolveTimezoneForDate(endDate) : companyTimezone

  if (!isValidTimesheetTimezone(startZone) || !isValidTimesheetTimezone(endZone)) {
    return {
      valid: false,
      error: 'Company timezone configuration is unavailable or invalid. Please refresh settings.',
      durationMinutes: 0,
    }
  }

  const startResolved = resolveZonedDateTime(dateStr, startTime, startZone)
  if (!startResolved.valid) {
    return {
      valid: false,
      error: `Start time ${startTime} on ${dateStr} is invalid for timezone ${startZone}.`,
      durationMinutes: 0,
    }
  }

  const endResolved = resolveZonedDateTime(endDate, endTime, endZone)
  if (!endResolved.valid) {
    return {
      valid: false,
      error: `End time ${endTime} on ${endDate} is invalid for timezone ${endZone}.`,
      durationMinutes: 0,
    }
  }

  if (endResolved.epochMs <= startResolved.epochMs) {
    return {
      valid: false,
      error: 'End timestamp must be strictly after start timestamp.',
      durationMinutes: 0,
    }
  }

  const durationMinutes = Math.round((endResolved.epochMs - startResolved.epochMs) / 60000)

  let day1Minutes = durationMinutes
  let day2Minutes = 0
  if (isOvernight) {
    const midnightZone =
      typeof resolveTimezoneForDate === 'function' ? resolveTimezoneForDate(nextDate) : endZone
    const midnightResolved = resolveZonedDateTime(nextDate, '00:00:00', midnightZone)
    if (midnightResolved.valid) {
      day1Minutes = Math.max(
        0,
        Math.round((Math.min(endResolved.epochMs, midnightResolved.epochMs) - startResolved.epochMs) / 60000)
      )
      day2Minutes = Math.max(0, durationMinutes - day1Minutes)
    }
  }

  const segmentsByDate = { [dateStr]: day1Minutes }
  if (isOvernight && day2Minutes > 0) {
    segmentsByDate[endDate] = day2Minutes
  }

  return {
    valid: true,
    error: null,
    isOvernight,
    startDate: dateStr,
    endDate,
    startZone,
    endZone,
    startAt: startResolved.iso,
    endAt: endResolved.iso,
    startEpochMs: startResolved.epochMs,
    endEpochMs: endResolved.epochMs,
    durationMinutes,
    day1Minutes,
    day2Minutes,
    segmentsByDate,
  }
}

/**
 * Checks whether two ISO timestamp intervals strictly overlap (adjacent end === start returns false).
 */
export function doIntervalsOverlap(aStartIso, aEndIso, bStartIso, bEndIso) {
  const aStart = new Date(aStartIso).getTime()
  const aEnd = new Date(aEndIso).getTime()
  const bStart = new Date(bStartIso).getTime()
  const bEnd = new Date(bEndIso).getTime()
  if ([aStart, aEnd, bStart, bEnd].some(Number.isNaN)) return false
  if (aEnd <= aStart || bEnd <= bStart) return false
  return aStart < bEnd && bStart < aEnd
}

/**
 * Calculates minutes of overlap between an ISO session interval and a specific company-local YYYY-MM-DD date.
 */
export function getSessionMinutesOnDate(startIso, endIso, targetDate, resolveTimezoneForDate) {
  if (!isValidIsoDate(targetDate)) return 0
  const startMs = new Date(startIso).getTime()
  const endMs = new Date(endIso).getTime()
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) return 0

  const nextDate = addDaysToIsoDate(targetDate, 1)
  const tzStart = resolveTimezoneForDate(targetDate)
  const tzEnd = resolveTimezoneForDate(nextDate) || tzStart
  if (!isValidTimesheetTimezone(tzStart) || !isValidTimesheetTimezone(tzEnd)) return 0

  const dayStart = resolveZonedDateTime(targetDate, '00:00:00', tzStart)
  const dayEnd = resolveZonedDateTime(nextDate, '00:00:00', tzEnd)
  if (!dayStart.valid || !dayEnd.valid) return 0

  const overlapStart = Math.max(startMs, dayStart.epochMs)
  const overlapEnd = Math.min(endMs, dayEnd.epochMs)
  if (overlapEnd <= overlapStart) return 0
  return Math.round((overlapEnd - overlapStart) / 60000)
}

/**
 * Calculates duration in integer minutes between two ISO 8601 timestamps.
 */
export function calculateMinutesFromInstants(startAt, endAt) {
  if (!startAt || !endAt) return 0
  const start = new Date(startAt).getTime()
  const end = new Date(endAt).getTime()
  if (isNaN(start) || isNaN(end) || end <= start) return 0
  return Math.round((end - start) / (1000 * 60))
}

/**
 * Calculates duration in minutes from time strings on the same day (e.g. '09:30', '11:45').
 */
export function calculateMinutesFromTimeStrings(startTime, endTime) {
  if (!startTime || !endTime) return 0
  const [startH, startM] = startTime.split(':').map(Number)
  const [endH, endM] = endTime.split(':').map(Number)
  const totalStart = startH * 60 + startM
  const totalEnd = endH * 60 + endM
  if (totalEnd <= totalStart) return 0
  return totalEnd - totalStart
}

/**
 * Formats total minutes into a human-readable string: e.g. 150 => '2h 30m' or 60 => '1h 0m'
 */
export function formatMinutes(minutes) {
  if (typeof minutes !== 'number' || isNaN(minutes) || minutes < 0) return '0h 0m'
  const hours = Math.floor(minutes / 60)
  const mins = minutes % 60
  return `${hours}h ${mins}m`
}

/**
 * Maps Timesheet API errors into structured error objects.
 * Handles both business error envelopes (detail & code) and DRF field-level errors.
 */
export function mapTimesheetApiError(error, defaultMessage = 'An error occurred while processing timesheet.') {
  if (!error) return { message: defaultMessage, code: null, fieldErrors: {} }

  const data = error.response?.data
  if (!data) {
    return {
      message: error.message || defaultMessage,
      code: null,
      fieldErrors: {},
    }
  }

  // Handle { detail: "...", code: "..." }
  if (typeof data.detail === 'string') {
    const normalizedErrors = {}
    if (data.errors && typeof data.errors === 'object' && !Array.isArray(data.errors)) {
      Object.entries(data.errors).forEach(([key, val]) => {
        normalizedErrors[key] = Array.isArray(val) ? val.join(' ') : String(val)
      })
    }
    return {
      message: data.detail,
      code: data.code || null,
      fieldErrors: normalizedErrors,
    }
  }

  // Handle DRF field errors { project_id: ["This field is required."], ... }
  const fieldErrors = {}
  let firstMsg = defaultMessage
  if (typeof data === 'object') {
    Object.keys(data).forEach((key, idx) => {
      const val = data[key]
      const msg = Array.isArray(val) ? val.join(' ') : String(val)
      fieldErrors[key] = msg
      if (idx === 0) firstMsg = `${key}: ${msg}`
    })
  }

  return {
    message: firstMsg,
    code: data.code || null,
    fieldErrors,
  }
}

export const TIMESHEET_ERROR_MESSAGES = {
  overlap: 'Overlapping work sessions for the same employee are prohibited.',
  daily_cap: 'Combined Timesheet duration on one calendar day cannot exceed 24 hours.',
  missing_instant: 'Both start and end timestamps are required.',
  end_not_after_start: 'End time must be strictly after start time.',
  future_date: 'Cannot log time in advance (future dates are prohibited).',
  ceo_project_refused: 'The CEO cannot log PROJECT timesheet sessions.',
  project_and_task_required: 'PROJECT entries require both a selected project and an assigned task.',
  project_not_found: 'The selected project could not be found.',
  task_not_found: 'The selected task could not be found.',
  not_an_active_member: 'Active Project membership is required to log time against a Project.',
  task_not_in_project: 'The selected task does not belong to the selected project.',
  task_not_assigned: 'You can only log time against tasks assigned to you.',
  task_not_eligible: 'Only tasks in TODO, IN_PROGRESS, or BLOCKED status can be logged.',
  hr_category_only: 'The Human Resources category is restricted to HR users.',
  hr_category_no_project: 'Human Resources sessions cannot be linked to a project or task.',
  ceo_only_category: 'Executive Governance sessions are restricted to the CEO.',
  governance_no_project: 'Executive Governance sessions cannot be linked to a project or task.',
  day_locked: 'This timesheet day is already submitted or approved and cannot be modified.',
  referenced_by_submission: 'This work session is referenced by a submission history and cannot be deleted.',
  date_required: 'A calendar date parameter is required.',
  snapshot_integrity: 'Unable to load frozen submission segment details due to a server snapshot integrity error.',
  submitted: 'This day is locked for review or approved.',
  approved: 'This day is already approved and locked.',
  submission_forbidden: 'HR and CEO roles cannot submit timesheets (G-10).',
  empty_day: 'Cannot submit an empty day (TS-D-49).',
  already_submitted: 'This day is already submitted for review.',
  already_approved: 'This day is already approved and locked.',
  reason_required: 'A specific rejection reason is mandatory (TS-D-49).',
  self_approval: 'Self-approval is strictly prohibited (TS-D-52).',
  not_approver: 'You are not authorized to approve or reject requests for this employee (TS-D-52, TA-1).',
  reviewer_unavailable: 'No reporting manager is currently assigned to review this request. Please contact CEO or HR.',
  correction_raise_forbidden: 'HR and CEO roles cannot raise timesheet correction requests.',
  invalid_entry: 'One or more correction entries are invalid. Please review your changes.',
  no_approved_submission: 'Corrections can only be requested for an approved timesheet day.',
  naive_datetime: 'Session timestamps must include an explicit timezone offset.',
  entry_outside_date: 'Corrected entries must fall within the selected company-local date window.',
  unknown_change_type: 'Correction entry change type must be CARRIED, ADDED, CHANGED, or REMOVED.',
  added_has_original: 'Newly added correction entries cannot reference an existing session ID.',
  unknown_original: 'The original work session referenced by this correction could not be found.',
  duplicate_entry: 'Each original work session may appear only once in a correction request.',
  unknown_break_change: 'Break entry change type must be ADDED, CHANGED, or REMOVED.',
  break_reference_required: 'A valid attendance break session reference is required.',
  duplicate_break_entry: 'Each attendance break session may appear only once in a correction request.',
  unknown_break: 'The referenced attendance break session could not be found.',
  break_outside_date: 'The referenced attendance break session does not belong to this company-local date.',
  invalid_status: 'Invalid status filter value provided.',
  flag_closed: 'This discrepancy flag is already resolved and closed.',
  listing_forbidden: 'You are not authorized to view this listing.',
  subject_not_ceo_report: 'The selected employee must be a Team Leader reporting directly to the CEO.',
  subject_not_tl: 'Only a Team Leader can be proposed for designation.',
  designee_not_active_tl: 'The selected designee must be an active Team Leader.',
  designee_is_subject: 'An employee cannot be designated as their own reviewer.',
  not_proposed: 'Only proposed designations can be confirmed.',
  invalid_resolution: 'Please provide both a resolution note and a valid reporting manager.',
  not_active: 'This missing-manager flag has already been resolved.',
  candidate_is_employee: 'An employee cannot be assigned as their own reporting manager.',
  candidate_not_found: 'The selected reporting manager candidate could not be found.',
  candidate_inactive: 'The selected reporting manager candidate is inactive.',
  candidate_not_team_lead: 'The selected reporting manager candidate must be a Team Leader.',
  stale_correction: 'This correction is stale because an original entry is no longer current. Please refresh.',
  stale_reconciliation: 'This reconciliation flag has already been updated or resolved. Please refresh.',
  not_pending: 'This request is no longer in pending status.',
  pending_exists: 'A pending request already exists for this item.',
  summary_required: 'A non-empty work summary is required.',
  invalid_percentage: 'Progress percentage must be a valid number between 0 and 100.',
  invalid_payload: 'The submitted data format is invalid. Please check all required fields.',
  invalid_body: 'Request payload must be a valid JSON object.',
  invalid_field: 'Please enter valid text for all required fields.',
  note_required: 'A non-empty note is required.',
  response_required: 'A non-empty clarification response is required.',
  invalid_action: 'Invalid action specified for this request.',
  unknown_action: 'Unsupported action specified for this request.',
  unknown_outcome: 'Completion decision must be APPROVED or REOPENED.',
  cancellation_pending: 'A cancellation request is already pending.',
  cancellation_not_pending: 'This request was already decided or withdrawn.',
  already_decided: 'This request was already decided by someone else.',
  completion_pending: 'A completion request is already waiting for the CEO.',
  not_completable: 'This directive is not in a status that allows requesting completion.',
  not_cancellable: 'This directive can no longer be cancelled.',
  not_changeable: 'This directive is already terminal and cannot be modified.',
  not_terminal: 'Only completed or cancelled directives can be archived.',
  not_assigned: 'Clarification can only be requested while a directive is ASSIGNED.',
  not_acceptable: 'This directive cannot be accepted in its current status.',
  clarification_pending: 'This directive is awaiting a CEO clarification response before it can be accepted.',
  already_answered: 'This clarification has already been answered.',
  not_owner: 'Only the assigned owner or original requester may perform this action.',
  ceo_only: 'Only the CEO can perform this action.',
  hr_only: 'Only an HR user can perform this action.',
  not_found: 'The requested item could not be found or is no longer accessible.',
  forbidden: 'You do not have permission to access this resource.',
  evidence_forbidden: 'You do not have access to this evidence.',
  evidence_limit: 'You can upload at most 5 evidence files.',
  evidence_required: 'At least one evidence file is required for this directive.',
  tl_only: 'Only a Team Leader can perform this action.',
  not_requester: 'Only the requesting Team Leader may perform this action.',
  not_editable: 'This request can no longer be edited in its current status.',
  missing_field: 'Please fill in all required request fields.',
  end_before_start: 'Proposed end date cannot precede proposed start date.',
  invalid_date: 'Please provide valid YYYY-MM-DD calendar dates.',
  duplicate_request: 'An active project request with this name already exists.',
  duplicate_project: 'A project with this name already exists.',
  not_withdrawable: 'Only undecided project requests can be withdrawn.',
  not_clarifying: 'Only requests awaiting clarification can be resubmitted.',
  file_required: 'Please select a file to upload.',
  attachment_limit: 'You can attach at most 5 active files per project request.',
  attachment_forbidden: 'You do not have permission to access this attachment.',
  attachment_type_not_allowed: 'Unsupported file type. Allowed formats: PDF, JPEG, PNG, DOCX, XLSX.',
  attachment_too_large: 'File exceeds the maximum allowed size of 10 MB.',
  attachment_signature_mismatch: 'File contents do not match its file extension.',
  attachments_locked: 'Attachments are locked because this request has already been decided.',
  company_settings_not_configured: 'Company settings have not been configured yet.',
  use_timezone_schedule: 'Company timezone can only be updated via the Timezone Schedule form.',
  effective_from_not_future: 'Effective timestamp must be in the future.',
  effective_from_taken: 'A settings version already exists for this effective timestamp.',
  invalid_settings: 'Please review the company settings values and try again.',
  unknown_setting: 'One or more unsupported settings fields were provided.',
  no_changes: 'Please change at least one value before saving.',
  no_change: 'The selected timezone is already in effect for that date.',
  invalid_timezone: 'Please enter a valid IANA timezone identifier (e.g., Asia/Kolkata).',
  invalid_timezone_change: 'Please provide a valid future effective date and IANA timezone.',
  timezone_required: 'A valid IANA timezone identifier is required.',
  effective_date_not_after_latest: 'Effective date must be strictly after the latest scheduled date.',
  segments_on_or_after_effective_date: 'Cannot change timezone on or before dates that already have logged timesheet segments.',
}

/**
 * Resolves a friendly user-facing error message using backend machine codes first,
 * falling back to the parsed API detail message.
 */
export function getTimesheetErrorMessage(error, defaultMessage = 'An error occurred while processing timesheet.') {
  const mapped = mapTimesheetApiError(error, defaultMessage)
  if (mapped.code && TIMESHEET_ERROR_MESSAGES[mapped.code]) {
    return TIMESHEET_ERROR_MESSAGES[mapped.code]
  }
  return mapped.message
}

const DIRECTIVE_REFRESH_STATUSES = new Set([403, 404, 409])
const DIRECTIVE_REFRESH_CODES = new Set([
  'ceo_only',
  'hr_only',
  'not_owner',
  'not_found',
  'cancellation_pending',
  'already_decided',
  'cancellation_not_pending',
  'completion_pending',
  'not_cancellable',
  'not_changeable',
  'not_terminal',
  'not_completable',
  'not_assigned',
  'not_acceptable',
  'clarification_pending',
  'already_answered',
])

/**
 * Extracts HTTP status, backend machine code, friendly message, and fieldErrors in one call.
 */
export function extractApiErrorInfo(error, defaultMessage = 'An error occurred while processing request.') {
  const status = error?.response?.status ?? null
  const mapped = mapTimesheetApiError(error, defaultMessage)
  const message =
    mapped.code && TIMESHEET_ERROR_MESSAGES[mapped.code]
      ? TIMESHEET_ERROR_MESSAGES[mapped.code]
      : mapped.message

  return {
    status,
    code: mapped.code,
    message,
    fieldErrors: mapped.fieldErrors,
    shouldRefreshDirective:
      DIRECTIVE_REFRESH_STATUSES.has(status) ||
      (status !== 400 && Boolean(mapped.code && DIRECTIVE_REFRESH_CODES.has(mapped.code))),
  }
}

/**
 * Per Handoff §7.8: refresh directive state after 403, 404, or 409 responses; never reload on 400.
 */
export function shouldRefreshOnDirectiveError(error) {
  return extractApiErrorInfo(error).shouldRefreshDirective
}

export const TIMESHEET_CATEGORIES = ['PROJECT', 'HR_VIRTUAL', 'EXECUTIVE_GOVERNANCE']
export const ELIGIBLE_TIMESHEET_TASK_STATUSES = ['TODO', 'IN_PROGRESS', 'BLOCKED']

/**
 * Returns explicit allowed Timesheet session categories by role (D-03, TS-D-55, TS-D-102, Contract §2).
 * PM is a project assignment, not a global role.
 */
export function getAllowedTimesheetCategories(role) {
  const normalizedRole = String(role || '').trim().toUpperCase()
  if (normalizedRole === 'CEO') return ['EXECUTIVE_GOVERNANCE']
  if (normalizedRole === 'HR') return ['HR_VIRTUAL', 'PROJECT']
  return ['PROJECT']
}

/**
 * Returns the default Timesheet session category for a given role.
 */
export function getDefaultTimesheetCategory(role) {
  const normalizedRole = String(role || '').trim().toUpperCase()
  if (normalizedRole === 'CEO') return 'EXECUTIVE_GOVERNANCE'
  if (normalizedRole === 'HR') return 'HR_VIRTUAL'
  return 'PROJECT'
}

/**
 * Checks whether a given role is permitted to submit a specific Timesheet category.
 */
export function isTimesheetCategoryAllowedForRole(role, category) {
  const normalizedCategory = String(category || '').trim().toUpperCase()
  if (!TIMESHEET_CATEGORIES.includes(normalizedCategory)) return false
  return getAllowedTimesheetCategories(role).includes(normalizedCategory)
}

/**
 * Normalizes category + project/task payload fields so non-PROJECT categories
 * never carry stale project_id or task_id values.
 */
export function normalizeCategorySessionFields(category, projectId = null, taskId = null) {
  const normalizedCategory = String(category || 'PROJECT').trim().toUpperCase()
  if (normalizedCategory === 'HR_VIRTUAL' || normalizedCategory === 'EXECUTIVE_GOVERNANCE') {
    return {
      category: normalizedCategory,
      project_id: null,
      task_id: null,
    }
  }
  return {
    category: 'PROJECT',
    project_id: projectId !== '' && projectId != null ? Number(projectId) : null,
    task_id: taskId !== '' && taskId != null ? Number(taskId) : null,
  }
}

/**
 * Verifies active project membership uniformly for any user logging PROJECT time (TS-D-54, Contract §2).
 */
export function isActiveProjectMember(project, currentUser, fetchedMembers = null) {
  if (!project || !currentUser) return false
  if (typeof project.is_member === 'boolean') {
    return project.is_member
  }

  const membersList = Array.isArray(fetchedMembers)
    ? fetchedMembers
    : (Array.isArray(project.members) ? project.members : [])
  const curId = currentUser.id != null ? String(currentUser.id) : ''
  const curName = (currentUser.name || '').trim().toLowerCase()

  return membersList.some((m) => {
    if (!m || m.is_active === false || m.isActive === false || m.active === false) {
      return false
    }
    const mId = String(m.id ?? m.user_id ?? m.employee_id ?? '')
    if (curId && mId) {
      return mId === curId
    }
    if (!curId && curName) {
      const mName = (m.name || m.user_name || '').trim().toLowerCase()
      return mName === curName
    }
    return false
  })
}

async function collectPaginatedResults(fetchPage, getItemKey = (item) => (item?.id != null ? String(item.id) : null)) {
  const collected = []
  const seenKeys = new Set()
  const seenNextUrls = new Set()
  let page = 1

  while (true) {
    const res = await fetchPage(page)
    const body = res?.data && !Array.isArray(res.data) && (res.data.results || res.data.next !== undefined)
      ? res.data
      : res
    const items = Array.isArray(body)
      ? body
      : (body?.results || body?.data?.results || (Array.isArray(body?.data) ? body.data : []))
    let newCount = 0

    for (const item of items) {
      if (!item || typeof item !== 'object') continue
      const key = getItemKey(item)
      if (key != null) {
        if (seenKeys.has(key)) continue
        seenKeys.add(key)
      }
      collected.push(item)
      newCount += 1
    }

    const nextUrl = Array.isArray(body) ? null : body?.next
    if (Array.isArray(body) || !nextUrl || items.length === 0 || newCount === 0) {
      break
    }

    if (typeof nextUrl === 'string') {
      const normalized = nextUrl.trim()
      if (!normalized || seenNextUrls.has(normalized)) {
        break
      }
      seenNextUrls.add(normalized)
    }

    page += 1
  }

  return collected
}

/**
 * Fetches all paginated projects (page_size: 100) without silently dropping page 2+.
 */
export async function fetchAllPaginatedProjects(projectsApiClient) {
  if (typeof projectsApiClient?.getProjects !== 'function') return []
  return collectPaginatedResults((page) =>
    projectsApiClient.getProjects({ page, page_size: 100 })
  )
}

/**
 * Fetches all paginated members for a project (page_size: 100), deduplicated by user ID.
 */
export async function fetchAllPaginatedMembers(projectsApiClient, projectId) {
  if (!projectId || typeof projectsApiClient?.getMembers !== 'function') return []
  return collectPaginatedResults(
    (page) => projectsApiClient.getMembers(projectId, { page, page_size: 100 }),
    (m) => {
      const id = m?.id ?? m?.user_id ?? m?.employee_id
      return id != null ? String(id) : null
    }
  )
}

/**
 * Fetches all eligible tasks (TODO, IN_PROGRESS, BLOCKED) using single-status paginated queries
 * per Contract §15.1 and TS-D-96, deduplicating and enforcing assignee/status filters safely.
 */
export async function fetchEligibleTasksForProject(
  projectsApiClient,
  projectId,
  currentUser = null
) {
  if (!projectId || !currentUser || typeof projectsApiClient?.getTasks !== 'function') return []
  if (String(currentUser.role || '').trim().toUpperCase() === 'CEO') return []

  const perStatusBatches = await Promise.all(
    ELIGIBLE_TIMESHEET_TASK_STATUSES.map((status) =>
      collectPaginatedResults((page) =>
        projectsApiClient.getTasks(projectId, { status, page, page_size: 100 })
      )
    )
  )

  const seenIds = new Set()
  const merged = []
  for (const batch of perStatusBatches) {
    for (const task of batch) {
      if (!task || typeof task !== 'object') continue
      const key = task.id != null ? String(task.id) : null
      if (key != null) {
        if (seenIds.has(key)) continue
        seenIds.add(key)
      }
      merged.push(task)
    }
  }

  const curId = currentUser.id != null ? String(currentUser.id) : ''
  const curName = (currentUser.name || '').trim().toLowerCase()

  return merged.filter((t) => {
    const status = String(t.status || '').trim().toUpperCase()
    if (!ELIGIBLE_TIMESHEET_TASK_STATUSES.includes(status)) return false
    const aId = t.assignee_id ?? t.assigneeId ?? t.assignee?.id
    const aIdStr = aId != null ? String(aId) : ''
    if (curId && aIdStr) {
      return aIdStr === curId
    }
    if (!curId && curName) {
      const aName = (t.assignee_name || (typeof t.assignee === 'string' ? t.assignee : t.assignee?.name) || '')
        .trim()
        .toLowerCase()
      return Boolean(aName) && aName === curName
    }
    return false
  })
}

/**
 * Positions Day View timeline cards strictly from their captured start/end timestamps
 * (no 8 AM/9 AM floor, no previous-card cascading, chronological order; TS-D-107, TS-D-108).
 */
export function computeTimelineCardsLayout(
  segments = [],
  hourHeight = 76,
  defaultDateTimezone = null,
  timelineStartHour = 0
) {
  const GAP = 8
  const safeSegments = Array.isArray(segments) ? segments : []

  const indexed = safeSegments.map((seg, idx) => {
    const startIso = seg.start_at || seg.start_instant
    const startMs = new Date(startIso).getTime()
    return { seg, idx, startMs: Number.isNaN(startMs) ? Number.MAX_SAFE_INTEGER : startMs }
  })

  indexed.sort((a, b) => {
    if (a.startMs !== b.startMs) return a.startMs - b.startMs
    return a.idx - b.idx
  })

  return indexed.map(({ seg, idx }) => {
    const sessionId = seg.session_id || seg.id || `seg-${idx}`
    const startIso = seg.start_at || seg.start_instant
    const endIso = seg.end_at || seg.end_instant
    const cardZone = isValidTimesheetTimezone(seg.timezone_name)
      ? seg.timezone_name.trim()
      : defaultDateTimezone

    let startHour = 0
    const startParts = getTimePartsInTimezone(startIso, cardZone)
    if (startParts) {
      startHour = startParts.hour + startParts.minute / 60
    }

    const calculatedMinutes = calculateMinutesFromInstants(startIso, endIso)
    const rawCardMinutes =
      seg.duration_minutes != null && !Number.isNaN(Number(seg.duration_minutes))
        ? Number(seg.duration_minutes)
        : calculatedMinutes
    const cardMinutes = rawCardMinutes > 0 ? rawCardMinutes : calculatedMinutes
    const durMinutes = cardMinutes > 0 ? cardMinutes : 60
    const durHours = durMinutes / 60
    const endHour = startHour + durHours
    const isShort = durMinutes < 60
    const hasDesc = Boolean(seg.description || seg.notes || seg.summary)

    const renderedTop = Math.max(0, (startHour - timelineStartHour) * hourHeight + 4)
    const naturalHeight = durHours * hourHeight - GAP
    const minHeight = isShort ? (hasDesc ? 68 : 50) : 76
    const renderedHeight = Math.max(minHeight, naturalHeight)

    return {
      ...seg,
      sessionId,
      startIso,
      endIso,
      cardZone,
      startHour,
      endHour,
      durationMinutes: cardMinutes,
      description: seg.description || seg.notes || seg.summary || '',
      renderedTop,
      renderedHeight,
      isShort,
    }
  })
}

/**
 * Returns true only when a correction or reconciliation row has PENDING backend status
 * and explicitly grants backend-calculated decision permission (`can_decide === true`).
 */
export function canDecideTimesheetReviewItem(item) {
  if (!item || typeof item !== 'object') return false
  const rawStatus =
    item.isCorrection && Object.prototype.hasOwnProperty.call(item, 'backendStatus')
      ? item.backendStatus
      : item.status
  return rawStatus === 'PENDING' && item.can_decide === true
}

function shouldRefreshApprovalQueueOnError(err) {
  const status = err?.response?.status
  return status === 403 || status === 404 || status === 409
}

function getUnauthorizedDecisionMessage(item) {
  const rawStatus =
    item?.isCorrection && Object.prototype.hasOwnProperty.call(item, 'backendStatus')
      ? item.backendStatus
      : item?.status
  if (item && rawStatus !== 'PENDING') {
    return 'Only pending requests can be approved or rejected.'
  }
  return TIMESHEET_ERROR_MESSAGES.not_approver
}

/**
 * Builds the submission, correction, and reconciliation decision handlers with independent
 * status (`PENDING`) and `can_decide === true` enforcement for corrections and reconciliations.
 */
export function createReviewDecisionHandlers({
  timesheetApiClient,
  getIsDeciding,
  setIsDeciding,
  setIsDecidingSubmission,
  setDecisionError,
  loadApprovalQueue,
  getApprovalQueueItems,
  getPendingReconciliations,
  getIsMounted,
}) {
  const runDecision = async ({ execute, fallbackMessage, returnOutcome = false }) => {
    if (getIsDeciding?.()) return returnOutcome ? false : undefined
    setIsDeciding?.(true)
    setIsDecidingSubmission(true)
    setDecisionError(null)
    try {
      await execute()
      await loadApprovalQueue()
      return returnOutcome ? true : undefined
    } catch (err) {
      if (getIsMounted && !getIsMounted()) return returnOutcome ? false : undefined
      setDecisionError(getTimesheetErrorMessage(err, fallbackMessage))
      if (shouldRefreshApprovalQueueOnError(err)) {
        await loadApprovalQueue()
        return returnOutcome ? true : undefined
      }
      return returnOutcome ? false : undefined
    } finally {
      setIsDeciding?.(false)
      if (!getIsMounted || getIsMounted()) {
        setIsDecidingSubmission(false)
      }
    }
  }

  const handleApproveSubmission = async (submissionId, item) => {
    const targetItem =
      item ?? getApprovalQueueItems?.().find((entry) => String(entry?.id) === String(submissionId))
    if (targetItem?.isCorrection && !canDecideTimesheetReviewItem(targetItem)) {
      setDecisionError(getUnauthorizedDecisionMessage(targetItem))
      return
    }
    await runDecision({
      execute: () =>
        targetItem?.isCorrection
          ? timesheetApiClient.decideCorrection(submissionId, { action: 'APPROVE' })
          : timesheetApiClient.decideSubmission(submissionId, { action: 'APPROVE' }),
      fallbackMessage: 'Failed to approve item',
    })
  }

  const handleRejectSubmission = async (submissionId, reason, item) => {
    const targetItem =
      item ?? getApprovalQueueItems?.().find((entry) => String(entry?.id) === String(submissionId))
    if (targetItem?.isCorrection && !canDecideTimesheetReviewItem(targetItem)) {
      setDecisionError(getUnauthorizedDecisionMessage(targetItem))
      return false
    }
    return runDecision({
      execute: () =>
        targetItem?.isCorrection
          ? timesheetApiClient.decideCorrection(submissionId, { action: 'REJECT', reason })
          : timesheetApiClient.decideSubmission(submissionId, { action: 'REJECT', reason }),
      fallbackMessage: 'Failed to reject item',
      returnOutcome: true,
    })
  }

  const handleApproveReconciliation = async (recId, rec) => {
    if (!recId || typeof timesheetApiClient?.decideReconciliation !== 'function') return
    const targetRec =
      rec ?? getPendingReconciliations?.().find((entry) => String(entry?.id) === String(recId))
    if (!canDecideTimesheetReviewItem(targetRec)) {
      setDecisionError(getUnauthorizedDecisionMessage(targetRec))
      return
    }
    await runDecision({
      execute: () => timesheetApiClient.decideReconciliation(recId, { action: 'APPROVE', reason: '' }),
      fallbackMessage: 'Failed to approve reconciliation request',
    })
  }

  const handleRejectReconciliation = async (recId, reason, rec) => {
    if (!recId || typeof timesheetApiClient?.decideReconciliation !== 'function') return false
    const targetRec =
      rec ?? getPendingReconciliations?.().find((entry) => String(entry?.id) === String(recId))
    if (!canDecideTimesheetReviewItem(targetRec)) {
      setDecisionError(getUnauthorizedDecisionMessage(targetRec))
      return false
    }
    return runDecision({
      execute: () => timesheetApiClient.decideReconciliation(recId, { action: 'REJECT', reason }),
      fallbackMessage: 'Failed to reject reconciliation request',
      returnOutcome: true,
    })
  }

  return {
    handleApproveSubmission,
    handleRejectSubmission,
    handleApproveReconciliation,
    handleRejectReconciliation,
  }
}
