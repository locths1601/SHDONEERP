import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { taScheduleService } from '../services/taScheduleService';
import type {
  BulkUpsertTaDailyOverridesRequest,
  CreateTaScheduleAssignmentRequest,
  TaDailyOverrideQuery,
  TaOverrideImportRowsRequest,
  TaRosterQuery,
  TaRosterRequestsQuery,
  TaRosterSummaryQuery,
  TaScheduleAssignmentQuery,
  UpdateTaDailyOverrideRequest,
  UpdateTaScheduleAssignmentRequest,
} from '../types';
import { createTaErrorToast } from '../../shared';
import { TA_SCHEDULE_FORM_ERROR_CODES } from '../constants';
import { describeOverrideWrite, hasUnsavedOverrideDays, type TaOverrideWriteNotice } from '../utils/overrideWrite';
import {
  GRID_ENTRY_PAGE_SIZE,
  gridEntryIdChunks,
  gridEntryIdsRosterQuery,
  gridEntryRosterQuery,
  type GridEntryChannel,
  type GridEntryFilter,
  type GridEntryRange,
  type GridEntryRoster,
} from '../utils/gridEntry';

export const TA_SCHEDULE_QUERY_KEY = ['ta-schedule'] as const;

/** Toast lỗi của khu vực lịch làm việc: lỗi gắn được vào form gán lịch / đổi ca thì để form hiển thị. */
const taErrorToast = createTaErrorToast(TA_SCHEDULE_FORM_ERROR_CODES);

/** Ghi đổi ca theo lô: thành công, hoặc cảnh báo khi còn ngày chưa lưu. */
const toastOverrideWrite = ({ tone, message, description }: TaOverrideWriteNotice) =>
  tone === 'warning' ? toast.warning(message, { description }) : toast.success(message);

export const useTaAssignments = (q: TaScheduleAssignmentQuery, enabled = true) =>
  useQuery({
    queryKey: [...TA_SCHEDULE_QUERY_KEY, 'assignments', q],
    queryFn: () => taScheduleService.listAssignments(q),
    placeholderData: keepPreviousData,
    enabled,
  });

export const useTaDailyOverrides = (q: TaDailyOverrideQuery, enabled = true) =>
  useQuery({
    queryKey: [...TA_SCHEDULE_QUERY_KEY, 'daily-overrides', q],
    queryFn: () => taScheduleService.listDailyOverrides(q),
    placeholderData: keepPreviousData,
    enabled,
  });

export const useTaResolvedSchedule = (employeeId: string | undefined, fromDate: string, toDate: string, enabled = true) =>
  useQuery({
    queryKey: [...TA_SCHEDULE_QUERY_KEY, 'resolved', employeeId, fromDate, toDate],
    queryFn: () => taScheduleService.getResolved(employeeId!, fromDate, toDate),
    enabled: enabled && Boolean(employeeId && fromDate && toDate),
  });

/**
 * Bảng phân ca (nhân viên × ngày). Giữ dữ liệu trang / kỳ trước trong lúc tải (`isPlaceholderData`) để lưới không chớp.
 * Khoá bắt đầu bằng `TA_SCHEDULE_QUERY_KEY` nên mọi thao tác gán lịch / đổi ca đều làm mới bảng này.
 */
export const useTaRoster = (q: TaRosterQuery, enabled = true) =>
  useQuery({
    queryKey: [...TA_SCHEDULE_QUERY_KEY, 'roster', q],
    queryFn: () => taScheduleService.getRoster(q),
    placeholderData: keepPreviousData,
    enabled: enabled && Boolean(q.fromDate && q.toDate),
  });

/** Đơn của các nhân viên trên trang roster; chỉ gọi khi có ít nhất một nhân viên. Làm mới cùng bảng (chung khoá gốc). */
export const useTaRosterRequests = (q: TaRosterRequestsQuery, enabled = true) =>
  useQuery({
    queryKey: [...TA_SCHEDULE_QUERY_KEY, 'roster-requests', q],
    queryFn: () => taScheduleService.getRosterRequests(q),
    placeholderData: keepPreviousData,
    enabled: enabled && q.employeeIds.length > 0 && Boolean(q.fromDate && q.toDate),
  });

/** Dòng tổng theo ngày của roster (toàn bộ tập đã lọc). */
export const useTaRosterSummary = (q: TaRosterSummaryQuery, enabled = true) =>
  useQuery({
    queryKey: [...TA_SCHEDULE_QUERY_KEY, 'roster-summary', q],
    queryFn: () => taScheduleService.getRosterSummary(q),
    placeholderData: keepPreviousData,
    enabled: enabled && Boolean(q.fromDate && q.toDate),
  });

const useInvalidateSchedule = () => {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: TA_SCHEDULE_QUERY_KEY });
};

