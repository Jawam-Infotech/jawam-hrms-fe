import { getMediaUrl } from '../../utils/mediaUrl.js'
import { getCompanyTenure } from '../../utils/tenureUtils.js'
function EmployeeProfileHeader({ employee, hideMissingSensitiveFields = false, hideJoiningDate = false, showTenure = true }) {
  const displayValue = (value) => value === null || value === undefined || String(value).trim() === '' ? 'N/A' : value
  const avatarInitial = employee.name?.charAt(0)?.toUpperCase() || 'U'
  const contactNumber = employee.phone
  const joiningDate = employee.joiningDate || employee.date_of_joining
  const contactDisplayValue = hideMissingSensitiveFields ? null : contactNumber
  const joiningDateDisplayValue = hideJoiningDate || hideMissingSensitiveFields ? null : joiningDate
  const tenure = showTenure ? getCompanyTenure(employee) : null


  return (
    <div className="flex items-center gap-6 rounded-[24px] border border-[#e5e7eb] bg-white p-6 shadow-sm max-[760px]:flex-col max-[760px]:items-start">
      <div className="flex h-28 w-28 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#e6f9f0] text-[42px] font-black text-[#10b981]">
        {employee.avatar || employee.photo ? (
          <img
            src={getMediaUrl(employee.avatar || employee.photo)}
            alt={`${employee.name} avatar`}
            className="size-full object-cover"
          />
        ) : (
          avatarInitial
        )}
      </div>
      <div>
        <h2 className="text-[28px] font-black text-[#111827]">{employee.name}</h2>
        <p className="mt-1 text-[16px] font-semibold text-[#3b82f6]">{displayValue(employee.designation)}</p>
        <div className="mt-4 grid gap-x-8 gap-y-2 text-[14px] text-[#5f6679] sm:grid-cols-2">
          <p><span className="font-semibold text-[#111827]">Role:</span> {displayValue(employee.role)}</p>
          <p><span className="font-semibold text-[#111827]">Contact No:</span> {displayValue(contactDisplayValue)}</p>
          <p><span className="font-semibold text-[#111827]">Email:</span> {displayValue(employee.email)}</p>
          <p><span className="font-semibold text-[#111827]">Date of Joining:</span> {displayValue(joiningDateDisplayValue)}</p>
          {showTenure && (
            <p><span className="font-semibold text-[#111827]">Tenure:</span> {displayValue(tenure?.label)}</p>
          )}
        </div>
      </div>
    </div>
  )
}

export default EmployeeProfileHeader
