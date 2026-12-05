# SHD OneERP — MASTER AI AGENT PROMPT
## SYS-HELP-01 — Production Onboarding & Contextual Help for Master Data / Dynamic Forms

> **Mục đích:** Triển khai hướng dẫn tương tác ngay trong sản phẩm để người dùng tự biết cách **tạo nhóm danh mục → thêm giá trị → ánh xạ vào biểu mẫu → xuất bản → sử dụng trong Student Profile Drawer và Student Quick Entry DataGrid**.
>
> **Loại task:** IMPLEMENTATION — phải review source, chỉnh sửa code thật, kiểm thử trên browser, báo cáo kết quả.
>
> **Môi trường ứng dụng tham chiếu:** `http://localhost:3111/admin/reference-data` (DEV). Xác minh URL/port thực tế khi chạy.
>
> **Phạm vi:** Reference Data UI, Catalog Detail/Items, Form Application Wizard, Preview/Publish, context help ở Student Drawer và Quick Entry. Không mở rộng backend business logic / database nếu không cần.
>
> **PO APPROVED:** Onboarding trong sản phẩm, có thể bỏ qua, xem lại; không phải tài liệu hướng dẫn riêng biệt hay tooltip trang trí.

---

## 0. QUY TẮC CODE — MANDATORY BEFORE CODING

1. **Đọc toàn bộ rule liên quan trong workspace `.cursor/rules/` trước khi thay đổi file.** Phải xác minh các file và phiên bản thực tế, không dựa vào bản chép từ prompt. Đặc biệt xem `00-stack-reality.mdc`, `10-migration-workflow.mdc`, `15-backend-stored-procedure.mdc` và các rule UI/UX, Common Components, Security/GBAC, Bug Fix, Permission, Naming, Testing, Do/Don't.
2. Đối chiếu các tài liệu nền: `07_UI_UX_STANDARDS.md`, `16_PLATFORM_SERVICES_CONTRACTS.md`, `21_MODULE_AND_FEATURE_REGISTRY_FOUNDATION.md`; xem code thật của SYS-REF-01/02 và SYS-FORM-01/02/03.
3. Giữ kiến trúc **React 18, TypeScript strict, Vite, Tailwind, TanStack Query; `.NET 10 Modular Monolith, EF Core Write, Stored Procedures qua ISpExecutor cho GET`** khi có backend change được duyệt.
4. **Ưu tiên tái sử dụng** `frontend/src/components/common/`: `PageContainer`, `SideDrawer`, `Modal`, `DataGrid`, `Tooltip/Popover` nếu có, `Can/RequireAuth`, Toast, Button, Help icon, Dialog và focus management đang có. Chỉ mở rộng common component khi thực sự cần và bảo đảm backward compatibility.
5. Không thêm tour library (Shepherd, Intro.js, Driver.js, React Joyride, v.v.) khi chưa kiểm tra dependency/component đang có và chưa chứng minh lợi ích. Nếu thiếu, ưu tiên implementation gọn với primitives hiện tại; không tạo framework onboarding quá mức.
6. Không thay đổi business rules, DB schema, Dynamic Form contract, Draft/Publish behavior, GBAC, Audit, RowVersion hoặc CRUD để dựng tour. Không bypass quyền. Không đưa secrets, PII, session token vào analytics/screenshots/logs.
7. Không Git commit/push/pull/reset/clean/branch khi chưa có phê duyệt riêng. Không DROP/reset database. ISSUE-013 về credentials vẫn thuộc technical debt đã được PO tạm hoãn; không mở lại trong task này.
8. Nếu rule của workspace xung đột với đề xuất UX/implementation trong prompt này, ưu tiên rule và báo rõ điểm xung đột; không tự ý sửa rule.

---

## 1. PRODUCT GOAL & USER JOURNEY

### 1.1. Vấn đề thực tế

Trang `/admin/reference-data` hiện có các thao tác **Thêm nhóm danh mục**, tra cứu theo Code/Tên, lọc phân hệ/trạng thái/chế độ, xem số giá trị và các hành động theo từng Catalog. Người dùng chưa chắc hiểu:

