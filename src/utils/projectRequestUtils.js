const PENDING_REQUEST_STATUSES = new Set([
  'PENDING_CEO_APPROVAL',
  'PENDING',
  'SUBMITTED',
])

const CLARIFYING_REQUEST_STATUSES = new Set([
  'CLARIFICATION_REQUESTED',
  'RETURNED',
  'CHANGES_REQUESTED',
  'NEEDS_CLARIFICATION',
])

const TERMINAL_REQUEST_STATUSES = new Set([
  'APPROVED',
  'REJECTED',
  'WITHDRAWN',
])

export const MAX_PROJECT_REQUEST_ATTACHMENTS = 5
export const MAX_PROJECT_REQUEST_ATTACHMENT_BYTES = 10 * 1024 * 1024

export const ALLOWED_PROJECT_REQUEST_EXTENSIONS = [
  '.pdf',
  '.jpg',
  '.jpeg',
  '.png',
  '.docx',
  '.xlsx',
]

const ALLOWED_PROJECT_REQUEST_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
])

export const PROJECT_REQUEST_EVENT_LABELS = {
  CREATED: 'Request Created',
  EDITED: 'Request Edited',
  SUBMITTED: 'Submitted for CEO Review',
  CLARIFICATION_REQUESTED: 'Clarification Requested by CEO',
  CLARIFICATION_RESPONDED: 'Clarification Responded',
  RESUBMITTED: 'Resubmitted for CEO Review',
  APPROVED: 'Approved by CEO',
  REJECTED: 'Rejected by CEO',
  WITHDRAWN: 'Withdrawn by Requester',
  ATTACHMENT_ADDED: 'Attachment Uploaded',
  ATTACHMENT_REMOVED: 'Attachment Removed',
}

export function normalizeProjectRequestRole(role) {
  const normalized = String(role || '').trim().toUpperCase()
  return normalized === 'TEAM_LEAD' ? 'TL' : normalized
}

export function normalizeProjectRequestStatus(status) {
  return String(status || '').trim().toUpperCase()
}

export function isPendingProjectRequestStatus(status) {
  return PENDING_REQUEST_STATUSES.has(normalizeProjectRequestStatus(status))
}

export function isClarifyingProjectRequestStatus(status) {
  return CLARIFYING_REQUEST_STATUSES.has(normalizeProjectRequestStatus(status))
}

export function isTerminalProjectRequestStatus(status) {
  return TERMINAL_REQUEST_STATUSES.has(normalizeProjectRequestStatus(status))
}

export function isUndecidedProjectRequestStatus(status) {
  return isPendingProjectRequestStatus(status) || isClarifyingProjectRequestStatus(status)
}

/**
 * Per TS-D-84 / TS-D-86, project request & attachment access is strictly TL (own) and CEO (all).
 * HR and EMPLOYEE have no access despite contract §13.5's older note.
 */
export function canAccessProjectRequests(role) {
  const normalized = normalizeProjectRequestRole(role)
  return normalized === 'TL' || normalized === 'CEO'
}

export function isOwnProjectRequest(request, currentUser) {
  if (!request) return false
  if (request.requested_by_id == null || currentUser?.id == null) {
    return false
  }
  return String(request.requested_by_id) === String(currentUser.id)
}

export function canViewProjectRequestDetails(request, currentUser) {
  if (!request) return false
  const role = normalizeProjectRequestRole(currentUser?.role)
  if (role === 'CEO') return true
  if (role === 'TL') return isOwnProjectRequest(request, currentUser)
  return false
}

export function canTLEditProjectRequest(request, currentUser) {
  if (normalizeProjectRequestRole(currentUser?.role) !== 'TL') return false
  if (!isOwnProjectRequest(request, currentUser)) return false
  return isPendingProjectRequestStatus(request?.status) || isClarifyingProjectRequestStatus(request?.status)
}

export function canTLResubmitProjectRequest(request, currentUser) {
  if (normalizeProjectRequestRole(currentUser?.role) !== 'TL') return false
  if (!isOwnProjectRequest(request, currentUser)) return false
  return isClarifyingProjectRequestStatus(request?.status)
}

export function canTLWithdrawProjectRequest(request, currentUser) {
  if (normalizeProjectRequestRole(currentUser?.role) !== 'TL') return false
  if (!isOwnProjectRequest(request, currentUser)) return false
  return isUndecidedProjectRequestStatus(request?.status)
}

