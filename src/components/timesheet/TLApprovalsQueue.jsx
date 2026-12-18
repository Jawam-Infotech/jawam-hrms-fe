import { useState, useMemo } from 'react'
import { CheckCircle2, XCircle, Clock, AlertCircle, RefreshCw, ChevronDown, ChevronUp } from 'lucide-react'
import {
  formatMinutes,
  calculateMinutesFromInstants,
  canDecideTimesheetReviewItem,
  formatInstantTime,
  formatInstantRange,
  getDateKeyInTimezone,
  isValidTimesheetTimezone,
} from '../../utils/timesheetUtils.js'
import TimesheetRejectionModal from './TimesheetRejectionModal.jsx'

function formatQueueTimestamp(iso, timeZone) {
  if (!iso || !isValidTimesheetTimezone(timeZone)) return '—'
  const datePart = getDateKeyInTimezone(iso, timeZone) || String(iso).slice(0, 10)
  const timePart = formatInstantTime(iso, timeZone)
  return timePart ? `${datePart} ${timePart}` : datePart
}

const CHANGE_TYPE_BADGE_CLASSES = {
  ADDED: 'bg-emerald-100 text-emerald-800 border border-emerald-200',
  CHANGED: 'bg-amber-100 text-amber-800 border border-amber-200',
  REMOVED: 'bg-red-100 text-red-800 border border-red-200',
  CARRIED: 'bg-slate-200 text-slate-700 border border-slate-300',
}

function getQueueItemKey(item) {
  return item?.isCorrection ? `correction-${item.id}` : `submission-${item.id}`
}

