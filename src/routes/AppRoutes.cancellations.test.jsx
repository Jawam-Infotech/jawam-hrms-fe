/* @vitest-environment jsdom */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { UserContext } from '../context/UserContext.jsx'

let mockInitialPath = '/cancellations/mine'

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom')
  return {
    ...actual,
    BrowserRouter: ({ children }) => (
      <MemoryRouter initialEntries={[mockInitialPath]}>{children}</MemoryRouter>
    ),
  }
})

vi.mock('../pages/cancellations/MyCancellationRequests.jsx', () => ({
  default: () => <div>My Cancellation Requests Page</div>,
}))
vi.mock('../pages/workupdate/WorkUpdate.jsx', () => ({
  default: () => <div>HR Work Update Page</div>,
}))
vi.mock('../pages/dashboard/EmployeeDashboard.jsx', () => ({
  default: () => <div>Employee dashboard</div>,
}))
vi.mock('../pages/dashboard/TeamLeaderDashboard.jsx', () => ({
  default: () => <div>TL dashboard</div>,
}))
vi.mock('../pages/dashboard/HRDashboard.jsx', () => ({
  default: () => <div>HR dashboard</div>,
}))
vi.mock('../pages/dashboard/CEODashboard.jsx', () => ({
  default: () => <div>CEO dashboard</div>,
}))
vi.mock('../pages/auth/LoginPage.jsx', () => ({
  default: () => <div>Login page</div>,
}))

import AppRoutes from './AppRoutes.jsx'

afterEach(() => {
  cleanup()
})

function renderAt(path, user) {
  mockInitialPath = path
  return render(
    <UserContext.Provider value={{ user, isBootstrapping: false }}>
      <AppRoutes />
    </UserContext.Provider>
  )
}

describe('Role-independent E15 route and HR-only /workupdate route', () => {
  it.each(['EMPLOYEE', 'TL', 'HR', 'CEO'])(
    '%s can access /cancellations/mine',
    async (role) => {
      renderAt('/cancellations/mine', { isLoggedIn: true, role })
      await waitFor(() => {
        expect(screen.getByText('My Cancellation Requests Page')).toBeDefined()
      })
    }
  )

  it('redirects unauthenticated users from /cancellations/mine to /login', async () => {
    renderAt('/cancellations/mine', { isLoggedIn: false, role: null })
    await waitFor(() => {
      expect(screen.getByText('Login page')).toBeDefined()
    })
  })

  it.each([
    ['EMPLOYEE', 'Employee dashboard'],
    ['TL', 'TL dashboard'],
    ['CEO', 'CEO dashboard'],
  ])('keeps /workupdate restricted away from %s', async (role, destination) => {
    renderAt('/workupdate', { isLoggedIn: true, role })
    await waitFor(() => {
      expect(screen.getByText(destination)).toBeDefined()
    })
    expect(screen.queryByText('HR Work Update Page')).toBeNull()
  })

  it('keeps /workupdate accessible to HR', async () => {
    renderAt('/workupdate', { isLoggedIn: true, role: 'HR' })
    await waitFor(() => {
      expect(screen.getByText('HR Work Update Page')).toBeDefined()
    })
  })
})
