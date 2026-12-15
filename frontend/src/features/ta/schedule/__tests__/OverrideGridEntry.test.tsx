import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useAuthStore } from '@/stores/authStore';
import { taScheduleService } from '../services/taScheduleService';
import { TA_SCHEDULE_QUERY_KEY } from '../hooks/useTaSchedule';
import type { TaOverrideImportPreview, TaOverrideImportRow, TaRosterDay, TaRosterRow } from '../types';
import { OverrideImportDrawer } from '../components/OverrideImportDrawer';
import { OverrideGridEntry } from '../components/OverrideGridEntry';
import { cellKey, type GridEntryScope } from '../utils/gridEntry';

/**
 * T39 — tab "Nhập trên lưới" của ngăn kéo nhập đổi ca: nạp sẵn từ bảng phân ca, chỉ gửi ô đã đổi, lỗi hiện trên ô,
 * Lưu chỉ bật sau một lần kiểm tra sạch của đúng các ô đang sửa, còn ô đã sửa thì đóng / đổi tab phải xác nhận.
 */

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

window.matchMedia ??= ((query: string) => ({
  matches: false,
  media: query,
  onchange: null,
  addEventListener: () => {},
  removeEventListener: () => {},
  addListener: () => {},
  removeListener: () => {},
  dispatchEvent: () => false,
})) as unknown as typeof window.matchMedia;

const D1 = '2026-12-07';
const D2 = '2026-12-08';
const SCOPE: GridEntryScope = { view: 'week', periodLabel: '07/12 – 08/12/2026', filter: { legalEntityId: 'le1', from: D1, to: D2 } };

const day = (workDate: string, code: string): TaRosterDay => ({
  workDate: `${workDate}T00:00:00`,
  isoDayOfWeek: 1,
  hasEmployment: true,
  source: 'OrgUnit',
  requiredOneShift: true,
  requiredMinutes: 0,
  dailyPatternCode: code,
  isCompensatoryWorkingDay: false,
});

const rosterRow = (employeeId: string, employeeCode: string, employeeName: string): TaRosterRow => ({
  employeeId,
  employeeCode,
  employeeName,
  legalEntityId: 'le1',
  days: [day(D1, 'D_HC'), day(D2, 'D_HC')],
});

const ROSTER = [rosterRow('e1', 'NV001', 'Nguyễn Văn A'), rosterRow('e2', 'NV002', 'Trần Thị B')];

const importRow = (rowNumber: number, over: Partial<TaOverrideImportRow> = {}): TaOverrideImportRow => ({
  rowNumber,
  employeeCode: 'NV001',
  dateText: D1,
  patternCode: 'D_CD',
  action: 'Create',
  errors: [],
  isValid: true,
  ...over,
});

const previewOf = (rows: TaOverrideImportRow[]): TaOverrideImportPreview => {
  const valid = rows.filter((r) => r.isValid);
  return {
    fileName: '',
    totalRows: rows.length,
    validRows: valid.length,
    errorRows: rows.length - valid.length,
    toCreate: valid.filter((r) => r.action === 'Create').length,
    toUpdate: valid.filter((r) => r.action === 'Update').length,
    employeeCount: 1,
    canCommit: valid.length === rows.length,
    rows,
  };
};

const setup = (roster: TaRosterRow[] = ROSTER) => {
  const getRoster = vi
    .spyOn(taScheduleService, 'getRoster')
    .mockResolvedValue({ items: roster, page: 1, pageSize: 100, totalItems: roster.length, totalPages: 1 });
  vi.spyOn(taScheduleService, 'listOverrideImportPatterns').mockResolvedValue([
    { id: 'p1', code: 'D_HC', name: 'Hành chính', shiftCode: 'HC' },
    { id: 'p2', code: 'D_CD', name: 'Ca đêm', shiftCode: 'CD' },
  ]);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <TooltipProvider>
          <OverrideImportDrawer isOpen onClose={onClose} scope={SCOPE} />
        </TooltipProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
  return { onClose, invalidate, getRoster };
};

const cell = (employeeId: string, date: string) => {
  const el = document.querySelector<HTMLElement>(`[data-grid-entry-cell="${cellKey(employeeId, date)}"]`);
  if (!el) throw new Error(`Không thấy ô ${employeeId} ${date}`);
  return el;
};

