# Quản trị tài khoản — Đợt 2: Ma trận phân quyền 3 lớp — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Trang `/admin/access-matrix` xem và chỉnh quyền theo dạng ma trận nhóm × quyền (tab Quyền chức năng, Quyền nghiệp vụ) và người dùng × nhóm với phạm vi dữ liệu (tab Phạm vi dữ liệu).

**Architecture:** Đọc qua 3 SP mới (một lần tải toàn bộ quyền + nhóm + grant; phạm vi phân trang theo người dùng, membership trả dạng JSON; danh sách người đang có một quyền). Ghi: một endpoint lưu lô thay đổi `{groupId, permissionId, granted}` có kiểm `RowVersion` từng nhóm (chạm `UpdatedAtUtc` của nhóm để version đổi), dùng lại luật chống leo thang `identity.*`. Membership + phạm vi dùng lại API thành viên nhóm hiện có.

**Tech Stack:** .NET 10, EF Core, Dapper SP, xUnit; React 18 + TanStack Query + Tailwind.

**Spec:** `docs/superpowers/specs/2026-11-27-account-admin-design.md` §5.5 (+ §5.3 quy tắc an toàn).

## Global Constraints
- Migration `database/migrations/20261127_0069_IdentityAccessMatrix.sql`, idempotent, chạy 2 lần; `sqlcmd ... -f 65001 -I` (chạy từ thư mục chứa file — đường dẫn `C:/Users/...` bị sqlcmd hiểu nhầm `/U`).
- Phân loại: action ∈ {view, create, edit, delete, manage, assign, config} → `Functional`; còn lại → `Business`. Suy trong SP, không thêm cột.
- Nhóm hiển thị: Phân hệ = tên module registry của tính năng được ánh xạ đầu tiên (theo `OrderIndex`, tên), nếu chưa ánh xạ thì `Identity_Permissions.Module`; tính năng chưa ánh xạ → "Khác".
- `ADMINISTRATORS` chỉ đọc (mọi quyền). `ALL_STAFF` sửa được, cảnh báo áp dụng cho mọi nhân viên. Mã `identity.*` chỉ admin (DB) sửa.
- Quyền: xem ma trận `identity.group.view` + `identity.permission.view`; lưu tick `identity.permission.assign` (Global, như `UpdatePermissionsAsync`); thành viên/phạm vi `identity.group.assign` (API có sẵn).
- Không commit.

## Review Focus
1. Hai người cùng lưu ma trận cho cùng nhóm → người sau nhận 409, không ghi đè im lặng. Test ở Task 2.
2. Non-admin gửi thay đổi có mã `identity.*` lẫn mã thường → toàn bộ lô bị từ chối (không lưu một phần). Test ở Task 2.
3. Lô chứa nhóm `ADMINISTRATORS` hoặc permission/group không tồn tại → 400, không lưu gì. Test ở Task 2.
4. Tick rồi bỏ tick cùng ô trước khi lưu → không gửi thay đổi thừa (diff phía client). Test ở Task 3 (`computeChanges`).
5. Người chỉ có `identity.group.view` theo pháp nhân mở tab phạm vi → SP vẫn trả (any-scope) nhưng nút lưu ẩn nếu thiếu `identity.permission.assign`. Kiểm ở trình duyệt.

---

### Task 1: Migration 0069 + đọc
**Files:** Create migration; `Application/Modules/Identity/AccessMatrix/AccessMatrixDtos.cs`, `IAccessMatrixServices.cs`; `Infrastructure/.../ReadServices/AccessMatrixReadService.Sp.cs`; Test `Tests/Integration/AccessMatrixSqlIntegrationTests.cs`.
**Produces:**
- `sp_Identity_AccessMatrix_Get(@CurrentUserId)` → 3 tập: permissions (`PermissionId, Code, Name, Description, Module, ModuleName, FeatureId, FeatureName, ActionCode, Category, IsIdentity`), groups (`Id, Code, Name, ScopeType, IsSystem, IsActive, MemberCount, RowVersion`), grants (`UserGroupId, PermissionId`). Fail-closed thiếu `identity.group.view` hoặc `identity.permission.view` (any scope).
- `sp_Identity_AccessMatrix_GetMemberships(@SearchTerm, @UserGroupId, @PageNumber, @PageSize, @CurrentUserId, @TotalCount OUT)` → user (`UserId, Username, FullName, IsActive, EmployeeCode, MembershipsJson`); JSON phần tử `{membershipId, userGroupId, scopeType, scopeLegalEntityId, scopeLegalEntityName, scopeBusinessUnitId, scopeBusinessUnitName, scopeBranchId, scopeBranchName}`. Fail-closed thiếu `identity.group.view`.
- `sp_Identity_Permission_GetHolders(@PermissionId, @CurrentUserId)` → `UserId, Username, FullName, IsActive, GroupName, ScopeType, ScopeName` (+ admin qua ADMINISTRATORS). Fail-closed thiếu `identity.permission.view`.
- [ ] Test SQL: phân loại `hrm.offboarding.approve`=Business, `identity.user.view`=Functional; grant thử hiện trong tập 3; membership JSON có tên pháp nhân; holders chứa user thử; CurrentUserId NULL → rỗng.
- [ ] Viết migration, chạy 2 lần; test PASS.

