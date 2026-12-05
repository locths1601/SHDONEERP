import React, { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BarChart3, X } from 'lucide-react';
import { Button } from '@/components/common/Button';
import { DatePicker } from '@/components/common/DatePicker';
import { EmptyState } from '@/components/common/EmptyState';
import { BlockSkeleton, QueryErrorState } from '@/components/common/QueryState';
import { cn } from '@/lib/utils';
import { BusinessUnitSelect, LegalEntitySelect } from '@/features/crm/components/CrmUi';
import { buildReconciliationView, formatPercent, getConsentSummaryMeta, type ReconciliationRowView } from '../helpers';
import { useConsentReconciliation } from '../hooks';
import type { ConsentReconciliationQuery } from '../types';
import { ConsentSummaryBadge, MiniTable, Panel, Td, Th } from './PrivacyUi';
import { useViewportFitHeight } from '@/hooks/useViewportFitHeight';

const BAR_TONE: Record<string, string> = {
  success: 'bg-emerald-500',
  warning: 'bg-amber-500',
  neutral: 'bg-slate-400 dark:bg-slate-500',
  danger: 'bg-rose-500',
  info: 'bg-sky-500',
  purple: 'bg-violet-500',
};

const Bar: React.FC<{ value: number; className?: string }> = ({ value, className }) => (
  <div className="h-1.5 w-full min-w-[60px] rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden" aria-hidden>
    <div className={cn('h-full rounded-full', className ?? 'bg-blue-500')} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
  </div>
);

/** Thanh xếp chồng 4 trạng thái của một nguồn. */
const StackBar: React.FC<{ r: ReconciliationRowView }> = ({ r }) => {
  const parts = [
    { k: 'Granted', v: r.grantedCount },
    { k: 'Partial', v: r.partialCount },
    { k: 'Unknown', v: r.unknownCount },
    { k: 'Withdrawn', v: r.withdrawnCount },
  ];
  const total = r.leadCount || 1;
  return (
    <div
      className="flex h-1.5 w-full min-w-[80px] rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
      title={parts.map((p) => `${getConsentSummaryMeta(p.k).label}: ${p.v}`).join(' · ')}
      aria-hidden
    >
      {parts.map((p) => (p.v > 0 ? <div key={p.k} className={BAR_TONE[getConsentSummaryMeta(p.k).tone]} style={{ width: `${(p.v / total) * 100}%` }} /> : null))}
    </div>
  );
};

