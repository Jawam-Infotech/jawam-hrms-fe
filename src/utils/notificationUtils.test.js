import { describe, expect, it } from 'vitest'
import {
  getNotificationPriorityMeta,
  resolveNotificationRoute,
} from './notificationUtils.js'

describe('notificationUtils', () => {
  describe('resolveNotificationRoute', () => {
    it('routes timesheet and correction notifications to /timesheet for any role', () => {
      expect(
        resolveNotificationRoute(
          { verb: 'TIMESHEET_SUBMITTED', related_object_type: 'timesheet' },
          'TL'
        )
      ).toBe('/timesheet')
      expect(
        resolveNotificationRoute(
          { verb: 'CORRECTION_APPROVED', related_object_type: 'timesheet_correction' },
          'EMPLOYEE'
        )
      ).toBe('/timesheet')
    })

    it('routes project requests and task notifications to /projects', () => {
      expect(
        resolveNotificationRoute(
          { verb: 'PROJECT_REQUEST_RETURNED', related_object_type: 'project_request' },
          'TL'
        )
      ).toBe('/projects')
      expect(
        resolveNotificationRoute(
          { verb: 'PROJECT_REQUEST_CREATED', related_object_type: 'project_request' },
          'CEO'
        )
      ).toBe('/projects')
    })

    it('routes HR ops blocker/directive notifications by role and falls back cleanly for ex-HR withdrawal', () => {
      expect(
        resolveNotificationRoute(
          { verb: 'HR_BLOCKER_REPORTED', related_object_type: 'hr_blocker' },
          'CEO'
        )
      ).toBe('/dashboard/ceo')
      expect(
        resolveNotificationRoute(
          { verb: 'DIRECTIVE_ASSIGNED', related_object_type: 'hr_directive' },
          'HR'
        )
      ).toBe('/workupdate')
      expect(
        resolveNotificationRoute(
          { verb: 'CANCELLATION_DECIDED', related_object_type: 'cancellation_request', link: '/workupdate' },
          'EMPLOYEE'
        )
      ).toBe('/cancellations/mine')
    })

    it('ignores unsafe external links and validates role restrictions on explicit links', () => {
      expect(
        resolveNotificationRoute(
          { link: '//evil.example/phish', verb: 'DIRECTIVE_ASSIGNED' },
          'HR'
        )
      ).toBe('/workupdate')
      expect(
        resolveNotificationRoute(
          { link: '/projects', verb: 'PROJECT_REQUEST_APPROVED' },
          'TL'
        )
      ).toBe('/projects')
    })
  })

  describe('getNotificationPriorityMeta', () => {
    it('marks HR_BLOCKER_REPORTED as URGENT per D-34/R-2', () => {
      const meta = getNotificationPriorityMeta({ verb: 'HR_BLOCKER_REPORTED' })
      expect(meta?.level).toBe('URGENT')
      expect(meta?.label).toBe('URGENT')
    })

    it('marks explicit HIGH priority notifications as HIGH', () => {
      const meta = getNotificationPriorityMeta({ priority: 'HIGH', verb: 'TIMESHEET_SUBMITTED' })
      expect(meta?.level).toBe('HIGH')
      expect(meta?.label).toBe('HIGH')
    })

    it('returns null for normal notifications', () => {
      expect(getNotificationPriorityMeta({ verb: 'TIMESHEET_APPROVED' })).toBeNull()
    })
  })
})
