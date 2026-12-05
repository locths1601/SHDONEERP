# Cài đặt đăng nhập SSO — Microsoft Entra ID và Google Workspace

> Thiết kế: `docs/superpowers/specs/2026-11-27-account-admin-design.md` §5.6 · Migration: `20261127_0070_IdentitySso.sql`
> Trạng thái: code và test tự động (nhà cung cấp giả) đã xong. Đăng nhập thật **chưa kiểm** cho tới khi có ứng dụng đăng ký ở bước 1–2.

## Hệ thống làm gì

- Trang đăng nhập hiện nút **Đăng nhập với Microsoft / Google** cho nhà cung cấp đang bật. Đăng nhập mật khẩu vẫn dùng song song.
- Backend xử lý toàn bộ OIDC (authorization code + PKCE). Client secret chỉ nằm ở server, không xuống trình duyệt.
- Khớp tài khoản, theo thứ tự:
  1. Đã liên kết trước đó → vào đúng tài khoản đó.
  2. Email trả về trùng **email công việc** trên **đúng 1** hồ sơ nhân sự đang làm việc:
     - Hồ sơ đã gắn tài khoản → tự liên kết. Riêng tài khoản quản trị thì không tự liên kết.
     - Hồ sơ chưa có tài khoản → tự tạo tài khoản không mật khẩu (tên đăng nhập = mã NV), gắn hồ sơ, thêm vào `ALL_STAFF`.
  3. Còn lại → từ chối, báo "liên hệ bộ phận Nhân sự".
- Tài khoản bị khóa không đăng nhập SSO được.
- Quản trị viên, và tài khoản không gắn hồ sơ, tự liên kết ở **Tài khoản của tôi** (bấm tên người dùng góc phải trên): đăng nhập bằng mật khẩu → bấm **Liên kết Microsoft / Google**.
- Gỡ liên kết: **Quản trị → Tài khoản người dùng → tab Đăng nhập** (quyền `identity.user.manage`).

## Bước 1 — Đăng ký ứng dụng trên Microsoft Entra ID

Cần tài khoản có quyền đăng ký ứng dụng (Application Developer hoặc Global Administrator).

1. Mở <https://entra.microsoft.com> → **Identity** → **Applications** → **App registrations** → **New registration**.
2. Điền:
   - **Name**: `SHD OneERP`
   - **Supported account types**: *Accounts in this organizational directory only (Single tenant)*
   - **Redirect URI**: chọn nền tảng **Web**, nhập `http://localhost:3110/api/v1/auth/sso/Microsoft/callback`
3. **Register**. Ở trang **Overview**, ghi lại:
   - **Application (client) ID** → `ClientId`
   - **Directory (tenant) ID** → `TenantId`
4. **Certificates & secrets** → **Client secrets** → **New client secret**, chọn hạn (vd 24 tháng). Sao chép cột **Value** ngay, vì cổng chỉ hiện một lần. Đây là `ClientSecret`.
5. **API permissions**: kiểm có các quyền ủy quyền (delegated) `openid`, `profile`, `email` của Microsoft Graph. Thiếu thì **Add a permission** → Microsoft Graph → Delegated permissions. Nếu tổ chức yêu cầu, bấm **Grant admin consent**.
6. Email dùng để khớp hồ sơ là **UPN** (`preferred_username`, vd `an.nguyen@shd.vn`) do công ty quản lý. Claim `email` của Entra không được Microsoft xác minh (lỗ hổng kiểu "nOAuth"), nên hệ thống chỉ dùng nó khi token có `xms_edov=true`. Vì vậy:
   - Email công việc trên hồ sơ nhân sự phải trùng **UPN** của nhân viên.
   - Không cần thêm optional claim `email`.
   - Tài khoản khách (B2B guest) trong tenant bị từ chối.
7. Môi trường thật: **Authentication** → thêm Redirect URI `https://<tên-miền-API>/api/v1/auth/sso/Microsoft/callback`. Entra chỉ cho dùng `http` với `localhost`.

## Bước 2 — Đăng ký ứng dụng trên Google Cloud (Google Workspace)

Cần tài khoản quản trị Workspace hoặc người có quyền tạo project trong tổ chức.

1. Mở <https://console.cloud.google.com> → tạo project mới (vd `shd-oneerp`) trong tổ chức của công ty.
2. **APIs & Services** → **OAuth consent screen** (giao diện mới: **Google Auth Platform**):
   - **Audience / User type**: **Internal**, chỉ người dùng trong Workspace của công ty.
   - App name `SHD OneERP`, email hỗ trợ. Scope chỉ cần `openid`, `email`, `profile` (không phải scope nhạy cảm).
3. **Credentials** (hoặc **Clients**) → **Create credentials** → **OAuth client ID**:
   - **Application type**: **Web application**
   - **Authorized redirect URIs**: `http://localhost:3110/api/v1/auth/sso/Google/callback`. Môi trường thật thêm `https://<tên-miền-API>/api/v1/auth/sso/Google/callback`.
4. **Create** → sao chép **Client ID** và **Client secret**.
5. Ghi lại tên miền Workspace của công ty (vd `shd.vn`) → `AllowedHostedDomains`. Hệ thống chỉ nhận tài khoản có claim `hd` thuộc danh sách này, nên tài khoản Gmail cá nhân bị từ chối.

## Bước 3 — Cấu hình backend

Phần không bí mật nằm trong `backend/ShdOneErp.Api/appsettings.json` (mục `Authentication:Sso`). Mặc định `Enabled=false`, cấu hình thiếu thì nút không hiện.

