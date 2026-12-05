import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BookOpen, CalendarPlus, Pencil, Plus, Search } from 'lucide-react';
import { PageContainer } from '@/components/common/PageContainer';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { Button } from '@/components/common/Button';
import { EmptyState } from '@/components/common/EmptyState';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { BlockSkeleton, QueryErrorState } from '@/components/common/QueryState';
import { cn } from '@/lib/utils';
import { useHasPermission } from '@/hooks/usePermission';
import { useChangeIntakeStatus, useCrmIntakes, useCrmPrograms } from '../hooks';
import { formatDateVi, getIntakeStatusMeta, getIntakeTransitions, PROGRAM_TYPE_LABELS } from '../crmHelpers';
import { CRM_PERMISSIONS, type CrmIntakeDto, type CrmIntakeStatus, type CrmProgramDto } from '../types';
import { IntakeStatusBadge, ProgramStatusBadge } from '../components/CrmUi';
import { ProgramFormDrawer } from '../components/ProgramFormDrawer';
import { IntakeFormDrawer } from '../components/IntakeFormDrawer';

const STATUS_FILTERS = [
  { value: 'Active', label: 'Đang áp dụng' },
  { value: '', label: 'Tất cả' },
  { value: 'Inactive', label: 'Ngừng' },
];