- Khi nào cần tạo Catalog mới, khi nào chỉ thêm Item vào Catalog đã có.
- **OwnerModule (phân hệ sở hữu)** không có nghĩa là đã được **áp dụng vào màn hình**.
- Làm sao truy cập tab **“Áp dụng vào biểu mẫu”**, chọn `Screen → Tab/Section → Field/Control`.
- Khác nhau giữa `DRAWER`, `QUICK_ENTRY_GRID`, `BOTH`.
- `Draft`, `Preview`, `Publish` khác nhau; Publish xong cần kiểm chứng ở cả Drawer và Grid.
- `SYSTEM_CONTROLLED` không thể tùy tiện quản trị như `ADMIN_MANAGED`.

### 1.2. Đích UX

Một admin mới có quyền hợp lệ phải tự hoàn thành quy trình không cần hỗ trợ lập trình viên. Hệ thống **hướng dẫn nhưng không tự động tạo, sửa, publish dữ liệu**; các hành động ghi phải do người dùng xác nhận thật.

Hình thức triển khai gồm **3 lớp**:

1. **Guided Tour**: điểm neo/spotlight, hướng dẫn từng bước theo ngữ cảnh; có Tiếp, Quay lại, Bỏ qua, Hoàn tất, bước X/Y.
2. **Contextual Tooltips & Inline Help**: giải thích biểu tượng, quyền, form fields, trạng thái, thông báo validation và ý nghĩa binding.
3. **Onboarding Checklist / Help Center Entry**: danh sách việc cần thực hiện và nút “Xem hướng dẫn lại”; không biến checklist thành quyền hay bắt người dùng hoàn thành mới được sử dụng app.

---

## 2. ENTRY POINTS & IA

### 2.1. Trang danh sách Reference Data

- Thêm action **`? Hướng dẫn sử dụng`** ở page toolbar gần nút `Thêm nhóm danh mục`; giữ responsive, không làm toolbar tràn ngang.
- Lần truy cập đầu của người có quyền: hiển thị **lời mời nhỏ, không che toàn màn hình**, như “Bạn muốn được hướng dẫn cấu hình dữ liệu nguồn vào biểu mẫu?” với `Bắt đầu` / `Để sau` / `Không hỏi lại`.
- Người dùng luôn có thể mở lại tour qua nút `Hướng dẫn sử dụng` hoặc mục trợ giúp trên trang.
- Trình bày quy trình ngắn gọn: `1 Nhóm danh mục → 2 Giá trị → 3 Áp dụng → 4 Preview/Publish → 5 Kiểm tra kết quả`.

### 2.2. Trong Catalog Detail / Items

- Tooltip tại action `Xem giá trị`, `Sửa Catalog`, `Kích hoạt/Vô hiệu hóa` và số Item; dùng nhãn đúng code thực tế, tránh đoán icon.
- Có link/nút **`Hướng dẫn bước này`** trong danh sách Items (nếu không làm nặng UI).
- Empty state của Catalog Items: “Chưa có giá trị. Thêm các lựa chọn để dùng trong Dropdown” kèm action phù hợp quyền.

### 2.3. Tab “Áp dụng vào biểu mẫu” & Wizard

- Giải thích `Chọn màn hình`, `Tab`, `Section`, `Loại trường`, `Catalog`, `Drawer/Grid/Both`, `Bắt buộc`, `Hiển thị mặc định`, `Quyền/Phân loại`, `Preview`, `Draft`, `Publish`.
- Tooltip quan trọng: **“Phân hệ sở hữu danh mục không quyết định màn hình hiển thị. Phải tạo Form Application Binding.”**
- Chỉ hiển thị màn hình/tab/slot thực sự đã đăng ký trong Form Registry; không tạo tùy ý một binding không hợp lệ.

---

## 3. GUIDED TOUR — CÁC BƯỚC CHI TIẾT

**Tour A: Khám phá nhanh tại `/admin/reference-data`** (5–6 bước, hoàn thành ~ngắn, read-only được nếu không có quyền sửa):

