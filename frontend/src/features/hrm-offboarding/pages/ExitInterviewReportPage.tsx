import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { BarChart3, ListChecks, RefreshCw, RotateCcw } from 'lucide-react';
import { Button, CustomSelect, DatePicker, EmptyState, PageContainer } from '@/components/common';
import { QueryErrorState } from '@/components/common/QueryState';
import { apiClient } from '@/lib/apiClient';
import { hrmSetupService } from '@/features/hrm-setup/services/hrmSetupService';
import { useUrlQueryState } from '@/hooks/useUrlState';
import { dmy, todayIso } from '../api';
import { useExitReport, type ExitReportCount, type ExitReportMetric, type ExitReportQuery } from '../exitInterviewApi';

const startOfYear = () => `${todayIso().slice(0, 4)}-01-01`;
const pct = (n?: number | null) => (n === null || n === undefined ? '—' : `${n.toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%`);
const REPORT_KEYS: Array<keyof ExitReportQuery & string> = ['from', 'to', 'legalEntityId', 'reasonGroupId'];

/**
 * HRM → Phân tích nghỉ việc (E5.3, thiết kế mục 6.4): số người nghỉ trong kỳ, tỷ lệ nghỉ đáng tiếc, tỷ lệ trả lời phiếu,
 * lý do (HR ghi nhận và nhân viên tự chọn), điểm hài lòng trung bình theo chỉ tiêu chuẩn — gộp được nhiều mẫu / phiên bản.
 */
