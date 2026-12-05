import React, { useMemo, useState } from 'react';
import { ClipboardList, Copy, GitBranchPlus, Eye, Pencil, Plus, Send, Archive, Trash2, CircleDot } from 'lucide-react';
import { QuickFilterPopover } from '@/components/common/datagrid/QuickFilterPopover';
import type { DataGridGroupOption } from '@/components/common/datagrid/index';
import { FilterChip, InlineFilterChips } from '@/components/common/InlineFilterChips';
import { PageContainer } from '@/components/common/PageContainer';
import { DataGrid, Column } from '@/components/common/DataGrid';
import { ConfirmDialog } from '@/components/common/Modal';
import { Button } from '@/components/common/Button';
import { IconButton } from '@/components/common/IconButton';
import { SearchInput } from '@/components/common/Input';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Can } from '@/components/common/Can';
import { formatDateOnly } from '@/lib/utils';
import { useHasPermission } from '@/hooks/usePermission';
import {
  useChecklistTemplates,
  useDeleteChecklistTemplate,
  useNewChecklistVersion,
  usePublishChecklistTemplate,
  useRetireChecklistTemplate,
} from '../hooks';
import { ChecklistTemplateEditorDrawer } from '../components/ChecklistTemplateEditorDrawer';
import { CopyChecklistTemplateModal } from '../components/CopyChecklistTemplateModal';
import {
  CHECKLIST_PERMISSIONS,
  ChecklistTemplateListItem,
  ChecklistTemplateStatus,
  MARKET_OPTIONS,
  TEMPLATE_STATUS_LABELS,
} from '../types';

type PendingAction = { type: 'publish' | 'retire' | 'delete'; template: ChecklistTemplateListItem } | null;

const STATUS_STYLE: Record<ChecklistTemplateStatus, string> = {
  Draft: 'Draft',
  Published: 'Active',
  Retired: 'Deprecated',
};

const marketLabel = (code: string) => MARKET_OPTIONS.find((m) => m.value === code)?.label ?? code;

