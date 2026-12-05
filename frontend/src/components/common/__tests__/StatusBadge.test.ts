import { describe, expect, it } from 'vitest';
import { resolveStatusTone } from '../StatusBadge';

describe('resolveStatusTone', () => {
  it.each([
    ['success', undefined, 'success'],
    ['danger', 'Ngừng hoạt động', 'danger'],
    ['Active', undefined, 'success'],
    ['ACTIVE', 'Hoạt động', 'success'],
    ['inactive', 'Ngừng hoạt động', 'danger'],
    ['INACTIVE', 'Tạm ngưng', 'danger'],
    ['PENDING', 'Chờ duyệt', 'warning'],
    ['In Progress', undefined, 'warning'],
    ['in_review', undefined, 'purple'],
    ['Draft', 'Bản nháp', 'neutral'],
    ['Hoạt động', undefined, 'success'],
    ['Ngừng hoạt động', undefined, 'danger'],
    ['Đang chạy', undefined, 'warning'],
    ['Đã duyệt', undefined, 'success'],
    ['xyz-unknown', 'Gì đó', 'neutral'],
    ['xyz-unknown', 'Hoạt động', 'success'],
  ])('%s / %s → %s', (status, label, tone) => {
    expect(resolveStatusTone(status, label)).toBe(tone);
  });
});
