import React from 'react';
import {
  AlarmClock,
  Mail,
  Inbox,
  SendHorizontal,
  MessageSquareQuote,
  BookUser,
  Boxes,
  Briefcase,
  Building2,
  CalendarSearch,
  ClipboardCheck,
  Megaphone,
  PenLine,
  ListChecks,
  Database,
  FileSignature,
  Kanban,
  Globe2,
  GraduationCap,
  HandCoins,
  History,
  Key,
  Landmark,
  LayoutDashboard,
  Layers,
  MapPin,
  Network,
  Receipt,
  ScrollText,
  Settings2,
  Hash,
  UserSearch,
  ShieldCheck,
  Grid3x3,
  UserCog,
  UserCheck,
  Users,
  Contact,
  ListTodo,
  Sun,
  Repeat,
  Gauge,
  BarChart3,
  DoorOpen,
  GitBranch,
  Workflow,
  UserRound,
  Laptop,
  PackageCheck,
  Target,
  UserPlus,
  CalendarRange,
  Bell,
  BellRing,
  CalendarClock,
  TrendingUp,
  Wallet,
  CalendarDays,
} from 'lucide-react';
import { taNavEntries } from '../../features/ta/registry';
import type { TaNavGroupKey } from '../../features/ta/shared';

/**
 * Cây menu chức năng SHD OneERP — quy hoạch theo phân hệ nghiệp vụ ERP:
 *   Không gian làm việc → Nghiệp vụ lõi (Học viên, Tài chính, Nhân sự, Khách hàng)
 *   → Nền tảng (Tổ chức, Cấu hình nghiệp vụ) → Quản trị hệ thống.
 * Thêm chức năng mới: thêm một mục vào đúng nhóm, kèm mã quyền xem (permission) trùng với RequireAuth của route.
 */
export interface NavItem {
  label: string;
  href: string;
  icon: React.ReactNode;
  permission: string | null;
  /** Hiện mục khi người dùng có MỘT TRONG các quyền này (bổ sung cho `permission`, vd. xem tất cả HOẶC chỉ của mình). */
  anyPermissions?: string[];
  /** Từ khoá phụ cho ô tìm nhanh chức năng (không dấu cũng được). */
  keywords?: string;
  /** Tiêu đề phân mục con trong nhóm (vd. "Hồ sơ nhân sự"); các mục cùng phân mục phải đứng liền nhau. */
  section?: string;
  /** Định danh phần tử đích cho hướng dẫn sản phẩm (`data-tour`). */
  tourId?: string;
}

export interface NavGroup {
  key: string;
  label: string;
  icon: React.ReactNode;
  /** Màu chấm nhận diện nhóm. */
  accent: string;
  items: NavItem[];
}

/**
 * Định nghĩa một cột phân hệ trên thanh Dual-Rail 56px bên trái.
 * 5 phân hệ chính ở trên + 1 phân hệ Cài đặt & Quản trị ghim dưới đáy.
 */
export interface NavRail {
  key: string;
  /** Tên đầy đủ hiển thị ở tiêu đề cột phải (204px) và tooltip. */
  label: string;
  /** Nhãn siêu gọn 1–2 chữ dưới icon cột trái 56px. */
  shortLabel: string;
  /** Mô tả ngắn dưới tiêu đề cột phải. */
  subtitle: string;
  icon: React.ReactNode;
  /** Danh sách khoá `NavGroup.key` thuộc phân hệ này. */
  groupKeys: string[];
  /** Có ghim mục `HOME_ITEM` (Tổng quan điều hành) ở đầu cột phải không. */
  includeHome?: boolean;
  /** Ghim xuống đáy cột trái 56px (dành cho Cài đặt & Quản trị). */
  pinnedBottom?: boolean;
}

const ic = 'w-[18px] h-[18px] shrink-0';

/** Quy tắc hiện mục menu: không yêu cầu quyền, là admin, có `permission`, hoặc có một trong `anyPermissions`. */
export const canSeeNavItem = (item: Pick<NavItem, 'permission' | 'anyPermissions'>, isAdmin: boolean | undefined, has: (p: string) => boolean) => {
  const perms = [...(item.permission ? [item.permission] : []), ...(item.anyPermissions ?? [])];
  return perms.length === 0 || Boolean(isAdmin) || perms.some((p) => has(p));
};