export const ExitInterviewReportPage: React.FC = () => {
  const defaults = { from: startOfYear(), to: todayIso() };
  const [q, setQ] = useUrlQueryState<ExitReportQuery>(defaults, {}, REPORT_KEYS);
  const set = (patch: Partial<ExitReportQuery>) => setQ((x) => ({ ...x, ...patch }));
  const { data: legalEntities = [] } = useQuery({
    queryKey: ['lookup-legal-entities'],
    queryFn: async () => (await apiClient.get<Array<{ id: string; name: string }>>('/organization/legal-entities/lookup')) || [],
  });
  const { data: groups = [] } = useQuery({
    queryKey: ['hrm-setup', 'termination-reason-groups', 'report'],
    queryFn: () => hrmSetupService.list('termination-reason-groups', { includeInactive: false }),
    retry: false,
  });
  const { data: r, isLoading, isError, error, refetch, isFetching } = useExitReport(q);
  const s = r?.summary;
  const scale = r?.metrics.filter((m) => m.valueKind === 'Scale5') ?? [];
  const yesNo = r?.metrics.filter((m) => m.valueKind === 'YesNo') ?? [];
  const hasFilters = Boolean(q.legalEntityId || q.reasonGroupId || q.from !== defaults.from || q.to !== defaults.to);

  return (
    <PageContainer compact title="Phân tích nghỉ việc" subtitle="Theo ngày làm việc cuối trong kỳ; điểm hài lòng đọc theo chỉ tiêu chuẩn nên gộp được mọi mẫu phỏng vấn"
      headerMeta={r ? <span className="whitespace-nowrap text-xs tabular-nums text-slate-500 dark:text-slate-400">Kỳ {dmy(r.from)} – {dmy(r.to)}</span> : undefined}
      breadcrumbs={[{ label: 'Trang chủ', href: '/' }, { label: 'Nhân sự (HRM)', href: '/hrm' }, { label: 'Phân tích nghỉ việc' }]}>
      <div className="space-y-3 short:space-y-2.5">
        <div role="toolbar" aria-label="Bộ lọc phân tích nghỉ việc" className="flex min-w-0 items-center justify-between gap-2 py-0.5">
          <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto scrollbar-none">
            <div className="w-36 shrink-0"><DatePicker size="sm" value={q.from ?? ''} onChange={(v) => set({ from: v || undefined })} placeholder="Từ ngày" /></div>
            <div className="w-36 shrink-0"><DatePicker size="sm" value={q.to ?? ''} onChange={(v) => set({ to: v || undefined })} placeholder="Đến ngày" /></div>
            <div className="w-48 shrink-0">
              <CustomSelect size="sm" value={q.legalEntityId ?? ''} onChange={(v) => set({ legalEntityId: v || undefined })} ariaLabel="Pháp nhân" placeholder="Tất cả pháp nhân"
                options={[{ value: '', label: 'Tất cả pháp nhân' }, ...legalEntities.map((l) => ({ value: l.id, label: l.name }))]} />
            </div>
            <div className="w-48 shrink-0">
              <CustomSelect size="sm" value={q.reasonGroupId ?? ''} onChange={(v) => set({ reasonGroupId: v || undefined })} ariaLabel="Nhóm lý do" placeholder="Mọi nhóm lý do"
                options={[{ value: '', label: 'Mọi nhóm lý do' }, ...groups.map((g) => ({ value: g.id, label: g.name }))]} />
            </div>
            {hasFilters && (
              <Button variant="ghost" size="sm" className="shrink-0 gap-1" onClick={() => setQ(defaults)} title="Đưa bộ lọc về mặc định (từ đầu năm tới hôm nay, mọi pháp nhân)">
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Mặc định</span>
              </Button>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button asChild variant="outline" size="sm" className="gap-1">
              <Link to="/hrm/exit-interviews" title="Danh sách phiếu" aria-label="Danh sách phiếu">
                <ListChecks className="h-4 w-4" /><span className="hidden lg:inline">Danh sách phiếu</span>
              </Link>
            </Button>
            <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching} aria-label="Làm mới" title="Làm mới">
              <RefreshCw className={`h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} />
            </Button>
          </div>
        </div>

        {isLoading ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((i) => <div key={i} className="h-24 animate-pulse rounded-xl bg-slate-900/[0.06] dark:bg-white/[0.06]" />)}
          </div>
        ) : isError ? (
          <div className="glass-panel rounded-xl">
            <QueryErrorState error={error} onRetry={() => refetch()} title="Không tải được báo cáo phân tích nghỉ việc" />
          </div>
        ) : r && s ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {/* Rule 25 §6: dòng phụ chỉ hiện phần khác 0 — "0 từ chối · 0 miễn" không thành chữ */}
              <Kpi label="Số người nghỉ" value={s.leftCount.toLocaleString('vi-VN')} hint={s.voluntaryCount > 0 ? `${s.voluntaryCount} tự nguyện` : undefined} />
              <Kpi label="Tỷ lệ nghỉ đáng tiếc" value={pct(r.regrettableRate)} hint={s.regrettableCount > 0 ? `${s.regrettableCount} người` : undefined} tone={(r.regrettableRate ?? 0) >= 30 ? 'warn' : undefined} />
              <Kpi label="Tỷ lệ trả lời phiếu" value={pct(r.responseRate)} hint={`${s.interviewAnswered}/${Math.max(0, s.interviewRequired - s.interviewWaived)} phiếu cần trả lời`} />
              <Kpi
                label="Phiếu chưa xong"
                value={s.interviewOpen.toLocaleString('vi-VN')}
                hint={[s.interviewDeclined > 0 ? `${s.interviewDeclined} từ chối` : '', s.interviewWaived > 0 ? `${s.interviewWaived} miễn` : ''].filter(Boolean).join(' · ') || undefined}
              />
            </div>
            {s.leftCount === 0 ? (
              <div className="glass-panel rounded-xl">
                <EmptyState
                  icon={<BarChart3 className="h-6 w-6" />}
                  title="Chưa có dữ liệu nghỉ việc trong kỳ"
                  description="Không có nhân sự nào có ngày làm việc cuối thuộc khoảng thời gian và phạm vi đã chọn."
                  action={hasFilters ? <Button variant="outline" size="sm" onClick={() => setQ(defaults)}>Về đầu năm nay</Button> : undefined}
                />
              </div>
            ) : (
              <div className="grid gap-3 lg:grid-cols-2">
                <Panel title="Lý do nghỉ việc (HR ghi nhận)"><Bars rows={r.terminationReasons} /></Panel>
                <Panel title="Lý do chính — nhân viên tự chọn trong phiếu"><Bars rows={r.primaryReasons} empty="Chưa có phiếu nào được trả lời." /></Panel>
                <Panel title="Mức hài lòng trung bình (thang 1–5)"><ScaleBars rows={scale} /></Panel>
                <Panel title="Sẵn sàng quay lại / giới thiệu">
                  {yesNo.length === 0 ? <p className="text-sm text-slate-500">Chưa có chỉ tiêu Có/Không.</p> : (
                    <ul className="space-y-3">
                      {yesNo.map((m) => {
                        const rate = m.responses ? Math.round((100 * m.yesCount) / m.responses) : null;
                        return (
                          <li key={m.code}>
                            <div className="flex justify-between text-sm"><span className="text-slate-700 dark:text-slate-200">{m.name}</span>
                              <span className="tabular-nums font-medium">{rate === null ? '—' : `${rate}% Có`} <span className="text-xs font-normal text-slate-500">({m.responses} trả lời)</span></span></div>
                            <Meter value={rate ?? 0} max={100} tone="emerald" />
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </Panel>
                <Panel title="Theo nhóm lý do"><Bars rows={r.reasonGroups} /></Panel>
              </div>
            )}
          </>
        ) : null}
      </div>
    </PageContainer>
  );
};

const Kpi: React.FC<{ label: string; value: string; hint?: string; tone?: 'warn' }> = ({ label, value, hint, tone }) => (
  <div className={`glass-panel rounded-xl p-4 short:p-3 ${tone === 'warn' ? 'ring-1 ring-inset ring-amber-400/60 dark:ring-amber-700/70' : ''}`}>
    <p className="text-xs text-slate-500 dark:text-slate-400">{label}</p>
    <p className={`mt-1 text-2xl short:text-xl font-semibold tabular-nums ${tone === 'warn' ? 'text-amber-700 dark:text-amber-400' : 'text-slate-900 dark:text-slate-100'}`}>{value}</p>
    {hint && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{hint}</p>}
  </div>
);

const Panel: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section className="glass-panel rounded-xl p-4">
    <h2 className="mb-3 text-sm font-semibold text-slate-800 dark:text-slate-100">{title}</h2>
    {children}
  </section>
);

const Meter: React.FC<{ value: number; max: number; tone?: 'blue' | 'rose' | 'emerald' }> = ({ value, max, tone = 'blue' }) => {
  const fill = tone === 'rose' ? 'bg-rose-500' : tone === 'emerald' ? 'bg-emerald-500' : 'bg-blue-600 dark:bg-sky-500';
  return (
    <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-900/[0.07] dark:bg-white/10" role="presentation">
      <div className={`h-full rounded-full ${fill}`} style={{ width: `${max > 0 ? Math.min(100, (100 * value) / max) : 0}%` }} />
    </div>
  );
};

const Bars: React.FC<{ rows: ExitReportCount[]; empty?: string }> = ({ rows, empty = 'Không có dữ liệu.' }) => {
  if (rows.length === 0) return <p className="text-sm text-slate-500 dark:text-slate-400">{empty}</p>;
  const max = Math.max(...rows.map((x) => x.count));
  const total = rows.reduce((a, x) => a + x.count, 0);
  return (
    <ul className="space-y-2.5">
      {rows.slice(0, 10).map((x) => (
        <li key={`${x.code}-${x.label}`}>
          <div className="flex justify-between gap-3 text-sm">
            <span className="min-w-0 truncate text-slate-700 dark:text-slate-200" title={x.label}>{x.label}</span>
            <span className="shrink-0 tabular-nums font-medium">{x.count} <span className="text-xs font-normal text-slate-500">({Math.round((100 * x.count) / total)}%)</span></span>
          </div>
          <Meter value={x.count} max={max} />
        </li>
      ))}
    </ul>
  );
};

const ScaleBars: React.FC<{ rows: ExitReportMetric[] }> = ({ rows }) => {
  if (rows.length === 0 || rows.every((m) => !m.responses)) return <p className="text-sm text-slate-500 dark:text-slate-400">Chưa có phiếu nào được trả lời.</p>;
  return (
    <ul className="space-y-2.5">
      {rows.map((m) => {
        const low = m.average !== null && m.average !== undefined && m.average < 3;
        return (
          <li key={m.code}>
            <div className="flex justify-between gap-3 text-sm">
              <span className="min-w-0 truncate text-slate-700 dark:text-slate-200">{m.name}</span>
              <span className={`shrink-0 tabular-nums font-medium ${low ? 'text-rose-600 dark:text-rose-400' : ''}`}>
                {m.average === null || m.average === undefined ? '—' : m.average.toLocaleString('vi-VN', { maximumFractionDigits: 2 })}
                <span className="text-xs font-normal text-slate-500"> /5 ({m.responses})</span>
              </span>
            </div>
            <Meter value={m.average ?? 0} max={5} tone={low ? 'rose' : 'blue'} />
          </li>
        );
      })}
    </ul>
  );
};
