# Migration ledger

Migration numbers are handed out by the coordinator so parallel lanes never collide. A ticket uses only the
numbers listed for it. File name: `database/migrations/YYYYMMDD_NNNN_PascalCaseName.sql`.

| Number | Ticket | Purpose | Handed out | State |
|---|---|---|---|---|
| 0098–0103 | TA-0 / TA-1 | schema, permissions, read procedures, roster | — | applied to `ShdOneErpDb` by 2026-12-05, in `22e117b` |
| 0104 | T03 | `dbo.GuidList` table type | 2026-12-05 | merged `687c4de`; applied to `ShdOneErpDb` 2026-12-05 |
| 0105 | T04 | attendance profiles (`sp_Ta_Log_Profile_GetPaged`) | 2026-12-05 | merged `1f7e704`; applied to `ShdOneErpDb` 2026-12-05 |
| 0106 | — | returned unused by T04; retired (gaps are harmless, and re-issuing a low number risks colliding with the migration lock) | 2026-12-05 | retired |
| 0107 | T10 | daily shift-change import (`TaScheduleImportPatternList`) | 2026-12-05 | merged `bb3a8ce`; applied to `ShdOneErpDb` 2026-12-05 |
| 0108–0109 | T11 | engine walking skeleton (orchestrator + phase procedures, timecard reads) | 2026-12-05 | merged `d648b7c`; applied to `ShdOneErpDb` 2026-12-05 |
| 0110–0111 | — | returned unused by T11; retired | 2026-12-05 | retired |
| 0112–0113 | T19 | approval kernel + leave request | 2026-12-05 | merged `61bea01`; applied to `ShdOneErpDb` 2026-12-05 |
| 0114–0115 | — | returned unused by T19; retired | 2026-12-05 | retired |
| 0116 | — | returned unused by T37 (merged without a migration); retired | 2026-12-05 | retired |
| 0117–0118 | T05 | log list, manual add, void (incl. `Manual` log source; 2026-12-05 one-time grant of `hrm.employee.view` to groups holding `ta.log.view`/`ta.log.create`) | 2026-12-05 | merged; applied to `ShdOneErpDb` 2026-12-05 |
| 0129–0130 | T06 | log import; 0129 voids active duplicate logs (keeps the earliest) then adds a unique index on one active log per employee per minute | 2026-12-05 | merged; applied to `ShdOneErpDb` 2026-12-05 |
| 0119 | T12 | engine: log windows, late/early, missing log | 2026-12-05 | merged; applied to `ShdOneErpDb` 2026-12-05 (0120 returned unused, retired) |
| 0127 | T13 | engine: card-count modes, rounding, exemption | 2026-12-05 | merged; applied to `ShdOneErpDb` 2026-12-05 (0128 returned unused, retired) |
| 0131 | T14 | engine: night minutes (`sp_Ta_Timecard_Calc_Night`) | 2026-12-05 | merged; applied to `ShdOneErpDb` 2026-12-05 (0132 returned unused, retired) |
| 0133 | T15 | engine: holiday and công lễ (`Ta_TimecardDays.HolidayCardCount`) | 2026-12-05 | merged; applied to `ShdOneErpDb` 2026-12-05 |
| 0134 | T15 follow-up | timecard grid reads show `HolidayCardCount` (DayEffective, Day_GetList, Day_GetDetail) | 2026-12-05 | merged; applied to `ShdOneErpDb` 2026-12-05 |
| 0135–0136 | T17 | background recalculation and run tracking; 0136 creates service user `svc-ta-calc` (no password, timecard view + manage) | 2026-12-05 | merged; applied to `ShdOneErpDb` 2026-12-05 |
| 0137 | T30 | periods: list, create, transitions, reopen | 2026-12-05 | merged; applied to `ShdOneErpDb` 2026-12-05 (0138 returned unused, retired) |
| 0121 | T16 | timecard grid reads (`fn_Ta_Timecard_DayEffective`) | 2026-12-05 | merged `ff175d0`; applied to `ShdOneErpDb` 2026-12-05 (0122 returned unused, retired) |
| 0123 | T21 | leave balance MVP | 2026-12-05 | merged; applied to `ShdOneErpDb` 2026-12-05 (0124 returned unused, retired) |
| 0125–0126 | T22 | mission request | 2026-12-05 | merged; applied to `ShdOneErpDb` 2026-12-05 |

