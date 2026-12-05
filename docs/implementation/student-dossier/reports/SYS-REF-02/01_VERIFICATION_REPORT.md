# SHD OneERP — SYS-REF-02 BÁO CÁO XÁC MINH (VERIFICATION REPORT)

**Story ID:** `SYS-REF-02`
**Story Title:** Quản lý giá trị danh mục dùng chung (System Reference Data Items)
**Epic:** `SYS-REF` — Cấu hình hệ thống & Dữ liệu nguồn
**Ngày xác minh:** 04/11/2026
**Báo cáo gốc được xác minh:** `docs/implementation/student-dossier/reports/SYS-REF-02/IMPLEMENTATION_STATUS.md` (02/11/2026, trạng thái tự khai `DONE / READY_FOR_PO`)
**Người xác minh:** Sub-agent kiểm chứng độc lập (verification-only — không sửa source code)
**Môi trường:** Windows 10 (10.0.26300) · .NET 10 (SDK 10.0.2) · SQL Server local `ShdOneErpDb` · Node/Vite (React 18 + TS strict)

> **Lưu ý về phạm vi:** Bước này là **XÁC MINH** (verification), không phải triển khai. Không có file backend/frontend nào bị sửa, không có migration nào được tạo, không có ghi nào lên database (chỉ truy vấn read-only), không commit/push/branch/stash/reset/clean.

---

## 1. TỔNG QUAN & BASELINE

| Hạng mục | Nội dung |
|---|---|
| **Baseline trước khi triển khai** | **EXISTING** — bảng `System_MasterDataItems` đã tồn tại từ migration `20261026_0010_EnterpriseFoundationPlatform.sql` (đã có `PK`, `UQ_System_MasterDataItems_Code` trên `(CatalogId, Code)`, `CK_System_MasterDataItems_NoSelfParent`). SYS-REF-02 **mở rộng** nó: thêm `UpdatedAtUtc`, `RowVersion`, 2 index phụ, và 3 stored procedure read-side. Tương tự, `System_MasterDataCatalogs` đến từ SYS-REF-01 (migration 0016). |
| **Phạm vi xác minh** | Migration `20261102_0017_EnhanceMasterDataItemsSchemaAndSp.sql`; 3 SP `sp_System_MasterData_Item_*`; controller `MasterDataItemsController` (7 action); `MasterDataItemWriteService`; FE feature `frontend/src/features/system-reference-data/`; permission `system.reference_data.*`. |
| **Nguồn chuẩn (source of truth)** | `01_SYSTEM_REFERENCE_DATA_USER_STORIES.md:42-63` (AC01-AC05, 5 Business Rules) · `00_README_AND_PO_DECISIONS.md:70-75` (PO-001..PO-005) · `.cursor/rules/00,10,15,20,25,30,40,50,60` |
| **Kết luận kỹ thuật** | Triển khai **đã hiện diện và nhất quán với báo cáo gốc** trên các tiêu chí cốt lõi. Phát hiện **1 lỗi thật** (`totalCount` → `totalItems`) đã được sửa trong working tree, **3 sai lệch về thuộc tính/độ chính xác** của báo cáo gốc, và **3 khoảng trống chức năng** so với AC/BR gốc (scope theo pháp nhân, `EffectiveFrom/To`, `Description` cho value). |

---

## 2. MA TRẬN AC — TIÊU CHÍ NGHIỆM THU (theo `01_SYSTEM_REFERENCE_DATA_USER_STORIES.md`)

Báo cáo gốc (`IMPLEMENTATION_STATUS.md` §6) dùng bộ đánh số **AC01–AC12 tự định nghĩa**, *không trùng* với AC01–AC05 trong file user story. Bảng dưới đây đánh giá theo **AC gốc của PO** (nguồn chuẩn), kèm ánh xạ tới AC của báo cáo gốc.

| AC (PO gốc) | Nội dung | Verdict | Bằng chứng (file:line / SQL) | Ghi chú |
|---|---|:---:|---|---|
| **AC01** | Given catalog hợp lệ, When thêm value mới, Then lưu và hiển thị qua UI | **PASS** | `backend/ShdOneErp.Application/Modules/SystemReferenceData/Services/MasterDataItemWriteService.cs:62-129` (CreateAsync) · `frontend/src/features/system-reference-data/components/ItemDrawerForm.tsx:88-124` (submit form) · `frontend/src/features/system-reference-data/components/CatalogItemsView.tsx:381-393` (DataGrid) · Test `ItemWriteServiceTests.CreateAsync_ValidRequest_CreatesItemSuccessfully` PASS | Luồng tạo mới đầy đủ write-side (EF) → read-side (SP). *Hiển thị qua UI ở mức code, chưa chạy runtime vì port 3110 do agent khác giữ.* |
| **AC02** | Given value đã active, When mở dropdown nghiệp vụ, Then hiển thị qua API mà không cần seed/redeploy | **PASS (static)** | SP `sp_System_MasterData_Item_GetByCatalogCode` tồn tại trong DB (`sys.objects`: `sp_System_MasterData_Item_GetByCatalogCode`, create 2026-11-02 01:09:04) · `MasterDataItemsController.cs:100` route `GET /api/v1/system/reference-data/lookup/{catalogCode}` với `[Authorize(Policy = "Permission:system.reference_data.view")]` · `MasterDataItemReadService.Sp.cs:52-59` gọi qua `ISpExecutor` · FE hook `useItems.ts:116-121` (`useItemLookup`) + `referenceDataService.ts:96-98` | Truy vấn dropdown **đọc trực tiếp từ DB qua SP**, không seed/redeploy. Đã chạy trực tiếp trên DB: `EXEC sp_System_MasterData_Item_GetByCatalogCode @CatalogCode='A1'` → trả về 0 dòng (đúng, DB không có item nào). *Chưa có module nghiệp vụ nào consume hook này — `useItemLookup` không được import ở bất kỳ feature nào khác.* |
| **AC03** | Given value đã được dùng, When deactivate, Then hồ sơ cũ vẫn hiển thị đúng, tạo mới không chọn value inactive | **PARTIAL** | Deactivate là **soft**: `MasterDataEntities.cs:140-144` (`Deactivate()` chỉ set `IsActive=false`) · `MasterDataItemWriteService.cs:229-271` (`DeactivateAsync`) · **Không có endpoint `HttpDelete`** nào cho items (`grep HttpDelete backend/ShdOneErp.Api/Controllers` → không có `MasterDataItemsController`) · FK `FK_System_MasterDataItems_Parent` `delete_referential_action_desc = NO_ACTION` | ✅ Soft delete → dữ liệu lịch sử không mất. ⚠️ Nhưng **chưa module nghiệp vụ nào tham chiếu `MasterDataItem`** (`sys.foreign_keys` chỉ có FK tự tham chiếu cha), nên phần "hồ sơ cũ vẫn hiển thị đúng" **chưa thể chứng minh runtime**. Lookup SP lọc `i.IsActive=1` → giá trị inactive không xuất hiện ở dropdown mới. Đánh giá `PARTIAL` vì AC gốc gộp cả hai vế. |
| **AC04** | Given hai admin sửa cùng value, When bản ghi stale được lưu, Then trả concurrency conflict | **PASS** | DB: cột `RowVersion` kiểu `timestamp` NOT NULL (`sys.columns`: `RowVersion\|timestamp\|8\|0`) · EF mapping `PlatformConfigurations.cs:148` `.IsRowVersion()` · `MasterDataItemWriteService.cs:190-222` set `OriginalValues[RowVersion]` + bắt `DbUpdateConcurrencyException` → `Result.Fail("CONCURRENCY_CONFLICT", ...)` · `ApiControllerBase.cs:69` map `CONCURRENCY_CONFLICT → 409` · Test `ItemWriteServiceTests.UpdateAsync_MismatchedRowVersion_ReturnsConcurrencyConflict` PASS | Concurrency token hoạt động đúng cả ở tầng DB lẫn tầng Application. *Ghi chú: test dùng InMemory provider nên không thực sự kiểm tra hành vi `rowversion` của SQL Server — xem mục 8.* |
| **AC05** | Given user ngoài scope, When truy vấn trực tiếp, Then backend không lộ value trái phép | **FAIL / NOT_IMPLEMENTED** | `MasterDataEntities.cs:12` và `:39` — `ScopePolicy` **hard-code `"GLOBAL"`**, không có đường nào set giá trị khác · **SP không có tham số scope nào**: `sys.parameters` của `sp_System_MasterData_Item_GetPagedList` không có `@CurrentUserId` / `@ScopeLegalEntityId` / `@LegalEntityId` (chỉ có `@CatalogId, @SearchTerm, @IsActive, @ParentItemId, @PageNumber, @PageSize, @SortBy, @SortOrder, @TotalCount`) · `MasterDataItemWriteService.cs:64` load catalog bằng `FirstOrDefaultAsync(c => c.Id == catalogId)` — **không lọc scope** | Backend chỉ kiểm tra **permission**, **không kiểm tra data scope**. Ai có `system.reference_data.view` đều thấy toàn bộ catalog. Theo PO-002 (`00_README_AND_PO_DECISIONS.md:71`) trạng thái **OPEN** và thiết kế đã chốt "Global trước", nên đây là **khoảng trống đã biết** (SYS-REF-04 sẽ xử lý), nhưng **AC05 của PO hiện chưa được hiện thực** → không thể đánh dấu PASS. |

