# Go-live backlog — Tuyển sinh & Học viên (rà soát 30/11/2026)

Nguồn: 3 audit chỉ-đọc (nghiệp vụ/menu, backend theo rule 00–60, UI/UX theo rule 20/25 + `.agents/skills/erp-*`).
Trạng thái: `TODO` · `IN_PROGRESS (agent)` · `DONE (evidence)` · `NEEDS_PO` · `NOT_VERIFIED`.

## A. Quyết định cần PO (RULE_CONFLICT / NEEDS_PO)

| # | Vấn đề | Phương án đề xuất |
|---|---|---|
| PO-1 | 2 danh sách + 2 luồng tạo học viên: `/students` (STUDENT-DIR, `POST /students`) và `/student-dossier` (Party360 workspace, `POST /parties/students`) | Giữ `/students` làm danh sách duy nhất; `/student-dossier` redirect về `/students`; giữ `/student-dossier/:id` làm "Hồ sơ 360 đầy đủ", mở từ QuickView |
| PO-2 | 2 hệ checklist: `Adm_*` hard-code 9 mục (`StudentApplication.cs:128-140`) vs checklist theo template (`/students/{id}/checklist`) | Application khởi tạo checklist từ template đã publish; ẩn checklist `Adm_` cũ |
| PO-3 | Visa nằm trên profile STUDENT-DIR (`StudentProfileEntities.cs:59-88`), lệch Domain Map (AdmissionVisa sở hữu VisaCase) | Lập kế hoạch chuyển sang `Adm_StudentApplications`/VisaCase theo US-KR-11 + worklist `/admissions/visa` |
| PO-4 | CRM Lead chưa có route, không có action CONVERT Lead → Học viên (`CrmContracts.cs:52`) | Phối hợp phiên đang làm CRM: thêm route `/crm/leads`, action CONVERT link Party |
| PO-5 | Định dạng lỗi: `docs/06` `{success,error{code,message,details},traceId}` vs rule 50 `{code,message,errors,traceId}` | Chốt 1 chuẩn, cập nhật tài liệu còn lại |
| PO-6 | `StudentDirectoryWriteService` ghi thẳng `Parties/Persons/PartyIdentifications` và `Doc_Documents` (vi phạm R1) | Refactor qua `IPartyWriteService` / `IDocumentStorageService` sau go-live |

**Đã chốt 06/12/2026** (chi tiết: `00_README_AND_PO_DECISIONS.md` mục 6, PO-020…PO-022):
- PO-1 → PO-020: `DONE (working tree)` — `/student-dossier` chuyển về `/students`, menu gỡ mục trùng.
- PO-2 → PO-021: `DONE (working tree)` — một checklist theo mẫu / học viên; checklist `Adm_` cũ chỉ xem; hồ sơ du học mới không tạo 9 mục.
- PO-3 → PO-022: phần lõi `DONE (working tree)` — migration 0179 `Adm_VisaCases` / `Adm_VisaAttempts`, API `api/v1/admissions/applications/{id}/visa`, mục "Hồ sơ visa" trong cửa sổ hồ sơ du học; SLA, giao việc bổ sung, minh chứng tệp, worklist `/admissions/visa`: `NEEDS_PO`.
- Dọn sau (code chết để lại có chủ ý): `StudentList.tsx`, `StudentCreateDrawer.tsx`, các hàm ghi checklist `Adm_` trong `ChecklistWriteService` + test + hook FE (`useVerifyChecklistItem`…), `StudentApplication.InitializeStandardChecklist`.

## B. Backlog ưu tiên

### P0 — chặn go-live
| ID | Hạng mục | Owner | Trạng thái |
|---|---|---|---|
| BE-SEC-1 | Scope fail-closed cho `sp_Admission_Application_GetDetailById`, `sp_Admission_Checklist_GetByApplicationId`, `sp_Admission_Checklist_GetById`, `sp_Admission_Application_GetByStudentPartyId` (IDOR liên pháp nhân) | agent BE-1 | DONE (build 0 lỗi; test 1083/1085, 2 fail ngoài phạm vi) |
| BE-SEC-2 | `sp_Party_Student_GetDetailById`: kiểm scope + mask PII khi không có `party.pii.view` cùng scope | agent BE-1 | DONE (build 0 lỗi; test 1083/1085, 2 fail ngoài phạm vi) |
| BE-FLOW-1 | Ma trận chuyển trạng thái Application (chặn Draft→Accepted), trả 409/400 | agent BE-2 | DONE (build 0 lỗi; test 1083/1085, 2 fail ngoài phạm vi) |
| FE-1 | `ApplicationDetailModal` tự dựng modal → `Modal` common; gate quyền `admission.*` bằng `<Can>` ở tab hồ sơ du học | agent FE-1 | DONE (tsc 0, vitest 52/52, UI đã review trên app thật) |
| MENU-1 | Chuẩn hoá menu nhóm "Tuyển sinh & Học viên" (gom Hoá đơn, Mẫu checklist) | master | DONE (UI đã review) |

