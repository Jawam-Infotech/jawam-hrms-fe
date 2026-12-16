import { useCallback, useEffect, useRef, useState } from 'react'
import {
  getAllNotifications,
  getUnreadNotificationCount,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  deleteNotification,
  clearAllNotifications,
} from '../services/notificationService.js'
import {
  NOTIF_POPUP_EVENT,
  NOTIF_BC_CHANNEL,
} from '../utils/projectNotificationService.js'

function useNotifications() {
  const MIN_REFRESH_INTERVAL = 30_000
  const [notifications, setNotifications] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [isMarkingAllRead, setIsMarkingAllRead] = useState(false)
  const [deletingNotificationId, setDeletingNotificationId] = useState(null)
  const [isClearingAll, setIsClearingAll] = useState(false)
  const [unreadOnly, setUnreadOnly] = useState(false)
  const inFlightRequest = useRef(null)
  const lastRefreshAt = useRef(0)
  const unreadOnlyRef = useRef(false)

  const loadNotifications = useCallback(async ({ force = false, unreadOnlyOverride = undefined } = {}) => {
    if (inFlightRequest.current && !force) return inFlightRequest.current
    if (!force && Date.now() - lastRefreshAt.current < MIN_REFRESH_INTERVAL) return null

    const effectiveUnreadOnly =
      typeof unreadOnlyOverride === 'boolean' ? unreadOnlyOverride : unreadOnlyRef.current

    const request = (async () => {
    try {
      setLoading(true)
      setError(null)

      const [notificationResponse, unreadResponse] =
        await Promise.all([
          getAllNotifications(effectiveUnreadOnly ? { unread_only: true } : {}),
          getUnreadNotificationCount().catch(() => 0),
        ])

      const notificationResults = Array.isArray(
        notificationResponse?.results
      )
        ? notificationResponse.results
        : Array.isArray(notificationResponse)
          ? notificationResponse
          : []

      setNotifications(notificationResults)

      const apiCount =
        typeof unreadResponse === 'number'
          ? unreadResponse
          : Number(
              unreadResponse?.count ??
              unreadResponse?.unread_count ??
              0
            )

      setUnreadCount(Number.isFinite(apiCount) ? apiCount : 0)
    } catch (err) {
      console.error(
        'Failed to load notifications:',
        err
      )
      setError(err)
    } finally {
      setLoading(false)
      lastRefreshAt.current = Date.now()
    }
    })()
    inFlightRequest.current = request
    try {
      return await request
    } finally {
      if (inFlightRequest.current === request) inFlightRequest.current = null
    }
  }, [])

  const markAsRead = useCallback(
    async (notificationId) => {
      try {
        await markNotificationAsRead(notificationId).catch(() => {})

        setNotifications((currentNotifications) =>
          currentNotifications.map((notification) =>
            notification.id === notificationId
              ? {
                  ...notification,
                  is_read: true,
                }
              : notification
          )
        )

        setUnreadCount((currentCount) =>
          Math.max(0, currentCount - 1)
        )
      } catch (err) {
        console.error(
          'Failed to mark notification as read:',
          err
        )
      }
    },
    []
  )

  const markAllAsRead = useCallback(async () => {
    try {
      setIsMarkingAllRead(true)

      await markAllNotificationsAsRead()

      setNotifications((currentNotifications) =>
        currentNotifications.map((notification) => ({
          ...notification,
          is_read: true,
        }))
      )

      setUnreadCount(0)
    } catch (err) {
      console.error(
        'Failed to mark all notifications as read:',
        err
      )
    } finally {
      setIsMarkingAllRead(false)
    }
  }, [])

  const removeNotification = useCallback(async (notificationId) => {
    if (deletingNotificationId !== null) return
    try {
      setDeletingNotificationId(notificationId)
      const notification = notifications.find((item) => item.id === notificationId)
      await deleteNotification(notificationId)
      setNotifications((current) => current.filter((item) => item.id !== notificationId))
      if (!notification?.is_read) {
        setUnreadCount((current) => Math.max(0, current - 1))
      }
    } catch (err) {
      console.error('Failed to remove notification:', err)
    } finally {
      setDeletingNotificationId(null)
    }
  }, [deletingNotificationId, notifications])

  const clearAll = useCallback(async () => {
    if (isClearingAll) return
    try {
      setIsClearingAll(true)
      await clearAllNotifications()
      setNotifications([])
      setUnreadCount(0)
    } catch (err) {
      console.error('Failed to clear notifications:', err)
    } finally {
      setIsClearingAll(false)
    }
  }, [isClearingAll])

  useEffect(() => {
    const loadInitialNotifications = async () => {
      await loadNotifications({ force: true })
    }

    void loadInitialNotifications()
  }, [loadNotifications])

  // Sync across tabs/windows and internal custom events
  useEffect(() => {
    const handleSync = () => {
      void loadNotifications()
    }
    const handleForcedSync = () => {
      void loadNotifications({ force: true })
    }

    let bc = null
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        bc = new BroadcastChannel(NOTIF_BC_CHANNEL)
        bc.onmessage = handleForcedSync
      }
    } catch (e) {
      console.error(e)
    }

    window.addEventListener('storage', handleSync)
    window.addEventListener('focus', handleSync)
    window.addEventListener(NOTIF_POPUP_EVENT, handleForcedSync)
    return () => {
      if (bc) bc.close()
      window.removeEventListener('storage', handleSync)
      window.removeEventListener('focus', handleSync)
      window.removeEventListener(NOTIF_POPUP_EVENT, handleForcedSync)
    }
  }, [loadNotifications])

  const toggleUnreadOnly = useCallback(() => {
    const next = !unreadOnlyRef.current
    unreadOnlyRef.current = next
    setUnreadOnly(next)
    void loadNotifications({ force: true, unreadOnlyOverride: next })
  }, [loadNotifications])

  return {
    notifications,
    unreadCount,
    loading,
    error,
    isMarkingAllRead,
    markAsRead,
    markAllAsRead,
    removeNotification,
    deletingNotificationId,
    clearAll,
    isClearingAll,
    unreadOnly,
    toggleUnreadOnly,
    refreshNotifications: () => loadNotifications({ force: true }),
  }
}

export default useNotifications
