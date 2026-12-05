import React, { useEffect, useMemo, useState } from 'react';
import { Gauge, Info, Plus, Save } from 'lucide-react';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { Button } from '@/components/common/Button';
import { CustomSelect } from '@/components/common/CustomSelect';
import { Input } from '@/components/common/Input';
import { MutationErrorBanner } from '@/components/common/QueryState';
import { SideDrawer } from '@/components/common/SideDrawer';
import { StatusBadge } from '@/components/common/StatusBadge';
import type { DataGridGroupOption } from '@/components/common/datagrid/types';
import { FORM_GRID, FORM_SECTION } from '@/lib/controlSize';
import { cn } from '@/lib/utils';
import { BusinessUnitSelect } from '@/features/crm/components/CrmUi';
import { channelLabel } from '../helpers';
import { buildQuotaRequest, quotaUsage, validateQuota, type QuotaForm } from '../hubHelpers';
import { useCommQuotas, useSaveQuota } from '../hooks';
import type { CommQuotaDto } from '../types';
import { CHANNEL_OPTIONS } from './CommUi';

type QuotaRow = CommQuotaDto & { id: string };

const DEFAULT_BU_LABEL = 'Mặc định (mọi khối)';
const buLabel = (r: Pick<CommQuotaDto, 'businessUnitId' | 'businessUnitName'>) => (r.businessUnitId ? r.businessUnitName ?? 'Khối' : DEFAULT_BU_LABEL);

const GROUP_OPTIONS: DataGridGroupOption[] = [
  { key: 'bu', label: 'Khối', getGroupKey: (r: QuotaRow) => r.businessUnitId ?? 'default', getGroupLabel: (r: QuotaRow) => buLabel(r) },
  { key: 'channel', label: 'Kênh', getGroupKey: (r: QuotaRow) => r.channel, getGroupLabel: (r: QuotaRow) => channelLabel(r.channel) },
];

const EMPTY_FORM: QuotaForm = { businessUnitId: '', channel: 'Sms', dailyLimit: '', warnPercent: '80' };

/** Thanh đã dùng hôm nay (màu theo ngưỡng cảnh báo / chặn). */
const UsageBar: React.FC<{ row: CommQuotaDto }> = ({ row }) => {
  const u = quotaUsage(row);
  return (
    <div className="min-w-0 w-full" title={u.unlimited ? 'Không giới hạn' : `Cảnh báo từ ${row.warnPercent}%, chặn ở 100%`}>
      <div className="flex items-center gap-2 min-w-0">
        <span className="text-[13px] tabular-nums truncate">{u.label}</span>
        {!u.unlimited && u.tone !== 'success' && <StatusBadge status={u.tone} label={u.tone === 'danger' ? 'Đã chặn' : 'Sắp hết'} tone={u.tone} size="sm" />}
      </div>
      {!u.unlimited && (
        <div className="mt-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden" aria-hidden>
          <div
            className={cn('h-full rounded-full', u.tone === 'danger' ? 'bg-rose-500' : u.tone === 'warning' ? 'bg-amber-500' : 'bg-emerald-500')}
            style={{ width: `${Math.min(100, u.percent)}%` }}
          />
        </div>
      )}
    </div>
  );
};

