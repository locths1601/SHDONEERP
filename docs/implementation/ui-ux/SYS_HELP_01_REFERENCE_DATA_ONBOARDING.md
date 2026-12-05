# SYS-HELP-01 — Production Onboarding & Contextual Help for Master Data / Dynamic Forms

**Project:** SHD OneERP  
**Module:** `SYS-REF-01/02` + `SYS-FORM-01/02/03` + `STUDENT-DIR-01`  
**Task ID:** `SYS-HELP-01`  
**Status:** COMPLETED & VERIFIED IN BROWSER  
**Date:** 2026-11-07  

---

## 1. Baseline UI & Code Audit

### 1.1. Findings Before Implementation
- **`/admin/reference-data` (`MasterDataCatalogListPage.tsx`)**:
  - Cung cấp CRUD nhóm danh mục (`MasterDataCatalog`), lọc theo `ownerModule`, `isActive`, `isSystem`, mở danh sách giá trị (`CatalogItemsView`).
  - Chưa có nút `Hướng dẫn sử dụng`, chưa có thanh quy trình 5 bước, chưa có lời mời onboarding cho người dùng mới, và chưa có chú giải giải thích sự khác biệt giữa **Phân hệ sở hữu (`OwnerModule`)** và **Màn hình áp dụng (`Form Application`)**.
- **`CatalogDrawerForm.tsx` & `CatalogItemsView.tsx`**:
  - Đã có tab `Giá trị danh mục (Items)` và `Áp dụng vào biểu mẫu (Form Application)`, nhưng thiếu hướng dẫn ngữ cảnh tại từng bước và giải thích chế độ `SYSTEM_CONTROLLED` vs `ADMIN_MANAGED`.
- **`CatalogFormApplicationTab.tsx` & `FormConfigWizardModal.tsx`**:
  - Cho phép cấu hình trường động (`SELECT` / `MULTISELECT`) và nhóm lặp (`RepeatableSubGrid`), chọn bề mặt hiển thị (`DRAWER`, `QUICK_ENTRY_GRID`), xem trước và xuất bản.
  - Cần bổ sung hướng dẫn phân biệt `Bản nháp (Draft)` / `Xem trước (Preview)` / `Xuất bản (Publish)`, tùy chọn `Phân loại bảo mật dữ liệu (Data Classification: INTERNAL / CONFIDENTIAL / RESTRICTED)` kèm cảnh báo kiểm toán, hộp thoại xác nhận trước khi `Publish`, và cổng kiểm tra quyền `Can` cho người dùng Read-only.
- **`/students` (`StudentDirectoryPage.tsx`)**:
  - Cần thanh công cụ kiểm chứng nhanh (`StudentVerificationBanner`) để người dùng sau khi xuất bản có thể mở thử `StudentProfileDrawer` hoặc chuyển sang `StudentQuickEntryGrid` để nghiệm thu trường/cột mới mà không tự động tạo hay lưu dữ liệu.

### 1.2. Reuse Strategy (No New External Dependencies)
- Tái sử dụng 100% các primitives sẵn có của hệ thống: `PageContainer`, `SideDrawer`, `ConfirmDialog`, `DataGrid`, `Button`, `Input`, `Can`, `RequireAuth`, `useAuthStore`, và các hooks `useFormPublishedSchema`, `useFormDraft`.
- Không cài thêm bất kỳ thư viện tour bên thứ ba nào (`Shepherd`, `Intro.js`, `Driver.js`, `React Joyride`...).
- Không thay đổi schema cơ sở dữ liệu hay logic nghiệp vụ Backend.

---

## 2. Architecture, Tour Steps & Semantic Selector Map

