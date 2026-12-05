---
name: erp-forms-workflows
description: >-
  Guides enterprise ERP form layouts, master-detail line-item documents, multi-step wizards,
  approval workflows, safe destructive confirmations, dirty-state protection, and optimistic
  concurrency (409 Conflict). Use whenever building or updating ERP create/edit forms,
  drawers, modals, document vouchers, approval screens, or complex validation flows.
---

# ERP Forms, Master-Detail Documents & Approval Workflows

## Source of Truth & `.claude/rules` Mapping
Before creating or updating any form, drawer, modal, or approval workflow in this repository, read and enforce these authoritative rules (`.claude/rules/*.mdc` always take precedence if updated):
- **`.claude/rules/00-stack-reality.mdc`** (§3): `react-hook-form` + `zod`, TanStack Query via `services/*Service.ts` (never raw `fetch`/`axios` in component lifecycle), Zustand for client-only UI state.
- **`.claude/rules/20-frontend-component-rules.mdc`** (§1 `SideDrawer` 70%/100% + `<DrawerScaleToggle />` when using `customHeader` — NEVER pass custom `width` or override `w-*`/`max-w-*`, `Modal`, `ConfirmDialog`, `StatusBadge`, `Can`; §3 Data Fetching & State; §4 `controlSize.ts` — `md` controls & footer buttons, `rounded-md`, `FIELD_LABEL`/`FIELD_HELP`/`FIELD_ERROR`, `FORM_GRID` `gap-x-4 gap-y-3`, `FORM_SECTION` `p-4 space-y-3`, `EmployeeNameTag` with work contact only).
- **`.claude/rules/25-ui-ux-experience.mdc`** (§1 6 mandatory states including `403 Forbidden` and `409 Conflict`; §2 ban `window.alert`/`window.confirm`, use `ConfirmDialog` & Sonner toasts).
- **`.claude/rules/40-permission-codes.mdc`**: Direct GBAC `{module}.{resource}.{action}` (`.create`, `.edit`, `.delete`, `.approve`, `.manage`, `.import`, `.export`); FE `<Can>` is UX-only while BE enforces mandatory fail-closed authorization.
- **`.claude/rules/50-do-and-dont.mdc`**: DO #3 (BE auth + scope), DO #4 (`rowversion` optimistic concurrency / `409 Conflict`), DO #5 (handle `{ code, message, errors, traceId }`), DON'T #6 (no fake DONE with static mocks).
- **Concrete workspace files to reuse**: `frontend/src/components/common/{SideDrawer,Modal,ConfirmDialog,Input,CustomSelect,DatePicker,TimePicker,MoneyInput,ChoiceButtons,OrgUnitTreeSelect,ReferenceSelect,AttachmentManager,SaveStatusIndicator,Can}.tsx`, `frontend/src/lib/controlSize.ts`.

ERP forms capture high-stakes business records (orders, invoices, HR dossiers, budgets, inventory vouchers). Design for **fast keyboard data entry, zero accidental data loss, crystal-clear validation, and explicit auditability**.

## 1. Compact Enterprise Form Ergonomics
- **Grid density**: use 2–3 column responsive grids (`grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-3`). Avoid loose `gap-5`/`gap-6` or single-column stretches on desktop.
- **Logical sections**: group fields into bordered or card sections with `p-4` padding and `space-y-3` between sections (never `p-6` / `space-y-6`). Make secondary/advanced sections collapsible with summary indicators.
- **Unified controls & labels**:
  - Default form controls and footer actions (Save / Cancel / Submit) MUST use `md` (`36px`) size and `rounded-md`.
  - Use one shared label style (`4px` above field) and one shared helper/error style (`4px` below field).
  - Clearly mark required fields (`*` in destructive color) and disable submit or show inline feedback cleanly.
- **Sticky footer & dirty-state protection**:
  - Keep primary/secondary actions in a sticky bottom bar inside SideDrawers, Modals, and long pages.
  - Display a subtle save/dirty status indicator (`Unsaved changes` / `Saving...` / `Saved`).
  - Prompt with a `ConfirmDialog` before closing a dirty drawer/modal or navigating away.

## 2. Specialized ERP Input Patterns
- **Money & numeric inputs**: display thousand separators and currency suffix/prefix while storing raw numeric values; align numbers right with `tabular-nums`; prevent scroll-wheel accidental value changes on focused number inputs.
- **Date & time pickers**: support both calendar selection and direct keyboard typing (`dd/MM/yyyy`); clearly show range constraints.
- **Reference & hierarchy selectors**: use async searchable comboboxes for master data (customers, SKUs, accounts) and tree selects for hierarchical entities (org units, cost centers, categories). Never dump > 50 items into a non-searchable dropdown.
- **Attachments**: show file type icon, size, upload progress, preview trigger, and confirmed delete.

## 3. Master-Detail Document Pattern (Header + Line Items)
For transactional ERP documents (PO, SO, Invoice, Journal Entry, Payroll Batch):
1. **Header card**: compact 3–4 column metadata (Document No., StatusBadge, Date, Counterparty, Currency, Notes).
2. **Line-Items editable grid**: inline `sm` (`32px`) controls, keyboard row entry (`Tab` across cells, `Enter`/button to add row), auto-calculated line totals (`tabular-nums`), per-row validation error tooltips.
3. **Sticky Summary / Totals strip**: Subtotal, Discount, Tax, Grand Total clearly right-aligned with `tabular-nums`, paired with Save Draft / Submit for Approval actions.

## 4. Safe Interactions, Permissions & Concurrency
- **Zero browser dialogs**: NEVER use `window.alert()` or `window.confirm()`. Always use a shared `ConfirmDialog` describing exact consequences (e.g., record code, downstream impact) with a red destructive button for delete/void/cancel.
- **Permission-gated UI**: hide or disable unauthorized actions using the project's permission guard (`Can` / RBAC helper). When disabling a visible action due to state or permission, attach a concise tooltip explaining why.
- **Optimistic concurrency (`409 Conflict`)**: on version/etag mismatch during save, preserve the user's unsaved context, clearly explain that another user modified the record, and provide a one-click **Reload latest data** action.
- **Approval workflows**:
  - Render a clear status stepper/timeline (Draft → Submitted → Reviewing → Approved / Rejected).
  - Require a non-empty **rejection/return reason** inside a dialog before executing Reject/Return.
  - Surface compact audit metadata (Created by/at, Updated by/at, Approved by/at).

For concrete code-level form structures and validation patterns, see [references/form-and-workflow-patterns.md](./references/form-and-workflow-patterns.md).
