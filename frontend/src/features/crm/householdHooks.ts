import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { crmHouseholdService } from './householdService';
import { CRM_KEYS } from './hooks';
import { OPPORTUNITY_KEYS } from './opportunityHooks';
import type { CrmHouseholdDto, CrmRealizePartiesRequest, RecordCrmConsentRequest, SaveCrmParticipantRequest } from './householdTypes';

/**
 * household / consents đặt dưới CRM_KEYS.leads → mọi invalidate lead (sửa lead đổi liên hệ chính, hợp nhất…) cũng làm mới.
 * realize đặt dưới OPPORTUNITY_KEYS.all → chuyển giai đoạn / cập nhật cơ hội làm mới bản xem trước.
 */
export const HOUSEHOLD_KEYS = {
  household: (leadId: string | null | undefined) => [...CRM_KEYS.leads, 'household', leadId] as const,
  consents: (leadId: string | null | undefined) => [...CRM_KEYS.leads, 'consents', leadId] as const,
  purposes: ['privacy', 'purposes', 'active'] as const,
  realize: (opportunityId: string | null | undefined) => [...OPPORTUNITY_KEYS.all, 'realize-parties', opportunityId] as const,
};

const noRetryOn4xx = (count: number, err: unknown) => {
  const status = (err as { status?: number } | null)?.status ?? 0;
  return !(status >= 400 && status < 500) && count < 2;
};

/** Làm mới mọi thứ phụ thuộc gia đình / đồng ý của một lead: chi tiết lead (tên, SĐT, consentSummary) + cơ hội (studentName, gate). */
const refreshLeadDependents = (qc: QueryClient, leadId: string) => {
  void qc.invalidateQueries({ queryKey: HOUSEHOLD_KEYS.household(leadId) });
  void qc.invalidateQueries({ queryKey: HOUSEHOLD_KEYS.consents(leadId) });
  void qc.invalidateQueries({ queryKey: [...CRM_KEYS.leads, 'detail', leadId] });
  void qc.invalidateQueries({ queryKey: OPPORTUNITY_KEYS.all });
};

export const useLeadHousehold = (leadId: string | null | undefined, enabled = true) =>
  useQuery({
    queryKey: HOUSEHOLD_KEYS.household(leadId),
    queryFn: () => crmHouseholdService.getHousehold(leadId as string),
    enabled: Boolean(leadId) && enabled,
    retry: noRetryOn4xx,
  });

export const useLeadConsents = (leadId: string | null | undefined, enabled = true) =>
  useQuery({
    queryKey: HOUSEHOLD_KEYS.consents(leadId),
    queryFn: () => crmHouseholdService.getConsents(leadId as string),
    enabled: Boolean(leadId) && enabled,
    retry: noRetryOn4xx,
  });

/** Mục đích đang hoạt động (dùng cho form tạo lead). */
export const useConsentPurposes = (enabled = true) =>
  useQuery({
    queryKey: HOUSEHOLD_KEYS.purposes,
    queryFn: () => crmHouseholdService.getPurposes(false),
    enabled,
    staleTime: 1000 * 60 * 5,
    retry: noRetryOn4xx,
  });

/** Thêm / sửa người trong gia đình. Lỗi (409 / 422 / 403) do form hiển thị — hook không toast lỗi. */
export const useSaveParticipant = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ leadId, participantId, payload }: { leadId: string; participantId?: string | null; payload: SaveCrmParticipantRequest }) =>
      participantId ? crmHouseholdService.updateParticipant(leadId, participantId, payload) : crmHouseholdService.addParticipant(leadId, payload),
    onSuccess: (res, v) => {
      if (res?.household) qc.setQueryData<CrmHouseholdDto>(HOUSEHOLD_KEYS.household(v.leadId), res.household);
      toast.success(v.participantId ? 'Đã cập nhật thông tin' : 'Đã thêm người vào gia đình');
      (res?.duplicateWarnings ?? []).forEach((w) => toast.warning(w));
      refreshLeadDependents(qc, v.leadId);
    },
  });
};

/** Gỡ người khỏi gia đình. Lỗi do caller xử lý. */
export const useRemoveParticipant = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ leadId, participantId, rowVersion }: { leadId: string; participantId: string; rowVersion?: string | null }) =>
      crmHouseholdService.removeParticipant(leadId, participantId, rowVersion),
    onSuccess: (household, v) => {
      if (household) qc.setQueryData<CrmHouseholdDto>(HOUSEHOLD_KEYS.household(v.leadId), household);
      toast.success('Đã gỡ khỏi gia đình');
      refreshLeadDependents(qc, v.leadId);
    },
  });
};

/** Ghi nhận đồng ý / rút lại. Lỗi 422 (giám hộ / bằng chứng / thương hiệu) do form hiển thị. */
export const useRecordConsents = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ leadId, payload }: { leadId: string; payload: RecordCrmConsentRequest }) => crmHouseholdService.recordConsents(leadId, payload),
    onSuccess: (res, v) => {
      if (res) qc.setQueryData(HOUSEHOLD_KEYS.consents(v.leadId), res);
      const withdraw = v.payload.events.some((e) => e.action === 'Withdraw');
      toast.success(withdraw ? 'Đã ghi nhận rút lại đồng ý' : 'Đã ghi nhận đồng ý');
      void qc.invalidateQueries({ queryKey: [...CRM_KEYS.leads, 'detail', v.leadId] });
      void qc.invalidateQueries({ queryKey: OPPORTUNITY_KEYS.all });
    },
  });
};

export const useUploadConsentEvidence = () =>
  useMutation({
    mutationFn: ({ leadId, file }: { leadId: string; file: File }) => crmHouseholdService.uploadConsentEvidence(leadId, file),
  });

export const useRealizePreview = (opportunityId: string | null | undefined, enabled: boolean) =>
  useQuery({
    queryKey: HOUSEHOLD_KEYS.realize(opportunityId),
    queryFn: () => crmHouseholdService.previewRealize(opportunityId as string),
    enabled: Boolean(opportunityId) && enabled,
    retry: noRetryOn4xx,
  });

/** Tạo / liên kết hồ sơ khách hàng. Lỗi do dialog hiển thị. */
export const useRealizeParties = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ opportunityId, payload }: { opportunityId: string; leadId: string; payload: CrmRealizePartiesRequest }) =>
      crmHouseholdService.realize(opportunityId, payload),
    onSuccess: (res, v) => {
      toast.success('Đã cập nhật hồ sơ khách hàng', {
        description: `Tạo mới ${res?.createdCount ?? 0} · dùng hồ sơ có sẵn ${res?.linkedExistingCount ?? 0}.`,
      });
      refreshLeadDependents(qc, v.leadId);
    },
  });
};
