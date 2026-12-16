import { useEffect, useState } from 'react'
import { AlertCircle, X } from 'lucide-react'

export default function TimesheetRejectionModal({
  isOpen,
  onClose,
  submission,
  onConfirmReject,
  isSubmitting = false,
  error = null,
}) {
  const [reason, setReason] = useState('')
  const [validationError, setValidationError] = useState('')

  useEffect(() => {
    if (!isOpen || !submission) return undefined
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !isSubmitting) {
        setReason('')
        setValidationError('')
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, submission, isSubmitting, onClose])

  if (!isOpen || !submission) return null

  const handleClose = () => {
    setReason('')
    setValidationError('')
    onClose()
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    if (!reason.trim()) {
      setValidationError('A specific rejection reason is mandatory (Register D-08, TS-D-49).')
      return
    }
    setValidationError('')
    onConfirmReject(submission.id, reason.trim())
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="rejection-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl border border-slate-100">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div>
            <h3 id="rejection-modal-title" className="text-lg font-bold text-[#111827]">
              Reject Timesheet Submission
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Employee: <span className="font-semibold text-slate-700">{submission.employee_name || `Employee #${submission.employee_id}`}</span> • Date: <span className="font-semibold text-slate-700">{submission.date || submission.local_date}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={isSubmitting}
            aria-label="Close rejection modal"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {(error || validationError) && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
            <span>{validationError || error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label htmlFor="rejection-reason" className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
              Rejection Reason <span className="text-red-500">*</span>
            </label>
            <textarea
              id="rejection-reason"
              rows={4}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value)
                if (validationError) setValidationError('')
              }}
              placeholder="State clear, actionable reasons why this timesheet cannot be approved (e.g. incorrect duration on Task #4, unlogged project work)..."
              disabled={isSubmitting}
              className="w-full rounded-xl border border-slate-200 p-3 text-sm text-[#111827] placeholder-slate-400 focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-500/20 disabled:bg-slate-50"
            />
            <p className="mt-1 text-[11px] text-slate-400">
              The employee will be notified and can edit work sessions before submitting a new version.
            </p>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={handleClose}
              disabled={isSubmitting}
              className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-xl bg-red-600 px-5 py-2 text-sm font-bold text-white shadow-sm hover:bg-red-700 transition disabled:opacity-50"
            >
              {isSubmitting ? 'Rejecting...' : 'Confirm Rejection'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
