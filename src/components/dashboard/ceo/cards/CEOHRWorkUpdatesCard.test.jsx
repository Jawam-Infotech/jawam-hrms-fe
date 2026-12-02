// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import CEOHRWorkUpdatesCard from './CEOHRWorkUpdatesCard.jsx'

vi.mock('../../../../services/api/index.js', () => ({
  hrOpsApi: {
    getDirectives: vi.fn(),
    getWorkUpdates: vi.fn(),
    getBlockers: vi.fn(),
    getCEOWorkload: vi.fn(),
    getCompletionEvidence: vi.fn(),
    downloadEvidence: vi.fn(),
  },
}))

vi.mock('../../../../services/api/employee.api.js', () => ({
  getEmployees: vi.fn().mockResolvedValue({ results: [] }),
}))

import { hrOpsApi } from '../../../../services/api/index.js'

afterEach(cleanup)

describe('CEOHRWorkUpdatesCard (C-01 & Active Directive Count)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    hrOpsApi.getWorkUpdates.mockResolvedValue([
      {
        id: 1,
        local_date: '2026-12-01',
        employee_name: 'HR Rohit',
        today_summary: 'Completed HR review',
      },
    ])
    hrOpsApi.getBlockers.mockResolvedValue([])
    hrOpsApi.getCEOWorkload.mockResolvedValue([])
  })

  it('aligns Active directive count with the 4 backend active statuses (excludes REOPENED) and downloads evidence using original_name', async () => {
    hrOpsApi.getDirectives.mockResolvedValue([
      { id: 1, title: 'D1', status: 'ASSIGNED' },
      { id: 2, title: 'D2', status: 'ACCEPTED' },
      { id: 3, title: 'D3', status: 'IN_PROGRESS', completion_request: { id: 77 } },
      { id: 4, title: 'D4', status: 'CLARIFICATION_REQUESTED' },
      { id: 5, title: 'D5', status: 'REOPENED' },
      { id: 6, title: 'D6', status: 'COMPLETED' },
    ])
    hrOpsApi.getCompletionEvidence.mockResolvedValue([
      { id: 91, original_name: 'ceo-evidence-file.pdf' },
    ])

    render(<CEOHRWorkUpdatesCard />)

    await waitFor(() => {
      // Total Directives = 6, Active = 4 (excludes REOPENED and COMPLETED), Completed = 1
      expect(screen.getByText('Active').parentElement.textContent).toContain('4')
      expect(screen.getByText('2026-12-01')).toBeDefined()
    })

    fireEvent.click(screen.getByRole('button', { name: /Assigned Directives \(6\)/i }))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Evidence' })).toBeDefined()
    })

    fireEvent.click(screen.getByRole('button', { name: 'Evidence' }))
    await waitFor(() => {
      expect(hrOpsApi.getCompletionEvidence).toHaveBeenCalledWith(77)
      expect(screen.getByText('ceo-evidence-file.pdf')).toBeDefined()
    })
  })
})
