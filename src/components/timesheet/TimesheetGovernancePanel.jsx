import { useCallback, useEffect, useState } from 'react'
import { AlertCircle, CheckCircle2, RefreshCw, ShieldCheck, UserCheck, Users } from 'lucide-react'
import { timesheetApi } from '../../services/api/index.js'
import { getEmployees } from '../../services/api/employee.api.js'
import {
  formatInstantTime,
  getDateKeyInTimezone,
  getTimesheetErrorMessage,
  isValidTimesheetTimezone,
} from '../../utils/timesheetUtils.js'

function formatGovernanceTimestamp(iso, timeZone) {
  if (!iso || !isValidTimesheetTimezone(timeZone)) return ''
  const datePart = getDateKeyInTimezone(iso, timeZone) || String(iso).slice(0, 10)
  const timePart = formatInstantTime(iso, timeZone)
  return timePart ? `${datePart} ${timePart}` : datePart
}

/**
 * TimesheetGovernancePanel (H-07)
 * - HR: Propose Designation (POST /timesheet/designations/), view Designations & Missing Manager Flags.
 * - CEO: List Designations (GET /timesheet/designations/), Confirm Designation
 *        (POST /timesheet/designations/{id}/confirm/) via one-click or ID,
 *        view & resolve Missing Manager Flags (POST /timesheet/missing-manager-flags/{id}/resolve/).
 */
