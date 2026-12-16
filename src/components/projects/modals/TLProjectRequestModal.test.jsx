// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import TLProjectRequestModal from './TLProjectRequestModal.jsx'

const BASE_EXISTING = {
  id: 42,
  name: 'Portal Rewrite',
  description: 'Rewrite internal portal.',
  proposed_start_date: '2027-01-10',
  proposed_end_date: '2027-03-20',
  business_justification: 'Reduces manual ticketing.',
}

afterEach(cleanup)

describe('TLProjectRequestModal (Phase 7 status & read-only gating)', () => {
  it('supports new project request creation with all required canonical fields', () => {
    const onSubmitRequest = vi.fn()
    render(
      <TLProjectRequestModal
        isOpen
        initialData={null}
        onClose={vi.fn()}
        onSubmitRequest={onSubmitRequest}
        onSaveEditRequest={vi.fn()}
      />
    )

    fireEvent.change(screen.getByLabelText(/Project Name/i), { target: { value: 'New Analytics' } })
    fireEvent.change(screen.getByLabelText(/Description/i), { target: { value: 'BI dashboards' } })
    fireEvent.change(screen.getByLabelText(/Proposed Start Date/i), { target: { value: '2027-02-01' } })
    fireEvent.change(screen.getByLabelText(/Proposed Target End Date/i), { target: { value: '2027-05-01' } })
    fireEvent.change(screen.getByLabelText(/Business Justification/i), { target: { value: 'Exec visibility' } })

    fireEvent.click(screen.getByRole('button', { name: 'Submit to CEO for Approval' }))
    expect(onSubmitRequest).toHaveBeenCalledTimes(1)
    expect(onSubmitRequest).toHaveBeenCalledWith({
      name: 'New Analytics',
      description: 'BI dashboards',
      proposed_start_date: '2027-02-01',
      proposed_end_date: '2027-05-01',
      business_justification: 'Exec visibility',
      requestId: null,
      isResubmit: false,
    })
  })

  it('keeps PENDING_CEO_APPROVAL editable and saves changed fields via partial PATCH', () => {
    const onSaveEditRequest = vi.fn()
    const onSubmitRequest = vi.fn()

    render(
      <TLProjectRequestModal
        isOpen
        initialData={{ ...BASE_EXISTING, status: 'PENDING_CEO_APPROVAL' }}
        onClose={vi.fn()}
        onSubmitRequest={onSubmitRequest}
        onSaveEditRequest={onSaveEditRequest}
      />
    )

    const nameInput = screen.getByLabelText(/Project Name/i)
    expect(nameInput).toBeEnabled()
    fireEvent.change(nameInput, { target: { value: 'Portal Rewrite v2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))

    expect(onSaveEditRequest).toHaveBeenCalledTimes(1)
    expect(onSaveEditRequest).toHaveBeenCalledWith(42, { name: 'Portal Rewrite v2' })
    expect(onSubmitRequest).not.toHaveBeenCalled()
  })

  it('retains both Save Draft Edits (PATCH) and Resubmit for CEO Review on CLARIFICATION_REQUESTED', () => {
    const onSaveEditRequest = vi.fn()
    const onSubmitRequest = vi.fn()

    render(
      <TLProjectRequestModal
        isOpen
        initialData={{
          ...BASE_EXISTING,
          status: 'CLARIFICATION_REQUESTED',
          decision_reason: 'Clarify Q2 scope.',
        }}
        onClose={vi.fn()}
        onSubmitRequest={onSubmitRequest}
        onSaveEditRequest={onSaveEditRequest}
      />
    )

    expect(screen.getByText('Clarify Q2 scope.')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(/Business Justification/i), {
      target: { value: 'Updated justification for Q2' },
    })

    fireEvent.click(screen.getByRole('button', { name: 'Save Draft Edits' }))
    expect(onSaveEditRequest).toHaveBeenCalledWith(42, {
      business_justification: 'Updated justification for Q2',
    })

    fireEvent.click(screen.getByRole('button', { name: 'Resubmit for CEO Review' }))
    expect(onSubmitRequest).toHaveBeenCalledWith({
      name: 'Portal Rewrite',
      description: 'Rewrite internal portal.',
      proposed_start_date: '2027-01-10',
      proposed_end_date: '2027-03-20',
      business_justification: 'Updated justification for Q2',
      requestId: 42,
      isResubmit: true,
    })
  })

  it.each(['APPROVED', 'REJECTED', 'WITHDRAWN'])(
    'renders terminal status %s strictly read-only with close/cancel still enabled',
    (terminalStatus) => {
      const onClose = vi.fn()
      render(
        <TLProjectRequestModal
          isOpen
          initialData={{ ...BASE_EXISTING, status: terminalStatus }}
          onClose={onClose}
          onSubmitRequest={vi.fn()}
          onSaveEditRequest={vi.fn()}
        />
      )

      expect(screen.getByLabelText(/Project Name/i)).toBeDisabled()
      expect(screen.getByLabelText(/Description/i)).toBeDisabled()
      expect(screen.getByLabelText(/Proposed Start Date/i)).toBeDisabled()
      expect(screen.getByLabelText(/Proposed Target End Date/i)).toBeDisabled()
      expect(screen.getByLabelText(/Business Justification/i)).toBeDisabled()

      expect(screen.queryByRole('button', { name: /Save/i })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Resubmit/i })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Submit/i })).not.toBeInTheDocument()

      const cancelBtn = screen.getByRole('button', { name: 'Cancel' })
      expect(cancelBtn).toBeEnabled()
      fireEvent.click(cancelBtn)
      expect(onClose).toHaveBeenCalledTimes(1)
    }
  )

  it.each(['ARCHIVED_LEGACY', ''])(
    'renders existing request with unsupported status %j as read-only without mislabeling as terminal or rejected',
    (unsupportedStatus) => {
      const onClose = vi.fn()
      const onSaveEditRequest = vi.fn()
      const onSubmitRequest = vi.fn()

      const { container } = render(
        <TLProjectRequestModal
          isOpen
          initialData={{ ...BASE_EXISTING, status: unsupportedStatus }}
          onClose={onClose}
          onSubmitRequest={onSubmitRequest}
          onSaveEditRequest={onSaveEditRequest}
        />
      )

      expect(screen.getByLabelText(/Project Name/i)).toBeDisabled()
      expect(screen.getByLabelText(/Description/i)).toBeDisabled()
      expect(screen.getByLabelText(/Proposed Start Date/i)).toBeDisabled()
      expect(screen.getByLabelText(/Proposed Target End Date/i)).toBeDisabled()
      expect(screen.getByLabelText(/Business Justification/i)).toBeDisabled()

      expect(screen.queryByRole('button', { name: /Save/i })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Resubmit/i })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Submit/i })).not.toBeInTheDocument()

      const banner = screen.getByText(/are read-only and cannot be edited or resubmitted/i)
      expect(banner).toBeInTheDocument()
      expect(banner.textContent.toLowerCase()).not.toContain('final')
      expect(banner.textContent.toLowerCase()).not.toContain('rejected')

      // Programmatic submit cannot invoke handlers
      fireEvent.submit(container.querySelector('form'))
      expect(onSaveEditRequest).not.toHaveBeenCalled()
      expect(onSubmitRequest).not.toHaveBeenCalled()

      // Cancel and close remain available
      fireEvent.click(screen.getByRole('button', { name: 'Close modal' }))
      expect(onClose).toHaveBeenCalledTimes(1)
    }
  )
})
