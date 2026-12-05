import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { Button, ConfirmDialog, CustomSelect, Input, PageContainer, Switch } from '@/components/common';
import { BlockSkeleton, QueryErrorState } from '@/components/common/QueryState';
import { apiClient } from '@/lib/apiClient';
import {
  APPROVER_TYPE_LABELS, offboardingService, useOffboardingMutation, type ApprovalChainStepItem, type ApproverType, type ResolvedStep,
} from '../api';
import { ApprovalPreview } from '../components';

const PROCESS = 'OFFBOARDING';
const GROUP = '__GROUP__';

const newStep = (no: number): ApprovalChainStepItem => ({
  stepNo: no, name: '', approverType: 'DirectManager', approverRefId: null, whenMissing: 'Escalate',
  skipIfSameAsRequesterOrPrevious: true, canAdjustOutcome: false, dueDays: 3,
});

/**
 * Thiết lập → Quy trình duyệt (E5 mục 4): chuỗi bước duyệt đơn nghỉ việc, chung tập đoàn hoặc riêng từng pháp nhân;
 * xem trước "với nhân sự X thì ai duyệt".
 */
export const ApprovalChainSetupPage: React.FC = () => {
  const [scope, setScope] = useState<string>(GROUP);
  const scopeEntityId = scope === GROUP ? '' : scope;
  const { data: legalEntities = [] } = useQuery({
    queryKey: ['lookup-legal-entities'],
    queryFn: async () => (await apiClient.get<Array<{ id: string; name: string }>>('/organization/legal-entities/lookup')) || [],
  });
  const { data: positionTypes = [] } = useQuery({
    queryKey: ['hrm-setup', 'position-types', 'chain'],
    queryFn: async () => (await apiClient.get<Array<{ id: string; name: string; isActive: boolean }>>('/hrm/setup/position-types')) || [],
  });
  const { data: people = [] } = useQuery({
    queryKey: ['hrm-employees-lookup', 'chain'],
    queryFn: async () => (await apiClient.get<Array<{ id: string; fullName: string; employeeCode: string; userId?: string | null }>>('/hrm/employees/lookup')) || [],
  });
  const users = people.filter((p) => p.userId);
  const chainQuery = useQuery({
    queryKey: ['offboarding', 'chain', scopeEntityId],
    queryFn: () => offboardingService.getChain(PROCESS, scopeEntityId || null),
  });
  const chain = chainQuery.data;

  const [name, setName] = useState('');
  const [steps, setSteps] = useState<ApprovalChainStepItem[]>([]);
  const [showErrors, setShowErrors] = useState(false);
  const [previewEmployee, setPreviewEmployee] = useState('');
  const [preview, setPreview] = useState<ResolvedStep[] | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    if (!chain) return;
    setName(chain.name || (scopeEntityId ? 'Duyệt đơn nghỉ việc (riêng pháp nhân)' : 'Duyệt đơn nghỉ việc (mặc định)'));
    setSteps(chain.steps.length ? chain.steps : [newStep(1)]);
    setShowErrors(false);
  }, [chain?.rowVersionBase64, chain?.isOwn, scopeEntityId]); // eslint-disable-line react-hooks/exhaustive-deps

  const inherited = Boolean(scopeEntityId && chain && !chain.isOwn);
  const update = (i: number, patch: Partial<ApprovalChainStepItem>) => setSteps((s) => s.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const move = (i: number, d: -1 | 1) => setSteps((s) => {
    const n = [...s];
    [n[i], n[i + d]] = [n[i + d], n[i]];
    return n.map((x, j) => ({ ...x, stepNo: j + 1 }));
  });

  const errors = useMemo(() => {
    const e: string[] = [];
    if (!name.trim()) e.push('Đặt tên chuỗi duyệt.');
    if (steps.length === 0) e.push('Cần ít nhất một bước.');
    steps.forEach((s, i) => {
      if (!s.name.trim()) e.push(`Bước ${i + 1}: đặt tên bước.`);
      if ((s.approverType === 'PositionType' || s.approverType === 'SpecificUser') && !s.approverRefId)
        e.push(`Bước ${i + 1}: chọn ${s.approverType === 'PositionType' ? 'chức vụ chuẩn' : 'người duyệt'}.`);
    });
    if (!steps.some((s) => s.canAdjustOutcome)) e.push('Cần một bước được chốt ngày làm việc cuối và khóa tài khoản (thường là bước HR).');
    return e;
  }, [name, steps]);

  const save = useOffboardingMutation(
    () => offboardingService.saveChain(PROCESS, {
      legalEntityId: scopeEntityId || null, name: name.trim(), isActive: true, rowVersionBase64: chain?.isOwn ? chain.rowVersionBase64 : null,
      steps: steps.map((s, i) => ({ ...s, stepNo: i + 1, name: s.name.trim() })),
    }),
    'Đã lưu quy trình duyệt.',
  );
  const removeOwn = useOffboardingMutation(() => offboardingService.deleteOwnChain(PROCESS, scopeEntityId), 'Pháp nhân dùng lại quy trình chung tập đoàn.');

  const runPreview = async () => {
    if (!previewEmployee) return;
    setPreviewLoading(true);
    try { setPreview(await offboardingService.previewChain(PROCESS, previewEmployee)); }
    catch { setPreview([]); }
    finally { setPreviewLoading(false); }
  };

  return (
    <PageContainer compact title="Quy trình duyệt đơn nghỉ việc" subtitle="Các bước duyệt nối tiếp; chuỗi riêng của pháp nhân ưu tiên hơn chuỗi chung tập đoàn"
      breadcrumbs={[{ label: 'Nhân sự (HRM)', href: '/hrm' }, { label: 'Thiết lập' }, { label: 'Quy trình duyệt' }]}>
      <div className="grid gap-x-4 gap-y-3 lg:grid-cols-3">
        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900 lg:col-span-2">
          <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
            <CustomSelect
              label="Phạm vi áp dụng"
              value={scope}
              onChange={(v) => { setScope(v || GROUP); setPreview(null); }}
              options={[
                { value: GROUP, label: 'Chung tập đoàn (mặc định)' },
                ...legalEntities.map((l) => ({ value: l.id, label: `Riêng: ${l.name}` })),
              ]}
            />
            <Input label="Tên chuỗi duyệt" required value={name} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setName(e.target.value)} />
          </div>

          {chainQuery.isLoading ? (
            <BlockSkeleton blocks={2} />
          ) : chainQuery.isError ? (
            <QueryErrorState error={chainQuery.error} onRetry={() => chainQuery.refetch()} title="Không tải được quy trình duyệt" compact />
          ) : (
            <>
              {inherited && (
                <p className="rounded-lg bg-blue-50 px-3 py-2 text-xs sm:text-sm text-blue-900 dark:bg-blue-950/40 dark:text-blue-100">
                  Pháp nhân này đang dùng quy trình chung tập đoàn (hiện bên dưới). Bấm <strong>Lưu quy trình</strong> để tạo quy trình riêng cho pháp nhân.
                </p>
              )}

              <ol className="space-y-3">
                {steps.map((s, i) => (
                  <li key={i} className="rounded-xl border border-slate-200 bg-slate-50/40 p-3.5 dark:border-slate-800 dark:bg-slate-800/30">
                    <div className="mb-2.5 flex items-center justify-between">
                      <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                        <span className="flex h-6 w-6 items-center justify-center rounded-md bg-blue-600 text-xs font-bold text-white">{i + 1}</span>
                        Bước {i + 1}
                      </span>
                      <div className="flex gap-1">
                        <Button variant="ghost" size="sm" aria-label={`Đưa bước ${i + 1} lên`} disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp className="h-4 w-4" /></Button>
                        <Button variant="ghost" size="sm" aria-label={`Đưa bước ${i + 1} xuống`} disabled={i === steps.length - 1} onClick={() => move(i, 1)}><ArrowDown className="h-4 w-4" /></Button>
                        <Button variant="ghost" size="sm" aria-label={`Xóa bước ${i + 1}`} disabled={steps.length === 1}
                          onClick={() => setSteps((x) => x.filter((_, j) => j !== i).map((y, j) => ({ ...y, stepNo: j + 1 })))}>
                          <Trash2 className="h-4 w-4 text-rose-600 dark:text-rose-400" />
                        </Button>
                      </div>
                    </div>
                    <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
                      <Input label="Tên bước" required value={s.name} placeholder="VD: Quản lý trực tiếp"
                        onChange={(e: React.ChangeEvent<HTMLInputElement>) => update(i, { name: e.target.value })} />
                      <CustomSelect
                        label="Người duyệt"
                        value={s.approverType}
                        onChange={(v) => update(i, { approverType: (v || 'DirectManager') as ApproverType, approverRefId: null })}
                        options={(Object.keys(APPROVER_TYPE_LABELS) as ApproverType[]).map((t) => ({ value: t, label: APPROVER_TYPE_LABELS[t] }))}
                      />
                      {s.approverType === 'PositionType' && (
                        <CustomSelect
                          label="Chức vụ chuẩn"
                          required
                          value={s.approverRefId ?? ''}
                          onChange={(v) => update(i, { approverRefId: v || null })}
                          placeholder="— Chọn chức vụ —"
                          helperText="Tìm trong đơn vị của người nghỉ, rồi lên các đơn vị cha."
                          options={positionTypes.filter((p) => p.isActive).map((p) => ({ value: p.id, label: p.name }))}
                        />
                      )}
                      {s.approverType === 'SpecificUser' && (
                        <CustomSelect
                          label="Người duyệt cụ thể"
                          required
                          searchable
                          value={s.approverRefId ?? ''}
                          onChange={(v) => update(i, { approverRefId: v || null })}
                          placeholder="— Chọn người duyệt —"
                          options={users.map((u) => ({ value: u.userId!, label: `${u.fullName} (${u.employeeCode})` }))}
                        />
                      )}
                      {s.approverType !== 'Permission' && (
                        <CustomSelect
                          label="Khi không tìm được người duyệt"
                          value={s.whenMissing}
                          onChange={(v) => update(i, { whenMissing: (v || 'Escalate') as 'Skip' | 'Escalate' })}
                          options={[
                            { value: 'Escalate', label: 'Chuyển cho người có quyền duyệt (HR)' },
                            { value: 'Skip', label: 'Bỏ qua bước' },
                          ]}
                        />
                      )}
                      <Input label="Hạn xử lý (ngày)" type="number" min={0} value={s.dueDays ?? ''}
                        onChange={(e: React.ChangeEvent<HTMLInputElement>) => update(i, { dueDays: e.target.value === '' ? null : Number(e.target.value) })} />
                    </div>
                    <div className="mt-3 flex flex-col gap-2.5 border-t border-slate-200/70 pt-3 text-xs sm:text-sm dark:border-slate-700/70">
                      <label className="flex items-center gap-2.5 cursor-pointer text-slate-700 dark:text-slate-200">
                        <Switch checked={s.skipIfSameAsRequesterOrPrevious}
                          onCheckedChange={(checked) => update(i, { skipIfSameAsRequesterOrPrevious: checked })} />
                        <span>Bỏ qua nếu người duyệt chính là người nộp đơn hoặc đã duyệt ở bước trước</span>
                      </label>
                      <label className="flex items-center gap-2.5 cursor-pointer text-slate-700 dark:text-slate-200">
                        <Switch checked={s.canAdjustOutcome}
                          onCheckedChange={(checked) => update(i, { canAdjustOutcome: checked })} />
                        <span>Bước này chốt ngày làm việc cuối, khóa tài khoản, tái tuyển và phỏng vấn nghỉ việc</span>
                      </label>
                    </div>
                  </li>
                ))}
              </ol>
              <Button variant="outline" size="sm" onClick={() => setSteps((s) => [...s, newStep(s.length + 1)])}><Plus className="mr-1 h-4 w-4" />Thêm bước</Button>

              {showErrors && errors.length > 0 && (
                <ul role="alert" className="list-disc rounded-lg bg-rose-50 py-2 pl-8 pr-3 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-200">
                  {errors.map((e) => <li key={e}>{e}</li>)}
                </ul>
              )}
              <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                {scopeEntityId && chain?.isOwn && (
                  <Button variant="outline" isLoading={removeOwn.isPending} onClick={() => setConfirmReset(true)}>Dùng lại quy trình chung</Button>
                )}
                <Button isLoading={save.isPending} onClick={() => { setShowErrors(true); if (!errors.length) save.mutate(undefined); }}>Lưu quy trình</Button>
              </div>
            </>
          )}
        </section>

        <aside className="space-y-3 self-start rounded-xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          {/* Rule 25 §6: câu hướng dẫn tĩnh → tooltip của tiêu đề thẻ */}
          <h2
            className="text-sm font-semibold text-slate-900 dark:text-slate-100"
            title="Chọn một nhân sự để xem đơn của họ sẽ đi qua những ai (theo quy trình đã lưu)."
          >
            Xem trước ai duyệt
          </h2>
          <CustomSelect
            searchable
            placeholder="— Chọn nhân sự —"
            ariaLabel="Chọn nhân sự xem trước"
            value={previewEmployee}
            onChange={(v) => { setPreviewEmployee(v); setPreview(null); }}
            options={people.map((p) => ({ value: p.id, label: `${p.fullName} (${p.employeeCode})` }))}
          />
          <Button variant="outline" className="w-full" isLoading={previewLoading} disabled={!previewEmployee} onClick={() => void runPreview()}>
            Xem trước chuỗi duyệt
          </Button>
          {preview && (preview.length ? <ApprovalPreview steps={preview} /> : <p className="text-xs text-rose-600 dark:text-rose-400">Không xem trước được (nhân sự chưa có quan hệ lao động đang hiệu lực).</p>)}
        </aside>
      </div>

      <ConfirmDialog open={confirmReset} onClose={() => setConfirmReset(false)} variant="danger"
        title="Dùng lại quy trình chung tập đoàn?"
        description={`Quy trình duyệt riêng của ${chain?.legalEntityName || legalEntities.find((l) => l.id === scopeEntityId)?.name || 'pháp nhân này'} (${steps.length} bước) sẽ bị xóa. Các đơn nghỉ việc gửi sau đó của pháp nhân này đi theo quy trình chung tập đoàn. Không hoàn tác được — muốn dùng lại quy trình riêng phải thiết lập lại.`}
        confirmLabel="Xóa quy trình riêng" cancelLabel="Giữ lại" isLoading={removeOwn.isPending}
        onConfirm={() => removeOwn.mutate(undefined, { onSettled: () => setConfirmReset(false) })} />
    </PageContainer>
  );
};
