import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { timesheetApi } from '../../services/api/timesheet.api.js'
import { formatClarificationTimestamp } from '../../utils/hrOpsUtils.js'
import { extractApiErrorInfo } from '../../utils/timesheetUtils.js'
import {
  COMPANY_SETTING_FIELD_SPECS,
  canEditCompanySettings,
  canEditTimezoneSchedule,
  canViewTimezoneSchedule,
  getIanaTimezoneOptions,
  isValidIanaTimezone,
  validateAndBuildCompanySettingsPayload,
  validateTimezoneScheduleInput,
} from '../../utils/companySettingsUtils.js'
import Button from '../ui/Button.jsx'
import Card from '../ui/Card.jsx'

const SCHEDULE_SETTINGS_UNAVAILABLE_MESSAGE =
  'Current company timezone is unavailable or invalid. Company settings must be loaded before scheduling a timezone change.'

function createInitialSettingsForm(settings) {
  if (!settings) {
    return {
      weekly_target_hours: '',
      workload_threshold_directives: '',
      project_request_sla_working_days: '',
      correction_sla_working_days: '',
      effective_from: '',
    }
  }

  return {
    weekly_target_hours:
      settings.weekly_target_hours != null ? String(settings.weekly_target_hours) : '',
    workload_threshold_directives:
      settings.workload_threshold_directives != null
        ? String(settings.workload_threshold_directives)
        : '',
    project_request_sla_working_days:
      settings.project_request_sla_working_days != null
        ? String(settings.project_request_sla_working_days)
        : '',
    correction_sla_working_days:
      settings.correction_sla_working_days != null
        ? String(settings.correction_sla_working_days)
        : '',
    effective_from: '',
  }
}

function renderValueOrDash(value, suffix = '') {
  if (value === null || value === undefined || value === '') {
    return '—'
  }
  return suffix ? `${value} ${suffix}` : String(value)
}

