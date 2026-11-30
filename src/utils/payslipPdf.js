export function getPayslipFilename(payroll) {
  const employeeId = payroll?.employee_code || payroll?.employee_id || payroll?.employee?.employee_code || payroll?.id || 'employee'
  const salaryMonth = payroll?.salary_month || payroll?.current_version?.calculation_inputs?.salary_month || 'payroll'
  return `Payslip_${employeeId}_${salaryMonth}.pdf`.replace(/[^a-zA-Z0-9_.-]+/g, '_')
}

const payslipPdfOptions = (payroll) => ({
  margin: [8, 8, 8, 8],
  filename: getPayslipFilename(payroll),
  image: { type: 'jpeg', quality: 0.98 },
  html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' },
  jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
  pagebreak: { mode: ['css', 'legacy'] },
})

export async function generatePayslipPdfBlob(element, payroll) {
  const { default: html2pdf } = await import('html2pdf.js')

  return html2pdf()
    .set(payslipPdfOptions(payroll))
    .from(element)
    .outputPdf('blob')
}

export async function downloadPayslipPreview(element, payroll) {
  const blob = await generatePayslipPdfBlob(element, payroll)
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = getPayslipFilename(payroll)
  anchor.click()
  URL.revokeObjectURL(url)
}
