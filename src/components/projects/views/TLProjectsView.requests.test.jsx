// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import TLProjectsView from './TLProjectsView.jsx'

afterEach(cleanup)

describe('TLProjectsView project request lists (Phase 7)', () => {
  const currentUser = { id: 14, name: 'TL Lead', role: 'TL' }

  it('renders approved requests only in the approved banner, keeps rejected/withdrawn in Past Project Requests, and excludes other TLs', () => {
    const requests = [
      {
        id: 1,
        requested_by_id: 14,
        name: 'Approved Portal Initiative',
        status: 'APPROVED',
      },
      {
        id: 2,
        requested_by_id: 14,
        name: 'Rejected Billing Overhaul',
        status: 'REJECTED',
        decision_reason: 'Deferred to next year',
      },
      {
        id: 3,
        requested_by_id: 14,
        name: 'Withdrawn Legacy Migration',
        status: 'WITHDRAWN',
      },
      {
        id: 4,
        requested_by_id: 99,
        name: 'Other TL Approved Request',
        status: 'APPROVED',
      },
      {
        id: 5,
        requested_by_id: 99,
        name: 'Other TL Rejected Request',
        status: 'REJECTED',
        decision_reason: 'Private reason',
      },
    ]

    render(
      <TLProjectsView
        projects={[]}
        tlProjectRequests={requests}
        currentUser={currentUser}
        onOpenRequestModal={vi.fn()}
        onOpenRequestDetail={vi.fn()}
        onWithdrawRequest={vi.fn()}
      />
    )

    // Approved request appears exactly once (only inside Approved banner, not duplicated in Past Project Requests)
    expect(screen.getAllByText(/Approved Portal Initiative/i)).toHaveLength(1)
    expect(screen.getByText('Project Request Approved by CEO!')).toBeInTheDocument()

    // Past Project Requests contains REJECTED and WITHDRAWN own requests, never APPROVED and never other TL's requests
    const pastHeading = screen.getByText('Past Project Requests (Read-Only)')
    const pastSection = pastHeading.closest('div')
    expect(within(pastSection).getByText('Rejected Billing Overhaul')).toBeInTheDocument()
    expect(within(pastSection).getByText('Withdrawn Legacy Migration')).toBeInTheDocument()
    expect(within(pastSection).queryByText(/Approved Portal Initiative/i)).not.toBeInTheDocument()

    // Other TL's requests must remain completely excluded
    expect(screen.queryByText(/Other TL Approved Request/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Other TL Rejected Request/i)).not.toBeInTheDocument()
  })
})
