import type { ProductTourDefinition, ProductTourStepDefinition } from '@/components/common/onboarding';
import { COMM_PERMISSIONS } from '@/features/comm/types';
import { CRM_PERMISSIONS } from '../types';

export const CRM_TOUR_KEYS = {
  overview: 'crm.overview',
  leadsList: 'crm.leads.list',
  leadDetail: 'crm.lead.detail',
  opportunitiesBoard: 'crm.opportunities.board',
} as const;

export type CrmTourKey = (typeof CRM_TOUR_KEYS)[keyof typeof CRM_TOUR_KEYS];

export interface CrmTourStep extends ProductTourStepDefinition {
  /** Người dùng cần có TẤT CẢ mã quyền này thì bước mới được giữ lại. */
  requiredPermissions?: string[];
  /** Người dùng cần có ÍT NHẤT MỘT mã quyền này thì bước mới được giữ lại. */
  requiredAnyPermissions?: string[];
}

export interface CrmTourDefinition extends Omit<ProductTourDefinition, 'steps'> {
  tourKey: CrmTourKey;
  steps: CrmTourStep[];
}

export const CRM_OVERVIEW_TOUR: CrmTourDefinition = {
  tourKey: CRM_TOUR_KEYS.overview,
  version: '1.0.0',
  title: 'Hướng dẫn CRM',
  steps: [
    {
      id: 'welcome',
      title: 'Chào mừng đến CRM',
      description:
        'CRM giúp theo dõi khách hàng từ lúc để lại thông tin đến khi ký hợp đồng du học. Bạn có thể bấm Bỏ qua và xem lại hướng dẫn bất cứ lúc nào.',
      presentation: 'modal',
    },
    {
      id: 'leads',
      title: 'Quản lý Lead',
      description:
        'Mỗi khách quan tâm là một lead. Bắt đầu ngày làm việc với view "Lead của tôi đang mở" để xử lý kịp thời các khách mới.',
      targetSelector: '[data-tour="crm-leads-views"], [data-tour="crm-nav-leads"]',
      presentation: 'spotlight',
      placement: 'bottom',
      missingTarget: 'fallback',
    },
    {
      id: 'sla',
      title: 'SLA phản hồi',
      description:
        'Lead mới giao có hạn liên hệ theo giờ làm việc (Nóng 15 phút, Ấm 2 giờ). Quá hạn mà chưa phản hồi, lead sẽ bị thu hồi.',
      targetSelector: '[data-tour="crm-leads-sla-col"], [data-tour="crm-lead-sla"], [data-tour="crm-nav-sla"]',
      presentation: 'spotlight',
      placement: 'bottom',
      missingTarget: 'fallback',
    },
    {
      id: 'consultation',
      title: 'Ghi nhật ký tư vấn',
      description:
        'Sau mỗi cuộc gọi hoặc trao đổi Zalo, ghi nhật ký ngay tại trang lead để dừng đồng hồ SLA và hẹn lịch gọi lại.',
      targetSelector: '[data-tour="crm-lead-consultation"]',
      presentation: 'tooltip',
      placement: 'bottom',
      missingTarget: 'fallback',
    },
    {
      id: 'household-consent',
      title: 'Gia đình & đồng ý liên lạc',
      description:
        'Phụ huynh, học sinh và quyền đồng ý liên hệ được lưu riêng biệt. Hệ thống không gửi tin tiếp thị khi chưa có sự đồng ý.',
      presentation: 'modal',
    },
    {
      id: 'opportunities',
      title: 'Cơ hội & pipeline',
      description:
        'Khi khách có nhu cầu rõ ràng, chuyển lead thành cơ hội và kéo thả qua từng giai đoạn đến khi chốt hợp đồng.',
      targetSelector: '[data-tour="crm-nav-opportunities"], [data-tour="crm-opp-board"]',
      presentation: 'spotlight',
      placement: 'right',
      missingTarget: 'fallback',
    },
    {
      id: 'send-message',
      title: 'Gửi tin cho khách',
      description:
        'Gửi Email, Zalo hoặc SMS theo mẫu đã duyệt ngay trong CRM. Hệ thống tự kiểm tra trạng thái đồng ý trước khi gửi.',
      targetSelector: '[data-tour="crm-lead-send-btn"], [data-tour="crm-nav-comm-inbox"], [data-tour="crm-nav-comm-messages"]',
      presentation: 'spotlight',
      placement: 'bottom',
      missingTarget: 'fallback',
      requiredPermissions: [COMM_PERMISSIONS.messageSend],
    },
    {
      id: 'notifications',
      title: 'Thông báo',
      description:
        'Chuông thông báo báo ngay khi có lead mới giao, sắp quá hạn SLA hoặc khách vừa nhắn tin phản hồi.',
      targetSelector: '[data-tour="notification-bell"]',
      presentation: 'spotlight',
      placement: 'bottom',
      missingTarget: 'fallback',
    },
    {
      id: 'help-button',
      title: 'Xem lại hướng dẫn',
      description:
        'Bấm nút Hướng dẫn ở đầu trang CRM để mở lại hướng dẫn màn hiện tại, hoặc chọn "Xem lại hướng dẫn CRM" trong menu.',
      targetSelector: '[data-tour="crm-tour-button"]',
      presentation: 'spotlight',
      placement: 'bottom',
      missingTarget: 'fallback',
    },
  ],
};

