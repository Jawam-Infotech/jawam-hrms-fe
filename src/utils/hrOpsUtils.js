import { COMPANY_TIMEZONE, formatInstantTime } from './timesheetUtils.js'

export const ACTIVE_DIRECTIVE_STATUSES = [
  'ASSIGNED',
  'ACCEPTED',
  'IN_PROGRESS',
  'CLARIFICATION_REQUESTED',
]

export const COMPLETION_REQUEST_ALLOWED_STATUSES = [
  'ACCEPTED',
  'IN_PROGRESS',
  'REOPENED',
]

export const TERMINAL_DIRECTIVE_STATUSES = [
  'COMPLETED',
  'CANCELLED',
  'ARCHIVED',
]

export const COMPLETION_DECISION_META = {
  PENDING: {
    key: 'PENDING',
    label: 'Completion pending',
    badgeClass: 'bg-amber-100 text-amber-800 border border-amber-200',
  },
  APPROVED: {
    key: 'APPROVED',
    label: 'Completion approved',
    badgeClass: 'bg-emerald-100 text-emerald-800 border border-emerald-200',
  },
  REOPENED: {
    key: 'REOPENED',
    label: 'Completion reopened',
    badgeClass: 'bg-purple-100 text-purple-800 border border-purple-200',
  },
  SUPERSEDED: {
    key: 'SUPERSEDED',
    label: 'Completion superseded',
    badgeClass: 'bg-slate-100 text-slate-600 border border-slate-200',
  },
}

export const CANCELLATION_STATUS_META = {
  PENDING: {
    key: 'PENDING',
    label: 'Cancellation pending',
    badgeClass: 'bg-amber-100 text-amber-800 border border-amber-200',
  },
  APPROVED: {
    key: 'APPROVED',
    label: 'Cancellation approved',
    badgeClass: 'bg-red-100 text-red-700 border border-red-200',
  },
  REJECTED: {
    key: 'REJECTED',
    label: 'Cancellation rejected',
    badgeClass: 'bg-rose-100 text-rose-800 border border-rose-200',
  },
  WITHDRAWN: {
    key: 'WITHDRAWN',
    label: 'Cancellation withdrawn',
    badgeClass: 'bg-slate-100 text-slate-700 border border-slate-200',
  },
  SUPERSEDED: {
    key: 'SUPERSEDED',
    label: 'Cancellation superseded',
    badgeClass: 'bg-slate-100 text-slate-500 border border-slate-200',
  },
}

function normalizedStatus(value) {
  return String(value || '').trim().toUpperCase()
}

export function getCompletionDecisionMeta(latestCompletionRequest) {
  if (!latestCompletionRequest) return null
  const raw = normalizedStatus(latestCompletionRequest.decision)
  const key = raw || 'PENDING'
  if (COMPLETION_DECISION_META[key]) return COMPLETION_DECISION_META[key]
  return {
    key,
    label: `Completion ${key.toLowerCase()}`,
    badgeClass: 'bg-slate-100 text-slate-700 border border-slate-200',
  }
}

export function getCancellationStatusMeta(latestCancellationRequest) {
  if (!latestCancellationRequest) return null
  const key = normalizedStatus(latestCancellationRequest.status) || 'PENDING'
  if (CANCELLATION_STATUS_META[key]) return CANCELLATION_STATUS_META[key]
  return {
    key,
    label: `Cancellation ${key.toLowerCase()}`,
    badgeClass: 'bg-slate-100 text-slate-700 border border-slate-200',
  }
}

export function getClarificationStatusMeta(openClarification) {
  if (!openClarification) return null
  if (openClarification.response_present) {
    return {
      responded: true,
      label: 'Answered',
      badgeClass: 'bg-emerald-100 text-emerald-800 border border-emerald-200',
    }
  }
  return {
    responded: false,
    label: 'Awaiting CEO answer',
    badgeClass: 'bg-amber-100 text-amber-800 border border-amber-200',
  }
}

