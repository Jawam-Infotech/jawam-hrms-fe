function LeaveToolbar({ search = '', onSearchChange }) {
  return (
    <section aria-label="Leave request search" className="rounded-[20px] border border-[#e5e7eb] bg-white p-4 shadow-sm">
      <div className="min-w-0 flex-1"><label htmlFor="leave-search" className="sr-only">Search leave requests</label><input id="leave-search" type="search" value={search} onChange={(event) => onSearchChange?.(event.target.value)} placeholder="Search employee" autoComplete="off" className="h-11 w-full rounded-xl border border-[#d1d5db] px-3 text-[14px] text-[#111827] outline-none transition focus:border-[#3b82f6] focus:ring-2 focus:ring-[#bfdbfe]/50" /></div>
    </section>
  )
}

export default LeaveToolbar
