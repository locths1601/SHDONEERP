import React, { useRef, useState } from 'react';
import {
  Download,
  FileUp,
  Paperclip,
  Trash2,
  Upload,
  AlertCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button, EmptyState, Skeleton, ConfirmDialog } from '@/components/common';
import { formatUtcDate } from '../../../lib/utils';
import {
  useStudentDirectoryDocuments,
  useUnlinkStudentDocument,
  useUploadStudentDocuments,
} from '../hooks/useStudentDirectory';
import { studentDirectoryService } from '../services/studentDirectoryService';

/** Giới hạn client-side, mirror cấu hình `DocumentUpload:StudentProfile` phía server. */
const ALLOWED_EXTENSIONS = ['.doc', '.docx', '.pdf'];
const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;
const MAX_FILES_PER_REQUEST = 10;

const formatFileSize = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

const getFileBadge = (fileName: string) => {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.pdf')) {
    return {
      label: 'PDF',
      className: 'bg-rose-100 text-rose-700 dark:bg-rose-950/80 dark:text-rose-300 border-rose-200 dark:border-rose-800',
    };
  }
  if (lower.endsWith('.doc') || lower.endsWith('.docx')) {
    return {
      label: 'WORD',
      className: 'bg-blue-100 text-blue-700 dark:bg-blue-950/80 dark:text-blue-300 border-blue-200 dark:border-blue-800',
    };
  }
  return {
    label: 'FILE',
    className: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700',
  };
};

interface StudentDocumentsSectionProps {
  partyId: string | null;
  canManage: boolean;
}

/**
 * Tab "Tài liệu đính kèm": tải lên kéo-thả nhiều file, xem danh sách, tải về và gỡ liên kết.
 *
 * BR08: chỉ `.doc` / `.docx` / `.pdf`, mỗi file tối đa 10 MB, tối đa 10 file/lần.
 */