### P1
| ID | Hạng mục | Owner | Trạng thái |
|---|---|---|---|
| BE-SEC-3 | PII `@HasPiiAccess` gắn theo scope từng dòng (`fn_Student_Directory_ScopedStudents`) | agent BE-1 | DONE (build 0 lỗi; test 1083/1085, 2 fail ngoài phạm vi) |
| BE-UP-1 | Upload/Download checklist Admission: chuyển vào `ChecklistWriteService`, kiểm quyền → item thuộc application → `StudentFileSignature` → lưu; download luôn 403; gỡ DbContext khỏi controller | agent BE-2 | DONE (build 0 lỗi; test 1083/1085, 2 fail ngoài phạm vi) |
| BE-CC-1 | Reset/Delete thiếu rowversion; map `DbUpdateConcurrencyException` → 409 | agent BE-2 | DONE (build 0 lỗi; test 1083/1085, 2 fail ngoài phạm vi) |
| BE-FIN-1 | `StudentFinanceController` POST status/attachment dùng `student.invoice.view` → `manage`/`confirm_payment`; thêm validator Finance | agent BE-3 | DONE (build 0 lỗi; test 1083/1085, 2 fail ngoài phạm vi) |
| BE-MISC-1 | Avatar `Cache-Control: public` → `private`; `RequestSizeLimit` 100MB → theo `_uploadOptions` | agent BE-2 | DONE (build 0 lỗi; test 1083/1085, 2 fail ngoài phạm vi) |
| FE-2 | Hoá đơn: `InvoiceTable` thô → `DataGrid`; toolbar 1 hàng; `StatusBadge`; mở học viên bằng `/students/:partyId` | agent FE-2 | DONE (tsc 0, vitest 52/52, UI đã review trên app thật) |
| FE-3 | `/students` shell + toolbar: control `sm` (h-8), bỏ `flex-wrap`, card view gộp "thanh phụ" vào toolbar (quy tắc 2 hàng); QuickView application → link | agent FE-3 | DONE (tsc 0, vitest 52/52, UI đã review trên app thật) |
| FE-4 | Checklist: bỏ `inputCls/labelCls` → common `Input/FIELD_LABEL`, `SearchInput`, bỏ ép `density` | agent FE-4 | DONE (tsc 0, vitest 52/52, UI đã review trên app thật) |
| FE-5 | Form hồ sơ học viên: bỏ 46 `as any`, `FORM_GRID/FIELD_LABEL/Textarea`, bỏ `p-6` | agent FE-5 | DONE (tsc 0, vitest 52/52, UI đã review trên app thật) |

### P2 (sau go-live / đợt 2)
- FE-6 KPI/Tổng quan → `StatCard`/`Button`, bỏ chiều cao px cứng.
- FE-7 QuickEntryGrid/GridEditor: import `common/datagrid`, `vh`→`dvh`, bỏ `any`.
- FE-8 Modal danh bạ (Avatar viewer, Bulk, Import, Export, SaveView) → `Modal` + `FIELD_LABEL`.
- FE-9 Xoá code chết `StudentDirectoryDataGrid.tsx`.
- FE-10 Gộp `/student-dossier` list (sau PO-1).
- BE-P2: `CheckQualityAsync` dùng `@PartyIdsCsv`; N+1 `CUSTOM_COLLECTION`; tách `StudentDirectoryWriteService` (2910 dòng); bỏ `?? Guid.Empty`; `party.profile.delete`; `sp_Party_GetPaged` hỗ trợ scope BU/Branch; 3 warning nullable.
- DB: quy ước cấm trùng số migration (đã trùng `0044`); đối chiếu `__DbMigrationHistory` với file CRM đã đổi `0072`→`0079`.
- SEC: JWT secret/bootstrap secret nằm trong `appsettings.json` & `docs/09` → chuyển user-secrets/biến môi trường.

