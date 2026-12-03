import { useCallback, useEffect, useState } from 'react'
import StatusBadge from '../../../ui/StatusBadge.jsx'
import { hrOpsApi } from '../../../../services/api/index.js'
import { getEmployees } from '../../../../services/api/employee.api.js'
import { formatInstantTime, getTimesheetErrorMessage } from '../../../../utils/timesheetUtils.js'
import {
  ACTIVE_DIRECTIVE_STATUSES,
  TERMINAL_DIRECTIVE_STATUSES,
  getHistoryDirectiveProgress,
  getOrderedWorkUpdateHistory,
} from '../../../../utils/hrOpsUtils.js'

function formatEmployeeDisplayName(user) {
  if (!user || typeof user !== 'object') return ''
  const first = String(user.first_name || '').trim()
  const last = String(user.last_name || '').trim()
  const fullName = [first, last].filter(Boolean).join(' ').trim()
  if (fullName) return fullName
  const username = String(user.username || '').trim()
  return username || ''
}

async function fetchAllHREmployees() {
  const collected = []
  const seenIds = new Set()
  let page = 1
  const MAX_PAGES = 50

  while (page <= MAX_PAGES) {
    const res = await getEmployees({ page, role: 'HR' })
    const batch = Array.isArray(res)
      ? res
      : Array.isArray(res?.results)
      ? res.results
      : Array.isArray(res?.data)
      ? res.data
      : []

    if (batch.length === 0) break

    let addedOnPage = 0
    for (const user of batch) {
      if (!user || typeof user !== 'object') continue
      if (user.id != null) {
        const key = String(user.id)
        if (seenIds.has(key)) continue
        seenIds.add(key)
      }
      collected.push(user)
      addedOnPage += 1
    }

    if (Array.isArray(res) || !res?.next || addedOnPage === 0) break
    page += 1
  }

  return collected
}

/**
 * CEOHRWorkUpdatesCard (C-01 & H-06)
 * Integrates live backend HR Ops APIs for CEO oversight:
 * - Directives (GET/POST /hr-ops/directives/ + deadline, reassign, evidence-required, cancel, archive)
 * - Work Updates Feed (GET /hr-ops/work-updates/)
 * - Blockers & Resolution (GET /hr-ops/blockers/?status=OPEN & POST /hr-ops/blockers/{id}/resolve/)
 * - CEO Workload (GET /hr-ops/ceo/workload/)
 * - Evidence Viewing & Download (GET /hr-ops/completions/{id}/evidence/, /hr-ops/evidence/{id}/download/)
 */
