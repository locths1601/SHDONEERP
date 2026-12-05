import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Send, Star } from 'lucide-react';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { Button } from '@/components/common/Button';
import { CustomSelect } from '@/components/common/CustomSelect';
import type { DataGridGroupOption } from '@/components/common/datagrid/types';
import { channelLabel, providerLabel } from '../helpers';
import { useSenderIdentities } from '../hooks';
import type { CommSenderIdentityDto } from '../types';
import { ActiveBadge, BrandSelect, CHANNEL_OPTIONS } from './CommUi';
import { SenderIdentityDrawer } from './SenderIdentityDrawer';

type IdentityRow = CommSenderIdentityDto & { id: string };

const GROUP_OPTIONS: DataGridGroupOption[] = [
  { key: 'brand', label: 'Thương hiệu', getGroupKey: (r: IdentityRow) => r.brandCode, getGroupLabel: (r: IdentityRow) => (r.brandName ? `${r.brandName} (${r.brandCode})` : r.brandCode) },
  { key: 'channel', label: 'Kênh', getGroupKey: (r: IdentityRow) => r.channel, getGroupLabel: (r: IdentityRow) => channelLabel(r.channel) },
];

/** Tab "Danh tính gửi" (comm.brand.manage): mặc định gom nhóm theo thương hiệu; lọc thương hiệu (?ibrand=) & kênh (?ich=) và bản ghi đang mở (?identity=) giữ trên URL. */
export const SenderIdentitiesTab: React.FC<{ canManage: boolean }> = ({ canManage }) => {
  const [params, setParams] = useSearchParams();
  const brand = params.get('ibrand');
  const channel = params.get('ich');
  const openId = params.get('identity');
  const [creating, setCreating] = useState(false);
  const q = useSenderIdentities(brand);

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    setParams(next, { replace: true });
  };

  const rows: IdentityRow[] = (q.data ?? [])
    .filter((s) => !channel || s.channel === channel)
    .map((s) => ({ ...s, id: s.id ?? `${s.brandCode}-${s.channel}-${s.senderAddress}` }))
    .sort((a, b) => a.brandCode.localeCompare(b.brandCode) || a.channel.localeCompare(b.channel) || Number(b.isDefault) - Number(a.isDefault));
  const open = openId ? (q.data ?? []).find((s) => s.id === openId) ?? null : null;

  const columns: Column<IdentityRow>[] = [
    {
      key: 'brand',
      header: 'Thương hiệu',
      stickyLeft: true,
      minWidth: '170px',
      groupable: true,
      accessorFn: (r) => r.brandName ?? r.brandCode,
      render: (r) => (
        <div className="min-w-0 leading-tight">
          <div className="text-[13px] truncate">{r.brandName ?? r.brandCode}</div>
          <div className="font-mono text-[11px] text-slate-500 truncate">{r.brandCode}</div>
        </div>
      ),
    },
    { key: 'channel', header: 'Kênh', width: '110px', filterType: 'enum', groupable: true, accessorFn: (r) => channelLabel(r.channel), render: (r) => <span className="text-[13px]">{channelLabel(r.channel)}</span> },
    {
      key: 'address',
      header: 'Địa chỉ gửi',
      minWidth: '220px',
      accessorFn: (r) => r.senderAddress,
      render: (r) => (
        <span className="flex items-center gap-1 min-w-0">
          {r.isDefault && <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400 shrink-0" aria-label="Mặc định" />}
          <button type="button" className="font-mono text-[12px] truncate text-blue-700 dark:text-sky-300 hover:underline text-left min-w-0" title={`Mở ${r.senderAddress}`}>
            {r.senderAddress}
          </button>
        </span>
      ),
    },
    { key: 'display', header: 'Tên hiển thị', minWidth: '180px', accessorFn: (r) => r.displayName, render: (r) => <span className="text-[13px] truncate block">{r.displayName}</span> },
    { key: 'provider', header: 'Nhà cung cấp', width: '170px', filterType: 'enum', groupable: true, accessorFn: (r) => providerLabel(r.providerCode), render: (r) => <span className="text-[13px] truncate block">{providerLabel(r.providerCode)}</span> },
    { key: 'default', header: 'Mặc định', width: '100px', filterType: 'enum', accessorFn: (r) => (r.isDefault ? 'Có' : ''), render: (r) => (r.isDefault ? <span className="text-[13px] text-amber-700 dark:text-amber-300">Mặc định</span> : <span className="text-slate-400">—</span>) },
    { key: 'status', header: 'Trạng thái', width: '120px', filterType: 'enum', groupable: true, accessorFn: (r) => (r.isActive ? 'Đang dùng' : 'Ngừng'), render: (r) => <ActiveBadge active={r.isActive} /> },
  ];

  const filters = (
    <div className="flex items-center gap-1.5 flex-nowrap shrink-0">
      <BrandSelect
        ariaLabel="Lọc theo thương hiệu"
        size="sm"
        value={brand}
        onChange={(v) => update({ ibrand: v || null })}
        isClearable
        activeOnly={false}
        placeholder="Mọi thương hiệu"
        containerClassName="w-40 lg:w-56 shrink-0"
      />
      <CustomSelect
        ariaLabel="Lọc theo kênh"
        size="sm"
        options={CHANNEL_OPTIONS}
        value={channel}
        onChange={(v) => update({ ich: v || null })}
        isClearable
        placeholder="Mọi kênh"
        containerClassName="w-32 lg:w-40 shrink-0"
        modal={false}
      />
    </div>
  );

  return (
    <>
      <DataGrid<IdentityRow>
        gridStorageKey="comm_sender_identities"
        columns={columns}
        data={rows}
        rowKey={(r) => r.id}
        isLoading={q.isLoading}
        isError={q.isError}
        error={q.error}
        onRetry={() => void q.refetch()}
        errorTitle="Không tải được danh tính gửi"
        pageSize={50}
        defaultRowHeight="normal"
        groupOptions={GROUP_OPTIONS}
        defaultGroupBy={brand ? undefined : 'brand'}
        onRowClick={(r) => update({ identity: r.id })}
        activeRowKey={openId}
        rowHighlight={(r) => (!r.isActive ? { className: 'opacity-60' } : null)}
        toolbarExtraLeft={filters}
        toolbarExtraRight={
          canManage ? (
            <Button size="sm" icon={Plus} onClick={() => setCreating(true)} title="Thêm danh tính gửi" aria-label="Thêm danh tính gửi">
              <span className="hidden sm:inline">Thêm danh tính</span>
            </Button>
          ) : undefined
        }
        emptyIcon={<Send className="w-6 h-6" />}
        emptyTitle={brand || channel ? 'Không có danh tính gửi phù hợp' : 'Chưa có danh tính gửi'}
        emptyDescription="Mỗi thương hiệu cần ít nhất một danh tính gửi cho từng kênh (email from, Zalo OA, brandname SMS) để gửi tin."
        emptyAction={
          canManage ? (
            <Button size="sm" icon={Plus} onClick={() => setCreating(true)}>
              Thêm danh tính
            </Button>
          ) : undefined
        }
      />
      <SenderIdentityDrawer
        isOpen={creating || Boolean(open)}
        identity={creating ? null : open}
        defaultBrandCode={brand}
        canEdit={canManage}
        onClose={() => {
          setCreating(false);
          update({ identity: null });
        }}
      />
    </>
  );
};