---

## 3. MA TRẬN BR — BUSINESS RULES (PO gốc, `01_SYSTEM_REFERENCE_DATA_USER_STORIES.md:49-54`)

| BR | Nội dung | Verdict | Bằng chứng | Ghi chú |
|---|---|:---:|---|---|
| **BR-A** | Value có stable Code, DisplayName, Description, SortOrder, IsActive, optional EffectiveFrom/To | **PARTIAL** | Có: `Code` (`MasterDataEntities.cs:75`), `Name` (DisplayName, `:76`), `Value` (`:77`), `DisplayOrder` (SortOrder, `:78`), `IsActive` (`:79`), `MetadataJson` (`:82`) · **Thiếu `Description`** cho value — `sys.columns` của `System_MasterDataItems` không có cột `Description`; DTO `ItemDto` (`ItemDtos.cs:3-25`) không có `Description`; FE `ItemDrawerForm.tsx` không có ô Description · **Thiếu `EffectiveFrom`/`EffectiveTo`** — không có cột nào trong `sys.columns`, không có trong entity/DTO/SP | 4/6 trường được hiện thực. `Description` và `EffectiveFrom/To` **chưa được triển khai**. *(Báo cáo gốc §4.3 tự nhận "hiện thực hóa toàn bộ các quy tắc BR01-BR10" — nhưng BR/AC gốc của PO không có mã BR01-BR10, và 2 trường trên chưa tồn tại.)* |
| **BR-B** | Không liên kết bằng display label | **PASS** | Tham chiếu qua `Guid Id` / `Code`, không qua nhãn hiển thị: FK `FK_System_MasterDataItems_Catalog` (CatalogId) và `FK_System_MasterDataItems_Parent` (ParentItemId) — `sys.foreign_keys` không có FK nào tham chiếu `Name`/`Value` · `ItemDto` trả cả `Code` lẫn `Name` nhưng consumers dùng `Code` | Đúng nguyên tắc. |
| **BR-C** | Deactivation không làm mất dữ liệu lịch sử | **PASS** | Không có `HttpDelete` cho items/catalogs · `Deactivate()` chỉ set `IsActive=false` (`MasterDataEntities.cs:140-144`) · `Activate()` khôi phục được (`:146-150`) · Dữ liệu vật lý vẫn còn trong bảng | Soft deactivate đúng chuẩn. Xem lưu ý ở AC03 về việc chưa có module tham chiếu. |
| **BR-D** | Cache phải invalidated khi thay đổi | **PASS (N/A ở server) / PASS ở FE** | **Server: KHÔNG có cache** cho master data — `grep Cache backend/ShdOneErp.Infrastructure/Persistence/StoredProcedures/ReadServices/MasterDataItemReadService.Sp.cs` → không có; `IMemoryCache` chỉ dùng ở `PermissionResolver.cs:9` và `MemoryIdempotencyStore.cs:8` — không liên quan master data ⇒ không có cache để invalidate. **FE: đã invalidate** — `useItems.ts:38-40, 57-59, 80-81, 102-103` invalidate `ITEMS_QUERY_KEY`, `CATALOGS_QUERY_KEY`, `LOOKUP_QUERY_KEY` sau mọi mutation (create/update/deactivate/activate) · `useCatalogs.ts:35,52,73,94` invalidate `CATALOGS_QUERY_KEY` | Yêu cầu được thoả bằng cả hai chiều: không cache server-side (đọc DB mỗi lần) + FE invalidate đúng key. |
| **BR-E** | Có RowVersion và audit | **PARTIAL** | `RowVersion`: **PASS** (xem AC04 — cột `timestamp` thật trong DB + `.IsRowVersion()`) · **Audit: `FAIL`** — `MasterDataItemWriteService.cs:17` khai báo `IAuditLogService? _auditLogService` và `:23` nhận `IAuditLogService? auditLogService = null` (optional → **luôn null** vì không có implementation nào được đăng ký trong DI: `grep "IAuditLogService" backend/` chỉ trả về interface `IPlatformServices.cs:54`, khai báo `:17/:23` và **không có lớp implement**; `DependencyInjection.cs` không có `AddScoped<IAuditLogService,...>`) ⇒ `LogAuditAsync` tại `:40-56` **không bao giờ chạy** | ⚠️ **Ghi nhận tự động qua `AuditSaveChangesInterceptor` có tồn tại** (`Persistence/Interceptors/AuditSaveChangesInterceptor.cs:41` → `context.Set<AuditLog>().AddRange(auditEntries)`; entity `MasterDataItem` không kế thừa `BaseEntity` nhưng interceptor quét toàn bộ `ChangeTracker.Entries()` → vẫn được ghi). SQL xác nhận: `SELECT EntityName, Action FROM Audit_SystemLogs WHERE EntityName LIKE '%MasterData%'` → có đúng 1 dòng `MasterDataCatalog / Insert`. ⇒ **Audit có thực sự ghi**, nhưng **qua interceptor, KHÔNG qua `IAuditLogService`** như báo cáo gốc §4.3 mô tả. Đường `IAuditLogService` là **dead code**. Đánh giá `PARTIAL`. |

