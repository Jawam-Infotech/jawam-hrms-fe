import { describe, it, expect, vi, beforeEach } from 'vitest'
import { projectsApi } from './projects.api.js'
import api from './axios.js'

vi.mock('./axios.js', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}))

describe('projectsApi (E01 to E35)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  // E01: Project list & creation
  it('E01 GET: getProjects calls projects/ with pagination query', async () => {
    api.get.mockResolvedValueOnce({ data: { results: [] } })
    await projectsApi.getProjects({ page: 2, page_size: 20 })
    expect(api.get).toHaveBeenCalledWith('projects/', { params: { page: 2, page_size: 20 } })
  })

  it('E01 POST: createProject calls projects/ with payload', async () => {
    const payload = { name: 'New Project', staffing_mode: 'TEAM' }
    api.post.mockResolvedValueOnce({ data: { id: 10 } })
    await projectsApi.createProject(payload)
    expect(api.post).toHaveBeenCalledWith('projects/', payload)
  })

  // Project Creation Requests (P1 audit fixes)
  it('Project Requests: createProjectRequest sends mapped payload to project-requests/', async () => {
    api.post.mockResolvedValueOnce({ data: { id: 5 } })
    const payload = {
      name: 'Pilot Project',
      description: 'Pilot test description',
      business_justification: 'Critical client deliverable',
      proposed_start_date: '2026-12-01',
      proposed_end_date: '2026-12-31',
    }
    await projectsApi.createProjectRequest(payload)
    expect(api.post).toHaveBeenCalledWith('project-requests/', {
      name: 'Pilot Project',
      description: 'Pilot test description',
      proposed_start_date: '2026-12-01',
      proposed_end_date: '2026-12-31',
      business_justification: 'Critical client deliverable',
    })
  })

  it('Project Requests: returnProjectRequest sends { note } payload', async () => {
    api.post.mockResolvedValueOnce({ data: { id: 5, status: 'RETURNED' } })
    await projectsApi.returnProjectRequest(5, { note: 'Elaborate timeline' })
    expect(api.post).toHaveBeenCalledWith('project-requests/5/return/', { note: 'Elaborate timeline' })

    // Also supports passing string directly
    api.post.mockResolvedValueOnce({ data: { id: 5, status: 'RETURNED' } })
    await projectsApi.returnProjectRequest(5, 'String note')
    expect(api.post).toHaveBeenCalledWith('project-requests/5/return/', { note: 'String note' })
  })

  it('Project Requests: resubmitProjectRequest calls dedicated POST project-requests/{id}/resubmit/', async () => {
    api.post.mockResolvedValueOnce({ data: { id: 5, status: 'PENDING' } })
    const resubmitPayload = {
      name: 'Pilot Project v2',
      description: 'Updated scope description',
      business_justification: 'Updated justification',
      proposed_start_date: '2026-12-05',
      proposed_end_date: '2027-01-15',
    }
    await projectsApi.resubmitProjectRequest(5, resubmitPayload)
    expect(api.post).toHaveBeenCalledWith('project-requests/5/resubmit/', {
      name: 'Pilot Project v2',
      description: 'Updated scope description',
      proposed_start_date: '2026-12-05',
      proposed_end_date: '2027-01-15',
      business_justification: 'Updated justification',
    })
  })

  // E03: Project detail & PATCH
  it('E03 GET & PATCH: getProjectDetail and updateProject', async () => {
    api.get.mockResolvedValueOnce({ data: { id: 9 } })
    await projectsApi.getProjectDetail(9)
    expect(api.get).toHaveBeenCalledWith('projects/9/')

    const patchPayload = { name: 'Renamed Project' }
    api.patch.mockResolvedValueOnce({ data: { id: 9, name: 'Renamed Project' } })
    await projectsApi.updateProject(9, patchPayload)
    expect(api.patch).toHaveBeenCalledWith('projects/9/', patchPayload)
  })

  // E04: Assign Primary PM
  it('E04 POST: assignPrimaryPM calls projects/{id}/primary-pm/', async () => {
    const payload = { user_id: 12, reason: 'Promoted' }
    api.post.mockResolvedValueOnce({ data: { id: 9 } })
    await projectsApi.assignPrimaryPM(9, payload)
    expect(api.post).toHaveBeenCalledWith('projects/9/primary-pm/', payload)
  })

  // E05: Members GET & POST
  it('E05 GET & POST: getMembers with include_inactive and addMember', async () => {
    api.get.mockResolvedValueOnce({ data: { results: [] } })
    await projectsApi.getMembers(9, { include_inactive: true })
    expect(api.get).toHaveBeenCalledWith('projects/9/members/', { params: { include_inactive: true } })

    api.post.mockResolvedValueOnce({ data: { user_id: 15 } })
    await projectsApi.addMember(9, { user_id: 15 })
    expect(api.post).toHaveBeenCalledWith('projects/9/members/', { user_id: 15 })
  })

  // E06 & E07: Member removal & deactivation
  it('E06 POST: removeMember calls projects/{id}/members/{uid}/remove/', async () => {
    const payload = { reason: 'Resigned', decisions: [] }
    api.post.mockResolvedValueOnce({ data: { id: 9 } })
    await projectsApi.removeMember(9, 15, payload)
    expect(api.post).toHaveBeenCalledWith('projects/9/members/15/remove/', payload)
  })

  it('E07 POST: deactivateMember calls projects/{id}/members/{uid}/deactivate/', async () => {
    const payload = { reason: 'On Leave', decisions: [] }
    api.post.mockResolvedValueOnce({ data: { id: 9 } })
    await projectsApi.deactivateMember(9, 15, payload)
    expect(api.post).toHaveBeenCalledWith('projects/9/members/15/deactivate/', payload)
  })

  // E08: Solo to Team conversion
  it('E08 POST: setStaffingMode calls projects/{id}/staffing-mode/', async () => {
    const payload = { staffing_mode: 'TEAM', member_id: 18 }
    api.post.mockResolvedValueOnce({ data: { id: 9, staffing_mode: 'TEAM' } })
    await projectsApi.setStaffingMode(9, payload)
    expect(api.post).toHaveBeenCalledWith('projects/9/staffing-mode/', payload)
  })

  // E09 to E14: Lifecycle transitions
  it('E09 to E14: lifecycle actions hit correct endpoints', async () => {
    api.post.mockResolvedValue({ data: { id: 9 } })

    await projectsApi.activateProject(9)
    expect(api.post).toHaveBeenCalledWith('projects/9/activate/', { reason: '' })

    await projectsApi.holdProject(9, 'Budget pause')
    expect(api.post).toHaveBeenCalledWith('projects/9/hold/', { reason: 'Budget pause' })

    await projectsApi.resumeProject(9)
    expect(api.post).toHaveBeenCalledWith('projects/9/resume/', { reason: '' })

    await projectsApi.cancelSoloProject(9, 'Cancelled by CEO')
    expect(api.post).toHaveBeenCalledWith('projects/9/cancel/', { reason: 'Cancelled by CEO' })

    await projectsApi.archiveProject(9)
    expect(api.post).toHaveBeenCalledWith('projects/9/archive/', { reason: '' })

    await projectsApi.reactivateProject(9)
    expect(api.post).toHaveBeenCalledWith('projects/9/reactivate/', { reason: '' })
  })

  // E15 to E18: Closure workflow
  it('E15 to E18: closure workflow methods', async () => {
    api.post.mockResolvedValue({ data: { id: 9 } })
    api.get.mockResolvedValue({ data: { blockers: [] } })

    await projectsApi.requestClosure(9)
    expect(api.post).toHaveBeenCalledWith('projects/9/closure/request/', { reason: '' })

    await projectsApi.getClosureBlockers(9)
    expect(api.get).toHaveBeenCalledWith('projects/9/closure/blockers/')

    await projectsApi.approveClosure(9)
    expect(api.post).toHaveBeenCalledWith('projects/9/closure/approve/', { reason: '' })

    await projectsApi.rejectClosure(9, 'Incomplete tests')
    expect(api.post).toHaveBeenCalledWith('projects/9/closure/reject/', { reason: 'Incomplete tests' })
  })

  // E19: Work updates
  it('E19 GET & POST: recordWorkUpdate with json and multipart', async () => {
    api.get.mockResolvedValueOnce({ data: [] })
    await projectsApi.getWorkUpdates(9, 41)
    expect(api.get).toHaveBeenCalledWith('projects/9/tasks/41/work-updates/')

    const jsonPayload = { progress: 80, note: 'Implemented UI' }
    api.post.mockResolvedValueOnce({ data: { id: 1 } })
    await projectsApi.recordWorkUpdate(9, 41, jsonPayload, false)
    expect(api.post).toHaveBeenCalledWith('projects/9/tasks/41/work-updates/', jsonPayload, {})

    const formData = new FormData()
    formData.append('progress', '100')
    api.post.mockResolvedValueOnce({ data: { id: 2 } })
    await projectsApi.recordWorkUpdate(9, 41, formData, true)
    expect(api.post).toHaveBeenCalledWith(
      'projects/9/tasks/41/work-updates/',
      formData,
      expect.objectContaining({ headers: { 'Content-Type': 'multipart/form-data' } })
    )
  })

  // E20, E21, E24: Task review & file download
  it('E20, E21, E24: completion review and binary stream download', async () => {
    api.get.mockResolvedValueOnce({ data: { task_id: 41 } })
    await projectsApi.getTaskWorkflow(9, 41)
    expect(api.get).toHaveBeenCalledWith('projects/9/tasks/41/workflow/')

    api.post.mockResolvedValueOnce({ data: { status: 'COMPLETED' } })
    await projectsApi.decideCompletion(9, 41, 15, { decision: 'APPROVE' })
    expect(api.post).toHaveBeenCalledWith('projects/9/tasks/41/completion-submissions/15/decision/', { decision: 'APPROVE' })

    api.get.mockResolvedValueOnce(new Blob())
    await projectsApi.downloadDeliverableFile(9, 41, 15, 3)
    expect(api.get).toHaveBeenCalledWith(
      'projects/9/tasks/41/completion-submissions/15/files/3/',
      expect.objectContaining({ responseType: 'blob' })
    )
  })

  // E22 & E23: Task-Change Requests
  it('E22 & E23: TCR create, list, and decision', async () => {
    api.get.mockResolvedValueOnce({ data: [] })
    await projectsApi.getChangeRequests(9, 41)
    expect(api.get).toHaveBeenCalledWith('projects/9/tasks/41/change-requests/')

    const tcrPayload = { operation: 'EXTEND_DEADLINE', reason: 'Blocked' }
    api.post.mockResolvedValueOnce({ data: { id: 5 } })
    await projectsApi.createChangeRequest(9, 41, tcrPayload)
    expect(api.post).toHaveBeenCalledWith('projects/9/tasks/41/change-requests/', tcrPayload)

    api.post.mockResolvedValueOnce({ data: { status: 'APPROVED' } })
    await projectsApi.decideChangeRequest(9, 5, { decision: 'APPROVE' })
    expect(api.post).toHaveBeenCalledWith('projects/9/change-requests/5/decision/', { decision: 'APPROVE' })
  })

  // E25 & E26: Approver reassignment
  it('E25 & E26: reassign completion and change approvers', async () => {
    api.post.mockResolvedValue({ data: { success: true } })

    await projectsApi.reassignCompletionApprover(9, 41, 15, { stage: 'PM', new_approver_id: 20 })
    expect(api.post).toHaveBeenCalledWith('projects/9/tasks/41/completion-submissions/15/reassign-approver/', {
      stage: 'PM',
      new_approver_id: 20,
    })

    await projectsApi.reassignChangeApprover(9, 5, { stage: 'DIRECT', new_approver_id: 20 })
    expect(api.post).toHaveBeenCalledWith('projects/9/change-requests/5/reassign-approver/', {
      stage: 'DIRECT',
      new_approver_id: 20,
    })
  })

  // E27, E28, E29: Team cancellation
  it('E27, E28, E29: team cancellation request, approve, and reject', async () => {
    api.get.mockResolvedValueOnce({ data: { pending: null } })
    await projectsApi.getCancellationRequest(9)
    expect(api.get).toHaveBeenCalledWith('projects/9/cancellation-requests/')

    api.post.mockResolvedValueOnce({ data: { id: 1 } })
    await projectsApi.requestCancellation(9, 'Client terminated scope')
    expect(api.post).toHaveBeenCalledWith('projects/9/cancellation-requests/', { reason: 'Client terminated scope' })

    api.post.mockResolvedValueOnce({ data: { status: 'CANCELLED' } })
    await projectsApi.approveCancellation(9, 1)
    expect(api.post).toHaveBeenCalledWith('projects/9/cancellation-requests/1/approve/', { reason: '' })

    api.post.mockResolvedValueOnce({ data: { status: 'ACTIVE' } })
    await projectsApi.rejectCancellation(9, 1, 'Continue work')
    expect(api.post).toHaveBeenCalledWith('projects/9/cancellation-requests/1/reject/', { reason: 'Continue work' })
  })

  // E30 to E34: Tasks CRUD & actions
  it('E30 to E34: task management endpoints', async () => {
    api.get.mockResolvedValueOnce({ data: { results: [] } })
    await projectsApi.getTasks(9, { status: 'IN_PROGRESS', assignee_id: 12 })
    expect(api.get).toHaveBeenCalledWith('projects/9/tasks/', { params: { status: 'IN_PROGRESS', assignee_id: 12 } })

    const taskPayload = { title: 'Implement E30', assignee_id: 12, due_date: '2026-12-01' }
    api.post.mockResolvedValueOnce({ data: { id: 41 } })
    await projectsApi.createTask(9, taskPayload)
    expect(api.post).toHaveBeenCalledWith('projects/9/tasks/', taskPayload)

    api.get.mockResolvedValueOnce({ data: { id: 41 } })
    await projectsApi.getTaskDetail(9, 41)
    expect(api.get).toHaveBeenCalledWith('projects/9/tasks/41/')

    api.patch.mockResolvedValueOnce({ data: { id: 41, title: 'Updated' } })
    await projectsApi.updateTask(9, 41, { title: 'Updated' })
    expect(api.patch).toHaveBeenCalledWith('projects/9/tasks/41/', { title: 'Updated' })

    api.post.mockResolvedValueOnce({ data: { id: 41 } })
    await projectsApi.assignTask(9, 41, { user_id: 14, reason: 'Rebalancing' })
    expect(api.post).toHaveBeenCalledWith('projects/9/tasks/41/assign/', { user_id: 14, reason: 'Rebalancing' })

    api.post.mockResolvedValueOnce({ data: { id: 41, status: 'IN_PROGRESS' } })
    await projectsApi.setTaskStatus(9, 41, 'IN_PROGRESS')
    expect(api.post).toHaveBeenCalledWith('projects/9/tasks/41/status/', { status: 'IN_PROGRESS' })

    api.post.mockResolvedValueOnce({ data: { id: 41, status: 'CANCELLED' } })
    await projectsApi.cancelTask(9, 41, 'Obsolete')
    expect(api.post).toHaveBeenCalledWith('projects/9/tasks/41/cancel/', { reason: 'Obsolete' })
  })

  // E35: Approval queue
  it('E35 GET: getApprovalQueue calls approvals/ with pagination', async () => {
    api.get.mockResolvedValueOnce({ data: { results: [] } })
    await projectsApi.getApprovalQueue({ page: 1, page_size: 50 })
    expect(api.get).toHaveBeenCalledWith('approvals/', { params: { page: 1, page_size: 50 } })
  })

  // Audit timeline: GET projects/<id>/audit/ with paging and the optional action filter
  it('GET: getAuditTimeline calls projects/<id>/audit/ with paging and action params', async () => {
    api.get.mockResolvedValueOnce({ data: { results: [] } })
    await projectsApi.getAuditTimeline(7, { page: 2, page_size: 20, action: 'MEMBER_ADDED' })
    expect(api.get).toHaveBeenCalledWith('projects/7/audit/', {
      params: { page: 2, page_size: 20, action: 'MEMBER_ADDED' },
    })
  })

  it('TL project request PATCH, attachments, and events match contract §13.3/§13.5/§13.7', async () => {
    api.patch.mockResolvedValueOnce({ data: { id: 5, name: 'Updated Portal' } })
    await projectsApi.updateProjectRequest(5, {
      name: 'Updated Portal',
      justification: 'Updated business case',
      proposed_target_end_date: '2027-01-15',
    })
    expect(api.patch).toHaveBeenCalledWith('project-requests/5/', {
      name: 'Updated Portal',
      business_justification: 'Updated business case',
      proposed_end_date: '2027-01-15',
    })

    api.patch.mockResolvedValueOnce({ data: { id: 5, name: 'Canonical Portal' } })
    await projectsApi.updateProjectRequest(5, {
      name: 'Canonical Portal',
      business_justification: 'Canonical business case',
      justification: 'Legacy alias ignored',
      proposed_end_date: '2027-02-01',
      proposed_target_end_date: '2027-02-15',
    })
    expect(api.patch).toHaveBeenCalledWith('project-requests/5/', {
      name: 'Canonical Portal',
      business_justification: 'Canonical business case',
      proposed_end_date: '2027-02-01',
    })

    api.get.mockResolvedValueOnce({ data: [{ id: 12, original_name: 'scope.pdf' }] })
    await projectsApi.getProjectRequestAttachments(5)
    expect(api.get).toHaveBeenCalledWith('project-requests/5/attachments/')

    const file = new File(['hello'], 'scope.pdf', { type: 'application/pdf' })
    api.post.mockResolvedValueOnce({ data: { id: 12, original_name: 'scope.pdf' } })
    await projectsApi.uploadProjectRequestAttachment(5, file)
    const uploadCall = api.post.mock.calls[api.post.mock.calls.length - 1]
    expect(uploadCall[0]).toBe('project-requests/5/attachments/')
    expect(uploadCall[1]).toBeInstanceOf(FormData)
    expect(uploadCall[1].get('file')).toBe(file)
    expect(uploadCall[2]).toBeUndefined()

    api.delete.mockResolvedValueOnce({ data: { id: 12 } })
    await projectsApi.deleteProjectRequestAttachment(12)
    expect(api.delete).toHaveBeenCalledWith('project-requests/attachments/12/')

    api.get.mockResolvedValueOnce(new Blob())
    await projectsApi.downloadProjectRequestAttachment(12)
    expect(api.get).toHaveBeenCalledWith('project-requests/attachments/12/download/', {
      responseType: 'blob',
    })

    api.get.mockResolvedValueOnce({ data: [{ id: 1, event_type: 'CREATED' }] })
    await projectsApi.getProjectRequestEvents(5)
    expect(api.get).toHaveBeenCalledWith('project-requests/5/events/')
  })

  it('TL project request create & action payloads match contract §13.1/§13.4', async () => {
    api.post.mockResolvedValue({ data: { id: 5 } })

    await projectsApi.createProjectRequest({
      name: 'Portal',
      description: 'Scope',
      proposed_start_date: '2027-01-01',
      proposed_target_end_date: '2027-03-01',
      justification: 'Legacy alias input',
      project_name: 'Legacy name alias',
    })
    expect(api.post).toHaveBeenCalledWith('project-requests/', {
      name: 'Portal',
      description: 'Scope',
      proposed_start_date: '2027-01-01',
      proposed_end_date: '2027-03-01',
      business_justification: 'Legacy alias input',
    })

    // Approval and withdrawal send NO request body
    await projectsApi.approveProjectRequest(5)
    expect(api.post).toHaveBeenLastCalledWith('project-requests/5/approve/')

    await projectsApi.withdrawProjectRequest(5, 'ignored')
    expect(api.post).toHaveBeenLastCalledWith('project-requests/5/withdraw/')

    // Reject & return trim mandatory reason / note
    await projectsApi.rejectProjectRequest(5, '  Insufficient budget  ')
    expect(api.post).toHaveBeenLastCalledWith('project-requests/5/reject/', {
      reason: 'Insufficient budget',
    })
    await expect(projectsApi.rejectProjectRequest(5, '   ')).rejects.toThrow(
      'Rejection reason is required.'
    )

    await projectsApi.returnProjectRequest(5, { note: '  Clarify timeline  ' })
    expect(api.post).toHaveBeenLastCalledWith('project-requests/5/return/', {
      note: 'Clarify timeline',
    })
    await expect(projectsApi.returnProjectRequest(5, '   ')).rejects.toThrow(
      'Clarification note is required.'
    )

    // Resubmit works with no body OR with normalized optional content fields
    await projectsApi.resubmitProjectRequest(5)
    expect(api.post).toHaveBeenLastCalledWith('project-requests/5/resubmit/')

    await projectsApi.resubmitProjectRequest(5, {
      name: 'Portal v2',
      justification: 'Updated rationale',
    })
    expect(api.post).toHaveBeenLastCalledWith('project-requests/5/resubmit/', {
      name: 'Portal v2',
      business_justification: 'Updated rationale',
    })
  })

  it('TL project request allowlist strips unsupported fields across create, PATCH, and resubmit', async () => {
    api.post.mockResolvedValue({ data: { id: 5 } })
    api.patch.mockResolvedValue({ data: { id: 5 } })

    const noisyFields = {
      priority: 'High',
      project_name: 'Legacy Snake',
      projectName: 'Legacy Camel',
      requestId: 99,
      isResubmit: true,
      unexpected_flag: true,
    }

    // Create allows only the 5 canonical fields (plus legacy aliases) and strips unsupported keys
    await projectsApi.createProjectRequest({
      name: 'Allowed Portal',
      description: 'Scope',
      proposed_start_date: '2027-01-01',
      proposed_target_end_date: '2027-03-01',
      justification: 'Legacy alias justification',
      ...noisyFields,
    })
    expect(api.post).toHaveBeenLastCalledWith('project-requests/', {
      name: 'Allowed Portal',
      description: 'Scope',
      proposed_start_date: '2027-01-01',
      proposed_end_date: '2027-03-01',
      business_justification: 'Legacy alias justification',
    })

    // Partial PATCH keeps only supplied canonical/mapped fields and strips unsupported keys
    await projectsApi.updateProjectRequest(5, {
      name: 'Partial Name Only',
      ...noisyFields,
    })
    expect(api.patch).toHaveBeenLastCalledWith('project-requests/5/', {
      name: 'Partial Name Only',
    })

    // Resubmit keeps only optional canonical/mapped fields and strips unsupported keys
    await projectsApi.resubmitProjectRequest(5, {
      justification: 'Amended rationale',
      ...noisyFields,
    })
    expect(api.post).toHaveBeenLastCalledWith('project-requests/5/resubmit/', {
      business_justification: 'Amended rationale',
    })

    // Resubmit with only unsupported keys omits body rather than sending empty or disallowed fields
    await projectsApi.resubmitProjectRequest(5, noisyFields)
    expect(api.post).toHaveBeenLastCalledWith('project-requests/5/resubmit/')
  })
})