export const StudentDocumentsSection: React.FC<StudentDocumentsSectionProps> = ({
  partyId,
  canManage,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [unlinkTarget, setUnlinkTarget] = useState<{ id: string; name: string } | null>(null);

  const documentsQuery = useStudentDirectoryDocuments(partyId);
  const uploadMutation = useUploadStudentDocuments();
  const unlinkMutation = useUnlinkStudentDocument();

  const handleFilesSelected = (files: FileList | null) => {
    if (!files || files.length === 0) return;

    const accepted: File[] = [];
    for (const file of Array.from(files)) {
      const lower = file.name.toLowerCase();
      const hasAllowedExtension = ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));

      if (!hasAllowedExtension) {
        toast.error(`Tệp "${file.name}" không hợp lệ. Chỉ chấp nhận các định dạng ${ALLOWED_EXTENSIONS.join(', ')}.`);
        continue;
      }

      if (file.size > MAX_FILE_SIZE_BYTES) {
        toast.error(`Tệp "${file.name}" dung lượng vượt quá giới hạn 10 MB.`);
        continue;
      }

      accepted.push(file);
    }

    if (accepted.length === 0) return;

    setPendingFiles((current) => {
      const uniqueAccepted = accepted.filter(
        (file) => !current.some((c) => c.name === file.name && c.size === file.size)
      );
      if (uniqueAccepted.length < accepted.length) {
        toast.info('Một số tệp đã có trong danh sách chờ tải lên.');
      }
      const merged = [...current, ...uniqueAccepted];
      if (merged.length > MAX_FILES_PER_REQUEST) {
        toast.error(`Chỉ tải lên tối đa ${MAX_FILES_PER_REQUEST} tệp mỗi lần.`);
        return merged.slice(0, MAX_FILES_PER_REQUEST);
      }
      return merged;
    });
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (canManage && e.dataTransfer.files) {
      handleFilesSelected(e.dataTransfer.files);
    }
  };

  const handleUpload = async () => {
    if (!partyId || pendingFiles.length === 0) return;

    try {
      await uploadMutation.mutateAsync({ partyId, files: pendingFiles });
      setPendingFiles([]);
      if (inputRef.current) inputRef.current.value = '';
    } catch {
      // Lỗi đã được toast trong hook; giữ nguyên danh sách tệp để người dùng thử lại.
    }
  };

  const handleDownload = async (documentId: string, fileName: string) => {
    try {
      await studentDirectoryService.downloadDocument(documentId, fileName);
    } catch (err: any) {
      toast.error(err?.message || 'Không tải được tài liệu.');
    }
  };

  if (!partyId) {
    return (
      <EmptyState
        icon={<Paperclip className="w-8 h-8 text-slate-400" />}
        title="Chưa có hồ sơ học viên để đính kèm tài liệu"
        description="Hãy hoàn tất tạo và lưu hồ sơ học viên ở các tab trước. Sau khi hồ sơ được tạo, bạn có thể tải lên các tài liệu như CCCD, bằng cấp, chứng chỉ ngoại ngữ."
      />
    );
  }

  return (
    <div className="space-y-3">
      {/* Vùng tải lên kéo-thả */}
      {canManage && (
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`relative rounded-xl border-2 border-dashed px-4 py-3 text-center transition-all ${
            isDragging
              ? 'border-blue-500 bg-blue-50/60 dark:bg-blue-950/40 dark:border-blue-400'
              : 'border-slate-300 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-600 bg-white dark:bg-slate-850'
          }`}
        >
          <input
            ref={inputRef}
            id="student-document-upload"
            type="file"
            multiple
            accept={ALLOWED_EXTENSIONS.join(',')}
            className="hidden"
            onChange={(event) => handleFilesSelected(event.target.files)}
          />

          <div className="flex flex-col sm:flex-row items-center justify-center gap-x-3 gap-y-1">
            <div className="shrink-0 w-9 h-9 rounded-full bg-blue-100 dark:bg-blue-900/60 text-blue-600 dark:text-sky-400 flex items-center justify-center">
              <FileUp className="w-5 h-5" />
            </div>

            <div className="text-center sm:text-left">
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
              Kéo và thả tệp tài liệu vào đây, hoặc{' '}
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="text-blue-600 dark:text-sky-400 hover:underline font-bold cursor-pointer"
              >
                chọn từ máy tính
              </button>
            </p>

            <p className="text-xs text-slate-500 dark:text-slate-400">
              Hỗ trợ định dạng <span className="font-semibold text-slate-700 dark:text-slate-300">.PDF, .DOC, .DOCX</span>.
              Dung lượng tối đa <span className="font-semibold text-slate-700 dark:text-slate-300">10 MB</span> mỗi tệp (tối đa 10 tệp/lần).
            </p>
            </div>
          </div>

          {/* Danh sách tệp đang chờ tải lên */}
          {pendingFiles.length > 0 && (
            <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-700 text-left space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  Tệp chờ tải lên ({pendingFiles.length})
                </span>
                <button
                  type="button"
                  onClick={() => setPendingFiles([])}
                  className="text-xs text-rose-600 hover:underline cursor-pointer"
                >
                  Hủy tất cả
                </button>
              </div>

              <ul className="space-y-2">
                {pendingFiles.map((file, index) => {
                  const badge = getFileBadge(file.name);
                  return (
                    <li
                      key={`${file.name}-${index}`}
                      className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-xs shadow-2xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                        <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                          {file.name}
                        </span>
                        <span className="text-slate-400 shrink-0 font-mono">
                          {formatFileSize(file.size)}
                        </span>
                      </div>

                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        icon={<Trash2 className="w-3.5 h-3.5" />}
                        className="h-7 text-xs text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                        onClick={() =>
                          setPendingFiles((current) => current.filter((_, i) => i !== index))
                        }
                        title="Xóa khỏi hàng đợi"
                      >
                        Bỏ
                      </Button>
                    </li>
                  );
                })}
              </ul>

              <div className="pt-2 flex justify-end">
                <Button
                  type="button"
                  icon={<Upload className="w-3.5 h-3.5" />}
                  loading={uploadMutation.isPending}
                  onClick={handleUpload}
                >
                  Xác nhận tải lên ({pendingFiles.length} tệp)
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Danh sách tài liệu đã lưu */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
            Tài liệu đính kèm của hồ sơ ({documentsQuery.data?.length ?? 0})
          </h4>
        </div>

        {documentsQuery.isLoading && (
          <div className="space-y-2.5">
            <Skeleton className="h-14 w-full rounded-xl" />
            <Skeleton className="h-14 w-full rounded-xl" />
          </div>
        )}

        {documentsQuery.isError && (
          <EmptyState
            icon={<AlertCircle className="w-6 h-6 text-rose-500" />}
            title="Không tải được danh sách tài liệu"
            description={documentsQuery.error?.message || 'Có lỗi khi tải tài liệu từ hệ thống lưu trữ.'}
            action={{ label: 'Thử lại', onClick: () => documentsQuery.refetch() }}
          />
        )}

        {!documentsQuery.isLoading &&
          !documentsQuery.isError &&
          (documentsQuery.data?.length ?? 0) === 0 && (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-4 text-center bg-white dark:bg-slate-850">
              <Paperclip className="w-5 h-5 mx-auto text-slate-400 dark:text-slate-600" />
              <p className="mt-1 text-sm font-semibold text-slate-700 dark:text-slate-300">
                Chưa có tài liệu nào được đính kèm
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                Hãy tải lên các tài liệu liên quan đến học viên như hồ sơ, bảng điểm, bằng tốt nghiệp.
              </p>
            </div>
          )}

        {(documentsQuery.data?.length ?? 0) > 0 && (
          <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 overflow-hidden divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900 shadow-2xs">
            {documentsQuery.data?.map((doc) => {
              const badge = getFileBadge(doc.originalFileName);
              return (
                <div
                  key={doc.documentId}
                  className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold border shrink-0 ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">
                        {doc.title || doc.originalFileName}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {doc.originalFileName} ·{' '}
                        <span className="font-mono">{formatFileSize(doc.fileSizeBytes)}</span> · Tải
                        lên {formatUtcDate(doc.linkedAtUtc)}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      icon={<Download className="w-3.5 h-3.5" />}
                      className="h-8 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-sky-400"
                      onClick={() => handleDownload(doc.documentId, doc.originalFileName)}
                    >
                      Tải về
                    </Button>
                    {canManage && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        icon={<Trash2 className="w-3.5 h-3.5" />}
                        className="h-8 text-xs font-semibold text-slate-500 hover:text-rose-600 dark:hover:text-rose-400"
                        onClick={() =>
                          setUnlinkTarget({ id: doc.documentId, name: doc.originalFileName })
                        }
                      >
                        Gỡ liên kết
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <ConfirmDialog
        isOpen={Boolean(unlinkTarget)}
        onClose={() => setUnlinkTarget(null)}
        title="Xác nhận gỡ liên kết tài liệu"
        message={`Bạn có chắc chắn muốn gỡ liên kết tài liệu "${unlinkTarget?.name ?? ''}" khỏi hồ sơ học viên này?`}
        confirmLabel="Gỡ liên kết"
        variant="danger"
        isLoading={unlinkMutation.isPending}
        onConfirm={async () => {
          if (!unlinkTarget) return;
          try {
            await unlinkMutation.mutateAsync(unlinkTarget.id);
            setUnlinkTarget(null);
          } catch {
            // Lỗi đã toast trong hook.
          }
        }}
      />
    </div>
  );
};
