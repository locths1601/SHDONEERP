import { OnboardingTourConfig, OnboardingTourId } from './types';

export const ONBOARDING_TOUR_VERSION = '1.0.0';

export const TOUR_A_OVERVIEW: OnboardingTourConfig = {
  id: 'REF_DATA_OVERVIEW',
  version: ONBOARDING_TOUR_VERSION,
  title: 'Khám phá nhanh Dữ liệu nguồn',
  subtitle: 'Làm quen giao diện quản lý danh mục dùng chung trong 1 phút',
  estimatedTime: '1 phút',
  steps: [
    {
      id: 'A1',
      stepNumber: 1,
      title: 'Trung tâm Dữ liệu nguồn (Master Data)',
      description:
        'Đây là nơi quản lý dữ liệu nguồn dùng chung cho nhiều màn hình ERP (như Nguồn tuyển sinh, Trạng thái hồ sơ, Trình độ học vấn...).',
      whyItMatters:
        'Chuẩn hóa danh mục tại một nơi giúp dữ liệu toàn hệ thống nhất quán, tránh nhập tự do sai lệch.',
      nextAction:
        'Nhấn "Tiếp" để xem cách tra cứu danh mục có sẵn trước khi tạo mới.',
      targetSelector: '[data-onboarding-id="refdata-page-header"]',
      placement: 'bottom',
    },
    {
      id: 'A2',
      stepNumber: 2,
      title: 'Tìm kiếm & Bộ lọc phân hệ',
      description:
        'Tìm danh mục có sẵn theo mã code, tên nhóm hoặc lọc theo Phân hệ sở hữu (STUDENT, ADMISSION, PARTY...) trước để tránh tạo trùng.',
      whyItMatters:
        'Tái sử dụng nhóm danh mục đã có giúp tiết kiệm thời gian và giữ báo cáo thống nhất.',
      nextAction:
        'Kiểm tra danh sách kết quả bên dưới hoặc nhấn "Tiếp" để tìm hiểu cấu trúc bảng.',
      targetSelector: '[data-onboarding-id="catalog-search-filters"]',
      placement: 'bottom',
    },
    {
      id: 'A3',
      stepNumber: 3,
      title: 'Danh sách nhóm danh mục & Mã định danh (Code)',
      description:
        'Mỗi nhóm danh mục chứa nhiều giá trị lựa chọn. Mã nhóm (Code) là định danh ổn định và không thay đổi sau khi tạo.',
      whyItMatters:
        'Mã Code cố định giúp các biểu mẫu và báo cáo liên kết an toàn ngay cả khi bạn đổi tên hiển thị tiếng Việt.',
      nextAction:
        'Nhấn "Tiếp" để phân biệt giữa Phân hệ sở hữu và Chế độ quản trị.',
      targetSelector: '[data-onboarding-id="catalog-code-col"]',
      placement: 'bottom',
    },
    {
      id: 'A4',
      stepNumber: 4,
      title: 'Phân hệ sở hữu & Chế độ quản trị',
      description:
        'Phân hệ sở hữu (Owner Module) chỉ dùng để phân nhóm quản trị, KHÁC với vị trí áp dụng trên màn hình. Nhóm SYSTEM_CONTROLLED là danh mục lõi nên bị giới hạn ngừng sử dụng.',
      whyItMatters:
        'Chọn phân hệ STUDENT khi tạo nhóm chưa làm danh mục tự hiện lên hồ sơ học viên — bạn cần thêm bước "Áp dụng vào biểu mẫu".',
      nextAction:
        'Nhấn "Tiếp" để xem cách mở và quản lý các giá trị bên trong một nhóm danh mục.',
      targetSelector: '[data-onboarding-id="catalog-owner-mode-col"]',
      placement: 'bottom',
    },
    {
      id: 'A5',
      stepNumber: 5,
      title: 'Số lượng giá trị & Mở chi tiết nhóm',
      description:
        'Nhấn vào số lượng giá trị hoặc biểu tượng danh sách ở cột Thao tác để mở nhóm danh mục, xem các lựa chọn của Dropdown và cấu hình biểu mẫu.',
      whyItMatters:
        'Các mục con (Items) bên trong nhóm chính là những lựa chọn mà người dùng cuối sẽ thấy trong hộp chọn (Dropdown).',
      nextAction:
        'Nhấn "Tiếp" để xem nút tạo nhóm mới hoặc mở chi tiết nhóm danh mục.',
      targetSelector: '[data-onboarding-id="catalog-items-action"]',
      placement: 'left',
      contextAction: 'OPEN_FIRST_CATALOG_ITEMS',
      contextActionLabel: 'Mở thử nhóm danh mục đầu tiên',
    },
    {
      id: 'A6',
      stepNumber: 6,
      title: 'Thêm nhóm mới hoặc Cấu hình vào biểu mẫu',
      description:
        'Bạn có thể tạo nhóm danh mục mới (với quyền Quản trị) hoặc mở nhóm đã có để gắn vào màn hình Hồ sơ học viên & Lưới nhập nhanh Excel.',
      whyItMatters:
        'Hoàn tất chu trình từ Tạo danh mục → Thêm giá trị → Áp dụng vào biểu mẫu → Xuất bản chỉ trong vài bước trực quan.',
      nextAction:
        'Nhấn "Hoàn tất" hoặc chuyển sang "Hướng dẫn quy trình đầy đủ (10 bước)" để thực hành chi tiết.',
      targetSelector: '[data-onboarding-id="catalog-add-action"]',
      placement: 'bottom',
      requiresManagePermission: true,
      readOnlyFallbackText:
        'Tài khoản của bạn đang ở chế độ Xem (Read-only). Bạn có thể mở từng nhóm danh mục để tra cứu giá trị và xem nơi danh mục đang được áp dụng.',
    },
  ],
};

