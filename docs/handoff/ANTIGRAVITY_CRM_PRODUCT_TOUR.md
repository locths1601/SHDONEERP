# Brief cho Antigravity — Product tour onboarding CRM (người dùng lần đầu)

> Người giao: PO (anh Lộc). Ngày: 2026-12-01. Repo: `E:\MyProject\SHDONEERP`.
> Đọc hết brief trước khi code. Mọi chữ hiển thị là tiếng Việt.

## 1. Mục tiêu

Khi người dùng mở **phân hệ CRM lần đầu**, tự hiện một tour ngắn (6–9 bước) giới thiệu luồng làm việc chính:
lead → ghi nhật ký tư vấn → SLA → cơ hội (pipeline) → gửi tin cho khách → thông báo.
Người dùng bỏ qua / xem lại được bất cứ lúc nào. Ngoài tour tổng quan, có tour ngắn theo từng màn chính
(danh sách lead, trang lead, bảng cơ hội) khi người dùng vào màn đó lần đầu.

**Done khi:**
- Lần đầu vào bất kỳ route `/crm/*` hoặc `/comm/*` → tour tổng quan tự mở (một lần cho mỗi người dùng × phiên bản tour).
- Lần đầu vào `/crm/leads`, `/crm/leads/:id`, `/crm/opportunities` → tour của màn đó (nếu tour tổng quan chưa đang chạy).
- Có nút "Hướng dẫn" (icon `CircleHelp` hoặc tương tự) trong header trang CRM để mở lại tour của màn hiện tại; trong menu có mục "Xem lại hướng dẫn CRM".
- "Bỏ qua" / "Không hiện lại" lưu lại, không làm phiền lần sau. Tăng `version` của tour → hiện lại cho mọi người.
- Bước trỏ vào nút người dùng **không có quyền** (ví dụ "Gửi tin" cần `comm.message.send`) thì bị bỏ qua, không treo tour.
- `npx tsc --noEmit -p tsconfig.json` sạch; vitest cho phần logic mới đều pass; không có cuộn ngang ở 4 kích thước màn hình (mục 5).

## 2. KHÔNG tự viết framework — dùng cái đã có

Repo đã có framework tour dùng chung, **chưa được dùng ở đâu**:
`frontend/src/components/common/onboarding/` — đọc `README.md` trong đó trước.
- `ProductTourProvider` (mount trong `BrowserRouter`), `productTourRegistry.registerTour(def)`, `useProductTour()` → `startTour / restartTour / closeTour`.
- `ProductTourDefinition { tourKey, version, title, steps[] }`; step có `presentation: 'modal' | 'spotlight' | 'tooltip'`, `targetSelector`
  (dùng `[data-tour="…"]`), `placement`, `missingTarget: 'skip' | 'fallback'`, `media` (ảnh / video).
- Framework **cố ý không có** auto-start, lưu tiến độ, kiểm quyền → phần đó là việc của task này (đặt ở tầng tính năng CRM,
  không sửa logic lõi framework; nếu bắt buộc phải sửa framework thì giữ tương thích và cập nhật test của nó).
- Repo còn `OnboardingTour` / `ScopeTourModal` cũ ở chỗ khác — **không đụng**, không dùng lại.

## 3. Thiết kế đề xuất

- Thư mục mới: `frontend/src/features/crm/onboarding/`
  - `crmTours.ts` — định nghĩa tour (`crm.overview`, `crm.leads.list`, `crm.lead.detail`, `crm.opportunities.board`), nội dung tiếng Việt.
  - `tourProgress.ts` — lưu tiến độ ở `localStorage`, khóa `shd.tour.v1:{userId}:{tourKey}` → `{ version, status: 'completed' | 'dismissed', at }`.
    Bọc try/catch (private mode). Thuần, có test.
  - `useCrmAutoTour.ts` — hook gọi ở layout / trang: nếu chưa xem phiên bản hiện tại thì `startTour` sau khi trang đã render xong
    (đợi target có mặt, ví dụ `requestAnimationFrame` + timeout ngắn), không chạy khi đang có modal / drawer mở, không chạy trên route công khai `/p/*`.
  - `CrmTourButton.tsx` — nút "Hướng dẫn" cho header trang.
- Đăng ký tour + mount `ProductTourProvider` một lần ở `App.tsx` (trong router, ngoài `/login` và `/p/*`).
- Thêm `data-tour="…"` vào các phần tử đích (chỉ thêm thuộc tính, không đổi bố cục). Ứng viên:
  - Nav nhóm CRM: `frontend/src/components/layout/navigation.tsx` (+ component render sidebar).
  - Danh sách lead `features/crm/pages/LeadListPage.tsx`: thanh view đã lưu (`CrmSavedViewsBar`), ô tìm kiếm / bộ lọc, nút "Tạo lead", cột SLA.
  - Trang lead `features/crm/pages/LeadDetailPage.tsx`: dải SLA, ô ghi nhật ký tư vấn (`ConsultationComposer`), thẻ gia đình / đồng ý,
    nút "Gửi tin", thẻ "Tin nhắn", nút chuyển thành cơ hội.
  - Cơ hội `features/crm/pages/OpportunityWorkspacePage.tsx`: bảng Kanban / danh sách, kéo thả giai đoạn (`OpportunityBoard`).
  - Chuông thông báo header: `features/notifications/components/NotificationBell.tsx`.