Unused numbers of a range are returned here when the ticket merges.

2026-12-05 (E03, `f80cf77`): `database/migrations.lock` records applied migrations; after applying new ones to
`ShdOneErpDb`, run `database/scripts/lock-migrations.ps1` and commit the lock. A migration numbered at or below an
already locked number fails the check, so lock only when every lower handed-out number has merged, and never
re-issue a returned number.

| 0139 | T07 | web check-in and "Công của tôi" | 2026-12-05 | merged; applied to `ShdOneErpDb` 2026-12-05 (0140 returned unused, retired) |

| 0141–0142 | T24 | OT request | 2026-12-05 | merged; applied to `ShdOneErpDb` 2026-12-05 |

| 0143 | T20 | engine: leave phase + HolidayCard (Q-HOL-2 default) | 2026-12-05 | merged; applied to `ShdOneErpDb` 2026-12-05 (0144 returned unused, retired) |
| 0145 | T18 | recalculate when logs change (`TaCalcLogChanges`) | 2026-12-05 | merged; applied to `ShdOneErpDb` 2026-12-05 (0146 returned unused, retired) |

| 0147–0148 | T35 | unit approval of the period | 2026-12-05 | merged; applied to `ShdOneErpDb` 2026-12-05 |

| 0149 | T08 | devices and device push API | 2026-12-05 | merged; applied to `ShdOneErpDb` 2026-12-05 (0150 returned unused, retired) |

| 0151 | T32 | manual overrides | 2026-12-05 | merged; applied to `ShdOneErpDb` 2026-12-05 (0152 returned unused, retired) |

| 0153–0154 | T28 | attendance explanation → logs | 2026-12-05 | merged; applied to `ShdOneErpDb` 2026-12-05 |

| 0155 | T23 | engine: mission phase | 2026-12-05 | merged; applied to `ShdOneErpDb` 2026-12-05 (0156 returned unused, retired) |

| 0157 | T25 | engine: OT phase | 2026-12-05 | merged; applied to `ShdOneErpDb` 2026-12-05 (0158 returned unused, retired) |

| 0159 | T34 | employee confirmation and auto-confirm | 2026-12-05 | merged; applied to `ShdOneErpDb` 2026-12-05 (0160 returned unused, retired) |

| 0161–0162 | T26 | comp-off ledger | 2026-12-05 | merged; applied to `ShdOneErpDb` 2026-12-05 |

| 0163 | T09 | log export | 2026-12-05 | merged; applied to `ShdOneErpDb` 2026-12-05 (0164 returned unused, retired) |

| 0165–0166 | T33 | nightly calculation job | 2026-12-05 | both returned unused, retired |

| 0167–0168 | T27 | late/early request + engine threshold | 2026-12-05 | merged; applied to `ShdOneErpDb` 2026-12-05 |

| 0169–0170 | T29 | conditional extra approval levels | 2026-12-05 | merged; applied to `ShdOneErpDb` 2026-12-05 |

| 0171 | T36 | Excel export and payroll feed | 2026-12-05 | merged; applied to `ShdOneErpDb` 2026-12-05 (0172 returned unused, retired) |

| 0173–0174 | T31 | period lock enforcement | 2026-12-05 | both returned unused, retired |

| 0175 | T38 | TA hardening after review | 2026-12-05 | merged; applied to `ShdOneErpDb` 2026-12-05 (0176 returned unused, retired) |

| 0177 | S1 | engine source tables (shift simulation, plan 2026-12-06) | 2026-12-06 | merged into `feature/ta-core` (`aa8d2a4`); applied to `ShdOneErpDb` 2026-12-06 (by the PO-3 run of `run-migrations.ps1`) |

| 0178 | S2 | `sp_Ta_Timecard_Simulate` | 2026-12-06 | merged into `feature/ta-core` (`517b348`); applied to `ShdOneErpDb` 2026-12-06 (by the PO-3 run of `run-migrations.ps1`) |