export const ChecklistTemplateListPage: React.FC = () => {
  const [searchTerm, setSearchTerm] = useState('');
  const [status, setStatus] = useState('');
  const [editorId, setEditorId] = useState<string | null>(null);
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [pending, setPending] = useState<PendingAction>(null);
  const [copySource, setCopySource] = useState<ChecklistTemplateListItem | null>(null);

  const { data = [], isLoading, isError, error, refetch } = useChecklistTemplates({
    searchTerm: searchTerm.trim() || undefined,
    status: status || undefined,
  });
  const canManage = useHasPermission(CHECKLIST_PERMISSIONS.templateManage);
  const canApprove = useHasPermission(CHECKLIST_PERMISSIONS.templateApprove);

  const newVersion = useNewChecklistVersion();
  const publish = usePublishChecklistTemplate();
  const retire = useRetireChecklistTemplate();
  const remove = useDeleteChecklistTemplate();

  const openEditor = (id: string | null) => {
    setEditorId(id);
    setIsEditorOpen(true);
  };

  const handleConfirm = async () => {
    if (!pending) return;
    const { id, rowVersion } = pending.template;
    try {
      if (pending.type === 'publish') await publish.mutateAsync({ id, rowVersion });
      if (pending.type === 'retire') await retire.mutateAsync({ id, rowVersion });
      if (pending.type === 'delete') await remove.mutateAsync({ id, rowVersion });
      setPending(null);
    } catch {
      // toast đã hiển thị trong hook
    }
  };

  const handleNewVersion = async (t: ChecklistTemplateListItem) => {
    try {
      const id = await newVersion.mutateAsync(t.id);
      openEditor(id);
    } catch {
      // toast đã hiển thị
    }
  };

  const columns: Column<ChecklistTemplateListItem>[] = useMemo(
    () => [
      {
        key: 'code',
        header: 'Mã / Phiên bản',
        width: '150px',
        stickyLeft: true,
        stickyLeftOffsetPx: 0,
        accessorFn: (t) => `${t.code} v${t.versionNo}`,
        filterType: 'text',
        render: (t) => (
          <button type="button" onClick={() => openEditor(t.id)} className="text-left cursor-pointer">
            <div className="font-mono font-semibold text-xs text-sky-600 dark:text-sky-400 hover:underline">{t.code}</div>
            <div className="text-[11px] text-slate-500 tabular-nums">Phiên bản {t.versionNo}</div>
          </button>
        ),
      },
      {
        key: 'name',
        header: 'Bộ checklist',
        minWidth: '240px',
        accessorFn: (t) => `${t.name} · ${marketLabel(t.marketCode)}`,
        filterType: 'text',
        render: (t) => (
          <div className="min-w-0">
            <div className="font-medium text-slate-900 dark:text-slate-100 text-xs truncate">{t.name}</div>
            <div className="text-[11px] text-slate-500 truncate">
              {marketLabel(t.marketCode)} · {t.legalEntityName ?? 'Tất cả pháp nhân'}
              {t.sourceDocument ? ` · ${t.sourceDocument}` : ''}
            </div>
          </div>
        ),
      },
      {
        key: 'effective',
        header: 'Thời gian áp dụng',
        width: '190px',
        accessorFn: (t) => `${formatDateOnly(t.effectiveFrom)} → ${t.effectiveTo ? formatDateOnly(t.effectiveTo) : 'Không thời hạn'}`,
        filterType: 'text',
        render: (t) => (
          <span className="text-xs text-slate-700 dark:text-slate-300 tabular-nums">
            {formatDateOnly(t.effectiveFrom)} → {t.effectiveTo ? formatDateOnly(t.effectiveTo) : <em className="text-slate-400">không thời hạn</em>}
          </span>
        ),
      },
      {
        key: 'structure',
        header: 'Cấu trúc',
        width: '170px',
        accessorFn: (t) => `${t.stageCount} giai đoạn · ${t.itemCount} hạng mục (${t.requiredItemCount} bắt buộc)`,
        filterType: 'text',
        render: (t) => (
          <span className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
            {t.stageCount} giai đoạn · {t.itemCount} hạng mục
            <span className="block text-[11px] text-slate-400">{t.requiredItemCount} bắt buộc</span>
          </span>
        ),
      },
      {
        key: 'applied',
        header: 'Học viên đang áp',
        width: '130px',
        align: 'right',
        accessorKey: 'appliedStudentCount',
        filterType: 'number',
        render: (t) => <span className="text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-200">{t.appliedStudentCount}</span>,
      },
      {
        key: 'status',
        header: 'Trạng thái',
        width: '135px',
        accessorFn: (t) => TEMPLATE_STATUS_LABELS[t.status],
        filterType: 'enum',
        filterOptions: (Object.keys(TEMPLATE_STATUS_LABELS) as ChecklistTemplateStatus[]).map((st) => ({
          value: TEMPLATE_STATUS_LABELS[st],
          label: TEMPLATE_STATUS_LABELS[st],
        })),
        render: (t) => <StatusBadge status={STATUS_STYLE[t.status]} label={TEMPLATE_STATUS_LABELS[t.status]} size="sm" />,
      },
      {
        key: 'actions',
        header: 'Thao tác',
        width: '185px',
        stickyRight: true,
        render: (t) => (
          <div className="flex items-center justify-end gap-1">
            <IconButton size="xs" onClick={() => openEditor(t.id)}
              icon={t.status === 'Draft' && canManage ? Pencil : Eye}
              label={t.status === 'Draft' && canManage ? 'Soạn bản nháp' : 'Xem chi tiết'} />
            {t.status === 'Draft' && canApprove && (
              <IconButton size="xs" className="text-emerald-600" label="Ban hành" icon={Send}
                onClick={() => setPending({ type: 'publish', template: t })} />
            )}
            {t.status !== 'Draft' && canManage && (
              <IconButton size="xs" className="text-sky-600" label="Tạo phiên bản mới (cùng mã)" icon={GitBranchPlus}
                onClick={() => handleNewVersion(t)} />
            )}
            {canManage && (
              <IconButton size="xs" className="text-indigo-600" label="Sao chép sang bộ checklist mới (mã mới)" icon={Copy}
                onClick={() => setCopySource(t)} />
            )}
            {t.status === 'Published' && canApprove && (
              <IconButton size="xs" className="text-amber-600" label="Ngừng áp dụng" icon={Archive}
                onClick={() => setPending({ type: 'retire', template: t })} />
            )}
            {t.status === 'Draft' && canManage && (
              <IconButton size="xs" className="text-rose-600" label="Xoá bản nháp" icon={Trash2}
                onClick={() => setPending({ type: 'delete', template: t })} />
            )}
          </div>
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [canManage, canApprove]
  );

  const groupOptions: DataGridGroupOption[] = useMemo(
    () => [
      {
        key: 'market',
        label: 'Thị trường',
        getGroupKey: (t: ChecklistTemplateListItem) => marketLabel(t.marketCode),
      },
      {
        key: 'status',
        label: 'Trạng thái',
        getGroupKey: (t: ChecklistTemplateListItem) => TEMPLATE_STATUS_LABELS[t.status],
      },
      {
        key: 'legalEntity',
        label: 'Pháp nhân',
        getGroupKey: (t: ChecklistTemplateListItem) => t.legalEntityName ?? 'Tất cả pháp nhân',
      },
    ],
    []
  );

  const confirmCopy = (() => {
    const t = pending?.template;
    if (!pending || !t) return { title: '', message: '', label: '', variant: 'primary' as const };
    if (pending.type === 'publish')
      return {
        title: 'Ban hành bộ checklist',
        message: `Ban hành "${t.name}" (phiên bản ${t.versionNo}) áp dụng từ ${formatDateOnly(t.effectiveFrom)}${t.effectiveTo ? ` đến ${formatDateOnly(t.effectiveTo)}` : ''}? Sau khi ban hành, bộ checklist không thể chỉnh sửa. Phiên bản trước cùng mã (nếu có) sẽ tự kết thúc hiệu lực trước ngày bắt đầu của phiên bản này.`,
        label: 'Ban hành',
        variant: 'primary' as const,
      };
    if (pending.type === 'retire')
      return {
        title: 'Ngừng áp dụng bộ checklist',
        message: `Ngừng áp dụng "${t.name}" (phiên bản ${t.versionNo}) từ hôm nay? ${t.appliedStudentCount} học viên đã áp vẫn giữ nguyên checklist hiện tại; không thể áp bộ này cho học viên mới.`,
        label: 'Ngừng áp dụng',
        variant: 'warning' as const,
      };
    return {
      title: 'Xoá bản nháp',
      message: `Xoá vĩnh viễn bản nháp "${t.name}" (phiên bản ${t.versionNo})? Toàn bộ giai đoạn và hạng mục của bản nháp sẽ bị xoá và không thể khôi phục.`,
      label: 'Xoá bản nháp',
      variant: 'danger' as const,
    };
  })();

  return (
    <PageContainer
      compact
      title="Mẫu checklist hồ sơ học viên"
      subtitle="Quy định SHD cần học viên cung cấp hồ sơ nào, bắt buộc hay bổ sung sau, trong giai đoạn nào và áp dụng trong thời gian nào."
      breadcrumbs={[{ label: 'Trang chủ', href: '/' }, { label: 'Tuyển sinh & Học viên', href: '/students' }, { label: 'Mẫu checklist hồ sơ học viên' }]}
      actions={
        <Can permission={CHECKLIST_PERMISSIONS.templateManage}>
          <Button variant="primary" size="sm" icon={<Plus className="w-3.5 h-3.5" />} onClick={() => openEditor(null)}>
            Tạo bộ checklist
          </Button>
        </Can>
      }
    >
      <DataGrid
        data={data}
        columns={columns}
        rowKey={(t) => t.id}
        gridStorageKey="student_checklist_templates"
        groupOptions={groupOptions}
        hideToolbarSearch={true}
        isLoading={isLoading}
        isError={isError}
        error={error}
        onRetry={() => refetch()}
        errorTitle="Không tải được danh sách bộ checklist"
        emptyIcon={<ClipboardList className="w-6 h-6" />}
        emptyTitle="Chưa có bộ checklist nào"
        emptyDescription="Tạo bộ checklist đầu tiên để quy định hồ sơ học viên cần cung cấp theo từng giai đoạn."
        toolbarExtraLeft={
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            <SearchInput
              size="sm"
              className="w-40 sm:w-56 lg:w-64 shrink-0"
              value={searchTerm}
              onChange={setSearchTerm}
              placeholder="Tìm mã hoặc tên bộ checklist..."
              aria-label="Tìm bộ checklist"
            />
            <QuickFilterPopover
              query={{ status }}
              storageKey="shd_filters_checklist_templates"
              matchCount={data?.length}
              className="h-8 rounded-md shrink-0"
              onChange={(patch) => setStatus(patch.status ?? '')}
              fields={[
                {
                  id: 'status',
                  label: 'Trạng thái',
                  icon: CircleDot,
                  options: (Object.keys(TEMPLATE_STATUS_LABELS) as ChecklistTemplateStatus[]).map((st) => ({
                    value: st,
                    label: TEMPLATE_STATUS_LABELS[st],
                  })),
                },
              ]}
            />
            {(searchTerm.trim() || status) && (
              <InlineFilterChips
                onClearAll={() => {
                  setSearchTerm('');
                  setStatus('');
                }}
                label=""
                className="min-w-[80px] max-w-[35%]"
              >
                {searchTerm.trim() && (
                  <FilterChip label={`"${searchTerm.trim()}"`} onRemove={() => setSearchTerm('')} />
                )}
                {status && (
                  <FilterChip
                    label={`Trạng thái: ${TEMPLATE_STATUS_LABELS[status as ChecklistTemplateStatus] ?? status}`}
                    onRemove={() => setStatus('')}
                  />
                )}
              </InlineFilterChips>
            )}
          </div>
        }
      />

      <CopyChecklistTemplateModal
        template={copySource}
        onClose={() => setCopySource(null)}
        onCopied={(newId) => {
          setCopySource(null);
          openEditor(newId);
        }}
      />

      <ChecklistTemplateEditorDrawer isOpen={isEditorOpen} templateId={editorId} onClose={() => setIsEditorOpen(false)} />

      <ConfirmDialog
        isOpen={Boolean(pending)}
        onClose={() => setPending(null)}
        onConfirm={handleConfirm}
        title={confirmCopy.title}
        message={confirmCopy.message}
        confirmLabel={confirmCopy.label}
        variant={confirmCopy.variant}
        isLoading={publish.isPending || retire.isPending || remove.isPending}
      />
    </PageContainer>
  );
};
