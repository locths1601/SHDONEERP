# Quản trị tài khoản, SSO và ma trận phân quyền — Thiết kế

> Ngày: 27/11/2026 · Trạng thái: **chờ PO duyệt** · Phạm vi: Identity + liên kết HRM
> Hiện trạng chi tiết: ghi chú rà soát `account-admin-gap-analysis.md` (thư mục ghi chú phiên).

## 1. Mục đích

PO hiện chỉ có 1 tài khoản admin nên không test được các luồng nhân viên tự phục vụ của HRM (tự tạo đơn nghỉ việc, tự điền phiếu phỏng vấn nghỉ việc, quản lý trực tiếp duyệt). Các luồng này cần **tài khoản đã gắn hồ sơ nhân sự** (`Hrm_Employees.UserId`) — hiện hệ thống không có cách nào tạo tài khoản hay gắn hồ sơ qua giao diện (DB: 0/2 nhân viên đã gắn).

Lâu dài: nhân viên đăng nhập bằng tài khoản công ty (Microsoft hoặc Google), admin quản lý tài khoản và quyền tập trung, xem quyền theo dạng ma trận.

## 2. Mục tiêu / Không làm / Phản mục tiêu

**Mục tiêu**
- Quản lý tài khoản: danh sách, tạo, sửa, khóa / mở khóa, đặt lại mật khẩu, gắn / bỏ gắn hồ sơ nhân sự, tạo hàng loạt cho nhân viên chưa có tài khoản.
- Đổi mật khẩu; bắt buộc đổi ở lần đăng nhập đầu / sau khi đặt lại.
- SSO Microsoft Entra ID **và** Google Workspace, song song với mật khẩu.
- Ma trận nhóm × quyền 3 lớp: quyền chức năng, quyền nghiệp vụ, phạm vi dữ liệu.

**Không làm (đợt này)**: xác thực 2 lớp (MFA); xóa tài khoản (chỉ khóa); tự đăng ký; đồng bộ người dùng / nhóm từ Entra/Google (SCIM); màn cấu hình chính sách mật khẩu; chạy nhiều instance API (lưu phiên SSO tạm trong bộ nhớ).

**Phản mục tiêu (làm ra mà dính cái này là hỏng)**
- Đăng nhập SSO mở lại / vượt qua tài khoản đã bị khóa (kể cả khóa do nghỉ việc).
- Người không thuộc `ADMINISTRATORS` tự nâng mình (hoặc người khác) lên `ADMINISTRATORS`.
- Mật khẩu tạm bị lưu DB dạng rõ, ghi log, ghi audit hoặc gửi email.
- Sửa dữ liệu nhân viên thật SHD260001 / SHD260002 khi test.

## 3. Ràng buộc

- Rule 10: migration SQL viết tay, idempotent, `YYYYMMDD_NNNN_*.sql` (số kế tiếp hiện là 0068 — kiểm lại lúc viết vì phiên khác có thể thêm). Chạy tay: `sqlcmd ... -f 65001 -I`.
- Rule 15: mọi GET nghiệp vụ qua SP (`ISpExecutor`), phân trang / sắp xếp phía server theo whitelist, `TotalCount`, fail-closed.
- Rule 40: mã `{module}.{resource}.{action}`; `.import`/`.export` độc lập `.manage`.
- Rule 20/25: `PageContainer compact` + 1 toolbar, `StatusBadge`, `SideDrawer`, `ConfirmDialog`, đủ 6 trạng thái UI, chạy ở 375px, biến thể `short:`.
- Không commit khi PO chưa bảo; không đụng / revert thay đổi HRM E5 đang dở trong working tree.
- Secret SSO (client secret) không vào repo: user-secrets / biến môi trường.

## 4. Các hướng đã cân nhắc

### 4.1 Kiến trúc SSO — **PO chọn A**
| | Cách làm | Đánh đổi |
|---|---|---|
| **A. Backend xử lý OIDC (chọn)** | Login page → `GET /auth/sso/{provider}/start` → nhà cung cấp → callback về backend, backend đổi code lấy id_token, kiểm chữ ký/issuer/audience/nonce, khớp tài khoản, rồi redirect về frontend kèm **mã dùng 1 lần**; frontend đổi mã lấy JWT + refresh token như đăng nhập thường. | Một luồng code chung cho cả 2 nhà cung cấp (đều chuẩn OIDC, khác cấu hình + claim). Secret ở server. Frontend không thêm thư viện. Cần giữ state/nonce tạm ở server. |
| B. Frontend lấy id_token (MSAL + Google Identity Services) rồi gửi backend | Public client, không secret | 2 thư viện, 2 luồng UI khác nhau; token nhà cung cấp đi qua trình duyệt. |
| C. Broker (Keycloak/Auth0) | Một chỗ cấu hình | Thêm hạ tầng phải vận hành — loại. |