export function canTLMutateProjectRequestAttachments(request, currentUser) {
  if (normalizeProjectRequestRole(currentUser?.role) !== 'TL') return false
  if (!isOwnProjectRequest(request, currentUser)) return false
  return isUndecidedProjectRequestStatus(request?.status)
}

export function canCEODecideProjectRequest(request, currentUser) {
  if (normalizeProjectRequestRole(currentUser?.role) !== 'CEO') return false
  return isPendingProjectRequestStatus(request?.status)
}

export function isValidIsoDateString(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const dt = new Date(Date.UTC(year, month - 1, day))
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  )
}

/**
 * Builds a partial canonical PATCH body with only changed fields for PATCH /project-requests/{id}/.
 */
export function buildProjectRequestPatchPayload(originalRequest, editedValues) {
  const original = {
    name: String(originalRequest?.name ?? originalRequest?.projectName ?? '').trim(),
    description: String(originalRequest?.description ?? '').trim(),
    proposed_start_date: String(originalRequest?.proposed_start_date ?? '').trim(),
    proposed_end_date: String(
      originalRequest?.proposed_end_date ?? originalRequest?.proposed_target_end_date ?? ''
    ).trim(),
    business_justification: String(
      originalRequest?.business_justification ?? originalRequest?.justification ?? ''
    ).trim(),
  }

  const next = {
    name: String(editedValues?.name ?? '').trim(),
    description: String(editedValues?.description ?? '').trim(),
    proposed_start_date: String(editedValues?.proposed_start_date ?? '').trim(),
    proposed_end_date: String(
      editedValues?.proposed_end_date ?? editedValues?.proposed_target_end_date ?? ''
    ).trim(),
    business_justification: String(
      editedValues?.business_justification ?? editedValues?.justification ?? ''
    ).trim(),
  }

  const diff = {}
  Object.keys(next).forEach((key) => {
    if (next[key] !== original[key]) {
      diff[key] = next[key]
    }
  })

  return diff
}

/**
 * Early client-side usability validation aligned with contract §13.5 / B-8 rules.
 * Backend signature validation remains authoritative.
 */
export function validateProjectRequestAttachmentFile(file, activeAttachmentCount = 0) {
  if (activeAttachmentCount >= MAX_PROJECT_REQUEST_ATTACHMENTS) {
    return `Maximum ${MAX_PROJECT_REQUEST_ATTACHMENTS} active attachments are allowed per request.`
  }
  if (!file) {
    return 'Please select a file to upload.'
  }
  if (typeof file.size === 'number' && file.size > MAX_PROJECT_REQUEST_ATTACHMENT_BYTES) {
    return 'File exceeds the maximum allowed size of 10 MB.'
  }
  const fileName = String(file.name || '').trim().toLowerCase()
  const hasAllowedExtension = ALLOWED_PROJECT_REQUEST_EXTENSIONS.some((ext) => fileName.endsWith(ext))
  if (!hasAllowedExtension) {
    return 'Unsupported file type. Allowed formats: PDF, JPEG, PNG, DOCX, XLSX.'
  }
  if (file.type && !ALLOWED_PROJECT_REQUEST_MIME_TYPES.has(String(file.type).toLowerCase())) {
    return 'Unsupported file MIME type. Allowed formats: PDF, JPEG, PNG, DOCX, XLSX.'
  }
  return ''
}

export function getProjectRequestEventLabel(eventType) {
  const key = String(eventType || '').trim().toUpperCase()
  return PROJECT_REQUEST_EVENT_LABELS[key] || eventType || 'Event'
}

export function formatProjectRequestEventDetails(details) {
  if (details === null || details === undefined || details === '') return ''
  if (typeof details === 'string') return details.trim()
  if (typeof details === 'object') {
    const entries = Object.entries(details).filter(
      ([, value]) => value !== null && value !== undefined && value !== ''
    )
    if (entries.length === 0) return ''
    return entries
      .map(([key, value]) => {
        if (typeof value === 'object') {
          return `${key}: ${JSON.stringify(value)}`
        }
        return `${key}: ${value}`
      })
      .join(' • ')
  }
  return String(details)
}
