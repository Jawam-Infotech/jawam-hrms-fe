import api from './axios.js'
import { TIMESHEET_ENDPOINTS } from './endpoints.js'

/**
 * Timesheet API Service
 * Implements all endpoints from frontend-api-contract.md
 */
export const timesheetApi = {
  // 1. Timezone & Current Date (§5)
  getCurrentDate: async () => {
    const response = await api.get(TIMESHEET_ENDPOINTS.currentDate)
    return response.data
  },

  getTimezoneSchedule: async () => {
    const response = await api.get(TIMESHEET_ENDPOINTS.timezoneSchedule)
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

  decideSubmission: async (submissionId, { action, decision, reason } = {}) => {
    const act = action || decision
    const response = await api.post(
      TIMESHEET_ENDPOINTS.submissionDecision(submissionId),
      {
        action: act,
        decision: act,
        reason: reason || undefined,
      }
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

  decideCorrection: async (correctionId, { action, decision, reason } = {}) => {
    const act = action || decision
    const response = await api.post(
      TIMESHEET_ENDPOINTS.correctionDecision(correctionId),
      {
        action: act,
        decision: act,
        reason: reason || undefined,
      }
    )
    return response.data
  },

  getDiscrepancies: async (params = {}) => {
    const endpoint = TIMESHEET_ENDPOINTS.discrepancyFlags || TIMESHEET_ENDPOINTS.discrepancies
    const response = await api.get(endpoint, { params })
    return response.data
  },

  createReconciliation: async ({ flag_id, reason }) => {
    const response = await api.post(TIMESHEET_ENDPOINTS.reconciliations, {
      flag_id,
      reason,
    })
    return response.data
  },

  // 7. Designations & Missing Manager Flags (§9)
  proposeDesignation: async ({ tl_id, designated_tl_id }) => {
    const response = await api.post(TIMESHEET_ENDPOINTS.designationPropose, {
      tl_id,
      designated_tl_id,
    })
    return response.data
  },

  confirmDesignation: async ({ designation_id, decision }) => {
    const response = await api.post(TIMESHEET_ENDPOINTS.designationConfirm, {
      designation_id,
      decision,
    })
    return response.data
  },

  getMissingManagerFlags: async () => {
    const response = await api.get(TIMESHEET_ENDPOINTS.missingManagerFlags)
    return response.data
  },

  resolveMissingManagerFlag: async (flagId, { assigned_tl_id, note }) => {
    const response = await api.post(
      TIMESHEET_ENDPOINTS.missingManagerResolve(flagId),
      {
        assigned_tl_id,
        note,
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
