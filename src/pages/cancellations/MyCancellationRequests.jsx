import { useCallback, useEffect, useRef, useState } from 'react'
import DashboardLayout from '../../layouts/DashboardLayout'
import CancellationWithdrawModal from '../../components/shared/CancellationWithdrawModal.jsx'
import MyPendingCancellationsSection from '../../components/shared/MyPendingCancellationsSection.jsx'
import { hrOpsApi } from '../../services/api/index.js'
import { extractApiErrorInfo } from '../../utils/timesheetUtils.js'

/**
 * Role-independent My Cancellation Requests page (E15 & E4).
 * Accessible to any authenticated role so original requesters can still view
 * and withdraw their pending cancellation requests after role changes or directive reassignment.
 */
function MyCancellationRequests() {
  const [items, setItems] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [actionError, setActionError] = useState('')
  const [successBanner, setSuccessBanner] = useState('')

  const [withdrawTarget, setWithdrawTarget] = useState(null)
  const [withdrawReason, setWithdrawReason] = useState('')
  const [modalError, setModalError] = useState('')
  const [isWithdrawing, setIsWithdrawing] = useState(false)
  const isWithdrawingRef = useRef(false)
  const [reloadTick, setReloadTick] = useState(0)

  const loadMine = useCallback(() => {
    setIsLoading(true)
    setLoadError('')
    setReloadTick((t) => t + 1)
  }, [])

  useEffect(() => {
    let isMounted = true
    hrOpsApi
      .getMyPendingCancellations()
      .then((res) => {
        if (!isMounted) return
        const list = Array.isArray(res) ? res : (res?.results || [])
        setItems(list)
        setLoadError('')
      })
      .catch((err) => {
        if (!isMounted) return
        const info = extractApiErrorInfo(err, 'Failed to load your pending cancellation requests.')
        setItems([])
        setLoadError(info.message)
      })
      .finally(() => {
        if (isMounted) setIsLoading(false)
      })
    return () => {
      isMounted = false
    }
  }, [reloadTick])

  const handleOpenWithdraw = (req) => {
    if (req?.can_withdraw !== true || req?.id == null) return
    setActionError('')
    setSuccessBanner('')
    setModalError('')
    setWithdrawReason('')
    setWithdrawTarget(req)
  }

  const handleCloseWithdraw = () => {
    if (isWithdrawing || isWithdrawingRef.current) return
    setWithdrawTarget(null)
    setWithdrawReason('')
    setModalError('')
  }

  const handleConfirmWithdraw = async (e) => {
    e.preventDefault()
    if (!withdrawTarget || isWithdrawing || isWithdrawingRef.current) return

    const trimmedReason = String(withdrawReason || '').trim()
    if (!trimmedReason) {
      setModalError('Please enter a withdrawal reason.')
      return
    }
    if (withdrawTarget.id == null) {
      setModalError('Cancellation request identifier is missing.')
      return
    }

    const title =
      withdrawTarget.directive_title ||
      (withdrawTarget.directive_id != null ? `Directive #${withdrawTarget.directive_id}` : 'Directive')

    setActionError('')
    setModalError('')
    isWithdrawingRef.current = true
    setIsWithdrawing(true)
    try {
      await hrOpsApi.withdrawCancellation(withdrawTarget.id, { reason: trimmedReason })
      setWithdrawTarget(null)
      setWithdrawReason('')
      setModalError('')
      setSuccessBanner(`Cancellation request withdrawn for "${title}".`)
      loadMine()
    } catch (err) {
      const info = extractApiErrorInfo(err, 'Failed to withdraw cancellation request.')
      const message =
        info.code === 'not_owner'
          ? 'Only the original requester may withdraw this cancellation request.'
          : info.message
      if (info.shouldRefreshDirective) {
        setActionError(message)
        setWithdrawTarget(null)
        setWithdrawReason('')
        setModalError('')
        loadMine()
      } else {
        setModalError(message)
      }
    } finally {
      isWithdrawingRef.current = false
      setIsWithdrawing(false)
    }
  }

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-[28px] font-black text-[#111827]">My Cancellation Requests</h1>
            <p className="text-sm text-[#5f6679]">
              View and withdraw pending cancellation requests you originally submitted.
            </p>
          </div>
          <button
            type="button"
            onClick={loadMine}
            disabled={isLoading}
            className="rounded-full border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 self-start sm:self-auto"
          >
            {isLoading ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>

        {actionError && (
          <div className="flex items-center justify-between rounded-2xl border border-red-200 bg-red-50 px-5 py-3 text-xs font-semibold text-red-800">
            <span>{actionError}</span>
            <button type="button" onClick={loadMine} className="font-bold underline">
              Retry
            </button>
          </div>
        )}

        {successBanner && (
          <div className="flex items-center justify-between rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-3 text-xs font-bold text-emerald-800 shadow-sm">
            <span>{successBanner}</span>
            <button type="button" onClick={() => setSuccessBanner('')} className="text-emerald-700 hover:text-emerald-900">
              ×
            </button>
          </div>
        )}

        <MyPendingCancellationsSection
          items={items}
          isLoading={isLoading}
          error={loadError}
          onRetry={loadMine}
          onWithdraw={handleOpenWithdraw}
        />

        <CancellationWithdrawModal
          target={withdrawTarget}
          reason={withdrawReason}
          onReasonChange={setWithdrawReason}
          error={modalError}
          isSubmitting={isWithdrawing}
          onClose={handleCloseWithdraw}
          onSubmit={handleConfirmWithdraw}
        />
      </div>
    </DashboardLayout>
  )
}

export default MyCancellationRequests
