import React, { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  AlarmClock, AlertTriangle, ChevronDown, ChevronRight, FileCheck2, FilePlus2, FileSignature, FileUp, Landmark, Link2, Pencil, RefreshCw, Wallet,
} from 'lucide-react';
import { Badge, Button, ConfirmDialog, DatePicker, Input, Modal, Textarea } from '@/components/common';
import { formatDate, todayIso } from '@/features/hrm-actions/api';
import { hrmSetupService } from '@/features/hrm-setup/services/hrmSetupService';
import { formatMoneyVnd } from '@/lib/money';
import {
  CONTRACT_STATUS_LABELS,
  PAY_METHOD_LABELS,
  hrmLegalService,
  useEmployeeLegal,
  useLegalMutation,
  type EmployeeLegal,
  type LegalAlert,
  type LegalContract,
  type LegalIdentifiers,
  type LegalPackage,
  type LegalPayBrief,
} from '../api';
import { currentSourceKey, sourceOptions, suggestSource } from '../legalSource';
import { StatusBadge } from '@/components/common/StatusBadge';
import { FORM_GRID } from '@/lib/controlSize';
import { BlockSkeleton, QueryErrorState } from '@/components/common/QueryState';

interface Props {
  employeeId: string;
  /** Mở "Ghi nhận thay đổi" với loại đã chọn sẵn (RENEW_CONTRACT, CHANGE_COMPENSATION…). */
  onRecordChange?: (systemAction?: string) => void;
}

const ALERT_STYLE: Record<LegalAlert['severity'], string> = {
  danger: 'bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-950/40 dark:text-rose-200 dark:ring-rose-900',
  warning: 'bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:ring-amber-900',
  info: 'bg-sky-50 text-sky-800 ring-sky-200 dark:bg-sky-950/40 dark:text-sky-200 dark:ring-sky-900',
};

