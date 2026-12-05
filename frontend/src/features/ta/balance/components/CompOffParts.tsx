import React, { useMemo } from 'react';
import { History } from 'lucide-react';
import { StatusBadge } from '@/components/common';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { cn } from '@/lib/utils';
import { formatDateVi } from '../../shared';
import { COMP_OFF_WARN_DAYS } from '../constants';
import type { TaCompOffBalanceRow, TaCompOffEntry } from '../types';
import { COMP_OFF_EXPIRY_LABELS, COMP_OFF_SOURCE_LABELS, formatCompOffMinutes, formatSignedCompOffMinutes } from '../utils/compOff';

/** Tooltip của các số sổ nghỉ bù — giải thích một lần ở tiêu đề cột / ô tổng (rule 25). */
export const COMP_OFF_HINTS = {
  earned: 'Tổng phút OT chọn nghỉ bù, đã nhân hệ số mức OT (90 phút OT 150 % → 135 phút). Phần này không trả lương OT.',
  used: 'Phút đã dùng qua đơn nghỉ bù đã duyệt và đã được tính công.',
  adjusted: 'Tổng điều chỉnh tay của Phòng Nhân sự (+ / −).',
  balance: 'Số dư = tổng mọi dòng sổ.',
  pending: 'Đơn nghỉ bù đang chờ duyệt, hoặc đã duyệt mà tính công chưa ghi vào sổ — đang giữ chỗ.',
  available: 'Còn xin được = số dư − giữ chỗ.',
  expiring: `Phút còn lại của các dòng hết hạn trong ${COMP_OFF_WARN_DAYS} ngày tới hoặc đã quá hạn. Hệ thống chỉ cảnh báo, không tự trừ.`,
} as const;

/** Ô phút trong lưới: căn phải, số đều; 0 hiện mờ. */
export const MinutesCell: React.FC<{ value: number; strong?: boolean; className?: string; title?: string; signed?: boolean; testId?: string }> = ({
  value,
  strong,
  className,
  title,
  signed,
  testId,
}) => (
  <span
    data-testid={testId}
    title={title}
    className={cn(
      'block whitespace-nowrap text-right font-mono text-xs tabular-nums',
      value === 0 ? 'text-slate-400 dark:text-slate-500' : value < 0 ? 'text-rose-700 dark:text-rose-400' : 'text-slate-800 dark:text-slate-100',
      strong && value !== 0 && 'font-semibold',
      className
    )}
  >
    {signed ? formatSignedCompOffMinutes(value) : formatCompOffMinutes(value)}
  </span>
);

/** Cảnh báo hạn của một nhân viên: quá hạn (đỏ) trước, sắp hết hạn (hổ phách) sau — là TRẠNG THÁI nên có nhãn màu. */
export const ExpiryWarning: React.FC<{ row: Pick<TaCompOffBalanceRow, 'expiredMinutes' | 'expiringSoonMinutes' | 'nextExpireDate'> }> = ({ row }) => {
  if (row.expiredMinutes <= 0 && row.expiringSoonMinutes <= 0)
    return row.nextExpireDate ? (
      <span className="block truncate text-xs text-slate-500 dark:text-slate-400" title="Ngày hết hạn gần nhất của phần còn lại">
        Hạn {formatDateVi(row.nextExpireDate)}
      </span>
    ) : (
      <span className="text-xs text-slate-400 dark:text-slate-500">—</span>
    );
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-1" title={COMP_OFF_HINTS.expiring}>
      {row.expiredMinutes > 0 && <StatusBadge status="Expired" label={`Quá hạn ${formatCompOffMinutes(row.expiredMinutes)}`} tone="danger" size="sm" />}
      {row.expiringSoonMinutes > 0 && (
        <StatusBadge status="ExpiringSoon" label={`Sắp hết hạn ${formatCompOffMinutes(row.expiringSoonMinutes)}`} tone="warning" size="sm" />
      )}
    </span>
  );
};

const SUMMARY_TILES: Array<{ key: keyof TaCompOffBalanceRow; label: string; hint: string; strong?: boolean }> = [
  { key: 'earnedMinutes', label: 'Phát sinh', hint: COMP_OFF_HINTS.earned },
  { key: 'usedMinutes', label: 'Đã dùng', hint: COMP_OFF_HINTS.used },
  { key: 'adjustedMinutes', label: 'Điều chỉnh', hint: COMP_OFF_HINTS.adjusted },
  { key: 'balanceMinutes', label: 'Số dư', hint: COMP_OFF_HINTS.balance },
  { key: 'pendingMinutes', label: 'Giữ chỗ', hint: COMP_OFF_HINTS.pending },
  { key: 'availableMinutes', label: 'Còn xin được', hint: COMP_OFF_HINTS.available, strong: true },
];