---

## 4. MA TRẬN AC — THEO BÁO CÁO GỐC (`IMPLEMENTATION_STATUS.md` §6, AC01–AC12)

Đối chiếu từng dòng của bảng §6 của báo cáo gốc:

| AC (báo cáo gốc) | Trạng thái gốc | Verdict của tôi | Bằng chứng độc lập |
|---|:---:|:---:|---|
| AC01 Tạo value hợp lệ | PASS | **PASS** | Write service + SP + UI như AC01 ở mục 2. |
| AC02 Chặn mã trùng trong cùng catalog | PASS | **PASS** | UQ `UQ_System_MasterDataItems_Code` unique trên `(CatalogId, Code)` — `sys.indexes.is_unique=1`, key_cols = `CatalogId ASC, Code ASC` · Application check `MasterDataItemWriteService.cs:87-88` trả `DUPLICATE_CODE` · Test `ItemWriteServiceTests.CreateAsync_DuplicateCodeInSameCatalog_ReturnsDuplicateCode` PASS |
| AC03 Cho phép trùng mã ở 2 catalog khác nhau | PASS | **PASS** | UQ scoped theo `CatalogId` (đã xác nhận ở trên) — cùng `Code` ở 2 `CatalogId` khác nhau không vi phạm. |
| AC04 `Code` bất biến khi cập nhật | PASS | **PASS** | `UpdateItemRequest` (`ItemDtos.cs:49-57`) **không có** trường `Code` · `MasterDataItem.UpdateDetails` (`MasterDataEntities.cs:120-138`) không nhận `code` · `Code` có `private set` (`MasterDataEntities.cs:75`) · FE disable ô Code khi edit (`ItemDrawerForm.tsx:163` `disabled={isEditing}` + giải thích tại `:188-190`) |
| AC05 Catalog `SYSTEM_CONTROLLED` cần `system_admin` | PASS | **PASS** | `MasterDataItemWriteService.cs:71, 139, 238, 282` — check `catalog.IsSystem` → yêu cầu `system.reference_data.system_admin` · Permission có thật trong DB: `Identity_Permissions.Code='system.reference_data.system_admin'` (Module=SYSTEM) · Test `CreateAsync_SystemCatalogWithoutSystemAdminPermission_ReturnsForbidden` PASS |
| AC06 Chặn tạo value trong catalog inactive | PASS | **PASS** | `MasterDataItemWriteService.cs:67-69` (`CATALOG_INACTIVE`) · Test `CreateAsync_WhenCatalogInactive_ReturnsCatalogInactive` PASS |
| AC07 Chặn vòng lặp phân cấp | PASS | **PASS** | DB: `CK_System_MasterDataItems_NoSelfParent` = `([ParentItemId] IS NULL OR [ParentItemId]<>[Id])`, `is_disabled=0` · Application: `MasterDataItemWriteService.cs:165-173` duyệt chuỗi cha → `CYCLIC_HIERARCHY` · Test `ItemWriteServiceTests.UpdateAsync_CyclicHierarchy_ReturnsCyclicHierarchy` PASS · Entity `MasterDataEntities.cs:106-107` và `:129-130` chặn tự làm cha |
| AC08 Concurrency → HTTP 409 | PASS | **PASS** | Xem AC04 ở mục 2. `ApiControllerBase.cs:69` map 409. |
| AC09 Lookup chỉ trả mục active của catalog active | PASS | **PASS** | SP `sp_System_MasterData_Item_GetByCatalogCode` — đã đọc định nghĩa trong DB, có điều kiện `c.IsActive = 1 AND i.IsActive = 1` |
| AC10 Deactivate / Activate mềm | PASS | **PASS** | `MasterDataItemWriteService.cs:229` (`DeactivateAsync`) và `:273` (`ActivateAsync`), có kiểm tra `RowVersion` (`:250`, `:294`) → `CONCURRENCY_CONFLICT` |
| AC11 Validate cú pháp `MetadataJson` | PASS | **PASS** | `ItemValidators.cs:27-40` (`CreateItemRequestValidator`) và `:70-78` (`UpdateItemRequestValidator`) dùng `JsonDocument.Parse` · FE cũng validate lúc submit (`ItemDrawerForm.tsx:90-101`) · Test `ItemValidationTests.CreateItem_InvalidJson_FailsValidation` PASS |
| AC12 Phân trang an toàn out-of-bounds / catalog rỗng | PASS | **PASS (đã chạy)** | Đã **chạy trực tiếp** trên DB: `EXEC sp_System_MasterData_Item_GetPagedList @CatalogId=<A1>, @PageNumber=999, @PageSize=10, @TotalCount=@TC OUTPUT` → **0 dòng, `@TotalCount`=0, không lỗi**. `@PageNumber<1`/`@PageSize>100` được chuẩn hoá trong SP. |

---

## 5. KIỂM TRA KỸ THUẬT BẮT BUỘC (theo yêu cầu STEP 5)

### 5.1 Migration: SQL viết tay, idempotent, đã apply

| Kiểm tra | Kết quả | Bằng chứng |
|---|:---:|---|
| File tồn tại | **PASS** | `database/migrations/20261102_0017_EnhanceMasterDataItemsSchemaAndSp.sql` |
| SQL viết tay (không EF Migrations) | **PASS** | File `.sql` thuần; `grep "dotnet ef\|Database.Migrate()" backend/` → không có; `DependencyInjection.cs:36-44` không gọi `Database.Migrate()` |
| Idempotent | **PASS** | `IF NOT EXISTS` tại `:11, :25, :39, :53, :67` (5 khối) · `CREATE OR ALTER PROCEDURE` tại `:85, :170, :203` (3 SP) |
| Đã apply lên DB | **PASS** | `__DbMigrationHistory`: `20261102_0017_EnhanceMasterDataItemsSchemaAndSp | ... | 2026-11-01 18:09:04.2479139 | Success=1` |
| BOM | **FAIL (sai lệch nhỏ)** | Byte đầu file = `45, 45, 32, 61` → `"-- ="` — **KHÔNG có BOM**. Báo cáo gốc §3.1 khẳng định *"UTF-8 with BOM"* → sai. |

### 5.2 Stored Procedures trên DB thật

`SELECT name FROM sys.objects WHERE type='P' AND name LIKE 'sp_System_MasterData%'` → **5 SP** (3 của SYS-REF-02 + 2 của SYS-REF-01):

