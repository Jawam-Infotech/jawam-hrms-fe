import { beforeEach, describe, expect, it, vi } from 'vitest'
import api from './axios.js'
import { hrOpsApi } from './hrOps.api.js'
import { HR_OPS_ENDPOINTS } from './endpoints.js'

vi.mock('./axios.js', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
  },
}))

describe('hrOpsApi service (C-01)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('work items CRUD and complete/cancel use /hr-ops/work-items/', async () => {
    api.get.mockResolvedValue({ data: [{ id: 4, title: 'Improve HR process', status: 'ACTIVE' }] })
    const list = await hrOpsApi.getWorkItems()
    expect(api.get).toHaveBeenCalledWith(HR_OPS_ENDPOINTS.workItems, { params: {} })
    expect(list[0].id).toBe(4)

    api.post.mockResolvedValue({ data: { id: 4, status: 'CANCELLED' } })
    await hrOpsApi.actOnWorkItem(4, 'cancel', { reason: 'Superseded' })
    expect(api.post).toHaveBeenCalledWith(HR_OPS_ENDPOINTS.workItemAction(4, 'cancel'), {
      reason: 'Superseded',
    })
  })

  it('directives use direct /{action}/ route and multipart completion-request', async () => {
    api.post.mockResolvedValue({ data: { status: 'ACCEPTED' } })
    await hrOpsApi.actOnDirective(9, 'accept')
    expect(api.post).toHaveBeenCalledWith('hr-ops/directives/9/accept/')

    api.post.mockResolvedValue({ data: { status: 'COMPLETED', completion_request: { id: 55 } } })
    const fakeFile = new File(['proof'], 'proof.pdf', { type: 'application/pdf' })
    const compRes = await hrOpsApi.requestDirectiveCompletion(9, { summary: 'Done', files: [fakeFile] })
    expect(api.post).toHaveBeenCalledWith(
      'hr-ops/directives/9/completion-request/',
      expect.any(FormData),
      { headers: { 'Content-Type': 'multipart/form-data' } }
    )
    expect(compRes.completion_request.id).toBe(55)
  })

  it('evidence, blockers, work updates, and ceo workload call verified routes', async () => {
    api.get.mockResolvedValue({ data: [{ id: 1, original_name: 'proof.pdf' }] })
    const evidenceList = await hrOpsApi.getCompletionEvidence(55)
    expect(api.get).toHaveBeenCalledWith('hr-ops/completions/55/evidence/')
    expect(evidenceList[0].original_name).toBe('proof.pdf')

    const blob = new Blob(['binary'], { type: 'application/pdf' })
    api.get.mockResolvedValue({ data: blob })
    const downloaded = await hrOpsApi.downloadEvidence(1)
    expect(api.get).toHaveBeenCalledWith('hr-ops/evidence/1/download/', { responseType: 'blob' })
    expect(downloaded).toBe(blob)

    api.post.mockResolvedValue({ data: { date: '2026-11-10', late: false } })
    await hrOpsApi.amendWorkUpdate({ date: '2026-11-10', today_summary: 'Amended' })
    expect(api.post).toHaveBeenCalledWith('hr-ops/work-updates/amend/', {
      date: '2026-11-10',
      today_summary: 'Amended',
    })

    api.get.mockResolvedValue({ data: [] })
    await hrOpsApi.getBlockers({ status: 'OPEN' })
    expect(api.get).toHaveBeenCalledWith('hr-ops/blockers/', { params: { status: 'OPEN' } })

    api.get.mockResolvedValue({ data: [] })
    await hrOpsApi.getCEOWorkload('2026-11-10')
    expect(api.get).toHaveBeenCalledWith('hr-ops/ceo/workload/', { params: { date: '2026-11-10' } })
  })

  it('cancellations mine/decide/withdraw, completion decide, and clarification respond call E3/E4/E6/E9/E15', async () => {
    api.get.mockResolvedValue({ data: [{ id: 31, directive_id: 11, status: 'PENDING', can_withdraw: true }] })
    const mine = await hrOpsApi.getMyPendingCancellations()
    expect(api.get).toHaveBeenCalledWith('hr-ops/cancellations/mine/')
    expect(mine[0].can_withdraw).toBe(true)

    api.post.mockResolvedValue({ data: { id: 31, directive_id: 11, source: 'APPROVED_REQUEST' } })
    await hrOpsApi.decideCancellation(31, { action: 'APPROVE' })
    expect(api.post).toHaveBeenCalledWith('hr-ops/cancellations/31/decide/', { action: 'APPROVE' })

    api.post.mockResolvedValue({ data: { id: 31, directive_id: 11, status: 'REJECTED' } })
    await hrOpsApi.decideCancellation(31, { action: 'REJECT', reason: 'Still required this week' })
    expect(api.post).toHaveBeenCalledWith('hr-ops/cancellations/31/decide/', {
      action: 'REJECT',
      reason: 'Still required this week',
    })

    api.post.mockResolvedValue({ data: { id: 31, directive_id: 11, status: 'WITHDRAWN' } })
    await hrOpsApi.withdrawCancellation(31, { reason: 'Resolved internally' })
    expect(api.post).toHaveBeenCalledWith('hr-ops/cancellations/31/withdraw/', {
      reason: 'Resolved internally',
    })

    api.post.mockResolvedValue({ data: { id: 11, status: 'REOPENED' } })
    await hrOpsApi.decideCompletion(55, { outcome: 'REOPENED', reason: 'Missing Q4 attachment' })
    expect(api.post).toHaveBeenCalledWith('hr-ops/completions/55/decide/', {
      outcome: 'REOPENED',
      reason: 'Missing Q4 attachment',
    })

    api.post.mockResolvedValue({ data: { id: 11, status: 'COMPLETED' } })
    await hrOpsApi.decideCompletion(55, { outcome: 'APPROVED' })
    expect(api.post).toHaveBeenCalledWith('hr-ops/completions/55/decide/', { outcome: 'APPROVED' })

    api.post.mockResolvedValue({ data: { id: 5, response: 'Use FY26 numbers.' } })
    await hrOpsApi.respondClarification(5, { response: 'Use FY26 numbers.' })
    expect(api.post).toHaveBeenCalledWith('hr-ops/clarifications/5/respond/', {
      response: 'Use FY26 numbers.',
    })
  })

  it('enforces non-empty trimmed reason on cancellation REJECT (E3) and withdraw (E4)', async () => {
    await expect(hrOpsApi.decideCancellation(31, { action: 'REJECT' })).rejects.toThrow(
      /non-empty reason/i
    )
    await expect(hrOpsApi.decideCancellation(31, { action: 'REJECT', reason: '   ' })).rejects.toThrow(
      /non-empty reason/i
    )
    await expect(hrOpsApi.withdrawCancellation(31)).rejects.toThrow(/non-empty reason/i)
    await expect(hrOpsApi.withdrawCancellation(31, { reason: '  ' })).rejects.toThrow(
      /non-empty reason/i
    )
    expect(api.post).not.toHaveBeenCalled()

    api.post.mockResolvedValue({ data: { id: 31, directive_id: 11, status: 'REJECTED' } })
    await hrOpsApi.decideCancellation(31, { action: 'REJECT', reason: '  Need deliverables  ' })
    expect(api.post).toHaveBeenCalledWith('hr-ops/cancellations/31/decide/', {
      action: 'REJECT',
      reason: 'Need deliverables',
    })

    api.post.mockResolvedValue({ data: { id: 31, directive_id: 11, status: 'WITHDRAWN' } })
    await hrOpsApi.withdrawCancellation(31, { reason: '  Withdrawing request  ' })
    expect(api.post).toHaveBeenCalledWith('hr-ops/cancellations/31/withdraw/', {
      reason: 'Withdrawing request',
    })
  })
})
