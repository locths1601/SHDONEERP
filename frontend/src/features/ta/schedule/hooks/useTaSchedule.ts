import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { taScheduleService } from '../services/taScheduleService';
import type {
  BulkUpsertTaDailyOverridesRequest,
  CreateTaScheduleAssignmentRequest,
  TaDailyOverrideQuery,
  TaRosterQuery,
  TaScheduleAssignmentQuery,
  UpdateTaDailyOverrideRequest,
  UpdateTaScheduleAssignmentRequest,
} from '../types';
import { createTaErrorToast } from '../../shared';
import { TA_SCHEDULE_FORM_ERROR_CODES } from '../constants';
import { describeOverrideWrite, type TaOverrideWriteNotice } from '../utils/overrideWrite';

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
