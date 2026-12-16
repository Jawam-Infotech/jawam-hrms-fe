// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import CEOHRWorkUpdatesCard from './CEOHRWorkUpdatesCard.jsx'

vi.mock('../../../../services/api/index.js', () => ({
  hrOpsApi: {
    getDirectives: vi.fn(),
    createDirective: vi.fn(),
    getWorkUpdates: vi.fn(),
    getBlockers: vi.fn(),
    resolveBlocker: vi.fn(),
    getCEOWorkload: vi.fn(),
    actOnDirective: vi.fn(),
    getDirectiveById: vi.fn(),
    decideCancellation: vi.fn(),
    decideCompletion: vi.fn(),
    respondClarification: vi.fn(),
    getCompletionEvidence: vi.fn(),
    downloadEvidence: vi.fn(),
  },
}))

vi.mock('../../../../services/api/employee.api.js', () => ({
  getEmployees: vi.fn(),
  getEmployeeById: vi.fn(),
}))

import { hrOpsApi } from '../../../../services/api/index.js'
import { getEmployeeById, getEmployees } from '../../../../services/api/employee.api.js'

afterEach(cleanup)

describe('CEOHRWorkUpdatesCard (C-01 & Real Backend Contract Shapes)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    hrOpsApi.getDirectives.mockReset()
    hrOpsApi.createDirective.mockReset()
    hrOpsApi.getDirectiveById.mockReset()
    hrOpsApi.actOnDirective.mockReset()
    hrOpsApi.decideCancellation.mockReset()
    hrOpsApi.decideCompletion.mockReset()
    hrOpsApi.respondClarification.mockReset()
    hrOpsApi.resolveBlocker.mockReset()
    getEmployeeById.mockResolvedValue(null)
    getEmployees.mockResolvedValue({
      count: 1,
      next: null,
      previous: null,
      results: [{ id: 14, first_name: 'Rohit', last_name: 'Sharma', username: 'rsharma', role: 'HR' }],
    })
    // Matches actual backend GET /hr-ops/work-updates/ root shape (no root today_summary, tomorrow_plan, employee_name)
    // and non-chronological history sorted by UTC recorded_at with `reason`
    hrOpsApi.getWorkUpdates.mockResolvedValue([
      {
        id: 1,
        employee_id: 14,
        local_date: '2026-12-01',
        late: false,
        history: [
          {
            id: 10,
            kind: 'SUBMISSION',
            parent_id: null,
            recorded_at: '2026-12-01T08:30:00Z',
            today_summary: 'Initial HR submission summary',
            tomorrow_plan: 'Initial tomorrow plan',
            reason: '',
            directive_progress: [
              { directive_id: 3, percentage: 50, work_summary: 'Half done', next_action: 'Finish tomorrow' },
            ],
          },
          {
            id: 11,
            kind: 'AMENDMENT',
            parent_id: 10,
            recorded_at: '2026-12-01T12:45:00Z',
            today_summary: 'Latest amended HR summary',
            tomorrow_plan: 'Updated next day plan',
            reason: 'Added EOD audit signoff',
            directive_progress: [
              { directive_id: 3, percentage: 90, work_summary: 'Nearly complete', next_action: 'Submit final proof' },
            ],
          },
        ],
      },
    ])
    hrOpsApi.getBlockers.mockResolvedValue([])
    hrOpsApi.getCEOWorkload.mockResolvedValue([])
  })

  it('derives CEO feed, details modal, previous revisions, and employee lookup from history & getEmployees without root assumptions', async () => {
    hrOpsApi.getDirectives.mockResolvedValue([
      { id: 1, title: 'D1', status: 'ASSIGNED', latest_completion_request: null },
      { id: 2, title: 'D2', status: 'ACCEPTED', latest_completion_request: null },
      {
        id: 3,
        title: 'D3 Complete Audit',
        status: 'IN_PROGRESS',
        latest_completion_request: {
          id: 77,
          requested_at: '2026-12-01T18:30:00+05:30',
          decision: null,
        },
      },
      { id: 4, title: 'D4', status: 'CLARIFICATION_REQUESTED', latest_completion_request: null },
      { id: 5, title: 'D5', status: 'REOPENED', latest_completion_request: null },
      { id: 6, title: 'D6', status: 'COMPLETED', latest_completion_request: { id: 88, decision: 'APPROVED' } },
    ])
    hrOpsApi.getCompletionEvidence.mockResolvedValue([
      { id: 91, original_name: 'ceo-evidence-file.pdf' },
    ])
    const blob = new Blob(['ceo-proof'], { type: 'application/pdf' })
    hrOpsApi.downloadEvidence.mockResolvedValue(blob)

    const origCreateObjectURL = window.URL.createObjectURL
    const origRevokeObjectURL = window.URL.revokeObjectURL
    window.URL.createObjectURL = vi.fn(() => 'blob:ceo-url')
    window.URL.revokeObjectURL = vi.fn()

    render(<CEOHRWorkUpdatesCard />)

    await waitFor(() => {
      // Total Directives = 6, Active = 4 (excludes REOPENED and COMPLETED)
      expect(screen.getByText('Active').parentElement.textContent).toContain('4')
      expect(screen.getByText('2026-12-01')).toBeDefined()
      expect(screen.getByText(/Rohit Sharma/)).toBeDefined()
      expect(screen.getByText('Latest amended HR summary')).toBeDefined()
      expect(screen.getByText('Submit final proof')).toBeDefined()
    })

    // Open Work Update Details modal and verify history + previous revisions + directive_progress
    fireEvent.click(screen.getByRole('button', { name: /View Details/i }))
    await waitFor(() => {
      expect(screen.getByText('HR Work Update Details')).toBeDefined()
      expect(screen.getByText('Updated next day plan')).toBeDefined()
      expect(screen.getByText('Added EOD audit signoff')).toBeDefined()
      expect(screen.getByText('D3 Complete Audit')).toBeDefined()
      expect(screen.getByText('90%')).toBeDefined()
      expect(screen.getByText(/Previous Revisions \(1\)/i)).toBeDefined()
      expect(screen.getByText('Initial HR submission summary')).toBeDefined()
    })
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))

    // Switch to Directives tab and verify latest_completion_request.id + mapped labels + original_name download
    fireEvent.click(screen.getByRole('button', { name: /Assigned Directives \(6\)/i }))
    await waitFor(() => {
      expect(screen.getByText('Completion pending')).toBeDefined()
      expect(screen.getByText('Completion approved')).toBeDefined()
      expect(screen.getAllByRole('button', { name: 'Evidence' }).length).toBe(2)
    })

    fireEvent.click(screen.getAllByRole('button', { name: 'Evidence' })[0])
    await waitFor(() => {
      expect(hrOpsApi.getCompletionEvidence).toHaveBeenCalledWith(77)
      expect(screen.getByText('ceo-evidence-file.pdf')).toBeDefined()
    })

    const anchorClickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    fireEvent.click(screen.getByRole('button', { name: 'Download' }))
    await waitFor(() => {
      expect(hrOpsApi.downloadEvidence).toHaveBeenCalledWith(91)
      expect(anchorClickSpy).toHaveBeenCalled()
    })

    anchorClickSpy.mockRestore()
    window.URL.createObjectURL = origCreateObjectURL
    window.URL.revokeObjectURL = origRevokeObjectURL
  })

  it('fetches paginated HR users and resolves first_name + last_name, username fallback, and missing employee fallback', async () => {
    getEmployees.mockImplementation(async ({ page } = {}) => {
      if (page === 2) {
        return {
          count: 2,
          next: null,
          previous: '/api/v1/users/?page=1&role=HR',
          results: [{ id: 15, first_name: '', last_name: '', username: 'priya.hr', role: 'HR' }],
        }
      }
      return {
        count: 2,
        next: '/api/v1/users/?page=2&role=HR',
        previous: null,
        results: [{ id: 14, first_name: 'Rohit', last_name: 'Sharma', username: 'rsharma', role: 'HR' }],
      }
    })
    hrOpsApi.getDirectives.mockResolvedValue([])
    hrOpsApi.getWorkUpdates.mockResolvedValue([
      {
        id: 1,
        employee_id: 14,
        local_date: '2026-12-01',
        late: false,
        history: [{ id: 10, recorded_at: '2026-12-01T08:00:00Z', today_summary: 'Update A', directive_progress: [] }],
      },
      {
        id: 2,
        employee_id: 15,
        local_date: '2026-12-01',
        late: false,
        history: [{ id: 11, recorded_at: '2026-12-01T09:00:00Z', today_summary: 'Update B', directive_progress: [] }],
      },
      {
        id: 3,
        employee_id: 99,
        local_date: '2026-12-01',
        late: false,
        history: [{ id: 12, recorded_at: '2026-12-01T10:00:00Z', today_summary: 'Update C', directive_progress: [] }],
      },
    ])

    render(<CEOHRWorkUpdatesCard />)

    await waitFor(() => {
      expect(getEmployees).toHaveBeenCalledWith({ page: 1, page_size: 100, role: 'HR' })
      expect(getEmployees).toHaveBeenCalledWith({ page: 2, page_size: 100, role: 'HR' })
      expect(screen.getByText(/Rohit Sharma/)).toBeDefined()
      expect(screen.getByText(/priya\.hr/)).toBeDefined()
      expect(screen.getByText(/HR #99/)).toBeDefined()
    })

    // Also verify Assign Directive dropdown lists HR users from both pages
    fireEvent.click(screen.getByRole('button', { name: /Assign Directive to HR/i }))
    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'Rohit Sharma' })).toBeDefined()
      expect(screen.getByRole('option', { name: 'priya.hr' })).toBeDefined()
    })
  })

  it('falls back safely to HR #<id> when getEmployees API fails', async () => {
    getEmployees.mockRejectedValue(new Error('Network error'))
    hrOpsApi.getDirectives.mockResolvedValue([
      { id: 1, title: 'Fallback Dir', status: 'ASSIGNED', owner_id: 14, latest_completion_request: null },
    ])

    render(<CEOHRWorkUpdatesCard />)

    await waitFor(() => {
      expect(screen.getByText(/HR #14/)).toBeDefined()
      expect(screen.getByText('Latest amended HR summary')).toBeDefined()
    })
  })

  it('displays cancellation details, shows Archive on COMPLETED & CANCELLED only, enforces in-flight/error handling, and resolves non-HR owners via getEmployeeById', async () => {
    getEmployees.mockResolvedValue({
      count: 1,
      next: null,
      results: [{ id: 14, first_name: 'Rohit', last_name: 'Sharma', username: 'rsharma', role: 'HR' }],
    })
    getEmployeeById.mockImplementation(async (id) => {
      if (Number(id) === 27) {
        return { id: 27, first_name: 'Meera', last_name: 'Nair', username: 'mnair', role: 'TL', is_active: false }
      }
      return null
    })

    hrOpsApi.getDirectives.mockResolvedValue([
      {
        id: 1,
        title: 'Cancelled Dir With Superseded Completion',
        status: 'CANCELLED',
        owner_id: 27,
        latest_completion_request: { id: 70, decision: 'SUPERSEDED' },
        latest_cancellation_request: {
          id: 30,
          status: 'APPROVED',
          decision: 'APPROVED',
          reason: 'Quarter priorities shifted',
          can_withdraw: false,
        },
      },
      {
        id: 2,
        title: 'Completed Dir',
        status: 'COMPLETED',
        owner_id: 14,
        latest_completion_request: { id: 71, decision: 'APPROVED' },
        latest_cancellation_request: {
          id: 31,
          status: 'REJECTED',
          decision: 'REJECTED',
          reason: 'Earlier cancel request',
          decision_reason: 'Need delivery first',
          can_withdraw: false,
        },
      },
      {
        id: 3,
        title: 'Active Reopened Dir',
        status: 'REOPENED',
        owner_id: 14,
        latest_completion_request: { id: 72, decision: 'REOPENED' },
        latest_cancellation_request: {
          id: 32,
          status: 'WITHDRAWN',
          decision: 'WITHDRAWN',
          reason: 'Original reason',
          withdrawal_reason: 'Owner withdrew cancellation',
          can_withdraw: false,
        },
      },
      {
        id: 4,
        title: 'Already Archived Dir',
        status: 'ARCHIVED',
        owner_id: 14,
        latest_completion_request: null,
        latest_cancellation_request: null,
      },
    ])

    let resolveArchive
    hrOpsApi.actOnDirective.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveArchive = resolve
        })
    )

    render(<CEOHRWorkUpdatesCard />)

    const directivesTabBtn = await screen.findByRole('button', { name: /Assigned Directives \(4\)/i })
    fireEvent.click(directivesTabBtn)
    await waitFor(() => {
      expect(screen.getByText('Cancelled Dir With Superseded Completion')).toBeDefined()
    })

    // Non-HR former owner 27 resolved via getEmployeeById fallback once; HR user 14 NOT queried individually
    expect(getEmployeeById).toHaveBeenCalledTimes(1)
    expect(getEmployeeById).toHaveBeenCalledWith(27)
    expect(screen.getByText(/Meera Nair/)).toBeDefined()

    const cardFor = (title) => screen.getByText(title).closest('.rounded-2xl')

    // CANCELLED directive: Completion superseded label, Cancellation approved + reason, Archive button visible (no Phase 3/4 buttons)
    const cancelledCard = within(cardFor('Cancelled Dir With Superseded Completion'))
    expect(cancelledCard.getByText('Completion superseded')).toBeDefined()
    expect(cancelledCard.getByText('Cancellation approved')).toBeDefined()
    expect(cancelledCard.getByText(/Quarter priorities shifted/)).toBeDefined()
    expect(cancelledCard.getByRole('button', { name: 'Archive' })).toBeDefined()
    expect(cancelledCard.queryByRole('button', { name: /Approve Completion/i })).toBeNull()

    // COMPLETED directive: Archive visible + rejection reason shown
    const completedCard = within(cardFor('Completed Dir'))
    expect(completedCard.getByRole('button', { name: 'Archive' })).toBeDefined()
    expect(completedCard.getByText(/Need delivery first/)).toBeDefined()

    // REOPENED & ARCHIVED: Archive MUST NOT be shown; WITHDRAWN reason rendered on REOPENED
    const reopenedCard = within(cardFor('Active Reopened Dir'))
    expect(reopenedCard.queryByRole('button', { name: 'Archive' })).toBeNull()
    expect(reopenedCard.getByText(/Owner withdrew cancellation/)).toBeDefined()
    expect(within(cardFor('Already Archived Dir')).queryByRole('button', { name: 'Archive' })).toBeNull()

    // Archive double-click guard + success reload
    fireEvent.click(cancelledCard.getByRole('button', { name: 'Archive' }))
    await waitFor(() => {
      expect(cancelledCard.getByRole('button', { name: 'Archiving...' }).disabled).toBe(true)
    })
    fireEvent.click(cancelledCard.getByRole('button', { name: 'Archiving...' }))
    expect(hrOpsApi.actOnDirective).toHaveBeenCalledTimes(1)
    expect(hrOpsApi.actOnDirective).toHaveBeenCalledWith(1, 'archive', undefined)
    resolveArchive({ id: 1, status: 'ARCHIVED' })
    await waitFor(() => {
      expect(hrOpsApi.getDirectives).toHaveBeenCalledTimes(2)
    })

    // 409 error on Archive reloads directives instead of silently changing state
    hrOpsApi.actOnDirective.mockRejectedValueOnce({
      response: { status: 409, data: { code: 'not_terminal', detail: 'Not terminal' } },
    })
    fireEvent.click(completedCard.getByRole('button', { name: 'Archive' }))
    await waitFor(() => {
      expect(screen.getByText('Only completed or cancelled directives can be archived.')).toBeDefined()
      expect(hrOpsApi.getDirectives).toHaveBeenCalledTimes(3)
    })

    // CEO Cancel modal: 400 keeps modal open without reload
    fireEvent.click(reopenedCard.getByRole('button', { name: 'Cancel' }))
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Closing scope' } })
    hrOpsApi.actOnDirective.mockRejectedValueOnce({
      response: { status: 400, data: { code: 'invalid_field', detail: 'Invalid reason' } },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    await waitFor(() => {
      expect(screen.getByText(/valid text for all required fields/i)).toBeDefined()
    })
    expect(screen.getByText('Cancel Directive')).toBeDefined()
    expect(hrOpsApi.getDirectives).toHaveBeenCalledTimes(3)
  })

  it('displays clarifications, validates and submits CEO response without optimistic mutation, prevents duplicates, and handles 400/403/404/409/network errors', async () => {
    const initialDirectives = [
      {
        id: 101,
        title: 'Pending Clarification Dir',
        status: 'CLARIFICATION_REQUESTED',
        owner_id: 14,
        open_clarification: {
          id: 901,
          note: 'Are remote contractors in scope?',
          raised_at: '2026-12-01T10:15:00+05:30',
          response: null,
          responded_at: null,
          response_present: false,
        },
      },
      {
        id: 102,
        title: 'Already Answered Dir',
        status: 'CLARIFICATION_REQUESTED',
        owner_id: 14,
        open_clarification: {
          id: 902,
          note: 'Which quarter baseline applies?',
          raised_at: '2026-12-01T08:00:00+05:30',
          response: 'Use Q3 baseline.',
          responded_at: '2026-12-01T09:30:00+05:30',
          response_present: true,
        },
      },
      {
        id: 103,
        title: 'Terminal Cancelled With Open Clarif',
        status: 'CANCELLED',
        owner_id: 14,
        open_clarification: {
          id: 903,
          note: 'Question raised before cancel',
          raised_at: '2026-12-01T07:00:00+05:30',
          response: null,
          responded_at: null,
          response_present: false,
        },
      },
    ]

    const reloadedDirectivesAfterAnswer = [
      {
        ...initialDirectives[0],
        open_clarification: {
          id: 901,
          note: 'Are remote contractors in scope?',
          raised_at: '2026-12-01T10:15:00+05:30',
          response: 'Yes, include APAC contractors.',
          responded_at: '2026-12-01T14:20:00+05:30',
          response_present: true,
        },
      },
      initialDirectives[1],
      initialDirectives[2],
    ]

    hrOpsApi.getDirectives
      .mockResolvedValueOnce(initialDirectives)
      .mockResolvedValueOnce(reloadedDirectivesAfterAnswer)
      .mockResolvedValue(reloadedDirectivesAfterAnswer)

    let resolveRespond
    hrOpsApi.respondClarification.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveRespond = resolve
        })
    )

    render(<CEOHRWorkUpdatesCard />)

    const directivesTabBtn = await screen.findByRole('button', { name: /Assigned Directives \(3\)/i })
    fireEvent.click(directivesTabBtn)
    await waitFor(() => {
      expect(screen.getByText('Pending Clarification Dir')).toBeDefined()
    })

    const cardFor = (title) => screen.getByText(title).closest('.rounded-2xl')

    // Card 101 (unanswered, active): shows note + raised_at + Awaiting CEO answer + Respond Clarification
    const pendingCard = within(cardFor('Pending Clarification Dir'))
    expect(pendingCard.getByText('Awaiting CEO answer')).toBeDefined()
    expect(pendingCard.getByText(/Are remote contractors in scope\?/)).toBeDefined()
    expect(pendingCard.getByText(/Raised: 2026-12-01 10:15 AM/)).toBeDefined()
    expect(pendingCard.queryByText(/CEO Response:/i)).toBeNull()
    expect(pendingCard.getByRole('button', { name: 'Respond Clarification' })).toBeDefined()

    // Card 102 (answered): shows Answered + response + responded_at, hides Respond Clarification
    const answeredCard = within(cardFor('Already Answered Dir'))
    expect(answeredCard.getByText('Answered')).toBeDefined()
    expect(answeredCard.getByText(/Use Q3 baseline\./)).toBeDefined()
    expect(answeredCard.getByText(/Responded: 2026-12-01 9:30 AM/)).toBeDefined()
    expect(answeredCard.queryByRole('button', { name: 'Respond Clarification' })).toBeNull()

    // Card 103 (terminal CANCELLED): hides Respond Clarification even if response_present is false
    const terminalCard = within(cardFor('Terminal Cancelled With Open Clarif'))
    expect(terminalCard.queryByRole('button', { name: 'Respond Clarification' })).toBeNull()

    // Open response modal
    fireEvent.click(pendingCard.getByRole('button', { name: 'Respond Clarification' }))
    expect(screen.getByText('Respond to Clarification')).toBeDefined()

    // Whitespace-only input keeps Submit disabled and raw submit rejects cleanly without calling API
    const textarea = screen.getByLabelText(/CEO Response \*/i)
    const submitBtn = screen.getByRole('button', { name: 'Submit Response' })
    expect(submitBtn.disabled).toBe(true)
    fireEvent.change(textarea, { target: { value: '   ' } })
    expect(submitBtn.disabled).toBe(true)
    fireEvent.submit(textarea.closest('form'))
    await waitFor(() => {
      expect(screen.getByText(/non-empty clarification response is required/i)).toBeDefined()
    })
    expect(hrOpsApi.respondClarification).not.toHaveBeenCalled()

    // Valid response trims whitespace, prevents duplicate submissions, does not optimistically answer before resolve
    fireEvent.change(textarea, { target: { value: '  Yes, include APAC contractors.  ' } })
    expect(submitBtn.disabled).toBe(false)
    fireEvent.click(submitBtn)

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Submitting...' }).disabled).toBe(true)
    })
    // Second submit while in flight is ignored
    fireEvent.click(screen.getByRole('button', { name: 'Submitting...' }))
    fireEvent.submit(textarea.closest('form'))
    expect(hrOpsApi.respondClarification).toHaveBeenCalledTimes(1)
    expect(hrOpsApi.respondClarification).toHaveBeenCalledWith(901, {
      response: 'Yes, include APAC contractors.',
    })
    // Not optimistically marked Answered before backend resolves + reloads
    expect(pendingCard.getByText('Awaiting CEO answer')).toBeDefined()

    resolveRespond({ id: 901, response: 'Yes, include APAC contractors.' })
    await waitFor(() => {
      expect(screen.getByText(/Clarification response submitted for "Pending Clarification Dir"/i)).toBeDefined()
      expect(hrOpsApi.getDirectives).toHaveBeenCalledTimes(2)
      expect(pendingCard.getByText('Answered')).toBeDefined()
      expect(pendingCard.getByText(/Yes, include APAC contractors\./)).toBeDefined()
    })
  })

  it('handles 400 validation, network failure, 403 ceo_only, 404 not_found, and 409 not_changeable during clarification response', async () => {
    const openClarifDirective = {
      id: 201,
      title: 'Error Path Dir',
      status: 'CLARIFICATION_REQUESTED',
      owner_id: 14,
      open_clarification: {
        id: 999,
        note: 'Clarify rollout timeline',
        raised_at: '2026-12-01T11:00:00+05:30',
        response: null,
        responded_at: null,
        response_present: false,
      },
    }
    const terminalDirective = {
      ...openClarifDirective,
      status: 'CANCELLED',
    }

    hrOpsApi.getDirectives.mockResolvedValue([openClarifDirective])

    render(<CEOHRWorkUpdatesCard />)

    const directivesTabBtn = await screen.findByRole('button', { name: /Assigned Directives \(1\)/i })
    fireEvent.click(directivesTabBtn)
    await waitFor(() => {
      expect(screen.getByText('Error Path Dir')).toBeDefined()
    })

    // 1) HTTP 400 keeps modal open, displays validation feedback, preserves input, and does NOT reload
    fireEvent.click(screen.getByRole('button', { name: 'Respond Clarification' }))
    const input = screen.getByLabelText(/CEO Response \*/i)
    fireEvent.change(input, { target: { value: 'Draft response text' } })
    hrOpsApi.respondClarification.mockRejectedValueOnce({
      response: { status: 400, data: { code: 'response_required', detail: 'Response is required.' } },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Submit Response' }))
    await waitFor(() => {
      expect(screen.getByText('A non-empty clarification response is required.')).toBeDefined()
    })
    expect(screen.getByText('Respond to Clarification')).toBeDefined()
    expect(screen.getByLabelText(/CEO Response \*/i).value).toBe('Draft response text')
    expect(hrOpsApi.getDirectives).toHaveBeenCalledTimes(1)

    // 2) Network error keeps modal open, shows useful error, and preserves entered response
    hrOpsApi.respondClarification.mockRejectedValueOnce(new Error('Network Timeout'))
    fireEvent.click(screen.getByRole('button', { name: 'Submit Response' }))
    await waitFor(() => {
      expect(screen.getByText('Network Timeout')).toBeDefined()
    })
    expect(screen.getByText('Respond to Clarification')).toBeDefined()
    expect(screen.getByLabelText(/CEO Response \*/i).value).toBe('Draft response text')
    expect(hrOpsApi.getDirectives).toHaveBeenCalledTimes(1)

    // 3) HTTP 403 ceo_only displays error, closes modal, and refreshes directives
    hrOpsApi.respondClarification.mockRejectedValueOnce({
      response: { status: 403, data: { code: 'ceo_only', detail: 'CEO only' } },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Submit Response' }))
    await waitFor(() => {
      expect(screen.getByText('Only the CEO can perform this action.')).toBeDefined()
      expect(screen.queryByText('Respond to Clarification')).toBeNull()
      expect(hrOpsApi.getDirectives).toHaveBeenCalledTimes(2)
    })

    // 4) HTTP 404 not_found displays error, closes modal, and refreshes directives
    fireEvent.click(screen.getByRole('button', { name: 'Respond Clarification' }))
    fireEvent.change(screen.getByLabelText(/CEO Response \*/i), { target: { value: 'Another attempt' } })
    hrOpsApi.respondClarification.mockRejectedValueOnce({
      response: { status: 404, data: { code: 'not_found', detail: 'Not found' } },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Submit Response' }))
    await waitFor(() => {
      expect(screen.getByText(/could not be found/i)).toBeDefined()
      expect(screen.queryByText('Respond to Clarification')).toBeNull()
      expect(hrOpsApi.getDirectives).toHaveBeenCalledTimes(3)
    })

    // 5) HTTP 409 not_changeable explains directive is terminal, reloads into terminal state, and hides Respond Clarification
    fireEvent.click(screen.getByRole('button', { name: 'Respond Clarification' }))
    fireEvent.change(screen.getByLabelText(/CEO Response \*/i), { target: { value: 'Final guidance' } })
    hrOpsApi.getDirectives.mockResolvedValueOnce([terminalDirective])
    hrOpsApi.respondClarification.mockRejectedValueOnce({
      response: { status: 409, data: { code: 'not_changeable', detail: 'Terminal directive' } },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Submit Response' }))
    await waitFor(() => {
      expect(screen.getByText('This directive is already terminal and cannot be modified.')).toBeDefined()
      expect(screen.queryByText('Respond to Clarification')).toBeNull()
      expect(hrOpsApi.getDirectives).toHaveBeenCalledTimes(4)
      expect(screen.queryByRole('button', { name: 'Respond Clarification' })).toBeNull()
    })
  })

  it('displays pending cancellations, approves (no reason) & rejects (trimmed reason) via E3 with duplicate guards, and shows supersession warning on direct cancel', async () => {
    const initialDirectives = [
      {
        id: 11,
        title: 'Pending Cancel One',
        status: 'IN_PROGRESS',
        owner_id: 14,
        latest_cancellation_request: {
          id: 601,
          status: 'PENDING',
          decision: null,
          reason: 'Scope deprecated by client',
          can_withdraw: false,
        },
      },
      {
        id: 12,
        title: 'Pending Cancel Two',
        status: 'ACCEPTED',
        owner_id: 14,
        latest_cancellation_request: {
          id: 602,
          status: 'PENDING',
          decision: null,
          reason: 'Owner wants drop',
          can_withdraw: false,
        },
      },
      {
        id: 13,
        title: 'Already Decided Cancel Dir',
        status: 'IN_PROGRESS',
        owner_id: 14,
        latest_cancellation_request: {
          id: 603,
          status: 'REJECTED',
          decision: 'REJECTED',
          reason: 'Earlier try',
          decision_reason: 'Must complete',
          can_withdraw: false,
        },
      },
    ]

    const afterApproveList = [
      {
        ...initialDirectives[0],
        status: 'CANCELLED',
        latest_cancellation_request: {
          id: 601,
          status: 'APPROVED',
          decision: 'APPROVED',
          reason: 'Scope deprecated by client',
          can_withdraw: false,
        },
      },
      initialDirectives[1],
      initialDirectives[2],
    ]

    const afterRejectList = [
      afterApproveList[0],
      {
        ...initialDirectives[1],
        status: 'ACCEPTED',
        latest_cancellation_request: {
          id: 602,
          status: 'REJECTED',
          decision: 'REJECTED',
          reason: 'Owner wants drop',
          decision_reason: 'Deliver compliance report first',
          can_withdraw: false,
        },
      },
      initialDirectives[2],
    ]

    hrOpsApi.getDirectives
      .mockResolvedValueOnce(initialDirectives)
      .mockResolvedValueOnce(afterApproveList)
      .mockResolvedValue(afterRejectList)

    let resolveApprove
    hrOpsApi.decideCancellation.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveApprove = resolve
        })
    )

    render(<CEOHRWorkUpdatesCard />)

    const directivesTabBtn = await screen.findByRole('button', { name: /Assigned Directives \(3\)/i })
    fireEvent.click(directivesTabBtn)
    await waitFor(() => {
      expect(screen.getByText('Pending Cancel One')).toBeDefined()
    })

    const cardFor = (title) => screen.getByText(title).closest('.rounded-2xl')

    // Pending directives expose Approve Request & Reject Request; decided/non-pending hides them
    const cardOne = within(cardFor('Pending Cancel One'))
    expect(cardOne.getByText('Cancellation pending')).toBeDefined()
    expect(cardOne.getByText(/Scope deprecated by client/)).toBeDefined()
    expect(cardOne.getByRole('button', { name: 'Approve Request' })).toBeDefined()
    expect(cardOne.getByRole('button', { name: 'Reject Request' })).toBeDefined()

    const cardThree = within(cardFor('Already Decided Cancel Dir'))
    expect(cardThree.queryByRole('button', { name: 'Approve Request' })).toBeNull()
    expect(cardThree.queryByRole('button', { name: 'Reject Request' })).toBeNull()

    // Direct Cancel modal displays supersession warning for pending cancellation & completion requests
    fireEvent.click(cardThree.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByText(/pending cancellation requests and pending completion requests as/i)).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: '×' }))

    // Approve Request modal: states consequence, has NO reason input field, guards double-click, sends cancellation id 601 with { action: 'APPROVE' } only
    fireEvent.click(cardOne.getByRole('button', { name: 'Approve Request' }))
    expect(screen.getByText('Approve Cancellation Request')).toBeDefined()
    expect(screen.getByText(/mark the directive as/i)).toBeDefined()
    expect(screen.queryByRole('textbox')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Confirm Approval' }))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Approving...' }).disabled).toBe(true)
    })
    fireEvent.click(screen.getByRole('button', { name: 'Approving...' }))
    expect(hrOpsApi.decideCancellation).toHaveBeenCalledTimes(1)
    expect(hrOpsApi.decideCancellation).toHaveBeenCalledWith(601, { action: 'APPROVE' })
    // Not optimistically changed before backend resolves
    expect(cardOne.getByText('Cancellation pending')).toBeDefined()

    resolveApprove({ id: 601, directive_id: 11, source: 'APPROVED_REQUEST' })
    await waitFor(() => {
      expect(screen.getByText(/Cancellation request approved for "Pending Cancel One"/i)).toBeDefined()
      expect(hrOpsApi.getDirectives).toHaveBeenCalledTimes(2)
      expect(cardOne.getByText('Cancellation approved')).toBeDefined()
    })

    // Reject Request modal: validates whitespace, trims reason, uses cancellation id 602, prevents duplicates, reloads
    const cardTwo = within(cardFor('Pending Cancel Two'))
    fireEvent.click(cardTwo.getByRole('button', { name: 'Reject Request' }))
    expect(screen.getByText('Reject Cancellation Request')).toBeDefined()

    const rejectInput = screen.getByLabelText(/Rejection Reason \*/i)
    const rejectSubmitBtn = screen.getByRole('button', { name: 'Confirm Rejection' })
    expect(rejectSubmitBtn.disabled).toBe(true)
    fireEvent.change(rejectInput, { target: { value: '   ' } })
    expect(rejectSubmitBtn.disabled).toBe(true)
    fireEvent.submit(rejectInput.closest('form'))
    await waitFor(() => {
      expect(screen.getByText(/non-empty rejection reason is required/i)).toBeDefined()
    })
    expect(hrOpsApi.decideCancellation).toHaveBeenCalledTimes(1)

    let resolveReject
    hrOpsApi.decideCancellation.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveReject = resolve
        })
    )
    fireEvent.change(rejectInput, { target: { value: '  Deliver compliance report first  ' } })
    expect(rejectSubmitBtn.disabled).toBe(false)
    fireEvent.click(rejectSubmitBtn)

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Rejecting...' }).disabled).toBe(true)
    })
    fireEvent.submit(rejectInput.closest('form'))
    expect(hrOpsApi.decideCancellation).toHaveBeenCalledTimes(2)
    expect(hrOpsApi.decideCancellation).toHaveBeenNthCalledWith(2, 602, {
      action: 'REJECT',
      reason: 'Deliver compliance report first',
    })

    resolveReject({ id: 602, directive_id: 12, status: 'REJECTED' })
    await waitFor(() => {
      expect(screen.getByText(/Cancellation request rejected for "Pending Cancel Two"/i)).toBeDefined()
      expect(hrOpsApi.getDirectives).toHaveBeenCalledTimes(3)
      expect(cardTwo.getByText('Cancellation rejected')).toBeDefined()
      expect(cardTwo.getByText(/Deliver compliance report first/)).toBeDefined()
    })
  })

  it('handles 400 (keeps modal & reason), network, 403, 404, and 409 errors on CEO cancellation decide', async () => {
    hrOpsApi.getDirectives.mockResolvedValue([
      {
        id: 50,
        title: 'Cancel Decide Error Dir',
        status: 'IN_PROGRESS',
        owner_id: 14,
        latest_cancellation_request: {
          id: 750,
          status: 'PENDING',
          decision: null,
          reason: 'Original cancel reason',
          can_withdraw: false,
        },
      },
    ])

    render(<CEOHRWorkUpdatesCard />)

    const directivesTabBtn = await screen.findByRole('button', { name: /Assigned Directives \(1\)/i })
    fireEvent.click(directivesTabBtn)
    await waitFor(() => {
      expect(screen.getByText('Cancel Decide Error Dir')).toBeDefined()
    })

    // 400 on REJECT keeps modal open & preserves entered reason without reloading
    fireEvent.click(screen.getByRole('button', { name: 'Reject Request' }))
    fireEvent.change(screen.getByLabelText(/Rejection Reason \*/i), { target: { value: 'Need signoff' } })
    hrOpsApi.decideCancellation.mockRejectedValueOnce({
      response: { status: 400, data: { code: 'invalid_field', detail: 'Invalid reason' } },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Rejection' }))
    await waitFor(() => {
      expect(screen.getByText(/valid text for all required fields/i)).toBeDefined()
    })
    expect(screen.getByText('Reject Cancellation Request')).toBeDefined()
    expect(screen.getByLabelText(/Rejection Reason \*/i).value).toBe('Need signoff')
    expect(hrOpsApi.getDirectives).toHaveBeenCalledTimes(1)

    // Network error keeps modal open & preserves text
    hrOpsApi.decideCancellation.mockRejectedValueOnce(new Error('Decide Network Error'))
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Rejection' }))
    await waitFor(() => {
      expect(screen.getByText('Decide Network Error')).toBeDefined()
    })
    expect(screen.getByLabelText(/Rejection Reason \*/i).value).toBe('Need signoff')
    expect(hrOpsApi.getDirectives).toHaveBeenCalledTimes(1)

    // 403 ceo_only closes modal, shows error, refreshes
    hrOpsApi.decideCancellation.mockRejectedValueOnce({
      response: { status: 403, data: { code: 'ceo_only', detail: 'CEO only' } },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Rejection' }))
    await waitFor(() => {
      expect(screen.getByText('Only the CEO can perform this action.')).toBeDefined()
      expect(screen.queryByText('Reject Cancellation Request')).toBeNull()
      expect(hrOpsApi.getDirectives).toHaveBeenCalledTimes(2)
    })

    // 404 not_found on APPROVE closes modal, shows error, refreshes
    fireEvent.click(screen.getByRole('button', { name: 'Approve Request' }))
    hrOpsApi.decideCancellation.mockRejectedValueOnce({
      response: { status: 404, data: { code: 'not_found', detail: 'Missing request' } },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Approval' }))
    await waitFor(() => {
      expect(screen.getByText(/could not be found/i)).toBeDefined()
      expect(screen.queryByText('Approve Cancellation Request')).toBeNull()
      expect(hrOpsApi.getDirectives).toHaveBeenCalledTimes(3)
    })

    // 409 already_decided closes modal, shows error, refreshes
    fireEvent.click(screen.getByRole('button', { name: 'Approve Request' }))
    hrOpsApi.decideCancellation.mockRejectedValueOnce({
      response: { status: 409, data: { code: 'already_decided', detail: 'Already decided' } },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Approval' }))
    await waitFor(() => {
      expect(screen.getByText('This request was already decided by someone else.')).toBeDefined()
      expect(screen.queryByText('Approve Cancellation Request')).toBeNull()
      expect(hrOpsApi.getDirectives).toHaveBeenCalledTimes(4)
    })
  })

  it('approves and reopens pending completion requests via E6 with validation, duplicate guards, supersession notice, and 400/network/403/404/409 handling', async () => {
    const initialDirectives = [
      {
        id: 81,
        title: 'Completion Pending With Cancel',
        status: 'IN_PROGRESS',
        owner_id: 14,
        latest_completion_request: {
          id: 901,
          requested_at: '2026-12-02T11:00:00+05:30',
          decision: null,
        },
        latest_cancellation_request: {
          id: 301,
          status: 'PENDING',
          decision: null,
          reason: 'Asked earlier',
          can_withdraw: false,
        },
      },
      {
        id: 82,
        title: 'Completion Pending To Reopen',
        status: 'ACCEPTED',
        owner_id: 14,
        latest_completion_request: {
          id: 902,
          requested_at: '2026-12-02T12:00:00+05:30',
          decision: null,
        },
        latest_cancellation_request: null,
      },
      {
        id: 83,
        title: 'Terminal Superseded Completion Dir',
        status: 'CANCELLED',
        owner_id: 14,
        latest_completion_request: {
          id: 903,
          requested_at: '2026-12-01T10:00:00+05:30',
          decision: 'SUPERSEDED',
        },
      },
    ]

    const afterApproveList = [
      {
        ...initialDirectives[0],
        status: 'COMPLETED',
        latest_completion_request: { id: 901, requested_at: '2026-12-02T11:00:00+05:30', decision: 'APPROVED' },
        latest_cancellation_request: {
          id: 301,
          status: 'SUPERSEDED',
          decision: 'SUPERSEDED',
          reason: 'Asked earlier',
          can_withdraw: false,
        },
      },
      initialDirectives[1],
      initialDirectives[2],
    ]

    const afterReopenList = [
      afterApproveList[0],
      {
        ...initialDirectives[1],
        status: 'REOPENED',
        latest_completion_request: { id: 902, requested_at: '2026-12-02T12:00:00+05:30', decision: 'REOPENED' },
      },
      initialDirectives[2],
    ]

    hrOpsApi.getDirectives
      .mockResolvedValueOnce(initialDirectives)
      .mockResolvedValueOnce(afterApproveList)
      .mockResolvedValue(afterReopenList)

    let resolveApprove
    hrOpsApi.decideCompletion.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveApprove = resolve
        })
    )

    render(<CEOHRWorkUpdatesCard />)

    const directivesTabBtn = await screen.findByRole('button', { name: /Assigned Directives \(3\)/i })
    fireEvent.click(directivesTabBtn)
    await waitFor(() => {
      expect(screen.getByText('Completion Pending With Cancel')).toBeDefined()
    })

    const cardFor = (title) => screen.getByText(title).closest('.rounded-2xl')
    const cardOne = within(cardFor('Completion Pending With Cancel'))
    const cardTwo = within(cardFor('Completion Pending To Reopen'))
    const cardThree = within(cardFor('Terminal Superseded Completion Dir'))

    expect(cardOne.getByRole('button', { name: 'Approve Completion' })).toBeDefined()
    expect(cardOne.getByRole('button', { name: 'Reopen Completion' })).toBeDefined()
    expect(cardThree.queryByRole('button', { name: 'Approve Completion' })).toBeNull()
    expect(cardThree.queryByRole('button', { name: 'Reopen Completion' })).toBeNull()

    // Approve Completion: confirms COMPLETED status without unsupported supersession claim, NO reason field, prevents duplicates, refreshes
    fireEvent.click(cardOne.getByRole('button', { name: 'Approve Completion' }))
    expect(screen.getByText('Approve Completion Request')).toBeDefined()
    const approvalModal = screen.getByText('Approve Completion Request').closest('.fixed')
    expect(approvalModal.textContent).toContain('Approving completion will mark this directive as COMPLETED.')
    expect(approvalModal.textContent).not.toMatch(/superseded/i)
    expect(screen.queryByRole('textbox')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Confirm Approval' }))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Approving...' }).disabled).toBe(true)
    })
    fireEvent.click(screen.getByRole('button', { name: 'Approving...' }))
    expect(hrOpsApi.decideCompletion).toHaveBeenCalledTimes(1)
    expect(hrOpsApi.decideCompletion).toHaveBeenCalledWith(901, { outcome: 'APPROVED' })
    expect(cardOne.getByText('Completion pending')).toBeDefined()

    resolveApprove({ id: 81, status: 'COMPLETED' })
    await waitFor(() => {
      expect(screen.getByText(/Completion approved for "Completion Pending With Cancel"/i)).toBeDefined()
      expect(hrOpsApi.getDirectives).toHaveBeenCalledTimes(2)
      expect(cardOne.getByText('Completion approved')).toBeDefined()
      expect(cardOne.getByText('Cancellation superseded')).toBeDefined()
    })

    // Reopen Completion: validates whitespace, 400/network preserve input, valid submits REOPENED + trimmed reason
    fireEvent.click(cardTwo.getByRole('button', { name: 'Reopen Completion' }))
    expect(screen.getByText('Reopen Completion Request')).toBeDefined()
    const reasonInput = screen.getByLabelText(/Reopen Reason \*/i)
    const reopenSubmitBtn = screen.getByRole('button', { name: 'Confirm Reopen' })
    expect(reopenSubmitBtn.disabled).toBe(true)

    fireEvent.change(reasonInput, { target: { value: '   ' } })
    expect(reopenSubmitBtn.disabled).toBe(true)
    fireEvent.submit(reasonInput.closest('form'))
    await waitFor(() => {
      expect(screen.getByText('A non-empty reason is required to reopen completion.')).toBeDefined()
    })
    expect(hrOpsApi.decideCompletion).toHaveBeenCalledTimes(1)

    fireEvent.change(reasonInput, { target: { value: '  Attach Q4 verification sheet  ' } })
    hrOpsApi.decideCompletion.mockRejectedValueOnce({
      response: { status: 400, data: { code: 'reason_required', detail: 'Reason required' } },
    })
    fireEvent.click(reopenSubmitBtn)
    await waitFor(() => {
      expect(screen.getByText(/rejection reason is mandatory/i)).toBeDefined()
    })
    expect(screen.getByLabelText(/Reopen Reason \*/i).value).toBe('  Attach Q4 verification sheet  ')
    expect(hrOpsApi.getDirectives).toHaveBeenCalledTimes(2)

    hrOpsApi.decideCompletion.mockRejectedValueOnce(new Error('Reopen Server Down'))
    fireEvent.click(reopenSubmitBtn)
    await waitFor(() => {
      expect(screen.getByText('Reopen Server Down')).toBeDefined()
    })
    expect(screen.getByLabelText(/Reopen Reason \*/i).value).toBe('  Attach Q4 verification sheet  ')

    let resolveReopen
    hrOpsApi.decideCompletion.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveReopen = resolve
        })
    )
    fireEvent.click(reopenSubmitBtn)
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Reopening...' }).disabled).toBe(true)
    })
    fireEvent.submit(reasonInput.closest('form'))
    expect(hrOpsApi.decideCompletion).toHaveBeenCalledTimes(4)
    expect(hrOpsApi.decideCompletion).toHaveBeenNthCalledWith(4, 902, {
      outcome: 'REOPENED',
      reason: 'Attach Q4 verification sheet',
    })

    resolveReopen({ id: 82, status: 'REOPENED' })
    await waitFor(() => {
      expect(screen.getByText(/Directive reopened for "Completion Pending To Reopen"/i)).toBeDefined()
      expect(hrOpsApi.getDirectives).toHaveBeenCalledTimes(3)
      expect(cardTwo.getByText('Completion reopened')).toBeDefined()
    })
  })

  it('handles 403/404/409 on E6 completion decide and loads E12 directive details with assigned_by_id & progress_history', async () => {
    hrOpsApi.getDirectives.mockResolvedValue([
      {
        id: 88,
        title: 'CEO Detail & Decide Error Dir',
        status: 'IN_PROGRESS',
        owner_id: 14,
        latest_completion_request: { id: 988, decision: null },
      },
    ])
    getEmployeeById.mockImplementation(async (id) => {
      if (Number(id) === 1) {
        return { id: 1, first_name: 'Gaurav', last_name: 'Pandey', role: 'CEO' }
      }
      return null
    })
    hrOpsApi.getDirectiveById.mockResolvedValueOnce({
      id: 88,
      title: 'CEO Detail & Decide Error Dir',
      domain: 'Operations',
      priority: 'HIGH',
      status: 'IN_PROGRESS',
      due_date: '2026-12-28',
      owner_id: 14,
      guidance: 'Track all weekly vendor updates.',
      evidence_required: false,
      assigned_by_id: 1,
      created_at: '2026-12-01T10:30:00+05:30',
      latest_completion_request: { id: 988, decision: null },
      open_clarification: {
        id: 15,
        note: 'Need PO numbers?',
        raised_at: '2026-12-01T12:00:00+05:30',
        response: 'Yes, include all PO refs.',
        responded_at: '2026-12-01T13:00:00+05:30',
        response_present: true,
      },
      latest_cancellation_request: {
        id: 55,
        status: 'PENDING',
        decision: null,
        reason: 'Low bandwidth',
        can_withdraw: false,
      },
      latest_progress: {
        id: 402,
        history_id: 210,
        percentage: 75,
        work_summary: 'Three vendors signed off',
        next_action: 'Close remaining vendor',
        recorded_at: '2026-12-03T18:00:00+05:30',
      },
      progress_history: [
        {
          id: 402,
          history_id: 210,
          percentage: 75,
          work_summary: 'Three vendors signed off',
          next_action: 'Close remaining vendor',
          recorded_at: '2026-12-03T18:00:00+05:30',
        },
        {
          id: 401,
          history_id: 205,
          percentage: 25,
          work_summary: 'Vendor kickoff started',
          next_action: 'Collect quotes',
          recorded_at: '2026-12-02T11:00:00+05:30',
        },
      ],
    })

    render(<CEOHRWorkUpdatesCard />)

    const directivesTabBtn = await screen.findByRole('button', { name: /Assigned Directives \(1\)/i })
    fireEvent.click(directivesTabBtn)
    await waitFor(() => {
      expect(screen.getByText('CEO Detail & Decide Error Dir')).toBeDefined()
    })

    // E12 Detail modal verification
    fireEvent.click(screen.getByRole('button', { name: 'Details' }))
    const detailModal = await screen.findByTestId('directive-detail-modal')
    await waitFor(() => {
      expect(hrOpsApi.getDirectiveById).toHaveBeenCalledWith(88)
      expect(within(detailModal).getByText('Gaurav Pandey')).toBeDefined()
    })
    expect(within(detailModal).getByText('Track all weekly vendor updates.')).toBeDefined()
    expect(within(detailModal).getByText('Optional')).toBeDefined()
    expect(within(detailModal).getByText('2026-12-01 10:30 AM')).toBeDefined()
    expect(within(detailModal).getByText('75%')).toBeDefined()
    expect(within(detailModal).getByText('Progress History (2)')).toBeDefined()
    expect(within(detailModal).getByText('Answered')).toBeDefined()
    expect(within(detailModal).getByText('Cancellation pending')).toBeDefined()
    fireEvent.click(within(detailModal).getByRole('button', { name: 'Close' }))

    // 403 ceo_only
    fireEvent.click(screen.getByRole('button', { name: 'Approve Completion' }))
    hrOpsApi.decideCompletion.mockRejectedValueOnce({
      response: { status: 403, data: { code: 'ceo_only', detail: 'CEO only' } },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Approval' }))
    await waitFor(() => {
      expect(screen.getByText('Only the CEO can perform this action.')).toBeDefined()
      expect(screen.queryByText('Approve Completion Request')).toBeNull()
      expect(hrOpsApi.getDirectives).toHaveBeenCalledTimes(2)
    })

    // 404 not_found
    fireEvent.click(screen.getByRole('button', { name: 'Approve Completion' }))
    hrOpsApi.decideCompletion.mockRejectedValueOnce({
      response: { status: 404, data: { code: 'not_found', detail: 'Not found' } },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Approval' }))
    await waitFor(() => {
      expect(screen.getByText(/could not be found/i)).toBeDefined()
      expect(hrOpsApi.getDirectives).toHaveBeenCalledTimes(3)
    })

    // 409 not_changeable
    fireEvent.click(screen.getByRole('button', { name: 'Approve Completion' }))
    hrOpsApi.decideCompletion.mockRejectedValueOnce({
      response: { status: 409, data: { code: 'not_changeable', detail: 'Terminal directive' } },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Approval' }))
    await waitFor(() => {
      expect(screen.getByText('This directive is already terminal and cannot be modified.')).toBeDefined()
      expect(hrOpsApi.getDirectives).toHaveBeenCalledTimes(4)
    })
  })

  it('guards CEO E12 detail modal against stale successes, stale getEmployeeById lookups, stale errors, and closed-modal late responses', async () => {
    hrOpsApi.getDirectives.mockResolvedValue([
      {
        id: 101,
        title: 'Detail Request A',
        domain: 'HR',
        priority: 'HIGH',
        status: 'IN_PROGRESS',
        owner_id: 14,
      },
      {
        id: 102,
        title: 'Detail Request B',
        domain: 'Ops',
        priority: 'LOW',
        status: 'ACCEPTED',
        owner_id: 14,
      },
    ])

    const createDeferred = () => {
      let resolve
      let reject
      const promise = new Promise((res, rej) => {
        resolve = res
        reject = rej
      })
      return { promise, resolve, reject }
    }

    const reqSlowE12A = createDeferred()
    const reqSlowE12B = createDeferred()
    const reqA = createDeferred()
    const empLookupA = createDeferred()
    const reqB1 = createDeferred()
    const reqClosed = createDeferred()
    const reqErrStale = createDeferred()
    const reqB2 = createDeferred()

    hrOpsApi.getDirectiveById
      .mockImplementationOnce(() => reqSlowE12A.promise) // Scenario 1a: slow E12 A resolves after E12 B
      .mockImplementationOnce(() => reqSlowE12B.promise) // Scenario 1a: newer E12 B resolves first
      .mockImplementationOnce(() => reqA.promise) // Scenario 1b: E12 A enters slow getEmployeeById(301)
      .mockImplementationOnce(() => reqB1.promise) // Scenario 1b: newer E12 B
      .mockImplementationOnce(() => reqClosed.promise) // Scenario 2: pending when closed
      .mockImplementationOnce(() => reqErrStale.promise) // Scenario 3: stale error A
      .mockImplementationOnce(() => reqB2.promise) // Scenario 3: newer B

    getEmployeeById.mockImplementation((id) => {
      if (id === 301) return empLookupA.promise
      if (id === 302) {
        return Promise.resolve({ id: 302, first_name: 'Riya', last_name: 'Verma', role: 'CEO' })
      }
      return Promise.resolve(null)
    })

    render(<CEOHRWorkUpdatesCard />)

    const directivesTabBtn = await screen.findByRole('button', { name: /Directives/i })
    fireEvent.click(directivesTabBtn)
    await waitFor(() => {
      expect(screen.getByText('Detail Request A')).toBeDefined()
      expect(screen.getByText('Detail Request B')).toBeDefined()
    })

    const cardA = within(screen.getByText('Detail Request A').closest('.rounded-2xl'))
    const cardB = within(screen.getByText('Detail Request B').closest('.rounded-2xl'))

    // 1a) Slow E12 A starts before B, B starts & resolves first, then E12 A resolves late — B must remain displayed
    fireEvent.click(cardA.getByRole('button', { name: 'Details' }))
    expect(screen.getByTestId('directive-detail-modal')).toBeDefined()
    fireEvent.click(cardB.getByRole('button', { name: 'Details' }))

    reqSlowE12B.resolve({
      id: 102,
      title: 'Directive B Won E12 Race',
      status: 'ACCEPTED',
      owner_id: 14,
      assigned_by_id: 302,
      guidance: 'B guidance',
      evidence_required: false,
    })
    const modalAfterSlowB = await screen.findByTestId('directive-detail-modal')
    await waitFor(() => {
      expect(within(modalAfterSlowB).getByText('Directive B Won E12 Race')).toBeDefined()
      expect(within(modalAfterSlowB).getByText('Riya Verma')).toBeDefined()
    })

    reqSlowE12A.resolve({
      id: 101,
      title: 'Directive A Lost E12 Race',
      status: 'IN_PROGRESS',
      owner_id: 14,
      assigned_by_id: 302,
      guidance: 'A guidance',
      evidence_required: true,
    })
    await Promise.resolve()
    await Promise.resolve()
    expect(within(screen.getByTestId('directive-detail-modal')).getByText('Directive B Won E12 Race')).toBeDefined()
    expect(within(screen.getByTestId('directive-detail-modal')).queryByText('Directive A Lost E12 Race')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Close directive details' }))

    // 1b) Request A enters async getEmployeeById(301), B finishes first, then late getEmployeeById(301) resolves — B stays intact
    fireEvent.click(cardA.getByRole('button', { name: 'Details' }))
    expect(screen.getByTestId('directive-detail-modal')).toBeDefined()

    // Resolve A's E12 call first so A enters getEmployeeById(301), then supersede with close + B
    reqA.resolve({
      id: 101,
      title: 'Directive A Late Title',
      status: 'IN_PROGRESS',
      owner_id: 14,
      assigned_by_id: 301,
      guidance: 'Old A guidance',
      evidence_required: true,
    })
    await waitFor(() => {
      expect(getEmployeeById).toHaveBeenCalledWith(301)
    })

    fireEvent.click(screen.getByRole('button', { name: 'Close directive details' }))
    expect(screen.queryByTestId('directive-detail-modal')).toBeNull()

    fireEvent.click(cardB.getByRole('button', { name: 'Details' }))
    reqB1.resolve({
      id: 102,
      title: 'Directive B Fresh Title',
      status: 'ACCEPTED',
      owner_id: 14,
      assigned_by_id: 302,
      guidance: 'Fresh B guidance',
      evidence_required: false,
    })

    const modalAfterB1 = await screen.findByTestId('directive-detail-modal')
    await waitFor(() => {
      expect(within(modalAfterB1).getByText('Directive B Fresh Title')).toBeDefined()
      expect(within(modalAfterB1).getByText('Riya Verma')).toBeDefined()
    })

    // Resolve stale getEmployeeById(301) for A late — B must stay intact
    empLookupA.resolve({ id: 301, first_name: 'Old', last_name: 'Owner', role: 'CEO' })
    await Promise.resolve()
    await Promise.resolve()
    expect(within(screen.getByTestId('directive-detail-modal')).getByText('Directive B Fresh Title')).toBeDefined()
    expect(within(screen.getByTestId('directive-detail-modal')).queryByText('Directive A Late Title')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Close directive details' }))

    // 2) Close modal while E12 request is still pending: late resolution must NOT reopen the modal
    fireEvent.click(cardA.getByRole('button', { name: 'Details' }))
    expect(screen.getByText('Loading directive details...')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Close directive details' }))
    expect(screen.queryByTestId('directive-detail-modal')).toBeNull()

    reqClosed.resolve({
      id: 101,
      title: 'Should Never Reopen Title',
      status: 'IN_PROGRESS',
      evidence_required: false,
    })
    await Promise.resolve()
    await Promise.resolve()
    expect(screen.queryByTestId('directive-detail-modal')).toBeNull()

    // 3) Stale error response rejecting after a newer request must NOT overwrite the newer request's loaded state
    fireEvent.click(cardA.getByRole('button', { name: 'Details' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close directive details' }))
    fireEvent.click(cardB.getByRole('button', { name: 'Details' }))

    reqB2.resolve({
      id: 102,
      title: 'Directive B Survives Stale Error',
      status: 'ACCEPTED',
      owner_id: 14,
      assigned_by_id: 302,
      guidance: 'Survives stale error',
      evidence_required: false,
    })
    const modalAfterB2 = await screen.findByTestId('directive-detail-modal')
    await waitFor(() => {
      expect(within(modalAfterB2).getByText('Directive B Survives Stale Error')).toBeDefined()
    })

    reqErrStale.reject(new Error('Stale A E12 Failure'))
    await Promise.resolve()
    await Promise.resolve()
    expect(within(screen.getByTestId('directive-detail-modal')).getByText('Directive B Survives Stale Error')).toBeDefined()
    expect(screen.queryByText('Stale A E12 Failure')).toBeNull()
  })

  it('requires directive due date as YYYY-MM-DD while preserving title and owner validation (TS-D-68)', async () => {
    hrOpsApi.getDirectives.mockResolvedValue([])
    hrOpsApi.getBlockers.mockResolvedValue([])
    hrOpsApi.getCEOWorkload.mockResolvedValue([])
    hrOpsApi.createDirective.mockResolvedValue({ id: 901 })

    render(<CEOHRWorkUpdatesCard />)

    const assignBtn = await screen.findByRole('button', { name: /Assign Directive to HR/i })
    fireEvent.click(assignBtn)

    const titleInput = await screen.findByLabelText(/Title \*/i)
    const ownerSelect = screen.getByLabelText(/Owner HR \*/i)
    const dueDateInput = screen.getByLabelText(/Due Date \*/i)
    const assignForm = titleInput.closest('form')

    expect(dueDateInput.required).toBe(true)

    // 1. Existing title validation
    fireEvent.submit(assignForm)
    expect(await within(assignForm).findByText('Please enter a directive title.')).toBeDefined()
    expect(hrOpsApi.createDirective).not.toHaveBeenCalled()

    // 2. Existing owner validation
    fireEvent.change(titleInput, { target: { value: '  Quarterly Security Audit  ' } })
    fireEvent.change(ownerSelect, { target: { value: '' } })
    fireEvent.submit(assignForm)
    expect(await within(assignForm).findByText('Please select an HR owner.')).toBeDefined()
    expect(hrOpsApi.createDirective).not.toHaveBeenCalled()

    // 3. Empty due date blocks creation
    fireEvent.change(ownerSelect, { target: { value: '14' } })
    fireEvent.submit(assignForm)
    expect(await within(assignForm).findByText('Please select a due date.')).toBeDefined()
    expect(hrOpsApi.createDirective).not.toHaveBeenCalled()

    // 4. Valid YYYY-MM-DD due date succeeds and sends exact YYYY-MM-DD string
    fireEvent.change(dueDateInput, { target: { value: '2026-12-30' } })
    fireEvent.click(within(assignForm).getByRole('button', { name: /Assign Directive/i }))

    await waitFor(() => {
      expect(hrOpsApi.createDirective).toHaveBeenCalledTimes(1)
    })
    expect(hrOpsApi.createDirective).toHaveBeenCalledWith({
      title: 'Quarterly Security Audit',
      domain: 'HR',
      priority: 'HIGH',
      due_date: '2026-12-30',
      guidance: '',
      owner_id: 14,
    })
  })

  it('requires a non-empty trimmed blocker resolution note without default fallback and refreshes on success (TS-D-61)', async () => {
    hrOpsApi.getDirectives.mockResolvedValue([])
    hrOpsApi.getBlockers
      .mockResolvedValueOnce([{ id: 701, summary: 'Payroll sync stalled on missing bank code' }])
      .mockResolvedValueOnce([])
    hrOpsApi.getCEOWorkload.mockResolvedValue([])
    hrOpsApi.resolveBlocker.mockResolvedValue({ id: 701, resolved: true })

    const promptSpy = vi.spyOn(window, 'prompt')

    try {
      render(<CEOHRWorkUpdatesCard />)

      const blockersTab = await screen.findByRole('button', { name: /Open Blockers \(1\)/i })
      fireEvent.click(blockersTab)
      expect(await screen.findByText('Payroll sync stalled on missing bank code')).toBeDefined()

      const resolveBtn = screen.getByRole('button', { name: 'Resolve' })

      // 1. Cancelled prompt (null) makes no API call
      promptSpy.mockReturnValueOnce(null)
      fireEvent.click(resolveBtn)
      expect(promptSpy).toHaveBeenCalledTimes(1)
      expect(promptSpy).toHaveBeenCalledWith(expect.any(String))
      expect(hrOpsApi.resolveBlocker).not.toHaveBeenCalled()

      // 2. Empty string makes no API call and shows validation message
      promptSpy.mockReturnValueOnce('')
      fireEvent.click(resolveBtn)
      expect(await screen.findByText(/non-empty resolution note/i)).toBeDefined()
      expect(hrOpsApi.resolveBlocker).not.toHaveBeenCalled()

      // 3. Whitespace-only string makes no API call and shows validation message
      promptSpy.mockReturnValueOnce('    ')
      fireEvent.click(resolveBtn)
      expect(await screen.findByText(/non-empty resolution note/i)).toBeDefined()
      expect(hrOpsApi.resolveBlocker).not.toHaveBeenCalled()

      // 4. Valid note is trimmed before sending and refreshes data on success
      promptSpy.mockReturnValueOnce('  Updated bank code in master payroll sheet  ')
      fireEvent.click(resolveBtn)

      await waitFor(() => {
        expect(hrOpsApi.resolveBlocker).toHaveBeenCalledTimes(1)
      })
      expect(hrOpsApi.resolveBlocker).toHaveBeenCalledWith(701, {
        note: 'Updated bank code in master payroll sheet',
      })
      await waitFor(() => {
        expect(hrOpsApi.getBlockers).toHaveBeenCalledTimes(2)
      })
    } finally {
      promptSpy.mockRestore()
    }
  })

  it('toggles evidence_required bidirectionally and displays Evidence Required badge and action feedback', async () => {
    hrOpsApi.getDirectives
      .mockResolvedValueOnce([
        {
          id: 91,
          title: 'Compliance Policy Signoff',
          domain: 'HR',
          priority: 'HIGH',
          status: 'IN_PROGRESS',
          owner_id: 14,
          due_date: '2026-12-20',
          evidence_required: true,
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 91,
          title: 'Compliance Policy Signoff',
          domain: 'HR',
          priority: 'HIGH',
          status: 'IN_PROGRESS',
          owner_id: 14,
          due_date: '2026-12-20',
          evidence_required: false,
        },
      ])
    hrOpsApi.actOnDirective.mockResolvedValue({ ok: true })

    render(<CEOHRWorkUpdatesCard />)

    fireEvent.click(await screen.findByRole('button', { name: /Directives/i }))
    expect(await screen.findByText('Evidence Required')).toBeDefined()

    const toggleOptionalBtn = screen.getByRole('button', { name: 'Make Evidence Optional' })
    fireEvent.click(toggleOptionalBtn)

    await waitFor(() => {
      expect(hrOpsApi.actOnDirective).toHaveBeenCalledWith(91, 'evidence-required', { required: false })
      expect(screen.getByText(/Evidence marked optional for "Compliance Policy Signoff"\./i)).toBeDefined()
    })

    expect(await screen.findByRole('button', { name: 'Require Evidence' })).toBeDefined()
  })

  it('displays full TS-D-59 blocker metadata, surfaces blocker/workload load errors, and shows LATE/work_items in update details', async () => {
    hrOpsApi.getDirectives.mockResolvedValue([
      { id: 12, title: 'Year-End Payroll Close', status: 'IN_PROGRESS', owner_id: 14 },
    ])
    hrOpsApi.getWorkUpdates.mockResolvedValue([
      {
        id: 201,
        employee_id: 14,
        local_date: '2026-12-05',
        late: true,
        history: [
          {
            id: 301,
            kind: 'SUBMISSION',
            recorded_at: '2026-12-05T19:00:00Z',
            today_summary: 'Closed most payroll verifications',
            tomorrow_plan: 'Verify tax challans',
            directive_progress: [],
            work_items: [{ work_item_id: 8, title: 'Tax Audit', summary: 'Checked Form 16 batches' }],
          },
        ],
      },
    ])
    hrOpsApi.getBlockers.mockResolvedValueOnce([
      {
        id: 88,
        summary: 'Bank portal OTP delayed',
        reported_by_id: 14,
        reported_at: '2026-12-05T11:30:00Z',
        age_hours: 14,
        directive_id: 12,
        work_item_id: 8,
      },
    ])
    hrOpsApi.getCEOWorkload.mockRejectedValueOnce(new Error('Workload service unavailable'))

    render(<CEOHRWorkUpdatesCard />)

    fireEvent.click(await screen.findByRole('button', { name: /View Details/i }))
    const detailsHeading = await screen.findByText('HR Work Update Details')
    const modal = detailsHeading.closest('div.fixed')
    expect(within(modal).getByText('LATE')).toBeDefined()
    expect(within(modal).getByText('Tax Audit')).toBeDefined()
    expect(within(modal).getByText('Checked Form 16 batches')).toBeDefined()
    fireEvent.click(within(modal).getByRole('button', { name: 'Close' }))

    fireEvent.click(screen.getByRole('button', { name: /Open Blockers/i }))
    expect(await screen.findByText('14h open')).toBeDefined()
    expect(screen.getByText(/Reported by: Rohit Sharma/i)).toBeDefined()
    expect(screen.getByText(/Directive: Year-End Payroll Close/i)).toBeDefined()
    expect(screen.getByText(/Work Item #8/i)).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: /HR Workload/i }))
    expect(await screen.findByText(/Workload service unavailable|Failed to load HR workload/i)).toBeDefined()
  })
})