| Bước | Target (semantic id do agent gắn) | Hướng dẫn tiếng Việt | Hành động |
|---|---|---|---|
| A1 | Page title / Help CTA | “Đây là nơi quản lý dữ liệu nguồn dùng chung cho nhiều màn hình ERP.” | Tiếp |
| A2 | Catalog Search & Filters | “Tìm danh mục có sẵn trước để tránh tạo trùng.” | Tiếp |
| A3 | Catalog list + Code | “Mỗi nhóm danh mục chứa nhiều giá trị. Mã nhóm là định danh ổn định.” | Tiếp |
| A4 | OwnerModule + Mode columns | “Phân hệ sở hữu khác vị trí áp dụng. `SYSTEM_CONTROLLED` bị giới hạn chỉnh sửa.” | Tiếp |
| A5 | Item count / Items action | “Mở một nhóm để quản lý các lựa chọn của Dropdown.” | Tiếp hoặc mở Catalog theo user action |
| A6 | Add Catalog / Form Application entry | “Tạo nhóm mới hoặc mở nhóm đã có để cấu hình áp dụng vào biểu mẫu.” | Kết thúc / Bắt đầu hướng dẫn thực hành |

**Tour B: Hướng dẫn quy trình đầy đủ — thực hiện theo ngữ cảnh, có thể đi qua nhiều màn hình**:

| Bước | Màn hình | Nội dung help / callout | Guard |
|---|---|---|---|
| B1 | Catalog list | Chọn Catalog có sẵn hoặc nhấn `Thêm nhóm danh mục` | Nếu chỉ có quyền view: hướng dẫn xem, không yêu cầu tạo |
| B2 | Catalog form | Giải thích Code, Name, Owner Module, ADMIN_MANAGED và lưu | Không tự điền hoặc tự lưu giá trị production |
| B3 | Items | Thêm các Item như Code/Name/Order/Active; Items là lựa chọn hiển thị trong form | Dùng giá trị đã có; không seed giả vào DB |
| B4 | Form Application | Mở tab `Áp dụng vào biểu mẫu`; cho biết màn hình nào đang sử dụng Catalog | Chỉ với binding được phép |
| B5 | Binding wizard | Chọn `STUDENT_PROFILE` rồi tab/section có trong registry | Đọc schema runtime thực tế |
| B6 | Field settings | Chọn nhãn, mã trường, loại điều khiển, required/readonly/classification | Gắn chú giải ý nghĩa từng field |
| B7 | Display targets | `DRAWER`, `QUICK_ENTRY_GRID` hoặc `BOTH`; Grid có cell editor và cột hiển thị mặc định | Không cho cấu hình bất khả thi |
| B8 | Preview | Xem thử cả Drawer và Grid, không ảnh hưởng published schema | Không ghi dữ liệu runtime |
| B9 | Publish | Giải thích Draft và Published, nhấn Publish chỉ khi user chủ động xác nhận | Bắt buộc quyền quản trị phù hợp |
| B10 | Verify runtime | Mở đúng `Student Profile Drawer` và `Student Quick Entry` để thấy trường/cột sau publish | Không tạo học viên hoặc save dữ liệu thay user |

**Tour C (tùy chọn sau MVP):** `Repeatable Group` — phân biệt trường đơn với nhóm lặp GPA/gia đình/thu nhập, cách cấu hình `BUSINESS_COLLECTION` và `CUSTOM_COLLECTION`, xem preview Drawer sub-grid và Grid summary editor. Nếu có wizard thực tế trong V3, gắn contextual help vào đó; không bắt buộc tạo tour riêng để nghiệm thu MVP.

### Các nguyên tắc bắt buộc cho tour

