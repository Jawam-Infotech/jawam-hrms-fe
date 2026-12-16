// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import CompanySettingsSection from './CompanySettingsSection.jsx'
import { timesheetApi } from '../../services/api/timesheet.api.js'

vi.mock('../../services/api/timesheet.api.js', () => ({
  timesheetApi: {
    getCompanySettings: vi.fn(),
    updateCompanySettings: vi.fn(),
    getTimezoneSchedule: vi.fn(),
    updateTimezoneSchedule: vi.fn(),
  },
}))

function createDeferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const SAMPLE_SETTINGS = {
  effective_from: '2026-11-01T00:00:00+05:30',
  weekly_target_hours: 40,
  workload_threshold_directives: 5,
  project_request_sla_working_days: 3,
  correction_sla_working_days: 2,
  company_timezone: 'Asia/Kolkata',
}

const SAMPLE_SCHEDULE = [
  {
    id: 1,
    effective_date: '2026-01-01',
    previous_timezone: 'Asia/Kolkata',
    new_timezone: 'Asia/Kolkata',
    changed_by_id: 1,
    created_at: '2026-01-01T00:00:00Z',
  },
]

describe('CompanySettingsSection', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    timesheetApi.getCompanySettings.mockResolvedValue({ ...SAMPLE_SETTINGS })
    timesheetApi.getTimezoneSchedule.mockResolvedValue([...SAMPLE_SCHEDULE])
  })

  afterEach(() => {
    cleanup()
  })

  it('renders loaded general company settings, loading state, and 503 retry recovery', async () => {
    const initialDeferred = createDeferred()
    timesheetApi.getCompanySettings
      .mockReturnValueOnce(initialDeferred.promise)
      .mockRejectedValueOnce({
        response: {
          status: 503,
          data: { code: 'company_settings_not_configured', detail: 'Settings missing.' },
        },
      })

    render(<CompanySettingsSection user={{ id: 5, role: 'EMPLOYEE' }} />)
    expect(screen.getByText('Loading company settings...')).toBeInTheDocument()

    initialDeferred.resolve({ ...SAMPLE_SETTINGS })
    expect(await screen.findByText('40 hours')).toBeInTheDocument()
    expect(screen.getByText('5 directives')).toBeInTheDocument()
    expect(screen.getByText('3 working days')).toBeInTheDocument()
    expect(screen.getByText('2 working days')).toBeInTheDocument()
    expect(screen.getByText('Asia/Kolkata')).toBeInTheDocument()

    // Trigger refresh -> 503 company_settings_not_configured -> retry recovers cleanly
    fireEvent.click(screen.getByRole('button', { name: 'Refresh Settings' }))
    expect(await screen.findByText('Company settings have not been configured yet.')).toBeInTheDocument()

    cleanup()
    timesheetApi.getCompanySettings
      .mockRejectedValueOnce({
        response: {
          status: 503,
          data: { code: 'company_settings_not_configured', detail: 'Not configured' },
        },
      })
      .mockResolvedValueOnce({ ...SAMPLE_SETTINGS })

    render(<CompanySettingsSection user={{ id: 5, role: 'EMPLOYEE' }} />)
    expect(await screen.findByText('Company settings have not been configured yet.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Retry Settings Load' }))
    expect(await screen.findByText('40 hours')).toBeInTheDocument()
  })

  it.each(['EMPLOYEE', 'TL'])('renders read-only settings for %s and never calls getTimezoneSchedule', async (role) => {
    render(<CompanySettingsSection user={{ id: 12, role }} />)

    expect(await screen.findByText('40 hours')).toBeInTheDocument()
    expect(screen.queryByRole('form', { name: 'Update General Company Settings' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save Company Settings' })).not.toBeInTheDocument()
    expect(screen.queryByTestId('company-timezone-schedule-section')).not.toBeInTheDocument()
    expect(timesheetApi.getTimezoneSchedule).not.toHaveBeenCalled()
  })

  it('renders read-only timezone schedule history for HR without CEO edit controls', async () => {
    render(<CompanySettingsSection user={{ id: 4, role: 'HR' }} />)

    expect(await screen.findByText('40 hours')).toBeInTheDocument()
    expect(await screen.findByTestId('company-timezone-schedule-section')).toBeInTheDocument()
    expect(timesheetApi.getTimezoneSchedule).toHaveBeenCalledTimes(1)
    expect(screen.getByText('2026-01-01')).toBeInTheDocument()
    expect(screen.getByText('User #1')).toBeInTheDocument()

    expect(screen.queryByRole('button', { name: 'Save Company Settings' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Schedule Timezone Change' })).not.toBeInTheDocument()
  })

  it('allows CEO to update changed general settings cleanly without sending company_timezone and prevents duplicate clicks', async () => {
    const updatedSettings = {
      ...SAMPLE_SETTINGS,
      effective_from: '2027-02-01T09:00:00Z',
      weekly_target_hours: 45,
      workload_threshold_directives: 0,
    }
    const postDeferred = createDeferred()
    timesheetApi.updateCompanySettings.mockReturnValueOnce(postDeferred.promise)
    timesheetApi.getCompanySettings
      .mockResolvedValueOnce({ ...SAMPLE_SETTINGS })
      .mockResolvedValueOnce(updatedSettings)

    render(<CompanySettingsSection user={{ id: 1, role: 'CEO' }} />)
    expect(await screen.findByLabelText('Weekly Timesheet Target (hours)')).toBeInTheDocument()

    // Client validation prevents negative/zero & missing future effective_from
    fireEvent.change(screen.getByLabelText('Weekly Timesheet Target (hours)'), { target: { value: '0' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save Company Settings' }))
    expect(await screen.findByText(/must be an integer greater than or equal to 1/)).toBeInTheDocument()
    expect(timesheetApi.updateCompanySettings).not.toHaveBeenCalled()

    // Valid unchanged values blocked with explicit feedback
    fireEvent.change(screen.getByLabelText('Weekly Timesheet Target (hours)'), { target: { value: '40' } })
    fireEvent.change(screen.getByLabelText(/Effective From/i), { target: { value: '2099-02-01T09:00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save Company Settings' }))
    expect(await screen.findByText(/modify at least one setting/)).toBeInTheDocument()
    expect(timesheetApi.updateCompanySettings).not.toHaveBeenCalled()

    // Modify two fields (including workload_threshold_directives = 0) and verify duplicate-click prevention
    fireEvent.change(screen.getByLabelText('Weekly Timesheet Target (hours)'), { target: { value: '45' } })
    fireEvent.change(screen.getByLabelText('HR Directive Workload Threshold'), { target: { value: '0' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save Company Settings' }))
    fireEvent.click(screen.getByRole('button', { name: 'Saving Settings...' }))

    expect(timesheetApi.updateCompanySettings).toHaveBeenCalledTimes(1)
    const sentPayload = timesheetApi.updateCompanySettings.mock.calls[0][0]
    expect(sentPayload).toEqual({
      weekly_target_hours: 45,
      workload_threshold_directives: 0,
      effective_from: new Date('2099-02-01T09:00').toISOString(),
    })
    expect('company_timezone' in sentPayload).toBe(false)
    expect('project_request_sla_working_days' in sentPayload).toBe(false)

    postDeferred.resolve({ previous: SAMPLE_SETTINGS, new: updatedSettings, changed_by_id: 1 })
    expect(await screen.findByText('Company settings updated successfully.')).toBeInTheDocument()
    expect(await screen.findByText('45 hours')).toBeInTheDocument()
    expect(screen.getByText('0 directives')).toBeInTheDocument()
  })

  it('handles CEO general settings backend errors (invalid_settings, no_changes, effective_from_not_future, effective_from_taken, use_timezone_schedule, 503) while keeping draft values', async () => {
    render(<CompanySettingsSection user={{ id: 1, role: 'CEO' }} />)
    const targetInput = await screen.findByLabelText('Weekly Timesheet Target (hours)')
    const effectiveInput = screen.getByLabelText(/Effective From/i)

    const cases = [
      {
        status: 400,
        code: 'invalid_settings',
        errors: { weekly_target_hours: ['Too large'] },
        expectText: 'Too large',
      },
      {
        status: 400,
        code: 'no_changes',
        expectText: 'Please change at least one value before saving.',
      },
      {
        status: 400,
        code: 'effective_from_not_future',
        expectText: 'Effective timestamp must be in the future.',
      },
      {
        status: 400,
        code: 'use_timezone_schedule',
        expectText: 'Company timezone can only be updated via the Timezone Schedule form.',
      },
      {
        status: 409,
        code: 'effective_from_taken',
        expectText: 'A settings version already exists for this effective timestamp.',
      },
      {
        status: 503,
        code: 'company_settings_not_configured',
        expectText: 'Company settings have not been configured yet.',
      },
    ]

    for (const testCase of cases) {
      fireEvent.change(targetInput, { target: { value: '48' } })
      fireEvent.change(effectiveInput, { target: { value: '2099-05-01T12:00' } })
      timesheetApi.updateCompanySettings.mockRejectedValueOnce({
        response: {
          status: testCase.status,
          data: {
            detail: 'Error detail',
            code: testCase.code,
            ...(testCase.errors ? { errors: testCase.errors } : {}),
          },
        },
      })

      fireEvent.click(screen.getByRole('button', { name: 'Save Company Settings' }))
      expect(await screen.findByText(testCase.expectText)).toBeInTheDocument()
      expect(targetInput.value).toBe('48')
      expect(effectiveInput.value).toBe('2099-05-01T12:00')
    }

    // Wait for 409-triggered refresh
    await waitFor(() => {
      expect(timesheetApi.getCompanySettings.mock.calls.length).toBeGreaterThanOrEqual(2)
    })
  })

  it('allows CEO to schedule a timezone change, validates future dates, prevents duplicate submits, and refreshes schedule + settings', async () => {
    const newRow = {
      id: 2,
      effective_date: '2099-03-01',
      previous_timezone: 'Asia/Kolkata',
      new_timezone: 'America/New_York',
      changed_by_id: 1,
      created_at: '2026-12-14T10:00:00Z',
    }
    const postDeferred = createDeferred()
    timesheetApi.updateTimezoneSchedule.mockReturnValueOnce(postDeferred.promise)
    timesheetApi.getTimezoneSchedule
      .mockResolvedValueOnce([...SAMPLE_SCHEDULE])
      .mockResolvedValueOnce([...SAMPLE_SCHEDULE, newRow])

    render(<CompanySettingsSection user={{ id: 1, role: 'CEO' }} />)
    const dateInput = await screen.findByLabelText('Effective Date')
    const tzSelect = screen.getByLabelText('New Timezone (IANA)')

    // Past date & missing timezone blocked client-side
    fireEvent.change(dateInput, { target: { value: '2020-01-01' } })
    fireEvent.click(screen.getByRole('button', { name: 'Schedule Timezone Change' }))
    expect(await screen.findByText(/Effective date must be strictly after/)).toBeInTheDocument()
    expect(screen.getByText('Please select an IANA timezone.')).toBeInTheDocument()
    expect(timesheetApi.updateTimezoneSchedule).not.toHaveBeenCalled()

    // Select valid IANA timezone + valid future date
    fireEvent.change(tzSelect, { target: { value: 'America/New_York' } })
    fireEvent.change(dateInput, { target: { value: '2099-03-01' } })
    fireEvent.click(screen.getByRole('button', { name: 'Schedule Timezone Change' }))
    fireEvent.click(screen.getByRole('button', { name: 'Scheduling Timezone...' }))

    expect(timesheetApi.updateTimezoneSchedule).toHaveBeenCalledTimes(1)
    expect(timesheetApi.updateTimezoneSchedule).toHaveBeenCalledWith({
      effective_date: '2099-03-01',
      timezone: 'America/New_York',
    })

    postDeferred.resolve(newRow)
    expect(
      await screen.findByText(/Timezone change to America\/New_York scheduled for 2099-03-01/)
    ).toBeInTheDocument()
    expect(await screen.findByText('2099-03-01')).toBeInTheDocument()
    // Refreshes both schedule and authoritative settings
    expect(timesheetApi.getTimezoneSchedule).toHaveBeenCalledTimes(2)
    expect(timesheetApi.getCompanySettings).toHaveBeenCalledTimes(2)
  })

  it('handles timezone schedule errors (invalid_timezone_change, invalid_timezone, no_change, 409 conflicts, 403, 503) while keeping existing history visible', async () => {
    render(<CompanySettingsSection user={{ id: 1, role: 'CEO' }} />)
    const dateInput = await screen.findByLabelText('Effective Date')
    const tzSelect = screen.getByLabelText('New Timezone (IANA)')
    expect(screen.getByText('2026-01-01')).toBeInTheDocument()

    const cases = [
      {
        status: 400,
        code: 'invalid_timezone_change',
        errors: { effective_date: ['Invalid future date'] },
        expectText: 'Invalid future date',
      },
      {
        status: 400,
        code: 'invalid_timezone',
        expectText: 'Please enter a valid IANA timezone identifier (e.g., Asia/Kolkata).',
      },
      {
        status: 400,
        code: 'no_change',
        expectText: 'The selected timezone is already in effect for that date.',
      },
      {
        status: 409,
        code: 'effective_date_not_after_latest',
        expectText: 'Effective date must be strictly after the latest scheduled date.',
      },
      {
        status: 409,
        code: 'segments_on_or_after_effective_date',
        expectText: 'Cannot change timezone on or before dates that already have logged timesheet segments.',
      },
      {
        status: 403,
        code: 'ceo_only',
        expectText: 'Only the CEO can perform this action.',
      },
      {
        status: 503,
        code: 'company_settings_not_configured',
        expectText: 'Company settings have not been configured yet.',
      },
    ]

    for (const testCase of cases) {
      fireEvent.change(dateInput, { target: { value: '2099-06-01' } })
      fireEvent.change(tzSelect, { target: { value: 'Europe/London' } })
      timesheetApi.updateTimezoneSchedule.mockRejectedValueOnce({
        response: {
          status: testCase.status,
          data: {
            detail: 'Timezone error',
            code: testCase.code,
            ...(testCase.errors ? { errors: testCase.errors } : {}),
          },
        },
      })

      fireEvent.click(screen.getByRole('button', { name: 'Schedule Timezone Change' }))
      expect(await screen.findByText(testCase.expectText)).toBeInTheDocument()
      // Existing history remains visible and unchanged
      expect(screen.getByText('2026-01-01')).toBeInTheDocument()
      expect(screen.getByText('User #1')).toBeInTheDocument()
    }
  })

  it('handles 403 forbidden gracefully on timezone schedule GET with retry', async () => {
    timesheetApi.getTimezoneSchedule
      .mockRejectedValueOnce({
        response: { status: 403, data: { code: 'forbidden', detail: 'Access denied' } },
      })
      .mockResolvedValueOnce([...SAMPLE_SCHEDULE])

    render(<CompanySettingsSection user={{ id: 4, role: 'HR' }} />)
    expect(await screen.findByText('You do not have permission to access this resource.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Retry Schedule Load' }))
    expect(await screen.findByText('2026-01-01')).toBeInTheDocument()
  })

  it('keeps timezone scheduling disabled while settings load and blocks scheduling if settings fail (Scenario A)', async () => {
    const settingsDeferred = createDeferred()
    timesheetApi.getCompanySettings.mockReturnValueOnce(settingsDeferred.promise)

    render(<CompanySettingsSection user={{ id: 1, role: 'CEO' }} />)

    // While settings are still loading, schedule history loads independently and scheduling is disabled
    expect(await screen.findByText('2026-01-01')).toBeInTheDocument()
    expect(screen.getByText(/Loading company settings\. The current company timezone must load/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Schedule Timezone Change' })).toBeDisabled()
    expect(screen.getByLabelText('Effective Date')).toBeDisabled()
    expect(screen.getByLabelText('New Timezone (IANA)')).toBeDisabled()

    fireEvent.submit(screen.getByRole('form', { name: 'Schedule Company Timezone Change' }))
    expect(timesheetApi.updateTimezoneSchedule).not.toHaveBeenCalled()

    // Scenario A: Settings GET fails while schedule history stays visible
    settingsDeferred.reject({
      response: {
        status: 503,
        data: { code: 'company_settings_not_configured', detail: 'Not configured' },
      },
    })

    expect(
      await screen.findByText(
        'Current company timezone is unavailable or invalid. Company settings must be loaded before scheduling a timezone change.'
      )
    ).toBeInTheDocument()
    expect(screen.getByText('2026-01-01')).toBeInTheDocument()
    expect(screen.getByText('User #1')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Schedule Timezone Change' })).toBeDisabled()

    fireEvent.submit(screen.getByRole('form', { name: 'Schedule Company Timezone Change' }))
    expect(timesheetApi.updateTimezoneSchedule).not.toHaveBeenCalled()
  })

  it('enables timezone scheduling and submits exact payload after Retry Settings Load succeeds (Scenario B)', async () => {
    const scheduledRow = {
      id: 3,
      effective_date: '2099-04-01',
      previous_timezone: 'America/New_York',
      new_timezone: 'Europe/London',
      changed_by_id: 1,
      created_at: '2026-12-14T11:00:00Z',
    }
    timesheetApi.getCompanySettings
      .mockRejectedValueOnce({
        response: {
          status: 503,
          data: { code: 'company_settings_not_configured', detail: 'Settings missing' },
        },
      })
      .mockResolvedValueOnce({
        ...SAMPLE_SETTINGS,
        company_timezone: 'America/New_York',
      })
      .mockResolvedValueOnce({
        ...SAMPLE_SETTINGS,
        company_timezone: 'America/New_York',
      })
    timesheetApi.updateTimezoneSchedule.mockResolvedValueOnce(scheduledRow)
    timesheetApi.getTimezoneSchedule
      .mockResolvedValueOnce([...SAMPLE_SCHEDULE])
      .mockResolvedValueOnce([...SAMPLE_SCHEDULE, scheduledRow])

    render(<CompanySettingsSection user={{ id: 1, role: 'CEO' }} />)

    expect(
      await screen.findByText(
        'Current company timezone is unavailable or invalid. Company settings must be loaded before scheduling a timezone change.'
      )
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Schedule Timezone Change' })).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: 'Retry Settings Load' }))
    expect(await screen.findByText('40 hours')).toBeInTheDocument()

    const submitButton = screen.getByRole('button', { name: 'Schedule Timezone Change' })
    const dateInput = screen.getByLabelText('Effective Date')
    const tzSelect = screen.getByLabelText('New Timezone (IANA)')
    expect(submitButton).toBeEnabled()
    expect(dateInput).toBeEnabled()
    expect(tzSelect).toBeEnabled()

    fireEvent.change(dateInput, { target: { value: '2099-04-01' } })
    fireEvent.change(tzSelect, { target: { value: 'Europe/London' } })
    fireEvent.click(submitButton)

    await waitFor(() => {
      expect(timesheetApi.updateTimezoneSchedule).toHaveBeenCalledTimes(1)
    })
    expect(timesheetApi.updateTimezoneSchedule).toHaveBeenCalledWith({
      effective_date: '2099-04-01',
      timezone: 'Europe/London',
    })
    expect(await screen.findByText('2099-04-01')).toBeInTheDocument()
  })

  it.each([
    { label: 'missing company_timezone', company_timezone: null },
    { label: 'invalid company_timezone', company_timezone: 'Invalid/Zone' },
  ])('blocks timezone scheduling when loaded settings have $label without silent fallback (Scenario C)', async ({ company_timezone }) => {
    timesheetApi.getCompanySettings.mockResolvedValueOnce({
      ...SAMPLE_SETTINGS,
      company_timezone,
    })

    render(<CompanySettingsSection user={{ id: 1, role: 'CEO' }} />)

    expect(await screen.findByText('40 hours')).toBeInTheDocument()
    expect(
      screen.getByText(
        'Current company timezone is unavailable or invalid. Company settings must be loaded before scheduling a timezone change.'
      )
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Schedule Timezone Change' })).toBeDisabled()
    expect(screen.getByLabelText('Effective Date')).toBeDisabled()
    expect(screen.getByLabelText('New Timezone (IANA)')).toBeDisabled()

    fireEvent.submit(screen.getByRole('form', { name: 'Schedule Company Timezone Change' }))
    expect(timesheetApi.updateTimezoneSchedule).not.toHaveBeenCalled()
  })

  it('fails closed on timezone scheduling during and after a failed Refresh Settings, then re-enables on Retry Settings Load', async () => {
    const refreshDeferred = createDeferred()
    timesheetApi.getCompanySettings
      .mockResolvedValueOnce({ ...SAMPLE_SETTINGS, company_timezone: 'Asia/Kolkata' })
      .mockReturnValueOnce(refreshDeferred.promise)
      .mockResolvedValueOnce({ ...SAMPLE_SETTINGS, company_timezone: 'America/New_York', weekly_target_hours: 42 })

    render(<CompanySettingsSection user={{ id: 1, role: 'CEO' }} />)

    // Initial load: settings + schedule succeed and scheduling controls are enabled
    expect(await screen.findByText('40 hours')).toBeInTheDocument()
    expect(screen.getByText('2026-01-01')).toBeInTheDocument()
    expect(screen.getByText('User #1')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Schedule Timezone Change' })).toBeEnabled()
    expect(screen.getByLabelText('Effective Date')).toBeEnabled()
    expect(screen.getByLabelText('New Timezone (IANA)')).toBeEnabled()

    // Trigger Refresh Settings -> while pending, scheduling controls must be disabled
    fireEvent.click(screen.getByRole('button', { name: 'Refresh Settings' }))
    expect(screen.getByRole('button', { name: 'Schedule Timezone Change' })).toBeDisabled()
    expect(screen.getByLabelText('Effective Date')).toBeDisabled()
    expect(screen.getByLabelText('New Timezone (IANA)')).toBeDisabled()

    // Make refresh fail with 503
    refreshDeferred.reject({
      response: {
        status: 503,
        data: { code: 'company_settings_not_configured', detail: 'Unavailable' },
      },
    })

    expect(await screen.findByText('Company settings have not been configured yet.')).toBeInTheDocument()
    // Previous settings & schedule history remain visible
    expect(screen.getByText('40 hours')).toBeInTheDocument()
    expect(screen.getByText('2026-01-01')).toBeInTheDocument()
    expect(screen.getByText('User #1')).toBeInTheDocument()
    // Scheduling fails closed
    expect(
      screen.getByText(
        'Current company timezone is unavailable or invalid. Company settings must be loaded before scheduling a timezone change.'
      )
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Schedule Timezone Change' })).toBeDisabled()
    expect(screen.getByLabelText('Effective Date')).toBeDisabled()
    expect(screen.getByLabelText('New Timezone (IANA)')).toBeDisabled()

    fireEvent.submit(screen.getByRole('form', { name: 'Schedule Company Timezone Change' }))
    expect(timesheetApi.updateTimezoneSchedule).not.toHaveBeenCalled()

    // Retry Settings Load succeeds with valid settings -> scheduling controls re-enable
    fireEvent.click(screen.getByRole('button', { name: 'Retry Settings Load' }))
    expect(await screen.findByText('42 hours')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Schedule Timezone Change' })).toBeEnabled()
    expect(screen.getByLabelText('Effective Date')).toBeEnabled()
    expect(screen.getByLabelText('New Timezone (IANA)')).toBeEnabled()
    expect(
      screen.queryByText(
        'Current company timezone is unavailable or invalid. Company settings must be loaded before scheduling a timezone change.'
      )
    ).not.toBeInTheDocument()
  })
})
