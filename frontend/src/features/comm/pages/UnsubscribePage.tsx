import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { CheckCircle2, Clock4, Link2Off, Loader2, MailX, RotateCcw } from 'lucide-react';
import { Button } from '@/components/common/Button';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';
import { formatDateTimeVi } from '@/features/crm/crmHelpers';
import { defaultPurposeSelection, unsubscribeView } from '../hubHelpers';
import { useConfirmUnsubscribe, usePublicUnsubscribe } from '../hooks';

const Shell: React.FC<{ brand?: string | null; children: React.ReactNode }> = ({ brand, children }) => (
  <div className="min-h-dvh w-full bg-slate-50 dark:bg-slate-950 flex items-start sm:items-center justify-center px-4 py-8 sm:py-12">
    <main className="w-full max-w-md">
      <p className="mb-3 text-center text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">{brand || 'Quản lý nhận tin'}</p>
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm p-5 sm:p-6">{children}</div>
      <p className="mt-4 text-center text-[11px] text-slate-400">Trang này không yêu cầu đăng nhập. Liên kết chỉ dùng được một lần.</p>
    </main>
  </div>
);

const StateBlock: React.FC<{ icon: React.ReactNode; tone: 'success' | 'neutral' | 'warning'; title: string; children?: React.ReactNode }> = ({ icon, tone, title, children }) => (
  <div className="text-center" role="status">
    <div
      className={cn(
        'mx-auto w-12 h-12 rounded-full flex items-center justify-center',
        tone === 'success' ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400' : tone === 'warning' ? 'bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400' : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
      )}
    >
      {icon}
    </div>
    <h1 className="mt-3 text-lg font-bold text-slate-900 dark:text-slate-100">{title}</h1>
    {children && <div className="mt-1.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{children}</div>}
  </div>
);

/**
 * SCR-PUB-01 — Hủy đăng ký một chạm (công khai, ngoài khung ứng dụng, không chuyển trang đăng nhập).
 * Hiện thương hiệu + liên hệ đã che, chọn mục đích muốn dừng (mặc định mục đích của tin), xác nhận → rút đồng ý.
 * Trạng thái: hợp lệ / đã dùng / hết hạn / không tồn tại / vừa hoàn tất.
 */
export const UnsubscribePage: React.FC = () => {
  const { token } = useParams<{ token: string }>();
  const q = usePublicUnsubscribe(token);
  const confirm = useConfirmUnsubscribe(token);
  const [selected, setSelected] = useState<string[]>([]);
  const [done, setDone] = useState(false);
  const info = q.data;

  useEffect(() => {
    document.title = info?.brandName ? `Hủy đăng ký — ${info.brandName}` : 'Hủy đăng ký nhận tin';
  }, [info?.brandName]);
  useEffect(() => {
    if (info && info.state === 'Valid') setSelected(defaultPurposeSelection(info.purposes));
  }, [info]);

  if (q.isLoading) {
    return (
      <Shell>
        <div className="flex items-center justify-center gap-2 py-8 text-sm text-slate-500" role="status">
          <Loader2 className="w-4 h-4 animate-spin" /> Đang kiểm tra liên kết…
        </div>
      </Shell>
    );
  }

  if (q.isError || !info) {
    const status = (q.error as { status?: number } | null)?.status;
    return (
      <Shell>
        {status === 404 ? (
          <StateBlock icon={<Link2Off className="w-6 h-6" />} tone="neutral" title="Liên kết không hợp lệ">
            Không tìm thấy yêu cầu hủy đăng ký. Hãy dùng đúng liên kết trong email bạn nhận được.
          </StateBlock>
        ) : (
          <StateBlock icon={<MailX className="w-6 h-6" />} tone="warning" title="Chưa xử lý được yêu cầu">
            <p>Máy chủ đang bận hoặc mất kết nối. Vui lòng thử lại sau ít phút.</p>
            <Button className="mt-4" variant="outline" icon={RotateCcw} onClick={() => void q.refetch()}>
              Thử lại
            </Button>
          </StateBlock>
        )}
      </Shell>
    );
  }

  const view = unsubscribeView(info.state);

  if (done && view === 'used') {
    return (
      <Shell brand={info.brandName}>
        <StateBlock icon={<CheckCircle2 className="w-6 h-6" />} tone="success" title="Đã hủy đăng ký">
          <p>
            {info.maskedContact ? <span className="font-medium tabular-nums">{info.maskedContact}</span> : 'Liên hệ của bạn'} sẽ không nhận các tin đã chọn từ{' '}
            {info.brandName || 'chúng tôi'} nữa.
          </p>
          <p className="mt-2 text-xs text-slate-500">Tin giao dịch cần thiết (xác nhận lịch, nhắc hồ sơ) vẫn có thể được gửi. Bạn có thể đóng trang này.</p>
        </StateBlock>
      </Shell>
    );
  }

  if (view === 'used') {
    return (
      <Shell brand={info.brandName}>
        <StateBlock icon={<CheckCircle2 className="w-6 h-6" />} tone="neutral" title="Bạn đã hủy đăng ký trước đó">
          <p>
            Yêu cầu hủy đăng ký cho {info.maskedContact ? <span className="font-medium tabular-nums">{info.maskedContact}</span> : 'liên hệ này'} đã được ghi nhận
            {info.usedAtUtc ? <span className="tabular-nums"> lúc {formatDateTimeVi(info.usedAtUtc)}</span> : ''}. Không cần thao tác thêm.
          </p>
        </StateBlock>
      </Shell>
    );
  }

  if (view === 'expired') {
    return (
      <Shell brand={info.brandName}>
        <StateBlock icon={<Clock4 className="w-6 h-6" />} tone="warning" title="Liên kết đã hết hạn">
          Liên kết hủy đăng ký chỉ có hiệu lực 180 ngày. Hãy dùng liên kết trong email mới nhất, hoặc liên hệ {info.brandName || 'chúng tôi'} để được hỗ trợ.
        </StateBlock>
      </Shell>
    );
  }

  if (view === 'notFound') {
    return (
      <Shell brand={info.brandName}>
        <StateBlock icon={<Link2Off className="w-6 h-6" />} tone="neutral" title="Liên kết không hợp lệ">
          Không tìm thấy yêu cầu hủy đăng ký. Hãy dùng đúng liên kết trong email bạn nhận được.
        </StateBlock>
      </Shell>
    );
  }

  const toggle = (code: string, on: boolean) => setSelected((s) => (on ? [...new Set([...s, code])] : s.filter((c) => c !== code)));
  const submit = async () => {
    if (info.purposes.length > 0 && !selected.length) return;
    try {
      await confirm.mutateAsync(selected);
      setDone(true);
    } catch {
      /* hiển thị bên dưới */
    }
  };

  return (
    <Shell brand={info.brandName}>
      <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">Hủy đăng ký nhận tin</h1>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
        {info.brandName || 'Chúng tôi'} sẽ dừng gửi các loại tin bạn chọn tới{' '}
        {info.maskedContact ? <span className="font-medium tabular-nums">{info.maskedContact}</span> : 'liên hệ của bạn'}.
      </p>
      <fieldset className="mt-4 space-y-2" disabled={confirm.isPending}>
        <legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">Dừng nhận</legend>
        {info.purposes.length === 0 ? (
          <p className="text-sm text-slate-500">Mọi tin tiếp thị từ thương hiệu này.</p>
        ) : (
          info.purposes.map((p) => {
            const id = `purpose-${p.code}`;
            const on = selected.includes(p.code);
            return (
              <label
                key={p.code}
                htmlFor={id}
                className={cn(
                  'flex items-start gap-2.5 rounded-md border px-3 py-2.5 cursor-pointer transition-colors',
                  on ? 'border-blue-300 bg-blue-50/60 dark:border-sky-800 dark:bg-sky-950/30' : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                )}
              >
                <Checkbox id={id} checked={on} onCheckedChange={(v) => toggle(p.code, v === true)} className="mt-0.5" />
                <span className="text-sm text-slate-800 dark:text-slate-100">{p.name}</span>
              </label>
            );
          })
        )}
      </fieldset>
      {confirm.isError && (
        <p role="alert" className="mt-3 rounded-md border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-800 dark:text-rose-200">
          {(confirm.error as { message?: string } | null)?.message || 'Chưa xử lý được yêu cầu. Vui lòng thử lại.'}
        </p>
      )}
      <Button
        className="mt-4 w-full"
        size="lg"
        variant="danger"
        loading={confirm.isPending}
        disabled={info.purposes.length > 0 && selected.length === 0}
        onClick={() => void submit()}
      >
        Xác nhận hủy đăng ký
      </Button>
      {info.purposes.length > 0 && selected.length === 0 && <p className="mt-2 text-center text-xs text-slate-500">Chọn ít nhất một loại tin muốn dừng nhận.</p>}
    </Shell>
  );
};
