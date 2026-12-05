# Migration ledger

Migration numbers are handed out by the coordinator so parallel lanes never collide. A ticket uses only the
numbers listed for it. File name: `database/migrations/YYYYMMDD_NNNN_PascalCaseName.sql`.

| Number | Ticket | Purpose | Handed out | State |
|---|---|---|---|---|
| 0098–0103 | TA-0 / TA-1 | schema, permissions, read procedures, roster | — | applied to `ShdOneErpDb` by 2026-12-05, in `22e117b` |
| 0104 | T03 | `dbo.GuidList` table type | 2026-12-05 | merged `687c4de`; applied to `ShdOneErpDb` 2026-12-05 |
| 0105–0106 | T04 | attendance profiles (read procedures, any schema addition) | 2026-12-05 | handed out |
| 0107 | T10 | daily shift-change import (`TaScheduleImportPatternList`) | 2026-12-05 | merged `bb3a8ce`; not yet applied to `ShdOneErpDb` |
| 0108–0111 | T11 | engine walking skeleton (orchestrator + phase procedures, timecard reads) | 2026-12-05 | handed out |
| 0112–0115 | T19 | approval kernel + leave request | 2026-12-05 | handed out |
| 0116 | T37 | schedule hardening (overlap guard) | 2026-12-05 | handed out |

Unused numbers of a range are returned here when the ticket merges.

Next free number on 2026-12-05: **0117**.
