# Frontend Implementation Plan — Seven-Phase Architecture & Contract Alignment

**Status:** Reconciled with Rishav's Final Backend Confirmations  
**Implementation status:** Phases 0–7 implemented; existing phase approvals preserved.  
**Current activity:** Consolidated final contract, source-code, test-coverage, and backend-dependency audit.  
**Target Branch:** `timesheet-issues-fix` (never merge into `main`)  
**Baseline Commit:** `c19f760`

---

## 1. Architectural Principles

1. **Preserve existing architecture:** Keep existing page/card structure (`WorkUpdate.jsx`, `CEOHRWorkUpdatesCard.jsx`, `Timesheet.jsx`, `Settings.jsx`, `Projects.jsx`), centralized Axios wrappers (`hrOps.api.js`, `timesheet.api.js`, `projects.api.js`, `employee.api.js`), pure utils (`hrOpsUtils.js`, `timesheetUtils.js`), and shared `StatusBadge.jsx`.
2. **Centralize domain predicates & error rules in Phase 0:** Place completion/cancellation/clarification status metadata, directive action gating helpers, and HTTP status error-classification/reload rules in `hrOpsUtils.js` and `timesheetUtils.js` so HR and CEO UIs share one source of truth.
3. **Server as source of truth:** Never compute `can_withdraw` client-side; reload directive state on action success and `403`/`404`/`409` responses while keeping modals open without reloading on `400`.
4. **Strict phase gating:** Each phase requires explicit approval after verification reports (focused tests, full Vitest suite, `npm run lint`, `npm run build`, and `git diff`) before proceeding to the next phase.

---

## 2. Dependency Map Across Phases 0–7

```text
Phase 0 (Foundation — APIs, Utils, Error Mapping, StatusBadge)
 ├── endpoints.js (E3, E4, E6, E9, E15, Project Request attachments/events)
 ├── hrOps.api.js (cancellation decide/withdraw/mine, completion decide, clarification respond)
 ├── employee.api.js (page_size param up to 100)
 ├── timesheet.api.js (getCompanySettings, updateCompanySettings, updateTimezoneSchedule)
 ├── projects.api.js (updateProjectRequest, attachments CRUD/download, events)
 ├── hrOpsUtils.js (badge meta maps, action eligibility helpers, open_clarification helper)
 ├── timesheetUtils.js (HR Ops + invalid_field error map, extractApiErrorInfo, reload helper)
 └── StatusBadge.jsx (strictly additive HR directive & request keys)
        │
        ├──▶ Phase 1: Directive Cards State Guards, Badges, Displays & HR User Fallback
        │     (FE-2, FE-3, FE-7, FE-8, FE-9, FE-11, FE-12, GET /users/?role=HR&page_size=100 + /users/{id}/)
        ├──▶ Phase 2: Clarification Question/Response Display, CEO Respond & HR Post-Answer Accept
        │     (FE-10 enhanced with note, raised_at, response, responded_at, response_present)
        ├──▶ Phase 3: Cancellation Approve/Reject, Direct Cancel Supersession Warning, Withdraw & E15
        │     (FE-4, FE-5)
        ├──▶ Phase 4: Completion Approve/Reopen (FE-6) + Directive Detail Integration (E12)
        ├──▶ Phase 5: TA-1 CEO Approvals Verification + Contract Validation Fixes
        │     (TA-1 tab/empty-state/403 not_approver, Amend reason, directive due_date, governance/blocker notes)
        ├──▶ Phase 6: Company Settings & Timezone Schedule Forms (Settings.jsx, §11)
        └──▶ Phase 7: TL Project Request PATCH, Attachments & Audit Events Timeline (§13.3, §13.5, §13.7)
```

---

## 3. Shared Functions & Components Scope

