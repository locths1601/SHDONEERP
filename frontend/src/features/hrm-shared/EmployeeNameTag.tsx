import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Contact, Copy, Mail, MessageSquare, Phone } from 'lucide-react';
import { toast } from 'sonner';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { BlockSkeleton, QueryErrorState } from '@/components/common/QueryState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { copyText } from '@/lib/clipboard';
import { EMPLOYEE_STATUS_LABELS } from '@/lib/hrmLabels';
import { cn } from '@/lib/utils';
import { formatPhone, teamsChatUrl, useContactCard, type ContactRef } from './contactCard';

/**
 * Quy ước HRM (PO 27/11/2026): mọi chỗ hiện tên nhân viên đều kèm MÃ NV + nút liên hệ nhanh
 * (email & SĐT công việc → mở ứng dụng mail / gọi điện / chat Teams). Thẻ chỉ tải khi bấm.
 */

const stop = (e: React.SyntheticEvent) => e.stopPropagation();

const ActionLink: React.FC<{ href: string; label: string; icon: React.ReactNode; external?: boolean }> = ({ href, label, icon, external }) => (
  <a href={href} onClick={stop} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
    className="inline-flex h-[23px] items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700">
    {icon}{label}
  </a>
);

const CopyButton: React.FC<{ value: string; what: string }> = ({ value, what }) => (
  <button type="button" title={`Sao chép ${what}`} aria-label={`Sao chép ${what}`}
    onClick={async (e) => {
      e.stopPropagation();
      if (await copyText(value)) toast.success(`Đã sao chép ${what}.`);
      else toast.error('Trình duyệt chặn sao chép — hãy bôi đen để chép.');
    }}
    className="inline-flex h-[23px] w-[23px] items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800">
    <Copy className="h-3.5 w-3.5" />
  </button>
);

const ContactCardBody: React.FC<{ contactRef: ContactRef; open: boolean; fallbackName?: string }> = ({ contactRef, open, fallbackName }) => {
  const { data: c, isLoading, isError, error, refetch } = useContactCard(contactRef, open);
  if (isLoading) return <BlockSkeleton blocks={1} />;
  if (isError || !c) return <QueryErrorState error={error} onRetry={() => refetch()} title="Không tải được thông tin liên hệ" compact />;

  const status = c.employeeStatus ? EMPLOYEE_STATUS_LABELS[c.employeeStatus] : undefined;
  const sub = [c.positionName, c.departmentName].filter(Boolean).join(' · ');
  return (
    <div className="space-y-3">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">{c.fullName || fallbackName}</span>
          {c.employeeCode && <span className="shrink-0 font-mono text-2xs text-slate-500">{c.employeeCode}</span>}
          {c.employeeStatus === 'Resigned' && status && <StatusBadge status={c.employeeStatus} label={status.label} tone={status.tone} size="sm" />}
        </div>
        {sub && <p className="truncate text-xs text-slate-600 dark:text-slate-300" title={sub}>{sub}</p>}
        {c.legalEntityName && <p className="truncate text-2xs text-slate-400" title={c.legalEntityName}>{c.legalEntityName}</p>}
        {c.isAccountOnly && <p className="text-2xs text-slate-400">Tài khoản hệ thống — chưa gắn hồ sơ nhân sự</p>}
      </div>

      <div className="space-y-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-1.5 text-xs text-slate-500"><Mail className="h-3.5 w-3.5" /> Email công việc</div>
          {c.workEmail ? (
            <>
              <div className="flex items-center gap-1">
                <span className="min-w-0 flex-1 select-all break-all text-sm text-slate-800 dark:text-slate-100">{c.workEmail}</span>
                <CopyButton value={c.workEmail} what="email" />
              </div>
              <div className="mt-1 flex flex-wrap gap-1.5">
                <ActionLink href={`mailto:${c.workEmail}`} label="Gửi mail" icon={<Mail className="h-3.5 w-3.5" />} />
                <ActionLink href={teamsChatUrl(c.workEmail)} label="Chat Teams" icon={<MessageSquare className="h-3.5 w-3.5" />} external />
              </div>
            </>
          ) : <p className="text-sm text-slate-400">Chưa có email công việc</p>}
        </div>
        {!c.isAccountOnly && (
          <div>
            <div className="flex items-center gap-1.5 text-xs text-slate-500"><Phone className="h-3.5 w-3.5" /> SĐT công việc</div>
            {c.workPhone ? (
              <div className="flex items-center gap-1">
                <span className="min-w-0 flex-1 select-all text-sm tabular-nums text-slate-800 dark:text-slate-100">{formatPhone(c.workPhone)}</span>
                <CopyButton value={c.workPhone} what="số điện thoại" />
                <ActionLink href={`tel:${c.workPhone}`} label="Gọi" icon={<Phone className="h-3.5 w-3.5" />} />
              </div>
            ) : <p className="text-sm text-slate-400">Chưa có SĐT công việc</p>}
          </div>
        )}
      </div>
    </div>
  );
};

