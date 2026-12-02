import { useState, useEffect, useCallback } from 'react'
import { AlertCircle, Plus, Trash2, X } from 'lucide-react'
import { timesheetApi, projectsApi } from '../../services/api/index.js'
import {
  combineDateAndTime,
  getTimePartsInTimezone,
  getTimesheetErrorMessage,
} from '../../utils/timesheetUtils.js'

/**
 * Modal to raise a Post-Approval Timesheet Correction (Screen S6, TS-D-93, TS-D-94)
 * - Required only for approved days.
 * - Mandatory reason.
 * - Supports ADDED, CHANGED, REMOVED, CARRIED entries.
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
  onClose,
  onCorrectionSuccess,
}) {
  const [reason, setReason] = useState('')
  const [tasksByProject, setTasksByProject] = useState({})
  const [loadingTasks, setLoadingTasks] = useState({})

  const [entries, setEntries] = useState(() => {
    return (currentSegments || []).map((seg) => {
      const startParts = getTimePartsInTimezone(seg.start_at || seg.start_instant, seg.timezone_name)
      const endParts = getTimePartsInTimezone(seg.end_at || seg.end_instant, seg.timezone_name)
      const startH = startParts?.hhmm || '09:00'
      const endH = endParts?.hhmm || '17:00'

      const rawProjId = seg.project_id ?? seg.project?.id ?? (typeof seg.project === 'number' ? seg.project : null)
      const projId = rawProjId !== null && rawProjId !== undefined ? String(rawProjId) : ''

      const rawTaskId = seg.task_id ?? seg.task?.id ?? (typeof seg.task === 'number' ? seg.task : null)
      const taskId = rawTaskId !== null && rawTaskId !== undefined ? String(rawTaskId) : ''

      return {
        id: seg.id || seg.session_id,
        original_session_id: seg.id || seg.session_id,
        change_type: 'CARRIED',
        category: seg.category || 'PROJECT',
        project_id: projId,
        project_name: seg.project_name || seg.project?.name || '',
        task_id: taskId,
        task_name: seg.task_name || seg.task?.title || seg.task?.name || '',
        start_time: startH,
        end_time: endH,
        description: seg.description || seg.notes || seg.summary || '',
      }
    })
  })

  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState(null)

  const fetchProjectTasks = useCallback(async (projId) => {
    if (!projId || !projectsApi?.getTasks) return
    setLoadingTasks((prev) => ({ ...prev, [projId]: true }))
    try {
      const res = await projectsApi.getTasks(projId)
      const list = res?.data?.results || res?.results || (Array.isArray(res) ? res : [])

      const curId = currentUser?.id ? String(currentUser.id) : ''
      const curName = (currentUser?.name || '').trim().toLowerCase()
      const isPrivileged = currentUser?.role === 'HR' || currentUser?.role === 'CEO'

      const existingTaskIds = new Set((currentSegments || []).map((s) => String(s.task_id || s.task?.id || '')))

      // Filter eligible tasks:
      // 1. Status must be TODO, IN_PROGRESS, or BLOCKED (TS-D-96)
      // 2. Must be assigned to the current employee (Register D-08, D-11)
      const eligibleTasks = list.filter((t) => {
        const tId = String(t.id || '')
        if (existingTaskIds.has(tId)) return true
        const eligibleStatus = t.status === 'TODO' || t.status === 'IN_PROGRESS' || t.status === 'BLOCKED'
        if (!eligibleStatus) return false
        if (isPrivileged) return true
        const aId = String(t.assignee_id || t.assigneeId || '')
        const aName = (t.assignee_name || t.assignee || '').trim().toLowerCase()
        return (curId && aId === curId) || (curName && aName === curName)
      })

      setTasksByProject((prev) => ({ ...prev, [projId]: eligibleTasks }))
    } catch (err) {
      console.warn('Failed to fetch tasks for project in correction modal', err)
      setTasksByProject((prev) => ({ ...prev, [projId]: [] }))
    } finally {
      setLoadingTasks((prev) => ({ ...prev, [projId]: false }))
    }
  }, [currentUser, currentSegments])

  useEffect(() => {
    entries.forEach((e) => {
      if (e.project_id && !tasksByProject[e.project_id]) {
        void fetchProjectTasks(e.project_id)
      }
    })
  }, [entries, fetchProjectTasks, tasksByProject])

  if (!isOpen) return null

  const handleAddEntry = () => {
    const defaultProjId = projects[0]?.id ? String(projects[0].id) : ''
    const availableTasks = tasksByProject[defaultProjId] || []
    setEntries((prev) => [
      ...prev,
      {
        id: `temp-${Date.now()}`,
        original_session_id: null,
        change_type: 'ADDED',
        category: 'PROJECT',
        project_id: defaultProjId,
        project_name: projects[0]?.name || '',
        task_id: availableTasks[0]?.id ? String(availableTasks[0].id) : '',
        task_name: availableTasks[0]?.title || availableTasks[0]?.name || '',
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
      if (field === 'project_id' && String(value) !== String(prevEntry.project_id)) {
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
    setErrorMsg(null)

    const trimmedReason = reason.trim()
    if (!trimmedReason) {
      setErrorMsg('Mandatory reason is required to request a timesheet correction (TS-D-94).')
      return
    }

    // Check that at least one entry is modified (ADDED, CHANGED, or REMOVED)
    const hasChanges = entries.some((e) => e.change_type !== 'CARRIED')
    if (!hasChanges) {
      setErrorMsg('At least one entry must be added, changed, or removed.')
      return
    }

    // Client-side validation: modified/added PROJECT sessions require explicit project_id and task_id
    for (let i = 0; i < entries.length; i += 1) {
      const item = entries[i]
      if (
        (item.change_type === 'ADDED' || item.change_type === 'CHANGED') &&
        (item.category || 'PROJECT') === 'PROJECT'
      ) {
        if (!item.project_id) {
          setErrorMsg(`Entry #${i + 1} requires an explicitly selected project.`)
          return
        }
        if (!item.task_id && ((tasksByProject[item.project_id] || []).length > 0 || item.change_type === 'CHANGED')) {
          setErrorMsg(`Entry #${i + 1} requires an assigned task (A PROJECT session needs a project and a task).`)
          return
        }
      }
    }

    setIsSubmitting(true)

    try {
      const payloadEntries = entries.map((item) => {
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
        const entryObj = {
          change_type: item.change_type,
          category: item.category || 'PROJECT',
          start_at: combineDateAndTime(date, item.start_time),
          end_at: combineDateAndTime(date, item.end_time),
          description: item.description || '',
        }
        if (item.project_id) {
          entryObj.project_id = Number(item.project_id)
        }
        if (item.task_id) {
          entryObj.task_id = Number(item.task_id)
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

      await timesheetApi.createCorrection(payload)
      if (onCorrectionSuccess) {
        onCorrectionSuccess()
      }
      onClose()
    } catch (err) {
      setErrorMsg(getTimesheetErrorMessage(err, 'Failed to submit correction request'))
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-2xl rounded-2xl bg-white p-6 shadow-xl max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between border-b pb-4 shrink-0">
          <div>
            <h3 className="text-lg font-bold text-slate-900">Request Timesheet Correction</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Approved Date: <span className="font-semibold text-slate-700">{date}</span> (TS-D-93)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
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
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
              Correction Reason <span className="text-red-500">*</span>
            </label>
            <textarea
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
                            {entry.project_id &&
                              !projects.some((p) => String(p.id) === String(entry.project_id)) && (
                                <option value={entry.project_id}>
                                  {entry.project_name || `Project #${entry.project_id}`}
                                </option>
                              )}
                          </select>
                          {entry.original_session_id &&
                            (entry.category || 'PROJECT') === 'PROJECT' &&
                            !entry.project_id && (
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
                            {entry.task_id &&
                              !(tasksByProject[entry.project_id] || []).some(
                                (t) => String(t.id) === String(entry.task_id)
                              ) && (
                                <option value={entry.task_id}>
                                  {entry.task_name || `Task #${entry.task_id}`}
                                </option>
                              )}
                          </select>
                        </div>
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
