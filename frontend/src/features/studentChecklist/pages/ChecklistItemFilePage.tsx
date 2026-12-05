import { useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { FileViewer } from '../../../components/common/FileViewer';
import { saveFetchedFile, studentFinanceService } from '../../studentFinance/service';

/**
 * Trang xem bản scan của một hạng mục checklist hồ sơ, mở ở tab mới từ checklist học viên.
 * Tệp được đọc qua API có kèm phiên đăng nhập (không đưa token lên URL); quyền do máy chủ kiểm.
 */
export function ChecklistItemFilePage() {
  const { itemId = '' } = useParams<{ itemId: string }>();
  const query = useQuery({
    queryKey: ['student-checklist-item-file', itemId],
    queryFn: () => studentFinanceService.getChecklistItemFile(itemId),
    enabled: itemId !== '',
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });

  const fileName = query.data?.fileName;
  useEffect(() => {
    document.title = fileName ? `${fileName} · Bản scan` : 'Xem bản scan';
  }, [fileName]);

  return (
    <FileViewer
      file={query.data}
      isLoading={query.isLoading}
      error={query.error}
      onRetry={() => void query.refetch()}
      onDownload={() => query.data && saveFetchedFile(query.data)}
    />
  );
}