function CompanySettingsSection({ user }) {
  const userRole = user?.role
  const isCeoSettingsEditor = canEditCompanySettings(userRole)
  const canSeeSchedule = canViewTimezoneSchedule(userRole)
  const isCeoScheduleEditor = canEditTimezoneSchedule(userRole)

  const [settings, setSettings] = useState(null)
  const [settingsLoading, setSettingsLoading] = useState(true)
  const [settingsLoadError, setSettingsLoadError] = useState('')
  const [settingsForm, setSettingsForm] = useState(() => createInitialSettingsForm(null))
  const [settingsFieldErrors, setSettingsFieldErrors] = useState({})
  const [settingsSubmitError, setSettingsSubmitError] = useState('')
  const [settingsSuccess, setSettingsSuccess] = useState('')
  const [isSavingSettings, setIsSavingSettings] = useState(false)

  const [schedule, setSchedule] = useState([])
  const [scheduleLoading, setScheduleLoading] = useState(canSeeSchedule)
  const [scheduleLoadError, setScheduleLoadError] = useState('')
  const [scheduleForm, setScheduleForm] = useState({ effective_date: '', timezone: '' })
  const [scheduleFieldErrors, setScheduleFieldErrors] = useState({})
  const [scheduleSubmitError, setScheduleSubmitError] = useState('')
  const [scheduleSuccess, setScheduleSuccess] = useState('')
  const [isSavingSchedule, setIsSavingSchedule] = useState(false)

  const activeCompanyTimezone =
    typeof settings?.company_timezone === 'string' ? settings.company_timezone.trim() : ''
  const isScheduleSettingsReady =
    !settingsLoading &&
    !settingsLoadError &&
    Boolean(settings) &&
    isValidIanaTimezone(activeCompanyTimezone)

  const isMountedRef = useRef(true)
  const settingsReqIdRef = useRef(0)
  const scheduleReqIdRef = useRef(0)
  const isSavingSettingsRef = useRef(false)
  const isSavingScheduleRef = useRef(false)

  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
      settingsReqIdRef.current += 1
      scheduleReqIdRef.current += 1
    }
  }, [])

  const loadCompanySettings = useCallback(async ({ syncForm = true } = {}) => {
    const reqId = ++settingsReqIdRef.current
    if (isMountedRef.current) {
      setSettingsLoading(true)
      setSettingsLoadError('')
    }

    try {
      const data = await timesheetApi.getCompanySettings()
      if (!isMountedRef.current || reqId !== settingsReqIdRef.current) return
      setSettings(data || null)
      if (isValidIanaTimezone(data?.company_timezone)) {
        setScheduleSubmitError((prev) =>
          prev === SCHEDULE_SETTINGS_UNAVAILABLE_MESSAGE ? '' : prev
        )
      }
      if (syncForm) {
        setSettingsForm(createInitialSettingsForm(data))
      }
    } catch (error) {
      if (!isMountedRef.current || reqId !== settingsReqIdRef.current) return
      const info = extractApiErrorInfo(error, 'Failed to load company settings.')
      setSettingsLoadError(info.message)
    } finally {
      if (isMountedRef.current && reqId === settingsReqIdRef.current) {
        setSettingsLoading(false)
      }
    }
  }, [])

  const loadTimezoneSchedule = useCallback(async () => {
    if (!canSeeSchedule) {
      if (isMountedRef.current) {
        setSchedule([])
        setScheduleLoading(false)
        setScheduleLoadError('')
      }
      return
    }

    const reqId = ++scheduleReqIdRef.current
    if (isMountedRef.current) {
      setScheduleLoading(true)
      setScheduleLoadError('')
    }

    try {
      const data = await timesheetApi.getTimezoneSchedule()
      if (!isMountedRef.current || reqId !== scheduleReqIdRef.current) return
      setSchedule(Array.isArray(data) ? data : [])
    } catch (error) {
      if (!isMountedRef.current || reqId !== scheduleReqIdRef.current) return
      const info = extractApiErrorInfo(error, 'Failed to load timezone schedule.')
      setScheduleLoadError(info.message)
    } finally {
      if (isMountedRef.current && reqId === scheduleReqIdRef.current) {
        setScheduleLoading(false)
      }
    }
  }, [canSeeSchedule])

  useEffect(() => {
    const reqId = ++settingsReqIdRef.current
    let cancelled = false

    timesheetApi
      .getCompanySettings()
      .then((data) => {
        if (cancelled || !isMountedRef.current || reqId !== settingsReqIdRef.current) return
        setSettings(data || null)
        setSettingsForm(createInitialSettingsForm(data))
        setSettingsLoadError('')
      })
      .catch((error) => {
        if (cancelled || !isMountedRef.current || reqId !== settingsReqIdRef.current) return
        const info = extractApiErrorInfo(error, 'Failed to load company settings.')
        setSettingsLoadError(info.message)
      })
      .finally(() => {
        if (!cancelled && isMountedRef.current && reqId === settingsReqIdRef.current) {
          setSettingsLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!canSeeSchedule) {
      scheduleReqIdRef.current += 1
      return undefined
    }

    const reqId = ++scheduleReqIdRef.current
    let cancelled = false

    timesheetApi
      .getTimezoneSchedule()
      .then((data) => {
        if (cancelled || !isMountedRef.current || reqId !== scheduleReqIdRef.current) return
        setSchedule(Array.isArray(data) ? data : [])
        setScheduleLoadError('')
      })
      .catch((error) => {
        if (cancelled || !isMountedRef.current || reqId !== scheduleReqIdRef.current) return
        const info = extractApiErrorInfo(error, 'Failed to load timezone schedule.')
        setScheduleLoadError(info.message)
      })
      .finally(() => {
        if (!cancelled && isMountedRef.current && reqId === scheduleReqIdRef.current) {
          setScheduleLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [canSeeSchedule])

  const timezoneOptions = useMemo(() => {
    const extraZones = [
      settings?.company_timezone,
      ...schedule.flatMap((row) => [row?.previous_timezone, row?.new_timezone]),
    ].filter(Boolean)
    return getIanaTimezoneOptions(extraZones)
  }, [settings?.company_timezone, schedule])

  const handleSettingsFieldChange = (fieldKey, value) => {
    setSettingsForm((prev) => ({ ...prev, [fieldKey]: value }))
    setSettingsSubmitError('')
    setSettingsSuccess('')
    if (settingsFieldErrors[fieldKey]) {
      setSettingsFieldErrors((prev) => {
        const next = { ...prev }
        delete next[fieldKey]
        return next
      })
    }
  }

  const handleSaveCompanySettings = async (event) => {
    event.preventDefault()
    if (!isCeoSettingsEditor || !settings || isSavingSettingsRef.current) return

    setSettingsSubmitError('')
    setSettingsSuccess('')

    const validation = validateAndBuildCompanySettingsPayload(settingsForm, settings)
    if (!validation.valid) {
      setSettingsFieldErrors(validation.fieldErrors)
      if (validation.formError) {
        setSettingsSubmitError(validation.formError)
      }
      return
    }

    setSettingsFieldErrors({})
    isSavingSettingsRef.current = true
    setIsSavingSettings(true)

    try {
      const response = await timesheetApi.updateCompanySettings(validation.payload)
      if (!isMountedRef.current) return
      if (response?.new && typeof response.new === 'object') {
        setSettings(response.new)
        setSettingsForm(createInitialSettingsForm(response.new))
      }
      setSettingsSuccess('Company settings updated successfully.')
      await loadCompanySettings({ syncForm: true })
    } catch (error) {
      if (!isMountedRef.current) return
      const info = extractApiErrorInfo(error, 'Failed to save company settings.')
      setSettingsFieldErrors(info.fieldErrors || {})
      setSettingsSubmitError(info.message)

      if (info.status === 403 || info.status === 409) {
        await loadCompanySettings({ syncForm: false })
      }
    } finally {
      isSavingSettingsRef.current = false
      if (isMountedRef.current) {
        setIsSavingSettings(false)
      }
    }
  }

  const handleScheduleFieldChange = (fieldKey, value) => {
    setScheduleForm((prev) => ({ ...prev, [fieldKey]: value }))
    setScheduleSubmitError('')
    setScheduleSuccess('')
    if (scheduleFieldErrors[fieldKey]) {
      setScheduleFieldErrors((prev) => {
        const next = { ...prev }
        delete next[fieldKey]
        return next
      })
    }
  }

  const handleSaveTimezoneSchedule = async (event) => {
    event.preventDefault()
    if (!isCeoScheduleEditor || isSavingScheduleRef.current) return

    setScheduleSubmitError('')
    setScheduleSuccess('')

    if (!isScheduleSettingsReady) {
      setScheduleFieldErrors({})
      setScheduleSubmitError(SCHEDULE_SETTINGS_UNAVAILABLE_MESSAGE)
      return
    }

    const validation = validateTimezoneScheduleInput(
      {
        effectiveDate: scheduleForm.effective_date,
        timezone: scheduleForm.timezone,
      },
      activeCompanyTimezone
    )

    if (!validation.valid) {
      setScheduleFieldErrors(validation.fieldErrors || {})
      if (validation.formError) {
        setScheduleSubmitError(validation.formError)
      }
      return
    }

    setScheduleFieldErrors({})
    isSavingScheduleRef.current = true
    setIsSavingSchedule(true)

    try {
      const createdRow = await timesheetApi.updateTimezoneSchedule(validation.payload)
      if (!isMountedRef.current) return

      const scheduledZone = createdRow?.new_timezone || validation.payload.timezone
      const scheduledDate = createdRow?.effective_date || validation.payload.effective_date
      setScheduleForm({ effective_date: '', timezone: '' })
      setScheduleSuccess(
        `Timezone change to ${scheduledZone} scheduled for ${scheduledDate}. It will take effect on that scheduled date.`
      )

      await Promise.all([
        loadTimezoneSchedule(),
        loadCompanySettings({ syncForm: false }),
      ])
    } catch (error) {
      if (!isMountedRef.current) return
      const info = extractApiErrorInfo(error, 'Failed to schedule timezone change.')
      setScheduleFieldErrors(info.fieldErrors || {})
      setScheduleSubmitError(info.message)

      if (info.status === 403 || info.status === 409) {
        await Promise.all([
          loadTimezoneSchedule(),
          loadCompanySettings({ syncForm: false }),
        ])
      }
    } finally {
      isSavingScheduleRef.current = false
      if (isMountedRef.current) {
        setIsSavingSchedule(false)
      }
    }
  }

  return (
    <div className="space-y-8" data-testid="company-settings-section">
      {/* General Company Settings */}
      <Card className="rounded-[24px] border border-[#e5e7eb] bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#f3f4f6] pb-4">
          <div>
            <h2 className="text-[22px] font-black text-[#111827]">
              General Company Settings
            </h2>
            <p className="mt-1 text-[14px] text-[#5f6679]">
              {isCeoSettingsEditor
                ? 'View active company policy settings and schedule future versioned updates.'
                : 'Read-only view of the currently effective company settings.'}
            </p>
          </div>
          {!settingsLoading && (
            <Button
              type="button"
              onClick={() => loadCompanySettings()}
              disabled={isSavingSettings}
              className="rounded-[10px] border border-[#d1d5db] bg-white px-3.5 py-2 text-[13px] font-semibold text-[#374151] hover:bg-[#f9fafb] disabled:cursor-not-allowed disabled:opacity-60"
            >
              Refresh Settings
            </Button>
          )}
        </div>

        {settingsLoading && (
          <div className="py-6 text-[14px] font-medium text-[#5f6679]" role="status">
            Loading company settings...
          </div>
        )}

        {!settingsLoading && settingsLoadError && !settings && (
          <div
            className="mt-5 rounded-[12px] border border-[#f8d7da] bg-[#fdf2f2] p-4 text-[14px] text-[#842029]"
            role="alert"
          >
            <p className="font-semibold">{settingsLoadError}</p>
            <div className="mt-3">
              <Button
                type="button"
                onClick={() => loadCompanySettings()}
                className="rounded-[9px] bg-[#842029] px-3.5 py-1.5 text-[13px] font-semibold text-white hover:opacity-90"
              >
                Retry Settings Load
              </Button>
            </div>
          </div>
        )}

        {!settingsLoading && settings && (
          <div className="mt-6 space-y-6">
            {settingsLoadError && (
              <div
                className="rounded-[12px] border border-[#f8d7da] bg-[#fdf2f2] p-4 text-[14px] text-[#842029]"
                role="alert"
              >
                <p className="font-semibold">{settingsLoadError}</p>
                <div className="mt-3">
                  <Button
                    type="button"
                    onClick={() => loadCompanySettings()}
                    className="rounded-[9px] bg-[#842029] px-3.5 py-1.5 text-[13px] font-semibold text-white hover:opacity-90"
                  >
                    Retry Settings Load
                  </Button>
                </div>
              </div>
            )}

            <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="rounded-[14px] border border-[#e5e7eb] bg-[#f9fafb] p-4">
                <dt className="text-[12px] font-bold uppercase tracking-wide text-[#5f6679]">
                  Weekly Timesheet Target
                </dt>
                <dd className="mt-1 text-[20px] font-black text-[#111827]">
                  {renderValueOrDash(settings.weekly_target_hours, 'hours')}
                </dd>
                <p className="mt-1 text-[12px] text-[#6b7280]">
                  Informational only; never blocks timesheet entry or submission.
                </p>
              </div>

              <div className="rounded-[14px] border border-[#e5e7eb] bg-[#f9fafb] p-4">
                <dt className="text-[12px] font-bold uppercase tracking-wide text-[#5f6679]">
                  HR Directive Workload Threshold
                </dt>
                <dd className="mt-1 text-[20px] font-black text-[#111827]">
                  {renderValueOrDash(settings.workload_threshold_directives, 'directives')}
                </dd>
                <p className="mt-1 text-[12px] text-[#6b7280]">
                  Advisory warning threshold only; never enforces a hard limit.
                </p>
              </div>

              <div className="rounded-[14px] border border-[#e5e7eb] bg-[#f9fafb] p-4">
                <dt className="text-[12px] font-bold uppercase tracking-wide text-[#5f6679]">
                  Project-Request SLA
                </dt>
                <dd className="mt-1 text-[20px] font-black text-[#111827]">
                  {renderValueOrDash(settings.project_request_sla_working_days, 'working days')}
                </dd>
              </div>

              <div className="rounded-[14px] border border-[#e5e7eb] bg-[#f9fafb] p-4">
                <dt className="text-[12px] font-bold uppercase tracking-wide text-[#5f6679]">
                  Correction-Review SLA
                </dt>
                <dd className="mt-1 text-[20px] font-black text-[#111827]">
                  {renderValueOrDash(settings.correction_sla_working_days, 'working days')}
                </dd>
              </div>

              <div className="rounded-[14px] border border-[#e5e7eb] bg-[#f9fafb] p-4">
                <dt className="text-[12px] font-bold uppercase tracking-wide text-[#5f6679]">
                  Current Company Timezone
                </dt>
                <dd className="mt-1 text-[20px] font-black text-[#111827]">
                  {renderValueOrDash(settings.company_timezone)}
                </dd>
                <p className="mt-1 text-[12px] text-[#6b7280]">
                  Managed separately via Company Timezone Schedule.
                </p>
              </div>

              <div className="rounded-[14px] border border-[#e5e7eb] bg-[#f9fafb] p-4">
                <dt className="text-[12px] font-bold uppercase tracking-wide text-[#5f6679]">
                  Effective From
                </dt>
                <dd className="mt-1 text-[16px] font-bold text-[#111827]">
                  {formatClarificationTimestamp(settings.effective_from) ||
                    renderValueOrDash(settings.effective_from)}
                </dd>
              </div>
            </dl>

            {isCeoSettingsEditor && (
              <form
                onSubmit={handleSaveCompanySettings}
                noValidate
                className="space-y-5 border-t border-[#f3f4f6] pt-6"
                aria-label="Update General Company Settings"
              >
                <div>
                  <h3 className="text-[17px] font-bold text-[#111827]">
                    Schedule Settings Update (CEO Only)
                  </h3>
                  <p className="mt-1 text-[13px] text-[#5f6679]">
                    Only modified values and a future effective timestamp are submitted. Company timezone cannot be updated here.
                  </p>
                </div>

                {settingsSuccess && (
                  <div
                    className="rounded-[12px] border border-[#d1fae5] bg-[#ecfdf5] px-4 py-3 text-[14px] font-semibold text-[#166534]"
                    role="status"
                  >
                    {settingsSuccess}
                  </div>
                )}

                {settingsSubmitError && (
                  <div
                    className="rounded-[12px] border border-[#f8d7da] bg-[#fdf2f2] px-4 py-3 text-[14px] font-semibold text-[#842029]"
                    role="alert"
                  >
                    {settingsSubmitError}
                  </div>
                )}

                <div className="grid gap-4 md:grid-cols-2">
                  {COMPANY_SETTING_FIELD_SPECS.map((field) => (
                    <div key={field.key} className="space-y-1.5">
                      <label
                        htmlFor={`company-setting-${field.key}`}
                        className="block text-[14px] font-semibold text-[#111827]"
                      >
                        {field.label}
                      </label>
                      <input
                        id={`company-setting-${field.key}`}
                        name={field.key}
                        type="number"
                        step="1"
                        min={field.min}
                        value={settingsForm[field.key]}
                        disabled={isSavingSettings}
                        onChange={(e) => handleSettingsFieldChange(field.key, e.target.value)}
                        className="h-[44px] w-full rounded-[9px] border border-[#d1d5db] bg-white px-3 text-[14px] text-[#111827] outline-none focus:border-[#3a7be0] disabled:bg-[#f3f4f6]"
                      />
                      <p className="text-[12px] text-[#6b7280]">{field.hint}</p>
                      {settingsFieldErrors[field.key] && (
                        <p className="text-[12px] font-semibold text-[#b91c1c]" role="alert">
                          {settingsFieldErrors[field.key]}
                        </p>
                      )}
                    </div>
                  ))}

                  <div className="space-y-1.5 md:col-span-2">
                    <label
                      htmlFor="company-setting-effective_from"
                      className="block text-[14px] font-semibold text-[#111827]"
                    >
                      Effective From (Future Date &amp; Time)
                    </label>
                    <input
                      id="company-setting-effective_from"
                      name="effective_from"
                      type="datetime-local"
                      value={settingsForm.effective_from}
                      disabled={isSavingSettings}
                      onChange={(e) => handleSettingsFieldChange('effective_from', e.target.value)}
                      className="h-[44px] w-full max-w-md rounded-[9px] border border-[#d1d5db] bg-white px-3 text-[14px] text-[#111827] outline-none focus:border-[#3a7be0] disabled:bg-[#f3f4f6]"
                    />
                    {settingsFieldErrors.effective_from && (
                      <p className="text-[12px] font-semibold text-[#b91c1c]" role="alert">
                        {settingsFieldErrors.effective_from}
                      </p>
                    )}
                  </div>
                </div>

                <div>
                  <Button
                    type="submit"
                    disabled={isSavingSettings}
                    className="rounded-[10px] bg-[#3a7be0] px-5 py-2.5 text-[14px] font-bold text-white hover:bg-[#2f67be] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {isSavingSettings ? 'Saving Settings...' : 'Save Company Settings'}
                  </Button>
                </div>
              </form>
            )}
          </div>
        )}
      </Card>

      {/* Company Timezone Schedule (CEO & HR only) */}
      {canSeeSchedule && (
        <section data-testid="company-timezone-schedule-section">
          <Card className="rounded-[24px] border border-[#e5e7eb] bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#f3f4f6] pb-4">
            <div>
              <h2 className="text-[22px] font-black text-[#111827]">
                Company Timezone Schedule
              </h2>
              <p className="mt-1 text-[14px] text-[#5f6679]">
                Active company timezone from Company Settings:{' '}
                <span className="font-bold text-[#111827]">
                  {settings?.company_timezone || 'Unavailable'}
                </span>
                . Scheduled changes take effect on their effective date and never rewrite historical timesheet segments.
              </p>
            </div>
            {!scheduleLoading && (
              <Button
                type="button"
                onClick={loadTimezoneSchedule}
                disabled={isSavingSchedule}
                className="rounded-[10px] border border-[#d1d5db] bg-white px-3.5 py-2 text-[13px] font-semibold text-[#374151] hover:bg-[#f9fafb] disabled:cursor-not-allowed disabled:opacity-60"
              >
                Refresh Schedule
              </Button>
            )}
          </div>

          <div className="mt-5 space-y-6">
            {scheduleLoading && (
              <div className="py-4 text-[14px] font-medium text-[#5f6679]" role="status">
                Loading timezone schedule...
              </div>
            )}

            {!scheduleLoading && scheduleLoadError && (
              <div
                className="rounded-[12px] border border-[#f8d7da] bg-[#fdf2f2] p-4 text-[14px] text-[#842029]"
                role="alert"
              >
                <p className="font-semibold">{scheduleLoadError}</p>
                <div className="mt-3">
                  <Button
                    type="button"
                    onClick={loadTimezoneSchedule}
                    className="rounded-[9px] bg-[#842029] px-3.5 py-1.5 text-[13px] font-semibold text-white hover:opacity-90"
                  >
                    Retry Schedule Load
                  </Button>
                </div>
              </div>
            )}

            {!scheduleLoading && !scheduleLoadError && schedule.length === 0 && (
              <div className="rounded-[12px] border border-dashed border-[#d1d5db] bg-[#f9fafb] px-4 py-5 text-[14px] text-[#5f6679]">
                No timezone schedule changes have been recorded yet.
              </div>
            )}

            {!scheduleLoading && schedule.length > 0 && (
              <div className="overflow-x-auto rounded-[14px] border border-[#e5e7eb]">
                <table className="min-w-full divide-y divide-[#e5e7eb] text-left text-[13px]">
                  <thead className="bg-[#f9fafb] text-[12px] font-bold uppercase tracking-wide text-[#5f6679]">
                    <tr>
                      <th className="px-4 py-3">Effective Date</th>
                      <th className="px-4 py-3">Previous Timezone</th>
                      <th className="px-4 py-3">New Timezone</th>
                      <th className="px-4 py-3">Changed By User ID</th>
                      <th className="px-4 py-3">Created At</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f3f4f6] bg-white text-[#111827]">
                    {schedule.map((row, index) => (
                      <tr key={row.id ?? `${row.effective_date}-${row.new_timezone}-${index}`}>
                        <td className="px-4 py-3 font-semibold">{renderValueOrDash(row.effective_date)}</td>
                        <td className="px-4 py-3">{renderValueOrDash(row.previous_timezone)}</td>
                        <td className="px-4 py-3 font-semibold">{renderValueOrDash(row.new_timezone)}</td>
                        <td className="px-4 py-3">
                          {row.changed_by_id != null && row.changed_by_id !== ''
                            ? `User #${row.changed_by_id}`
                            : '—'}
                        </td>
                        <td className="px-4 py-3">
                          {formatClarificationTimestamp(row.created_at) || renderValueOrDash(row.created_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {isCeoScheduleEditor && (
              <form
                onSubmit={handleSaveTimezoneSchedule}
                noValidate
                className="space-y-5 border-t border-[#f3f4f6] pt-6"
                aria-label="Schedule Company Timezone Change"
              >
                <div>
                  <h3 className="text-[17px] font-bold text-[#111827]">
                    Schedule Future Timezone Change (CEO Only)
                  </h3>
                  <p className="mt-1 text-[13px] text-[#5f6679]">
                    Effective dates must be in the future, strictly after the latest scheduled date, and on dates with no logged timesheet segments.
                  </p>
                </div>

                {settingsLoading && (
                  <div
                    className="rounded-[12px] border border-[#e5e7eb] bg-[#f9fafb] px-4 py-3 text-[13px] font-medium text-[#5f6679]"
                    role="status"
                  >
                    Loading company settings. The current company timezone must load before timezone changes can be scheduled.
                  </div>
                )}

                {!settingsLoading && !isScheduleSettingsReady && (
                  <div
                    className="rounded-[12px] border border-[#f5c2c7] bg-[#fdf2f2] px-4 py-3 text-[13px] font-semibold text-[#842029]"
                    role="alert"
                  >
                    {SCHEDULE_SETTINGS_UNAVAILABLE_MESSAGE}
                  </div>
                )}

                {scheduleSuccess && (
                  <div
                    className="rounded-[12px] border border-[#d1fae5] bg-[#ecfdf5] px-4 py-3 text-[14px] font-semibold text-[#166534]"
                    role="status"
                  >
                    {scheduleSuccess}
                  </div>
                )}

                {scheduleSubmitError && (
                  <div
                    className="rounded-[12px] border border-[#f8d7da] bg-[#fdf2f2] px-4 py-3 text-[14px] font-semibold text-[#842029]"
                    role="alert"
                  >
                    {scheduleSubmitError}
                  </div>
                )}

                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="schedule-effective_date"
                      className="block text-[14px] font-semibold text-[#111827]"
                    >
                      Effective Date
                    </label>
                    <input
                      id="schedule-effective_date"
                      name="effective_date"
                      type="date"
                      value={scheduleForm.effective_date}
                      disabled={!isScheduleSettingsReady || isSavingSchedule}
                      onChange={(e) => handleScheduleFieldChange('effective_date', e.target.value)}
                      className="h-[44px] w-full rounded-[9px] border border-[#d1d5db] bg-white px-3 text-[14px] text-[#111827] outline-none focus:border-[#3a7be0] disabled:bg-[#f3f4f6]"
                    />
                    {scheduleFieldErrors.effective_date && (
                      <p className="text-[12px] font-semibold text-[#b91c1c]" role="alert">
                        {scheduleFieldErrors.effective_date}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="schedule-timezone"
                      className="block text-[14px] font-semibold text-[#111827]"
                    >
                      New Timezone (IANA)
                    </label>
                    <select
                      id="schedule-timezone"
                      name="timezone"
                      value={scheduleForm.timezone}
                      disabled={!isScheduleSettingsReady || isSavingSchedule}
                      onChange={(e) => handleScheduleFieldChange('timezone', e.target.value)}
                      className="h-[44px] w-full rounded-[9px] border border-[#d1d5db] bg-white px-3 text-[14px] text-[#111827] outline-none focus:border-[#3a7be0] disabled:bg-[#f3f4f6]"
                    >
                      <option value="">Select IANA timezone...</option>
                      {timezoneOptions.map((tz) => (
                        <option key={tz} value={tz}>
                          {tz}
                        </option>
                      ))}
                    </select>
                    {scheduleFieldErrors.timezone && (
                      <p className="text-[12px] font-semibold text-[#b91c1c]" role="alert">
                        {scheduleFieldErrors.timezone}
                      </p>
                    )}
                  </div>
                </div>

                <div>
                  <Button
                    type="submit"
                    disabled={!isScheduleSettingsReady || isSavingSchedule}
                    className="rounded-[10px] bg-[#3a7be0] px-5 py-2.5 text-[14px] font-bold text-white hover:bg-[#2f67be] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {isSavingSchedule ? 'Scheduling Timezone...' : 'Schedule Timezone Change'}
                  </Button>
                </div>
              </form>
            )}
          </div>
          </Card>
        </section>
      )}
    </div>
  )
}

export default CompanySettingsSection
