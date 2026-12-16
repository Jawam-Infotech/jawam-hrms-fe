# Backend Dependencies & Locked-Decision Alignment

**Status:** Reconciled with Rishav's Latest Backend Confirmations  
**Implementation status:** Phases 0–7 implemented; existing phase approvals preserved.  
**Current activity:** Consolidated final contract, source-code, test-coverage, and backend-dependency audit.  
**Sources:** `frontend-implementation-handoff.md`, `frontend-api-contract (2).md`, `owner-decisions-v2.1.md`, `decision-register-v2.0.md`, and Rishav's finalized backend confirmation pass.

---

## 1. Confirmed Available Backend Endpoints for `FE-1` through `FE-12` & Extended Scope

| Ref | Method & Exact Path | Auth / Role Rule | Request Shape | Success Response | Critical Error Codes to Handle | Status |
|---|---|---|---|---|---|---|
| **E1** | `POST /api/v1/hr-ops/directives/{id}/cancel-request/` | Current primary HR `owner` | `{"reason": string}` (required, trimmed, non-blank) | `201 {"id", "directive_id"}` | `400`: `invalid_body`, `reason_required`, `invalid_field`<br>`403`: `not_owner`<br>`404`: `not_found`<br>`409`: `not_cancellable`, `cancellation_pending` | Live |
| **E2** | `POST /api/v1/hr-ops/directives/{id}/cancel/` | `CEO` | `{"reason": string}` (required, trimmed, non-blank) | `200 {"id", "source": "DIRECT_CEO"}` | `400`: `invalid_body`, `reason_required`, `invalid_field`<br>`403`: `ceo_only`<br>`404`: `not_found`<br>`409`: `not_cancellable` | Live |
| **E3** | `POST /api/v1/hr-ops/cancellations/{id}/decide/` | `CEO` | `{"action": "APPROVE"}` OR `{"action": "REJECT", "reason": string}` | APPROVE: `200 {"id", "directive_id", "source": "APPROVED_REQUEST"}`<br>REJECT: `200 {"id", "directive_id", "status": "REJECTED"}` | `400`: `invalid_action`, `reason_required`, `invalid_field`<br>`403`: `ceo_only`<br>`404`: `not_found`<br>`409`: `already_decided`, `cancellation_not_pending`, `not_cancellable` | Live (`FE-1`, `FE-5`) |
| **E4** | `POST /api/v1/hr-ops/cancellations/{id}/withdraw/` | Original `requested_by` only (identity-based; works even after reassignment or role change) | `{"reason": string}` (required, trimmed, non-blank) | `200 {"id", "directive_id", "status": "WITHDRAWN"}` | `400`: `reason_required`, `invalid_field`<br>`403`: `not_owner`, `hr_only`<br>`404`: `not_found`<br>`409`: `already_decided`, `cancellation_not_pending` | Live (`FE-1`, `FE-4`) |
| **E5** | `POST /api/v1/hr-ops/directives/{id}/archive/` | `CEO` | none | `200` directive object (`status: "ARCHIVED"`) | `403`: `ceo_only`<br>`404`: `not_found`<br>`409`: `not_terminal` | Live for `COMPLETED` & `CANCELLED` (`FE-9`) |
| **E6** | `POST /api/v1/hr-ops/completions/{id}/decide/` | `CEO` | `{"outcome": "APPROVED" \| "REOPENED", "reason": string}` (`reason` required on `REOPENED`) | `200` directive object | `400`: `invalid_body`, `unknown_outcome`, `reason_required`, `invalid_field`<br>`403`: `ceo_only`<br>`404`: `not_found`<br>`409`: `already_decided`, `not_changeable` | Live (`FE-1`, `FE-6`) |
| **E7** | `POST /api/v1/hr-ops/directives/{id}/completion-request/` | Current primary HR `owner` | multipart FormData: `summary` (required), `files` (0..5 files) | `201 {"id", "directive_id"}` | `400`: `summary_required`, `invalid_field`, `evidence_limit`, `evidence_required`, `attachment_*`<br>`403`: `not_owner`<br>`404`: `not_found`<br>`409`: `not_completable`, `completion_pending` | Live (`FE-8`) |
| **E8** | `POST /api/v1/hr-ops/directives/{id}/clarify/` | Current primary HR `owner` | `{"note": string}` (required) | `200 {"id", "directive_id"}` | `400`: `invalid_body`, `note_required`, `invalid_field`<br>`403`: `not_owner`<br>`404`: `not_found`<br>`409`: `not_assigned` | Live |
| **E9** | `POST /api/v1/hr-ops/clarifications/{id}/respond/` | `CEO` | `{"response": string}` (required) | `200 {"id", "response"}` | `400`: `invalid_body`, `response_required`, `invalid_field`<br>`403`: `ceo_only`<br>`404`: `not_found`<br>`409`: `not_changeable`, `already_answered` | Live (`FE-1`, `FE-10`) |
| **E10** | `POST /api/v1/hr-ops/directives/{id}/accept/` | Current primary HR `owner` | none | `200` directive object | `403`: `not_owner`<br>`404`: `not_found`<br>`409`: `clarification_pending`, `not_acceptable` | Live (`FE-10`, `FE-12`) |
| **E11** | `GET /api/v1/hr-ops/directives/` | `CEO` (all), `HR` (own `owner`), others `403 forbidden` | none | `200` array with `latest_completion_request`, `open_clarification`, `latest_cancellation_request` | `403`: `forbidden` | Live |
| **E12** | `GET /api/v1/hr-ops/directives/{id}/` | `CEO` (any), current owner (own), other HR (`404`) | none | `200` summary + `guidance`, `evidence_required`, `assigned_by_id`, `created_at`, `latest_progress`, `progress_history` | `403`: `forbidden`<br>`404`: `not_found` | Live (Approved for Phase 4 UI) |
| **E15** | `GET /api/v1/hr-ops/cancellations/mine/` | Any authenticated user (filtered by `requested_by`, `PENDING` only) | none | `200` array of `{ id, directive_id, directive_title, status, reason, requested_at, can_withdraw }` | `401`/`403` unauthenticated | Live (`FE-1`, `FE-4`) |
| **Users** | `GET /api/v1/users/?role=HR&page=n&page_size=100` & `GET /api/v1/users/{id}/` | Authenticated CEO/HR oversight lookups (inactive users included) | Query `role`, `page`, `page_size` (<= 100) | Paginated `{ results, next, count }` or single user object | Standard auth/not-found | Live (Phase 0 `page_size` param + Phase 1 fallback) |
| **Settings** | `GET/POST /api/v1/company-settings/` & `GET/POST /api/v1/company-timezone/schedule/` | Settings read: any authenticated; Schedule read: `CEO` & `HR`; Writes: `CEO` only | Versioned settings (`effective_from`, targets/SLAs) & timezone change (`effective_date`, `timezone`) | Current effective row / `{ previous, new, changed_by_id }` / schedule rows | `400`: `invalid_settings`, `no_changes`, `effective_from_not_future`, `use_timezone_schedule`, `invalid_timezone_change`, `invalid_timezone`, `no_change`<br>`403`: `ceo_only`, `forbidden`<br>`409`: `effective_from_taken`, `effective_date_not_after_latest`, `segments_on_or_after_effective_date`<br>`503`: `company_settings_not_configured` | Live (Approved for Phase 6) |
| **TL Req** | `PATCH /api/v1/project-requests/{id}/`, `/attachments/`, `/events/` | Requesting TL edits/manages attachments while pending/undecided; CEO/TL/HR read attachments per §13.5; CEO/TL read events | Partial JSON (`PATCH`) / multipart `file` (`POST` attachment) | Updated request / attachment list / attachment / blob / event timeline | `400`: `missing_field`, `end_before_start`, `file_required`, `attachment_*`<br>`403`: `not_requester`, `attachment_forbidden`, `forbidden`<br>`404`: `not_found`<br>`409`: `not_editable`, `duplicate_request`, `attachments_locked` | Live (Approved for Phase 7) |

