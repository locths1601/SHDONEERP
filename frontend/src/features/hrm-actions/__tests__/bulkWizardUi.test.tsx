import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDebouncedAutosave } from '../components/bulk/useDebouncedAutosave';
import { BulkWizardStepper } from '../components/bulk/BulkWizardStepper';
import { StepReview } from '../components/bulk/StepReview';
import { buildSummarySegments } from '../components/bulk/bulkModel';
import { BulkReviewGrid, buildSnapshotDiff } from '../components/BulkActionGrids';
import type { BulkHrActionPreviewItem, BulkHrActionPreviewResponse } from '../api';

describe('useDebouncedAutosave (tự lưu nháp ~2s)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('chỉ lưu 1 lần sau 2s kể từ thay đổi cuối; không lưu khi chưa bật', async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const { result, rerender } = renderHook(({ snap, on }) => useDebouncedAutosave({ snapshot: snap, enabled: on, delayMs: 2000, save }), {
      initialProps: { snap: 'a', on: false },
    });
    rerender({ snap: 'b', on: false });
    await act(async () => {
      vi.advanceTimersByTime(5000);
    });
    expect(save).not.toHaveBeenCalled();
    expect(result.current.isDirty).toBe(true);

    rerender({ snap: 'c', on: true });
    await act(async () => {
      vi.advanceTimersByTime(1500);
    });
    rerender({ snap: 'd', on: true });
    await act(async () => {
      vi.advanceTimersByTime(1500);
    });
    expect(save).not.toHaveBeenCalled();
    expect(result.current.status).toBe('scheduled');
    await act(async () => {
      vi.advanceTimersByTime(600);
    });
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith('d');
    expect(result.current.status).toBe('saved');
    expect(result.current.isDirty).toBe(false);
  });

  it('lỗi lưu → trạng thái error, vẫn còn thay đổi chưa lưu; flush lưu ngay', async () => {
    const save = vi.fn().mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'DRAFT_TOO_LARGE' })).mockResolvedValue(undefined);
    const { result, rerender } = renderHook(({ snap }) => useDebouncedAutosave({ snapshot: snap, enabled: true, save }), {
      initialProps: { snap: 'a' },
    });
    rerender({ snap: 'b' });
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    expect(result.current.status).toBe('error');
    expect(result.current.isDirty).toBe(true);
    await act(async () => {
      await result.current.flush();
    });
    expect(save).toHaveBeenCalledTimes(2);
    expect(result.current.isDirty).toBe(false);
  });

  it('markSaved đặt mốc (mở nháp) mà không gọi API', async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const { result, rerender } = renderHook(({ snap }) => useDebouncedAutosave({ snapshot: snap, enabled: true, save }), {
      initialProps: { snap: 'a' },
    });
    act(() => result.current.markSaved('z', new Date()));
    rerender({ snap: 'z' });
    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    expect(save).not.toHaveBeenCalled();
    expect(result.current.isDirty).toBe(false);
  });
});

describe('BulkWizardStepper', () => {
  it('bấm bước được phép → onGo; bước chưa tới bị khoá; đánh dấu bước hiện tại', () => {
    const onGo = vi.fn();
    render(
      <BulkWizardStepper
        current={2}
        states={{ 1: 'done', 2: 'current', 3: 'upcoming', 4: 'upcoming' }}
        canGo={(s) => s <= 2}
        onGo={onGo}
      />
    );
    const buttons = screen.getAllByRole('button');
    expect(buttons[1]).toHaveAttribute('aria-current', 'step');
    fireEvent.click(buttons[0]);
    expect(onGo).toHaveBeenCalledWith(1);
    expect(buttons[2]).toBeDisabled();
    fireEvent.click(buttons[2]);
    expect(onGo).toHaveBeenCalledTimes(1);
  });

  it('bước lỗi có nhãn "cần xử lý" cho trình đọc màn hình', () => {
    render(<BulkWizardStepper current={4} states={{ 1: 'done', 2: 'done', 3: 'error', 4: 'upcoming' }} canGo={() => true} onGo={() => undefined} />);
    expect(screen.getByTitle(/Bước 3: .*cần xử lý/)).toBeInTheDocument();
  });
});

function makePreviewItem(p: Partial<BulkHrActionPreviewItem> = {}): BulkHrActionPreviewItem {
  return {
    employeeId: 'emp-1',
    employeeCode: 'NV001',
    employeeName: 'Nguyễn Văn A',
    legalEntityId: 'le-1',
    legalEntityName: 'SHD',
    excluded: false,
    severity: 'Blocked',
    blockingCode: 'NO_CONTRACT_FOR_AMENDMENT',
    blockingMessage: 'Nhân sự chưa có hợp đồng lao động hiệu lực để lập phụ lục kèm quyết định.',
    warnings: [],
    summary: '',
    before: { positionName: 'Trưởng nhóm', orgUnitName: 'P. Kinh doanh' },
    after: { positionName: 'Trưởng nhóm', orgUnitName: 'P. Kinh doanh' },
    effectiveChanges: {},
    availableGrades: [],
    needsGradeSelection: false,
    needsOverQuotaReason: false,
    ...p,
  };
}

