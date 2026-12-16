import { beforeEach, describe, expect, it, vi } from 'vitest'
import api from './axios.js'
import { getEmployeeById, getEmployees } from './employee.api.js'
import { EMPLOYEE_ENDPOINTS } from './endpoints.js'

vi.mock('./axios.js', () => ({
  default: {
    get: vi.fn(),
  },
}))

describe('employee.api pagination and lookup params', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('forwards page, page_size, and role to GET users/ and fetches single user by id', async () => {
    api.get.mockResolvedValueOnce({ data: { results: [{ id: 14, role: 'HR' }], next: null } })
    await getEmployees({ page: 2, page_size: 100, role: 'HR' })
    expect(api.get).toHaveBeenCalledWith(EMPLOYEE_ENDPOINTS.listUsers, {
      params: { page: 2, page_size: 100, role: 'HR' },
    })

    api.get.mockResolvedValueOnce({ data: { id: 9, first_name: 'Former', last_name: 'Owner', role: 'TL' } })
    const user = await getEmployeeById(9)
    expect(api.get).toHaveBeenCalledWith(`${EMPLOYEE_ENDPOINTS.listUsers}9/`)
    expect(user.id).toBe(9)
  })
})