export const LegalAlertChips: React.FC<{ alerts: LegalAlert[]; onClick?: (a: LegalAlert) => void }> = ({ alerts, onClick }) => (
  <>
    {alerts.map((a) => (
      <button key={a.kind} type="button" onClick={() => onClick?.(a)}
        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ${ALERT_STYLE[a.severity]} ${onClick ? 'hover:brightness-95' : 'cursor-default'}`}>
        <AlarmClock className="h-3.5 w-3.5" /> {a.text}
      </button>
    ))}
  </>
);

const period = (c: { effectiveFrom: string; effectiveTo?: string | null }) =>
  `${formatDate(c.effectiveFrom)} → ${c.effectiveTo ? formatDate(c.effectiveTo) : 'không thời hạn'}`;

/** Tab Pháp lý (HRM-EMP-001 mục 6.2): HĐ đang hiệu lực + phụ lục, lương & phụ cấp, HĐ trước đây, MST / BHXH / ngân hàng. */
export const LegalTab: React.FC<Props> = ({ employeeId, onRecordChange }) => {
  const { data, isLoading, error, refetch } = useEmployeeLegal(employeeId);
  const [amendFor, setAmendFor] = useState<LegalContract | null>(null);
  const [signFor, setSignFor] = useState<LegalContract | null>(null);
  const [editDraft, setEditDraft] = useState<LegalContract | null>(null);
  const [showPrevious, setShowPrevious] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [linkFor, setLinkFor] = useState<LegalPackage | null>(null);

  if (isLoading) return <BlockSkeleton />;
  if (error || !data) return <QueryErrorState error={error} onRetry={() => refetch()} title="Không tải được thông tin pháp lý" compact />;

  const canAct = data.canCreateAction && Boolean(onRecordChange) && data.employmentStatus !== 'Terminated';

  return (
    <div className="space-y-5">
      {data.alerts.length > 0 && <div className="flex flex-wrap gap-2"><LegalAlertChips alerts={data.alerts} /></div>}

      {/* ============================================================ HĐ đang hiệu lực */}
      <section className="space-y-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Hợp đồng đang hiệu lực</h3>
        {data.currentContract ? (
          <ContractCard
            contract={data.currentContract}
            legal={data}
            primary
            onRenew={canAct && data.upcomingContracts.length === 0 && data.unsignedContracts.length === 0 ? () => onRecordChange?.('RENEW_CONTRACT') : undefined}
            onAmend={data.canManageContract ? () => setAmendFor(data.currentContract!) : undefined}
          />
        ) : (
          <div className="rounded-xl border border-dashed border-slate-300 p-4 dark:border-slate-700">
            <p className="text-sm text-slate-600 dark:text-slate-300">Chưa có hợp đồng đang hiệu lực.</p>
            {canAct && data.canManageContract && (
              <Button size="sm" className="mt-2" onClick={() => onRecordChange?.('RENEW_CONTRACT')}><FileSignature className="mr-1 h-4 w-4" /> Ký HĐ mới</Button>
            )}
          </div>
        )}
      </section>

      {(data.unsignedContracts.length > 0 || data.upcomingContracts.length > 0) && (
        <section className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Hợp đồng kế tiếp</h3>
          {[...data.unsignedContracts, ...data.upcomingContracts].map((c) => (
            <ContractCard key={c.id} contract={c} legal={data}
              onSign={data.canManageContract && c.displayStatus === 'Unsigned' ? () => setSignFor(c) : undefined}
              onEditDraft={data.canManageContract && c.displayStatus === 'Unsigned' ? () => setEditDraft(c) : undefined} />
          ))}
        </section>
      )}

      {/* ============================================================ Lương & phụ cấp */}
      {data.canViewCompensation && (
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Lương & phụ cấp</h3>
            {canAct && <Button size="sm" variant="outline" onClick={() => onRecordChange?.('CHANGE_COMPENSATION')}><Wallet className="mr-1 h-4 w-4" /> Điều chỉnh lương</Button>}
          </div>
          {data.currentPackage ? <PackageCard pkg={data.currentPackage} onLinkSource={data.currentPackage.canLinkSource ? () => setLinkFor(data.currentPackage!) : undefined} /> : (
            <p className="rounded-xl border border-dashed border-slate-300 p-4 text-sm text-slate-500 dark:border-slate-700">Chưa có mức lương đang áp dụng.</p>
          )}
          {data.packageHistory.length > 0 && (
            <div>
              <Button variant="ghost" size="sm" onClick={() => setShowHistory((v) => !v)}>
                {showHistory ? <ChevronDown className="mr-1 h-4 w-4" /> : <ChevronRight className="mr-1 h-4 w-4" />} Mức lương khác ({data.packageHistory.length})
              </Button>
              {showHistory && (
                <div className="mt-2 space-y-2">
                  {data.packageHistory.map((p) => <PackageCard key={p.id} pkg={p} compact onLinkSource={p.canLinkSource ? () => setLinkFor(p) : undefined} />)}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* ============================================================ HĐ trước đây */}
      {data.previousContracts.length > 0 && (
        <section>
          <Button variant="ghost" size="sm" onClick={() => setShowPrevious((v) => !v)}>
            {showPrevious ? <ChevronDown className="mr-1 h-4 w-4" /> : <ChevronRight className="mr-1 h-4 w-4" />} Hợp đồng trước đây ({data.previousContracts.length})
          </Button>
          {showPrevious && <div className="mt-2 space-y-2">{data.previousContracts.map((c) => <ContractCard key={c.id} contract={c} legal={data} compact />)}</div>}
        </section>
      )}

      {/* ============================================================ MST · BHXH · Ngân hàng */}
      <IdentifiersCard legal={data} />

      {amendFor && <AddAmendmentModal contract={amendFor} legal={data} onClose={() => setAmendFor(null)} onUseRecordChange={(sa) => { setAmendFor(null); onRecordChange?.(sa); }} />}
      {signFor && <SignContractModal contract={signFor} employeeId={employeeId} onClose={() => setSignFor(null)} />}
      {editDraft && <EditDraftModal contract={editDraft} legal={data} onClose={() => setEditDraft(null)} />}
      {linkFor && <LinkSourceModal pkg={linkFor} legal={data} onClose={() => setLinkFor(null)} />}
    </div>
  );
};

// ================================================================ Thẻ hợp đồng

const ContractCard: React.FC<{
  contract: LegalContract;
  legal: EmployeeLegal;
  primary?: boolean;
  compact?: boolean;
  onRenew?: () => void;
  onAmend?: () => void;
  onSign?: () => void;
  onEditDraft?: () => void;
}> = ({ contract: c, legal, primary, compact, onRenew, onAmend, onSign, onEditDraft }) => {
  const status = CONTRACT_STATUS_LABELS[c.displayStatus];
  const fileInput = useRef<HTMLInputElement>(null);
  const upload = useLegalMutation(legal.employeeId, (file: File) => hrmLegalService.uploadFile('contracts', c.id, file),
    c.displayStatus === 'Unsigned' ? 'Đã tải file và chuyển hợp đồng sang Đã ký.' : 'Đã tải file hợp đồng đã ký.');
  const cancel = useLegalMutation(legal.employeeId, () => hrmLegalService.cancelDraft(c.id, { rowVersionBase64: c.rowVersionBase64 }), 'Đã hủy hợp đồng chưa ký.');
  const [confirmCancel, setConfirmCancel] = useState(false);

  return (
    <div className={`rounded-xl border bg-white p-3 dark:bg-slate-900 ${primary ? 'border-blue-200 dark:border-blue-900' : 'border-slate-200 dark:border-slate-700'} ${compact ? 'opacity-80' : ''}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-slate-900 dark:text-slate-100">{c.contractTypeName}</span>
        <span className="font-mono text-sm text-slate-600 dark:text-slate-300">{c.contractNumber}</span>
        <span className="text-sm text-slate-500">· {period(c)}{c.termMonths ? ` (${c.termMonths} tháng)` : ''}</span>
        {c.displayStatus === 'InEffect' && c.daysRemaining != null && (
          <span className={`inline-flex items-center gap-1 text-xs font-medium ${c.isExpiringSoon ? 'text-rose-600' : 'text-slate-500'}`}>
            <AlarmClock className="h-3.5 w-3.5" /> còn {c.daysRemaining} ngày
          </span>
        )}
        <StatusBadge status={status.label} label={status.label} tone={status.variant} size="sm" className="ml-auto" />
      </div>
      {c.sourceLabel && <p className="mt-0.5 text-xs text-slate-500">Từ: {c.sourceLabel}</p>}
      {legal.canViewCompensation && (c.pay.length > 0 ? (
        <div className="mt-1.5">
          <p className="text-xs font-medium text-slate-500">Lương theo HĐ này</p>
          <ul className="mt-0.5 space-y-0.5">
            {c.pay.map((p) => <PayBriefLine key={p.packageId} pay={p} current={p.packageId === legal.currentPackage?.id} />)}
          </ul>
        </div>
      ) : primary ? (
        <p className="mt-1 text-xs text-slate-500">Chưa có mức lương nào ghi theo HĐ này.</p>
      ) : null)}
      {c.warnings.length > 0 && !compact && (
        <ul className="mt-2 space-y-1">
          {c.warnings.map((w) => (
            <li key={w} className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-300"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {w}</li>
          ))}
        </ul>
      )}

      {!compact && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {onRenew && <Button size="sm" onClick={onRenew}><RefreshCw className="mr-1 h-4 w-4" /> Ký tiếp HĐ</Button>}
          {onAmend && <Button size="sm" variant="outline" onClick={onAmend}><FilePlus2 className="mr-1 h-4 w-4" /> Thêm phụ lục</Button>}
          {onSign && <Button size="sm" onClick={onSign}><FileCheck2 className="mr-1 h-4 w-4" /> Đánh dấu đã ký</Button>}
          {onEditDraft && <Button size="sm" variant="outline" onClick={onEditDraft}><Pencil className="mr-1 h-4 w-4" /> Sửa</Button>}
          {c.documentId ? (
            <Button size="sm" variant="ghost" onClick={() => hrmLegalService.openFile('contracts', c.id).catch((e) => toast.error(e.message))}>
              <FileCheck2 className="mr-1 h-4 w-4" /> Xem file đã ký
            </Button>
          ) : legal.canManageContract && c.displayStatus !== 'Ended' ? (
            <>
              <input ref={fileInput} type="file" accept=".pdf,.jpg,.jpeg,.png" className="hidden" aria-label="Chọn file hợp đồng đã ký"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) upload.mutate(f); e.target.value = ''; }} />
              <Button size="sm" variant="ghost" isLoading={upload.isPending} onClick={() => fileInput.current?.click()}>
                <FileUp className="mr-1 h-4 w-4" /> Tải file đã ký
              </Button>
            </>
          ) : null}
          {onEditDraft && !c.hrActionId && (
            <Button size="sm" variant="ghost" className="text-rose-600" isLoading={cancel.isPending} onClick={() => setConfirmCancel(true)}>Hủy HĐ chưa ký</Button>
          )}
        </div>
      )}

      <ConfirmDialog
        isOpen={confirmCancel}
        title={`Hủy hợp đồng ${c.contractNumber}?`}
        message="Hợp đồng chưa ký này sẽ bị hủy và không thể ký hay sửa tiếp. Muốn ký lại phải lập hợp đồng mới."
        confirmLabel="Hủy hợp đồng"
        cancelLabel="Không hủy"
        variant="danger"
        isLoading={cancel.isPending}
        onConfirm={() => cancel.mutate(undefined, { onSettled: () => setConfirmCancel(false) })}
        onClose={() => setConfirmCancel(false)}
      />

      {c.amendments.length > 0 && (
        <ul className="mt-3 space-y-1.5 border-l-2 border-slate-200 pl-3 dark:border-slate-700">
          {c.amendments.map((a) => (
            <AmendmentRow key={a.id} amendment={a} employeeId={legal.employeeId} canManage={legal.canManageContract && !compact} />
          ))}
        </ul>
      )}
    </div>
  );
};

