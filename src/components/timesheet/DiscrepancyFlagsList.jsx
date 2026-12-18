import { useCallback, useEffect, useRef, useState } from 'react'
import { Calendar, CheckCircle, Send } from 'lucide-react'
import { timesheetApi } from '../../services/api/index.js'
import {
  formatInstantTime,
  getDateKeyInTimezone,
  getTimesheetErrorMessage,
  isValidTimesheetTimezone,
  mapTimesheetApiError,
} from '../../utils/timesheetUtils.js'

function formatFlagRecTimestamp(iso, timeZone) {
  if (!iso || !isValidTimesheetTimezone(timeZone)) return '—'
  const datePart = getDateKeyInTimezone(iso, timeZone) || String(iso).slice(0, 10)
  const timePart = formatInstantTime(iso, timeZone)
  return timePart ? `${datePart} ${timePart}` : datePart
}

/**
 * DiscrepancyFlagsList (Screen S7, TS-D-92, P5-A5, Contract §8.5 & §8.6)
 * - Read-only discrepancy flags list.
 * - Independent local_date filter (with option to view all dates).
 * - Honest empty state when no flags exist.
 * - NO manual close button (flags close only by approved matching corrections).
 * - Option A Reconciliation request modal/action (owner-only, hidden when pending).
 */
