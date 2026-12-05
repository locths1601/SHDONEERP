import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { createTaErrorToast, formatDateVi, isTaConcurrencyConflict } from '../../shared';
import { TA_LOG_FORM_ERROR_CODES } from '../constants';
import { logClock } from '../utils/myAttendance';
import { myTaAttendanceService, taLogService } from '../services/taLogService';
import type {
  AddTaManualLogRequest,
  MyTaAttendanceQuery,
  SaveTaEmployeeTimeProfileRequest,
  TaAttendanceLogQuery,
  TaEmployeeTimeProfileQuery,
  TaLogImportBatchQuery,
} from '../types';

export const TA_LOGS_QUERY_KEY = ['ta-logs'] as const;

/** Toast lỗi của khu vực log chấm công: lỗi gắn được vào form thì để form hiển thị. */
const taErrorToast = createTaErrorToast(TA_LOG_FORM_ERROR_CODES);

/** Hồ sơ chấm công (mỗi dòng một nhân viên). Giữ trang trước trong lúc tải để lưới không chớp. */
export const useTaProfiles = (q: TaEmployeeTimeProfileQuery, enabled = true) =>
  useQuery({
    queryKey: [...TA_LOGS_QUERY_KEY, 'profiles', q],
    queryFn: () => taLogService.listProfiles(q),
    placeholderData: keepPreviousData,
    enabled,
  });

export const useSaveTaProfile = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ employeeId, payload }: { employeeId: string; payload: SaveTaEmployeeTimeProfileRequest }) =>
      taLogService.saveProfile(employeeId, payload),
    onSuccess: () => toast.success('Đã lưu hồ sơ chấm công.'),
    onError: taErrorToast('Không thể lưu hồ sơ chấm công.'),
    // Cả khi lỗi: 409 nghĩa là danh sách đang cũ → tải lại để "Tải lại mới nhất" có phiên bản mới.
    onSettled: () => queryClient.invalidateQueries({ queryKey: TA_LOGS_QUERY_KEY }),
  });
};

// ---------------------------------------------------------------- Log chấm công

/** Log chấm công (kể cả log đã hủy). Giữ trang trước trong lúc tải để lưới không chớp. */
export const useTaAttendanceLogs = (q: TaAttendanceLogQuery, enabled = true) =>
  useQuery({
    queryKey: [...TA_LOGS_QUERY_KEY, 'logs', q],
    queryFn: () => taLogService.listLogs(q),
    placeholderData: keepPreviousData,
    enabled,
  });

export const useAddTaLog = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: AddTaManualLogRequest) => taLogService.addLog(payload),
    onSuccess: () => toast.success('Đã thêm log chấm công.'),
    onError: taErrorToast('Không thể thêm log chấm công.'),
    onSettled: () => queryClient.invalidateQueries({ queryKey: TA_LOGS_QUERY_KEY }),
  });
};

export const useVoidTaLog = () => {
  const queryClient = useQueryClient();
  const errorToast = taErrorToast('Không thể hủy log chấm công.', false);
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => taLogService.voidLog(id, { reason }),
    onSuccess: () => toast.success('Đã hủy log chấm công.'),
    // "Người khác vừa hủy log này" do hộp thoại xác nhận xử lý (tải lại rồi báo) — không bật thêm toast lỗi.
    onError: (err: unknown) => {
      if (!isTaConcurrencyConflict(err)) errorToast(err);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: TA_LOGS_QUERY_KEY }),
  });
};

// ---------------------------------------------------------------- Nhập log từ tệp (T06)

/** Xem trước tệp log (không ghi gì). Lỗi hiển thị trong ngăn kéo nhập, không bật toast. */
export const usePreviewTaLogImport = () =>
  useMutation({
    mutationFn: ({ file, legalEntityId }: { file: File; legalEntityId: string }) => taLogService.previewImport(file, legalEntityId),
  });

/** Lưu tệp đã xem trước. Thành công thì làm mới danh sách log và lịch sử nhập. Lỗi hiển thị trong ngăn kéo nhập. */
export const useCommitTaLogImport = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ file, legalEntityId }: { file: File; legalEntityId: string }) => taLogService.commitImport(file, legalEntityId),
    onSuccess: (result) => {
      const message = `Đã nhập ${result.acceptedRows} log chấm công.`;
      if (result.rejectedRows > 0) toast.warning(message, { description: `Bỏ qua ${result.rejectedRows} dòng — xem lý do ở tab "Lịch sử nhập".` });
      else toast.success(message);
    },
    // Cả khi lỗi: máy chủ có thể đã ghi một phần (các lô trước lô lỗi) → danh sách phải được tải lại.
    onSettled: () => queryClient.invalidateQueries({ queryKey: TA_LOGS_QUERY_KEY }),
  });
};

export const useDownloadTaLogImportTemplate = () =>
  useMutation({
    mutationFn: () => taLogService.downloadImportTemplate(),
    onError: taErrorToast('Không tải được file mẫu.', false),
  });

/** Lịch sử nhập log. Giữ trang trước trong lúc tải để lưới không chớp. */
export const useTaLogImportBatches = (q: TaLogImportBatchQuery, enabled = true) =>
  useQuery({
    queryKey: [...TA_LOGS_QUERY_KEY, 'import-batches', q],
    queryFn: () => taLogService.listImportBatches(q),
    placeholderData: keepPreviousData,
    enabled,
  });

// ---------------------------------------------------------------- "Công của tôi" + chấm công web (T07)

/** Khóa của dữ liệu "Công của tôi" — nằm dưới khóa chung của khu vực nên mọi thao tác log làm mới cả màn này. */
export const MY_TA_ATTENDANCE_QUERY_KEY = [...TA_LOGS_QUERY_KEY, 'mine'] as const;

/** Lịch, công và log của chính tôi trong tháng đang xem. Giữ tháng trước trong lúc tải để lưới không chớp. */
export const useMyAttendance = (q: MyTaAttendanceQuery) =>
  useQuery({
    queryKey: [...MY_TA_ATTENDANCE_QUERY_KEY, q],
    queryFn: () => myTaAttendanceService.getMine(q),
    placeholderData: keepPreviousData,
  });

/**
 * Chấm công trên web. Không có form nên mọi lỗi đều báo bằng toast với thông điệp của máy chủ (bấm hai lần cùng phút, hồ sơ
 * chưa bật chấm web…). Cả khi lỗi cũng tải lại: lần bấm trước có thể đã được ghi.
 */
export const useWebCheckIn = () => {
  const queryClient = useQueryClient();
  const errorToast = taErrorToast('Không chấm công được. Vui lòng thử lại.', false);
  return useMutation({
    mutationFn: () => myTaAttendanceService.checkIn(),
    onSuccess: (result) => toast.success(`Đã chấm công lúc ${logClock(result.logTime)} ngày ${formatDateVi(result.logTime)}.`),
    onError: (err: unknown) => errorToast(err),
    onSettled: () => queryClient.invalidateQueries({ queryKey: MY_TA_ATTENDANCE_QUERY_KEY }),
  });
};
