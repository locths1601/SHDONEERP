import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ClipboardList, Plus } from 'lucide-react';
import { PageContainer } from '@/components/common/PageContainer';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { Button } from '@/components/common/Button';
import { Can } from '@/components/common/Can';
import { cn } from '@/lib/utils';
import { useCrmPrograms } from '../hooks';
import { getChecklistTemplateStatusMeta } from '../opportunityHelpers';
import { useChecklistTemplates } from '../opportunityHooks';
import { CRM_OPPORTUNITY_PERMISSIONS, type CrmChecklistTemplateDto } from '../opportunityTypes';
import { ChecklistTemplateStatusBadge } from '../components/OpportunityUi';
import { ChecklistTemplateDrawer } from '../components/ChecklistTemplateDrawer';

const VIEWS = [
  { value: '', label: 'Tất cả' },
  { value: 'Draft', label: 'Nháp' },
  { value: 'Published', label: 'Đã xuất bản' },
  { value: 'Retired', label: 'Ngừng dùng' },
];

/** SCR-CRM-12 — Mẫu checklist (dùng cho điều kiện Checklist của pipeline). */
export const CrmChecklistTemplateListPage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const view = params.get('view') ?? '';
  const q = useChecklistTemplates();
  const programsQ = useCrmPrograms();
  const [drawer, setDrawer] = useState<{ open: boolean; id: string | null; snapshot?: CrmChecklistTemplateDto }>({ open: false, id: null });

  const programName = useMemo(() => {
    const m = new Map((programsQ.data ?? []).map((p) => [p.id, p.name] as const));
    return (id?: string | null) => (id ? m.get(id) ?? '—' : '');
  }, [programsQ.data]);

  const rows = useMemo(
    () =>
      [...(q.data ?? [])]
        .filter((t) => !view || t.status === view)
        .sort((a, b) => a.code.localeCompare(b.code) || b.versionNo - a.versionNo),
    [q.data, view]
  );
  // Bản vừa lưu/xuất bản (snapshot) dùng tới khi danh sách tải lại xong — tránh drawer quay về "tạo mới".
  const listed = drawer.id ? (q.data ?? []).find((t) => t.id === drawer.id) : undefined;
  const current = drawer.id ? ((q.isFetching || !listed) && drawer.snapshot ? drawer.snapshot : listed ?? null) : null;

  const setView = (v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set('view', v);
    else next.delete('view');
    setParams(next, { replace: true });
  };

  const columns: Column<CrmChecklistTemplateDto>[] = [
    {
      key: 'code',
      header: 'Mã',
      stickyLeft: true,
      minWidth: '180px',
      accessorFn: (t) => t.code,
      render: (t) => <span className="font-mono text-[13px] font-medium">{t.code}</span>,
    },
    {
      key: 'version',
      header: 'Phiên bản',
      width: '100px',
      align: 'right',
      accessorFn: (t) => t.versionNo,
      render: (t) => <span className="tabular-nums text-[13px]">v{t.versionNo}</span>,
    },
    {
      key: 'name',
      header: 'Tên mẫu',
      minWidth: '220px',
      accessorFn: (t) => t.name,
      render: (t) => (
        <span className="text-[13px] truncate block" title={t.name}>
          {t.name}
        </span>
      ),
    },
    {
      key: 'program',
      header: 'Chương trình',
      minWidth: '160px',
      groupable: true,
      accessorFn: (t) => programName(t.programId),
      render: (t) => <span className="text-[13px] truncate block">{programName(t.programId) || <span className="text-slate-400">Dùng chung</span>}</span>,
    },
    {
      key: 'status',
      header: 'Trạng thái',
      width: '130px',
      filterType: 'enum',
      groupable: true,
      accessorFn: (t) => getChecklistTemplateStatusMeta(t.status).label,
      render: (t) => <ChecklistTemplateStatusBadge status={t.status} />,
    },
    {
      key: 'items',
      header: 'Số mục',
      width: '90px',
      align: 'right',
      accessorFn: (t) => t.items?.length ?? 0,
      render: (t) => <span className="tabular-nums text-[13px]">{t.items?.length ?? 0}</span>,
    },
  ];

  const toolbar = (
    <div role="radiogroup" aria-label="Lọc theo trạng thái" className="inline-flex h-[26px] rounded-md border border-slate-200 dark:border-slate-700 p-0.5 shrink-0 overflow-x-auto [scrollbar-width:none]">
      {VIEWS.map((v) => {
        const active = view === v.value;
        return (
          <button
            key={v.value || 'all'}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => setView(v.value)}
            className={cn(
              'px-2.5 rounded text-xs font-medium whitespace-nowrap transition-colors',
              active ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            )}
          >
            {v.label}
          </button>
        );
      })}
    </div>
  );

  return (
    <PageContainer
      compact
      title="Mẫu checklist"
      breadcrumbs={[{ label: 'CRM' }, { label: 'Mẫu checklist' }]}
      headerMeta={q.data ? <span className="text-xs text-slate-500 tabular-nums">{q.data.length} mẫu</span> : undefined}
      actions={
        <Can permission={CRM_OPPORTUNITY_PERMISSIONS.checklistManage}>
          <Button icon={Plus} onClick={() => setDrawer({ open: true, id: null })} title="Tạo mẫu checklist">
            <span className="hidden sm:inline">Tạo mẫu</span>
          </Button>
        </Can>
      }
    >
      <DataGrid<CrmChecklistTemplateDto>
        gridStorageKey="crm_checklist_templates"
        columns={columns}
        data={rows}
        rowKey={(t) => t.id}
        isLoading={q.isLoading}
        isError={q.isError}
        error={q.error}
        onRetry={() => q.refetch()}
        errorTitle="Không tải được mẫu checklist"
        pageSize={50}
        onRowClick={(t) => setDrawer({ open: true, id: t.id })}
        toolbarExtraLeft={toolbar}
        rowHighlight={(t) => (t.status === 'Retired' ? { className: 'opacity-60' } : null)}
        emptyIcon={<ClipboardList className="w-6 h-6" />}
        emptyTitle={view ? 'Không có mẫu phù hợp bộ lọc' : 'Chưa có mẫu checklist nào'}
        emptyDescription={view ? 'Thử chọn "Tất cả".' : 'Tạo mẫu như "Hồ sơ du học Hàn D4-1" (học bạ, CCCD học sinh, CCCD phụ huynh…) rồi xuất bản để gắn vào điều kiện pipeline.'}
        emptyAction={
          view ? (
            <Button size="sm" variant="outline" onClick={() => setView('')}>
              Xoá bộ lọc
            </Button>
          ) : (
            <Can permission={CRM_OPPORTUNITY_PERMISSIONS.checklistManage}>
              <Button size="sm" icon={Plus} onClick={() => setDrawer({ open: true, id: null })}>
                Tạo mẫu checklist
              </Button>
            </Can>
          )
        }
      />
      <ChecklistTemplateDrawer
        isOpen={drawer.open}
        template={current}
        onClose={() => setDrawer({ open: false, id: null })}
        onOpenTemplate={(t) => setDrawer({ open: true, id: t.id, snapshot: t })}
        onReload={async () => {
          const res = await q.refetch();
          return res.data?.find((t) => t.id === drawer.id);
        }}
      />
    </PageContainer>
  );
};