/** "từ → đến"; chưa có ngày kết thúc: "nay" nếu đã bắt đầu, "không thời hạn" nếu bắt đầu ở tương lai. */
const formatPayPeriod = (from: string, to?: string | null) =>
  `${formatDate(from)} → ${to ? formatDate(to) : from.slice(0, 10) > new Date().toLocaleDateString('en-CA') ? 'không thời hạn' : 'nay'}`;

/** Một mức lương trên thẻ HĐ: thời gian áp dụng · lương · phụ cấp · BHXH · qua phụ lục nào. */
const PayBriefLine: React.FC<{ pay: LegalPayBrief; current?: boolean }> = ({ pay: p, current }) => (
  <li className="flex flex-wrap items-center gap-x-1.5 text-sm text-slate-700 dark:text-slate-200">
    <span className="text-slate-500">{formatPayPeriod(p.effectiveFrom, p.effectiveTo)}:</span>
    <span>Lương <strong>{formatMoneyVnd(p.baseSalary)}</strong> · PC {formatMoneyVnd(p.monthlyAllowance)}/tháng</span>
    {p.insuranceSalary != null && <span>· BHXH {formatMoneyVnd(p.insuranceSalary)}</span>}
    <span className="text-xs text-slate-500">{p.amendmentNumber ? `· theo phụ lục ${p.amendmentNumber}` : '· ghi trong HĐ'}</span>
    {current && <StatusBadge status="Active" label="Đang áp dụng" tone="success" size="sm" />}
  </li>
);