/** Tab "Đối soát" — báo cáo đồng ý của lead theo trạng thái tổng hợp và theo nguồn (crm.consent.view). */
export const ReconciliationTab: React.FC = () => {
  // Rule 25 mục 4: chiều cao khung bảng đo theo chỗ còn lại của màn hình, không đoán hằng số.
  const viewportFit = useViewportFitHeight({ minHeight: 240 });
  const [params, setParams] = useSearchParams();
  const query: ConsentReconciliationQuery = useMemo(
    () => ({
      legalEntityId: params.get('rle') || null,
      businessUnitId: params.get('rbu') || null,
      fromDate: params.get('rf') || null,
      toDate: params.get('rt') || null,
    }),
    [params]
  );
  const q = useConsentReconciliation(query);
  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    setParams(next, { replace: true });
  };
  const hasFilters = Boolean(query.legalEntityId || query.businessUnitId || query.fromDate || query.toDate);
  const rangeError = query.fromDate && query.toDate && query.fromDate > query.toDate ? 'Từ ngày phải trước đến ngày' : null;

  const summary = useMemo(() => buildReconciliationView(q.data ?? [], 'ConsentSummary'), [q.data]);
  const sources = useMemo(() => buildReconciliationView(q.data ?? [], 'Source'), [q.data]);

  const toolbar = (
    <div className="flex items-center gap-1.5 flex-nowrap min-w-0 overflow-x-auto [scrollbar-width:thin] rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1.5 short:py-1">
      <LegalEntitySelect
        ariaLabel="Lọc theo pháp nhân"
        size="sm"
        value={query.legalEntityId}
        onChange={(v) => update({ rle: v || null, rbu: null })}
        isClearable
        placeholder="Mọi pháp nhân"
        containerClassName="w-44 lg:w-56 shrink-0"
      />
      <BusinessUnitSelect
        ariaLabel="Lọc theo khối / đơn vị kinh doanh"
        size="sm"
        legalEntityId={query.legalEntityId}
        value={query.businessUnitId}
        onChange={(v) => update({ rbu: v || null })}
        isClearable
        placeholder="Mọi khối"
        containerClassName="w-44 lg:w-56 shrink-0"
      />
      <DatePicker size="sm" value={query.fromDate} onChange={(v) => update({ rf: v || null })} placeholder="Từ ngày" isClearable containerClassName="w-36 shrink-0" />
      <DatePicker size="sm" value={query.toDate} onChange={(v) => update({ rt: v || null })} placeholder="Đến ngày" isClearable containerClassName="w-36 shrink-0" />
      {rangeError && <span className="text-xs text-rose-600 dark:text-rose-400 whitespace-nowrap shrink-0">{rangeError}</span>}
      {hasFilters && (
        <Button size="sm" variant="ghost" icon={X} onClick={() => update({ rle: null, rbu: null, rf: null, rt: null })} className="shrink-0" title="Xoá bộ lọc" aria-label="Xoá bộ lọc">
          <span className="hidden lg:inline">Xoá lọc</span>
        </Button>
      )}
    </div>
  );

  let body: React.ReactNode;
  if (q.isLoading) body = <BlockSkeleton blocks={2} />;
  else if (q.isError)
    body = (
      <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900">
        <QueryErrorState error={q.error} onRetry={() => q.refetch()} title="Không tải được báo cáo đối soát" />
      </div>
    );
  else if (summary.total === 0 && sources.total === 0)
    body = (
      <EmptyState
        icon={<BarChart3 className="w-6 h-6" />}
        title={hasFilters ? 'Không có lead trong phạm vi lọc' : 'Chưa có dữ liệu đối soát'}
        description={hasFilters ? 'Thử nới khoảng ngày hoặc bỏ lọc pháp nhân / khối.' : 'Báo cáo đếm lead theo trạng thái đồng ý tổng hợp và theo nguồn thu thập.'}
        action={
          hasFilters ? (
            <Button size="sm" variant="outline" onClick={() => update({ rle: null, rbu: null, rf: null, rt: null })}>
              Xoá bộ lọc
            </Button>
          ) : undefined
        }
      />
    );
  else
    body = (
      <div className={cn('grid grid-cols-1 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 min-w-0', q.isFetching && 'opacity-70 transition-opacity')}>
        <Panel
          title={<span title='"Chưa rõ" không bao giờ được coi là đồng ý — không liên lạc tiếp thị khi chưa có sự kiện Đồng ý.'>Theo trạng thái đồng ý</span>}
          meta={`${summary.total.toLocaleString('vi-VN')} lead`}>
          <MiniTable>
            <thead>
              <tr>
                <Th>Trạng thái</Th>
                <Th align="right">Số lead</Th>
                <Th align="right">Tỷ lệ</Th>
                <Th className="w-[30%]">
                  <span className="sr-only">Biểu đồ</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {summary.rows.map((r) => (
                <tr key={r.key}>
                  <Td>
                    <ConsentSummaryBadge summary={r.key} />
                  </Td>
                  <Td align="right">{r.leadCount.toLocaleString('vi-VN')}</Td>
                  <Td align="right">{formatPercent(r.share)}</Td>
                  <Td>
                    <Bar value={r.share} className={BAR_TONE[getConsentSummaryMeta(r.key).tone]} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </MiniTable>
        </Panel>
        <Panel title="Theo nguồn" meta={`${sources.rows.length} nguồn`}>
          <MiniTable containerRef={viewportFit.ref} style={viewportFit.style} className="overflow-y-auto">
            <thead>
              <tr>
                <Th>Nguồn</Th>
                <Th align="right">Lead</Th>
                <Th align="right">% tổng</Th>
                <Th align="right">Đồng ý đủ</Th>
                <Th align="right">Một phần</Th>
                <Th align="right">Chưa rõ</Th>
                <Th align="right">Đã rút</Th>
                <Th className="min-w-[100px]">
                  <span className="sr-only">Phân bố</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {sources.rows.length === 0 ? (
                <tr>
                  <Td colSpan={8} className="text-center text-xs text-slate-500 py-4">
                    Không có dữ liệu theo nguồn.
                  </Td>
                </tr>
              ) : (
                sources.rows.map((r) => (
                  <tr key={r.key || r.displayLabel}>
                    <Td className="max-w-[220px]">
                      <span className="block truncate" title={r.displayLabel}>
                        {r.displayLabel}
                      </span>
                    </Td>
                    <Td align="right">{r.leadCount.toLocaleString('vi-VN')}</Td>
                    <Td align="right">{formatPercent(r.share)}</Td>
                    <Td align="right">
                      {r.grantedCount.toLocaleString('vi-VN')} <span className="text-[11px] text-slate-400">({formatPercent(r.grantedRate)})</span>
                    </Td>
                    <Td align="right">{r.partialCount.toLocaleString('vi-VN')}</Td>
                    <Td align="right">{r.unknownCount.toLocaleString('vi-VN')}</Td>
                    <Td align="right">{r.withdrawnCount.toLocaleString('vi-VN')}</Td>
                    <Td>
                      <StackBar r={r} />
                    </Td>
                  </tr>
                ))
              )}
            </tbody>
          </MiniTable>
        </Panel>
      </div>
    );

  return (
    <div className="space-y-3 min-w-0">
      {toolbar}
      {body}
    </div>
  );
};
