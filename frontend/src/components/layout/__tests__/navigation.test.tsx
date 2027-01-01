import type React from 'react';
import { describe, expect, it, beforeEach } from 'vitest';
import { CalendarDays, Settings2 } from 'lucide-react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { HOME_ITEM, NAV_GROUPS, NAV_RAILS, canSeeNavItem, isNavItemActive, resolveActiveNavHref } from '../navigation';
import { Sidebar } from '../Sidebar';
import { TooltipProvider } from '../../ui/tooltip';
import { useAuthStore } from '../../../stores/authStore';
import { useSidebarStore } from '../../../stores/sidebarStore';
import { taNavEntries } from '../../../features/ta/registry';

const ALL_ITEMS = [HOME_ITEM, ...NAV_GROUPS.flatMap((g) => g.items)];
const hrm = NAV_GROUPS.find((g) => g.key === 'hrm')!;

describe('resolveActiveNavHref — chỉ một mục sáng (khớp cụ thể nhất thắng)', () => {
  it.each([
    ['/hrm/setup', '', '/hrm/setup'],
    ['/hrm/setup/positions', '', '/hrm/setup/positions'],
    ['/hrm/setup/grades', '', '/hrm/setup/grades'],
    ['/hrm/exit-interviews', '', '/hrm/exit-interviews'],
    ['/hrm/exit-interviews/report', '', '/hrm/exit-interviews/report'],
    ['/hrm/employees/123', '', '/hrm/employees'],
    ['/hrm', '', '/hrm'],
    ['/hrm/unknown', '', undefined],
    ['/', '', '/'],
    ['/approvals', '', '/approvals'],
    ['/approvals', '?tab=hr-actions', '/approvals?tab=hr-actions'],
    ['/approvals', '?tab=offboarding', '/approvals'],
  ])('%s%s → %s', (pathname, search, expected) => {
    expect(resolveActiveNavHref(ALL_ITEMS, pathname, search)).toBe(expected);
  });

  it('isNavItemActive bỏ qua query khi so đường dẫn và không khớp trang con với mục có query', () => {
    expect(isNavItemActive('/approvals?tab=hr-actions', '/approvals')).toBe(true);
    expect(isNavItemActive('/approvals?tab=hr-actions', '/approvals/x')).toBe(false);
    expect(isNavItemActive('/hrm', '/hrm/employees')).toBe(false);
  });
});