export function formatClarificationTimestamp(iso) {
  if (!iso) return ''
  const str = String(iso).trim()
  if (!str) return ''
  const d = new Date(str)
  if (Number.isNaN(d.getTime())) return str
  const timeText = formatInstantTime(str)
  let datePart
  try {
    datePart = new Intl.DateTimeFormat('en-CA', {
      timeZone: COMPANY_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(d)
  } catch {
    const dateMatch = str.match(/^\d{4}-\d{2}-\d{2}/)
    datePart = dateMatch ? dateMatch[0] : ''
  }
  return datePart && timeText ? `${datePart} ${timeText}` : timeText || datePart || str
}

export function isTerminalDirective(directive) {
  return TERMINAL_DIRECTIVE_STATUSES.includes(normalizedStatus(directive?.status))
}

export function canAcceptDirective(directive) {
  const st = normalizedStatus(directive?.status)
  if (st === 'ASSIGNED') return true
  return st === 'CLARIFICATION_REQUESTED' && directive?.open_clarification?.response_present === true
}

export function canClarifyDirective(directive) {
  return normalizedStatus(directive?.status) === 'ASSIGNED'
}

export function canRequestCompletionDirective(directive) {
  const st = normalizedStatus(directive?.status)
  if (!COMPLETION_REQUEST_ALLOWED_STATUSES.includes(st)) return false
  const latest = directive?.latest_completion_request
  return !(latest && latest.decision == null)
}

export function canRequestCancelDirective(directive) {
  if (isTerminalDirective(directive)) return false
  return normalizedStatus(directive?.latest_cancellation_request?.status) !== 'PENDING'
}

export function canArchiveDirective(directive) {
  const st = normalizedStatus(directive?.status)
  return st === 'COMPLETED' || st === 'CANCELLED'
}

export function canRespondClarificationDirective(directive) {
  if (isTerminalDirective(directive)) return false
  return Boolean(directive?.open_clarification) && !directive.open_clarification.response_present
}

export function canDecideCompletionDirective(directive) {
  if (isTerminalDirective(directive)) return false
  const latest = directive?.latest_completion_request
  return Boolean(latest) && latest.decision == null
}

export function canDecideCancellationDirective(directive) {
  if (isTerminalDirective(directive)) return false
  return normalizedStatus(directive?.latest_cancellation_request?.status) === 'PENDING'
}

function parseHistoryTimestamp(entry) {
  const raw = entry?.recorded_at || entry?.amended_at || entry?.created_at || entry?.updated_at
  if (!raw) return null
  const ms = new Date(raw).getTime()
  return Number.isNaN(ms) ? null : ms
}

/**
 * Returns a Work Update's history entries sorted newest-first by `recorded_at`
 * (falling back to numeric `version` only if timestamps are absent).
 */
export function getOrderedWorkUpdateHistory(upd) {
  const hist = Array.isArray(upd?.history) ? upd.history : []
  if (hist.length <= 1) return hist

  return hist
    .map((entry, idx) => ({ entry, idx }))
    .sort((a, b) => {
      const timeA = parseHistoryTimestamp(a.entry)
      const timeB = parseHistoryTimestamp(b.entry)
      if (timeA !== null && timeB !== null && timeB !== timeA) {
        return timeB - timeA
      }
      if (timeA !== null && timeB === null) return -1
      if (timeA === null && timeB !== null) return 1

      if (a.entry?.version != null && b.entry?.version != null) {
        const diff = Number(b.entry.version) - Number(a.entry.version)
        if (!Number.isNaN(diff) && diff !== 0) return diff
      }
      return a.idx - b.idx
    })
    .map((item) => item.entry)
}

/**
 * Extracts the latest history snapshot from a Work Update record using `recorded_at`.
 */
export function getLatestWorkUpdateSnapshot(upd) {
  if (!upd) return null
  const ordered = getOrderedWorkUpdateHistory(upd)
  return ordered[0] || null
}

/**
 * Resolves directive progress entries from a history entry (`directive_progress` on backend).
 */
export function getHistoryDirectiveProgress(entry) {
  if (!entry) return []
  if (Array.isArray(entry.directive_progress)) return entry.directive_progress
  return []
}
