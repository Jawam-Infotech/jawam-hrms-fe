const ROLE_CEO = 'CEO'
const ROLE_HR = 'HR'
const ROLE_TL = 'TL'

function normalizeRole(role) {
  return String(role || '').trim().toUpperCase()
}

function normalizeToken(value) {
  return String(value || '').trim().toUpperCase()
}

function isSafeAppPath(link) {
  if (typeof link !== 'string') return false
  const trimmed = link.trim()
  return trimmed.startsWith('/') && !trimmed.startsWith('//')
}

/**
 * Resolves the in-app route for a notification based on link, verb, object type, and current role.
 * Never returns a route disallowed for the signed-in user's role.
 */
export function resolveNotificationRoute(notification, userRole) {
  if (!notification || typeof notification !== 'object') return null

  const role = normalizeRole(userRole)
  const verb = normalizeToken(notification.verb)
  const objectType = normalizeToken(notification.related_object_type)
  const rawLink = isSafeAppPath(notification.link) ? notification.link.trim() : null

  if (rawLink) {
    if (rawLink.startsWith('/workupdate') && role !== ROLE_HR) {
      return role === ROLE_CEO ? '/dashboard/ceo' : '/cancellations/mine'
    }
    if (rawLink.startsWith('/dashboard/ceo') && role !== ROLE_CEO) {
      return role === ROLE_HR ? '/workupdate' : '/cancellations/mine'
    }
    if (rawLink.startsWith('/announcements') && role !== ROLE_CEO && role !== ROLE_HR) {
      return null
    }
    if (rawLink.startsWith('/leave/review') && role !== ROLE_TL && role !== ROLE_HR && role !== ROLE_CEO) {
      return '/leave'
    }
    return rawLink
  }

  if (
    verb.includes('TIMESHEET') ||
    verb.includes('CORRECTION') ||
    verb.includes('DISCREPANCY') ||
    verb.includes('GOVERNANCE') ||
    verb.includes('ATTENDANCE') ||
    verb.includes('TIMEZONE') ||
    objectType.includes('TIMESHEET') ||
    objectType.includes('CORRECTION') ||
    objectType.includes('DISCREPANCY')
  ) {
    return '/timesheet'
  }

  if (
    verb.includes('PROJECT_REQUEST') ||
    verb.includes('PROJECT') ||
    verb.includes('TASK') ||
    verb.includes('CHANGE_REQUEST') ||
    objectType.includes('PROJECT') ||
    objectType.includes('TASK') ||
    objectType.includes('CHANGE_REQUEST')
  ) {
    return '/projects'
  }

  if (
    verb.includes('CANCELLATION') ||
    objectType.includes('CANCELLATION')
  ) {
    if (role === ROLE_CEO) return '/dashboard/ceo'
    if (role === ROLE_HR) return '/workupdate'
    return '/cancellations/mine'
  }

  if (
    verb.includes('BLOCKER') ||
    verb.includes('DIRECTIVE') ||
    verb.includes('WORK_UPDATE') ||
    verb.includes('COMPLETION') ||
    verb.includes('CLARIFICATION') ||
    objectType.includes('BLOCKER') ||
    objectType.includes('DIRECTIVE') ||
    objectType.includes('WORK_UPDATE') ||
    objectType.includes('COMPLETION') ||
    objectType.includes('CLARIFICATION')
  ) {
    if (role === ROLE_CEO) return '/dashboard/ceo'
    if (role === ROLE_HR) return '/workupdate'
    return '/cancellations/mine'
  }

  if (verb.includes('LEAVE') || objectType.includes('LEAVE')) {
    return role === ROLE_TL || role === ROLE_HR || role === ROLE_CEO
      ? '/leave/review'
      : '/leave'
  }

  if (verb.includes('ANNOUNCEMENT') || objectType.includes('ANNOUNCEMENT')) {
    return role === ROLE_CEO || role === ROLE_HR ? '/announcements' : null
  }

  return null
}

/**
 * Returns display metadata for urgent/high notification priority flags (D-34, R-2, R-3).
 */
export function getNotificationPriorityMeta(notification) {
  if (!notification || typeof notification !== 'object') return null

  const explicit = normalizeToken(
    notification.priority || notification.urgency || notification.severity || ''
  )
  const verb = normalizeToken(notification.verb)

  if (explicit === 'URGENT' || explicit === 'CRITICAL' || verb === 'HR_BLOCKER_REPORTED') {
    return {
      level: 'URGENT',
      label: 'URGENT',
      badgeClass: 'bg-red-100 text-red-800 border-red-200',
      rowAccentClass: 'border-l-4 border-l-red-500 bg-red-50/40',
    }
  }

  if (explicit === 'HIGH') {
    return {
      level: 'HIGH',
      label: 'HIGH',
      badgeClass: 'bg-amber-100 text-amber-800 border-amber-200',
      rowAccentClass: 'border-l-4 border-l-amber-500 bg-amber-50/30',
    }
  }

  return null
}