---

## 2. Updated Serializer Objects on `E11` / `E12` (With Rishav's Latest Additions)

1. `latest_completion_request`: `{ id, requested_at, decision } | null`
   - `decision` ∈ `{ null, "APPROVED", "REOPENED", "SUPERSEDED" }`.
2. `open_clarification` *(updated)*: `{ id, note, raised_at, response, responded_at, response_present } | null`
   - `note`: HR's original clarification question string.
   - `raised_at`: timestamp when clarification was raised.
   - `response`: CEO's saved response string, or `null`.
   - `responded_at`: timestamp when CEO responded, or `null`.
   - `response_present`: boolean (`false` until CEO responds, `true` once answered).
3. `latest_cancellation_request`: `{ id, status, decision, reason, can_withdraw, decision_reason?, withdrawal_reason? } | null`
   - `status` ∈ `{ "PENDING", "APPROVED", "REJECTED", "WITHDRAWN", "SUPERSEDED" }`.
   - `can_withdraw`: backend-computed boolean (always read directly, never inferred from user ID).
   - `decision_reason` emitted only when `status === "REJECTED"`; `withdrawal_reason` emitted only when `status === "WITHDRAWN"`.

> [!IMPORTANT]
> **Action Response Shapes:** `accept`, `archive`, and `completions/{id}/decide/` return the directive summary object, whereas `cancel-request`, `cancel`, `cancellations/{id}/decide/`, `cancellations/{id}/withdraw/`, `clarify`, and `clarifications/{id}/respond/` return compact action payloads. Frontend MUST refresh directives (`loadAll()` / `loadAllData()`) on action success and on `403` / `404` / `409`.

---

## 3. Confirmed Backend Behaviour & Remaining Constraints