export const CRM_LEADS_LIST_TOUR: CrmTourDefinition = {
  tourKey: CRM_TOUR_KEYS.leadsList,
  version: '1.0.0',
  title: 'Hướng dẫn danh sách Lead',
  steps: [
    {
      id: 'views',
      title: 'View đã lưu',
      description:
        'Chọn nhanh các danh sách cài sẵn như "Lead của tôi đang mở" hoặc lưu bộ lọc hay dùng thành view riêng của bạn.',
      targetSelector: '[data-tour="crm-leads-views"]',
      presentation: 'spotlight',
      placement: 'bottom',
      missingTarget: 'fallback',
    },
    {
      id: 'search-filter',
      title: 'Tìm kiếm & bộ lọc',
      description:
        'Nhấn phím / để tìm theo mã, tên, SĐT, email hoặc mở Bộ lọc để lọc theo trạng thái, chương trình và SLA.',
      targetSelector: '[data-tour="crm-leads-search-filter"]',
      presentation: 'spotlight',
      placement: 'bottom',
      missingTarget: 'fallback',
    },
    {
      id: 'sla-column',
      title: 'Cột hạn SLA',
      description:
        'Theo dõi thời gian còn lại để liên hệ lần đầu cho từng lead. Bấm tiêu đề cột để sắp xếp lead sắp quá hạn lên đầu.',
      targetSelector: '[data-tour="crm-leads-sla-col"]',
      presentation: 'spotlight',
      placement: 'bottom',
      missingTarget: 'fallback',
    },
    {
      id: 'create-lead',
      title: 'Tạo lead thủ công',
      description:
        'Dùng khi khách gọi hotline hoặc đến văn phòng. Lead từ biểu mẫu website sẽ tự động đổ về danh sách này.',
      targetSelector: '[data-tour="crm-leads-create"]',
      presentation: 'spotlight',
      placement: 'bottom',
      missingTarget: 'skip',
      requiredPermissions: [CRM_PERMISSIONS.leadCreate],
    },
  ],
};

export const CRM_LEAD_DETAIL_TOUR: CrmTourDefinition = {
  tourKey: CRM_TOUR_KEYS.leadDetail,
  version: '1.0.0',
  title: 'Hướng dẫn trang chi tiết Lead',
  steps: [
    {
      id: 'sla-strip',
      title: 'Dải theo dõi SLA',
      description:
        'Hiển thị hạn phản hồi lần đầu và số phút làm việc còn lại. Đồng hồ SLA tự dừng khi bạn ghi nhận tư vấn đầu tiên.',
      targetSelector: '[data-tour="crm-lead-sla"]',
      presentation: 'spotlight',
      placement: 'bottom',
      missingTarget: 'skip',
    },
    {
      id: 'consultation',
      title: 'Ghi nhận tư vấn',
      description:
        'Ghi lại kênh liên hệ, kết quả, nội dung trao đổi và hẹn ngày gọi lại sau mỗi lần tư vấn. Nhấn Ctrl + Enter để lưu nhanh.',
      targetSelector: '[data-tour="crm-lead-consultation"]',
      presentation: 'spotlight',
      placement: 'bottom',
      missingTarget: 'skip',
    },
    {
      id: 'household-consent',
      title: 'Gia đình & đồng ý liên lạc',
      description:
        'Quản lý thông tin phụ huynh, học sinh và trạng thái đồng ý nhận tin theo từng mục đích ngay tại đây.',
      targetSelector: '[data-tour="crm-lead-household"], [data-tour="crm-lead-consent"]',
      presentation: 'spotlight',
      placement: 'top',
      missingTarget: 'fallback',
    },
    {
      id: 'send-message',
      title: 'Gửi tin cho khách',
      description:
        'Gửi Zalo, SMS hoặc Email theo mẫu đã duyệt ngay trên trang lead. Hệ thống tự kiểm tra quyền đồng ý trước khi gửi.',
      targetSelector: '[data-tour="crm-lead-send-btn"]',
      presentation: 'spotlight',
      placement: 'bottom',
      missingTarget: 'skip',
      requiredPermissions: [COMM_PERMISSIONS.messageSend],
    },
    {
      id: 'messages-card',
      title: 'Thẻ tin nhắn',
      description:
        'Xem nhanh lịch sử tin nhắn gửi đi và tin khách phản hồi, kèm trạng thái gửi hoặc lý do bị chặn.',
      targetSelector: '[data-tour="crm-lead-messages"]',
      presentation: 'spotlight',
      placement: 'top',
      missingTarget: 'skip',
    },
    {
      id: 'convert-opportunity',
      title: 'Chuyển thành cơ hội',
      description:
        'Khi lead đã đủ điều kiện, bấm nút này để tạo cơ hội và theo dõi tiến độ tư vấn trên pipeline.',
      targetSelector: '[data-tour="crm-lead-convert-btn"]',
      presentation: 'spotlight',
      placement: 'bottom',
      missingTarget: 'skip',
    },
  ],
};

