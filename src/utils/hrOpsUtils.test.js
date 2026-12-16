import { describe, expect, it } from 'vitest'
import {
  canAcceptDirective,
  canArchiveDirective,
  canClarifyDirective,
  canDecideCancellationDirective,
  canDecideCompletionDirective,
  canRequestCancelDirective,
  canRequestCompletionDirective,
  canRespondClarificationDirective,
  getCancellationStatusMeta,
  getClarificationStatusMeta,
  getCompletionDecisionMeta,
} from './hrOpsUtils.js'

describe('hrOpsUtils domain state helpers (Phase 0)', () => {
  it('maps completion decision, cancellation status, and clarification status metadata safely', () => {
    expect(getCompletionDecisionMeta(null)).toBeNull()
    expect(getCompletionDecisionMeta({ id: 1, decision: null }).label).toBe('Completion pending')
    expect(getCompletionDecisionMeta({ id: 1, decision: 'APPROVED' }).label).toBe('Completion approved')
    expect(getCompletionDecisionMeta({ id: 1, decision: 'REOPENED' }).label).toBe('Completion reopened')
    expect(getCompletionDecisionMeta({ id: 1, decision: 'SUPERSEDED' }).label).toBe('Completion superseded')

    expect(getCancellationStatusMeta(null)).toBeNull()
    expect(getCancellationStatusMeta({ id: 2, status: 'PENDING' }).label).toBe('Cancellation pending')
    expect(getCancellationStatusMeta({ id: 2, status: 'REJECTED' }).label).toBe('Cancellation rejected')
    expect(getCancellationStatusMeta({ id: 2, status: 'WITHDRAWN' }).label).toBe('Cancellation withdrawn')
    expect(getCancellationStatusMeta({ id: 2, status: 'SUPERSEDED' }).label).toBe('Cancellation superseded')

    expect(getClarificationStatusMeta(null)).toBeNull()
    expect(getClarificationStatusMeta({ id: 3, response_present: false }).label).toBe('Awaiting CEO answer')
    expect(getClarificationStatusMeta({ id: 3, response_present: true }).label).toBe('Answered')
  })

  it('enforces HR directive action eligibility across status, pending requests, and clarification state', () => {
    const assigned = { id: 1, status: 'ASSIGNED', latest_completion_request: null, latest_cancellation_request: null }
    expect(canAcceptDirective(assigned)).toBe(true)
    expect(canClarifyDirective(assigned)).toBe(true)
    expect(canRequestCompletionDirective(assigned)).toBe(false)
    expect(canRequestCancelDirective(assigned)).toBe(true)

    const clarifyWaiting = {
      id: 2,
      status: 'CLARIFICATION_REQUESTED',
      open_clarification: { id: 9, note: 'Clarify scope', response_present: false },
    }
    expect(canAcceptDirective(clarifyWaiting)).toBe(false)
    expect(canClarifyDirective(clarifyWaiting)).toBe(false)
    expect(canRespondClarificationDirective(clarifyWaiting)).toBe(true)

    const clarifyAnswered = {
      id: 3,
      status: 'CLARIFICATION_REQUESTED',
      open_clarification: { id: 9, note: 'Clarify scope', response: 'Proceed with Q4.', response_present: true },
    }
    expect(canAcceptDirective(clarifyAnswered)).toBe(true)
    expect(canRespondClarificationDirective(clarifyAnswered)).toBe(false)

    const pendingComp = {
      id: 4,
      status: 'IN_PROGRESS',
      latest_completion_request: { id: 12, decision: null },
      latest_cancellation_request: { id: 22, status: 'PENDING', can_withdraw: true },
    }
    expect(canRequestCompletionDirective(pendingComp)).toBe(false)
    expect(canRequestCancelDirective(pendingComp)).toBe(false)
    expect(canDecideCompletionDirective(pendingComp)).toBe(true)
    expect(canDecideCancellationDirective(pendingComp)).toBe(true)

    const reopened = {
      id: 5,
      status: 'REOPENED',
      latest_completion_request: { id: 12, decision: 'REOPENED' },
      latest_cancellation_request: { id: 22, status: 'REJECTED' },
    }
    expect(canRequestCompletionDirective(reopened)).toBe(true)
    expect(canRequestCancelDirective(reopened)).toBe(true)
    expect(canDecideCompletionDirective(reopened)).toBe(false)
    expect(canDecideCancellationDirective(reopened)).toBe(false)
  })

  it('allows CEO Archive on COMPLETED and CANCELLED and blocks mutations on terminal directives', () => {
    expect(canArchiveDirective({ status: 'COMPLETED' })).toBe(true)
    expect(canArchiveDirective({ status: 'CANCELLED' })).toBe(true)
    expect(canArchiveDirective({ status: 'ARCHIVED' })).toBe(false)
    expect(canArchiveDirective({ status: 'IN_PROGRESS' })).toBe(false)

    const cancelledTerminal = {
      id: 6,
      status: 'CANCELLED',
      open_clarification: { id: 10, response_present: false },
      latest_completion_request: { id: 14, decision: null },
      latest_cancellation_request: { id: 24, status: 'PENDING' },
    }
    expect(canRespondClarificationDirective(cancelledTerminal)).toBe(false)
    expect(canDecideCompletionDirective(cancelledTerminal)).toBe(false)
    expect(canDecideCancellationDirective(cancelledTerminal)).toBe(false)
    expect(canRequestCancelDirective(cancelledTerminal)).toBe(false)
  })
})
