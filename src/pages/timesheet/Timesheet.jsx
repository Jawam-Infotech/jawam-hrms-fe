import { useState, useMemo, useContext, useEffect, useCallback, useRef } from 'react'
import DashboardLayout from '../../layouts/DashboardLayout'
import DatePicker from '../../components/ui/DatePicker.jsx'
import { UserContext } from '../../context/UserContext.jsx'
import { Clock, RefreshCw, Trash2, Pencil, AlertCircle, CheckCircle2, Send, Lock } from 'lucide-react'
import { projectsApi, timesheetApi } from '../../services/api/index.js'
import { getEmployeeById, getEmployees } from '../../services/api/employee.api.js'
import TLApprovalsQueue from '../../components/timesheet/TLApprovalsQueue.jsx'
import TimesheetCorrectionModal from '../../components/timesheet/TimesheetCorrectionModal.jsx'
import DiscrepancyFlagsList from '../../components/timesheet/DiscrepancyFlagsList.jsx'
import TimesheetGovernancePanel from '../../components/timesheet/TimesheetGovernancePanel.jsx'
import {
  TIMESHEET_ERROR_MESSAGES,
  addDaysToIsoDate,
  calculateMinutesFromInstants,
  canDecideTimesheetReviewItem,
  computeTimelineCardsLayout,
  createReviewDecisionHandlers,
  doIntervalsOverlap,
  fetchAllPaginatedMembers,
  fetchAllPaginatedProjects,
  fetchEligibleTasksForProject,
  formatCivilDateHeading,
  formatMinutes,
  formatInstantRange,
  getCivilDayHeaderDetails,
  getDateKeyInTimezone,
  getDefaultTimesheetCategory,
  getSessionMinutesOnDate,
  getTimePartsInTimezone,
  getTimesheetErrorMessage,
  getWeekDatesInCivilCalendar,
  isActiveProjectMember,
  isTimesheetCategoryAllowedForRole,
  isValidIsoDate,
  isValidTimesheetTimezone,
  mapTimesheetApiError,
  normalizeCategorySessionFields,
  resolveCompanyTimezoneForDate,
  resolveTimesheetSessionWindow,
  resolveZonedDateTime,
} from '../../utils/timesheetUtils.js'

function formatHourHeader(hour) {
  const normalizedHour = ((hour % 24) + 24) % 24
  const period = normalizedHour >= 12 ? 'PM' : 'AM'
  const displayHour = normalizedHour % 12 || 12
  return hour >= 24 ? `${displayHour} ${period} (+1d)` : `${displayHour} ${period}`
}

function normalizeListResponse(value) {
  if (Array.isArray(value)) return value
  if (value && typeof value === 'object' && Array.isArray(value.results)) {
    return value.results
  }
  return null
}

const TIMELINE_START = 0 // 00:00 company-local midnight (no 8 AM/9 AM floor, TS-D-108)
const TIMELINE_HOURS = 24 // Full 24-hour calendar grid (00:00..24:00)

function getContractEmployeeDisplayName(u) {
  if (!u || typeof u !== 'object') return ''
  const fullName =
    (typeof u.full_name === 'string' && u.full_name.trim()) ||
    [u.first_name, u.last_name]
      .map((v) => String(v || '').trim())
      .filter(Boolean)
      .join(' ')
  return (
    fullName ||
    (typeof u.name === 'string' && u.name.trim()) ||
    (typeof u.username === 'string' && u.username.trim()) ||
    ''
  )
}