### 4.2 Email công việc dùng để khớp — **PO chọn 1**
| | Cách làm | Đánh đổi |
|---|---|---|
| **1. Cột `Hrm_Employees.WorkEmail` (chọn)** | Email công ty gắn với hồ sơ việc làm, HRM sở hữu | Khớp rõ ràng; không đụng Party360. |
| 2. Loại liên hệ `WorkEmail` trên Party | Dùng chung mọi Party | 1 người có thể có nhiều hồ sơ việc làm ở nhiều pháp nhân → mơ hồ khi khớp. |

### 4.3 Quyết định PO khác (27/11/2026)
- Giữ đăng nhập mật khẩu song song SSO.
- Tài khoản SSO **tự tạo** khi đăng nhập lần đầu nếu email khớp **đúng 1** hồ sơ nhân sự đang làm việc chưa có tài khoản; không khớp → từ chối.
- Khớp theo email công việc trên hồ sơ (`WorkEmail`).

## 5. Thiết kế

### 5.1 Dữ liệu

**`Hrm_Employees`** — thêm `WorkEmail NVARCHAR(100) NULL` (lưu chữ thường). Không trùng giữa các hồ sơ chưa xóa và chưa nghỉ (`Status <> 'Resigned'`) — kiểm ở service; index thường trên `WorkEmail`.

**`Identity_Users`** — thêm:
- `LockedAtUtc DATETIME2 NULL`, `LockReason NVARCHAR(250) NULL`, `LockSource NVARCHAR(30) NULL` (`Admin` | `Hrm`) — để hiển thị ai/vì sao khóa. `IsActive` vẫn là cờ thực thi duy nhất (SP quyền hiệu lực, refresh token đã kiểm `IsActive`).
- `PasswordChangedAtUtc DATETIME2 NULL`.
- `FailedLoginCount INT NOT NULL DEFAULT 0`, `LockoutEndUtc DATETIME2 NULL` — khóa tạm 15 phút sau 5 lần sai mật khẩu (khác "khóa tài khoản").
- `PasswordHash` cho phép rỗng nghĩa là **không có mật khẩu** (tài khoản chỉ SSO) → đăng nhập mật khẩu bị từ chối.
- `CreatedByUserId UNIQUEIDENTIFIER NULL`.

**`Identity_UserExternalLogins`** (đợt 3) — `Id`, `UserId` FK, `Provider` (`Microsoft` | `Google`), `ProviderSubject` (Microsoft: `tid:oid`; Google: `sub`), `EmailAtLink`, `LinkedAtUtc`, `LastUsedAtUtc`; unique (`Provider`, `ProviderSubject`).

**Quan hệ tài khoản ↔ hồ sơ**: một hồ sơ nhân sự gắn tối đa 1 tài khoản; một tài khoản có thể gắn nhiều hồ sơ (kiêm nhiệm nhiều pháp nhân — giữ đúng giả định hiện có của job `ALL_STAFF` dùng `DISTINCT UserId`).

### 5.2 Mã quyền

Dùng lại seed có sẵn `identity.user.view / create / edit`; thêm mới **`identity.user.manage`** (khóa / mở khóa / đặt lại mật khẩu / gỡ liên kết SSO).

| Thao tác | Quyền |
|---|---|
| Xem danh sách, chi tiết | `identity.user.view` |
| Tạo lẻ, tạo hàng loạt | `identity.user.create` |
| Sửa thông tin, gắn / bỏ gắn hồ sơ | `identity.user.edit` |
| Khóa, mở khóa, đặt lại mật khẩu, gỡ SSO | `identity.user.manage` |
| Xem ma trận | `identity.group.view` + `identity.permission.view` |
| Lưu tick quyền trong ma trận | `identity.permission.assign` |
| Thêm / sửa / gỡ thành viên + phạm vi | `identity.group.assign` |
| Sửa `WorkEmail` trên hồ sơ | quyền sửa hồ sơ HRM hiện có |

