// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import StatusBadge from './StatusBadge.jsx'

afterEach(cleanup)

describe('StatusBadge', () => {
  it('preserves existing project/task labels and renders readable HR directive/request statuses', () => {
    render(
      <div>
        <StatusBadge status="PENDING_TL_REVIEW" />
        <StatusBadge status="ASSIGNED" />
        <StatusBadge status="ACCEPTED" />
        <StatusBadge status="IN_PROGRESS" />
        <StatusBadge status="CLARIFICATION_REQUESTED" />
        <StatusBadge status="REOPENED" />
        <StatusBadge status="WITHDRAWN" />
        <StatusBadge status="SUPERSEDED" />
      </div>
    )

    expect(screen.getByText('Under TL Review')).toBeDefined()
    expect(screen.getByText('Assigned')).toBeDefined()
    expect(screen.getByText('Accepted')).toBeDefined()
    expect(screen.getByText('In Progress')).toBeDefined()
    expect(screen.getByText('Clarification Requested')).toBeDefined()
    expect(screen.getByText('Reopened')).toBeDefined()
    expect(screen.getByText('Withdrawn')).toBeDefined()
    expect(screen.getByText('Superseded')).toBeDefined()
  })
})
