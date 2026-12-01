import { useState, useMemo } from 'react'
import { CheckCircle2, XCircle, Clock, AlertCircle, RefreshCw, ChevronDown, ChevronUp } from 'lucide-react'
import { formatMinutes, calculateMinutesFromInstants } from '../../utils/timesheetUtils.js'
import TimesheetRejectionModal from './TimesheetRejectionModal.jsx'

export default function TLApprovalsQueue({
  queue = [],
  isLoading = false,
  error = null,
  onApprove,
  onReject,
  onRefresh,
  isDeciding = false,
  decisionError = null,
  isCEO = false,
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
    setRejectingItem(item)
  }

  const handleConfirmReject = async (submissionId, reason) => {
    const success = await onReject(submissionId, reason, rejectingItem)
    if (success) {
      setRejectingItem(null)
    }
  }

  const itemsList = useMemo(() => {
    return Array.isArray(queue) ? queue : []
  }, [queue])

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
              {itemsList.length} Pending
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {isCEO
              ? 'Review and verify daily timesheets for Team Leads reporting directly to you.'
              : 'Review and verify daily timesheets for direct reporting team members (SLA: 2 working days, TS-D-52).'}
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
      {isLoading && itemsList.length === 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center">
          <RefreshCw className="mx-auto h-6 w-6 animate-spin text-blue-600 mb-2" />
          <p className="text-sm font-semibold text-slate-600">Loading pending approvals...</p>
        </div>
      )}

      {/* Empty State */}
      {!isLoading && itemsList.length === 0 && (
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
        const isExpanded = !!expandedItems[item.id]
        const segments = item.segments || []
        const segmentsSumMinutes = segments.reduce((acc, seg) => {
          const segMins =
            seg.duration_minutes ??
            calculateMinutesFromInstants(seg.start_at, seg.end_at)
          return acc + (Number(segMins) || 0)
        }, 0)
        const totalMinutes =
          item.total_minutes && Number(item.total_minutes) > 0
            ? Number(item.total_minutes)
            : segmentsSumMinutes

        const employeeName =
          item.employee_name ||
          item.employee?.name ||
          item.user_name ||
          item.submitted_by_name ||
          (item.employee_id ? `Employee #${item.employee_id}` : 'Team Member')

        return (
          <div
            key={item.id}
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
                      CORRECTION REQUEST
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
                  {item.submitted_at && (
                    <>
                      <span>•</span>
                      <span>
                        Submitted:{' '}
                        {new Date(item.submitted_at).toLocaleTimeString('en-US', {
                          hour: 'numeric',
                          minute: '2-digit',
                          hour12: true,
                        })}
                      </span>
                    </>
                  )}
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
                  onClick={() => toggleExpand(item.id)}
                  className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
                >
                  {isExpanded ? 'Hide Details' : 'View Details'}
                  {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                </button>

                <button
                  type="button"
                  onClick={() => handleOpenReject(item)}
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
                      const projName =
                        seg.project_name ||
                        seg.project?.name ||
                        seg.project_title ||
                        (seg.category && seg.category !== 'PROJECT' ? seg.category : null) ||
                        (seg.project ? `Project #${typeof seg.project === 'object' ? seg.project.id : seg.project}` : 'Project')
                      const taskTitle =
                        seg.task_name ||
                        seg.task?.name ||
                        seg.task?.title ||
                        seg.task_title ||
                        (seg.task ? `Task #${typeof seg.task === 'object' ? seg.task.id : seg.task}` : '')
                      const durationMinutes =
                        seg.duration_minutes ??
                        calculateMinutesFromInstants(seg.start_at, seg.end_at)

                      return (
                        <div key={seg.id || seg.session_id || idx} className="p-3 text-xs flex items-center justify-between">
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-slate-800">
                                {projName}
                              </span>
                              {taskTitle && (
                                <span className="text-slate-600">• {taskTitle}</span>
                              )}
                            </div>
                            {seg.description && (
                              <p className="text-slate-500 text-[11px]">{seg.description}</p>
                            )}
                          </div>

                          <div className="flex items-center gap-3 shrink-0">
                            <span className="font-mono text-slate-500 text-[11px]">
                              {seg.start_at ? new Date(seg.start_at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : ''} -{' '}
                              {seg.end_at ? new Date(seg.end_at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : ''}
                            </span>
                            <span className="rounded-md bg-blue-100 px-2 py-0.5 font-bold text-blue-800 text-[11px]">
                              {formatMinutes(durationMinutes)}
                            </span>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )
      })}

      {/* Mandatory Rejection Modal */}
      <TimesheetRejectionModal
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
