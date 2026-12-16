// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import DirectiveDetailModal from './DirectiveDetailModal.jsx'

afterEach(cleanup)

describe('DirectiveDetailModal (Phase 4 E12)', () => {
  it('returns null when detailState is null', () => {
    const { container } = render(<DirectiveDetailModal detailState={null} />)
    expect(container.firstChild).toBeNull()
  })

  it('renders loading and error states with Retry callback', () => {
    const onRetry = vi.fn()
    const { rerender } = render(
      <DirectiveDetailModal
        detailState={{ directiveId: 12, loading: true, error: '', data: null }}
        onClose={vi.fn()}
        onRetry={onRetry}
      />
    )
    expect(screen.getByText('Loading directive details...')).toBeDefined()

    rerender(
      <DirectiveDetailModal
        detailState={{
          directiveId: 12,
          loading: false,
          error: 'Could not load directive.',
          data: null,
        }}
        onClose={vi.fn()}
        onRetry={onRetry}
      />
    )
    expect(screen.getByText('Could not load directive.')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(onRetry).toHaveBeenCalledWith(12)
  })

  it('displays all six E12 fields, chronological progress_history without edit controls, clarification, and cancellation details', () => {
    render(
      <DirectiveDetailModal
        ownerDisplayName="Rohit Sharma"
        detailState={{
          directiveId: 19,
          loading: false,
          error: '',
          assignedByName: 'CEO Admin',
          data: {
            id: 19,
            title: 'Annual Compliance Signoff',
            domain: 'Compliance',
            priority: 'HIGH',
            status: 'IN_PROGRESS',
            due_date: '2026-12-20',
            owner_id: 14,
            guidance: 'Verify policy acknowledgement from every department lead.',
            evidence_required: true,
            assigned_by_id: 2,
            created_at: '2026-12-01T09:15:00+05:30',
            latest_completion_request: { id: 88, decision: null },
            open_clarification: {
              id: 5,
              note: 'Include regional contractors?',
              raised_at: '2026-12-01T10:00:00+05:30',
              response: 'Yes, include all contractors.',
              responded_at: '2026-12-01T11:30:00+05:30',
              response_present: true,
            },
            latest_cancellation_request: {
              id: 31,
              status: 'REJECTED',
              decision: 'REJECTED',
              reason: 'Need extra week',
              decision_reason: 'Board deadline fixed',
              can_withdraw: false,
            },
            latest_progress: {
              id: 202,
              history_id: 95,
              percentage: 80,
              work_summary: 'Collected 4 of 5 department signoffs',
              next_action: 'Follow up with Finance lead',
              recorded_at: '2026-12-03T17:00:00+05:30',
            },
            progress_history: [
              {
                id: 202,
                history_id: 95,
                percentage: 80,
                work_summary: 'Collected 4 of 5 department signoffs',
                next_action: 'Follow up with Finance lead',
                recorded_at: '2026-12-03T17:00:00+05:30',
              },
              {
                id: 201,
                history_id: 90,
                percentage: 40,
                work_summary: 'Initial policy circulation',
                next_action: 'Collect responses',
                recorded_at: '2026-12-02T14:00:00+05:30',
              },
            ],
          },
        }}
        onClose={vi.fn()}
      />
    )

    expect(screen.getByText('Annual Compliance Signoff')).toBeDefined()
    expect(screen.getByText('CEO Admin')).toBeDefined()
    expect(screen.getByText('Rohit Sharma')).toBeDefined()
    expect(screen.getByText('2026-12-01 9:15 AM')).toBeDefined()
    expect(screen.getByText('Required (attachments mandatory)')).toBeDefined()
    expect(
      screen.getByText('Verify policy acknowledgement from every department lead.')
    ).toBeDefined()
    expect(screen.getByText('Answered')).toBeDefined()
    expect(screen.getByText('Cancellation rejected')).toBeDefined()
    expect(screen.getByText('80%')).toBeDefined()
    expect(screen.getByText('Progress History (2)')).toBeDefined()
    expect(screen.getByText('Progress: 80%')).toBeDefined()
    expect(screen.getByText('Progress: 40%')).toBeDefined()
    expect(screen.getByText('Initial policy circulation')).toBeDefined()

    // Ensure progress_history is read-only (no edit or delete buttons)
    expect(screen.queryByRole('button', { name: /Edit/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /Delete/i })).toBeNull()
  })

  it('handles nullable or missing E12 fields safely without assuming IDs are names', () => {
    render(
      <DirectiveDetailModal
        detailState={{
          directiveId: 25,
          loading: false,
          error: '',
          assignedByName: '',
          data: {
            id: 25,
            title: 'Minimal Directive',
            status: 'ASSIGNED',
            owner_id: 18,
            guidance: null,
            evidence_required: false,
            assigned_by_id: 99,
            created_at: null,
            latest_progress: null,
            progress_history: null,
          },
        }}
        onClose={vi.fn()}
      />
    )

    expect(screen.getByText('User #99')).toBeDefined()
    expect(screen.getByText('User #18')).toBeDefined()
    expect(screen.getByText('Optional')).toBeDefined()
    expect(screen.getByText('No guidance provided.')).toBeDefined()
    expect(screen.getByText('No progress updates recorded yet.')).toBeDefined()
    expect(screen.getByText('No progress history recorded yet.')).toBeDefined()

    // Verify proper UTF-8 close (×) and em-dash (—) characters
    const closeBtn = screen.getByRole('button', { name: 'Close directive details' })
    expect(closeBtn.textContent).toBe('×')
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(1)
  })

  it('renders em-dash fallback for missing progress percentage or summary with proper UTF-8 characters', () => {
    render(
      <DirectiveDetailModal
        detailState={{
          directiveId: 26,
          loading: false,
          error: '',
          data: {
            id: 26,
            title: 'Fallback Char Directive',
            status: 'ACCEPTED',
            evidence_required: false,
            created_at: null,
            latest_progress: {
              id: 1,
              percentage: null,
              work_summary: '',
            },
            progress_history: [
              {
                id: 1,
                percentage: null,
                work_summary: '',
              },
            ],
          },
        }}
        onClose={vi.fn()}
      />
    )

    expect(screen.getByRole('button', { name: 'Close directive details' }).textContent).toBe('×')
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(4)
    expect(screen.getByText('Progress: —')).toBeDefined()
  })
})