export default function TLApprovalsQueue({
  queue = [],
  reconciliations = [],
  userNamesById = {},
  isLoading = false,
  error = null,
  onApprove,
  onReject,
  onApproveReconciliation,
  onRejectReconciliation,
  onRefresh,
  onClearDecisionError,
  isDeciding = false,
  decisionError = null,
  isCEO = false,
  companyTimezone = null,
  correctionSlaDays = 2,
}) {
  const [rejectingItem, setRejectingItem] = useState(null)
  const [expandedItems, setExpandedItems] = useState({})

  const toggleExpand = (id) => {
    setExpandedItems((prev) => ({
      ...prev,
      [id]: !prev[id],
    }))
  }

  const handleOpenReject = (item) => {
    onClearDecisionError?.()
    setRejectingItem(item)
  }

  const handleConfirmReject = async (submissionId, reason) => {
    const success = rejectingItem?.isReconciliation
      ? await onRejectReconciliation?.(submissionId, reason, rejectingItem)
      : await onReject(submissionId, reason, rejectingItem)
    if (success) {
      setRejectingItem(null)
    }
  }

  const itemsList = useMemo(() => {
    return Array.isArray(queue) ? queue : []
  }, [queue])

  const recList = useMemo(() => {
    if (isCEO) return []
    return Array.isArray(reconciliations) ? reconciliations : []
  }, [reconciliations, isCEO])

  const totalPendingCount = itemsList.length + recList.length

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-xl font-bold text-[#111827]">
              {isCEO ? 'Team Lead Approvals Queue' : 'Timesheet Approvals Queue'}
            </h2>
            <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-bold text-blue-800">
              {totalPendingCount} Pending
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {isCEO
              ? 'Review and verify daily timesheets for Team Leads reporting directly to you.'
              : `Review and verify daily timesheets for direct reporting team members (SLA: ${correctionSlaDays || 2} working days, TS-D-52).`}
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isLoading}
          className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          Refresh Queue
        </button>
      </div>

      {/* Decision Error Alert */}
      {decisionError && (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-xs font-semibold text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
          <span>{decisionError}</span>
        </div>
      )}

      {/* Main Queue Error */}
      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-xs font-semibold text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      {/* Loading Skeleton */}
      {isLoading && totalPendingCount === 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center">
          <RefreshCw className="mx-auto h-6 w-6 animate-spin text-blue-600 mb-2" />
          <p className="text-sm font-semibold text-slate-600">Loading pending approvals...</p>
        </div>
      )}

      {/* Empty State */}
      {!isLoading && totalPendingCount === 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center">
          <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-500 mb-3" />
          <h3 className="text-base font-bold text-[#111827]">Approvals Queue is Clear</h3>
          <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
            There are no pending timesheets awaiting your review right now.
          </p>
        </div>
      )}

      {/* Queue Items */}
      {itemsList.map((item) => {
        const itemKey = getQueueItemKey(item)
        const isExpanded = !!expandedItems[itemKey]
        const segments = item.segments || []
        const segmentsSumMinutes = segments.reduce((acc, seg) => {
          if (item.isCorrection && String(seg.change_type || '').toUpperCase() === 'REMOVED') {
            return acc
          }
          const segMins =
            seg.duration_minutes ??
            calculateMinutesFromInstants(seg.start_at, seg.end_at)
          return acc + (Number(segMins) || 0)
        }, 0)
        const totalMinutes =
          item.total_minutes != null && !Number.isNaN(Number(item.total_minutes))
            ? Number(item.total_minutes)
            : segmentsSumMinutes

        const resolvedFullName = [item.first_name, item.last_name]
          .map((v) => String(v || '').trim())
          .filter(Boolean)
          .join(' ')
        const employeeName =
          (typeof item.employee_name === 'string' && item.employee_name.trim()) ||
          resolvedFullName ||
          (typeof item.username === 'string' && item.username.trim()) ||
          item.employee?.name ||
          item.employee?.username ||
          item.user_name ||
          item.submitted_by_name ||
          userNamesById[String(item.employee_id)] ||
          (item.employee_id ? `Employee #${item.employee_id}` : 'Team Member')

        const showDecisionButtons = item.isCorrection ? canDecideTimesheetReviewItem(item) : true

        return (
          <div
            key={itemKey}
            className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:border-slate-300"
          >
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-base font-black text-[#111827]">
                    {employeeName}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700">
                    v{item.version || (item.isCorrection ? 'Corr' : 1)}
                  </span>
                  {item.isCorrection ? (
                    <span className="rounded-full bg-purple-100 px-2.5 py-0.5 text-[11px] font-bold text-purple-800">
                      {item.backendStatus && item.backendStatus !== 'PENDING'
                        ? `CORRECTION (${item.backendStatus})`
                        : 'CORRECTION REQUEST'}
                    </span>
                  ) : (
                    <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                      {item.status || 'SUBMITTED'}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-4 text-xs text-slate-500">
                  <span>
                    Date: <strong className="text-slate-700">{item.date || item.local_date}</strong>
                  </span>
                  <span>•</span>
                  <span className="flex items-center gap-1 font-semibold text-blue-600">
                    <Clock className="h-3.5 w-3.5" />
                    {formatMinutes(totalMinutes)} Logged
                  </span>
                </div>

                {item.isCorrection && item.reason && (
                  <p className="text-xs text-purple-950 bg-purple-50/80 rounded-xl p-2.5 mt-2 border border-purple-200">
                    <strong className="font-bold text-purple-900">Correction Reason:</strong> &ldquo;{item.reason}&rdquo;
                  </p>
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => toggleExpand(itemKey)}
                  className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
                >
                  {isExpanded ? 'Hide Details' : 'View Details'}
                  {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                </button>

                {showDecisionButtons ? (
                  <>
                    <button
                      type="button"
                      onClick={() => handleOpenReject({ ...item, employee_name: employeeName })}
                      disabled={isDeciding}
                      className="flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-xs font-bold text-red-700 hover:bg-red-100 transition disabled:opacity-50"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Reject
                    </button>

                    <button
                      type="button"
                      onClick={() => onApprove(item.id, item)}
                      disabled={isDeciding}
                      className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 transition disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {item.isCorrection ? 'Approve Correction' : 'Approve Day'}
                    </button>
                  </>
                ) : (
                  <span className="rounded-full border border-slate-200 bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600">
                    View Only
                  </span>
                )}
              </div>
            </div>

            {/* Expandable Segments List */}
            {isExpanded && (
              <div className="mt-4 pt-4 border-t border-slate-100 space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Logged Work Sessions ({segments.length})
                </h4>

                {segments.length === 0 ? (
                  <p className="text-xs text-slate-400 italic">No breakdown segments attached.</p>
                ) : (
                  <div className="divide-y divide-slate-100 rounded-xl border border-slate-100 bg-slate-50/50">
                    {segments.map((seg, idx) => {
                      const changeType = seg.change_type ? String(seg.change_type).toUpperCase() : null
                      const isRemoved = changeType === 'REMOVED'
                      const badgeCls = changeType ? (CHANGE_TYPE_BADGE_CLASSES[changeType] || CHANGE_TYPE_BADGE_CLASSES.CARRIED) : ''
                      const projName =
                        seg.project_name ||
                        seg.project?.name ||
                        seg.project_title ||
                        (seg.category && seg.category !== 'PROJECT' ? seg.category : null) ||
                        (seg.project ? `Project #${typeof seg.project === 'object' ? seg.project.id : seg.project}` : (isRemoved && seg.original_session_id ? `Session #${seg.original_session_id}` : 'Project'))
                      const taskTitle =
                        seg.task_name ||
                        seg.task?.name ||
                        seg.task?.title ||
                        seg.task_title ||
                        (seg.task ? `Task #${typeof seg.task === 'object' ? seg.task.id : seg.task}` : '')
                      const durationMinutes =
                        seg.duration_minutes ??
                        calculateMinutesFromInstants(seg.start_at, seg.end_at)
                      const cardZone = seg.timezone_name || companyTimezone
                      const timeRange = formatInstantRange(seg.start_at, seg.end_at, cardZone)
                      const origRange =
                        seg.original_start_at && seg.original_end_at
                          ? formatInstantRange(seg.original_start_at, seg.original_end_at, cardZone)
                          : ''
                      const origProj = seg.original_project_name || seg.original_project_title || ''
                      const origTask = seg.original_task_name || seg.original_task_title || ''

                      return (
                        <div
                          key={seg.id || seg.session_id || `${itemKey}-seg-${idx}`}
                          className={`p-3 text-xs flex items-center justify-between gap-3 ${isRemoved ? 'bg-red-50/40 opacity-75' : ''}`}
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              {item.isCorrection && changeType && (
                                <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${badgeCls}`}>
                                  {changeType}
                                </span>
                              )}
                              <span className={`font-bold text-slate-800 ${isRemoved ? 'line-through text-red-700' : ''}`}>
                                {projName}
                              </span>
                              {taskTitle && (
                                <span className={`text-slate-600 ${isRemoved ? 'line-through' : ''}`}>• {taskTitle}</span>
                              )}
                            </div>

                            {changeType === 'CHANGED' && (origProj || origTask || origRange || seg.original_description) && (
                              <p className="text-[11px] text-amber-800 bg-amber-50/80 border border-amber-200 rounded px-2 py-0.5">
                                <span className="font-semibold">Original:</span>{' '}
                                {[origProj, origTask, origRange, seg.original_description].filter(Boolean).join(' • ')}
                              </p>
                            )}

                            {seg.description && (
                              <p className="text-slate-500 text-[11px]">{seg.description}</p>
                            )}
                          </div>

                          <div className="flex items-center gap-3 shrink-0">
                            {timeRange && (
                              <span className={`font-mono text-slate-500 text-[11px] ${isRemoved ? 'line-through' : ''}`}>
                                {timeRange}
                              </span>
                            )}
                            <span className="rounded-md bg-blue-100 px-2 py-0.5 font-bold text-blue-800 text-[11px]">
                              {formatMinutes(durationMinutes)}
                            </span>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}

                {item.isCorrection && Array.isArray(item.break_entries) && item.break_entries.length > 0 && (
                  <div className="pt-2 space-y-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Break Reference Entries ({item.break_entries.length})
                    </h4>
                    <div className="divide-y divide-slate-100 rounded-xl border border-amber-200 bg-amber-50/40">
                      {item.break_entries.map((be, bIdx) => {
                        const beType = String(be.change_type || '').toUpperCase()
                        const badgeCls = CHANGE_TYPE_BADGE_CLASSES[beType] || CHANGE_TYPE_BADGE_CLASSES.CARRIED
                        const breakRange =
                          be.original_break_start && be.original_break_end
                            ? formatInstantRange(be.original_break_start, be.original_break_end, companyTimezone)
                            : ''
                        return (
                          <div
                            key={`break-ref-${be.source_break_session_id || bIdx}`}
                            className="p-2.5 text-xs flex items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-2 flex-wrap">
                              {beType && (
                                <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${badgeCls}`}>
                                  {beType}
                                </span>
                              )}
                              <span className="font-semibold text-slate-800">
                                Attendance BreakSession #{be.source_break_session_id}
                              </span>
                            </div>
                            {breakRange && (
                              <span className="font-mono text-[11px] text-slate-600">{breakRange}</span>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )
      })}

      {/* Pending Reconciliations for TL (H-05) */}
      {!isCEO && recList.length > 0 && (
        <div className="space-y-3 pt-2">
          <div className="rounded-2xl border border-amber-200 bg-amber-50/60 px-5 py-3">
            <h3 className="text-sm font-bold text-amber-950">
              Pending Reconciliation Requests ({recList.length})
            </h3>
            <p className="text-[11px] text-amber-800 mt-0.5">
              Approving a reconciliation updates the request and audit log only; it does not modify Timesheet records or close discrepancy flags.
            </p>
          </div>

          {recList.map((rec) => {
            const empName =
              rec.employee_name ||
              userNamesById[String(rec.employee_id)] ||
              (rec.employee_id ? `Employee #${rec.employee_id}` : 'Team Member')
            const canDecideRec = canDecideTimesheetReviewItem(rec)

            return (
              <div
                key={`reconciliation-${rec.id}`}
                className="rounded-2xl border border-amber-200 bg-white p-5 shadow-sm flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-base font-black text-[#111827]">{empName}</span>
                    <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                      RECONCILIATION #{rec.id}
                    </span>
                    {rec.status && rec.status !== 'PENDING' && (
                      <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-bold text-slate-700">
                        {rec.status}
                      </span>
                    )}
                    {rec.discrepancy_flag_id && (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                        Flag #{rec.discrepancy_flag_id}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500">
                    Date: <strong className="text-slate-700">{rec.local_date}</strong>
                    {rec.requested_at && (
                      <>
                        <span> • </span>
                        <span>
                          Requested: {formatQueueTimestamp(rec.requested_at, companyTimezone)}
                        </span>
                      </>
                    )}
                    {rec.decided_at && (
                      <>
                        <span> • </span>
                        <span>
                          Decided: {formatQueueTimestamp(rec.decided_at, companyTimezone)}
                        </span>
                      </>
                    )}
                  </p>
                  {rec.reason && (
                    <p className="text-xs text-slate-700 bg-slate-50 rounded-xl p-2.5 mt-1.5 border border-slate-200">
                      <strong className="font-semibold">Explanation:</strong> {rec.reason}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  {canDecideRec ? (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          handleOpenReject({
                            ...rec,
                            isReconciliation: true,
                            employee_name: empName,
                          })
                        }
                        disabled={isDeciding}
                        className="flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-xs font-bold text-red-700 hover:bg-red-100 transition disabled:opacity-50"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Reject
                      </button>
                      <button
                        type="button"
                        onClick={() => onApproveReconciliation?.(rec.id, rec)}
                        disabled={isDeciding}
                        className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 transition disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Approve Reconciliation
                      </button>
                    </>
                  ) : (
                    <span className="rounded-full border border-slate-200 bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600">
                      View Only
                    </span>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Mandatory Rejection Modal */}
      <TimesheetRejectionModal
        key={rejectingItem ? `${getQueueItemKey(rejectingItem)}-${rejectingItem.isReconciliation ? 'rec' : 'item'}` : 'closed'}
        isOpen={!!rejectingItem}
        onClose={() => setRejectingItem(null)}
        submission={rejectingItem}
        onConfirmReject={handleConfirmReject}
        isSubmitting={isDeciding}
        error={decisionError}
      />
    </div>
  )
}
