import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { timesheetApi } from '../../services/api/index.js'
import { formatMinutes } from '../../utils/timesheetUtils.js'

export default function TimeSheetCard({ initialData = null }) {
  const navigate = useNavigate()
  const [data, setData] = useState(null)
  const [isLoading, setIsLoading] = useState(!initialData)
  const [error, setError] = useState(null)
  const [reloadTick, setReloadTick] = useState(0)

  useEffect(() => {
    if (initialData) return
    let isMounted = true
    timesheetApi
      .getEmployeeDashboard()
      .then((res) => {
        if (isMounted) {
          setData(res || null)
          setError(null)
        }
      })
      .catch((err) => {
        console.warn('Could not load employee timesheet dashboard data:', err)
        if (isMounted) {
          setError(err?.response?.data?.detail || 'Unable to load timesheet summary.')
        }
      })
      .finally(() => {
        if (isMounted) {
          setIsLoading(false)
        }
      })

    return () => {
      isMounted = false
    }
  }, [initialData, reloadTick])

  const handleRetry = (e) => {
    e.stopPropagation()
    setIsLoading(true)
    setError(null)
    setReloadTick((t) => t + 1)
  }

  const effectiveData = initialData || data
  const effectiveLoading = !initialData && isLoading
  const effectiveError = !initialData && !effectiveData ? error : null

  const todayLogged = effectiveData ? formatMinutes(effectiveData.total_minutes || 0) : '0h 0m'
  const weekLogged = effectiveData?.week ? formatMinutes(effectiveData.week.total_minutes || 0) : '0h 0m'
  // The weekly target is sent to CEO and HR only (B4). Show it only when the backend sent it; never a 40-hour guess.
  const weekHasTarget = typeof effectiveData?.week?.target_minutes === 'number'
  const weekTarget = weekHasTarget ? formatMinutes(effectiveData.week.target_minutes) : null
  const segmentCount = effectiveData?.segment_count || 0

  return (
    <div
      onClick={() => navigate('/timesheet')}
      className="cursor-pointer rounded-[20px] border border-[#e5e7eb] bg-white p-6 shadow-sm hover:border-blue-300 hover:shadow-md transition group"
    >
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-50 text-blue-600 group-hover:bg-blue-100 transition">
            <svg className="h-6 w-6 stroke-current stroke-2 fill-none" viewBox="0 0 24 24">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
              <line x1="16" y1="13" x2="8" y2="13" />
              <line x1="16" y1="17" x2="8" y2="17" />
            </svg>
          </div>
          <div>
            <h3 className="text-[16px] font-extrabold text-[#111827]">Timesheet</h3>
            <p className="mt-1 text-[13px] font-semibold text-slate-500">
              {effectiveLoading
                ? 'Loading...'
                : effectiveError
                ? 'Unavailable'
                : `${segmentCount} session${segmentCount === 1 ? '' : 's'} today`}
            </p>
          </div>
        </div>
        <span className="text-xs font-bold text-blue-600 group-hover:underline">View →</span>
      </div>

      {effectiveError ? (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700">
          <span className="font-medium">{effectiveError}</span>
          <button
            type="button"
            onClick={handleRetry}
            className="shrink-0 rounded-lg border border-red-300 bg-white px-2.5 py-1 text-[11px] font-bold text-red-700 hover:bg-red-100 transition"
          >
            Retry
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 pt-1 border-t border-slate-100">
          <div>
            <p className="mb-1 text-[12px] font-medium text-[#6b7280]">Today Logged</p>
            <p className="text-[15px] font-extrabold text-[#111827]">{todayLogged}</p>
          </div>
          <div>
            <p className="mb-1 text-[12px] font-medium text-[#6b7280]">Weekly Progress</p>
            <p className="text-[14px] font-extrabold text-[#111827]">
              {weekLogged}{' '}
              {weekHasTarget && <span className="text-xs font-normal text-slate-400">/ {weekTarget}</span>}
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