function makePreview(items: BulkHrActionPreviewItem[]): BulkHrActionPreviewResponse {
  return {
    systemAction: 'PROMOTE',
    decisionTypeName: 'Thăng chức',
    approvalMode: 'RequiresApproval',
    decisionNumberMode: 'Auto',
    canViewCompensation: false,
    totalCount: items.length,
    readyCount: items.filter((i) => i.severity === 'Ready').length,
    warningCount: items.filter((i) => i.severity === 'Warning').length,
    blockedCount: items.filter((i) => i.severity === 'Blocked').length,
    excludedCount: items.filter((i) => i.severity === 'Excluded').length,
    currentMonthlyPayroll: 0,
    projectedMonthlyPayroll: 0,
    monthlyPayrollDelta: 0,
    quotaImpacts: [],
    orgUnitDeltas: [],
    items,
  };
}

describe('StepReview & BulkReviewGrid (bước 4)', () => {
  it('ẩn checkbox "Bỏ qua" khi 0 dòng hợp lệ, hiện khối hướng dẫn + nút quay lại bước 2/3 & nút Ký tiếp HĐ', () => {
    const onGoToStep = vi.fn();
    const onRestartWith = vi.fn();
    const preview = makePreview([
      makePreviewItem({ employeeId: 'e1', employeeCode: 'NV01', employeeName: 'An' }),
      makePreviewItem({ employeeId: 'e2', employeeCode: 'NV02', employeeName: 'Bình' }),
    ]);
    const summary = buildSummarySegments({
      systemAction: 'PROMOTE',
      scenarioLabel: 'Thăng chức',
      count: 0,
      totalCount: 2,
      blockedCount: 2,
      targetPositionName: 'Giám đốc Khối',
      effectiveDate: '2026-12-01',
    });

    render(
      <StepReview
        preview={preview}
        isLoading={false}
        error={null}
        onRetry={vi.fn()}
        summary={summary}
        skipBlocked={true}
        onSkipBlockedChange={vi.fn()}
        stale={false}
        onGoToStep={onGoToStep}
        onRestartWith={onRestartWith}
        fallbackChange="Giám đốc Khối"
      />
    );

    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.getByText(/Không có dòng hợp lệ/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Quay lại chọn người' }));
    expect(onGoToStep).toHaveBeenCalledWith(2);

    fireEvent.click(screen.getByRole('button', { name: 'Sửa cài đặt' }));
    expect(onGoToStep).toHaveBeenCalledWith(3);

    fireEvent.click(screen.getByRole('button', { name: 'Tạo đợt Ký tiếp HĐ cho 2 người' }));
    expect(onRestartWith).toHaveBeenCalledWith('RENEW_CONTRACT', ['e1', 'e2']);
  });

  it('hiện checkbox "Bỏ qua" khi còn ít nhất 1 dòng hợp lệ và có dòng bị chặn', () => {
    const preview = makePreview([
      makePreviewItem({ employeeId: 'e1', severity: 'Ready', blockingCode: null, blockingMessage: null, summary: 'Trưởng nhóm → Giám đốc Khối' }),
      makePreviewItem({ employeeId: 'e2', severity: 'Blocked' }),
    ]);
    const summary = buildSummarySegments({
      systemAction: 'PROMOTE',
      scenarioLabel: 'Thăng chức',
      count: 1,
      totalCount: 2,
      blockedCount: 1,
      targetPositionName: 'Giám đốc Khối',
      effectiveDate: '2026-12-01',
    });

    render(
      <StepReview
        preview={preview}
        isLoading={false}
        error={null}
        onRetry={vi.fn()}
        summary={summary}
        skipBlocked={true}
        onSkipBlockedChange={vi.fn()}
        stale={false}
      />
    );

    expect(screen.getByRole('checkbox')).toBeInTheDocument();
    expect(screen.queryByText(/Không có dòng hợp lệ/)).not.toBeInTheDocument();
  });

  it('cột Thay đổi hiện diff từ before/after hoặc fallbackChange với tiền tố "Dự kiến:", cột Lỗi hiện nhãn ngắn + (+n)', () => {
    expect(buildSnapshotDiff({ positionName: 'Trưởng nhóm', orgUnitName: 'A' }, { positionName: 'Giám đốc Khối', orgUnitName: 'A' })).toBe(
      'Trưởng nhóm → Giám đốc Khối'
    );

    const items = [
      makePreviewItem({
        employeeId: 'e1',
        employeeCode: 'NV01',
        employeeName: 'Trần A',
        summary: '',
        before: { positionName: 'Trưởng nhóm' },
        after: { positionName: 'Giám đốc Khối' },
        blockingCode: 'FUTURE_ACTION_CONFLICT',
        blockingMessage: 'Chi tiết dài về biến động tương lai',
        warnings: ['Cảnh báo phụ 1'],
      }),
      makePreviewItem({
        employeeId: 'e2',
        employeeCode: 'NV02',
        employeeName: 'Lê B',
        summary: '',
        before: { positionName: 'Chuyên viên' },
        after: { positionName: 'Chuyên viên' },
        blockingCode: 'NO_CONTRACT_FOR_AMENDMENT',
        blockingMessage: 'Chi tiết dài về thiếu hợp đồng',
        warnings: [],
      }),
    ];

    render(<BulkReviewGrid items={items} showSalary={false} fallbackChange="Giám đốc Khối" />);

    expect(screen.getByText('Dự kiến: Trưởng nhóm → Giám đốc Khối')).toBeInTheDocument();
    expect(screen.getByText('Dự kiến: Giám đốc Khối')).toBeInTheDocument();
    expect(screen.getByText('Đã có biến động sau ngày hiệu lực (+1)')).toBeInTheDocument();
    expect(screen.getByText('Không có hợp đồng để lập phụ lục')).toBeInTheDocument();
  });
});
