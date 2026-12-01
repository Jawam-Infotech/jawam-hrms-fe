/* @vitest-environment jsdom */

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import AssignedAssetsTable from './AssignedAssetsTable.jsx'

describe('AssignedAssetsTable Date From', () => {
  afterEach(cleanup)

  it('formats the assignment date without timezone shifting', () => {
    render(<AssignedAssetsTable assets={[{ id: 1, asset_type_name: 'Laptop', asset_tag: 'L-1', date_from: '2026-11-22', status: 'ACTIVE' }]} onReturnAsset={vi.fn()} onReplaceAsset={vi.fn()} />)

    expect(screen.getByText('22 Nov 2026')).toBeTruthy()
  })

  it.each([null, '', 'invalid-date', '2026-02-30'])('renders a dash for missing or invalid date %s', (date_from) => {
    render(<AssignedAssetsTable assets={[{ id: String(date_from), asset_type_name: 'Laptop', asset_tag: 'L-1', date_from, status: 'ACTIVE' }]} />)

     const dateFromColumn = screen.getByRole('columnheader', { name: 'Date From' }).cellIndex
     const row = screen.getAllByRole('row')[1]

     expect(row.cells[dateFromColumn].textContent).toBe('—')
  })
})
