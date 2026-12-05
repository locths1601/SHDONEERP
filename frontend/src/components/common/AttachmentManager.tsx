import React, { useState, useRef, useCallback, useMemo, useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Paperclip, Upload, Download, Eye, Trash2, FileText, FileSpreadsheet, FileCheck, FileCode, Image as ImageIcon, Loader2, Presentation } from 'lucide-react';
import { Button } from '@/components/common/Button';
import { IconButton } from '@/components/common/IconButton';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { toast } from '@/lib/notify';
import { formatDistanceToNow } from 'date-fns';
import { vi } from 'date-fns/locale';
import { attachmentService } from '@/services/attachmentService';
import { useEntityAttachments, useDeleteAttachment } from '@/hooks/useAttachments';
import type { AttachmentDto } from '@/types/attachment';
import { cn } from '@/lib/utils';

export interface AttachmentManagerProps {
  entityType: string;
  entityId?: number | null;
  entityVersionId?: number | null;
  /** Initial or staged attachments passed from parent */
  attachments?: AttachmentDto[];
  /** Callback when attachment list changes (especially for create forms) */
  onAttachmentsChange?: (attachments: AttachmentDto[]) => void;
  canEdit?: boolean;
  canDelete?: boolean;
  /** Optional per-file rule on top of `canDelete` (e.g. only the uploader may remove a file). */
  canDeleteItem?: (attachment: AttachmentDto) => boolean;
  mode?: 'view' | 'edit';
  className?: string;
  title?: string;
  description?: string;
  maxFileSizeMb?: number;
  maxFiles?: number;
  /**
   * 'list' (default): full list with drop zone.
   * 'chips': compact Outlook-style attachment bar (file cards in a wrap row) meant to sit ABOVE the content.
   * In view mode with no files, 'chips' renders nothing.
   */
  layout?: 'list' | 'chips';
  /** Also accept short videos (MP4, WebM, MOV, M4V), each up to `maxVideoFileSizeMb`. Off by default. */
  allowVideo?: boolean;
  maxVideoFileSizeMb?: number;
}

const ALLOWED_EXTENSIONS = [
  '.jpg', '.jpeg', '.png', '.webp', '.gif',
  '.pdf', '.doc', '.docx', '.xls', '.xlsx',
  '.ppt', '.pptx', '.txt', '.zip', '.html', '.htm'
];

/** Videos browsers play inline; the API caps attachment videos at 200MB (AttachmentService.MaxVideoFileSize). */
const VIDEO_EXTENSIONS = ['.mp4', '.webm', '.mov', '.m4v'];

