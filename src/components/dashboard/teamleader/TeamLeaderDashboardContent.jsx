import { useContext, useState, useEffect, useMemo, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { UserContext } from '../../../context/UserContext.jsx'
import { projectsApi, timesheetApi } from '../../../services/api/index.js'
import usePendingLeaveRequests from '../../../hooks/usePendingLeaveRequests.js'
import AttendanceTodayCard from './cards/AttendanceTodayCard.jsx'
import PendingLeaveRequestCard from './cards/PendingLeaveRequestCard.jsx'
import PendingWorkUpdatesCard from './cards/PendingWorkUpdatesCard.jsx'
import ActiveProjectsCard from './cards/ActiveProjectsCard.jsx'
import TeamPerformanceCard from './cards/TeamPerformanceCard.jsx'
import UpcomingTeamEventsCard from './cards/UpcomingTeamEventsCard.jsx'
import UpcomingDeadlinesCard from './cards/UpcomingDeadlinesCard.jsx'
import TeamLeaderTodaysTasksCard from './cards/TeamLeaderTodaysTasksCard.jsx'
import LeaveRequestCard from './cards/LeaveRequestCard.jsx'

function TeamLeaderDashboardContent() {
  const navigate = useNavigate()
  const { user } = useContext(UserContext)
  const { requests, totalCount, loading } = usePendingLeaveRequests()

  const [projects, setProjects] = useState([])
  const [tlDashboard, setTlDashboard] = useState({
    approval_queue_count: 0,
    open_correction_requests: 0,
    project_requests: [],
  })
  const [dashboardError, setDashboardError] = useState(null)
  const [reloadTick, setReloadTick] = useState(0)

  const refreshDashboard = useCallback(() => {
    setDashboardError(null)
    setReloadTick((t) => t + 1)
  }, [])

  useEffect(() => {
    let isMounted = true
    Promise.all([
      typeof timesheetApi?.getTLDashboard === 'function'
        ? timesheetApi.getTLDashboard()
        : Promise.resolve(null),
      typeof projectsApi?.getProjects === 'function'
        ? projectsApi.getProjects().catch(() => ({ results: [] }))
        : Promise.resolve({ results: [] }),
    ])
      .then(([tlRes, projRes]) => {
        if (!isMounted) return
        if (tlRes) {
          setTlDashboard({
            approval_queue_count: Number(tlRes.approval_queue_count) || 0,
            open_correction_requests: Number(tlRes.open_correction_requests) || 0,
            project_requests: Array.isArray(tlRes.project_requests) ? tlRes.project_requests : [],
          })
        }
        const list = projRes?.data?.results || projRes?.results || (Array.isArray(projRes) ? projRes : [])
        setProjects(list)
        setDashboardError(null)
      })
      .catch((err) => {
        if (!isMounted) return
        console.warn('Could not load TL dashboard data:', err)
        setDashboardError(err?.response?.data?.detail || 'Unable to load TL timesheet dashboard metrics.')
      })

    return () => {
      isMounted = false
    }
  }, [reloadTick])

  const projectRequests = tlDashboard.project_requests || []
  const hasPendingRequest = projectRequests.some(
    (r) => String(r.status || '').toUpperCase() === 'PENDING' || String(r.status || '').toUpperCase() === 'PENDING_CEO_APPROVAL'
  )

  const myTeamProjects = useMemo(() => {
    const curId = user?.id ? String(user.id) : ''
    const uName = (user?.name || '').trim().toLowerCase()
    return projects.filter((p) => {
      if (p.status === 'ARCHIVED' || p.status === 'CANCELLED') return false
      if (typeof p.is_member === 'boolean') return p.is_member
      const leadId = String(p.team_lead_id || p.teamLeadId || '')
      if (curId && leadId && leadId === curId) return true
      const members = Array.isArray(p.members) ? p.members : []
      if (curId && members.some((m) => String(m.id ?? m.user_id ?? '') === curId)) return true
      if (!curId && uName) {
        const isLead = (p.teamLead || p.team_lead_name || '').toLowerCase().includes(uName)
        const isMember = members.some((m) => (m.name || '').toLowerCase().includes(uName))
        return isLead || isMember
      }
      return members.length === 0
    })
  }, [projects, user])

  const getGreeting = () => {
    const hour = new Date().getHours()
    if (hour < 12) return 'Good morning'
    if (hour < 18) return 'Good afternoon'
    return 'Good evening'
  }

  return (
    <div className="space-y-8">
      {/* Team Leader Header */}
      <div className="flex items-center justify-between gap-6 flex-wrap">
        <div>
          <h1 className="text-[36px] font-black text-[#111827] mb-2">
            {getGreeting()}, {user?.name || 'User'}
          </h1>

          <p className="text-[16px] text-[#5f6679] mb-2">
            Welcome back to Jawam HR
          </p>

          <p className="text-[14px] text-[#5f6679]">
            {new Date().toLocaleDateString('en-US', {
              weekday: 'long',
              year: 'numeric',
              month: 'long',
              day: 'numeric',
            })}
          </p>
        </div>

        <div className="flex items-center gap-4 flex-wrap">
          <button
            type="button"
            onClick={() => navigate('/projects')}
            className="px-6 py-2 rounded-full bg-white border-2 border-[#111827] text-[#111827] font-extrabold text-[14px] hover:bg-[#f9fafb] transition-all shadow-xs"
          >
            Assign Task
          </button>

          {hasPendingRequest ? (
            <button
              type="button"
              onClick={() => navigate('/projects')}
              className="px-5 py-2 rounded-full bg-amber-50 border-2 border-amber-400 text-amber-800 font-extrabold text-[14px] hover:bg-amber-100 transition-all flex items-center gap-2 shadow-xs"
              title="Your project request has been sent to the CEO for approval"
            >
              <span>⏳</span> Project Request Sent
            </button>
          ) : (
            <button
              type="button"
              onClick={() => navigate('/projects')}
              className="px-6 py-2 rounded-full bg-white border-2 border-[#111827] text-[#111827] font-extrabold text-[14px] hover:bg-[#f9fafb] transition-all shadow-xs"
            >
              Create Project
            </button>
          )}
        </div>
      </div>

      {/* TL Timesheet Queue & Project Requests Overview (H-06) */}
      <div className="rounded-[24px] border border-[#e5e7eb] bg-white p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h2 className="text-[18px] font-black text-[#111827]">Timesheet Approvals &amp; Project Requests</h2>
            <p className="text-xs text-[#6b7280] mt-0.5">Live summary from team governance endpoints</p>
          </div>
          {dashboardError && (
            <button
              type="button"
              onClick={refreshDashboard}
              className="rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-100 transition"
            >
              Retry Dashboard Sync
            </button>
          )}
        </div>

        {dashboardError && (
          <p className="text-xs font-semibold text-red-600">{dashboardError}</p>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <button
            type="button"
            onClick={() => navigate('/timesheet')}
            className="text-left rounded-2xl border border-blue-200 bg-blue-50/50 p-4 hover:border-blue-400 transition"
          >
            <p className="text-[11px] font-bold uppercase tracking-wider text-blue-700">Approval Queue</p>
            <p className="mt-1 text-2xl font-black text-[#111827]">{tlDashboard.approval_queue_count}</p>
            <p className="mt-1 text-xs font-semibold text-blue-700">Review pending submissions →</p>
          </button>

          <button
            type="button"
            onClick={() => navigate('/timesheet')}
            className="text-left rounded-2xl border border-purple-200 bg-purple-50/50 p-4 hover:border-purple-400 transition"
          >
            <p className="text-[11px] font-bold uppercase tracking-wider text-purple-700">Open Correction Requests</p>
            <p className="mt-1 text-2xl font-black text-[#111827]">{tlDashboard.open_correction_requests}</p>
            <p className="mt-1 text-xs font-semibold text-purple-700">Inspect corrections →</p>
          </button>

          <button
            type="button"
            onClick={() => navigate('/projects')}
            className="text-left rounded-2xl border border-amber-200 bg-amber-50/50 p-4 hover:border-amber-400 transition"
          >
            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700">Project Requests</p>
            <p className="mt-1 text-2xl font-black text-[#111827]">{projectRequests.length}</p>
            <p className="mt-1 text-xs font-semibold text-amber-800">View request status →</p>
          </button>
        </div>

        {projectRequests.length > 0 && (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 pt-1">
            {projectRequests.map((req) => (
              <div
                key={req.id}
                onClick={() => navigate('/projects')}
                className="cursor-pointer rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-xs hover:border-blue-300 transition"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 truncate">{req.name || `Request #${req.id}`}</span>
                  <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-800">
                    {req.status}
                  </span>
                </div>
                {req.decision_reason && (
                  <p className="mt-1 text-[11px] text-slate-600 truncate">{req.decision_reason}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-4 gap-6 max-[1220px]:grid-cols-2 max-[760px]:grid-cols-1">
        <AttendanceTodayCard />
        <PendingLeaveRequestCard totalCount={totalCount} loading={loading} />
        <PendingWorkUpdatesCard />
        <ActiveProjectsCard />
      </div>

      {/* Active Team Projects Section */}
      <div className="rounded-[24px] border border-[#e5e7eb] bg-white p-6 shadow-sm">
        <div className="flex items-center justify-between pb-4 border-b border-[#f1f5f9]">
          <div>
            <h2 className="text-[18px] font-black text-[#111827]">My Team Projects &amp; Initiatives</h2>
            <p className="text-xs text-[#6b7280] mt-0.5">Projects under your leadership or active assignment</p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/projects')}
            className="text-xs font-bold text-[#2563eb] hover:underline"
          >
            View All in Workspace →
          </button>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {myTeamProjects.map((p) => {
            const activeTasks = (p.tasks || []).filter((t) => t.status !== 'CANCELLED')
            const completed = activeTasks.filter((t) => t.status === 'COMPLETED').length
            const pct = activeTasks.length > 0 ? Math.round((completed / activeTasks.length) * 100) : 0

            return (
              <div
                key={p.id}
                role="button"
                tabIndex={0}
                onClick={() => navigate(`/projects/${p.id}`)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    navigate(`/projects/${p.id}`)
                  }
                }}
                className="rounded-2xl border border-[#e5e7eb] p-5 hover:border-[#2563eb] hover:shadow-md transition cursor-pointer flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-bold text-[15px] text-[#111827] line-clamp-1">{p.title}</h3>
                    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 border border-emerald-200 shrink-0">
                      {p.status || 'ACTIVE'}
                    </span>
                  </div>

                  <p className="text-xs text-[#64748b] mt-1 line-clamp-2 leading-relaxed">
                    {p.description || 'Enterprise team initiative.'}
                  </p>

                  <div className="mt-3 flex items-center gap-2 text-xs text-[#6b7280]">
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-700 text-[10px]">
                      {p.staffingMode === 'SOLO' ? 'Solo Contributor' : 'Standard Team'}
                    </span>
                    <span>•</span>
                    <span className="text-[11px]">Due: {p.dueDate || '30/12/2026'}</span>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-[#f1f5f9]">
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-medium text-[#64748b]">Sprint Progress</span>
                    <span className="font-bold text-[#111827]">{pct}%</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#10b981] transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              </div>
            )
          })}

          {myTeamProjects.length === 0 && (
            <div className="col-span-full py-8 text-center text-xs text-slate-400">
              No active team projects currently found.
            </div>
          )}
        </div>
      </div>

      {/* Team Overview */}
      <div className="grid grid-cols-3 gap-6 max-[1220px]:grid-cols-2 max-[760px]:grid-cols-1">
        <TeamPerformanceCard />
        <UpcomingTeamEventsCard />
        <UpcomingDeadlinesCard />
      </div>

      {/* Team Tasks & Leave */}
      <div className="grid grid-cols-2 gap-6 max-[760px]:grid-cols-1">
        <TeamLeaderTodaysTasksCard />
        <LeaveRequestCard
          requests={requests}
          totalCount={totalCount}
          loading={loading}
        />
      </div>
    </div>
  )
}

export default TeamLeaderDashboardContent
