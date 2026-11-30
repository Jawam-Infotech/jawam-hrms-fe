function SelectField({
  label,
  id,
  value,
  onChange,
  onBlur,
  required,
  options,
  placeholder,
  className,
  labelClass = 'mb-[4px] block text-[18px] leading-[1.2] font-extrabold max-[760px]:text-lg',
  disabled = false,
}) {
  return (
    <div className="block">
      <label className={labelClass} htmlFor={id}>
        {label}
        {required && <span className="ml-1 text-[#3b82f6]">*</span>}
      </label>
      <div className="relative">
      <select
        className={`${className || ''} appearance-none pr-10`}
        id={id}
        name={id}
        value={value}
        onChange={onChange}
        onBlur={onBlur}
        required={required}
        disabled={disabled}
      >
        {placeholder && (
          <option value="">
            {placeholder}
          </option>
        )}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <span className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-[#6b7280]" aria-hidden="true">
        <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4"><path fillRule="evenodd" d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.168l3.71-3.938a.75.75 0 1 1 1.08 1.04l-4.25 4.51a.75.75 0 0 1-1.08 0l-4.25-4.51a.75.75 0 0 1 .02-1.06Z" clipRule="evenodd" /></svg>
      </span>
      </div>
    </div>
  )
}

export default SelectField