Quản trị tài khoản là nghiệp vụ toàn tập đoàn: các quyền `identity.user.*` **chỉ có hiệu lực khi cấp ở phạm vi Global** (grant theo pháp nhân → bị từ chối, fail-closed).

### 5.3 Quy tắc an toàn (áp dụng mọi đợt)
- Chỉ thành viên `ADMINISTRATORS` mới được: thêm / gỡ thành viên `ADMINISTRATORS`; khóa, đặt lại mật khẩu, sửa email của một admin.
- **Chống leo thang quyền qua mã `identity.*`** *(quyết định của người viết)*: mọi mã `identity.*` chỉ có hiệu lực khi cấp ở phạm vi Global. Chỉ thành viên `ADMINISTRATORS` mới được tick / bỏ tick mã `identity.*` cho một nhóm (ma trận và drawer quyền nhóm). Cũng chỉ họ mới được thêm thành viên vào nhóm đang có bất kỳ mã `identity.*` nào. Người có `identity.permission.assign` / `identity.group.assign` mà không phải admin chỉ phân quyền nghiệp vụ được, không tự mở rộng quyền quản trị.
- Không tự khóa chính mình; không khóa / gỡ admin cuối cùng đang hoạt động.
- Khóa tài khoản → `IsActive = 0`, thu hồi mọi refresh token, xóa cache quyền (`IPermissionCacheInvalidator.InvalidateUser`). Access token còn hạn bị chặn vì SP quyền hiệu lực trả rỗng với user bị khóa (sau tối đa 60s cache — xóa cache ngay nên thực tế tức thì).
- Mở khóa bởi HRM (khôi phục hồ sơ nghỉ việc) **không** mở tài khoản đang bị khóa với `LockSource = Admin`. Khóa do HRM ghi `LockSource = Hrm`. *(Cần sửa nhỏ ở các chỗ HRM đang gọi `User.SetActive` — xem §6.)*
- Mật khẩu tạm: sinh ngẫu nhiên 16 ký tự đạt chính sách, trả về **một lần** trong response, hiện trong modal có nút sao chép; không lưu rõ, không log, không audit giá trị, không email. Đặt `MustChangePassword = 1`, thu hồi refresh token.
- Chính sách mật khẩu: dùng lại quy tắc của bootstrap (≥ 12 ký tự, hoa, thường, số, ký tự đặc biệt).
- Bắt buộc đổi mật khẩu được **thực thi ở backend**: JWT mang claim `pwd_change_required`; khi có claim này mọi endpoint trả 403 `PASSWORD_CHANGE_REQUIRED`, trừ `/auth/me`, `/auth/change-password`, `/auth/logout`, `/auth/refresh-token`. Frontend chuyển sang trang đổi mật khẩu.
- Mọi thao tác ghi (tạo, sửa, khóa, mở, đặt lại MK, gắn hồ sơ, đổi quyền / thành viên, liên kết SSO) ghi audit qua cơ chế audit hiện có.

### 5.4 Đợt 1 — Tài khoản người dùng (mục tiêu trước mắt của PO)

**Backend** — `api/v1/identity/users`
| Endpoint | Ghi chú |
|---|---|
| `GET /` | SP `sp_Identity_User_GetPaged`: tìm theo username / email / họ tên / mã NV; lọc trạng thái (Hoạt động / Khóa / Chưa đổi MK), có / chưa gắn hồ sơ, nhóm; sort whitelist; `TotalCount`. Cột: tài khoản, họ tên, email, hồ sơ gắn (mã NV + tên), nhóm, phương thức đăng nhập (MK / SSO), lần đăng nhập cuối, trạng thái. |
| `GET /{id}` | SP `sp_Identity_User_GetById`: thông tin, hồ sơ đã gắn, nhóm + phạm vi, liên kết SSO (đợt 3), lịch sử khóa. |
| `GET /lookup?q=` | SP — ô chọn người dùng (thay ô gõ GUID ở drawer thành viên nhóm). |
| `POST /` | Tạo: username, email, họ tên, SĐT, tùy chọn gắn hồ sơ, tùy chọn nhóm ban đầu (kèm phạm vi), chế độ mật khẩu: *sinh mật khẩu tạm* hoặc *không mật khẩu (chỉ SSO)*. Chọn hồ sơ → gợi ý email = `WorkEmail`, username = mã NV chữ thường. |
| `PUT /{id}` | Sửa họ tên / email / SĐT, có `rowVersion` → 409. |
| `POST /{id}/lock` `{reason}` · `POST /{id}/unlock` | Theo §5.3. |
| `POST /{id}/reset-password` | Trả mật khẩu tạm 1 lần. |
| `PUT /{id}/employee-links` | Gắn / bỏ gắn hồ sơ. Gắn: hồ sơ chưa có tài khoản khác, chưa xóa. Gắn xong **thêm ngay** vào `ALL_STAFF` (không chờ job); bỏ gắn hồ sơ cuối cùng → gỡ khỏi `ALL_STAFF`. |
| `GET /bulk-candidates` | SP: hồ sơ chưa xóa, chưa nghỉ, chưa có tài khoản; cờ "thiếu email công việc", "email đã có tài khoản khác", "username trùng". Lọc pháp nhân / đơn vị. |
| `POST /bulk-create` `{employeeIds[]}` | Tạo tài khoản **không mật khẩu** (username = mã NV, email = `WorkEmail`), gắn hồ sơ, vào `ALL_STAFF`. Trả kết quả từng dòng (tạo / bỏ qua + lý do). Không sinh mật khẩu hàng loạt — cần mật khẩu thì đặt lại từng người. |

