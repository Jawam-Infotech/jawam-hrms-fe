import { getCancellationStatusMeta } from '../../utils/hrOpsUtils.js'

/**
 * Renders the latest `latest_cancellation_request` summary box for a directive
 * across HR and CEO views, keeping labels and reason visibility uniform.
 */
function DirectiveCancellationBox({ cancellationRequest, actions = null }) {
  if (!cancellationRequest || typeof cancellationRequest !== 'object') return null

  const hasExplicitStatus =
    typeof cancellationRequest.status === 'string' && cancellationRequest.status.trim() !== ''
  const meta = hasExplicitStatus ? getCancellationStatusMeta(cancellationRequest) : null
  const reasonText =
    typeof cancellationRequest.reason === 'string' ? cancellationRequest.reason.trim() : ''
  const decisionReasonText =
    typeof cancellationRequest.decision_reason === 'string'
      ? cancellationRequest.decision_reason.trim()
      : ''
  const withdrawalReasonText =
    typeof cancellationRequest.withdrawal_reason === 'string'
      ? cancellationRequest.withdrawal_reason.trim()
      : ''

  if (!meta && !reasonText && !decisionReasonText && !withdrawalReasonText && !actions) {
    return null
  }

  return (
    <div
      data-testid="directive-cancellation-box"
      className="mt-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 text-[11px] text-slate-700 space-y-1.5"
    >
      {(meta || actions) && (
        <div className="flex items-center justify-between gap-2 flex-wrap">
          {meta && (
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${meta.badgeClass}`}>
              {meta.label}
            </span>
          )}
          {actions && <div className="flex items-center gap-1.5 flex-wrap">{actions}</div>}
        </div>
      )}
      {reasonText && (
        <p>
          <span className="font-semibold">Reason:</span> {reasonText}
        </p>
      )}
      {decisionReasonText && (
        <p className="text-rose-800">
          <span className="font-semibold">Decision Reason:</span> {decisionReasonText}
        </p>
      )}
      {withdrawalReasonText && (
        <p className="text-slate-600">
          <span className="font-semibold">Withdrawal Reason:</span> {withdrawalReasonText}
        </p>
      )}
    </div>
  )
}

export default DirectiveCancellationBox
