import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Users } from 'lucide-react';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { Button } from '@/components/common/Button';
import { StatusBadge } from '@/components/common/StatusBadge';
import { poolScopeLabel } from '../slaHelpers';
import { useSlaPools } from '../slaHooks';
import type { CrmAssignmentPoolDto } from '../slaTypes';

type PoolRow = CrmAssignmentPoolDto & { id: string };
import { BusinessUnitSelect } from './CrmUi';
import { SlaPoolDrawer } from './SlaPoolDrawer';

/** Tab "Nhóm phân bổ" — nhóm vòng tròn theo khối / chi nhánh / chương trình. Lọc khối (?pbu=) và nhóm đang mở (?pool=) giữ trên URL. */
export const SlaPoolsTab: React.FC<{ canManage: boolean }> = ({ canManage }) => {
  const [params, setParams] = useSearchParams();
  const bu = params.get('pbu');
  const openId = params.get('pool');
  const [creating, setCreating] = useState(false);
  const q = useSlaPools(bu);

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    setParams(next, { replace: true });
  };

  const rows: PoolRow[] = (q.data ?? []).map((p) => ({ ...p, id: p.id ?? p.code })).sort((a, b) => Number(b.isActive) - Number(a.isActive) || a.code.localeCompare(b.code));

  const columns: Column<PoolRow>[] = [
    {
      key: 'code',
      header: 'Mã',
      stickyLeft: true,
      minWidth: '150px',
      accessorFn: (p) => p.code,
      render: (p) => <span className="font-mono text-[13px] font-medium truncate">{p.code}</span>,
    },
    {
      key: 'name',
      header: 'Tên nhóm',
      minWidth: '200px',
      accessorFn: (p) => p.name,
      render: (p) => (
        <span className="text-[13px] truncate block" title={p.name}>
          {p.name}
        </span>
      ),
    },
    {
      key: 'scope',
      header: 'Phạm vi',
      minWidth: '240px',
      groupable: true,
      accessorFn: (p) => poolScopeLabel(p),
      render: (p) => (
        <div className="min-w-0 leading-tight" title={`${p.businessUnitName ?? '—'} · ${p.branchName ?? 'Mọi chi nhánh'} · ${p.programName ?? 'Mọi chương trình'}`}>
          <div className="text-[13px] truncate">{p.businessUnitName ?? '—'}</div>
          {/* Cả hai đều mặc định ("Mọi chi nhánh · Mọi chương trình") → không thêm dòng phụ (Rule 25 mục 6). */}
          {(p.branchName || p.programName) && (
            <div className="text-[11px] text-slate-500 truncate">
              {p.branchName ?? 'Mọi chi nhánh'} · {p.programName ?? 'Mọi chương trình'}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'wip',
      header: 'WIP / người',
      width: '110px',
      align: 'right',
      filterType: 'number',
      accessorFn: (p) => p.wipLimit,
      render: (p) => <span className="tabular-nums text-[13px]">{p.wipLimit}</span>,
    },
    {
      key: 'members',
      header: 'Thành viên',
      width: '110px',
      align: 'right',
      filterType: 'number',
      accessorFn: (p) => p.memberCount ?? 0,
      render: (p) => <span className="tabular-nums text-[13px]">{p.memberCount ?? 0}</span>,
    },
    {
      key: 'last',
      header: 'Giao gần nhất',
      minWidth: '160px',
      accessorFn: (p) => p.lastAssignedName ?? '',
      render: (p) => (p.lastAssignedName ? <span className="text-[13px] truncate block">{p.lastAssignedName}</span> : <span className="text-slate-400">—</span>),
    },
    {
      key: 'status',
      header: 'Trạng thái',
      width: '130px',
      filterType: 'enum',
      groupable: true,
      accessorFn: (p) => (p.isActive ? 'Đang hoạt động' : 'Ngừng'),
      render: (p) => <StatusBadge status={p.isActive ? 'Active' : 'Inactive'} label={p.isActive ? 'Đang hoạt động' : 'Ngừng'} size="sm" />,
    },
  ];

  const filter = (
    <BusinessUnitSelect
      ariaLabel="Lọc theo khối"
      size="sm"
      value={bu}
      onChange={(v) => update({ pbu: v || null })}
      isClearable
      placeholder="Mọi khối"
      containerClassName="w-44 lg:w-56 shrink-0"
    />
  );

  return (
    <>
      <DataGrid<PoolRow>
        gridStorageKey="crm_sla_pools"
        columns={columns}
        data={rows}
        rowKey={(p) => p.id}
        isLoading={q.isLoading}
        isError={q.isError}
        error={q.error}
        onRetry={() => void q.refetch()}
        errorTitle="Không tải được nhóm phân bổ"
        pageSize={50}
        defaultRowHeight="normal"
        onRowClick={(p) => update({ pool: p.id })}
        activeRowKey={openId}
        rowHighlight={(p) => (!p.isActive ? { className: 'opacity-60' } : null)}
        toolbarExtraLeft={filter}
        toolbarExtraRight={
          canManage ? (
            <Button size="sm" icon={Plus} onClick={() => setCreating(true)} title="Thêm nhóm phân bổ" aria-label="Thêm nhóm phân bổ">
              <span className="hidden sm:inline">Thêm nhóm</span>
            </Button>
          ) : undefined
        }
        emptyIcon={<Users className="w-6 h-6" />}
        emptyTitle={bu ? 'Khối này chưa có nhóm phân bổ' : 'Chưa có nhóm phân bổ'}
        emptyDescription="Không có nhóm → lead mới nằm ở &quot;Chưa giao&quot; để trưởng nhóm giao tay. Tạo nhóm để phân bổ vòng tròn tự động."
        emptyAction={
          canManage ? (
            <Button size="sm" icon={Plus} onClick={() => setCreating(true)}>
              Thêm nhóm
            </Button>
          ) : undefined
        }
      />
      <SlaPoolDrawer
        isOpen={creating || Boolean(openId)}
        poolId={creating ? null : openId}
        canEdit={canManage}
        onClose={() => {
          setCreating(false);
          update({ pool: null });
        }}
        onCreated={(id) => {
          setCreating(false);
          update({ pool: id });
        }}
      />
    </>
  );
};