## C. Quy ước thực thi
- Không commit/branch/worktree (rule 60 R4). Master giữ menu/router, DI, DbContext, đánh số migration.
- Mỗi agent chỉ sửa đúng file được giao; FE agent: code → chụp màn hình thật → cải tiến → `tsc` → fix → chụp lại.
- Bug: tái hiện → RCA → sửa tối thiểu → test hồi quy (rule 30).

## D. Kết quả đợt 1 (30/11/2026)
- Migration mới: `20261130_0083_AdmissionScopeAndStudentPiiHardening.sql` (đổi từ 0080 vì trùng HRM). Đã chạy 2 lần trên DB dev localhost (idempotent); **chưa ghi `__DbMigrationHistory`** → runner sẽ áp lại.
- Đổi API: `DELETE /admissions/applications/{id}?rowVersion=` bắt buộc; status sai bước → 409 `ADMISSION_INVALID_STATUS_TRANSITION`; upload checklist chỉ nhận pdf/doc/docx/jpg/png, download luôn 403 khi không có/không quyền; finance POST status/attachment cần `manage` HOẶC `confirm_payment`.
- Quality gate: `dotnet build` 0 lỗi; `dotnet test` 1083 PASS / 2 FAIL (`SchemaDriftGuardTests` thiếu cột `Crm_Leads.*` — phiên CRM chưa áp migration; `GeographyApiWiringTests` vỡ do `--artifacts-path`); `tsc --noEmit` 0 lỗi; vitest student* 50/50.
- NOT_VERIFIED: E2E upload/409/chuyển trạng thái qua UI (review chỉ đọc, không ghi dữ liệu).
- Theo dõi tiếp: `MoneyInput` chỉ nhận số nguyên (thu nhập ngoại tệ mất phần lẻ); `sp_Admission_Application_GetPagedList` chưa scope BU/Branch + IsActive; `useUpdateApplicationStatus` ghi đè message 409 của server; `Modal` common chưa có focus-trap; Upload checklist chưa bọc transaction (Document mồ côi nếu link lỗi); PO xác nhận cho phép ảnh jpg/png trong checklist.

## E. Review UI trên app thật (30/11/2026, admin, 4 viewport)
Đạt: `/students` (Tổng quan/Bảng/Mobile), QuickView (Checklist, Tài chính, Party 360), form hồ sơ, Hồ sơ 360 + modal Application, `/student-invoices`, `/student-checklist-templates` + drawer soạn checklist. 1280×540 ≥ 8 dòng lưới, không cuộn ngang trang ở cả 4 viewport.
Lỗi phát hiện & đã sửa ngay:
1. Toggle Bảng/Thẻ lặp 2 lần (header + toolbar) → bỏ ở toolbar desktop (`StudentDirectoryPage.tsx`).
2. 900px: chip "Quá hạn" bị tràn đè lên nút kế bên (container nhúng `min-w-0` + overflow visible) → `shrink-0` (`StudentSavedViewsBar.tsx`).
3. 1280px: breadcrumb/chip phạm vi bị cắt còn vài ký tự → chip phạm vi chỉ hiện từ 2xl.
4. Tab Tài chính trong drawer: Trạng thái/Thành tiền phải cuộn ngang mới thấy → sắp lại cột theo ưu tiên nghiệp vụ, ẩn Kỳ/Ngày nhận mặc định trong tab (`InvoiceComponents.tsx`).
5. QuickView "Hồ sơ tuyển sinh liên kết (0)" là ngõ cụt → thêm link "Mở hồ sơ 360°".
6. Drawer checklist: bảng hạng mục bị bóp cột (min-w 1040 < tổng cột) → nới cột, min-w 1360, textarea 2 dòng.
7. Tên trang lệch menu → "Hoá đơn & học phí trường", "Mẫu checklist hồ sơ học viên", breadcrumb "Tuyển sinh & Học viên".
8. Hồi quy MoneyInput (mất phần lẻ ngoại tệ) → VND/KRW dùng MoneyInput, ngoại tệ khác dùng Input số thập phân.
9. **BUG** cảnh báo React "Cannot update BrowserRouter while rendering" mỗi lần đổi bộ lọc — RCA: `syncUrl` gọi trong updater `setFilters`. Sửa: updater thuần + ref bộ lọc mới nhất; test hồi quy `__tests__/StudentDirectoryPageUrlSync.test.ts`.
Quan sát nghiệp vụ (chờ PO): học viên đã ở mốc "Đào tạo trước bay" nhưng có 0 hồ sơ Application liên kết → bằng chứng PO-1/PO-2; Application trạng thái kết thúc (Accepted) vẫn cho tải file/từ chối hạng mục checklist — cần PO chốt có khoá hay không.

