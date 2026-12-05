# Đợt 3 — SSO Microsoft + Google Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Đăng nhập bằng Microsoft Entra ID / Google Workspace (OIDC, backend xử lý), song song mật khẩu; khớp tài khoản theo `ExternalLogin` → `WorkEmail` hồ sơ; tự liên kết khi đang đăng nhập; admin gỡ liên kết.

**Architecture:** Backend làm OIDC authorization-code + PKCE: `start` lưu state/nonce/verifier trong `IMemoryCache` (10 phút, dùng 1 lần) → nhà cung cấp → `callback` đổi code, kiểm id_token bằng JWKS từ discovery (tự tải bằng `HttpClient`, không thêm package) → luật khớp (Application, test được bằng EF InMemory) → mã dùng 1 lần 60s → redirect `FrontendCallbackUrl#code=` → `POST /auth/sso/exchange` trả token như đăng nhập mật khẩu.

**Tech Stack:** .NET 10, EF Core 8, `Microsoft.IdentityModel.Tokens` 7.3.1 (đã có qua `System.IdentityModel.Tokens.Jwt`), React + TanStack Query.

**Spec:** `docs/superpowers/specs/2026-11-27-account-admin-design.md` §5.6 (cùng §5.3 quy tắc an toàn).

## Global Constraints

- Rule 10: migration viết tay idempotent `20261127_0070_IdentitySso.sql`, chạy `sqlcmd ... -f 65001 -I` 2 lần.
- Rule 15: GET nghiệp vụ qua SP (`sp_Identity_User_GetById` thêm result set liên kết SSO; `sp_Identity_User_GetPaged` thêm `HasSso`).
- Secret không vào repo: `Authentication:Sso:{Microsoft|Google}:ClientSecret` qua user-secrets / biến môi trường; `appsettings.json` để trống, `Enabled=false`.
- Không commit; không đụng thay đổi HRM E5; không sửa SHD260001/SHD260002.
- Build/test với `--artifacts-path <scratchpad>/artifacts6` (bin repo đang bị khóa).
- Phiên SSO không mang `pwd_change_required`, kể cả khi làm mới token.

## Review Focus

1. Tài khoản bị khóa (`IsActive=0`, kể cả `LockSource=Hrm`) đăng nhập SSO — phải bị từ chối ở cả bước 1 (đã liên kết) và bước 2 (hồ sơ gắn user), không mở khóa, không tạo user mới.
2. `state` / mã đổi token dùng lại lần 2 hoặc quá hạn → từ chối (chống replay); state của nhà cung cấp A dùng cho callback B → từ chối.
3. id_token: chữ ký sai, `aud` khác, `nonce` khác, hết hạn, issuer khác, Microsoft `tid` ngoài danh sách, Google `hd` ngoài danh sách / `email_verified=false` → từ chối.
4. Chiếm tài khoản: email trùng `Identity_Users.Email` nhưng không có hồ sơ → không liên kết; hồ sơ gắn admin → không tự liên kết; subject đã gắn user khác khi tự liên kết → từ chối.
5. Làm mới token của phiên SSO cho user có `MustChangePassword=1` → không gắn claim `pwd_change_required`.

---

### Task 1: Dữ liệu — `Identity_UserExternalLogins` + `LoginMethod` trên refresh token

**Files:** Create `database/migrations/20261127_0070_IdentitySso.sql`; Modify `IdentityEntities.cs`, `Configurations.cs`, `IShdOneErpDbContext.cs`, `ShdOneErpDbContext.cs`; Test `Tests/Domain/UserExternalLoginTests.cs`.

**Interfaces — Produces:**
- `SsoProviders { const Microsoft="Microsoft", Google="Google"; static bool IsKnown(string) }` (Domain, Identity).
- `UserExternalLogin(Guid userId, string provider, string providerSubject, string? emailAtLink, DateTime nowUtc)`; props `Id, UserId, Provider, ProviderSubject, EmailAtLink, LinkedAtUtc, LastUsedAtUtc`; `MarkUsed(DateTime)`. Ctor ném `BusinessRuleViolationException("INVALID_SSO_PROVIDER")` khi provider lạ / subject rỗng.
- `RefreshToken(Guid userId, string tokenHash, DateTime expiresAtUtc, string loginMethod = LoginMethods.Password)`; `LoginMethods { Password, Sso }`.
- `DbSet<UserExternalLogin> UserExternalLogins`.
- Migration: bảng (FK Users, unique `(Provider, ProviderSubject)`, index `UserId`), cột `Identity_RefreshTokens.LoginMethod NVARCHAR(20) NULL`; `CREATE OR ALTER` `sp_Identity_User_GetPaged` (+`HasSso`) và `sp_Identity_User_GetById` (+ result set 4: `Id, Provider, EmailAtLink, LinkedAtUtc, LastUsedAtUtc`).

