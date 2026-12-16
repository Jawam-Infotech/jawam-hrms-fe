// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import TimesheetGovernancePanel from './TimesheetGovernancePanel'
import { timesheetApi } from '../../services/api/index.js'
import { getEmployees } from '../../services/api/employee.api.js'

vi.mock('../../services/api/index.js', () => ({
  timesheetApi: {
    getDesignations: vi.fn(),
    getMissingManagerFlags: vi.fn(),
    proposeDesignation: vi.fn(),
    confirmDesignation: vi.fn(),
    resolveMissingManagerFlag: vi.fn(),
  },
}))

vi.mock('../../services/api/employee.api.js', () => ({
  getEmployees: vi.fn(),
}))

describe('TimesheetGovernancePanel', () => {
  afterEach(() => {
    cleanup()
  })

  beforeEach(() => {
    vi.clearAllMocks()
    timesheetApi.getDesignations.mockResolvedValue({ results: [] })
    timesheetApi.getMissingManagerFlags.mockResolvedValue({
      results: [
        {
          id: 7,
          employee_id: 21,
          employee_name: 'Emp Arjun',
          reason: 'No active manager mapped',
          status: 'OPEN',
        },
      ],
    })
    timesheetApi.resolveMissingManagerFlag.mockResolvedValue({ id: 7, status: 'RESOLVED' })
    timesheetApi.proposeDesignation.mockResolvedValue({ id: 10, status: 'PROPOSED' })
    timesheetApi.confirmDesignation.mockResolvedValue({ id: 10, status: 'CONFIRMED' })
    getEmployees.mockResolvedValue({
      results: [
        { id: 21, name: 'Emp Arjun', role: 'EMPLOYEE' },
        { id: 25, name: 'Lead Kavita', role: 'TL', is_active: true },
        { id: 26, name: 'Lead Inactive', role: 'TL', is_active: false },
        { id: 401, name: 'CEO Boss', role: 'CEO', is_active: true },
        { id: 501, name: 'HR Person', role: 'HR' },
        { id: 601, name: 'Blank Role User', role: '' },
        { id: 602, name: 'Missing Role User' },
        { id: 603, name: 'Custom Manager', role: 'MANAGER', is_active: true },
      ],
      next: null,
    })
  })

  it('prevents API call when resolution note is empty and shows validation error', async () => {
    render(<TimesheetGovernancePanel isCEO />)

    await waitFor(() => {
      expect(screen.getByLabelText('New reporting manager for flag 7')).toBeInTheDocument()
    })

    fireEvent.change(screen.getByLabelText('New reporting manager for flag 7'), {
      target: { value: '25' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Assign & Resolve/i }))

    expect(screen.getByText(/Enter a non-empty resolution note for Flag #7\./i)).toBeInTheDocument()
    expect(timesheetApi.resolveMissingManagerFlag).not.toHaveBeenCalled()
  })

  it('prevents API call when resolution note is whitespace-only and shows validation error', async () => {
    render(<TimesheetGovernancePanel isCEO />)

    await waitFor(() => {
      expect(screen.getByLabelText('New reporting manager for flag 7')).toBeInTheDocument()
    })

    fireEvent.change(screen.getByLabelText('New reporting manager for flag 7'), {
      target: { value: '25' },
    })
    fireEvent.change(screen.getByLabelText('Resolution note for flag 7'), {
      target: { value: '   \t\n  ' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Assign & Resolve/i }))

    expect(screen.getByText(/Enter a non-empty resolution note for Flag #7\./i)).toBeInTheDocument()
    expect(timesheetApi.resolveMissingManagerFlag).not.toHaveBeenCalled()
  })

  it('trims valid resolution note, sends exact payload, and refreshes flags', async () => {
    render(<TimesheetGovernancePanel isCEO />)

    await waitFor(() => {
      expect(screen.getByLabelText('New reporting manager for flag 7')).toBeInTheDocument()
    })

    fireEvent.change(screen.getByLabelText('New reporting manager for flag 7'), {
      target: { value: '25' },
    })
    fireEvent.change(screen.getByLabelText('Resolution note for flag 7'), {
      target: { value: '  Mapped to active TL Lead Kavita  ' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Assign & Resolve/i }))

    await waitFor(() => {
      expect(timesheetApi.resolveMissingManagerFlag).toHaveBeenCalledWith(7, {
        new_reporting_manager_id: 25,
        note: 'Mapped to active TL Lead Kavita',
      })
    })

    expect(screen.getByText(/Missing manager Flag #7 resolved\./i)).toBeInTheDocument()
    await waitFor(() => {
      expect(timesheetApi.getMissingManagerFlags).toHaveBeenCalledTimes(2)
    })
  })

  it('excludes CEO from manager candidates', async () => {
    render(<TimesheetGovernancePanel isCEO />)

    const managerSelect = await screen.findByLabelText('New reporting manager for flag 7')
    await waitFor(() => {
      expect(within(managerSelect).getByText('Lead Kavita (TL)')).toBeInTheDocument()
    })

    const optionLabels = within(managerSelect)
      .getAllByRole('option')
      .map((opt) => opt.textContent)

    expect(optionLabels.join(' ')).not.toContain('CEO Boss')
  })

  it('excludes inactive TLs from manager candidates', async () => {
    render(<TimesheetGovernancePanel isCEO />)

    const managerSelect = await screen.findByLabelText('New reporting manager for flag 7')
    await waitFor(() => {
      expect(within(managerSelect).getByText('Lead Kavita (TL)')).toBeInTheDocument()
    })

    const optionLabels = within(managerSelect)
      .getAllByRole('option')
      .map((opt) => opt.textContent)

    expect(optionLabels.join(' ')).not.toContain('Lead Inactive')
  })

  it('includes active TLs in manager candidates', async () => {
    render(<TimesheetGovernancePanel isCEO />)

    const managerSelect = await screen.findByLabelText('New reporting manager for flag 7')
    await waitFor(() => {
      expect(within(managerSelect).getByText('Lead Kavita (TL)')).toBeInTheDocument()
    })

    const optionLabels = within(managerSelect)
      .getAllByRole('option')
      .map((opt) => opt.textContent)

    expect(optionLabels).toEqual(['Select New Manager', 'Lead Kavita (TL)'])
  })

  it('excludes users with missing, empty, or non-TL roles from manager candidates', async () => {
    render(<TimesheetGovernancePanel isCEO />)

    const managerSelect = await screen.findByLabelText('New reporting manager for flag 7')
    await waitFor(() => {
      expect(within(managerSelect).getByText('Lead Kavita (TL)')).toBeInTheDocument()
    })

    const optionLabels = within(managerSelect)
      .getAllByRole('option')
      .map((opt) => opt.textContent)

    expect(optionLabels.join(' ')).not.toContain('Blank Role User')
    expect(optionLabels.join(' ')).not.toContain('Missing Role User')
    expect(optionLabels.join(' ')).not.toContain('Custom Manager')
    expect(optionLabels.join(' ')).not.toContain('Emp Arjun')
    expect(optionLabels.join(' ')).not.toContain('HR Person')
  })

  it('paginates getEmployees with page_size 100 across multiple pages and deduplicates records', async () => {
    getEmployees
      .mockResolvedValueOnce({
        count: 3,
        next: 'http://testserver/api/v1/users/?page=2&page_size=100',
        results: [
          { id: 21, name: 'Emp Arjun', role: 'EMPLOYEE' },
          { id: 25, name: 'Lead Kavita', role: 'TL', is_active: true },
        ],
      })
      .mockResolvedValueOnce({
        count: 3,
        next: null,
        results: [
          { id: 25, name: 'Lead Kavita', role: 'TL', is_active: true },
          { id: 27, name: 'Lead Rohan', role: 'TL', is_active: true },
        ],
      })

    render(<TimesheetGovernancePanel isCEO />)

    await waitFor(() => {
      expect(getEmployees).toHaveBeenCalledTimes(2)
    })

    expect(getEmployees).toHaveBeenNthCalledWith(1, { page: 1, page_size: 100 })
    expect(getEmployees).toHaveBeenNthCalledWith(2, { page: 2, page_size: 100 })

    const managerSelect = screen.getByLabelText('New reporting manager for flag 7')
    await waitFor(() => {
      expect(within(managerSelect).getByText('Lead Rohan (TL)')).toBeInTheDocument()
    })

    const optionLabels = within(managerSelect)
      .getAllByRole('option')
      .map((opt) => opt.textContent)

    expect(optionLabels).toEqual([
      'Select New Manager',
      'Lead Kavita (TL)',
      'Lead Rohan (TL)',
    ])
  })

  it('preserves existing HR propose designation and CEO confirm designation governance behavior', async () => {
    timesheetApi.getDesignations.mockResolvedValue({
      results: [
        {
          id: 10,
          subject_employee_id: 21,
          subject_employee_name: 'Emp Arjun',
          designee_id: 25,
          designee_name: 'Lead Kavita',
          status: 'PROPOSED',
        },
      ],
    })

    const { rerender } = render(<TimesheetGovernancePanel isHR />)

    await waitFor(() => {
      expect(screen.getByLabelText('Subject Employee')).toBeInTheDocument()
      expect(
        within(screen.getByLabelText('Subject Employee')).getByText('Emp Arjun (EMPLOYEE)')
      ).toBeInTheDocument()
    })

    fireEvent.change(screen.getByLabelText('Subject Employee'), { target: { value: '21' } })
    fireEvent.change(screen.getByLabelText('Designee Reviewer'), { target: { value: '25' } })
    fireEvent.click(screen.getByRole('button', { name: /Propose Designation/i }))

    await waitFor(() => {
      expect(timesheetApi.proposeDesignation).toHaveBeenCalledWith({
        subject_employee_id: 21,
        designee_id: 25,
      })
    })
    expect(screen.getByText(/Designation #10 proposed \(PROPOSED\)/i)).toBeInTheDocument()

    rerender(<TimesheetGovernancePanel isCEO />)

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^Confirm$/i })).toBeInTheDocument()
    })
    fireEvent.click(screen.getByRole('button', { name: /^Confirm$/i }))

    await waitFor(() => {
      expect(timesheetApi.confirmDesignation).toHaveBeenCalledWith(10)
    })
    expect(screen.getByText(/Designation #10 confirmed \(CONFIRMED\)\./i)).toBeInTheDocument()
  })

  it('displays error banner and does not populate dropdowns with partial page-1 results when page 2 fails', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      getEmployees
        .mockResolvedValueOnce({
          count: 3,
          next: 'http://testserver/api/v1/users/?page=2&page_size=100',
          results: [
            { id: 21, name: 'Emp Arjun', role: 'EMPLOYEE' },
            { id: 25, name: 'Lead Kavita', role: 'TL', is_active: true },
          ],
        })
        .mockRejectedValueOnce(new Error('Page 2 failed'))

      render(<TimesheetGovernancePanel isHR isCEO />)

      expect(await screen.findByText('Could not load employees. Please refresh.')).toBeInTheDocument()
      expect(getEmployees).toHaveBeenCalledTimes(2)
      expect(warnSpy).toHaveBeenCalled()

      const subjectSelect = screen.getByLabelText('Subject Employee')
      const designeeSelect = screen.getByLabelText('Designee Reviewer')
      const managerSelect = screen.getByLabelText('New reporting manager for flag 7')

      expect(
        within(subjectSelect)
          .getAllByRole('option')
          .map((opt) => opt.textContent)
      ).toEqual(['Select Employee'])
      expect(
        within(designeeSelect)
          .getAllByRole('option')
          .map((opt) => opt.textContent)
      ).toEqual(['Select Designee'])
      expect(
        within(managerSelect)
          .getAllByRole('option')
          .map((opt) => opt.textContent)
      ).toEqual(['Select New Manager'])
    } finally {
      warnSpy.mockRestore()
    }
  })

  it('does not update state or log error when unmounted before paginated employee lookup rejects', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    let rejectLookup
    getEmployees.mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          rejectLookup = reject
        })
    )

    try {
      const { unmount } = render(<TimesheetGovernancePanel isCEO />)
      unmount()

      rejectLookup(new Error('Late failure after unmount'))
      await Promise.resolve()
      await Promise.resolve()

      expect(warnSpy).not.toHaveBeenCalled()
    } finally {
      warnSpy.mockRestore()
    }
  })

  it('offers only trimmed case-insensitive TL users as designees without requiring is_active', async () => {
    getEmployees.mockResolvedValue({
      results: [
        { id: 21, name: 'Emp Arjun', role: 'EMPLOYEE' },
        { id: 25, name: 'Lead Kavita', role: 'TL', is_active: true },
        { id: 26, name: 'Lead InactiveFlagged', role: 'TL', is_active: false },
        { id: 28, name: 'Lead Untrimmed', role: ' tl ' },
        { id: 401, name: 'CEO Boss', role: 'CEO', is_active: true },
        { id: 501, name: 'HR Person', role: 'HR' },
        { id: 601, name: 'Blank Role User', role: '' },
        { id: 602, name: 'Missing Role User' },
        { id: 603, name: 'Custom Manager', role: 'MANAGER', is_active: true },
      ],
      next: null,
    })

    render(<TimesheetGovernancePanel isHR />)

    const designeeSelect = await screen.findByLabelText('Designee Reviewer')
    await waitFor(() => {
      expect(within(designeeSelect).getByText('Lead Kavita (TL)')).toBeInTheDocument()
    })

    const optionLabels = within(designeeSelect)
      .getAllByRole('option')
      .map((opt) => opt.textContent)

    expect(optionLabels).toEqual([
      'Select Designee',
      'Lead Kavita (TL)',
      'Lead InactiveFlagged (TL)',
      'Lead Untrimmed ( tl )',
    ])
    expect(optionLabels.join(' ')).not.toContain('Emp Arjun')
    expect(optionLabels.join(' ')).not.toContain('CEO Boss')
    expect(optionLabels.join(' ')).not.toContain('HR Person')
    expect(optionLabels.join(' ')).not.toContain('Blank Role User')
    expect(optionLabels.join(' ')).not.toContain('Missing Role User')
    expect(optionLabels.join(' ')).not.toContain('Custom Manager')
  })

  it('excludes selected proposal subject employee from designee candidates and clears self-selection', async () => {
    getEmployees.mockResolvedValue({
      results: [
        { id: 21, name: 'Emp Arjun', role: 'EMPLOYEE' },
        { id: 25, name: 'Lead Kavita', role: 'TL', is_active: true },
        { id: 27, name: 'Lead Rohan', role: 'TL', is_active: true },
      ],
      next: null,
    })

    render(<TimesheetGovernancePanel isHR />)

    const subjectSelect = await screen.findByLabelText('Subject Employee')
    const designeeSelect = screen.getByLabelText('Designee Reviewer')

    await waitFor(() => {
      expect(within(designeeSelect).getByText('Lead Kavita (TL)')).toBeInTheDocument()
    })

    fireEvent.change(designeeSelect, { target: { value: '25' } })
    expect(designeeSelect.value).toBe('25')

    fireEvent.change(subjectSelect, { target: { value: '25' } })

    expect(designeeSelect.value).toBe('')
    const optionLabels = within(designeeSelect)
      .getAllByRole('option')
      .map((opt) => opt.textContent)
    expect(optionLabels).toEqual(['Select Designee', 'Lead Rohan (TL)'])
    expect(optionLabels.join(' ')).not.toContain('Lead Kavita')
  })

  it('excludes each flagged employee separately from their flag manager candidates while keeping other active TLs', async () => {
    timesheetApi.getMissingManagerFlags.mockResolvedValue({
      results: [
        {
          id: 7,
          employee_id: 25,
          employee_name: 'Lead Kavita',
          status: 'OPEN',
        },
        {
          id: 8,
          employee_id: 27,
          employee_name: 'Lead Rohan',
          status: 'OPEN',
        },
      ],
    })

    getEmployees.mockResolvedValue({
      results: [
        { id: 25, name: 'Lead Kavita', role: 'TL', is_active: true },
        { id: 27, name: 'Lead Rohan', role: 'TL', is_active: true },
        { id: 29, name: 'Lead Meera', role: 'TL', is_active: true },
        { id: 30, name: 'Lead Inactive', role: 'TL', is_active: false },
      ],
      next: null,
    })

    render(<TimesheetGovernancePanel isCEO />)

    const flag7Select = await screen.findByLabelText('New reporting manager for flag 7')
    const flag8Select = await screen.findByLabelText('New reporting manager for flag 8')

    await waitFor(() => {
      expect(within(flag7Select).getByText('Lead Rohan (TL)')).toBeInTheDocument()
    })

    const flag7Options = within(flag7Select)
      .getAllByRole('option')
      .map((opt) => opt.textContent)
    const flag8Options = within(flag8Select)
      .getAllByRole('option')
      .map((opt) => opt.textContent)

    expect(flag7Options).toEqual(['Select New Manager', 'Lead Rohan (TL)', 'Lead Meera (TL)'])
    expect(flag7Options.join(' ')).not.toContain('Lead Kavita')
    expect(flag7Options.join(' ')).not.toContain('Lead Inactive')

    expect(flag8Options).toEqual(['Select New Manager', 'Lead Kavita (TL)', 'Lead Meera (TL)'])
    expect(flag8Options.join(' ')).not.toContain('Lead Rohan')
    expect(flag8Options.join(' ')).not.toContain('Lead Inactive')
  })
})
