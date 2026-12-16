import {
  formatClarificationTimestamp,
  getClarificationStatusMeta,
} from '../../utils/hrOpsUtils.js'

/**
 * Renders the latest `open_clarification` state for a directive in both HR and CEO views.
 * Uses `response_present` as the authoritative indicator of whether a CEO answer exists.
 */
function DirectiveClarificationBox({ clarification }) {
  if (!clarification || typeof clarification !== 'object') return null

  const meta = getClarificationStatusMeta(clarification)
  if (!meta) return null

  const questionText = typeof clarification.note === 'string' ? clarification.note.trim() : ''
  const raisedAtText = formatClarificationTimestamp(clarification.raised_at)
  const isAnswered = clarification.response_present === true
  const responseText = isAnswered && typeof clarification.response === 'string'
    ? clarification.response.trim()
    : ''
  const respondedAtText = isAnswered
    ? formatClarificationTimestamp(clarification.responded_at)
    : ''

  return (
    <div
      data-testid="directive-clarification-box"
      className={`mt-2 rounded-xl border p-2.5 text-[11px] space-y-1 ${
        isAnswered
          ? 'border-emerald-200 bg-emerald-50/60 text-emerald-950'
          : 'border-amber-200 bg-amber-50/70 text-amber-950'
      }`}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${meta.badgeClass}`}>
          {meta.label}
        </span>
        {raisedAtText && (
          <span className="text-[10px] text-slate-600">
            Raised: {raisedAtText}
          </span>
        )}
      </div>

      {questionText && (
        <p className="text-slate-800">
          <span className="font-semibold">Question:</span> {questionText}
        </p>
      )}

      {isAnswered && (responseText || respondedAtText) && (
        <div className="pt-1 border-t border-emerald-200/80 space-y-0.5">
          {responseText && (
            <p className="text-emerald-900">
              <span className="font-semibold">CEO Response:</span> {responseText}
            </p>
          )}
          {respondedAtText && (
            <p className="text-[10px] text-emerald-700">
              Responded: {respondedAtText}
            </p>
          )}
        </div>
      )}
    </div>
  )
}

export default DirectiveClarificationBox
