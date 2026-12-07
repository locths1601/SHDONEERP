# Sửa ca trực tiếp trên Bảng phân ca — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ở chế độ "Phân ca" của Bảng phân ca, người có `ta.schedule.edit` bấm "Sửa trên lưới" để sửa ca ngay trên bảng (gõ / dán Excel / kéo điền / Ctrl+Z / Hoàn tác tất cả / Kiểm tra / Lưu).

**Architecture:** Dùng lại `OverrideGridEntry` (lưới nhập T39/T40) và bộ kiểm tra `TaDailyOverrideImportService`. Thêm "kênh sửa" song song với "kênh nhập": 3 endpoint `daily-overrides/grid/*` dưới `ta.schedule.edit`, service kiểm `ta.schedule.edit` theo pháp nhân thay vì `ta.schedule.import`, SP danh mục mẫu ngày theo quyền sửa. Frontend: `OverrideGridEntry` nhận `channel: 'import' | 'edit'`; `RosterTab` vẽ nó tại chỗ khi đang sửa.

**Tech Stack:** .NET 10 / ASP.NET Core, SQL Server SP qua `ISpExecutor`, React 18 + TanStack Query, Vitest, xUnit + Moq.

**Spec:** `docs/superpowers/specs/2026-12-07-ta-roster-inline-edit-design.md`

## Global Constraints

- Quyền: kênh sửa = `ta.schedule.edit` (policy `Permission:ta.schedule.edit` + kiểm fail-closed ở service theo pháp nhân của từng nhân viên). Kênh nhập `import/*` giữ `ta.schedule.import`. Không kênh nào chấp nhận quyền của kênh kia (Rule 40).
- Migration mới: `database/migrations/20261207_0190_TaScheduleGridPatternList.sql` (0187–0189 đã có người dùng ở checkout chính — không lấy). Idempotent `CREATE OR ALTER`, không NOLOCK, không dynamic SQL, khối PRINT đầu/cuối như 0107.
- GET nghiệp vụ qua SP (`ISpExecutor`), không LINQ (Rule 00/15).
- UI tiếng Việt; nút chân `md`, toolbar `sm` (Rule 20 §4); `ConfirmDialog` cho bỏ thay đổi; không `window.confirm`; quy tắc 2 hàng; chiều cao lưới đo, không `calc(100dvh-…)` (Rule 25).
- Phạm vi lưới sửa = đúng bộ lọc + khoảng ngày của Bảng phân ca (`gridEntryScopeFromParams`), tối đa `MAX_BULK_EMPLOYEES` (200) nhân viên — như lưới nhập hôm nay (ruling: rộng hơn "trang đang xem" của spec, cùng hành vi đã kiểm thử; spec §Màn hình cập nhật theo).
- Ctrl+Z / Ctrl+Y và "Hoàn tác tất cả" chỉ cho ô chưa lưu. Không hoàn tác sau khi lưu.

## Review Focus

1. Người chỉ có `ta.schedule.import` gọi `grid/*` → 403; chỉ có `.edit` gọi `import/rows/*` → 403 (Task 1 tests).
2. Có `.edit` ở pháp nhân A nhưng không ở B: nhân viên của B trong lưới bị báo "không tìm thấy/không có quyền", không ghi (Task 1 test).
3. Đang sửa còn ô chưa lưu mà đổi tuần / bộ lọc / chế độ / tab trang / Thoát → hỏi trước; xác nhận thì bỏ, huỷ thì giữ nguyên ô đã sửa (Task 3 tests).
4. Lưu xong bảng phân ca + dòng tổng tải lại và thoát chế độ sửa; lưu lỗi 409 → banner, vẫn ở chế độ sửa, giữ ô (Task 3 test cho lưu xong; 409 đã có test ở `OverrideGridEntry`).
5. Ngăn "Nhập từ Excel" (kênh nhập) vẫn gọi `import/*` sau khi `OverrideGridEntry` có `channel` (Task 2 test).

---

### Task 1: Backend — kênh sửa `daily-overrides/grid/*`

