import { useCallback, useEffect, useState } from 'react'
import DashboardLayout from '../../layouts/DashboardLayout'
import StatusBadge from '../../components/ui/StatusBadge.jsx'
import { hrOpsApi, timesheetApi } from '../../services/api/index.js'
import { formatInstantTime, getTimesheetErrorMessage } from '../../utils/timesheetUtils.js'
import {
  ACTIVE_DIRECTIVE_STATUSES,
  COMPLETION_REQUEST_ALLOWED_STATUSES,
  TERMINAL_DIRECTIVE_STATUSES,
  getHistoryDirectiveProgress,
  getLatestWorkUpdateSnapshot,
  getOrderedWorkUpdateHistory,
} from '../../utils/hrOpsUtils.js'

/**
 * HR Work Update & HR Operations Workspace (C-01)
 * Integrates live backend APIs:
 * - GET / POST / PATCH /hr-ops/work-items/ + complete/cancel
 * - GET /hr-ops/directives/ + accept, clarify, completion-request (multipart), cancel-request
 * - GET / POST /hr-ops/work-updates/ + /hr-ops/work-updates/amend/
 * - GET /hr-ops/completions/{id}/evidence/ & GET /hr-ops/evidence/{id}/download/
 */
function WorkUpdate() {
  const [directives, setDirectives] = useState([])
  const [workItems, setWorkItems] = useState([])
  const [updates, setUpdates] = useState([])
  const [companyDate, setCompanyDate] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)

  const [activeTab, setActiveTab] = useState('DIRECTIVES') // 'DIRECTIVES' | 'WORK_ITEMS' | 'HISTORY'
  const [successBanner, setSuccessBanner] = useState('')
  const [actionError, setActionError] = useState('')

  // Daily Work Update / Amend Modal
  const [isUpdateModalOpen, setIsUpdateModalOpen] = useState(false)
  const [isAmendMode, setIsAmendMode] = useState(false)
  const [isSubmittingUpdate, setIsSubmittingUpdate] = useState(false)
  const [updateForm, setUpdateForm] = useState({
    date: '',
    today_summary: '',
    tomorrow_plan: '',
    directiveEntries: [],
    work_item_id: '',
    work_item_summary: '',
    blocker_summary: '',
    blocker_directive_id: '',
  })

  // Create / Edit Work Item Modal
  const [isWorkItemModalOpen, setIsWorkItemModalOpen] = useState(false)
  const [editingWorkItem, setEditingWorkItem] = useState(null)
  const [workItemForm, setWorkItemForm] = useState({ title: '', description: '' })
  const [isSavingWorkItem, setIsSavingWorkItem] = useState(false)

  // Directive Action Modal (clarify, cancel-request, completion-request multipart)
  const [directiveModal, setDirectiveModal] = useState(null) // { directive, action }
  const [directiveInputText, setDirectiveInputText] = useState('')
  const [completionFiles, setCompletionFiles] = useState([])
  const [isActingDirective, setIsActingDirective] = useState(false)

  // Evidence viewer modal
  const [evidenceState, setEvidenceState] = useState(null) // { completionId, items, loading, error }

  const [reloadTick, setReloadTick] = useState(0)

  const loadAllData = useCallback(() => {
    setIsLoading(true)
    setLoadError(null)
    setReloadTick((t) => t + 1)
  }, [])

  useEffect(() => {
    let isMounted = true
    Promise.all([
      hrOpsApi.getDirectives(),
      hrOpsApi.getWorkItems(),
      hrOpsApi.getWorkUpdates(),
      timesheetApi.getEmployeeDashboard().catch(() => null),
    ])
      .then(([dirRes, itemRes, updRes, empDash]) => {
        if (!isMounted) return
        const dirs = Array.isArray(dirRes) ? dirRes : (dirRes?.results || [])
        const items = Array.isArray(itemRes) ? itemRes : (itemRes?.results || [])
        const upds = Array.isArray(updRes) ? updRes : (updRes?.results || [])

        setDirectives(dirs)
        setWorkItems(items)
        setUpdates(upds)
        setLoadError(null)
        if (empDash?.date) {
          setCompanyDate(empDash.date)
        }
      })
      .catch((err) => {
        if (!isMounted) return
        setLoadError(getTimesheetErrorMessage(err, 'Failed to load HR operations data from server.'))
      })
      .finally(() => {
        if (isMounted) setIsLoading(false)
      })
    return () => {
      isMounted = false
    }
  }, [reloadTick])

  const showSuccess = (msg) => {
    setActionError('')
    setSuccessBanner(msg)
  }

  const handleOpenDailyUpdate = (amend = false, preselectedDirective = null, preselectedWorkItem = null, updateRecord = null) => {
    setActionError('')
    setIsAmendMode(amend)
    const targetDate = updateRecord?.local_date || companyDate || ''
    const existingForDate = amend
      ? updateRecord || (targetDate ? updates.find((u) => u.local_date === targetDate) : null)
      : null
    const snapshot = getLatestWorkUpdateSnapshot(existingForDate)
    const existingEntries = getHistoryDirectiveProgress(snapshot)

    const activeDirs = directives.filter((d) =>
      ACTIVE_DIRECTIVE_STATUSES.includes(String(d.status || '').toUpperCase())
    )
    const directiveEntries = activeDirs.map((d) => {
      const prior = existingEntries.find((pe) => Number(pe.directive_id ?? pe.directive) === Number(d.id))
      return {
        directive_id: d.id,
        title: d.title,
        status: d.status,
        percentage:
          prior?.percentage != null
            ? String(prior.percentage)
            : d.progress != null
            ? String(d.progress)
            : '50',
        work_summary: prior?.work_summary || '',
        next_action: prior?.next_action || '',
      }
    })

    setUpdateForm({
      date: targetDate,
      today_summary: snapshot?.today_summary || '',
      tomorrow_plan: snapshot?.tomorrow_plan || '',
      directiveEntries,
      work_item_id: preselectedWorkItem?.id ? String(preselectedWorkItem.id) : '',
      work_item_summary: '',
      blocker_summary: '',
      blocker_directive_id: preselectedDirective?.id ? String(preselectedDirective.id) : '',
    })
    setIsUpdateModalOpen(true)
  }

  const handleDirectiveEntryChange = (directiveId, field, value) => {
    setUpdateForm((prev) => ({
      ...prev,
      directiveEntries: prev.directiveEntries.map((entry) =>
        entry.directive_id === directiveId ? { ...entry, [field]: value } : entry
      ),
    }))
  }

  const handleSubmitDailyUpdate = async (e) => {
    e.preventDefault()
    setActionError('')
    if (!updateForm.date) {
      setActionError('Please enter the update date.')
      return
    }
    if (!updateForm.today_summary.trim()) {
      setActionError("Today's summary is required.")
      return
    }

    for (const entry of updateForm.directiveEntries) {
      const rawPct = String(entry.percentage ?? '').trim()
      if (!/^\d+$/.test(rawPct)) {
        setActionError(`Progress percentage for directive "${entry.title}" must be an integer between 0 and 100.`)
        return
      }
      const pct = Number(rawPct)
      if (!Number.isInteger(pct) || pct < 0 || pct > 100) {
        setActionError(`Progress percentage for directive "${entry.title}" must be an integer between 0 and 100.`)
        return
      }
      if (!entry.work_summary.trim()) {
        setActionError(`Progress summary is required for active directive "${entry.title}".`)
        return
      }
    }

    const payload = {
      date: updateForm.date,
      today_summary: updateForm.today_summary.trim(),
      tomorrow_plan: updateForm.tomorrow_plan.trim(),
      progress_entries: updateForm.directiveEntries.map((entry) => ({
        directive_id: Number(entry.directive_id),
        percentage: Number(entry.percentage),
        work_summary: entry.work_summary.trim(),
        next_action: entry.next_action.trim(),
      })),
      work_item_entries: updateForm.work_item_id
        ? [
            {
              work_item_id: Number(updateForm.work_item_id),
              work_summary: updateForm.work_item_summary.trim() || updateForm.today_summary.trim(),
            },
          ]
        : [],
      blockers: updateForm.blocker_summary.trim()
        ? [
            {
              summary: updateForm.blocker_summary.trim(),
              directive_id: updateForm.blocker_directive_id ? Number(updateForm.blocker_directive_id) : null,
              work_item_id: updateForm.work_item_id ? Number(updateForm.work_item_id) : null,
            },
          ]
        : [],
    }

    setIsSubmittingUpdate(true)
    try {
      const res = isAmendMode
        ? await hrOpsApi.amendWorkUpdate(payload)
        : await hrOpsApi.submitWorkUpdate(payload)
      setIsUpdateModalOpen(false)
      showSuccess(
        `Daily work update ${isAmendMode ? 'amended' : 'submitted'} for ${res?.date || payload.date}${res?.late ? ' (Marked Late)' : ''}.`
      )
      await loadAllData()
    } catch (err) {
      setActionError(getTimesheetErrorMessage(err, 'Failed to submit daily work update.'))
    } finally {
      setIsSubmittingUpdate(false)
    }
  }

  // Work Items CRUD + complete/cancel
  const handleSaveWorkItem = async (e) => {
    e.preventDefault()
    setActionError('')
    if (!workItemForm.title.trim()) {
      setActionError('Work item title is required.')
      return
    }
    setIsSavingWorkItem(true)
    try {
      if (editingWorkItem) {
        await hrOpsApi.updateWorkItem(editingWorkItem.id, {
          title: workItemForm.title.trim(),
          description: workItemForm.description.trim(),
        })
        showSuccess('Work item updated.')
      } else {
        await hrOpsApi.createWorkItem({
          title: workItemForm.title.trim(),
          description: workItemForm.description.trim(),
        })
        showSuccess('Work item created.')
      }
      setIsWorkItemModalOpen(false)
      setEditingWorkItem(null)
      setWorkItemForm({ title: '', description: '' })
      await loadAllData()
    } catch (err) {
      setActionError(getTimesheetErrorMessage(err, 'Failed to save work item.'))
    } finally {
      setIsSavingWorkItem(false)
    }
  }

  const handleWorkItemStatusAction = async (item, action) => {
    setActionError('')
    let payload = {}
    if (action === 'cancel') {
      const reason = typeof window !== 'undefined' ? window.prompt('Enter cancellation reason:') : 'Cancelled'
      if (!reason || !reason.trim()) return
      payload = { reason: reason.trim() }
    }
    try {
      await hrOpsApi.actOnWorkItem(item.id, action, payload)
      showSuccess(`Work item "${item.title}" ${action === 'complete' ? 'completed' : 'cancelled'}.`)
      await loadAllData()
    } catch (err) {
      setActionError(getTimesheetErrorMessage(err, `Failed to ${action} work item.`))
    }
  }

  // Directive Actions (accept, clarify, completion-request, cancel-request)
  const handleAcceptDirective = async (directive) => {
    setActionError('')
    try {
      await hrOpsApi.actOnDirective(directive.id, 'accept')
      showSuccess(`Directive "${directive.title}" accepted.`)
      await loadAllData()
    } catch (err) {
      setActionError(getTimesheetErrorMessage(err, 'Failed to accept directive.'))
    }
  }

  const handleSubmitDirectiveAction = async (e) => {
    e.preventDefault()
    if (!directiveModal) return
    const { directive, action } = directiveModal
    setActionError('')

    if ((action === 'clarify' || action === 'cancel-request') && !directiveInputText.trim()) {
      setActionError('Please enter a reason or note.')
      return
    }

    setIsActingDirective(true)
    try {
      if (action === 'clarify') {
        await hrOpsApi.actOnDirective(directive.id, 'clarify', { note: directiveInputText.trim() })
        showSuccess(`Clarification requested for "${directive.title}".`)
      } else if (action === 'cancel-request') {
        await hrOpsApi.actOnDirective(directive.id, 'cancel-request', { reason: directiveInputText.trim() })
        showSuccess(`Cancellation request submitted for "${directive.title}".`)
      } else if (action === 'completion-request') {
        await hrOpsApi.requestDirectiveCompletion(directive.id, {
          summary: directiveInputText.trim(),
          files: completionFiles,
        })
        showSuccess(`Completion request submitted for "${directive.title}".`)
      }
      setDirectiveModal(null)
      setDirectiveInputText('')
      setCompletionFiles([])
      await loadAllData()
    } catch (err) {
      setActionError(getTimesheetErrorMessage(err, 'Directive action failed.'))
    } finally {
      setIsActingDirective(false)
    }
  }

  const handleViewCompletionEvidence = async (completionId) => {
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
        error: getTimesheetErrorMessage(err, 'Failed to load completion evidence.'),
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
      setActionError(getTimesheetErrorMessage(err, 'Failed to download evidence file.'))
    }
  }

  const activeDirCount = directives.filter((d) => ACTIVE_DIRECTIVE_STATUSES.includes(String(d.status || '').toUpperCase())).length
  const completedDirCount = directives.filter((d) => String(d.status || '').toUpperCase() === 'COMPLETED').length
  const activeWorkItemsCount = workItems.filter((w) => String(w.status || '').toUpperCase() === 'ACTIVE').length

  const stats = [
    { label: 'Active Directives', value: `${activeDirCount}`, color: 'text-[#3b82f6]', icon: '📌' },
    { label: 'Completed Directives', value: `${completedDirCount}`, color: 'text-[#10b981]', icon: '✅' },
    { label: 'Active Work Items', value: `${activeWorkItemsCount}`, color: 'text-[#f59e0b]', icon: '🛠️' },
    { label: 'Work Updates', value: `${updates.length}`, color: 'text-[#6366f1]', icon: '📝' },
  ]

  return (
    <DashboardLayout>
      <div className="space-y-8">
        {/* Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-[32px] font-black text-[#111827]">Work Update &amp; HR Ops</h1>
            <p className="text-[16px] text-[#5f6679] mt-1">
              Manage assigned CEO directives, HR work items, and daily operations submissions.
            </p>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <button
              type="button"
              onClick={() => {
                setEditingWorkItem(null)
                setWorkItemForm({ title: '', description: '' })
                setIsWorkItemModalOpen(true)
              }}
              className="rounded-full border border-slate-300 bg-white px-5 py-2.5 text-xs font-black text-slate-800 hover:bg-slate-50 transition shadow-sm"
            >
              + New Work Item
            </button>
            <button
              type="button"
              onClick={() => handleOpenDailyUpdate(true)}
              className="rounded-full border border-blue-200 bg-blue-50 px-5 py-2.5 text-xs font-black text-blue-700 hover:bg-blue-100 transition shadow-sm"
            >
              Amend Daily Update
            </button>
            <button
              type="button"
              onClick={() => handleOpenDailyUpdate(false)}
              className="rounded-full bg-[#111827] px-6 py-2.5 text-xs font-black text-white hover:bg-black transition shadow-sm"
            >
              + Submit Daily Update
            </button>
          </div>
        </div>

        {(loadError || actionError) && (
          <div className="flex items-center justify-between rounded-2xl border border-red-200 bg-red-50 px-5 py-3.5 text-red-800 text-xs font-semibold">
            <span>{actionError || loadError}</span>
            <button type="button" onClick={loadAllData} className="rounded-lg border border-red-300 bg-white px-3 py-1 font-bold">
              Retry
            </button>
          </div>
        )}

        {successBanner && (
          <div className="flex items-center justify-between rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-3.5 text-emerald-800 shadow-sm">
            <p className="text-xs font-bold">{successBanner}</p>
            <button type="button" onClick={() => setSuccessBanner('')} className="text-emerald-700 hover:text-emerald-900 font-bold">
              ✕
            </button>
          </div>
        )}

        {/* Metric Cards */}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {stats.map((stat) => (
            <div key={stat.label} className="rounded-[24px] border border-[#e5e7eb] bg-white p-6 shadow-sm">
              <div className="flex items-center justify-between gap-4">
                <div className="rounded-2xl bg-[#eef2ff] p-3 text-[20px]">{stat.icon}</div>
                <div className="text-right">
                  <p className="text-[16px] font-semibold text-slate-700">{stat.label}</p>
                  <p className={`mt-2 text-[22px] font-black ${stat.color}`}>{stat.value}</p>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-2 border-b border-[#e5e7eb] pb-3 flex-wrap">
          <button
            type="button"
            onClick={() => setActiveTab('DIRECTIVES')}
            className={`rounded-full px-5 py-2 text-xs font-black transition ${
              activeTab === 'DIRECTIVES' ? 'bg-[#3b82f6] text-white shadow-sm' : 'text-[#6b7280] hover:bg-[#f1f5f9]'
            }`}
          >
            Assigned Directives ({directives.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('WORK_ITEMS')}
            className={`rounded-full px-5 py-2 text-xs font-black transition ${
              activeTab === 'WORK_ITEMS' ? 'bg-[#3b82f6] text-white shadow-sm' : 'text-[#6b7280] hover:bg-[#f1f5f9]'
            }`}
          >
            HR Work Items ({workItems.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('HISTORY')}
            className={`rounded-full px-5 py-2 text-xs font-black transition ${
              activeTab === 'HISTORY' ? 'bg-[#3b82f6] text-white shadow-sm' : 'text-[#6b7280] hover:bg-[#f1f5f9]'
            }`}
          >
            Work Updates ({updates.length})
          </button>
        </div>

        {/* Tab 1: Directives */}
        {activeTab === 'DIRECTIVES' && (
          <div className="space-y-4">
            {isLoading && directives.length === 0 ? (
              <div className="rounded-[24px] border border-[#e5e7eb] bg-white p-10 text-center text-xs text-slate-500">
                Loading directives...
              </div>
            ) : directives.length === 0 ? (
              <div className="rounded-[24px] border border-[#e5e7eb] bg-white p-10 text-center text-xs text-slate-400">
                No directives assigned to you right now.
              </div>
            ) : (
              directives.map((dir) => {
                const st = String(dir.status || '').toUpperCase()
                const latestCompletion = dir.latest_completion_request || null
                const completionId = latestCompletion?.id
                const completionDecision = latestCompletion?.decision
                const isTerminal = TERMINAL_DIRECTIVE_STATUSES.includes(st)
                const canClarify = st === 'ASSIGNED'
                const canLogUpdate = ACTIVE_DIRECTIVE_STATUSES.includes(st)
                const canRequestCompletion = COMPLETION_REQUEST_ALLOWED_STATUSES.includes(st)
                const canCancelRequest = !isTerminal
                return (
                  <div key={dir.id} className="rounded-[24px] border border-[#e5e7eb] bg-white p-6 shadow-sm space-y-3">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[10px] font-bold text-indigo-700">
                            {dir.domain || 'HR'}
                          </span>
                          {dir.priority && (
                            <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-[10px] font-bold text-rose-700">
                              {dir.priority}
                            </span>
                          )}
                          <StatusBadge status={dir.status} />
                          {latestCompletion && (
                            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold text-slate-700">
                              Completion: {completionDecision || 'PENDING'}
                            </span>
                          )}
                          {dir.due_date && (
                            <span className="text-[11px] font-semibold text-slate-500">Due: {dir.due_date}</span>
                          )}
                        </div>
                        <h3 className="text-base font-black text-[#111827]">{dir.title}</h3>
                        {dir.guidance && <p className="text-xs text-slate-600">{dir.guidance}</p>}
                      </div>

                      <div className="flex items-center gap-2 flex-wrap shrink-0">
                        {st === 'ASSIGNED' && (
                          <button
                            type="button"
                            onClick={() => handleAcceptDirective(dir)}
                            className="rounded-full bg-emerald-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                          >
                            Accept
                          </button>
                        )}
                        {canLogUpdate && (
                          <button
                            type="button"
                            onClick={() => handleOpenDailyUpdate(false, dir)}
                            className="rounded-full bg-[#2563eb] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#1d4ed8]"
                          >
                            Log Update
                          </button>
                        )}
                        {canClarify && (
                          <button
                            type="button"
                            onClick={() => {
                              setDirectiveModal({ directive: dir, action: 'clarify' })
                              setDirectiveInputText('')
                            }}
                            className="rounded-full border border-amber-300 bg-amber-50 px-3.5 py-1.5 text-xs font-bold text-amber-800 hover:bg-amber-100"
                          >
                            Clarify
                          </button>
                        )}
                        {canRequestCompletion && (
                          <button
                            type="button"
                            onClick={() => {
                              setDirectiveModal({ directive: dir, action: 'completion-request' })
                              setDirectiveInputText('')
                              setCompletionFiles([])
                            }}
                            className="rounded-full border border-emerald-300 bg-emerald-50 px-3.5 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                          >
                            Request Completion
                          </button>
                        )}
                        {canCancelRequest && (
                          <button
                            type="button"
                            onClick={() => {
                              setDirectiveModal({ directive: dir, action: 'cancel-request' })
                              setDirectiveInputText('')
                            }}
                            className="rounded-full border border-red-200 bg-red-50 px-3.5 py-1.5 text-xs font-bold text-red-700 hover:bg-red-100"
                          >
                            Cancel Request
                          </button>
                        )}
                        {completionId && (
                          <button
                            type="button"
                            onClick={() => handleViewCompletionEvidence(completionId)}
                            className="rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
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

        {/* Tab 2: Work Items */}
        {activeTab === 'WORK_ITEMS' && (
          <div className="space-y-3">
            {workItems.length === 0 ? (
              <div className="rounded-[24px] border border-[#e5e7eb] bg-white p-10 text-center text-xs text-slate-400">
                No HR work items yet. Click &ldquo;+ New Work Item&rdquo; to create one.
              </div>
            ) : (
              workItems.map((item) => {
                const isActive = String(item.status || '').toUpperCase() === 'ACTIVE'
                return (
                  <div
                    key={item.id}
                    className="rounded-[24px] border border-[#e5e7eb] bg-white p-5 shadow-sm flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-black text-[#111827]">{item.title}</h3>
                        <StatusBadge status={item.status} />
                      </div>
                      {item.description && <p className="text-xs text-slate-600">{item.description}</p>}
                    </div>
                    <div className="flex items-center gap-2 flex-wrap shrink-0">
                      {isActive && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleOpenDailyUpdate(false, null, item)}
                            className="rounded-full bg-[#2563eb] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#1d4ed8]"
                          >
                            Log Update
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingWorkItem(item)
                              setWorkItemForm({ title: item.title || '', description: item.description || '' })
                              setIsWorkItemModalOpen(true)
                            }}
                            className="rounded-full border border-slate-200 px-3.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleWorkItemStatusAction(item, 'complete')}
                            className="rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-100"
                          >
                            Complete
                          </button>
                          <button
                            type="button"
                            onClick={() => handleWorkItemStatusAction(item, 'cancel')}
                            className="rounded-full border border-red-200 bg-red-50 px-3.5 py-1.5 text-xs font-bold text-red-700 hover:bg-red-100"
                          >
                            Cancel
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )
              })
            )}
          </div>
        )}

        {/* Tab 3: Work Updates History */}
        {activeTab === 'HISTORY' && (
          <div className="space-y-4">
            {updates.length === 0 ? (
              <div className="rounded-[24px] border border-[#e5e7eb] bg-white p-12 text-center text-xs text-[#9ca3af]">
                No daily work updates recorded yet.
              </div>
            ) : (
              updates.map((upd, idx) => {
                const orderedHist = getOrderedWorkUpdateHistory(upd)
                const snap = orderedHist[0] || null
                const previousRevs = orderedHist.slice(1)
                const updDate = upd.local_date
                const amendmentReason = snap?.reason || snap?.amendment_reason
                return (
                <div key={upd.id || `${updDate}-${idx}`} className="rounded-[24px] border border-[#e5e7eb] bg-white p-6 shadow-sm space-y-3">
                  <div className="flex items-center justify-between flex-wrap gap-2 border-b border-[#f1f5f9] pb-3">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-black text-sm text-[#111827]">{updDate}</span>
                      {upd.late && (
                        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold text-amber-800">
                          LATE
                        </span>
                      )}
                      {snap?.recorded_at && (
                        <span className="text-[11px] text-slate-500">
                          Recorded: {String(snap.recorded_at).slice(0, 10)} {formatInstantTime(snap.recorded_at)}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleOpenDailyUpdate(true, null, null, upd)}
                      className="text-xs font-bold text-blue-600 hover:underline"
                    >
                      Amend
                    </button>
                  </div>
                  {amendmentReason && (
                    <p className="rounded-xl border border-blue-200 bg-blue-50/70 px-3 py-2 text-xs text-blue-900">
                      <strong className="font-bold">Amendment Reason:</strong> {amendmentReason}
                    </p>
                  )}
                  <div className="grid gap-3 sm:grid-cols-2 text-xs">
                    <div className="rounded-xl bg-[#f8fafc] p-3 border border-[#f1f5f9]">
                      <p className="font-bold text-[#111827]">Today&apos;s Summary</p>
                      <p className="mt-1 text-slate-600">{snap?.today_summary || '—'}</p>
                    </div>
                    <div className="rounded-xl bg-[#f8fafc] p-3 border border-[#f1f5f9]">
                      <p className="font-bold text-[#111827]">Tomorrow&apos;s Plan</p>
                      <p className="mt-1 text-slate-600">{snap?.tomorrow_plan || '—'}</p>
                    </div>
                  </div>
                  {previousRevs.length > 0 && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 space-y-2 text-xs">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Previous Revisions ({previousRevs.length})
                      </p>
                      <div className="space-y-2">
                        {previousRevs.map((rev, rIdx) => {
                          const revReason = rev.reason || rev.amendment_reason
                          return (
                            <div key={rev.id || `${upd.id}-rev-${rIdx}`} className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-1">
                              {rev.recorded_at && (
                                <p className="text-[11px] font-semibold text-slate-500">
                                  Recorded: {String(rev.recorded_at).slice(0, 10)} {formatInstantTime(rev.recorded_at)}
                                </p>
                              )}
                              {revReason && (
                                <p className="text-[11px] text-blue-800">
                                  <strong className="font-semibold">Amendment Reason:</strong> {revReason}
                                </p>
                              )}
                              <p className="text-slate-700">{rev.today_summary || '—'}</p>
                              {rev.tomorrow_plan && (
                                <p className="text-[11px] text-slate-500">Plan: {rev.tomorrow_plan}</p>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </div>
                )
              })
            )}
          </div>
        )}

        {/* Modal: Submit / Amend Daily Update */}
        {isUpdateModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
            <div className="w-full max-w-2xl rounded-[28px] bg-white p-7 shadow-2xl max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between border-b pb-3">
                <h3 className="text-lg font-black text-[#111827]">
                  {isAmendMode ? 'Amend Daily HR Work Update' : 'Submit Daily HR Work Update'}
                </h3>
                <button type="button" onClick={() => setIsUpdateModalOpen(false)} className="text-slate-400 hover:text-slate-700">
                  ✕
                </button>
              </div>
              <form onSubmit={handleSubmitDailyUpdate} className="mt-4 space-y-4 text-xs">
                {actionError && (
                  <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
                    {actionError}
                  </div>
                )}
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Date *</label>
                  <input
                    type="date"
                    required
                    aria-label="Update Date"
                    value={updateForm.date}
                    onChange={(e) => setUpdateForm((p) => ({ ...p, date: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Today&apos;s Summary *</label>
                  <textarea
                    rows={3}
                    required
                    aria-label="Today's Summary"
                    value={updateForm.today_summary}
                    onChange={(e) => setUpdateForm((p) => ({ ...p, today_summary: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 p-2.5"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Tomorrow&apos;s Plan</label>
                  <textarea
                    rows={2}
                    value={updateForm.tomorrow_plan}
                    onChange={(e) => setUpdateForm((p) => ({ ...p, tomorrow_plan: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 p-2.5"
                  />
                </div>
                <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="flex items-center justify-between">
                    <label className="block font-bold text-slate-700">
                      Active Directive Progress Entries ({updateForm.directiveEntries.length}) *
                    </label>
                    <span className="text-[11px] text-slate-500">One entry required per active directive</span>
                  </div>

                  {updateForm.directiveEntries.length === 0 ? (
                    <p className="text-[11px] text-slate-500">No active directives requiring a progress entry.</p>
                  ) : (
                    updateForm.directiveEntries.map((entry) => (
                      <div key={entry.directive_id} className="space-y-2 rounded-lg border border-slate-200 bg-white p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-900">{entry.title}</span>
                          <StatusBadge status={entry.status} />
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Percentage (%) *
                            </label>
                            <input
                              type="number"
                              min="0"
                              max="100"
                              step="1"
                              required
                              aria-label={`Percentage for ${entry.title}`}
                              value={entry.percentage}
                              onChange={(e) => handleDirectiveEntryChange(entry.directive_id, 'percentage', e.target.value)}
                              className="w-full rounded-lg border border-slate-300 bg-white p-2"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Progress Summary *
                            </label>
                            <input
                              type="text"
                              required
                              aria-label={`Work summary for ${entry.title}`}
                              value={entry.work_summary}
                              onChange={(e) => handleDirectiveEntryChange(entry.directive_id, 'work_summary', e.target.value)}
                              placeholder="Describe progress on this directive..."
                              className="w-full rounded-lg border border-slate-300 bg-white p-2"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Next Action
                          </label>
                          <input
                            type="text"
                            aria-label={`Next action for ${entry.title}`}
                            value={entry.next_action}
                            onChange={(e) => handleDirectiveEntryChange(entry.directive_id, 'next_action', e.target.value)}
                            placeholder="Next step for this directive..."
                            className="w-full rounded-lg border border-slate-300 bg-white p-2"
                          />
                        </div>
                      </div>
                    ))
                  )}
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                  <label className="block font-bold text-slate-700">Work Item Entry (Optional)</label>
                  <select
                    value={updateForm.work_item_id}
                    onChange={(e) => setUpdateForm((p) => ({ ...p, work_item_id: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 bg-white p-2"
                  >
                    <option value="">None</option>
                    {workItems.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Flagged Blocker (Optional)</label>
                  <input
                    type="text"
                    value={updateForm.blocker_summary}
                    onChange={(e) => setUpdateForm((p) => ({ ...p, blocker_summary: e.target.value }))}
                    placeholder="Describe any blocker requiring CEO attention..."
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
                <div className="flex justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsUpdateModalOpen(false)}
                    className="rounded-full border border-slate-200 px-5 py-2 font-bold text-slate-600"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmittingUpdate}
                    className="rounded-full bg-[#2563eb] px-6 py-2 font-black text-white disabled:opacity-50"
                  >
                    {isSubmittingUpdate ? 'Submitting...' : isAmendMode ? 'Amend Update' : 'Submit Update'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Modal: Create / Edit Work Item */}
        {isWorkItemModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
            <div className="w-full max-w-md rounded-[28px] bg-white p-7 shadow-2xl">
              <div className="flex items-center justify-between border-b pb-3">
                <h3 className="text-lg font-black text-[#111827]">
                  {editingWorkItem ? 'Edit Work Item' : 'New HR Work Item'}
                </h3>
                <button type="button" onClick={() => setIsWorkItemModalOpen(false)} className="text-slate-400">
                  ✕
                </button>
              </div>
              <form onSubmit={handleSaveWorkItem} className="mt-4 space-y-4 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Title *</label>
                  <input
                    type="text"
                    required
                    value={workItemForm.title}
                    onChange={(e) => setWorkItemForm((p) => ({ ...p, title: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Description</label>
                  <textarea
                    rows={3}
                    value={workItemForm.description}
                    onChange={(e) => setWorkItemForm((p) => ({ ...p, description: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 p-2.5"
                  />
                </div>
                <div className="flex justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setIsWorkItemModalOpen(false)}
                    className="rounded-full border border-slate-200 px-4 py-2 font-bold text-slate-600"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingWorkItem}
                    className="rounded-full bg-[#111827] px-5 py-2 font-black text-white disabled:opacity-50"
                  >
                    {isSavingWorkItem ? 'Saving...' : 'Save Work Item'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Modal: Directive Action (clarify, cancel-request, completion-request) */}
        {directiveModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
            <div className="w-full max-w-md rounded-[28px] bg-white p-7 shadow-2xl">
              <div className="flex items-center justify-between border-b pb-3">
                <h3 className="text-base font-black text-[#111827]">
                  {directiveModal.action === 'clarify'
                    ? 'Request Clarification'
                    : directiveModal.action === 'cancel-request'
                    ? 'Request Directive Cancellation'
                    : 'Request Directive Completion'}
                </h3>
                <button type="button" onClick={() => setDirectiveModal(null)} className="text-slate-400">
                  ✕
                </button>
              </div>
              <form onSubmit={handleSubmitDirectiveAction} className="mt-4 space-y-4 text-xs">
                <p className="font-semibold text-slate-700">{directiveModal.directive.title}</p>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {directiveModal.action === 'completion-request' ? 'Completion Summary' : 'Reason / Note *'}
                  </label>
                  <textarea
                    rows={3}
                    value={directiveInputText}
                    onChange={(e) => setDirectiveInputText(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 p-2.5"
                  />
                </div>
                {directiveModal.action === 'completion-request' && (
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Evidence Files (Optional)</label>
                    <input
                      type="file"
                      multiple
                      onChange={(e) => setCompletionFiles(Array.from(e.target.files || []))}
                      className="w-full text-xs"
                    />
                  </div>
                )}
                <div className="flex justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setDirectiveModal(null)}
                    className="rounded-full border border-slate-200 px-4 py-2 font-bold text-slate-600"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isActingDirective}
                    className="rounded-full bg-[#2563eb] px-5 py-2 font-black text-white disabled:opacity-50"
                  >
                    {isActingDirective ? 'Submitting...' : 'Confirm'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Modal: Completion Evidence */}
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
    </DashboardLayout>
  )
}

export default WorkUpdate
