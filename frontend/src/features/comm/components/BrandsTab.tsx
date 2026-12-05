import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, BadgeCheck, ChevronDown, Plus, X } from 'lucide-react';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { Button } from '@/components/common/Button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useCommBrands, useUnmatchedBrandCodes } from '../hooks';
import type { CommBrandDto } from '../types';
import { ActiveBadge } from './CommUi';
import { BrandDrawer } from './BrandDrawer';

type BrandRow = CommBrandDto & { id: string };

const DISMISS_KEY = 'shd_comm_unmatched_dismissed';
const readDismissed = (): string => {
  try {
    return sessionStorage.getItem(DISMISS_KEY) ?? '';
  } catch {
    return '';
  }
};

/** Banner (đóng được, 1 dòng ở màn thấp): mã thương hiệu cũ đang dùng trên lead / cơ hội / sổ đồng ý nhưng chưa có trong danh mục. */
const UnmatchedBanner: React.FC<{ canCreate: boolean; onCreate: (code: string) => void }> = ({ canCreate, onCreate }) => {
  const q = useUnmatchedBrandCodes();
  const rows = q.data ?? [];
  const signature = rows.map((r) => r.brandCode).join(',');
  const [dismissed, setDismissed] = useState(readDismissed);
  if (!rows.length || dismissed === signature) return null;
  const summary = `${rows.length} mã thương hiệu đang dùng trên dữ liệu cũ chưa có trong danh mục: ${rows.map((r) => r.brandCode).join(', ')}`;
  return (
    <div role="status" className="mb-2 flex items-center gap-2 rounded-md border border-amber-300 dark:border-amber-800 bg-amber-50/90 dark:bg-amber-950/40 px-3 py-1.5 short:py-1 min-w-0">
      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
      <span className="text-xs text-amber-900 dark:text-amber-200 min-w-0 flex-1 truncate max-sm:whitespace-normal max-sm:line-clamp-2" title={summary + '. Không chặn đọc; lead / cơ hội mới phải chọn mã có trong danh mục.'}>
        {summary}
      </span>
      <Popover>
        <PopoverTrigger asChild>
          <button type="button" className="inline-flex items-center gap-1 h-[23px] px-2 rounded-md text-xs font-medium text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/40 shrink-0">
            Chi tiết <ChevronDown className="w-3.5 h-3.5" />
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-[min(92vw,420px)] p-0">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
              <tr>
                <th className="text-left font-medium px-3 py-1.5">Mã</th>
                <th className="text-right font-medium px-2 py-1.5">Lead</th>
                <th className="text-right font-medium px-2 py-1.5">Cơ hội</th>
                <th className="text-right font-medium px-2 py-1.5">Đồng ý</th>
                {canCreate && <th className="px-2" />}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rows.map((r) => (
                <tr key={r.brandCode}>
                  <td className="px-3 py-1.5 font-mono">{r.brandCode}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{r.leadCount}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{r.opportunityCount}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{r.consentCount}</td>
                  {canCreate && (
                    <td className="px-2 py-1 text-right">
                      <button type="button" onClick={() => onCreate(r.brandCode)} className="text-blue-700 dark:text-sky-300 hover:underline whitespace-nowrap">
                        Thêm vào danh mục
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="px-3 py-2 text-[11px] text-slate-500 border-t border-slate-100 dark:border-slate-800">Dữ liệu cũ không bị chặn đọc. Tạo thương hiệu cùng mã để khớp lại.</p>
        </PopoverContent>
      </Popover>
      <button
        type="button"
        aria-label="Ẩn cảnh báo"
        title="Ẩn cảnh báo (đến khi danh sách mã thay đổi)"
        onClick={() => {
          setDismissed(signature);
          try {
            sessionStorage.setItem(DISMISS_KEY, signature);
          } catch {
            /* bỏ qua */
          }
        }}
        className="p-1 rounded text-amber-700 hover:bg-amber-100 dark:hover:bg-amber-900/40 shrink-0"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};

/** Tab "Thương hiệu" (comm.brand.manage): danh mục Comm_Brands + cảnh báo mã cũ chưa khớp. Thương hiệu đang mở: ?brandId=. */
export const BrandsTab: React.FC<{ canManage: boolean }> = ({ canManage }) => {
  const [params, setParams] = useSearchParams();
  const openId = params.get('brandId');
  const [creating, setCreating] = useState<null | { code: string }>(null);
  const q = useCommBrands();

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    setParams(next, { replace: true });
  };

  const rows: BrandRow[] = (q.data ?? [])
    .map((b) => ({ ...b, id: b.id ?? b.code }))
    .sort((a, b) => Number(b.isActive) - Number(a.isActive) || a.code.localeCompare(b.code));
  const open = openId ? rows.find((r) => r.id === openId) ?? null : null;

  const columns: Column<BrandRow>[] = [
    { key: 'code', header: 'Mã', stickyLeft: true, minWidth: '150px', accessorFn: (b) => b.code, render: (b) => <button type="button" title={`Mở ${b.code}`} className="font-mono text-[13px] font-medium truncate text-blue-700 dark:text-sky-300 hover:underline text-left">{b.code}</button> },
    { key: 'name', header: 'Tên thương hiệu', minWidth: '200px', accessorFn: (b) => b.name, render: (b) => <span className="text-[13px] truncate block" title={b.name}>{b.name}</span> },
    {
      key: 'le',
      header: 'Pháp nhân',
      minWidth: '200px',
      groupable: true,
      accessorFn: (b) => b.legalEntityName ?? '',
      render: (b) => <span className="text-[13px] truncate block" title={b.legalEntityName ?? ''}>{b.legalEntityName ?? '—'}</span>,
    },
    {
      key: 'sms',
      header: 'Chữ ký SMS',
      width: '150px',
      accessorFn: (b) => b.smsSignature ?? '',
      render: (b) => (b.smsSignature ? <span className="text-[13px] truncate block">{b.smsSignature}</span> : <span className="text-slate-400">—</span>),
    },
    {
      key: 'footer',
      header: 'Footer email',
      width: '120px',
      accessorFn: (b) => (b.emailFooterHtml ? 'Có' : 'Chưa có'),
      render: (b) => (b.emailFooterHtml ? <span className="text-[13px] text-emerald-700 dark:text-emerald-300">Có</span> : <span className="text-[13px] text-amber-700 dark:text-amber-300">Chưa có</span>),
    },
    { key: 'ids', header: 'Danh tính gửi', width: '120px', align: 'right', filterType: 'number', accessorFn: (b) => b.senderIdentityCount ?? 0, render: (b) => <span className="tabular-nums text-[13px]">{b.senderIdentityCount ?? 0}</span> },
    { key: 'tpl', header: 'Mẫu tin', width: '100px', align: 'right', filterType: 'number', accessorFn: (b) => b.templateCount ?? 0, render: (b) => <span className="tabular-nums text-[13px]">{b.templateCount ?? 0}</span> },
    { key: 'lead', header: 'Lead', width: '100px', align: 'right', filterType: 'number', accessorFn: (b) => b.leadCount ?? 0, render: (b) => <span className="tabular-nums text-[13px]">{(b.leadCount ?? 0).toLocaleString('vi-VN')}</span> },
    {
      key: 'status',
      header: 'Trạng thái',
      width: '120px',
      filterType: 'enum',
      groupable: true,
      accessorFn: (b) => (b.isActive ? 'Đang dùng' : 'Ngừng'),
      render: (b) => <ActiveBadge active={b.isActive} />,
    },
  ];

  const drawerBrand: CommBrandDto | null = creating ? { code: creating.code, name: '', legalEntityId: '', isActive: true } : open;

  return (
    <>
      {canManage && <UnmatchedBanner canCreate={canManage} onCreate={(code) => setCreating({ code })} />}
      <DataGrid<BrandRow>
        gridStorageKey="comm_brands"
        columns={columns}
        data={rows}
        rowKey={(b) => b.id}
        isLoading={q.isLoading}
        isError={q.isError}
        error={q.error}
        onRetry={() => void q.refetch()}
        errorTitle="Không tải được thương hiệu"
        pageSize={50}
        defaultRowHeight="normal"
        onRowClick={(b) => update({ brandId: b.id })}
        activeRowKey={openId}
        rowHighlight={(b) => (!b.isActive ? { className: 'opacity-60' } : null)}
        toolbarExtraRight={
          canManage ? (
            <Button size="sm" icon={Plus} onClick={() => setCreating({ code: '' })} title="Thêm thương hiệu" aria-label="Thêm thương hiệu">
              <span className="hidden sm:inline">Thêm thương hiệu</span>
            </Button>
          ) : undefined
        }
        emptyIcon={<BadgeCheck className="w-6 h-6" />}
        emptyTitle="Chưa có thương hiệu"
        emptyDescription="Khi danh mục còn trống, mã thương hiệu trên lead / cơ hội chưa bị kiểm. Thêm thương hiệu để chuẩn hoá và gắn footer pháp lý cho email."
        emptyAction={
          canManage ? (
            <Button size="sm" icon={Plus} onClick={() => setCreating({ code: '' })}>
              Thêm thương hiệu
            </Button>
          ) : undefined
        }
      />
      <BrandDrawer
        isOpen={Boolean(creating) || Boolean(open)}
        brand={drawerBrand && creating ? { ...drawerBrand, id: null } : drawerBrand}
        canEdit={canManage}
        onClose={() => {
          setCreating(null);
          update({ brandId: null });
        }}
      />
    </>
  );
};
