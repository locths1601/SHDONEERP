import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Lock, RotateCcw, Save, SlidersHorizontal } from 'lucide-react';
import { PageContainer } from '@/components/common/PageContainer';
import { Button } from '@/components/common/Button';
import { TimePicker } from '@/components/common/TimePicker';
import { BlockSkeleton, MutationErrorBanner, QueryErrorState } from '@/components/common/QueryState';
import { EmptyState } from '@/components/common/EmptyState';
import { Switch } from '@/components/ui/switch';
import { FIELD_HELP, FORM_GRID, FORM_SECTION } from '@/lib/controlSize';
import { cn } from '@/lib/utils';
import {
  buildPreferencesRequest,
  effectivePref,
  groupPrefsByModule,
  isOverridden,
  isPrefLocked,
  moduleLabel,
  notificationErrorMessage,
  togglePref,
  validatePreferences,
} from '../helpers';
import { toastNotificationError, useNotificationPreferences, useSaveNotificationPreferences } from '../hooks';
import type { NotificationPreferenceRowDto, NotificationPreferencesDto } from '../types';
import { SeverityBadge } from '../components/NotificationUi';

const PrefCell: React.FC<{ row: NotificationPreferenceRowDto; channel: 'InApp' | 'Email'; onChange: (next: boolean) => void }> = ({ row, channel, onChange }) => {
  const locked = isPrefLocked(row, channel);
  const on = effectivePref(row, channel);
  const label = `${channel === 'InApp' ? 'Trong ứng dụng' : 'Email'} — ${row.name}`;
  return (
    <div className="inline-flex items-center gap-1.5" title={locked ? 'Thông báo bắt buộc — không tắt được' : undefined}>
      <Switch checked={on} disabled={locked} onCheckedChange={onChange} aria-label={label} />
      {locked && <Lock className="w-3 h-3 text-slate-400" aria-hidden />}
    </div>
  );
};

/**
 * SCR-NTF-01 — tùy chọn nhận thông báo `/notifications/preferences`: ma trận sự kiện × kênh (sự kiện bắt buộc bị khoá),
 * giờ yên lặng (chỉ hoãn email), giờ gửi bản tin hằng ngày.
 */
