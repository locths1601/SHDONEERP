import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { studentDirectoryService } from '../services/studentDirectoryService';
import { excludeAvatarDocuments } from '../components/studentProfileMapping';
import {
  BulkAssignSalesRequest,
  BulkQualityCheckRequest,
  BulkUpdateStatusRequest,
  CreateStudentRequest,
  LinkExistingStudentRequest,
  SaveUserWorkspaceViewRequest,
  STUDENT_DIRECTORY_ERROR_CODES,
  StudentBatchRequest,
  StudentDirectoryFilterQuery,
  StudentDirectoryLookupQuery,
  StudentExportRequest,
  StudentImportCommitRequest,
  StudentImportPreviewRequest,
  UpdateStudentRequest,
} from '../types/studentDirectory';

export const STUDENT_DIRECTORY_QUERY_KEY = ['student-directory'];

const CONFLICT_MESSAGE =
  'Xung đột phiên bản: bản ghi đã bị thay đổi bởi người khác. Vui lòng tải lại dữ liệu và thử lại.';

/** Hình dạng lỗi chuẩn hoá từ axios interceptor: `{ code, message, status, traceId }`. */
interface StudentErrorShape {
  code?: unknown;
  status?: unknown;
  message?: unknown;
  traceId?: unknown;
}

const asErrorShape = (err: unknown): StudentErrorShape =>
  typeof err === 'object' && err !== null ? (err as StudentErrorShape) : {};

/** 409 do rowversion (concurrency) - cần tải lại bản ghi rồi sửa lại. */
export const isStudentConcurrencyConflict = (err: unknown): boolean =>
  asErrorShape(err).code === STUDENT_DIRECTORY_ERROR_CODES.concurrencyConflict;

export const isStudentForbidden = (err: unknown): boolean => {
  const e = asErrorShape(err);
  return e.status === 403 || e.code === STUDENT_DIRECTORY_ERROR_CODES.forbidden;
};

/**
 * Chuẩn hóa lỗi của module: 403 -> báo không có quyền, 409 -> báo xung đột phiên bản,
 * còn lại -> message backend (kèm traceId nếu có).
 */
export const toastStudentError = (err: unknown, fallback: string): void => {
  if (isStudentForbidden(err)) {
    toast.error('Bạn không có quyền thực hiện thao tác này.');
    return;
  }

  if (isStudentConcurrencyConflict(err)) {
    toast.error(CONFLICT_MESSAGE);
    return;
  }

  const e = asErrorShape(err);
  const traceId = e.traceId ? ` (Mã: ${String(e.traceId)})` : '';
  const message = typeof e.message === 'string' && e.message ? e.message : fallback;
  toast.error(`${message}${traceId}`);
};

// ------------------------------------------------------------------
// Queries
// ------------------------------------------------------------------

export const useStudentDirectoryPaged = (query: StudentDirectoryFilterQuery) => {
  return useQuery({
    queryKey: [...STUDENT_DIRECTORY_QUERY_KEY, 'paged', query],
    queryFn: () => studentDirectoryService.getPaged(query),
    // Giữ trang cũ trên lưới khi chuyển trang / sắp xếp / lọc, thay vì nháy về skeleton trống.
    placeholderData: keepPreviousData,
  });
};

/**
 * KPI chỉ phụ thuộc bộ lọc — bỏ phân trang & sắp xếp khỏi khoá truy vấn để
 * chuyển trang / đổi cột sắp xếp không gọi lại phép thống kê toàn tập.
 */
export const statsFilterOf = (query: StudentDirectoryFilterQuery): StudentDirectoryFilterQuery => {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { pageNumber, pageSize, sortBy, sortOrder, ...filters } = query;
  return filters;
};

export const useStudentDirectoryStats = (query: StudentDirectoryFilterQuery = {}) => {
  const filters = statsFilterOf(query);
  return useQuery({
    queryKey: [...STUDENT_DIRECTORY_QUERY_KEY, 'stats', filters],
    queryFn: () => studentDirectoryService.getStats(filters),
    placeholderData: keepPreviousData,
  });
};

export const useStudentOrgFilters = () => {
  return useQuery({
    queryKey: [...STUDENT_DIRECTORY_QUERY_KEY, 'org-filters'],
    queryFn: () => studentDirectoryService.getOrgFilters(),
    staleTime: 1000 * 60 * 5,
  });
};

export const useStudentQuickView360 = (partyId: string | null) => {
  return useQuery({
    queryKey: [...STUDENT_DIRECTORY_QUERY_KEY, 'quick-view', partyId],
    queryFn: () => studentDirectoryService.getQuickView360(partyId as string),
    enabled: Boolean(partyId),
  });
};

