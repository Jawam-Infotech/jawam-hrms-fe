import api from './axios.js'
import { COMPANY_SETTINGS_ENDPOINTS, TIMESHEET_ENDPOINTS } from './endpoints.js'

/**
 * Builds the exact contract decision payload for submission & correction decisions.
 * APPROVE sends { action: 'APPROVE' } without reason; REJECT requires non-empty trimmed reason.
 */
function buildTimesheetDecisionPayload({ action, decision, reason } = {}) {
  const act = String(action || decision || '').trim().toUpperCase()
  if (act === 'REJECT') {
    const trimmedReason = typeof reason === 'string' ? reason.trim() : ''
    if (!trimmedReason) {
      throw new Error('Rejection reason is required.')
    }
    return { action: 'REJECT', reason: trimmedReason }
  }
  if (act !== 'APPROVE') {
    throw new Error('Decision action must be APPROVE or REJECT.')
  }
  return { action: 'APPROVE' }
}

/**
 * Timesheet API Service
 * Implements all endpoints from frontend-api-contract.md
 */
export const timesheetApi = {
  // 1. Company Settings & Timezone Schedule (§11)
  getCompanySettings: async () => {
    const response = await api.get(COMPANY_SETTINGS_ENDPOINTS.settings)
    return response.data
  },

  updateCompanySettings: async (payload) => {
    const response = await api.post(COMPANY_SETTINGS_ENDPOINTS.settings, payload)
    return response.data
  },

  getTimezoneSchedule: async () => {
    const response = await api.get(COMPANY_SETTINGS_ENDPOINTS.timezoneSchedule)
    return response.data
  },

  updateTimezoneSchedule: async ({ effective_date, timezone }) => {
    const response = await api.post(COMPANY_SETTINGS_ENDPOINTS.timezoneSchedule, {
      effective_date,
      timezone,
    })
    return response.data
  },

  // 2. Sessions CRUD (§3)
  getSessions: async () => {
    const response = await api.get(TIMESHEET_ENDPOINTS.sessions)
    return response.data
  },

  createSession: async (sessionData) => {
    const response = await api.post(TIMESHEET_ENDPOINTS.sessions, sessionData)
    return response.data
  },

  updateSession: async (sessionId, sessionData) => {
    const response = await api.patch(TIMESHEET_ENDPOINTS.sessionById(sessionId), sessionData)
    return response.data
  },

  deleteSession: async (sessionId) => {
    const response = await api.delete(TIMESHEET_ENDPOINTS.sessionById(sessionId))
    return response.data
  },

  // 3. Day View & Segments (§4)
  getDayView: async (dateStr) => {
    const response = await api.get(TIMESHEET_ENDPOINTS.day, {
      params: { date: dateStr },
    })
    return response.data
  },

  // 4. Submissions & Approvals (§6)
  submitDay: async (dateStr) => {
    const response = await api.post(TIMESHEET_ENDPOINTS.submissions, {
      date: dateStr,
    })
    return response.data
  },

  getOwnSubmissions: async (dateStr) => {
    const response = await api.get(TIMESHEET_ENDPOINTS.submissions, {
      params: dateStr ? { date: dateStr } : {},
    })
    return response.data
  },

  getApprovalQueue: async () => {
    const response = await api.get(TIMESHEET_ENDPOINTS.approvalQueue)
    return response.data
  },

  decideSubmission: async (submissionId, payloadOptions = {}) => {
    const payload = buildTimesheetDecisionPayload(payloadOptions)
    const response = await api.post(
      TIMESHEET_ENDPOINTS.submissionDecision(submissionId),
      payload
    )
    return response.data
  },

  // 5. Weekly Summary (§7)
  getWeeklySummary: async (dateStr) => {
    const response = await api.get(TIMESHEET_ENDPOINTS.week, {
      params: { date: dateStr },
    })
    return response.data
  },

  // 6. Corrections & Reconciliation (§8)
  createCorrection: async (correctionData) => {
    const response = await api.post(TIMESHEET_ENDPOINTS.corrections, correctionData)
    return response.data
  },

  getCorrections: async (params = {}) => {
    const response = await api.get(TIMESHEET_ENDPOINTS.corrections, { params })
    return response.data
  },

  getCorrectionById: async (correctionId) => {
    const response = await api.get(TIMESHEET_ENDPOINTS.correctionById(correctionId))
    return response.data
  },

  decideCorrection: async (correctionId, payloadOptions = {}) => {
    const payload = buildTimesheetDecisionPayload(payloadOptions)
    const response = await api.post(
      TIMESHEET_ENDPOINTS.correctionDecision(correctionId),
      payload
    )
    return response.data
  },

  withdrawCorrection: async (correctionId) => {
    const response = await api.post(TIMESHEET_ENDPOINTS.correctionWithdraw(correctionId))
    return response.data
  },

  getDiscrepancies: async (params = {}) => {
    const response = await api.get(TIMESHEET_ENDPOINTS.discrepancyFlags, { params })
    return response.data
  },

  getReconciliations: async (params = {}) => {
    const response = await api.get(TIMESHEET_ENDPOINTS.reconciliations, { params })
    return response.data
  },

  createReconciliation: async ({ flag_id, reason }) => {
    const response = await api.post(TIMESHEET_ENDPOINTS.reconciliations, {
      flag_id,
      reason,
    })
    return response.data
  },

  decideReconciliation: async (reconciliationId, payloadOptions = {}) => {
    const payload = buildTimesheetDecisionPayload(payloadOptions)
    const response = await api.post(
      TIMESHEET_ENDPOINTS.reconciliationDecision(reconciliationId),
      payload
    )
    return response.data
  },

  // 7. Designations & Missing Manager Flags (§9)
  getDesignations: async () => {
    const response = await api.get(TIMESHEET_ENDPOINTS.designations)
    return response.data
  },

  proposeDesignation: async ({ subject_employee_id, designee_id }) => {
    const response = await api.post(TIMESHEET_ENDPOINTS.designations, {
      subject_employee_id: Number(subject_employee_id),
      designee_id: Number(designee_id),
    })
    return response.data
  },

  confirmDesignation: async (designationId) => {
    const response = await api.post(TIMESHEET_ENDPOINTS.designationConfirm(designationId))
    return response.data
  },

  getMissingManagerFlags: async () => {
    const response = await api.get(TIMESHEET_ENDPOINTS.missingManagerFlags)
    return response.data
  },

  resolveMissingManagerFlag: async (flagId, { new_reporting_manager_id, note = '' }) => {
    const trimmedNote = typeof note === 'string' ? note.trim() : ''
    if (!trimmedNote) {
      throw new Error('Resolution note is required.')
    }
    const response = await api.post(
      TIMESHEET_ENDPOINTS.missingManagerResolve(flagId),
      {
        new_reporting_manager_id: Number(new_reporting_manager_id),
        note: trimmedNote,
      }
    )
    return response.data
  },

  // 8. Dashboards (§10)
  getEmployeeDashboard: async () => {
    const response = await api.get(TIMESHEET_ENDPOINTS.employeeDashboard)
    return response.data
  },

  getTLDashboard: async () => {
    const response = await api.get(TIMESHEET_ENDPOINTS.tlDashboard)
    return response.data
  },

  getCEODashboard: async () => {
    const response = await api.get(TIMESHEET_ENDPOINTS.ceoDashboard)
    return response.data
  },
}

export default timesheetApi