- [ ] Test domain: provider lạ ném lỗi; `MarkUsed` đặt `LastUsedAtUtc`. RED → implement → GREEN.
- [ ] Migration chạy 2 lần sạch; SQL integration test đọc `GetById` có result set 4 (rollback).

### Task 2: OIDC client — discovery, JWKS, đổi code, kiểm id_token

**Files:** Create `Infrastructure/Authentication/Sso/SsoOptions.cs`, `OidcProviderClient.cs`; Test `Tests/Infrastructure/OidcProviderClientTests.cs` (nhà cung cấp giả: `HttpMessageHandler` phục vụ discovery/JWKS/token, khóa RSA test).

**Interfaces — Produces:**
- `SsoOptions` bind `Authentication:Sso`: `FrontendCallbackUrl`, `ApiBaseUrl?`, `Microsoft {Enabled, TenantId, ClientId, ClientSecret, AllowedTenantIds[]}`, `Google {Enabled, ClientId, ClientSecret, AllowedHostedDomains[]}`; `bool IsEnabled(provider)` = Enabled && ClientId && ClientSecret && (Microsoft: có tenant cho phép; Google: có domain cho phép).
- `IOidcProviderClient`: `Task<string> BuildAuthorizationUrlAsync(string provider, string redirectUri, string state, string nonce, string codeChallenge, ct)`; `Task<Result<SsoIdentity>> ExchangeCodeAsync(string provider, string code, string redirectUri, string codeVerifier, string expectedNonce, ct)`.
- `SsoIdentity(string Provider, string Subject, string? Email)` (Application `Modules/Identity/Sso`). Microsoft subject `tid:oid`, email `email` ?? `preferred_username`; Google subject `sub`.
- Lỗi: `SSO_TOKEN_INVALID`, `SSO_TENANT_NOT_ALLOWED`, `SSO_DOMAIN_NOT_ALLOWED`, `SSO_EMAIL_NOT_VERIFIED`, `SSO_PROVIDER_ERROR`.
- Discovery + JWKS cache 12h; `kid` không có trong JWKS → tải lại 1 lần (tối thiểu 5 phút giữa 2 lần). Issuer chứa `{tenantid}` → thay bằng `tid` của token. ClockSkew 2 phút.

- [ ] Tests (RED trước): token hợp lệ Microsoft/Google → identity đúng; sai chữ ký, sai aud, sai nonce, hết hạn, sai issuer, tid ngoài danh sách, hd ngoài danh sách, email_verified=false → lỗi tương ứng; URL authorize có `code_challenge_method=S256`, `response_mode=query`, `nonce`, `state`.

### Task 3: Luật khớp tài khoản

**Files:** Create `Application/Modules/Identity/Sso/SsoAccountMatcher.cs`; Modify `UserAccountWriteService.cs` (tách `EnsureAllStaffAsync` thành `internal static`); Test `Tests/Application/SsoAccountMatcherTests.cs`.

**Interfaces — Produces:** `ISsoAccountMatcher.MatchAsync(SsoIdentity id, Guid? linkUserId, ct) → Result<SsoMatchResult>`; `SsoMatchResult { Guid UserId; bool Created; bool Linked }`. Có SaveChanges.

