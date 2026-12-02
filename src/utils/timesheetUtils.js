/**
 * Timesheet Module Utility Functions
 * Follows frontend-api-contract.md and owner-decisions-v2.1.md
 */

export const COMPANY_TIMEZONE = 'Asia/Kolkata'
export const DEFAULT_TIMEZONE_OFFSET = '+05:30'

/**
 * Resolves the numeric UTC offset string (e.g. '+05:30') for an IANA timezone.
 */
export function getTimezoneOffsetForZone(timeZone = COMPANY_TIMEZONE, dateStr = null) {
  if (!timeZone) return DEFAULT_TIMEZONE_OFFSET
  try {
    const refDate = dateStr ? new Date(`${dateStr}T12:00:00Z`) : new Date()
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      timeZoneName: 'longOffset',
    }).formatToParts(isNaN(refDate.getTime()) ? new Date() : refDate)
    const tzPart = parts.find((p) => p.type === 'timeZoneName')?.value || ''
    if (tzPart === 'GMT' || tzPart === 'UTC') return '+00:00'
    const match = tzPart.match(/GMT([+-]\d{2}:\d{2})/)
    if (match) return match[1]
  } catch {
    // Fall back safely if runtime Intl does not recognize the zone
  }
  return DEFAULT_TIMEZONE_OFFSET
}

/**
 * Extracts { hour, minute, hhmm } from an ISO instant in the target company timezone.
 */
export function getTimePartsInTimezone(isoInstant, timeZone = COMPANY_TIMEZONE) {
  if (!isoInstant) return null
  const date = new Date(isoInstant)
  if (isNaN(date.getTime())) return null

  const zone = timeZone || COMPANY_TIMEZONE
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: zone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(date)
    const rawHour = Number(parts.find((p) => p.type === 'hour')?.value)
    const minute = Number(parts.find((p) => p.type === 'minute')?.value)
    if (!Number.isNaN(rawHour) && !Number.isNaN(minute)) {
      const hour = rawHour === 24 ? 0 : rawHour
      const pad = (n) => String(n).padStart(2, '0')
      return { hour, minute, hhmm: `${pad(hour)}:${pad(minute)}` }
    }
  } catch {
    // Fallback to local if timezone identifier is invalid
  }
  const hour = date.getHours()
  const minute = date.getMinutes()
  const pad = (n) => String(n).padStart(2, '0')
  return { hour, minute, hhmm: `${pad(hour)}:${pad(minute)}` }
}

/**
 * Formats a single ISO instant into '9:30 AM' in the target company timezone.
 */
export function formatInstantTime(isoInstant, timeZone = COMPANY_TIMEZONE) {
  if (!isoInstant) return ''
  try {
    const d = new Date(isoInstant)
    if (isNaN(d.getTime())) return ''
    return d.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      timeZone: timeZone || COMPANY_TIMEZONE,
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
 * e.g., combineDateAndTime('2026-11-26', '09:30') => '2026-11-26T09:30:00+05:30'
 */
export function combineDateAndTime(dateStr, timeStr, offsetOrZone = COMPANY_TIMEZONE) {
  if (!dateStr || !timeStr) return null
  const cleanTime = timeStr.length === 5 ? `${timeStr}:00` : timeStr
  const resolvedOffset =
    typeof offsetOrZone === 'string' && /^[+-]\d{2}:\d{2}$/.test(offsetOrZone)
      ? offsetOrZone
      : getTimezoneOffsetForZone(offsetOrZone || COMPANY_TIMEZONE, dateStr)
  return `${dateStr}T${cleanTime}${resolvedOffset}`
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
    return {
      message: data.detail,
      code: data.code || null,
      fieldErrors: {},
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
  not_an_active_member: 'Active Project membership is required to log time against a Project.',
  task_not_eligible: 'Only tasks in TODO, IN_PROGRESS, or BLOCKED status can be logged.',
  submitted: 'This day is locked for review or approved.',
  approved: 'This day is already approved and locked.',
  submission_forbidden: 'HR and CEO roles cannot submit timesheets (G-10).',
  empty_day: 'Cannot submit an empty day (TS-D-49).',
  already_submitted: 'This day is already submitted for review.',
  already_approved: 'This day is already approved and locked.',
  reason_required: 'A specific rejection reason is mandatory (TS-D-49).',
  self_approval: 'Self-approval is strictly prohibited (TS-D-52).',
  not_approver: 'You are not the designated reporting manager for this employee (TS-D-52).',
  reviewer_unavailable: 'No reporting manager is currently assigned to review this request. Please contact CEO or HR.',
  stale_reconciliation: 'This reconciliation flag has already been updated or resolved. Please refresh.',
  not_pending: 'This request is no longer in pending status.',
  pending_exists: 'A pending request already exists for this item.',
  summary_required: 'A non-empty work summary is required.',
  invalid_percentage: 'Progress percentage must be a valid number between 0 and 100.',
  invalid_payload: 'The submitted data format is invalid. Please check all required fields.',
  invalid_body: 'Request payload must be a valid JSON object.',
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