export const useStudentDuplicates = (legalEntityId?: string, severity?: string, enabled = true) => {
  return useQuery({
    queryKey: [...STUDENT_DIRECTORY_QUERY_KEY, 'duplicates', { legalEntityId, severity }],
    queryFn: () => studentDirectoryService.getDuplicates({ legalEntityId, severity }),
    // Phép dò trùng lặp quét toàn tập — chỉ chạy khi mở hộp thoại, không chạy lúc tải trang.
    enabled,
  });
};

export const useWorkspaceViews = (workspaceKey = 'STUDENT_DIRECTORY') => {
  return useQuery({
    queryKey: [...STUDENT_DIRECTORY_QUERY_KEY, 'workspace-views', workspaceKey],
    queryFn: () => studentDirectoryService.getWorkspaceViews(workspaceKey),
  });
};

export const useStudentDirectoryDetail = (partyId: string | null) => {
  return useQuery({
    queryKey: [...STUDENT_DIRECTORY_QUERY_KEY, 'detail', partyId],
    queryFn: () => studentDirectoryService.getById(partyId as string),
    enabled: Boolean(partyId),
  });
};

export const useStudentDirectoryLookup = (query: StudentDirectoryLookupQuery, enabled = true) => {
  return useQuery({
    queryKey: [...STUDENT_DIRECTORY_QUERY_KEY, 'lookup', query],
    queryFn: () => studentDirectoryService.lookup(query),
    enabled,
    staleTime: 1000 * 30,
  });
};

export const useStudentDirectoryDocuments = (partyId: string | null) => {
  return useQuery({
    queryKey: [...STUDENT_DIRECTORY_QUERY_KEY, 'documents', partyId],
    queryFn: () => studentDirectoryService.getDocuments(partyId as string),
    // Ảnh đại diện có màn hình riêng — không liệt kê/đếm như tài liệu đính kèm (BUG-DOC-01).
    select: excludeAvatarDocuments,
    enabled: Boolean(partyId),
  });
};

// ------------------------------------------------------------------
// Mutations - Workspace Views
// ------------------------------------------------------------------

export const useCreateWorkspaceView = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: SaveUserWorkspaceViewRequest) =>
      studentDirectoryService.createWorkspaceView(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [...STUDENT_DIRECTORY_QUERY_KEY, 'workspace-views'],
      });
      toast.success('Đã lưu chế độ xem.');
    },
    onError: (err: unknown) => toastStudentError(err, 'Không lưu được chế độ xem.'),
  });
};

export const useUpdateWorkspaceView = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: SaveUserWorkspaceViewRequest }) =>
      studentDirectoryService.updateWorkspaceView(id, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [...STUDENT_DIRECTORY_QUERY_KEY, 'workspace-views'],
      });
      toast.success('Đã cập nhật chế độ xem.');
    },
    onError: (err: unknown) => toastStudentError(err, 'Không cập nhật được chế độ xem.'),
  });
};

export const useDeleteWorkspaceView = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => studentDirectoryService.deleteWorkspaceView(id),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [...STUDENT_DIRECTORY_QUERY_KEY, 'workspace-views'],
      });
      toast.success('Đã xóa chế độ xem.');
    },
    onError: (err: unknown) => toastStudentError(err, 'Không xóa được chế độ xem.'),
  });
};

// ------------------------------------------------------------------
// Mutations - Bulk Operations
// ------------------------------------------------------------------

export const useBulkAssignSales = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: BulkAssignSalesRequest) =>
      studentDirectoryService.bulkAssignSales(payload),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: STUDENT_DIRECTORY_QUERY_KEY });
      if (result.failed === 0) {
        toast.success(`Đã phân công Sales cho ${result.succeeded} học viên.`);
      } else {
        toast.warning(
          `Phân công hoàn tất: ${result.succeeded} thành công, ${result.failed} thất bại.`
        );
      }
    },
    onError: (err: unknown) => toastStudentError(err, 'Không thực hiện được phân công Sales hàng loạt.'),
  });
};

export const useBulkUpdateStatus = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: BulkUpdateStatusRequest) =>
      studentDirectoryService.bulkUpdateStatus(payload),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: STUDENT_DIRECTORY_QUERY_KEY });
      if (result.failed === 0) {
        toast.success(`Đã cập nhật trạng thái cho ${result.succeeded} học viên.`);
      } else {
        toast.warning(
          `Cập nhật hoàn tất: ${result.succeeded} thành công, ${result.failed} thất bại.`
        );
      }
    },
    onError: (err: unknown) => toastStudentError(err, 'Không cập nhật được trạng thái hàng loạt.'),
  });
};

export const useBulkQualityCheck = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: BulkQualityCheckRequest) =>
      studentDirectoryService.bulkQualityCheck(payload),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: STUDENT_DIRECTORY_QUERY_KEY });
      toast.success(`Đã kiểm tra chất lượng dữ liệu cho ${result.totalChecked} học viên.`);
    },
    onError: (err: unknown) => toastStudentError(err, 'Không kiểm tra được chất lượng dữ liệu.'),
  });
};

