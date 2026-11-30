/* @vitest-environment jsdom */

import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup } from '@testing-library/react'
import AssetRequestModal from './AssetRequestModal.jsx'

describe('AssetRequestModal direct actions', () => {
  afterEach(cleanup)
  it.each(['Return Asset', 'Replace Asset'])('opens the existing %s form directly', (initialType) => {
    render(<AssetRequestModal isOpen initialType={initialType} initialAsset={{ id: 1, asset_type_name: 'Laptop', asset_tag: 'DUMMY' }} onClose={vi.fn()} onSubmit={vi.fn()} />)
    expect(screen.getByText(initialType === 'Return Asset' ? 'Raise Asset Return Request' : 'Raise Asset Request')).toBeTruthy()
  })
})
