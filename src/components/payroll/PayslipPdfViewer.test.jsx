/* @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import PayslipPdfViewer from './PayslipPdfViewer.jsx'

afterEach(cleanup)

describe('PayslipPdfViewer', () => {
  it('closes from the backdrop and Escape, but not from inside the viewer', () => {
    const onClose = vi.fn()
    render(<PayslipPdfViewer pdfUrl="blob:test" filename="Payslip.pdf" onClose={onClose} />)

    const dialog = screen.getByRole('dialog')
    fireEvent.mouseDown(screen.getByTitle('Payslip PDF document'))
    expect(onClose).not.toHaveBeenCalled()

    fireEvent.mouseDown(dialog)
    expect(onClose).toHaveBeenCalledTimes(1)

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('does not render a custom header or editing controls', () => {
    render(<PayslipPdfViewer pdfUrl="blob:test" filename="Payslip.pdf" onClose={vi.fn()} />)

    expect(screen.queryByText('Payslip PDF')).toBeNull()
    expect(screen.queryByRole('link', { name: /download/i })).toBeNull()
    expect(screen.queryByText(/undo|redo|annotation|draw/i)).toBeNull()
    expect(screen.getByTitle('Payslip PDF document')).toBeTruthy()
  })
})