### Modified in **Phase 0 Only**
* `src/services/api/endpoints.js` — register `E3`, `E4`, `E6`, `E9`, `E15` in `HR_OPS_ENDPOINTS` and attachment/event routes in `PROJECT_REQUEST_ENDPOINTS`.
* `src/services/api/hrOps.api.js` — add `getMyPendingCancellations`, `decideCancellation`, `withdrawCancellation`, `decideCompletion`, `respondClarification`.
* `src/services/api/employee.api.js` — add optional `page_size` support to `getEmployees`.
* `src/services/api/timesheet.api.js` — add `getCompanySettings`, `updateCompanySettings`, `updateTimezoneSchedule` (`COMPANY_SETTINGS_ENDPOINTS`).
* `src/services/api/projects.api.js` — add `updateProjectRequest` (`PATCH`), `getProjectRequestAttachments`, `uploadProjectRequestAttachment`, `deleteProjectRequestAttachment`, `downloadProjectRequestAttachment`, `getProjectRequestEvents`.
* `src/utils/hrOpsUtils.js` — add `COMPLETION_DECISION_META`, `CANCELLATION_STATUS_META`, `getCompletionDecisionMeta`, `getCancellationStatusMeta`, `getClarificationStatusMeta`, `canAcceptDirective`, `canClarifyDirective`, `canRequestCompletionDirective`, `canRequestCancelDirective`, `canArchiveDirective`, `canRespondClarificationDirective`, `canDecideCompletionDirective`, `canDecideCancellationDirective`.
* `src/utils/timesheetUtils.js` — add HR Ops + `invalid_field` + Settings/Project error code copy to `TIMESHEET_ERROR_MESSAGES`, plus `extractTimesheetErrorInfo(error)` (`{ status, code, message, fieldErrors }`) and `shouldRefreshOnDirectiveError(error)`.
* `src/components/ui/StatusBadge.jsx` — add case-insensitive `STATUS_STYLES` and `DISPLAY_LABELS` for `assigned`, `accepted`, `in_progress`, `clarification_requested`, `reopened`, `withdrawn`, `superseded` without changing any existing keys.
* Phase 0 unit tests: `hrOps.api.test.js`, `timesheet.api.test.js`, `projects.api.test.js`, `timesheetUtils.test.js`, `hrOpsUtils.test.js`, `StatusBadge.test.jsx`.

### Reserved for **Phases 1–7 (Do NOT touch in Phase 0)**
* Phases 1–4: `WorkUpdate.jsx`, `CEOHRWorkUpdatesCard.jsx` (+ their test files)
* Phase 5: `Timesheet.jsx`, `TLApprovalsQueue.jsx`, `TimesheetGovernancePanel.jsx`, `WorkUpdate.jsx`, `CEOHRWorkUpdatesCard.jsx`
* Phase 6: `Settings.jsx` (+ Settings component/tests)
* Phase 7: `Projects.jsx`, `TLProjectRequestModal.jsx`, `TLProjectsView.jsx`, `CEOProjectsView.jsx` (+ tests)

---

## 4. Phased Sequence & Acceptance Criteria

### Phase 0 — Foundation Only *(Implemented)*
* **Acceptance Criteria:**
  - All new API endpoint URLs & methods in `endpoints.js`, `hrOps.api.js`, `employee.api.js`, `timesheet.api.js`, and `projects.api.js` send exact HTTP methods, paths, query params, and request bodies matching `frontend-api-contract (2).md` & Handoff §2.2.
  - Pure `hrOpsUtils.js` helpers handle null/undefined inputs safely and match every locked state transition and display label (`Completion superseded` rather than raw `SUPERSEDED`, `canAcceptDirective` supporting `ASSIGNED` and answered `CLARIFICATION_REQUESTED`, `canArchiveDirective` supporting `COMPLETED` and `CANCELLED`, etc.).
  - `timesheetUtils.js` maps HR Ops & validation error codes (`invalid_field`, `cancellation_pending`, `already_decided`, `cancellation_not_pending`, `completion_pending`, `clarification_pending`, `already_answered`, `not_changeable`, `not_cancellable`, `not_terminal`, `not_completable`, `not_assigned`, `not_acceptable`, `evidence_forbidden`, `evidence_limit`, `evidence_required`, etc.) and accurately flags `403`/`404`/`409` for refresh vs `400` for keeping modals open.
  - `StatusBadge.jsx` renders clean HR directive/request badges without regressing any of the 27 files referencing it.
  - Phase 0 unit tests, full Vitest suite, `npm run lint`, and `npm run build` all pass with zero UI modifications.

### Phase 1 — HR Ops State Guards, Displays, Archive & Paginated User Fallback
* `FE-2`, `FE-3`, `FE-7`, `FE-8`, `FE-9`, `FE-11`, `FE-12` + `page_size=100` & `getEmployeeById` fallback (`WorkUpdate.jsx`, `CEOHRWorkUpdatesCard.jsx`).
* **Acceptance:** Pending cancellation/completion blocks duplicate requests; `latest_cancellation_request` & conditional reasons render; Archive shows on `COMPLETED` & `CANCELLED`; `403`/`404`/`409` refresh lists; all actions guard double-clicks; non-HR owners resolve via `GET /users/{id}/`.

