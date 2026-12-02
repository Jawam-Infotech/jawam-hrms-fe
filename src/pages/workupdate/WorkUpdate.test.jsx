// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import WorkUpdate from './WorkUpdate.jsx'

vi.mock('../../layouts/DashboardLayout', () => ({
  default: ({ children }) => <div data-testid="dashboard-layout">{children}</div>,
}))

vi.mock('../../services/api/index.js', () => ({
  hrOpsApi: {
    getDirectives: vi.fn(),
    getWorkItems: vi.fn(),
    getWorkUpdates: vi.fn(),
    createWorkItem: vi.fn(),
    submitWorkUpdate: vi.fn(),
    amendWorkUpdate: vi.fn(),
    actOnDirective: vi.fn(),
    actOnWorkItem: vi.fn(),
    requestDirectiveCompletion: vi.fn(),
    getCompletionEvidence: vi.fn(),
    downloadEvidence: vi.fn(),
  },
  timesheetApi: {
    getEmployeeDashboard: vi.fn(),
  },
}))

import { hrOpsApi, timesheetApi } from '../../services/api/index.js'

afterEach(cleanup)

describe('WorkUpdate Page (C-01 Live HR Ops API Integration)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    timesheetApi.getEmployeeDashboard.mockResolvedValue({ date: '2026-12-01' })
    hrOpsApi.getDirectives.mockResolvedValue([
      {
        id: 9,
        title: 'Complete Q4 Audit',
        domain: 'HR',
        priority: 'HIGH',
        status: 'ASSIGNED',
        guidance: 'Finalize all records',
        due_date: '2026-12-15',
      },
    ])
    hrOpsApi.getWorkItems.mockResolvedValue([
      {
        id: 4,
        title: 'Improve HR Onboarding',
        description: 'Streamline checklist',
        status: 'ACTIVE',
      },
    ])
    hrOpsApi.getWorkUpdates.mockResolvedValue([])
  })

  it('loads directives, work items, and work updates from server APIs instead of localStorage', async () => {
    render(<WorkUpdate />)

    await waitFor(() => {
      expect(hrOpsApi.getDirectives).toHaveBeenCalledTimes(1)
      expect(hrOpsApi.getWorkItems).toHaveBeenCalledTimes(1)
      expect(hrOpsApi.getWorkUpdates).toHaveBeenCalledTimes(1)
      expect(screen.getByText('Complete Q4 Audit')).toBeDefined()
    })

    // Accept an ASSIGNED directive
    hrOpsApi.actOnDirective.mockResolvedValue({ status: 'ACCEPTED' })
    fireEvent.click(screen.getByRole('button', { name: 'Accept' }))
    await waitFor(() => {
      expect(hrOpsApi.actOnDirective).toHaveBeenCalledWith(9, 'accept')
    })

    // Switch to Work Items tab and verify work item renders
    fireEvent.click(screen.getByRole('button', { name: /HR Work Items/i }))
    await waitFor(() => {
      expect(screen.getByText('Improve HR Onboarding')).toBeDefined()
    })
  })
})
