import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Save, Trash2, Users } from 'lucide-react';
import { SideDrawer } from '@/components/common/SideDrawer';
import { Button } from '@/components/common/Button';
import { Input } from '@/components/common/Input';
import { CustomSelect, type SelectOption } from '@/components/common/CustomSelect';
import { BlockSkeleton, MutationErrorBanner, QueryErrorState } from '@/components/common/QueryState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Switch } from '@/components/ui/switch';
import { FIELD_ERROR, FIELD_HELP, FORM_GRID, FORM_SECTION } from '@/lib/controlSize';
import { cn } from '@/lib/utils';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { useAssignableUsers } from '../hooks';
import { addMember, buildPoolRequest, EMPTY_POOL, moveMember, normalizePoolCode, poolToForm, validatePool, WIP_MAX, WIP_MIN, type PoolFormValue } from '../slaHelpers';
import { toastSlaError, useSaveSlaPool, useSlaPool } from '../slaHooks';
import { BranchSelect, BusinessUnitSelect, ProgramSelect } from './CrmUi';

interface Props {
  isOpen: boolean;
  /** null = tạo mới. */
  poolId: string | null;
  canEdit: boolean;
  onClose: () => void;
  onCreated: (id: string) => void;
}

const errCode = (e: unknown) => (e as { code?: string } | null)?.code;

const IconBtn: React.FC<{ label: string; onClick: () => void; disabled?: boolean; danger?: boolean; children: React.ReactNode }> = ({ label, onClick, disabled, danger, children }) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    onClick={onClick}
    disabled={disabled}
    className={cn(
      'inline-flex items-center justify-center h-[23px] w-[23px] rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40',
      danger ? 'hover:text-rose-600' : 'hover:text-slate-800 dark:hover:text-slate-100'
    )}
  >
    {children}
  </button>
);

