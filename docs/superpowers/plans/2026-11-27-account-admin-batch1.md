# Quản trị tài khoản — Đợt 1: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Admin tạo / khóa / mở / đặt lại mật khẩu tài khoản, gắn tài khoản với hồ sơ nhân sự (vào `ALL_STAFF` ngay), tạo hàng loạt; người dùng đổi mật khẩu (bắt buộc ở lần đầu, thực thi ở backend).

**Architecture:** Identity sở hữu `Identity_Users` + dịch vụ tài khoản; HRM sở hữu `Hrm_Employees.UserId/WorkEmail` qua `IEmployeeAccountLinkService`. Ghi bằng EF Core, đọc bằng SP (`ISpExecutor`). Khóa tài khoản đi qua một cửa `IUserAccountLockService` (cả admin lẫn HRM).

**Tech Stack:** .NET 10, EF Core, Dapper SP, xUnit + Moq + EF InMemory (+ SQL integration `[DatabaseFact]`), React 18 + TanStack Query + Tailwind.

**Spec:** `docs/superpowers/specs/2026-11-27-account-admin-design.md` (§5.1–5.4, §6)

## Global Constraints

- Migration `database/migrations/20261127_0068_IdentityAccountAdmin.sql` (đổi số nếu phiên khác đã dùng 0068), idempotent; chạy `sqlcmd -S localhost -d ShdOneErpDb -E -C -f 65001 -I -i <file>` 2 lần.
- GET nghiệp vụ chỉ qua SP; sort whitelist; `@TotalCount OUTPUT`; fail-closed khi `@CurrentUserId` NULL / bị khóa / không có quyền Global.
- `identity.user.*` chỉ hiệu lực ở phạm vi Global (admin hoặc `HasGlobalPermissionAsync`); thiếu → `FORBIDDEN` (403).
- Chính sách mật khẩu = `BootstrapAdminRequestValidator`: ≥ 12, hoa, thường, số, ký tự đặc biệt. Mật khẩu tạm 16 ký tự, chỉ trả 1 lần, không log / audit giá trị.
- Khóa tạm: 5 lần sai → 15 phút.
- Không commit (PO chưa cho). Không revert thay đổi HRM E5 (thư mục `Modules/Hrm` đang untracked). Không đụng dữ liệu SHD260001 / SHD260002.
- Mã lỗi → HTTP theo `ApiControllerBase.FromResult`: dùng `FORBIDDEN` (403), `NOT_FOUND`, `CONCURRENCY_CONFLICT` (409); thêm `CONFLICT` → 409.

## Review Focus

1. Tài khoản bị khóa vẫn còn access token 1h → mọi API phải chặn ngay (cache quyền bị xóa, SP quyền trả rỗng). Test: lock gọi `InvalidateUser` + thu hồi refresh token.
2. Non-admin có `identity.group.assign` tự thêm mình vào nhóm có mã `identity.*` → phải `FORBIDDEN`. Test ở Task 3.
3. Gắn hồ sơ đã có tài khoản khác / hồ sơ đã nghỉ / đã xóa → từ chối, không ghi đè. Test ở Task 3.
4. Đặt lại mật khẩu của admin bởi người không phải admin → `FORBIDDEN`. Test ở Task 3.
5. Phiên `pwd_change_required` gọi API khác ngoài allowlist → 403 `PASSWORD_CHANGE_REQUIRED`; frontend đưa về `/change-password`. Test ở Task 4.

---

### Task 1: Migration 0068

**Files:** Create `database/migrations/20261127_0068_IdentityAccountAdmin.sql`; Test `backend/ShdOneErp.Tests/Integration/UserAccountSqlIntegrationTests.cs`

