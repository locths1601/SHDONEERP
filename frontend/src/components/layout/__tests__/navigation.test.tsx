import { describe, expect, it, beforeEach } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { HOME_ITEM, NAV_GROUPS, NAV_RAILS, canSeeNavItem, isNavItemActive, resolveActiveNavHref } from '../navigation';
import { Sidebar } from '../Sidebar';
import { TooltipProvider } from '../../ui/tooltip';
import { useAuthStore } from '../../../stores/authStore';
import { useSidebarStore } from '../../../stores/sidebarStore';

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

  it('ô tìm nhanh trong cột phải tìm xuyên suốt toàn bộ phân hệ', () => {
    renderAt('/');
    const input = screen.getByLabelText('Tìm chức năng trong menu');
    fireEvent.change(input, { target: { value: 'phap nhan' } });
    expect(screen.getByText('Pháp nhân')).toBeInTheDocument();
  });
});
