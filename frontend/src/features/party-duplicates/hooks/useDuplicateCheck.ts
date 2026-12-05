import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { partyDuplicateService } from '../service';
import type { DuplicateCheckInput, DuplicateContext } from '../types';

const DEBOUNCE_MS = 500;

/** Chỉ gọi khi có ít nhất một thông tin đủ nghĩa để so (tránh gọi khi mới gõ 1–2 ký tự). */
const isMeaningful = (input: DuplicateCheckInput) =>
  (input.idNumber?.replace(/\D/g, '').length ?? 0) >= 6 ||
  (input.phone?.replace(/\D/g, '').length ?? 0) >= 9 ||
  (input.email?.includes('@') ?? false) ||
  (input.fullName?.trim().split(/\s+/).length ?? 0) >= 2;

const clean = (input: DuplicateCheckInput): DuplicateCheckInput => ({
  idNumber: input.idNumber?.trim() || undefined,
  fullName: input.fullName?.trim() || undefined,
  dateOfBirth: input.dateOfBirth || undefined,
  phone: input.phone?.trim() || undefined,
  email: input.email?.trim() || undefined,
});

/**
 * Kiểm tra trùng ngay khi gõ (HRM-EMP-001 mục 3.2): tự chạy sau 0,5 giây ngừng gõ, người dùng không phải bấm nút.
 */
export const useDuplicateCheck = (
  input: DuplicateCheckInput,
  options: { context: DuplicateContext; legalEntityId?: string; excludePartyId?: string; enabled?: boolean }
) => {
  const serialized = JSON.stringify(clean(input));
  const [debounced, setDebounced] = useState(serialized);

  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(serialized), DEBOUNCE_MS);
    return () => window.clearTimeout(t);
  }, [serialized]);

  const parsed = JSON.parse(debounced) as DuplicateCheckInput;
  const enabled = (options.enabled ?? true) && isMeaningful(parsed);

  const query = useQuery({
    queryKey: ['party-duplicate-check', options.context, options.legalEntityId, options.excludePartyId, debounced],
    queryFn: () =>
      partyDuplicateService.check({
        ...parsed,
        context: options.context,
        legalEntityId: options.legalEntityId || undefined,
        excludePartyId: options.excludePartyId || undefined,
      }),
    enabled,
    placeholderData: keepPreviousData,
    staleTime: 30 * 1000,
  });

  return {
    ...query,
    data: enabled ? query.data : undefined,
    /** Đang chờ người dùng ngừng gõ hoặc đang gọi API. */
    isChecking: enabled && (serialized !== debounced || query.isFetching),
  };
};
