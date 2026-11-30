import { useEffect } from 'react'

function PayslipPdfViewer({ pdfUrl, onClose }) {
  useEffect(() => {
    if (!pdfUrl) return undefined

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') onClose?.()
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onClose, pdfUrl])

  if (!pdfUrl) return null

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Payslip PDF viewer"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose?.()
      }}
    >
      <div
        className="flex h-[calc(100vh-1rem)] w-full max-w-6xl overflow-hidden rounded-2xl bg-white shadow-2xl sm:h-[calc(100vh-2rem)]"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <iframe title="Payslip PDF document" src={pdfUrl} className="h-full w-full" />
      </div>
    </div>
  )
}

export default PayslipPdfViewer