/** Nút mở thẻ liên hệ nhanh — đặt cạnh tên. Không kích hoạt thao tác của dòng bảng chứa nó. */
export const ContactQuickButton: React.FC<{ contactRef: ContactRef; name?: string; className?: string }> = ({ contactRef, name, className }) => {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" onClick={stop} onPointerDown={stop}
          title={`Liên hệ nhanh${name ? ` với ${name}` : ''} (email, SĐT công việc)`}
          aria-label={`Liên hệ nhanh${name ? ` với ${name}` : ''}`}
          className={cn('inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-slate-400 transition hover:bg-blue-50 hover:text-blue-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:hover:bg-slate-800',
            open && 'bg-blue-50 text-blue-600 dark:bg-slate-800', className)}>
          <Contact className="h-3.5 w-3.5" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={6} onClick={stop} onPointerDown={stop}
        className="z-[80] w-80 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <ContactCardBody contactRef={contactRef} open={open} fallbackName={name} />
      </PopoverContent>
    </Popover>
  );
};

export interface EmployeeNameTagProps {
  name: string;
  code?: string | null;
  /** Hồ sơ nhân sự (ưu tiên). */
  employeeId?: string | null;
  /** Tài khoản (người lập / người duyệt) — dùng khi không có employeeId. */
  userId?: string | null;
  /** Đường dẫn khi bấm tên (vd. trang hồ sơ). Bỏ trống = tên là chữ thường. */
  to?: string;
  /** `inline`: Tên · MÃ trên 1 dòng; `stacked`: mã xuống dòng dưới (cột đầu của bảng). */
  layout?: 'inline' | 'stacked';
  className?: string;
  nameClassName?: string;
}

/** Tên nhân viên + mã NV + nút liên hệ nhanh — dùng ở MỌI chỗ hiện tên nhân viên trong HRM. */
export const EmployeeNameTag: React.FC<EmployeeNameTagProps> = ({
  name, code, employeeId, userId, to, layout = 'inline', className, nameClassName,
}) => {
  const contactRef: ContactRef | null = employeeId ? { employeeId } : userId ? { userId } : null;
  const nameEl = to
    ? <Link to={to} onClick={stop} className={cn('truncate font-semibold text-slate-900 hover:text-blue-700 hover:underline dark:text-slate-100', nameClassName)}>{name}</Link>
    : <span className={cn('truncate font-semibold text-slate-900 dark:text-slate-100', nameClassName)}>{name}</span>;
  const codeEl = code ? <span className="shrink-0 font-mono text-2xs font-normal text-slate-500">{code}</span> : null;
  const btn = contactRef ? <ContactQuickButton contactRef={contactRef} name={name} /> : null;

  if (layout === 'stacked') {
    return (
      <span className={cn('inline-flex min-w-0 flex-col', className)}>
        <span className="inline-flex min-w-0 items-center gap-1">{nameEl}{btn}</span>
        {codeEl}
      </span>
    );
  }
  return (
    <span className={cn('inline-flex min-w-0 max-w-full items-center gap-1.5 align-middle', className)}>
      {nameEl}{codeEl}{btn}
    </span>
  );
};
