# ERP Form & Workflow Pattern Reference

## 1. Validation Strategy
- Validate schema cleanly (e.g., `react-hook-form` + `zod` or equivalent) on blur/submit; never interrupt typing on the first keystroke.
- On submit failure, automatically focus and scroll to the first invalid field (and expand its parent tab/collapsible section if hidden).
- Display field-level errors directly beneath the field (4px gap) and a concise top banner only for form-level / cross-field business rule errors (e.g., "Total allocation must equal 100%").
- Map server validation errors (`400` / `422` ProblemDetails) directly back to matching field paths when possible, and display `traceId` for unexpected `500` errors.

## 2. Multi-Step Wizard Ergonomics
Use wizards only for genuinely sequential workflows (e.g., Onboarding, Closing Period, Bulk Import):
- Horizontal compact stepper showing Completed / Current / Upcoming / Error states.
- Allow jumping back to previously completed steps without losing state.
- Validate current step before advancing; show a final **Review & Confirm** summary before committing irreversible mutations.

## 3. Modal vs SideDrawer Footer Layout
- Right-align primary CTA (`Save`, `Create`, `Approve`), place `Cancel` immediately to its left, and place destructive/secondary actions (`Delete`, `Save as Draft`) on the far left if needed.
- Disable submit button + render inline spinner while mutation is pending to guarantee idempotency and prevent double-submission.
- All footer buttons use `size="md"` (`36px`).

## 4. Document Lifecycle State Guards
- When a document reaches a terminal or locked state (`Approved`, `Posted`, `Cancelled`, `Closed`):
  - Switch inputs cleanly to read-only presentation (no jarring disabled gray soup where text becomes unreadable).
  - Clearly surface allowed next transitions only (e.g., `Print`, `Export PDF`, `Create Amendment`, `Void with Reason`).