describe('Cấu trúc menu HRM', () => {
  it('chia phân mục liền nhau theo đúng thứ tự', () => {
    const sections = hrm.items.map((i) => i.section);
    const order = sections.filter((s, i) => s !== sections[i - 1]);
    expect(order).toEqual(['Tổng quan', 'Hồ sơ nhân sự', 'Biến động & Quyết định', 'Hợp đồng & Lương', 'Nghỉ việc', 'Thiết lập']);
  });

  it('href không trùng trong toàn bộ menu; "Quy tắc kiểm tra trùng" chuyển sang HRM', () => {
    const hrefs = ALL_ITEMS.map((i) => i.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
    expect(hrm.items.some((i) => i.href === '/admin/duplicate-rules')).toBe(true);
  });

  it('thiết lập chức vụ/cấp bậc/loại QĐ: hiện khi có quyền xem danh mục HOẶC quyền quản lý riêng', () => {
    const byHref = (h: string) => hrm.items.find((i) => i.href === h)!;
    const has = (granted: string[]) => (p: string) => granted.includes(p);
    expect(canSeeNavItem(byHref('/hrm/setup/positions'), false, has(['hrm.setup.position']))).toBe(true);
    expect(canSeeNavItem(byHref('/hrm/setup/grades'), false, has(['hrm.setup.grade']))).toBe(true);
    expect(canSeeNavItem(byHref('/hrm/setup/decision-types'), false, has(['hrm.setup.decision']))).toBe(true);
    expect(canSeeNavItem(byHref('/hrm/setup/grades'), false, has(['hrm.setup_catalog.view']))).toBe(true);
    expect(canSeeNavItem(byHref('/hrm/setup/grades'), false, has(['hrm.setup.position']))).toBe(false);
  });
});

/**
 * Mục menu chấm công do feature TA khai báo (features/ta/<khu vực>/area.ts). Các kiểm tra này không liệt kê "toàn bộ"
 * mục TA nên khu vực TA mới thêm mục menu KHÔNG phải sửa file này.
 */
describe('Menu Chấm công (TA) — lấy từ đăng ký của feature TA', () => {
  const ta = NAV_GROUPS.find((g) => g.key === 'ta')!;
  const me = NAV_GROUPS.find((g) => g.key === 'me')!;

  it('nhóm "ta" giữ nguyên 2 mục TA-1 (nhãn, đường dẫn, quyền xem, từ khoá, icon cỡ sidebar); "Lịch làm việc" đứng trước "Cấu hình chấm công"', () => {
    expect(ta.label).toBe('Chấm công (TA)');
    const rows = ta.items.map(({ icon, ...rest }) => {
      const el = icon as React.ReactElement<{ className?: string }>;
      return { ...rest, iconType: el.type, iconClass: el.props.className };
    });
    expect(rows).toContainEqual({
      label: 'Lịch làm việc',
      href: '/ta/schedule',
      permission: 'ta.schedule.view',
      keywords: 'lich lam viec gan lich mau tuan doi ca theo ngay lich nhan vien schedule shift',
      iconType: CalendarDays,
      iconClass: 'w-[18px] h-[18px] shrink-0',
    });
    expect(rows).toContainEqual({
      label: 'Cấu hình chấm công',
      href: '/ta/setup',
      permission: 'ta.setup.view',
      keywords: 'cau hinh cham cong ca lam viec mau ngay mau tuan quy tac log tre som he so ot loai nghi phap nhan',
      iconType: Settings2,
      iconClass: 'w-[18px] h-[18px] shrink-0',
    });
    const hrefs = rows.map((r) => r.href);
    expect(hrefs.indexOf('/ta/schedule')).toBeLessThan(hrefs.indexOf('/ta/setup'));
  });

  it('nhóm "ta" = đúng các mục TA đăng ký; nhóm "Của tôi" gom theo chức năng: hộp việc → Hồ sơ cá nhân → Đơn từ → Chấm công, ngày phép → Lương & phúc lợi → Lộ trình thăng tiến', () => {
    expect(ta.items.map((i) => i.href)).toEqual(taNavEntries('ta').map((e) => e.href));
    expect(me.items.map((i) => [i.section ?? null, i.href])).toEqual([
      [null, '/approvals'],
      [null, '/notifications'],
      ['Hồ sơ cá nhân', '/my-assets'],
      ['Đơn từ', '/me/offboarding'],
      ['Đơn từ', '/me/exit-interviews'],
      ...taNavEntries('me').map((e) => ['Chấm công, ngày phép', e.href]),
      ['Lương & phúc lợi', '/me/compensation'],
      ['Lộ trình thăng tiến', '/me/career'],
    ]);
  });

  it('phân hệ Làm việc: nhóm "Công việc" đứng trước "Của tôi", "Văn phòng số" đứng cuối', () => {
    expect(NAV_RAILS.find((r) => r.key === 'workspace')?.groupKeys).toEqual(['tasks', 'me', 'eoffice']);
  });

  it('nhóm "Văn phòng số" (EO-01): chỉ có màn đã làm, mục Thiết lập cần quyền eoffice.setting.manage', () => {
    const eoffice = NAV_GROUPS.find((g) => g.key === 'eoffice')!;
    expect(eoffice.label).toBe('Văn phòng số');
    expect(eoffice.items.map((i) => [i.href, i.permission])).toEqual([
      ['/eoffice/overview', null],
      ['/eoffice/newsfeed', 'eoffice.newsfeed_post.view'],
      ['/eoffice/newsfeed/review', null],
      ['/eoffice/calendar', 'eoffice.meeting.view'],
      ['/eoffice/incoming', null],
      ['/eoffice/outgoing', null],
      ['/eoffice/stationery', 'eoffice.stationery_request.view'],
      ['/eoffice/settings', 'eoffice.setting.manage'],
    ]);
    const review = eoffice.items.find((i) => i.href === '/eoffice/newsfeed/review')!;
    expect(review.anyPermissions).toEqual(['eoffice.newsfeed_post.approve', 'eoffice.newsfeed_post.manage']);
    expect(canSeeNavItem(review, false, () => false)).toBe(false);
    const overview = eoffice.items.find((i) => i.href === '/eoffice/overview')!;
    // Văn thư, lãnh đạo chỉ có quyền văn bản cũng thấy Tổng quan (có ô văn bản cần xử lý, chờ phân công).
    for (const code of ['eoffice.meeting.view', 'eoffice.newsfeed_post.view', 'eoffice.incoming_doc.create', 'eoffice.incoming_doc.approve', 'eoffice.outgoing_doc.manage'])
      expect(canSeeNavItem(overview, false, (c) => c === code)).toBe(true);
    expect(canSeeNavItem(overview, false, (code) => code === 'eoffice.stationery_request.view')).toBe(true);
    expect(canSeeNavItem(overview, false, () => false)).toBe(false);
    // Văn bản đến (EO-03): văn thư (vào sổ / sửa sổ) hoặc người được xem văn bản đến.
    const incoming = eoffice.items.find((i) => i.href === '/eoffice/incoming')!;
    expect(incoming.anyPermissions).toEqual(['eoffice.incoming_doc.view', 'eoffice.incoming_doc.create', 'eoffice.incoming_doc.edit', 'eoffice.incoming_doc.approve']);
    expect(canSeeNavItem(incoming, false, (code) => code === 'eoffice.incoming_doc.create')).toBe(true);
    expect(canSeeNavItem(incoming, false, () => false)).toBe(false);
    // Văn bản đi (EO-05): người soạn, người duyệt, văn thư hoặc người được xem.
    const outgoing = eoffice.items.find((i) => i.href === '/eoffice/outgoing')!;
    expect(outgoing.anyPermissions).toEqual(['eoffice.outgoing_doc.view', 'eoffice.outgoing_doc.create', 'eoffice.outgoing_doc.edit', 'eoffice.outgoing_doc.approve', 'eoffice.outgoing_doc.manage']);
    expect(canSeeNavItem(outgoing, false, (code) => code === 'eoffice.outgoing_doc.approve')).toBe(true);
    expect(canSeeNavItem(outgoing, false, () => false)).toBe(false);
  });
});

describe('Sidebar', () => {
  beforeEach(() => {
    localStorage.clear();
    useAuthStore.setState({
      user: { id: '1', username: 'a', email: 'a@x', fullName: 'A', mustChangePassword: false, isAdmin: true, permissions: [] },
      isAuthenticated: true,
    });
    useSidebarStore.setState({ isCollapsed: false, isMobileOpen: false });
  });

  const renderAt = (url: string) =>
    render(
      <MemoryRouter initialEntries={[url]}>
        <TooltipProvider>
          <Sidebar />
        </TooltipProvider>
      </MemoryRouter>
    );

  it.each([
    ['/hrm/setup/positions', 'Chức vụ theo bộ phận'],
    ['/hrm/exit-interviews/report', 'Phân tích nghỉ việc'],
    ['/approvals?tab=hr-actions', 'Quyết định chờ duyệt'],
  ])('%s: chỉ một mục aria-current', (url, label) => {
    renderAt(url);
    const nav = screen.getByRole('navigation');
    const current = within(nav).getAllByRole('link').filter((a) => a.getAttribute('aria-current') === 'page');
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveTextContent(label);
  });

  it('hiện tiêu đề phân mục HRM', () => {
    renderAt('/hrm');
    expect(screen.getByText('Hồ sơ nhân sự')).toBeInTheDocument();
    expect(screen.getByText('Biến động & Quyết định')).toBeInTheDocument();
    expect(screen.getByText('Việc cần làm nhân sự')).toBeInTheDocument();
  });

  it('ánh xạ toàn bộ NAV_GROUPS vào đúng 5 phân hệ chính + 1 nút Cài đặt ghim dưới cùng', () => {
    const top = NAV_RAILS.filter((r) => !r.pinnedBottom);
    const bottom = NAV_RAILS.filter((r) => r.pinnedBottom);
    expect(top).toHaveLength(5);
    expect(bottom).toHaveLength(1);

    const mappedKeys = NAV_RAILS.flatMap((r) => r.groupKeys);
    const groupKeys = NAV_GROUPS.map((g) => g.key);
    expect(new Set(mappedKeys).size).toBe(mappedKeys.length);
    expect(mappedKeys.sort()).toEqual([...groupKeys].sort());
  });

  it('Dual-Rail 2 cột: chỉ hiển thị mục của phân hệ đang chọn, đổi phân hệ tức thì và hỗ trợ thu gọn cột phải', () => {
    renderAt('/');
    // Mặc định ở trang chủ: phân hệ "Không gian làm việc" được chọn
    const railBar = screen.getByRole('toolbar', { name: 'Chọn phân hệ' });
    expect(within(railBar).getByRole('button', { name: 'Không gian làm việc' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Tổng quan điều hành')).toBeInTheDocument();
    expect(screen.queryByText('Danh sách nhân sự')).not.toBeInTheDocument();

    // Bấm icon phân hệ HRM trên cột trái 56px -> cột phải chuyển ngay sang HRM
    fireEvent.click(within(railBar).getByRole('button', { name: 'Nhân sự (HRM)' }));
    expect(screen.getByText('Danh sách nhân sự')).toBeInTheDocument();
    expect(screen.queryByText('Tổng quan điều hành')).not.toBeInTheDocument();

    // Bấm nút Cài đặt ghim dưới cùng -> cột phải chuyển sang Cài đặt & Quản trị
    fireEvent.click(within(railBar).getByRole('button', { name: 'Cài đặt & Quản trị' }));
    expect(screen.getByText('Tài khoản người dùng')).toBeInTheDocument();

    // Thu gọn cột phải -> chỉ còn cột trái 56px; bấm lại icon CRM tự mở cột phải sang CRM
    fireEvent.click(screen.getByRole('button', { name: 'Thu gọn cột chức năng' }));
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    fireEvent.click(within(railBar).getByRole('button', { name: 'CRM & Khách hàng' }));
    expect(screen.getByText('Lead')).toBeInTheDocument();
  });

  it('thu gọn / mở lại cả nhóm bằng tiêu đề nhóm; trạng thái được ghi nhớ khi mở lại menu', () => {
    const { unmount } = renderAt('/');
    const tasksHeader = screen.getByRole('button', { name: /^Công việc/ });
    expect(tasksHeader).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Danh sách công việc')).toBeInTheDocument();

    fireEvent.click(tasksHeader);
    expect(tasksHeader).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Danh sách công việc')).not.toBeInTheDocument();
    expect(screen.getByText('Chờ tôi duyệt')).toBeInTheDocument();

    unmount();
    renderAt('/');
    expect(screen.queryByText('Danh sách công việc')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Công việc/ }));
    expect(screen.getByText('Danh sách công việc')).toBeInTheDocument();
  });

  it('mọi phân mục con thu gọn được, kể cả ở nhóm ngắn như "Của tôi"', () => {
    renderAt('/');
    const section = screen.getByRole('button', { name: /^Đơn từ/ });
    fireEvent.click(section);
    expect(section).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Đơn nghỉ việc của tôi')).not.toBeInTheDocument();
    expect(screen.getByText('Công của tôi')).toBeInTheDocument();
  });

  it('điều hướng tới một mục trong nhóm / phân mục đang thu gọn thì tự mở ra', () => {
    localStorage.setItem(
      'shd_sidebar_collapsed_sections_v1',
      JSON.stringify({ 'group:me': true, 'me:Lộ trình thăng tiến': true }),
    );
    renderAt('/me/career');
    expect(screen.getByRole('link', { name: 'Lộ trình của tôi' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('button', { name: /^Của tôi/ })).toHaveAttribute('aria-expanded', 'true');
  });

  it('đang tìm kiếm thì bỏ qua thu gọn để thấy hết kết quả', () => {
    localStorage.setItem('shd_sidebar_collapsed_sections_v1', JSON.stringify({ 'group:tasks': true }));
    renderAt('/');
    fireEvent.change(screen.getByLabelText('Tìm chức năng trong menu'), { target: { value: 'cong viec dinh ky' } });
    expect(screen.getByText('Công việc định kỳ')).toBeInTheDocument();
  });

  it('ô tìm nhanh trong cột phải tìm xuyên suốt toàn bộ phân hệ', () => {
    renderAt('/');
    const input = screen.getByLabelText('Tìm chức năng trong menu');
    fireEvent.change(input, { target: { value: 'phap nhan' } });
    expect(screen.getByText('Pháp nhân')).toBeInTheDocument();
  });
});