// ------------------------------------------------------------------
// Mutations - Import & Export
// ------------------------------------------------------------------

export const useExportStudents = () => {
  return useMutation({
    mutationFn: (payload: StudentExportRequest) =>
      studentDirectoryService.exportStudents(payload),
    onSuccess: () => {
      toast.success('Đã tải xuống file xuất dữ liệu.');
    },
    onError: (err: unknown) => toastStudentError(err, 'Không xuất được dữ liệu học viên.'),
  });
};

export const useParseImportFile = () => {
  return useMutation({
    mutationFn: (file: File) => studentDirectoryService.parseImportFile(file),
    onError: (err: unknown) => toastStudentError(err, 'Không đọc được file nhập liệu.'),
  });
};

export const usePreviewImport = () => {
  return useMutation({
    mutationFn: (payload: StudentImportPreviewRequest) =>
      studentDirectoryService.previewImport(payload),
    onError: (err: unknown) => toastStudentError(err, 'Không kiểm tra trước được file nhập liệu.'),
  });
};

export const useCommitImport = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: StudentImportCommitRequest) =>
      studentDirectoryService.commitImport(payload),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: STUDENT_DIRECTORY_QUERY_KEY });
      if (result.failed === 0) {
        toast.success(`Nhập thành công ${result.succeeded} học viên vào hệ thống.`);
      } else {
        toast.warning(
          `Nhập dữ liệu hoàn tất: ${result.succeeded} thành công, ${result.failed} thất bại.`
        );
      }
    },
    onError: (err: unknown) => toastStudentError(err, 'Không hoàn tất được quá trình nhập dữ liệu.'),
  });
};

// ------------------------------------------------------------------
// Mutations - Profile CRUD
// ------------------------------------------------------------------

export const useCreateStudent = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateStudentRequest) => studentDirectoryService.create(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: STUDENT_DIRECTORY_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['students-paged'] });
      toast.success('Tạo hồ sơ học viên thành công.');
    },
    onError: (err: unknown) => toastStudentError(err, 'Không tạo được hồ sơ học viên.'),
  });
};

export const useUpdateStudent = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ partyId, payload }: { partyId: string; payload: UpdateStudentRequest }) =>
      studentDirectoryService.update(partyId, payload),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: STUDENT_DIRECTORY_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['students-paged'] });
      queryClient.invalidateQueries({
        queryKey: [...STUDENT_DIRECTORY_QUERY_KEY, 'detail', variables.partyId],
      });
      queryClient.invalidateQueries({
        queryKey: [...STUDENT_DIRECTORY_QUERY_KEY, 'quick-view', variables.partyId],
      });
      toast.success('Cập nhật hồ sơ học viên thành công.');
    },
    onError: (err: unknown) => toastStudentError(err, 'Không cập nhật được hồ sơ học viên.'),
  });
};

export const useLinkExistingStudent = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: LinkExistingStudentRequest) => studentDirectoryService.linkExisting(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: STUDENT_DIRECTORY_QUERY_KEY });
      toast.success('Liên kết Party thành học viên thành công.');
    },
    onError: (err: unknown) => toastStudentError(err, 'Không liên kết được Party.'),
  });
};

export const useStudentBatchCreate = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: StudentBatchRequest) => studentDirectoryService.batchCreate(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: STUDENT_DIRECTORY_QUERY_KEY });
    },
    onError: (err: unknown) => toastStudentError(err, 'Không lưu được dữ liệu nhập nhanh.'),
  });
};

export const useStudentBatchUpdate = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: StudentBatchRequest) => studentDirectoryService.batchUpdate(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: STUDENT_DIRECTORY_QUERY_KEY });
    },
    onError: (err: unknown) => toastStudentError(err, 'Không lưu được dữ liệu nhập nhanh.'),
  });
};

export const useUploadStudentDocuments = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ partyId, files }: { partyId: string; files: File[] }) =>
      studentDirectoryService.uploadDocuments(partyId, files),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({
        queryKey: [...STUDENT_DIRECTORY_QUERY_KEY, 'documents', variables.partyId],
      });
      toast.success('Tải lên tài liệu thành công.');
    },
    onError: (err: unknown) => toastStudentError(err, 'Không tải lên được tài liệu.'),
  });
};

export const useUnlinkStudentDocument = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (documentId: string) => studentDirectoryService.unlinkDocument(documentId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [...STUDENT_DIRECTORY_QUERY_KEY, 'documents'] });
      toast.success('Đã gỡ liên kết tài liệu.');
    },
    onError: (err: unknown) => toastStudentError(err, 'Không gỡ liên kết được tài liệu.'),
  });
};
