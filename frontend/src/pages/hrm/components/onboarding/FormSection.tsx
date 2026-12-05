import React from 'react';
import { Checkbox } from '@/components/ui/checkbox';

interface FormSectionProps {
  id?: string;
  title: string;
  icon?: React.ReactNode;
  description?: string;
  /** Nút / công tắc ở góc phải tiêu đề. */
  actions?: React.ReactNode;
  children?: React.ReactNode;
}

/** Một thẻ nhóm ô nhập trong màn tiếp nhận. */
export const FormSection: React.FC<FormSectionProps> = ({ id, title, icon, description, actions, children }) => (
  <section
    id={id}
    aria-label={title}
    className="scroll-mt-4 space-y-3 rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900"
  >
    <header className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-2.5 dark:border-slate-800">
      <div className="min-w-0">
        <h4 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
          {icon}
          <span>{title}</span>
        </h4>
        {description && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{description}</p>}
      </div>
      {actions}
    </header>
    {children}
  </section>
);

/** Ô bật / tắt một phần (vd. "Ký hợp đồng ngay"). */
export const SectionToggle: React.FC<{ id: string; checked: boolean; onChange: (v: boolean) => void; label: string }> = ({
  id, checked, onChange, label,
}) => (
  <label htmlFor={id} className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
    <Checkbox id={id} checked={checked} onCheckedChange={(v) => onChange(v === true)} />
    {label}
  </label>
);

/** Thông báo khi một phần đang tắt. */
export const SectionOff: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p className="rounded-lg bg-slate-50 px-4 py-6 text-center text-sm text-slate-500 dark:bg-slate-800/40 dark:text-slate-400">{children}</p>
);

/** Id ô nhập theo khóa lỗi — để cuộn / focus vào ô lỗi đầu tiên. */
export const fieldId = (key: string) => `onb-${key.replace('.', '-')}`;
export const sectionId = (part: string) => `onb-sec-${part}`;