**Produces (SP contracts):**
- Cột: `Hrm_Employees.WorkEmail NVARCHAR(100) NULL` + `IX_Hrm_Employees_WorkEmail`; `Identity_Users`: `LockedAtUtc DATETIME2 NULL`, `LockReason NVARCHAR(250) NULL`, `LockSource NVARCHAR(30) NULL`, `PasswordChangedAtUtc DATETIME2 NULL`, `FailedLoginCount INT NOT NULL DEFAULT 0`, `LockoutEndUtc DATETIME2 NULL`, `CreatedByUserId UNIQUEIDENTIFIER NULL`. Backfill `LockSource='Hrm'` cho user `IsActive=0` chưa có nguồn.
- Quyền (MERGE): `identity.user.manage` "Quản trị tài khoản (khóa, mở, đặt lại mật khẩu)", Module `Identity`.
- `fn_Identity_HasGlobalPermission(@UserId, @Code)` inline TVF → `HasPermission BIT` (admin hoặc grant nhóm Global, user đang hoạt động).
- `sp_Identity_User_GetPaged(@SearchTerm, @Status ['Active'|'Locked'|'MustChangePassword'], @HasEmployee BIT, @UserGroupId, @SortBy ['Username','FullName','Email','LastLoginAtUtc','CreatedAtUtc'], @SortOrder, @PageNumber, @PageSize≤200, @CurrentUserId, @TotalCount OUT)` → `Id, Username, Email, FullName, PhoneNumber, IsActive, MustChangePassword, HasPassword, LastLoginAtUtc, LockedAtUtc, LockReason, LockSource, CreatedAtUtc, EmployeeCount, PrimaryEmployeeId, PrimaryEmployeeCode, PrimaryEmployeeName, GroupNames`. Tìm theo username/email/họ tên/mã NV. Fail-closed thiếu `identity.user.view` Global.
- `sp_Identity_User_GetById(@Id, @CurrentUserId)` → 3 tập: (1) user + `RowVersion`; (2) hồ sơ gắn `EmployeeId, EmployeeCode, FullName, LegalEntityName, Status, WorkEmail`; (3) membership `MembershipId, UserGroupId, GroupCode, GroupName, ScopeType, ScopeLegalEntityId/Name, ScopeBusinessUnitId/Name, ScopeBranchId/Name`.
- `sp_Identity_User_Lookup(@SearchTerm, @Top=20, @CurrentUserId)` → user đang hoạt động `Id, Username, FullName, Email, EmployeeCode`. Fail-closed nếu không có `identity.user.view` lẫn `identity.group.assign` (bất kỳ scope).
- `sp_Identity_User_GetBulkCandidates(@SearchTerm, @LegalEntityId, @PageNumber, @PageSize, @CurrentUserId, @TotalCount OUT)` → hồ sơ `IsDeleted=0`, `Status<>'Resigned'`, `UserId IS NULL`: `EmployeeId, EmployeeCode, FullName, LegalEntityName, JobTitle, Status, WorkEmail, EmailInUse BIT, UsernameInUse BIT`. Fail-closed thiếu `identity.user.create` Global.
- `sp_Hrm_Employee_GetAccountInfo(@EmployeeId)` → `EmployeeId, EmployeeCode, LegalEntityId, WorkEmail, UserId, Username, UserEmail, IsUserActive, LockSource`.

- [ ] Viết `UserAccountSqlIntegrationTests.UserAccount_ReadProcedures_OnSqlServer` theo mẫu `EmailQueueSqlIntegrationTests` (giao dịch + rollback, tag ngẫu nhiên): tạo 2 user thử (1 khóa), 1 hồ sơ thử chưa gắn có WorkEmail. Assert: `@Status='Locked'` + `SearchTerm=tag` → TotalCount 1; `SortBy='Username; DROP'` không lỗi; `@CurrentUserId=NULL` → 0 dòng; user thường không quyền → 0 dòng; bulk candidates chứa hồ sơ thử với `EmailInUse=0`; GetById trả đủ 3 tập.
- [ ] Viết migration; chạy 2 lần → không lỗi.
- [ ] `dotnet test --filter UserAccountSqlIntegrationTests` → PASS.

