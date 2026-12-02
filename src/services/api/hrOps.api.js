import api from './axios.js'
import { HR_OPS_ENDPOINTS } from './endpoints.js'

/**
 * HR Ops API Service
 * Implements verified backend endpoints for Work Items, Work Updates,
 * Directives, Completion Evidence, Blockers, and CEO Workload.
 */
export const hrOpsApi = {
  // Work Items (HR only)
  getWorkItems: async (params = {}) => {
    const response = await api.get(HR_OPS_ENDPOINTS.workItems, { params })
    return response.data
  },

  createWorkItem: async ({ title, description }) => {
    const response = await api.post(HR_OPS_ENDPOINTS.workItems, {
      title,
      description,
    })
    return response.data
  },

  updateWorkItem: async (id, payload) => {
    const response = await api.patch(HR_OPS_ENDPOINTS.workItemById(id), payload)
    return response.data
  },

  actOnWorkItem: async (id, action, payload = {}) => {
    const response = await api.post(HR_OPS_ENDPOINTS.workItemAction(id, action), payload)
    return response.data
  },

  // Work Updates (GET: CEO sees all, HR sees own; POST/amend: HR only)
  getWorkUpdates: async (params = {}) => {
    const response = await api.get(HR_OPS_ENDPOINTS.workUpdates, { params })
    return response.data
  },

  submitWorkUpdate: async (payload) => {
    const response = await api.post(HR_OPS_ENDPOINTS.workUpdates, payload)
    return response.data
  },

  amendWorkUpdate: async (payload) => {
    const response = await api.post(HR_OPS_ENDPOINTS.workUpdateAmend, payload)
    return response.data
  },

  // Directives
  getDirectives: async (params = {}) => {
    const response = await api.get(HR_OPS_ENDPOINTS.directives, { params })
    return response.data
  },

  getDirectiveById: async (id) => {
    const response = await api.get(HR_OPS_ENDPOINTS.directiveById(id))
    return response.data
  },

  createDirective: async ({ title, domain, priority, guidance, due_date, owner_id }) => {
    const payload = {
      title,
      domain,
      priority,
      guidance,
      owner_id: Number(owner_id),
    }
    if (due_date) {
      payload.due_date = due_date
    }
    const response = await api.post(HR_OPS_ENDPOINTS.directives, payload)
    return response.data
  },

  actOnDirective: async (id, action, payload = undefined) => {
    const url = HR_OPS_ENDPOINTS.directiveAction(id, action)
    if (payload instanceof FormData) {
      const response = await api.post(url, payload, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      return response.data
    }
    const response = payload !== undefined ? await api.post(url, payload) : await api.post(url)
    return response.data
  },

  requestDirectiveCompletion: async (id, { summary = '', files = [] } = {}) => {
    const formData = new FormData()
    formData.append('summary', summary)
    ;(files || []).forEach((file) => {
      formData.append('files', file)
    })
    const response = await api.post(
      HR_OPS_ENDPOINTS.directiveAction(id, 'completion-request'),
      formData,
      { headers: { 'Content-Type': 'multipart/form-data' } }
    )
    return response.data
  },

  // Evidence
  getCompletionEvidence: async (completionId) => {
    const response = await api.get(HR_OPS_ENDPOINTS.completionEvidence(completionId))
    return response.data
  },

  downloadEvidence: async (evidenceId) => {
    const response = await api.get(HR_OPS_ENDPOINTS.evidenceDownload(evidenceId), {
      responseType: 'blob',
    })
    return response.data
  },

  // Blockers
  getBlockers: async (params = {}) => {
    const response = await api.get(HR_OPS_ENDPOINTS.blockers, { params })
    return response.data
  },

  resolveBlocker: async (id, { note = '' } = {}) => {
    const response = await api.post(HR_OPS_ENDPOINTS.blockerResolve(id), { note })
    return response.data
  },

  // CEO Workload
  getCEOWorkload: async (date = null) => {
    const params = date ? { date } : {}
    const response = await api.get(HR_OPS_ENDPOINTS.ceoWorkload, { params })
    return response.data
  },
}

export default hrOpsApi