### 2.1. Feature Structure (`frontend/src/features/reference-data-onboarding/`)
| File | Vai trò |
|---|---|
| `types.ts` | Định nghĩa kiểu dữ liệu cho `OnboardingTourStep`, `OnboardingTourConfig`, `WorkflowContextAction`, `ManualChecklistState`. |
| `tourDefinition.ts` | Định nghĩa nội dung tiếng Việt cho **Tour A (`REF_DATA_OVERVIEW` — 6 bước)** và **Tour B (`REF_DATA_WORKFLOW` — 10 bước)**. |
| `useOnboardingState.ts` | Quản lý trạng thái onboarding theo `userId + tourVersion` trong `localStorage` (có fallback an toàn, tự động dọn trạng thái tạm khi đổi route hoặc đăng xuất). |
| `ContextHelp.tsx` | Cung cấp `HelpTooltip` (hỗ trợ bàn phím `Tab`/`Focus`/`Escape`, `role="tooltip"`), `ProcessFlowStrip` (5 bước), `FirstTimeOnboardingBanner`, `OwnerModuleBindingNotice`, `DataClassificationCallout`. |
| `HelpButton.tsx` | Nút `? Hướng dẫn sử dụng` trên thanh công cụ và ngăn kéo **Trung tâm Hướng dẫn & Checklist cấu hình (6 mục)**. |
| `OnboardingTour.tsx` | Engine hiển thị Spotlight (`pointer-events-none` không khóa control) và Callout Popover tự động bám mục tiêu qua `MutationObserver`, hỗ trợ bàn phím (`ArrowLeft`, `ArrowRight`, `Enter`, `Escape`, `Tab`) và `prefers-reduced-motion`. |
| `StudentVerificationBanner.tsx` | Thanh kiểm chứng kết quả tại `/students` cho phép mở thử Drawer / Quick Entry Grid và đánh dấu hoàn tất kiểm tra. |

### 2.2. Semantic Anchor & Selector Map (`data-onboarding-id`)

#### Tour A — Khám phá nhanh (`/admin/reference-data`)
| Bước | Selector (`data-onboarding-id`) | Nội dung chính |
|---|---|---|
| **A1** | `refdata-page-header` | Giới thiệu Trung tâm Dữ liệu nguồn dùng chung toàn hệ thống ERP. |
| **A2** | `catalog-search-filters` | Tìm kiếm theo mã/tên và lọc phân hệ trước để tránh tạo trùng danh mục. |
| **A3** | `catalog-code-col` | Giải thích mỗi nhóm chứa nhiều giá trị và Mã nhóm (`Code`) là định danh bất biến. |
| **A4** | `catalog-owner-mode-col` | Giải thích `OwnerModule` khác vị trí hiển thị; phân biệt `SYSTEM_CONTROLLED` và `ADMIN_MANAGED`. |
| **A5** | `catalog-items-action` | Cách mở danh sách các giá trị con (`Items`) của hộp chọn Dropdown. |
| **A6** | `catalog-add-action` | Tạo nhóm danh mục mới hoặc chuyển sang Tour B (10 bước thực hành). |

#### Tour B — Quy trình đầy đủ từ A–Z (10 bước xuyên suốt)
| Bước | Màn hình / Vùng | Selector (`data-onboarding-id`) | Guard & Hành động hỗ trợ |
|---|---|---|---|
| **B1** | Danh sách nhóm danh mục | `catalog-add-action` | Guard quyền `system.reference_data.manage`; hỗ trợ mở form Thêm nhóm danh mục. |
| **B2** | Form Tạo/Sửa nhóm danh mục | `catalog-drawer-form` | Giải thích `Code`, `Name`, `OwnerModule` (`STUDENT`), `ADMIN_MANAGED`; không tự lưu dữ liệu. |
| **B3** | Danh sách Giá trị (`Items`) | `catalog-items-toolbar` | Giải thích cách thêm giá trị con (`ACTIVE`) làm lựa chọn cho Dropdown. |
| **B4** | Tab `Áp dụng vào biểu mẫu` | `form-app-apply-btn` | Nhấn mạnh `OwnerModule` không tự gắn vào màn hình; phải tạo cấu hình biểu mẫu. |
| **B5** | Wizard Bước 1 (Màn hình & Vị trí) | `wizard-step-1-panel` | Chọn `STUDENT_PROFILE`, Tab và Nhóm trường (`Section`) đã đăng ký trong registry. |
| **B6** | Wizard Bước 2 (Cấu hình trường) | `wizard-step-2-panel` | Thiết lập nhãn, loại điều khiển (`SELECT`/`MULTISELECT`), `Required`, `Data Classification`. |
| **B7** | Wizard Bước 3 (Nơi hiển thị) | `wizard-step-3-panel` | Chọn hiển thị trên `DRAWER`, `QUICK_ENTRY_GRID` hoặc cả hai. |
| **B8** | Wizard Bước 4 (Xem trước) | `wizard-step-4-preview` | Xem trước trực quan trên cả Drawer và Lưới nhập nhanh, cô lập với bản đang vận hành. |
| **B9** | Wizard Bước 4 (Xuất bản) | `wizard-publish-btn` | Giải thích `Draft` vs `Publish`; bắt buộc xác nhận chủ động qua hộp thoại trước khi Publish. |
| **B10** | Danh bạ học viên (`/students`) | `student-verify-anchor` | Điều hướng sang `/students` để kiểm chứng trường trong Drawer và cột trong Quick Entry Grid. |

