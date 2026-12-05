import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { privacyService } from './service';
import { privacyErrorMessage } from './helpers';
import type { ConsentReconciliationQuery, ContactPointType, PrivacySettingDto, SaveConsentPurposeRequest, SavePrivacyNoticeRequest } from './types';

export const PRIVACY_KEYS = {
  all: ['privacy'] as const,
  purposes: ['privacy', 'purposes'] as const,
  notices: ['privacy', 'notices'] as const,
  lookup: (type: ContactPointType | null, value: string) => ['privacy', 'lookup', type, value] as const,
  reconciliation: (q: ConsentReconciliationQuery) => ['privacy', 'reconciliation', q] as const,
  settings: ['privacy', 'settings'] as const,
};

/** 403 không thử lại (hiện trạng thái Không có quyền ngay). */
const noRetryOn403 = (count: number, err: unknown) => (err as { status?: number })?.status !== 403 && count < 1;

export const toastPrivacyError = (err: unknown, fallback: string) => {
  const e = (err ?? {}) as { traceId?: string };
  toast.error(privacyErrorMessage(err, fallback), e.traceId ? { description: `Mã tra cứu: ${e.traceId}` } : undefined);
};

// ------------------------------------------------------------------ mục đích

export const useConsentPurposes = (enabled = true) =>
  useQuery({ queryKey: PRIVACY_KEYS.purposes, queryFn: () => privacyService.getPurposes(true), enabled, retry: noRetryOn403, staleTime: 30 * 1000 });

/** Lỗi do drawer xử lý (409 trùng mã / xung đột phiên bản hiển thị trong form). */
export const useSaveConsentPurpose = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id?: string | null; payload: SaveConsentPurposeRequest }) =>
      id ? privacyService.updatePurpose(id, payload) : privacyService.createPurpose(payload),
    onSuccess: (_d, v) => {
      toast.success(v.id ? 'Đã cập nhật mục đích' : 'Đã tạo mục đích');
      void qc.invalidateQueries({ queryKey: PRIVACY_KEYS.purposes });
    },
  });
};

// ------------------------------------------------------------------ thông báo bảo mật

export const usePrivacyNotices = (params: { legalEntityId?: string | null; status?: string | null }, enabled = true) =>
  useQuery({
    queryKey: [...PRIVACY_KEYS.notices, params],
    queryFn: () => privacyService.getNotices(params),
    enabled,
    retry: noRetryOn403,
    placeholderData: keepPreviousData,
  });

export const useSavePrivacyNotice = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id?: string | null; payload: SavePrivacyNoticeRequest }) =>
      id ? privacyService.updateNotice(id, payload) : privacyService.createNotice(payload),
    onSuccess: (n, v) => {
      toast.success(v.id ? 'Đã lưu bản nháp' : `Đã tạo bản nháp ${n.code} v${n.versionNo}`);
      void qc.invalidateQueries({ queryKey: PRIVACY_KEYS.notices });
    },
  });
};

export const usePublishPrivacyNotice = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, rowVersion }: { id: string; rowVersion: string | null | undefined }) => privacyService.publishNotice(id, rowVersion),
    onSuccess: (n) => {
      toast.success(`Đã xuất bản ${n.code} v${n.versionNo}`, { description: 'Bản đang hiệu lực trước đó (nếu có) đã chuyển sang Đã thay thế.' });
      void qc.invalidateQueries({ queryKey: PRIVACY_KEYS.notices });
    },
  });
};

// ------------------------------------------------------------------ tra cứu & xuất bằng chứng

export const useConsentLookup = (type: ContactPointType | null, value: string) =>
  useQuery({
    queryKey: PRIVACY_KEYS.lookup(type, value),
    queryFn: () => privacyService.lookupByContactPoint(type as ContactPointType, value),
    enabled: Boolean(type && value),
    retry: noRetryOn403,
    // Sổ đồng ý đổi liên tục — luôn lấy bản mới khi tra lại.
    staleTime: 0,
  });

export const useExportConsentEvidence = () =>
  useMutation({
    mutationFn: ({ subjectType, subjectId }: { subjectType: string; subjectId: string; label?: string }) => privacyService.exportEvidence(subjectType, subjectId),
    onSuccess: (_d, v) => toast.success(`Đã xuất bằng chứng đồng ý${v.label ? ` của ${v.label}` : ''}`),
    onError: (err) => toastPrivacyError(err, 'Không xuất được bằng chứng đồng ý.'),
  });

// ------------------------------------------------------------------ đối soát

export const useConsentReconciliation = (q: ConsentReconciliationQuery, enabled = true) =>
  useQuery({
    queryKey: PRIVACY_KEYS.reconciliation(q),
    queryFn: () => privacyService.getReconciliation(q),
    enabled,
    retry: noRetryOn403,
    placeholderData: keepPreviousData,
  });

// ------------------------------------------------------------------ thiết lập

export const usePrivacySettings = (enabled = true) =>
  useQuery({ queryKey: PRIVACY_KEYS.settings, queryFn: () => privacyService.getSettings(), enabled, retry: noRetryOn403 });

export const useSavePrivacySetting = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: PrivacySettingDto) => privacyService.saveSetting(payload),
    onSuccess: () => {
      toast.success('Đã lưu tuổi cần người giám hộ đồng ý');
      void qc.invalidateQueries({ queryKey: PRIVACY_KEYS.settings });
    },
  });
};
