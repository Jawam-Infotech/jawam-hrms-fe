import { useCallback, useEffect, useRef, useState } from 'react'
import { projectsApi } from '../../../services/api/index.js'
import { downloadBlobResponse } from '../../../utils/downloadFile.js'
import { formatClarificationTimestamp } from '../../../utils/hrOpsUtils.js'
import { extractApiErrorInfo } from '../../../utils/timesheetUtils.js'
import {
  MAX_PROJECT_REQUEST_ATTACHMENTS,
  canCEODecideProjectRequest,
  canTLEditProjectRequest,
  canTLMutateProjectRequestAttachments,
  canTLResubmitProjectRequest,
  canTLWithdrawProjectRequest,
  canViewProjectRequestDetails,
  formatProjectRequestEventDetails,
  getProjectRequestEventLabel,
  isClarifyingProjectRequestStatus,
  validateProjectRequestAttachmentFile,
} from '../../../utils/projectRequestUtils.js'
import StatusBadge from '../../ui/StatusBadge.jsx'

function ProjectRequestDetailModalBody({
  request,
  currentUser,
  isAuthorized,
  onClose,
  onOpenEditModal,
  onResubmitRequest,
  onWithdrawRequest,
  onApproveRequest,
  onRejectRequest,
  onReturnRequest,
  onRequestMutated,
}) {
  const [detail, setDetail] = useState(request || null)
  const [detailLoading, setDetailLoading] = useState(isAuthorized)
  const [detailError, setDetailError] = useState('')

  const [attachments, setAttachments] = useState([])
  const [attachmentsLoading, setAttachmentsLoading] = useState(isAuthorized)
  const [attachmentsError, setAttachmentsError] = useState('')
  const [attachmentActionError, setAttachmentActionError] = useState('')
  const [selectedFile, setSelectedFile] = useState(null)
  const [isUploading, setIsUploading] = useState(false)
  const [deletingAttachmentId, setDeletingAttachmentId] = useState(null)
  const [downloadingAttachmentId, setDownloadingAttachmentId] = useState(null)

  const [events, setEvents] = useState([])
  const [eventsLoading, setEventsLoading] = useState(isAuthorized)
  const [eventsError, setEventsError] = useState('')

  const [actionError, setActionError] = useState('')
  const [isActionSubmitting, setIsActionSubmitting] = useState(false)
  const [ceoCommentMode, setCeoCommentMode] = useState(null) // 'REJECT' | 'RETURN' | null
  const [ceoCommentText, setCeoCommentText] = useState('')
  const [ceoCommentError, setCeoCommentError] = useState('')

  const fileInputRef = useRef(null)
  const isMountedRef = useRef(true)
  const loadSeqRef = useRef(0)
  const actionInFlightRef = useRef(false)
  const uploadInFlightRef = useRef(false)
  const deleteInFlightRef = useRef(false)

  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
      loadSeqRef.current += 1
    }
  }, [])

  const loadAll = useCallback(async (targetId) => {
    if (!targetId) return
    const reqSeq = ++loadSeqRef.current
    if (isMountedRef.current) {
      setDetailLoading(true)
      setDetailError('')
      setAttachmentsLoading(true)
      setAttachmentsError('')
      setEventsLoading(true)
      setEventsError('')
    }

    const [detailRes, attachmentsRes, eventsRes] = await Promise.allSettled([
      projectsApi.getProjectRequestDetail(targetId),
      projectsApi.getProjectRequestAttachments(targetId),
      projectsApi.getProjectRequestEvents(targetId),
    ])

    if (!isMountedRef.current || reqSeq !== loadSeqRef.current) return

    if (detailRes.status === 'fulfilled') {
      const d = detailRes.value?.data ?? detailRes.value
      if (d && typeof d === 'object') {
        setDetail(d)
      }
      setDetailError('')
    } else {
      const info = extractApiErrorInfo(detailRes.reason, 'Failed to load request details.')
      setDetailError(info.message)
    }
    setDetailLoading(false)

    if (attachmentsRes.status === 'fulfilled') {
      const attList = attachmentsRes.value?.data ?? attachmentsRes.value
      const normalizedAtt = Array.isArray(attList)
        ? attList
        : Array.isArray(attList?.results)
        ? attList.results
        : []
      setAttachments(normalizedAtt)
      setAttachmentsError('')
    } else {
      const info = extractApiErrorInfo(attachmentsRes.reason, 'Failed to load attachments.')
      setAttachmentsError(info.message)
    }
    setAttachmentsLoading(false)

    if (eventsRes.status === 'fulfilled') {
      const evList = eventsRes.value?.data ?? eventsRes.value
      const normalizedEv = Array.isArray(evList)
        ? evList
        : Array.isArray(evList?.results)
        ? evList.results
        : []
      setEvents(normalizedEv)
      setEventsError('')
    } else {
      const info = extractApiErrorInfo(eventsRes.reason, 'Failed to load event history.')
      setEventsError(info.message)
    }
    setEventsLoading(false)
  }, [])

  const reloadAttachmentsOnly = useCallback(async (targetId) => {
    if (!targetId) return
    setAttachmentsLoading(true)
    setAttachmentsError('')
    try {
      const res = await projectsApi.getProjectRequestAttachments(targetId)
      if (!isMountedRef.current) return
      const data = res?.data ?? res
      const normalized = Array.isArray(data)
        ? data
        : Array.isArray(data?.results)
        ? data.results
        : []
      setAttachments(normalized)
    } catch (error) {
      if (!isMountedRef.current) return
      const info = extractApiErrorInfo(error, 'Failed to load attachments.')
      setAttachmentsError(info.message)
    } finally {
      if (isMountedRef.current) setAttachmentsLoading(false)
    }
  }, [])

  const reloadEventsOnly = useCallback(async (targetId) => {
    if (!targetId) return
    setEventsLoading(true)
    setEventsError('')
    try {
      const res = await projectsApi.getProjectRequestEvents(targetId)
      if (!isMountedRef.current) return
      const data = res?.data ?? res
      const normalized = Array.isArray(data)
        ? data
        : Array.isArray(data?.results)
        ? data.results
        : []
      setEvents(normalized)
    } catch (error) {
      if (!isMountedRef.current) return
      const info = extractApiErrorInfo(error, 'Failed to load event history.')
      setEventsError(info.message)
    } finally {
      if (isMountedRef.current) setEventsLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!request?.id || !isAuthorized) {
      loadSeqRef.current += 1
      return undefined
    }

    const reqSeq = ++loadSeqRef.current
    let cancelled = false

    Promise.allSettled([
      projectsApi.getProjectRequestDetail(request.id),
      projectsApi.getProjectRequestAttachments(request.id),
      projectsApi.getProjectRequestEvents(request.id),
    ]).then(([detailRes, attachmentsRes, eventsRes]) => {
      if (cancelled || !isMountedRef.current || reqSeq !== loadSeqRef.current) return

      if (detailRes.status === 'fulfilled') {
        const d = detailRes.value?.data ?? detailRes.value
        setDetail(d && typeof d === 'object' ? d : request)
        setDetailError('')
      } else {
        setDetail(request)
        setDetailError(
          extractApiErrorInfo(detailRes.reason, 'Failed to load request details.').message
        )
      }
      setDetailLoading(false)

      if (attachmentsRes.status === 'fulfilled') {
        const attList = attachmentsRes.value?.data ?? attachmentsRes.value
        setAttachments(Array.isArray(attList) ? attList : [])
        setAttachmentsError('')
      } else {
        setAttachments([])
        setAttachmentsError(
          extractApiErrorInfo(attachmentsRes.reason, 'Failed to load attachments.').message
        )
      }
      setAttachmentsLoading(false)

      if (eventsRes.status === 'fulfilled') {
        const evList = eventsRes.value?.data ?? eventsRes.value
        setEvents(Array.isArray(evList) ? evList : [])
        setEventsError('')
      } else {
        setEvents([])
        setEventsError(
          extractApiErrorInfo(eventsRes.reason, 'Failed to load event history.').message
        )
      }
      setEventsLoading(false)
    })

    return () => {
      cancelled = true
    }
  }, [request, isAuthorized])

  if (!isAuthorized) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
        <div className="w-full max-w-md rounded-[24px] bg-white p-6 shadow-2xl">
          <div className="flex items-center justify-between border-b border-gray-100 pb-3">
            <h2 className="text-[18px] font-black text-[#111827]">Access Restricted</h2>
            <button
              type="button"
              aria-label="Close details modal"
              onClick={onClose}
              className="rounded-full p-1.5 text-gray-500 hover:bg-gray-100"
            >
              ×
            </button>
          </div>
          <p className="mt-4 text-sm text-red-700" role="alert">
            Only the requesting Team Leader and CEO may view this project request, its attachments, or event history.
          </p>
        </div>
      </div>
    )
  }

  const activeRequest = detail?.id === request.id ? detail : request
  const canEdit = canTLEditProjectRequest(activeRequest, currentUser)
  const canResubmit = canTLResubmitProjectRequest(activeRequest, currentUser)
  const canWithdraw = canTLWithdrawProjectRequest(activeRequest, currentUser)
  const canMutateAttachments = canTLMutateProjectRequestAttachments(activeRequest, currentUser)
  const canCEODecide = canCEODecideProjectRequest(activeRequest, currentUser)
  const canDownloadAttachments = canViewProjectRequestDetails(activeRequest, currentUser)
  const hasReachedAttachmentLimit = attachments.length >= MAX_PROJECT_REQUEST_ATTACHMENTS

  const handleUploadAttachment = async (e) => {
    e.preventDefault()
    if (!canMutateAttachments || uploadInFlightRef.current) return
    setAttachmentActionError('')

    const clientError = validateProjectRequestAttachmentFile(selectedFile, attachments.length)
    if (clientError) {
      setAttachmentActionError(clientError)
      return
    }

    uploadInFlightRef.current = true
    setIsUploading(true)
    try {
      await projectsApi.uploadProjectRequestAttachment(activeRequest.id, selectedFile)
      if (!isMountedRef.current) return
      setSelectedFile(null)
      if (fileInputRef.current) fileInputRef.current.value = ''
      await loadAll(activeRequest.id)
      if (onRequestMutated) await onRequestMutated()
    } catch (error) {
      if (!isMountedRef.current) return
      const info = extractApiErrorInfo(error, 'Failed to upload attachment.')
      setAttachmentActionError(info.message)
      if (info.status === 403 || info.status === 404 || info.status === 409) {
        await loadAll(activeRequest.id)
        if (onRequestMutated) await onRequestMutated()
      }
    } finally {
      uploadInFlightRef.current = false
      if (isMountedRef.current) setIsUploading(false)
    }
  }

  const handleDeleteAttachment = async (attachmentId) => {
    if (!canMutateAttachments || deleteInFlightRef.current) return
    setAttachmentActionError('')
    deleteInFlightRef.current = true
    setDeletingAttachmentId(attachmentId)

    try {
      await projectsApi.deleteProjectRequestAttachment(attachmentId)
      if (!isMountedRef.current) return
      await loadAll(activeRequest.id)
      if (onRequestMutated) await onRequestMutated()
    } catch (error) {
      if (!isMountedRef.current) return
      const info = extractApiErrorInfo(error, 'Failed to delete attachment.')
      setAttachmentActionError(info.message)
      if (info.status === 403 || info.status === 404 || info.status === 409) {
        await loadAll(activeRequest.id)
        if (onRequestMutated) await onRequestMutated()
      }
    } finally {
      deleteInFlightRef.current = false
      if (isMountedRef.current) setDeletingAttachmentId(null)
    }
  }

  const handleDownloadAttachment = async (att) => {
    if (!canDownloadAttachments || downloadingAttachmentId !== null) return
    setAttachmentActionError('')
    setDownloadingAttachmentId(att.id)
    try {
      const response = await projectsApi.downloadProjectRequestAttachment(att.id)
      downloadBlobResponse(response, att.original_name || `attachment-${att.id}`)
    } catch (error) {
      if (!isMountedRef.current) return
      const info = extractApiErrorInfo(error, 'Failed to download attachment.')
      setAttachmentActionError(info.message)
      if (info.status === 403 || info.status === 404) {
        await reloadAttachmentsOnly(activeRequest.id)
      }
    } finally {
      if (isMountedRef.current) setDownloadingAttachmentId(null)
    }
  }

  const runActionWithRefresh = async (fn, fallbackMsg) => {
    if (actionInFlightRef.current) return false
    setActionError('')
    actionInFlightRef.current = true
    setIsActionSubmitting(true)
    try {
      await fn()
      if (!isMountedRef.current) return true
      await loadAll(activeRequest.id)
      return true
    } catch (error) {
      if (!isMountedRef.current) return false
      const info = extractApiErrorInfo(error, fallbackMsg)
      setActionError(info.message)
      if (info.status === 403 || info.status === 404 || info.status === 409) {
        await loadAll(activeRequest.id)
      }
      return false
    } finally {
      actionInFlightRef.current = false
      if (isMountedRef.current) setIsActionSubmitting(false)
    }
  }

  const handleConfirmCeoComment = async () => {
    const trimmed = ceoCommentText.trim()
    if (!trimmed) {
      setCeoCommentError(
        ceoCommentMode === 'RETURN'
          ? 'Clarification note is required.'
          : 'Rejection reason is required.'
      )
      return
    }
    setCeoCommentError('')

    const ok = await runActionWithRefresh(
      () =>
        ceoCommentMode === 'RETURN'
          ? onReturnRequest(activeRequest.id, { note: trimmed })
          : onRejectRequest(activeRequest.id, trimmed),
      ceoCommentMode === 'RETURN'
        ? 'Failed to return project request for clarification.'
        : 'Failed to reject project request.'
    )

    if (ok && isMountedRef.current) {
      setCeoCommentMode(null)
      setCeoCommentText('')
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
      data-testid="project-request-detail-modal"
    >
      <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-[28px] bg-white p-7 shadow-2xl space-y-6">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#f1f5f9] pb-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[20px] font-black text-[#111827]">
                {activeRequest.name || activeRequest.projectName || `Project Request #${activeRequest.id}`}
              </h2>
              <StatusBadge status={activeRequest.status} />
            </div>
            <p className="text-xs text-[#6b7280]">
              Request #{activeRequest.id} • Proposed Timeline:{' '}
              <span className="font-semibold text-[#111827]">
                {activeRequest.proposed_start_date || '—'} to{' '}
                {activeRequest.proposed_end_date || activeRequest.proposed_target_end_date || '—'}
              </span>
              {activeRequest.requested_by_id != null && (
                <span> • Requester #{activeRequest.requested_by_id}</span>
              )}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => loadAll(activeRequest.id)}
              disabled={detailLoading}
              className="rounded-full border border-gray-200 px-3 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              Refresh
            </button>
            <button
              type="button"
              aria-label="Close details modal"
              onClick={onClose}
              className="rounded-full p-2 text-[#9ca3af] hover:bg-[#f1f5f9] hover:text-[#111827]"
            >
              ×
            </button>
          </div>
        </div>

        {detailError && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700" role="alert">
            <p className="font-semibold">{detailError}</p>
          </div>
        )}

        {actionError && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700" role="alert">
            {actionError}
          </div>
        )}

        {/* Request Details */}
        <div className="space-y-3 rounded-2xl border border-[#e5e7eb] bg-[#f8fafc] p-4 text-xs text-[#374151]">
          <div>
            <span className="font-bold text-[#111827]">Description: </span>
            <span>{activeRequest.description || '—'}</span>
          </div>
          <div>
            <span className="font-bold text-[#111827]">Business Justification: </span>
            <span>{activeRequest.business_justification || activeRequest.justification || '—'}</span>
          </div>
          {activeRequest.decision_reason && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-amber-900">
              <span className="font-bold">
                {isClarifyingProjectRequestStatus(activeRequest.status)
                  ? 'CEO Clarification Note:'
                  : 'CEO Decision Reason:'}
              </span>{' '}
              {activeRequest.decision_reason}
            </div>
          )}
          {activeRequest.created_project_id != null && (
            <div>
              <span className="font-bold text-emerald-800">Created Project ID: </span>
              <span>#{activeRequest.created_project_id}</span>
            </div>
          )}
        </div>

        {/* Role & Status Action Controls */}
        {(canEdit || canResubmit || canWithdraw || canCEODecide) && (
          <div className="space-y-3 rounded-2xl border border-[#ede9fe] bg-[#f5f3ff]/60 p-4">
            <div className="flex flex-wrap items-center gap-2">
              {canEdit && onOpenEditModal && (
                <button
                  type="button"
                  disabled={isActionSubmitting}
                  onClick={() => onOpenEditModal(activeRequest)}
                  className="rounded-full border border-[#7c3aed] bg-white px-4 py-1.5 text-xs font-bold text-[#7c3aed] hover:bg-[#f5f3ff] disabled:opacity-50"
                >
                  Edit Request
                </button>
              )}

              {canResubmit && onResubmitRequest && (
                <button
                  type="button"
                  disabled={isActionSubmitting}
                  onClick={() =>
                    runActionWithRefresh(
                      () => onResubmitRequest(activeRequest.id),
                      'Failed to resubmit project request.'
                    )
                  }
                  className="rounded-full bg-amber-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50"
                >
                  Resubmit Request
                </button>
              )}

              {canWithdraw && onWithdrawRequest && (
                <button
                  type="button"
                  disabled={isActionSubmitting}
                  onClick={() =>
                    runActionWithRefresh(
                      () => onWithdrawRequest(activeRequest.id),
                      'Failed to withdraw project request.'
                    )
                  }
                  className="rounded-full border border-gray-300 bg-white px-4 py-1.5 text-xs font-bold text-gray-700 hover:bg-gray-100 disabled:opacity-50"
                >
                  Withdraw Request
                </button>
              )}

              {canCEODecide && onApproveRequest && (
                <button
                  type="button"
                  disabled={isActionSubmitting}
                  onClick={() =>
                    runActionWithRefresh(
                      () => onApproveRequest(activeRequest.id),
                      'Failed to approve project request.'
                    )
                  }
                  className="rounded-full bg-[#10b981] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#059669] disabled:opacity-50"
                >
                  Approve Request
                </button>
              )}

              {canCEODecide && onReturnRequest && (
                <button
                  type="button"
                  disabled={isActionSubmitting}
                  onClick={() => {
                    setCeoCommentMode('RETURN')
                    setCeoCommentText('')
                    setCeoCommentError('')
                  }}
                  className="rounded-full border border-amber-300 bg-amber-50 px-4 py-1.5 text-xs font-bold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                >
                  Return for Clarification
                </button>
              )}

              {canCEODecide && onRejectRequest && (
                <button
                  type="button"
                  disabled={isActionSubmitting}
                  onClick={() => {
                    setCeoCommentMode('REJECT')
                    setCeoCommentText('')
                    setCeoCommentError('')
                  }}
                  className="rounded-full border border-[#fca5a5] bg-white px-4 py-1.5 text-xs font-bold text-[#dc2626] hover:bg-[#fef2f2] disabled:opacity-50"
                >
                  Reject Request
                </button>
              )}
            </div>

            {ceoCommentMode && (
              <div className="space-y-2 rounded-xl border border-gray-200 bg-white p-3">
                <label htmlFor="detail-ceo-comment" className="block text-xs font-bold text-[#111827]">
                  {ceoCommentMode === 'RETURN' ? 'Clarification Note *' : 'Rejection Reason *'}
                </label>
                <textarea
                  id="detail-ceo-comment"
                  rows={2}
                  value={ceoCommentText}
                  disabled={isActionSubmitting}
                  onChange={(e) => {
                    setCeoCommentText(e.target.value)
                    setCeoCommentError('')
                  }}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-xs text-[#111827] focus:border-[#2563eb] focus:outline-none"
                />
                {ceoCommentError && (
                  <p className="text-xs font-semibold text-red-600" role="alert">
                    {ceoCommentError}
                  </p>
                )}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    disabled={isActionSubmitting}
                    onClick={() => {
                      setCeoCommentMode(null)
                      setCeoCommentText('')
                      setCeoCommentError('')
                    }}
                    className="rounded-full border border-gray-200 px-3 py-1 text-xs font-semibold text-gray-600"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isActionSubmitting}
                    onClick={handleConfirmCeoComment}
                    className="rounded-full bg-[#111827] px-4 py-1 text-xs font-bold text-white disabled:opacity-50"
                  >
                    {ceoCommentMode === 'RETURN' ? 'Confirm Clarification' : 'Confirm Rejection'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Attachments Section (§13.5 / B-8) */}
        <section className="space-y-3 rounded-2xl border border-[#e5e7eb] p-4" data-testid="project-request-attachments-section">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-black text-[#111827]">
                Attachments ({attachments.length} / {MAX_PROJECT_REQUEST_ATTACHMENTS})
              </h3>
              <p className="text-[11px] text-[#6b7280]">
                Allowed: PDF, JPEG, PNG, DOCX, XLSX (max 10 MB each). Active attachments become read-only once decided.
              </p>
            </div>
            <button
              type="button"
              onClick={() => reloadAttachmentsOnly(activeRequest.id)}
              disabled={attachmentsLoading}
              className="rounded-full border border-gray-200 px-3 py-1 text-[11px] font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              Refresh Attachments
            </button>
          </div>

          {attachmentActionError && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-2.5 text-xs font-semibold text-red-700" role="alert">
              {attachmentActionError}
            </div>
          )}

          {attachmentsError && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-2.5 text-xs text-red-700" role="alert">
              <span>{attachmentsError}</span>
              <button
                type="button"
                onClick={() => reloadAttachmentsOnly(activeRequest.id)}
                className="ml-2 font-bold underline"
              >
                Retry Attachments
              </button>
            </div>
          )}

          {canMutateAttachments && (
            <form onSubmit={handleUploadAttachment} className="flex flex-wrap items-center gap-2 rounded-xl bg-[#f8fafc] p-3">
              <input
                ref={fileInputRef}
                type="file"
                aria-label="Upload project request attachment"
                accept=".pdf,.jpg,.jpeg,.png,.docx,.xlsx"
                disabled={isUploading || hasReachedAttachmentLimit}
                onChange={(e) => {
                  setSelectedFile(e.target.files?.[0] || null)
                  setAttachmentActionError('')
                }}
                className="text-xs text-[#374151]"
              />
              <button
                type="submit"
                disabled={isUploading || hasReachedAttachmentLimit}
                className="rounded-full bg-[#2563eb] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#1d4ed8] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isUploading ? 'Uploading...' : 'Upload Attachment'}
              </button>
              {hasReachedAttachmentLimit && (
                <span className="text-[11px] font-semibold text-amber-800">
                  Maximum 5 active attachments reached. Remove one before uploading another.
                </span>
              )}
            </form>
          )}

          {attachmentsLoading ? (
            <p className="text-xs text-[#6b7280]" role="status">
              Loading attachments...
            </p>
          ) : attachments.length === 0 ? (
            <p className="text-xs text-[#6b7280]">No attachments uploaded yet.</p>
          ) : (
            <ul className="divide-y divide-[#f1f5f9] rounded-xl border border-[#f1f5f9]">
              {attachments.map((att) => (
                <li key={att.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                  <div>
                    <p className="font-semibold text-[#111827]">{att.original_name || `Attachment #${att.id}`}</p>
                    <p className="text-[11px] text-[#6b7280]">
                      Uploaded by User #{att.uploaded_by_id ?? '—'} • {formatClarificationTimestamp(att.uploaded_at) || att.uploaded_at || '—'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {canDownloadAttachments && (
                      <button
                        type="button"
                        disabled={downloadingAttachmentId === att.id}
                        onClick={() => handleDownloadAttachment(att)}
                        className="rounded-full border border-gray-300 bg-white px-3 py-1 text-[11px] font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                      >
                        {downloadingAttachmentId === att.id ? 'Downloading...' : 'Download'}
                      </button>
                    )}
                    {canMutateAttachments && (
                      <button
                        type="button"
                        disabled={deletingAttachmentId === att.id}
                        onClick={() => handleDeleteAttachment(att.id)}
                        className="rounded-full border border-red-200 bg-red-50 px-3 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                      >
                        {deletingAttachmentId === att.id ? 'Removing...' : 'Delete'}
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Immutable Event History (§13.7 / TS-D-85) */}
        <section className="space-y-3 rounded-2xl border border-[#e5e7eb] p-4" data-testid="project-request-events-section">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-black text-[#111827]">Event History</h3>
              <p className="text-[11px] text-[#6b7280]">Read-only immutable audit log (oldest first).</p>
            </div>
            <button
              type="button"
              onClick={() => reloadEventsOnly(activeRequest.id)}
              disabled={eventsLoading}
              className="rounded-full border border-gray-200 px-3 py-1 text-[11px] font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              Refresh Events
            </button>
          </div>

          {eventsLoading ? (
            <p className="text-xs text-[#6b7280]" role="status">
              Loading event history...
            </p>
          ) : eventsError ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-2.5 text-xs text-red-700" role="alert">
              <span>{eventsError}</span>
              <button
                type="button"
                onClick={() => reloadEventsOnly(activeRequest.id)}
                className="ml-2 font-bold underline"
              >
                Retry Events
              </button>
            </div>
          ) : events.length === 0 ? (
            <p className="text-xs text-[#6b7280]">No events recorded yet.</p>
          ) : (
            <ol className="space-y-2">
              {events.map((ev) => {
                const detailText = formatProjectRequestEventDetails(ev.details)
                return (
                  <li key={ev.id} className="rounded-xl border border-[#f1f5f9] bg-[#f8fafc] px-3 py-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-[#111827]">
                        {getProjectRequestEventLabel(ev.event_type)}
                      </span>
                      <span className="text-[11px] text-[#6b7280]">
                        {formatClarificationTimestamp(ev.created_at) || ev.created_at || '—'}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#4b5563]">
                      Actor: User #{ev.actor_id ?? '—'}
                      {detailText ? ` • ${detailText}` : ''}
                    </p>
                  </li>
                )
              })}
            </ol>
          )}
        </section>
      </div>
    </div>
  )
}

function ProjectRequestDetailModal({
  isOpen,
  request,
  currentUser,
  refreshKey = 0,
  onClose,
  onOpenEditModal,
  onResubmitRequest,
  onWithdrawRequest,
  onApproveRequest,
  onRejectRequest,
  onReturnRequest,
  onRequestMutated,
}) {
  if (!isOpen || !request) return null

  const isAuthorized = canViewProjectRequestDetails(request, currentUser)
  const bodyKey = `${request.id ?? 'req'}-${refreshKey}-${isAuthorized ? 'auth' : 'denied'}`

  return (
    <ProjectRequestDetailModalBody
      key={bodyKey}
      request={request}
      currentUser={currentUser}
      isAuthorized={isAuthorized}
      onClose={onClose}
      onOpenEditModal={onOpenEditModal}
      onResubmitRequest={onResubmitRequest}
      onWithdrawRequest={onWithdrawRequest}
      onApproveRequest={onApproveRequest}
      onRejectRequest={onRejectRequest}
      onReturnRequest={onReturnRequest}
      onRequestMutated={onRequestMutated}
    />
  )
}

export default ProjectRequestDetailModal