### Task 2: Domain — User, Employee

**Files:** Modify `ShdOneErp.Domain/Entities/Identity/IdentityEntities.cs`, `ShdOneErp.Domain/Entities/Hrm/Employee.cs`, `ShdOneErp.Infrastructure/Persistence/Configurations/Configurations.cs` (map cột mới) + config Employee; Test `ShdOneErp.Tests/Domain/UserAccountEntityTests.cs`

**Produces:**
- `public static class UserLockSources { Admin = "Admin"; Hrm = "Hrm"; }`
- `User`: props `LockedAtUtc, LockReason, LockSource, PasswordChangedAtUtc, FailedLoginCount, LockoutEndUtc, CreatedByUserId`; `const int MaxFailedLogins = 5; LockoutMinutes = 15`; `bool HasPassword`; `void Lock(string reason, string source, DateTime nowUtc)`; `bool Unlock(string source)` (nguồn `Hrm` không mở khóa `LockSource=Admin` → false); `void SetTemporaryPassword(string hash, DateTime nowUtc)` (MustChange=1); `SetPassword(hash)` thêm `PasswordChangedAtUtc`; `void UpdateAccount(string email, string fullName, string? phone)`; `bool IsTemporarilyLockedOut(DateTime nowUtc)`; `void RegisterFailedLogin(DateTime nowUtc)`; `void RegisterSuccessfulLogin(DateTime nowUtc)`; `void SetCreatedBy(Guid? userId)`.
- `Employee`: `string? WorkEmail`; `void SetWorkEmail(string? email)` (trim, lower, ≤100, phải có `@`, rỗng → null; sai → `BusinessRuleViolationException("INVALID_WORK_EMAIL")`); `void LinkUser(Guid? userId)`.

- [ ] Test: `Lock_ThenHrmUnlock_DoesNotReopenAdminLock`, `HrmLock_ThenHrmUnlock_Reopens`, `FifthFailedLogin_LocksOutFor15Minutes`, `SuccessfulLogin_ResetsFailedCount`, `SetTemporaryPassword_SetsMustChange`, `SetPassword_ClearsMustChange`, `EmptyHash_HasPasswordFalse`, `SetWorkEmail_NormalizesAndRejectsInvalid`.
- [ ] Cài đặt; `dotnet test --filter UserAccountEntityTests` → PASS; `dotnet build` 0 lỗi.

### Task 3: Dịch vụ tài khoản + API `/api/v1/identity/users`

**Files:** Create `ShdOneErp.Application/Modules/Identity/Accounts/{UserAccountDtos.cs, IUserAccountServices.cs, UserAccountWriteService.cs, UserAccountLockService.cs, IdentityAdminGuard.cs, TemporaryPassword.cs, UserAccountValidators.cs}`, `ShdOneErp.Application/Modules/Hrm/Accounts/{IEmployeeAccountLinkService.cs, EmployeeAccountLinkService.cs}`, `ShdOneErp.Infrastructure/Persistence/StoredProcedures/ReadServices/UserAccountReadService.Sp.cs`, `ShdOneErp.Api/Controllers/UsersController.cs`; Modify `UserGroupWriteService.cs` (chặn leo thang), `ApiControllerBase.cs` (`CONFLICT`→409), DI. Test `ShdOneErp.Tests/Application/UserAccountServiceTests.cs`, `UserGroupEscalationTests.cs`.