/** Chọn một ô rồi dán giá trị như dán từ Excel. */
const pasteInto = (employeeId: string, date: string, text: string) => {
  const target = cell(employeeId, date);
  fireEvent.mouseDown(target, { button: 0 });
  fireEvent.mouseUp(window);
  fireEvent.paste(target, { clipboardData: { getData: () => text } });
};

const checkButton = () => screen.getByRole('button', { name: /Kiểm tra/ });
const saveButton = () => screen.getByRole('button', { name: /^Lưu/ });

describe('OverrideGridEntry — nhập đổi ca trên lưới (T39)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({ isAuthenticated: true, user: { isAdmin: true, permissions: [], roles: [] } as any });
  });

  it('mở mặc định ở tab lưới, nạp sẵn mã mẫu ngày đang có theo bộ lọc của Bảng phân ca', async () => {
    const { getRoster } = setup();

    expect(screen.getByRole('radio', { name: 'Nhập trên lưới' })).toBeChecked();
    await waitFor(() => expect(cell('e1', D1)).toHaveTextContent('D_HC'));
    expect(cell('e2', D2)).toHaveTextContent('D_HC');
    expect(getRoster).toHaveBeenCalledWith(
      expect.objectContaining({ legalEntityId: 'le1', fromDate: D1, toDate: D2, pageNumber: 1, pageSize: 100 })
    );
    expect(screen.getByTestId('ta-override-grid-changed')).toHaveTextContent('0 ô đã sửa');
    expect(checkButton()).toBeDisabled();
    expect(saveButton()).toBeDisabled();
  });

  it('chỉ gửi ô đã đổi; ô đổi được tô màu và đếm; dán mã ngoài danh sách vẫn giữ chữ để kiểm tra báo lỗi', async () => {
    const preview = vi.spyOn(taScheduleService, 'previewOverrideImportRows').mockResolvedValue(previewOf([importRow(0), importRow(1)]));
    setup();
    await waitFor(() => expect(cell('e1', D1)).toHaveTextContent('D_HC'));

    pasteInto('e1', D1, 'd_cd');
    pasteInto('e2', D2, 'khongco');
    pasteInto('e1', D2, 'D_HC'); // trùng mã đang có → không phải ô đã sửa

    await waitFor(() => expect(screen.getByTestId('ta-override-grid-changed')).toHaveTextContent('2 ô đã sửa'));
    expect(cell('e1', D1)).toHaveAttribute('data-changed', 'true');
    expect(cell('e1', D2)).not.toHaveAttribute('data-changed');
    expect(cell('e2', D2)).toHaveTextContent('KHONGCO');

    fireEvent.click(checkButton());
    await waitFor(() => expect(preview).toHaveBeenCalledTimes(1));
    expect(preview).toHaveBeenCalledWith({
      rows: [
        { employeeCode: 'NV001', workDate: D1, patternCode: 'D_CD' },
        { employeeCode: 'NV002', workDate: D2, patternCode: 'KHONGCO' },
      ],
    });
  });

  it('lỗi của bản kiểm tra hiện trên đúng ô và trong danh sách lỗi; Lưu không bật', async () => {
    vi.spyOn(taScheduleService, 'previewOverrideImportRows').mockResolvedValue(
      previewOf([
        importRow(0),
        importRow(1, { employeeCode: 'NV002', dateText: D2, patternCode: 'KHONGCO', action: null, errors: ['Không có mẫu ngày KHONGCO.'], isValid: false }),
      ])
    );
    setup();
    await waitFor(() => expect(cell('e1', D1)).toHaveTextContent('D_HC'));
    pasteInto('e1', D1, 'D_CD');
    pasteInto('e2', D2, 'KHONGCO');
    await waitFor(() => expect(screen.getByTestId('ta-override-grid-changed')).toHaveTextContent('2 ô đã sửa'));

    fireEvent.click(checkButton());

    await waitFor(() => expect(cell('e2', D2)).toHaveAttribute('data-error', 'true'));
    expect(cell('e1', D1)).not.toHaveAttribute('data-error');
    const list = screen.getByRole('list', { name: 'Ô lỗi' });
    expect(within(list).getByText('Không có mẫu ngày KHONGCO.')).toBeInTheDocument();
    expect(within(list).getByText(/NV002/)).toBeInTheDocument();
    fireEvent.click(within(list).getByRole('button')); // tới ô lỗi — không được làm hỏng gì
    const summary = screen.getByTestId('ta-override-grid-summary');
    expect(summary).toHaveTextContent('Thêm mới 1');
    expect(summary).toHaveTextContent('Lỗi 1');
    expect(saveButton()).toBeDisabled();
  });

  it('Lưu chỉ bật sau lần kiểm tra sạch; sửa thêm thì phải kiểm tra lại; lưu xong làm mới lịch và đóng', async () => {
    const preview = vi
      .spyOn(taScheduleService, 'previewOverrideImportRows')
      .mockResolvedValueOnce(previewOf([importRow(0)]))
      .mockResolvedValueOnce(previewOf([importRow(0), importRow(1, { employeeCode: 'NV002', action: 'Update' })]));
    const commit = vi
      .spyOn(taScheduleService, 'commitOverrideImportRows')
      .mockResolvedValue({ created: 1, updated: 1, failed: 0, chunks: [], employeeCount: 2, fromDate: D1, toDate: D2 });
    const { onClose, invalidate } = setup();
    await waitFor(() => expect(cell('e1', D1)).toHaveTextContent('D_HC'));

    pasteInto('e1', D1, 'D_CD');
    await waitFor(() => expect(checkButton()).toBeEnabled());
    expect(saveButton()).toBeDisabled();

    fireEvent.click(checkButton());
    await waitFor(() => expect(saveButton()).toBeEnabled());
    expect(saveButton()).toHaveTextContent('Lưu 1 ô');

    // Sửa thêm sau khi kiểm tra: bản kiểm tra cũ hết hiệu lực.
    pasteInto('e2', D1, 'D_CD');
    await waitFor(() => expect(saveButton()).toBeDisabled());
    expect(screen.getByTestId('ta-override-grid-summary')).toHaveTextContent('Kiểm tra lại');

    fireEvent.click(checkButton());
    await waitFor(() => expect(saveButton()).toBeEnabled());
    expect(preview).toHaveBeenCalledTimes(2);

    fireEvent.click(saveButton());
    await waitFor(() => expect(commit).toHaveBeenCalledTimes(1));
    expect(commit).toHaveBeenCalledWith({
      rows: [
        { employeeCode: 'NV001', workDate: D1, patternCode: 'D_CD' },
        { employeeCode: 'NV002', workDate: D1, patternCode: 'D_CD' },
      ],
    });
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: TA_SCHEDULE_QUERY_KEY });
  });

  it('kỳ đã khóa khi lưu: báo bằng banner khóa kỳ và giữ ngăn kéo mở', async () => {
    vi.spyOn(taScheduleService, 'previewOverrideImportRows').mockResolvedValue(previewOf([importRow(0)]));
    vi.spyOn(taScheduleService, 'commitOverrideImportRows').mockRejectedValue(
      Object.assign(new Error('Kỳ công 2026-12 đã khóa.'), { status: 400, code: 'TA_PERIOD_LOCKED' })
    );
    const { onClose } = setup();
    await waitFor(() => expect(cell('e1', D1)).toHaveTextContent('D_HC'));
    pasteInto('e1', D1, 'D_CD');
    await waitFor(() => expect(checkButton()).toBeEnabled());
    fireEvent.click(checkButton());
    await waitFor(() => expect(saveButton()).toBeEnabled());

    fireEvent.click(saveButton());

    expect(await screen.findByTestId('ta-period-locked-banner')).toHaveTextContent('Kỳ công 2026-12 đã khóa.');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('"Hoàn tác tất cả" trả mọi ô về giá trị đã nạp', async () => {
    setup();
    await waitFor(() => expect(cell('e1', D1)).toHaveTextContent('D_HC'));
    pasteInto('e1', D1, 'D_CD');
    await waitFor(() => expect(cell('e1', D1)).toHaveTextContent('D_CD'));

    fireEvent.click(screen.getByRole('button', { name: 'Hoàn tác tất cả' }));

    await waitFor(() => expect(cell('e1', D1)).toHaveTextContent('D_HC'));
    expect(screen.getByTestId('ta-override-grid-changed')).toHaveTextContent('0 ô đã sửa');
  });

  it('còn ô đã sửa: Hủy và đổi sang tab tệp đều phải xác nhận; xác nhận thì bỏ thay đổi', async () => {
    const { onClose } = setup();
    await waitFor(() => expect(cell('e1', D1)).toHaveTextContent('D_HC'));
    pasteInto('e1', D1, 'D_CD');
    await waitFor(() => expect(screen.getByTestId('ta-override-grid-changed')).toHaveTextContent('1 ô đã sửa'));

    fireEvent.click(screen.getByRole('button', { name: 'Hủy' }));
    expect(await screen.findByText('Bỏ các ô đã sửa trên lưới?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục sửa' }));
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('radio', { name: 'Tải tệp Excel' }));
    expect(await screen.findByText('Bỏ các ô đã sửa trên lưới?')).toBeInTheDocument();
    expect(screen.queryByText('Chưa chọn tệp')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ thay đổi' }));

    expect(await screen.findByText('Chưa chọn tệp')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('default_channel_keeps_import_endpoints', async () => {
    const preview = vi.spyOn(taScheduleService, 'previewOverrideImportRows').mockResolvedValue(previewOf([importRow(0)]));
    const commit = vi
      .spyOn(taScheduleService, 'commitOverrideImportRows')
      .mockResolvedValue({ created: 1, updated: 0, failed: 0, chunks: [], employeeCount: 1, fromDate: D1, toDate: D1 });
    const gridPatterns = vi.spyOn(taScheduleService, 'listOverrideGridPatterns').mockResolvedValue([]);
    const gridPreview = vi.spyOn(taScheduleService, 'previewOverrideGrid');
    const gridCommit = vi.spyOn(taScheduleService, 'commitOverrideGrid');
    const { onClose } = setup();
    await waitFor(() => expect(cell('e1', D1)).toHaveTextContent('D_HC'));
    pasteInto('e1', D1, 'D_CD');
    await waitFor(() => expect(checkButton()).toBeEnabled());
    fireEvent.click(checkButton());
    await waitFor(() => expect(saveButton()).toBeEnabled());
    fireEvent.click(saveButton());

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(taScheduleService.listOverrideImportPatterns).toHaveBeenCalled();
    expect(preview).toHaveBeenCalledTimes(1);
    expect(commit).toHaveBeenCalledTimes(1);
    expect(gridPatterns).not.toHaveBeenCalled();
    expect(gridPreview).not.toHaveBeenCalled();
    expect(gridCommit).not.toHaveBeenCalled();
  });

  it('không có nhân viên theo bộ lọc: chỉ ra cách đổi bộ lọc ở Bảng phân ca', async () => {
    setup([]);

    expect(await screen.findByText('Không có nhân viên nào để nhập')).toBeInTheDocument();
    expect(screen.getByText(/tab Bảng phân ca/)).toBeInTheDocument();
  });

  it('không tải được bảng phân ca: báo lỗi và thử lại; 403 báo không có quyền', async () => {
    const getRoster = vi
      .spyOn(taScheduleService, 'getRoster')
      .mockRejectedValueOnce(Object.assign(new Error('Máy chủ lỗi'), { status: 500, code: 'INTERNAL' }))
      .mockResolvedValueOnce({ items: ROSTER, page: 1, pageSize: 100, totalItems: 2, totalPages: 1 });
    vi.spyOn(taScheduleService, 'listOverrideImportPatterns').mockResolvedValue([]);
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { unmount } = render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <TooltipProvider>
            <OverrideImportDrawer isOpen onClose={vi.fn()} scope={SCOPE} />
          </TooltipProvider>
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(await screen.findByText('Máy chủ lỗi')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Thử lại/ }));
    await waitFor(() => expect(getRoster).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(cell('e1', D1)).toHaveTextContent('D_HC'));
    unmount();

    getRoster.mockResolvedValue({ items: ROSTER, page: 1, pageSize: 100, totalItems: 2, totalPages: 1 });
    vi.spyOn(taScheduleService, 'listOverrideImportPatterns').mockRejectedValue(
      Object.assign(new Error('Bạn không có quyền ta.schedule.import.'), { status: 403, code: 'FORBIDDEN' })
    );
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter>
          <TooltipProvider>
            <OverrideImportDrawer isOpen onClose={vi.fn()} scope={SCOPE} />
          </TooltipProvider>
        </MemoryRouter>
      </QueryClientProvider>
    );
    expect(await screen.findByText('Bạn không có quyền xem nội dung này')).toBeInTheDocument();
  });
});

