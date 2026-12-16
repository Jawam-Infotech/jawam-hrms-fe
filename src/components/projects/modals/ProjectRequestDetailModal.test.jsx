// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ProjectRequestDetailModal from './ProjectRequestDetailModal.jsx'
import { projectsApi } from '../../../services/api/index.js'
import { downloadBlobResponse } from '../../../utils/downloadFile.js'

vi.mock('../../../services/api/index.js', () => ({
  projectsApi: {
    getProjectRequestDetail: vi.fn(),
    getProjectRequestAttachments: vi.fn(),
    uploadProjectRequestAttachment: vi.fn(),
    deleteProjectRequestAttachment: vi.fn(),
    downloadProjectRequestAttachment: vi.fn(),
    getProjectRequestEvents: vi.fn(),
  },
}))

vi.mock('../../../utils/downloadFile.js', () => ({
  downloadBlobResponse: vi.fn(),
}))

function createDeferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const TL_USER = { id: 14, name: 'TL Lead', role: 'TL' }
const OTHER_TL = { id: 99, name: 'Other TL', role: 'TL' }
const CEO_USER = { id: 1, name: 'CEO User', role: 'CEO' }
const HR_USER = { id: 4, name: 'HR User', role: 'HR' }
const EMPLOYEE_USER = { id: 25, name: 'Emp User', role: 'EMPLOYEE' }

const SAMPLE_REQUEST = {
  id: 5,
  requested_by_id: 14,
  name: 'Client portal v2',
  description: 'Rebuild client portal.',
  proposed_start_date: '2027-01-01',
  proposed_end_date: '2027-03-31',
  business_justification: 'Self-service reporting.',
  status: 'PENDING_CEO_APPROVAL',
  decision_reason: '',
  created_project_id: null,
}

const SAMPLE_ATTACHMENTS = [
  {
    id: 101,
    request_id: 5,
    original_name: 'architecture.pdf',
    uploaded_by_id: 14,
    uploaded_at: '2026-12-10T09:00:00Z',
  },
]

const SAMPLE_EVENTS = [
  {
    id: 1,
    event_type: 'CREATED',
    actor_id: 14,
    details: { name: 'Client portal v2' },
    created_at: '2026-12-10T08:00:00Z',
  },
  {
    id: 2,
    event_type: 'SUBMITTED',
    actor_id: 14,
    details: '',
    created_at: '2026-12-10T08:05:00Z',
  },
  {
    id: 3,
    event_type: 'ATTACHMENT_ADDED',
    actor_id: 14,
    details: 'architecture.pdf',
    created_at: '2026-12-10T09:00:00Z',
  },
]

