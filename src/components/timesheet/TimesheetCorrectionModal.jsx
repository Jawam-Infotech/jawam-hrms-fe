import { useState, useEffect, useCallback, useRef } from 'react'
import { AlertCircle, Plus, Trash2, X } from 'lucide-react'
import { timesheetApi, projectsApi } from '../../services/api/index.js'
import {
  TIMESHEET_ERROR_MESSAGES,
  addDaysToIsoDate,
  calculateMinutesFromInstants,
  combineDateAndTime,
  doIntervalsOverlap,
  fetchEligibleTasksForProject,
  formatInstantTime,
  getDefaultTimesheetCategory,
  getTimePartsInTimezone,
  getTimesheetErrorMessage,
  isTimesheetCategoryAllowedForRole,
  isValidTimesheetTimezone,
  normalizeCategorySessionFields,
} from '../../utils/timesheetUtils.js'

/**
 * Modal to raise a Post-Approval Timesheet Correction (Screen S6, TS-D-93, TS-D-94)
 * - Required only for approved days.
 * - Mandatory reason.
 * - Supports ADDED, CHANGED, REMOVED, CARRIED entries plus documented break_entries referencing
 *   existing Attendance BreakSessions (TS-D-91, P5-A1).
 * - Enforces category PROJECT requires both project_id and task_id.
 * - Preserves original project_id, task_id, and description without falling back to projects[0].
 * - HR & CEO forbidden (TS-D-93).
 */