const AmendmentRow: React.FC<{ amendment: LegalContract['amendments'][number]; employeeId: string; canManage: boolean }> = ({ amendment: a, employeeId, canManage }) => {
  const fileInput = useRef<HTMLInputElement>(null);
  const upload = useLegalMutation(employeeId, (file: File) => hrmLegalService.uploadFile('amendments', a.id, file), 'Đã tải file phụ lục đã ký.');
  return (
    <li className="text-sm text-slate-700 dark:text-slate-200">
      <span className="font-mono font-semibold">{a.amendmentNumber}</span> · {formatDate(a.effectiveFrom)} · {a.amendmentTypeName ?? a.contentSummary}
      {a.sourceLabel && <span className="text-slate-500"> (từ {a.sourceLabel})</span>}
      {a.pay && <span className="text-slate-600 dark:text-slate-300"> → lương <strong>{formatMoneyVnd(a.pay.baseSalary)}</strong></span>}
      {a.documentId ? (
        <button type="button" className="ml-2 text-xs text-blue-600 hover:underline" onClick={() => hrmLegalService.openFile('amendments', a.id).catch((e) => toast.error(e.message))}>Xem file</button>
      ) : canManage ? (
        <>
          <input ref={fileInput} type="file" accept=".pdf,.jpg,.jpeg,.png" className="hidden" aria-label={`Chọn file phụ lục ${a.amendmentNumber}`}
            onChange={(e) => { const f = e.target.files?.[0]; if (f) upload.mutate(f); e.target.value = ''; }} />
          <button type="button" className="ml-2 text-xs text-blue-600 hover:underline" onClick={() => fileInput.current?.click()}>
            {upload.isPending ? 'Đang tải…' : 'Tải file đã ký'}
          </button>
        </>
      ) : null}
      {a.amendmentTypeName && a.contentSummary && <span className="block text-xs text-slate-500">{a.contentSummary}</span>}
    </li>
  );
};

// ================================================================ Thẻ lương

const PackageCard: React.FC<{ pkg: LegalPackage; compact?: boolean; onLinkSource?: () => void }> = ({ pkg, compact, onLinkSource }) => {
  const today = todayIso();
  const upcoming = pkg.effectiveFrom.slice(0, 10) > today;
  return (
    <div className={`rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900 ${compact && !upcoming ? 'opacity-80' : ''}`}>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium text-slate-900 dark:text-slate-100">{period(pkg)}</span>
        {pkg.sourceLabel ? <span className="text-slate-500">· theo {pkg.sourceLabel}</span> : <span className="text-amber-700 dark:text-amber-300">· chưa gắn HĐ</span>}
        {onLinkSource && (
          <Button size="xs" variant="ghost" onClick={onLinkSource}>
            <Link2 className="mr-1 h-3.5 w-3.5" /> {pkg.sourceLabel ? 'Đổi căn cứ' : 'Gắn HĐ'}
          </Button>
        )}
        {upcoming && <StatusBadge status="Upcoming" label="Sắp áp dụng" tone="info" size="sm" />}
        {pkg.hrActionTitle && <span className="ml-auto text-xs text-slate-500">{pkg.hrActionTitle}</span>}
      </div>
      {!compact ? (
        <ul className="mt-2 divide-y divide-slate-100 border-t border-slate-100 text-sm dark:divide-slate-800 dark:border-slate-800" aria-label="Thành phần lương">
          {pkg.components.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 py-1.5">
              <span className="min-w-0 flex-1 truncate text-slate-700 dark:text-slate-200">{c.componentName}</span>
              <span className="text-xs text-slate-500">{c.calculationMethod === 'PercentOfBase' ? `${c.percent}% lương cơ bản` : PAY_METHOD_LABELS.Fixed}</span>
              {c.isInsurable && <StatusBadge status="Insurable" label="BHXH" tone="info" size="sm" />}
              <span className="w-28 text-right font-medium tabular-nums text-slate-900 dark:text-slate-100">{formatMoneyVnd(c.amount)}</span>
            </li>
          ))}
          <li className="flex items-center gap-2 border-t border-slate-200 py-1.5 dark:border-slate-700">
            <span className="flex-1 font-medium">Lương đóng BHXH</span>
            <span className="w-28 text-right font-semibold tabular-nums">{pkg.insuranceSalary != null ? formatMoneyVnd(pkg.insuranceSalary) : '—'}</span>
          </li>
        </ul>
      ) : (
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
          Lương {formatMoneyVnd(pkg.baseSalary)} · PC {formatMoneyVnd(pkg.monthlyAllowance)}/tháng{pkg.insuranceSalary != null ? ` · BHXH ${formatMoneyVnd(pkg.insuranceSalary)}` : ''}
        </p>
      )}
      {pkg.insuranceSalaryOverridden && <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">HR sửa lương đóng BHXH: {pkg.insuranceSalaryReason}</p>}
    </div>
  );
};

