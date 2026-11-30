import DashboardCard from '../../common/DashboardCard.jsx'
import useTeamAttendance from '../../../../hooks/useTeamAttendance.js'

function AttendanceTodayCard() {
  const { summary, loading, error } = useTeamAttendance()
  const totalMembers = Number(summary.totalMembers) || 0
  const presentToday = Number(summary.presentToday) || 0
  const absentToday = Number(summary.absentToday) || 0
  const lateToday = Number(summary.lateArrival) || 0
  const attendancePercentage = totalMembers > 0
    ? Math.round((presentToday / totalMembers) * 100)
    : 0
  const displayValue = (value) => loading || error ? '—' : String(value)

  return (
    <DashboardCard className="h-full">
      <div className="flex items-center gap-4 mb-4">
        <div className="w-12 h-12 rounded-full bg-[#d1fae5] flex items-center justify-center text-[24px]">
          ⏱️
        </div>

        <div>
          <h3 className="text-[16px] font-extrabold text-[#111827]">
            Attendance Today
          </h3>
          <p className="text-[14px] font-extrabold text-[#10b981]">
            {loading ? '● ...' : error ? '● —' : `● ${attendancePercentage}%`}
          </p>
        </div>
      </div>

      {error && (
        <p className="mb-4 text-center text-[12px] font-semibold text-[#b91c1c]">
          Unable to load team attendance.
        </p>
      )}

      <div className="grid grid-cols-4 gap-4 text-center">
        <div>
          <p className="text-[12px] text-[#5f6679] mb-1">Total</p>
          <p className="text-[18px] font-extrabold text-[#111827]">
            {displayValue(totalMembers)}
          </p>
        </div>
        <div>
          <p className="text-[12px] text-[#5f6679] mb-1">Present</p>
          <p className="text-[18px] font-extrabold text-[#111827]">{displayValue(presentToday)}</p>
        </div>

        <div>
          <p className="text-[12px] text-[#5f6679] mb-1">Absent</p>
          <p className="text-[18px] font-extrabold text-[#111827]">{displayValue(absentToday)}</p>
        </div>

        <div>
          <p className="text-[12px] text-[#5f6679] mb-1">Late</p>
          <p className="text-[18px] font-extrabold text-[#111827]">{displayValue(lateToday)}</p>
        </div>
      </div>
    </DashboardCard>
  )
}

export default AttendanceTodayCard
