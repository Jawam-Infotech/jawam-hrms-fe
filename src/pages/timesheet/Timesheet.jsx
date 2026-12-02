import { useState, useMemo, useContext, useEffect, useCallback, useRef } from 'react'
import DashboardLayout from '../../layouts/DashboardLayout'
import DatePicker from '../../components/ui/DatePicker.jsx'
import { UserContext } from '../../context/UserContext.jsx'
import { Clock, RefreshCw, Trash2, Pencil, AlertCircle, CheckCircle2, Send, Lock } from 'lucide-react'
import { projectsApi, timesheetApi } from '../../services/api/index.js'
import { getEmployees } from '../../services/api/employee.api.js'
import TLApprovalsQueue from '../../components/timesheet/TLApprovalsQueue.jsx'
import TimesheetCorrectionModal from '../../components/timesheet/TimesheetCorrectionModal.jsx'
import DiscrepancyFlagsList from '../../components/timesheet/DiscrepancyFlagsList.jsx'
import TimesheetGovernancePanel from '../../components/timesheet/TimesheetGovernancePanel.jsx'
import {
  COMPANY_TIMEZONE,
  combineDateAndTime,
  calculateMinutesFromTimeStrings,
  calculateMinutesFromInstants,
  formatMinutes,
  formatInstantRange,
  getTimePartsInTimezone,
  getTimesheetErrorMessage,
  mapTimesheetApiError,
} from '../../utils/timesheetUtils.js'

