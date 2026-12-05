import React, { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, ClipboardList, CopyPlus, Plus, Save, Trash2, Upload } from 'lucide-react';
import { SideDrawer } from '@/components/common/SideDrawer';
import { Button } from '@/components/common/Button';
import { Input } from '@/components/common/Input';
import { CustomSelect } from '@/components/common/CustomSelect';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { MutationErrorBanner } from '@/components/common/QueryState';
import { Switch } from '@/components/ui/switch';
import { FIELD_ERROR, FIELD_HELP } from '@/lib/controlSize';
import { useAuthStore } from '@/stores/authStore';
import {
  buildChecklistTemplateRequest,
  emptyTemplateItem,
  EVIDENCE_TYPE_LABELS,
  moveItem,
  normalizeTemplateCode,
  renumberItems,
  validateChecklistTemplate,
  type TemplateFormValue,
} from '../opportunityHelpers';
import { toastOpportunityError, useNewChecklistTemplateVersion, usePublishChecklistTemplate, useSaveChecklistTemplate } from '../opportunityHooks';
import { CRM_OPPORTUNITY_PERMISSIONS, type CrmChecklistTemplateDto, type CrmChecklistTemplateItemDto } from '../opportunityTypes';
import { FORM_GRID_2, FormSection, ProgramSelect } from './CrmUi';
import { ChecklistTemplateStatusBadge } from './OpportunityUi';

const EVIDENCE_OPTIONS = Object.entries(EVIDENCE_TYPE_LABELS).map(([value, label]) => ({ value, label, sublabel: value }));
const EMPTY: TemplateFormValue = { code: '', name: '', programId: null, items: [] };
const isConflict = (err: unknown) => (err as { code?: string } | null)?.code === 'CONCURRENCY_CONFLICT';

const toForm = (t: CrmChecklistTemplateDto): TemplateFormValue => ({
  code: t.code,
  name: t.name,
  programId: t.programId ?? null,
  items: renumberItems([...t.items].sort((a, b) => a.displayOrder - b.displayOrder)),
});

const IconBtn: React.FC<{ label: string; onClick: () => void; disabled?: boolean; danger?: boolean; children: React.ReactNode }> = ({ label, onClick, disabled, danger, children }) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    onClick={onClick}
    disabled={disabled}
    className={
      'h-[26px] w-[26px] inline-flex items-center justify-center rounded-md disabled:opacity-30 focus-visible:ring-2 focus-visible:ring-blue-500/40 ' +
      (danger ? 'text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40' : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800')
    }
  >
    {children}
  </button>
);

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** null = tạo mới. */
  template: CrmChecklistTemplateDto | null;
  onOpenTemplate: (t: CrmChecklistTemplateDto) => void;
  onReload: () => Promise<CrmChecklistTemplateDto | undefined>;
}