export default function TimesheetCorrectionModal({
  isOpen,
  date,
  currentSegments = [],
  projects = [],
  currentUser = null,
  companyTimezone = null,
  onClose,
  onCorrectionSuccess,
}) {
  const [reason, setReason] = useState('')
  const [tasksByProject, setTasksByProject] = useState({})
  const [loadingTasks, setLoadingTasks] = useState({})
  const [breakDiscrepancies, setBreakDiscrepancies] = useState([])
  const [breakChangesById, setBreakChangesById] = useState({})

  const [entries, setEntries] = useState(() => {
    return (currentSegments || []).map((seg) => {
      const segZone = seg.timezone_name || companyTimezone
      const startParts = getTimePartsInTimezone(seg.start_at || seg.start_instant, segZone)
      const endParts = getTimePartsInTimezone(seg.end_at || seg.end_instant, segZone)
      const startH = startParts?.hhmm || '09:00'
      const endH = endParts?.hhmm || '17:00'

      const rawProjId = seg.project_id ?? seg.project?.id ?? (typeof seg.project === 'number' ? seg.project : null)
      const segCat = String(seg.category || 'PROJECT').trim().toUpperCase()
      const projId = segCat === 'PROJECT' && rawProjId !== null && rawProjId !== undefined ? String(rawProjId) : ''

      const rawTaskId = seg.task_id ?? seg.task?.id ?? (typeof seg.task === 'number' ? seg.task : null)
      const taskId = segCat === 'PROJECT' && rawTaskId !== null && rawTaskId !== undefined ? String(rawTaskId) : ''

      return {
        id: seg.id || seg.session_id,
        original_session_id: seg.id || seg.session_id,
        change_type: 'CARRIED',
        category: segCat,
        initial_category: segCat,
        initial_project_id: projId,
        initial_task_id: taskId,
        project_id: projId,
        project_name: segCat === 'PROJECT' ? (seg.project_name || seg.project?.name || '') : '',
        task_id: taskId,
        task_name: segCat === 'PROJECT' ? (seg.task_name || seg.task?.title || seg.task?.name || '') : '',
        start_time: startH,
        end_time: endH,
        description: seg.description || seg.notes || seg.summary || '',
      }
    })
  })

  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState(null)
  const isMountedRef = useRef(true)
  const isSubmittingRef = useRef(false)

  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
    }
  }, [])

  useEffect(() => {
    if (!isOpen) return undefined
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !isSubmittingRef.current) {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  const fetchProjectTasks = useCallback(async (projId) => {
    if (!projId || !projectsApi?.getTasks) return
    setLoadingTasks((prev) => ({ ...prev, [projId]: true }))
    try {
      const eligibleTasks = await fetchEligibleTasksForProject(projectsApi, projId, currentUser)
      if (!isMountedRef.current) return
      setTasksByProject((prev) => ({ ...prev, [projId]: eligibleTasks }))
    } catch (err) {
      if (!isMountedRef.current) return
      console.warn('Failed to fetch tasks for project in correction modal', err)
      setTasksByProject((prev) => ({ ...prev, [projId]: [] }))
    } finally {
      if (isMountedRef.current) {
        setLoadingTasks((prev) => ({ ...prev, [projId]: false }))
      }
    }
  }, [currentUser])

  useEffect(() => {
    entries.forEach((e) => {
      if (e.project_id && !tasksByProject[e.project_id]) {
        void fetchProjectTasks(e.project_id)
      }
    })
  }, [entries, fetchProjectTasks, tasksByProject])

  useEffect(() => {
    if (!isOpen || !date || typeof timesheetApi?.getDiscrepancies !== 'function') {
      return undefined
    }
    let isMounted = true
    timesheetApi
      .getDiscrepancies({ local_date: date })
      .then((res) => {
        if (!isMounted) return
        const raw = Array.isArray(res) ? res : (res?.results || [])
        const grouped = new Map()
        for (const flag of raw) {
          if (!flag || flag.resolved_at || flag.source_break_session_id == null) continue
          if (flag.affected_field !== 'break_start' && flag.affected_field !== 'break_end') continue
          if (
            flag.employee_id != null &&
            currentUser?.id != null &&
            String(flag.employee_id) !== String(currentUser.id)
          ) {
            continue
          }
          const bsId = String(flag.source_break_session_id)
          if (!grouped.has(bsId)) {
            grouped.set(bsId, {
              source_break_session_id: Number(flag.source_break_session_id),
              flags: [flag],
            })
          } else {
            grouped.get(bsId).flags.push(flag)
          }
        }
        setBreakDiscrepancies(Array.from(grouped.values()))
      })
      .catch(() => {
        if (isMounted) setBreakDiscrepancies([])
      })

    return () => {
      isMounted = false
    }
  }, [isOpen, date, currentUser?.id])

  if (!isOpen) return null

  const handleAddEntry = () => {
    const defaultCategory = getDefaultTimesheetCategory(currentUser?.role)
    const isProjectCat = defaultCategory === 'PROJECT'
    const defaultProjId = isProjectCat && projects[0]?.id ? String(projects[0].id) : ''
    const availableTasks = isProjectCat ? (tasksByProject[defaultProjId] || []) : []
    setEntries((prev) => [
      ...prev,
      {
        id: `temp-${Date.now()}`,
        original_session_id: null,
        change_type: 'ADDED',
        category: defaultCategory,
        initial_category: null,
        initial_project_id: '',
        initial_task_id: '',
        project_id: defaultProjId,
        project_name: isProjectCat ? (projects[0]?.name || '') : '',
        task_id: isProjectCat && availableTasks[0]?.id ? String(availableTasks[0].id) : '',
        task_name: isProjectCat ? (availableTasks[0]?.title || availableTasks[0]?.name || '') : '',
        start_time: '14:00',
        end_time: '15:00',
        description: '',
      },
    ])
  }

  const handleUpdateEntry = (index, field, value) => {
    setEntries((prev) => {
      const copy = [...prev]
      const prevEntry = copy[index]
      const cur = { ...prevEntry, [field]: value }
      if (field === 'category') {
        const nextCat = String(value || 'PROJECT').trim().toUpperCase()
        cur.category = nextCat
        if (nextCat !== 'PROJECT') {
          cur.project_id = ''
          cur.project_name = ''
          cur.task_id = ''
          cur.task_name = ''
        }
      } else if (field === 'project_id' && String(value) !== String(prevEntry.project_id)) {
        const pObj = projects.find((p) => String(p.id) === String(value))
        cur.project_name = pObj?.name || pObj?.title || ''
        const availableTasks = tasksByProject[value] || []
        cur.task_id = availableTasks[0]?.id ? String(availableTasks[0].id) : ''
        cur.task_name = availableTasks[0]?.title || availableTasks[0]?.name || ''
      } else if (field === 'task_id') {
        const tList = tasksByProject[cur.project_id] || []
        const tObj = tList.find((t) => String(t.id) === String(value))
        cur.task_name = tObj?.title || tObj?.name || ''
      }
      if (cur.change_type === 'CARRIED') {
        cur.change_type = 'CHANGED'
      }
      copy[index] = cur
      return copy
    })
  }

  const handleRemoveEntry = (index) => {
    setEntries((prev) => {
      const item = prev[index]
      if (item.change_type === 'ADDED') {
        // Discard newly added entry entirely
        return prev.filter((_, i) => i !== index)
      }
      // If it has original_session_id, mark as REMOVED
      const copy = [...prev]
      copy[index] = { ...item, change_type: 'REMOVED' }
      return copy
    })
  }

  const handleRestoreEntry = (index) => {
    setEntries((prev) => {
      const copy = [...prev]
      copy[index] = { ...copy[index], change_type: 'CARRIED' }
      return copy
    })
  }

  const handleSubmitCorrection = async (e) => {
    e.preventDefault()
    if (isSubmittingRef.current) return
    setErrorMsg(null)

    const trimmedReason = reason.trim()
    if (!trimmedReason) {
      setErrorMsg('Mandatory reason is required to request a timesheet correction (TS-D-94).')
      return
    }

    const selectedBreakEntries = Object.entries(breakChangesById)
      .filter(([, changeType]) => Boolean(changeType))
      .map(([bsId, changeType]) => ({
        change_type: changeType,
        source_break_session_id: Number(bsId),
      }))

    // Check that at least one work entry or break reference entry is included
    const hasChanges = entries.some((entry) => entry.change_type !== 'CARRIED') || selectedBreakEntries.length > 0
    if (!hasChanges) {
      setErrorMsg('At least one entry must be added, changed, removed, or a break discrepancy referenced.')
      return
    }

    const resolvedIntervals = []
    const validatedEntryTimestamps = new Map()
    let totalCorrectionMinutes = 0

    // Validate modified/added entries in effective company timezone, including 00:00 midnight closure, overlaps & 24h cap
    for (let i = 0; i < entries.length; i += 1) {
      const item = entries[i]
      if (item.change_type === 'REMOVED') continue

      if (item.change_type === 'CARRIED') {
        const origSeg = (currentSegments || []).find(
          (s) => String(s.id || s.session_id) === String(item.original_session_id)
        )
        const sIso = origSeg?.start_at || origSeg?.start_instant || combineDateAndTime(date, item.start_time, companyTimezone)
        const eIso = origSeg?.end_at || origSeg?.end_instant || combineDateAndTime(date, item.end_time, companyTimezone)
        if (sIso && eIso) {
          resolvedIntervals.push({ startAt: sIso, endAt: eIso })
          totalCorrectionMinutes += calculateMinutesFromInstants(sIso, eIso)
        }
        continue
      }

      // ADDED or CHANGED
      const itemCategory = String(item.category || 'PROJECT').trim().toUpperCase()
      if (currentUser?.role && !isTimesheetCategoryAllowedForRole(currentUser.role, itemCategory)) {
        setErrorMsg(`Entry #${i + 1}: category ${itemCategory} is not permitted for your role.`)
        return
      }

      if (itemCategory === 'PROJECT') {
        if (!item.project_id) {
          setErrorMsg(`Entry #${i + 1} requires an explicitly selected project.`)
          return
        }
        const isPreservedHistoricalProject = Boolean(
          item.original_session_id != null &&
            item.initial_project_id &&
            String(item.project_id) === String(item.initial_project_id)
        )
        const isEligibleProject =
          isPreservedHistoricalProject || projects.some((p) => String(p.id) === String(item.project_id))
        if (!isEligibleProject) {
          setErrorMsg(`Entry #${i + 1}: active project membership is required for the selected project.`)
          return
        }
        if (!item.task_id) {
          setErrorMsg(`Entry #${i + 1} requires an assigned task (A PROJECT session needs a project and a task).`)
          return
        }
        const isPreservedHistoricalTask = Boolean(
          isPreservedHistoricalProject &&
            item.initial_task_id &&
            String(item.task_id) === String(item.initial_task_id)
        )
        const eligibleTasks = tasksByProject[item.project_id] || []
        const isEligibleTask =
          isPreservedHistoricalTask || eligibleTasks.some((t) => String(t.id) === String(item.task_id))
        if (!isEligibleTask) {
          setErrorMsg(`Entry #${i + 1}: selected task is not eligible or not assigned to you.`)
          return
        }
      }

      if (!item.start_time || !item.end_time) {
        setErrorMsg(`Entry #${i + 1} requires both start and end times.`)
        return
      }
      if (item.start_time === item.end_time) {
        setErrorMsg(`Entry #${i + 1}: start and end times cannot be equal.`)
        return
      }
      if (item.end_time < item.start_time && item.end_time !== '00:00') {
        setErrorMsg(`Entry #${i + 1} must fall within ${date} (end time 00:00 allowed only for midnight closure).`)
        return
      }

      const endDate = item.end_time === '00:00' ? addDaysToIsoDate(date, 1) : date
      if (!isValidTimesheetTimezone(companyTimezone)) {
        setErrorMsg('Company timezone configuration is unavailable or invalid. Please refresh settings.')
        return
      }
      const startAt = combineDateAndTime(date, item.start_time, companyTimezone)
      const endAt = combineDateAndTime(endDate, item.end_time, companyTimezone)
      if (!startAt || !endAt || calculateMinutesFromInstants(startAt, endAt) <= 0) {
        setErrorMsg(`Entry #${i + 1} has invalid start/end timestamps for timezone ${companyTimezone}.`)
        return
      }

      validatedEntryTimestamps.set(i, { startAt, endAt })
      resolvedIntervals.push({ startAt, endAt, startDate: date, endDate })
      totalCorrectionMinutes += calculateMinutesFromInstants(startAt, endAt)
    }

    for (let a = 0; a < resolvedIntervals.length; a += 1) {
      for (let b = a + 1; b < resolvedIntervals.length; b += 1) {
        if (
          doIntervalsOverlap(
            resolvedIntervals[a].startAt,
            resolvedIntervals[a].endAt,
            resolvedIntervals[b].startAt,
            resolvedIntervals[b].endAt
          )
        ) {
          setErrorMsg(TIMESHEET_ERROR_MESSAGES.overlap)
          return
        }
      }
    }

    if (totalCorrectionMinutes > 1440) {
      setErrorMsg(TIMESHEET_ERROR_MESSAGES.daily_cap)
      return
    }

    for (let i = 0; i < entries.length; i += 1) {
      const item = entries[i]
      if (item.change_type !== 'ADDED' && item.change_type !== 'CHANGED') continue
      const validated = validatedEntryTimestamps.get(i)
      if (!validated?.startAt || !validated?.endAt) {
        setErrorMsg(`Entry #${i + 1} has invalid start/end timestamps for timezone ${companyTimezone}.`)
        return
      }
    }

    isSubmittingRef.current = true
    setIsSubmitting(true)

    try {
      const payloadEntries = entries.map((item, i) => {
        if (item.change_type === 'REMOVED') {
          return {
            change_type: 'REMOVED',
            original_session_id: item.original_session_id,
          }
        }
        if (item.change_type === 'CARRIED') {
          return {
            change_type: 'CARRIED',
            original_session_id: item.original_session_id,
          }
        }
        // ADDED or CHANGED
        const validated = validatedEntryTimestamps.get(i)
        if (!validated?.startAt || !validated?.endAt) {
          throw new Error(`Entry #${i + 1} is missing validated timestamps.`)
        }
        const normalizedFields = normalizeCategorySessionFields(item.category, item.project_id, item.task_id)
        const entryObj = {
          change_type: item.change_type,
          category: normalizedFields.category,
          project_id: normalizedFields.project_id,
          task_id: normalizedFields.task_id,
          start_at: validated.startAt,
          end_at: validated.endAt,
          description: item.description || '',
        }
        if (item.change_type === 'CHANGED' && item.original_session_id) {
          entryObj.original_session_id = item.original_session_id
        }
        return entryObj
      })

      const payload = {
        date,
        reason: trimmedReason,
        entries: payloadEntries,
      }
      if (selectedBreakEntries.length > 0) {
        payload.break_entries = selectedBreakEntries
      }

      await timesheetApi.createCorrection(payload)
      if (onCorrectionSuccess) {
        onCorrectionSuccess()
      }
      onClose()
    } catch (err) {
      if (!isMountedRef.current) return
      setErrorMsg(getTimesheetErrorMessage(err, 'Failed to submit correction request'))
    } finally {
      isSubmittingRef.current = false
      if (isMountedRef.current) {
        setIsSubmitting(false)
      }
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="correction-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
    >
      <div className="w-full max-w-2xl rounded-2xl bg-white p-6 shadow-xl max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between border-b pb-4 shrink-0">
          <div>
            <h3 id="correction-modal-title" className="text-lg font-bold text-slate-900">
              Request Timesheet Correction
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Approved Date: <span className="font-semibold text-slate-700">{date}</span> (TS-D-93)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close correction modal"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Form Content */}
        <div className="flex-1 overflow-y-auto py-4 space-y-4">
          {errorMsg && (
            <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div>
            <label htmlFor="correction-reason" className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
              Correction Reason <span className="text-red-500">*</span>
            </label>
            <textarea
              id="correction-reason"
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain why this approved timesheet needs correction (e.g., missed client sync call before break)..."
              className="w-full rounded-xl border border-slate-300 p-3 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                Work Session Entries
              </label>
              <button
                type="button"
                onClick={handleAddEntry}
                className="flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-bold text-blue-700 hover:bg-blue-100 transition"
              >
                <Plus className="h-3.5 w-3.5" /> Add Session
              </button>
            </div>

            <div className="space-y-3">
              {entries.map((entry, idx) => {
                const isRemoved = entry.change_type === 'REMOVED'

                return (
                  <div
                    key={entry.id || idx}
                    className={`rounded-xl border p-3 text-xs transition ${
                      isRemoved
                        ? 'border-red-200 bg-red-50/50 opacity-60'
                        : entry.change_type === 'ADDED'
                        ? 'border-emerald-200 bg-emerald-50/40'
                        : entry.change_type === 'CHANGED'
                        ? 'border-amber-200 bg-amber-50/40'
                        : 'border-slate-200 bg-slate-50/40'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-700">#{idx + 1}</span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            entry.change_type === 'ADDED'
                              ? 'bg-emerald-100 text-emerald-800'
                              : entry.change_type === 'CHANGED'
                              ? 'bg-amber-100 text-amber-800'
                              : entry.change_type === 'REMOVED'
                              ? 'bg-red-100 text-red-800 line-through'
                              : 'bg-slate-200 text-slate-700'
                          }`}
                        >
                          {entry.change_type}
                        </span>
                      </div>

                      {isRemoved ? (
                        <button
                          type="button"
                          onClick={() => handleRestoreEntry(idx)}
                          className="text-xs font-bold text-blue-600 hover:underline"
                        >
                          Restore
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleRemoveEntry(idx)}
                          className="rounded p-1 text-slate-400 hover:bg-red-100 hover:text-red-600 transition"
                          title="Remove from correction"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    {!isRemoved && (
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                        {(entry.category || 'PROJECT') !== 'PROJECT' ? (
                          <div className="sm:col-span-2">
                            <span className="block text-[11px] font-semibold text-slate-600 mb-0.5">Category</span>
                            <div className="rounded-lg border border-slate-200 bg-slate-100 p-1.5 text-xs font-semibold text-slate-700">
                              {entry.category === 'HR_VIRTUAL'
                                ? 'Human Resources (General Task — No Project)'
                                : 'Executive Governance (No Project)'}
                            </div>
                          </div>
                        ) : (
                          <>
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">Project *</label>
                              <select
                                value={entry.project_id}
                                onChange={(e) => handleUpdateEntry(idx, 'project_id', e.target.value)}
                                className="w-full rounded-lg border border-slate-300 bg-white p-1.5 text-xs focus:border-blue-500 focus:outline-none"
                              >
                                <option value="">Select Project</option>
                                {projects.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.name || p.title}
                                  </option>
                                ))}
                                {entry.original_session_id &&
                                  entry.initial_project_id &&
                                  String(entry.project_id) === String(entry.initial_project_id) &&
                                  !projects.some((p) => String(p.id) === String(entry.project_id)) && (
                                    <option value={entry.project_id}>
                                      {entry.project_name || `Project #${entry.project_id}`}
                                    </option>
                                  )}
                              </select>
                              {entry.original_session_id && !entry.project_id && (
                                <p className="mt-0.5 text-[10px] text-amber-700">
                                  Original project unavailable — please select explicitly.
                                </p>
                              )}
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">Task *</label>
                              <select
                                value={entry.task_id}
                                onChange={(e) => handleUpdateEntry(idx, 'task_id', e.target.value)}
                                disabled={!entry.project_id || loadingTasks[entry.project_id]}
                                className="w-full rounded-lg border border-slate-300 bg-white p-1.5 text-xs focus:border-blue-500 focus:outline-none disabled:bg-slate-50 disabled:text-slate-400"
                              >
                                <option value="">
                                  {loadingTasks[entry.project_id]
                                    ? 'Loading tasks...'
                                    : !entry.project_id
                                    ? 'Select project first'
                                    : 'Select Task'}
                                </option>
                                {(tasksByProject[entry.project_id] || []).map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {t.title || t.name}
                                  </option>
                                ))}
                                {entry.original_session_id &&
                                  entry.initial_project_id &&
                                  String(entry.project_id) === String(entry.initial_project_id) &&
                                  entry.task_id &&
                                  String(entry.task_id) === String(entry.initial_task_id) &&
                                  !(tasksByProject[entry.project_id] || []).some(
                                    (t) => String(t.id) === String(entry.task_id)
                                  ) && (
                                    <option value={entry.task_id}>
                                      {entry.task_name || `Task #${entry.task_id}`}
                                    </option>
                                  )}
                              </select>
                            </div>
                          </>
                        )}
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">Start Time</label>
                          <input
                            type="time"
                            value={entry.start_time}
                            onChange={(e) => handleUpdateEntry(idx, 'start_time', e.target.value)}
                            className="w-full rounded-lg border border-slate-300 bg-white p-1.5 text-xs focus:border-blue-500 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">End Time</label>
                          <input
                            type="time"
                            value={entry.end_time}
                            onChange={(e) => handleUpdateEntry(idx, 'end_time', e.target.value)}
                            className="w-full rounded-lg border border-slate-300 bg-white p-1.5 text-xs focus:border-blue-500 focus:outline-none"
                          />
                        </div>
                        <div className="sm:col-span-2 lg:col-span-4">
                          <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">Description</label>
                          <input
                            type="text"
                            value={entry.description}
                            onChange={(e) => handleUpdateEntry(idx, 'description', e.target.value)}
                            placeholder="What was completed in this session..."
                            className="w-full rounded-lg border border-slate-300 bg-white p-1.5 text-xs focus:border-blue-500 focus:outline-none"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>

          {breakDiscrepancies.length > 0 && (
            <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/40 p-3.5">
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-amber-950">
                  Break Discrepancy References (Attendance BreakSession SSOT)
                </h4>
                <p className="text-[11px] text-amber-800 mt-0.5">
                  Reference an existing Attendance BreakSession to address break discrepancy flags (TS-D-91, P5-A1). Does not edit or duplicate BreakSession records.
                </p>
              </div>
              <div className="space-y-2">
                {breakDiscrepancies.map((item) => {
                  const fieldsSummary = item.flags
                    .map((f) => `${f.affected_field}: ${formatInstantTime(f.corrected_instant, companyTimezone) || formatInstantTime(f.original_instant, companyTimezone) || '—'}`)
                    .join(' • ')
                  return (
                    <div
                      key={item.source_break_session_id}
                      className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between rounded-lg border border-amber-200 bg-white px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="font-bold text-slate-900">
                          BreakSession #{item.source_break_session_id}
                        </span>
                        <p className="text-[11px] text-slate-600">{fieldsSummary}</p>
                      </div>
                      <select
                        aria-label={`Break reference action for BreakSession ${item.source_break_session_id}`}
                        value={breakChangesById[item.source_break_session_id] || ''}
                        onChange={(e) =>
                          setBreakChangesById((prev) => ({
                            ...prev,
                            [item.source_break_session_id]: e.target.value,
                          }))
                        }
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-blue-500 focus:outline-none"
                      >
                        <option value="">Do not attach break reference</option>
                        <option value="CHANGED">CHANGED (Update break time match)</option>
                        <option value="ADDED">ADDED (Record added break match)</option>
                        <option value="REMOVED">REMOVED (Record deleted break absence)</option>
                      </select>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 border-t pt-4 shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSubmitCorrection}
            disabled={isSubmitting}
            className="rounded-xl bg-blue-600 px-5 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:bg-blue-400 transition"
          >
            {isSubmitting ? 'Submitting...' : 'Submit Correction Request'}
          </button>
        </div>
      </div>
    </div>
  )
}