| SP | Tham số bắt buộc | Whitelist sort | Dynamic SQL | Verdict |
|---|:---:|:---:|:---:|:---:|
| `sp_System_MasterData_Item_GetPagedList` | `@PageNumber`, `@PageSize`, `@SearchTerm`, `@SortBy`, `@SortOrder`, `@TotalCount OUTPUT` ✅ | `CASE LOWER(@SortBy) WHEN 'displayorder'/'code'/'name'/'createdatutc'` → `ELSE 'DisplayOrder'` ✅ | ❌ không có (`EXEC(@sql)` / `STRING_AGG` dynamic) | **PASS** |
| `sp_System_MasterData_Item_GetById` | `@ItemId` ✅ | n/a | ❌ | **PASS** |
| `sp_System_MasterData_Item_GetByCatalogCode` | `@CatalogCode` ✅ | cố định `DisplayOrder ASC, Name ASC` ✅ | ❌ | **PASS** |
| `sp_System_MasterData_Catalog_GetPagedList` | đầy đủ ✅ | `CASE LOWER(@SortBy)` ✅ | ❌ | **PASS** (SYS-REF-01) |
| `sp_System_MasterData_Catalog_GetById` | `@CatalogId` ✅ | n/a | ❌ | **PASS** (SYS-REF-01) |

> **Lưu ý hình thức:** định nghĩa SP trong `sys.sql_modules` hiển thị `CREATE   PROCEDURE` (SQL Server chuẩn hoá văn bản khi lưu), không phải `CREATE OR ALTER`. Đây là hành vi chuẩn của SQL Server, **không phải** bằng chứng migration thiếu `CREATE OR ALTER` — file migration vẫn dùng `CREATE OR ALTER` (`:85, :170, :203`).

### 5.3 Ràng buộc DB (query `sys.indexes` / `sys.check_constraints` / `sys.columns`)

| Đối tượng | Tồn tại? | Chi tiết từ `sys.*` |
|---|:---:|---|
| `UQ_System_MasterDataItems_Code` | **CÓ** | `NONCLUSTERED`, `is_unique=1`, key = `CatalogId ASC, Code ASC` (đúng `(CatalogId, Code)`) |
| `PK_System_MasterDataItems` | CÓ | `CLUSTERED`, key = `Id ASC` |
| `IX_System_MasterDataItems_Catalog_IsActive_DisplayOrder` | CÓ | key = `CatalogId, IsActive, DisplayOrder` |
| `IX_System_MasterDataItems_ParentItemId` | CÓ | filtered index `WHERE [ParentItemId] IS NOT NULL` |
| `CK_System_MasterDataItems_NoSelfParent` | **CÓ** | `([ParentItemId] IS NULL OR [ParentItemId]<>[Id])`, `is_disabled=0` |
| Cột `RowVersion` | **CÓ** | kiểu `timestamp`, NOT NULL |
| Cột `UpdatedAtUtc` | **CÓ** | kiểu `datetime2`, NULL |
| `FK_System_MasterDataItems_Catalog` / `_Parent` | CÓ | `NO_ACTION` (restrict) |

> **Sai lệch attribution:** báo cáo gốc §3.2 nói migration 0017 *"tạo Unique Index `UQ_System_MasterDataItems_Code`"*. Thực tế index này được tạo ở **migration 0010**: `database/migrations/20261026_0010_EnterpriseFoundationPlatform.sql:129` → `CONSTRAINT [UQ_System_MasterDataItems_Code] UNIQUE NONCLUSTERED ([CatalogId], [Code])`. Migration 0017 **không** tạo lại index này. Index có thật trong DB, nhưng **file migration sai**.

### 5.4 Controller: deny-by-default + GET qua SP

| Controller | Action | Policy | GET qua SP? |
|---|:---:|---|:---:|
| `MasterDataItemsController` | `GET .../items` | `Permission:system.reference_data.view` (`:24`) | ✅ SP |
| | `GET .../items/{id}` | `.view` (`:36`) | ✅ SP |
| | `POST .../items` | `.manage` (`:50`) | write (EF) |
| | `PUT .../items/{id}` | `.manage` (`:64`) | write (EF) |
| | `PUT .../items/{id}/activate` | `.manage` (`:76`) | write (EF) |
| | `PUT .../items/{id}/deactivate` | `.manage` (`:88`) | write (EF) |
| | `GET /lookup/{catalogCode}` | `.view` (`:100`) | ✅ SP |
| `MasterDataCatalogsController` | 7 action | `.view` ×2 / `.manage` ×5 | ✅ SP |

- **Deny-by-default:** cả 2 controller có `[Authorize]` ở class level **và** policy cụ thể ở **từng** action — không có action nào trần. Provider: `PermissionPolicyProvider` (`backend/ShdOneErp.Api/Authorization/PermissionAuthorization.cs:42-68`) dựng policy động từ prefix `Permission:`; handler (`:18-40`) chỉ `Succeed` khi `HasPermissionAsync` trả true → fail-closed. ✅
- **Không có EF LINQ trên GET:** `MasterDataItemReadService.Sp.cs` chỉ dùng `ISpExecutor.ExecuteStoredProcedure*`; `MasterDataCatalogReadService.Sp.cs:19, 37` tương tự. ✅
- **Ngoại lệ hợp lệ (rule 15):** `FirstOrDefaultAsync`/`AnyAsync` trong write service để validate unique/existence là ngoại lệ được rule cho phép. ✅
- **Permission trong DB:** `Identity_Permissions` có đủ 3 mã `system.reference_data.view | .manage | .system_admin` (Module=SYSTEM), mỗi mã được grant cho 1 user group. ✅

### 5.5 Frontend