/** Dải tổng của một sổ: 6 ô số + cảnh báo hạn. Co thành 2 / 3 cột trên màn hẹp. */
export const CompOffSummary: React.FC<{ summary: TaCompOffBalanceRow }> = ({ summary }) => (
  <div className="space-y-2">
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
      {SUMMARY_TILES.map((t) => {
        const value = summary[t.key] as number;
        return (
          <div
            key={t.key}
            title={t.hint}
            className={cn(
              'min-w-0 rounded-md border px-3 py-2 short:py-1.5',
              t.strong ? 'border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/40' : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900'
            )}
          >
            <dt className="truncate text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">{t.label}</dt>
            <dd
              data-testid={`comp-off-summary-${t.key}`}
              className={cn(
                'truncate font-mono text-sm tabular-nums',
                value < 0 ? 'text-rose-700 dark:text-rose-400' : t.strong ? 'font-semibold text-emerald-700 dark:text-emerald-400' : 'text-slate-900 dark:text-slate-100'
              )}
            >
              {formatCompOffMinutes(value)}
            </dd>
          </div>
        );
      })}
    </dl>
    {(summary.expiredMinutes > 0 || summary.expiringSoonMinutes > 0) && (
      <div className="flex min-w-0 items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
        <ExpiryWarning row={summary} />
        <span className="min-w-0 truncate" title={COMP_OFF_HINTS.expiring}>
          Chỉ cảnh báo — hệ thống không tự trừ phút quá hạn.
        </span>
      </div>
    )}
  </div>
);

type EntryGridRow = TaCompOffEntry & { id: string };

/** Các dòng sổ, mới nhất trước (thứ tự của stored procedure). `showAuthor` = cột người điều chỉnh (chỉ màn HR). */
export const CompOffEntriesGrid: React.FC<{ entries: TaCompOffEntry[]; showAuthor?: boolean; gridStorageKey: string; emptyDescription: string }> = ({
  entries,
  showAuthor,
  gridStorageKey,
  emptyDescription,
}) => {
  const columns = useMemo<Column<EntryGridRow>[]>(
    () => ([
      {
        key: 'entryDate',
        header: 'Ngày',
        width: '104px',
        sortable: false,
        accessorFn: (r) => r.entryDate,
        render: (r) => <span className="text-xs tabular-nums text-slate-700 dark:text-slate-200">{formatDateVi(r.entryDate)}</span>,
      },
      {
        key: 'source',
        header: 'Nguồn',
        minWidth: '180px',
        sortable: false,
        accessorFn: (r) => COMP_OFF_SOURCE_LABELS[r.sourceType] ?? r.sourceType,
        render: (r) => {
          const detail = r.sourceType === 'LeaveUse' ? r.leaveTypeName : r.note;
          return (
            <span className="flex min-w-0 flex-col">
              <span className="text-xs font-medium text-slate-800 dark:text-slate-100">{COMP_OFF_SOURCE_LABELS[r.sourceType] ?? r.sourceType}</span>
              {detail && (
                <span className="truncate text-[11px] text-slate-500 dark:text-slate-400" title={detail}>
                  {detail}
                </span>
              )}
            </span>
          );
        },
      },
      {
        key: 'minutes',
        header: 'Số phút',
        width: '130px',
        align: 'right',
        sortable: false,
        accessorFn: (r) => r.minutes,
        render: (r) => <MinutesCell value={r.minutes} signed strong testId={`comp-off-entry-${r.id}`} />,
      },
      {
        key: 'remaining',
        header: 'Còn lại',
        width: '120px',
        align: 'right',
        sortable: false,
        accessorFn: (r) => r.remainingMinutes,
        render: (r) => (r.minutes > 0 ? <MinutesCell value={r.remainingMinutes} title="Phần còn lại của dòng này (dùng trước hết hạn trước)" /> : <span className="block text-right text-xs text-slate-400 dark:text-slate-500">—</span>),
      },
      {
        key: 'expireDate',
        header: 'Hạn dùng',
        width: '170px',
        sortable: false,
        accessorFn: (r) => r.expireDate ?? '',
        render: (r) =>
          r.minutes <= 0 ? (
            <span className="text-xs text-slate-400 dark:text-slate-500">—</span>
          ) : (
            <span className="flex min-w-0 items-center gap-1.5">
              <span className="text-xs tabular-nums text-slate-700 dark:text-slate-200">{r.expireDate ? formatDateVi(r.expireDate) : 'Không hạn'}</span>
              {r.expiryState && (
                <StatusBadge status={r.expiryState} label={COMP_OFF_EXPIRY_LABELS[r.expiryState]} tone={r.expiryState === 'Expired' ? 'danger' : 'warning'} size="sm" />
              )}
            </span>
          ),
      },
      {
        key: 'author',
        header: 'Người điều chỉnh',
        minWidth: '150px',
        sortable: false,
        accessorFn: (r) => r.createdByName ?? '',
        render: (r) =>
          r.sourceType === 'Adjust' && r.createdByName ? (
            <span className="block truncate text-xs text-slate-700 dark:text-slate-200" title={r.createdByName}>
              {r.createdByName}
            </span>
          ) : (
            <span className="text-xs text-slate-400 dark:text-slate-500">{r.sourceType === 'Adjust' ? '—' : 'Tính công'}</span>
          ),
      },
    ] satisfies Column<EntryGridRow>[]).filter((c) => showAuthor || c.key !== 'author'),
    [showAuthor]
  );
  const rows = useMemo<EntryGridRow[]>(() => entries.map((e) => ({ ...e })), [entries]);

  return (
    <DataGrid
      columns={columns}
      data={rows}
      rowKey={(r) => r.id}
      density="compact"
      stickyHeader
      enableToolbar={false}
      gridStorageKey={gridStorageKey}
      emptyIcon={<History className="h-6 w-6" />}
      emptyTitle="Sổ chưa có dòng nào"
      emptyDescription={emptyDescription}
    />
  );
};
