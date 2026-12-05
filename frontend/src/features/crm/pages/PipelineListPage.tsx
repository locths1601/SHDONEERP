import React, { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRightLeft, GitBranch, LayoutTemplate, Pencil, Plus } from 'lucide-react';
import { PageContainer } from '@/components/common/PageContainer';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { Button } from '@/components/common/Button';
import { Can } from '@/components/common/Can';
import { cn } from '@/lib/utils';
import { useCrmPipelines, useCrmPipelineTemplates } from '../pipelineHooks';
import { getPipelineStatusMeta, getPipelineVersionStatusMeta, pipelineTargetVersionId } from '../pipelineHelpers';
import { CRM_PIPELINE_PERMISSIONS, type CrmPipelineDto } from '../types';
import { BusinessUnitSelect } from '../components/CrmUi';
import { PipelineStatusBadge, PipelineVersionStatusBadge } from '../components/PipelineUi';
import { PipelineFormDrawer } from '../components/PipelineFormDrawer';
import { PipelineMigrationDrawer } from '../components/PipelineMigrationDrawer';
import { usePipelineMigrationSources } from '../migrationHooks';
import { shouldOfferMigration, totalOpenInOldVersions } from '../migrationTypes';

const VIEWS = [
  { value: '', label: 'Tất cả' },
  { value: 'pending', label: 'Chờ xuất bản' },
  { value: 'Active', label: 'Đang chạy' },
  { value: 'Draft', label: 'Nháp' },
  { value: 'Retired', label: 'Ngừng' },
];

/** Mẫu ưu tiên cho trạng thái rỗng (§12: "Tạo từ mẫu Du học Hàn"). */
const PREFERRED_TEMPLATE = 'KR_D41_B2C';

/**
 * Nút "Chuyển dữ liệu sang v{n}" trên dòng pipeline: chỉ hỏi API khi có quyền cấu hình và đã có phiên bản cũ (v ≥ 2);
 * chỉ hiện khi còn cơ hội đang mở ở phiên bản cũ và server cho phép (canMigrate).
 */
const PipelineMigrationCell: React.FC<{ pipeline: CrmPipelineDto; onOpen: (p: CrmPipelineDto) => void }> = ({ pipeline: p, onOpen }) => {
  const eligible = Boolean(p.capabilities?.canConfigure && (p.currentPublishedVersionNo ?? 0) > 1);
  const q = usePipelineMigrationSources(p.id, eligible);
  if (!eligible || !shouldOfferMigration(q.data)) return <span className="text-[13px] text-slate-400">—</span>;
  const count = totalOpenInOldVersions(q.data);
  const label = `Chuyển dữ liệu sang v${q.data?.currentVersionNo ?? p.currentPublishedVersionNo}`;
  return (
    <div onClick={(e) => e.stopPropagation()} className="min-w-0">
      <Button size="xs" variant="outline" icon={ArrowRightLeft} onClick={() => onOpen(p)} title={`${label} — ${count} cơ hội đang mở ở phiên bản cũ`} aria-label={label} className="max-w-full">
        <span className="truncate">{label}</span>
        <span className="ml-1 shrink-0 min-w-[18px] h-4 px-1 rounded-full bg-amber-500 text-white text-[11px] tabular-nums inline-flex items-center justify-center">{count}</span>
      </Button>
    </div>
  );
};