| Kiểm tra | Verdict | Bằng chứng |
|---|:---:|---|
| Service layer gọi API qua `apiClient` | **PASS** | `referenceDataService.ts:1` `import { apiClient }`; 12 call site dùng `apiClient.get/post/put` (`:36-98`). `grep -E "fetch\(|axios"` trong `frontend/src/features/system-reference-data/` → **0 kết quả** (chỉ `apiClient.ts` ở `lib/` dùng `fetch`) |
| TanStack Query hooks | **PASS** | `useItems.ts` (7 hook), `useCatalogs.ts` (6 hook) dùng `useQuery`/`useMutation`/`useQueryClient` |
| Dùng common components | **PASS** | `Button`, `DataGrid`, `Modal` (`SideDrawer`, `ConfirmDialog`), `AuthGuards` (`Can`) — không tạo biến thể trùng lặp |
| `window.alert` / `window.confirm` | **PASS (không dùng)** | grep trong feature → 0 kết quả; dùng `ConfirmDialog` (`CatalogItemsView.tsx:398-422`) |
| 6 trạng thái UI (rule 25) | **PASS** | Loading: `DataGrid` render `Skeleton` (`components/common/DataGrid.tsx:48-60`) · Empty: `EmptyState` (`DataGrid.tsx:63-68`, có `emptyTitle`/`emptyDescription`/`emptyAction` tiếng Việt — `CatalogItemsView.tsx:391-396`) · Error: banner đỏ + nút "Thử lại" (`CatalogItemsView.tsx:364-379`) · Success: bảng dữ liệu · 403: route guard `RequireAuth permission="system.reference_data.view"` (`App.tsx:152-158`) → redirect `/403` (`pages/ErrorPages.tsx:6`) · 409: `CatalogConflictModal` (`CatalogItemsView.tsx:428-435`) |
| Permission gate FE `<Can>` | **PASS** | `MasterDataCatalogListPage.tsx:227, 300, 395` và `CatalogItemsView.tsx:204, 351` dùng `<Can permission="system.reference_data.manage">` để ẩn nút thao tác. ⚠️ **Không có gate riêng cho `system.reference_data.system_admin`** ở FE (chỉ có ở backend) → user có `manage` nhưng không có `system_admin` vẫn thấy nút Sửa trên catalog hệ thống và sẽ nhận 403 từ API. *(Không phải lỗ hổng bảo mật — backend chặn — nhưng là UX kém.)* |
| Route + menu | **PASS** | `App.tsx:152-158` (`/admin/reference-data`) · `Sidebar.tsx:88-92` (menu "Dữ liệu nguồn (Master Data)", `permission: 'system.reference_data.view'`) |
| Tên field khớp DTO backend | **PASS (sau khi sửa)** | xem mục 6 |

---

## 6. LỖI THẬT ĐÃ TÌM RA VÀ ĐÃ ĐƯỢC SỬA TRONG WORKING TREE — `totalCount` → `totalItems`

### 6.1 Mô tả

Đây là một **defect thật** (không phải sai lệch văn phong), đã được sửa trong working tree **trước khi bước xác minh này chạy** và **chưa được commit**.

**Root cause:** Backend trả về `PagedResult<T>` — lớp có property `TotalItems`:

```41:42:backend/ShdOneErp.Application/Common/Models/Result.cs
    public int TotalItems { get; }
    public int TotalPages => PageSize > 0 ? (int)Math.Ceiling((double)TotalItems / PageSize) : 0;
```

ASP.NET Core serialize theo camelCase mặc định ⇒ JSON có key **`totalItems`**, không phải `totalCount`. Nhưng FE định nghĩa interface là `totalCount` và đọc `data?.totalCount` ⇒ **`undefined`** ⇒ `|| 0`.

**Impact:** Thanh phân trang của `DataGrid` luôn hiển thị *"Hiển thị 1 đến 0 trong tổng số 0 bản ghi"* và **thanh phân trang không bao giờ hiển thị** (`DataGrid.tsx:113` điều kiện `totalPages > 0` mà `totalPages` lại lấy từ `data?.totalPages` — hợp lệ — nhưng `totalItems` sai khiến nhãn đếm sai; và nếu API trả `totalPages` đúng mà `totalItems` sai thì phân trang vẫn hiện nhưng số liệu sai). Nói ngắn gọn: **tổng số bản ghi hiển thị sai (0)** ở cả màn danh sách catalog lẫn danh sách item.

### 6.2 Ba file đã thay đổi

| File | Thay đổi |
|---|---|
| `frontend/src/features/system-reference-data/types/referenceData.ts` | `PagedCatalogResult.totalCount` → `totalItems` (`:35`), `PagedItemResult.totalCount` → `totalItems` (`:100`), kèm comment giải thích nguồn |
| `frontend/src/features/system-reference-data/components/CatalogItemsView.tsx` | `:386` `totalItems={data?.totalCount || 0}` → `totalItems={data?.totalItems || 0}` |
| `frontend/src/features/system-reference-data/pages/MasterDataCatalogListPage.tsx` | `:389` `totalItems={data?.totalCount || 0}` → `totalItems={data?.totalItems || 0}` |

Diff xác nhận (chưa commit): `git diff -- frontend/src/features/system-reference-data/` → 3 file, `6 insertions(+), 4 deletions(-)`.

### 6.3 Trạng thái xác minh

| Hạng mục | Verdict | Bằng chứng |
|---|:---:|---|
| Type-check sau khi sửa | **PASS** | `npx tsc --noEmit` tại `frontend/` → **exit code 0, output rỗng** (`tmp/round2/ref02/tsc-noemit.log`, kích thước 0 byte) |
| Grep tồn dư `totalCount` trong feature | **PASS (0 kết quả)** | `grep -r "totalCount" frontend/src/features/system-reference-data/` → chỉ còn 0; `totalCount` còn sót ở `frontend/src/components/common/common/datagrid/*` — **thuộc component khác, ngoài phạm vi SYS-REF-02** |
| Backend DTO khớp tên field | **PASS** | `Result.cs:41` `TotalItems` → camelCase `totalItems` ✅ |
| **Hành vi runtime (số bản ghi hiển thị đúng)** | **NOT_VERIFIED** | Chưa chạy runtime: port `3110` do agent khác giữ (ràng buộc đồng thời), và lệnh này **không được ghi DB**. Sửa đợt này **chỉ được xác nhận qua type-check tĩnh**, chưa được xác nhận qua gọi HTTP thật. **Không được tuyên bố runtime PASS.** |

---

## 7. BẰNG CHỨNG KIỂM THỬ (lệnh đã chạy thật)

| # | Lệnh | Kết quả | Log |
|---|---|:---:|---|
| 1 | `npx tsc --noEmit` (thư mục `frontend/`) | **PASS** — exit `0`, output **rỗng** (0 byte) | `tmp/round2/ref02/tsc-noemit.log` (+ `.exitcode.txt`) |
| 2 | `dotnet test backend/ShdOneErp.sln --filter "FullyQualifiedName~MasterData"` | **PASS** — `Total tests: 23, Passed: 23, Failed: 0, Skipped: 0` | `tmp/round2/ref02/dotnet-test-masterdata.log` |
| 3 | `dotnet test backend/ShdOneErp.sln --no-build --filter "FullyQualifiedName~ReferenceData"` | **NOT_RUN / không khớp** — *"No test matches the given testcase filter `FullyQualifiedName~ReferenceData`"* | `tmp/round2/ref02/dotnet-test-referencedata.log` |
| 4 | `dotnet test ... --filter "...~ItemWriteService\|...~ItemValidation\|...~CatalogWriteService\|...~CatalogValidation"` | **PASS** — `Total tests: 42, Passed: 42, Failed: 0, Skipped: 0` | `tmp/round2/ref02/dotnet-test-item-catalog.log` |
| 5 | `dotnet test ... --filter "FullyQualifiedName~ItemWriteService"` | **PASS** — `Passed: 11` | stdout |
| 6 | `dotnet test ... --filter "FullyQualifiedName~ItemValidation"` | **PASS** — `Passed: 9` | stdout |
| 7 | `dotnet test ... --filter "FullyQualifiedName~MasterDataItemDomainTests"` | **PASS** — `Passed: 12` | stdout |
| 8 | `dotnet test backend/ShdOneErp.sln --no-build --list-tests` | **PASS** — tổng **328** test trong assembly `ShdOneErp.Tests.dll` | stdout |
| 9 | SQL read-only: `sys.objects` / `sys.parameters` / `sys.indexes` / `sys.check_constraints` / `sys.columns` / `sys.foreign_keys` / `__DbMigrationHistory` / `Identity_Permissions` | **PASS** — kết quả trích dẫn ở mục 5 | stdout |
| 10 | SQL read-only: `EXEC sp_System_MasterData_Item_GetPagedList @PageNumber=999` và `EXEC sp_System_MasterData_Item_GetByCatalogCode @CatalogCode='A1'` | **PASS** — 0 dòng, `@TotalCount`=0, không lỗi | stdout |