function CEOHRWorkUpdatesCard({ hrWorkload: propWorkload = null, overdueDirectiveIds = [] }) {
  const [directives, setDirectives] = useState([])
  const [updates, setUpdates] = useState([])
  const [blockers, setBlockers] = useState([])
  const [workload, setWorkload] = useState([])
  const [allEmployees, setAllEmployees] = useState([])
  const [hrUsers, setHrUsers] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState('')

  const [activeTab, setActiveTab] = useState('UPDATES') // 'UPDATES' | 'DIRECTIVES' | 'BLOCKERS' | 'WORKLOAD'
  const [isAssignModalOpen, setIsAssignModalOpen] = useState(false)
  const [selectedUpdate, setSelectedUpdate] = useState(null)

  const [newTaskForm, setNewTaskForm] = useState({
    title: '',
    domain: 'HR',
    priority: 'HIGH',
    due_date: '',
    guidance: '',
    owner_id: '',
  })
  const [formError, setFormError] = useState('')
  const [isCreatingDirective, setIsCreatingDirective] = useState(false)

  // Directive CEO action modal (deadline, reassign, cancel)
  const [ceoDirectiveAction, setCeoDirectiveAction] = useState(null) // { directive, action }
  const [actionForm, setActionForm] = useState({ reason: '', new_due_date: '', new_owner_id: '' })
  const [isActing, setIsActing] = useState(false)

  // Evidence viewer
  const [evidenceState, setEvidenceState] = useState(null)

  const [reloadTick, setReloadTick] = useState(0)

  const loadAll = useCallback(() => {
    setIsLoading(true)
    setErrorMsg('')
    setReloadTick((t) => t + 1)
  }, [])

  useEffect(() => {
    let isMounted = true
    Promise.all([
      hrOpsApi.getDirectives(),
      hrOpsApi.getWorkUpdates(),
      hrOpsApi.getBlockers({ status: 'OPEN' }).catch(() => []),
      hrOpsApi.getCEOWorkload().catch(() => []),
      fetchAllHREmployees().catch(() => []),
    ])
      .then(([dirRes, updRes, blkRes, wlRes, usersRes]) => {
        if (!isMounted) return
        setDirectives(Array.isArray(dirRes) ? dirRes : (dirRes?.results || []))
        setUpdates(Array.isArray(updRes) ? updRes : (updRes?.results || []))
        setBlockers(Array.isArray(blkRes) ? blkRes : (blkRes?.results || []))
        setWorkload(Array.isArray(wlRes) ? wlRes : (wlRes?.results || []))
        setErrorMsg('')

        const allUsers = Array.isArray(usersRes) ? usersRes : []
        setAllEmployees(allUsers)
        const onlyHR = allUsers.filter((u) => String(u.role || '').trim().toUpperCase() === 'HR')
        setHrUsers(onlyHR.length > 0 ? onlyHR : allUsers)
      })
      .catch((err) => {
        if (!isMounted) return
        setErrorMsg(getTimesheetErrorMessage(err, 'Failed to load HR Operations data.'))
      })
      .finally(() => {
        if (isMounted) setIsLoading(false)
      })
    return () => {
      isMounted = false
    }
  }, [reloadTick])

  const effectiveWorkload = workload.length > 0 ? workload : (Array.isArray(propWorkload) ? propWorkload : [])

  const resolveEmployeeName = (id, fallbackPrefix = 'HR') => {
    if (id == null) return fallbackPrefix
    const found =
      allEmployees.find((u) => String(u.id) === String(id)) ||
      hrUsers.find((u) => String(u.id) === String(id))
    const displayName = formatEmployeeDisplayName(found)
    return displayName || `${fallbackPrefix} #${id}`
  }

  const resolveHRName = (id) => resolveEmployeeName(id, 'HR')

  const handleOpenAssignModal = () => {
    setNewTaskForm({
      title: '',
      domain: 'HR',
      priority: 'HIGH',
      due_date: '',
      guidance: '',
      owner_id: hrUsers[0]?.id ? String(hrUsers[0].id) : '',
    })
    setFormError('')
    setIsAssignModalOpen(true)
  }

  const handleAssignTaskSubmit = async (e) => {
    e.preventDefault()
    setFormError('')
    if (!newTaskForm.title.trim()) {
      setFormError('Please enter a directive title.')
      return
    }
    if (!newTaskForm.owner_id) {
      setFormError('Please select an HR owner.')
      return
    }

    setIsCreatingDirective(true)
    try {
      await hrOpsApi.createDirective({
        title: newTaskForm.title.trim(),
        domain: newTaskForm.domain,
        priority: newTaskForm.priority,
        due_date: newTaskForm.due_date || undefined,
        guidance: newTaskForm.guidance.trim(),
        owner_id: Number(newTaskForm.owner_id),
      })
      setIsAssignModalOpen(false)
      await loadAll()
    } catch (err) {
      setFormError(getTimesheetErrorMessage(err, 'Failed to create directive.'))
    } finally {
      setIsCreatingDirective(false)
    }
  }

  const handleSimpleDirectiveAction = async (directive, action, payload = undefined) => {
    setErrorMsg('')
    try {
      await hrOpsApi.actOnDirective(directive.id, action, payload)
      await loadAll()
    } catch (err) {
      setErrorMsg(getTimesheetErrorMessage(err, `Failed to execute directive ${action}.`))
    }
  }

  const handleSubmitCeoDirectiveAction = async (e) => {
    e.preventDefault()
    if (!ceoDirectiveAction) return
    const { directive, action } = ceoDirectiveAction
    setErrorMsg('')
    setIsActing(true)
    try {
      let payload
      if (action === 'deadline') {
        payload = { new_due_date: actionForm.new_due_date, reason: actionForm.reason.trim() }
      } else if (action === 'reassign') {
        payload = { new_owner_id: Number(actionForm.new_owner_id), reason: actionForm.reason.trim() }
      } else if (action === 'cancel') {
        payload = { reason: actionForm.reason.trim() }
      }
      await hrOpsApi.actOnDirective(directive.id, action, payload)
      setCeoDirectiveAction(null)
      setActionForm({ reason: '', new_due_date: '', new_owner_id: '' })
      await loadAll()
    } catch (err) {
      setErrorMsg(getTimesheetErrorMessage(err, 'Directive action failed.'))
    } finally {
      setIsActing(false)
    }
  }

  const handleResolveBlocker = async (blocker) => {
    const note = typeof window !== 'undefined' ? window.prompt('Resolution note (optional):', 'Resolved by CEO') : 'Resolved'
    if (note === null) return
    setErrorMsg('')
    try {
      await hrOpsApi.resolveBlocker(blocker.id, { note })
      await loadAll()
    } catch (err) {
      setErrorMsg(getTimesheetErrorMessage(err, 'Failed to resolve blocker.'))
    }
  }

  const handleViewEvidence = async (completionId) => {
    setEvidenceState({ completionId, items: [], loading: true, error: null })
    try {
      const res = await hrOpsApi.getCompletionEvidence(completionId)
      const list = Array.isArray(res) ? res : (res?.results || [])
      setEvidenceState({ completionId, items: list, loading: false, error: null })
    } catch (err) {
      setEvidenceState({
        completionId,
        items: [],
        loading: false,
        error: getTimesheetErrorMessage(err, 'Failed to load evidence.'),
      })
    }
  }

  const handleDownloadEvidence = async (ev) => {
    try {
      const blob = await hrOpsApi.downloadEvidence(ev.id)
      const url = window.URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = ev.original_name || ev.filename || ev.file_name || `evidence-${ev.id}`
      document.body.appendChild(a)
      a.click()
      a.remove()
      window.URL.revokeObjectURL(url)
    } catch (err) {
      setErrorMsg(getTimesheetErrorMessage(err, 'Failed to download evidence file.'))
    }
  }

  const totalDirectives = directives.length
  const completedCount = directives.filter((d) => String(d.status || '').toUpperCase() === 'COMPLETED').length
  const inProgressCount = directives.filter((d) =>
    ACTIVE_DIRECTIVE_STATUSES.includes(String(d.status || '').toUpperCase())
  ).length

  return (
    <div className="rounded-[24px] border border-[#e5e7eb] bg-white p-6 shadow-sm">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-[#f1f5f9] pb-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#eef2ff] text-[20px]">
            📋
          </div>
          <div>
            <h2 className="text-[18px] font-black text-[#111827]">
              HR Operations &amp; Work Updates
            </h2>
            <p className="text-xs text-[#6b7280]">
              Live HR directives, daily operational submissions, open blockers, and workload
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleOpenAssignModal}
          className="inline-flex items-center justify-center gap-2 rounded-full bg-[#3b82f6] px-5 py-2.5 text-xs font-black text-white transition hover:bg-[#2563eb] shadow-sm"
        >
          <span>+</span>
          <span>Assign Directive to HR</span>
        </button>
      </div>

      {errorMsg && (
        <div className="mt-4 flex items-center justify-between rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-700">
          <span>{errorMsg}</span>
          <button type="button" onClick={loadAll} className="font-bold underline">
            Retry
          </button>
        </div>
      )}

      {/* Metrics Row */}
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl bg-[#f8fafc] p-3 text-center border border-[#f1f5f9]">
          <p className="text-[11px] font-bold text-[#6b7280] uppercase tracking-wider">Total Directives</p>
          <p className="mt-1 text-[20px] font-black text-[#111827]">{totalDirectives}</p>
        </div>
        <div className="rounded-2xl bg-[#eff6ff] p-3 text-center border border-[#dbeafe]">
          <p className="text-[11px] font-bold text-[#2563eb] uppercase tracking-wider">Active</p>
          <p className="mt-1 text-[20px] font-black text-[#2563eb]">{inProgressCount}</p>
        </div>
        <div className="rounded-2xl bg-[#ecfdf5] p-3 text-center border border-[#a7f3d0]">
          <p className="text-[11px] font-bold text-[#059669] uppercase tracking-wider">Completed</p>
          <p className="mt-1 text-[20px] font-black text-[#059669]">{completedCount}</p>
        </div>
        <div
          className={`rounded-2xl p-3 text-center border ${
            blockers.length > 0 ? 'bg-[#fef2f2] border-[#fecaca] text-[#dc2626]' : 'bg-[#f8fafc] border-[#f1f5f9] text-[#6b7280]'
          }`}
        >
          <p className="text-[11px] font-bold uppercase tracking-wider">Open Blockers</p>
          <p className="mt-1 text-[20px] font-black">{blockers.length}</p>
        </div>
      </div>

      {/* Tab Controls */}
      <div className="mt-5 flex gap-2 border-b border-[#f1f5f9] pb-2 flex-wrap">
        <button
          type="button"
          onClick={() => setActiveTab('UPDATES')}
          className={`rounded-xl px-4 py-2 text-xs font-black transition ${
            activeTab === 'UPDATES' ? 'bg-[#111827] text-white shadow-sm' : 'text-[#6b7280] hover:bg-[#f1f5f9]'
          }`}
        >
          Daily Updates Feed ({updates.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('DIRECTIVES')}
          className={`rounded-xl px-4 py-2 text-xs font-black transition ${
            activeTab === 'DIRECTIVES' ? 'bg-[#111827] text-white shadow-sm' : 'text-[#6b7280] hover:bg-[#f1f5f9]'
          }`}
        >
          Assigned Directives ({directives.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('BLOCKERS')}
          className={`rounded-xl px-4 py-2 text-xs font-black transition ${
            activeTab === 'BLOCKERS' ? 'bg-[#111827] text-white shadow-sm' : 'text-[#6b7280] hover:bg-[#f1f5f9]'
          }`}
        >
          Open Blockers ({blockers.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('WORKLOAD')}
          className={`rounded-xl px-4 py-2 text-xs font-black transition ${
            activeTab === 'WORKLOAD' ? 'bg-[#111827] text-white shadow-sm' : 'text-[#6b7280] hover:bg-[#f1f5f9]'
          }`}
        >
          HR Workload ({effectiveWorkload.length})
        </button>
      </div>

      {/* Tab 1: Updates Feed */}
      {activeTab === 'UPDATES' && (
        <div className="mt-4 space-y-3 max-h-[360px] overflow-y-auto pr-1">
          {isLoading && updates.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#9ca3af]">Loading work updates...</p>
          ) : updates.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#9ca3af]">
              No work updates recorded yet.
            </p>
          ) : (
            updates.map((upd, idx) => {
              const orderedHist = getOrderedWorkUpdateHistory(upd)
              const latest = orderedHist[0] || null
              const progressList = getHistoryDirectiveProgress(latest)
              const nextActions = progressList.map((p) => p?.next_action).filter(Boolean)
              const updDate = upd.local_date
              const empLabel = upd.employee_id != null ? resolveEmployeeName(upd.employee_id, 'HR') : ''
              return (
              <div
                key={upd.id || `${updDate}-${idx}`}
                className="rounded-2xl border border-[#e5e7eb] bg-white p-4 transition hover:border-[#bfdbfe] hover:shadow-sm"
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex-1 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-xs text-[#111827]">{updDate}</span>
                      {empLabel && (
                        <span className="text-xs font-semibold text-slate-600">• {empLabel}</span>
                      )}
                      {upd.late && (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                          LATE
                        </span>
                      )}
                      {orderedHist.length > 1 && (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                          {orderedHist.length} revisions
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#4b5563] line-clamp-2">
                      <strong className="font-semibold text-[#111827]">Summary:</strong>{' '}
                      {latest?.today_summary || 'No summary entered.'}
                    </p>
                    {nextActions.length > 0 && (
                      <p className="text-[11px] text-[#4b5563] line-clamp-1">
                        <strong className="font-semibold text-[#111827]">Next Action:</strong>{' '}
                        {nextActions.join(' • ')}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedUpdate(upd)}
                    className="text-xs font-bold text-[#2563eb] hover:underline shrink-0"
                  >
                    View Details →
                  </button>
                </div>
              </div>
              )
            })
          )}
        </div>
      )}

      {/* Tab 2: Directives */}
      {activeTab === 'DIRECTIVES' && (
        <div className="mt-4 space-y-3 max-h-[420px] overflow-y-auto pr-1">
          {directives.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#9ca3af]">No directives found.</p>
          ) : (
            directives.map((dir) => {
              const st = String(dir.status || '').toUpperCase()
              const isOverdue = overdueDirectiveIds.includes(dir.id)
              const latestCompletion = dir.latest_completion_request || null
              const completionId = latestCompletion?.id
              const completionDecision = latestCompletion?.decision
              return (
                <div
                  key={dir.id}
                  className={`rounded-2xl border p-4 space-y-2 ${isOverdue ? 'border-red-300 bg-red-50/30' : 'border-[#e5e7eb] bg-white'}`}
                >
                  <div className="flex items-start justify-between gap-2 flex-wrap">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="rounded-full bg-[#f1f5f9] px-2.5 py-0.5 text-[10px] font-bold text-[#475569]">
                          {dir.domain || 'HR'}
                        </span>
                        <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-extrabold text-rose-700">
                          {dir.priority || 'MEDIUM'}
                        </span>
                        <StatusBadge status={dir.status} />
                        {latestCompletion && (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                            Completion: {completionDecision || 'PENDING'}
                          </span>
                        )}
                        {isOverdue && (
                          <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-700">
                            OVERDUE
                          </span>
                        )}
                      </div>
                      <h4 className="mt-1 text-sm font-bold text-[#111827]">{dir.title}</h4>
                      <p className="text-[11px] text-[#6b7280]">
                        Owner: {dir.owner_name || resolveHRName(dir.owner_id)}
                        {dir.due_date ? ` • Due: ${dir.due_date}` : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      {!TERMINAL_DIRECTIVE_STATUSES.includes(st) && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setCeoDirectiveAction({ directive: dir, action: 'deadline' })
                              setActionForm({ reason: '', new_due_date: dir.due_date || '', new_owner_id: '' })
                            }}
                            className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            Deadline
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setCeoDirectiveAction({ directive: dir, action: 'reassign' })
                              setActionForm({
                                reason: '',
                                new_due_date: '',
                                new_owner_id: hrUsers[0]?.id ? String(hrUsers[0].id) : '',
                              })
                            }}
                            className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            Reassign
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSimpleDirectiveAction(dir, 'evidence-required', { required: true })}
                            className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                          >
                            Require Evidence
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setCeoDirectiveAction({ directive: dir, action: 'cancel' })
                              setActionForm({ reason: '', new_due_date: '', new_owner_id: '' })
                            }}
                            className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100"
                          >
                            Cancel
                          </button>
                        </>
                      )}
                      {st === 'COMPLETED' && (
                        <button
                          type="button"
                          onClick={() => handleSimpleDirectiveAction(dir, 'archive')}
                          className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          Archive
                        </button>
                      )}
                      {completionId && (
                        <button
                          type="button"
                          onClick={() => handleViewEvidence(completionId)}
                          className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
                        >
                          Evidence
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )
            })
          )}
        </div>
      )}

      {/* Tab 3: Open Blockers */}
      {activeTab === 'BLOCKERS' && (
        <div className="mt-4 space-y-3 max-h-[360px] overflow-y-auto pr-1">
          {blockers.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#9ca3af]">No open blockers reported.</p>
          ) : (
            blockers.map((blk) => (
              <div key={blk.id} className="rounded-2xl border border-red-200 bg-red-50/40 p-4 flex items-center justify-between gap-3">
                <div className="text-xs space-y-1">
                  <p className="font-bold text-red-900">Blocker #{blk.id}</p>
                  <p className="text-red-800">{blk.summary}</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleResolveBlocker(blk)}
                  className="rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 shrink-0"
                >
                  Resolve
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {/* Tab 4: CEO HR Workload */}
      {activeTab === 'WORKLOAD' && (
        <div className="mt-4 space-y-3 max-h-[360px] overflow-y-auto pr-1">
          {effectiveWorkload.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#9ca3af]">No HR workload entries available.</p>
          ) : (
            effectiveWorkload.map((row) => (
              <div key={row.hr_employee_id} className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 text-xs space-y-2">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="font-black text-slate-900">
                    {row.hr_employee_name || resolveHRName(row.hr_employee_id)}
                  </span>
                  <div className="flex items-center gap-2">
                    {row.workload_warning && (
                      <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-700">
                        HIGH WORKLOAD
                      </span>
                    )}
                    {row.missing_work_update && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                        MISSING WORK UPDATE
                      </span>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] text-slate-600">
                  <span>Assigned: <strong>{row.assigned_directives}</strong></span>
                  <span>In Progress: <strong>{row.in_progress_directives}</strong></span>
                  <span>Completed: <strong>{row.completed_directives}</strong></span>
                  <span>Overdue: <strong className="text-red-700">{row.overdue_directives}</strong></span>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Modal 1: Assign Directive to HR */}
      {isAssignModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-[28px] bg-white p-7 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#f1f5f9] pb-3">
              <h3 className="text-lg font-black text-[#111827]">Assign Directive to HR</h3>
              <button type="button" onClick={() => setIsAssignModalOpen(false)} className="rounded-full p-2 text-[#9ca3af] hover:bg-[#f3f4f6]">
                ✕
              </button>
            </div>

            <form onSubmit={handleAssignTaskSubmit} className="mt-5 space-y-4">
              {formError && <div className="rounded-xl bg-red-50 p-2.5 text-xs font-bold text-red-600">{formError}</div>}

              <div>
                <label className="block text-xs font-bold text-[#111827]">Title *</label>
                <input
                  type="text"
                  required
                  value={newTaskForm.title}
                  onChange={(e) => setNewTaskForm((prev) => ({ ...prev, title: e.target.value }))}
                  className="mt-1 w-full rounded-2xl border border-[#d1d5db] px-4 py-2.5 text-xs"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#111827]">Owner HR *</label>
                  <select
                    value={newTaskForm.owner_id}
                    onChange={(e) => setNewTaskForm((prev) => ({ ...prev, owner_id: e.target.value }))}
                    className="mt-1 w-full rounded-2xl border border-[#d1d5db] bg-white px-3 py-2 text-xs"
                  >
                    <option value="">Select HR</option>
                    {hrUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {formatEmployeeDisplayName(u) || `HR #${u.id}`}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#111827]">Domain</label>
                  <input
                    type="text"
                    value={newTaskForm.domain}
                    onChange={(e) => setNewTaskForm((prev) => ({ ...prev, domain: e.target.value }))}
                    className="mt-1 w-full rounded-2xl border border-[#d1d5db] px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#111827]">Priority</label>
                  <select
                    value={newTaskForm.priority}
                    onChange={(e) => setNewTaskForm((prev) => ({ ...prev, priority: e.target.value }))}
                    className="mt-1 w-full rounded-2xl border border-[#d1d5db] bg-white px-3 py-2 text-xs"
                  >
                    <option value="HIGH">HIGH</option>
                    <option value="MEDIUM">MEDIUM</option>
                    <option value="LOW">LOW</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#111827]">Due Date</label>
                <input
                  type="date"
                  value={newTaskForm.due_date}
                  onChange={(e) => setNewTaskForm((prev) => ({ ...prev, due_date: e.target.value }))}
                  className="mt-1 w-full rounded-2xl border border-[#d1d5db] px-4 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#111827]">Guidance</label>
                <textarea
                  rows={3}
                  value={newTaskForm.guidance}
                  onChange={(e) => setNewTaskForm((prev) => ({ ...prev, guidance: e.target.value }))}
                  className="mt-1 w-full rounded-2xl border border-[#d1d5db] px-4 py-2.5 text-xs"
                />
              </div>

              <div className="mt-6 flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAssignModalOpen(false)}
                  className="rounded-full border border-[#e5e7eb] px-5 py-2.5 text-xs font-bold text-[#4b5563]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCreatingDirective}
                  className="rounded-full bg-[#2563eb] px-6 py-2.5 text-xs font-black text-white disabled:opacity-50"
                >
                  {isCreatingDirective ? 'Assigning...' : 'Assign Directive'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2: Update Details */}
      {selectedUpdate && (() => {
        const orderedHist = getOrderedWorkUpdateHistory(selectedUpdate)
        const latest = orderedHist[0] || null
        const previousRevs = orderedHist.slice(1)
        const progressList = getHistoryDirectiveProgress(latest)
        const latestReason = latest?.reason || latest?.amendment_reason
        return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-[28px] bg-white p-7 shadow-2xl space-y-4 text-xs max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h3 className="text-lg font-black text-[#111827]">HR Work Update Details</h3>
                <p className="text-[#6b7280]">
                  Date: {selectedUpdate.local_date}
                  {selectedUpdate.employee_id != null && ` • By: ${resolveEmployeeName(selectedUpdate.employee_id, 'HR')}`}
                </p>
                {latest?.recorded_at && (
                  <p className="text-[11px] text-slate-400">
                    Recorded: {String(latest.recorded_at).slice(0, 10)} {formatInstantTime(latest.recorded_at)}
                  </p>
                )}
              </div>
              <button type="button" onClick={() => setSelectedUpdate(null)} className="text-slate-400">
                ✕
              </button>
            </div>
            {latestReason && (
              <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3 text-blue-900">
                <strong className="font-bold">Amendment Reason:</strong> {latestReason}
              </div>
            )}
            <div>
              <p className="font-bold text-[#111827]">Today&apos;s Summary</p>
              <p className="mt-1 rounded-xl border border-[#e5e7eb] p-3 text-[#374151]">{latest?.today_summary || '—'}</p>
            </div>
            <div>
              <p className="font-bold text-[#111827]">Tomorrow&apos;s Plan</p>
              <p className="mt-1 rounded-xl border border-[#e5e7eb] p-3 text-[#374151]">{latest?.tomorrow_plan || '—'}</p>
            </div>
            {progressList.length > 0 && (
              <div className="space-y-2">
                <p className="font-bold text-[#111827]">Directive Progress &amp; Next Actions</p>
                <div className="space-y-1.5">
                  {progressList.map((entry, eIdx) => {
                    const matchedDir = directives.find((d) => Number(d.id) === Number(entry.directive_id ?? entry.directive))
                    return (
                      <div key={entry.directive_id || entry.directive || eIdx} className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-0.5">
                        <div className="flex items-center justify-between font-semibold text-slate-900">
                          <span>{matchedDir?.title || `Directive #${entry.directive_id ?? entry.directive}`}</span>
                          <span>{entry.percentage ?? 0}%</span>
                        </div>
                        {entry.work_summary && <p className="text-slate-600">{entry.work_summary}</p>}
                        {entry.next_action && (
                          <p className="text-[11px] text-slate-500">
                            <span className="font-semibold">Next Action:</span> {entry.next_action}
                          </p>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
            {previousRevs.length > 0 && (
              <div className="space-y-2">
                <p className="font-bold text-[#111827]">Previous Revisions ({previousRevs.length})</p>
                <div className="space-y-2">
                  {previousRevs.map((rev, rIdx) => {
                    const revReason = rev.reason || rev.amendment_reason
                    return (
                      <div key={rev.id || `ceo-rev-${rIdx}`} className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 space-y-1">
                        {rev.recorded_at && (
                          <p className="text-[11px] font-semibold text-slate-500">
                            Recorded: {String(rev.recorded_at).slice(0, 10)} {formatInstantTime(rev.recorded_at)}
                          </p>
                        )}
                        {revReason && (
                          <p className="text-[11px] text-blue-800">
                            <span className="font-semibold">Amendment Reason:</span> {revReason}
                          </p>
                        )}
                        <p className="text-slate-700">{rev.today_summary || '—'}</p>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedUpdate(null)}
                className="rounded-full bg-[#111827] px-6 py-2 font-black text-white"
              >
                Close
              </button>
            </div>
          </div>
        </div>
        )
      })()}

      {/* Modal 3: CEO Directive Action (deadline / reassign / cancel) */}
      {ceoDirectiveAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-[28px] bg-white p-7 shadow-2xl">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-base font-black text-[#111827]">
                {ceoDirectiveAction.action === 'deadline'
                  ? 'Update Directive Deadline'
                  : ceoDirectiveAction.action === 'reassign'
                  ? 'Reassign Directive'
                  : 'Cancel Directive'}
              </h3>
              <button type="button" onClick={() => setCeoDirectiveAction(null)} className="text-slate-400">
                ✕
              </button>
            </div>
            <form onSubmit={handleSubmitCeoDirectiveAction} className="mt-4 space-y-4 text-xs">
              {ceoDirectiveAction.action === 'deadline' && (
                <div>
                  <label className="block font-bold text-slate-700 mb-1">New Due Date *</label>
                  <input
                    type="date"
                    required
                    value={actionForm.new_due_date}
                    onChange={(e) => setActionForm((p) => ({ ...p, new_due_date: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
              )}
              {ceoDirectiveAction.action === 'reassign' && (
                <div>
                  <label className="block font-bold text-slate-700 mb-1">New HR Owner *</label>
                  <select
                    required
                    value={actionForm.new_owner_id}
                    onChange={(e) => setActionForm((p) => ({ ...p, new_owner_id: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
                  >
                    <option value="">Select HR</option>
                    {hrUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {formatEmployeeDisplayName(u) || `HR #${u.id}`}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block font-bold text-slate-700 mb-1">Reason *</label>
                <textarea
                  rows={2}
                  required
                  value={actionForm.reason}
                  onChange={(e) => setActionForm((p) => ({ ...p, reason: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 p-2.5"
                />
              </div>
              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setCeoDirectiveAction(null)}
                  className="rounded-full border border-slate-200 px-4 py-2 font-bold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isActing}
                  className="rounded-full bg-[#2563eb] px-5 py-2 font-black text-white disabled:opacity-50"
                >
                  {isActing ? 'Saving...' : 'Confirm'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 4: Completion Evidence */}
      {evidenceState && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-[28px] bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-base font-black text-[#111827]">
                Completion #{evidenceState.completionId} Evidence
              </h3>
              <button type="button" onClick={() => setEvidenceState(null)} className="text-slate-400">
                ✕
              </button>
            </div>
            {evidenceState.loading ? (
              <p className="text-xs text-slate-500">Loading evidence...</p>
            ) : evidenceState.error ? (
              <p className="text-xs text-red-600">{evidenceState.error}</p>
            ) : evidenceState.items.length === 0 ? (
              <p className="text-xs text-slate-400">No evidence files attached.</p>
            ) : (
              <div className="space-y-2">
                {evidenceState.items.map((ev) => (
                  <div key={ev.id} className="flex items-center justify-between rounded-xl border border-slate-200 p-2.5 text-xs">
                    <span className="truncate font-semibold text-slate-800">{ev.original_name || ev.filename || ev.file_name || `File #${ev.id}`}</span>
                    <button
                      type="button"
                      onClick={() => handleDownloadEvidence(ev)}
                      className="text-xs font-bold text-blue-600 hover:underline shrink-0 ml-2"
                    >
                      Download
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export default CEOHRWorkUpdatesCard
