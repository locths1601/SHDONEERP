import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download } from 'lucide-react';
import { BaseDataGrid, type DataGridColumn } from '@/components/common/datagrid/index';
import { Button, CustomSelect } from '@/components/common';
import { hrmMoney } from '@/lib/hrmFormat';
import { useAuthStore } from '@/stores/authStore';
import { todayVn } from '../../calendar/calendarUi';
import { useExportStationeryIssueReport, useStationeryIssueReport } from '../hooks/useStationery';
import { qty, STATIONERY_PERMISSIONS } from '../stationeryUi';
import type { StationeryIssueReportRow, StationeryLegalEntityOption } from '../types';

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const addMonths = (month: string, n: number) => {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};
const monthLabel = (month: string) => `${month.slice(5, 7)}/${month.slice(0, 4)}`;
const monthsBetween = (from: string, to: string) => (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5, 7)) - Number(from.slice(5, 7));

/**
 * HC-V06 — Báo cáo cấp phát VPP: số lượng thực cấp theo tháng × phòng ban (của người lập, tại ngày cấp) × mặt hàng,
 * trong kho của một pháp nhân, tối đa 12 tháng. Pháp nhân và khoảng tháng nằm trên URL. Xuất Excel cần eoffice.stationery.export.
 */
export function ReportPanel({ legalEntities }: { legalEntities: StationeryLegalEntityOption[] }) {
  const [params, setParams] = useSearchParams();
  const canExport = useAuthStore((s) => s.hasPermission(STATIONERY_PERMISSIONS.export));
  const thisMonth = todayVn().slice(0, 7);
  const monthOptions = useMemo(
    () => Array.from({ length: 24 }, (_, i) => addMonths(thisMonth, -i)).map((m) => ({ value: m, label: monthLabel(m) })),
    [thisMonth],
  );

  const le = legalEntities.find((l) => l.id === params.get('le')) ?? legalEntities.find((l) => l.isHome) ?? legalEntities[0];
  const fromParam = params.get('from') ?? '';
  const toParam = params.get('to') ?? '';
  const to = MONTH_RE.test(toParam) ? toParam : thisMonth;
  const from = MONTH_RE.test(fromParam) ? fromParam : addMonths(to, -2);
  const rangeError = from > to ? 'Tháng bắt đầu phải trước tháng kết thúc.' : monthsBetween(from, to) >= 12 ? 'Báo cáo tối đa 12 tháng.' : null;
  const query = le && !rangeError ? { legalEntityId: le.id, fromMonth: from, toMonth: to } : null;

  const report = useStationeryIssueReport(query);
  const exporter = useExportStationeryIssueReport();
  const rows = report.data ?? [];
  const totalQty = rows.reduce((s, r) => s + r.quantity, 0);
  const totalAmount = rows.reduce((s, r) => s + r.amount, 0);

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (!v) next.delete(k);
      else next.set(k, v);
    }
    setParams(next, { replace: true });
  };

  const columns = useMemo<DataGridColumn<StationeryIssueReportRow>[]>(
    () => [
      { id: 'month', header: 'Tháng', accessorKey: 'month', width: 90, cell: ({ row }) => <span className="tabular-nums">{monthLabel(row.month)}</span> },
      { id: 'orgUnitName', header: 'Phòng ban', accessorFn: (r) => r.orgUnitName ?? '', minWidth: 180,
        cell: ({ row }) => row.orgUnitName ? <span className="truncate" title={row.orgUnitName}>{row.orgUnitName}</span>
          : <span className="text-xs text-muted-foreground" title="Người lập chưa có hồ sơ nhân sự hoặc chưa gán đơn vị tại ngày cấp">Chưa xác định</span> },
      { id: 'itemCode', header: 'Mã hàng', accessorKey: 'itemCode', width: 130, cell: ({ row }) => <span className="font-mono text-xs font-semibold">{row.itemCode}</span> },
      { id: 'itemName', header: 'Tên hàng', accessorKey: 'itemName', minWidth: 200, cell: ({ row }) => <span className="truncate" title={row.itemName}>{row.itemName}</span> },
      { id: 'unit', header: 'ĐVT', accessorKey: 'unit', width: 80 },
      { id: 'quantity', header: 'SL cấp', accessorKey: 'quantity', width: 90, align: 'right', cell: ({ row }) => <span className="tabular-nums font-semibold">{qty(row.quantity)}</span> },
      { id: 'amount', header: 'Giá trị', accessorKey: 'amount', width: 130, align: 'right',
        cell: ({ row }) => <span className="tabular-nums" title="Theo đơn giá lúc cấp (phiếu cấp trước 15/12/2026: đơn giá hiện tại)">{hrmMoney(row.amount)}</span> },
      { id: 'requestCount', header: 'Số đề nghị', accessorKey: 'requestCount', width: 100, align: 'right', cell: ({ row }) => <span className="tabular-nums">{row.requestCount}</span> },
    ],
    [],
  );

  return (
    <BaseDataGrid<StationeryIssueReportRow>
      data={rows}
      columns={columns}
      keyExtractor={(r) => `${r.month}|${r.orgUnitName ?? ''}|${r.itemId}`}
      gridStorageKey="eoffice_stationery_issue_report"
      defaultRowHeight="normal"
      enablePagination={false}
      hideToolbarSearch
      loading={report.isLoading}
      isError={report.isError || !!rangeError}
      errorMessage={rangeError ?? (report.error as { message?: string } | null)?.message ?? 'Không tải được báo cáo.'}
      onRetry={() => report.refetch()}
      onRefresh={() => report.refetch()}
      emptyText={`Không có lượt cấp phát nào từ ${monthLabel(from)} đến ${monthLabel(to)}.`}
      fitViewport
      className="min-h-[360px] short:min-h-[240px]"
      toolbarExtraLeft={
        <div className="flex min-w-0 items-center gap-2">
          {legalEntities.length > 1 && (
            <CustomSelect size="sm" ariaLabel="Pháp nhân" containerClassName="w-24 shrink-0 sm:w-52" value={le?.id ?? ''}
              onChange={(v) => update({ le: v || null })} options={legalEntities.map((l) => ({ value: l.id, label: l.name }))} />
          )}
          <CustomSelect size="sm" ariaLabel="Từ tháng" containerClassName="w-[92px] shrink-0 sm:w-28" value={from}
            onChange={(v) => update({ from: v || null })} options={monthOptions} />
          <span className="shrink-0 text-xs text-muted-foreground" aria-hidden>–</span>
          <CustomSelect size="sm" ariaLabel="Đến tháng" containerClassName="w-[92px] shrink-0 sm:w-28" value={to}
            onChange={(v) => update({ to: v || null })} options={monthOptions} />
        </div>
      }
      toolbarExtraRight={
        canExport ? (
          <Button size="sm" variant="outline" className="shrink-0" disabled={!query || exporter.isPending} isLoading={exporter.isPending}
            onClick={() => query && exporter.mutate(query)} aria-label="Xuất Excel" title="Xuất Excel">
            <Download className="h-3.5 w-3.5 sm:mr-1" />
            <span className="hidden sm:inline">Xuất Excel</span>
          </Button>
        ) : undefined
      }
      footerSummary={() => (
        <div className="flex w-full items-center justify-end gap-4 px-3 text-xs tabular-nums">
          <span>{rows.length} dòng</span>
          <span>Tổng SL cấp: <strong>{qty(totalQty)}</strong></span>
          <span title="Theo đơn giá lúc cấp (phiếu cấp trước 15/12/2026: đơn giá hiện tại)">Giá trị: <strong>{hrmMoney(totalAmount)}</strong></span>
        </div>
      )}
    />
  );
}