**Chi tiết 23 test khớp filter `MasterData`:** `MasterDataItemDomainTests` (12) + `MasterDataCatalogDomainTests` (11) — toàn bộ PASS.

**Tổng suite backend hiện tại: 328 test.** (Báo cáo gốc §7.2 nói *"217 tests"* — con số đó đã lỗi thời, repo đã lớn thêm.)

**Không chạy:** `npm run build` (ràng buộc đồng thời — sẽ ghi `frontend/dist` và race với build của agent khác), `dotnet test` toàn bộ suite (tránh race build), và **không chạy API server trên port 3110**.

---

## 8. PHẦN CHƯA XÁC MINH / HẠN CHẾ

| # | Hạng mục | Lý do | Trạng thái |
|---|---|---|---|
| 1 | **Hành vi runtime của UI** (tạo/sửa/xóa mềm, hiển thị phân trang sau khi sửa `totalItems`) | Port `3110` do agent khác giữ; không được khởi động API server; `npm run build` bị cấm | **NOT_VERIFIED** |
| 2 | **Hành vi thật của `rowversion` trên SQL Server** (concurrency 409 end-to-end) | Test `UpdateAsync_MismatchedRowVersion` dùng **EF InMemory provider**, không phát sinh `rowversion` thật → không chứng minh được hành vi `DbUpdateConcurrencyException` trên SQL Server. Không được ghi DB để tạo xung đột thật | **NOT_VERIFIED** (logic đọc code PASS) |
| 3 | **AC03 — "hồ sơ cũ vẫn hiển thị đúng"** | Chưa module nghiệp vụ nào tham chiếu `MasterDataItem` (`sys.foreign_keys` chỉ có FK tự tham chiếu) → không có dữ liệu lịch sử để kiểm | **NOT_VERIFIED** |
| 4 | **AC05 — scope theo pháp nhân** | Chưa triển khai (PO-002 `OPEN`) | **FAIL / NOT_IMPLEMENTED** |
| 5 | **Idempotency của migration 0017 khi chạy lại** | Báo cáo gốc §3.1 nói *"đã kiểm thử chạy lại 2 lần: 0 applied, 17 skipped"* — **không tái lập được** vì runner sẽ ghi vào `__DbMigrationHistory` (vi phạm ràng buộc read-only). Chỉ xác nhận **mặt cấu trúc** qua `IF NOT EXISTS` / `CREATE OR ALTER` | **NOT_VERIFIED** (cấu trúc idempotent: PASS) |
| 6 | **Số file migration** | Báo cáo gốc §3.1 nói *"17 skipped"*; hiện có **19** file `.sql` trong `database/migrations/` (0018 Geography và 0019 MigrationHistorySuccessColumn đã thêm sau đó) | Con số lỗi thời |
| 7 | **Các hạng mục PO khác** | `PO-001` (ai được tạo catalog — `OPEN`) và `PO-005` (nguồn địa lý) không thuộc phạm vi SYS-REF-02 | **N/A** |
| 8 | **Rule 60 — "không `NOLOCK` mặc định"** | Cả 5 SP `sp_System_MasterData%` đều dùng `WITH (NOLOCK)` (đọc trong định nghĩa từ `sys.sql_modules`) | **FAIL (rule deviation)** — cần PO/kiến trúc sư quyết |
| 9 | **Rule 15 — SP phải có tham số phạm vi dữ liệu** | Các SP master data **không** có `@CurrentUserId`/`@ScopeLegalEntityId` | **FAIL (rule deviation)** — hệ quả trực tiếp của AC05 chưa triển khai |
| 10 | **Test coverage cho `MasterDataCatalogsController` / lookup endpoint / `IMasterDataService`** | Không có test file cho các thành phần này (chỉ có `MasterDataItemDomainTests`, `MasterDataCatalogDomainTests`, `ItemWriteServiceTests`, `ItemValidationTests`, `CatalogWriteServiceTests`, `CatalogValidationTests`) | Ghi nhận |
| 11 | **`npm run build` (vite) và lint** | Bị cấm theo ràng buộc đồng thời | **NOT_RUN** |

---

## 9. SAI LỆCH GIỮA BÁO CÁO GỐC VÀ THỰC TẾ QUAN SÁT ĐƯỢC

| # | Báo cáo gốc khẳng định | Thực tế | Mức độ |
|---|---|---|:---:|
| D1 | §3.1: file migration là *"UTF-8 with BOM"* | Byte đầu = `45, 45, 32, 61` (`"-- ="`) → **không BOM** | Nhỏ |
| D2 | §3.2: migration 0017 *"tạo Unique Index `UQ_System_MasterDataItems_Code`"* | Index do **migration 0010** tạo: `20261026_0010_EnterpriseFoundationPlatform.sql:129`. Migration 0017 không chứa lệnh tạo index này | **Trung bình** (sai attribution) |
| D3 | §7.2: *"217 tests"* | Assembly hiện có **328** test (`--list-tests`) | Nhỏ (lỗi thời) |
| D4 | §3.1: *"kiểm thử chạy lại 2 lần: 0 applied, 17 skipped"* | Không tái lập được (read-only). Số file migration hiện tại là **19**, không phải 17 | Trung bình |
| D5 | §4.3: *"Tích hợp ghi nhật ký kiểm toán hệ thống qua `IAuditLogService` (BR10)"* | `IAuditLogService` **không có lớp implement nào** và **không được đăng ký trong DI** ⇒ `auditLogService` luôn `null` ⇒ `LogAuditAsync` là dead code. Audit thực tế đến từ `AuditSaveChangesInterceptor` (SQL xác nhận có dòng `MasterDataCatalog / Insert`) | **Trung bình** (mô tả sai cơ chế) |
| D6 | §4.3: *"hiện thực hóa toàn bộ các quy tắc BR01-BR10"* | User story PO **không định nghĩa** mã BR01-BR10 (chỉ có 5 BR văn xuôi, không mã, và 5 AC). Bản đánh số trong báo cáo gốc là tự đặt, **không truy xuất được về PO**. Đối chiếu với BR gốc cho thấy `Description` và `EffectiveFrom/To` **chưa được triển khai** | **Trung bình** (traceability) |
| D7 | §6: bảng AC01–AC12 | PO gốc định nghĩa **AC01–AC05** với nội dung khác hẳn (ví dụ AC02 gốc = "mở dropdown nghiệp vụ hiển thị qua API", AC02 báo cáo gốc = "chặn mã trùng"). Báo cáo gốc **không map** về AC của PO | **Trung bình** (traceability) |
| D8 | §7.3 / §5.2: bảng dữ liệu, Drawer, Conflict Modal | Đã xác nhận tồn tại và đúng mô tả. Điểm lệch nhỏ: §5.2 nói *"Hiển thị cảnh báo màu vàng khi nhóm danh mục là `SYSTEM_CONTROLLED`"* — cảnh báo vàng thực tế nằm ở `CatalogItemsView.tsx:306-314` và **chỉ hiện khi catalog INACTIVE**, không phải khi SYSTEM_CONTROLLED; badge `SYSTEM_CONTROLLED` là chip tím ở `CatalogItemsView.tsx:280-283`; `ItemDrawerForm` **không** có cảnh báo vàng nào | Nhỏ |
| D9 | §3.2: *"3 SP ... trả về `@TotalCount OUTPUT`"* | Đúng ✅ | — |