/** Kênh sửa (sửa ca trực tiếp trên Bảng phân ca): cùng lưới, nhưng đi qua `daily-overrides/grid/*` (quyền `ta.schedule.edit`). */
const EditHarness: React.FC<{ onSaved: (count: number) => void; onCancel: () => void }> = ({ onSaved, onCancel }) => {
  const [slot, setSlot] = React.useState<HTMLDivElement | null>(null);
  return (
    <>
      <OverrideGridEntry channel="edit" scope={SCOPE} footerSlot={slot} onDirtyChange={() => {}} onCancel={onCancel} onSaved={onSaved} />
      <div ref={setSlot} />
    </>
  );
};

describe('OverrideGridEntry — kênh sửa', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({ isAuthenticated: true, user: { isAdmin: true, permissions: [], roles: [] } as any });
  });

  it('edit_channel_previews_and_commits_through_grid_endpoints', async () => {
    vi.spyOn(taScheduleService, 'getRoster').mockResolvedValue({ items: ROSTER, page: 1, pageSize: 100, totalItems: 2, totalPages: 1 });
    const gridPatterns = vi.spyOn(taScheduleService, 'listOverrideGridPatterns').mockResolvedValue([
      { id: 'p1', code: 'D_HC', name: 'Hành chính', shiftCode: 'HC' },
      { id: 'p2', code: 'D_CD', name: 'Ca đêm', shiftCode: 'CD' },
    ]);
    const gridPreview = vi.spyOn(taScheduleService, 'previewOverrideGrid').mockResolvedValue(previewOf([importRow(0)]));
    const gridCommit = vi
      .spyOn(taScheduleService, 'commitOverrideGrid')
      .mockResolvedValue({ created: 1, updated: 0, failed: 0, chunks: [], employeeCount: 1, fromDate: D1, toDate: D1 });
    const importPatterns = vi.spyOn(taScheduleService, 'listOverrideImportPatterns');
    const importPreview = vi.spyOn(taScheduleService, 'previewOverrideImportRows');
    const importCommit = vi.spyOn(taScheduleService, 'commitOverrideImportRows');
    const onSaved = vi.fn();
    const onCancel = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
        <MemoryRouter>
          <TooltipProvider>
            <EditHarness onSaved={onSaved} onCancel={onCancel} />
          </TooltipProvider>
        </MemoryRouter>
      </QueryClientProvider>
    );
    await waitFor(() => expect(cell('e1', D1)).toHaveTextContent('D_HC'));

    // Kênh sửa: nút đóng của chân là "Thoát".
    fireEvent.click(screen.getByRole('button', { name: 'Thoát' }));
    expect(onCancel).toHaveBeenCalledTimes(1);

    pasteInto('e1', D1, 'D_CD');
    await waitFor(() => expect(checkButton()).toBeEnabled());
    fireEvent.click(checkButton());
    await waitFor(() => expect(saveButton()).toBeEnabled());
    fireEvent.click(saveButton());

    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(1));
    expect(gridPatterns).toHaveBeenCalled();
    expect(gridPreview).toHaveBeenCalledWith({ rows: [{ employeeCode: 'NV001', workDate: D1, patternCode: 'D_CD' }] });
    expect(gridCommit).toHaveBeenCalledWith({ rows: [{ employeeCode: 'NV001', workDate: D1, patternCode: 'D_CD' }] });
    expect(importPatterns).not.toHaveBeenCalled();
    expect(importPreview).not.toHaveBeenCalled();
    expect(importCommit).not.toHaveBeenCalled();
  });
});