function formatDateISO(date) {
  const d = new Date(date)
  const year = d.getFullYear()
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function addDays(date, days) {
  const d = new Date(date)
  d.setDate(d.getDate() + days)
  return d
}

function getWeekDates(centerDate) {
  if (!centerDate) return []
  const d = new Date(`${centerDate}T00:00:00`)
  if (isNaN(d.getTime())) return []
  const day = d.getDay() // 0 Sun - 6 Sat
  // Start from Monday (1)
  const monday = addDays(d, day === 0 ? -6 : 1 - day)
  return Array.from({ length: 7 }).map((_, i) => formatDateISO(addDays(monday, i)))
}

function formatHourHeader(hour) {
  const period = hour >= 12 ? 'PM' : 'AM'
  const displayHour = hour % 12 || 12
  return `${displayHour} ${period}`
}

function getDayHeaderDetails(dateStr) {
  try {
    const date = new Date(`${dateStr}T00:00:00`)
    if (isNaN(date.getTime())) {
      return { dayName: 'MON', dayNum: 1 }
    }
    const dayName = date.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase()
    const dayNum = date.getDate()
    return { dayName, dayNum }
  } catch {
    return { dayName: 'MON', dayNum: 1 }
  }
}

const TIMELINE_START = 8 // Timeline starts at 8:00 AM
const TIMELINE_HOURS = 12 // 8:00 AM to 8:00 PM (12 hours)

export default function Timesheet() {
  const { user } = useContext(UserContext)
  const currentUser = useMemo(() => {
    return user && user.name ? user : { name: 'User', role: 'EMPLOYEE' }
  }, [user])

  const isCEO = useMemo(() => {
    return String(currentUser?.role || '').trim().toUpperCase() === 'CEO'
  }, [currentUser])

  const isHR = useMemo(() => {
    return String(currentUser?.role || '').trim().toUpperCase() === 'HR'
  }, [currentUser])

  const isTL = useMemo(() => {
    return String(currentUser?.role || '').trim().toUpperCase() === 'TL'
  }, [currentUser])

  // HR and CEO cannot submit timesheets (G-10, P5 Amendment A)
  const canSubmitTimesheet = useMemo(() => {
    return !isCEO && !isHR
  }, [isCEO, isHR])

  // Server-configured company date (sourced from GET /timesheet/dashboard/employee/ date field, M-04)
  const [serverToday, setServerToday] = useState('')
  const [selectedDate, setSelectedDate] = useState('')
  const [companyDateError, setCompanyDateError] = useState(null)
  const [view, setView] = useState('day') // 'day', 'week', 'discrepancies', 'approvals', 'governance'

  // Projects & Tasks from API
  const [userProjects, setUserProjects] = useState([])
  const [isLoadingProjects, setIsLoadingProjects] = useState(false)
  const [availableTasks, setAvailableTasks] = useState([])
  const [isLoadingTasks, setIsLoadingTasks] = useState(false)

  // Form State
  const [selectedProjectId, setSelectedProjectId] = useState('')
  const [selectedTaskId, setSelectedTaskId] = useState('')
  const [startTime, setStartTime] = useState('')
  const [endTime, setEndTime] = useState('')
  const [formDescription, setFormDescription] = useState('')

  // Day View State (from API GET /timesheet/day/)
  const [dayViewData, setDayViewData] = useState({
    date: selectedDate,
    total_minutes: 0,
    segments: [],
    budget: null,
  })
  const [isLoadingDay, setIsLoadingDay] = useState(false)
  const [dayError, setDayError] = useState(null)

  // Own Submission Status for selectedDate (GET /timesheet/submissions/?date=)
  const [currentSubmission, setCurrentSubmission] = useState(null)
  const [dateCorrections, setDateCorrections] = useState([])
  const [currentCorrection, setCurrentCorrection] = useState(null)
  const [isSubmittingDay, setIsSubmittingDay] = useState(false)
  const [isWithdrawingCorrection, setIsWithdrawingCorrection] = useState(false)
  const [submissionFeedback, setSubmissionFeedback] = useState(null)

  // Track latest fetchDayData request to prevent stale date responses from overwriting newer state (L-01)
  const dayRequestSeqRef = useRef(0)

  const hasPendingCorrection = useMemo(() => {
    return currentCorrection && currentCorrection.status === 'PENDING'
  }, [currentCorrection])

  const hasRejectedCorrection = useMemo(() => {
    return currentCorrection && currentCorrection.status === 'REJECTED'
  }, [currentCorrection])

  // Day lock status: locked when submitted or approved (TS-D-49)
  const isDayLocked = useMemo(() => {
    if (!currentSubmission) return false
    return currentSubmission.status === 'SUBMITTED' || currentSubmission.status === 'APPROVED'
  }, [currentSubmission])

  // Weekly Summary State (from API GET /timesheet/week/)
  const [weeklyData, setWeeklyData] = useState(null)
  const [isLoadingWeek, setIsLoadingWeek] = useState(false)

  // TL Approvals Queue & Reconciliations State
  const [approvalQueue, setApprovalQueue] = useState([])
  const [pendingReconciliations, setPendingReconciliations] = useState([])
  const [isDesigneeReviewer, setIsDesigneeReviewer] = useState(false)
  const [userNamesById, setUserNamesById] = useState({})
  const [isLoadingQueue, setIsLoadingQueue] = useState(false)
  const [queueError, setQueueError] = useState(null)
  const [isDecidingSubmission, setIsDecidingSubmission] = useState(false)
  const [decisionError, setDecisionError] = useState(null)

  const canAccessApprovals = isTL || isCEO || isDesigneeReviewer

  // Actions & Feedbacks
  const [isSavingSession, setIsSavingSession] = useState(false)
  const [editingSessionId, setEditingSessionId] = useState(null)
  const [editingTaskName, setEditingTaskName] = useState('')
  const [formError, setFormError] = useState(null)
  const [formSuccess, setFormSuccess] = useState(null)
  const [deletingSessionId, setDeletingSessionId] = useState(null)
  const [isCorrectionModalOpen, setIsCorrectionModalOpen] = useState(false)

  const [companyDateTick, setCompanyDateTick] = useState(0)

  // 1. Fetch company-local today from GET /timesheet/dashboard/employee/ (M-04)
  const loadCompanyDate = useCallback(() => {
    setCompanyDateError(null)
    setCompanyDateTick((t) => t + 1)
  }, [])

  useEffect(() => {
    let isMounted = true
    timesheetApi
      .getEmployeeDashboard()
      .then((data) => {
        if (!isMounted) return
        if (data?.date) {
          setServerToday(data.date)
          setSelectedDate((prev) => prev || data.date)
        } else {
          setCompanyDateError('Company date was missing in dashboard response.')
        }
      })
      .catch((err) => {
        if (!isMounted) return
        console.warn('Could not fetch company date from employee dashboard:', err)
        setCompanyDateError(getTimesheetErrorMessage(err, 'Could not load company date from server.'))
      })
    return () => {
      isMounted = false
    }
  }, [companyDateTick])

  // 2. Fetch Projects where user is an active member (TS-D-54, frontend-handoff.md:157)
  const loadProjects = useCallback(async () => {
    if (isCEO) {
      setUserProjects([])
      return
    }
    setIsLoadingProjects(true)
    try {
      const res = await projectsApi.getProjects()
      const list = res?.data?.results || res?.results || (Array.isArray(res) ? res : [])
      const curId = currentUser?.id ? String(currentUser.id) : ''
      const curName = (currentUser?.name || '').trim().toLowerCase()

      const candidateProjects = list.filter((p) => p.status !== 'ARCHIVED' && p.status !== 'CANCELLED')

      if (isHR) {
        setUserProjects(candidateProjects)
        return
      }

      // Check active membership (TS-D-54, L-05: ID-first matching, skip redundant member fetches)
      const memberChecks = await Promise.all(
        candidateProjects.map(async (p) => {
          if (typeof p.is_member === 'boolean') {
            return p.is_member
          }
          let members = p.members
          if (!Array.isArray(members) && projectsApi.getMembers) {
            try {
              const mRes = await projectsApi.getMembers(p.id)
              members = mRes?.data?.results || mRes?.results || (Array.isArray(mRes) ? mRes : [])
            } catch {
              members = []
            }
          }
          const membersList = Array.isArray(members) ? members : []
          return membersList.some((m) => {
            const mId = String(m.id ?? m.user_id ?? m.employee_id ?? '')
            if (curId && mId) {
              return mId === curId
            }
            if (!curId && curName) {
              const mName = (m.name || m.user_name || '').trim().toLowerCase()
              return mName === curName
            }
            return false
          })
        })
      )

      const memberProjects = candidateProjects.filter((_, idx) => memberChecks[idx])
      setUserProjects(memberProjects)
    } catch (err) {
      console.error('Failed to load projects for timesheet', err)
      setUserProjects([])
    } finally {
      setIsLoadingProjects(false)
    }
  }, [currentUser, isCEO, isHR])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadProjects()
  }, [loadProjects])

  // 3. Fetch Tasks for selected project (TODO, IN_PROGRESS, BLOCKED only) (TS-D-96)
  useEffect(() => {
    if (!selectedProjectId) {
      return
    }

    let isMounted = true
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIsLoadingTasks(true)
    projectsApi
      .getTasks(selectedProjectId)
      .then((res) => {
        if (!isMounted) return
        const list = res?.data?.results || res?.results || (Array.isArray(res) ? res : [])
        const curId = currentUser?.id ? String(currentUser.id) : ''
        const curName = (currentUser?.name || '').trim().toLowerCase()
        const eligibleStatuses = ['TODO', 'IN_PROGRESS', 'BLOCKED']

        const myTasks = list.filter((t) => {
          const status = String(t.status || '').toUpperCase()
          if (!eligibleStatuses.includes(status)) return false
          if (isHR || isCEO) return true
          const tAssigneeId = String(t.assignee_id || t.assigneeId || '')
          const tAssigneeName = (t.assignee_name || t.assignee || '').trim().toLowerCase()
          return (curId && tAssigneeId === curId) || (curName && tAssigneeName === curName)
        })
        setAvailableTasks(myTasks)
      })
      .catch((err) => {
        if (!isMounted) return
        console.error('Failed to load project tasks', err)
        setAvailableTasks([])
      })
      .finally(() => {
        if (isMounted) setIsLoadingTasks(false)
      })

    return () => {
      isMounted = false
    }
  }, [selectedProjectId, currentUser, isHR, isCEO])

  // 4. Fetch Day View segments & budget for selected date (L-01 race-safe, M-05 local_date + full history)
  const fetchDayData = useCallback(async (dateStr, preserveFeedback = false) => {
    const reqSeq = ++dayRequestSeqRef.current
    setIsLoadingDay(true)
    setDayError(null)
    if (!preserveFeedback) {
      setSubmissionFeedback(null)
    }
    try {
      const [data, subs, corrs] = await Promise.all([
        timesheetApi.getDayView(dateStr),
        timesheetApi.getOwnSubmissions(dateStr).catch((err) => {
          console.warn('Could not load own submissions for date', err)
          return []
        }),
        canSubmitTimesheet && typeof timesheetApi.getCorrections === 'function'
          ? timesheetApi.getCorrections({ local_date: dateStr }).catch((err) => {
              console.warn('Could not load corrections for date', err)
              return []
            })
          : Promise.resolve([]),
      ])

      if (reqSeq !== dayRequestSeqRef.current) return

      setDayViewData(data || { date: dateStr, total_minutes: 0, segments: [], budget: null })
      const subList = Array.isArray(subs) ? subs : (subs?.results || [])
      const latestSub = subList.length > 0 ? subList[subList.length - 1] : null
      setCurrentSubmission(latestSub)

      const rawCorrs = Array.isArray(corrs) ? corrs : (corrs?.results || [])
      // Day View only shows the logged-in user's own correction history (never team/org-wide records returned to TL/HR/CEO)
      const dateCorrs = canSubmitTimesheet
        ? rawCorrs.filter((c) => {
            const cDate = c.local_date || c.date
            if (cDate && cDate !== dateStr) return false
            const empId = c.employee_id ?? c.employee?.id ?? (typeof c.employee === 'number' ? c.employee : null)
            if (empId != null && currentUser?.id != null) {
              return String(empId) === String(currentUser.id)
            }
            return !isTL
          })
        : []
      const sortedCorrs = [...dateCorrs].sort((a, b) => {
        const timeA = a.created_at ? new Date(a.created_at).getTime() : (a.id || 0)
        const timeB = b.created_at ? new Date(b.created_at).getTime() : (b.id || 0)
        return timeA - timeB
      })
      setDateCorrections(sortedCorrs)
      const activeOrLatestCorr =
        sortedCorrs.find((c) => String(c.status || '').toUpperCase() === 'PENDING') ||
        (sortedCorrs.length > 0 ? sortedCorrs[sortedCorrs.length - 1] : null)
      setCurrentCorrection(activeOrLatestCorr)
    } catch (err) {
      if (reqSeq !== dayRequestSeqRef.current) return
      const mapped = mapTimesheetApiError(err, 'Failed to load day timesheet')
      setDayError(mapped.message)
      setDayViewData({ date: dateStr, total_minutes: 0, segments: [], budget: null })
      setCurrentSubmission(null)
      setDateCorrections([])
      setCurrentCorrection(null)
    } finally {
      if (reqSeq === dayRequestSeqRef.current) {
        setIsLoadingDay(false)
      }
    }
  }, [canSubmitTimesheet, currentUser, isTL])

  // 5. Fetch Weekly Summary for selected date
  const fetchWeekData = useCallback(async (dateStr) => {
    setIsLoadingWeek(true)
    try {
      const data = await timesheetApi.getWeeklySummary(dateStr)
      setWeeklyData(data)
    } catch (err) {
      console.warn('Could not load weekly summary', err)
      setWeeklyData(null)
    } finally {
      setIsLoadingWeek(false)
    }
  }, [])

  // 6. Fetch Approvals Queue for TL, CEO & confirmed non-TL designee reviewers
  const loadApprovalQueue = useCallback(async () => {
    if (!canAccessApprovals) return
    setIsLoadingQueue(true)
    setQueueError(null)
    try {
      const [submissionsRes, correctionsRes, reconciliationsRes, usersRes] = await Promise.all([
        isTL || isCEO
          ? timesheetApi.getApprovalQueue()
          : (typeof timesheetApi.getApprovalQueue === 'function'
              ? timesheetApi.getApprovalQueue().catch(() => [])
              : Promise.resolve([])),
        (isTL || isCEO) && typeof timesheetApi.getCorrections === 'function'
          ? timesheetApi.getCorrections({ status: 'PENDING', direct_reports_only: true }).catch((err) => {
              console.warn('Failed to load corrections queue:', err)
              return []
            })
          : Promise.resolve([]),
        (isTL || isDesigneeReviewer) && typeof timesheetApi.getReconciliations === 'function'
          ? timesheetApi.getReconciliations().catch((err) => {
              console.warn('Failed to load reconciliations queue:', err)
              return []
            })
          : Promise.resolve([]),
        (isTL || isDesigneeReviewer) && typeof getEmployees === 'function'
          ? getEmployees().catch(() => [])
          : Promise.resolve([]),
      ])
      const subs = Array.isArray(submissionsRes) ? submissionsRes : (submissionsRes?.results || [])
      const rawCorrs = Array.isArray(correctionsRes) ? correctionsRes : (correctionsRes?.results || [])
      const pendingCorrs = rawCorrs
        .filter((c) => String(c.status || '').toUpperCase() === 'PENDING')
        .map((c) => ({
          ...c,
          isCorrection: true,
          status: 'CORRECTION_PENDING',
          segments: c.entries || c.segments || [],
        }))

      const rawRecs = Array.isArray(reconciliationsRes) ? reconciliationsRes : (reconciliationsRes?.results || [])
      const pendingRecs = rawRecs.filter((r) => {
        if (String(r.status || '').toUpperCase() !== 'PENDING') return false
        if (currentUser?.id != null && r.employee_id != null) {
          return String(r.employee_id) !== String(currentUser.id)
        }
        return isTL
      })

      const usersList = Array.isArray(usersRes) ? usersRes : (usersRes?.results || usersRes?.data || [])
      const namesMap = {}
      usersList.forEach((u) => {
        if (u?.id != null) {
          namesMap[String(u.id)] = u.name || u.full_name || u.username || `Employee #${u.id}`
        }
      })

      setApprovalQueue([...subs, ...pendingCorrs])
      setPendingReconciliations(pendingRecs)
      setUserNamesById(namesMap)
    } catch (err) {
      console.warn('Failed to load approval queue:', err)
      const mapped = mapTimesheetApiError(err, 'Failed to load approvals queue')
      setQueueError(mapped.message)
      setApprovalQueue([])
      setPendingReconciliations([])
    } finally {
      setIsLoadingQueue(false)
    }
  }, [canAccessApprovals, isTL, isCEO, isDesigneeReviewer, currentUser])

  useEffect(() => {
    if (view === 'day' && selectedDate) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      void fetchDayData(selectedDate)
    } else if (view === 'week' && selectedDate) {
      void fetchWeekData(selectedDate)
    } else if (view === 'approvals' && canAccessApprovals) {
      void loadApprovalQueue()
    }
  }, [selectedDate, view, canAccessApprovals, fetchDayData, fetchWeekData, loadApprovalQueue])

  // Initial load of approval queue for badge count if user is TL, CEO, or confirmed designee
  useEffect(() => {
    if (canAccessApprovals) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      void loadApprovalQueue()
    }
  }, [canAccessApprovals, loadApprovalQueue])

  // Detect whether a non-TL employee is a confirmed designee reviewer via live reconciliations endpoint (H-05)
  useEffect(() => {
    if (isTL || isCEO || isHR || typeof timesheetApi.getReconciliations !== 'function') return
    let isMounted = true
    timesheetApi
      .getReconciliations()
      .then((res) => {
        if (!isMounted) return
        const raw = Array.isArray(res) ? res : (res?.results || [])
        const designeePending = raw.filter(
          (r) =>
            String(r.status || '').toUpperCase() === 'PENDING' &&
            currentUser?.id != null &&
            r.employee_id != null &&
            String(r.employee_id) !== String(currentUser.id)
        )
        if (designeePending.length > 0) {
          setIsDesigneeReviewer(true)
          setPendingReconciliations(designeePending)
        } else {
          setIsDesigneeReviewer(false)
        }
      })
      .catch(() => {
        // Leave standard employee view untouched if unavailable
      })
    return () => {
      isMounted = false
    }
  }, [isTL, isCEO, isHR, currentUser])

  // Duration in minutes calculated live from start and end times
  const liveDurationMinutes = useMemo(() => {
    return calculateMinutesFromTimeStrings(startTime, endTime)
  }, [startTime, endTime])

  const handleResetForm = (clearSuccess = true) => {
    setStartTime('')
    setEndTime('')
    setSelectedProjectId('')
    setSelectedTaskId('')
    setAvailableTasks([])
    setFormDescription('')
    setEditingSessionId(null)
    setEditingTaskName('')
    setFormError(null)
    if (clearSuccess) {
      setFormSuccess(null)
    }
  }

  // Start editing an existing session on unlocked day (H-03)
  const handleStartEditSession = (card) => {
    if (!card || isDayLocked) return
    const sessId = card.sessionId || card.id || card.session_id
    if (!sessId) return

    setFormError(null)
    setFormSuccess(null)

    const startParts = getTimePartsInTimezone(card.startIso || card.start_at || card.start_instant, card.timezone_name)
    const endParts = getTimePartsInTimezone(card.endIso || card.end_at || card.end_instant, card.timezone_name)

    const rawProjId = card.project_id ?? card.project?.id ?? (typeof card.project === 'number' ? card.project : null)
    const rawTaskId = card.task_id ?? card.task?.id ?? (typeof card.task === 'number' ? card.task : null)

    setEditingSessionId(sessId)
    setSelectedProjectId(rawProjId != null ? String(rawProjId) : '')
    setSelectedTaskId(rawTaskId != null ? String(rawTaskId) : '')
    setEditingTaskName(card.task_name || card.task?.title || card.task?.name || '')
    setStartTime(startParts?.hhmm || '')
    setEndTime(endParts?.hhmm || '')
    setFormDescription(card.description || card.notes || card.summary || '')

    if ((card.category || 'PROJECT') === 'PROJECT' && rawProjId == null) {
      setFormError('Original project details were unavailable on this session; please select the project and task before saving.')
    }
  }

  // 6. Save / Update Session (POST /timesheet/sessions/ or PATCH /timesheet/sessions/{id}/)
  const handleSaveSession = async (e) => {
    e?.preventDefault()
    setFormError(null)
    setFormSuccess(null)

    if (!selectedDate) {
      setFormError('Please select a date.')
      return
    }

    // Future date validation using company date from backend (M-04, D-47)
    if (!serverToday) {
      setFormError('Company date is unavailable from server. Please refresh before logging time.')
      return
    }
    if (selectedDate > serverToday) {
      setFormError('Cannot log time in advance (future dates prohibited).')
      return
    }

    if (!startTime || !endTime) {
      setFormError('Both Start Time and End Time are required.')
      return
    }

    if (liveDurationMinutes <= 0) {
      setFormError('End time must be after start time.')
      return
    }

    // Category determination
    let category = 'PROJECT'
    let projId = selectedProjectId ? Number(selectedProjectId) : null
    let taskId = selectedTaskId ? Number(selectedTaskId) : null

    if (isCEO) {
      category = 'EXECUTIVE_GOVERNANCE'
      projId = null
      taskId = null
    } else if (isHR && !selectedProjectId) {
      category = 'HR_VIRTUAL'
      projId = null
      taskId = null
    } else {
      if (!selectedProjectId) {
        setFormError('Please select a project.')
        return
      }
      if (!selectedTaskId) {
        setFormError('Please select an assigned task.')
        return
      }
    }

    const payload = {
      category,
      project_id: projId,
      task_id: taskId,
      start_at: combineDateAndTime(selectedDate, startTime),
      end_at: combineDateAndTime(selectedDate, endTime),
      description: formDescription.trim(),
    }

    setIsSavingSession(true)
    try {
      if (editingSessionId && typeof timesheetApi.updateSession === 'function') {
        await timesheetApi.updateSession(editingSessionId, payload)
        setFormSuccess('Work session updated successfully.')
      } else {
        await timesheetApi.createSession(payload)
        setFormSuccess('Work session logged successfully.')
      }
      handleResetForm(false)
      await fetchDayData(selectedDate)
    } catch (err) {
      setFormError(getTimesheetErrorMessage(err, 'Failed to save timesheet entry.'))
    } finally {
      setIsSavingSession(false)
    }
  }

  // 7. Delete Session (DELETE /timesheet/sessions/{id}/)
  const handleDeleteSession = async (sessionId) => {
    if (!sessionId) return
    if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
      const confirmed = window.confirm('Are you sure you want to delete this work session?')
      if (!confirmed) return
    }
    setDeletingSessionId(sessionId)
    try {
      await timesheetApi.deleteSession(sessionId)
      await fetchDayData(selectedDate)
    } catch (err) {
      const mapped = mapTimesheetApiError(err, 'Failed to delete session.')
      alert(mapped.message)
    } finally {
      setDeletingSessionId(null)
    }
  }

  // 8. Submit Day's Timesheet (POST /timesheet/submissions/)
  const handleSubmitDay = async () => {
    if (!selectedDate) return
    if (!canSubmitTimesheet) {
      setSubmissionFeedback({ type: 'error', message: 'HR and CEO roles cannot submit timesheets (G-10).' })
      return
    }
    if ((dayViewData?.total_minutes || 0) <= 0) {
      setSubmissionFeedback({ type: 'error', message: 'Cannot submit an empty day (TS-D-49). Please log at least one work session first.' })
      return
    }

    const submittedDate = selectedDate
    const reqSeq = ++dayRequestSeqRef.current
    setIsSubmittingDay(true)
    setSubmissionFeedback(null)
    try {
      const sub = await timesheetApi.submitDay(submittedDate)
      if (reqSeq !== dayRequestSeqRef.current) return
      setCurrentSubmission(sub)
      setSubmissionFeedback({ type: 'success', message: 'Timesheet submitted successfully for reporting TL review.' })
      try {
        const [dayData, subs] = await Promise.all([
          timesheetApi.getDayView(submittedDate),
          timesheetApi.getOwnSubmissions(submittedDate).catch(() => []),
        ])
        if (reqSeq !== dayRequestSeqRef.current) return
        if (dayData) setDayViewData(dayData)
        const subList = Array.isArray(subs) ? subs : (subs?.results || [])
        const latestSub = subList.length > 0 ? subList[subList.length - 1] : sub
        setCurrentSubmission(latestSub)
      } catch (e) {
        if (reqSeq === dayRequestSeqRef.current) {
          console.warn('Could not refresh day view after submission', e)
        }
      }
    } catch (err) {
      if (reqSeq !== dayRequestSeqRef.current) return
      setSubmissionFeedback({
        type: 'error',
        message: getTimesheetErrorMessage(err, 'Failed to submit timesheet.'),
      })
    } finally {
      if (reqSeq === dayRequestSeqRef.current) {
        setIsSubmittingDay(false)
      }
    }
  }

  // Withdraw a pending post-approval correction (H-04)
  const handleWithdrawCorrection = async (correctionId) => {
    if (!correctionId || typeof timesheetApi.withdrawCorrection !== 'function') return
    if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
      const confirmed = window.confirm('Are you sure you want to withdraw this pending correction request?')
      if (!confirmed) return
    }
    setIsWithdrawingCorrection(true)
    setSubmissionFeedback(null)
    try {
      await timesheetApi.withdrawCorrection(correctionId)
      setSubmissionFeedback({
        type: 'success',
        message: 'Correction request withdrawn successfully.',
      })
      await fetchDayData(selectedDate, true)
    } catch (err) {
      setSubmissionFeedback({
        type: 'error',
        message: getTimesheetErrorMessage(err, 'Failed to withdraw correction request.'),
      })
    } finally {
      setIsWithdrawingCorrection(false)
    }
  }

  // 9. TL Decision Handlers (POST /timesheet/submissions/{id}/decision/ or /timesheet/corrections/{id}/decision/)
  const handleApproveSubmission = async (submissionId, item) => {
    setIsDecidingSubmission(true)
    setDecisionError(null)
    try {
      if (item?.isCorrection) {
        await timesheetApi.decideCorrection(submissionId, { action: 'APPROVE' })
      } else {
        await timesheetApi.decideSubmission(submissionId, { action: 'APPROVE' })
      }
      await loadApprovalQueue()
    } catch (err) {
      setDecisionError(getTimesheetErrorMessage(err, 'Failed to approve item'))
    } finally {
      setIsDecidingSubmission(false)
    }
  }

  const handleRejectSubmission = async (submissionId, reason, item) => {
    setIsDecidingSubmission(true)
    setDecisionError(null)
    try {
      if (item?.isCorrection) {
        await timesheetApi.decideCorrection(submissionId, { action: 'REJECT', reason })
      } else {
        await timesheetApi.decideSubmission(submissionId, { action: 'REJECT', reason })
      }
      await loadApprovalQueue()
      return true
    } catch (err) {
      setDecisionError(getTimesheetErrorMessage(err, 'Failed to reject item'))
      return false
    } finally {
      setIsDecidingSubmission(false)
    }
  }

  const handleApproveReconciliation = async (recId) => {
    if (!recId || typeof timesheetApi.decideReconciliation !== 'function') return
    setIsDecidingSubmission(true)
    setDecisionError(null)
    try {
      await timesheetApi.decideReconciliation(recId, { action: 'APPROVE', reason: '' })
      await loadApprovalQueue()
    } catch (err) {
      setDecisionError(getTimesheetErrorMessage(err, 'Failed to approve reconciliation request'))
    } finally {
      setIsDecidingSubmission(false)
    }
  }

  const handleRejectReconciliation = async (recId, reason) => {
    if (!recId || typeof timesheetApi.decideReconciliation !== 'function') return false
    setIsDecidingSubmission(true)
    setDecisionError(null)
    try {
      await timesheetApi.decideReconciliation(recId, { action: 'REJECT', reason })
      await loadApprovalQueue()
      return true
    } catch (err) {
      setDecisionError(getTimesheetErrorMessage(err, 'Failed to reject reconciliation request'))
      return false
    } finally {
      setIsDecidingSubmission(false)
    }
  }

  const handleCorrectionSuccess = () => {
    setSubmissionFeedback({
      type: 'success',
      message: 'Post-approval correction submitted successfully (TS-D-93). Awaiting TL review.',
    })
    void fetchDayData(selectedDate, true)
  }

  const moveDate = (amount) => {
    if (!selectedDate) return
    if (view === 'week') {
      setSelectedDate(formatDateISO(addDays(new Date(selectedDate), amount * 7)))
    } else {
      setSelectedDate(formatDateISO(addDays(new Date(selectedDate), amount)))
    }
  }

  const goToToday = () => {
    if (serverToday) {
      setSelectedDate(serverToday)
    }
  }

  const totalQueueCount = approvalQueue.length + (isTL || isDesigneeReviewer ? pendingReconciliations.length : 0)

  const { dayName: currentDayName, dayNum: currentDayNum } = getDayHeaderDetails(selectedDate)
  const weekDates = useMemo(() => getWeekDates(selectedDate), [selectedDate])

  return (
    <DashboardLayout>
      <div className="space-y-6">
        {/* Top Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-[28px] md:text-[32px] font-black text-[#111827] tracking-tight">Timesheet</h1>
            <p className="text-[15px] md:text-[16px] text-[#5f6679] mt-1">
              {isCEO
                ? 'Record executive leadership hours and oversee organizational deliverables.'
                : isHR
                ? 'Log operational HR hours and view verified timesheet records.'
                : 'Log verified project effort against assigned tasks.'}
            </p>
          </div>

          {/* Quick Date Switcher & View Toggle */}
          <div className="flex items-center gap-3">
            <div className="flex rounded-xl bg-slate-100 p-1 border border-slate-200">
              <button
                type="button"
                onClick={() => setView('day')}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  view === 'day' ? 'bg-white text-[#2563eb] shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Day View
              </button>
              <button
                type="button"
                onClick={() => setView('week')}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  view === 'week' ? 'bg-white text-[#2563eb] shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Week View
              </button>
              <button
                type="button"
                onClick={() => setView('discrepancies')}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  view === 'discrepancies' ? 'bg-white text-[#2563eb] shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Discrepancies
              </button>
              {canAccessApprovals && (
                <button
                  type="button"
                  onClick={() => setView('approvals')}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    view === 'approvals' ? 'bg-white text-[#2563eb] shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span>Approvals Queue</span>
                  {totalQueueCount > 0 && (
                    <span className="rounded-full bg-blue-600 px-1.5 py-0.2 text-[10px] font-black text-white">
                      {totalQueueCount}
                    </span>
                  )}
                </button>
              )}
              {(isHR || isCEO) && (
                <button
                  type="button"
                  onClick={() => setView('governance')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    view === 'governance' ? 'bg-white text-[#2563eb] shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Governance
                </button>
              )}
            </div>
          </div>
        </div>

        {companyDateError && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-xs font-semibold text-red-700 shadow-sm">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
              <span>{companyDateError}</span>
            </div>
            <button
              type="button"
              onClick={loadCompanyDate}
              className="rounded-lg border border-red-300 bg-white px-3 py-1 text-xs font-bold text-red-700 hover:bg-red-100 transition"
            >
              Retry
            </button>
          </div>
        )}

        {/* Global Submission Feedback Banner */}
        {submissionFeedback && (
          <div
            className={`flex items-center gap-2 rounded-xl border p-4 text-xs font-semibold shadow-sm ${
              submissionFeedback.type === 'error'
                ? 'border-red-200 bg-red-50 text-red-700'
                : 'border-emerald-200 bg-emerald-50 text-emerald-700'
            }`}
          >
            {submissionFeedback.type === 'error' ? (
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            )}
            <span>{submissionFeedback.message}</span>
          </div>
        )}

        {/* Informational Budget Warning Banner (TS-D-51, TS-D-90, L-02) */}
        {view === 'day' && !isCEO && dayViewData?.budget && (
          dayViewData.budget.warnings?.includes('over_budget') ||
          (dayViewData.budget.budget_minutes != null &&
            (dayViewData.budget.logged_minutes ?? dayViewData.total_minutes) > dayViewData.budget.budget_minutes)
        ) && (
          <div className="flex items-center gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs font-medium text-amber-900 shadow-sm">
            <AlertCircle className="h-5 w-5 shrink-0 text-amber-600" />
            <div>
              <p className="font-bold text-amber-950">Informational Notice: Over Budget</p>
              <p className="mt-0.5 text-amber-800">
                Logged timesheet hours ({formatMinutes(dayViewData.budget.logged_minutes ?? dayViewData.total_minutes)}) exceed your attendance productive-hours budget ({formatMinutes(dayViewData.budget.budget_minutes ?? 0)}). Informational notice only — submission is not blocked.
              </p>
            </div>
          </div>
        )}

        {view === 'day' && !isCEO && dayViewData?.budget?.warnings?.includes('open_attendance') && (
          <div className="flex items-center gap-3 rounded-2xl border border-sky-300 bg-sky-50 p-4 text-xs font-medium text-sky-900 shadow-sm">
            <Clock className="h-5 w-5 shrink-0 text-sky-600" />
            <div>
              <p className="font-bold text-sky-950">Notice: Attendance Shift Open</p>
              <p className="mt-0.5 text-sky-800">
                You are currently checked in. Productive hours comparison will be computed once you check out.
              </p>
            </div>
          </div>
        )}

        {view === 'day' && !isCEO && dayViewData?.budget?.warnings?.includes('incomplete_break') && (
          <div className="flex items-center gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs font-medium text-amber-900 shadow-sm">
            <AlertCircle className="h-5 w-5 shrink-0 text-amber-600" />
            <div>
              <p className="font-bold text-amber-950">Notice: Incomplete Break</p>
              <p className="mt-0.5 text-amber-800">
                An attendance break is currently open without an end time. Productive hours budget may update once the break ends.
              </p>
            </div>
          </div>
        )}

        {view === 'day' && !isCEO && dayViewData?.budget && !dayViewData.budget.warnings?.includes('open_attendance') && (
          dayViewData.budget.warnings?.includes('missing_attendance') ||
          (dayViewData.budget.budget_minutes === null && dayViewData.total_minutes > 0)
        ) && (
          <div className="flex items-center gap-3 rounded-2xl border border-sky-300 bg-sky-50 p-4 text-xs font-medium text-sky-900 shadow-sm">
            <AlertCircle className="h-5 w-5 shrink-0 text-sky-600" />
            <div>
              <p className="font-bold text-sky-950">Notice: Missing Attendance</p>
              <p className="mt-0.5 text-sky-800">
                No attendance shift is recorded for this date. Productive hours comparison cannot be computed.
              </p>
            </div>
          </div>
        )}

        {/* Own Submission Status Banners (G-1, TS-D-49) */}
        {view === 'day' && currentSubmission?.status === 'SUBMITTED' && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50/80 p-4 text-xs font-semibold text-blue-900 shadow-sm">
            <div className="flex items-center gap-3">
              <Clock className="h-5 w-5 shrink-0 text-blue-600" />
              <div>
                <p className="font-bold text-blue-950">
                  Timesheet Submitted (v{currentSubmission.version || 1}) — Pending TL Review
                </p>
                <p className="mt-0.5 text-blue-800 font-normal">
                  Submitted for reporting TL verification. Work sessions on this date are locked.
                </p>
              </div>
            </div>
            <span className="rounded-xl bg-blue-600 px-3 py-1 text-xs font-bold text-white shadow-xs">
              SUBMITTED
            </span>
          </div>
        )}

        {view === 'day' && currentSubmission?.status === 'APPROVED' && hasPendingCorrection && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-purple-200 bg-purple-50/80 p-4 text-xs font-semibold text-purple-900 shadow-sm">
            <div className="flex items-center gap-3">
              <Clock className="h-5 w-5 shrink-0 text-purple-600" />
              <div>
                <p className="font-bold text-purple-950">
                  Timesheet Correction Pending TL Review (v{currentSubmission.version || 1})
                </p>
                {currentCorrection.reason && (
                  <p className="mt-0.5 text-purple-800 font-normal">
                    Correction Reason: &ldquo;{currentCorrection.reason}&rdquo;
                  </p>
                )}
                <p className="mt-0.5 text-purple-700 font-normal">
                  A post-approval correction request is under review by your reporting TL. Work sessions remain locked.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              {!isCEO && !isHR && (
                <>
                  <button
                    type="button"
                    disabled
                    title="A correction request is already pending review"
                    className="cursor-not-allowed rounded-xl border border-purple-200 bg-purple-100 px-3 py-1.5 text-xs font-bold text-purple-400 opacity-70 shadow-xs"
                  >
                    Correction Pending
                  </button>
                  <button
                    type="button"
                    onClick={() => handleWithdrawCorrection(currentCorrection.id)}
                    disabled={isWithdrawingCorrection}
                    className="rounded-xl border border-red-200 bg-white px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-50 transition shadow-xs disabled:opacity-50"
                  >
                    {isWithdrawingCorrection ? 'Withdrawing...' : 'Withdraw Correction'}
                  </button>
                </>
              )}
              <span className="rounded-xl bg-purple-600 px-3 py-1 text-xs font-bold text-white shadow-xs">
                CORRECTION PENDING
              </span>
            </div>
          </div>
        )}

        {view === 'day' && currentSubmission?.status === 'APPROVED' && hasRejectedCorrection && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50/80 p-4 text-xs font-semibold text-red-900 shadow-sm">
            <div className="flex items-center gap-3">
              <AlertCircle className="h-5 w-5 shrink-0 text-red-600" />
              <div>
                <p className="font-bold text-red-950">
                  Correction Request Rejected by TL (v{currentSubmission.version || 1})
                </p>
                <p className="mt-0.5 text-red-800 font-normal">
                  Reason from TL: <strong className="font-bold text-red-950">{currentCorrection.rejection_reason || currentCorrection.decision_reason || currentCorrection.tl_comment || currentCorrection.comments || 'Revisions required.'}</strong>
                </p>
                <p className="mt-0.5 text-red-700 font-normal">
                  Your timesheet remains approved at v{currentSubmission.version || 1}. You can submit a revised correction request.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              {!isCEO && !isHR && (
                <button
                  type="button"
                  onClick={() => setIsCorrectionModalOpen(true)}
                  className="rounded-xl border border-red-300 bg-white px-3 py-1.5 text-xs font-bold text-red-900 hover:bg-red-100 transition shadow-xs"
                >
                  Re-request Correction
                </button>
              )}
              <span className="rounded-xl bg-red-600 px-3 py-1 text-xs font-bold text-white shadow-xs">
                CORRECTION REJECTED
              </span>
            </div>
          </div>
        )}

        {view === 'day' && currentSubmission?.status === 'APPROVED' && !hasPendingCorrection && !hasRejectedCorrection && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/80 p-4 text-xs font-semibold text-emerald-900 shadow-sm">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
              <div>
                <p className="font-bold text-emerald-950">
                  Timesheet Approved (v{currentSubmission.version || 1})
                </p>
                <p className="mt-0.5 text-emerald-800 font-normal">
                  This timesheet day is finalized, audited, and locked.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              {!isCEO && !isHR && (
                <button
                  type="button"
                  onClick={() => setIsCorrectionModalOpen(true)}
                  className="rounded-xl border border-emerald-300 bg-white px-3 py-1.5 text-xs font-bold text-emerald-900 hover:bg-emerald-100 transition shadow-xs"
                >
                  Request Correction
                </button>
              )}
              <span className="rounded-xl bg-emerald-600 px-3 py-1 text-xs font-bold text-white shadow-xs">
                APPROVED
              </span>
            </div>
          </div>
        )}

        {view === 'day' && currentSubmission?.status === 'REJECTED' && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50/80 p-4 text-xs font-semibold text-red-900 shadow-sm">
            <div className="flex items-center gap-3">
              <AlertCircle className="h-5 w-5 shrink-0 text-red-600" />
              <div>
                <p className="font-bold text-red-950">
                  Timesheet Rejected (v{currentSubmission.version || 1})
                </p>
                <p className="mt-0.5 text-red-800 font-normal">
                  Reason from TL: <strong className="font-bold text-red-950">{currentSubmission.rejection_reason || 'Revisions required.'}</strong>
                </p>
                <p className="mt-0.5 text-red-700 font-normal">
                  You can edit your work sessions below and submit a revised timesheet.
                </p>
              </div>
            </div>
            <span className="rounded-xl bg-red-600 px-3 py-1 text-xs font-bold text-white shadow-xs">
              REJECTED
            </span>
          </div>
        )}

        {/* Session Logging Form (Day View Only) */}
        {view === 'day' && (
          <div className="rounded-[20px] border border-[#e5e7eb] bg-white p-6 shadow-sm">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-[18px] font-bold text-[#111827]">
                  {editingSessionId
                    ? 'Edit Work Session'
                    : isCEO
                    ? 'Log Executive Governance Session'
                    : 'Log Work Session'}
                </h2>
                <p className="text-xs text-[#6b7280] mt-0.5">
                  {editingSessionId
                    ? 'Update timesheet entry details (PATCH preserves project, task, and category).'
                    : isCEO
                    ? 'Record executive leadership hours (counted only in your personal weekly total)'
                    : isHR
                    ? 'Log operational HR time (Human Resources / General Task by default)'
                    : 'Capture exact start and end times for assigned project deliverables'}
                </p>
              </div>

              <div className="flex items-center gap-3">
                {isCEO && (
                  <span className="rounded-full bg-purple-100 px-3 py-1 text-xs font-bold text-purple-800">
                    Executive Governance
                  </span>
                )}

                {canSubmitTimesheet && (
                  <div>
                    {isDayLocked ? (
                      <span className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-500">
                        <Lock className="h-3.5 w-3.5 text-slate-400" />
                        Day Locked ({currentSubmission?.status})
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={handleSubmitDay}
                        disabled={isSubmittingDay || (dayViewData?.total_minutes || 0) <= 0}
                        className="flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50 transition"
                      >
                        {isSubmittingDay ? (
                          <>
                            <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                            Submitting...
                          </>
                        ) : (
                          <>
                            <Send className="h-3.5 w-3.5" />
                            Submit Day&apos;s Timesheet
                          </>
                        )}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>

            {formError && (
              <div className="mb-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
                <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
                <span>{formError}</span>
              </div>
            )}

            {formSuccess && (
              <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-700">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>{formSuccess}</span>
              </div>
            )}

            {isDayLocked ? (
              <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs font-medium text-slate-600">
                <Lock className="h-4 w-4 text-slate-500 shrink-0" />
                <span>
                  This timesheet day is {currentSubmission?.status === 'APPROVED' ? 'approved and audited' : 'submitted and under TL review'}. Work sessions cannot be modified or added while locked (TS-D-49).
                </span>
              </div>
            ) : (
              <form onSubmit={handleSaveSession}>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-6">
              {/* Date Picker */}
              <div className="md:col-span-1">
                <label className="block text-[13px] font-semibold text-[#374151] mb-1.5">Date</label>
                <DatePicker
                  value={selectedDate}
                  onChange={(d) => setSelectedDate(d)}
                  maxDate={serverToday}
                  className="w-full rounded-xl border border-[#d1d5db] px-3 py-2 text-sm text-[#111827] focus:border-[#2563eb] focus:outline-none"
                />
              </div>

              {/* Project Dropdown */}
              {!isCEO && (
                <div className="md:col-span-1">
                  <label className="block text-[13px] font-semibold text-[#374151] mb-1.5">
                    Project {isHR && <span className="text-xs font-normal text-slate-400">(Optional)</span>}
                  </label>
                  <select
                    value={selectedProjectId}
                    onChange={(e) => {
                      const val = e.target.value
                      setSelectedProjectId(val)
                      setSelectedTaskId('')
                      setAvailableTasks([])
                    }}
                    disabled={isLoadingProjects || (userProjects.length === 0 && !selectedProjectId)}
                    className="w-full rounded-xl border border-[#d1d5db] bg-white px-3 py-2 text-sm text-[#111827] focus:border-[#2563eb] focus:outline-none disabled:bg-slate-50"
                  >
                    {userProjects.length === 0 && !selectedProjectId ? (
                      <option value="">No assigned projects</option>
                    ) : (
                      <>
                        <option value="">{isHR ? 'Human Resources (Default)' : 'Select Project'}</option>
                        {userProjects.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name || p.title}
                          </option>
                        ))}
                        {selectedProjectId &&
                          !userProjects.some((p) => String(p.id) === String(selectedProjectId)) && (
                            <option value={selectedProjectId}>Project #{selectedProjectId}</option>
                          )}
                      </>
                    )}
                  </select>
                  {userProjects.length === 0 && !isHR && (
                    <p className="mt-1 text-[11px] text-amber-700">Contact PM or TL to be added to a project roster.</p>
                  )}
                </div>
              )}

              {/* Task Dropdown */}
              {!isCEO && (
                <div className="md:col-span-1">
                  <label className="block text-[13px] font-semibold text-[#374151] mb-1.5">
                    Task{' '}
                    {isHR && (
                      <span className="text-xs font-normal text-slate-400">
                        {selectedProjectId ? '(Required for Project)' : '(Optional for General HR)'}
                      </span>
                    )}
                  </label>
                  <select
                    value={selectedTaskId}
                    onChange={(e) => setSelectedTaskId(e.target.value)}
                    disabled={!selectedProjectId || isLoadingTasks || (availableTasks.length === 0 && !selectedTaskId)}
                    className="w-full rounded-xl border border-[#d1d5db] bg-white px-3 py-2 text-sm text-[#111827] focus:border-[#2563eb] focus:outline-none disabled:bg-slate-50"
                  >
                    {!selectedProjectId ? (
                      <option value="">{isHR ? 'General Task (Default)' : 'Select Project First'}</option>
                    ) : availableTasks.length === 0 && !selectedTaskId ? (
                      <option value="">No active tasks assigned to you</option>
                    ) : (
                      <>
                        <option value="">Select Task</option>
                        {availableTasks.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name || t.title} ({t.status})
                          </option>
                        ))}
                        {selectedTaskId &&
                          !availableTasks.some((t) => String(t.id) === String(selectedTaskId)) && (
                            <option value={selectedTaskId}>
                              {editingTaskName || `Task #${selectedTaskId}`}
                            </option>
                          )}
                      </>
                    )}
                  </select>
                </div>
              )}

              {/* Start Time Input */}
              {/* Start Time Input */}
              <div className="md:col-span-1">
                <label htmlFor="timesheet-start-time" className="block text-[13px] font-semibold text-[#374151] mb-1.5">
                  Start Time
                </label>
                <input
                  id="timesheet-start-time"
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full rounded-xl border border-[#d1d5db] bg-white px-3 py-2 text-sm text-[#111827] focus:border-[#2563eb] focus:outline-none"
                />
              </div>

              {/* End Time Input */}
              <div className="md:col-span-1">
                <label htmlFor="timesheet-end-time" className="block text-[13px] font-semibold text-[#374151] mb-1.5">
                  End Time
                </label>
                <input
                  id="timesheet-end-time"
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="w-full rounded-xl border border-[#d1d5db] bg-white px-3 py-2 text-sm text-[#111827] focus:border-[#2563eb] focus:outline-none"
                />
              </div>

              {/* Duration Live Calculation */}
              <div className="md:col-span-1 flex flex-col justify-end">
                <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-center">
                  <span className="text-[11px] font-medium text-slate-500 uppercase tracking-wider block">Duration</span>
                  <span className="text-sm font-black text-[#2563eb]">
                    {liveDurationMinutes > 0 ? formatMinutes(liveDurationMinutes) : '0h 0m'}
                  </span>
                </div>
              </div>
            </div>

            {/* Description & Action Buttons */}
            <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex-1">
                <input
                  type="text"
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="Session notes or deliverable summary (optional)..."
                  className="w-full rounded-xl border border-[#d1d5db] bg-white px-4 py-2 text-sm text-[#111827] placeholder-slate-400 focus:border-[#2563eb] focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => handleResetForm(true)}
                  disabled={isSavingSession}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  {editingSessionId ? 'Cancel Edit' : 'Reset'}
                </button>
                <button
                  type="submit"
                  disabled={isSavingSession || liveDurationMinutes <= 0}
                  className="rounded-xl bg-[#2563eb] px-6 py-2 text-sm font-bold text-white shadow-sm hover:bg-[#1d4ed8] disabled:opacity-50 flex items-center gap-2"
                >
                  {isSavingSession && <RefreshCw className="h-4 w-4 animate-spin" />}
                  {editingSessionId ? 'Update Entry' : 'Save Entry'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    )}

        {/* Calendar / Timeline View / Approvals View / Discrepancies View / Governance View */}
        {view === 'governance' && (isHR || isCEO) ? (
          <TimesheetGovernancePanel isHR={isHR} isCEO={isCEO} />
        ) : view === 'approvals' && canAccessApprovals ? (
          <TLApprovalsQueue
            queue={approvalQueue}
            reconciliations={pendingReconciliations}
            userNamesById={userNamesById}
            isLoading={isLoadingQueue}
            error={queueError}
            onApprove={handleApproveSubmission}
            onReject={handleRejectSubmission}
            onApproveReconciliation={handleApproveReconciliation}
            onRejectReconciliation={handleRejectReconciliation}
            onRefresh={loadApprovalQueue}
            isDeciding={isDecidingSubmission}
            decisionError={decisionError}
            isCEO={isCEO}
          />
        ) : view === 'discrepancies' ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <DiscrepancyFlagsList date={selectedDate} currentUser={currentUser} />
          </div>
        ) : view === 'day' ? (
          <>
            <DayCalendarView
              dateStr={selectedDate}
              dayName={currentDayName}
              dayNum={currentDayNum}
              dayData={dayViewData}
              isLoading={isLoadingDay}
              error={dayError}
              onMoveDate={moveDate}
              onGoToToday={goToToday}
              onEditSession={isDayLocked ? null : handleStartEditSession}
              onDeleteSession={isDayLocked ? null : handleDeleteSession}
              deletingSessionId={deletingSessionId}
            />

            {(dateCorrections.length > 1 || (dateCorrections.length === 1 && !hasPendingCorrection && !hasRejectedCorrection)) && (
              <div className="rounded-2xl border border-[#e5e7eb] bg-white p-5 shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[#111827]">
                    Correction History for {selectedDate} ({dateCorrections.length})
                  </h3>
                </div>
                <div className="space-y-2">
                  {dateCorrections.map((corr) => {
                    const st = String(corr.status || 'PENDING').toUpperCase()
                    const badgeCls =
                      st === 'APPROVED'
                        ? 'bg-emerald-100 text-emerald-800'
                        : st === 'REJECTED'
                        ? 'bg-red-100 text-red-800'
                        : st === 'WITHDRAWN'
                        ? 'bg-slate-200 text-slate-700'
                        : 'bg-purple-100 text-purple-800'
                    return (
                      <div
                        key={corr.id}
                        className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-xs"
                      >
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-slate-800">Correction #{corr.id}</span>
                            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${badgeCls}`}>
                              {st}
                            </span>
                          </div>
                          {corr.reason && (
                            <p className="text-slate-600">Reason: &ldquo;{corr.reason}&rdquo;</p>
                          )}
                          {st === 'REJECTED' && (corr.rejection_reason || corr.decision_reason) && (
                            <p className="text-red-700 font-medium">
                              TL Note: {corr.rejection_reason || corr.decision_reason}
                            </p>
                          )}
                        </div>
                        {st === 'PENDING' && !isCEO && !isHR && (
                          <button
                            type="button"
                            onClick={() => handleWithdrawCorrection(corr.id)}
                            disabled={isWithdrawingCorrection}
                            className="self-start sm:self-center rounded-lg border border-red-200 bg-white px-2.5 py-1 text-[11px] font-bold text-red-700 hover:bg-red-50 disabled:opacity-50"
                          >
                            Withdraw
                          </button>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </>
        ) : (
          <WeekCalendarView
            weekDates={weekDates}
            selectedDate={selectedDate}
            weeklyData={weeklyData}
            isLoading={isLoadingWeek}
            userProjects={userProjects}
            onMoveDate={moveDate}
            onGoToToday={goToToday}
            onSelectDate={(d) => {
              setSelectedDate(d)
              setView('day')
            }}
          />
        )}

        {/* Post-Approval Correction Modal (TS-D-93, Screen S6) */}
        {isCorrectionModalOpen && (
          <TimesheetCorrectionModal
            isOpen={isCorrectionModalOpen}
            date={selectedDate}
            currentSegments={dayViewData?.segments || []}
            projects={userProjects}
            currentUser={currentUser}
            onClose={() => setIsCorrectionModalOpen(false)}
            onCorrectionSuccess={handleCorrectionSuccess}
          />
        )}
      </div>
    </DashboardLayout>
  )
}

function computeDayLayoutCards(segments, hourHeight) {
  let lastBottom = 0
  const GAP = 8
  const list = []

  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i]
    const sessionId = seg.session_id || seg.id || `seg-${i}`
    const startIso = seg.start_at || seg.start_instant
    const endIso = seg.end_at || seg.end_instant

    let startHour = 9.0
    const startParts = getTimePartsInTimezone(startIso, seg.timezone_name || COMPANY_TIMEZONE)
    if (startParts) {
      startHour = startParts.hour + startParts.minute / 60
    }

    const calculatedMinutes = calculateMinutesFromInstants(startIso, endIso)
    const cardMinutes = Number(seg.duration_minutes) || calculatedMinutes || 0
    const durMinutes = cardMinutes || 60
    const durHours = durMinutes / 60
    const isShort = durMinutes < 60
    const hasDesc = Boolean(seg.description || seg.notes || seg.summary)

    const desiredTop = Math.max(0, (startHour - TIMELINE_START) * hourHeight + 4)
    const naturalHeight = durHours * hourHeight - GAP
    const minHeight = isShort ? (hasDesc ? 68 : 50) : Math.max(76, naturalHeight)
    const height = Math.max(minHeight, naturalHeight)

    const actualTop = Math.max(desiredTop, lastBottom > 0 ? lastBottom + GAP : 4)
    lastBottom = actualTop + height

    list.push({
      ...seg,
      sessionId,
      startIso,
      endIso,
      startHour,
      durationMinutes: cardMinutes,
      description: seg.description || seg.notes || seg.summary || '',
      renderedTop: actualTop,
      renderedHeight: height,
      isShort,
    })
  }

  return list
}

function DayCalendarView({
  dateStr,
  dayName,
  dayNum,
  dayData,
  isLoading,
  error,
  onMoveDate,
  onGoToToday,
  onEditSession,
  onDeleteSession,
  deletingSessionId,
}) {
  const hourHeight = 76
  const segments = dayData?.segments

  const computedCards = useMemo(() => {
    return computeDayLayoutCards(segments || [], hourHeight)
  }, [segments, hourHeight])

  const totalPixelHeight = useMemo(() => {
    const highestCardBottom =
      computedCards.length > 0
        ? computedCards[computedCards.length - 1].renderedTop +
          computedCards[computedCards.length - 1].renderedHeight +
          60
        : TIMELINE_HOURS * hourHeight
    return Math.max(TIMELINE_HOURS * hourHeight, highestCardBottom)
  }, [computedCards, hourHeight])

  const rows = useMemo(() => {
    const neededHours = Math.ceil(totalPixelHeight / hourHeight)
    return Array.from({ length: Math.max(TIMELINE_HOURS, neededHours) }, (_, i) => TIMELINE_START + i)
  }, [totalPixelHeight, hourHeight])

  return (
    <div className="overflow-hidden rounded-2xl border border-[#e5e7eb] bg-white shadow-sm">
      {/* Date Header Bar */}
      <div className="flex items-center justify-between border-b border-[#e5e7eb] bg-[#f8fafc] px-6 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 flex-col items-center justify-center rounded-xl bg-blue-50 border border-blue-200">
            <span className="text-[10px] font-black uppercase tracking-wider text-blue-700">{dayName}</span>
            <span className="text-sm font-black text-blue-900 leading-none">{dayNum}</span>
          </div>
          <div>
            <h3 className="text-base font-bold text-[#111827]">
              {dateStr
                ? new Date(`${dateStr}T00:00:00`).toLocaleDateString('en-US', {
                    weekday: 'long',
                    month: 'long',
                    day: 'numeric',
                    year: 'numeric',
                  })
                : 'Loading company date...'}
            </h3>
            <p className="text-xs text-slate-500">
              Total Logged: <strong className="text-blue-600">{formatMinutes(dayData?.total_minutes || 0)}</strong>
            </p>
          </div>
        </div>

        {/* Date Jump Controls */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onMoveDate(-1)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            ← Prev
          </button>
          <button
            type="button"
            onClick={onGoToToday}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => onMoveDate(1)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Next →
          </button>
        </div>
      </div>

      {error && (
        <div className="p-6 text-center text-xs text-red-600 font-semibold bg-red-50 border-b border-red-200">
          {error}
        </div>
      )}

      {/* Hourly Timeline Grid */}
      <div className="relative">
        <div className="grid grid-cols-[88px_minmax(0,1fr)]">
          {/* Time axis column */}
          <div>
            {rows.map((hour) => (
              <div
                key={hour}
                className="border-r border-t border-[#f1f5f9] px-3 pt-2 text-[11px] font-medium text-[#94a3b8]"
                style={{ height: hourHeight }}
              >
                {formatHourHeader(hour)}
              </div>
            ))}
          </div>

          {/* Cards Canvas */}
          <div className="relative" style={{ minHeight: `${totalPixelHeight}px` }}>
            {rows.map((hour) => (
              <div key={hour} className="border-t border-[#f1f5f9]" style={{ height: hourHeight }} />
            ))}

            <div className="absolute inset-0 p-1">
              {computedCards.map((card) => {
                const isGovernance = card.category === 'EXECUTIVE_GOVERNANCE'
                const isHRVirtual = card.category === 'HR_VIRTUAL'

                return (
                  <div
                    key={card.sessionId}
                    style={{
                      top: `${card.renderedTop}px`,
                      height: `${card.renderedHeight}px`,
                      left: '8px',
                      right: '8px',
                    }}
                    className={`absolute overflow-hidden rounded-xl border-2 transition shadow-sm hover:shadow-md ${
                      isGovernance
                        ? 'border-purple-300 bg-purple-50/50'
                        : isHRVirtual
                        ? 'border-slate-300 bg-slate-50/80'
                        : 'border-blue-400 bg-white'
                    }`}
                  >
                    <div className="flex h-full flex-col justify-center px-4 py-2">
                      <div className="flex items-center justify-between gap-3 w-full">
                        <div className="flex items-center gap-3 min-w-0">
                          {/* Category/Project Badge */}
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold shrink-0 ${
                              isGovernance
                                ? 'bg-purple-100 text-purple-800'
                                : isHRVirtual
                                ? 'bg-slate-200 text-slate-800'
                                : 'bg-blue-100 text-blue-800'
                            }`}
                          >
                            {isGovernance
                              ? 'Executive Governance'
                              : isHRVirtual
                              ? 'Human Resources'
                              : card.project_name || 'Project'}
                          </span>

                          {/* Task Title */}
                          <h4 className="text-sm font-bold text-[#111827] truncate">
                            {isGovernance
                              ? 'Strategic Governance'
                              : isHRVirtual
                              ? 'General Operational Task'
                              : card.task_name || 'Task'}
                          </h4>

                          {/* Start - End Range */}
                          <span className="text-[11px] font-semibold text-slate-500 whitespace-nowrap">
                            {formatInstantRange(card.startIso, card.endIso, card.timezone_name)}
                          </span>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <span className="rounded-full bg-emerald-50 border border-emerald-200 px-3 py-0.5 text-xs font-bold text-emerald-800">
                            {formatMinutes(card.durationMinutes ?? card.duration_minutes ?? calculateMinutesFromInstants(card.startIso, card.endIso))}
                          </span>
                          {onEditSession && (
                            <button
                              type="button"
                              onClick={() => onEditSession(card)}
                              className="rounded p-1 text-slate-400 hover:bg-blue-50 hover:text-blue-600 transition"
                              title="Edit work session"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                          )}
                          {onDeleteSession && (
                            <button
                              type="button"
                              onClick={() => onDeleteSession(card.sessionId)}
                              disabled={deletingSessionId === card.sessionId}
                              className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 transition"
                              title="Delete work session"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Session Description / Note if present */}
                      {card.description && (
                        <p
                          className="mt-1.5 text-xs text-slate-600 line-clamp-2 italic"
                          title={card.description}
                        >
                          &ldquo;{card.description}&rdquo;
                        </p>
                      )}
                    </div>
                  </div>
                )
              })}

              {/* Clean Slate Empty State (D-19) */}
              {!isLoading && computedCards.length === 0 && (
                <div className="flex h-full min-h-[320px] flex-col items-center justify-center text-center p-8">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400 mb-3">
                    <Clock className="h-6 w-6" />
                  </div>
                  <p className="text-sm font-bold text-[#111827]">No logged tasks for this date.</p>
                  <p className="text-xs text-slate-500 mt-1 max-w-sm">
                    Use the form above to record project hours worked.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function WeekCalendarView({
  weekDates,
  selectedDate,
  weeklyData,
  isLoading,
  userProjects = [],
  onMoveDate,
  onGoToToday,
  onSelectDate,
}) {
  const weekDayLabels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
  const targetMinutes = weeklyData?.target_minutes || 2400 // 40 hours default (TS-D-53)
  const totalLoggedMinutes = weeklyData?.total_minutes || 0
  const progressPercent = Math.min(100, Math.round((totalLoggedMinutes / targetMinutes) * 100))
  const differenceMinutes = weeklyData?.difference_minutes ?? (totalLoggedMinutes - targetMinutes)
  const governanceMinutes = weeklyData?.governance_minutes || 0
  const projectMinutes = weeklyData?.project_minutes || {}

  const projectEntries = Object.entries(projectMinutes).map(([projId, mins]) => {
    const found = userProjects.find((p) => String(p.id) === String(projId))
    return {
      id: projId,
      name: found ? (found.name || found.title) : `Project #${projId}`,
      minutes: Number(mins) || 0,
    }
  })

  return (
    <div className="space-y-6">
      {/* Week Header Summary Bar */}
      <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between rounded-2xl border border-[#e5e7eb] bg-white p-6 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Weekly Target Progress</span>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-semibold text-slate-600">
              Informational (TS-D-53)
            </span>
            {isLoading && <span className="text-xs text-blue-600 font-semibold">(Loading...)</span>}
          </div>
          <div className="flex items-baseline gap-3 mt-1.5 flex-wrap">
            <span className="text-3xl font-black text-[#111827]">{formatMinutes(totalLoggedMinutes)}</span>
            <span className="text-sm font-medium text-slate-500">/ {formatMinutes(targetMinutes)} Target</span>
            {differenceMinutes >= 0 ? (
              <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700 border border-emerald-200">
                {differenceMinutes === 0 ? 'On Target (40h)' : `+${formatMinutes(differenceMinutes)} ahead`}
              </span>
            ) : (
              <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-800 border border-amber-200">
                {formatMinutes(Math.abs(differenceMinutes))} remaining
              </span>
            )}
          </div>
          {/* Visual Progress Bar */}
          <div className="mt-3 h-2.5 w-64 rounded-full bg-slate-100 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                progressPercent >= 100 ? 'bg-emerald-500' : 'bg-blue-600'
              }`}
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => onMoveDate(-1)}
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 transition"
          >
            ← Prev Week
          </button>
          <button
            type="button"
            onClick={onGoToToday}
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 transition"
          >
            Current Week
          </button>
          <button
            type="button"
            onClick={() => onMoveDate(1)}
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 transition"
          >
            Next Week →
          </button>
        </div>
      </div>

      {/* Project & Governance Hours Distribution */}
      {(projectEntries.length > 0 || governanceMinutes > 0) && (
        <div className="rounded-2xl border border-[#e5e7eb] bg-white p-6 shadow-sm">
          <h3 className="text-sm font-bold uppercase tracking-wider text-slate-500 mb-4">
            Hours Breakdown by Deliverable
          </h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3">
            {projectEntries.map((pe) => (
              <div key={pe.id} className="rounded-xl border border-slate-200 bg-slate-50/50 p-4">
                <p className="text-xs font-medium text-slate-500 truncate" title={pe.name}>
                  {pe.name}
                </p>
                <div className="mt-1 flex items-baseline justify-between">
                  <span className="text-xl font-black text-slate-900">{formatMinutes(pe.minutes)}</span>
                  {totalLoggedMinutes > 0 && (
                    <span className="text-xs font-semibold text-slate-500">
                      {Math.round((pe.minutes / totalLoggedMinutes) * 100)}%
                    </span>
                  )}
                </div>
              </div>
            ))}
            {governanceMinutes > 0 && (
              <div className="rounded-xl border border-purple-200 bg-purple-50/50 p-4">
                <p className="text-xs font-medium text-purple-700">Executive Governance</p>
                <div className="mt-1 flex items-baseline justify-between">
                  <span className="text-xl font-black text-purple-900">{formatMinutes(governanceMinutes)}</span>
                  {totalLoggedMinutes > 0 && (
                    <span className="text-xs font-semibold text-purple-700">
                      {Math.round((governanceMinutes / totalLoggedMinutes) * 100)}%
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Week Days Overview Grid */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-7">
        {weekDates.map((dateStr, idx) => {
          const isSelected = dateStr === selectedDate
          const dateObj = new Date(`${dateStr}T00:00:00`)
          const dayNum = dateObj.getDate()

          return (
            <div
              key={dateStr}
              onClick={() => onSelectDate(dateStr)}
              className={`cursor-pointer rounded-2xl border p-4 transition text-center shadow-xs hover:border-blue-400 ${
                isSelected ? 'border-blue-500 bg-blue-50/40 ring-2 ring-blue-500/20' : 'border-[#e5e7eb] bg-white'
              }`}
            >
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{weekDayLabels[idx]}</p>
              <p className="text-lg font-black text-[#111827] mt-1">{dayNum}</p>
              <div className="mt-3 rounded-lg bg-slate-50 p-2 border border-slate-100 hover:bg-blue-50">
                <span className="text-xs font-bold text-slate-700 block">Click to View</span>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