/** Drawer thêm / sửa hạn mức (PUT /comm/quotas — khoá theo khối × kênh). */
const QuotaDrawer: React.FC<{ isOpen: boolean; initial: CommQuotaDto | null; onClose: () => void }> = ({ isOpen, initial, onClose }) => {
  const save = useSaveQuota();
  const [form, setForm] = useState<QuotaForm>(EMPTY_FORM);
  const [touched, setTouched] = useState(false);
  const start = useMemo<QuotaForm>(
    () =>
      initial
        ? { businessUnitId: initial.businessUnitId ?? '', channel: initial.channel, dailyLimit: String(initial.dailyLimit), warnPercent: String(initial.warnPercent) }
        : EMPTY_FORM,
    [initial]
  );
  useEffect(() => {
    if (!isOpen) return;
    setForm(start);
    setTouched(false);
    save.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, start]);

  const errors = validateQuota(form);
  const dirty = JSON.stringify(form) !== JSON.stringify(start);
  const submit = async () => {
    setTouched(true);
    if (Object.keys(errors).length) return;
    try {
      await save.mutateAsync(buildQuotaRequest(form));
      onClose();
    } catch {
      /* MutationErrorBanner */
    }
  };
  const editing = Boolean(initial);

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={dirty && !save.isPending}
      icon={<Gauge className="w-5 h-5" />}
      title={editing ? 'Sửa hạn mức gửi' : 'Thêm hạn mức gửi'}
      subtitle="Hạn mức tin gửi đi mỗi ngày theo khối × kênh. Vượt 100% → tin mới bị chặn (QUOTA); quản trị nhận cảnh báo ở ngưỡng."
      footer={
        <div className="flex items-center gap-2 w-full">
          {touched && Object.keys(errors).length > 0 && <span className="text-[11px] text-rose-600 mr-auto">Còn lỗi cần sửa</span>}
          <div className="flex items-center gap-2 ml-auto">
            <Button variant="ghost" onClick={onClose} disabled={save.isPending}>
              Hủy
            </Button>
            <Button icon={Save} loading={save.isPending} onClick={() => void submit()}>
              Lưu hạn mức
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-3 max-w-3xl">
        <MutationErrorBanner error={save.error} />
        <section className={FORM_SECTION} aria-label="Hạn mức">
          <div className={cn(FORM_GRID, 'grid-cols-1 md:grid-cols-2')}>
            <BusinessUnitSelect
              label="Khối"
              value={form.businessUnitId || null}
              onChange={(v) => setForm((f) => ({ ...f, businessUnitId: v }))}
              isClearable
              disabled={editing}
              placeholder={DEFAULT_BU_LABEL}
            />
            <CustomSelect
              label="Kênh"
              options={CHANNEL_OPTIONS}
              value={form.channel}
              onChange={(v) => setForm((f) => ({ ...f, channel: v }))}
              error={touched ? errors.channel : undefined}
              disabled={editing}
              required
              modal={false}
            />
            <Input
              label="Số tin tối đa / ngày"
              type="number"
              inputMode="numeric"
              min={0}
              step={1}
              value={form.dailyLimit}
              onChange={(e) => setForm((f) => ({ ...f, dailyLimit: e.target.value }))}
              onWheel={(e) => (e.target as HTMLInputElement).blur()}
              error={touched ? errors.dailyLimit : undefined}
              helperText="0 = không giới hạn."
              required
            />
            <Input
              label="Ngưỡng cảnh báo"
              type="number"
              inputMode="numeric"
              min={1}
              max={100}
              step={1}
              suffix="%"
              value={form.warnPercent}
              onChange={(e) => setForm((f) => ({ ...f, warnPercent: e.target.value }))}
              onWheel={(e) => (e.target as HTMLInputElement).blur()}
              error={touched ? errors.warnPercent : undefined}
              required
            />
          </div>
          {!editing && <p className="text-xs text-slate-500">Bỏ trống khối = hạn mức mặc định áp cho khối chưa có cấu hình riêng. Lưu trùng khối × kênh sẽ cập nhật hạn mức đã có.</p>}
        </section>
      </div>
    </SideDrawer>
  );
};