/** SCR-CRM-13 — tạo / sửa nhóm phân bổ vòng tròn: phạm vi (khối / chi nhánh / chương trình), WIP, thành viên theo thứ tự. */
export const SlaPoolDrawer: React.FC<Props> = ({ isOpen, poolId, canEdit, onClose, onCreated }) => {
  const detail = useSlaPool(isOpen ? poolId : null);
  const save = useSaveSlaPool();
  const [form, setForm] = useState<PoolFormValue>(EMPTY_POOL);
  const [baseline, setBaseline] = useState('');
  const [rowVersion, setRowVersion] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<unknown>(null);
  const [reloading, setReloading] = useState(false);

  const isNew = !poolId;
  const pool = detail.data ?? null;

  const load = (f: PoolFormValue, rv: string | null) => {
    setForm(f);
    setBaseline(JSON.stringify(f));
    setRowVersion(rv);
    setTouched(false);
    setCodeError(null);
    setServerError(null);
  };

  useEffect(() => {
    if (!isOpen) return;
    if (isNew) load(EMPTY_POOL, null);
    else if (pool) load(poolToForm(pool), pool.rowVersion ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, isNew, pool?.id, pool?.rowVersion]);

  const usersQ = useAssignableUsers(form.businessUnitId || null, form.branchId || null, isOpen && canEdit);
  const userOptions: SelectOption[] = useMemo(
    () =>
      (usersQ.data ?? [])
        .filter((u) => !form.members.some((m) => m.userId === u.userId))
        .map((u) => ({ value: u.userId, label: u.fullName, sublabel: u.email ?? undefined })),
    [usersQ.data, form.members]
  );

  const ready = isNew || Boolean(pool);
  const dirty = canEdit && ready && JSON.stringify(form) !== baseline;
  const errors = validatePool(form);
  const hasErrors = Object.keys(errors).length > 0;
  const err = (k: string) => (touched ? errors[k] : undefined);
  const patch = (p: Partial<PoolFormValue>) => setForm((f) => ({ ...f, ...p }));
  const setMembers = (fn: (m: PoolFormValue['members']) => PoolFormValue['members']) => setForm((f) => ({ ...f, members: fn(f.members) }));

  const submit = async () => {
    setTouched(true);
    if (hasErrors) return;
    setCodeError(null);
    setServerError(null);
    try {
      const res = await save.mutateAsync({ id: poolId, payload: buildPoolRequest(form, poolId, isNew ? null : rowVersion) });
      if (isNew && res?.id) onCreated(res.id);
      else if (res) load(poolToForm(res), res.rowVersion ?? null);
    } catch (e) {
      const code = errCode(e);
      if (code === 'DUPLICATE_CODE') setCodeError((e as { message?: string }).message || 'Mã nhóm đã tồn tại.');
      else if (code === 'CONCURRENCY_CONFLICT' || code === 'VALIDATION_ERROR' || code === 'FORBIDDEN') setServerError(e);
      else toastSlaError(e, 'Không lưu được nhóm phân bổ.');
    }
  };

  const activeMembers = form.members.filter((m) => m.isActive).length;

  let body: React.ReactNode;
  if (!isNew && detail.isLoading) body = <BlockSkeleton blocks={3} />;
  else if (!isNew && detail.isError) body = <QueryErrorState error={detail.error} onRetry={() => void detail.refetch()} title="Không tải được nhóm phân bổ" />;
  else
    body = (
      <div className="space-y-3">
        <MutationErrorBanner
          error={serverError}
          isReloading={reloading}
          onReloadLatest={
            errCode(serverError) === 'CONCURRENCY_CONFLICT'
              ? async () => {
                  setReloading(true);
                  try {
                    const res = await detail.refetch();
                    if (res.data) load(poolToForm(res.data), res.data.rowVersion ?? null);
                  } finally {
                    setReloading(false);
                  }
                }
              : undefined
          }
        />
        {!canEdit && (
          <p className="rounded-md bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300">
            Bạn chỉ có quyền xem (cần crm.sla.manage để sửa).
          </p>
        )}
        <section className={FORM_SECTION} aria-label="Thông tin nhóm">
          <div className={`${FORM_GRID} grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]`}>
            <Input
              label="Mã nhóm"
              required
              value={form.code}
              disabled={!canEdit || !isNew}
              onChange={(e) => {
                setCodeError(null);
                patch({ code: normalizePoolCode(e.target.value) });
              }}
              className="font-mono uppercase"
              placeholder="HCM_DUHOC_HQ"
              error={codeError ?? err('code')}
              helperText={isNew ? 'Không đổi được sau khi tạo.' : undefined}
            />
            <Input label="Tên nhóm" required value={form.name} disabled={!canEdit} maxLength={200} onChange={(e) => patch({ name: e.target.value })} placeholder="Tư vấn du học Hàn — HCM" error={err('name')} />
          </div>
          <div className={`${FORM_GRID} grid-cols-1 md:grid-cols-3`}>
            <BusinessUnitSelect
              label="Khối"
              required
              value={form.businessUnitId}
              disabled={!canEdit || !isNew}
              onChange={(v) => patch({ businessUnitId: v || '', branchId: '' })}
              error={err('businessUnitId')}
            />
            <BranchSelect
              label="Chi nhánh"
              businessUnitId={form.businessUnitId || null}
              value={form.branchId}
              disabled={!canEdit || !form.businessUnitId}
              onChange={(v) => patch({ branchId: v || '' })}
              placeholder="Mọi chi nhánh"
            />
            <ProgramSelect label="Chương trình" value={form.programId} disabled={!canEdit} onChange={(v) => patch({ programId: v || '' })} placeholder="Mọi chương trình" />
          </div>
          <p className={FIELD_HELP + ' !mt-0'}>
            Lead mới chưa giao được phân bổ theo nhóm cụ thể nhất (chi nhánh + chương trình &gt; chi nhánh &gt; khối). {isNew ? '' : 'Không đổi khối của nhóm đã tạo.'}
          </p>
          <div className={`${FORM_GRID} grid-cols-1 md:grid-cols-3 items-start`}>
            <Input
              label="Giới hạn WIP / người"
              required
              type="number"
              inputMode="numeric"
              min={WIP_MIN}
              max={WIP_MAX}
              suffix="lead"
              value={form.wipLimit}
              disabled={!canEdit}
              onChange={(e) => patch({ wipLimit: e.target.value })}
              onWheel={(e) => (e.target as HTMLInputElement).blur()}
              error={err('wipLimit')}
              helperText={errors.wipLimit ? undefined : 'Bỏ qua người đang giữ ≥ N lead mở (Đã giao / Đã liên hệ / Đủ điều kiện)'}
            />
            <label className={cn('md:col-span-2 flex items-start gap-3 md:pt-6', canEdit ? 'cursor-pointer' : 'cursor-not-allowed')}>
              <Switch checked={form.isActive} onCheckedChange={(v) => patch({ isActive: v })} disabled={!canEdit} aria-label="Nhóm đang hoạt động" className="mt-0.5 shrink-0" />
              <span className="min-w-0">
                <span className="block text-[13px] font-medium text-slate-800 dark:text-slate-100">Đang hoạt động</span>
                <span className={FIELD_HELP + ' !mt-0 block'}>Tắt để ngừng phân bổ tự động qua nhóm này.</span>
              </span>
            </label>
          </div>
        </section>

        <section className={FORM_SECTION} aria-label="Thành viên">
          <div className="flex items-center gap-2 min-w-0">
            <h3 className="text-[13px] font-semibold text-slate-800 dark:text-slate-100">Thành viên theo thứ tự vòng tròn</h3>
            <span className="text-[11px] text-slate-500 tabular-nums">
              {activeMembers}/{form.members.length} đang nhận lead
            </span>
            {pool?.lastAssignedName && <span className="ml-auto text-[11px] text-slate-500 truncate">Lần giao gần nhất: {pool.lastAssignedName}</span>}
          </div>
          {canEdit && (
            <CustomSelect
              ariaLabel="Thêm thành viên"
              options={userOptions}
              value={null}
              onChange={(v: string) => {
                const u = (usersQ.data ?? []).find((x) => x.userId === v);
                if (u) setMembers((list) => addMember(list, u));
              }}
              searchable
              disabled={!form.businessUnitId || usersQ.isLoading}
              placeholder={!form.businessUnitId ? 'Chọn khối trước để thêm thành viên' : usersQ.isLoading ? 'Đang tải…' : userOptions.length ? 'Thêm thành viên (người có quyền làm việc với lead)…' : 'Không còn người phù hợp'}
            />
          )}
          {form.members.length === 0 ? (
            <p className="rounded-md border border-dashed border-slate-300 dark:border-slate-700 px-3 py-4 text-center text-xs text-slate-500">
              Chưa có thành viên. Lead sẽ nằm ở "Chưa giao" và báo trưởng nhóm khi không ai đủ điều kiện.
            </p>
          ) : (
            <ol className="divide-y divide-slate-100 dark:divide-slate-800 rounded-md border border-slate-200 dark:border-slate-800">
              {form.members.map((m, i) => (
                <li key={m.userId} className={cn('flex items-center gap-2 px-2 py-1.5 min-w-0', !m.isActive && 'opacity-60')}>
                  <span className="w-6 text-right text-xs text-slate-400 tabular-nums shrink-0">{i + 1}.</span>
                  <span className="flex-1 min-w-0 text-[13px]">
                    <EmployeeNameTag name={m.fullName || 'Người dùng'} userId={m.userId} />
                  </span>
                  <span
                    className="hidden sm:inline text-[11px] text-slate-500 tabular-nums whitespace-nowrap shrink-0"
                    title="Số lead đang mở của người này (Đã giao / Đã liên hệ / Đủ điều kiện)"
                  >
                    {m.openLeadCount ?? 0}/{form.wipLimit || '—'} lead
                  </span>
                  <Switch
                    checked={m.isActive}
                    onCheckedChange={(v) => setMembers((list) => list.map((x) => (x.userId === m.userId ? { ...x, isActive: v } : x)))}
                    disabled={!canEdit}
                    aria-label={`${m.fullName ?? 'Thành viên'} nhận lead`}
                    title={m.isActive ? 'Đang nhận lead' : 'Tạm dừng nhận lead'}
                    className="shrink-0"
                  />
                  {canEdit && (
                    <span className="flex items-center shrink-0">
                      <IconBtn label="Lên trên" onClick={() => setMembers((list) => moveMember(list, i, -1))} disabled={i === 0}>
                        <ArrowUp className="w-3.5 h-3.5" />
                      </IconBtn>
                      <IconBtn label="Xuống dưới" onClick={() => setMembers((list) => moveMember(list, i, 1))} disabled={i === form.members.length - 1}>
                        <ArrowDown className="w-3.5 h-3.5" />
                      </IconBtn>
                      <IconBtn label="Bỏ khỏi nhóm" danger onClick={() => setMembers((list) => list.filter((x) => x.userId !== m.userId))}>
                        <Trash2 className="w-3.5 h-3.5" />
                      </IconBtn>
                    </span>
                  )}
                </li>
              ))}
            </ol>
          )}
          {touched && errors.members && <p className={FIELD_ERROR}>{errors.members}</p>}
        </section>
      </div>
    );

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={dirty && !save.isPending}
      icon={<Users className="w-5 h-5" />}
      title={isNew ? 'Thêm nhóm phân bổ' : pool ? `${pool.code} · ${pool.name}` : 'Nhóm phân bổ'}
      subtitle="Phân bổ vòng tròn lead mới chưa giao, bỏ qua người đã đạt giới hạn WIP (BR-CRM-007)"
      headerActions={pool ? <StatusBadge status={pool.isActive ? 'Active' : 'Inactive'} label={pool.isActive ? 'Đang hoạt động' : 'Ngừng'} size="sm" /> : undefined}
      footer={
        <div className="flex items-center gap-2 w-full">
          {dirty && <span className="text-[11px] text-amber-700 dark:text-amber-300 mr-auto">Có thay đổi chưa lưu</span>}
          <div className="flex items-center gap-2 ml-auto">
            <Button variant="ghost" onClick={onClose} disabled={save.isPending}>
              {canEdit ? 'Hủy' : 'Đóng'}
            </Button>
            {canEdit && (
              <Button icon={Save} loading={save.isPending} disabled={!ready || (!isNew && !dirty)} onClick={() => void submit()}>
                {isNew ? 'Tạo nhóm' : 'Lưu'}
              </Button>
            )}
          </div>
        </div>
      }
    >
      {body}
    </SideDrawer>
  );
};
