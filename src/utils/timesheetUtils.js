/**
 * Timesheet Module Utility Functions
 * Follows frontend-api-contract.md and owner-decisions-v2.1.md
 */

export const COMPANY_TIMEZONE = 'Asia/Kolkata'
export const DEFAULT_TIMEZONE_OFFSET = '+05:30'

/**
 * Creates an offset-aware ISO 8601 timestamp with explicit timezone offset.
 * e.g., combineDateAndTime('2026-11-26', '09:30') => '2026-11-26T09:30:00+05:30'
 */
export function combineDateAndTime(dateStr, timeStr, offset = DEFAULT_TIMEZONE_OFFSET) {
  if (!dateStr || !timeStr) return null
  const cleanTime = timeStr.length === 5 ? `${timeStr}:00` : timeStr
  return `${dateStr}T${cleanTime}${offset}`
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
