// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import DirectiveCancellationBox from './DirectiveCancellationBox.jsx'

afterEach(cleanup)

describe('DirectiveCancellationBox (Phase 3)', () => {
  it('returns null when cancellationRequest is missing or empty', () => {
    const { container } = render(<DirectiveCancellationBox cancellationRequest={null} />)
    expect(container.firstChild).toBeNull()
  })

  it('displays status badge, reason, decision_reason, withdrawal_reason, and optional actions safely', () => {
    render(
      <DirectiveCancellationBox
        cancellationRequest={{
          id: 41,
          status: 'REJECTED',
          decision: 'REJECTED',
          reason: 'Team overloaded',
          decision_reason: 'High priority milestone',
          withdrawal_reason: null,
          can_withdraw: false,
        }}
        actions={<button type="button">Custom Action</button>}
      />
    )

    expect(screen.getByText('Cancellation rejected')).toBeDefined()
    expect(screen.getByText(/Team overloaded/)).toBeDefined()
    expect(screen.getByText(/High priority milestone/)).toBeDefined()
    expect(screen.queryByText(/Withdrawal Reason:/i)).toBeNull()
    expect(screen.getByRole('button', { name: 'Custom Action' })).toBeDefined()
  })

  it('does not invent a status pill when status is missing on a nullable object', () => {
    render(
      <DirectiveCancellationBox
        cancellationRequest={{
          id: 42,
          status: null,
          decision: null,
          reason: 'Original explanation',
        }}
      />
    )

    expect(screen.queryByText(/Cancellation/i)).toBeNull()
    expect(screen.getByText(/Original explanation/)).toBeDefined()
  })
})