async function fetchAllEmployeesForLookup() {
  if (typeof getEmployees !== 'function') return []
  const collected = []
  const seenIds = new Set()
  const seenNextUrls = new Set()
  let page = 1

  while (true) {
    const res = await getEmployees({ page, page_size: 100 })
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

  return collected
}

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

  // Server-configured company date & timezone configuration (M-04, B-9, TS-D-104)
  const [serverToday, setServerToday] = useState('')
  const [selectedDate, setSelectedDate] = useState('')
  const [companyDateError, setCompanyDateError] = useState(null)
  const [companySettings, setCompanySettings] = useState(null)
  const [isLoadingCompanySettings, setIsLoadingCompanySettings] = useState(true)
  const [timezoneSchedule, setTimezoneSchedule] = useState([])
  const [timezoneConfigError, setTimezoneConfigError] = useState(null)
  const companyConfigReqSeqRef = useRef(0)
  const [view, setView] = useState('day') // 'day', 'week', 'discrepancies', 'approvals', 'governance'

  // Projects & Tasks from API
  const [userProjects, setUserProjects] = useState([])
  const [isLoadingProjects, setIsLoadingProjects] = useState(false)
  const [availableTasks, setAvailableTasks] = useState([])
  const [isLoadingTasks, setIsLoadingTasks] = useState(false)
  const tasksRequestSeqRef = useRef(0)

  // Form State
  const normalizedUserRole = String(currentUser?.role || '').trim().toUpperCase()
  const [prevUserRole, setPrevUserRole] = useState(normalizedUserRole)
  const [entryCategory, setEntryCategory] = useState(() => getDefaultTimesheetCategory(normalizedUserRole))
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
  const [allSessions, setAllSessions] = useState([])
  const [isLoadingDay, setIsLoadingDay] = useState(false)
  const [dayError, setDayError] = useState(null)

  // Own Submission Status for selectedDate (GET /timesheet/submissions/?date=)
  const [loadedDayDate, setLoadedDayDate] = useState('')
  const [dateSubmissions, setDateSubmissions] = useState([])
  const [currentSubmission, setCurrentSubmission] = useState(null)
  const [submissionStatusError, setSubmissionStatusError] = useState(null)
  const [isSubmissionStatusUnknown, setIsSubmissionStatusUnknown] = useState(false)
  const [dateCorrections, setDateCorrections] = useState([])
  const [currentCorrection, setCurrentCorrection] = useState(null)
  const [correctionsStatusError, setCorrectionsStatusError] = useState(null)
  const [sessionsLoadError, setSessionsLoadError] = useState(null)
  const [isSubmittingDay, setIsSubmittingDay] = useState(false)
  const isSubmittingDayRef = useRef(false)
  const [isWithdrawingCorrection, setIsWithdrawingCorrection] = useState(false)
  const isWithdrawingCorrectionRef = useRef(false)
  const [submissionFeedback, setSubmissionFeedback] = useState(null)

  // Track latest fetchDayData & fetchWeekData requests and mount lifecycle to prevent stale/unmounted state writes
  const dayRequestSeqRef = useRef(0)
  const weekRequestSeqRef = useRef(0)
  const lastRequestedDayDateRef = useRef('')
  const isMountedRef = useRef(true)
  const companyDateObservedKeyRef = useRef('')
  const isResumeRefreshingRef = useRef(false)
  const lastResumeRefreshAtRef = useRef(0)

  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
      dayRequestSeqRef.current += 1
    }
  }, [])

  // Fail closed on initial load, while company settings load/fail, when switching dates,
  // or whenever day data, submission status, or session list failed to load (F1, F3)
  const isDayStatusPending = !selectedDate || loadedDayDate !== selectedDate || isLoadingCompanySettings
  const isActiveDateLoaded = Boolean(selectedDate) && loadedDayDate === selectedDate
  const activeDayViewData = useMemo(
    () =>
      isActiveDateLoaded
        ? dayViewData
        : { date: selectedDate, total_minutes: 0, segments: [], budget: null },
    [isActiveDateLoaded, dayViewData, selectedDate]
  )
  const activeDayError = isActiveDateLoaded ? dayError : null
  const activeCurrentSubmission = isActiveDateLoaded ? currentSubmission : null
  const activeDateSubmissions = isActiveDateLoaded ? dateSubmissions : []
  const activeDateCorrections = isActiveDateLoaded ? dateCorrections : []
  const activeCurrentCorrection = isActiveDateLoaded ? currentCorrection : null
  const activeSubmissionStatusError = isActiveDateLoaded ? submissionStatusError : null
  const activeCorrectionsStatusError = isActiveDateLoaded ? correctionsStatusError : null
  const activeSessionsLoadError = isActiveDateLoaded ? sessionsLoadError : null
  const activeSubmissionStatusUnknown = isActiveDateLoaded && isSubmissionStatusUnknown

  const hasPendingCorrection = useMemo(() => {
    return activeCurrentCorrection && activeCurrentCorrection.status === 'PENDING'
  }, [activeCurrentCorrection])

  const hasRejectedCorrection = useMemo(() => {
    return activeCurrentCorrection && activeCurrentCorrection.status === 'REJECTED'
  }, [activeCurrentCorrection])

  const resolveTimezoneForDate = useCallback(
    (dateStr) => {
      return resolveCompanyTimezoneForDate(dateStr, {
        companySettings,
        timezoneSchedule,
        defaultTimezone: null,
      })
    },
    [companySettings, timezoneSchedule]
  )

  const resolvedSelectedTimezone = useMemo(
    () => resolveTimezoneForDate(selectedDate),
    [resolveTimezoneForDate, selectedDate]
  )

  const activeCompanyTimezone = useMemo(() => {
    if (isLoadingCompanySettings || timezoneConfigError) return null
    if (isValidTimesheetTimezone(companySettings?.company_timezone)) {
      return companySettings.company_timezone.trim()
    }
    return null
  }, [isLoadingCompanySettings, timezoneConfigError, companySettings])

  const effectiveSelectedTimezone = useMemo(() => {
    if (isLoadingCompanySettings) return null
    if (resolvedSelectedTimezone) return resolvedSelectedTimezone
    const firstSegTz = activeDayViewData?.segments?.find((s) =>
      isValidTimesheetTimezone(s?.timezone_name)
    )?.timezone_name
    if (firstSegTz) return firstSegTz.trim()
    return null
  }, [isLoadingCompanySettings, resolvedSelectedTimezone, activeDayViewData?.segments])

  const isCompanyTimezoneUnavailable =
    isLoadingCompanySettings || Boolean(timezoneConfigError) || !resolvedSelectedTimezone

  // Day lock status: locked when submitted or approved (TS-D-49)
  const isDayLocked = useMemo(() => {
    if (!activeCurrentSubmission) return false
    return activeCurrentSubmission.status === 'SUBMITTED' || activeCurrentSubmission.status === 'APPROVED'
  }, [activeCurrentSubmission])

  const isDayFormDisabled =
    isDayStatusPending ||
    isCompanyTimezoneUnavailable ||
    activeSubmissionStatusUnknown ||
    Boolean(activeDayError) ||
    Boolean(activeSessionsLoadError)
  const isDayEditBlocked = isDayLocked || isDayFormDisabled
  const isCorrectionActionBlocked =
    isDayStatusPending ||
    isCompanyTimezoneUnavailable ||
    Boolean(activeCorrectionsStatusError) ||
    activeSubmissionStatusUnknown ||
    Boolean(activeDayError)

  // Weekly Summary State (from API GET /timesheet/week/)
  const [weeklyData, setWeeklyData] = useState(null)
  const [isLoadingWeek, setIsLoadingWeek] = useState(false)
  const [weekError, setWeekError] = useState(null)

  // TL Approvals Queue & Reconciliations State
  const [approvalQueue, setApprovalQueue] = useState([])
  const [pendingReconciliations, setPendingReconciliations] = useState([])
  const [isDesigneeReviewer, setIsDesigneeReviewer] = useState(false)
  const [userNamesById, setUserNamesById] = useState({})
  const [isLoadingQueue, setIsLoadingQueue] = useState(false)
  const [queueError, setQueueError] = useState(null)
  const [isDecidingSubmission, setIsDecidingSubmission] = useState(false)
  const isDecidingRef = useRef(false)
  const queueRequestSeqRef = useRef(0)
  const [decisionError, setDecisionError] = useState(null)

  const canAccessApprovals = isTL || isCEO || isDesigneeReviewer

  // Actions & Feedbacks
  const [isSavingSession, setIsSavingSession] = useState(false)
  const [editingSessionId, setEditingSessionId] = useState(null)
  const [editingTaskName, setEditingTaskName] = useState('')
  const [editingOriginalMeta, setEditingOriginalMeta] = useState(null)
  const [formError, setFormError] = useState(null)
  const [formSuccess, setFormSuccess] = useState(null)
  const [deletingSessionId, setDeletingSessionId] = useState(null)
  const [isCorrectionModalOpen, setIsCorrectionModalOpen] = useState(false)
  const [correctionModalDate, setCorrectionModalDate] = useState('')
  const [prevSelectedDate, setPrevSelectedDate] = useState(selectedDate)

  const selectedDateRef = useRef(selectedDate)
  const isCorrectionActionBlockedRef = useRef(isCorrectionActionBlocked)
  const viewRef = useRef(view)
  const serverTodayRef = useRef(serverToday)
  const isLoadingDayRef = useRef(isLoadingDay)
  const isSavingSessionRef = useRef(isSavingSession)
  const deletingSessionIdRef = useRef(deletingSessionId)
  const approvalQueueRef = useRef(approvalQueue)
  const pendingReconciliationsRef = useRef(pendingReconciliations)
  useEffect(() => {
    selectedDateRef.current = selectedDate
    isCorrectionActionBlockedRef.current = isCorrectionActionBlocked
    viewRef.current = view
    serverTodayRef.current = serverToday
    isLoadingDayRef.current = isLoadingDay
    isSavingSessionRef.current = isSavingSession
    deletingSessionIdRef.current = deletingSessionId
    approvalQueueRef.current = approvalQueue
    pendingReconciliationsRef.current = pendingReconciliations
  }, [
    selectedDate,
    isCorrectionActionBlocked,
    view,
    serverToday,
    isLoadingDay,
    isSavingSession,
    deletingSessionId,
    approvalQueue,
    pendingReconciliations,
  ])

  if (selectedDate !== prevSelectedDate) {
    setPrevSelectedDate(selectedDate)
    setLoadedDayDate('')
    setDayViewData({ date: selectedDate, total_minutes: 0, segments: [], budget: null })
    setDayError(null)
    setCurrentSubmission(null)
    setDateSubmissions([])
    setDateCorrections([])
    setCurrentCorrection(null)
    setAllSessions([])
    setSubmissionStatusError(null)
    setIsSubmissionStatusUnknown(false)
    setCorrectionsStatusError(null)
    setSessionsLoadError(null)
    setEditingSessionId(null)
    setEditingTaskName('')
    setEditingOriginalMeta(null)
    setFormError(null)
    setFormSuccess(null)
    setIsCorrectionModalOpen(false)
    setCorrectionModalDate('')
  }

  if (normalizedUserRole !== prevUserRole) {
    setPrevUserRole(normalizedUserRole)
    setEntryCategory(getDefaultTimesheetCategory(normalizedUserRole))
    setSelectedProjectId('')
    setSelectedTaskId('')
    setAvailableTasks([])
    setEditingSessionId(null)
    setEditingTaskName('')
    setEditingOriginalMeta(null)
  }

  const [companyDateTick, setCompanyDateTick] = useState(0)

  // 1. Fetch company-local today + company settings + B-9 timezone schedule (HR/CEO)
  const loadCompanyDate = useCallback(() => {
    setCompanyDateError(null)
    setTimezoneConfigError(null)
    setIsLoadingCompanySettings(true)
    setCompanyDateTick((t) => t + 1)
  }, [])

  useEffect(() => {
    let isMounted = true
    const reqSeq = ++companyConfigReqSeqRef.current
    const settingsPromise =
      typeof timesheetApi?.getCompanySettings === 'function'
        ? timesheetApi
            .getCompanySettings()
            .then((settingsData) => ({ ok: true, data: settingsData }))
            .catch((err) => ({ ok: false, error: err }))
        : Promise.resolve({
            ok: false,
            error: new Error('Company settings API is unavailable.'),
          })

    const schedulePromise =
      (isHR || isCEO) && typeof timesheetApi?.getTimezoneSchedule === 'function'
        ? timesheetApi.getTimezoneSchedule().catch(() => [])
        : Promise.resolve([])

    Promise.all([
      timesheetApi
        .getEmployeeDashboard()
        .then((data) => ({ ok: true, data }))
        .catch((err) => ({ ok: false, error: err })),
      settingsPromise,
      schedulePromise,
    ]).then(([dashRes, settingsRes, scheduleRes]) => {
      if (!isMounted || reqSeq !== companyConfigReqSeqRef.current) return

      setIsLoadingCompanySettings(false)

      if (!settingsRes.ok) {
        setCompanySettings(null)
        setTimezoneConfigError(
          getTimesheetErrorMessage(
            settingsRes.error,
            'Could not load company timezone settings. Please refresh.'
          )
        )
      } else if (!isValidTimesheetTimezone(settingsRes.data?.company_timezone)) {
        setCompanySettings(settingsRes.data || null)
        setTimezoneConfigError(
          'Company timezone configuration is missing or invalid. Please contact CEO or retry.'
        )
      } else {
        setCompanySettings(settingsRes.data)
        setTimezoneConfigError(null)
      }

      const validSchedule = Array.isArray(scheduleRes) ? scheduleRes : []
      setTimezoneSchedule(validSchedule)

      if (dashRes.ok && dashRes.data?.date) {
        setServerToday(dashRes.data.date)
        setSelectedDate((prev) => prev || dashRes.data.date)
        const resolvedTzForDash = resolveCompanyTimezoneForDate(dashRes.data.date, {
          companySettings: settingsRes.ok ? settingsRes.data : null,
          timezoneSchedule: validSchedule,
          defaultTimezone: null,
        })
        if (resolvedTzForDash) {
          companyDateObservedKeyRef.current = getDateKeyInTimezone(
            new Date().toISOString(),
            resolvedTzForDash
          )
        }
      } else if (!dashRes.ok) {
        console.warn('Could not fetch company date from employee dashboard:', dashRes.error)
        setCompanyDateError(getTimesheetErrorMessage(dashRes.error, 'Could not load company date from server.'))
      } else {
        setCompanyDateError('Company date was missing in dashboard response.')
      }
    })

    return () => {
      isMounted = false
      companyConfigReqSeqRef.current += 1
    }
  }, [companyDateTick, isHR, isCEO])

  // 2. Fetch paginated Projects where user is an active member (TS-D-54, P1-B; same membership check for HR PROJECT logging per Contract §2)
  const loadProjects = useCallback(async () => {
    if (isCEO) {
      setUserProjects([])
      return
    }
    setIsLoadingProjects(true)
    try {
      const list = await fetchAllPaginatedProjects(projectsApi)
      const candidateProjects = list.filter((p) => p.status !== 'ARCHIVED' && p.status !== 'CANCELLED')

      // Check active membership uniformly across EMPLOYEE, TL, and HR (TS-D-54, P1-B)
      const memberChecks = await Promise.all(
        candidateProjects.map(async (p) => {
          if (typeof p.is_member === 'boolean') {
            return p.is_member
          }
          let members = p.members
          if (!Array.isArray(members) && projectsApi.getMembers) {
            try {
              members = await fetchAllPaginatedMembers(projectsApi, p.id)
            } catch {
              members = []
            }
          }
          return isActiveProjectMember(p, currentUser, members)
        })
      )

      const memberProjects = candidateProjects.filter((_, idx) => memberChecks[idx])
      setUserProjects(memberProjects)
      setSelectedProjectId((prevProj) => {
        if (!prevProj) return ''
        if (memberProjects.some((p) => String(p.id) === String(prevProj))) return prevProj
        const isPreservedEdit =
          Boolean(editingOriginalMeta) &&
          editingOriginalMeta.category === 'PROJECT' &&
          String(editingOriginalMeta.projectId) === String(prevProj)
        return isPreservedEdit ? prevProj : ''
      })
    } catch (err) {
      console.error('Failed to load projects for timesheet', err)
      setUserProjects([])
    } finally {
      setIsLoadingProjects(false)
    }
  }, [currentUser, isCEO, editingOriginalMeta])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadProjects()
  }, [loadProjects])

  // 3. Fetch paginated Tasks by eligible status (TODO, IN_PROGRESS, BLOCKED) (TS-D-96, P1-B)
  useEffect(() => {
    const reqId = ++tasksRequestSeqRef.current
    if (isCEO || entryCategory !== 'PROJECT' || !selectedProjectId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setAvailableTasks([])
      setSelectedTaskId('')
      setIsLoadingTasks(false)
      return undefined
    }

    let isMounted = true
    setIsLoadingTasks(true)
    fetchEligibleTasksForProject(projectsApi, selectedProjectId, currentUser)
      .then((myTasks) => {
        if (!isMounted || reqId !== tasksRequestSeqRef.current) return
        setAvailableTasks(myTasks)
        setSelectedTaskId((prevTaskId) => {
          if (!prevTaskId) return ''
          if (myTasks.some((t) => String(t.id) === String(prevTaskId))) {
            return prevTaskId
          }
          const isPreservedHistoricalTask =
            Boolean(editingOriginalMeta) &&
            editingOriginalMeta.category === 'PROJECT' &&
            String(editingOriginalMeta.projectId) === String(selectedProjectId) &&
            String(editingOriginalMeta.taskId) === String(prevTaskId)
          return isPreservedHistoricalTask ? prevTaskId : ''
        })
      })
      .catch((err) => {
        if (!isMounted || reqId !== tasksRequestSeqRef.current) return
        console.error('Failed to load project tasks', err)
        setAvailableTasks([])
      })
      .finally(() => {
        if (isMounted && reqId === tasksRequestSeqRef.current) {
          setIsLoadingTasks(false)
        }
      })

    return () => {
      isMounted = false
    }
  }, [selectedProjectId, entryCategory, currentUser, isCEO, editingOriginalMeta])

  // 4. Fetch Day View segments, submissions, corrections & full sessions for selected date
  const fetchDayData = useCallback(async (dateStr, preserveFeedback = false) => {
    const reqSeq = ++dayRequestSeqRef.current
    const isDateChange = lastRequestedDayDateRef.current !== dateStr
    lastRequestedDayDateRef.current = dateStr

    setIsLoadingDay(true)
    setDayError(null)
    if (!preserveFeedback) {
      setSubmissionFeedback(null)
    }

    // Clear prior date state immediately on date switch so previous date status cannot leak while loading
    if (isDateChange) {
      setDayViewData({ date: dateStr, total_minutes: 0, segments: [], budget: null })
      setCurrentSubmission(null)
      setDateSubmissions([])
      setDateCorrections([])
      setCurrentCorrection(null)
      setAllSessions([])
      setSubmissionStatusError(null)
      setIsSubmissionStatusUnknown(false)
      setCorrectionsStatusError(null)
      setSessionsLoadError(null)
      setEditingSessionId(null)
      setEditingOriginalMeta(null)
      setFormError(null)
    }

    const hasOwnSubmissionsApi = typeof timesheetApi?.getOwnSubmissions === 'function'
    const hasCorrectionsApi = canSubmitTimesheet && typeof timesheetApi?.getCorrections === 'function'
    const hasSessionsApi = typeof timesheetApi?.getSessions === 'function'

    try {
      const [dayResult, subsResult, corrsResult, sessionsResult] = await Promise.allSettled([
        timesheetApi.getDayView(dateStr),
        hasOwnSubmissionsApi ? timesheetApi.getOwnSubmissions(dateStr) : Promise.resolve([]),
        hasCorrectionsApi ? timesheetApi.getCorrections({ local_date: dateStr }) : Promise.resolve([]),
        hasSessionsApi ? timesheetApi.getSessions() : Promise.resolve([]),
      ])

      if (!isMountedRef.current || reqSeq !== dayRequestSeqRef.current) return

      setLoadedDayDate(dateStr)

      let dayHealthy = false
      if (dayResult.status === 'fulfilled') {
        setDayViewData(dayResult.value || { date: dateStr, total_minutes: 0, segments: [], budget: null })
        setDayError(null)
        dayHealthy = true
      } else {
        const mappedDayErr = mapTimesheetApiError(dayResult.reason, 'Failed to load day timesheet.')
        setDayError(mappedDayErr.message)
        setDayViewData({ date: dateStr, total_minutes: 0, segments: [], budget: null })
        setEditingSessionId(null)
        setEditingOriginalMeta(null)
      }

      let subsHealthy = false
      if (subsResult.status === 'fulfilled') {
        const subList = hasOwnSubmissionsApi ? normalizeListResponse(subsResult.value) : []
        if (subList === null) {
          setSubmissionStatusError('Unable to verify submission status due to an invalid server response.')
          setIsSubmissionStatusUnknown(true)
          setDateSubmissions([])
          setCurrentSubmission(null)
          setEditingSessionId(null)
          setEditingOriginalMeta(null)
        } else {
          setSubmissionStatusError(null)
          setIsSubmissionStatusUnknown(false)
          setDateSubmissions(subList)
          const latestSub = subList.length > 0 ? subList[subList.length - 1] : null
          setCurrentSubmission(latestSub)
          subsHealthy = true
        }
      } else {
        console.warn('Could not load own submissions for date', subsResult.reason)
        const mappedSubErr = mapTimesheetApiError(
          subsResult.reason,
          'Could not verify timesheet submission status for this date.'
        )
        setSubmissionStatusError(mappedSubErr.message)
        setIsSubmissionStatusUnknown(true)
        setDateSubmissions([])
        setCurrentSubmission(null)
        setEditingSessionId(null)
        setEditingOriginalMeta(null)
      }

      if (corrsResult.status === 'fulfilled') {
        const rawCorrs = hasCorrectionsApi ? normalizeListResponse(corrsResult.value) : []
        if (rawCorrs === null) {
          setCorrectionsStatusError('Unable to load correction requests due to an invalid server response.')
          setDateCorrections([])
          setCurrentCorrection(null)
        } else {
          setCorrectionsStatusError(null)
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
        }
      } else {
        console.warn('Could not load corrections for date', corrsResult.reason)
        const mappedCorrErr = mapTimesheetApiError(
          corrsResult.reason,
          'Could not load correction requests for this date.'
        )
        setCorrectionsStatusError(mappedCorrErr.message)
        setDateCorrections([])
        setCurrentCorrection(null)
      }

      let sessionsHealthy = false
      if (sessionsResult.status === 'fulfilled') {
        const sessList = hasSessionsApi ? normalizeListResponse(sessionsResult.value) : []
        if (sessList === null) {
          setSessionsLoadError('Unable to load session history due to an invalid server response.')
          setAllSessions([])
          setEditingSessionId(null)
          setEditingOriginalMeta(null)
        } else {
          setSessionsLoadError(null)
          setAllSessions(sessList)
          sessionsHealthy = true
        }
      } else {
        console.warn('Could not load full sessions for validation', sessionsResult.reason)
        const mappedSessErr = mapTimesheetApiError(
          sessionsResult.reason,
          'Could not load session history for overlap and 24h cap verification.'
        )
        setSessionsLoadError(mappedSessErr.message)
        setAllSessions([])
        setEditingSessionId(null)
        setEditingOriginalMeta(null)
      }

      if (dayHealthy && subsHealthy && sessionsHealthy) {
        setFormError(null)
      }
    } catch (err) {
      if (!isMountedRef.current || reqSeq !== dayRequestSeqRef.current) return
      const mapped = mapTimesheetApiError(err, 'Failed to load day timesheet')
      setLoadedDayDate(dateStr)
      setDayError(mapped.message)
      setDayViewData({ date: dateStr, total_minutes: 0, segments: [], budget: null })
      setIsSubmissionStatusUnknown(true)
      setSubmissionStatusError(mapped.message)
      setCorrectionsStatusError(null)
      setSessionsLoadError(null)
      setCurrentSubmission(null)
      setDateSubmissions([])
      setAllSessions([])
      setDateCorrections([])
      setCurrentCorrection(null)
    } finally {
      if (isMountedRef.current && reqSeq === dayRequestSeqRef.current) {
        setIsLoadingDay(false)
      }
    }
  }, [canSubmitTimesheet, currentUser, isTL])

  // 5. Fetch Weekly Summary for selected date (with request sequence guard + error visibility)
  const fetchWeekData = useCallback(async (dateStr) => {
    const reqSeq = ++weekRequestSeqRef.current
    setIsLoadingWeek(true)
    setWeekError(null)
    try {
      const data = await timesheetApi.getWeeklySummary(dateStr)
      if (reqSeq !== weekRequestSeqRef.current) return
      setWeeklyData(data)
    } catch (err) {
      if (reqSeq !== weekRequestSeqRef.current) return
      console.warn('Could not load weekly summary', err)
      setWeeklyData(null)
      setWeekError(getTimesheetErrorMessage(err, 'Failed to load weekly summary.'))
    } finally {
      if (reqSeq === weekRequestSeqRef.current) {
        setIsLoadingWeek(false)
      }
    }
  }, [])

  // 6. Fetch Approvals Queue for TL, CEO & confirmed non-TL designee reviewers
  const loadApprovalQueue = useCallback(async () => {
    if (!canAccessApprovals) return
    const reqSeq = ++queueRequestSeqRef.current
    setIsLoadingQueue(true)
    setQueueError(null)
    try {
      let correctionsErr = null
      const [submissionsRes, correctionsRes, reconciliationsRes, usersList] = await Promise.all([
        isTL || isCEO
          ? timesheetApi.getApprovalQueue()
          : (typeof timesheetApi.getApprovalQueue === 'function'
              ? timesheetApi.getApprovalQueue().catch(() => [])
              : Promise.resolve([])),
        (isTL || isCEO) && typeof timesheetApi.getCorrections === 'function'
          ? timesheetApi.getCorrections({ status: 'PENDING' }).catch((err) => {
              console.warn('Failed to load corrections queue:', err)
              correctionsErr = err
              return null
            })
          : Promise.resolve([]),
        (isTL || isDesigneeReviewer) && !isCEO && typeof timesheetApi.getReconciliations === 'function'
          ? timesheetApi.getReconciliations().catch((err) => {
              console.warn('Failed to load reconciliations queue:', err)
              return []
            })
          : Promise.resolve([]),
        (isTL || isCEO || isDesigneeReviewer)
          ? fetchAllEmployeesForLookup().catch(() => [])
          : Promise.resolve([]),
      ])

      if (reqSeq !== queueRequestSeqRef.current) return

      const subs = Array.isArray(submissionsRes) ? submissionsRes : (submissionsRes?.results || [])
      const rawCorrs = Array.isArray(correctionsRes)
        ? correctionsRes
        : (correctionsRes?.results || [])

      const usersById = {}
      const namesMap = {}
      usersList.forEach((u) => {
        if (u?.id != null) {
          const key = String(u.id)
          usersById[key] = u
          const display = getContractEmployeeDisplayName(u)
          if (display) {
            namesMap[key] = display
          }
        }
      })

      let visibleSubs = subs

      if (isCEO) {
        let ceoApiRecord = currentUser?.id != null ? usersById[String(currentUser.id)] : null
        if (!ceoApiRecord && currentUser?.id != null && typeof getEmployeeById === 'function') {
          const fetchedCeo = await getEmployeeById(currentUser.id).catch(() => null)
          if (reqSeq !== queueRequestSeqRef.current) return
          if (
            fetchedCeo &&
            typeof fetchedCeo === 'object' &&
            fetchedCeo.id != null &&
            String(fetchedCeo.id) === String(currentUser.id)
          ) {
            const key = String(fetchedCeo.id)
            usersById[key] = fetchedCeo
            const display = getContractEmployeeDisplayName(fetchedCeo)
            if (display) {
              namesMap[key] = display
            }
            ceoApiRecord = fetchedCeo
          }
        }

        const ceoRole = String(ceoApiRecord?.role || '').trim().toUpperCase()
        const isCeoVerifiedActive = Boolean(
          ceoApiRecord &&
            String(ceoApiRecord.id) === String(currentUser?.id) &&
            ceoRole === 'CEO' &&
            ceoApiRecord.is_active === true &&
            currentUser?.is_active !== false
        )

        if (!isCeoVerifiedActive) {
          visibleSubs = []
        }
      }

      const pendingCorrs = rawCorrs.map((c) => {
        const backendStatus = c?.status
        const isPendingCorrection = String(backendStatus || '').toUpperCase() === 'PENDING'
        return {
          ...c,
          isCorrection: true,
          backendStatus,
          status: isPendingCorrection ? 'CORRECTION_PENDING' : backendStatus,
          segments: c?.entries || c?.segments || [],
        }
      })

      const rawRecs = Array.isArray(reconciliationsRes) ? reconciliationsRes : (reconciliationsRes?.results || [])
      const pendingRecs = isCEO ? [] : rawRecs

      setApprovalQueue([...visibleSubs, ...pendingCorrs])
      setPendingReconciliations(pendingRecs)
      setUserNamesById(namesMap)
      if (correctionsErr) {
        const corrMapped = mapTimesheetApiError(correctionsErr, 'Failed to load pending corrections queue')
        setQueueError(corrMapped.message)
      }
    } catch (err) {
      if (reqSeq !== queueRequestSeqRef.current) return
      console.warn('Failed to load approval queue:', err)
      const mapped = mapTimesheetApiError(err, 'Failed to load approvals queue')
      setQueueError(mapped.message)
      setApprovalQueue([])
      setPendingReconciliations([])
    } finally {
      if (reqSeq === queueRequestSeqRef.current) {
        setIsLoadingQueue(false)
      }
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

  // Refresh Day View on visibility/focus restore and handle company-local date rollover (F5)
  const refreshDayOnResume = useCallback(
    async ({ bypassDebounce = false } = {}) => {
      if (!isMountedRef.current) return
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      if (viewRef.current !== 'day' || !selectedDateRef.current) return
      if (
        isLoadingDayRef.current ||
        isSubmittingDayRef.current ||
        isSavingSessionRef.current ||
        deletingSessionIdRef.current != null ||
        isWithdrawingCorrectionRef.current
      ) {
        return
      }
      const now = Date.now()
      if (isResumeRefreshingRef.current) return
      if (!bypassDebounce && now - lastResumeRefreshAtRef.current < 100) return

      isResumeRefreshingRef.current = true
      lastResumeRefreshAtRef.current = now
      const startSeq = dayRequestSeqRef.current
      const startSelectedDate = selectedDateRef.current
      const prevServerToday = serverTodayRef.current

      try {
        let nextServerToday = prevServerToday
        if (typeof timesheetApi?.getEmployeeDashboard === 'function') {
          try {
            const dashData = await timesheetApi.getEmployeeDashboard()
            if (!isMountedRef.current) return
            if (dashData?.date && isValidIsoDate(dashData.date)) {
              nextServerToday = dashData.date
              setServerToday(dashData.date)
              setCompanyDateError(null)
              const dashTz = resolveTimezoneForDate(dashData.date)
              if (dashTz) {
                companyDateObservedKeyRef.current = getDateKeyInTimezone(
                  new Date().toISOString(),
                  dashTz
                )
              }
            }
          } catch (err) {
            if (!isMountedRef.current) return
            console.warn('Could not refresh company date on resume:', err)
          }
        }

        if (!isMountedRef.current) return
        if (dayRequestSeqRef.current !== startSeq || selectedDateRef.current !== startSelectedDate) {
          return
        }

        if (
          prevServerToday &&
          nextServerToday &&
          nextServerToday !== prevServerToday &&
          startSelectedDate === prevServerToday
        ) {
          setSelectedDate(nextServerToday)
          return
        }

        await fetchDayData(startSelectedDate, true)
      } finally {
        isResumeRefreshingRef.current = false
      }
    },
    [fetchDayData, resolveTimezoneForDate]
  )

  useEffect(() => {
    if (typeof window === 'undefined') return undefined

    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        void refreshDayOnResume()
      }
    }
    const handleWindowFocus = () => {
      void refreshDayOnResume()
    }

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange)
    }
    window.addEventListener('focus', handleWindowFocus)
    return () => {
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange)
      }
      window.removeEventListener('focus', handleWindowFocus)
    }
  }, [refreshDayOnResume])

  useEffect(() => {
    if (view !== 'day' || !serverToday) return undefined
    const tz = resolveTimezoneForDate(serverToday)
    if (!isValidTimesheetTimezone(tz)) return undefined

    const nowMs = Date.now()
    const currentClockDate = getDateKeyInTimezone(new Date(nowMs).toISOString(), tz)
    if (!isValidIsoDate(currentClockDate)) return undefined

    const nextClockDate = addDaysToIsoDate(currentClockDate, 1)
    if (!nextClockDate) return undefined
    const nextTz = resolveTimezoneForDate(nextClockDate) || tz
    let nextMidnight = resolveZonedDateTime(nextClockDate, '00:00', nextTz)
    if (!nextMidnight.valid) {
      nextMidnight = resolveZonedDateTime(nextClockDate, '01:00', nextTz)
    }
    if (!nextMidnight.valid || !Number.isFinite(nextMidnight.epochMs)) return undefined

    const delayMs = Math.min(2147483000, Math.max(50, nextMidnight.epochMs - nowMs + 50))
    const timerId = window.setTimeout(() => {
      if (!isMountedRef.current) return
      const rolledClockDate = getDateKeyInTimezone(new Date().toISOString(), nextTz)
      if (
        rolledClockDate &&
        companyDateObservedKeyRef.current &&
        rolledClockDate !== companyDateObservedKeyRef.current
      ) {
        void refreshDayOnResume({ bypassDebounce: true })
      }
    }, delayMs)

    return () => window.clearTimeout(timerId)
  }, [view, serverToday, resolveTimezoneForDate, refreshDayOnResume])

  // Initial load of approval queue for badge count if user is TL, CEO, or confirmed designee
  useEffect(() => {
    if (canAccessApprovals) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      void loadApprovalQueue()
    }
  }, [canAccessApprovals, loadApprovalQueue])

  // Detect whether a non-TL employee has any decidable reconciliation via backend can_decide (F2)
  useEffect(() => {
    if (isTL || isCEO || isHR || typeof timesheetApi.getReconciliations !== 'function') return
    let isMounted = true
    timesheetApi
      .getReconciliations()
      .then((res) => {
        if (!isMounted) return
        const raw = Array.isArray(res) ? res : (res?.results || [])
        const hasDecidableReconciliation = raw.some((r) => canDecideTimesheetReviewItem(r))
        if (hasDecidableReconciliation) {
          setIsDesigneeReviewer(true)
          setPendingReconciliations(raw)
        } else {
          setIsDesigneeReviewer(false)
          setPendingReconciliations([])
        }
      })
      .catch(() => {
        // Leave standard employee view untouched if unavailable
      })
    return () => {
      isMounted = false
    }
  }, [isTL, isCEO, isHR, currentUser])

  // Overnight-aware & DST-aware session window resolved in company timezone (P0-A, P0-C, TS-D-89, TS-D-106)
  const sessionWindow = useMemo(() => {
    if (!selectedDate || !startTime || !endTime) {
      return { valid: false, error: null, durationMinutes: 0 }
    }
    return resolveTimesheetSessionWindow({
      dateStr: selectedDate,
      startTime,
      endTime,
      resolveTimezoneForDate,
    })
  }, [selectedDate, startTime, endTime, resolveTimezoneForDate])

  const liveDurationMinutes = sessionWindow.valid ? sessionWindow.durationMinutes : 0

  const handleResetForm = (clearSuccess = true) => {
    setEntryCategory(getDefaultTimesheetCategory(currentUser?.role))
    setStartTime('')
    setEndTime('')
    setSelectedProjectId('')
    setSelectedTaskId('')
    setAvailableTasks([])
    setFormDescription('')
    setEditingSessionId(null)
    setEditingTaskName('')
    setEditingOriginalMeta(null)
    setFormError(null)
    if (clearSuccess) {
      setFormSuccess(null)
    }
  }

  // Start editing an existing session on unlocked day (H-03)
  const handleStartEditSession = (card) => {
    if (!card || isDayEditBlocked) return
    const sessId = card.sessionId || card.id || card.session_id
    if (!sessId) return

    setFormError(null)
    setFormSuccess(null)

    const startZone = resolveTimezoneForDate(selectedDate) || card.timezone_name || effectiveSelectedTimezone
    if (!isValidTimesheetTimezone(startZone)) {
      setFormError('Company timezone configuration is unavailable or invalid. Please refresh settings.')
      return
    }
    const fullSession = allSessions.find((s) => String(s?.id) === String(sessId))
    const useFullOvernight =
      fullSession &&
      fullSession.start_at &&
      fullSession.end_at &&
      getDateKeyInTimezone(fullSession.start_at, startZone) === selectedDate

    const startIso = useFullOvernight ? fullSession.start_at : (card.startIso || card.start_at || card.start_instant)
    const endIso = useFullOvernight ? fullSession.end_at : (card.endIso || card.end_at || card.end_instant)
    const endDateKey = getDateKeyInTimezone(endIso, startZone) || selectedDate
    const endZone = resolveTimezoneForDate(endDateKey) || startZone

    const startParts = getTimePartsInTimezone(startIso, startZone)
    const endParts = getTimePartsInTimezone(endIso, endZone)

    const rawCategory = String(card.category || 'PROJECT').trim().toUpperCase()
    const editCategory = isTimesheetCategoryAllowedForRole(currentUser?.role, rawCategory)
      ? rawCategory
      : getDefaultTimesheetCategory(currentUser?.role)

    const rawProjId =
      editCategory === 'PROJECT'
        ? (card.project_id ?? card.project?.id ?? (typeof card.project === 'number' ? card.project : null))
        : null
    const rawTaskId =
      editCategory === 'PROJECT'
        ? (card.task_id ?? card.task?.id ?? (typeof card.task === 'number' ? card.task : null))
        : null

    const projStr = rawProjId != null ? String(rawProjId) : ''
    const taskStr = rawTaskId != null ? String(rawTaskId) : ''

    setEditingSessionId(sessId)
    setEntryCategory(editCategory)
    setSelectedProjectId(projStr)
    setSelectedTaskId(taskStr)
    setEditingTaskName(editCategory === 'PROJECT' ? (card.task_name || card.task?.title || card.task?.name || '') : '')
    setEditingOriginalMeta({ category: editCategory, projectId: projStr, taskId: taskStr })
    setStartTime(startParts?.hhmm || '')
    setEndTime(endParts?.hhmm || '')
    setFormDescription(card.description || card.notes || card.summary || '')

    if (editCategory === 'PROJECT' && rawProjId == null) {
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
    if (isDayLocked) {
      setFormError('This timesheet day is locked and cannot be modified.')
      return
    }
    if (isDayFormDisabled) {
      setFormError('Day or submission status could not be verified. Please wait or retry before logging or editing time.')
      return
    }

    // Future date validation using company date from backend (M-04, D-47)
    if (!serverToday) {
      setFormError('Company date is unavailable from server. Please refresh before logging time.')
      return
    }
    if (timezoneConfigError || !resolveTimezoneForDate(selectedDate)) {
      setFormError(
        timezoneConfigError ||
          'Company timezone configuration is unavailable or invalid. Please refresh settings.'
      )
      return
    }
    if (!startTime || !endTime) {
      setFormError('Both Start Time and End Time are required.')
      return
    }
    if (!sessionWindow.valid) {
      setFormError(sessionWindow.error || 'End time must be after start time.')
      return
    }
    if (selectedDate > serverToday || (sessionWindow.day2Minutes > 0 && sessionWindow.endDate > serverToday)) {
      setFormError('Cannot log time in advance (future dates prohibited).')
      return
    }

    // Check overlap on actual captured instants (TS-D-107, TS-D-108) without shifting timestamps
    const comparisonIntervals = []
    const seenSessionKeys = new Set()
    for (const s of allSessions) {
      if (!s || (editingSessionId != null && String(s.id) === String(editingSessionId))) continue
      if (s.start_at && s.end_at) {
        if (s.id != null) seenSessionKeys.add(String(s.id))
        comparisonIntervals.push({ startIso: s.start_at, endIso: s.end_at })
      }
    }
    for (const seg of activeDayViewData?.segments || []) {
      const segSessId = seg?.session_id ?? seg?.id
      if (editingSessionId != null && String(segSessId) === String(editingSessionId)) continue
      if (segSessId != null && seenSessionKeys.has(String(segSessId))) continue
      const sIso = seg?.start_at || seg?.start_instant
      const eIso = seg?.end_at || seg?.end_instant
      if (sIso && eIso) {
        comparisonIntervals.push({ startIso: sIso, endIso: eIso })
      }
    }

    const hasOverlap = comparisonIntervals.some(({ startIso, endIso }) =>
      doIntervalsOverlap(sessionWindow.startAt, sessionWindow.endAt, startIso, endIso)
    )
    if (hasOverlap) {
      setFormError(TIMESHEET_ERROR_MESSAGES.overlap)
      return
    }

    // Per-company-date 24h cap validation after overnight split (TS-D-51, TS-D-89, D-14)
    for (const [dateKey, addedMinutes] of Object.entries(sessionWindow.segmentsByDate)) {
      if (!addedMinutes || addedMinutes <= 0) continue
      let existingMinutesOnDate = 0
      if (allSessions.length > 0) {
        existingMinutesOnDate = allSessions.reduce((acc, s) => {
          if (!s || (editingSessionId != null && String(s.id) === String(editingSessionId))) return acc
          return acc + getSessionMinutesOnDate(s.start_at, s.end_at, dateKey, resolveTimezoneForDate)
        }, 0)
      } else if (dateKey === selectedDate) {
        existingMinutesOnDate = (activeDayViewData?.segments || []).reduce((acc, seg) => {
          const segSessId = seg?.session_id ?? seg?.id
          if (editingSessionId != null && String(segSessId) === String(editingSessionId)) return acc
          const mins =
            seg?.duration_minutes ??
            calculateMinutesFromInstants(seg?.start_at || seg?.start_instant, seg?.end_at || seg?.end_instant)
          return acc + (Number(mins) || 0)
        }, 0)
      }

      if (existingMinutesOnDate + addedMinutes > 1440) {
        setFormError(TIMESHEET_ERROR_MESSAGES.daily_cap)
        return
      }
    }

    // Explicit category & role-permission validation (no broad isPrivileged bypass; Contract §2, TS-D-54, TS-D-55, D-03)
    const resolvedCategory = isCEO ? 'EXECUTIVE_GOVERNANCE' : entryCategory
    if (!isTimesheetCategoryAllowedForRole(currentUser?.role, resolvedCategory)) {
      setFormError('Selected session category is not permitted for your role.')
      return
    }

    if (resolvedCategory === 'PROJECT') {
      if (!selectedProjectId) {
        setFormError('Please select a project.')
        return
      }
      const isPreservedEditProject = Boolean(
        editingSessionId &&
          editingOriginalMeta?.category === 'PROJECT' &&
          String(editingOriginalMeta.projectId) === String(selectedProjectId)
      )
      const isProjectEligible =
        isPreservedEditProject || userProjects.some((p) => String(p.id) === String(selectedProjectId))
      if (!isProjectEligible) {
        setSelectedProjectId('')
        setSelectedTaskId('')
        setAvailableTasks([])
        setFormError(TIMESHEET_ERROR_MESSAGES.not_an_active_member)
        return
      }
      if (!selectedTaskId) {
        setFormError('Please select an assigned task.')
        return
      }
      const isPreservedEditTask = Boolean(
        isPreservedEditProject && String(editingOriginalMeta.taskId) === String(selectedTaskId)
      )
      const isTaskEligible =
        isPreservedEditTask || availableTasks.some((t) => String(t.id) === String(selectedTaskId))
      if (!isTaskEligible) {
        setSelectedTaskId('')
        setFormError('Please select an eligible task assigned to you.')
        return
      }
    }

    const normalizedCategoryFields = normalizeCategorySessionFields(
      resolvedCategory,
      selectedProjectId,
      selectedTaskId
    )

    const payload = {
      ...normalizedCategoryFields,
      start_at: sessionWindow.startAt,
      end_at: sessionWindow.endAt,
      description: formDescription.trim(),
    }

    const saveDate = selectedDate
    const wasEditing = Boolean(editingSessionId && typeof timesheetApi.updateSession === 'function')
    setIsSavingSession(true)
    try {
      if (wasEditing) {
        await timesheetApi.updateSession(editingSessionId, payload)
      } else {
        await timesheetApi.createSession(payload)
      }
      if (!isMountedRef.current) return
      if (selectedDateRef.current === saveDate) {
        setFormSuccess(wasEditing ? 'Work session updated successfully.' : 'Work session logged successfully.')
        handleResetForm(false)
        await fetchDayData(saveDate)
      }
    } catch (err) {
      if (!isMountedRef.current || selectedDateRef.current !== saveDate) return
      setFormError(getTimesheetErrorMessage(err, 'Failed to save timesheet entry.'))
    } finally {
      if (isMountedRef.current) {
        setIsSavingSession(false)
      }
    }
  }

  // 7. Delete Session (DELETE /timesheet/sessions/{id}/)
  const handleDeleteSession = async (sessionId) => {
    if (!sessionId || isDayEditBlocked) return
    if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
      const confirmed = window.confirm('Are you sure you want to delete this work session?')
      if (!confirmed) return
    }
    const deleteDate = selectedDate
    setDeletingSessionId(sessionId)
    try {
      await timesheetApi.deleteSession(sessionId)
      if (!isMountedRef.current || selectedDateRef.current !== deleteDate) return
      await fetchDayData(deleteDate)
    } catch (err) {
      if (!isMountedRef.current || selectedDateRef.current !== deleteDate) return
      const mapped = mapTimesheetApiError(err, 'Failed to delete session.')
      setSubmissionFeedback({ type: 'error', message: mapped.message })
    } finally {
      if (isMountedRef.current) {
        setDeletingSessionId(null)
      }
    }
  }

  // 8. Submit Day's Timesheet (POST /timesheet/submissions/)
  const handleSubmitDay = async () => {
    if (!selectedDate || isSubmittingDayRef.current) return
    if (!canSubmitTimesheet) {
      setSubmissionFeedback({ type: 'error', message: 'HR and CEO roles cannot submit timesheets (G-10).' })
      return
    }
    if (isDayLocked) {
      setSubmissionFeedback({ type: 'error', message: 'This timesheet day has already been submitted or approved.' })
      return
    }
    if (isDayStatusPending || isCompanyTimezoneUnavailable || activeSubmissionStatusUnknown || activeDayError) {
      setSubmissionFeedback({
        type: 'error',
        message: 'Cannot submit timesheet while day or timezone status is loading or unavailable. Please retry first.',
      })
      return
    }
    if ((activeDayViewData?.total_minutes || 0) <= 0) {
      setSubmissionFeedback({ type: 'error', message: 'Cannot submit an empty day (TS-D-49). Please log at least one work session first.' })
      return
    }

    const submittedDate = selectedDate
    const reqSeq = ++dayRequestSeqRef.current
    isSubmittingDayRef.current = true
    setIsSubmittingDay(true)
    setSubmissionFeedback(null)
    try {
      const sub = await timesheetApi.submitDay(submittedDate)
      if (!isMountedRef.current || reqSeq !== dayRequestSeqRef.current) return
      setLoadedDayDate(submittedDate)
      setCurrentSubmission(sub)
      setSubmissionStatusError(null)
      setIsSubmissionStatusUnknown(false)
      setSubmissionFeedback({ type: 'success', message: 'Timesheet submitted successfully for reporting TL review.' })
      const hasOwnSubs = typeof timesheetApi?.getOwnSubmissions === 'function'
      const [dayRes, subsRes] = await Promise.allSettled([
        timesheetApi.getDayView(submittedDate),
        hasOwnSubs ? timesheetApi.getOwnSubmissions(submittedDate) : Promise.resolve([sub]),
      ])
      if (!isMountedRef.current || reqSeq !== dayRequestSeqRef.current) return
      if (dayRes.status === 'fulfilled' && dayRes.value) {
        setDayViewData(dayRes.value)
      } else if (dayRes.status === 'rejected') {
        console.warn('Could not refresh day view after submission', dayRes.reason)
      }
      if (subsRes.status === 'fulfilled') {
        const subList = hasOwnSubs ? normalizeListResponse(subsRes.value) : [sub]
        const resolvedSubs = subList && subList.length > 0 ? subList : [sub]
        setDateSubmissions(resolvedSubs)
        setCurrentSubmission(resolvedSubs[resolvedSubs.length - 1])
      } else {
        console.warn('Could not refresh submission status after submission', subsRes.reason)
        setDateSubmissions([sub])
        setCurrentSubmission(sub)
      }
    } catch (err) {
      if (!isMountedRef.current || reqSeq !== dayRequestSeqRef.current) return
      setSubmissionFeedback({
        type: 'error',
        message: getTimesheetErrorMessage(err, 'Failed to submit timesheet.'),
      })
    } finally {
      isSubmittingDayRef.current = false
      if (isMountedRef.current) {
        setIsSubmittingDay(false)
      }
    }
  }

  // Withdraw a pending post-approval correction (H-04)
  const handleWithdrawCorrection = async (correctionId) => {
    if (
      !correctionId ||
      typeof timesheetApi.withdrawCorrection !== 'function' ||
      isWithdrawingCorrection ||
      isWithdrawingCorrectionRef.current
    ) {
      return
    }
    if (isCorrectionActionBlocked) {
      setSubmissionFeedback({
        type: 'error',
        message: 'Cannot withdraw correction request while day or correction status is unavailable. Please retry.',
      })
      return
    }
    if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
      const confirmed = window.confirm('Are you sure you want to withdraw this pending correction request?')
      if (!confirmed) return
    }
    const withdrawDate = selectedDate
    isWithdrawingCorrectionRef.current = true
    setIsWithdrawingCorrection(true)
    setSubmissionFeedback(null)
    try {
      await timesheetApi.withdrawCorrection(correctionId)
      if (!isMountedRef.current || selectedDateRef.current !== withdrawDate) return
      setSubmissionFeedback({
        type: 'success',
        message: 'Correction request withdrawn successfully.',
      })
      await fetchDayData(withdrawDate, true)
    } catch (err) {
      if (!isMountedRef.current || selectedDateRef.current !== withdrawDate) return
      setSubmissionFeedback({
        type: 'error',
        message: getTimesheetErrorMessage(err, 'Failed to withdraw correction request.'),
      })
    } finally {
      isWithdrawingCorrectionRef.current = false
      if (isMountedRef.current) {
        setIsWithdrawingCorrection(false)
      }
    }
  }

  // 9. Decision Handlers (submissions, corrections, reconciliations)
  const buildDecisionHandlers = () =>
    createReviewDecisionHandlers({
      timesheetApiClient: timesheetApi,
      getIsDeciding: () => isDecidingRef.current,
      setIsDeciding: (value) => {
        isDecidingRef.current = value
      },
      setIsDecidingSubmission,
      setDecisionError,
      loadApprovalQueue,
      getApprovalQueueItems: () => approvalQueueRef.current,
      getPendingReconciliations: () => pendingReconciliationsRef.current,
      getIsMounted: () => isMountedRef.current,
    })

  const handleApproveSubmission = (submissionId, item) =>
    buildDecisionHandlers().handleApproveSubmission(submissionId, item)

  const handleRejectSubmission = (submissionId, reason, item) =>
    buildDecisionHandlers().handleRejectSubmission(submissionId, reason, item)

  const handleApproveReconciliation = (recId, rec) =>
    buildDecisionHandlers().handleApproveReconciliation(recId, rec)

  const handleRejectReconciliation = (recId, reason, rec) =>
    buildDecisionHandlers().handleRejectReconciliation(recId, reason, rec)

  const handleOpenCorrectionModal = () => {
    if (
      !canSubmitTimesheet ||
      isCorrectionActionBlocked ||
      activeCurrentSubmission?.status !== 'APPROVED' ||
      hasPendingCorrection
    ) {
      setSubmissionFeedback({
        type: 'error',
        message: 'Cannot request a timesheet correction while day or correction status is unavailable or ineligible.',
      })
      return
    }
    setCorrectionModalDate(selectedDate)
    setIsCorrectionModalOpen(true)
  }

  const handleCorrectionSuccess = (targetDate = correctionModalDate) => {
    if (!isMountedRef.current) return
    const currentSelectedDate = selectedDateRef.current
    const blocked = isCorrectionActionBlockedRef.current
    setIsCorrectionModalOpen(false)
    setCorrectionModalDate('')

    if (
      !canSubmitTimesheet ||
      blocked ||
      !currentSelectedDate ||
      (targetDate && targetDate !== currentSelectedDate)
    ) {
      setSubmissionFeedback({
        type: 'error',
        message: 'Correction status or selected date changed before completion. Please verify the selected date.',
      })
      return
    }

    setSubmissionFeedback({
      type: 'success',
      message: 'Post-approval correction submitted successfully (TS-D-93). Awaiting TL review.',
    })
    void fetchDayData(currentSelectedDate, true)
  }

  const moveDate = (amount) => {
    if (!selectedDate) return
    const nextIso = addDaysToIsoDate(selectedDate, view === 'week' ? amount * 7 : amount)
    if (nextIso) {
      setSelectedDate(nextIso)
    }
  }

  const goToToday = () => {
    if (serverToday) {
      setSelectedDate(serverToday)
    }
  }

  const totalQueueCount = approvalQueue.length + (!isCEO && (isTL || isDesigneeReviewer) ? pendingReconciliations.length : 0)

  const { dayName: currentDayName, dayNum: currentDayNum } = getCivilDayHeaderDetails(selectedDate)
  const weekDates = useMemo(() => getWeekDatesInCivilCalendar(selectedDate), [selectedDate])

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

        {(companyDateError || timezoneConfigError) && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-xs font-semibold text-red-700 shadow-sm">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
              <span>{companyDateError || timezoneConfigError}</span>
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

        {/* Informational Budget Warning Banners (TS-D-51, TS-D-90, L-02) */}
        {(() => {
          const budget = view === 'day' && !isCEO ? activeDayViewData?.budget : null
          if (!budget) return null
          const budgetWarnings = Array.isArray(budget.warnings) ? budget.warnings : []
          const isCompanySettingsNotConfigured = budgetWarnings.includes('company_settings_not_configured')
          const areBudgetMetricsNull = budget.budget_minutes == null && budget.logged_minutes == null
          const isBudgetUnavailable = isCompanySettingsNotConfigured || areBudgetMetricsNull
          const isOverBudget =
            budgetWarnings.includes('over_budget') ||
            (budget.budget_minutes != null &&
              (budget.logged_minutes ?? activeDayViewData.total_minutes) > budget.budget_minutes)
          const hasOpenAttendance = budgetWarnings.includes('open_attendance')
          const hasIncompleteBreak = budgetWarnings.includes('incomplete_break')
          const hasMissingAttendance =
            !hasOpenAttendance &&
            !isCompanySettingsNotConfigured &&
            (budgetWarnings.includes('missing_attendance') ||
              (!areBudgetMetricsNull && budget.budget_minutes === null && activeDayViewData.total_minutes > 0))

          return (
            <>
              {isBudgetUnavailable && (
                <div className="flex items-center gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs font-medium text-amber-900 shadow-sm">
                  <AlertCircle className="h-5 w-5 shrink-0 text-amber-600" />
                  <div>
                    <p className="font-bold text-amber-950">Notice: Budget Unavailable / Not Configured</p>
                    <p className="mt-0.5 text-amber-800">
                      {isCompanySettingsNotConfigured
                        ? 'Company settings are not configured yet, so attendance productive-hours budget is unavailable. Informational notice only — submission is not blocked.'
                        : 'Productive-hours budget data is currently unavailable for this date. Informational notice only — submission is not blocked.'}
                    </p>
                  </div>
                </div>
              )}

              {isOverBudget && (
                <div className="flex items-center gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs font-medium text-amber-900 shadow-sm">
                  <AlertCircle className="h-5 w-5 shrink-0 text-amber-600" />
                  <div>
                    <p className="font-bold text-amber-950">Informational Notice: Over Budget</p>
                    <p className="mt-0.5 text-amber-800">
                      Logged timesheet hours ({formatMinutes(budget.logged_minutes ?? activeDayViewData.total_minutes)}) exceed your attendance productive-hours budget ({formatMinutes(budget.budget_minutes ?? 0)}). Informational notice only — submission is not blocked.
                    </p>
                  </div>
                </div>
              )}

              {hasOpenAttendance && (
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

              {hasIncompleteBreak && (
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

              {hasMissingAttendance && (
                <div className="flex items-center gap-3 rounded-2xl border border-sky-300 bg-sky-50 p-4 text-xs font-medium text-sky-900 shadow-sm">
                  <AlertCircle className="h-5 w-5 shrink-0 text-sky-600" />
                  <div>
                    <p className="font-bold text-sky-950">Notice: Missing Attendance</p>
                    <p className="mt-0.5 text-sky-800">
                      No attendance is recorded for the selected date (a previous-day shift may still be open). Productive hours comparison cannot be computed.
                    </p>
                  </div>
                </div>
              )}
            </>
          )
        })()}

        {/* Fail-Closed Day / Submission / Correction / Session Error Banner (F1) */}
        {view === 'day' && (activeSubmissionStatusError || activeCorrectionsStatusError || activeSessionsLoadError) && (
          <div
            role="alert"
            data-testid="day-status-error-banner"
            className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-red-300 bg-red-50 p-4 text-xs font-semibold text-red-900 shadow-sm"
          >
            <div className="flex items-start gap-3">
              <AlertCircle className="h-5 w-5 shrink-0 text-red-600 mt-0.5" />
              <div className="space-y-1">
                <p className="font-bold text-red-950">
                  {activeSubmissionStatusError
                    ? 'Submission Status Unavailable — Editing & Submission Disabled'
                    : activeSessionsLoadError
                    ? 'Session History Unavailable — Logging & Editing Disabled'
                    : 'Correction Status Unavailable'}
                </p>
                {activeSubmissionStatusError && (
                  <p className="text-red-800 font-normal">
                    {activeSubmissionStatusError} Editing, deleting, and submitting are locked until submission status for {selectedDate} is loaded.
                  </p>
                )}
                {activeSessionsLoadError && (
                  <p className="text-red-800 font-normal">{activeSessionsLoadError}</p>
                )}
                {activeCorrectionsStatusError && (
                  <p className="text-red-800 font-normal">{activeCorrectionsStatusError}</p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => selectedDate && fetchDayData(selectedDate)}
              disabled={isLoadingDay}
              className="self-start sm:self-center rounded-xl border border-red-300 bg-white px-3.5 py-1.5 text-xs font-bold text-red-800 hover:bg-red-100 disabled:opacity-50 transition shrink-0"
            >
              {isLoadingDay ? 'Retrying...' : 'Retry'}
            </button>
          </div>
        )}

        {/* Own Submission Status Banners (G-1, TS-D-49) */}
        {view === 'day' && activeCurrentSubmission?.status === 'SUBMITTED' && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50/80 p-4 text-xs font-semibold text-blue-900 shadow-sm">
            <div className="flex items-center gap-3">
              <Clock className="h-5 w-5 shrink-0 text-blue-600" />
              <div>
                <p className="font-bold text-blue-950">
                  Timesheet Submitted (v{activeCurrentSubmission.version || 1}) — Pending TL Review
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

        {view === 'day' && activeCurrentSubmission?.status === 'APPROVED' && hasPendingCorrection && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-purple-200 bg-purple-50/80 p-4 text-xs font-semibold text-purple-900 shadow-sm">
            <div className="flex items-center gap-3">
              <Clock className="h-5 w-5 shrink-0 text-purple-600" />
              <div>
                <p className="font-bold text-purple-950">
                  Timesheet Correction Pending TL Review (v{activeCurrentSubmission.version || 1})
                </p>
                {activeCurrentCorrection.reason && (
                  <p className="mt-0.5 text-purple-800 font-normal">
                    Correction Reason: &ldquo;{activeCurrentCorrection.reason}&rdquo;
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
                    onClick={() => handleWithdrawCorrection(activeCurrentCorrection.id)}
                    disabled={isWithdrawingCorrection || isCorrectionActionBlocked}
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

        {view === 'day' && activeCurrentSubmission?.status === 'APPROVED' && hasRejectedCorrection && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50/80 p-4 text-xs font-semibold text-red-900 shadow-sm">
            <div className="flex items-center gap-3">
              <AlertCircle className="h-5 w-5 shrink-0 text-red-600" />
              <div>
                <p className="font-bold text-red-950">
                  Correction Request Rejected by TL (v{activeCurrentSubmission.version || 1})
                </p>
                <p className="mt-0.5 text-red-800 font-normal">
                  Reason from TL: <strong className="font-bold text-red-950">{activeCurrentCorrection.rejection_reason || activeCurrentCorrection.decision_reason || activeCurrentCorrection.tl_comment || activeCurrentCorrection.comments || 'Revisions required.'}</strong>
                </p>
                <p className="mt-0.5 text-red-700 font-normal">
                  Your timesheet remains approved at v{activeCurrentSubmission.version || 1}. You can submit a revised correction request.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              {!isCEO && !isHR && (
                <button
                  type="button"
                  onClick={handleOpenCorrectionModal}
                  disabled={isCorrectionActionBlocked}
                  className="rounded-xl border border-red-300 bg-white px-3 py-1.5 text-xs font-bold text-red-900 hover:bg-red-100 transition shadow-xs disabled:opacity-50 disabled:cursor-not-allowed"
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

        {view === 'day' && activeCurrentSubmission?.status === 'APPROVED' && !hasPendingCorrection && !hasRejectedCorrection && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/80 p-4 text-xs font-semibold text-emerald-900 shadow-sm">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
              <div>
                <p className="font-bold text-emerald-950">
                  Timesheet Approved (v{activeCurrentSubmission.version || 1})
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
                  onClick={handleOpenCorrectionModal}
                  disabled={isCorrectionActionBlocked}
                  className="rounded-xl border border-emerald-300 bg-white px-3 py-1.5 text-xs font-bold text-emerald-900 hover:bg-emerald-100 transition shadow-xs disabled:opacity-50 disabled:cursor-not-allowed"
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

        {view === 'day' && activeCurrentSubmission?.status === 'REJECTED' && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50/80 p-4 text-xs font-semibold text-red-900 shadow-sm">
            <div className="flex items-center gap-3">
              <AlertCircle className="h-5 w-5 shrink-0 text-red-600" />
              <div>
                <p className="font-bold text-red-950">
                  Timesheet Rejected (v{activeCurrentSubmission.version || 1})
                </p>
                <p className="mt-0.5 text-red-800 font-normal">
                  Reason from TL: <strong className="font-bold text-red-950">{activeCurrentSubmission.rejection_reason || 'Revisions required.'}</strong>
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
                        Day Locked ({activeCurrentSubmission?.status})
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={handleSubmitDay}
                        disabled={
                          isSubmittingDay ||
                          isDayStatusPending ||
                          isCompanyTimezoneUnavailable ||
                          activeSubmissionStatusUnknown ||
                          Boolean(activeDayError) ||
                          (activeDayViewData?.total_minutes || 0) <= 0
                        }
                        className="flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition"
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
                  This timesheet day is {activeCurrentSubmission?.status === 'APPROVED' ? 'approved and audited' : 'submitted and under TL review'}. Work sessions cannot be modified or added while locked (TS-D-49).
                </span>
              </div>
            ) : (
              <form onSubmit={handleSaveSession}>
                {isDayFormDisabled && (
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-medium text-amber-950">
                    <div className="flex items-center gap-3">
                      <Lock className="h-4 w-4 text-amber-700 shrink-0" />
                      <span>
                        {isDayStatusPending
                          ? (selectedDate
                              ? `Loading day and submission status for ${selectedDate}... Editing and submission are paused until verification finishes.`
                              : 'Loading company date and submission status... Editing and submission are paused until verification finishes.')
                          : isCompanyTimezoneUnavailable
                          ? 'Editing and submission controls are locked until company timezone configuration is verified.'
                          : 'Editing and submission controls are locked until day, submission, and session data for this date are verified.'}
                      </span>
                    </div>
                    {!isDayStatusPending && !isCompanyTimezoneUnavailable && (
                      <button
                        type="button"
                        onClick={() => selectedDate && fetchDayData(selectedDate)}
                        disabled={isLoadingDay}
                        className="rounded-lg border border-amber-400 bg-white px-3 py-1 text-xs font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                      >
                        {isLoadingDay ? 'Retrying...' : 'Retry'}
                      </button>
                    )}
                  </div>
                )}
                <div className={`grid grid-cols-1 gap-4 ${isHR ? 'md:grid-cols-7' : 'md:grid-cols-6'}`}>
              {/* Date Picker */}
              <div className="md:col-span-1">
                <label className="block text-[13px] font-semibold text-[#374151] mb-1.5">Date</label>
                <DatePicker
                  value={selectedDate}
                  onChange={(d) => setSelectedDate(d)}
                  maxDate={serverToday}
                  todayDate={serverToday}
                  disabled={!serverToday || isLoadingCompanySettings}
                  className="w-full rounded-xl border border-[#d1d5db] px-3 py-2 text-sm text-[#111827] focus:border-[#2563eb] focus:outline-none"
                />
              </div>

              {/* Explicit Category Selector for HR (TS-D-55 vs Contract §2 PROJECT) */}
              {isHR && (
                <div className="md:col-span-1">
                  <label htmlFor="timesheet-category" className="block text-[13px] font-semibold text-[#374151] mb-1.5">
                    Category
                  </label>
                  <select
                    id="timesheet-category"
                    value={entryCategory}
                    disabled={isDayFormDisabled}
                    onChange={(e) => {
                      const nextCat = e.target.value
                      setEntryCategory(nextCat)
                      if (nextCat !== 'PROJECT') {
                        setSelectedProjectId('')
                        setSelectedTaskId('')
                        setAvailableTasks([])
                        setEditingTaskName('')
                      }
                    }}
                    className="w-full rounded-xl border border-[#d1d5db] bg-white px-3 py-2 text-sm text-[#111827] focus:border-[#2563eb] focus:outline-none"
                  >
                    <option value="HR_VIRTUAL">Human Resources</option>
                    <option value="PROJECT">Project</option>
                  </select>
                </div>
              )}

              {/* Project Dropdown */}
              {!isCEO && (
                <div className="md:col-span-1">
                  <label htmlFor="timesheet-project" className="block text-[13px] font-semibold text-[#374151] mb-1.5">
                    Project {isHR && <span className="text-xs font-normal text-slate-400">({entryCategory === 'HR_VIRTUAL' ? 'Virtual' : 'Member Only'})</span>}
                  </label>
                  <select
                    id="timesheet-project"
                    value={entryCategory === 'PROJECT' ? selectedProjectId : ''}
                    onChange={(e) => {
                      const val = e.target.value
                      setSelectedProjectId(val)
                      setSelectedTaskId('')
                      setAvailableTasks([])
                      setEditingTaskName('')
                    }}
                    disabled={
                      isDayFormDisabled ||
                      entryCategory !== 'PROJECT' ||
                      isLoadingProjects ||
                      (userProjects.length === 0 && !selectedProjectId)
                    }
                    className="w-full rounded-xl border border-[#d1d5db] bg-white px-3 py-2 text-sm text-[#111827] focus:border-[#2563eb] focus:outline-none disabled:bg-slate-50"
                  >
                    {entryCategory !== 'PROJECT' ? (
                      <option value="">Human Resources (Default)</option>
                    ) : userProjects.length === 0 && !selectedProjectId ? (
                      <option value="">No assigned projects</option>
                    ) : (
                      <>
                        <option value="">Select Project</option>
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
                  {userProjects.length === 0 && entryCategory === 'PROJECT' && (
                    <p className="mt-1 text-[11px] text-amber-700">Contact PM or TL to be added to a project roster.</p>
                  )}
                </div>
              )}

              {/* Task Dropdown */}
              {!isCEO && (
                <div className="md:col-span-1">
                  <label htmlFor="timesheet-task" className="block text-[13px] font-semibold text-[#374151] mb-1.5">
                    Task{' '}
                    {isHR && (
                      <span className="text-xs font-normal text-slate-400">
                        {entryCategory === 'PROJECT' ? '(Assigned Only)' : '(General Task)'}
                      </span>
                    )}
                  </label>
                  <select
                    id="timesheet-task"
                    value={entryCategory === 'PROJECT' ? selectedTaskId : ''}
                    onChange={(e) => setSelectedTaskId(e.target.value)}
                    disabled={
                      isDayFormDisabled ||
                      entryCategory !== 'PROJECT' ||
                      !selectedProjectId ||
                      isLoadingTasks ||
                      (availableTasks.length === 0 && !selectedTaskId)
                    }
                    className="w-full rounded-xl border border-[#d1d5db] bg-white px-3 py-2 text-sm text-[#111827] focus:border-[#2563eb] focus:outline-none disabled:bg-slate-50"
                  >
                    {entryCategory !== 'PROJECT' ? (
                      <option value="">General Task (Default)</option>
                    ) : !selectedProjectId ? (
                      <option value="">Select Project First</option>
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
                  disabled={isDayFormDisabled}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full rounded-xl border border-[#d1d5db] bg-white px-3 py-2 text-sm text-[#111827] focus:border-[#2563eb] focus:outline-none disabled:bg-slate-50"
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
                  disabled={isDayFormDisabled}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="w-full rounded-xl border border-[#d1d5db] bg-white px-3 py-2 text-sm text-[#111827] focus:border-[#2563eb] focus:outline-none disabled:bg-slate-50"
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

            {sessionWindow.valid && sessionWindow.isOvernight && (
              <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-xs text-indigo-900">
                <span className="font-bold">Overnight session (ends {sessionWindow.endDate}):</span>
                <span>
                  {formatMinutes(sessionWindow.day1Minutes)} on {sessionWindow.startDate}
                  {sessionWindow.day2Minutes > 0
                    ? ` + ${formatMinutes(sessionWindow.day2Minutes)} on ${sessionWindow.endDate}`
                    : ' (ends cleanly at midnight 00:00)'}
                </span>
              </div>
            )}

            {startTime && endTime && !sessionWindow.valid && sessionWindow.error && (
              <p className="mt-2 text-xs font-semibold text-red-600">{sessionWindow.error}</p>
            )}

            {/* Description & Action Buttons */}
            <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex-1">
                <input
                  type="text"
                  value={formDescription}
                  disabled={isDayFormDisabled}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="Session notes or deliverable summary (optional)..."
                  className="w-full rounded-xl border border-[#d1d5db] bg-white px-4 py-2 text-sm text-[#111827] placeholder-slate-400 focus:border-[#2563eb] focus:outline-none disabled:bg-slate-50"
                />
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => handleResetForm(true)}
                  disabled={isSavingSession || isDayFormDisabled}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  {editingSessionId ? 'Cancel Edit' : 'Reset'}
                </button>
                <button
                  type="submit"
                  disabled={isSavingSession || isDayFormDisabled || liveDurationMinutes <= 0}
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
          <TimesheetGovernancePanel isHR={isHR} isCEO={isCEO} companyTimezone={activeCompanyTimezone} />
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
            onClearDecisionError={() => setDecisionError(null)}
            isDeciding={isDecidingSubmission}
            decisionError={decisionError}
            isCEO={isCEO}
            companyTimezone={activeCompanyTimezone}
            correctionSlaDays={companySettings?.correction_sla_working_days}
          />
        ) : view === 'discrepancies' ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <DiscrepancyFlagsList
              date={selectedDate}
              currentUser={currentUser}
              companyTimezone={activeCompanyTimezone}
            />
          </div>
        ) : view === 'day' ? (
          <>
            <DayCalendarView
              dateStr={selectedDate}
              dayName={currentDayName}
              dayNum={currentDayNum}
              dayData={activeDayViewData}
              companyTimezone={effectiveSelectedTimezone}
              isLoading={isLoadingDay || isDayStatusPending}
              error={activeDayError}
              onRetry={() => selectedDate && fetchDayData(selectedDate)}
              onMoveDate={moveDate}
              onGoToToday={goToToday}
              onEditSession={isDayEditBlocked ? null : handleStartEditSession}
              onDeleteSession={isDayEditBlocked ? null : handleDeleteSession}
              deletingSessionId={deletingSessionId}
            />

            {activeDateSubmissions.length > 1 && (
              <div className="rounded-2xl border border-[#e5e7eb] bg-white p-5 shadow-sm space-y-2.5">
                <h3 className="text-sm font-bold text-[#111827]">
                  Submission History for {selectedDate} ({activeDateSubmissions.length})
                </h3>
                <div className="space-y-2">
                  {activeDateSubmissions.map((sub, idx) => (
                    <div
                      key={sub.id || `sub-v-${sub.version || idx}`}
                      className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-2.5 text-xs"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-800">v{sub.version || idx + 1}</span>
                          <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-800">
                            {sub.status}
                          </span>
                        </div>
                        {sub.rejection_reason && (
                          <p className="text-red-700 font-medium">Rejection Reason: {sub.rejection_reason}</p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {(activeDateCorrections.length > 1 || (activeDateCorrections.length === 1 && !hasPendingCorrection && !hasRejectedCorrection)) && (
              <div className="rounded-2xl border border-[#e5e7eb] bg-white p-5 shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[#111827]">
                    Correction History for {selectedDate} ({activeDateCorrections.length})
                  </h3>
                </div>
                <div className="space-y-2">
                  {activeDateCorrections.map((corr) => {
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
                            disabled={isWithdrawingCorrection || isCorrectionActionBlocked}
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
            error={weekError}
            onRetry={() => selectedDate && fetchWeekData(selectedDate)}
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
        {isCorrectionModalOpen && !isCorrectionActionBlocked && correctionModalDate === selectedDate && (
          <TimesheetCorrectionModal
            isOpen={isCorrectionModalOpen}
            date={selectedDate}
            currentSegments={activeDayViewData?.segments || []}
            projects={userProjects}
            currentUser={currentUser}
            companyTimezone={resolvedSelectedTimezone || effectiveSelectedTimezone}
            onClose={() => {
              if (isMountedRef.current) {
                setIsCorrectionModalOpen(false)
                setCorrectionModalDate('')
              }
            }}
            onCorrectionSuccess={() => handleCorrectionSuccess(correctionModalDate || selectedDate)}
          />
        )}
      </div>
    </DashboardLayout>
  )
}

function DayCalendarView({
  dateStr,
  dayName,
  dayNum,
  dayData,
  companyTimezone = null,
  isLoading,
  error,
  onRetry,
  onMoveDate,
  onGoToToday,
  onEditSession,
  onDeleteSession,
  deletingSessionId,
}) {
  const hourHeight = 76
  const segments = dayData?.segments

  const computedCards = useMemo(() => {
    return computeTimelineCardsLayout(segments || [], hourHeight, companyTimezone, TIMELINE_START)
  }, [segments, hourHeight, companyTimezone])

  const totalPixelHeight = useMemo(() => {
    if (computedCards.length === 0) {
      return TIMELINE_HOURS * hourHeight
    }
    const maxCardBottom = computedCards.reduce(
      (maxBottom, card) => Math.max(maxBottom, card.renderedTop + card.renderedHeight),
      0
    )
    return Math.max(TIMELINE_HOURS * hourHeight, maxCardBottom + 60)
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
              {dateStr ? formatCivilDateHeading(dateStr) || 'Loading company date...' : 'Loading company date...'}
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
        <div className="p-4 flex items-center justify-center gap-3 text-xs text-red-600 font-semibold bg-red-50 border-b border-red-200">
          <span>{error}</span>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              disabled={isLoading}
              className="rounded-lg border border-red-300 bg-white px-3 py-1 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-50"
            >
              {isLoading ? 'Retrying...' : 'Retry'}
            </button>
          )}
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
                    data-testid={`timeline-card-${card.sessionId}`}
                    data-start-hour={card.startHour}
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
                            {formatInstantRange(card.startIso, card.endIso, card.cardZone || card.timezone_name || companyTimezone)}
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

// Hours label for a target given in minutes, derived from the value itself: 2400 -> "40h", 2160 -> "36h", 0 -> "0h".
function formatTargetHours(minutes) {
  const hours = Math.round((minutes / 60) * 10) / 10
  return `${hours}h`
}

function WeekCalendarView({
  weekDates,
  selectedDate,
  weeklyData,
  isLoading,
  error = null,
  onRetry,
  userProjects = [],
  onMoveDate,
  onGoToToday,
  onSelectDate,
}) {
  const weekDayLabels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
  // The company weekly target is sent to CEO and HR only (owner-approved B4 policy). Every other role receives no
  // target_minutes or difference_minutes. Nothing here invents a target: anything derived from it is computed only when
  // the backend sent it. Zero is a valid target, so the checks are type checks, not truthiness checks.
  const hasTarget = typeof weeklyData?.target_minutes === 'number' && Number.isFinite(weeklyData.target_minutes)
  const targetMinutes = hasTarget ? weeklyData.target_minutes : null
  const totalLoggedMinutes = weeklyData?.total_minutes || 0
  const progressPercent = hasTarget && targetMinutes > 0
    ? Math.min(100, Math.round((totalLoggedMinutes / targetMinutes) * 100))
    : 0
  const differenceMinutes = hasTarget
    ? (typeof weeklyData.difference_minutes === 'number'
      ? weeklyData.difference_minutes
      : totalLoggedMinutes - targetMinutes)
    : null
  const targetHoursLabel = hasTarget ? formatTargetHours(targetMinutes) : null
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
      {error && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-xs font-semibold text-red-700 shadow-sm">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
            <span>{error}</span>
          </div>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="rounded-lg border border-red-300 bg-white px-3 py-1 text-xs font-bold text-red-700 hover:bg-red-100 transition"
            >
              Retry
            </button>
          )}
        </div>
      )}

      <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between rounded-2xl border border-[#e5e7eb] bg-white p-6 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
              {hasTarget ? 'Weekly Target Progress' : 'This Week'}
            </span>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-semibold text-slate-600">
              Informational (TS-D-53)
            </span>
            {isLoading && <span className="text-xs text-blue-600 font-semibold">(Loading...)</span>}
          </div>
          <div className="flex items-baseline gap-3 mt-1.5 flex-wrap">
            <span className="text-3xl font-black text-[#111827]">{formatMinutes(totalLoggedMinutes)}</span>
            {hasTarget ? (
              <>
                <span className="text-sm font-medium text-slate-500">/ {formatMinutes(targetMinutes)} Target</span>
                {differenceMinutes >= 0 ? (
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700 border border-emerald-200">
                    {differenceMinutes === 0 ? `On Target (${targetHoursLabel})` : `+${formatMinutes(differenceMinutes)} ahead`}
                  </span>
                ) : (
                  <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-800 border border-amber-200">
                    {formatMinutes(Math.abs(differenceMinutes))} remaining
                  </span>
                )}
              </>
            ) : (
              <span className="text-sm font-medium text-slate-500">logged this week</span>
            )}
          </div>
          {/* Visual Progress Bar: shown only against a real target */}
          {hasTarget && (
            <div className="mt-3 h-2.5 w-64 rounded-full bg-slate-100 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  progressPercent >= 100 ? 'bg-emerald-500' : 'bg-blue-600'
                }`}
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          )}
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
          const { dayNum } = getCivilDayHeaderDetails(dateStr)

          return (
            <button
              type="button"
              key={dateStr}
              onClick={() => onSelectDate(dateStr)}
              aria-label={`View ${weekDayLabels[idx]} ${dateStr}`}
              className={`cursor-pointer rounded-2xl border p-4 transition text-center shadow-xs hover:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                isSelected ? 'border-blue-500 bg-blue-50/40 ring-2 ring-blue-500/20' : 'border-[#e5e7eb] bg-white'
              }`}
            >
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{weekDayLabels[idx]}</p>
              <p className="text-lg font-black text-[#111827] mt-1">{dayNum}</p>
              <div className="mt-3 rounded-lg bg-slate-50 p-2 border border-slate-100 hover:bg-blue-50">
                <span className="text-xs font-bold text-slate-700 block">Click to View</span>
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}
