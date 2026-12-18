function extractFirstString(value) {
  if (typeof value === 'string') {
    return value.trim()
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      const message = extractFirstString(item)
      if (message) {
        return message
      }
    }
  }

  if (value && typeof value === 'object') {
    for (const nestedValue of Object.values(value)) {
      const message = extractFirstString(nestedValue)
      if (message) {
        return message
      }
    }
  }

  return ''
}

function getApiErrorMessage(error, fallbackMessage = 'Something went wrong. Please try again.') {
  const candidates = [
    error?.response?.data?.detail,
    error?.response?.data?.message,
    error?.response?.data?.error,
    error?.message,
  ]

  for (const candidate of candidates) {
    const message = extractFirstString(candidate)
    if (message) {
      return message
    }
  }

  return fallbackMessage
}

/**
 * Resolves a safe user-facing error message for attendance correction review requests,
 * preferring backend `detail`, handling known machine error codes when `detail` is absent,
 * and suppressing generic Axios HTTP status text.
 */
function getAttendanceCorrectionErrorMessage(
  error,
  fallbackMessage = 'Failed to process correction request.',
) {
  const data = error?.response?.data
  const detail = extractFirstString(data?.detail)
  if (detail) {
    return detail
  }

  if (data?.code === 'discrepancy_records_unavailable') {
    return 'Attendance discrepancy records are currently unavailable. Please try again.'
  }

  const message =
    extractFirstString(data?.message) ||
    extractFirstString(data?.error)
  if (message) {
    return message
  }

  const directMessage = extractFirstString(error?.message)
  if (
    directMessage &&
    !/^Request failed with status code \d+$/i.test(directMessage)
  ) {
    return directMessage
  }

  return fallbackMessage
}

export { getApiErrorMessage, getAttendanceCorrectionErrorMessage }
