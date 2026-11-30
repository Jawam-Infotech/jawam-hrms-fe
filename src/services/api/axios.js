import axios from 'axios'
import { getAccessToken, getRefreshToken, setSession, clearSession } from '../../utils/tokenStorage.js'

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL,
})

function getRetryAfterMs(response) {
  const headers = response?.headers
  const value = headers?.get?.('retry-after') ?? headers?.['retry-after']
  if (!value) return null

  const seconds = Number(value)
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000)

  const timestamp = Date.parse(value)
  return Number.isNaN(timestamp) ? null : Math.max(0, timestamp - Date.now())
}

api.interceptors.request.use((config) => {
  const token = getAccessToken()

  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }

  return config
})

let isRefreshing = false
let pendingQueue = []

function processPendingQueue(error, token = null) {
  pendingQueue.forEach(({ resolve, reject }) => {
    if (error) {
      reject(error)
      return
    }

    resolve(token)
  })

  pendingQueue = []
}

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config

if (!originalRequest) {
  return Promise.reject(error)
}

    if (error.response?.status === 429) {
      const retryAfterMs = getRetryAfterMs(error.response)
      if (retryAfterMs !== null) error.retryAfterMs = retryAfterMs
      error.userMessage = retryAfterMs === null
        ? 'Too many requests. Please try again shortly.'
        : `Too many requests. Please try again in ${Math.ceil(retryAfterMs / 1000)} seconds.`
      return Promise.reject(error)
    }

    if (error.response?.status !== 401 || originalRequest._retry) {
      return Promise.reject(error)
    }

    const refreshToken = getRefreshToken()
    if (!refreshToken) {
      clearSession()
      return Promise.reject(error)
    }

  if (isRefreshing) {
  return new Promise((resolve, reject) => {
    pendingQueue.push({
      resolve: (newToken) => {
        originalRequest.headers = originalRequest.headers ?? {}
        originalRequest.headers.Authorization = `Bearer ${newToken}`
        resolve(api(originalRequest))
      },
      reject,
    })
  })
}

    originalRequest._retry = true
    isRefreshing = true

    try {
      const { data } = await axios.post(`${import.meta.env.VITE_API_BASE_URL}auth/refresh/`, {
        refresh: refreshToken,
      })

      setSession({
  accessToken: data.access,
  refreshToken: data.refresh,
})

processPendingQueue(null, data.access)

originalRequest.headers = originalRequest.headers ?? {}
originalRequest.headers.Authorization = `Bearer ${data.access}`

return api(originalRequest)
    } catch (refreshError) {
      clearSession()
processPendingQueue(refreshError)
return Promise.reject(refreshError)
    } finally {
      isRefreshing = false
    }
  }
)

export default api