/** Tab "Hạn mức" (SCR-CRM-16): đã dùng hôm nay / hạn mức theo khối × kênh; sửa khi có comm.quota.manage. */
export const QuotasTab: React.FC<{ canManage: boolean }> = ({ canManage }) => {
  const q = useCommQuotas();
  const [editing, setEditing] = useState<CommQuotaDto | null>(null);
  const [creating, setCreating] = useState(false);

  const rows: QuotaRow[] = (q.data ?? [])
    .map((r) => ({ ...r, id: r.id ?? `${r.businessUnitId ?? 'default'}-${r.channel}` }))
    .sort((a, b) => Number(Boolean(a.businessUnitId)) - Number(Boolean(b.businessUnitId)) || buLabel(a).localeCompare(buLabel(b), 'vi') || a.channel.localeCompare(b.channel));

  const columns: Column<QuotaRow>[] = [
    {
      key: 'bu',
      header: 'Khối',
      stickyLeft: true,
      minWidth: '200px',
      groupable: true,
      accessorFn: (r) => buLabel(r),
      render: (r) => <span className={cn('text-[13px] truncate block', !r.businessUnitId && 'italic text-slate-600 dark:text-slate-300')}>{buLabel(r)}</span>,
    },
    { key: 'channel', header: 'Kênh', width: '110px', filterType: 'enum', groupable: true, accessorFn: (r) => channelLabel(r.channel), render: (r) => <span className="text-[13px]">{channelLabel(r.channel)}</span> },
    {
      key: 'limit',
      header: 'Hạn mức / ngày',
      width: '140px',
      align: 'right',
      filterType: 'number',
      accessorFn: (r) => r.dailyLimit,
      render: (r) => <span className="tabular-nums text-[13px]">{r.dailyLimit > 0 ? r.dailyLimit.toLocaleString('vi-VN') : 'Không giới hạn'}</span>,
    },
    { key: 'warn', header: 'Cảnh báo', width: '100px', align: 'right', filterType: 'number', accessorFn: (r) => r.warnPercent, render: (r) => <span className="tabular-nums text-[13px]">{r.warnPercent}%</span> },
    { key: 'used', header: 'Đã dùng hôm nay', minWidth: '220px', filterType: 'number', accessorFn: (r) => r.usedToday, render: (r) => <UsageBar row={r} /> },
  ];

  const openRow = (r: CommQuotaDto) => canManage && setEditing(r);

  return (
    <>
      <DataGrid<QuotaRow>
        gridStorageKey="comm_quotas"
        columns={columns}
        data={rows}
        rowKey={(r) => r.id}
        isLoading={q.isLoading}
        isError={q.isError}
        error={q.error}
        onRetry={() => void q.refetch()}
        errorTitle="Không tải được hạn mức"
        defaultRowHeight="normal"
        groupOptions={GROUP_OPTIONS}
        onRowClick={canManage ? openRow : undefined}
        rowHighlight={(r) => {
          const u = quotaUsage(r);
          return u.tone === 'danger' || u.tone === 'warning' ? { isWarning: true } : null;
        }}
        toolbarExtraLeft={
          <span
            className="hidden md:inline-flex items-center text-slate-400"
            title="Tính theo ngày (giờ Việt Nam); tin bị chặn không tính vào hạn mức."
            aria-label="Tính theo ngày (giờ Việt Nam); tin bị chặn không tính vào hạn mức."
            role="note"
          >
            <Info className="w-3.5 h-3.5" aria-hidden />
          </span>
        }
        toolbarExtraRight={
          canManage ? (
            <Button size="sm" icon={Plus} onClick={() => setCreating(true)} title="Thêm hạn mức" aria-label="Thêm hạn mức">
              <span className="hidden sm:inline">Thêm hạn mức</span>
            </Button>
          ) : undefined
        }
        emptyIcon={<Gauge className="w-6 h-6" />}
        emptyTitle="Chưa cấu hình hạn mức"
        emptyDescription="Không có hạn mức nào — mọi khối gửi không giới hạn. Thêm hạn mức theo khối × kênh (vd SMS) để chặn khi vượt."
        emptyAction={
          canManage ? (
            <Button size="sm" icon={Plus} onClick={() => setCreating(true)}>
              Thêm hạn mức
            </Button>
          ) : undefined
        }
      />
      {canManage && <QuotaDrawer isOpen={creating || Boolean(editing)} initial={editing} onClose={() => {
            setCreating(false);
            setEditing(null);
          }} />}
    </>
  );
};
