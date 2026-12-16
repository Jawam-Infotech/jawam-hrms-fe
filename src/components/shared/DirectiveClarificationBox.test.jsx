// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import DirectiveClarificationBox from './DirectiveClarificationBox.jsx'

afterEach(cleanup)

describe('DirectiveClarificationBox (Phase 2)', () => {
  it('renders nothing when open_clarification is null or undefined', () => {
    const { container } = render(<DirectiveClarificationBox clarification={null} />)
    expect(container.firstChild).toBeNull()
  })

  it('displays unanswered clarification question and raised_at with Awaiting CEO answer badge', () => {
    render(
      <DirectiveClarificationBox
        clarification={{
          id: 5,
          note: 'Which FY window applies to headcount metrics?',
          raised_at: '2026-12-01T10:15:00+05:30',
          response: null,
          responded_at: null,
          response_present: false,
        }}
      />
    )

    expect(screen.getByText('Awaiting CEO answer')).toBeDefined()
    expect(screen.getByText(/Which FY window applies to headcount metrics\?/)).toBeDefined()
    expect(screen.getByText(/Raised: 2026-12-01 10:15 AM/)).toBeDefined()
    expect(screen.queryByText(/CEO Response:/i)).toBeNull()
    expect(screen.queryByText(/Responded:/i)).toBeNull()
  })

  it('treats response_present as authoritative and suppresses misleading response text when response_present is false', () => {
    render(
      <DirectiveClarificationBox
        clarification={{
          id: 6,
          note: 'Need budget confirmation',
          raised_at: '2026-12-01T09:00:00+05:30',
          response: 'Should not display when response_present is false',
          responded_at: '2026-12-01T11:00:00+05:30',
          response_present: false,
        }}
      />
    )

    expect(screen.getByText('Awaiting CEO answer')).toBeDefined()
    expect(screen.queryByText(/Should not display/i)).toBeNull()
    expect(screen.queryByText(/Responded:/i)).toBeNull()
  })

  it('displays answered clarification with CEO response and responded_at', () => {
    render(
      <DirectiveClarificationBox
        clarification={{
          id: 7,
          note: 'Include regional contractors?',
          raised_at: '2026-12-01T10:00:00+05:30',
          response: 'Yes, include APAC contractors only.',
          responded_at: '2026-12-01T14:45:00+05:30',
          response_present: true,
        }}
      />
    )

    expect(screen.getByText('Answered')).toBeDefined()
    expect(screen.getByText(/Include regional contractors\?/)).toBeDefined()
    expect(screen.getByText(/Raised: 2026-12-01 10:00 AM/)).toBeDefined()
    expect(screen.getByText(/Yes, include APAC contractors only\./)).toBeDefined()
    expect(screen.getByText(/Responded: 2026-12-01 2:45 PM/)).toBeDefined()
  })

  it('handles nullable text and timestamp fields safely without empty headings', () => {
    render(
      <DirectiveClarificationBox
        clarification={{
          id: 8,
          note: null,
          raised_at: null,
          response: null,
          responded_at: null,
          response_present: true,
        }}
      />
    )

    expect(screen.getByText('Answered')).toBeDefined()
    expect(screen.queryByText(/Question:/i)).toBeNull()
    expect(screen.queryByText(/Raised:/i)).toBeNull()
    expect(screen.queryByText(/CEO Response:/i)).toBeNull()
    expect(screen.queryByText(/Responded:/i)).toBeNull()
  })
})