const ProgramList: React.FC<{
  programs: CrmProgramDto[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onEdit?: (p: CrmProgramDto) => void;
}> = ({ programs, selectedId, onSelect, onEdit }) => (
  <ul className="divide-y divide-slate-100 dark:divide-slate-800" role="listbox" aria-label="Danh sách chương trình">
    {programs.map((p) => {
      const active = p.id === selectedId;
      return (
        <li key={p.id} role="option" aria-selected={active}>
          <div
            className={cn(
              'group relative flex items-start gap-2 px-3 py-2.5 short:py-2 cursor-pointer transition-colors',
              active ? 'bg-blue-50/90 dark:bg-slate-800' : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
            )}
            onClick={() => onSelect(p.id)}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onSelect(p.id))}
            tabIndex={0}
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-[13px] font-medium text-slate-800 dark:text-slate-100 truncate" title={p.requiresIntake ? p.name : `${p.name} — không theo kỳ`}>
                  {p.name}
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-[11px] text-slate-500 min-w-0">
                <span className="font-mono">{p.code}</span>
                <span>·</span>
                <span>{p.countryCode}</span>
                <span>·</span>
                <span className="truncate">{PROGRAM_TYPE_LABELS[p.programType] ?? p.programType}</span>
              </div>
              <div className="mt-1 flex items-center gap-1.5">
                <ProgramStatusBadge status={p.status} />
                {p.requiresIntake ? (
                  <span className="text-[11px] text-slate-500 tabular-nums">{p.openIntakeCount} kỳ đang mở</span>
                ) : (
                  <span className="sr-only">Không theo kỳ</span>
                )}
              </div>
            </div>
            {onEdit && (
              <button
                type="button"
                aria-label={`Sửa chương trình ${p.code}`}
                title="Sửa chương trình"
                onClick={(e) => {
                  e.stopPropagation();
                  onEdit(p);
                }}
                className="h-[23px] w-[23px] shrink-0 inline-flex items-center justify-center rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 opacity-70 group-hover:opacity-100 focus-visible:opacity-100"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </li>
      );
    })}
  </ul>
);

/** Quản trị chương trình (trái) & kỳ nhập học của chương trình đang chọn (phải) — FEAT-28. */
export const ProgramAdminPage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const canManage = useHasPermission(CRM_PERMISSIONS.programManage);
  const statusFilter = params.get('status') ?? 'Active';
  const [search, setSearch] = useState('');
  const programsQ = useCrmPrograms(statusFilter ? { status: statusFilter } : undefined);
  const programs = useMemo(() => {
    const term = search.trim().toLowerCase();
    return [...(programsQ.data ?? [])]
      .filter((p) => !term || `${p.code} ${p.name} ${p.countryCode}`.toLowerCase().includes(term))
      .sort((a, b) => a.displayOrder - b.displayOrder || a.code.localeCompare(b.code));
  }, [programsQ.data, search]);

  const selectedId = params.get('program') ?? programs[0]?.id ?? null;
  const selected = programs.find((p) => p.id === selectedId) ?? (programsQ.data ?? []).find((p) => p.id === selectedId) ?? null;
  const intakesQ = useCrmIntakes(selected?.id);
  const changeStatus = useChangeIntakeStatus();

  const [programDrawer, setProgramDrawer] = useState<{ open: boolean; program: CrmProgramDto | null }>({ open: false, program: null });
  const [intakeDrawer, setIntakeDrawer] = useState<{ open: boolean; intake: CrmIntakeDto | null }>({ open: false, intake: null });
  const [pendingStatus, setPendingStatus] = useState<{ intake: CrmIntakeDto; to: CrmIntakeStatus; label: string } | null>(null);

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => (v != null ? next.set(k, v) : next.delete(k)));
    setParams(next, { replace: true });
  };

  const intakes = useMemo(() => [...(intakesQ.data ?? [])].sort((a, b) => a.startDate.localeCompare(b.startDate)), [intakesQ.data]);

  const intakeColumns: Column<CrmIntakeDto>[] = [
    {
      key: 'Code',
      header: 'Kỳ',
      stickyLeft: true,
      minWidth: '200px',
      accessorFn: (i) => `${i.code} ${i.name}`,
      render: (i) => (
        <div className="min-w-0 leading-tight">
          <div className="text-[13px] font-medium truncate" title={i.name}>
            {i.name}
          </div>
          <div className="text-[11px] text-slate-500 font-mono">{i.code}</div>
        </div>
      ),
    },
    { key: 'IntakeTermName', header: 'Kỳ danh mục', width: '130px', accessorFn: (i) => i.intakeTermName ?? '' },
    {
      key: 'Status',
      header: 'Trạng thái',
      width: '120px',
      accessorFn: (i) => getIntakeStatusMeta(i.status).label,
      filterType: 'enum',
      render: (i) => <IntakeStatusBadge status={i.status} />,
    },
    { key: 'StartDate', header: 'Khai giảng', width: '110px', accessorFn: (i) => formatDateVi(i.startDate), render: (i) => <span className="tabular-nums">{formatDateVi(i.startDate)}</span> },
    { key: 'ApplicationDeadline', header: 'Hạn hồ sơ', width: '110px', accessorFn: (i) => formatDateVi(i.applicationDeadline, ''), render: (i) => <span className="tabular-nums">{formatDateVi(i.applicationDeadline)}</span> },
    { key: 'DocumentDeadline', header: 'Hạn giấy tờ', width: '110px', accessorFn: (i) => formatDateVi(i.documentDeadline, ''), render: (i) => <span className="tabular-nums">{formatDateVi(i.documentDeadline)}</span> },
    { key: 'VisaDeadline', header: 'Hạn visa', width: '110px', accessorFn: (i) => formatDateVi(i.visaDeadline, ''), render: (i) => <span className="tabular-nums">{formatDateVi(i.visaDeadline)}</span> },
    {
      key: 'Capacity',
      header: 'Chỉ tiêu',
      width: '90px',
      align: 'right',
      accessorFn: (i) => i.capacity ?? '',
      render: (i) => <span className="tabular-nums">{i.capacity ?? '—'}</span>,
    },
    ...(canManage
      ? [
          {
            key: 'actions',
            header: '',
            width: '190px',
            stickyRight: true,
            render: (i: CrmIntakeDto) => (
              <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                {getIntakeTransitions(i.status).map((t) => (
                  <Button key={t.to} size="xs" variant="outline" onClick={() => setPendingStatus({ intake: i, to: t.to, label: t.label })}>
                    {t.label}
                  </Button>
                ))}
                {i.status !== 'Archived' && (
                  <button
                    type="button"
                    aria-label={`Sửa kỳ ${i.code}`}
                    title="Sửa kỳ"
                    onClick={() => setIntakeDrawer({ open: true, intake: i })}
                    className="h-[23px] w-[23px] inline-flex items-center justify-center rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ),
          } as Column<CrmIntakeDto>,
        ]
      : []),
  ];

  const leftPane = (
    <section className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col min-h-0 lg:max-h-[calc(100dvh-150px)] short:lg:max-h-[calc(100dvh-90px)] overflow-hidden">
      <div className="flex items-center gap-1.5 p-2 border-b border-slate-100 dark:border-slate-800 flex-nowrap">
        <div className="relative flex-1 min-w-0">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm mã, tên, quốc gia…"
            aria-label="Tìm chương trình"
            className="w-full h-[26px] pl-8 pr-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs outline-none focus:border-blue-600 dark:focus:border-sky-400 focus:ring-2 focus:ring-blue-500/20"
          />
        </div>
        <div role="radiogroup" aria-label="Trạng thái chương trình" className="inline-flex h-[26px] rounded-md border border-slate-200 dark:border-slate-700 p-0.5 shrink-0">
          {STATUS_FILTERS.map((s) => (
            <button
              key={s.value || 'all'}
              type="button"
              role="radio"
              aria-checked={statusFilter === s.value}
              onClick={() => update({ status: s.value, program: null })}
              className={cn('px-2 rounded text-[11px] font-medium whitespace-nowrap', statusFilter === s.value ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800')}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto">
        {programsQ.isLoading ? (
          <BlockSkeleton blocks={4} className="p-3" />
        ) : programsQ.isError ? (
          <QueryErrorState compact error={programsQ.error} onRetry={() => programsQ.refetch()} title="Không tải được chương trình" />
        ) : programs.length === 0 ? (
          <EmptyState
            icon={<BookOpen className="w-6 h-6" />}
            title={search || statusFilter ? 'Không có chương trình phù hợp' : 'Chưa có chương trình'}
            description={canManage ? 'Tạo chương trình (vd. KR_D41 — Du học Hàn hệ tiếng) để lead và form web gắn đúng nhu cầu.' : 'Liên hệ quản trị CRM để cấu hình chương trình.'}
            action={canManage ? { label: 'Thêm chương trình', onClick: () => setProgramDrawer({ open: true, program: null }) } : undefined}
            className="border-0 p-4"
          />
        ) : (
          <ProgramList programs={programs} selectedId={selected?.id ?? null} onSelect={(id) => update({ program: id })} onEdit={canManage ? (p) => setProgramDrawer({ open: true, program: p }) : undefined} />
        )}
      </div>
    </section>
  );

  const rightPane = !selected ? (
    <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-sm text-slate-500">
      {programsQ.isLoading ? 'Đang tải…' : 'Chọn một chương trình ở bên trái để xem các kỳ nhập học.'}
    </div>
  ) : (
    <section className="min-w-0 space-y-2">
      <div className="flex items-center gap-2 min-w-0 flex-nowrap">
        <div className="min-w-0 flex-1">
          <h2
            className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate"
            title={selected.requiresIntake ? undefined : 'Chương trình không bắt buộc theo kỳ — vẫn có thể khai báo kỳ để tham khảo.'}
          >
            Kỳ nhập học · <span className="font-mono">{selected.code}</span>
          </h2>
          {!selected.requiresIntake && <p className="sr-only">Chương trình không bắt buộc theo kỳ — vẫn có thể khai báo kỳ để tham khảo.</p>}
        </div>
        {canManage && selected.status === 'Active' && (
          <Button size="sm" icon={CalendarPlus} onClick={() => setIntakeDrawer({ open: true, intake: null })} className="shrink-0">
            <span className="hidden sm:inline">Thêm kỳ</span>
          </Button>
        )}
      </div>
      <DataGrid<CrmIntakeDto>
        gridStorageKey="crm_program_intakes"
        columns={intakeColumns}
        data={intakes}
        rowKey={(i) => i.id}
        isLoading={intakesQ.isLoading}
        isError={intakesQ.isError}
        error={intakesQ.error}
        onRetry={() => intakesQ.refetch()}
        errorTitle="Không tải được kỳ nhập học"
        pageSize={50}
        onRowClick={canManage ? (i) => i.status !== 'Archived' && setIntakeDrawer({ open: true, intake: i }) : undefined}
        rowHighlight={(i) => (i.status === 'Archived' ? { className: 'opacity-60' } : null)}
        groupOptions={[{ key: 'status', label: 'Trạng thái', getGroupKey: (i: CrmIntakeDto) => i.status, getGroupLabel: (i: CrmIntakeDto) => getIntakeStatusMeta(i.status).label }]}
        emptyIcon={<CalendarPlus className="w-6 h-6" />}
        emptyTitle="Chưa có kỳ nhập học"
        emptyDescription={canManage ? 'Thêm kỳ (vd. tháng 3, 6, 9, 12) để tư vấn viên chọn khi tạo cơ hội.' : 'Chưa khai báo kỳ cho chương trình này.'}
        emptyAction={
          canManage && selected.status === 'Active' ? (
            <Button size="sm" icon={CalendarPlus} onClick={() => setIntakeDrawer({ open: true, intake: null })}>
              Thêm kỳ
            </Button>
          ) : undefined
        }
      />
    </section>
  );

  const destructive = pendingStatus?.to === 'Closed' || pendingStatus?.to === 'Archived';

  return (
    <PageContainer
      compact
      title="Chương trình & kỳ nhập học"
      breadcrumbs={[{ label: 'CRM' }, { label: 'Chương trình & kỳ nhập học' }]}
      headerMeta={programsQ.data ? <span className="text-xs text-slate-500 tabular-nums">{programsQ.data.length} chương trình</span> : undefined}
      actions={
        canManage ? (
          <Button icon={Plus} onClick={() => setProgramDrawer({ open: true, program: null })}>
            <span className="hidden sm:inline">Thêm chương trình</span>
          </Button>
        ) : undefined
      }
    >
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(280px,340px)_minmax(0,1fr)] gap-4 min-w-0">
        {leftPane}
        {rightPane}
      </div>

      <ProgramFormDrawer
        isOpen={programDrawer.open}
        program={programDrawer.program}
        onClose={() => setProgramDrawer({ open: false, program: null })}
        onSaved={(p) => p?.id && update({ program: p.id })}
        onReload={async () => {
          const res = await programsQ.refetch();
          return res.data?.find((p) => p.id === programDrawer.program?.id);
        }}
      />
      {selected && (
        <IntakeFormDrawer
          isOpen={intakeDrawer.open}
          program={selected}
          intake={intakeDrawer.intake}
          onClose={() => setIntakeDrawer({ open: false, intake: null })}
          onReload={async () => {
            const res = await intakesQ.refetch();
            return res.data?.find((i) => i.id === intakeDrawer.intake?.id);
          }}
        />
      )}
      {pendingStatus && (
        <ConfirmDialog
          isOpen
          title={`${pendingStatus.label} kỳ ${pendingStatus.intake.code}?`}
          message={
            pendingStatus.to === 'Open'
              ? 'Kỳ sẽ hiển thị để tư vấn viên chọn khi tạo cơ hội.'
              : pendingStatus.to === 'Closed'
                ? 'Kỳ sẽ không còn được chọn cho cơ hội mới. Cơ hội đã gắn kỳ này không bị ảnh hưởng.'
                : 'Kỳ chuyển sang lưu trữ và không thể chỉnh sửa nữa.'
          }
          confirmLabel={pendingStatus.label}
          variant={destructive ? 'danger' : 'primary'}
          loading={changeStatus.isPending}
          onClose={() => setPendingStatus(null)}
          onConfirm={async () => {
            try {
              await changeStatus.mutateAsync({ id: pendingStatus.intake.id, payload: { status: pendingStatus.to, rowVersion: pendingStatus.intake.rowVersion ?? null } });
              setPendingStatus(null);
            } catch {
              // toast trong hook; 409 tự làm mới danh sách kỳ để thử lại với bản mới
              setPendingStatus(null);
            }
          }}
        />
      )}
    </PageContainer>
  );
};