export default function DiscrepancyFlagsList({ date = null, currentUser = null, companyTimezone = null }) {
  const [prevPropDate, setPrevPropDate] = useState(date)
  const [filterDate, setFilterDate] = useState(date || '')
  if (date !== prevPropDate) {
    setPrevPropDate(date)
    setFilterDate(date || '')
  }
  const [flags, setFlags] = useState([])
  const [reconciliationsByFlag, setReconciliationsByFlag] = useState({})
  const [isLoading, setIsLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState(null)

  // Reconciliation modal state
  const [reconcilingFlag, setReconcilingFlag] = useState(null)
  const [reconciliationReason, setReconciliationReason] = useState('')
  const [isSubmittingReconciliation, setIsSubmittingReconciliation] = useState(false)
  const [reconciliationFeedback, setReconciliationFeedback] = useState(null)

  const [reloadTick, setReloadTick] = useState(0)
  const closeTimerRef = useRef(null)
  const isMountedRef = useRef(true)
  const isSubmittingReconciliationRef = useRef(false)

  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current)
        closeTimerRef.current = null
      }
    }
  }, [])

  useEffect(() => {
    if (!reconcilingFlag) return undefined
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !isSubmittingReconciliationRef.current) {
        setReconcilingFlag(null)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [reconcilingFlag])

  const loadFlags = useCallback(() => {
    setIsLoading(true)
    setReloadTick((t) => t + 1)
  }, [])

  const handleFilterDateChange = (nextDate) => {
    setIsLoading(true)
    setFilterDate(nextDate)
  }

  useEffect(() => {
    let isMounted = true
    const params = filterDate ? { local_date: filterDate } : {}
    Promise.all([
      timesheetApi.getDiscrepancies(params),
      typeof timesheetApi.getReconciliations === 'function'
        ? timesheetApi.getReconciliations(params).catch(() => [])
        : Promise.resolve([]),
    ])
      .then(([res, recRes]) => {
        if (!isMounted) return
        setErrorMsg(null)
        setFlags(Array.isArray(res) ? res : (res?.results || []))
        const recList = Array.isArray(recRes) ? recRes : (recRes?.results || [])
        const byFlag = {}
        recList.forEach((rec) => {
          const fId = rec.discrepancy_flag_id ?? rec.flag_id
          if (fId == null) return
          const existing = byFlag[fId]
          if (!existing || (rec.status === 'PENDING' && existing.status !== 'PENDING') || (rec.id || 0) > (existing.id || 0)) {
            byFlag[fId] = rec
          }
        })
        setReconciliationsByFlag(byFlag)
      })
      .catch((err) => {
        if (isMounted) {
          setErrorMsg(getTimesheetErrorMessage(err, 'Failed to load discrepancy flags'))
          setFlags([])
          setReconciliationsByFlag({})
        }
      })
      .finally(() => {
        if (isMounted) {
          setIsLoading(false)
        }
      })

    return () => {
      isMounted = false
    }
  }, [filterDate, reloadTick])

  const handleOpenReconcile = (flag) => {
    setReconcilingFlag(flag)
    setReconciliationReason('')
    setReconciliationFeedback(null)
  }

  const handleSubmitReconciliation = async (e) => {
    e.preventDefault()
    if (isSubmittingReconciliationRef.current || !reconcilingFlag) return
    if (!reconciliationReason.trim()) {
      setReconciliationFeedback({ type: 'error', message: 'Reason is required for reconciliation request.' })
      return
    }

    isSubmittingReconciliationRef.current = true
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
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current)
      }
      closeTimerRef.current = setTimeout(() => {
        closeTimerRef.current = null
        if (!isMountedRef.current) return
        setReconcilingFlag(null)
        void loadFlags()
      }, 1200)
    } catch (err) {
      const mapped = mapTimesheetApiError(err, 'Failed to submit reconciliation request')
      if (mapped.code === 'pending_exists') {
        setReconciliationFeedback({
          type: 'error',
          message: 'A reconciliation request is already pending for this discrepancy flag.',
        })
        void loadFlags()
      } else {
        setReconciliationFeedback({
          type: 'error',
          message: getTimesheetErrorMessage(err, 'Failed to submit reconciliation request'),
        })
      }
    } finally {
      isSubmittingReconciliationRef.current = false
      setIsSubmittingReconciliation(false)
    }
  }

  const curRole = String(currentUser?.role || '').trim().toUpperCase()
  const isPrivilegedViewer = curRole === 'CEO' || curRole === 'HR'

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-base font-bold text-slate-900">Attendance Discrepancy Flags</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Auto-detected when attendance corrections are applied after timesheet approval (TS-D-92).
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1">
            <Calendar className="h-3.5 w-3.5 text-slate-400" />
            <input
              type="date"
              aria-label="Discrepancy filter date"
              value={filterDate}
              onChange={(e) => handleFilterDateChange(e.target.value)}
              className="text-xs font-semibold text-slate-700 focus:outline-none"
            />
          </div>
          {filterDate && (
            <button
              type="button"
              onClick={() => handleFilterDateChange('')}
              className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition"
            >
              All Dates
            </button>
          )}
          <button
            type="button"
            onClick={loadFlags}
            disabled={isLoading}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
          >
            {isLoading ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>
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
          const linkedRec = reconciliationsByFlag[flag.id] || null
          const recStatus = String(
            linkedRec?.status || flag.reconciliation_status || flag.latest_reconciliation_status || ''
          ).toUpperCase()
          const isOwner =
            flag.employee_id != null && currentUser?.id != null
              ? String(flag.employee_id) === String(currentUser.id)
              : !isPrivilegedViewer
          const hasPendingReconciliation = Boolean(
            flag.has_pending_reconciliation ||
              flag.pending_reconciliation ||
              recStatus === 'PENDING' ||
              flag.open_reconciliation
          )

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
                  {hasPendingReconciliation && !isResolved && (
                    <span className="rounded-full bg-purple-100 border border-purple-200 px-2.5 py-0.5 text-[10px] font-bold text-purple-800">
                      RECONCILIATION PENDING
                    </span>
                  )}
                  {!hasPendingReconciliation && (recStatus === 'APPROVED' || recStatus === 'REJECTED') && (
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                        recStatus === 'APPROVED'
                          ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                          : 'bg-red-100 text-red-800 border border-red-200'
                      }`}
                    >
                      RECONCILIATION {recStatus}
                    </span>
                  )}
                </div>

                {!isResolved && isOwner && !hasPendingReconciliation && (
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
                  <span className="font-mono text-slate-700">{formatInstantTime(flag.original_instant, companyTimezone) || '—'}</span>
                </div>
                <div>
                  <span className="block text-[10px] uppercase font-bold text-slate-400">Corrected Time</span>
                  <span className="font-mono font-bold text-slate-900">{formatInstantTime(flag.corrected_instant, companyTimezone) || '—'}</span>
                </div>
                <div>
                  <span className="block text-[10px] uppercase font-bold text-slate-400">Source Side</span>
                  <span className="font-semibold text-slate-700">{flag.side || '—'}</span>
                </div>
              </div>

              {(flag.source_attendance_id != null ||
                flag.source_break_session_id != null ||
                flag.source_log_id != null ||
                flag.timesheet_session_id != null ||
                flag.approved_submission_id != null ||
                flag.resolved_by_correction_id != null) && (
                <div className="flex flex-wrap gap-2 text-[11px] text-slate-600 mb-2">
                  {flag.source_attendance_id != null && (
                    <span className="rounded bg-white px-2 py-0.5 border border-slate-200">
                      Attendance #{flag.source_attendance_id}
                    </span>
                  )}
                  {flag.source_break_session_id != null && (
                    <span className="rounded bg-white px-2 py-0.5 border border-slate-200 font-semibold text-slate-800">
                      BreakSession #{flag.source_break_session_id}
                    </span>
                  )}
                  {flag.source_log_id != null && (
                    <span className="rounded bg-white px-2 py-0.5 border border-slate-200">
                      Log #{flag.source_log_id}
                    </span>
                  )}
                  {flag.timesheet_session_id != null && (
                    <span className="rounded bg-white px-2 py-0.5 border border-slate-200">
                      Timesheet Session #{flag.timesheet_session_id}
                    </span>
                  )}
                  {flag.approved_submission_id != null && (
                    <span className="rounded bg-white px-2 py-0.5 border border-slate-200">
                      Submission #{flag.approved_submission_id}
                    </span>
                  )}
                  {flag.resolved_by_correction_id != null && (
                    <span className="rounded bg-emerald-50 px-2 py-0.5 border border-emerald-200 text-emerald-800">
                      Resolved by Correction #{flag.resolved_by_correction_id}
                    </span>
                  )}
                </div>
              )}

              <p className="text-slate-600 font-normal">
                {flag.description || 'Attendance log correction detected after timesheet approval.'}
              </p>

              {linkedRec && (
                <div className="mt-2 rounded-xl border border-slate-200 bg-white/80 p-2.5 text-[11px] text-slate-700 space-y-0.5">
                  <p>
                    <span className="font-bold">Reconciliation #{linkedRec.id} ({recStatus}):</span>{' '}
                    {linkedRec.reason}
                  </p>
                  {(linkedRec.requested_at || linkedRec.decided_at) && (
                    <p className="text-[10px] text-slate-500">
                      {linkedRec.requested_at && (
                        <span>
                          Requested: {formatFlagRecTimestamp(linkedRec.requested_at, companyTimezone)}
                        </span>
                      )}
                      {linkedRec.requested_at && linkedRec.decided_at && <span> • </span>}
                      {linkedRec.decided_at && (
                        <span>
                          Decided: {formatFlagRecTimestamp(linkedRec.decided_at, companyTimezone)}
                        </span>
                      )}
                    </p>
                  )}
                  {linkedRec.decision_reason && (
                    <p className="text-slate-600">
                      <span className="font-semibold">Reviewer Note:</span> {linkedRec.decision_reason}
                    </p>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* Option A Reconciliation Modal */}
      {reconcilingFlag && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reconciliation-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h4 id="reconciliation-modal-title" className="text-base font-bold text-slate-900">
              Request Reconciliation (Option A)
            </h4>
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
                <label htmlFor="reconciliation-reason" className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Reason / Context <span className="text-red-500">*</span>
                </label>
                <textarea
                  id="reconciliation-reason"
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
