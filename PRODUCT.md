# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Staff and managers of the companies inside SHD Corp: admissions and study-abroad counsellors, dossier and visa officers, HR staff, and the managers above them. They open the app every working day on a laptop or desktop (often a 1366×768 laptop or a zoomed 1080p screen) and spend long sessions in lists, dossiers and approval queues. The interface is Vietnamese.

## Product Purpose
SHD OneERP is the single multi-company ERP for SHD Corp: one place for CRM and admissions, student dossiers and visas, HR, approvals and the shared reference data behind them. Success is that each person sees the work waiting for them, reaches the right screen in a click, and can trust the numbers they read.

## Positioning
One identity per person across the whole group (Party 360): a student or employee is one record even when they hold contracts with several SHD companies, and every view is scoped to the legal entity, business unit or branch the user is allowed to see.

## Operating Context
Daily work runs from the home overview (today's tasks, alerts, KPIs, trends) into feature screens organised by module (workspace, CRM & students, HR, system/admin). Navigation is a two-column sidebar: a 56px module rail and a 204px function list, collapsible with Ctrl+B, a drawer below 1024px. A command palette (Ctrl+K) reaches any route.

## Capabilities and Constraints
- Stack: React 18, TypeScript strict, Vite, Tailwind, TanStack Query; rules in `.claude/rules/` are binding (20 and 25 for UI).
- Every data view handles loading, empty, error, 403 and 409 states; no static mock data presented as real.
- Must hold at 1280×540, 1440×800, 900×600 and 375×812, with the `short:` variant for low viewports.
- Light and dark mode; a Theme Studio lets each user pick a preset, radius and density.
- Menu items and home blocks are shown only where the user holds the permission.

## Brand Commitments
- SHD logo red `#D92528` as the accent and coral `#E86245` as the primary button colour.
- Glassmorphism is the default look for the shell (menu, header) and the home page, chosen by the owner on 2026-12-05; the previous white "SHD Đỏ Chuẩn" look stays available as a preset.

## Evidence on Hand
All home figures come from live APIs (student stats, dossier funnel, HR events, workflows, today's tasks). No testimonials, customer logos or benchmarks exist; none may be invented.

## Product Principles
1. The work waiting for me comes first; decoration never pushes it below the fold.
2. Everything is scoped and permissioned; the UI never implies data the user cannot see.
3. Dense but calm: long daily sessions on small laptop screens.
4. One identity across the group, one consistent shell across every module.

## Accessibility & Inclusion
Text contrast at WCAG AA on every surface, including translucent ones; keyboard reachable navigation with visible focus; motion respects `prefers-reduced-motion`.