Luật (§5.6; dừng ở bước đầu khớp):
- Chế độ liên kết (`linkUserId`): user phải active; subject đã gắn user khác → `SSO_LINKED_TO_OTHER`; user đã có liên kết khác cùng provider → `SSO_PROVIDER_ALREADY_LINKED`; trùng chính nó → OK.
- B1 `ExternalLogin` → user; inactive → `USER_INACTIVE`; `MarkUsed`.
- B2 hồ sơ chưa xóa, `Status<>'Resigned'`, `WorkEmail = email`: >1 hồ sơ → `SSO_NO_MATCH`; gắn user admin → `SSO_ADMIN_MUST_LINK`; gắn user inactive → `USER_INACTIVE`; user đã có liên kết khác cùng provider → `SSO_PROVIDER_ALREADY_LINKED`; gắn user thường → liên kết; chưa gắn → tạo user không mật khẩu (username = mã NV chữ thường, email = WorkEmail; username/email đã có → `SSO_NO_MATCH` kèm thông điệp liên hệ HR), gắn hồ sơ, `ALL_STAFF`, liên kết.
- B3 còn lại (kể cả chỉ trùng `Identity_Users.Email`) → `SSO_NO_MATCH`.

- [ ] Tests (RED trước), mỗi luật 1 test, gồm Review Focus 1 và 4.

### Task 4: Luồng SSO — start / callback / exchange / link / providers / gỡ liên kết

**Files:** Create `Infrastructure/Authentication/Sso/SsoService.cs`, `Api/Controllers/SsoController.cs`; Modify `AuthService.cs` (`IssueTokensAsync(user, loginMethod)`; refresh: `pwd_change_required` chỉ khi `LoginMethod != Sso`), `IAuthService` (+`IssueSsoSessionAsync(Guid userId)`), `UserAccountWriteService` (+`RemoveExternalLoginAsync(userId, loginId)`), `UsersController` (`DELETE {id}/external-logins/{loginId}`, policy `identity.user.manage`), `PasswordChangeRequiredMiddleware` (allowlist `/auth/sso/`), `DependencyInjection.cs`, `appsettings.json`; Test `Tests/Infrastructure/SsoServiceTests.cs`, `Tests/Api/SsoApiWiringTests.cs`, bổ sung `AuthAccountFlowTests`.

**Interfaces — Produces (HTTP):**
- `GET /api/v1/auth/sso/providers` (ẩn danh) → `[{provider, displayName}]`.
- `GET /api/v1/auth/sso/{provider}/start` (ẩn danh) → 302 tới nhà cung cấp.
- `POST /api/v1/auth/sso/{provider}/link` (đăng nhập) → `{url}`.
- `GET /api/v1/auth/sso/{provider}/callback?code&state|error` (ẩn danh) → 302 `FrontendCallbackUrl#code=…` | `#linked=Microsoft` | `#error=CODE`.
- `POST /api/v1/auth/sso/exchange {code}` (ẩn danh) → `LoginResponse`.
- Redirect URI = `{ApiBaseUrl ?? scheme://host}/api/v1/auth/sso/{provider}/callback`.
- Gỡ liên kết: admin-target cần caller admin; audit qua interceptor.

- [ ] Tests (RED trước): state dùng 1 lần; state provider A cho callback B bị từ chối; mã exchange dùng 1 lần / hết hạn; link flow gắn đúng user; exchange không mang `pwd_change_required`; refresh token Sso không gắn claim; gỡ liên kết admin bởi non-admin → FORBIDDEN; wiring: route + `[AllowAnonymous]` đúng chỗ.

### Task 5: Frontend

**Files:** Create `features/identity/sso/api.ts`, `SsoButtons.tsx`, `pages/SsoCallbackPage.tsx`, `pages/MyAccountPage.tsx`, `features/identity/sso/ssoErrors.ts(+test)`; Modify `LoginForm.tsx`, `App.tsx` (`/login/sso-callback`, `/account`), `Header.tsx` (mục "Tài khoản của tôi"), `UserAccountDrawer.tsx` (tab Đăng nhập: danh sách liên kết + gỡ), `accounts/api.ts`.

- [ ] `ssoErrors` map mã → thông điệp tiếng Việt (test). Callback đọc `location.hash`, xóa hash ngay, gọi exchange, `setAuth`, về `/`. `tsc` + vitest sạch; kiểm trình duyệt 1280 + 375.

### Task 6: Tài liệu `docs/identity/SSO_SETUP.md`

Các bước đăng ký app Entra (single-tenant, redirect Web, secret, claim `email` tùy chọn) và Google Cloud (OAuth consent Internal, Web client, redirect), redirect URI local (`http://localhost:3110/api/v1/auth/sso/{provider}/callback`) và môi trường thật, lệnh `dotnet user-secrets set`, cách kiểm.
