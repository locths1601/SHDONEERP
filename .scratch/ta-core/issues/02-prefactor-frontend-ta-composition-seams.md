# T02: Prefactor: frontend TA composition seams

**What to build:** For the next agent: after this ticket a TA frontend slice adds its routes, menu entries and types inside its own lane's files. Users see no change. The approvals inbox has a single TA tab slot (hidden while empty) and the personal menu group has a "my attendance" entry point waiting as an empty slot.

**Blocked by:** None (can start immediately)

**Lane:** all frontend   **Package:** pre

**Status:** done — `2e6a53d`, merged `713db67` (2026-12-05); parity and 4 viewports verified in a browser 2026-12-05

**Read first:** notes 01 §8 (approvals page), §11 (feature/menu registry), §12 (TA conventions); notes 03 §0 · wiki: `docs/wiki/agent-playbook.md` (Preview servers and UI verification) · rules `.claude/rules/20-frontend-component-rules.mdc`, `25-ui-ux-experience.mdc` · notes = exploration notes folder (location in the README, Sources)

- [ ] App routes and the sidebar consume one TA route list and one TA navigation list; existing TA routes and their permission gates behave as before.
- [ ] Types can be imported per lane and through the old single entry point; no import outside the TA feature breaks.
- [ ] Type check clean; the existing frontend test suites for TA, layout and navigation pass; a test written first covers the hidden-while-empty TA tab slot.
- [ ] The approvals inbox renders exactly as before for a user with no TA items.
- [ ] Existing TA screens and the approvals inbox show no visual change at the four rule-25 viewports and in dark mode; if no agent browser session is available yet (E02 not merged) the report says the browser check was not done.
