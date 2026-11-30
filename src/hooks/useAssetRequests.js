import { useCallback, useRef, useState } from 'react'
import { fetchAllAssetRequests } from '../services/assetService'


function useAssetRequests() {
  const [assetRequests, setAssetRequests] = useState([])

  const [assetRequestsPagination, setAssetRequestsPagination] =
    useState({
      count: 0,
      next: null,
      previous: null,
      page: 1,
    })

  const [requestFilters, setRequestFilters] = useState({})

  const [requestsLoading, setRequestsLoading] = useState(false)
  const requestSequence = useRef(0)

  const updateAssetRequestsState = useCallback(
    (response, page = 1) => {
      const requests = Array.isArray(response)
        ? response
        : response?.results || []

      setAssetRequests(requests)

      setAssetRequestsPagination({
        count: Array.isArray(response)
          ? response.length
          : response?.count || 0,
        next: Array.isArray(response)
          ? null
          : response?.next || null,
        previous: Array.isArray(response)
          ? null
          : response?.previous || null,
        page,
      })
    },
    [],
  )



  const setInitialAssetRequests = useCallback(
  (response, page = 1) => {
    updateAssetRequestsState(response, page)
  },
  [updateAssetRequestsState],
)

const loadAssetRequests = useCallback(
  async (page = 1, filters) => {
    const requestId = ++requestSequence.current
    const activeFilters = filters ?? requestFilters

    setRequestsLoading(true)

    try {
      const response = await fetchAllAssetRequests({
        ...activeFilters,
        requested_by_role: 'EMPLOYEE,TL,CEO',
        page,
      })

      if (requestId === requestSequence.current) updateAssetRequestsState(response, page)
    } finally {
      if (requestId === requestSequence.current) setRequestsLoading(false)
    }
  },
  [requestFilters, updateAssetRequestsState],
)

const refreshAssetRequests = useCallback(
  async (
    page = assetRequestsPagination.page,
    filters,
  ) => {
    const requestId = ++requestSequence.current
    const activeFilters = filters ?? requestFilters

    setRequestsLoading(true)

    try {
      const response = await fetchAllAssetRequests({
        ...activeFilters,
        page,
      })

      if (requestId === requestSequence.current) updateAssetRequestsState(response, page)
    } finally {
      if (requestId === requestSequence.current) setRequestsLoading(false)
    }
  },
  [
    assetRequestsPagination.page,
    requestFilters,
    updateAssetRequestsState,
  ],
)

const loadCEOHRAssetRequests = useCallback(
  async (page = 1, filters) => {
    const requestId = ++requestSequence.current
    const activeFilters = filters ?? requestFilters

    setRequestsLoading(true)

    try {
      const response = await fetchAllAssetRequests({
        ...activeFilters,
        requested_by_role: 'HR',
        page,
      })

      if (requestId === requestSequence.current) updateAssetRequestsState(response, page)
    } finally {
      if (requestId === requestSequence.current) setRequestsLoading(false)
    }
  },
  [requestFilters, updateAssetRequestsState],
)

  const handleRequestFiltersChange = useCallback(
    (filters) => {
      setRequestFilters(filters)
      void loadAssetRequests(1, filters)
    },
    [loadAssetRequests],
  )

  const resetRequestFilters = useCallback(() => {
    const filters = {}

    setRequestFilters(filters)
    void loadAssetRequests(1, filters)
  }, [loadAssetRequests])

  return {
    assetRequests,
    assetRequestsPagination,
    requestsLoading,

    requestFilters,

    loadAssetRequests,
    refreshAssetRequests,
    loadCEOHRAssetRequests,

    handleRequestFiltersChange,
    resetRequestFilters,

    setInitialAssetRequests,
  }
}

export default useAssetRequests
