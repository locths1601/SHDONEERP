# Migration ledger

Migration numbers are handed out by the coordinator so parallel lanes never collide. A ticket uses only the
numbers listed for it. File name: `database/migrations/YYYYMMDD_NNNN_PascalCaseName.sql`.

| Number | Ticket | Purpose | Handed out | State |
|---|---|---|---|---|
| 0098–0103 | TA-0 / TA-1 | schema, permissions, read procedures, roster | — | applied to `ShdOneErpDb` by 2026-12-05, in `22e117b` |
| 0104 | T03 | `dbo.GuidList` table type | 2026-12-05 | merged `687c4de` (2026-12-05); NOT yet applied to `ShdOneErpDb` |

Next free number on 2026-12-05: **0105**.