- Kiểm quyền: dùng cơ chế hiện hành (`Can` / hook quyền đang dùng trong `features/crm`), lọc bước trước khi `startTour`
  hoặc đặt `missingTarget: 'skip'` cho bước có nút bị ẩn theo quyền.

### Nội dung gợi ý cho `crm.overview` (chỉnh câu chữ tự nhiên, ngắn, không quá 2 câu mỗi bước)
1. Chào mừng đến CRM — CRM giúp theo dõi khách từ lúc để lại thông tin tới khi ký hợp đồng du học (modal).
2. Lead — mỗi khách quan tâm là một lead; dùng view "Lead của tôi đang mở" để bắt đầu ngày làm việc (spotlight nav / view bar).
3. SLA phản hồi — lead mới giao có hạn liên hệ theo giờ làm việc (Nóng 15 phút, Ấm 2 giờ); quá hạn sẽ bị thu hồi (spotlight cột SLA).
4. Ghi nhật ký tư vấn — mỗi cuộc gọi / Zalo ghi lại để dừng đồng hồ SLA và hẹn gọi lại (tooltip, có thể là modal nếu không ở trang lead).
5. Gia đình & đồng ý — phụ huynh, học sinh, quyền liên hệ được lưu riêng; không gửi tin tiếp thị khi chưa có đồng ý (modal).
6. Cơ hội & pipeline — khi khách có nhu cầu rõ ràng, chuyển thành cơ hội và kéo qua các giai đoạn (spotlight nav Cơ hội).
7. Gửi tin cho khách — Email / Zalo / SMS theo mẫu đã duyệt, hệ thống tự kiểm tra đồng ý trước khi gửi (spotlight / skip nếu không có quyền).
8. Thông báo — chuông báo lead mới giao, sắp quá hạn, khách nhắn lại (spotlight chuông).
9. Xem lại hướng dẫn bất cứ lúc nào ở nút "Hướng dẫn" (spotlight nút).

## 4. Quy tắc bắt buộc của dự án

- Đọc và tuân thủ `E:\MyProject\SHDONEERP\.claude\rules\*.mdc` (đặc biệt 20 / 25: UI rules, 50: do / don't, 60: **không tạo branch / worktree,
  không commit / push / pull / reset / clean / stash**) và skill `E:\MyProject\SHDONEERP\.agents\skills\` (erp-ui-architecture, erp-forms-workflows,
  erp-ui-qa-audit).
- **Chỉ sửa trong `frontend/`.** Không sửa `backend/`, `database/`. Task này không cần API mới (tiến độ lưu localStorage).
- Không đổi hành vi nghiệp vụ; tour không tự bấm nút / tạo dữ liệu.
- Session khác đang sửa các file CRM / comm (Claude Code). Chỉ thêm `data-tour` và nút hướng dẫn ở các file trang; không refactor,
  không chạy prettier trên file không phải của mình.
- Accessibility: điều hướng bằng bàn phím (Esc đóng, Enter / mũi tên chuyển bước) — kiểm tra framework đã hỗ trợ; focus trả về đúng chỗ khi đóng.

## 5. Kiểm tra trước khi báo xong

- `cd frontend && npx tsc --noEmit -p tsconfig.json`
- `npx vitest run src/features/crm src/components/common/onboarding` (thêm test cho `tourProgress.ts`, lọc bước theo quyền, quyết định auto-start).
- Chạy app (frontend dev server, đăng nhập tài khoản dev) và tự kiểm:
  - Xóa localStorage khóa `shd.tour.v1:*` → vào `/crm/leads` → tour tổng quan tự mở; đi hết / bỏ qua → tải lại trang không hiện nữa.
  - Spotlight đúng phần tử ở 1280×540, 1440×800, 900×600, 375×812; không cuộn ngang trang; tooltip không tràn ra ngoài màn hình.
  - Người dùng thiếu quyền `comm.message.send` → bước "Gửi tin" bị bỏ qua, tour không treo.
  - Không mở tour trên `/login`, `/p/unsubscribe/*`.
- Báo lại: danh sách file đã thêm / sửa, ảnh chụp 2–3 bước, những gì chưa kiểm được.

## 6. Bối cảnh tham khảo

- Spec CRM: `docs/business/02_CRM/CRM_PHASE_A_SPECIFICATION.md`, `docs/business/02_CRM/CRM_PHASE_B_SPECIFICATION.md`.
- Route CRM / Communication hiện có: `/crm/leads`, `/crm/leads/:id`, `/crm/opportunities`, `/crm/opportunities/:id`, `/crm/leads/sla`,
  `/crm/admin/pipelines`, `/crm/admin/programs`, `/crm/admin/consent`, `/comm/templates`, `/comm/inbox`, `/comm/messages`, `/notifications`.
- Stack frontend: React 18 + TypeScript + Vite, Tailwind, Radix UI, React Query, Zustand, react-router.