export const CRM_OPPORTUNITIES_BOARD_TOUR: CrmTourDefinition = {
  tourKey: CRM_TOUR_KEYS.opportunitiesBoard,
  version: '1.0.0',
  title: 'Hướng dẫn bảng Cơ hội',
  steps: [
    {
      id: 'mode-pipeline',
      title: 'Pipeline & chế độ xem',
      description:
        'Chọn pipeline làm việc và chuyển đổi nhanh giữa bảng Kanban theo giai đoạn hoặc Danh sách tổng hợp.',
      targetSelector: '[data-tour="crm-opp-mode"]',
      presentation: 'spotlight',
      placement: 'bottom',
      missingTarget: 'fallback',
    },
    {
      id: 'toolbar',
      title: 'Tìm kiếm, view & bộ lọc',
      description:
        'Tìm cơ hội theo mã hoặc tên học sinh, chọn view đã lưu và lọc nhanh theo người phụ trách hoặc điều kiện.',
      targetSelector: '[data-tour="crm-opp-toolbar"]',
      presentation: 'spotlight',
      placement: 'bottom',
      missingTarget: 'fallback',
    },
    {
      id: 'board',
      title: 'Kéo thả chuyển giai đoạn',
      description:
        'Kéo thả thẻ cơ hội sang cột giai đoạn mới để cập nhật tiến độ; nếu giai đoạn có điều kiện bắt buộc, hệ thống sẽ nhắc hoàn tất.',
      targetSelector: '[data-tour="crm-opp-board"], [data-tour="crm-opp-list"]',
      presentation: 'spotlight',
      placement: 'top',
      missingTarget: 'fallback',
    },
  ],
};

export const CRM_TOUR_DEFINITIONS: readonly CrmTourDefinition[] = [
  CRM_OVERVIEW_TOUR,
  CRM_LEADS_LIST_TOUR,
  CRM_LEAD_DETAIL_TOUR,
  CRM_OPPORTUNITIES_BOARD_TOUR,
];

export const CRM_TOUR_VERSION_MAP: Record<CrmTourKey, string> = {
  [CRM_TOUR_KEYS.overview]: CRM_OVERVIEW_TOUR.version,
  [CRM_TOUR_KEYS.leadsList]: CRM_LEADS_LIST_TOUR.version,
  [CRM_TOUR_KEYS.leadDetail]: CRM_LEAD_DETAIL_TOUR.version,
  [CRM_TOUR_KEYS.opportunitiesBoard]: CRM_OPPORTUNITIES_BOARD_TOUR.version,
};

export function isStepAllowed(step: CrmTourStep, canAccess: (permission: string) => boolean): boolean {
  if (step.requiredPermissions?.length && !step.requiredPermissions.every((p) => canAccess(p))) {
    return false;
  }
  if (step.requiredAnyPermissions?.length && !step.requiredAnyPermissions.some((p) => canAccess(p))) {
    return false;
  }
  return true;
}

export function filterTourForUser(
  definition: CrmTourDefinition,
  canAccess: (permission: string) => boolean
): ProductTourDefinition | null {
  const steps: ProductTourStepDefinition[] = definition.steps
    .filter((step) => isStepAllowed(step, canAccess))
    .map(({ requiredPermissions: _req, requiredAnyPermissions: _any, ...base }) => base);

  if (steps.length === 0) return null;
  return {
    tourKey: definition.tourKey,
    version: definition.version,
    title: definition.title,
    steps,
  };
}

export function buildCrmToursForUser(canAccess: (permission: string) => boolean): ProductTourDefinition[] {
  return CRM_TOUR_DEFINITIONS.map((def) => filterTourForUser(def, canAccess)).filter(
    (def): def is ProductTourDefinition => def !== null
  );
}

