import { formatClarificationTimestamp, getCompletionDecisionMeta } from '../../utils/hrOpsUtils.js'
import StatusBadge from '../ui/StatusBadge.jsx'
import DirectiveCancellationBox from './DirectiveCancellationBox.jsx'
import DirectiveClarificationBox from './DirectiveClarificationBox.jsx'

function formatUserLabel(explicitName, userId, emptyLabel = 'Not specified') {
  if (typeof explicitName === 'string' && explicitName.trim()) {
    return explicitName.trim()
  }
  if (userId != null && userId !== '') {
    return `User #${userId}`
  }
  return emptyLabel
}

/**
 * Shared E12 Directive Detail modal (GET /api/v1/hr-ops/directives/{id}/).
 * Displays guidance, evidence_required, assigned_by_id, created_at,
 * latest_progress, and immutable progress_history across HR and CEO views.
 */
function DirectiveDetailModal({
  detailState,
  ownerDisplayName = '',
  onClose,
  onRetry,
}) {
  if (!detailState) return null

  const { loading, error, directiveId, data, assignedByName } = detailState
  const completionMeta = data ? getCompletionDecisionMeta(data.latest_completion_request) : null
  const guidanceText = typeof data?.guidance === 'string' ? data.guidance.trim() : ''
  const createdAtText = formatClarificationTimestamp(data?.created_at)
  const latestProgress =
    data?.latest_progress && typeof data.latest_progress === 'object' ? data.latest_progress : null
  const progressHistory = Array.isArray(data?.progress_history) ? data.progress_history : []

  const evidenceLabel =
    data?.evidence_required === true
      ? 'Required (attachments mandatory)'
      : data?.evidence_required === false
      ? 'Optional'
      : 'Not specified'

  const assignedByLabel = formatUserLabel(
    assignedByName || data?.assigned_by_name,
    data?.assigned_by_id
  )
  const ownerLabel = formatUserLabel(
    data?.owner_name || ownerDisplayName,
    data?.owner_id
  )

  return (
    <div
      data-testid="directive-detail-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-2xl rounded-[28px] bg-white p-6 shadow-2xl max-h-[90vh] overflow-y-auto space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h3 className="text-base font-black text-[#111827]">Directive Details</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close directive details"
            className="rounded-full px-2 py-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            ×
          </button>
        </div>

        {loading ? (
          <p className="py-8 text-center text-xs text-slate-500">Loading directive details...</p>
        ) : error ? (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs font-semibold text-red-700 flex items-center justify-between gap-3">
            <span>{error}</span>
            {onRetry && directiveId != null && (
              <button
                type="button"
                onClick={() => onRetry(directiveId)}
                className="rounded-lg border border-red-300 bg-white px-3 py-1 font-bold hover:bg-red-50 shrink-0"
              >
                Retry
              </button>
            )}
          </div>
        ) : !data ? (
          <p className="py-6 text-center text-xs text-slate-400">No directive details available.</p>
        ) : (
          <div className="space-y-4 text-xs">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 flex-wrap">
                {data.domain && (
                  <span className="rounded-full bg-[#f1f5f9] px-2.5 py-0.5 text-[10px] font-bold text-[#475569]">
                    {data.domain}
                  </span>
                )}
                {data.priority && (
                  <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-[10px] font-bold text-rose-700">
                    {data.priority}
                  </span>
                )}
                {data.status && <StatusBadge status={data.status} />}
                {completionMeta && (
                  <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${completionMeta.badgeClass}`}>
                    {completionMeta.label}
                  </span>
                )}
                {data.due_date && (
                  <span className="text-[11px] font-semibold text-slate-500">Due: {data.due_date}</span>
                )}
              </div>
              <h4 className="text-base font-black text-[#111827]">{data.title || `Directive #${data.id}`}</h4>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 text-[11px]">
              <div>
                <span className="font-bold text-slate-500 block">Assigned By</span>
                <span className="font-semibold text-[#111827]">{assignedByLabel}</span>
              </div>
              <div>
                <span className="font-bold text-slate-500 block">Primary Owner</span>
                <span className="font-semibold text-[#111827]">{ownerLabel}</span>
              </div>
              <div>
                <span className="font-bold text-slate-500 block">Created At</span>
                <span className="font-semibold text-[#111827]">{createdAtText || '—'}</span>
              </div>
              <div>
                <span className="font-bold text-slate-500 block">Evidence Required</span>
                <span
                  className={`inline-block mt-0.5 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    data.evidence_required === true
                      ? 'bg-indigo-100 text-indigo-800 border border-indigo-200'
                      : 'bg-slate-200/70 text-slate-700'
                  }`}
                >
                  {evidenceLabel}
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-1">
              <p className="font-bold text-[#111827]">Guidance</p>
              <p className="text-slate-700 whitespace-pre-wrap">
                {guidanceText || 'No guidance provided.'}
              </p>
            </div>

            <DirectiveClarificationBox clarification={data.open_clarification} />
            <DirectiveCancellationBox cancellationRequest={data.latest_cancellation_request} />

            <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3 space-y-1.5">
              <p className="font-bold text-[#111827]">Latest Progress</p>
              {latestProgress ? (
                <div className="space-y-1 text-[11px] text-slate-700">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="rounded-full bg-blue-100 px-2 py-0.5 font-extrabold text-blue-800">
                      {latestProgress.percentage != null ? `${latestProgress.percentage}%` : '—'}
                    </span>
                    {latestProgress.recorded_at && (
                      <span className="text-[10px] text-slate-500">
                        Recorded: {formatClarificationTimestamp(latestProgress.recorded_at)}
                      </span>
                    )}
                  </div>
                  <p>{latestProgress.work_summary || '—'}</p>
                  {latestProgress.next_action && (
                    <p className="text-slate-600">
                      <span className="font-semibold">Next Action:</span> {latestProgress.next_action}
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-[11px] text-slate-500">No progress updates recorded yet.</p>
              )}
            </div>

            <div className="space-y-2">
              <p className="font-bold text-[#111827]">
                Progress History ({progressHistory.length})
              </p>
              {progressHistory.length === 0 ? (
                <p className="text-[11px] text-slate-400">No progress history recorded yet.</p>
              ) : (
                <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1">
                  {progressHistory.map((entry, idx) => (
                    <div
                      key={entry?.id ?? entry?.history_id ?? `prog-${idx}`}
                      className="rounded-xl border border-slate-200 bg-slate-50/60 p-2.5 text-[11px] space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="font-bold text-[#111827]">
                          Progress: {entry?.percentage != null ? `${entry.percentage}%` : '—'}
                        </span>
                        {entry?.recorded_at && (
                          <span className="text-[10px] text-slate-500">
                            {formatClarificationTimestamp(entry.recorded_at)}
                          </span>
                        )}
                      </div>
                      <p className="text-slate-700">{entry?.work_summary || '—'}</p>
                      {entry?.next_action && (
                        <p className="text-slate-500">
                          <span className="font-semibold">Next Action:</span> {entry.next_action}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={onClose}
                className="rounded-full bg-[#111827] px-5 py-2 font-black text-white"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export default DirectiveDetailModal
