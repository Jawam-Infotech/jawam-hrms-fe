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