**Files:**
- Create: `database/migrations/20261207_0190_TaScheduleGridPatternList.sql` — `sp_Ta_Schedule_GridPattern_GetList(@CurrentUserId)`: y hệt `sp_Ta_Schedule_ImportPattern_GetList` (0107) nhưng `fn_Hrm_AllowedLegalEntities(@CurrentUserId, N'ta.schedule.edit')`.
- Modify: `backend/ShdOneErp.Application/Modules/Ta/Interfaces/ITaScheduleServices.cs` (read service) — thêm `GetGridPatternsAsync`.
- Modify: `backend/ShdOneErp.Infrastructure/Persistence/StoredProcedures/ReadServices/TaScheduleReadService.Sp.cs` — cài `GetGridPatternsAsync` gọi SP mới.
- Modify: `backend/ShdOneErp.Application/Modules/Ta/Interfaces/ITaScheduleImportServices.cs`, `.../Services/TaDailyOverrideImportService.cs`
- Modify: `backend/ShdOneErp.Api/Controllers/TaScheduleController.cs`
- Test: `backend/ShdOneErp.Tests/Application/TaDailyOverrideImportTests.cs`, `backend/ShdOneErp.Tests/Api/TaScheduleImportApiWiringTests.cs`, SQL integration test của SP trong `backend/ShdOneErp.Tests/Integration/TaDailyOverrideImportSqlIntegrationTests.cs` (theo mẫu test SP 0107 nếu có).

**Interfaces — Produces:**
- `Task<IReadOnlyList<TaDailyOverrideImportPatternDto>> ITaScheduleReadService.GetGridPatternsAsync(CancellationToken ct = default)`
- `ITaDailyOverrideImportService`:
  - `Task<Result<IReadOnlyList<TaDailyOverrideImportPatternDto>>> GridPatternsAsync(CancellationToken ct = default)`
  - `Task<Result<TaDailyOverrideImportPreviewDto>> PreviewGridAsync(TaDailyOverrideImportRowsRequest request, CancellationToken ct = default)`
  - `Task<Result<TaDailyOverrideImportCommitResultDto>> CommitGridAsync(TaDailyOverrideImportRowsRequest request, CancellationToken ct = default)`
- `TaDailyOverrideImportService.EditPermission = "ta.schedule.edit"`.
- HTTP (policy `EditPolicy`, cùng `RequestSizeLimit(ImportRequestBytes)` cho POST):
  - `GET  api/v1/ta/schedule/daily-overrides/grid/patterns`
  - `POST api/v1/ta/schedule/daily-overrides/grid/preview`
  - `POST api/v1/ta/schedule/daily-overrides/grid/commit`

Cách làm: luồng phân tích/ghi (`AnalyzeAsync`, `CommitAnalysisAsync`, `DenyAsync`, lọc pháp nhân ở dòng ~223) nhận quyền yêu cầu làm tham số (`string permission`); đường nhập truyền `ImportPermission`, đường lưới sửa truyền `EditPermission`. Lời nhắn FORBIDDEN theo quyền được truyền. Không đổi hành vi đường nhập.

- [ ] **Step 1: Viết test hỏng (service)** trong `TaDailyOverrideImportTests`:
  - `PreviewGrid_requires_edit_permission_not_import`: quyền `ta.schedule.import` có, `ta.schedule.edit` không → `PreviewGridAsync` trả `Succeeded == false`, `Code == "FORBIDDEN"`.
  - `PreviewRows_still_requires_import_not_edit`: chỉ có `.edit` → `PreviewRowsAsync` FORBIDDEN.
  - `CommitGrid_with_edit_writes_like_rows_commit`: có `.edit` ở pháp nhân của NV001 → ghi đổi ca như `CommitRowsAsync` hôm nay (assert số dòng ghi + mẫu ngày).
  - `PreviewGrid_employee_of_legal_entity_without_edit_is_not_found`: NV ở pháp nhân không có `.edit` → dòng lỗi (cùng mã lỗi "không tìm thấy nhân viên" như đường nhập).
- [ ] **Step 2: Test wiring** trong `TaScheduleImportApiWiringTests`: thêm 3 route `grid/*` vào bộ kiểm "có `[Authorize(Policy = "Permission:ta.schedule.edit")]`", và khẳng định không route `grid/*` nào mang `ImportPolicy`.
- [ ] **Step 3: Chạy** `dotnet test backend/ShdOneErp.Tests --filter "FullyQualifiedName~TaDailyOverrideImport|FullyQualifiedName~TaScheduleImportApiWiring"` → các test mới FAIL (không biên dịch / FORBIDDEN sai).
- [ ] **Step 4: Cài migration + read service + service + controller** theo Interfaces.
- [ ] **Step 5: Áp migration vào lane DB** `powershell -NoProfile -ExecutionPolicy Bypass -File database/scripts/lane-db.ps1 -Name ShdOneErp_Lane_GridEdit`; thêm SQL integration test: người có `.edit` (không `.import`) nhận mẫu của pháp nhân mình + mẫu dùng chung; người không có `.edit` nhận rỗng.
- [ ] **Step 6: Chạy lại** bộ lọc của Step 3 + `--filter FullyQualifiedName~ControllerActionPolicyGuard` → PASS. Chạy `dotnet build backend` 0 lỗi.
- [ ] **Step 7: Commit** `feat(ta-schedule): grid edit channel daily-overrides/grid/* under ta.schedule.edit`

