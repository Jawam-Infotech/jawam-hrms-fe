/* @vitest-environment jsdom */

import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import HolidayFormModal from './HolidayFormModal.jsx'

const values = { holidayName: '', holidayDate: '' }

describe('HolidayFormModal', () => {
  it('closes on outside click but not when interacting with the form', () => {
    const onClose = vi.fn()
    const { container } = render(<HolidayFormModal isOpen values={values} onClose={onClose} onChange={vi.fn()} onSubmit={vi.fn()} />)
    fireEvent.mouseDown(screen.getByRole('textbox'))
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.mouseDown(container.firstElementChild)
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