export const HOME_ITEM: NavItem = {
  label: 'Tổng quan điều hành',
  href: '/',
  icon: <LayoutDashboard className={ic} />,
  permission: null,
  keywords: 'dashboard trang chu',
};

/**
 * Mục menu do module chấm công tự khai báo (`features/ta/<khu vực>/area.ts`, gom ở `features/ta/registry.ts`):
 * thêm màn chấm công KHÔNG sửa file này. 'ta' = nhóm "Chấm công (TA)", 'me' = các màn tự phục vụ trong "Của tôi".
 */
const taNavItems = (group: TaNavGroupKey): NavItem[] =>
  taNavEntries(group).map(({ icon: Icon, ...item }) => ({ ...item, icon: <Icon className={ic} /> }));

export const NAV_GROUPS: NavGroup[] = [
  {
    key: 'me',
    label: 'Của tôi',
    icon: <UserRound className={ic} />,
    accent: 'bg-sky-400',
    // Phân mục theo chức năng: hộp việc chung ở đầu (không phân mục), rồi Hồ sơ cá nhân → Đơn từ → Chấm công, ngày phép
    // → Lương & phúc lợi → Lộ trình thăng tiến. Hai phân mục cuối đang trỏ trang "Sắp ra mắt" (pages/ComingSoonPage.tsx).
    items: [
      {
        label: 'Chờ tôi duyệt',
        href: '/approvals',
        icon: <ClipboardCheck className={ic} />,
        permission: null,
        keywords: 'cho toi duyet phe duyet don nghi viec quyet dinh nhan su cho duyet thang chuc dieu chinh luong inbox approval',
      },
      {
        label: 'Thông báo',
        href: '/notifications',
        icon: <Bell className={ic} />,
        permission: null,
        keywords: 'thong bao chuong hop thu notification inbox tuy chon nhan email ban tin gio yen lang',
      },
      {
        label: 'Tài sản của tôi',
        href: '/my-assets',
        icon: <Laptop className={ic} />,
        permission: null,
        section: 'Hồ sơ cá nhân',
        keywords: 'tai san cua toi laptop thiet bi ban giao ky nhan',
      },
      {
        label: 'Đơn nghỉ việc của tôi',
        href: '/me/offboarding',
        icon: <DoorOpen className={ic} />,
        permission: null,
        section: 'Đơn từ',
        keywords: 'don nghi viec xin nghi thoi viec resignation',
      },
      {
        label: 'Phiếu phỏng vấn nghỉ việc',
        href: '/me/exit-interviews',
        icon: <MessageSquareQuote className={ic} />,
        permission: null,
        section: 'Đơn từ',
        keywords: 'phieu phong van nghi viec exit interview khao sat',
      },
      // Màn tự phục vụ của chấm công (công, đơn công/phép/OT, quỹ phép, nghỉ bù) — khai báo ở features/ta/*/area.ts.
      ...taNavItems('me').map((item) => ({ ...item, section: 'Chấm công, ngày phép' })),
      {
        label: 'Thu nhập của tôi',
        href: '/me/compensation',
        icon: <Wallet className={ic} />,
        permission: null,
        section: 'Lương & phúc lợi',
        keywords: 'luong phuc loi phieu luong thu nhap bao hiem payslip benefit sap ra mat',
      },
      {
        label: 'Lộ trình của tôi',
        href: '/me/career',
        icon: <TrendingUp className={ic} />,
        permission: null,
        section: 'Lộ trình thăng tiến',
        keywords: 'lo trinh thang tien phat trien nghe nghiep career path sap ra mat',
      },
    ],
  },
  {
    key: 'assets',
    label: 'Tài sản & Cấp phát',
    icon: <PackageCheck className={ic} />,
    accent: 'bg-cyan-400',
    items: [
      {
        label: 'Danh sách tài sản',
        href: '/assets',
        icon: <Laptop className={ic} />,
        permission: 'asset.item.view',
        keywords: 'tai san cap phat laptop thiet bi kho ccdc tscd qr',
      },
      {
        label: 'Đề xuất cấp phát',
        href: '/assets/requests',
        icon: <ClipboardCheck className={ic} />,
        permission: 'asset.request.view',
        keywords: 'de xuat cap phat muon tai san phe duyet xuat kho',
      },
      {
        label: 'Thu hồi nghỉ việc',
        href: '/assets/clearances',
        icon: <PackageCheck className={ic} />,
        permission: 'asset.clearance.manage',
        keywords: 'thu hoi tai san nghi viec offboarding clearance',
      },
    ],
  },
  {
    key: 'tasks',
    label: 'Công việc',
    icon: <ListTodo className={ic} />,
    accent: 'bg-violet-400',
    items: [
      {
        label: 'Hôm nay của tôi',
        href: '/tasks/my-day',
        icon: <Sun className={ic} />,
        permission: 'task.item.view',
        keywords: 'cong viec hom nay my day task',
      },
      {
        label: 'Danh sách công việc',
        href: '/tasks',
        icon: <ListTodo className={ic} />,
        permission: 'task.item.view',
        keywords: 'task cong viec giao viec ra soat phe duyet',
      },
      {
        label: 'Công việc định kỳ',
        href: '/tasks/recurrences',
        icon: <Repeat className={ic} />,
        permission: 'task.item.view',
        keywords: 'dinh ky lap lai recurring hang ngay hang tuan hang thang',
      },
      {
        label: 'Workload',
        href: '/tasks/workload',
        icon: <Gauge className={ic} />,
        permission: 'task.report.view',
        keywords: 'tai cong viec workload qua tai',
      },
      {
        label: 'Báo cáo công việc',
        href: '/tasks/reports',
        icon: <BarChart3 className={ic} />,
        permission: 'task.report.view',
        keywords: 'bao cao ngay tuan thang tien do kho khan',
      },
      {
        label: 'Cấu hình rà soát & duyệt',
        href: '/tasks/review-rules',
        icon: <ShieldCheck className={ic} />,
        permission: 'task.config.manage',
        keywords: 'nguoi ra soat phe duyet cau hinh',
      },
    ],
  },
  {
    // Văn phòng số (EO-01): mỗi tab thêm mục khi ticket của lane đó có màn hình thật (không hiện tab rỗng).
    key: 'eoffice',
    label: 'Văn phòng số',
    icon: <Briefcase className={ic} />,
    accent: 'bg-sky-400',
    items: [
      {
        label: 'Tổng quan',
        href: '/eoffice/overview',
        icon: <LayoutDashboard className={ic} />,
        permission: null,
        anyPermissions: ['eoffice.meeting.view', 'eoffice.newsfeed_post.view', 'eoffice.stationery_request.view'],
        keywords: 'tong quan van phong so viec cua toi hom nay lich bai can xac nhan de nghi cho cap',
      },
      {
        label: 'Bảng tin',
        href: '/eoffice/newsfeed',
        icon: <Megaphone className={ic} />,
        permission: 'eoffice.newsfeed_post.view',
        keywords: 'bang tin tin noi bo thong bao tin tuc su kien vinh danh dang bai newsfeed',
      },
      {
        label: 'Duyệt Bảng tin',
        href: '/eoffice/newsfeed/review',
        icon: <ShieldCheck className={ic} />,
        permission: null,
        anyPermissions: ['eoffice.newsfeed_post.approve', 'eoffice.newsfeed_post.manage'],
        keywords: 'duyet bai bang tin tra lai tu choi bao cao vi pham go bai',
      },
      {
        label: 'Lịch công tác',
        href: '/eoffice/calendar',
        icon: <CalendarDays className={ic} />,
        permission: 'eoffice.meeting.view',
        keywords: 'lich cong tac lich hop phong hop tiep khach gap khach hang di cong tac dat phong lich tuan calendar meeting',
      },
      {
        label: 'Văn bản đến',
        href: '/eoffice/incoming',
        icon: <Inbox className={ic} />,
        permission: null,
        anyPermissions: ['eoffice.incoming_doc.view', 'eoffice.incoming_doc.create', 'eoffice.incoming_doc.edit'],
        keywords: 'van ban den van thu vao so cong van den so ky hieu trich yeu co quan ban hanh incoming document',
      },
      {
        label: 'Văn bản đi',
        href: '/eoffice/outgoing',
        icon: <SendHorizontal className={ic} />,
        permission: null,
        anyPermissions: ['eoffice.outgoing_doc.view', 'eoffice.outgoing_doc.create', 'eoffice.outgoing_doc.edit', 'eoffice.outgoing_doc.approve', 'eoffice.outgoing_doc.manage'],
        keywords: 'van ban di noi bo du thao trinh duyet ky phat hanh cong van di to trinh outgoing document',
      },
      {
        label: 'Văn phòng phẩm',
        href: '/eoffice/stationery',
        icon: <PenLine className={ic} />,
        permission: 'eoffice.stationery_request.view',
        keywords: 'van phong pham vpp de nghi cap phat but giay muc ton kho nhap kho kiem ke hanh chinh stationery',
      },
      {
        label: 'Thiết lập Văn phòng số',
        href: '/eoffice/settings',
        icon: <Settings2 className={ic} />,
        permission: 'eoffice.setting.manage',
        keywords: 'van phong so e-office thiet lap ma viet tat don vi so ky hieu khung gio dat phong hop',
      },
    ],
  },
  {
    key: 'students',
    label: 'Tuyển sinh & Học viên',
    icon: <GraduationCap className={ic} />,
    accent: 'bg-sky-400',
    // GOLIVE MENU-1: gom toàn bộ luồng Tuyển sinh → Hồ sơ → Học phí → Thiết lập vào 1 nhóm.
    // PO-1 (06/12/2026): "Danh sách học viên" là danh sách duy nhất; hồ sơ 360° mở từ từng học viên.
    items: [
      {
        section: 'Học viên & Hồ sơ',
        label: 'Danh sách học viên',
        href: '/students',
        icon: <GraduationCap className={ic} />,
        permission: 'student.directory.view',
        keywords: 'hoc vien student nhap nhanh ho so du hoc 360 dossier application visa',
      },
      {
        section: 'Học phí & Công nợ',
        label: 'Hoá đơn & học phí trường',
        href: '/student-invoices',
        icon: <Receipt className={ic} />,
        permission: 'student.invoice.view',
        keywords: 'invoice hoa don thu tien cong no hoc phi truong tai chinh',
      },
      {
        section: 'Thiết lập',
        label: 'Mẫu checklist hồ sơ',
        href: '/student-checklist-templates',
        icon: <ClipboardCheck className={ic} />,
        permission: 'student.checklist_template.view',
        keywords: 'checklist cau hinh ho so mau giay to',
      },
    ],
  },
  {
    key: 'hrm',
    label: 'Nhân sự (HRM)',
    icon: <Users className={ic} />,
    accent: 'bg-violet-400',
    items: [
      {
        section: 'Tổng quan',
        label: 'Việc cần làm nhân sự',
        href: '/hrm',
        icon: <ListChecks className={ic} />,
        permission: 'hrm.employee.view',
        keywords: 'viec can lam nhan su hom nay hop dong sap het han thu viec cho duyet todo',
      },
      {
        section: 'Hồ sơ nhân sự',
        label: 'Danh sách nhân sự',
        href: '/hrm/employees',
        icon: <UserCheck className={ic} />,
        permission: 'hrm.employee.view',
        keywords: 'nhan vien employee',
      },
      {
        section: 'Hồ sơ nhân sự',
        label: 'Tiếp nhận nhân sự',
        href: '/hrm/employees?action=onboard',
        icon: <UserPlus className={ic} />,
        permission: 'hrm.employee.create',
        keywords: 'tiep nhan onboarding tao ho so nhan vien moi',
      },
      {
        section: 'Hồ sơ nhân sự',
        label: 'Tra cứu theo ngày',
        href: '/hrm/as-of-date',
        icon: <CalendarSearch className={ic} />,
        permission: 'hrm.employee.view',
        keywords: 'as of date cong tac theo ngay',
      },
      {
        section: 'Hồ sơ nhân sự',
        label: 'Quy tắc kiểm tra trùng',
        href: '/admin/duplicate-rules',
        icon: <UserSearch className={ic} />,
        permission: 'party.duplicate_rule.view',
        keywords: 'trung ho so cccd so dien thoai duplicate',
      },
      {
        section: 'Biến động & Quyết định',
        label: 'Quá trình công tác',
        href: '/hrm/work-history',
        icon: <GitBranch className={ic} />,
        permission: 'hrm.employee.view',
        keywords: 'qua trinh cong tac dieu chuyen thang chuc bo nhiem hang loat tai co cau quyet dinh tap the work history',
      },
      {
        section: 'Biến động & Quyết định',
        label: 'Nhật ký biến động',
        href: '/hrm/events',
        icon: <History className={ic} />,
        permission: 'hrm.employment.view',
        keywords: 'bien dong nhan su lifecycle so cai nhat ky',
      },
      {
        section: 'Biến động & Quyết định',
        label: 'Quyết định chờ duyệt',
        href: '/approvals?tab=hr-actions',
        icon: <ClipboardCheck className={ic} />,
        permission: null,
        anyPermissions: ['hrm.action.approve', 'hrm.action.create'],
        keywords: 'quyet dinh cho duyet phe duyet tra lai dieu chuyen thang chuc dieu chinh luong hr action pending',
      },
      {
        section: 'Biến động & Quyết định',
        label: 'Đợt biến động chờ duyệt',
        href: '/approvals?tab=hr-batches',
        icon: <Layers className={ic} />,
        permission: 'hrm.action.approve',
        keywords: 'dot bien dong hang loat cho duyet phe duyet quyet dinh tap the batch bulk pending',
      },
      {
        section: 'Hợp đồng & Lương',
        label: 'Hợp đồng & phụ lục',
        href: '/hrm/contracts',
        icon: <FileSignature className={ic} />,
        permission: 'hrm.contract.view',
        keywords: 'hop dong phu luc contract',
      },
      {
        section: 'Hợp đồng & Lương',
        label: 'Lương & phụ cấp',
        href: '/hrm/compensation',
        icon: <HandCoins className={ic} />,
        permission: 'hrm.compensation.view',
        keywords: 'luong phu cap dai ngo compensation',
      },
      {
        section: 'Nghỉ việc',
        label: 'Hồ sơ nghỉ việc',
        href: '/hrm/offboarding',
        icon: <DoorOpen className={ic} />,
        permission: 'hrm.offboarding.view',
        keywords: 'ho so nghi viec thoi viec sap nghi nhap excel huy nghi viec offboarding',
      },
      {
        section: 'Nghỉ việc',
        label: 'Phỏng vấn nghỉ việc',
        href: '/hrm/exit-interviews',
        icon: <MessageSquareQuote className={ic} />,
        permission: 'hrm.exit_interview.view',
        keywords: 'phong van nghi viec exit interview phieu nhac gia han mien',
      },
      {
        section: 'Nghỉ việc',
        label: 'Phân tích nghỉ việc',
        href: '/hrm/exit-interviews/report',
        icon: <BarChart3 className={ic} />,
        permission: 'hrm.exit_interview.view',
        keywords: 'phan tich nghi viec bao cao turnover ly do hai long',
      },
      {
        section: 'Thiết lập',
        label: 'Danh mục nhân sự',
        href: '/hrm/setup',
        icon: <Settings2 className={ic} />,
        permission: 'hrm.setup_catalog.view',
        keywords: 'thiet lap danh muc loai hinh lao dong hop dong phu luc ly do nghi viec the he nhom tuoi',
      },
      {
        section: 'Thiết lập',
        label: 'Chức vụ theo bộ phận',
        href: '/hrm/setup/positions',
        icon: <Network className={ic} />,
        permission: null,
        anyPermissions: ['hrm.setup_catalog.view', 'hrm.setup.position'],
        keywords: 'chuc vu bo phan dinh bien truong phong truong don vi bo mau chuc danh',
      },
      {
        section: 'Thiết lập',
        label: 'Thang cấp bậc',
        href: '/hrm/setup/grades',
        icon: <Layers className={ic} />,
        permission: null,
        anyPermissions: ['hrm.setup_catalog.view', 'hrm.setup.grade'],
        keywords: 'thang cap bac bac luong khung luong grade',
      },
      {
        section: 'Thiết lập',
        label: 'Loại quyết định',
        href: '/hrm/setup/decision-types',
        icon: <ScrollText className={ic} />,
        permission: null,
        anyPermissions: ['hrm.setup_catalog.view', 'hrm.setup.decision'],
        keywords: 'loai quyet dinh phu luc so quyet dinh phe duyet thay doi',
      },
      {
        section: 'Thiết lập',
        label: 'Công thức mã NV',
        href: '/hrm/setup/employee-code',
        icon: <Hash className={ic} />,
        permission: 'hrm.setup_catalog.view',
        keywords: 'cong thuc ma nhan vien sinh ma tu dong',
      },
      {
        section: 'Thiết lập',
        label: 'Quy trình duyệt nghỉ việc',
        href: '/hrm/setup/approval-chains',
        icon: <GitBranch className={ic} />,
        permission: 'hrm.offboarding.config',
        keywords: 'quy trinh duyet chuoi duyet nghi viec phe duyet buoc duyet',
      },
      {
        section: 'Thiết lập',
        label: 'Mẫu phỏng vấn nghỉ việc',
        href: '/hrm/setup/exit-interview',
        icon: <MessageSquareQuote className={ic} />,
        permission: 'hrm.offboarding.config',
        keywords: 'mau phong van nghi viec cau hoi chi tieu exit interview template',
      },
    ],
  },
  {
    key: 'ta',
    label: 'Chấm công (TA)',
    icon: <AlarmClock className={ic} />,
    accent: 'bg-teal-400',
    items: taNavItems('ta'),
  },
  {
    key: 'crm-sales',
    label: 'CRM',
    icon: <Target className={ic} />,
    accent: 'bg-rose-400',
    items: [
      {
        label: 'Lead',
        href: '/crm/leads',
        icon: <UserPlus className={ic} />,
        permission: null,
        anyPermissions: ['crm.lead.view', 'crm.lead.own'],
        keywords: 'lead khach hang tiem nang tu van tuyen sinh crm',
        tourId: 'crm-nav-leads',
      },
      {
        label: 'Cơ hội',
        href: '/crm/opportunities',
        icon: <Kanban className={ic} />,
        permission: null,
        anyPermissions: ['crm.opportunity.view', 'crm.lead.own'],
        keywords: 'co hoi opportunity kanban pipeline giai doan ban hang view bo loc crm',
        tourId: 'crm-nav-opportunities',
      },
      {
        label: 'SLA & phân bổ lead',
        href: '/crm/leads/sla',
        icon: <AlarmClock className={ic} />,
        permission: 'crm.sla.view',
        keywords: 'sla han phan hoi canh bao thu hoi vi pham phan bo vong tron round robin nhom wip lead crm',
        tourId: 'crm-nav-sla',
      },
      {
        label: 'Chương trình & kỳ nhập học',
        href: '/crm/admin/programs',
        icon: <CalendarRange className={ic} />,
        permission: 'crm.program.view',
        keywords: 'chuong trinh ky nhap hoc intake program crm du hoc',
      },
      {
        label: 'Pipeline',
        href: '/crm/admin/pipelines',
        icon: <Workflow className={ic} />,
        permission: 'crm.pipeline.view',
        keywords: 'pipeline giai doan stage phieu ban hang co hoi opportunity designer crm',
      },
      {
        label: 'Mẫu checklist',
        href: '/crm/admin/checklist-templates',
        icon: <ListChecks className={ic} />,
        permission: 'crm.pipeline.view',
        keywords: 'mau checklist ho so giay to dieu kien giai doan stage gate crm',
      },
      {
        label: 'Đồng ý & quyền riêng tư',
        href: '/crm/admin/consent',
        icon: <ShieldCheck className={ic} />,
        permission: null,
        anyPermissions: ['privacy.consent.admin', 'crm.consent.view'],
        keywords: 'dong y quyen rieng tu consent privacy thong bao bao mat muc dich doi soat giam ho nghi dinh 13 crm',
      },
      {
        label: 'Mẫu tin & thương hiệu',
        href: '/comm/templates',
        icon: <Mail className={ic} />,
        permission: null,
        anyPermissions: ['comm.template.manage', 'comm.brand.manage'],
        keywords: 'mau tin template email zalo zns oa sms thuong hieu brand danh tinh gui sender truong tron duyet mau marketing crm giao tiep',
      },
      {
        label: 'Hộp thư khách hàng',
        href: '/comm/inbox',
        icon: <Inbox className={ic} />,
        permission: 'comm.inbox.view',
        keywords: 'hop thu khach hang inbox zalo oa hoi thoai tin den tra loi chua gan lead cua so crm giao tiep',
        tourId: 'crm-nav-comm-inbox',
      },
      {
        label: 'Nhật ký gửi tin',
        href: '/comm/messages',
        icon: <SendHorizontal className={ic} />,
        permission: 'comm.log.view',
        keywords: 'nhat ky gui tin log message zalo zns sms email trang thai bi chan ly do dong y han muc quota fallback crm giao tiep',
        tourId: 'crm-nav-comm-messages',
      },
    ],
  },
  {
    key: 'crm',
    label: 'Khách hàng & Đối tác',
    icon: <Contact className={ic} />,
    accent: 'bg-amber-400',
    items: [
      {
        label: 'Hồ sơ chủ thể (Party 360)',
        href: '/party-360',
        icon: <BookUser className={ic} />,
        permission: 'party.profile.view',
        keywords: 'party khach hang doi tac',
      },
    ],
  },
  {
    key: 'organization',
    label: 'Cơ cấu tổ chức',
    icon: <Building2 className={ic} />,
    accent: 'bg-orange-400',
    items: [
      {
        label: 'Pháp nhân',
        href: '/organization/legal-entities',
        icon: <Landmark className={ic} />,
        permission: 'org.legal_entity.view',
        keywords: 'phap nhan cong ty legal entity',
      },
      {
        label: 'Đơn vị kinh doanh',
        href: '/organization/business-units',
        icon: <Layers className={ic} />,
        permission: 'org.business_unit.view',
        keywords: 'bu business unit',
      },
      {
        label: 'Cơ sở đào tạo',
        href: '/organization/branches',
        icon: <MapPin className={ic} />,
        permission: 'org.branch.view',
        keywords: 'campus chi nhanh branch',
      },
      {
        label: 'Sơ đồ tổ chức',
        href: '/organization/units',
        icon: <Network className={ic} />,
        permission: 'org.unit.view',
        keywords: 'org chart phong ban',
      },
    ],
  },
  {
    key: 'config',
    label: 'Cấu hình nghiệp vụ',
    icon: <Settings2 className={ic} />,
    accent: 'bg-teal-400',
    items: [
      {
        label: 'Danh mục dùng chung',
        href: '/admin/reference-data',
        icon: <Database className={ic} />,
        permission: 'system.reference_data.view',
        keywords: 'master data danh muc reference',
      },
      {
        label: 'Địa giới hành chính',
        href: '/admin/geography',
        icon: <Globe2 className={ic} />,
        permission: 'system.geography.view',
        keywords: 'dia ly tinh thanh geography',
      },
    ],
  },
  {
    key: 'system',
    label: 'Quản trị hệ thống',
    icon: <ShieldCheck className={ic} />,
    accent: 'bg-rose-400',
    items: [
      {
        label: 'Tài khoản người dùng',
        href: '/admin/users',
        icon: <UserCog className={ic} />,
        permission: 'identity.user.view',
        keywords: 'tai khoan nguoi dung user account khoa mo khoa dat lai mat khau',
      },
      {
        label: 'Ma trận phân quyền',
        href: '/admin/access-matrix',
        icon: <Grid3x3 className={ic} />,
        permission: 'identity.permission.view',
        keywords: 'ma tran phan quyen permission matrix chuc nang nghiep vu pham vi du lieu',
      },
      {
        label: 'Nhóm quyền & phạm vi',
        href: '/admin/user-groups',
        icon: <ShieldCheck className={ic} />,
        permission: 'identity.group.view',
        keywords: 'gbac phan quyen user group',
      },
      {
        label: 'Ánh xạ mã quyền',
        href: '/admin/permission-mapping',
        icon: <Key className={ic} />,
        permission: 'system.permission_map.view',
        keywords: 'permission mapping quyen',
      },
      {
        label: 'Phân hệ & tính năng',
        href: '/admin/registry',
        icon: <Boxes className={ic} />,
        permission: 'system.module.view',
        keywords: 'module feature registry',
      },
      {
        label: 'Nhật ký kiểm toán',
        href: '/admin/audit-logs',
        icon: <ScrollText className={ic} />,
        permission: 'identity.audit.view',
        keywords: 'audit log',
      },
      {
        label: 'Hàng đợi email',
        href: '/admin/email-queue',
        icon: <Mail className={ic} />,
        permission: 'system.email.view',
        keywords: 'email mail hang doi gui lai smtp loi gui thong bao',
      },
      {
        label: 'Lịch làm việc',
        href: '/admin/calendars',
        icon: <CalendarClock className={ic} />,
        permission: 'system.calendar.manage',
        keywords: 'lich lam viec gio lam ngay nghi le lam bu sla business calendar holiday',
      },
      {
        label: 'Sự kiện thông báo',
        href: '/admin/notification-events',
        icon: <BellRing className={ic} />,
        permission: 'system.notification.manage',
        keywords: 'su kien thong bao notification event kenh mac dinh leo thang mau noi dung',
      },
    ],
  },
];