**Interfaces (Produces):**
- `IIdentityAdminGuard`: `Task<bool> IsAdministratorAsync(Guid userId, ct)` (DB, nhóm `ADMINISTRATORS` đang hoạt động); `Task<bool> HasGlobalAsync(string code, ct)` (người hiện tại: admin DB hoặc `HasGlobalPermissionAsync`).
- `IUserAccountLockService`: `Task LockAsync(User user, string reason, string source, ct)` (gọi `User.Lock`, thu hồi refresh token đang hiệu lực, `InvalidateUser`; không SaveChanges); `Task<bool> LockForHrmAsync(Guid userId, Guid leavingEmployeeId, string reason, ct)` (bỏ qua nếu còn hồ sơ khác gắn user, chưa xóa, `Status<>'Resigned'`); `Task<bool> UnlockForHrmAsync(Guid userId, ct)`.
- `IEmployeeAccountLinkService`: `Task<Result> LinkAsync(Guid employeeId, Guid userId, ct)` (hồ sơ tồn tại, chưa xóa, chưa nghỉ, `UserId` null hoặc = userId; sau đó đảm bảo `ALL_STAFF`); `Task<Result> UnlinkAsync(Guid employeeId, ct)` (gỡ `ALL_STAFF` nếu user không còn hồ sơ nào); `Task<Result> SetWorkEmailAsync(Guid employeeId, string? email, ct)` (không trùng hồ sơ khác chưa xóa + chưa nghỉ → `CONFLICT`). Không SaveChanges trong Link/Unlink (caller lưu); SetWorkEmail tự lưu.
- `IUserAccountReadService`: `GetPagedAsync(UserAccountFilterQuery)`, `GetByIdAsync(Guid)` → `UserAccountDetailDto?`, `LookupAsync(string?, int)`, `GetBulkCandidatesAsync(BulkCandidateQuery)`.
- `IUserAccountWriteService`: `CreateAsync(CreateUserAccountRequest)` → `Result<CreateUserAccountResult{UserId, TemporaryPassword?}>`; `UpdateAsync(Guid, UpdateUserAccountRequest{Email, FullName, PhoneNumber, RowVersionBase64})`; `LockAsync(Guid, LockUserRequest{Reason})`; `UnlockAsync(Guid)`; `ResetPasswordAsync(Guid)` → `Result<string>`; `SetEmployeeLinksAsync(Guid, SetEmployeeLinksRequest{EmployeeIds})`; `BulkCreateAsync(BulkCreateAccountsRequest{EmployeeIds})` → `Result<List<BulkCreateRowResult{EmployeeId, EmployeeCode, Status:"Created"|"Skipped", UserId?, Reason?}>>`.
- `CreateUserAccountRequest`: `Username, Email, FullName, PhoneNumber?, EmployeeId?, PasswordMode ("Temporary"|"None"), InitialGroups: List<{UserGroupId, ScopeLegalEntityId?, ScopeBusinessUnitId?, ScopeBranchId?}>`.
- Endpoints (policy ở controller, Global ở service): `GET /` view · `GET /{id}` view · `GET /lookup` (Authorize; SP tự fail-closed) · `GET /bulk-candidates` create · `POST /` create · `POST /bulk-create` create · `PUT /{id}` edit · `PUT /{id}/employee-links` edit · `POST /{id}/lock|unlock|reset-password` manage.
- Quy tắc: không tự khóa (`CANNOT_LOCK_SELF`); không khóa admin cuối (`CANNOT_LOCK_LAST_ADMIN`); thao tác lên admin (khóa/reset/sửa email) cần người gọi là admin; username/email trùng → `CONFLICT`. Audit qua `IAuditLogService` (Action `USER_CREATED|USER_UPDATED|USER_LOCKED|USER_UNLOCKED|USER_PASSWORD_RESET|USER_EMPLOYEE_LINKED|USER_EMPLOYEE_UNLINKED`, không chứa mật khẩu). Bulk: username = mã NV chữ thường, email = WorkEmail, không mật khẩu; bỏ qua + lý do khi thiếu WorkEmail / email hoặc username đã dùng / hồ sơ đã có tài khoản.
- `UserGroupWriteService`: `AssignMemberAsync` → nếu nhóm là `ADMINISTRATORS` hoặc có mã `identity.*` mà người gọi không là admin (DB) → `FORBIDDEN`; `UpdatePermissionsAsync` → nếu tập thay đổi chứa mã `identity.*` mà người gọi không là admin → `FORBIDDEN`.

