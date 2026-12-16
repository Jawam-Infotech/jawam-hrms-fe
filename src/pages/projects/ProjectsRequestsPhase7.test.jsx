// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BrowserRouter } from 'react-router-dom'
import Projects from './Projects.jsx'
import { UserContext } from '../../context/UserContext.jsx'
import { projectsApi } from '../../services/api/index.js'
import { dispatchProjectNotification } from '../../utils/projectNotificationService.js'

vi.mock('../../utils/projectNotificationService.js', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, dispatchProjectNotification: vi.fn(actual.dispatchProjectNotification) }
})

vi.mock('../../layouts/DashboardLayout', () => ({
  default: ({ children }) => <div data-testid="layout">{children}</div>,
}))

vi.mock('../../services/api/index.js', () => ({
  projectsApi: {
    getProjects: vi.fn(),
    getApprovalQueue: vi.fn(),
    getProjectRequests: vi.fn(),
    getTasks: vi.fn(),
    getMembers: vi.fn(),
    createProjectRequest: vi.fn(),
    getProjectRequestDetail: vi.fn(),
    updateProjectRequest: vi.fn(),
    getProjectRequestAttachments: vi.fn(),
    uploadProjectRequestAttachment: vi.fn(),
    deleteProjectRequestAttachment: vi.fn(),
    downloadProjectRequestAttachment: vi.fn(),
    getProjectRequestEvents: vi.fn(),
    resubmitProjectRequest: vi.fn(),
    approveProjectRequest: vi.fn(),
    rejectProjectRequest: vi.fn(),
    withdrawProjectRequest: vi.fn(),
    returnProjectRequest: vi.fn(),
  },
}))

const TL_USER = { id: 14, name: 'TL Lead', role: 'TL' }
const CEO_USER = { id: 1, name: 'CEO User', role: 'CEO' }
const HR_USER = { id: 4, name: 'HR User', role: 'HR' }
const EMP_USER = { id: 25, name: 'Emp User', role: 'EMPLOYEE' }

function renderProjectsAs(user) {
  return render(
    <BrowserRouter>
      <UserContext.Provider value={{ user, refreshUser: vi.fn() }}>
        <Projects />
      </UserContext.Provider>
    </BrowserRouter>
  )
}