### Task 2: Lưu ma trận
**Files:** Create `Application/Modules/Identity/AccessMatrix/AccessMatrixWriteService.cs`, `Api/Controllers/AccessMatrixController.cs`; Test `Tests/Application/AccessMatrixWriteServiceTests.cs`.
**Produces:** `PUT /api/v1/identity/access-matrix` `SaveAccessMatrixRequest{Changes: List<{UserGroupId, PermissionId, Granted}>, GroupVersions: List<{UserGroupId, RowVersionBase64}>}` → `Result<SaveAccessMatrixResult{Added, Removed}>`. GET `/` (ma trận), GET `/memberships`, GET `/permissions/{id}/holders`.
Luật: thiếu quyền → `FORBIDDEN`; rỗng hoặc > 5000 thay đổi → `VALIDATION_ERROR`; nhóm/quyền không tồn tại → `NOT_FOUND`; có `ADMINISTRATORS` → `CANNOT_MODIFY_ADMIN_PERMISSIONS`; thiếu version hoặc lệch → `CONCURRENCY_CONFLICT` (409); thay đổi chạm mã `identity.*` mà không phải admin → `FORBIDDEN`; mọi thứ hoặc không gì cả; `MarkUpdated()` mỗi nhóm bị chạm; xóa cache quyền thành viên các nhóm đó. Thay đổi "thêm" đã có / "bỏ" không có → bỏ qua (idempotent).
- [ ] Test: `Save_AddsAndRemoves_InvalidatesMembers`, `Save_StaleVersion_Conflict_NothingSaved`, `Save_IdentityChange_ByNonAdmin_Forbidden_NothingSaved`, `Save_AdministratorsGroup_Rejected`, `Save_UnknownPermission_NotFound`, `Save_Idempotent_NoOpChanges`, `Save_TouchesGroup_SoVersionChanges`.
- [ ] Cài đặt; test PASS; wiring test policy.

### Task 3: Frontend
**Files:** Create `frontend/src/features/identity/access-matrix/{api.ts, matrixModel.ts, matrixModel.test.ts, AccessMatrixPage.tsx, PermissionMatrixGrid.tsx, ScopeMatrixGrid.tsx, PermissionHoldersModal.tsx, MembershipEditorModal.tsx}`; Modify `App.tsx` (route `admin/access-matrix`, `RequireAuth identity.group.view`), `navigation.tsx` (mục "Ma trận phân quyền").
- `matrixModel.ts`: `groupRows(perms, category, filters) → ModuleBlock[]`, `computeChanges(original: Set<string>, current: Set<string>) → Change[]` (khóa `${groupId}|${permissionId}`), `isLocked(perm, group, isAdmin) → reason|null`.
- Grid: cột đầu dính, header nhóm dính, ô checkbox; dòng phân hệ có ô "chọn cả cụm" theo nhóm; bộ chọn cột nhóm (lưu localStorage); thanh lưu nổi đáy khi có thay đổi; 409 → banner "Tải lại".
- [ ] `matrixModel.test.ts`: phân loại/gom nhóm, `computeChanges` bỏ tick-rồi-bỏ, khóa ô admin/identity.
- [ ] `tsc --noEmit` sạch, vitest PASS.

### Task 4: Kiểm tra trình duyệt + review
- [ ] Build API mới (artifacts riêng), cập nhật launch `backend-api-accounts`; kiểm: tick/bỏ tick lưu được, 409 khi version cũ, tab phạm vi thêm/gỡ membership, 375px không cuộn ngang trang (lưới cuộn trong khung).
- [ ] Reviewer độc lập; sửa Critical/Important.