## F. Đợt 2 (01/12/2026) — P2 + scope danh sách
| ID | Hạng mục | Kết quả |
|---|---|---|
| BE-4 | Migration `20261130_0084_AdmissionListScopeAndPartyPagedScope.sql`: `sp_Admission_Application_GetPagedList` lọc từng dòng theo LE/BU/Branch + IsActive (khớp detail 0083); `sp_Party_GetPaged` hỗ trợ scope BU/Branch; `CheckQualityAsync` không còn bỏ sót ID ngoài 1000 (`@PartyIdsCsv`) | DONE — 6 test mới (FAIL→PASS) |
| BE-5 | Upload checklist bọc transaction + bù trừ xoá file khi link lỗi (`IDocumentStorageService.DiscardStoredBinaryAsync` mới); sửa 3 warning nullable | DONE — 6 test mới |
| FE-6 | KPI / Tổng quan: bỏ chiều cao px cứng, flex-wrap; StatCard trong button thật; trạng thái trống; bàn phím ←/→ | DONE code |
| FE-7 | Nhập nhanh / Sửa trên lưới: import `common/datagrid/index`, dvh + `short:`, 0 `any`, trạng thái lỗi 403/Thử lại | DONE code |
| FE-8 | 6 modal danh bạ → `Modal` chung, `BaseDataGrid`, `StatusBadge`, `ConfirmDialog`, `FIELD_LABEL` | DONE code |
| FE-9 | Xoá code chết `StudentDirectoryDataGrid.tsx` (file chưa track git → đã chuyển ra scratchpad làm bản sao lưu) | DONE |
| FE-10 | Ẩn CTA hồ sơ du học theo quyền (Header 360, Tổng quan, Readiness); 409 hiện đúng thông điệp server; `/student-dossier` giữ bộ lọc trên URL; sửa nút Tải lại invalidate sai key | DONE code |
| FE-11 | `Modal` chung: focus trap, trả focus, Esc chỉ đóng modal trên cùng; `Button` icon-only không lệch tâm | DONE — 12 test mới |

Quality gate: `dotnet build` 0 lỗi; `dotnet test` 1096/1097 (fail duy nhất `GeographyApiWiringTests` do `--artifacts-path`); `tsc` 0 lỗi; `vitest` toàn bộ 386/386. Hiệu năng SP danh sách trên DB dev: học viên 13–49 ms, hồ sơ du học 1–18 ms (admin & non-admin).
Sự cố trong đợt: import `@/components/common/datagrid` bị Windows resolve nhầm sang `DataGrid.tsx` → app trắng trang tạm thời; đã đổi sang `.../datagrid/index`. **Quy ước: luôn import `@/components/common/datagrid/index`.**
NOT_VERIFIED: review UI trên app thật cho đợt 2 (trình duyệt bị đăng xuất); 0083/0084 chưa ghi `__DbMigrationHistory`; hiệu năng trên dữ liệu lớn.
Việc tiếp theo đề xuất: N+1 `sp_System_Form_CustomCollection_GetRowsByTarget` (+ SP này nhận `@CurrentUserId` nhưng không kiểm scope); `StatCard` tự render `<button>` khi có `onClick`; tách `StudentDirectoryWriteService` (2910 dòng) sau go-live.

### F.1 Review UI đợt 2 trên app thật (01/12/2026)
Đạt: Tổng quan/KPI, Nhập nhanh, Sửa trên lưới, modal Trùng lặp (focus trap + Esc + trả focus về nút mở), Đổi trạng thái hàng loạt (nút chân 36px), Kiểm tra chất lượng (chạy qua đường `@PartyIdsCsv` mới, 2/2), `/student-dossier` giữ bộ lọc trên URL (`?q=`), control toolbar 32px, không cuộn ngang ở 1280×540 & mobile.
Sửa thêm: (1) Ô KPI bị cắt nhãn → thêm `title` (tooltip) cho `KpiTileButton`; (2) Lưới "Sửa trên lưới": cột tình trạng sửa đặt tên "Trạng thái" gây nhầm với trạng thái học viên + badge tự tô màu → đổi tên "Tình trạng sửa", dùng `StatusBadge`.
Ghi nhận (không phải lỗi): khi focus nút Đóng có tooltip, Esc thứ nhất đóng tooltip, Esc thứ hai mới đóng modal (hành vi lớp chuẩn của Radix).
