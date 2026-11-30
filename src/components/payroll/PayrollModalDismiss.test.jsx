/* @vitest-environment jsdom */

import { fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup } from '@testing-library/react'
import GeneratePayrollModal from './GeneratePayrollModal.jsx'
import LateGenerationApprovalModal from './LateGenerationApprovalModal.jsx'
import PayrollSettingsModal from './PayrollSettingsModal.jsx'

describe('payroll modal outside-click behavior', () => {
  afterEach(cleanup)
  it.each([
    ['Generate Payroll', (onClose) => <GeneratePayrollModal isOpen onClose={onClose} onGenerate={vi.fn()} />],
    ['Late Generation Approval', (onClose) => <LateGenerationApprovalModal isOpen onClose={onClose} onApprove={vi.fn()} />],
    ['Payroll Settings', (onClose) => <PayrollSettingsModal isOpen onClose={onClose}><span>Holiday settings</span></PayrollSettingsModal>],
  ])('%s closes on backdrop click but not content click', (_, renderModal) => {
    const onClose = vi.fn()
    const { container } = render(renderModal(onClose))
    const backdrop = container.firstElementChild
    fireEvent.mouseDown(backdrop.firstElementChild)
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.mouseDown(backdrop)
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