describe('ProjectRequestDetailModal (Phase 7)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    projectsApi.getProjectRequestDetail.mockResolvedValue({ data: { ...SAMPLE_REQUEST } })
    projectsApi.getProjectRequestAttachments.mockResolvedValue({ data: [...SAMPLE_ATTACHMENTS] })
    projectsApi.getProjectRequestEvents.mockResolvedValue({ data: [...SAMPLE_EVENTS] })
  })

  afterEach(() => {
    cleanup()
  })

  it.each([
    { label: 'HR', user: HR_USER },
    { label: 'EMPLOYEE', user: EMPLOYEE_USER },
    { label: 'cross-TL', user: OTHER_TL },
  ])('blocks $label access without calling detail, attachment, or event endpoints (TS-D-84/86)', ({ user }) => {
    render(
      <ProjectRequestDetailModal
        isOpen
        request={SAMPLE_REQUEST}
        currentUser={user}
        onClose={vi.fn()}
      />
    )

    expect(screen.getByText(/Access Restricted/i)).toBeInTheDocument()
    expect(projectsApi.getProjectRequestDetail).not.toHaveBeenCalled()
    expect(projectsApi.getProjectRequestAttachments).not.toHaveBeenCalled()
    expect(projectsApi.getProjectRequestEvents).not.toHaveBeenCalled()
  })

  it('renders chronological read-only events, handles loading/empty/error/retry without mutation controls', async () => {
    const eventsDeferred = createDeferred()
    projectsApi.getProjectRequestEvents
      .mockReturnValueOnce(eventsDeferred.promise)
      .mockRejectedValueOnce({ response: { status: 500, data: { detail: 'Events DB error' } } })
      .mockResolvedValueOnce({ data: [] })

    render(
      <ProjectRequestDetailModal
        isOpen
        request={SAMPLE_REQUEST}
        currentUser={TL_USER}
        onClose={vi.fn()}
      />
    )

    expect(screen.getByText('Loading event history...')).toBeInTheDocument()
    eventsDeferred.resolve({ data: [...SAMPLE_EVENTS] })

    expect(await screen.findByText('Request Created')).toBeInTheDocument()
    const listItems = screen.getByTestId('project-request-events-section').querySelectorAll('li')
    expect(listItems).toHaveLength(3)
    expect(listItems[0].textContent).toContain('Request Created')
    expect(listItems[1].textContent).toContain('Submitted for CEO Review')
    expect(listItems[2].textContent).toContain('Attachment Uploaded')
    expect(screen.queryByRole('button', { name: /delete event/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /edit event/i })).not.toBeInTheDocument()

    // Error & Retry to empty state
    fireEvent.click(screen.getByRole('button', { name: 'Refresh Events' }))
    expect(await screen.findByText('Events DB error')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Retry Events' }))
    expect(await screen.findByText('No events recorded yet.')).toBeInTheDocument()
  })

  it('allows TL to upload, delete, and download attachments while undecided, validates files, enforces 5-file cap, and refreshes events', async () => {
    const uploadedRow = {
      id: 102,
      request_id: 5,
      original_name: 'budget.xlsx',
      uploaded_by_id: 14,
      uploaded_at: '2026-12-10T10:00:00Z',
    }
    const uploadDeferred = createDeferred()
    projectsApi.uploadProjectRequestAttachment.mockReturnValueOnce(uploadDeferred.promise)
    projectsApi.deleteProjectRequestAttachment.mockResolvedValueOnce({ data: uploadedRow })
    projectsApi.downloadProjectRequestAttachment.mockResolvedValueOnce({ data: new Blob(['pdf']) })

    const onRequestMutated = vi.fn()

    render(
      <ProjectRequestDetailModal
        isOpen
        request={SAMPLE_REQUEST}
        currentUser={TL_USER}
        onClose={vi.fn()}
        onRequestMutated={onRequestMutated}
      />
    )

    expect(await screen.findByText('architecture.pdf')).toBeInTheDocument()
    const fileInput = screen.getByLabelText('Upload project request attachment')

    // Reject unsupported file type client-side without API call
    const badFile = new File(['bad'], 'malware.exe', { type: 'application/octet-stream' })
    fireEvent.change(fileInput, { target: { files: [badFile] } })
    fireEvent.click(screen.getByRole('button', { name: 'Upload Attachment' }))
    expect(await screen.findByText(/Unsupported file type/i)).toBeInTheDocument()
    expect(projectsApi.uploadProjectRequestAttachment).not.toHaveBeenCalled()

    // Reject oversized file (> 10 MB)
    const bigFile = { name: 'large.pdf', type: 'application/pdf', size: 10 * 1024 * 1024 + 5 }
    Object.defineProperty(fileInput, 'files', { value: [bigFile], configurable: true })
    fireEvent.change(fileInput)
    fireEvent.click(screen.getByRole('button', { name: 'Upload Attachment' }))
    expect(await screen.findByText('File exceeds the maximum allowed size of 10 MB.')).toBeInTheDocument()
    expect(projectsApi.uploadProjectRequestAttachment).not.toHaveBeenCalled()

    // Valid upload + duplicate click guard
    const validFile = new File(['xlsx'], 'budget.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    })
    Object.defineProperty(fileInput, 'files', { value: [validFile], configurable: true })
    fireEvent.change(fileInput)

    projectsApi.getProjectRequestAttachments.mockResolvedValueOnce({
      data: [...SAMPLE_ATTACHMENTS, uploadedRow],
    })
    fireEvent.click(screen.getByRole('button', { name: 'Upload Attachment' }))
    fireEvent.click(screen.getByRole('button', { name: 'Uploading...' }))
    expect(projectsApi.uploadProjectRequestAttachment).toHaveBeenCalledTimes(1)
    expect(projectsApi.uploadProjectRequestAttachment).toHaveBeenCalledWith(5, validFile)

    uploadDeferred.resolve({ data: uploadedRow })
    expect(await screen.findByText('budget.xlsx')).toBeInTheDocument()
    expect(onRequestMutated).toHaveBeenCalledTimes(1)

    // Download blob
    fireEvent.click(screen.getAllByRole('button', { name: 'Download' })[0])
    await waitFor(() => {
      expect(projectsApi.downloadProjectRequestAttachment).toHaveBeenCalledWith(101)
    })
    expect(downloadBlobResponse).toHaveBeenCalledWith(expect.anything(), 'architecture.pdf')

    // Delete attachment refreshes list & events
    projectsApi.getProjectRequestAttachments.mockResolvedValueOnce({ data: [...SAMPLE_ATTACHMENTS] })
    fireEvent.click(screen.getAllByRole('button', { name: 'Delete' })[1])
    await waitFor(() => {
      expect(projectsApi.deleteProjectRequestAttachment).toHaveBeenCalledWith(102)
    })
    expect(await screen.findByText('Attachments (1 / 5)')).toBeInTheDocument()
  })

  it('enforces 5 active attachments limit in UI and locks mutations when terminal', async () => {
    const fiveFiles = Array.from({ length: 5 }, (_, i) => ({
      id: 200 + i,
      request_id: 5,
      original_name: `doc-${i + 1}.pdf`,
      uploaded_by_id: 14,
      uploaded_at: '2026-12-10T09:00:00Z',
    }))
    projectsApi.getProjectRequestAttachments.mockResolvedValueOnce({ data: fiveFiles })

    render(
      <ProjectRequestDetailModal
        isOpen
        request={SAMPLE_REQUEST}
        currentUser={TL_USER}
        onClose={vi.fn()}
      />
    )

    expect(await screen.findByText('Attachments (5 / 5)')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Upload Attachment' })).toBeDisabled()
    expect(screen.getByText(/Maximum 5 active attachments reached/i)).toBeInTheDocument()

    // Terminal REJECTED state removes upload & delete controls for TL
    cleanup()
    projectsApi.getProjectRequestDetail.mockResolvedValueOnce({
      data: { ...SAMPLE_REQUEST, status: 'REJECTED', decision_reason: 'Out of budget' },
    })
    projectsApi.getProjectRequestAttachments.mockResolvedValueOnce({ data: [...SAMPLE_ATTACHMENTS] })

    render(
      <ProjectRequestDetailModal
        isOpen
        request={{ ...SAMPLE_REQUEST, status: 'REJECTED', decision_reason: 'Out of budget' }}
        currentUser={TL_USER}
        onClose={vi.fn()}
      />
    )

    expect(await screen.findByText('architecture.pdf')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Upload Attachment' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit Request' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Resubmit Request' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Download' })).toBeInTheDocument()
  })

  it('shows read-only attachments with download (no upload/delete) for CEO and handles 409 attachments_locked refresh', async () => {
    render(
      <ProjectRequestDetailModal
        isOpen
        request={SAMPLE_REQUEST}
        currentUser={CEO_USER}
        onClose={vi.fn()}
        onApproveRequest={vi.fn()}
        onRejectRequest={vi.fn()}
        onReturnRequest={vi.fn()}
      />
    )

    expect(await screen.findByText('architecture.pdf')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Download' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Upload Attachment' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Approve Request' })).toBeInTheDocument()

    // Now test TL hitting 409 attachments_locked preserves list until backend refresh completes
    cleanup()
    projectsApi.uploadProjectRequestAttachment.mockRejectedValueOnce({
      response: { status: 409, data: { code: 'attachments_locked', detail: 'Locked' } },
    })
    projectsApi.getProjectRequestDetail
      .mockResolvedValueOnce({ data: { ...SAMPLE_REQUEST } })
      .mockResolvedValueOnce({ data: { ...SAMPLE_REQUEST, status: 'APPROVED' } })

    render(
      <ProjectRequestDetailModal
        isOpen
        request={SAMPLE_REQUEST}
        currentUser={TL_USER}
        onClose={vi.fn()}
      />
    )

    expect(await screen.findByText('architecture.pdf')).toBeInTheDocument()
    const fileInput = screen.getByLabelText('Upload project request attachment')
    const validFile = new File(['pdf'], 'late.pdf', { type: 'application/pdf' })
    Object.defineProperty(fileInput, 'files', { value: [validFile], configurable: true })
    fireEvent.change(fileInput)
    fireEvent.click(screen.getByRole('button', { name: 'Upload Attachment' }))

    expect(
      await screen.findByText('Attachments are locked because this request has already been decided.')
    ).toBeInTheDocument()
    expect(screen.getByText('architecture.pdf')).toBeInTheDocument()
  })
})