/** SCR-CRM-06 — Danh sách pipeline theo đơn vị kinh doanh. */
export const PipelineListPage: React.FC = () => {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const view = params.get('view') ?? '';
  const businessUnitId = params.get('bu') ?? '';
  const serverStatus = view && view !== 'pending' ? view : undefined;
  const q = useCrmPipelines({ businessUnitId: businessUnitId || undefined, status: serverStatus });
  const templatesQ = useCrmPipelineTemplates();
  const [drawer, setDrawer] = useState<{ open: boolean; pipeline: CrmPipelineDto | null; template?: string | null }>({ open: false, pipeline: null });
  const [migration, setMigration] = useState<{ open: boolean; pipeline: CrmPipelineDto | null }>({ open: false, pipeline: null });

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    setParams(next, { replace: true });
  };

  const rows = useMemo(() => {
    const list = q.data ?? [];
    const filtered = view === 'pending' ? list.filter((p) => p.openDraftStatus === 'Submitted') : list;
    return [...filtered].sort(
      (a, b) => (a.scopeBusinessUnitName ?? '').localeCompare(b.scopeBusinessUnitName ?? '') || a.displayOrder - b.displayOrder || a.code.localeCompare(b.code)
    );
  }, [q.data, view]);
  const pendingCount = useMemo(() => (q.data ?? []).filter((p) => p.openDraftStatus === 'Submitted').length, [q.data]);
  const hasFilters = Boolean(view || businessUnitId);

  const preferredTemplate = (templatesQ.data ?? []).find((t) => t.code === PREFERRED_TEMPLATE)?.code ?? templatesQ.data?.[0]?.code ?? null;
  const openCreate = (template?: string | null) => setDrawer({ open: true, pipeline: null, template: template ?? null });
  const openDesigner = (p: CrmPipelineDto) => {
    const versionId = pipelineTargetVersionId(p);
    if (versionId) navigate(`/crm/admin/pipelines/${p.id}/versions/${versionId}`, { state: { from: `/crm/admin/pipelines?${params.toString()}` } });
  };

  const columns: Column<CrmPipelineDto>[] = [
    {
      key: 'code',
      header: 'Pipeline',
      stickyLeft: true,
      minWidth: '240px',
      accessorFn: (p) => `${p.code} ${p.name}`,
      render: (p) => (
        <div className="min-w-0 leading-tight">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openDesigner(p);
              }}
              title={`Mở thiết kế ${p.name}`}
              className="text-[13px] font-medium truncate text-left text-blue-700 dark:text-sky-300 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 rounded-sm"
            >
              {p.name}
            </button>
            {p.isDefaultForScope && <span className="shrink-0 text-[10px] font-semibold uppercase text-blue-700 dark:text-sky-300">Mặc định</span>}
          </div>
          <div className="text-[11px] text-slate-500 font-mono">{p.code}</div>
        </div>
      ),
    },
    {
      key: 'bu',
      header: 'Đơn vị kinh doanh',
      minWidth: '160px',
      groupable: true,
      accessorFn: (p) => p.scopeBusinessUnitName ?? '',
      render: (p) => <span className="text-[13px] truncate block">{p.scopeBusinessUnitName ?? '—'}</span>,
    },
    {
      key: 'programs',
      header: 'Chương trình',
      minWidth: '160px',
      accessorFn: (p) => (p.programCodes ?? []).join(', '),
      render: (p) =>
        p.programCodes?.length ? (
          <div className="flex items-center gap-1 min-w-0 overflow-hidden" title={p.programCodes.join(', ')}>
            {p.programCodes.slice(0, 3).map((c) => (
              <span key={c} className="shrink-0 h-5 px-1.5 inline-flex items-center rounded bg-slate-100 dark:bg-slate-800 text-[11px] font-mono text-slate-600 dark:text-slate-300">
                {c}
              </span>
            ))}
            {p.programCodes.length > 3 && <span className="text-[11px] text-slate-500 shrink-0">+{p.programCodes.length - 3}</span>}
          </div>
        ) : (
          <span className="text-[13px] text-slate-400">—</span>
        ),
    },
    {
      key: 'status',
      header: 'Trạng thái',
      width: '120px',
      filterType: 'enum',
      accessorFn: (p) => getPipelineStatusMeta(p.status).label,
      render: (p) => <PipelineStatusBadge status={p.status} />,
    },
    {
      key: 'current',
      header: 'Phiên bản chạy',
      width: '120px',
      align: 'right',
      accessorFn: (p) => p.currentPublishedVersionNo ?? '',
      render: (p) => <span className="tabular-nums text-[13px]">{p.currentPublishedVersionNo ? `v${p.currentPublishedVersionNo}` : '—'}</span>,
    },
    {
      key: 'migration',
      header: 'Cơ hội ở phiên bản cũ',
      width: '230px',
      render: (p) => <PipelineMigrationCell pipeline={p} onOpen={(x) => setMigration({ open: true, pipeline: x })} />,
    },
    {
      key: 'draft',
      header: 'Bản nháp',
      width: '140px',
      filterType: 'enum',
      accessorFn: (p) => (p.openDraftStatus ? getPipelineVersionStatusMeta(p.openDraftStatus).label : ''),
      render: (p) => (p.openDraftStatus ? <PipelineVersionStatusBadge status={p.openDraftStatus} /> : <span className="text-[13px] text-slate-400">—</span>),
    },
    {
      key: 'actions',
      header: '',
      width: '56px',
      stickyRight: true,
      hideable: false,
      render: (p) =>
        p.capabilities?.canConfigure ? (
          <div className="flex justify-end" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              aria-label={`Sửa thông tin pipeline ${p.code}`}
              title="Sửa thông tin chung"
              onClick={() => setDrawer({ open: true, pipeline: p })}
              className="h-[23px] w-[23px] inline-flex items-center justify-center rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 focus-visible:ring-2 focus-visible:ring-blue-500/40"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : null,
    },
  ];

  const toolbar = (
    <div className="flex items-center gap-1.5 flex-nowrap shrink-0">
      <div role="radiogroup" aria-label="Lọc pipeline" className="inline-flex h-[26px] rounded-md border border-slate-200 dark:border-slate-700 p-0.5 shrink-0 overflow-x-auto [scrollbar-width:none]">
        {VIEWS.map((v) => {
          const active = view === v.value;
          return (
            <button
              key={v.value || 'all'}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => update({ view: v.value || null })}
              className={cn(
                'px-2.5 rounded text-xs font-medium whitespace-nowrap transition-colors inline-flex items-center gap-1',
                active ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              )}
            >
              {v.label}
              {v.value === 'pending' && pendingCount > 0 && (
                <span className={cn('min-w-[16px] h-4 px-1 rounded-full text-[10px] tabular-nums inline-flex items-center justify-center', active ? 'bg-white/25' : 'bg-amber-500 text-white')}>
                  {pendingCount}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <BusinessUnitSelect
        ariaLabel="Lọc theo đơn vị kinh doanh"
        size="sm"
        value={businessUnitId}
        onChange={(v) => update({ bu: v || null })}
        isClearable
        placeholder="Mọi đơn vị"
        containerClassName="w-48 sm:w-56 lg:w-64 shrink-0"
      />
    </div>
  );

  return (
    <PageContainer
      compact
      title="Pipeline"
      breadcrumbs={[{ label: 'CRM' }, { label: 'Pipeline' }]}
      headerMeta={q.data ? <span className="text-xs text-slate-500 tabular-nums">{q.data.length} pipeline</span> : undefined}
      actions={
        <Can permission={CRM_PIPELINE_PERMISSIONS.configure}>
          <Button icon={Plus} onClick={() => openCreate(null)} title="Tạo pipeline">
            <span className="hidden sm:inline">Tạo pipeline</span>
          </Button>
        </Can>
      }
    >
      <DataGrid<CrmPipelineDto>
        gridStorageKey="crm_pipelines_list"
        columns={columns}
        data={rows}
        rowKey={(p) => p.id}
        isLoading={q.isLoading}
        isError={q.isError}
        error={q.error}
        onRetry={() => q.refetch()}
        errorTitle="Không tải được danh sách pipeline"
        pageSize={50}
        onRowClick={openDesigner}
        toolbarExtraLeft={toolbar}
        defaultGroupBy={businessUnitId ? undefined : 'bu'}
        groupOptions={[
          { key: 'bu', label: 'Đơn vị kinh doanh', getGroupKey: (p: CrmPipelineDto) => p.scopeBusinessUnitId, getGroupLabel: (p: CrmPipelineDto) => p.scopeBusinessUnitName ?? '—' },
          { key: 'status', label: 'Trạng thái', getGroupKey: (p: CrmPipelineDto) => p.status, getGroupLabel: (p: CrmPipelineDto) => getPipelineStatusMeta(p.status).label },
        ]}
        rowHighlight={(p) => (p.status === 'Retired' ? { className: 'opacity-60' } : null)}
        emptyIcon={<GitBranch className="w-6 h-6" />}
        emptyTitle={hasFilters ? 'Không có pipeline phù hợp bộ lọc' : 'Chưa có pipeline nào'}
        emptyDescription={
          hasFilters
            ? view === 'pending'
              ? 'Không có bản nháp nào đang chờ xuất bản.'
              : 'Thử bỏ bộ lọc đơn vị hoặc trạng thái.'
            : 'Tạo từ mẫu Du học Hàn (KR_D41_B2C) để có sẵn 8 giai đoạn và điều kiện tiêu biểu, hoặc tạo pipeline trống.'
        }
        emptyAction={
          hasFilters ? (
            <Button size="sm" variant="outline" onClick={() => update({ view: null, bu: null })}>
              Xoá bộ lọc
            </Button>
          ) : (
            <Can permission={CRM_PIPELINE_PERMISSIONS.configure}>
              <Button size="sm" icon={LayoutTemplate} onClick={() => openCreate(preferredTemplate)}>
                Tạo từ mẫu Du học Hàn
              </Button>
            </Can>
          )
        }
      />
      <PipelineFormDrawer
        isOpen={drawer.open}
        pipeline={drawer.pipeline}
        initialTemplateCode={drawer.template}
        defaultBusinessUnitId={businessUnitId || null}
        onClose={() => setDrawer({ open: false, pipeline: null })}
        onSaved={(p) => {
          // Tạo mới → mở designer bản nháp v1.
          if (!drawer.pipeline) openDesigner(p);
        }}
        onReload={async () => {
          const res = await q.refetch();
          return res.data?.find((p) => p.id === drawer.pipeline?.id);
        }}
      />
      {migration.pipeline && (
        <PipelineMigrationDrawer
          isOpen={migration.open}
          pipelineId={migration.pipeline.id}
          pipelineName={migration.pipeline.name}
          onClose={() => setMigration((m) => ({ ...m, open: false }))}
        />
      )}
    </PageContainer>
  );
};
