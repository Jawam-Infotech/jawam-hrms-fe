import DatePicker from '../ui/DatePicker.jsx'

function CompanyAttendanceFilters({
  attendanceDate,
  department,
  departmentOptions = [],
  searchQuery,
  statusFilter,
  statusOptions = [],
  onAttendanceDateChange,
  onDepartmentChange,
  onSearchQueryChange,
  onStatusFilterChange,
  onRefresh,
  loading = false,
  scope = 'company',
}) {
  const selectClassName = scope === 'team'
    ? 'h-11 w-full appearance-none rounded-[12px] border border-[#d1d5db] bg-white px-4 pr-10 text-[14px] text-[#111827] outline-none transition focus:border-[#3b82f6] focus:shadow-[0_0_0_4px_rgba(59,130,246,0.12)]'
    : 'h-11 rounded-[12px] border border-[#d1d5db] bg-white px-4 text-[14px] text-[#111827] outline-none transition focus:border-[#3b82f6] focus:shadow-[0_0_0_4px_rgba(59,130,246,0.12)]'

  const selectField = (children, value, onChange) => scope === 'team' ? (
    <div className="relative">
      <select value={value} onChange={onChange} className={selectClassName}>
        {children}
      </select>
      <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-[#6b7280]" aria-hidden="true">
        <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4">
          <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.51a.75.75 0 01-1.08 0l-4.25-4.51a.75.75 0 01.02-1.06z" clipRule="evenodd" />
        </svg>
      </span>
    </div>
  ) : (
    <select value={value} onChange={onChange} className={selectClassName}>
      {children}
    </select>
  )

  return (
    <div className="rounded-[24px] border border-[#e5e7eb] bg-white p-5 shadow-sm">
      <div className="grid gap-4 xl:grid-cols-5">
        <label className="flex flex-col gap-2 xl:col-span-1">
          <span className="text-[13px] font-extrabold text-[#111827]">Attendance Date</span>
          <DatePicker
            value={attendanceDate}
            onChange={onAttendanceDateChange}
            className="h-11 rounded-[12px] border border-[#d1d5db] px-4 text-[14px] text-[#111827] outline-none transition focus:border-[#3b82f6] focus:shadow-[0_0_0_4px_rgba(59,130,246,0.12)]"
          />
        </label>

        <label className="flex flex-col gap-2 xl:col-span-1">
          <span className="text-[13px] font-extrabold text-[#111827]">Department</span>
          {selectField(<>
            <option value="All">All Departments</option>
            {departmentOptions.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </>, department, (event) => onDepartmentChange(event.target.value))}
        </label>

        <label className="flex flex-col gap-2 xl:col-span-1">
          <span className="text-[13px] font-extrabold text-[#111827]">Employee Search</span>
          <input
            type="search"
            value={searchQuery}
            onChange={(event) => onSearchQueryChange(event.target.value)}
            placeholder="Search employee"
            className="h-11 rounded-[12px] border border-[#d1d5db] px-4 text-[14px] text-[#111827] outline-none transition placeholder:text-[#9ca3af] focus:border-[#3b82f6] focus:shadow-[0_0_0_4px_rgba(59,130,246,0.12)]"
          />
        </label>

        <label className="flex flex-col gap-2 xl:col-span-1">
          <span className="text-[13px] font-extrabold text-[#111827]">Status</span>
          {selectField(<>
            {(statusOptions.length > 0 ? statusOptions : ['All']).map((option) => (
              <option key={option} value={option}>
                {option === 'All' ? 'All Status' : option}
              </option>
            ))}
          </>, statusFilter, (event) => onStatusFilterChange(event.target.value))}
        </label>

        <div className="flex items-end xl:col-span-1">
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="flex h-11 w-full items-center justify-center rounded-[12px] bg-[#3b82f6] px-5 text-[14px] font-extrabold text-white transition hover:bg-[#2563eb] disabled:cursor-not-allowed disabled:opacity-70"
          >
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>
      </div>
    </div>
  )
}

export default CompanyAttendanceFilters