`api/v1/auth/change-password` `{currentPassword, newPassword}` — tự đổi; đổi xong xóa cờ, thu hồi refresh token khác, cấp token mới.

Đăng nhập: thêm khóa tạm 5 lần sai / 15 phút; tài khoản không mật khẩu báo "Tài khoản này đăng nhập bằng SSO".

**HRM**: thêm `WorkEmail` vào form + chi tiết hồ sơ nhân sự và DTO/SP đọc hồ sơ liên quan; ô "Tài khoản đăng nhập" trên chi tiết hồ sơ hiển thị tài khoản đã gắn (link sang `/admin/users`).

**Frontend** — `features/identity` + trang `/admin/users` (menu Quản trị → "Tài khoản người dùng"):
- `PageContainer compact` · toolbar 1 hàng: tìm kiếm, tab nhanh (Tất cả / Hoạt động / Khóa / Chưa gắn hồ sơ), Bộ lọc, chip inline; nút "Tạo tài khoản", "Tạo hàng loạt".
- `SideDrawer` chi tiết: tab Thông tin · Hồ sơ nhân sự · Nhóm & phạm vi · Đăng nhập (SSO, lần cuối); thao tác Khóa / Mở / Đặt lại MK qua `ConfirmDialog`.
- Modal mật khẩu tạm (hiện 1 lần, sao chép, cảnh báo không lưu lại được).
- Drawer "Tạo hàng loạt": lưới ứng viên có checkbox, cờ cảnh báo từng dòng, kết quả từng dòng.
- Trang `/change-password` + chặn điều hướng khi `mustChangePassword`.
- Drawer thành viên nhóm: thay ô GUID bằng ô chọn người dùng (lookup).

**Kịch bản PO tự test sau đợt 1** (dữ liệu thử riêng, không dùng SHD260001/2): tạo 2 hồ sơ thử *TEST Nhân viên* và *TEST Quản lý* (Quản lý trực tiếp = TEST Quản lý) có `WorkEmail` → tạo 2 tài khoản có mật khẩu tạm → gán TEST Quản lý vào nhóm cần thiết → PO tự đăng nhập TEST Nhân viên (cửa sổ ẩn danh), đổi mật khẩu, tạo đơn nghỉ việc → đăng nhập TEST Quản lý duyệt bước 1 → admin duyệt bước HR → phiếu phỏng vấn đến tay TEST Nhân viên.

### 5.5 Đợt 2 — Ma trận phân quyền 3 lớp

Trang `/admin/access-matrix` (menu Quản trị → "Ma trận phân quyền"); trang `/admin/user-groups` giữ nguyên.