```json
"Authentication": {
  "Sso": {
    "FrontendCallbackUrl": "http://localhost:3111/login/sso-callback",
    "ApiBaseUrl": "",
    "Microsoft": { "Enabled": true, "TenantId": "<Directory (tenant) ID>", "ClientId": "<Application (client) ID>", "ClientSecret": "", "AllowedTenantIds": [] },
    "Google": { "Enabled": true, "ClientId": "<Client ID>", "ClientSecret": "", "AllowedHostedDomains": [ "shd.vn" ] }
  }
}
```

**Không ghi `ClientSecret` vào appsettings** (file nằm trong git). Dùng một trong hai cách sau.

**Cách A — user-secrets (máy dev).** Chạy một lần để bật user-secrets; lệnh này thêm `UserSecretsId` vào file csproj:

```powershell
dotnet user-secrets init --project backend/ShdOneErp.Api
```

```powershell
dotnet user-secrets set "Authentication:Sso:Microsoft:ClientSecret" "<secret Microsoft>" --project backend/ShdOneErp.Api
```

```powershell
dotnet user-secrets set "Authentication:Sso:Google:ClientSecret" "<secret Google>" --project backend/ShdOneErp.Api
```

**Cách B — biến môi trường (server).** Dấu `:` thay bằng `__`:

```powershell
$env:Authentication__Sso__Microsoft__ClientSecret = "<secret Microsoft>"
```

```powershell
$env:Authentication__Sso__Google__ClientSecret = "<secret Google>"
```

Ghi chú:
- `TenantId` là GUID của công ty thì không cần `AllowedTenantIds`. Đặt `TenantId = "organizations"` để cho nhiều tenant thì **bắt buộc** liệt kê `AllowedTenantIds`, nếu không Microsoft coi như tắt.
- Môi trường thật:
  - `ApiBaseUrl` = URL công khai của API sau proxy (vd `https://erp-api.shd.vn`). Redirect URI gửi cho nhà cung cấp được ghép từ giá trị này và phải trùng **từng ký tự** với URI đã đăng ký ở bước 1–2.
  - `FrontendCallbackUrl` = `https://<tên-miền-web>/login/sso-callback`.
- State đăng nhập lưu trong bộ nhớ của API: chỉ chạy **1 instance** API. Khởi động lại API giữa chừng thì người đang đăng nhập dở phải bấm lại.

## Bước 4 — Kiểm tra

1. Khởi động lại API. Mở `http://localhost:3110/api/v1/auth/sso/providers`, phải thấy các nhà cung cấp đã bật.
2. Trang đăng nhập hiện nút tương ứng.
3. Chọn một hồ sơ nhân sự **thử**: không dùng SHD260001 / SHD260002. Đặt **email công việc** = email công ty của người thử (Hồ sơ nhân sự → ô Tài khoản đăng nhập → Email công việc).
4. Cửa sổ ẩn danh → **Đăng nhập với Microsoft / Google** bằng email đó. Kết quả mong đợi:
   - Hồ sơ chưa có tài khoản → tài khoản mới (tên đăng nhập = mã NV) được tạo, vào thẳng hệ thống.
   - Hồ sơ đã có tài khoản → tài khoản đó được liên kết.
5. Kiểm **Quản trị → Tài khoản người dùng** → mở tài khoản → tab **Đăng nhập** có liên kết vừa tạo.
6. Tài khoản admin: đăng nhập mật khẩu → **Tài khoản của tôi** → **Liên kết Microsoft** → lần sau đăng nhập bằng nút Microsoft.
7. Thử từ chối: dùng email không có trên hồ sơ nào → trang báo "Email này chưa gắn với hồ sơ nhân sự đang làm việc".

## Xử lý sự cố

| Thông báo / mã | Nguyên nhân thường gặp |
|---|---|
| Nhà cung cấp báo `redirect_uri_mismatch` / AADSTS50011 | Redirect URI đã đăng ký khác URI hệ thống gửi (http/https, cổng, hoa thường `Microsoft`/`Google`, `ApiBaseUrl`). |
| `SSO_TENANT_NOT_ALLOWED` | Đăng nhập bằng tài khoản Microsoft ngoài tenant công ty, hoặc `TenantId` / `AllowedTenantIds` sai. |
| `SSO_DOMAIN_NOT_ALLOWED` | Tài khoản Google không thuộc `AllowedHostedDomains` (vd Gmail cá nhân). |
| `SSO_NO_MATCH` | Email không trùng email công việc của hồ sơ đang làm việc nào; hoặc trùng nhiều hồ sơ; hoặc tên đăng nhập = mã NV đã có tài khoản khác. |
| `SSO_ADMIN_MUST_LINK` | Hồ sơ gắn tài khoản quản trị: đăng nhập mật khẩu rồi liên kết ở Tài khoản của tôi. |
| `SSO_PROVIDER_ERROR` | API không gọi được nhà cung cấp (mạng / proxy), client secret sai hoặc hết hạn. |
| `SSO_STATE_INVALID` | Quá 10 phút giữa lúc bấm nút và lúc quay về, API vừa khởi động lại, hoặc bấm Back rồi gửi lại. |
| `SSO_CODE_INVALID` | Mã đăng nhập hết hạn (60 giây), đã dùng, hoặc được mở ở tab / trình duyệt khác tab đã bấm nút (chống đăng nhập giả mạo). Liên kết: mã không thuộc người đang đăng nhập. |