export const useSaveTaAssignment = () => {
  const invalidate = useInvalidateSchedule();
  return useMutation({
    mutationFn: async (
      args: { id: string; payload: UpdateTaScheduleAssignmentRequest } | { id?: undefined; payload: CreateTaScheduleAssignmentRequest }
    ): Promise<void> => {
      if (args.id !== undefined) await taScheduleService.updateAssignment(args.id, args.payload as UpdateTaScheduleAssignmentRequest);
      else await taScheduleService.createAssignment(args.payload as CreateTaScheduleAssignmentRequest);
    },
    onSuccess: (_d, variables) => {
      toast.success(variables.id ? 'Đã cập nhật gán lịch.' : 'Đã gán lịch làm việc.');
    },
    onError: taErrorToast('Không thể lưu gán lịch.'),
    onSettled: invalidate,
  });
};

export const useDeleteTaAssignment = () => {
  const invalidate = useInvalidateSchedule();
  return useMutation({
    mutationFn: ({ id, rowVersionBase64 }: { id: string; rowVersionBase64: string | null }) =>
      taScheduleService.deleteAssignment(id, rowVersionBase64),
    onSuccess: () => toast.success('Đã xoá gán lịch.'),
    onError: taErrorToast('Không thể xoá gán lịch.', false),
    onSettled: invalidate,
  });
};

export const useBulkUpsertTaOverrides = () => {
  const invalidate = useInvalidateSchedule();
  return useMutation({
    mutationFn: (payload: BulkUpsertTaDailyOverridesRequest) => taScheduleService.bulkUpsertDailyOverrides(payload),
    onSuccess: (result) => {
      toastOverrideWrite(describeOverrideWrite('bulk', result));
    },
    onError: taErrorToast('Không thể đổi ca hàng loạt.'),
    onSettled: invalidate,
  });
};

export const useUpdateTaOverride = () => {
  const invalidate = useInvalidateSchedule();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateTaDailyOverrideRequest }) =>
      taScheduleService.updateDailyOverride(id, payload),
    onSuccess: () => toast.success('Đã cập nhật đổi ca.'),
    onError: taErrorToast('Không thể cập nhật đổi ca.'),
    onSettled: invalidate,
  });
};

export const useDeleteTaOverride = () => {
  const invalidate = useInvalidateSchedule();
  return useMutation({
    mutationFn: ({ id, rowVersionBase64 }: { id: string; rowVersionBase64: string | null }) =>
      taScheduleService.deleteDailyOverride(id, rowVersionBase64),
    onSuccess: () => toast.success('Đã xoá đổi ca.'),
    onError: taErrorToast('Không thể xoá đổi ca.', false),
    onSettled: invalidate,
  });
};

// ---------------------------------------------------------------- Nhập đổi ca từ Excel

/** Xem trước tệp nhập đổi ca (không ghi gì). Lỗi hiển thị trong ngăn kéo nhập, không bật toast. */
export const usePreviewTaOverrideImport = () =>
  useMutation({ mutationFn: (file: File) => taScheduleService.previewOverrideImport(file) });

/** Lưu tệp đã xem trước. Thành công thì làm mới bảng phân ca, danh sách đổi ca và lịch nhân viên. */
export const useCommitTaOverrideImport = () => {
  const invalidate = useInvalidateSchedule();
  return useMutation({
    mutationFn: (file: File) => taScheduleService.commitOverrideImport(file),
    onSuccess: (result) => {
      toastOverrideWrite(describeOverrideWrite('import', result));
      return invalidate();
    },
  });
};

export const useDownloadTaOverrideImportTemplate = () =>
  useMutation({
    mutationFn: () => taScheduleService.downloadOverrideImportTemplate(),
    onError: taErrorToast('Không tải được file mẫu.', false),
  });

// ---------------------------------------------------------------- Nhập đổi ca bằng lưới (T39)

/** Mẫu ngày người gọi được nhập (danh sách chọn của lưới) — đọc qua SP lọc theo quyền `ta.schedule.import`. */
export const useTaOverrideImportPatterns = (enabled = true) =>
  useQuery({
    queryKey: [...TA_SCHEDULE_QUERY_KEY, 'import-patterns'],
    queryFn: () => taScheduleService.listOverrideImportPatterns(),
    enabled,
    staleTime: 60 * 1000,
  });

/** Mẫu ngày người gọi được sửa trên lưới của Bảng phân ca — SP lọc theo quyền `ta.schedule.edit`. */
export const useTaOverrideGridPatterns = (enabled = true) =>
  useQuery({
    queryKey: [...TA_SCHEDULE_QUERY_KEY, 'grid-patterns'],
    queryFn: () => taScheduleService.listOverrideGridPatterns(),
    enabled,
    staleTime: 60 * 1000,
  });