const railIc = 'w-[19px] h-[19px] shrink-0';

/**
 * 5 phân hệ chính + nút Cài đặt & Quản trị ghim dưới cùng cho bố cục Dual-Rail (56px + 204px).
 * Mọi nhóm trong `NAV_GROUPS` đều được ánh xạ duy nhất vào một rail.
 */
export const NAV_RAILS: NavRail[] = [
  {
    key: 'workspace',
    label: 'Không gian làm việc',
    shortLabel: 'Làm việc',
    subtitle: 'Tổng quan, việc của tôi, công việc & văn phòng số',
    icon: <LayoutDashboard className={railIc} />,
    groupKeys: ['tasks', 'me', 'eoffice'],
    includeHome: true,
  },
  {
    key: 'students',
    label: 'Tuyển sinh & Học viên',
    shortLabel: 'Học viên',
    subtitle: 'Hồ sơ du học, học phí & checklist',
    icon: <GraduationCap className={railIc} />,
    groupKeys: ['students'],
  },
  {
    key: 'crm',
    label: 'CRM & Khách hàng',
    shortLabel: 'CRM',
    subtitle: 'Lead, cơ hội, SLA & hộp thư',
    icon: <Target className={railIc} />,
    groupKeys: ['crm-sales', 'crm'],
  },
  {
    key: 'hrm',
    label: 'Nhân sự (HRM)',
    shortLabel: 'Nhân sự',
    subtitle: 'Hồ sơ, hợp đồng, lương, nghỉ việc & chấm công',
    icon: <Users className={railIc} />,
    groupKeys: ['hrm', 'ta'],
  },
  {
    key: 'operations',
    label: 'Tổ chức & Tài sản',
    shortLabel: 'Tổ chức',
    subtitle: 'Cơ cấu đơn vị & cấp phát tài sản',
    icon: <Building2 className={railIc} />,
    groupKeys: ['assets', 'organization'],
  },
  {
    key: 'settings',
    label: 'Cài đặt & Quản trị',
    shortLabel: 'Cài đặt',
    subtitle: 'Danh mục nền tảng & phân quyền hệ thống',
    icon: <Settings2 className={railIc} />,
    groupKeys: ['config', 'system'],
    pinnedBottom: true,
  },
];

