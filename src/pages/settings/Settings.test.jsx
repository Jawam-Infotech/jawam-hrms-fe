// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Settings from './Settings.jsx'
import { UserContext } from '../../context/UserContext.jsx'
import { timesheetApi } from '../../services/api/timesheet.api.js'

vi.mock('../../layouts/DashboardLayout.jsx', () => ({
  default: ({ children }) => <div data-testid="layout">{children}</div>,
}))

vi.mock('../../components/settings/MasterDataModal.jsx', () => ({
  default: () => <div data-testid="master-data" />,
}))

vi.mock('../../components/profile/ChangePasswordAccordion.jsx', () => ({
  default: () => <div data-testid="change-password" />,
}))

vi.mock('../../hooks/useProfile.js', () => ({
  default: () => ({
    passwordForm: {},
    passwordErrors: {},
    passwordMessage: '',
    passwordRequirements: [],
    canSubmitPasswordChange: false,
    isChangingPassword: false,
    isPasswordAccordionOpen: false,
    setIsPasswordAccordionOpen: vi.fn(),
    updatePasswordField: vi.fn(),
    submitPasswordChange: vi.fn(),
  }),
}))

vi.mock('../../services/api/timesheet.api.js', () => ({
  timesheetApi: {
    getCompanySettings: vi.fn(),
    updateCompanySettings: vi.fn(),
    getTimezoneSchedule: vi.fn(),
    updateTimezoneSchedule: vi.fn(),
  },
}))

describe('Settings page integration', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    timesheetApi.getCompanySettings.mockResolvedValue({
      effective_from: '2026-11-01T00:00:00+05:30',
      weekly_target_hours: 40,
      workload_threshold_directives: 5,
      project_request_sla_working_days: 3,
      correction_sla_working_days: 2,
      company_timezone: 'Asia/Kolkata',
    })
    timesheetApi.getTimezoneSchedule.mockResolvedValue([])
  })

  afterEach(() => {
    cleanup()
  })

  it('renders CompanySettingsSection in Settings for authenticated non-CEO users without MasterData or schedule controls', async () => {
    render(
      <UserContext.Provider value={{ user: { id: 9, name: 'Emp User', role: 'EMPLOYEE' } }}>
        <Settings />
      </UserContext.Provider>
    )

    expect(screen.getByTestId('company-settings-section')).toBeInTheDocument()
    expect(await screen.findByText('40 hours')).toBeInTheDocument()
    expect(screen.queryByTestId('company-timezone-schedule-section')).not.toBeInTheDocument()
    expect(screen.queryByTestId('master-data')).not.toBeInTheDocument()
    expect(timesheetApi.getTimezoneSchedule).not.toHaveBeenCalled()
  })
})