- Không mở/navigating sang màn hình khác bất ngờ: chỉ chuyển route khi người dùng chọn nút rõ nghĩa như `Đi tới Giá trị danh mục`.
- `Next/Back` phải xử lý điều kiện thực tế: mở/đóng Drawer/Modal, đổi tab, fetch bất đồng bộ; không neo vào element chưa render.
- Nếu mục tiêu chưa có (data rỗng, responsive khác, thiếu permission), chuyển sang bước giải thích thay thế hoặc skip bước một cách rõ ràng, **không crash/treo tour**.
- Khi người dùng đóng Modal, đổi route, log out hoặc đổi tài khoản, phải dọn overlay/focus/scroll lock.
- Không tự nhấn Save/Publish/Deactivate/Upload. Chỉ spotlight/hướng dẫn, để user click thực.
- Tiến độ tour độc lập với việc có dữ liệu thật hay chưa; **tour hoàn thành không đồng nghĩa đã cấu hình thành công**.

---

## 4. ONBOARDING CHECKLIST

Đề xuất checklist nhỏ trong Help Popover, Side Panel hoặc section gọn ở trang Master Data:

- [ ] Kiểm tra nhóm danh mục đã tồn tại.
- [ ] Có các giá trị danh mục cần sử dụng.
- [ ] Đã tạo/đăng ký Form Application Binding.
- [ ] Đã Preview và Publish bản cấu hình.
- [ ] Đã kiểm tra trường trong Drawer.
- [ ] Đã kiểm tra cột trong Quick Entry Grid nếu target có Grid.

Checklist **không được tự xác nhận PASS chỉ vì user click “Tiếp”**. Nếu có API trạng thái/schema đã publish, derive trạng thái có căn cứ. Các bước không thể xác minh tự động thì ghi “Cần người dùng kiểm tra” hoặc manual checkbox, phân biệt rõ.

---

## 5. PRODUCTION UX & MICROCOPY

- Hiển thị tiếng Việt, dễ hiểu với nhân viên không biết lập trình; dùng từ “Nhóm danh mục”, “Giá trị”, “Màn hình áp dụng”, “Xem trước”, “Xuất bản”. Tránh lạm dụng “binding”, “schema”, “CRUD” trong text cho end-user.
- Tooltip ngắn 1–2 câu; tour callout tối đa 2–4 dòng, luôn nói “Tại sao” và “Tiếp theo làm gì”.
- Nút điều hướng rõ: `Tiếp (2/6)`, `Quay lại`, `Bỏ qua`, `Hoàn tất`, `Xem lại`.
- Spotlight không che control đang hướng dẫn; popover tự đổi vị trí theo viewport, không cắt mất CTA.
- Không mở tour blocking tự động mỗi lần user vào trang; hỗ trợ `Không hỏi lại` và `Xem hướng dẫn lại`.
- Có callout riêng cho `SYSTEM_CONTROLLED` và field `CONFIDENTIAL/RESTRICTED` khi người dùng cấu hình.
- Dùng màu/tokens hiện có; hỗ trợ light/dark nếu app hỗ trợ, desktop 1920/1440/1366 và tablet; overlay phù hợp scrollbar + Sidebar.
- Accessibility: keyboard Tab, Enter, Esc; focus trap khi modal thực sự modal; trả focus về trigger khi đóng; tooltip hỗ trợ focus/hover, có accessible labels, screen-reader announcements, reduced motion, không ép user đi tour.
- Không dùng ảnh GIF/video giả làm minh chứng tính năng thực thi. Nếu có animation nhẹ thì phải obey reduced-motion.

---

## 6. KIẾN TRÚC FRONTEND ĐỀ XUẤT — KHÔNG OVERENGINEER