---

## 3. Files Changed

1. `frontend/src/features/reference-data-onboarding/types.ts` *(New)*
2. `frontend/src/features/reference-data-onboarding/tourDefinition.ts` *(New)*
3. `frontend/src/features/reference-data-onboarding/useOnboardingState.ts` *(New)*
4. `frontend/src/features/reference-data-onboarding/ContextHelp.tsx` *(New)*
5. `frontend/src/features/reference-data-onboarding/HelpButton.tsx` *(New)*
6. `frontend/src/features/reference-data-onboarding/OnboardingTour.tsx` *(New)*
7. `frontend/src/features/reference-data-onboarding/StudentVerificationBanner.tsx` *(New)*
8. `frontend/src/features/reference-data-onboarding/index.ts` *(New)*
9. `frontend/src/features/system-reference-data/pages/MasterDataCatalogListPage.tsx` *(Updated)*
10. `frontend/src/features/system-reference-data/components/CatalogDrawerForm.tsx` *(Updated)*
11. `frontend/src/features/system-reference-data/components/CatalogItemsView.tsx` *(Updated)*
12. `frontend/src/features/systemForms/components/CatalogFormApplicationTab.tsx` *(Updated)*
13. `frontend/src/features/systemForms/components/FormConfigWizardModal.tsx` *(Updated)*
14. `frontend/src/features/studentDirectory/pages/StudentDirectoryPage.tsx` *(Updated)*
15. `frontend/scripts/verify-sys-help-01.mjs` *(New — Playwright browser verification script)*

---

## 4. Verification & Acceptance Criteria Matrix (HELP-01 to HELP-20)