// ================================================================ MST · BHXH · ngân hàng (sửa tại chỗ — mục 9.2)

const IdentifiersCard: React.FC<{ legal: EmployeeLegal }> = ({ legal }) => {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<LegalIdentifiers>({});
  const save = useLegalMutation(legal.employeeId,
    () => hrmLegalService.updateIdentifiers(legal.employeeId, { ...form, rowVersionBase64: legal.rowVersionBase64 }), 'Đã lưu thông tin thuế, bảo hiểm, ngân hàng.');
  const id = legal.identifiers;
  // Cùng quy tắc với backend (Employee.SetLegalIdentifiers) — báo ngay dưới ô, không đợi bấm Lưu
  const clean = (v?: string | null) => (v ?? '').replace(/\s+/g, '');
  const errors: Record<string, string> = {};
  if (clean(form.taxCode) && !/^\d{10}(-\d{3})?$/.test(clean(form.taxCode))) errors.taxCode = 'Mã số thuế gồm 10 chữ số (hoặc 10 số + "-" + 3 số).';
  if (clean(form.socialInsuranceNumber) && !/^\d{10}$/.test(clean(form.socialInsuranceNumber))) errors.socialInsuranceNumber = 'Số sổ BHXH gồm 10 chữ số.';
  if (clean(form.bankAccountNumber) && !/^[0-9A-Za-z]{4,30}$/.test(clean(form.bankAccountNumber))) errors.bankAccountNumber = 'Số tài khoản chỉ gồm chữ và số (4–30 ký tự).';
  if (clean(form.bankAccountNumber) && !form.bankName?.trim()) errors.bankName = 'Hãy nhập tên ngân hàng của tài khoản.';
  const hasErrors = Object.keys(errors).length > 0;
  const row = (label: string, value?: string | null) => (
    <div className="flex justify-between gap-3 py-1 text-sm"><span className="text-slate-500">{label}</span><span className="text-right font-medium text-slate-800 dark:text-slate-100">{value || '—'}</span></div>
  );

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
      <div className="flex items-center justify-between">
        <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500"><Landmark className="h-4 w-4" /> Thuế · Bảo hiểm · Ngân hàng</h3>
        {legal.canEditIdentifiers && !editing && (
          <Button variant="ghost" size="sm" aria-label="Sửa thông tin thuế, bảo hiểm, ngân hàng" onClick={() => { setForm({ ...(id ?? {}) }); setEditing(true); }}>
            <Pencil className="h-4 w-4" />
          </Button>
        )}
      </div>
      {!legal.canViewIdentifiers ? (
        <p className="mt-1 text-sm text-slate-500">Bạn không có quyền xem thông tin này.</p>
      ) : editing ? (
        <div className={`${FORM_GRID} mt-2 grid-cols-1 sm:grid-cols-2`}>
          <Input id="lg-tax" label="Mã số thuế cá nhân" inputMode="numeric" value={form.taxCode ?? ''} onChange={(e) => setForm({ ...form, taxCode: e.target.value })}
            helperText="10 số" error={errors.taxCode} />
          <Input id="lg-si" label="Số sổ BHXH" inputMode="numeric" value={form.socialInsuranceNumber ?? ''} onChange={(e) => setForm({ ...form, socialInsuranceNumber: e.target.value })}
            helperText="10 số" error={errors.socialInsuranceNumber} />
          <Input id="lg-bank" label="Ngân hàng" value={form.bankName ?? ''} onChange={(e) => setForm({ ...form, bankName: e.target.value })} placeholder="VD: Vietcombank – CN Sài Gòn"
            error={errors.bankName} />
          <Input id="lg-account" label="Số tài khoản" inputMode="numeric" value={form.bankAccountNumber ?? ''} onChange={(e) => setForm({ ...form, bankAccountNumber: e.target.value })}
            error={errors.bankAccountNumber} />
          <Input id="lg-holder" label="Chủ tài khoản" value={form.bankAccountHolder ?? ''} onChange={(e) => setForm({ ...form, bankAccountHolder: e.target.value })}
            placeholder={legal.fullName.toUpperCase()} className="uppercase" />
          <div className="flex items-end justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setEditing(false)}>Hủy</Button>
            <Button size="sm" disabled={hasErrors} isLoading={save.isPending} onClick={() => save.mutate(undefined, { onSuccess: () => setEditing(false) })}>Lưu</Button>
          </div>
        </div>
      ) : (
        <div className="mt-1 divide-y divide-slate-100 dark:divide-slate-800">
          {row('Mã số thuế', id?.taxCode)}
          {row('Số sổ BHXH', id?.socialInsuranceNumber)}
          {row('Tài khoản', id?.bankAccountNumber ? `${id.bankAccountNumber} · ${id.bankName ?? ''}` : null)}
          {row('Chủ tài khoản', id?.bankAccountHolder)}
        </div>
      )}
    </section>
  );
};