/** Mục là trang gốc của cả nhóm (Dashboard, Trang chủ HRM) chỉ sáng khi đúng đường dẫn, không sáng ở trang con. */
const EXACT_MATCH_HREFS = new Set(['/', '/hrm', '/assets']);

const splitHref = (href: string): [string, string] => {
  const i = href.indexOf('?');
  return i < 0 ? [href, ''] : [href.slice(0, i), href.slice(i + 1)];
};

/**
 * Đường dẫn hiện tại thuộc mục menu này không (gồm trang con, vd. /students/:id).
 * Mục có query (vd. `/approvals?tab=hr-actions`) ở hàm này chỉ so đường dẫn — `resolveActiveNavHref` xét thêm query.
 */
export const isNavItemActive = (href: string, pathname: string) => {
  const [path, query] = splitHref(href);
  return EXACT_MATCH_HREFS.has(path) || query ? pathname === path : pathname === path || pathname.startsWith(`${path}/`);
};

/** Điểm khớp của một mục: -1 = không khớp; càng lớn càng cụ thể (đường dẫn dài hơn, khớp thêm query). */
const navMatchScore = (href: string, pathname: string, search: string) => {
  if (!isNavItemActive(href, pathname)) return -1;
  const [path, query] = splitHref(href);
  if (!query) return path.length;
  const current = new URLSearchParams(search);
  for (const [k, v] of new URLSearchParams(query)) {
    if (current.get(k) !== v) return -1;
  }
  return path.length + 10_000;
};

/**
 * Mục menu đang mở — chỉ MỘT mục sáng: mục khớp cụ thể nhất thắng (vd. ở /hrm/setup/positions thì
 * "Chức vụ theo bộ phận" sáng, "Danh mục nhân sự" /hrm/setup không sáng). Bằng điểm thì mục đứng trước thắng.
 */
export const resolveActiveNavHref = (items: Pick<NavItem, 'href'>[], pathname: string, search = '') => {
  let best: string | undefined;
  let bestScore = -1;
  for (const item of items) {
    const score = navMatchScore(item.href, pathname, search);
    if (score > bestScore) {
      best = item.href;
      bestScore = score;
    }
  }
  return best;
};

export const normalizeVi = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase();