### 3.1 `TA-1` CEO Approvals Queue — **CONFIRMED IMPLEMENTED**
* **Rishav Confirmation:** `TA-1` CEO approval routing for eligible CEO-reporting TLs is implemented on the backend; CEO queue (`GET /api/v1/timesheet/approvals/queue/`) is active; HR remains non-approver; ineligible submission/correction decisions return `403 not_approver`.
* **Frontend Requirement:** Keep the **Approvals Queue** tab visible for `isCEO` in `Timesheet.jsx`, display an appropriate empty state when `queue === []`, and handle `403 not_approver` clearly when acting on ineligible items.

### 3.2 Blocker Permissions — **CONFIRMED BEHAVIOUR**
* **CEO:** Lists all open/resolved blockers (`GET /api/v1/hr-ops/blockers/`) and can resolve any blocker (`POST /api/v1/hr-ops/blockers/{id}/resolve/` with mandatory trimmed `note`).
* **HR:** Cannot list blockers through the existing API (`GET /hr-ops/blockers/` remains CEO-only — do **not** call it from `WorkUpdate.jsx`). HR can resolve blockers reported by themselves only via the resolve endpoint where a blocker ID is known. Non-object bodies return controlled `400` (`invalid_body` / `invalid_payload`).

### 3.3 Documented Deferred / Environment Items (Contract §16 & §14.1)
1. **No single HR Work Update endpoint (`G-3`):** `GET /work-updates/{id}/` is not mounted; keep filtering from `GET /hr-ops/work-updates/`.
2. **Task list filter (`G-7`):** `GET /api/v1/projects/{id}/tasks/` accepts one status value at a time; client filtering remains valid (`Timesheet.jsx#L279-L295`).
3. **Deferred CEO views (`G-14`, `G-15`):** "Recently approved/rejected project requests" and "Overdue missing HR report count" remain deferred.
4. **Scheduled reminder command (`E-1`, `G-4`):** `python manage.py run_workflow_reminders` is backend deployment/cron only (no frontend work required).

---

## 4. Locked-Decision Conflict & Compliance Audit

| Decision / Rule ID | Locked Rule | Current Baseline (`c19f760`) | Target Phase & Action |
|---|---|---|---|
| **TS-D-49, G-10** | HR & CEO read-only on Timesheet; cannot submit days | Compliant (`Timesheet.jsx#L90-L92`) | Preserve |
| **TA-1 (30 Nov 2026) + TS-D-52/93** | CEO approves eligible CEO-reporting TLs; HR remains read-only; `403 not_approver` for ineligible decisions | CEO Approvals tab visible in `Timesheet.jsx` | Verify in Phase 5 (keep CEO tab visible, empty state & `403 not_approver`) |
| **TS-D-61** | Mandatory resolution `note`; CEO lists & resolves all; HR cannot list blockers via API | `CEOHRWorkUpdatesCard.jsx#L238` prompts `(optional)` and permits blank `""` | Require non-blank `note` in CEO modal/prompt (Phase 5); never call `GET /hr-ops/blockers/` as HR |
| **TS-D-68** | CEO sets mandatory `due_date` when assigning a directive | `CEOHRWorkUpdatesCard.jsx#L188` treats `due_date` as optional | Enforce required `due_date` in Phase 5 |
| **TS-D-71, R1–R14** | Cancellation request lifecycle, supersession, identity-based withdrawal, mandatory reasons | Missing UI (`FE-1..FE-5`, `FE-9`, `FE-12`) | Implement across Phases 0, 1, 3 |
| **TS-D-67, TS-D-70, B-10** | Clarification `note` + CEO `response` (`respond`) → HR `accept`; Completion `APPROVED`/`REOPENED` + reason | Missing CEO respond, question/answer display, post-answer `Accept`, completion decide (`FE-6`, `FE-8`, `FE-10`) | Implement across Phases 0, 1, 2, 4 |
| **TS-D-66, TS-D-69 (`E12`)** | Directive detail read (`guidance`, `evidence_required`, `latest_progress`, `progress_history`) | `getDirectiveById` exists; no UI integration | Integrate in Phase 4 (`E12`) |
| **B-3, B-9 (§11)** | Company settings & future-dated timezone schedule | Endpoints exist; no UI forms | Implement in Phase 6 (`Settings.jsx`) |
| **TS-D-77, TS-D-85, B-8 (§13)** | TL project-request `PATCH` edit, 5-file attachments, read-only audit events | Modal only creates/resubmits; no `PATCH`, attachments, or events UI | Implement in Phase 7 (`Projects.jsx` / `TLProjectRequestModal.jsx`) |
| **TS-D-57, B-6** | Amend `reason` + omit `blockers`; Missing-manager mandatory `note` + active `TL` filter | `WorkUpdate.jsx` omits `reason`; `TimesheetGovernancePanel.jsx` allows blank `note` & `CEO` | Fix in Phase 5 |