export const NotificationPreferencesPage: React.FC = () => {
  const navigate = useNavigate();
  const q = useNotificationPreferences();
  const save = useSaveNotificationPreferences();
  const [form, setForm] = useState<NotificationPreferencesDto | null>(null);
  const [baseline, setBaseline] = useState('');
  const [touched, setTouched] = useState(false);
  const [saveError, setSaveError] = useState<unknown>(null);

  useEffect(() => {
    if (q.data) {
      setForm(q.data);
      setBaseline(JSON.stringify(q.data));
      setTouched(false);
    }
  }, [q.data]);

  const groups = useMemo(() => groupPrefsByModule(form?.events ?? []), [form]);
  const dirty = form !== null && JSON.stringify(form) !== baseline;
  const errors = form ? validatePreferences(form) : {};
  const err = (k: string) => (touched ? errors[k] : undefined);
  const overriddenCount = (form?.events ?? []).filter(isOverridden).length;

  const patch = (p: Partial<NotificationPreferencesDto>) => setForm((f) => (f ? { ...f, ...p } : f));
  const patchRow = (code: string, ch: 'InApp' | 'Email', next: boolean) =>
    setForm((f) => (f ? { ...f, events: f.events.map((r) => (r.eventCode === code ? togglePref(r, ch, next) : r)) } : f));

  const submit = async () => {
    if (!form) return;
    setTouched(true);
    if (Object.keys(errors).length) return;
    setSaveError(null);
    try {
      await save.mutateAsync(buildPreferencesRequest(form));
    } catch (e) {
      const code = (e as { code?: string })?.code;
      if (code === 'NTF_MANDATORY' || code === 'VALIDATION_ERROR') setSaveError(e);
      else toastNotificationError(e, 'Không lưu được tùy chọn thông báo.');
    }
  };

  const actions = (
    <div className="flex items-center gap-2 lg:flex-nowrap">
      {dirty && <span className="hidden md:inline text-[11px] text-amber-700 dark:text-amber-300 whitespace-nowrap">Có thay đổi chưa lưu</span>}
      <Button size="sm" variant="ghost" icon={ArrowLeft} onClick={() => navigate('/notifications')} title="Về hộp thư" aria-label="Về hộp thư">
        <span className="hidden sm:inline">Hộp thư</span>
      </Button>
      <Button
        size="sm"
        variant="outline"
        icon={RotateCcw}
        disabled={!form || overriddenCount === 0}
        onClick={() => setForm((f) => (f ? { ...f, events: f.events.map((r) => ({ ...r, inApp: null, email: null })) } : f))}
        title="Đưa mọi sự kiện về kênh mặc định"
        aria-label="Khôi phục mặc định"
      >
        <span className="hidden lg:inline">Khôi phục mặc định</span>
      </Button>
      <Button size="sm" icon={Save} loading={save.isPending} disabled={!dirty} onClick={() => void submit()}>
        Lưu
      </Button>
    </div>
  );

  let body: React.ReactNode;
  if (q.isLoading || (!form && !q.isError)) body = <BlockSkeleton blocks={3} />;
  else if (q.isError || !form)
    body = (
      <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900">
        <QueryErrorState error={q.error} onRetry={() => void q.refetch()} title="Không tải được tùy chọn thông báo" />
      </div>
    );
  else
    body = (
      <div className="space-y-3">
        {saveError ? (
          <MutationErrorBanner error={{ ...(saveError as object), message: notificationErrorMessage(saveError) }} />
        ) : null}

        <section className={cn(FORM_SECTION, 'p-0 overflow-hidden')} aria-label="Kênh nhận theo sự kiện">
          <header className="flex items-center gap-2 px-4 py-2.5 short:py-2 border-b border-slate-200/80 dark:border-slate-800">
            <h3 className="text-[13px] font-semibold text-slate-800 dark:text-slate-100">Kênh nhận theo sự kiện</h3>
            <span className="text-xs text-slate-500 truncate">Mặc định theo cấu hình hệ thống; sự kiện bắt buộc không tắt được.</span>
          </header>
          {form.events.length === 0 ? (
            <EmptyState icon={<SlidersHorizontal className="w-6 h-6" />} title="Chưa có sự kiện thông báo nào đang bật" description="Quản trị viên bật sự kiện ở màn Sự kiện thông báo." />
          ) : (
            <div className="overflow-x-auto">
              <div className="relative min-w-full">
                <table className="w-full text-[13px] border-collapse">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/60 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      <th className="px-4 py-1.5 text-left border-b border-slate-200 dark:border-slate-700 min-w-[220px]">Sự kiện</th>
                      <th className="px-3 py-1.5 text-left border-b border-slate-200 dark:border-slate-700 whitespace-nowrap">Mức độ</th>
                      <th className="px-3 py-1.5 text-center border-b border-slate-200 dark:border-slate-700 whitespace-nowrap">Trong ứng dụng</th>
                      <th className="px-3 py-1.5 text-center border-b border-slate-200 dark:border-slate-700 whitespace-nowrap">Email</th>
                    </tr>
                  </thead>
                  <tbody>
                    {groups.map((g) => (
                      <React.Fragment key={g.module}>
                        <tr>
                          <td colSpan={4} className="px-4 py-1 bg-slate-50/60 dark:bg-slate-900 text-[11px] font-bold uppercase tracking-wide text-slate-500 border-b border-slate-100 dark:border-slate-800">
                            {moduleLabel(g.module)}
                          </td>
                        </tr>
                        {g.items.map((r) => (
                          <tr key={r.eventCode} className="border-b border-slate-100 dark:border-slate-800">
                            <td className="px-4 py-1.5">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="truncate text-slate-800 dark:text-slate-100" title={r.name}>
                                  {r.name}
                                </span>
                                {r.isMandatory && (
                                  <span className="inline-flex items-center gap-0.5 px-1.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300 shrink-0">
                                    <Lock className="w-2.5 h-2.5" /> Bắt buộc
                                  </span>
                                )}
                                {isOverridden(r) && <span className="text-[10px] text-blue-600 dark:text-sky-400 shrink-0">Đã tùy chỉnh</span>}
                              </div>
                              <div className="text-[11px] font-mono text-slate-500">{r.eventCode}</div>
                            </td>
                            <td className="px-3 py-1.5">
                              <SeverityBadge severity={r.severity} />
                            </td>
                            <td className="px-3 py-1.5 text-center">
                              <PrefCell row={r} channel="InApp" onChange={(v) => patchRow(r.eventCode, 'InApp', v)} />
                            </td>
                            <td className="px-3 py-1.5 text-center">
                              <PrefCell row={r} channel="Email" onChange={(v) => patchRow(r.eventCode, 'Email', v)} />
                            </td>
                          </tr>
                        ))}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <section className={FORM_SECTION} aria-label="Giờ yên lặng">
            <div>
              <h3 className="text-[13px] font-semibold text-slate-800 dark:text-slate-100">Giờ yên lặng</h3>
              <p className={FIELD_HELP + ' !mt-0.5'}>Trong khoảng này email được hoãn (gom vào bản tin); thông báo trong ứng dụng vẫn vào hộp thư. Để trống cả hai để tắt.</p>
            </div>
            <div className={`${FORM_GRID} grid-cols-2`}>
              <TimePicker label="Từ" value={form.quietHoursStart ?? ''} onChange={(v) => patch({ quietHoursStart: v || null })} isClearable error={err('quietHoursStart')} placeholder="22:00" />
              <TimePicker label="Đến" value={form.quietHoursEnd ?? ''} onChange={(v) => patch({ quietHoursEnd: v || null })} isClearable error={err('quietHoursEnd')} placeholder="07:00" />
            </div>
          </section>
          <section className={FORM_SECTION} aria-label="Bản tin hằng ngày">
            <label className="flex items-start gap-3 cursor-pointer">
              <Switch checked={form.digestEnabled} onCheckedChange={(v) => patch({ digestEnabled: v })} aria-label="Nhận bản tin hằng ngày" className="mt-0.5 shrink-0" />
              <span className="min-w-0">
                <span className="block text-[13px] font-semibold text-slate-800 dark:text-slate-100">Nhận bản tin hằng ngày</span>
                <span className={FIELD_HELP + ' !mt-0.5 block'}>Một email vào giờ gửi (mặc định 08:00) gom: thông báo kênh Bản tin, email bị hoãn do giờ yên lặng và thông báo chưa đọc 24 giờ qua.</span>
              </span>
            </label>
            <div className={`${FORM_GRID} grid-cols-2`}>
              <TimePicker label="Giờ gửi bản tin" value={form.digestTime} onChange={(v) => patch({ digestTime: v })} disabled={!form.digestEnabled} error={err('digestTime')} required />
            </div>
          </section>
        </div>
      </div>
    );

  return (
    <PageContainer
      compact
      title="Tùy chọn thông báo"
      subtitle="Chọn kênh nhận cho từng sự kiện, giờ yên lặng và giờ gửi bản tin hằng ngày."
      breadcrumbs={[{ label: 'Thông báo', href: '/notifications' }, { label: 'Tùy chọn' }]}
      actions={actions}
    >
      {body}
    </PageContainer>
  );
};
