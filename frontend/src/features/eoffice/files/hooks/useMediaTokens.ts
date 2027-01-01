import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { eofficeFileService } from '../eofficeFileService';
import type { EOfficeMediaToken } from '../types';

export const EOFFICE_MEDIA_KEYS = {
  tokens: (basePath: string, ids: string[]) => ['eoffice', 'media-tokens', basePath, ...ids] as const,
};

/**
 * Mã xem cho các tệp (thẻ ảnh / video / khung PDF). Mã sống 4 giờ ở máy chủ; ở đây làm mới sau 1 giờ.
 * Có tệp đang chờ chuyển đổi bản xem thì hỏi lại mỗi 5 giây để tự hiện khi xong.
 */
export function useMediaTokens(basePath: string, attachmentIds: string[], enabled = true) {
  const ids = useMemo(() => [...attachmentIds].sort(), [attachmentIds]);
  const query = useQuery({
    queryKey: EOFFICE_MEDIA_KEYS.tokens(basePath, ids),
    queryFn: () => eofficeFileService(basePath).mediaTokens(ids),
    enabled: enabled && ids.length > 0,
    staleTime: 60 * 60 * 1000,
    refetchInterval: (q) => {
      const data = q.state.data as EOfficeMediaToken[] | undefined;
      return data?.some((t) => t.previewStatus === 'Pending' || t.previewStatus === 'Processing') ? 5000 : false;
    },
  });
  const byId = useMemo(() => new Map((query.data ?? []).map((t) => [t.attachmentId, t])), [query.data]);
  return { ...query, byId };
}