export const TOUR_B_WORKFLOW: OnboardingTourConfig = {
  id: 'REF_DATA_WORKFLOW',
  version: ONBOARDING_TOUR_VERSION,
  title: 'Hướng dẫn quy trình cấu hình từ A–Z',
  subtitle: 'Tạo danh mục → Thêm giá trị → Áp dụng vào biểu mẫu → Xuất bản → Kiểm chứng',
  estimatedTime: '3 phút',
  steps: [
    {
      id: 'B1',
      stepNumber: 1,
      title: 'Bước 1/10: Chọn nhóm danh mục hoặc Tạo mới',
      description:
        'Bắt đầu bằng cách kiểm tra xem nhóm danh mục bạn cần đã có trong danh sách chưa. Nếu chưa có, nhấn "+ Thêm nhóm danh mục".',
      whyItMatters:
        'Mọi trường hộp chọn (Dropdown) trên biểu mẫu đều cần một Nhóm danh mục làm nguồn dữ liệu.',
      nextAction:
        'Bạn có thể nhấn nút hỗ trợ bên dưới để mở form Tạo mới hoặc chọn một nhóm danh mục có sẵn rồi nhấn "Tiếp".',
      targetSelector: '[data-onboarding-id="catalog-add-action"]',
      placement: 'bottom',
      requiresManagePermission: true,
      readOnlyFallbackText:
        'Bạn đang ở quyền Xem (Read-only): Hãy nhấn vào một nhóm danh mục có sẵn trong bảng để xem chi tiết các bước tiếp theo.',
      contextAction: 'OPEN_CREATE_CATALOG',
      contextActionLabel: 'Mở form Thêm nhóm danh mục',
    },
    {
      id: 'B2',
      stepNumber: 2,
      title: 'Bước 2/10: Khai báo thông tin Nhóm danh mục',
      description:
        'Nhập Mã nhóm (Code viết hoa, không dấu), Tên hiển thị và chọn Phân hệ sở hữu (ví dụ: STUDENT — Hồ sơ Học viên). Các danh mục nghiệp vụ thông thường sẽ ở chế độ ADMIN_MANAGED.',
      whyItMatters:
        'Lưu ý: Phân hệ sở hữu chỉ giúp phân loại danh mục, chưa tự động gắn trường vào màn hình. Hệ thống không tự lưu thay bạn — hãy tự kiểm tra trước khi bấm Tạo mới.',
      nextAction:
        'Đóng form tạo (hoặc sau khi lưu xong), mở một nhóm danh mục để sang bước thêm Giá trị.',
      targetSelector: '[data-onboarding-id="catalog-drawer-form"]',
      placement: 'left',
      requiresManagePermission: true,
      readOnlyFallbackText:
        'Ở chế độ Xem, bạn có thể quan sát cấu trúc Mã nhóm (Code), Tên hiển thị và Phân hệ sở hữu của từng danh mục.',
      contextAction: 'OPEN_FIRST_CATALOG_ITEMS',
      contextActionLabel: 'Đi tới Giá trị danh mục',
    },
    {
      id: 'B3',
      stepNumber: 3,
      title: 'Bước 3/10: Quản lý các Giá trị danh mục (Items)',
      description:
        'Trong tab "Giá trị danh mục", nhấn "+ Thêm giá trị" để khai báo từng lựa chọn (Mã giá trị, Tên hiển thị, Thứ tự sắp xếp, Trạng thái ACTIVE).',
      whyItMatters:
        'Chỉ những giá trị có trạng thái ACTIVE mới xuất hiện trong Dropdown khi nhân viên nhập hồ sơ học viên.',
      nextAction:
        'Sau khi nhóm danh mục đã có các giá trị cần thiết, chuyển sang tab "Áp dụng vào biểu mẫu".',
      targetSelector: '[data-onboarding-id="catalog-items-toolbar"]',
      placement: 'bottom',
      requiresManagePermission: true,
      readOnlyFallbackText:
        'Danh sách này hiển thị toàn bộ các lựa chọn đang hoạt động (ACTIVE) của nhóm danh mục.',
      contextAction: 'SWITCH_TO_FORM_APP_TAB',
      contextActionLabel: 'Chuyển sang tab Áp dụng vào biểu mẫu',
    },
    {
      id: 'B4',
      stepNumber: 4,
      title: 'Bước 4/10: Mở tab "Áp dụng vào biểu mẫu"',
      description:
        'Tab này cho biết nhóm danh mục hiện đang được gắn vào màn hình nào và ở phiên bản xuất bản số mấy.',
      whyItMatters:
        'Phân hệ sở hữu danh mục không quyết định màn hình hiển thị. Bạn phải tạo cấu hình tại đây để đưa danh mục lên màn hình thực tế.',
      nextAction:
        'Nhấn nút "+ Áp dụng vào biểu mẫu" để mở trình thuật toán cấu hình 4 bước.',
      targetSelector: '[data-onboarding-id="form-app-apply-btn"]',
      placement: 'bottom',
      requiresManagePermission: true,
      readOnlyFallbackText:
        'Tại đây bạn có thể xem danh sách các màn hình và vị trí (Drawer / Quick Entry Grid) đang sử dụng nhóm danh mục này.',
      contextAction: 'OPEN_FORM_WIZARD_STEP_1',
      contextActionLabel: 'Mở trình cấu hình Áp dụng vào biểu mẫu',
    },
    {
      id: 'B5',
      stepNumber: 5,
      title: 'Bước 5/10: Chọn Màn hình & Nhóm trường (Section)',
      description:
        'Chọn màn hình đích đã đăng ký trong hệ thống (ví dụ: Hồ sơ học viên - STUDENT_PROFILE), sau đó chọn Tab và Nhóm trường (Section) nơi hộp chọn sẽ xuất hiện.',
      whyItMatters:
        'Hệ thống chỉ cho phép gắn vào các màn hình và vùng (Section) hợp lệ đã được đăng ký chuẩn nhằm bảo đảm bố cục giao diện không bị vỡ.',
      nextAction:
        'Chọn Section phù hợp rồi chuyển sang Bước 2 (Cấu hình trường).',
      targetSelector: '[data-onboarding-id="wizard-step-1-panel"]',
      placement: 'top',
      contextAction: 'WIZARD_GO_STEP_2',
      contextActionLabel: 'Chuyển sang Bước 2 trong Wizard',
    },
    {
      id: 'B6',
      stepNumber: 6,
      title: 'Bước 6/10: Thiết lập Nhãn, Loại điều khiển & Phân loại bảo mật',
      description:
        'Đặt Tên nhãn hiển thị cho người dùng cuối, chọn Hộp chọn đơn (SELECT) hoặc Chọn nhiều (MULTISELECT), cấu hình Bắt buộc nhập (Required) và Phân loại bảo mật dữ liệu (INTERNAL / CONFIDENTIAL / RESTRICTED).',
      whyItMatters:
        'Các trường đánh dấu CONFIDENTIAL hoặc RESTRICTED sẽ được kiểm soát quyền truy cập và ghi nhận nhật ký bảo mật chặt chẽ.',
      nextAction:
        'Kiểm tra thông tin trường và chuyển sang Bước 3 (Chọn nơi hiển thị).',
      targetSelector: '[data-onboarding-id="wizard-step-2-panel"]',
      placement: 'top',
      contextAction: 'WIZARD_GO_STEP_3',
      contextActionLabel: 'Chuyển sang Bước 3 trong Wizard',
    },
    {
      id: 'B7',
      stepNumber: 7,
      title: 'Bước 7/10: Chọn nơi hiển thị (Drawer, Quick Entry Grid hoặc Cả hai)',
      description:
        'Bạn có thể bật hiển thị trên Ngăn kéo chi tiết (DRAWER), tự động sinh cột trên Lưới nhập nhanh Excel (QUICK_ENTRY_GRID), hoặc bật cả hai cùng lúc.',
      whyItMatters:
        'Khi bật cho Lưới nhập nhanh Excel, hệ thống tự động cung cấp ô chọn Dropdown trong bảng và cho phép chọn "Hiện cột mặc định".',
      nextAction:
        'Chọn nơi hiển thị mong muốn rồi chuyển sang Bước 4 (Xem trước & Xuất bản).',
      targetSelector: '[data-onboarding-id="wizard-step-3-panel"]',
      placement: 'top',
      contextAction: 'WIZARD_GO_STEP_4',
      contextActionLabel: 'Chuyển sang Bước 4 (Xem trước)',
    },
    {
      id: 'B8',
      stepNumber: 8,
      title: 'Bước 8/10: Xem trước trực quan (Live Preview)',
      description:
        'Quan sát hộp Xem trước để kiểm tra nhãn hiển thị, dấu bắt buộc (*) trên Drawer và tiêu đề cột trên Lưới nhập nhanh Excel.',
      whyItMatters:
        'Bước Xem trước và Bản nháp (Draft) hoàn toàn cô lập — không làm ảnh hưởng đến giao diện mà nhân viên đang thao tác cho đến khi bạn Xuất bản.',
      nextAction:
        'Kiểm tra kỹ giao diện xem trước trước khi quyết định Xuất bản.',
      targetSelector: '[data-onboarding-id="wizard-step-4-preview"]',
      placement: 'top',
    },
    {
      id: 'B9',
      stepNumber: 9,
      title: 'Bước 9/10: Xuất bản (Publish) bản cấu hình',
      description:
        'Khi đã sẵn sàng, người quản trị chủ động nhấn "Xuất bản ngay" và xác nhận. Hệ thống sẽ tạo một phiên bản biểu mẫu mới và áp dụng ngay lập tức.',
      whyItMatters:
        'Hướng dẫn viên sẽ KHÔNG tự động nhấn Xuất bản thay bạn. Mọi thao tác xuất bản đều yêu cầu quyền quản trị và xác nhận chủ động.',
      nextAction:
        'Sau khi xuất bản (hoặc nếu bạn đang kiểm tra trường đã xuất bản trước đó), hãy sang Bước 10 để nghiệm thu trên màn hình thực tế.',
      targetSelector: '[data-onboarding-id="wizard-publish-btn"]',
      placement: 'top',
      requiresManagePermission: true,
      readOnlyFallbackText:
        'Chỉ quản trị viên có quyền cấu hình biểu mẫu mới có thể thực hiện thao tác Xuất bản.',
    },
    {
      id: 'B10',
      stepNumber: 10,
      title: 'Bước 10/10: Kiểm tra kết quả tại Hồ sơ học viên & Lưới nhập nhanh',
      description:
        'Mở màn hình "Danh bạ học viên (/students)": (1) Nhấn "+ Thêm học viên" hoặc sửa một hồ sơ để kiểm tra trường trong Drawer; (2) Chuyển sang chế độ "Nhập nhanh Excel" để kiểm tra cột mới trên lưới.',
      whyItMatters:
        'Kiểm chứng thực tế trên cả Drawer và Quick Entry Grid giúp đảm bảo nhân viên tuyển sinh trải nghiệm đúng như thiết kế.',
      nextAction:
        'Bạn có thể nhấn nút "Đi tới Danh bạ học viên" bên dưới để kiểm tra trực tiếp hoặc nhấn "Hoàn tất" để kết thúc hướng dẫn.',
      targetSelector: '[data-onboarding-id="student-verify-anchor"]',
      placement: 'bottom',
      contextAction: 'NAVIGATE_STUDENT_DRAWER',
      contextActionLabel: 'Đi tới Danh bạ học viên (/students)',
    },
  ],
};

export const ONBOARDING_TOURS: Record<OnboardingTourId, OnboardingTourConfig> = {
  REF_DATA_OVERVIEW: TOUR_A_OVERVIEW,
  REF_DATA_WORKFLOW: TOUR_B_WORKFLOW,
};