export function AttachmentManager({
  entityType,
  entityId,
  entityVersionId,
  attachments: externalAttachments,
  onAttachmentsChange,
  canEdit = true,
  canDelete = true,
  canDeleteItem,
  mode = 'edit',
  className = '',
  title = 'Tệp đính kèm',
  description,
  maxFileSizeMb = 25,
  allowVideo = false,
  maxVideoFileSizeMb = 200,
  maxFiles = 10,
  layout = 'list',
}: AttachmentManagerProps) {
  const queryClient = useQueryClient();
  const numericEntityId = entityId && Number(entityId) > 0 ? Number(entityId) : null;

  // If entityId is provided, query from backend
  const { data: serverAttachments = [], isLoading, refetch } = useEntityAttachments(
    entityType,
    numericEntityId
  );

  const deleteMut = useDeleteAttachment(entityType, numericEntityId || undefined);
  const allowedExtensions = allowVideo ? [...ALLOWED_EXTENSIONS, ...VIDEO_EXTENSIONS] : ALLOWED_EXTENSIONS;

  // Staged attachments for create form or fallback
  const [stagedAttachments, setStagedAttachments] = useState<AttachmentDto[]>([]);
  // Persistent tracking of deleted attachment IDs in the current session
  const [deletedIds, setDeletedIds] = useState<Set<number>>(new Set());
  const [isDragging, setIsDragging] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [deletingAttachment, setDeletingAttachment] = useState<AttachmentDto | null>(null);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Reset or initialize stagedAttachments & deletedIds when entity changes
  useEffect(() => {
    setDeletedIds(new Set());
    setStagedAttachments(externalAttachments || []);
  }, [entityId]);

  // Synchronize when externalAttachments updates (e.g. parent fetched details)
  useEffect(() => {
    if (externalAttachments && externalAttachments.length > 0) {
      setStagedAttachments((prev) => {
        const filtered = externalAttachments.filter((a) => !deletedIds.has(a.id));
        if (prev.length === 0) return filtered;
        const existingIds = new Set(prev.map((a) => a.id));
        const missing = filtered.filter((a) => !existingIds.has(a.id));
        return missing.length > 0 ? [...prev, ...missing] : prev;
      });
    }
  }, [externalAttachments, deletedIds]);

  // Synchronize when serverAttachments loads from backend
  useEffect(() => {
    if (serverAttachments && serverAttachments.length > 0) {
      setStagedAttachments((prev) => {
        const filtered = serverAttachments.filter((a) => !deletedIds.has(a.id));
        if (prev.length === 0) return filtered;
        const existingIds = new Set(prev.map((a) => a.id));
        const missing = filtered.filter((a) => !existingIds.has(a.id));
        return missing.length > 0 ? [...prev, ...missing] : prev;
      });
    }
  }, [serverAttachments, deletedIds]);

  // Active attachments to display:
  // Combines server/external with any newly uploaded attachments in this session,
  // strictly excluding any attachments deleted during this session.
  const displayAttachments = useMemo(() => {
    let list: AttachmentDto[] = [];

    if (numericEntityId) {
      const baseList = serverAttachments.length > 0
        ? serverAttachments
        : (externalAttachments && externalAttachments.length > 0 ? externalAttachments : stagedAttachments);

      if (stagedAttachments.length > 0) {
        const idSet = new Set(baseList.map((a) => a.id));
        const extra = stagedAttachments.filter((a) => !idSet.has(a.id));
        list = extra.length > 0 ? [...baseList, ...extra] : baseList;
      } else {
        list = baseList;
      }
    } else {
      list = stagedAttachments.length > 0
        ? stagedAttachments
        : (externalAttachments && externalAttachments.length > 0 ? externalAttachments : []);
    }

    if (deletedIds.size > 0) {
      list = list.filter((a) => !deletedIds.has(a.id));
    }
    return list;
  }, [numericEntityId, serverAttachments, externalAttachments, stagedAttachments, deletedIds]);

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const getFileIcon = (fileName: string) => {
    const ext = fileName.slice(fileName.lastIndexOf('.')).toLowerCase();
    if (['.jpg', '.jpeg', '.png', '.webp', '.gif', '.svg'].includes(ext)) {
      return <ImageIcon className="h-5 w-5 text-sky-500 shrink-0" />;
    }
    if (ext === '.pdf') {
      return <FileText className="h-5 w-5 text-rose-500 shrink-0" />;
    }
    if (['.xls', '.xlsx'].includes(ext)) {
      return <FileSpreadsheet className="h-5 w-5 text-emerald-500 shrink-0" />;
    }
    if (['.doc', '.docx'].includes(ext)) {
      return <FileCheck className="h-5 w-5 text-blue-500 shrink-0" />;
    }
    if (['.ppt', '.pptx'].includes(ext)) {
      return <Presentation className="h-5 w-5 text-amber-500 shrink-0" />;
    }
    if (['.html', '.htm'].includes(ext)) {
      return <FileCode className="h-5 w-5 text-indigo-500 shrink-0" />;
    }
    return <FileCode className="h-5 w-5 text-slate-500 shrink-0" />;
  };

  const validateAndUploadFiles = async (files: File[]) => {
    if (!files || files.length === 0) return;

    if (files.length > maxFiles) {
      toast.error(`Chỉ được tải lên tối đa ${maxFiles} tệp tin một lần.`);
      return;
    }

    const invalidFiles: string[] = [];
    const oversizedFiles: string[] = [];
    const validFiles: File[] = [];

    files.forEach((file) => {
      const ext = '.' + file.name.split('.').pop()?.toLowerCase();
      const isVideo = VIDEO_EXTENSIONS.includes(ext);
      if (!allowedExtensions.includes(ext)) {
        invalidFiles.push(file.name);
      } else if (file.size > (isVideo ? maxVideoFileSizeMb : maxFileSizeMb) * 1024 * 1024) {
        oversizedFiles.push(file.name);
      } else {
        validFiles.push(file);
      }
    });

    if (invalidFiles.length > 0) {
      toast.error(
        `Định dạng không được hỗ trợ: ${invalidFiles.join(', ')}. Cho phép: ${allowedExtensions.join(', ')}`
      );
    }
    if (oversizedFiles.length > 0) {
      toast.error(
        `Tệp vượt quá giới hạn (${maxFileSizeMb}MB/tệp${allowVideo ? `, video ${maxVideoFileSizeMb}MB` : ''}): ${oversizedFiles.join(', ')}`
      );
    }

    if (validFiles.length === 0) return;

    try {
      setUploadProgress(10);
      const uploaded = await attachmentService.uploadMultiple(
        validFiles,
        entityType,
        numericEntityId || undefined,
        undefined,
        (percent) => setUploadProgress(percent),
        entityVersionId ? Number(entityVersionId) : undefined
      );

      toast.success(`Đã tải lên thành công ${uploaded.length} tệp đính kèm.`);

      // 1. Immediately update local staged list for instant UI feedback
      const nextList = [
        ...displayAttachments,
        ...uploaded.filter((u) => !displayAttachments.some((d) => d.id === u.id)),
      ];
      setStagedAttachments(nextList);

      // 2. If entity already exists, sync React Query cache & trigger refetch
      if (numericEntityId) {
        queryClient.setQueryData<AttachmentDto[]>(
          ['attachments', entityType, numericEntityId],
          (old = []) => {
            const existingIds = new Set(old.map((a) => a.id));
            const toAdd = uploaded.filter((a) => !existingIds.has(a.id));
            return [...old, ...toAdd];
          }
        );
        queryClient.invalidateQueries({
          queryKey: ['attachments', entityType, numericEntityId],
        });
        refetch();
      }

      // 3. Notify parent so form has updated list of attachment IDs
      if (onAttachmentsChange) {
        onAttachmentsChange(nextList);
      }
    } catch (err: unknown) {
      console.error(err);
      const e = err as { response?: { data?: { message?: string } } };
      toast.error(e?.response?.data?.message || 'Lỗi khi tải tệp lên máy chủ.');
    } finally {
      setUploadProgress(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      setIsDragging(false);
      if (!canEdit) return;
      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        validateAndUploadFiles(Array.from(e.dataTransfer.files));
      }
    },
    [canEdit]
  );

  const handleDragOver = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (canEdit) setIsDragging(true);
  }, [canEdit]);

  const handleDragLeave = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
  }, []);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      validateAndUploadFiles(Array.from(e.target.files));
    }
  };

  const handleViewFile = (att: AttachmentDto) => {
    attachmentService.openViewerInNewTab(att.id);
  };

  const handleDownloadFile = async (att: AttachmentDto) => {
    try {
      setDownloadingId(att.id);
      await attachmentService.download(att.id, att.originalFileName || att.fileName);
      toast.success('Đã tải xuống tệp đính kèm.');
    } catch (err) {
      console.error(err);
      toast.error('Lỗi khi tải tệp. Vui lòng thử lại.');
    } finally {
      setDownloadingId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deletingAttachment) return;
    const target = deletingAttachment;
    try {
      // 1. Immediately track as deleted in local session
      setDeletedIds((prev) => {
        const next = new Set(prev);
        next.add(target.id);
        return next;
      });

      // 2. Immediately update staged list and filter display
      const nextList = displayAttachments.filter((a) => a.id !== target.id);
      setStagedAttachments((prev) => prev.filter((a) => a.id !== target.id));

      // 3. Immediately notify parent component so form state updates without delay
      if (onAttachmentsChange) {
        onAttachmentsChange(nextList);
      }

      // 4. Optimistically update React Query cache immediately
      if (numericEntityId) {
        queryClient.setQueryData<AttachmentDto[]>(
          ['attachments', entityType, numericEntityId],
          (old = []) => old.filter((a) => a.id !== target.id)
        );
      }

      // 5. Call server delete mutation
      await deleteMut.mutateAsync(target.id);

      if (numericEntityId) {
        queryClient.invalidateQueries({
          queryKey: ['attachments', entityType, numericEntityId],
        });
        refetch();
      }

      setDeletingAttachment(null);
    } catch {
      // toast is already handled in mutation
    }
  };

  // ── Outlook-style compact attachment bar ─────────────────────────────
  if (layout === 'chips') {
    const isEditable = canEdit && mode === 'edit';
    if (!isEditable && displayAttachments.length === 0 && !isLoading) return null;
    const totalSize = displayAttachments.reduce((sum, a) => sum + (a.fileSize || 0), 0);

    const handleDownloadAll = async () => {
      for (const att of displayAttachments) {
        // sequential so the browser does not block multiple simultaneous downloads
        // eslint-disable-next-line no-await-in-loop
        await handleDownloadFile(att);
      }
    };

    return (
      <div
        className={cn(
          'rounded-xl border bg-card transition-colors',
          isDragging ? 'border-primary border-dashed bg-primary/5' : 'border-border/70',
          className
        )}
        onDrop={isEditable ? handleDrop : undefined}
        onDragOver={isEditable ? handleDragOver : undefined}
        onDragLeave={isEditable ? handleDragLeave : undefined}
      >
        {isEditable && (
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileSelect}
            multiple
            className="hidden"
            accept={allowedExtensions.join(',')}
          />
        )}

        {/* Header: count + total size + bulk actions */}
        <div className="flex items-center justify-between gap-2 px-3 pt-2.5 pb-1.5">
          <div className="flex items-center gap-1.5 text-xs min-w-0">
            <Paperclip className="h-3.5 w-3.5 text-primary shrink-0" />
            <span className="font-semibold text-foreground whitespace-nowrap">
              {displayAttachments.length > 0 ? `${displayAttachments.length} tệp đính kèm` : title}
            </span>
            {displayAttachments.length > 0 && (
              <span className="text-muted-foreground font-mono text-[11px] whitespace-nowrap">
                · {formatFileSize(totalSize)}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {displayAttachments.length > 1 && (
              <button
                type="button"
                onClick={handleDownloadAll}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline cursor-pointer"
              >
                <Download className="h-3 w-3" /> Tải tất cả
              </button>
            )}
          </div>
        </div>

        {/* File cards */}
        <div className="flex flex-wrap gap-2 px-3 pb-3">
          {isLoading && displayAttachments.length === 0 && (
            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground py-2">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" /> Đang tải tệp...
            </span>
          )}

          {displayAttachments.map((att) => {
            const name = att.originalFileName || att.fileName;
            const ext = name.slice(name.lastIndexOf('.') + 1).toUpperCase();
            return (
              <div
                key={att.id}
                className="group relative flex items-center gap-2 w-full sm:w-auto sm:min-w-[200px] sm:max-w-[320px] rounded-lg border border-border/70 bg-background hover:border-primary/50 hover:shadow-xs transition-all pl-2 pr-1 py-1.5"
              >
                <button
                  type="button"
                  onClick={() => handleViewFile(att)}
                  className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                  title={`Xem ${name}`}
                >
                  <span className="w-8 h-8 rounded-md bg-muted/70 flex items-center justify-center shrink-0">
                    {getFileIcon(name)}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-semibold text-foreground truncate group-hover:text-primary transition-colors">
                      {name}
                    </span>
                    <span className="block text-[10.5px] text-muted-foreground font-mono">
                      {ext} · {formatFileSize(att.fileSize)}
                    </span>
                  </span>
                </button>
                <div className="flex items-center shrink-0 opacity-70 group-hover:opacity-100 transition-opacity">
                  <button
                    type="button"
                    onClick={() => handleDownloadFile(att)}
                    disabled={downloadingId === att.id}
                    className="h-[23px] w-[23px] rounded-md flex items-center justify-center text-muted-foreground hover:text-primary hover:bg-primary/10 cursor-pointer"
                    title="Tải xuống"
                    aria-label={`Tải xuống ${name}`}
                  >
                    {downloadingId === att.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Download className="h-3.5 w-3.5" />
                    )}
                  </button>
                  {isEditable && canDelete && (!canDeleteItem || canDeleteItem(att)) && (
                    <button
                      type="button"
                      onClick={() => setDeletingAttachment(att)}
                      className="h-[23px] w-[23px] rounded-md flex items-center justify-center text-muted-foreground hover:text-rose-600 hover:bg-rose-500/10 cursor-pointer"
                      title="Xóa tệp"
                      aria-label={`Xóa ${name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          {isEditable && (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploadProgress !== null}
              className="flex items-center gap-2 w-full sm:w-[236px] rounded-lg border border-dashed border-border hover:border-primary hover:bg-primary/5 text-left px-2 py-1.5 transition-colors cursor-pointer"
              title={`Word, PowerPoint, PDF, Excel, ảnh${allowVideo ? `, video (tối đa ${maxVideoFileSizeMb}MB)` : ''} — tối đa ${maxFileSizeMb}MB/tệp`}
            >
              <span className="w-8 h-8 rounded-md bg-primary/10 text-primary flex items-center justify-center shrink-0">
                {uploadProgress !== null ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-semibold text-foreground">
                  {uploadProgress !== null ? `Đang tải lên ${uploadProgress}%` : 'Đính kèm tệp'}
                </span>
                <span className="block text-[10.5px] text-muted-foreground truncate">
                  Bấm chọn hoặc kéo thả vào đây
                </span>
              </span>
            </button>
          )}
        </div>

        <ConfirmDialog
          isOpen={!!deletingAttachment}
          onClose={() => setDeletingAttachment(null)}
          onConfirm={confirmDelete}
          title="Xóa tệp đính kèm"
          description={`Bạn có chắc chắn muốn xóa tệp "${deletingAttachment?.originalFileName || deletingAttachment?.fileName}" không? Hành động này không thể hoàn tác.`}
          confirmText="Xác nhận xóa"
          variant="danger"
        />
      </div>
    );
  }

  return (
    <div className={cn('space-y-3', className)}>
      {/* Header bar */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Paperclip className="h-4 w-4 text-primary shrink-0" />
          <h4 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            {title}
          </h4>
          <span className="text-xs font-medium text-muted-foreground">
            ({displayAttachments.length})
          </span>
        </div>

        {canEdit && mode === 'edit' && (
          <div>
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileSelect}
              multiple
              className="hidden"
              accept={allowedExtensions.join(',')}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              className="h-[26px] gap-1.5 text-xs font-medium border-dashed border-slate-300 dark:border-slate-700 hover:border-primary dark:hover:border-primary"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Đính kèm file</span>
            </Button>
          </div>
        )}
      </div>

      {description && (
        <p className="text-xs text-muted-foreground">{description}</p>
      )}

      {/* Drag & Drop Upload Zone (only in edit mode when user can edit) */}
      {canEdit && mode === 'edit' && (
        <div
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onClick={() => fileInputRef.current?.click()}
          className={cn(
            'border-2 border-dashed rounded-xl p-4 text-center cursor-pointer transition-all duration-200 select-none',
            isDragging
              ? 'border-primary bg-primary/5 scale-[0.99]'
              : 'border-slate-200 dark:border-slate-800 hover:border-primary/50 dark:hover:border-primary/50 bg-slate-50/50 dark:bg-slate-900/40'
          )}
        >
          <div className="flex flex-col items-center justify-center gap-1.5">
            <div className="p-2 rounded-full bg-primary/10 text-primary">
              <Upload className="h-4 w-4" />
            </div>
            <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
              Kéo thả tệp tin vào đây, hoặc{' '}
              <span className="text-primary hover:underline">chọn từ thiết bị</span>
            </p>
            <p className="text-[11px] text-muted-foreground">
              Hỗ trợ Word (.doc, .docx), PowerPoint (.ppt, .pptx), PDF, Excel, Ảnh{allowVideo ? `, Video MP4/WebM/MOV (tối đa ${maxVideoFileSizeMb}MB)` : ''} (Tối đa {maxFileSizeMb}MB/tệp)
            </p>
          </div>
        </div>
      )}

      {/* Upload progress indicator */}
      {uploadProgress !== null && (
        <div className="p-3 bg-muted/40 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1.5">
          <div className="flex justify-between items-center text-xs">
            <span className="flex items-center gap-2 font-medium">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
              Đang tải tệp lên...
            </span>
            <span className="text-muted-foreground font-mono">{uploadProgress}%</span>
          </div>
          <Progress value={uploadProgress} className="h-1.5" />
        </div>
      )}

      {/* Attachments List */}
      {isLoading && displayAttachments.length === 0 ? (
        <div className="flex items-center justify-center p-6 text-xs text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin mr-2 text-primary" />
          Đang tải danh sách tệp đính kèm...
        </div>
      ) : displayAttachments.length === 0 ? (
        <div className="p-4 rounded-lg border border-dashed border-slate-200 dark:border-slate-800 text-center bg-slate-50/30 dark:bg-slate-900/20">
          <p className="text-xs text-muted-foreground">Chưa có tệp đính kèm nào.</p>
        </div>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-slate-800/80 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-card">
          {displayAttachments.map((att) => {
            const ext = (att.originalFileName || att.fileName).slice(
              (att.originalFileName || att.fileName).lastIndexOf('.')
            ).toUpperCase().replace('.', '');

            return (
              <div
                key={att.id}
                className="flex items-center justify-between p-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors duration-150 group"
              >
                {/* Left: Icon & Info */}
                <div className="flex items-center gap-3 min-w-0 pr-3">
                  <div className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 shrink-0">
                    {getFileIcon(att.originalFileName || att.fileName)}
                  </div>
                  <div className="min-w-0">
                    <p
                      className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate cursor-pointer hover:text-primary transition-colors"
                      title={att.originalFileName || att.fileName}
                      onClick={() => handleViewFile(att)}
                    >
                      {att.originalFileName || att.fileName}
                    </p>
                    <div className="flex items-center gap-2 mt-0.5 text-[11px] text-muted-foreground">
                      <span className="font-mono">{formatFileSize(att.fileSize)}</span>
                      <span>•</span>
                      <Badge variant="outline" className="text-[9px] py-0 px-1 font-mono uppercase">
                        {ext || 'FILE'}
                      </Badge>
                      {att.createdAt && (
                        <>
                          <span>•</span>
                          <span title={att.createdAt}>
                            {formatDistanceToNow(new Date(att.createdAt), {
                              addSuffix: true,
                              locale: vi,
                            })}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Right: Actions */}
                <div className="flex items-center gap-1 shrink-0">
                  {/* View in new tab button */}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-[26px] px-2.5 text-xs gap-1.5 text-slate-600 dark:text-slate-300 hover:text-primary hover:bg-primary/10"
                    onClick={() => handleViewFile(att)}
                    title="Mở trong tab mới"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Xem</span>
                  </Button>

                  {/* Download button */}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-[26px] px-2.5 text-xs gap-1.5 text-slate-600 dark:text-slate-300 hover:text-primary hover:bg-primary/10"
                    onClick={() => handleDownloadFile(att)}
                    disabled={downloadingId === att.id}
                    title="Tải xuống tệp tin"
                  >
                    {downloadingId === att.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Download className="h-3.5 w-3.5" />
                    )}
                    <span className="hidden sm:inline">Tải xuống</span>
                  </Button>

                  {/* Delete button (if canEdit/canDelete) */}
                  {canDelete && (!canDeleteItem || canDeleteItem(att)) && (
                    <IconButton
                      type="button"
                      variant="ghost"
                      size="sm"
                      label="Xóa tệp"
                      icon={<Trash2 className="h-3.5 w-3.5 text-rose-500" />}
                      onClick={() => setDeletingAttachment(att)}
                      aria-label="Xóa tệp đính kèm"
                      className="h-8 w-8 hover:bg-rose-500/10"
                      title="Xóa tệp đính kèm"
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Confirm delete dialog */}
      <ConfirmDialog
        isOpen={!!deletingAttachment}
        onClose={() => setDeletingAttachment(null)}
        onConfirm={confirmDelete}
        title="Xóa tệp đính kèm"
        description={`Bạn có chắc chắn muốn xóa tệp "${deletingAttachment?.originalFileName || deletingAttachment?.fileName}" không? Hành động này không thể hoàn tác.`}
        confirmText="Xác nhận xóa"
        variant="danger"
      />
    </div>
  );
}
