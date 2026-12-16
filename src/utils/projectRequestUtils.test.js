import { describe, expect, it } from 'vitest'
import {
  buildProjectRequestPatchPayload,
  canAccessProjectRequests,
  canCEODecideProjectRequest,
  canTLEditProjectRequest,
  canTLMutateProjectRequestAttachments,
  canTLResubmitProjectRequest,
  canTLWithdrawProjectRequest,
  canViewProjectRequestDetails,
  formatProjectRequestEventDetails,
  getProjectRequestEventLabel,
  isOwnProjectRequest,
  isValidIsoDateString,
  validateProjectRequestAttachmentFile,
} from './projectRequestUtils.js'

describe('projectRequestUtils (Phase 7)', () => {
  const tlOwner = { id: 10, role: 'TL' }
  const otherTl = { id: 11, role: 'TL' }
  const ceo = { id: 1, role: 'CEO' }
  const hr = { id: 4, role: 'HR' }
  const employee = { id: 20, role: 'EMPLOYEE' }

  const pendingReq = { id: 5, requested_by_id: 10, status: 'PENDING_CEO_APPROVAL' }
  const clarifyingReq = { id: 6, requested_by_id: 10, status: 'CLARIFICATION_REQUESTED' }
  const rejectedReq = { id: 7, requested_by_id: 10, status: 'REJECTED' }
  const approvedReq = { id: 8, requested_by_id: 10, status: 'APPROVED' }
  const withdrawnReq = { id: 9, requested_by_id: 10, status: 'WITHDRAWN' }

  it('enforces TS-D-84 / TS-D-86 strict role and ownership boundaries (blocking HR, EMPLOYEE, and cross-TL)', () => {
    expect(canAccessProjectRequests('TL')).toBe(true)
    expect(canAccessProjectRequests('CEO')).toBe(true)
    expect(canAccessProjectRequests('HR')).toBe(false)
    expect(canAccessProjectRequests('EMPLOYEE')).toBe(false)

    expect(canViewProjectRequestDetails(pendingReq, tlOwner)).toBe(true)
    expect(canViewProjectRequestDetails(pendingReq, ceo)).toBe(true)
    expect(canViewProjectRequestDetails(pendingReq, otherTl)).toBe(false)
    expect(canViewProjectRequestDetails(pendingReq, hr)).toBe(false)
    expect(canViewProjectRequestDetails(pendingReq, employee)).toBe(false)

    expect(canTLEditProjectRequest(pendingReq, tlOwner)).toBe(true)
    expect(canTLEditProjectRequest(clarifyingReq, tlOwner)).toBe(true)
    expect(canTLEditProjectRequest(pendingReq, otherTl)).toBe(false)
    expect(canTLEditProjectRequest(pendingReq, ceo)).toBe(false)
    expect(canTLEditProjectRequest(approvedReq, tlOwner)).toBe(false)
    expect(canTLEditProjectRequest(rejectedReq, tlOwner)).toBe(false)
    expect(canTLEditProjectRequest(withdrawnReq, tlOwner)).toBe(false)

    expect(canTLResubmitProjectRequest(clarifyingReq, tlOwner)).toBe(true)
    expect(canTLResubmitProjectRequest(pendingReq, tlOwner)).toBe(false)
    expect(canTLResubmitProjectRequest(rejectedReq, tlOwner)).toBe(false)

    expect(canTLWithdrawProjectRequest(pendingReq, tlOwner)).toBe(true)
    expect(canTLWithdrawProjectRequest(clarifyingReq, tlOwner)).toBe(true)
    expect(canTLWithdrawProjectRequest(rejectedReq, tlOwner)).toBe(false)

    expect(canTLMutateProjectRequestAttachments(pendingReq, tlOwner)).toBe(true)
    expect(canTLMutateProjectRequestAttachments(clarifyingReq, tlOwner)).toBe(true)
    expect(canTLMutateProjectRequestAttachments(pendingReq, ceo)).toBe(false)
    expect(canTLMutateProjectRequestAttachments(pendingReq, hr)).toBe(false)
    expect(canTLMutateProjectRequestAttachments(approvedReq, tlOwner)).toBe(false)

    expect(canCEODecideProjectRequest(pendingReq, ceo)).toBe(true)
    expect(canCEODecideProjectRequest(clarifyingReq, ceo)).toBe(false)
    expect(canCEODecideProjectRequest(pendingReq, tlOwner)).toBe(false)
  })

  it('computes minimal partial PATCH payloads and validates ISO YYYY-MM-DD dates', () => {
    expect(isValidIsoDateString('2027-01-15')).toBe(true)
    expect(isValidIsoDateString('2027-02-30')).toBe(false)

    const diff = buildProjectRequestPatchPayload(
      {
        name: 'Portal',
        description: 'Initial',
        proposed_start_date: '2027-01-01',
        proposed_end_date: '2027-02-01',
        business_justification: 'Case',
      },
      {
        name: 'Portal v2',
        description: 'Initial',
        proposed_start_date: '2027-01-01',
        proposed_end_date: '2027-03-01',
        business_justification: 'Case',
      }
    )

    expect(diff).toEqual({
      name: 'Portal v2',
      proposed_end_date: '2027-03-01',
    })
  })

  it('validates attachment type, 10 MB cap, and 5 active attachment limit', () => {
    const validPdf = new File(['pdf'], 'spec.pdf', { type: 'application/pdf' })
    expect(validateProjectRequestAttachmentFile(validPdf, 0)).toBe('')
    expect(validateProjectRequestAttachmentFile(validPdf, 5)).toContain('Maximum 5 active attachments')

    const badExt = new File(['bin'], 'script.exe', { type: 'application/octet-stream' })
    expect(validateProjectRequestAttachmentFile(badExt, 0)).toContain('Unsupported file type')

    const oversized = { name: 'big.pdf', type: 'application/pdf', size: 10 * 1024 * 1024 + 1 }
    expect(validateProjectRequestAttachmentFile(oversized, 0)).toContain('10 MB')
  })

  it('formats supported event labels and details cleanly', () => {
    expect(getProjectRequestEventLabel('CLARIFICATION_REQUESTED')).toBe('Clarification Requested by CEO')
    expect(getProjectRequestEventLabel('RESUBMITTED')).toBe('Resubmitted for CEO Review')
    expect(formatProjectRequestEventDetails({ field: 'proposed_end_date', note: 'Extended' })).toBe(
      'field: proposed_end_date • note: Extended'
    )
  })

  it('fails closed in isOwnProjectRequest and permission helpers when ownership or user IDs are missing or mismatched', () => {
    expect(isOwnProjectRequest({ id: 5, requested_by_id: 10 }, { id: 10, role: 'TL' })).toBe(true)
    expect(isOwnProjectRequest({ id: 5, requested_by_id: '10' }, { id: '10', role: 'TL' })).toBe(true)
    expect(isOwnProjectRequest({ id: 5, requested_by_id: 10 }, { id: '10', role: 'TL' })).toBe(true)

    expect(isOwnProjectRequest({ id: 5, requested_by_id: 11 }, { id: 10, role: 'TL' })).toBe(false)
    expect(isOwnProjectRequest({ id: 5, status: 'PENDING_CEO_APPROVAL' }, { id: 10, role: 'TL' })).toBe(false)
    expect(isOwnProjectRequest({ id: 5, requested_by_id: null, status: 'PENDING_CEO_APPROVAL' }, { id: 10, role: 'TL' })).toBe(false)
    expect(isOwnProjectRequest({ id: 5, requested_by_id: 10 }, null)).toBe(false)
    expect(isOwnProjectRequest({ id: 5, requested_by_id: 10 }, { role: 'TL' })).toBe(false)
    expect(isOwnProjectRequest({ id: 5, requested_by_id: 10 }, { id: null, role: 'TL' })).toBe(false)
    expect(isOwnProjectRequest(null, { id: 10, role: 'TL' })).toBe(false)

    // Permission helpers must also deny when ownership fields are missing
    const missingOwnerReq = { id: 5, status: 'PENDING_CEO_APPROVAL' }
    const nullOwnerReq = { id: 6, requested_by_id: null, status: 'PENDING_CEO_APPROVAL' }
    const userMissingId = { role: 'TL' }

    expect(canTLEditProjectRequest(missingOwnerReq, tlOwner)).toBe(false)
    expect(canTLWithdrawProjectRequest(missingOwnerReq, tlOwner)).toBe(false)
    expect(canTLMutateProjectRequestAttachments(missingOwnerReq, tlOwner)).toBe(false)

    expect(canTLEditProjectRequest(nullOwnerReq, tlOwner)).toBe(false)
    expect(canTLWithdrawProjectRequest(nullOwnerReq, tlOwner)).toBe(false)
    expect(canTLMutateProjectRequestAttachments(nullOwnerReq, tlOwner)).toBe(false)

    expect(canTLEditProjectRequest(pendingReq, userMissingId)).toBe(false)
    expect(canTLWithdrawProjectRequest(pendingReq, userMissingId)).toBe(false)
    expect(canTLMutateProjectRequestAttachments(pendingReq, userMissingId)).toBe(false)
  })
})