- [ ] Test (`UserAccountServiceTests`): `Create_WithTemporaryPassword_ReturnsOnce_AndStoresHashOnly`, `Create_DuplicateUsername_Conflict`, `Create_WithEmployee_LinksAndAddsAllStaff`, `ScopedGrantOnly_Forbidden`, `Lock_Self_Rejected`, `Lock_LastAdmin_Rejected`, `Lock_RevokesRefreshTokens_AndInvalidatesCache`, `ResetPassword_OfAdmin_ByNonAdmin_Forbidden`, `ResetPassword_SetsMustChange_AndRevokesTokens`, `Link_EmployeeLinkedToOtherUser_Conflict`, `Link_ResignedEmployee_Rejected`, `Unlink_LastEmployee_RemovesAllStaff`, `BulkCreate_SkipsMissingWorkEmail_AndDuplicateEmail`, `LockForHrm_OtherLinkedEmployeeActive_Skips`, `UnlockForHrm_AdminLock_NotReopened`, `Update_StaleRowVersion_Conflict`.
- [ ] Test (`UserGroupEscalationTests`): `NonAdmin_AddMemberToGroupWithIdentityPermission_Forbidden`, `NonAdmin_GrantIdentityPermission_Forbidden`, `NonAdmin_GrantBusinessPermission_Allowed`.
- [ ] Cài đặt; `dotnet test --filter "UserAccountServiceTests|UserGroupEscalationTests|UserGroupServiceTests"` → PASS.

### Task 4: Đăng nhập, đổi mật khẩu, chặn khi phải đổi

**Files:** Modify `ShdOneErp.Infrastructure/Services/AuthService.cs`, `IAuthService.cs`, `AuthDtos.cs`, `AuthValidators.cs`, `ITokenService` + `TokenService.cs` (thêm `bool passwordChangeRequired = false` → claim `pwd_change_required=true`), `AuthController.cs`, `Program.cs` (đăng ký middleware sau `UseAuthentication`); Create `ShdOneErp.Api/Authorization/PasswordChangeRequiredMiddleware.cs`. Test `ShdOneErp.Tests/Application/AuthAccountFlowTests.cs`, `ShdOneErp.Tests/Api/PasswordChangeRequiredMiddlewareTests.cs`.

**Produces:** `POST /api/v1/auth/change-password` `ChangePasswordRequest{CurrentPassword, NewPassword}` → `LoginResponse` (token mới, thu hồi refresh token cũ). Login: `ACCOUNT_TEMPORARILY_LOCKED` (kèm giờ mở), `PASSWORD_LOGIN_NOT_AVAILABLE` ("Tài khoản này đăng nhập bằng SSO"), sai MK đếm lần. Allowlist middleware: `/api/v1/auth/me`, `/api/v1/auth/change-password`, `/api/v1/auth/logout`, `/api/v1/auth/refresh-token`; còn lại 403 `{success:false, error:{code:"PASSWORD_CHANGE_REQUIRED"}}`.

- [ ] Test: `Login_FiveWrongPasswords_TemporarilyLocked`, `Login_UserWithoutPassword_Refused`, `Login_MustChange_TokenHasClaim`, `ChangePassword_WrongCurrent_Fails`, `ChangePassword_Weak_FailsValidation`, `ChangePassword_ClearsFlag_RevokesOtherTokens`; middleware: `Blocked_WhenClaimPresent_OnBusinessPath`, `Allowed_OnChangePasswordPath`, `Allowed_WhenNoClaim`.
- [ ] Cài đặt; chạy test → PASS.

### Task 5: Nối HRM — WorkEmail + khóa dùng chung