export function isCrmOrCommRoute(pathname: string): boolean {
  return (
    pathname === '/crm' ||
    pathname.startsWith('/crm/') ||
    pathname === '/comm' ||
    pathname.startsWith('/comm/')
  );
}

export function isPublicTourExcludedRoute(pathname: string): boolean {
  return (
    pathname === '/login' ||
    pathname.startsWith('/login/') ||
    pathname === '/change-password' ||
    pathname === '/403' ||
    pathname === '/p' ||
    pathname.startsWith('/p/')
  );
}

export function getScreenTourKeyForRoute(pathname: string): CrmTourKey | null {
  const normalized = pathname.endsWith('/') && pathname.length > 1 ? pathname.slice(0, -1) : pathname;
  if (normalized === '/crm/leads') return CRM_TOUR_KEYS.leadsList;
  if (normalized === '/crm/opportunities') return CRM_TOUR_KEYS.opportunitiesBoard;
  if (normalized.startsWith('/crm/leads/')) {
    const rest = normalized.slice('/crm/leads/'.length);
    if (rest && rest !== 'sla' && !rest.includes('/')) {
      return CRM_TOUR_KEYS.leadDetail;
    }
  }
  return null;
}

const CRM_NAV_ENTRY_PERMISSIONS = [
  CRM_PERMISSIONS.leadView,
  CRM_PERMISSIONS.leadOwn,
  'crm.opportunity.view',
  'crm.sla.view',
  'crm.program.view',
  'crm.pipeline.view',
  'privacy.consent.admin',
  'crm.consent.view',
  'comm.template.manage',
  'comm.brand.manage',
  'comm.inbox.view',
  'comm.log.view',
] as const;

export function canSeeAnyCrmNav(
  isAdmin: boolean | undefined,
  hasPermission: (permission: string) => boolean
): boolean {
  if (isAdmin) return true;
  return CRM_NAV_ENTRY_PERMISSIONS.some((p) => hasPermission(p));
}

export function hasOpenBlockingOverlay(doc: Document | undefined = typeof document !== 'undefined' ? document : undefined): boolean {
  if (!doc) return false;
  const dialogs = doc.querySelectorAll<HTMLElement>(
    '[role="dialog"]:not([data-product-tour-dialog="true"]), [role="alertdialog"], [aria-modal="true"]:not([data-product-tour-dialog="true"])'
  );
  for (const el of Array.from(dialogs)) {
    if (el.getAttribute('aria-hidden') === 'true' || el.hasAttribute('hidden')) continue;
    if (el.getAttribute('data-state') === 'closed') continue;
    return true;
  }
  return false;
}

export interface AutoStartDecisionInput {
  tourKey: CrmTourKey;
  pathname: string;
  userId: string | null | undefined;
  isAuthenticated: boolean;
  isTourActive: boolean;
  hasBlockingOverlay: boolean;
  ready: boolean;
  isRegistered: boolean;
  isSeen: (tourKey: CrmTourKey, version: string) => boolean;
}

/**
 * Quyết định thuần có tự mở tour hay không:
 * - Không mở trên route công khai (/login, /p/*) hoặc khi chưa đăng nhập / chưa sẵn sàng.
 * - Không mở khi tour khác đang chạy hoặc đang có modal/drawer mở.
 * - `crm.overview` chỉ tự mở trên route `/crm/*` hoặc `/comm/*`.
 * - Các tour theo màn (`crm.leads.list`, `crm.lead.detail`, `crm.opportunities.board`) chỉ tự mở
 *   khi `crm.overview` đã được xem ở phiên bản hiện tại (tránh chồng chéo với tour tổng quan).
 */
export function shouldAutoStartCrmTour(input: AutoStartDecisionInput): boolean {
  if (!input.isAuthenticated || !input.userId) return false;
  if (!input.ready || !input.isRegistered) return false;
  if (input.isTourActive || input.hasBlockingOverlay) return false;
  if (isPublicTourExcludedRoute(input.pathname)) return false;

  const version = CRM_TOUR_VERSION_MAP[input.tourKey];
  if (input.isSeen(input.tourKey, version)) return false;

  if (input.tourKey === CRM_TOUR_KEYS.overview) {
    return isCrmOrCommRoute(input.pathname);
  }

  // Không mở tour màn con nếu tour tổng quan chưa xem (tour tổng quan được ưu tiên chạy trước).
  const overviewVersion = CRM_TOUR_VERSION_MAP[CRM_TOUR_KEYS.overview];
  if (!input.isSeen(CRM_TOUR_KEYS.overview, overviewVersion)) {
    return false;
  }

  return true;
}