---

## 10. LỖI THẬT / KHOẢNG TRỐNG ĐÃ PHÁT HIỆN (KHÔNG SỬA — VERIFICATION ONLY)

### BUG-01 — `DUPLICATE_CODE` (HTTP 409) bị FE hiểu nhầm là xung đột đồng thời

**Mức độ:** Trung bình (UX sai, không mất dữ liệu)

Backend map **cả hai** mã lỗi về cùng HTTP 409:

```69:71:backend/ShdOneErp.Api/Controllers/ApiControllerBase.cs
            "CONCURRENCY_CONFLICT" => StatusCodes.Status409Conflict,
            "DUPLICATE_CODE" => StatusCodes.Status409Conflict,
            "HAS_DEPENDENT_RECORDS" => StatusCodes.Status409Conflict,
```

(cùng mapping lặp lại ở `FromResult<T>` tại `ApiControllerBase.cs:92-94`)

Nhưng FE kiểm tra **chỉ theo status**:

```129:131:frontend/src/features/system-reference-data/components/ItemDrawerForm.tsx
      if (err.status === 409 || err.code === 'CONCURRENCY_CONFLICT') {
        onClose();
        onConflict();
```

Hệ quả: khi người dùng tạo item với `Code` **trùng**, backend trả `409 / DUPLICATE_CODE`, nhưng FE **đóng drawer và mở `CatalogConflictModal`** với tiêu đề *"Xung đột dữ liệu (HTTP 409) / Optimistic Concurrency Conflict"* thay vì hiển thị thông báo *"Mã giá trị 'X' đã tồn tại trong nhóm danh mục này."*. Người dùng bị báo sai nguyên nhân và mất dữ liệu đã nhập.

Cùng lỗi ở các vị trí khác:
- `frontend/src/features/system-reference-data/hooks/useItems.ts:62, 84, 106` → toast *"Xung đột đồng thời"* cho mọi lỗi 409.
- `frontend/src/features/system-reference-data/components/CatalogItemsView.tsx:101` → mở ConflictModal cho mọi 409.
- `frontend/src/features/system-reference-data/hooks/useCatalogs.ts:54, 75, 96` → cùng pattern.

**Lưu ý:** `useCreateItem` (`useItems.ts:41-45`) **không** có nhánh 409 — nó hiển thị `err.message` đúng. Nhưng `ItemDrawerForm` bắt lỗi trước (`:128`) nên vẫn mở modal. `err.code` có sẵn (`apiClient.ts:44` gán `json.error?.code`) nên fix chỉ cần so khớp `err.code === 'DUPLICATE_CODE'` trước khi coi là concurrency.

**Fix đề xuất (chưa áp dụng):** sửa `ItemDrawerForm.tsx:129`, `CatalogItemsView.tsx:101`, `useItems.ts:62/84/106`, `useCatalogs.ts:54/75/96` để phân biệt `err.code === 'DUPLICATE_CODE'` (hiện message) với `err.code === 'CONCURRENCY_CONFLICT'` (mở modal).

### BUG-02 — `IAuditLogService` là dead code (audit chỉ chạy qua interceptor)

**Mức độ:** Thấp–Trung bình (audit **vẫn ghi** được, nhưng qua đường khác với tài liệu)

`MasterDataItemWriteService.cs:17, 23, 40-56` — `IAuditLogService` được inject là **optional** (`= null`) và **không có lớp implement nào trong toàn repo**, cũng không có `AddScoped<IAuditLogService, ...>` trong `DependencyInjection.cs`. ⇒ `_auditLogService` luôn `null` ⇒ `LogAuditAsync` **không bao giờ ghi audit**.

Audit thực tế vẫn hoạt động nhờ `AuditSaveChangesInterceptor` (`AuditSaveChangesInterceptor.cs:41`) quét toàn bộ `ChangeTracker.Entries()` → `MasterDataItem` (không kế thừa `BaseEntity`) vẫn được ghi vào `Audit_SystemLogs`. SQL xác nhận có dòng `MasterDataCatalog / Insert`.

Hai hệ quả cần PO/kiến trúc sư lưu ý: (a) hành vi audit **hiện tại không khớp** với mô tả trong báo cáo gốc; (b) `IAuditLogService` là interface chết nên có thể gây hiểu nhầm khi có agent khác triển khai theo.

### BUG-03 — Không có gate FE cho `system.reference_data.system_admin`

**Mức độ:** Thấp (backend chặn đúng — fail-closed — nhưng UX kém)

FE chỉ gate theo `system.reference_data.manage` (`CatalogItemsView.tsx:204, 351`; `MasterDataCatalogListPage.tsx:227, 300, 395`). Không có `<Can permission="system.reference_data.system_admin">` ở bất kỳ đâu trong `frontend/src` (`grep system_admin frontend/src` → 0 kết quả). Người dùng chỉ có `manage` sẽ thấy nút Sửa/Vô hiệu hóa trên catalog `SYSTEM_CONTROLLED`, bấm thì nhận 403 từ backend. Backend vẫn đúng (`MasterDataItemWriteService.cs:71, 139, 238, 282`), không phải lỗ hổng.

### BUG-04 — Danh sách chọn "mục cha" chỉ gồm trang hiện tại

**Mức độ:** Thấp (giới hạn UX)

`CatalogItemsView.tsx:404` truyền `existingItems={data?.items || []}` — tức chỉ **10 item của trang hiện tại** (`pageSize: 10`). `ItemDrawerForm.tsx:84-86` lọc `availableParentItems` từ đúng mảng này ⇒ mục cha nằm ở trang khác **không thể chọn**. Cùng giới hạn áp dụng cho `displayOrder` mặc định (`ItemDrawerForm.tsx:75` tính `Math.max(...existingItems.map(...))` — chỉ trang hiện tại).

### BUG-05 — Danh sách "mục cha" ở `ItemDrawerForm` reset mỗi khi mở form