/** SCR-CRM-12 — sửa mẫu checklist bản Nháp; bản Đã xuất bản chỉ xem + "Tạo phiên bản mới". */
export const ChecklistTemplateDrawer: React.FC<Props> = ({ isOpen, onClose, template, onOpenTemplate, onReload }) => {
  const canManage = useAuthStore((s) => s.hasPermission)(CRM_OPPORTUNITY_PERMISSIONS.checklistManage);
  const save = useSaveChecklistTemplate();
  const publish = usePublishChecklistTemplate();
  const newVersion = useNewChecklistTemplateVersion();
  const [form, setForm] = useState<TemplateFormValue>(EMPTY);
  const [baseline, setBaseline] = useState('');
  const [rowVersion, setRowVersion] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [conflict, setConflict] = useState<unknown>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [reloading, setReloading] = useState(false);
  const [confirmPublish, setConfirmPublish] = useState(false);

  const load = (t: CrmChecklistTemplateDto | null) => {
    const f = t ? toForm(t) : { ...EMPTY, items: [emptyTemplateItem([])] };
    setForm(f);
    setBaseline(JSON.stringify(buildChecklistTemplateRequest(f)));
    setRowVersion(t?.rowVersion ?? null);
    setTouched(false);
    setConflict(null);
    setCodeError(null);
  };

  useEffect(() => {
    if (isOpen) load(template);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, template?.id, template?.rowVersion]);

  const isNew = !template;
  const status = template?.status ?? 'Draft';
  const editable = canManage && status === 'Draft';
  const dirty = editable && JSON.stringify(buildChecklistTemplateRequest(form)) !== baseline;
  const errors = validateChecklistTemplate(form);
  const hasErrors = Object.keys(errors).length > 0;
  const err = (path: string) => (touched ? errors[path] : undefined);

  const patchItem = (i: number, p: Partial<CrmChecklistTemplateItemDto>) => setForm((f) => ({ ...f, items: f.items.map((it, idx) => (idx === i ? { ...it, ...p } : it)) }));

  const submit = async (): Promise<CrmChecklistTemplateDto | null> => {
    setTouched(true);
    if (hasErrors) return null;
    setConflict(null);
    setCodeError(null);
    try {
      const res = await save.mutateAsync({ id: template?.id ?? null, payload: buildChecklistTemplateRequest(form, isNew ? null : rowVersion) });
      load(res);
      if (isNew) onOpenTemplate(res);
      return res;
    } catch (e) {
      const code = (e as { code?: string })?.code;
      if (isConflict(e)) setConflict(e);
      else if (code === 'DUPLICATE_CODE') setCodeError((e as { message?: string }).message || 'Mã mẫu đã tồn tại.');
      else toastOpportunityError(e, 'Không lưu được mẫu checklist.');
      return null;
    }
  };

  const doPublish = async () => {
    let rv = rowVersion;
    if (dirty) {
      const saved = await submit();
      if (!saved) return setConfirmPublish(false);
      rv = saved.rowVersion ?? null;
    }
    if (!template) return setConfirmPublish(false);
    try {
      const res = await publish.mutateAsync({ id: template.id, rowVersion: rv });
      setConfirmPublish(false);
      load(res);
      onOpenTemplate(res);
    } catch {
      setConfirmPublish(false);
    }
  };

  const doNewVersion = async () => {
    if (!template) return;
    try {
      const res = await newVersion.mutateAsync(template.id);
      onOpenTemplate(res);
    } catch {
      /* toast trong hook */
    }
  };

  const busy = save.isPending || publish.isPending || newVersion.isPending;

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={dirty && !busy}
      icon={<ClipboardList className="w-5 h-5" />}
      title={isNew ? 'Tạo mẫu checklist' : `${template.code} · v${template.versionNo}`}
      subtitle={isNew ? 'Bản nháp — xuất bản để dùng trong điều kiện pipeline' : template.name}
      headerActions={!isNew ? <ChecklistTemplateStatusBadge status={status} /> : undefined}
      footer={
        <div className="flex items-center gap-2 w-full">
          {dirty && <span className="text-[11px] text-amber-700 dark:text-amber-300 mr-auto">Có thay đổi chưa lưu</span>}
          <div className="flex items-center gap-2 ml-auto">
            <Button variant="ghost" onClick={onClose} disabled={busy}>
              Đóng
            </Button>
            {editable && (
              <Button variant="outline" icon={Save} loading={save.isPending} disabled={busy && !save.isPending} onClick={() => void submit()}>
                {isNew ? 'Tạo nháp' : 'Lưu nháp'}
              </Button>
            )}
            {editable && !isNew && (
              <Button icon={Upload} disabled={busy || hasErrors} title={hasErrors ? 'Sửa lỗi trước khi xuất bản' : undefined} onClick={() => (setTouched(true), setConfirmPublish(true))}>
                Xuất bản
              </Button>
            )}
            {canManage && status === 'Published' && (
              <Button icon={CopyPlus} loading={newVersion.isPending} onClick={() => void doNewVersion()}>
                Tạo phiên bản mới
              </Button>
            )}
          </div>
        </div>
      }
    >
      <div className="space-y-3">
        <MutationErrorBanner
          error={conflict}
          isReloading={reloading}
          onReloadLatest={async () => {
            setReloading(true);
            try {
              const fresh = await onReload();
              load(fresh ?? template);
            } finally {
              setReloading(false);
            }
          }}
        />
        {!editable && (
          <p className="rounded-md bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300">
            {!canManage
              ? 'Bạn chỉ có quyền xem mẫu checklist (cần crm.checklist.manage để sửa).'
              : status === 'Published'
                ? 'Bản đã xuất bản là bất biến — tạo phiên bản mới để thay đổi. Điều kiện pipeline đang trỏ tới bản này vẫn giữ nguyên.'
                : 'Bản đã ngừng dùng — chỉ xem.'}
          </p>
        )}

        <FormSection icon={<ClipboardList className="w-3.5 h-3.5" />} title="Thông tin chung">
          <div className={FORM_GRID_2}>
            <Input
              label="Mã mẫu"
              required
              value={form.code}
              disabled={!editable || !isNew}
              onChange={(e) => {
                setCodeError(null);
                setForm((f) => ({ ...f, code: normalizeTemplateCode(e.target.value) }));
              }}
              className="font-mono uppercase"
              placeholder="KR_D41_DOCS"
              error={codeError ?? err('code')}
              helperText={isNew ? 'Không đổi được sau khi tạo; các phiên bản dùng chung mã.' : undefined}
            />
            <Input label="Tên mẫu" required value={form.name} disabled={!editable} maxLength={200} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="Hồ sơ du học Hàn D4-1" error={err('name')} />
            <ProgramSelect label="Chương trình (tuỳ chọn)" value={form.programId ?? ''} onChange={(v) => setForm((f) => ({ ...f, programId: v || null }))} disabled={!editable} activeOnly={false} />
          </div>
        </FormSection>

        <FormSection icon={<ClipboardList className="w-3.5 h-3.5" />} title={`Các mục (${form.items.length})`} hint="Điều kiện Checklist đạt khi mọi mục bắt buộc ở trạng thái Xong hoặc Được miễn.">
          {err('items') && <p className={FIELD_ERROR}>{err('items')}</p>}
          <ol className="space-y-2">
            {form.items.map((it, i) => (
              <li key={i} className="rounded-lg border border-slate-200 dark:border-slate-700 p-2.5 space-y-2">
                <div className="flex items-start gap-2">
                  <span className="mt-2 w-6 text-xs font-semibold text-slate-400 tabular-nums shrink-0 text-right">{i + 1}.</span>
                  <div className="flex-1 min-w-0 grid grid-cols-1 md:grid-cols-[160px_minmax(0,1fr)_170px] gap-x-3 gap-y-2">
                    <Input
                      aria-label={`Mã mục ${i + 1}`}
                      controlSize="sm"
                      value={it.itemCode}
                      disabled={!editable}
                      onChange={(e) => patchItem(i, { itemCode: normalizeTemplateCode(e.target.value) })}
                      className="font-mono uppercase"
                      placeholder="CCCD_HS"
                      error={err(`items.${i}.itemCode`)}
                    />
                    <Input aria-label={`Nội dung mục ${i + 1}`} controlSize="sm" value={it.label} disabled={!editable} maxLength={300} onChange={(e) => patchItem(i, { label: e.target.value })} placeholder="CCCD học sinh (2 mặt)" error={err(`items.${i}.label`)} />
                    <CustomSelect
                      ariaLabel={`Loại bằng chứng mục ${i + 1}`}
                      size="sm"
                      options={EVIDENCE_OPTIONS}
                      value={it.evidenceType}
                      disabled={!editable}
                      onChange={(v) => patchItem(i, { evidenceType: v || 'Manual' })}
                    />
                  </div>
                  {editable && (
                    <div className="flex items-center shrink-0">
                      <IconBtn label="Lên trên" disabled={i === 0} onClick={() => setForm((f) => ({ ...f, items: moveItem(f.items, i, i - 1) }))}>
                        <ArrowUp className="w-3.5 h-3.5" />
                      </IconBtn>
                      <IconBtn label="Xuống dưới" disabled={i === form.items.length - 1} onClick={() => setForm((f) => ({ ...f, items: moveItem(f.items, i, i + 1) }))}>
                        <ArrowDown className="w-3.5 h-3.5" />
                      </IconBtn>
                      <IconBtn label={`Xóa mục ${i + 1}`} danger onClick={() => setForm((f) => ({ ...f, items: renumberItems(f.items.filter((_, idx) => idx !== i)) }))}>
                        <Trash2 className="w-3.5 h-3.5" />
                      </IconBtn>
                    </div>
                  )}
                </div>
                <div className="pl-8 flex items-center gap-x-4 gap-y-2 flex-wrap">
                  {it.evidenceType === 'Document' && (
                    <Input
                      aria-label={`Mã tài liệu mục ${i + 1}`}
                      controlSize="sm"
                      value={it.documentCode ?? ''}
                      disabled={!editable}
                      onChange={(e) => patchItem(i, { documentCode: normalizeTemplateCode(e.target.value) })}
                      className="font-mono uppercase w-56"
                      placeholder="Mã tài liệu (vd. TRANSCRIPT)"
                      error={err(`items.${i}.documentCode`)}
                    />
                  )}
                  {it.evidenceType === 'Field' && (
                    <Input
                      aria-label={`Mã trường mục ${i + 1}`}
                      controlSize="sm"
                      value={it.fieldCode ?? ''}
                      disabled={!editable}
                      onChange={(e) => patchItem(i, { fieldCode: e.target.value.replace(/\s/g, '') })}
                      className="font-mono w-56"
                      placeholder="Mã trường (vd. GPA_THPT)"
                      error={err(`items.${i}.fieldCode`)}
                    />
                  )}
                  <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                    <Switch checked={it.isMandatory} disabled={!editable} onCheckedChange={(v) => patchItem(i, { isMandatory: v })} aria-label={`Bắt buộc mục ${i + 1}`} />
                    Bắt buộc
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                    <Switch checked={it.allowWaive} disabled={!editable} onCheckedChange={(v) => patchItem(i, { allowWaive: v })} aria-label={`Cho phép miễn mục ${i + 1}`} />
                    Cho phép miễn
                  </label>
                </div>
              </li>
            ))}
          </ol>
          {editable && (
            <Button size="sm" variant="outline" icon={Plus} onClick={() => setForm((f) => ({ ...f, items: [...f.items, emptyTemplateItem(f.items)] }))}>
              Thêm mục
            </Button>
          )}
          {editable && <p className={FIELD_HELP}>Mã mục dùng để đối chiếu khi tạo phiên bản mới — giữ ổn định giữa các phiên bản.</p>}
        </FormSection>
      </div>

      <ConfirmDialog
        isOpen={confirmPublish}
        title={`Xuất bản ${form.code} v${template?.versionNo ?? 1}?`}
        message={`Bản xuất bản không sửa được nữa và có thể chọn trong điều kiện Checklist của pipeline.${dirty ? ' Thay đổi chưa lưu sẽ được lưu trước.' : ''}`}
        confirmLabel="Xuất bản"
        variant="warning"
        loading={publish.isPending || save.isPending}
        onClose={() => setConfirmPublish(false)}
        onConfirm={() => void doPublish()}
      />
    </SideDrawer>
  );
};