/**
 * Dữ liệu ban đầu của lưới nhập: bảng phân ca của đúng bộ lọc đang xem, đọc lần lượt từng trang (tối đa 100 nhân viên
 * mỗi trang) tới khi đủ `MAX_BULK_EMPLOYEES` nhân viên hoặc hết dữ liệu. `capped` = còn nhân viên không nạp được.
 */
export const useTaOverrideGridRoster = (filter: GridEntryFilter, maxEmployees: number, enabled = true) =>
  useQuery({
    queryKey: [...TA_SCHEDULE_QUERY_KEY, 'grid-entry-roster', filter, maxEmployees],
    queryFn: () => readGridRosterPages(filter, maxEmployees),
    enabled,
    // Lưới giữ các ô đang sửa trên dữ liệu đã nạp: không tự tải lại khi quay lại cửa sổ.
    refetchOnWindowFocus: false,
  });

/** Đọc lần lượt từng trang bảng phân ca theo bộ lọc tới khi đủ `maxEmployees` nhân viên hoặc hết dữ liệu. */
async function readGridRosterPages(filter: GridEntryFilter, maxEmployees: number): Promise<GridEntryRoster> {
  const rows: GridEntryRoster['rows'] = [];
  let totalItems = 0;
  for (let page = 1; rows.length < maxEmployees; page++) {
    const result = await taScheduleService.getRoster(gridEntryRosterQuery(filter, page));
    totalItems = result.totalItems;
    rows.push(...result.items);
    if (result.items.length < GRID_ENTRY_PAGE_SIZE || page >= result.totalPages) break;
  }
  return { rows: rows.slice(0, maxEmployees), totalItems, capped: totalItems > maxEmployees };
}

/** Một lần đọc thêm bảng phân ca cho lưới nhập (T40): đúng các nhân viên này, hoặc cả một đơn vị (gồm đơn vị con). */
export type GridEntryRosterLoad =
  | { employeeIds: string[]; range: GridEntryRange }
  | { orgUnitId: string; legalEntityId?: string; range: GridEntryRange; maxEmployees: number };

/**
 * Đổi khoảng ngày / thêm nhân viên trong lưới nhập (T40): đọc bảng phân ca của đúng các nhân viên cần nạp sẵn.
 * Theo danh sách: từng nhóm `GRID_ENTRY_ID_CHUNK` id (URL không quá dài), song song. Theo đơn vị: từng trang như lúc mở lưới.
 * Là mutation vì người dùng bấm mới đọc và kết quả được gộp vào lưới (không phải dữ liệu tự làm mới).
 */
export const useLoadTaGridEntryRoster = () =>
  useMutation({
    mutationFn: async (load: GridEntryRosterLoad): Promise<GridEntryRoster> => {
      if ('orgUnitId' in load)
        return readGridRosterPages(
          { orgUnitId: load.orgUnitId, legalEntityId: load.legalEntityId, from: load.range.from, to: load.range.to },
          load.maxEmployees
        );
      const pages = await Promise.all(
        gridEntryIdChunks(load.employeeIds).map((ids) => taScheduleService.getRoster(gridEntryIdsRosterQuery(ids, load.range)))
      );
      const rows = pages.flatMap((p) => p.items);
      return { rows, totalItems: rows.length, capped: false };
    },
  });

/** Kiểm tra các ô đã sửa trên lưới (không ghi gì). Lỗi hiển thị trên lưới, không bật toast. Kênh quyết định endpoint. */
export const usePreviewTaOverrideImportRows = (channel: GridEntryChannel = 'import') =>
  useMutation({
    mutationFn: (payload: TaOverrideImportRowsRequest) =>
      channel === 'edit' ? taScheduleService.previewOverrideGrid(payload) : taScheduleService.previewOverrideImportRows(payload),
  });

/**
 * Lưu các ô đã sửa. Thành công thì làm mới bảng phân ca, dòng tổng, danh sách đổi ca và lịch nhân viên.
 * Kênh nhập: toast kết quả nhập. Kênh sửa: màn gọi tự báo "Đã lưu N ô đổi ca"; ở đây chỉ cảnh báo khi còn ngày chưa lưu.
 */
export const useCommitTaOverrideImportRows = (channel: GridEntryChannel = 'import') => {
  const invalidate = useInvalidateSchedule();
  return useMutation({
    mutationFn: (payload: TaOverrideImportRowsRequest) =>
      channel === 'edit' ? taScheduleService.commitOverrideGrid(payload) : taScheduleService.commitOverrideImportRows(payload),
    onSuccess: (result) => {
      if (channel === 'import' || hasUnsavedOverrideDays(result)) toastOverrideWrite(describeOverrideWrite(channel, result));
      return invalidate();
    },
  });
};