export default function TimesheetGovernancePanel({ isHR = false, isCEO = false, companyTimezone = null }) {
  const [users, setUsers] = useState([])
  const [usersLoadError, setUsersLoadError] = useState(null)
  const [designations, setDesignations] = useState([])
  const [isLoadingDesignations, setIsLoadingDesignations] = useState(false)
  const [designationsError, setDesignationsError] = useState(null)
  const [designationsTick, setDesignationsTick] = useState(0)

  const [flags, setFlags] = useState([])
  const [isLoadingFlags, setIsLoadingFlags] = useState(false)
  const [flagsError, setFlagsError] = useState(null)

  // HR: Propose designation state
  const [subjectEmployeeId, setSubjectEmployeeId] = useState('')
  const [designeeId, setDesigneeId] = useState('')
  const [isProposing, setIsProposing] = useState(false)
  const [proposeResult, setProposeResult] = useState(null)
  const [proposeError, setProposeError] = useState(null)

  // CEO: Confirm designation state (one-click row action or manual ID)
  const [confirmId, setConfirmId] = useState('')
  const [isConfirming, setIsConfirming] = useState(false)
  const [confirmingRowId, setConfirmingRowId] = useState(null)
  const [confirmResult, setConfirmResult] = useState(null)
  const [confirmError, setConfirmError] = useState(null)

  // CEO: Resolve missing manager flag state
  const [resolvingFlagId, setResolvingFlagId] = useState(null)
  const [managerByFlag, setManagerByFlag] = useState({})
  const [noteByFlag, setNoteByFlag] = useState({})
  const [resolveFeedback, setResolveFeedback] = useState(null)

  const [flagsTick, setFlagsTick] = useState(0)

  const loadDesignations = useCallback(() => {
    if ((!isHR && !isCEO) || typeof timesheetApi.getDesignations !== 'function') return
    setIsLoadingDesignations(true)
    setDesignationsError(null)
    setDesignationsTick((t) => t + 1)
  }, [isHR, isCEO])

  const loadFlags = useCallback(() => {
    if (!isHR && !isCEO) return
    setIsLoadingFlags(true)
    setFlagsError(null)
    setFlagsTick((t) => t + 1)
  }, [isHR, isCEO])

  useEffect(() => {
    let isMounted = true

    const loadAllEmployees = async () => {
      if (isMounted) {
        setUsersLoadError(null)
      }
      try {
        const collected = []
        const seenIds = new Set()
        const seenNextUrls = new Set()
        let page = 1

        while (isMounted) {
          const res = await getEmployees({ page, page_size: 100 })
          if (!isMounted) return

          const items = Array.isArray(res) ? res : (res?.results || res?.data || [])
          let newRecordsCount = 0

          for (const item of items) {
            if (!item || typeof item !== 'object') continue
            if (item.id != null) {
              const key = String(item.id)
              if (seenIds.has(key)) continue
              seenIds.add(key)
            }
            collected.push(item)
            newRecordsCount += 1
          }

          if (Array.isArray(res) || !res?.next || items.length === 0 || newRecordsCount === 0) {
            break
          }

          if (typeof res.next === 'string') {
            const nextKey = res.next.trim()
            if (!nextKey || seenNextUrls.has(nextKey)) {
              break
            }
            seenNextUrls.add(nextKey)
          }

          page += 1
        }

        if (isMounted) {
          setUsers(collected)
          setUsersLoadError(null)
        }
      } catch (err) {
        if (!isMounted) return
        console.warn('Could not load employees for governance dropdowns:', err)
        setUsers([])
        setUsersLoadError('Could not load employees. Please refresh.')
      }
    }

    loadAllEmployees()
    return () => {
      isMounted = false
    }
  }, [])

  useEffect(() => {
    if ((!isHR && !isCEO) || typeof timesheetApi.getDesignations !== 'function') return
    let isMounted = true
    timesheetApi
      .getDesignations()
      .then((res) => {
        if (!isMounted) return
        setDesignations(Array.isArray(res) ? res : (res?.results || []))
        setDesignationsError(null)
      })
      .catch((err) => {
        if (!isMounted) return
        setDesignationsError(getTimesheetErrorMessage(err, 'Failed to load designations list.'))
        setDesignations([])
      })
      .finally(() => {
        if (isMounted) setIsLoadingDesignations(false)
      })
    return () => {
      isMounted = false
    }
  }, [isHR, isCEO, designationsTick])

  useEffect(() => {
    if (!isHR && !isCEO) return
    let isMounted = true
    timesheetApi
      .getMissingManagerFlags()
      .then((res) => {
        if (!isMounted) return
        setFlags(Array.isArray(res) ? res : (res?.results || []))
        setFlagsError(null)
      })
      .catch((err) => {
        if (!isMounted) return
        setFlagsError(getTimesheetErrorMessage(err, 'Failed to load missing manager flags.'))
        setFlags([])
      })
      .finally(() => {
        if (isMounted) setIsLoadingFlags(false)
      })
    return () => {
      isMounted = false
    }
  }, [isHR, isCEO, flagsTick])

  const resolveUserName = (id) => {
    if (id == null) return 'Unknown'
    const found = users.find((u) => String(u.id) === String(id))
    return found ? (found.name || found.full_name || found.username || `Employee #${id}`) : `Employee #${id}`
  }

  const handleProposeDesignation = async (e) => {
    e.preventDefault()
    setProposeError(null)
    setProposeResult(null)
    if (!subjectEmployeeId || !designeeId) {
      setProposeError('Both Subject Employee and Designee are required.')
      return
    }
    setIsProposing(true)
    try {
      const res = await timesheetApi.proposeDesignation({
        subject_employee_id: Number(subjectEmployeeId),
        designee_id: Number(designeeId),
      })
      setProposeResult(res)
      setSubjectEmployeeId('')
      setDesigneeId('')
      loadDesignations()
    } catch (err) {
      setProposeError(getTimesheetErrorMessage(err, 'Failed to propose designation.'))
    } finally {
      setIsProposing(false)
    }
  }

  const handleConfirmDesignation = async (e) => {
    e.preventDefault()
    setConfirmError(null)
    setConfirmResult(null)
    const trimmed = String(confirmId).trim()
    if (!trimmed) {
      setConfirmError('Enter the proposed Designation ID to confirm.')
      return
    }
    setIsConfirming(true)
    try {
      const res = await timesheetApi.confirmDesignation(Number(trimmed))
      setConfirmResult(res)
      setConfirmId('')
      loadDesignations()
    } catch (err) {
      setConfirmError(getTimesheetErrorMessage(err, 'Failed to confirm designation.'))
    } finally {
      setIsConfirming(false)
    }
  }

  const handleConfirmDesignationRow = async (designationId) => {
    setConfirmError(null)
    setConfirmResult(null)
    setConfirmingRowId(designationId)
    try {
      const res = await timesheetApi.confirmDesignation(Number(designationId))
      setConfirmResult(res)
      loadDesignations()
    } catch (err) {
      setConfirmError(getTimesheetErrorMessage(err, 'Failed to confirm designation.'))
    } finally {
      setConfirmingRowId(null)
    }
  }

  const handleResolveFlag = async (flagId) => {
    const newMgrId = managerByFlag[flagId]
    const note = (noteByFlag[flagId] || '').trim()
    setResolveFeedback(null)

    if (!newMgrId) {
      setResolveFeedback({ type: 'error', message: `Select a reporting manager for Flag #${flagId}.` })
      return
    }

    if (!note) {
      setResolveFeedback({ type: 'error', message: `Enter a non-empty resolution note for Flag #${flagId}.` })
      return
    }

    setResolvingFlagId(flagId)
    try {
      await timesheetApi.resolveMissingManagerFlag(flagId, {
        new_reporting_manager_id: Number(newMgrId),
        note,
      })
      setResolveFeedback({ type: 'success', message: `Missing manager Flag #${flagId} resolved.` })
      loadFlags()
    } catch (err) {
      setResolveFeedback({
        type: 'error',
        message: getTimesheetErrorMessage(err, 'Failed to resolve missing manager flag.'),
      })
    } finally {
      setResolvingFlagId(null)
    }
  }

  const handleSubjectEmployeeChange = (nextSubjectId) => {
    setSubjectEmployeeId(nextSubjectId)
    if (nextSubjectId && String(designeeId) === String(nextSubjectId)) {
      setDesigneeId('')
    }
  }

  const managerCandidates = users.filter((u) => {
    if (!u || typeof u !== 'object') return false
    const r = String(u.role || '').trim().toUpperCase()
    return r === 'TL' && u.is_active === true
  })

  const getManagerCandidatesForFlag = (flag) =>
    managerCandidates.filter((u) => {
      if (flag?.employee_id != null && u.id != null && String(u.id) === String(flag.employee_id)) {
        return false
      }
      return true
    })

  // Eligible designees are TLs (without requiring is_active in the frontend filter), excluding the selected subject
  const designeeCandidates = users.filter((u) => {
    if (!u || typeof u !== 'object') return false
    const r = String(u.role || '').trim().toUpperCase()
    if (r !== 'TL') return false
    if (subjectEmployeeId && u.id != null && String(u.id) === String(subjectEmployeeId)) {
      return false
    }
    return true
  })

  return (
    <div className="space-y-6">
      {usersLoadError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{usersLoadError}</span>
        </div>
      )}

      {/* Designation Management */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <UserCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[#111827]">Approver Designation Management</h2>
              <p className="text-xs text-slate-500">
                {isHR
                  ? 'Propose an alternate designee reviewer for an employee and track CEO confirmation.'
                  : 'Review proposed designations and confirm them with one click or by Designation ID.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={loadDesignations}
            disabled={isLoadingDesignations}
            className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoadingDesignations ? 'animate-spin' : ''}`} />
            Refresh Designations
          </button>
        </div>

        {isHR && (
          <form onSubmit={handleProposeDesignation} className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">Propose Designation (HR)</h3>

            {proposeError && (
              <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{proposeError}</span>
              </div>
            )}

            {proposeResult && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>
                  Designation #{proposeResult.id} proposed ({proposeResult.status}) — share ID{' '}
                  <strong>{proposeResult.id}</strong> with CEO for confirmation.
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Subject Employee *</label>
                <select
                  aria-label="Subject Employee"
                  value={subjectEmployeeId}
                  onChange={(e) => handleSubjectEmployeeChange(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
                >
                  <option value="">Select Employee</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name || u.username || `Employee #${u.id}`} ({u.role || 'EMPLOYEE'})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Designee Reviewer *</label>
                <select
                  aria-label="Designee Reviewer"
                  value={designeeId}
                  onChange={(e) => setDesigneeId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
                >
                  <option value="">Select Designee</option>
                  {designeeCandidates.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name || u.username || `Employee #${u.id}`} ({u.role || 'TL'})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={isProposing}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50 transition"
              >
                {isProposing ? 'Proposing...' : 'Propose Designation'}
              </button>
            </div>
          </form>
        )}

        {isCEO && (
          <form onSubmit={handleConfirmDesignation} className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">Confirm Proposed Designation (CEO)</h3>

            {confirmError && (
              <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{confirmError}</span>
              </div>
            )}

            {confirmResult && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>
                  Designation #{confirmResult.id} confirmed ({confirmResult.status}).
                </span>
              </div>
            )}

            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="flex-1">
                <label className="block text-xs font-semibold text-slate-700 mb-1">Proposed Designation ID *</label>
                <input
                  type="number"
                  min="1"
                  aria-label="Designation ID"
                  value={confirmId}
                  onChange={(e) => setConfirmId(e.target.value)}
                  placeholder="Enter Designation ID (e.g., 3)"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={isConfirming}
                className="rounded-xl bg-emerald-600 px-5 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50 transition"
              >
                {isConfirming ? 'Confirming...' : 'Confirm Designation'}
              </button>
            </div>
          </form>
        )}

        {/* Live Designations List (GET /timesheet/designations/) */}
        <div className="space-y-2.5 pt-1">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
            Designations ({designations.length})
          </h3>

          {designationsError && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
              {designationsError}
            </div>
          )}

          {!isLoadingDesignations && designations.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 p-4 text-center text-xs text-slate-500">
              No designations proposed or confirmed yet.
            </div>
          ) : (
            <div className="space-y-2">
              {designations.map((d) => {
                const st = String(d.status || 'PROPOSED').toUpperCase()
                const isConfirmed = st === 'CONFIRMED'
                return (
                  <div
                    key={d.id}
                    className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-xs"
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-slate-900">Designation #{d.id}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            isConfirmed
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                              : 'bg-amber-100 text-amber-800 border border-amber-200'
                          }`}
                        >
                          {st}
                        </span>
                      </div>
                      <p className="text-slate-700">
                        Employee: <strong>{d.subject_employee_name || resolveUserName(d.subject_employee_id)}</strong>
                        {' → '}
                        Designee: <strong>{d.designee_name || resolveUserName(d.designee_id)}</strong>
                      </p>
                      {(d.created_at || d.confirmed_at) && isValidTimesheetTimezone(companyTimezone) && (
                        <p className="text-[11px] text-slate-500">
                          {d.created_at && `Created: ${formatGovernanceTimestamp(d.created_at, companyTimezone)}`}
                          {d.created_at && d.confirmed_at && ' • '}
                          {d.confirmed_at && `Confirmed: ${formatGovernanceTimestamp(d.confirmed_at, companyTimezone)}`}
                        </p>
                      )}
                    </div>

                    {isCEO && !isConfirmed && (
                      <button
                        type="button"
                        onClick={() => handleConfirmDesignationRow(d.id)}
                        disabled={confirmingRowId === d.id}
                        className="self-start sm:self-center rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50 transition"
                      >
                        {confirmingRowId === d.id ? 'Confirming...' : 'Confirm'}
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>

      {/* Missing Reporting Manager Flags */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[#111827]">Missing Reporting Manager Flags</h2>
              <p className="text-xs text-slate-500">
                Missing manager does not block correction submission, but blocks correction decisioning until resolved.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={loadFlags}
            disabled={isLoadingFlags}
            className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoadingFlags ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {flagsError && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
            {flagsError}
          </div>
        )}

        {resolveFeedback && (
          <div
            className={`rounded-xl border p-3 text-xs font-semibold ${
              resolveFeedback.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-red-200 bg-red-50 text-red-700'
            }`}
          >
            {resolveFeedback.message}
          </div>
        )}

        {!isLoadingFlags && flags.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 p-8 text-center">
            <ShieldCheck className="mx-auto h-8 w-8 text-emerald-500 mb-2" />
            <p className="text-sm font-bold text-slate-800">No Missing Manager Flags</p>
            <p className="text-xs text-slate-500 mt-1">All active employees have valid reporting managers assigned.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {flags.map((flag) => {
              const isResolved = Boolean(flag.resolved_at)
              return (
                <div
                  key={flag.id}
                  className={`rounded-xl border p-4 text-xs ${
                    isResolved ? 'border-slate-200 bg-slate-50/60 opacity-80' : 'border-amber-200 bg-amber-50/40'
                  }`}
                >
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900">Flag #{flag.id}</span>
                      <span className="font-semibold text-slate-700">
                        {flag.employee_name || resolveUserName(flag.employee_id)}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          isResolved ? 'bg-slate-200 text-slate-700' : 'bg-amber-100 text-amber-800 border border-amber-300'
                        }`}
                      >
                        {isResolved ? 'RESOLVED' : 'OPEN'}
                      </span>
                    </div>
                    {flag.detected_at && isValidTimesheetTimezone(companyTimezone) && (
                      <span className="text-[11px] text-slate-500">
                        Detected: {formatGovernanceTimestamp(flag.detected_at, companyTimezone)}
                      </span>
                    )}
                  </div>

                  {flag.resolution_note && (
                    <p className="mt-2 text-slate-600">Resolution Note: {flag.resolution_note}</p>
                  )}

                  {!isResolved && isCEO && (
                    <div className="mt-3 pt-3 border-t border-amber-200/70 grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <select
                        aria-label={`New reporting manager for flag ${flag.id}`}
                        value={managerByFlag[flag.id] || ''}
                        onChange={(e) =>
                          setManagerByFlag((prev) => ({ ...prev, [flag.id]: e.target.value }))
                        }
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
                      >
                        <option value="">Select New Manager</option>
                        {getManagerCandidatesForFlag(flag).map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name || u.username || `Employee #${u.id}`} ({u.role || 'TL'})
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        aria-label={`Resolution note for flag ${flag.id}`}
                        placeholder="Resolution note (required)..."
                        value={noteByFlag[flag.id] || ''}
                        onChange={(e) =>
                          setNoteByFlag((prev) => ({ ...prev, [flag.id]: e.target.value }))
                        }
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleResolveFlag(flag.id)}
                        disabled={resolvingFlagId === flag.id}
                        className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50 transition"
                      >
                        {resolvingFlagId === flag.id ? 'Resolving...' : 'Assign & Resolve'}
                      </button>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
