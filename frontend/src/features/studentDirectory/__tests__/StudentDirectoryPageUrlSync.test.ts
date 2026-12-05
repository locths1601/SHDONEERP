import { describe, expect, it } from 'vitest';
import source from '../pages/StudentDirectoryPage.tsx?raw';
import { resolveInitialStudentDirectoryView } from '../pages/StudentDirectoryPage';

/**
 * Regression (GOLIVE review 30/11/2026): `syncUrl` (setSearchParams) từng được gọi BÊN TRONG updater của
 * `setFilters((prev) => …)`. React chạy updater trong lúc render StudentDirectoryPage nên cập nhật
 * BrowserRouter khi đang render → cảnh báo "Cannot update a component while rendering a different component"
 * và URL có thể bị ghi 2 lần ở StrictMode. Updater phải thuần — không được đụng router.
 */
describe('StudentDirectoryPage — URL sync không chạy trong state updater', () => {
  it('không gọi syncUrl / setSearchParams / navigate bên trong set*((prev) => …)', () => {
    const updaterBlocks = source.match(/set[A-Z]\w*\(\(prev\)\s*=>\s*\{[\s\S]*?\n\s*\}\);/g) ?? [];
    const offending = updaterBlocks.filter((block) => /syncUrl\(|setSearchParams\(|navigate\(/.test(block));
    expect(offending).toEqual([]);
  });

  it('handleFilterChange vẫn đồng bộ bộ lọc lên URL', () => {
    const handler = source.slice(source.indexOf('const handleFilterChange'), source.indexOf('const handleResetFilters'));
    expect(handler).toContain('syncUrl(merged, { replaceFilters: true })');
    expect(handler).not.toMatch(/setFilters\(\(prev\)/);
  });
});

describe('resolveInitialStudentDirectoryView — thẻ mặc định khi vào /students', () => {
  it('mặc định mở thẻ "Tổng quan" (overview) khi vào /students không có query param', () => {
    expect(resolveInitialStudentDirectoryView(new URLSearchParams())).toBe('overview');
  });

  it('giữ thẻ "Tổng quan" khi chỉ có bộ lọc pháp nhân và phân trang mặc định', () => {
    expect(
      resolveInitialStudentDirectoryView(
        new URLSearchParams('legalEntityId=le-1&pageSize=20&sortBy=FullName&sortOrder=ASC')
      )
    ).toBe('overview');
  });

  it('tôn trọng query ?view= khi chỉ định tường minh', () => {
    expect(resolveInitialStudentDirectoryView(new URLSearchParams('view=overview'))).toBe('overview');
    expect(resolveInitialStudentDirectoryView(new URLSearchParams('view=list'))).toBe('list');
    expect(resolveInitialStudentDirectoryView(new URLSearchParams('view=cards'))).toBe('cards');
    expect(resolveInitialStudentDirectoryView(new URLSearchParams('view=quick-entry'))).toBe('quick-entry');
  });

  it('mở danh sách bảng (list) khi điều hướng kèm bộ lọc chi tiết từ Dashboard/KPI', () => {
    expect(resolveInitialStudentDirectoryView(new URLSearchParams('status=Active'))).toBe('list');
    expect(
      resolveInitialStudentDirectoryView(new URLSearchParams('dataQualityFilter=DossierOverdue'))
    ).toBe('list');
    expect(
      resolveInitialStudentDirectoryView(new URLSearchParams('sortBy=UpdatedAtUtc&sortOrder=DESC'))
    ).toBe('list');
  });
});