**Mức độ:** Rất thấp

`ItemDrawerForm.tsx:81` — `useEffect` có dependency `existingItems`, trong khi `existingItems` là `data?.items || []` tạo **mảng mới mỗi render** ⇒ effect chạy lại liên tục và `reset(...)` (`:62-78`) ghi đè các trường người dùng đang nhập. Đáng chú ý vì `data?.items` từ TanStack Query thường là tham chiếu ổn định, nhưng `|| []` tạo mảng mới mỗi lần `data` là `undefined` ⇒ vòng lặp reset vô hạn khi query chưa có dữ liệu.

---

## 11. KẾT LUẬN KỸ THUẬT

1. **Baseline:** `EXISTING` — SYS-REF-02 là **mở rộng** bảng `System_MasterDataItems` đã có từ migration 0010, không phải xây mới. Migration 0017 là SQL viết tay, idempotent về mặt cấu trúc (`IF NOT EXISTS` × 5, `CREATE OR ALTER` × 3), và **đã apply thành công** (`__DbMigrationHistory.Success = 1`).

2. **Đối chiếu PO (AC01–AC05):** **2 PASS** (AC01, AC02), **1 PASS static** (AC02 lookup — chưa có consumer), **1 PARTIAL** (AC03 — soft delete đúng nhưng chưa có dữ liệu lịch sử để chứng minh), **1 PASS** (AC04 — concurrency), **1 FAIL/NOT_IMPLEMENTED** (AC05 — chưa có data scope theo pháp nhân; PO-002 còn `OPEN`).

3. **Đối chiếu BR gốc:** 3 PASS (BR-B, BR-C, BR-D), 2 PARTIAL (BR-A thiếu `Description` + `EffectiveFrom/To`; BR-E audit chạy qua interceptor chứ không qua `IAuditLogService`).

4. **Bảng AC tự định nghĩa AC01–AC12 của báo cáo gốc:** 12/12 **PASS** khi đối chiếu trực tiếp với code + DB — kể cả AC12 đã **chạy thật** trên SQL Server (trang out-of-bounds trả 0 dòng, không lỗi).

5. **Chất lượng kỹ thuật:** deny-by-default đúng (policy tường minh trên **từng** action, handler fail-closed); read-side 100% qua SP với whitelist sort không dynamic SQL; write-side dùng EF + `rowversion`; FE dùng `apiClient` + TanStack Query + common components, không `window.alert/confirm`, đủ 6 trạng thái UI, có `<Can>` gate.

6. **Một defect thật đã được sửa trong working tree:** `totalCount` → `totalItems` (`Result.cs:41` vs `referenceData.ts:35/100`, `CatalogItemsView.tsx:386`, `MasterDataCatalogListPage.tsx:389`). Xác nhận bằng `tsc --noEmit` exit 0. **Hành vi runtime chưa xác minh** → `NOT_VERIFIED`.

7. **5 bug/khoảng trống đã ghi nhận** (BUG-01…BUG-05), trong đó BUG-01 (409 `DUPLICATE_CODE` bị hiểu nhầm là concurrency) là lỗi tác động tới người dùng rõ ràng nhất. **Không sửa** — thuộc phạm vi một bước triển khai riêng.

8. **Rule deviation cần PO/kiến trúc sư quyết:** (a) `NOLOCK` trong cả 5 SP master data (rule 60); (b) thiếu tham số scope `@CurrentUserId`/`@ScopeLegalEntityId` trong SP (rule 15) — hệ quả trực tiếp của AC05 chưa triển khai.

9. **Trạng thái đề xuất:** `IN_QA`. Toàn bộ 12 tiêu chí của báo cáo gốc đều đạt ở mức code+DB; các điểm còn mở đều **đã được ghi nhận rõ** và **không phải lỗi ẩn**. AC05 (scope) và BR-A (thiếu trường) là **khoảng trống chức năng đã biết** cần PO quyết (PO-002 `OPEN`; `EffectiveFrom/To` thuộc phạm vi SYS-REF-03).

> **Báo cáo này KHÔNG phải là phê duyệt của PO.** Theo `03_SPRINT_PLAN_AND_DEPENDENCIES.md:129`: *"Master updates status/evidence; only PO approves verdict."* Mọi verdict `PASS` ở trên là **verdict kỹ thuật của bước xác minh**, không phải verdict nghiệm thu sản phẩm. Chỉ **PO** mới có quyền chuyển trạng thái sang `ACCEPTED`.

---

## 12. TỆP ĐÃ TẠO / CHỈNH SỬA TRONG BƯỚC NÀY

| Tệp | Loại | Mô tả |
|---|---|---|
| `docs/implementation/student-dossier/reports/SYS-REF-02/01_VERIFICATION_REPORT.md` | **Tạo mới** | Báo cáo xác minh này (tiếng Việt, theo house style của các báo cáo SYS-REF-03) |
| `docs/implementation/student-dossier/reports/SYS-REF-02/IMPLEMENTATION_STATUS.md` | **Bổ sung** | Thêm mục *"KET QUA XAC MINH 04/11/2026"* ở cuối file — trỏ tới báo cáo mới và liệt kê các sai lệch D1–D9 + bug BUG-01…BUG-05. **Không xoá hay sửa nội dung gốc.** |
| `docs/implementation/student-dossier/03_SPRINT_PLAN_AND_DEPENDENCIES.md` | **Sửa 1 dòng** | Dòng `SYS-REF-02` trong bảng "10. Status Tracker": `BACKLOG` → `IN_QA`. Các dòng khác **không đụng tới**. |
| `tmp/round2/ref02/tsc-noemit.log` | **Tạo mới** | Output `npx tsc --noEmit` (rỗng) |
| `tmp/round2/ref02/tsc-noemit.exitcode.txt` | Tạo mới | Exit code `0` |
| `tmp/round2/ref02/dotnet-test-masterdata.log` | Tạo mới | Kết quả `dotnet test --filter ~MasterData` |
| `tmp/round2/ref02/dotnet-test-masterdata.exitcode.txt` | Tạo mới | Exit code |
| `tmp/round2/ref02/dotnet-test-masterdata-verbose.log` | Tạo mới | Danh sách tên test chi tiết |
| `tmp/round2/ref02/dotnet-test-referencedata.log` | Tạo mới | Kết quả filter `~ReferenceData` (không khớp test nào) |
| `tmp/round2/ref02/dotnet-test-item-catalog.log` | Tạo mới | Kết quả filter Item/Catalog (42 test) |
| `tmp/round2/ref02/sp-catalog-getpaged.sql` | Tạo mới | Dump định nghĩa SP từ `sys.sql_modules` (read-only) |
| `tmp/round2/ref02/sp-item-getpaged.sql` | Tạo mới | Dump định nghĩa SP từ `sys.sql_modules` (read-only) |

**Không sửa:** bất kỳ file backend/frontend nào; bất kỳ file trong `database/migrations/`; bất kỳ file thuộc `reports/SYS-REF-03/`.