### Task 2: Frontend — `OverrideGridEntry` có kênh sửa

**Files:**
- Modify: `frontend/src/features/ta/schedule/services/taScheduleService.ts` — thêm `listOverrideGridPatterns()`, `previewOverrideGrid(payload)`, `commitOverrideGrid(payload)` (URL `${BASE_URL}/daily-overrides/grid/{patterns|preview|commit}`, cùng kiểu request/response với `*ImportRows`).
- Modify: `frontend/src/features/ta/schedule/hooks/useTaSchedule.ts` — `useTaOverrideGridPatterns(enabled)` (query key `[...TA_SCHEDULE_QUERY_KEY, 'grid-patterns']`); hook preview/commit đang dùng bởi `OverrideGridEntry` nhận `channel`.
- Modify: `frontend/src/features/ta/schedule/components/OverrideGridEntry.tsx`
- Test: `frontend/src/features/ta/schedule/__tests__/OverrideGridEntry.test.tsx`

**Interfaces — Produces:**
- `export type GridEntryChannel = 'import' | 'edit'` (trong `utils/gridEntry.ts`).
- `OverrideGridEntry` props thêm `channel?: GridEntryChannel` (mặc định `'import'`). `'edit'` → dùng `useTaOverrideGridPatterns` + `previewOverrideGrid` / `commitOverrideGrid`; `'import'` → như hôm nay.
- `OverrideGridEntry` props thêm `onSaved: (savedCount: number) => void` nếu hiện chưa trả số ô (giữ tương thích ngăn kéo).

- [ ] **Step 1: Test hỏng:** `edit_channel_previews_and_commits_through_grid_endpoints` — render với `channel="edit"`, sửa một ô, Kiểm tra, Lưu → `previewOverrideGrid` và `commitOverrideGrid` được gọi, `previewOverrideImportRows` / `commitOverrideImportRows` / `listOverrideImportPatterns` KHÔNG được gọi. Và `default_channel_keeps_import_endpoints` (ngăn kéo hôm nay) — ngược lại.
- [ ] **Step 2:** `cd frontend && npx vitest run src/features/ta/schedule/__tests__/OverrideGridEntry.test.tsx` → FAIL.
- [ ] **Step 3: Cài** service + hook + prop `channel`.
- [ ] **Step 4:** chạy lại test file + `OverrideImportDrawer.test.tsx` + `OverrideGridEntryWorkspace.test.tsx` → PASS; `npx tsc --noEmit -p .` sạch.
- [ ] **Step 5: Commit** `feat(ta-schedule): OverrideGridEntry edit channel`

### Task 3: Frontend — chế độ "Sửa trên lưới" ở Bảng phân ca

**Files:**
- Modify: `frontend/src/features/ta/schedule/pages/TaSchedulePage.tsx` — nút header + trạng thái `editing` + chặn đổi tab trang khi còn ô chưa lưu.
- Modify: `frontend/src/features/ta/schedule/components/RosterTab.tsx` — khi `editing`, vẽ khung sửa thay cho lưới.
- Create: `frontend/src/features/ta/schedule/components/RosterInlineEdit.tsx` — khung sửa: `OverrideGridEntry channel="edit"` + thanh chân dính (một hàng) làm `footerSlot`.
- Test: create `frontend/src/features/ta/schedule/__tests__/RosterInlineEdit.test.tsx`

