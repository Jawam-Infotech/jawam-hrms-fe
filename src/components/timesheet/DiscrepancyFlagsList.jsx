import { useCallback, useEffect, useState } from 'react'
import { CheckCircle, Send } from 'lucide-react'
import { timesheetApi } from '../../services/api/index.js'
import { mapTimesheetApiError } from '../../utils/timesheetUtils.js'

/**
 * DiscrepancyFlagsList (Screen S7, TS-D-92, P5-A5, Contract §8.5 & §8.6)
 * - Read-only discrepancy flags list.
 * - Honest empty state when no flags exist.
 * - NO manual close button (flags close only by approved matching corrections).
 * - Option A Reconciliation request modal/action.
 */
export default function DiscrepancyFlagsList({ date = null }) {
  const [flags, setFlags] = useState([])
  const [isLoading, setIsLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState(null)

  // Reconciliation modal state
  const [reconcilingFlag, setReconcilingFlag] = useState(null)
  const [reconciliationReason, setReconciliationReason] = useState('')
  const [isSubmittingReconciliation, setIsSubmittingReconciliation] = useState(false)
  const [reconciliationFeedback, setReconciliationFeedback] = useState(null)

  const loadFlags = useCallback(async () => {
    setIsLoading(true)
    setErrorMsg(null)
    try {
      const params = date ? { local_date: date } : {}
      const res = await timesheetApi.getDiscrepancies(params)
      setFlags(Array.isArray(res) ? res : (res?.results || []))
    } catch (err) {
      const mapped = mapTimesheetApiError(err, 'Failed to load discrepancy flags')
      setErrorMsg(mapped.message)
      setFlags([])
    } finally {
      setIsLoading(false)
    }
  }, [date])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadFlags()
  }, [loadFlags])

  const handleOpenReconcile = (flag) => {
    setReconcilingFlag(flag)
    setReconciliationReason('')
    setReconciliationFeedback(null)
  }

  const handleSubmitReconciliation = async (e) => {
    e.preventDefault()
    if (!reconciliationReason.trim()) {
      setReconciliationFeedback({ type: 'error', message: 'Reason is required for reconciliation request.' })
      return
    }

    setIsSubmittingReconciliation(true)
    setReconciliationFeedback(null)
    try {
      await timesheetApi.createReconciliation({
        flag_id: reconcilingFlag.id,
        reason: reconciliationReason.trim(),
      })
      setReconciliationFeedback({
        type: 'success',
        message: 'Reconciliation request submitted for TL review (Option A).',
      })
      setTimeout(() => {
        setReconcilingFlag(null)
        loadFlags()
      }, 1200)
    } catch (err) {
      const mapped = mapTimesheetApiError(err, 'Failed to submit reconciliation request')
      setReconciliationFeedback({ type: 'error', message: mapped.message })
    } finally {
      setIsSubmittingReconciliation(false)
    }
  }

  const formatInstant = (isoStr) => {
    if (!isoStr) return '—'
    try {
      const d = new Date(isoStr)
      if (isNaN(d.getTime())) return isoStr
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true })
    } catch {
      return isoStr
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-bold text-slate-900">Attendance Discrepancy Flags</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Auto-detected when attendance corrections are applied after timesheet approval (TS-D-92).
          </p>
        </div>
        <button
          type="button"
          onClick={loadFlags}
          disabled={isLoading}
          className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
        >
          {isLoading ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
          {errorMsg}
        </div>
      )}

      {/* Honest Empty State (P5-A5, D-19) */}
      {!isLoading && flags.length === 0 && (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 p-8 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 mb-2">
            <CheckCircle className="h-6 w-6" />
          </div>
          <p className="text-sm font-bold text-slate-800">No Discrepancy Flags Detected</p>
          <p className="text-xs text-slate-500 mt-1 max-w-sm">
            Timesheet hours and recorded attendance logs are aligned with zero discrepancies.
          </p>
        </div>
      )}

      {/* Flags List */}
      <div className="space-y-3">
        {flags.map((flag) => {
          const isResolved = Boolean(flag.resolved_at)

          return (
            <div
              key={flag.id}
              className={`rounded-2xl border p-4 text-xs transition ${
                isResolved
                  ? 'border-slate-200 bg-slate-50/60 opacity-70'
                  : 'border-amber-200 bg-amber-50/40 shadow-xs'
              }`}
            >
              <div className="flex items-center justify-between flex-wrap gap-2 mb-2">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-900">Flag #{flag.id}</span>
                  <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                    {flag.local_date}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                      isResolved
                        ? 'bg-slate-200 text-slate-700'
                        : 'bg-amber-100 text-amber-800 border border-amber-300'
                    }`}
                  >
                    {isResolved ? 'RESOLVED' : 'UNRESOLVED'}
                  </span>
                </div>

                {!isResolved && (
                  <button
                    type="button"
                    onClick={() => handleOpenReconcile(flag)}
                    className="flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs font-bold text-amber-900 hover:bg-amber-100/60 transition"
                  >
                    <Send className="h-3 w-3" /> Request Reconciliation
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 py-2 border-t border-b border-slate-100 my-2">
                <div>
                  <span className="block text-[10px] uppercase font-bold text-slate-400">Affected Field</span>
                  <span className="font-semibold text-slate-800">{flag.affected_field || 'N/A'}</span>
                </div>
                <div>
                  <span className="block text-[10px] uppercase font-bold text-slate-400">Original Time</span>
                  <span className="font-mono text-slate-700">{formatInstant(flag.original_instant)}</span>
                </div>
                <div>
                  <span className="block text-[10px] uppercase font-bold text-slate-400">Corrected Time</span>
                  <span className="font-mono font-bold text-slate-900">{formatInstant(flag.corrected_instant)}</span>
                </div>
                <div>
                  <span className="block text-[10px] uppercase font-bold text-slate-400">Source Side</span>
                  <span className="font-semibold text-slate-700">{flag.side || 'CORRECTED'}</span>
                </div>
              </div>

              <p className="text-slate-600 font-normal">
                {flag.description || 'Attendance log correction detected after timesheet approval.'}
              </p>
            </div>
          )
        })}
      </div>

      {/* Option A Reconciliation Modal */}
      {reconcilingFlag && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h4 className="text-base font-bold text-slate-900">Request Reconciliation (Option A)</h4>
            <p className="text-xs text-slate-500 mt-1">
              Submit an explanation for Flag #{reconcilingFlag.id} ({reconcilingFlag.local_date}).
              Approved reconciliations do not alter timesheets (TS-D-92).
            </p>

            {reconciliationFeedback && (
              <div
                className={`mt-3 rounded-xl p-3 text-xs ${
                  reconciliationFeedback.type === 'success'
                    ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border border-red-200 bg-red-50 text-red-800'
                }`}
              >
                {reconciliationFeedback.message}
              </div>
            )}

            <form onSubmit={handleSubmitReconciliation} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Reason / Context <span className="text-red-500">*</span>
                </label>
                <textarea
                  rows={3}
                  value={reconciliationReason}
                  onChange={(e) => setReconciliationReason(e.target.value)}
                  placeholder="Explain why the attendance modification does not require changing your timesheet..."
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs text-slate-900 focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setReconcilingFlag(null)}
                  disabled={isSubmittingReconciliation}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingReconciliation}
                  className="rounded-xl bg-amber-600 px-5 py-2 text-xs font-bold text-white hover:bg-amber-700 disabled:bg-amber-400 transition"
                >
                  {isSubmittingReconciliation ? 'Submitting...' : 'Submit Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