| ID | Tiêu chí nghiệm thu | Trạng thái | Bằng chứng kiểm chứng (Evidence) |
|---|---|---|---|
| **HELP-01** | Trang `/admin/reference-data` có `Hướng dẫn sử dụng` dễ tìm | **PASS** | Nút `? Hướng dẫn sử dụng` (`[data-onboarding-id="help-trigger-btn"]`) đặt tại thanh công cụ trang. Xem ảnh `sys_help_01_refdata_overview_banner.png`. |
| **HELP-02** | Lời mời onboarding lần đầu không blocking, có `Để sau`/`Không hỏi lại` | **PASS** | `FirstTimeOnboardingBanner` hiển thị gọn phía trên bộ lọc, không che màn hình, có đầy đủ nút `Bắt đầu`, `Quy trình đầy đủ`, `Để sau`, `Không hỏi lại`. |
| **HELP-03** | Có thể mở tour lại bất cứ lúc nào | **PASS** | Mở qua nút `Hướng dẫn sử dụng` -> `Xem lại Tour A` / `Xem lại từ đầu` hoặc bấm trực tiếp vào thanh quy trình 5 bước (`ProcessFlowStrip`). |
| **HELP-04** | Overview chỉ đúng vị trí Search, Catalog, Items, Add, OwnerModule | **PASS** | Đã kiểm chứng qua Playwright chạy đủ 6 bước `A1` → `A6` (`sys_help_01_tour_a_step4_spotlight.png`). |
| **HELP-05** | Tour giải thích OwnerModule khác màn hình áp dụng | **PASS** | Thể hiện rõ ở Bước A4, Bước B2, Bước B4, tooltip cột `Phân hệ` và hộp thông báo `OwnerModuleBindingNotice`. |
| **HELP-06** | Tour hướng dẫn Catalog → Items → Form Application → Preview → Publish | **PASS** | Đã kiểm chứng qua Playwright chạy xuyên suốt Bước `B1` → `B9` (`sys_help_01_tour_b_step2_catalog_drawer.png`, `sys_help_01_tour_b_step8_wizard_preview.png`). |
| **HELP-07** | Tour hướng dẫn kiểm tra kết quả ở Student Drawer và Quick Entry | **PASS** | Bước `B10` và `StudentVerificationBanner` tại `/students` hỗ trợ mở thử Drawer và chuyển sang Lưới nhập nhanh (`sys_help_01_tour_b_step10_student_verify.png`). |
| **HELP-08** | Không tự tạo/sửa/xuất bản dữ liệu khi chỉ xem tour | **PASS** | Mọi bước trong Tour A & Tour B chỉ spotlight/mở giao diện xem; thao tác `Tạo mới` hoặc `Xuất bản ngay` bắt buộc người dùng tự bấm và xác nhận qua `ConfirmDialog`. |
| **HELP-09** | Tooltip trên action icons có label dễ hiểu, keyboard accessible | **PASS** | `HelpTooltip` hỗ trợ `focus`/`blur`/`mouseenter`/`Escape`, `role="tooltip"`, `aria-describedby`. Đã test focus bàn phím và `Escape` trong Playwright. |
| **HELP-10** | Read-only permission không có CTA vượt quyền | **PASS** | Đã kiểm chứng với tài khoản chỉ có `system.reference_data.view`: ẩn hoàn toàn nút thêm/cấu hình, hiển thị `readOnlyFallbackText` (`sys_help_01_responsive_1280_readonly.png`). |
| **HELP-11** | Tour hoạt động khi empty data, hidden target, missing permissions | **PASS** | Khi mục tiêu chưa mở trong DOM, `OnboardingTour` tự động chuyển sang chế độ thẻ nổi gọn ở góc màn hình kèm hướng dẫn mà không treo hay crash. |
| **HELP-12** | Close/skip/logout/route change không để overlay hoặc scroll lock sót | **PASS** | Overlay dùng `pointer-events-none`, không khóa cuộn trang, tự động tháo gỡ (`unmount`) khi đóng tour, đổi sang route ngoài phạm vi hoặc đăng xuất. |
| **HELP-13** | Progress/dismissed lưu đúng user + version và replay được | **PASS** | Lưu tại `localStorage` theo khóa `shd_refdata_onboarding_${userId}_v1.0.0`, có nút khôi phục lời mời và nút `Xem lại`. |
| **HELP-14** | Checklist không tự báo hoàn thành sai trạng thái Publish | **PASS** | Mục 1–4 trong `HelpButton.tsx` đối chiếu trực tiếp từ dữ liệu thật (`useCatalogs`, `useFormPublishedSchema('STUDENT_PROFILE')`), mục 5–6 ghi rõ `"Cần người dùng kiểm tra"` (`sys_help_01_help_center_checklist.png`). |
| **HELP-15** | Không phá Layout/Sidebar/Modal/DataGrid khi viewport nhỏ | **PASS** | Đã kiểm chứng ở độ phân giải `1440x900` và `1280x768` (`sys_help_01_responsive_1280_readonly.png`). |
| **HELP-16** | Tab/Enter/Esc, focus/aria/reduced motion hợp lệ | **PASS** | Hỗ trợ `ArrowRight`, `ArrowLeft`, `Escape`, `Tab` focus cycling trong thẻ tour, trả focus về nút kích hoạt khi đóng, và tôn trọng `prefers-reduced-motion`. |
| **HELP-17** | Frontend TypeScript strict + Vite build PASS | **PASS** | `cd frontend && npm run build` (`tsc && vite build`) thành công với exit code `0` (built in 5.58s). |
| **HELP-18** | Không regression Catalog, Items, Form Wizard, Student Drawer/Grid | **PASS** | Toàn bộ chức năng danh mục, giá trị, cấu hình biểu mẫu và danh bạ học viên hoạt động bình thường. |
| **HELP-19** | Không thêm backend/DB/new framework không cần thiết | **PASS** | Không thay đổi Backend/DB, không thêm thư viện ngoài. |
| **HELP-20** | Báo cáo nêu PASS/FAIL/BLOCKED/NOT VERIFIED trung thực | **PASS** | Báo cáo đầy đủ kết quả thực thi và ảnh chụp trình duyệt thực tế. |

---

## 5. Build & Verification Commands Log

```bash
# 1. TypeScript strict check & Production Vite Build
cd frontend && npm run build
# Exit code: 0 (2652 modules transformed, built in 5.58s)

# 2. Live Browser E2E Verification (Playwright)
cd frontend && node scripts/verify-sys-help-01.mjs
# Exit code: 0 (All steps A1-A6, B1-B10, Tooltip accessibility, Checklist, Read-only guard, and Responsive 1280x768 verified)
```

---

## 6. Known Limitations & Notes
- Trạng thái tiến độ hướng dẫn (`dismissedInvite`, `completedTours`, `manualChecklist`) trong phạm vi MVP được lưu trên trình duyệt theo từng `userId + tourVersion` (`localStorage`), chưa đồng bộ đa thiết bị qua cơ sở dữ liệu nhằm giữ kiến trúc tinh gọn đúng yêu cầu.