describe('Phase 7 — TL Project Requests end-to-end integration', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    projectsApi.getProjects.mockResolvedValue({ data: { results: [], count: 0 } })
    projectsApi.getApprovalQueue.mockResolvedValue({ data: { results: [] } })
    projectsApi.getTasks.mockResolvedValue({ data: { results: [] } })
    projectsApi.getMembers.mockResolvedValue({ data: { results: [] } })
    projectsApi.getProjectRequests.mockResolvedValue({ data: [] })
    projectsApi.getProjectRequestAttachments.mockResolvedValue({ data: [] })
    projectsApi.getProjectRequestEvents.mockResolvedValue({ data: [] })
  })

  afterEach(() => {
    cleanup()
  })

  it.each([HR_USER, EMP_USER])(
    'denies $role access to project requests, attachments, and event history (TS-D-84/86)',
    async (roleUser) => {
      renderProjectsAs(roleUser)
      await waitFor(() => {
        expect(projectsApi.getProjects).toHaveBeenCalledTimes(1)
      })
      expect(projectsApi.getProjectRequests).not.toHaveBeenCalled()
      expect(projectsApi.getProjectRequestAttachments).not.toHaveBeenCalled()
      expect(projectsApi.getProjectRequestEvents).not.toHaveBeenCalled()
      expect(screen.queryByTestId('project-requests-load-error')).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Request Project Creation/i })).not.toBeInTheDocument()
      expect(screen.queryByText(/TL Project Creation Requests/i)).not.toBeInTheDocument()
    }
  )

  it('filters cross-TL requests, renders CLARIFICATION_REQUESTED, edits via PATCH, and disables terminal edits', async () => {
    const ownPending = {
      id: 5,
      requested_by_id: 14,
      name: 'Client portal v2',
      description: 'Portal description',
      proposed_start_date: '2027-01-01',
      proposed_end_date: '2027-03-31',
      business_justification: 'Customer self-service',
      status: 'PENDING_CEO_APPROVAL',
    }
    const ownClarifying = {
      id: 6,
      requested_by_id: 14,
      name: 'Mobile Companion',
      description: 'Mobile app',
      proposed_start_date: '2027-02-01',
      proposed_end_date: '2027-05-01',
      business_justification: 'Field access',
      status: 'CLARIFICATION_REQUESTED',
      decision_reason: 'Clarify Q2 scope.',
    }
    const otherTlRequest = {
      id: 7,
      requested_by_id: 99,
      name: 'Secret Other TL Proposal',
      description: 'Should never appear',
      proposed_start_date: '2027-01-01',
      proposed_end_date: '2027-02-01',
      business_justification: 'Hidden',
      status: 'PENDING_CEO_APPROVAL',
    }
    const rejectedRequest = {
      id: 8,
      requested_by_id: 14,
      name: 'Declined Legacy Tool',
      description: 'Old idea',
      proposed_start_date: '2027-01-01',
      proposed_end_date: '2027-02-01',
      business_justification: 'Costly',
      status: 'REJECTED',
      decision_reason: 'Out of scope this year.',
    }

    projectsApi.getProjectRequests.mockResolvedValue({
      data: [ownPending, ownClarifying, otherTlRequest, rejectedRequest],
    })
    projectsApi.getProjectRequestDetail.mockResolvedValue({ data: ownPending })
    projectsApi.updateProjectRequest.mockResolvedValue({
      data: { ...ownPending, name: 'Client portal v2.1' },
    })

    renderProjectsAs(TL_USER)

    expect(await screen.findByText(/Client portal v2/)).toBeInTheDocument()
    expect(screen.getByText(/Project Request Returned for Clarification: “Mobile Companion”/)).toBeInTheDocument()
    expect(screen.getByText('Declined Legacy Tool')).toBeInTheDocument()
    expect(screen.queryByText(/Secret Other TL Proposal/)).not.toBeInTheDocument()

    // Rejected request has NO Edit / Resubmit / Withdraw action
    const rejectedRow = screen.getByText('Declined Legacy Tool').closest('div').parentElement
    expect(rejectedRow.textContent).not.toContain('Edit')
    expect(rejectedRow.textContent).not.toContain('Resubmit')
    expect(rejectedRow.textContent).not.toContain('Withdraw')

    // Click Edit on PENDING_CEO_APPROVAL request, validate end-before-start, then save partial PATCH
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    const nameInput = screen.getByLabelText(/Project Name/i)
    const endInput = screen.getByLabelText(/Proposed Target End Date/i)

    fireEvent.change(endInput, { target: { value: '2026-12-01' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))
    expect(
      await screen.findByText('Proposed end date cannot be earlier than proposed start date')
    ).toBeInTheDocument()
    expect(projectsApi.updateProjectRequest).not.toHaveBeenCalled()

    fireEvent.change(endInput, { target: { value: '2027-03-31' } })
    fireEvent.change(nameInput, { target: { value: 'Client portal v2.1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))

    await waitFor(() => {
      expect(projectsApi.updateProjectRequest).toHaveBeenCalledWith(5, {
        name: 'Client portal v2.1',
      })
    })
  })

  it('allows TL to edit clarifying request via PATCH and resubmit, plus withdraw without body', async () => {
    const clarifying = {
      id: 6,
      requested_by_id: 14,
      name: 'Mobile Companion',
      description: 'Mobile app',
      proposed_start_date: '2027-02-01',
      proposed_end_date: '2027-05-01',
      business_justification: 'Field access',
      status: 'CLARIFICATION_REQUESTED',
      decision_reason: 'Clarify Q2 scope.',
    }
    projectsApi.getProjectRequests.mockResolvedValue({ data: [clarifying] })
    projectsApi.updateProjectRequest.mockResolvedValue({
      data: { ...clarifying, business_justification: 'Updated Q2 field access' },
    })
    projectsApi.resubmitProjectRequest.mockResolvedValue({
      data: { ...clarifying, status: 'PENDING_CEO_APPROVAL' },
    })
    projectsApi.withdrawProjectRequest.mockResolvedValue({
      data: { ...clarifying, status: 'WITHDRAWN' },
    })

    renderProjectsAs(TL_USER)

    fireEvent.click(await screen.findByRole('button', { name: /Edit & Resubmit/i }))
    expect(screen.getByText('Clarify Q2 scope.')).toBeInTheDocument()

    // Draft PATCH edit during clarification
    fireEvent.change(screen.getByLabelText(/Business Justification/i), {
      target: { value: 'Updated Q2 field access' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save Draft Edits' }))
    await waitFor(() => {
      expect(projectsApi.updateProjectRequest).toHaveBeenCalledWith(6, {
        business_justification: 'Updated Q2 field access',
      })
    })

    // Re-open to Resubmit for CEO Review
    fireEvent.click(await screen.findByRole('button', { name: /Edit & Resubmit/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Resubmit for CEO Review' }))
    await waitFor(() => {
      expect(projectsApi.resubmitProjectRequest).toHaveBeenCalledWith(6, {
        name: 'Mobile Companion',
        description: 'Mobile app',
        proposed_start_date: '2027-02-01',
        proposed_end_date: '2027-05-01',
        business_justification: 'Field access',
      })
    })

    // Withdraw sends request ID only (no body)
    fireEvent.click(await screen.findByRole('button', { name: 'Withdraw' }))
    await waitFor(() => {
      expect(projectsApi.withdrawProjectRequest).toHaveBeenCalledWith(6)
    })
  })

  it('guards CEO actions to PENDING_CEO_APPROVAL, handles errors without closing decision modal, and opens detail/events', async () => {
    const pendingReq = {
      id: 5,
      requested_by_id: 14,
      requested_by_name: 'TL Lead',
      name: 'Client portal v2',
      description: 'Portal description',
      proposed_start_date: '2027-01-01',
      proposed_end_date: '2027-03-31',
      business_justification: 'Self-service',
      status: 'PENDING_CEO_APPROVAL',
    }
    const rejectedReq = {
      id: 8,
      requested_by_id: 14,
      requested_by_name: 'TL Lead',
      name: 'Declined Legacy Tool',
      description: 'Old',
      proposed_start_date: '2027-01-01',
      proposed_end_date: '2027-02-01',
      business_justification: 'Old case',
      status: 'REJECTED',
    }

    projectsApi.getProjectRequests.mockResolvedValue({ data: [pendingReq, rejectedReq] })
    projectsApi.getProjectRequestDetail.mockResolvedValue({ data: pendingReq })
    projectsApi.getProjectRequestEvents.mockResolvedValue({
      data: [{ id: 1, event_type: 'CREATED', actor_id: 14, details: '', created_at: '2026-12-10T08:00:00Z' }],
    })
    projectsApi.approveProjectRequest.mockResolvedValue({
      data: { ...pendingReq, status: 'APPROVED', created_project_id: 42 },
    })
    projectsApi.rejectProjectRequest.mockRejectedValueOnce({
      response: { status: 400, data: { code: 'reason_required', detail: 'Reason required.' } },
    })

    renderProjectsAs(CEO_USER)

    expect(await screen.findByText('Client portal v2')).toBeInTheDocument()
    // Only 1 pending request gets Approve/Reject/Return buttons (not REJECTED card)
    expect(screen.getAllByRole('button', { name: /Approve Request/i })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: 'Details & History' })).toHaveLength(2)

    // Open Reject modal -> backend 400 keeps modal open with entered text
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }))
    const reasonBox = screen.getByPlaceholderText(/Priority deferred/i)
    fireEvent.change(reasonBox, { target: { value: 'Defer to next quarter' } })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Rejection' }))
    expect(await screen.findByText(/Rejection reason is mandatory|Reason required/i)).toBeInTheDocument()
    expect(screen.getByPlaceholderText(/Priority deferred/i)).toHaveValue('Defer to next quarter')
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    // Approve sends no body
    fireEvent.click(screen.getByRole('button', { name: /Approve Request/i }))
    await waitFor(() => {
      expect(projectsApi.approveProjectRequest).toHaveBeenCalledWith(5)
    })

    // Open Detail & History modal as CEO
    fireEvent.click(screen.getAllByRole('button', { name: 'Details & History' })[0])
    expect(await screen.findByTestId('project-request-detail-modal')).toBeInTheDocument()
    expect(await screen.findByText('Request Created')).toBeInTheDocument()
  })

  it('executes CEO rejection and return-for-clarification handlers with proper notifications, modal error preservation, and 403/404/409 refreshes', async () => {
    const pendingReq = {
      id: 5,
      requested_by_id: 14,
      requested_by_name: 'TL Lead',
      name: 'Client portal v2',
      description: 'Portal description',
      proposed_start_date: '2027-01-01',
      proposed_end_date: '2027-03-31',
      business_justification: 'Self-service',
      status: 'PENDING_CEO_APPROVAL',
    }

    projectsApi.getProjectRequests.mockResolvedValue({ data: [pendingReq] })
    projectsApi.rejectProjectRequest.mockResolvedValueOnce({
      data: { ...pendingReq, status: 'REJECTED', decision_reason: 'Defer to Q3' },
    })
    projectsApi.returnProjectRequest
      .mockRejectedValueOnce({
        response: { status: 400, data: { code: 'note_required', detail: 'Clarification note required.' } },
      })
      .mockResolvedValueOnce({
        data: { ...pendingReq, status: 'CLARIFICATION_REQUESTED', decision_reason: 'Add milestone breakdown' },
      })
      .mockRejectedValueOnce({
        response: { status: 409, data: { code: 'not_pending', detail: 'Already decided.' } },
      })

    renderProjectsAs(CEO_USER)
    expect(await screen.findByText('Client portal v2')).toBeInTheDocument()
    expect(projectsApi.getProjectRequests).toHaveBeenCalledTimes(1)

    // 1–3. Successful rejection calls API with reason, dispatches rejection notification (no ReferenceError), refreshes data
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }))
    fireEvent.change(screen.getByPlaceholderText(/Priority deferred/i), {
      target: { value: '  Defer to Q3  ' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Rejection' }))

    await waitFor(() => {
      expect(projectsApi.rejectProjectRequest).toHaveBeenCalledWith(5, 'Defer to Q3')
    })
    expect(dispatchProjectNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        title: '❌ Project Request Declined',
        message: 'Project proposal was declined by CEO: "Defer to Q3".',
        targetRole: 'TL',
        link: '/projects',
      })
    )
    await waitFor(() => {
      expect(projectsApi.getProjectRequests).toHaveBeenCalledTimes(2)
    })

    // 6. Return preserves modal and entered text on backend 400
    fireEvent.click(screen.getByRole('button', { name: 'Return for Clarification' }))
    const noteBox = screen.getByPlaceholderText(/shift proposed start date/i)
    fireEvent.change(noteBox, { target: { value: '  Add milestone breakdown  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send for Clarification' }))

    expect(await screen.findByText(/A non-empty note is required\.|Clarification note required\./i)).toBeInTheDocument()
    expect(screen.getByPlaceholderText(/shift proposed start date/i)).toHaveValue('  Add milestone breakdown  ')

    // 4–5. Retry Send for Clarification succeeds, sends { note: trimmedNote }, dispatches clarification notification, refreshes
    fireEvent.click(screen.getByRole('button', { name: 'Send for Clarification' }))
    await waitFor(() => {
      expect(projectsApi.returnProjectRequest).toHaveBeenLastCalledWith(5, {
        note: 'Add milestone breakdown',
      })
    })
    expect(dispatchProjectNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        title: '⚠️ Project Request Clarification Required',
        message: 'CEO returned your proposal for clarification: "Add milestone breakdown".',
        targetRole: 'TL',
        link: '/projects',
      })
    )
    await waitFor(() => {
      expect(projectsApi.getProjectRequests).toHaveBeenCalledTimes(3)
    })

    // 7. 409/403/404 failures refresh request data for both reject and return
    fireEvent.click(screen.getByRole('button', { name: 'Return for Clarification' }))
    fireEvent.change(screen.getByPlaceholderText(/shift proposed start date/i), {
      target: { value: 'Clarify resource allocation' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Send for Clarification' }))
    await waitFor(() => {
      expect(projectsApi.getProjectRequests).toHaveBeenCalledTimes(4)
    })
    expect(await screen.findByText('This request is no longer in pending status.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    projectsApi.rejectProjectRequest.mockRejectedValueOnce({
      response: { status: 404, data: { code: 'not_found', detail: 'Not found.' } },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }))
    fireEvent.change(screen.getByPlaceholderText(/Priority deferred/i), {
      target: { value: 'No longer active' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Rejection' }))
    await waitFor(() => {
      expect(projectsApi.getProjectRequests).toHaveBeenCalledTimes(5)
    })
    expect(
      await screen.findByText('The requested item could not be found or is no longer accessible.')
    ).toBeInTheDocument()
  })

  it('exposes project-request GET failures for TL with Retry recovery and keeps error on retry failure', async () => {
    const recoveredRequest = {
      id: 21,
      requested_by_id: 14,
      name: 'Recovered TL Proposal',
      description: 'Scope',
      proposed_start_date: '2027-01-01',
      proposed_end_date: '2027-02-01',
      business_justification: 'Growth',
      status: 'PENDING_CEO_APPROVAL',
    }

    projectsApi.getProjectRequests
      .mockRejectedValueOnce({
        response: { status: 500, data: { detail: 'Project requests service unavailable.' } },
      })
      .mockRejectedValueOnce({
        response: { status: 503, data: { detail: 'Still unavailable.' } },
      })
      .mockResolvedValueOnce({ data: [recoveredRequest] })

    renderProjectsAs(TL_USER)

    expect(await screen.findByTestId('project-requests-load-error')).toBeInTheDocument()
    expect(screen.getByText('Unable to load project creation requests')).toBeInTheDocument()
    expect(screen.getByText('Project requests service unavailable.')).toBeInTheDocument()
    expect(screen.queryByText(/Project Request Submitted:/i)).not.toBeInTheDocument()

    // Failed retry keeps error visible
    fireEvent.click(screen.getByRole('button', { name: 'Retry Project Requests' }))
    expect(await screen.findByText('Still unavailable.')).toBeInTheDocument()
    expect(screen.getByTestId('project-requests-load-error')).toBeInTheDocument()

    // Successful retry loads requests and clears the error
    fireEvent.click(screen.getByRole('button', { name: 'Retry Project Requests' }))
    expect(await screen.findByText(/Recovered TL Proposal/)).toBeInTheDocument()
    expect(screen.queryByTestId('project-requests-load-error')).not.toBeInTheDocument()
  })

  it('exposes project-request GET failures for CEO and preserves previously loaded requests across failed refreshes', async () => {
    const existingReq = {
      id: 31,
      requested_by_id: 14,
      requested_by_name: 'TL Lead',
      name: 'Existing CEO Queue Proposal',
      description: 'Existing desc',
      proposed_start_date: '2027-01-01',
      proposed_end_date: '2027-03-01',
      business_justification: 'Efficiency',
      status: 'PENDING_CEO_APPROVAL',
    }

    // 1. Initial load succeeds; 2. Post-approve refresh GET fails; 3. Retry GET succeeds
    projectsApi.getProjectRequests
      .mockResolvedValueOnce({ data: [existingReq] })
      .mockRejectedValueOnce({
        response: { status: 502, data: { detail: 'Upstream timeout during refresh.' } },
      })
      .mockResolvedValueOnce({ data: [{ ...existingReq, status: 'APPROVED' }] })
    projectsApi.approveProjectRequest.mockResolvedValueOnce({
      data: { ...existingReq, status: 'APPROVED' },
    })

    renderProjectsAs(CEO_USER)

    expect(await screen.findByText('Existing CEO Queue Proposal')).toBeInTheDocument()
    expect(screen.queryByTestId('project-requests-load-error')).not.toBeInTheDocument()

    // Trigger a refresh via CEO approve where getProjectRequests subsequently fails
    fireEvent.click(screen.getByRole('button', { name: /Approve Request/i }))

    expect(await screen.findByTestId('project-requests-load-error')).toBeInTheDocument()
    expect(screen.getByText('Upstream timeout during refresh.')).toBeInTheDocument()
    // Previously loaded request is NOT erased by the failed refresh
    expect(screen.getByText('Existing CEO Queue Proposal')).toBeInTheDocument()

    // Retry clears the error and updates with fresh data
    fireEvent.click(screen.getByRole('button', { name: 'Retry Project Requests' }))
    await waitFor(() => {
      expect(screen.queryByTestId('project-requests-load-error')).not.toBeInTheDocument()
    })
    expect(screen.getByText('Existing CEO Queue Proposal')).toBeInTheDocument()

    // Verify CEO initial GET failure also displays error
    cleanup()
    projectsApi.getProjectRequests.mockRejectedValueOnce({
      response: { status: 500, data: { detail: 'CEO request list failed.' } },
    })
    renderProjectsAs(CEO_USER)
    expect(await screen.findByTestId('project-requests-load-error')).toBeInTheDocument()
    expect(screen.getByText('CEO request list failed.')).toBeInTheDocument()
  })

  function createDeferred() {
    let resolve
    let reject
    const promise = new Promise((res, rej) => {
      resolve = res
      reject = rej
    })
    return { promise, resolve, reject }
  }

  it('prevents an older failed normal refresh from overwriting a newer successful retry', async () => {
    const freshReq = {
      id: 101,
      requested_by_id: 14,
      requested_by_name: 'TL Lead',
      name: 'Newer Retry Request',
      description: 'Fresh desc',
      proposed_start_date: '2027-01-01',
      proposed_end_date: '2027-03-01',
      business_justification: 'Growth',
      status: 'PENDING_CEO_APPROVAL',
    }

    projectsApi.getApprovalQueue
      .mockRejectedValueOnce(new Error('Queue temporary error'))
      .mockResolvedValue({ data: { results: [] } })
    projectsApi.getProjectRequests.mockRejectedValueOnce({
      response: { status: 500, data: { detail: 'Initial load failed.' } },
    })

    renderProjectsAs(TL_USER)

    expect(await screen.findByTestId('project-requests-load-error')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retry Loading' })).toBeInTheDocument()

    const olderRefresh = createDeferred()
    const newerRetry = createDeferred()
    projectsApi.getProjectRequests
      .mockReturnValueOnce(olderRefresh.promise)
      .mockReturnValueOnce(newerRetry.promise)

    fireEvent.click(screen.getByRole('button', { name: 'Retry Loading' }))
    await waitFor(() => {
      expect(projectsApi.getProjectRequests).toHaveBeenCalledTimes(2)
    })

    const retryBtn = await screen.findByRole('button', { name: 'Retry Project Requests' })
    expect(retryBtn).not.toBeDisabled()

    fireEvent.click(retryBtn)
    await waitFor(() => {
      expect(projectsApi.getProjectRequests).toHaveBeenCalledTimes(3)
    })

    newerRetry.resolve({ data: [freshReq] })
    expect(await screen.findByText(/Newer Retry Request/)).toBeInTheDocument()
    expect(screen.queryByTestId('project-requests-load-error')).not.toBeInTheDocument()

    olderRefresh.reject({
      response: { status: 500, data: { detail: 'Older refresh failed late.' } },
    })
    await Promise.resolve()
    await Promise.resolve()

    await waitFor(() => {
      expect(screen.getByText(/Newer Retry Request/)).toBeInTheDocument()
    })
    expect(screen.queryByTestId('project-requests-load-error')).not.toBeInTheDocument()
    expect(screen.queryByText(/Older refresh failed late\./)).not.toBeInTheDocument()
  })

  it('prevents an older successful normal refresh from overwriting a newer successful retry', async () => {
    const freshReq = {
      id: 102,
      requested_by_id: 14,
      requested_by_name: 'TL Lead',
      name: 'Authoritative Retry Data',
      description: 'Fresh desc',
      proposed_start_date: '2027-01-01',
      proposed_end_date: '2027-03-01',
      business_justification: 'Growth',
      status: 'PENDING_CEO_APPROVAL',
    }
    const staleReq = {
      ...freshReq,
      id: 103,
      name: 'Stale Refresh Data',
    }

    projectsApi.getApprovalQueue
      .mockRejectedValueOnce(new Error('Queue temporary error'))
      .mockResolvedValue({ data: { results: [] } })
    projectsApi.getProjectRequests.mockRejectedValueOnce({
      response: { status: 500, data: { detail: 'Initial load failed.' } },
    })

    renderProjectsAs(TL_USER)

    expect(await screen.findByTestId('project-requests-load-error')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retry Loading' })).toBeInTheDocument()

    const olderRefresh = createDeferred()
    const newerRetry = createDeferred()
    projectsApi.getProjectRequests
      .mockReturnValueOnce(olderRefresh.promise)
      .mockReturnValueOnce(newerRetry.promise)

    fireEvent.click(screen.getByRole('button', { name: 'Retry Loading' }))
    await waitFor(() => {
      expect(projectsApi.getProjectRequests).toHaveBeenCalledTimes(2)
    })

    const retryBtn = await screen.findByRole('button', { name: 'Retry Project Requests' })
    fireEvent.click(retryBtn)
    await waitFor(() => {
      expect(projectsApi.getProjectRequests).toHaveBeenCalledTimes(3)
    })

    newerRetry.resolve({ data: [freshReq] })
    expect(await screen.findByText(/Authoritative Retry Data/)).toBeInTheDocument()

    olderRefresh.resolve({ data: [staleReq] })
    await Promise.resolve()
    await Promise.resolve()

    await waitFor(() => {
      expect(screen.getByText(/Authoritative Retry Data/)).toBeInTheDocument()
    })
    expect(screen.queryByText(/Stale Refresh Data/)).not.toBeInTheDocument()
  })

  it('prevents an older successful response from clearing a newer failed request', async () => {
    const reqAlpha = {
      id: 201,
      requested_by_id: 14,
      requested_by_name: 'TL Lead',
      name: 'CEO Request Alpha',
      description: 'Alpha desc',
      proposed_start_date: '2027-01-01',
      proposed_end_date: '2027-03-01',
      business_justification: 'Alpha',
      status: 'PENDING_CEO_APPROVAL',
    }
    const reqBeta = {
      ...reqAlpha,
      id: 202,
      name: 'CEO Request Beta',
    }

    projectsApi.getProjectRequests.mockResolvedValueOnce({ data: [reqAlpha, reqBeta] })
    projectsApi.approveProjectRequest.mockResolvedValue({ data: { ...reqAlpha, status: 'APPROVED' } })

    renderProjectsAs(CEO_USER)

    expect(await screen.findByText('CEO Request Alpha')).toBeInTheDocument()
    expect(screen.getByText('CEO Request Beta')).toBeInTheDocument()

    const olderSuccess = createDeferred()
    const newerFailure = createDeferred()
    projectsApi.getProjectRequests
      .mockReturnValueOnce(olderSuccess.promise)
      .mockReturnValueOnce(newerFailure.promise)

    const approveButtonsBefore = screen.getAllByRole('button', { name: /Approve Request/i })
    fireEvent.click(approveButtonsBefore[0])
    await waitFor(() => {
      expect(projectsApi.getProjectRequests).toHaveBeenCalledTimes(2)
    })

    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: /Approve Request/i }).length).toBeGreaterThan(0)
    })
    const approveButtonsAfter = screen.getAllByRole('button', { name: /Approve Request/i })
    fireEvent.click(approveButtonsAfter[0])
    await waitFor(() => {
      expect(projectsApi.getProjectRequests).toHaveBeenCalledTimes(3)
    })

    newerFailure.reject({
      response: { status: 503, data: { detail: 'Newer refresh failed.' } },
    })

    expect(await screen.findByTestId('project-requests-load-error')).toBeInTheDocument()
    expect(screen.getByText('Newer refresh failed.')).toBeInTheDocument()

    olderSuccess.resolve({
      data: [{ ...reqAlpha, status: 'APPROVED', name: 'Stale Approved Refresh' }],
    })
    await Promise.resolve()
    await Promise.resolve()

    await waitFor(() => {
      expect(screen.getByTestId('project-requests-load-error')).toBeInTheDocument()
    })
    expect(screen.getByText('Newer refresh failed.')).toBeInTheDocument()
    expect(screen.queryByText('Stale Approved Refresh')).not.toBeInTheDocument()
  })

  it('ignores late project-request responses after switching away from an eligible role or unmounting', async () => {
    const pendingTlRequests = createDeferred()
    projectsApi.getProjectRequests.mockReturnValueOnce(pendingTlRequests.promise)

    const { rerender, unmount } = renderProjectsAs(TL_USER)
    await waitFor(() => {
      expect(projectsApi.getProjectRequests).toHaveBeenCalledTimes(1)
    })

    rerender(
      <BrowserRouter>
        <UserContext.Provider value={{ user: HR_USER, refreshUser: vi.fn() }}>
          <Projects />
        </UserContext.Provider>
      </BrowserRouter>
    )

    await waitFor(() => {
      expect(projectsApi.getProjects).toHaveBeenCalledTimes(2)
    })

    pendingTlRequests.resolve({
      data: [
        {
          id: 301,
          requested_by_id: 14,
          requested_by_name: 'TL Lead',
          name: 'Leaked TL Proposal',
          proposed_start_date: '2027-01-01',
          proposed_end_date: '2027-02-01',
          status: 'PENDING_CEO_APPROVAL',
        },
      ],
    })
    await Promise.resolve()
    await Promise.resolve()

    expect(screen.queryByText(/Leaked TL Proposal/)).not.toBeInTheDocument()
    expect(screen.queryByTestId('project-requests-load-error')).not.toBeInTheDocument()

    const pendingBeforeUnmount = createDeferred()
    projectsApi.getProjectRequests.mockReturnValueOnce(pendingBeforeUnmount.promise)
    rerender(
      <BrowserRouter>
        <UserContext.Provider value={{ user: TL_USER, refreshUser: vi.fn() }}>
          <Projects />
        </UserContext.Provider>
      </BrowserRouter>
    )
    await waitFor(() => {
      expect(projectsApi.getProjectRequests).toHaveBeenCalledTimes(2)
    })

    unmount()
    pendingBeforeUnmount.reject({
      response: { status: 500, data: { detail: 'Late unmount error' } },
    })
    await Promise.resolve()
    await Promise.resolve()
  })
})