// ================================================================ Thêm phụ lục (không đi kèm thay đổi công tác — mục 6.1 cách 3)

interface AmendmentTypeItem { id: string; code: string; name: string; description?: string | null; requiresCompensationPackage: boolean; requiresDecision: boolean }

const AddAmendmentModal: React.FC<{ contract: LegalContract; legal: EmployeeLegal; onClose: () => void; onUseRecordChange: (systemAction?: string) => void }> = ({
  contract, legal, onClose, onUseRecordChange,
}) => {
  const today = todayIso();
  const { data: types = [] } = useQuery({
    queryKey: ['hrm-setup', 'contract-amendment-types', 'active-options', legal.legalEntityId],
    queryFn: async () => (await hrmSetupService.list('contract-amendment-types', { includeInactive: false, legalEntityId: legal.legalEntityId })) as unknown as AmendmentTypeItem[],
    staleTime: 60_000,
  });
  const [typeId, setTypeId] = useState('');
  const [signDate, setSignDate] = useState(today);
  const [effectiveFrom, setEffectiveFrom] = useState(today);
  const [content, setContent] = useState('');
  const type = types.find((t) => t.id === typeId);
  const needsRecordChange = Boolean(type && (type.requiresDecision || type.requiresCompensationPackage));
  const save = useLegalMutation(legal.employeeId,
    () => hrmLegalService.addAmendment(contract.id, { amendmentTypeId: typeId, signDate, effectiveFrom, contentSummary: content.trim() }),
    `Đã thêm phụ lục ${legal.nextAmendmentNumber ?? ''}.`);
  const outOfRange = effectiveFrom < contract.effectiveFrom.slice(0, 10) || Boolean(contract.effectiveTo && effectiveFrom > contract.effectiveTo.slice(0, 10));
  const error = !typeId ? 'Hãy chọn loại phụ lục.' : needsRecordChange ? null : !content.trim() ? 'Hãy ghi nội dung thay đổi.' : outOfRange ? 'Ngày hiệu lực phải nằm trong thời hạn hợp đồng.' : null;

  return (
    <Modal isOpen onClose={onClose} isDirty={Boolean(content.trim())} title={`Thêm phụ lục cho HĐ ${contract.contractNumber}`} size="lg"
      footer={
        <div className="w-full space-y-2">
          {!needsRecordChange && typeId && content.trim() && (
            <p className="rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-900 dark:bg-blue-950/40 dark:text-blue-100">
              Ký phụ lục <strong>{legal.nextAmendmentNumber}</strong> ({type?.name}) cho HĐ {contract.contractNumber}, hiệu lực từ {formatDate(effectiveFrom)}.
            </p>
          )}
          {error && typeId && <p className="text-sm text-rose-700" role="alert">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>Hủy</Button>
            {needsRecordChange ? (
              <Button onClick={() => onUseRecordChange(type!.requiresCompensationPackage ? 'CHANGE_COMPENSATION' : undefined)}>Mở Ghi nhận thay đổi</Button>
            ) : (
              <Button disabled={Boolean(error)} isLoading={save.isPending} onClick={() => save.mutate(undefined, { onSuccess: onClose })}>Lưu phụ lục</Button>
            )}
          </div>
        </div>
      }>
      <div className="space-y-4">
        <div>
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">Loại phụ lục</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {types.map((t) => (
              <button key={t.id} type="button" onClick={() => setTypeId(t.id)}
                className={`rounded-lg border px-3 py-2 text-left text-sm transition ${typeId === t.id ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40' : 'border-slate-200 hover:border-blue-300 dark:border-slate-700'}`}>
                <span className="block font-medium text-slate-900 dark:text-slate-100">{t.name}</span>
                {(t.requiresDecision || t.requiresCompensationPackage) && <span className="block text-xs text-slate-500">Ghi qua "Ghi nhận thay đổi"</span>}
              </button>
            ))}
          </div>
        </div>
        {needsRecordChange ? (
          <p className="rounded-lg border border-violet-200 bg-violet-50 p-3 text-sm text-violet-900 dark:border-violet-900 dark:bg-violet-950/30 dark:text-violet-200">
            "{type?.name}" đi kèm thay đổi {type?.requiresCompensationPackage ? 'lương' : 'chức vụ / công tác'}. Hãy ghi ở "Ghi nhận thay đổi" — hệ thống tự lập phụ lục
            và lưu vào quá trình công tác (có duyệt, hủy, đính chính).
          </p>
        ) : typeId ? (
          <>
            <div className={`${FORM_GRID} grid-cols-1 sm:grid-cols-3`}>
              <Input id="am-number" label="Số phụ lục" value={legal.nextAmendmentNumber ?? ''} disabled readOnly helperText="Tự sinh" />
              <DatePicker id="am-sign" label="Ngày ký" value={signDate} onChange={setSignDate} size="md" />
              <DatePicker id="am-from" label="Hiệu lực từ" value={effectiveFrom} onChange={setEffectiveFrom} size="md"
                minDate={contract.effectiveFrom.slice(0, 10)} helperText={`Trong thời hạn HĐ: ${period(contract)}`} />
            </div>
            <Textarea id="am-content" label="Nội dung thay đổi *" rows={3} value={content} onChange={(e) => setContent(e.target.value)}
              placeholder="VD: Thời giờ làm việc từ 8h00 đến 17h00, thứ Hai đến thứ Sáu" />
          </>
        ) : null}
      </div>
    </Modal>
  );
};