### Phase 2 — Clarification Flow (`FE-10`)
* Render `open_clarification.note`, `raised_at`, `response`, `responded_at`, and `"Awaiting CEO answer"` / `"Answered"` on both HR & CEO views; CEO `Respond Clarification` (`E9`, hidden on terminal); HR `Accept` on answered `CLARIFICATION_REQUESTED`.

### Phase 3 — Cancellation Approve / Reject / Withdraw / `E15` (`FE-4`, `FE-5`)
* CEO `Approve`/`Reject` cancellation controls (`E3`), direct Cancel supersession warning, HR `Withdraw` gated strictly by `can_withdraw` (`E4`), and `"My Pending Cancellation Requests"` (`E15`).

### Phase 4 — Completion Decisions (`FE-6`) & Directive Detail (`E12`)
* CEO `Approve Completion` / `Reopen Completion` (`E6`, mandatory reason on reopen) and `GET /hr-ops/directives/{id}/` detail view (`guidance`, `evidence_required`, `assigned_by_id`, `created_at`, `latest_progress`, `progress_history`) on HR & CEO cards.

### Phase 5 — `TA-1` CEO Approvals Verification & Contract Validation Alignment
* Verify CEO Approvals tab visible + empty state + `403 not_approver` handling (`Timesheet.jsx`, `TLApprovalsQueue.jsx`); Work Update Amend `reason` + omit `blockers`; Create Directive mandatory `due_date` (`TS-D-68`); Governance mandatory `note` & `TL`-only filter (`B-6`); Blocker mandatory `note` (`TS-D-61`).

### Phase 6 — Company Settings & Timezone Schedule Forms (`§11`)
* Add Company Settings display/versioned update (`POST /company-settings/`) and Timezone Schedule display/future-date scheduling (`POST /company-timezone/schedule/`) in `Settings.jsx` (CEO write controls, HR/CEO schedule view, handling `use_timezone_schedule`, `segments_on_or_after_effective_date`, `effective_date_not_after_latest`, etc.).

### Phase 7 — TL Project Request Editing, Attachments & Events (`§13.3`, `§13.5`, `§13.7`)
* Wire `PATCH /project-requests/{id}/` while `PENDING_CEO_APPROVAL`, 5-file attachment management/download (`10 MB`, PDF/JPEG/PNG/DOCX/XLSX), and read-only audit event timeline (`GET /project-requests/{id}/events/`) for TL & CEO.

---

## 5. Regression Risks & Mitigations

| Risk Area | Why It Could Regress | Mitigation |
|---|---|---|
| **`StatusBadge.jsx` (`27` files)** | Modifying existing keys (`'in progress'`, `pending_tl_review`, etc.) breaks existing Project/Leave/Asset/Payroll UIs. | Only add missing directive/request keys cleanly and test existing + new keys in `StatusBadge.test.jsx`. |
| **`WorkUpdate.test.jsx` / `Projects.test.jsx` / `Timesheet.test.jsx` mocks** | Existing `vi.mock` factories mock specific method names on `hrOpsApi` / `timesheetApi` / `projectsApi`. | Preserve existing method names & signatures untouched in Phase 0; only add new methods. |
| **Modal Desync on `409`** | Keeping stale confirm open after reload allows invalid retries. | Expose `shouldRefreshOnDirectiveError` in Phase 0 so Phases 1–4 close stale action modals and reload on `403`/`404`/`409` while preserving form state on `400`. |

---

## 6. Files That Must NOT Be Modified (Phase 0 & Global Exclusions)

* **Global Permanent Exclusions:** Backend repository (`jawam-hrms-be`), `.env*`, databases, migrations, branch `main`, `src/services/api/axios.js`, unrelated modules (`payroll`, `settlement`, `leave`, `assets`, `attendance`, `employees`, `learning`, `announcements`, `onboarding`).
* **Phase 0 UI Exclusion (Do NOT touch until later phases):** `WorkUpdate.jsx`, `CEOHRWorkUpdatesCard.jsx`, `Timesheet.jsx`, `TLApprovalsQueue.jsx`, `TimesheetGovernancePanel.jsx`, `Settings.jsx`, `Projects.jsx`, `TLProjectRequestModal.jsx`, and all other UI components outside `StatusBadge.jsx`.
