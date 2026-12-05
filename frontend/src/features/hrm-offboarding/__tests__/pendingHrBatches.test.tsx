import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { selectAwaitingMyApproval, type PendingBatchRow } from '../hrBatchApprovals';
import { buildBatchColumns, PendingHrBatchesPanel } from '../PendingHrBatchesPanel';

const batch = (over: Partial<PendingBatchRow> = {}): PendingBatchRow => ({
  id: 'b1', batchCode: 'BD-2026-0001', title: 'Điều chuyển khối tuyển sinh', legalEntityName: 'SHD', decisionTypeName: 'Điều chuyển',
  systemAction: 'TRANSFER', effectiveDate: '2026-12-15', status: 'Submitted', totalRequested: 12, createdByName: 'Admin',
  createdAtUtc: '2026-12-01T03:00:00Z', ...over,
});

const panelProps = { scopeUnknown: false, isLoading: false, isError: false, error: null, onRetry: () => {}, onOpen: () => {} };

describe('Hộp chờ tôi duyệt — tab Đợt biến động', () => {
  it('API mới có canApprove → chỉ giữ đợt tôi duyệt được', () => {
    const r = selectAwaitingMyApproval([batch({ id: 'a', canApprove: true }), batch({ id: 'b', canApprove: false })]);
    expect(r.rows.map((x) => x.id)).toEqual(['a']);
    expect(r.scopeUnknown).toBe(false);
  });

  it('API cũ không có canApprove → hiện mọi đợt chờ duyệt kèm cờ ghi chú', () => {
    const r = selectAwaitingMyApproval([batch({ id: 'a' }), batch({ id: 'b' })]);
    expect(r.rows).toHaveLength(2);
    expect(r.scopeUnknown).toBe(true);
    expect(selectAwaitingMyApproval([]).scopeUnknown).toBe(false);
  });

  it('cột "Biến động quỹ lương" chỉ có khi dữ liệu có', () => {
    expect(buildBatchColumns(false).some((c) => c.id === 'payroll')).toBe(false);
    expect(buildBatchColumns(true).some((c) => c.id === 'payroll')).toBe(true);
    const ids = buildBatchColumns(true).map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('trạng thái trống', () => {
    render(<MemoryRouter><PendingHrBatchesPanel rows={[]} {...panelProps} /></MemoryRouter>);
    expect(screen.getByText('Không có đợt nào chờ bạn duyệt')).toBeTruthy();
  });

  it('trạng thái lỗi có nút thử lại', () => {
    render(<MemoryRouter><PendingHrBatchesPanel rows={[]} {...panelProps} isError error={{ status: 500, message: 'x' }} /></MemoryRouter>);
    expect(screen.getByText('Không tải được đợt biến động chờ duyệt')).toBeTruthy();
  });
});
