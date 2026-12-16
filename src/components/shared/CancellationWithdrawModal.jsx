/**
 * Shared confirmation modal for withdrawing an E4 cancellation request.
 */
function CancellationWithdrawModal({
  target,
  reason,
  onReasonChange,
  error,
  isSubmitting,
  onClose,
  onSubmit,
}) {
  if (!target) return null

  const directiveTitle =
    target.directiveTitle ||
    target.directive_title ||
    (target.directive_id != null ? `Directive #${target.directive_id}` : 'Directive')
  const originalReason = target.originalReason ?? target.reason ?? ''

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-[28px] bg-white p-7 shadow-2xl">
        <div className="flex items-center justify-between border-b pb-3">
          <h3 className="text-base font-black text-[#111827]">Withdraw cancellation request</h3>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="text-slate-400 disabled:opacity-50"
          >
            ×
          </button>
        </div>
        <form onSubmit={onSubmit} className="mt-4 space-y-4 text-xs">
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-2.5 text-xs font-semibold text-red-700">
              {error}
            </div>
          )}
          <p className="font-semibold text-slate-700">{directiveTitle}</p>
          {originalReason && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-[11px] text-slate-700">
              <span className="font-semibold">Original Request Reason:</span> {originalReason}
            </div>
          )}
          <div>
            <label htmlFor="withdraw-cancellation-reason-input" className="block font-bold text-slate-700 mb-1">
              Withdrawal Reason *
            </label>
            <textarea
              id="withdraw-cancellation-reason-input"
              rows={3}
              value={reason}
              onChange={(e) => onReasonChange(e.target.value)}
              className="w-full rounded-xl border border-slate-300 p-2.5"
            />
          </div>
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="rounded-full border border-slate-200 px-4 py-2 font-bold text-slate-600 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !String(reason || '').trim()}
              className="rounded-full bg-[#2563eb] px-5 py-2 font-black text-white disabled:opacity-50"
            >
              {isSubmitting ? 'Submitting...' : 'Confirm'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default CancellationWithdrawModal
