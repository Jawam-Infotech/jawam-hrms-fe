import { formatClarificationTimestamp } from '../../utils/hrOpsUtils.js'
import DirectiveCancellationBox from './DirectiveCancellationBox.jsx'

/**
 * Displays the current user's pending cancellation requests returned by
 * GET /hr-ops/cancellations/mine/ (E15). Strictly driven by `can_withdraw === true`
 * and an existing cancellation request `id`.
 */
function MyPendingCancellationsSection({
  items = [],
  isLoading = false,
  error = '',
  onRetry,
  onWithdraw,
  emptyMessage = 'No pending cancellation requests raised by you.',
}) {
  return (
    <div
      data-testid="my-pending-cancellations-section"
      className="rounded-2xl border border-[#e5e7eb] bg-white p-5 shadow-sm space-y-3"
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <h3 className="text-sm font-black text-[#111827]">
            My Pending Cancellation Requests ({items.length})
          </h3>
          <p className="text-[11px] text-[#6b7280]">
            Pending cancellation requests submitted by you, including reassigned directives or role changes.
          </p>
        </div>
      </div>

      {error ? (
        <div className="flex items-center justify-between rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700">
          <span>{error}</span>
          {onRetry && (
            <button type="button" onClick={onRetry} className="font-bold underline">
              Retry
            </button>
          )}
        </div>
      ) : isLoading && items.length === 0 ? (
        <p className="text-xs text-slate-500">Loading your pending cancellation requests...</p>
      ) : items.length === 0 ? (
        <p className="text-xs text-slate-400">{emptyMessage}</p>
      ) : (
        <div className="space-y-2.5">
          {items.map((req, idx) => {
            const canWithdrawRow = req?.can_withdraw === true && req?.id != null
            const requestedAtText = formatClarificationTimestamp(req?.requested_at)
            const directiveTitle =
              req?.directive_title ||
              (req?.directive_id != null ? `Directive #${req.directive_id}` : 'Directive')
            return (
              <div
                key={`mine-cancel-${req?.id ?? idx}`}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
                  <span className="font-bold text-[#111827]">{directiveTitle}</span>
                  {requestedAtText && (
                    <span className="text-[10px] text-slate-500">
                      Requested: {requestedAtText}
                    </span>
                  )}
                </div>
                <DirectiveCancellationBox
                  cancellationRequest={req}
                  actions={
                    canWithdrawRow && onWithdraw ? (
                      <button
                        type="button"
                        onClick={() => onWithdraw(req)}
                        className="rounded-full border border-amber-300 bg-amber-50 px-3.5 py-1 text-[11px] font-bold text-amber-800 hover:bg-amber-100 shrink-0"
                      >
                        Withdraw
                      </button>
                    ) : null
                  }
                />
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

export default MyPendingCancellationsSection