1. Audit trước xem đã có `Tooltip`, `Popover`, `Dialog`, tour utility, per-user preference và định danh route/step registry chưa.
2. Nếu thiếu, xây feature nhỏ dạng `reference-data-onboarding/` dùng primitives hiện tại; tách `tourDefinition`, `stepResolver`, `OnboardingTour`, `HelpButton`, `ContextHelp` và `useOnboardingState` vừa đủ, tránh viết framework chung đa sản phẩm.
3. Target anchors bằng semantic attributes (ví dụ `data-onboarding-id="catalog-create"`) tại đúng component; **không dùng CSS selector dễ gãy** như `:nth-child(...)`, text content hoặc DOM hierarchy sâu.
4. Route/Modal/tab step phải dựa trên mã registry/handlers thực tế. Không hardcode giả một màn hình `Form Application` đang không tồn tại.
5. State: `tourId`, `version`, `currentStep`, `completedAt`, `dismissed`. Reuse user-preference service nếu có; nếu chưa có, MVP được lưu localStorage **theo UserId + tourVersion**, chỉ metadata không PII/secret và có replay. Nếu chính sách workspace cấm localStorage, dùng cơ chế user preference được duyệt.
6. Persist trạng thái ngay khi user chọn `Không hỏi lại`/`Hoàn tất`; có fallback an toàn nếu storage lỗi. Clear transient state khi logout/switch user.
7. Dùng existing `Can/RequireAuth` và permission snapshot để chọn tour read-only hoặc admin; không buộc người không có quyền nhìn thấy hay thực hiện nút Publish. Tour không được trở thành permission grant.
8. Trình bày progress UI và Help không làm chậm render `DataGrid`, không gây refetch vòng lặp hoặc focus conflict trong editable grid.
9. Không thêm API/backend chỉ để lưu progress trong MVP nếu chưa có nhu cầu đa thiết bị; nếu dùng trạng thái server-side thì tuân thủ full rules. Không tạo migration mặc định cho onboarding này.

---

## 7. SECURITY & PERMISSION CHECKS

- `system.reference_data.view/manage`, quyền Form Config/Publish thực tế phải được đọc từ repository; không tự phát minh permission codes hoặc hardcode `ADMINISTRATORS`.
- End-user tooltip chỉ mô tả thao tác được phép; nếu user chỉ có `view`, CTA “Tạo/Publish” không được hiện như hành động có thể thực hiện.
- Không đưa thông tin quyền, private records hoặc dữ liệu người dùng vào DOM tooltip ngoài phạm vi cho phép.
- Không sử dụng `dangerouslySetInnerHTML` cho nội dung config/help không tin cậy; text render an toàn.
- `Publish` cần confirmation và server enforcement nguyên trạng, onboarding không tự thay đổi API business flow.
- Trong kiểm thử browser, tuyệt đối không dùng thao tác tạo Catalog giả hoặc Publish thật trên dữ liệu production; sử dụng môi trường DEV và dữ liệu test có kiểm soát.

---

## 8. IMPLEMENTATION PLAN

**PHASE 1 — SOURCE/UI AUDIT**: Đọc rules, kiểm tra component/route thực tế tại `/admin/reference-data`, Catalog Detail, Items, Form Application, Wizard, Student Drawer và Quick Entry. Ghi bản đồ anchors + permissions. Không lập tài liệu dài.

**PHASE 2 — CONTEXTUAL HELP**: Thêm nút `Hướng dẫn sử dụng`, tooltip icon, inline help về OwnerModule/binding, empty state, giải thích Draft/Publish.

**PHASE 3 — TOURS**: Xây Tour A (overview) và Tour B (full workflow), xử lý route/multi-step modal, permissions, persisted dismissed/version, responsive/focus.

**PHASE 4 — CHECKLIST/VERIFY**: Hướng dẫn bước kiểm tra sau Publish cho Drawer + Grid; liên kết điều hướng đến đúng màn hình thực tế, không tự save data.

**PHASE 5 — BROWSER QA**: Login DEV theo phương thức an toàn hiện có, chạy tour từ đầu đến cuối trên app thật, thử skipped targets, permission view-only, fullscreen Drawer/Wizard, responsive.

**PHASE 6 — REGRESSION + HANDOFF**: Chạy build/tests, kiểm tra Catalog CRUD, Items, Form Binding, Publish, Student Drawer, Quick Entry không bị ảnh hưởng.

---

## 9. ACCEPTANCE CRITERIA