**Files:** Modify `Hrm/Services/EmployeeWriteService.cs:~1035`, `Hrm/Services/HrmScheduledStatusService.cs:~99`, `Hrm/Offboarding/OffboardingService.cs:~592` (thay `SetActive` bằng `IUserAccountLockService.LockForHrmAsync / UnlockForHrmAsync`; constructor nhận tham số tùy chọn để không vỡ test cũ); Create `ShdOneErp.Api/Controllers/EmployeeAccountController.cs` (`GET api/v1/hrm/employees/{id}/account` — `hrm.employee.view` + kiểm scope pháp nhân; `PUT api/v1/hrm/employees/{id}/work-email` — `hrm.employee.edit` + scope).

- [ ] Test (thêm vào `UserAccountServiceTests` hoặc file HRM mới `HrmAccountLockTests.cs`): `HrmTerminate_AccountLinkedToAnotherActiveEmployee_StaysActive`, `OffboardingCancel_DoesNotReopenAdminLockedAccount`.
- [ ] Chạy toàn bộ `dotnet test` → PASS (kể cả test HRM E5 hiện có).

### Task 6: Frontend

**Files:** Create `frontend/src/features/identity/accounts/{api.ts, UserAccountsPage.tsx, UserAccountDrawer.tsx, CreateUserAccountDrawer.tsx, BulkCreateAccountsDrawer.tsx, TemporaryPasswordModal.tsx, UserPicker.tsx, accountStatus.ts, accountStatus.test.ts}`, `frontend/src/pages/ChangePasswordPage.tsx`, `frontend/src/features/hrm-profile/components/EmployeeAccountInfo.tsx`; Modify `App.tsx` (route `admin/users` · `RequireAuth identity.user.view`; `/change-password`), `components/layout/navigation.tsx` (mục "Tài khoản người dùng", icon `UserCog`, trước "Nhóm quyền & phạm vi"), `UserGroupMembersDrawer.tsx` (ô GUID → `UserPicker`), `EmployeeProfilePage.tsx:239` (dùng `EmployeeAccountInfo`), xử lý `mustChangePassword` + lỗi `PASSWORD_CHANGE_REQUIRED` → `/change-password` (store/apiClient/RequireAuth).

- `accountStatus.ts`: `deriveAccountStatus(u) → 'Locked'|'MustChangePassword'|'Active'` + nhãn VN + tone; `accountStatus.test.ts` kiểm 3 trường hợp.
- Trang theo mẫu `EmailQueuePage`: `PageContainer compact`, toolbar 1 hàng (tìm, tab trạng thái, có/chưa gắn hồ sơ, nút Tạo tài khoản / Tạo hàng loạt), `HrmDataTable` + `ServerPagination`, `StatusBadge`; drawer chi tiết (tab Thông tin · Hồ sơ nhân sự · Nhóm & phạm vi); `ConfirmDialog` cho khóa / đặt lại MK; modal mật khẩu tạm có nút sao chép.

- [ ] `npx tsc --noEmit` sạch; `npx vitest run src/features/identity` PASS; lint sạch cho file mới.

### Task 7: Kiểm tra trên trình duyệt

- [ ] Build API mới (cấu hình `backend-api` hoặc build lại vào thư mục preview 3199), mở frontend; PO tự đăng nhập admin trong khung trình duyệt.
- [ ] Hỏi PO trước khi tạo dữ liệu thử: 2 hồ sơ *TEST Nhân viên*, *TEST Quản lý* (không dùng SHD260001/2) + 2 tài khoản.
- [ ] Kiểm: tạo tài khoản, mật khẩu tạm, khóa / mở, gắn hồ sơ (vào ALL_STAFF ngay), tạo hàng loạt, chọn user trong drawer nhóm; viewport 1280×540, 1440×800, 900×600, 375×812 không cuộn ngang trang.
- [ ] PO đăng nhập tài khoản thử → bị buộc đổi mật khẩu → thấy đúng menu theo quyền.
