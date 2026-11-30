import DashboardCard from '../../common/DashboardCard.jsx'
import useCompanyAttendance from '../../../../hooks/useCompanyAttendance.js'

function AttendanceTodayCard() {
  const {
    summary,
    loading,
    error,
  } = useCompanyAttendance()

  const totalEmployees = Number(summary.totalEmployees) || 0
  const presentToday = Number(summary.presentToday) || 0
  const absentToday = Number(summary.absent) || 0
  const lateToday = Number(summary.late) || 0
  const attendancePercentage = totalEmployees > 0
    ? Math.round((presentToday / totalEmployees) * 100)
    : 0
  const unavailable = Boolean(error)
  const displayValue = (value) => (
    loading || unavailable ? '—' : String(value)
  )

  return (
    <DashboardCard>
      <div className="flex items-center gap-4 mb-6">
        <div className="w-12 h-12 rounded-full bg-[#d1fae5] flex items-center justify-center text-[24px]">
          ⏱️
        </div>
        <div>
          <h3 className="text-[16px] font-extrabold text-[#111827]">
            Attendance Today
          </h3>
          <p className="text-[14px] font-extrabold text-[#10b981]">
            {loading ? '● ...' : unavailable ? '● —' : `● ${attendancePercentage}%`}
          </p>
        </div>
      </div>
      {error && (
        <p className="mb-4 text-center text-[12px] font-semibold text-[#b91c1c]">
          Unable to load attendance data.
        </p>
      )}
      <div className="grid grid-cols-4 gap-4 text-center">
        <div>
          <p className="text-[12px] text-[#5f6679] mb-1">Total</p>
          <p className="text-[18px] font-extrabold text-[#111827]">
            {displayValue(totalEmployees)}
          </p>
        </div>
        <div>
          <p className="text-[12px] text-[#5f6679] mb-1">Present</p>
          <p className="text-[18px] font-extrabold text-[#111827]">
            {displayValue(presentToday)}
          </p>
        </div>
        <div>
          <p className="text-[12px] text-[#5f6679] mb-1">Absent</p>
          <p className="text-[18px] font-extrabold text-[#111827]">
            {displayValue(absentToday)}
          </p>
        </div>
        <div>
          <p className="text-[12px] text-[#5f6679] mb-1">Late</p>
          <p className="text-[18px] font-extrabold text-[#111827]">
            {displayValue(lateToday)}
          </p>
        </div>
      </div>
    </DashboardCard>
  )
}

export default AttendanceTodayCard
