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
})
