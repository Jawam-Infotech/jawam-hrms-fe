// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import EmployeeProfileHeader from './EmployeeProfileHeader.jsx'

afterEach(cleanup)

describe('EmployeeProfileHeader tenure', () => {
  it('shows all five fields while preserving restricted values as N/A', () => {
    render(<EmployeeProfileHeader employee={{ name: 'Asha Sharma', joiningDate: '2022-01-01', employmentStatus: 'ACTIVE' }} hideMissingSensitiveFields hideJoiningDate showTenure />)
    expect(screen.getByText('Tenure:').parentElement.textContent).toMatch(/yrs|mos/)
    expect(screen.getByText(/Contact No:/).parentElement.textContent).toContain('N/A')
    expect(screen.getByText(/Date of Joining:/).parentElement.textContent).toContain('N/A')
  })

  it('handles missing joining dates gracefully', () => {
    render(<EmployeeProfileHeader employee={{ name: 'Asha Sharma' }} showTenure />)
    expect(screen.getByText('Tenure:').parentElement.textContent).toContain('N/A')
  })

  it('renders all profile values when present', () => {
    render(<EmployeeProfileHeader employee={{ name: 'Gourav', role: 'EMPLOYEE', phone: '9999999888', email: 'test@example.com', date_of_joining: '2024-11-23', joiningDate: '2024-11-23' }} showTenure />)
    expect(screen.getByText(/Role:/).parentElement.textContent).toContain('EMPLOYEE')
    expect(screen.getByText(/Contact No:/).parentElement.textContent).toContain('9999999888')
    expect(screen.getByText(/Email:/).parentElement.textContent).toContain('test@example.com')
    expect(screen.getByText(/Date of Joining:/).parentElement.textContent).toContain('2024-11-23')
  })
})
