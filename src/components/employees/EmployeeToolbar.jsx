import Button from '../ui/Button.jsx'

const selectClassName = 'w-full appearance-none rounded-full border border-[#d1d5db] bg-white px-4 py-3 pr-10 text-[14px] font-medium text-[#111827] outline-none focus:border-[#3b82f6]'

function FilterSelect({ value, onChange, children, ariaLabel }) {
  return (
    <div className="relative">
      <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={ariaLabel} className={selectClassName}>
        {children}
      </select>
      <span className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-[#6b7280]" aria-hidden="true">
        <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4">
          <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.168l3.71-3.938a.75.75 0 1 1 1.08 1.04l-4.25 4.51a.75.75 0 0 1-1.08 0l-4.25-4.51a.75.75 0 0 1 .02-1.06Z" clipRule="evenodd" />
        </svg>
      </span>
    </div>
  )
}

function EmployeeToolbar({
  sortOrder,
  onSortToggle,
  roleFilter,
  onRoleChange,
  departmentFilter,
  onDepartmentChange,
  departmentOptions,
  onResetFilters,
}) {
  return (
    <div className="flex items-center gap-3">
      <FilterSelect value={roleFilter} onChange={onRoleChange} ariaLabel="Role filter">
        <option value="all">All Roles</option>
        <option value="EMPLOYEE">Employee</option>
        <option value="TL">Team Lead</option>
        <option value="HR">HR</option>
        <option value="CEO">CEO</option>
      </FilterSelect>

      <FilterSelect value={departmentFilter} onChange={onDepartmentChange} ariaLabel="Department filter">
        <option value="all">All Departments</option>
        {departmentOptions.map((department) => (
          <option key={department.value} value={department.value}>
            {department.label}
          </option>
        ))}
      </FilterSelect>

      <Button
        type="button"
        onClick={onSortToggle}
        className="rounded-full bg-[#3b82f6] px-5 py-3 text-[14px] font-extrabold text-white transition-all duration-200 hover:bg-[#2563eb]"
      >
        Sort by ID {sortOrder === 'asc' ? '↑' : '↓'}
      </Button>

      <Button
        type="button"
        onClick={onResetFilters}
        className="rounded-full border border-[#d1d5db] bg-white px-5 py-3 text-[14px] font-semibold text-[#111827] transition-all duration-200 hover:bg-[#f8fafc]"
      >
        Reset
      </Button>
    </div>
  )
}

export default EmployeeToolbar
