import { useState } from 'react'
import {
  buildProjectRequestPatchPayload,
  isClarifyingProjectRequestStatus,
  isPendingProjectRequestStatus,
  isTerminalProjectRequestStatus,
  isValidIsoDateString,
} from '../../../utils/projectRequestUtils.js'

function createInitialFormData(initialData) {
  if (!initialData) {
    return {
      projectName: '',
      description: '',
      proposedStartDate: '',
      proposedTargetEndDate: '',
      justification: '',
    }
  }

  return {
    projectName: initialData.name || initialData.projectName || initialData.project_name || '',
    description: initialData.description || '',
    proposedStartDate: initialData.proposed_start_date || initialData.proposedStartDate || '',
    proposedTargetEndDate:
      initialData.proposed_end_date ||
      initialData.proposed_target_end_date ||
      initialData.proposedTargetEndDate ||
      '',
    justification: initialData.business_justification || initialData.justification || '',
  }
}

function TLProjectRequestForm({
  onClose,
  onSubmitRequest,
  onSaveEditRequest,
  initialData,
  isSubmitting,
  apiError,
}) {
  const [formData, setFormData] = useState(() => createInitialFormData(initialData))
  const [errors, setErrors] = useState({})
  const [localError, setLocalError] = useState('')

  const isEditingExisting = Boolean(initialData?.id)
  const isClarifying = isEditingExisting && isClarifyingProjectRequestStatus(initialData?.status)
  const isPending = isEditingExisting && isPendingProjectRequestStatus(initialData?.status)
  const isTerminal = isEditingExisting && isTerminalProjectRequestStatus(initialData?.status)
  const canEdit = !isEditingExisting || isPending || isClarifying
  const isReadOnly = !canEdit

  const handleChange = (e) => {
    const { name, value } = e.target
    setFormData((prev) => ({ ...prev, [name]: value }))
    setLocalError('')
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: '' }))
  }

  const validate = () => {
    const newErrors = {}
    if (!formData.projectName.trim()) {
      newErrors.projectName = 'Project name is required'
    } else if (formData.projectName.trim().length > 150) {
      newErrors.projectName = 'Project name cannot exceed 150 characters'
    }
    if (!formData.description.trim()) {
      newErrors.description = 'Description is required'
    }
    if (!formData.proposedStartDate) {
      newErrors.proposedStartDate = 'Proposed start date is mandatory'
    } else if (!isValidIsoDateString(formData.proposedStartDate)) {
      newErrors.proposedStartDate = 'Proposed start date must be in YYYY-MM-DD format'
    }
    if (!formData.proposedTargetEndDate) {
      newErrors.proposedTargetEndDate = 'Proposed target end date is mandatory'
    } else if (!isValidIsoDateString(formData.proposedTargetEndDate)) {
      newErrors.proposedTargetEndDate = 'Proposed target end date must be in YYYY-MM-DD format'
    }
    if (
      formData.proposedStartDate &&
      formData.proposedTargetEndDate &&
      isValidIsoDateString(formData.proposedStartDate) &&
      isValidIsoDateString(formData.proposedTargetEndDate) &&
      formData.proposedTargetEndDate < formData.proposedStartDate
    ) {
      newErrors.proposedTargetEndDate = 'Proposed end date cannot be earlier than proposed start date'
    }
    if (!formData.justification.trim()) {
      newErrors.justification = 'Business justification is required'
    }
    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }

  const getCanonicalValues = () => ({
    name: formData.projectName.trim(),
    description: formData.description.trim(),
    proposed_start_date: formData.proposedStartDate,
    proposed_end_date: formData.proposedTargetEndDate,
    business_justification: formData.justification.trim(),
  })

  const handlePatchSave = () => {
    if (!canEdit || !isEditingExisting || isSubmitting) return
    setLocalError('')
    if (!validate()) return

    const patchPayload = buildProjectRequestPatchPayload(initialData, getCanonicalValues())
    if (Object.keys(patchPayload).length === 0) {
      setLocalError('Please modify at least one field before saving changes.')
      return
    }

    if (onSaveEditRequest) {
      onSaveEditRequest(initialData.id, patchPayload)
    }
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    if (!canEdit || isSubmitting) return
    setLocalError('')

    // When editing a PENDING_CEO_APPROVAL request, submit performs partial PATCH (TS-D-77).
    if (isPending && onSaveEditRequest) {
      handlePatchSave()
      return
    }

    if (!validate()) return
    const canonical = getCanonicalValues()

    if (onSubmitRequest) {
      onSubmitRequest({
        ...canonical,
        requestId: initialData?.id || null,
        isResubmit: isClarifying,
      })
    }
  }

  const displayError = localError || apiError

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
      <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-[28px] bg-white p-8 shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#f1f5f9] pb-4">
          <div>
            <h2 className="text-[20px] font-black text-[#111827]">
              {isEditingExisting ? 'Edit Project Creation Request' : 'Request Project Creation'}
            </h2>
            <p className="text-xs text-[#6b7280] mt-1">
              {isClarifying
                ? 'Update scope or dates via PATCH or resubmit directly for CEO review'
                : isPending
                ? 'Update proposed dates and project scope while awaiting CEO decision'
                : isTerminal
                ? 'Completed, rejected, or withdrawn requests cannot be modified'
                : isReadOnly
                ? 'This project request is read-only in its current status and cannot be modified'
                : 'Submit a formal project proposal with proposed timeline to the CEO for approval'}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close modal"
            onClick={onClose}
            disabled={isSubmitting}
            className="rounded-full p-2 text-[#9ca3af] hover:bg-[#f1f5f9] hover:text-[#111827] disabled:opacity-50"
          >
            ×
          </button>
        </div>

        {displayError && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700" role="alert">
            {displayError}
          </div>
        )}

        {isTerminal ? (
          <div className="mt-4 rounded-[14px] border border-red-200 bg-red-50 p-3 text-xs text-red-800" role="alert">
            Requests with status <span className="font-bold">{initialData?.status}</span> are final and cannot be edited or resubmitted.
          </div>
        ) : isReadOnly ? (
          <div className="mt-4 rounded-[14px] border border-slate-200 bg-slate-50 p-3 text-xs text-slate-800" role="alert">
            Requests with status <span className="font-bold">{initialData?.status || 'UNKNOWN'}</span> are read-only and cannot be edited or resubmitted.
          </div>
        ) : null}

        {/* Return feedback note if clarifying */}
        {initialData?.decision_reason ? (
          <div className="mt-4 rounded-[14px] border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
            <span className="font-bold">CEO Clarification Note:</span>{' '}
            {initialData.decision_reason}
          </div>
        ) : (
          <div className="mt-4 rounded-[14px] border border-[#fef3c7] bg-[#fffbeb] px-4 py-3 text-xs text-[#92400e]">
            <span className="font-bold">Governance Rule:</span> Team Leaders must submit project proposals with mandatory proposed dates for CEO evaluation and approval. Projects cannot be created without an approved request.
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="tl-req-name" className="block text-[13px] font-bold text-[#111827] mb-1">
              Project Name <span className="text-[#ef4444]">*</span>
            </label>
            <input
              id="tl-req-name"
              type="text"
              name="projectName"
              value={formData.projectName}
              onChange={handleChange}
              placeholder="e.g., Customer Portal Redesign"
              disabled={isSubmitting || isReadOnly}
              className="w-full rounded-[12px] border border-[#e5e7eb] px-4 py-2.5 text-[14px] text-[#111827] focus:border-[#2563eb] focus:outline-none disabled:bg-gray-50"
            />
            {errors.projectName && <p className="mt-1 text-xs text-[#ef4444]">{errors.projectName}</p>}
          </div>

          <div>
            <label htmlFor="tl-req-desc" className="block text-[13px] font-bold text-[#111827] mb-1">
              Description <span className="text-[#ef4444]">*</span>
            </label>
            <textarea
              id="tl-req-desc"
              name="description"
              value={formData.description}
              onChange={handleChange}
              rows={2}
              placeholder="Briefly describe the project scope and deliverables..."
              disabled={isSubmitting || isReadOnly}
              className="w-full rounded-[12px] border border-[#e5e7eb] px-4 py-2.5 text-[14px] text-[#111827] focus:border-[#2563eb] focus:outline-none disabled:bg-gray-50"
            />
            {errors.description && <p className="mt-1 text-xs text-[#ef4444]">{errors.description}</p>}
          </div>

          {/* Mandatory Proposed Dates */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="tl-req-start" className="block text-[13px] font-bold text-[#111827] mb-1">
                Proposed Start Date <span className="text-[#ef4444]">*</span>
              </label>
              <input
                id="tl-req-start"
                type="date"
                name="proposedStartDate"
                value={formData.proposedStartDate}
                onChange={handleChange}
                disabled={isSubmitting || isReadOnly}
                className="w-full rounded-[12px] border border-[#e5e7eb] px-4 py-2 text-[14px] text-[#111827] focus:border-[#2563eb] focus:outline-none disabled:bg-gray-50"
              />
              {errors.proposedStartDate && <p className="mt-1 text-xs text-[#ef4444]">{errors.proposedStartDate}</p>}
            </div>
            <div>
              <label htmlFor="tl-req-end" className="block text-[13px] font-bold text-[#111827] mb-1">
                Proposed Target End Date <span className="text-[#ef4444]">*</span>
              </label>
              <input
                id="tl-req-end"
                type="date"
                name="proposedTargetEndDate"
                value={formData.proposedTargetEndDate}
                onChange={handleChange}
                disabled={isSubmitting || isReadOnly}
                className="w-full rounded-[12px] border border-[#e5e7eb] px-4 py-2 text-[14px] text-[#111827] focus:border-[#2563eb] focus:outline-none disabled:bg-gray-50"
              />
              {errors.proposedTargetEndDate && <p className="mt-1 text-xs text-[#ef4444]">{errors.proposedTargetEndDate}</p>}
            </div>
          </div>

          <div>
            <label htmlFor="tl-req-justification" className="block text-[13px] font-bold text-[#111827] mb-1">
              Business Justification <span className="text-[#ef4444]">*</span>
            </label>
            <textarea
              id="tl-req-justification"
              name="justification"
              value={formData.justification}
              onChange={handleChange}
              rows={2}
              placeholder="Why is this project needed? What is the business impact?"
              disabled={isSubmitting || isReadOnly}
              className="w-full rounded-[12px] border border-[#e5e7eb] px-4 py-2.5 text-[14px] text-[#111827] focus:border-[#2563eb] focus:outline-none disabled:bg-gray-50"
            />
            {errors.justification && <p className="mt-1 text-xs text-[#ef4444]">{errors.justification}</p>}
          </div>

          <div className="mt-6 flex flex-wrap justify-end gap-3 border-t border-[#f1f5f9] pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="rounded-full border border-[#e5e7eb] px-5 py-2.5 text-[14px] font-semibold text-[#4b5563] hover:bg-[#f9fafb] disabled:opacity-50"
            >
              Cancel
            </button>

            {isClarifying && onSaveEditRequest && (
              <button
                type="button"
                onClick={handlePatchSave}
                disabled={isSubmitting || isReadOnly}
                className="rounded-full border border-[#7c3aed] bg-[#f5f3ff] px-5 py-2.5 text-[14px] font-semibold text-[#7c3aed] hover:bg-[#ede9fe] disabled:opacity-50"
              >
                Save Draft Edits
              </button>
            )}

            {canEdit && (
              <button
                type="submit"
                disabled={isSubmitting}
                className="rounded-full bg-[#7c3aed] px-6 py-2.5 text-[14px] font-semibold text-white shadow-sm hover:bg-[#6d28d9] disabled:opacity-50"
              >
                {isSubmitting
                  ? 'Submitting...'
                  : isPending
                  ? 'Save Changes'
                  : isClarifying
                  ? 'Resubmit for CEO Review'
                  : 'Submit to CEO for Approval'}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  )
}

function TLProjectRequestModal({
  isOpen,
  onClose,
  onSubmitRequest,
  onSaveEditRequest,
  initialData = null,
  isSubmitting = false,
  apiError = null,
}) {
  if (!isOpen) return null

  const formKey = initialData
    ? `${initialData.id ?? 'edit'}-${initialData.status ?? ''}-${initialData.name ?? ''}`
    : 'new'

  return (
    <TLProjectRequestForm
      key={formKey}
      onClose={onClose}
      onSubmitRequest={onSubmitRequest}
      onSaveEditRequest={onSaveEditRequest}
      initialData={initialData}
      isSubmitting={isSubmitting}
      apiError={apiError}
    />
  )
}

export default TLProjectRequestModal