| ID | Tiêu chí | Evidence yêu cầu |
|---|---|---|
| HELP-01 | Trang `/admin/reference-data` có `Hướng dẫn sử dụng` dễ tìm | Browser screenshot |
| HELP-02 | Lời mời onboarding lần đầu không blocking, có `Bỏ qua`/`Không hỏi lại` | Browser test |
| HELP-03 | Có thể mở tour lại bất cứ lúc nào | Browser test |
| HELP-04 | Overview chỉ đúng vị trí Search, Catalog, Items, Add, OwnerModule | Browser screenshot |
| HELP-05 | Tour giải thích OwnerModule khác màn hình áp dụng | UI content review |
| HELP-06 | Tour hướng dẫn Catalog → Items → Form Application → Preview → Publish | Live route/wizard test |
| HELP-07 | Tour hướng dẫn kiểm tra kết quả ở Student Drawer và Quick Entry | Browser test |
| HELP-08 | Không tự tạo/sửa/xuất bản dữ liệu khi chỉ xem tour | DB/API behavior verification |
| HELP-09 | Tooltip trên action icons có label dễ hiểu, keyboard accessible | Keyboard/browser test |
| HELP-10 | Read-only permission không có CTA vượt quyền | 403/permissions check |
| HELP-11 | Tour hoạt động khi empty data, hidden target, missing permissions | Negative cases |
| HELP-12 | Close/skip/logout/route change không để overlay hoặc scroll lock sót | Browser test |
| HELP-13 | Progress/dismissed lưu đúng user + version và replay được | Browser test |
| HELP-14 | Checklist không tự báo hoàn thành sai trạng thái Publish | Test thực tế |
| HELP-15 | Không phá Layout/Sidebar/Modal/DataGrid khi viewport nhỏ | Responsive screenshot |
| HELP-16 | Tab/Enter/Esc, focus/aria/reduced motion hợp lệ | Accessibility check |
| HELP-17 | Frontend TypeScript strict + Vite build PASS | Command/log |
| HELP-18 | Không regression Catalog, Items, Form Wizard, Student Drawer/Grid | Regression checklist |
| HELP-19 | Không thêm backend/DB/new framework không cần thiết | Changed-files review |
| HELP-20 | Báo cáo nêu PASS/FAIL/BLOCKED/NOT VERIFIED trung thực | Handoff report |

Không ghi `PASS` nếu mới đọc code hoặc chỉ có mockup. Nếu browser automation chưa khả dụng, đánh dấu `NOT VERIFIED` và mô tả công việc chưa kiểm chứng.

---

## 10. COMMANDS & REPORTING

Bắt buộc chạy lệnh build theo scripts thực tế trong repository, tối thiểu:

```bash
cd frontend && npm run build
```

Chạy lint/tests/UI automation hiện có nếu được cấu hình; nếu có Playwright script hiện hữu, ưu tiên reuse thay vì tạo E2E harness mới. Ghi lệnh, exit code, số PASS/FAIL/Skipped và môi trường được kiểm chứng.

Chỉ cập nhật **một báo cáo**:

`docs/implementation/ui-ux/SYS_HELP_01_REFERENCE_DATA_ONBOARDING.md`

Báo cáo ngắn gồm: baseline UI/code audit, tour steps & selector map, files changed, code rules compliance, screenshots trước/sau, QA/AC evidence, known limitations, open issues. Không tạo nhiều tài liệu trùng lặp.

---

## 11. DEFINITION OF DONE & FINAL DIRECTIVE

`SYS-HELP-01` đạt `DONE` khi người dùng mới có thể mở hướng dẫn trong **Dữ liệu nguồn**, biết cách chuẩn bị Catalog/Items, ánh xạ Catalog vào màn hình/tab và hiểu rõ **Preview/Publish**, sau đó tự kiểm tra kết quả tại **Drawer và DataGrid nhập nhanh**; tour hoạt động trên trình duyệt thật, không phá quyền hay CRUD đã có.

**MASTER AGENT: BẮT ĐẦU THỰC THI CODE NGAY — CODE RULES FIRST, REUSE FIRST, BROWSER VERIFY.**

Không chỉ viết đề xuất. Không làm lại Dynamic Form. Không tự Publish dữ liệu. Không tự quyết định điều kiện nghiệm thu thay Product Owner.