- **Tab Quyền chức năng** — hàng = mã quyền có action `view / create / edit / delete / manage / assign / config`; **Tab Quyền nghiệp vụ** — mọi action còn lại (`approve`, `import`, `export`, `sign`, `terminate`, `publish`, `pay`…). Phân loại suy từ hậu tố mã trong SP (không thêm cột).
  - Hàng gom theo Phân hệ (`Identity_Permissions.Module`) → Màn hình / tính năng (từ ánh xạ `/admin/permission-mapping`; quyền chưa ánh xạ vào nhóm "Khác").
  - Cột = nhóm quyền (chọn nhóm hiển thị; mặc định tất cả nhóm đang hoạt động); đầu cột ghi loại phạm vi của nhóm. Cột `ADMINISTRATORS` chỉ đọc ("có mọi quyền"). Cột `ALL_STAFF` sửa được nhưng hiện cảnh báo "áp dụng cho mọi nhân viên".
  - Tick theo ô, theo cả hàng, theo cả cụm phân hệ; thanh lưu nổi đáy hiện số thay đổi; lưu một lần `PUT /api/v1/identity/access-matrix` `{changes:[{groupId, permissionId, granted}], groupVersions}` → 409 nếu nhóm bị sửa bởi người khác. Lưu xong xóa cache quyền của thành viên các nhóm bị đổi.
  - Lọc: tìm mã/tên quyền, phân hệ, "chỉ hàng có khác biệt giữa các nhóm".
- **Tab Phạm vi dữ liệu** — hàng = người dùng, cột = nhóm; ô = chip phạm vi (Toàn cục / tên pháp nhân / đơn vị / chi nhánh, có thể nhiều chip nếu nhiều membership). Bấm ô → popover thêm / sửa / gỡ membership với ô chọn đơn vị đúng loại phạm vi của nhóm. Đổi loại phạm vi của nhóm chỉ được khi nhóm chưa có thành viên.
- Read: SP `sp_Identity_AccessMatrix_GetPermissions` (quyền + phân loại + phân hệ/tính năng + grant theo nhóm), `sp_Identity_AccessMatrix_GetMemberships` (phân trang theo người dùng).
- Mỗi hàng quyền có nút "?" mở danh sách người dùng đang có quyền đó (tái dùng quyền hiệu lực).

### 5.6 Đợt 3 — SSO Microsoft + Google

- Cấu hình `Authentication:Sso:{Microsoft|Google}`: `Enabled`, `ClientId`, `ClientSecret` (secret store), Microsoft `TenantId` + `AllowedTenantIds`, Google `AllowedHostedDomains`; `Authentication:Sso:FrontendCallbackUrl`.
- `GET /auth/sso/providers` (ẩn danh) → login page chỉ hiện nút của nhà cung cấp đang bật.
- `GET /auth/sso/{provider}/start` → tạo `state` + `nonce` + PKCE, lưu `IMemoryCache` 10 phút → redirect.
- `GET /auth/sso/{provider}/callback` → đổi code, kiểm id_token (JWKS từ discovery, issuer, audience, nonce, hạn), lấy định danh:
  - Microsoft: `tid` ∈ `AllowedTenantIds`, subject `tid:oid`, email = `email` hoặc `preferred_username`.
  - Google: `email_verified = true`, `hd` ∈ `AllowedHostedDomains`, subject `sub`.
- **Khớp tài khoản** (theo thứ tự, dừng ở bước đầu tiên khớp):
  1. Có `ExternalLogin(provider, subject)` → user đó.
  2. Có hồ sơ chưa xóa, chưa nghỉ có `WorkEmail` = email (email do HR nhập — coi là đã xác minh):
     - hồ sơ đã gắn user **không thuộc `ADMINISTRATORS`** → tự liên kết SSO vào user đó;
     - hồ sơ chưa gắn user và **đúng 1** hồ sơ → tạo user không mật khẩu (username = mã NV), gắn hồ sơ, vào `ALL_STAFF`, liên kết SSO.
  3. Không khớp / khớp nhiều hồ sơ / user khớp là admin → từ chối "Email chưa gắn hồ sơ nhân sự — liên hệ HR" (admin: "Hãy đăng nhập bằng mật khẩu rồi liên kết SSO trong Tài khoản của tôi").
  - **Không** tự liên kết theo `Identity_Users.Email` (email này admin gõ tay, chưa xác minh; với Microsoft `preferred_username` có thể đổi trong tenant). Đây là đường chiếm tài khoản đã biết *(quyết định của người viết)*.
  - **Tự liên kết khi đang đăng nhập**: trang "Tài khoản của tôi" có nút "Liên kết Microsoft / Google". Người dùng đang đăng nhập bằng mật khẩu bấm nút → đi qua luồng OIDC (state gắn với userId hiện tại) → liên kết subject vào chính tài khoản đó. Đây là cách **duy nhất** để admin và tài khoản không gắn hồ sơ dùng SSO. Subject đã liên kết với user khác thì từ chối.
  - User bị khóa ở bất kỳ bước nào → từ chối, **không** mở khóa, không tạo user mới.