**Interfaces:**
- Consumes: `OverrideGridEntry` (`channel`, `scope`, `footerSlot`, `onDirtyChange`, `onCancel`, `onSaved`) từ Task 2; `gridEntryScopeFromParams(searchParams, today)` (đã có).
- `RosterTab` props thêm `editing: boolean`, `onEditingChange: (editing: boolean) => void`, `onEditDirtyChange: (dirty: boolean) => void`.
- Nút: nhãn **"Sửa trên lưới"**, icon `PencilLine`, `variant="outline"`, `title`/`aria-label` "Sửa ca trực tiếp trên lưới"; chỉ hiện khi `activeTab === 'roster'`, `mode === 'shifts'`, có `ta.schedule.edit` (`<Can>`), và chưa `editing`. Nhãn ẩn dưới `xl` như "Nhập từ Excel".
- Thanh chân: `N ô đã sửa` (bên trái, từ `OverrideGridEntry`) · nút `Thoát` (outline, md) · các nút Kiểm tra / Lưu của `OverrideGridEntry`. "Hoàn tác tất cả" và Ctrl+Z / Ctrl+Y là của `OverrideGridEntry` / `BaseDataGrid` (đã có).
- Xác nhận bỏ thay đổi: `ConfirmDialog` tiêu đề "Bỏ các ô đã sửa?", nội dung "Còn {N} ô đã sửa nhưng chưa lưu. Tiếp tục sẽ bỏ các thay đổi này.", nút "Bỏ thay đổi" (danger) / "Tiếp tục sửa". Kích hoạt khi còn ô chưa lưu và: Thoát; đổi tab trang; đổi `mode`, `view`, `from`, `le`, `ou`, `q`, `page` của URL. Rời trang / tải lại: `beforeunload` khi còn ô chưa lưu.
- Đang sửa: toolbar của Bảng phân ca bị khoá (chỉ giữ ô chọn chế độ và kỳ, đi qua xác nhận) — bộ chọn khoảng ngày / thêm nhân viên của `OverrideGridEntry` là thứ dùng để mở rộng trong lúc sửa.
- Lưu xong: `invalidateQueries` bảng phân ca + đơn + dòng tổng (như `invalidateRosterOverlay`), toast "Đã lưu {N} ô đổi ca", thoát chế độ sửa.

- [ ] **Step 1: Test hỏng** trong `RosterInlineEdit.test.tsx` (mock service như `RosterLeaveAssign.test.tsx`):
  - `edit_button_only_in_shifts_mode_with_edit_permission` — `/ta/schedule?mode=shifts` + `ta.schedule.edit` → có nút; `mode=leave` → không; chỉ `ta.schedule.import` → không.
  - `clicking_edit_shows_inline_grid_without_drawer` — bấm nút → không có `role=dialog`; có lưới sửa (testid của `OverrideGridEntry`); `listOverrideGridPatterns` được gọi.
  - `exit_with_unsaved_cells_asks_and_keeps_cells_on_cancel` — sửa 1 ô, bấm Thoát → ConfirmDialog; "Tiếp tục sửa" → vẫn ở chế độ sửa, ô vẫn đã sửa; Thoát lại → "Bỏ thay đổi" → về lưới xem.
  - `changing_period_while_dirty_asks_first` — sửa 1 ô, bấm tuần sau → ConfirmDialog; huỷ → URL `from` không đổi.
  - `save_commits_via_grid_endpoint_then_refreshes_and_exits` — sửa ô, Kiểm tra (preview sạch), Lưu → `commitOverrideGrid` gọi, `getRoster` gọi lại, toast "Đã lưu 1 ô đổi ca", thoát chế độ sửa.
- [ ] **Step 2:** `npx vitest run src/features/ta/schedule/__tests__/RosterInlineEdit.test.tsx` → FAIL.
- [ ] **Step 3: Cài** `RosterInlineEdit` + nối `RosterTab` / `TaSchedulePage`.
- [ ] **Step 4:** chạy `npx vitest run src/features/ta` → PASS; `npx tsc --noEmit -p .` sạch.
- [ ] **Step 5:** cập nhật spec §Màn hình: phạm vi = bộ lọc + khoảng ngày, tối đa 200 nhân viên.
- [ ] **Step 6: Commit** `feat(ta-schedule): inline grid edit on the roster shifts mode`

### Task 4: Kiểm tra toàn nhánh

- [ ] `powershell -NoProfile -ExecutionPolicy Bypass -File check.ps1 -Database ShdOneErp_Lane_GridEdit` → `RESULT: PASS`.
- [ ] Review toàn nhánh (một reviewer độc lập) theo Rule 20/25/40/50 + Review Focus.
- [ ] QA trình duyệt: 1440×800, 1280×540 (≥ 5 dòng lưới sửa), 900×600, 375×812, nền tối; chỉ mở / sửa / Hoàn tác / Thoát — không bấm Lưu trên DB dev.