| 0179 | PO-3 (student dossier) | Visa Case: `Adm_VisaCases`, `Adm_VisaAttempts`, `sp_Admission_VisaCase_GetByApplicationId`, quyền `admission.visa.*` | 2026-12-06 | working tree, not committed; applied to `ShdOneErpDb` 2026-12-06. Later on 2026-12-06: committed on `feature/ta-core` (`639a776`); locked with 0177–0180 |

| 0180 | T40 | `sp_Ta_Schedule_Roster_GetList` takes an employee-id list (grid entry add employees) | 2026-12-06 | merged into `feature/ta-core` (`83e362b`); applied to `ShdOneErpDb` 2026-12-06; locked 2026-12-06 |

| 0181 | RO1 | roster required minutes + leave minutes on current shift (`fn_Ta_RosterDayMinutes`, `fn_Ta_RosterLeaveDayMinutes`, roster SP re-issue) | 2026-12-06 | merged into `feature/ta-core` (`9b7d0c4`); applied to `ShdOneErpDb` 2026-12-06 after COPY_ONLY backup `…\MSSQL\Backup\ShdOneErpDb_before_RO_20261206.bak` |

| 0182 | RO2 | `sp_Ta_Schedule_RosterRequests_GetList` | 2026-12-06 | merged into `feature/ta-core` (`ec483af`); applied to `ShdOneErpDb` 2026-12-06 after COPY_ONLY backup `…\MSSQL\Backup\ShdOneErpDb_before_RO_20261206.bak` |

| 0183 | RO3 | `sp_Ta_Schedule_RosterSummary_Get` | 2026-12-06 | merged into `feature/ta-core` (`7ade947`); applied to `ShdOneErpDb` 2026-12-06 after COPY_ONLY backup `…\MSSQL\Backup\ShdOneErpDb_before_RO_20261206.bak` |

| 0196 | EO-01 (Văn phòng số) | EOffice foundation: module `EOFFICE`, quyền `eoffice.*`, feature `eoffice.settings`, `EOffice_LegalEntitySettings`, `sp_EOffice_Setting_LegalEntity_GetList` | 2026-12-06 | branch `eoffice/EO-01`; applied only to `ShdOneErp_Lane_EO01`; renumbered 2026-12-10 from 0184–0186, which `main` took for Task report / Home overview |

| 0197 | EO-M1 (Văn phòng số) | tệp đính kèm dùng chung: `EOffice_UploadSessions`, `EOffice_Attachments`, `sp_EOffice_UploadSession_GetById`, `sp_EOffice_Attachment_GetById`, `sp_EOffice_Attachment_GetByOwner` | 2026-12-06 | branch `eoffice/EO-M1`; applied only to `ShdOneErp_Lane_EO01`; renumbered 2026-12-10 from 0184–0186, which `main` took for Task report / Home overview |

| 0198 | EO-19..25 (Bảng tin) | Bảng tin: cột cài đặt `Newsfeed*` trên `EOffice_LegalEntitySettings`, bảng `EOffice_Newsfeed*` (danh mục, bài, đối tượng, phiên bản, cảm xúc, bình luận, lượt xem, xác nhận đã đọc, báo cáo), hàm `fn_EOffice_Newsfeed_InAudience` / `fn_EOffice_Newsfeed_Access`, SP `sp_EOffice_Newsfeed_*`, feature `eoffice.newsfeed` / `eoffice.newsfeed.review`, sự kiện `NTF-EO-NF-01..09` | 2026-12-06 | branch `eoffice/newsfeed`; applied only to `ShdOneErp_Lane_EO01`; renumbered 2026-12-10 from 0184–0186, which `main` took for Task report / Home overview |

| 0199 | EO-09..11 (Lịch công tác) | danh mục loại sự kiện, phòng họp/khu tiếp khách, sự kiện lịch, người tham gia, khách, SP `sp_EOffice_Calendar_*`, đổi tên hiển thị quyền `eoffice.meeting.*`, quyền `eoffice.meeting.publish/delegate` | 2026-12-10 | branch `eoffice/calendar`; applied only to `ShdOneErp_Lane_EO01` |

Next free number on 2026-12-10: **0200** (0196–0199 reserved by E-Office).