- Thành công → mã dùng 1 lần (60s, `IMemoryCache`) → redirect `FrontendCallbackUrl#code=…` → frontend `POST /auth/sso/exchange` → token như đăng nhập mật khẩu. Phiên SSO không bị buộc đổi mật khẩu (claim `pwd_change_required` chỉ gắn cho phiên đăng nhập bằng mật khẩu).
- Frontend: nút "Đăng nhập với Microsoft / Google" ở `LoginForm`; trang `/login/sso-callback`; tab Đăng nhập trong drawer người dùng hiện liên kết SSO + nút gỡ (`identity.user.manage`).
- Tài liệu `docs/identity/SSO_SETUP.md`: các bước PO đăng ký app trên Entra và Google Cloud, redirect URI cho local và môi trường thật.
- Kiểm thử tự động bằng nhà cung cấp OIDC giả (khóa ký test) cho toàn bộ luật khớp; kiểm thử thật với Microsoft/Google là **NOT_VERIFIED** cho tới khi PO có app đăng ký.

## 6. Rủi ro / lưu ý cho người làm

- Các chỗ HRM đang khóa / mở tài khoản: `EmployeeWriteService.cs:1035`, `HrmScheduledStatusService.cs:99` (`SetActive(false)`), `OffboardingService.cs:592` (`SetActive(true)`). Thay bằng phương thức domain có nguồn (`LockBy(Hrm, …)` / `UnlockFromHrm()` không mở khóa `LockSource = Admin`) — sửa tối thiểu, các file này đang có thay đổi HRM E5 chưa commit: chỉ thêm, không revert.
- Khóa từ HRM hiện không thu hồi refresh token — đưa về chung một phương thức khóa để thu hồi luôn.
- **Tài khoản gắn nhiều hồ sơ (kiêm nhiệm)** *(quyết định của người viết)*: code HRM hiện chỉ xét các hợp đồng / phân công của *cùng một* hồ sơ khi quyết định khóa. Quy tắc mới: HRM chỉ khóa tài khoản khi **không còn hồ sơ nào gắn với tài khoản** đang làm việc (chưa xóa, `Status <> 'Resigned'`, trừ hồ sơ đang nghỉ). Mở khóa từ HRM chỉ khi `LockSource = Hrm`. Gom vào một hàm dùng chung trong Identity (vd `IUserAccountLockService`) để 3 chỗ HRM gọi; luật khớp SSO §5.6 cũng dùng chung định nghĩa "đang làm việc" này.
- `MustChangePassword` đã có từ bootstrap admin; DB local hiện không tài khoản nào bật cờ (kiểm 27/11), nên bật thực thi backend không ảnh hưởng tài khoản admin hiện tại. Môi trường khác: kiểm cờ trước khi triển khai.
- Đổi quyền có hiệu lực ở API sau khi xóa cache; menu frontend lấy quyền từ token → người dùng cần tải lại / làm mới token để thấy menu mới (ghi chú trên UI sau khi lưu ma trận).
- API preview cổng 3199 chạy từ bản build của phiên khác — kiểm tra trên trình duyệt cần build lại vào thư mục đó hoặc dùng cấu hình `backend-api`.

## 7. Tiêu chí xong (mỗi đợt)

- Migration chạy được trên DB local (2 lần — idempotent), `dotnet build` 0 lỗi, `dotnet test` pass (unit cho domain/validator/luật khớp SSO; security test: grant scoped bị từ chối, non-admin không nâng lên admin, user khóa không đăng nhập/không SSO, cờ đổi MK chặn endpoint).
- Frontend `tsc --noEmit` + lint sạch; kiểm trình duyệt ma trận viewport Rule 25 (1280×540, 1440×800, 900×600, 375×812).
- Đợt 1 xong khi kịch bản §5.4 chạy được: PO tạo tài khoản cho nhân viên thử, gắn hồ sơ, gán nhóm, tự đăng nhập và thấy đúng màn / dữ liệu theo quyền.

## 8. Để người làm tự quyết

Tên file / class cụ thể; cách sinh mật khẩu tạm; chi tiết layout drawer; có tách SP lookup riêng hay dùng chung GetPaged; cách hiển thị nhóm "Khác" trong ma trận; cơ chế lưu state SSO (bộ nhớ là đủ cho 1 instance).