// ================================================================ Gắn căn cứ cho mức lương (mục 6.3)

const LinkSourceModal: React.FC<{ pkg: LegalPackage; legal: EmployeeLegal; onClose: () => void }> = ({ pkg, legal, onClose }) => {
  const options = sourceOptions(legal, pkg);
  const current = currentSourceKey(pkg);
  const [selected, setSelected] = useState<string | null>(current ?? suggestSource(options, pkg));
  const choice = options.find((o) => o.key === selected && !o.disabled);
  const label = choice ? (choice.amendmentNumber ? `phụ lục ${choice.amendmentNumber} của HĐ ${choice.contractNumber}` : `HĐ ${choice.contractNumber}`) : '';
  const save = useLegalMutation(legal.employeeId,
    () => hrmLegalService.linkPackageSource(pkg.id, { contractId: choice!.contractId, amendmentId: choice!.amendmentId }),
    `Đã gắn lương với ${label}.`);
  const pkgPeriod = formatPayPeriod(pkg.effectiveFrom, pkg.effectiveTo);

  return (
    <Modal isOpen onClose={onClose} title="Gắn mức lương với hợp đồng" size="lg"
      footer={
        <div className="w-full space-y-2">
          {choice && choice.key !== current && (
            <p className="rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-900 dark:bg-blue-950/40 dark:text-blue-100">
              Mức lương {formatMoneyVnd(pkg.baseSalary)} ({pkgPeriod}) sẽ ghi theo <strong>{label}</strong>.
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>Hủy</Button>
            <Button disabled={!choice || choice.key === current} isLoading={save.isPending} onClick={() => save.mutate(undefined, { onSuccess: onClose })}>Gắn</Button>
          </div>
        </div>
      }>
      <div className="space-y-3">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Chọn HĐ (hoặc phụ lục) đã thỏa thuận mức lương <strong>{formatMoneyVnd(pkg.baseSalary)}</strong> áp dụng {pkgPeriod}.
          Văn bản phải có hiệu lực trong thời gian này.
        </p>
        {options.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-300 p-3 text-sm text-slate-500 dark:border-slate-700">Nhân sự chưa có hợp đồng nào để gắn.</p>
        ) : (
          <div className="space-y-1.5" role="radiogroup" aria-label="Văn bản căn cứ">
            {options.map((o) => (
              <button key={o.key} type="button" role="radio" aria-checked={selected === o.key} disabled={o.disabled} onClick={() => setSelected(o.key)}
                className={`block w-full rounded-lg border px-3 py-2 text-left text-sm transition ${o.amendmentId ? 'ml-4 w-[calc(100%-1rem)]' : ''} ${
                  selected === o.key ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40' : 'border-slate-200 hover:border-blue-300 dark:border-slate-700'
                } disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-slate-200`}>
                <span className="font-medium text-slate-900 dark:text-slate-100">
                  {o.amendmentNumber ? `Phụ lục ${o.amendmentNumber}` : `HĐ ${o.contractNumber}`}
                </span>
                <span className="text-slate-500"> · {o.title} · từ {formatDate(o.from)}{!o.amendmentId ? ` → ${o.to ? formatDate(o.to) : 'không thời hạn'}` : ''}</span>
                {o.key === current && <Badge variant="info" size="sm" className="ml-2">Đang gắn</Badge>}
                {o.disabled && <span className="block text-xs text-slate-500">Không có hiệu lực trong thời gian áp dụng mức lương</span>}
              </button>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
};

// ================================================================ Đánh dấu đã ký

const SignContractModal: React.FC<{ contract: LegalContract; employeeId: string; onClose: () => void }> = ({ contract, employeeId, onClose }) => {
  const [signDate, setSignDate] = useState(todayIso());
  const fileInput = useRef<HTMLInputElement>(null);
  const sign = useLegalMutation(employeeId, () => hrmLegalService.markSigned(contract.id, { signDate, rowVersionBase64: contract.rowVersionBase64 }),
    `Hợp đồng ${contract.contractNumber} đã chuyển sang Đã ký.`);
  const upload = useLegalMutation(employeeId, (file: File) => hrmLegalService.uploadFile('contracts', contract.id, file), 'Đã tải file và chuyển hợp đồng sang Đã ký.');
  return (
    <Modal isOpen onClose={onClose} title={`Đánh dấu đã ký HĐ ${contract.contractNumber}`} size="md"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Đóng</Button>
          <Button isLoading={sign.isPending} onClick={() => sign.mutate(undefined, { onSuccess: onClose })}>Đã ký</Button>
        </div>
      }>
      <div className="space-y-3">
        <p className="text-sm text-slate-600 dark:text-slate-300">HĐ đã ký thì không sửa được nữa; thay đổi sau này dùng phụ lục.</p>
        <DatePicker id="sign-date" label="Ngày ký" value={signDate} onChange={setSignDate} size="md" />
        <input ref={fileInput} type="file" accept=".pdf,.jpg,.jpeg,.png" className="hidden" aria-label="Chọn file hợp đồng đã ký"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) upload.mutate(f, { onSuccess: onClose }); e.target.value = ''; }} />
        <Button variant="outline" size="sm" isLoading={upload.isPending} onClick={() => fileInput.current?.click()}>
          <FileUp className="mr-1 h-4 w-4" /> Hoặc tải file đã ký lên (PDF / ảnh)
        </Button>
      </div>
    </Modal>
  );
};

// ================================================================ Sửa HĐ chưa ký

const EditDraftModal: React.FC<{ contract: LegalContract; legal: EmployeeLegal; onClose: () => void }> = ({ contract, legal, onClose }) => {
  const [number, setNumber] = useState(contract.contractNumber);
  const [signDate, setSignDate] = useState(contract.signDate.slice(0, 10));
  const [to, setTo] = useState(contract.effectiveTo?.slice(0, 10) ?? '');
  const [signer, setSigner] = useState(contract.signerRepresentativeName ?? '');
  const save = useLegalMutation(legal.employeeId, () => hrmLegalService.updateDraft(contract.id, {
    contractNumber: number.trim(), contractType: contract.contractType, signDate, effectiveFrom: contract.effectiveFrom.slice(0, 10),
    effectiveTo: to || null, signerRepresentativeName: signer.trim() || null, notes: contract.notes, rowVersionBase64: contract.rowVersionBase64,
  }), 'Đã lưu hợp đồng.');
  const dirty = number !== contract.contractNumber || signDate !== contract.signDate.slice(0, 10) || to !== (contract.effectiveTo?.slice(0, 10) ?? '') || signer !== (contract.signerRepresentativeName ?? '');
  return (
    <Modal isOpen onClose={onClose} isDirty={dirty} title={`Sửa HĐ chưa ký ${contract.contractNumber}`} size="md"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Hủy</Button>
          <Button disabled={!number.trim()} isLoading={save.isPending} onClick={() => save.mutate(undefined, { onSuccess: onClose })}>Lưu</Button>
        </div>
      }>
      <div className={`${FORM_GRID} grid-cols-1 sm:grid-cols-2`}>
        <Input id="dr-number" label="Số hợp đồng" className="uppercase" value={number} onChange={(e) => setNumber(e.target.value)} />
        <DatePicker id="dr-sign" label="Ngày ký dự kiến" value={signDate} onChange={setSignDate} size="md" />
        <Input id="dr-from" label="Hiệu lực từ" value={formatDate(contract.effectiveFrom)} disabled readOnly
          helperText={contract.hrActionId ? 'Theo quyết định ký HĐ — đổi ngày bằng Đính chính.' : undefined} />
        <DatePicker id="dr-to" label="Đến ngày" value={to} onChange={setTo} size="md" />
        <Input id="dr-signer" label="Người đại diện ký" value={signer} onChange={(e) => setSigner(e.target.value)} className="sm:col-span-2" />
      </div>
    </Modal>
  );
};
