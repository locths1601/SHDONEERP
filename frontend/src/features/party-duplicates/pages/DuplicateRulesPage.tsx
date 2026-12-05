import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Edit2, FlaskConical, Plus } from 'lucide-react';
import { Badge, Button, Can, Input, Modal, PageContainer, Select, SideDrawer, Switch, Textarea } from '@/components/common';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import {
  CONTEXT_LABELS,
  CONTEXT_MODULE,
  GROUP_LABELS,
  OVERRIDE_PERMISSION_OPTIONS,
} from '../constants';
import { contextLabel, criterionLabel, parseCriteria, ruleModules, serializeCriteria, supportsCriteriaWindow, validateCriteriaWindows } from '../criteria';
import { CriteriaEditor } from '../components/CriteriaEditor';
import { DuplicateMatchesPanel } from '../components/DuplicateMatchesPanel';
import { useDuplicateCheck } from '../hooks/useDuplicateCheck';
import { partyDuplicateService } from '../service';
import type {
  DuplicateAction,
  DuplicateContext,
  DuplicatePersonGroup,
  PartyDuplicateRule,
  SavePartyDuplicateRuleRequest,
} from '../types';
import { StatusBadge } from '@/components/common/StatusBadge';

const MANAGE = 'party.duplicate_rule.manage';
const QUERY_KEY = ['party-duplicate-rules'];

const ACTIONS: { value: DuplicateAction; label: string; active: string }[] = [
  { value: 'Block', label: 'Chặn', active: 'bg-rose-600 text-white border-rose-600' },
  { value: 'Warn', label: 'Cảnh báo', active: 'bg-amber-500 text-white border-amber-500' },
  { value: 'Off', label: 'Tắt', active: 'bg-slate-600 text-white border-slate-600' },
];

const toRequest = (rule: PartyDuplicateRule, patch: Partial<SavePartyDuplicateRuleRequest> = {}): SavePartyDuplicateRuleRequest => ({
  code: rule.code,
  name: rule.name,
  description: rule.description,
  criteria: rule.criteria,
  action: rule.action,
  overridePermission: rule.overridePermission,
  requireReasonToIgnore: rule.requireReasonToIgnore,
  appliesTo: rule.appliesTo,
  searchIn: rule.searchIn,
  sortOrder: rule.sortOrder,
  isActive: rule.isActive,
  rowVersionBase64: rule.rowVersionBase64,
  ...patch,
});

type ModuleFilter = 'ALL' | 'HRM' | 'CRM';
const MODULE_FILTERS: { value: ModuleFilter; label: string }[] = [
  { value: 'ALL', label: 'Tất cả' },
  { value: 'HRM', label: 'Nhân sự' },
  { value: 'CRM', label: 'CRM' },
];

const pickLabels = <K extends string>(labels: Record<K, string>, keep: (k: K) => boolean) =>
  Object.fromEntries((Object.keys(labels) as K[]).filter(keep).map((k) => [k, labels[k]])) as Record<K, string>;

const HRM_CONTEXT_LABELS = pickLabels(CONTEXT_LABELS, (k) => CONTEXT_MODULE[k] === 'HRM');
const CRM_CONTEXT_LABELS = pickLabels(CONTEXT_LABELS, (k) => CONTEXT_MODULE[k] === 'CRM');
/** "Thử quy tắc" gọi kiểm tra trùng hồ sơ người — ngữ cảnh tạo/nhập lead kiểm tra trong lead CRM nên thử trực tiếp ở form Tạo lead. */
const TESTER_CONTEXT_LABELS = pickLabels(CONTEXT_LABELS, (k) => k !== 'CRM_LEAD_CREATE' && k !== 'CRM_LEAD_INGEST');

const EMPTY_RULE: SavePartyDuplicateRuleRequest = {
  code: '',
  name: '',
  description: '',
  criteria: [],
  action: 'Warn',
  overridePermission: null,
  requireReasonToIgnore: false,
  appliesTo: ['HRM_ONBOARD', 'HRM_EDIT'],
  searchIn: ['EmployeeActive', 'EmployeeFormer', 'Student', 'Parent', 'Other'],
  sortOrder: 100,
  isActive: true,
};

/** Nút chọn mức xử lý ngay trên dòng (HRM-EMP-001 mục 3.1 — không phải mở form). */
const ActionSegment: React.FC<{ value: DuplicateAction; disabled?: boolean; onChange: (v: DuplicateAction) => void; label: string }> = ({
  value,
  disabled,
  onChange,
  label,
}) => (
  <div role="radiogroup" aria-label={label} className="inline-flex overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700">
    {ACTIONS.map((a) => (
      <button
        key={a.value}
        type="button"
        role="radio"
        aria-checked={value === a.value}
        disabled={disabled}
        onClick={() => value !== a.value && onChange(a.value)}
        className={`whitespace-nowrap border-r px-2.5 py-1 text-xs font-medium last:border-r-0 disabled:cursor-not-allowed ${
          value === a.value ? a.active : 'bg-white text-slate-600 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-300'
        }`}
      >
        {a.label}
      </button>
    ))}
  </div>
);

function CheckboxGroup<T extends string>({
  legend,
  options,
  value,
  onChange,
}: {
  legend: string;
  options: Record<T, string>;
  value: T[];
  onChange: (next: T[]) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">{legend}</legend>
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        {(Object.keys(options) as T[]).map((key) => (
          <label key={key} className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-slate-300"
              checked={value.includes(key)}
              onChange={(e) => onChange(e.target.checked ? [...value, key] : value.filter((v) => v !== key))}
            />
            {options[key]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Thiết lập › Quy tắc kiểm tra trùng (DEC-EMP-02/03): tập đoàn sở hữu, pháp nhân chỉ được siết. */
export const DuplicateRulesPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<PartyDuplicateRule | null>(null);
  const [form, setForm] = useState<SavePartyDuplicateRuleRequest | null>(null);
  const [testOpen, setTestOpen] = useState(false);
  const [moduleFilter, setModuleFilter] = useState<ModuleFilter>('ALL');

  const { data: rules = [], isLoading } = useQuery({ queryKey: QUERY_KEY, queryFn: partyDuplicateService.listRules });
  const visibleRules = useMemo(
    () => (moduleFilter === 'ALL' ? rules : rules.filter((r) => ruleModules(r.appliesTo).includes(moduleFilter))),
    [rules, moduleFilter]
  );
  const { data: legalEntities = [] } = useQuery({
    queryKey: ['legal-entities-lookup'],
    queryFn: async () => (await legalEntityService.getLookup()) || [],
    staleTime: 5 * 60 * 1000,
  });

  const onError = (err: any) => {
    toast.error(err?.message || 'Không lưu được quy tắc.');
    queryClient.invalidateQueries({ queryKey: QUERY_KEY });
  };

  const saveMutation = useMutation({
    mutationFn: async ({ id, payload }: { id?: string; payload: SavePartyDuplicateRuleRequest }): Promise<void> => {
      if (id) await partyDuplicateService.updateRule(id, payload);
      else await partyDuplicateService.createRule(payload);
    },
    onSuccess: (_d, v) => {
      toast.success(v.id ? 'Đã cập nhật quy tắc.' : 'Đã thêm quy tắc.');
      setForm(null);
      setEditing(null);
    },
    onError,
    onSettled: () => queryClient.invalidateQueries({ queryKey: QUERY_KEY }),
  });

  const overrideMutation = useMutation({
    mutationFn: ({ rule, legalEntityId, action }: { rule: PartyDuplicateRule; legalEntityId: string; action: 'Block' | 'Warn' | null }) =>
      partyDuplicateService.setOverride(rule.id, legalEntityId, action, rule.rowVersionBase64),
    onSuccess: () => {
      toast.success('Đã lưu mức áp dụng riêng của pháp nhân.');
      setEditing(null);
      setForm(null);
    },
    onError,
    onSettled: () => queryClient.invalidateQueries({ queryKey: QUERY_KEY }),
  });

  const quickUpdate = (rule: PartyDuplicateRule, patch: Partial<SavePartyDuplicateRuleRequest>) =>
    saveMutation.mutate({ id: rule.id, payload: toRequest(rule, patch) });

  const openEdit = (rule: PartyDuplicateRule) => {
    setEditing(rule);
    setForm(toRequest(rule));
  };

  const columns: Column<PartyDuplicateRule>[] = [
    {
      key: 'name',
      header: 'Quy tắc',
      minWidth: '220px',
      render: (r) => (
        <div className="min-w-0">
          {/* Rule 25 §6: mã nội bộ của quy tắc chuyển vào tooltip. */}
          <div className="font-medium text-slate-800 dark:text-slate-100" title={`Mã quy tắc: ${r.code}`}>{r.name}</div>
        </div>
      ),
    },
    {
      key: 'criteria',
      header: 'Tiêu chí (cùng khớp)',
      width: '220px',
      render: (r) => (
        <div className="flex flex-wrap gap-1">
          {(r.criteria ?? []).map((c) => (
            <Badge key={c} variant="secondary" size="sm" className="whitespace-nowrap">
              {criterionLabel(c)}
            </Badge>
          ))}
        </div>
      ),
    },
    {
      key: 'appliesTo',
      header: 'Áp dụng ở',
      width: '200px',
      render: (r) => (
        <div className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2" title={(r.appliesTo ?? []).map(contextLabel).join(', ')}>
          {(r.appliesTo ?? []).map(contextLabel).join(', ') || '—'}
        </div>
      ),
    },
    {
      key: 'action',
      header: 'Mức xử lý',
      width: '210px',
      render: (r) => (
        <div className="space-y-1">
          <Can permission={MANAGE} fallback={<Badge variant="outline" size="sm">{ACTIONS.find((a) => a.value === r.action)?.label}</Badge>}>
            <ActionSegment label={`Mức xử lý của ${r.name}`} value={r.action} disabled={saveMutation.isPending} onChange={(v) => quickUpdate(r, { action: v })} />
          </Can>
          {r.overrides.length > 0 && (
            <div className="text-xs text-slate-500">
              Riêng {r.overrides.length} pháp nhân: {r.overrides.map((o) => `${o.legalEntityName ?? 'PN'} → ${o.action === 'Block' ? 'Chặn' : 'Cảnh báo'}`).join('; ')}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'override',
      header: 'Ai được vượt chặn',
      width: '170px',
      render: (r) =>
        r.action !== 'Block' ? (
          <span className="text-xs text-slate-400">—</span>
        ) : (
          <span className="text-xs text-slate-700 dark:text-slate-200">
            {OVERRIDE_PERMISSION_OPTIONS.find((o) => o.value === (r.overridePermission ?? ''))?.label ?? r.overridePermission}
          </span>
        ),
    },
    {
      key: 'active',
      header: 'Bật',
      width: '70px',
      align: 'center',
      render: (r) => (
        <Can permission={MANAGE} fallback={<StatusBadge status={r.isActive ? 'Active' : 'Inactive'} label={r.isActive ? 'Đang bật' : 'Đã tắt'} size="sm" />}>
          <Switch aria-label={`Bật quy tắc ${r.name}`} checked={r.isActive} disabled={saveMutation.isPending} onCheckedChange={(c) => quickUpdate(r, { isActive: c })} />
        </Can>
      ),
    },
    {
      key: 'actions',
      header: '',
      width: '60px',
      align: 'right',
      render: (r) => (
        <Can permission={MANAGE}>
          <Button variant="ghost" size="icon" title="Sửa" aria-label={`Sửa ${r.name}`} onClick={() => openEdit(r)}>
            <Edit2 className="h-4 w-4" />
          </Button>
        </Can>
      ),
    },
  ];

  return (
    <PageContainer
      compact
      title="Quy tắc kiểm tra trùng"
      subtitle="Hệ thống dùng các quy tắc này để cảnh báo hoặc chặn khi tạo hồ sơ người đã có (CCCD, họ tên + ngày sinh, SĐT, email)"
      breadcrumbs={[{ label: 'Cấu hình nghiệp vụ' }, { label: 'Quy tắc kiểm tra trùng' }]}
      actions={
        <div className="flex items-center gap-2">
          <div role="radiogroup" aria-label="Lọc theo phân hệ" className="inline-flex h-[26px] overflow-hidden rounded-md border border-slate-200 dark:border-slate-700">
            {MODULE_FILTERS.map((f) => (
              <button
                key={f.value}
                type="button"
                role="radio"
                aria-checked={moduleFilter === f.value}
                onClick={() => setModuleFilter(f.value)}
                className={`whitespace-nowrap border-r px-2.5 text-xs font-medium last:border-r-0 dark:border-slate-700 ${
                  moduleFilter === f.value
                    ? 'bg-slate-800 text-white dark:bg-slate-200 dark:text-slate-900'
                    : 'bg-white text-slate-600 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <Button variant="outline" size="sm" onClick={() => setTestOpen(true)} title="Thử quy tắc" aria-label="Thử quy tắc">
            <FlaskConical className="h-4 w-4 2xl:mr-1.5" /> <span className="hidden 2xl:inline">Thử quy tắc</span>
          </Button>
          <Can permission={MANAGE}>
            <Button size="sm" onClick={() => { setEditing(null); setForm({ ...EMPTY_RULE }); }}>
              <Plus className="mr-1.5 h-4 w-4" /> Thêm quy tắc
            </Button>
          </Can>
        </div>
      }
    >
      <DataGrid
        columns={columns}
        data={visibleRules}
        rowKey={(r) => r.id}
        isLoading={isLoading}
        density="compact"
        emptyTitle={moduleFilter === 'ALL' ? 'Chưa có quy tắc nào' : 'Không có quy tắc nào cho phân hệ này'}
      />

      <SideDrawer
        isOpen={!!form}
        onClose={() => { setForm(null); setEditing(null); }}
        title={editing ? `Sửa quy tắc: ${editing.name}` : 'Thêm quy tắc kiểm tra trùng'}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => { setForm(null); setEditing(null); }}>Hủy</Button>
            <Button
              isLoading={saveMutation.isPending}
              onClick={() => {
                if (!form) return;
                if (!form.code.trim() || !form.name.trim()) return toast.error('Nhập mã và tên quy tắc.');
                if (form.criteria.length === 0) return toast.error('Chọn ít nhất một tiêu chí.');
                const windowError = validateCriteriaWindows(form.criteria);
                if (windowError) return toast.error(windowError);
                // Cửa sổ thời gian chỉ có nghĩa khi tìm trong lead CRM — bỏ đi nếu quy tắc không tìm trong lead.
                const criteria = serializeCriteria(parseCriteria(form.criteria), supportsCriteriaWindow(form.searchIn));
                saveMutation.mutate({ id: editing?.id, payload: { ...form, criteria } });
              }}
            >
              Lưu
            </Button>
          </div>
        }
      >
        {form && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Input id="dup-rule-code" label="Mã" required disabled={!!editing} value={form.code} placeholder="VD: NAME_PHONE"
                onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} />
              <div className="sm:col-span-2">
                <Input id="dup-rule-name" label="Tên quy tắc" required value={form.name} placeholder="VD: Trùng họ tên + SĐT"
                  onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
            </div>
            <CriteriaEditor value={form.criteria} allowWindows={supportsCriteriaWindow(form.searchIn)}
              onChange={(criteria) => setForm({ ...form, criteria })} />
            <div>
              <div className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">Mức xử lý</div>
              <ActionSegment label="Mức xử lý" value={form.action} onChange={(action) => setForm({ ...form, action })} />
            </div>
            {form.action === 'Block' && (
              <Select
                label="Ai được vượt chặn (bắt buộc ghi lý do)"
                options={OVERRIDE_PERMISSION_OPTIONS.map((o) => ({ value: o.value || '__NONE__', label: o.label }))}
                value={form.overridePermission || '__NONE__'}
                isClearable={false}
                onChange={(v: any) => {
                  const next = String(v?.target?.value ?? v ?? '');
                  setForm({ ...form, overridePermission: next === '__NONE__' ? null : next });
                }}
              />
            )}
            {form.action === 'Warn' && (
              <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                <Switch aria-label="Bắt buộc lý do khi bỏ qua cảnh báo" checked={form.requireReasonToIgnore}
                  onCheckedChange={(c) => setForm({ ...form, requireReasonToIgnore: c })} />
                Bắt buộc ghi lý do khi chọn "Không phải người này"
              </label>
            )}
            <CheckboxGroup<DuplicateContext> legend="Áp dụng ở — Nhân sự" options={HRM_CONTEXT_LABELS} value={form.appliesTo}
              onChange={(appliesTo) => setForm({ ...form, appliesTo })} />
            <CheckboxGroup<DuplicateContext> legend="Áp dụng ở — CRM" options={CRM_CONTEXT_LABELS} value={form.appliesTo}
              onChange={(appliesTo) => setForm({ ...form, appliesTo })} />
            <CheckboxGroup<DuplicatePersonGroup> legend="Tìm trong nhóm" options={GROUP_LABELS} value={form.searchIn}
              onChange={(searchIn) => setForm({ ...form, searchIn })} />
            <Textarea label="Ghi chú" rows={2} value={form.description ?? ''} onChange={(e) => setForm({ ...form, description: e.target.value })} />

            {editing && (
              <section className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">Áp dụng riêng theo pháp nhân</div>
                <p className="text-xs text-slate-500">Pháp nhân chỉ được siết hơn mức chung (vd. Cảnh báo → Chặn), không được nới.</p>
                {legalEntities.map((le) => {
                  const current = editing.overrides.find((o) => o.legalEntityId === le.id)?.action ?? '';
                  const options = [
                    { value: '__SAME__', label: 'Theo mức chung' },
                    ...(editing.action === 'Off' ? [{ value: 'Warn', label: 'Cảnh báo' }] : []),
                    ...(editing.action !== 'Block' ? [{ value: 'Block', label: 'Chặn' }] : []),
                  ];
                  return (
                    <div key={le.id} className="flex items-center justify-between gap-3">
                      <span className="min-w-0 truncate text-sm text-slate-700 dark:text-slate-200" title={le.name}>{le.name}</span>
                      <div className="w-44 shrink-0">
                        <Select
                          aria-label={`Mức áp dụng riêng cho ${le.name}`}
                          options={options}
                          value={current || '__SAME__'}
                          isClearable={false}
                          size="sm"
                          disabled={editing.action === 'Block' || overrideMutation.isPending}
                          onChange={(v: any) => {
                            const next = String(v?.target?.value ?? v ?? '');
                            overrideMutation.mutate({ rule: editing, legalEntityId: le.id, action: next === '__SAME__' ? null : (next as 'Block' | 'Warn') });
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </section>
            )}
          </div>
        )}
      </SideDrawer>

      <RuleTester isOpen={testOpen} onClose={() => setTestOpen(false)} legalEntities={legalEntities} />
    </PageContainer>
  );
};

/** "Thử quy tắc": nhập thử thông tin một người để xem quy tắc nào khớp (không lưu gì). */
const RuleTester: React.FC<{ isOpen: boolean; onClose: () => void; legalEntities: { id: string; name: string }[] }> = ({
  isOpen,
  onClose,
  legalEntities,
}) => {
  const [input, setInput] = useState({ idNumber: '', fullName: '', dateOfBirth: '', phone: '', email: '' });
  const [context, setContext] = useState<DuplicateContext>('HRM_ONBOARD');
  const [legalEntityId, setLegalEntityId] = useState('');
  const check = useDuplicateCheck(input, { context, legalEntityId: legalEntityId || undefined, enabled: isOpen });

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Thử quy tắc kiểm tra trùng" size="lg">
      <div className="space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Select label="Ngữ cảnh" isClearable={false} options={Object.entries(TESTER_CONTEXT_LABELS).map(([value, label]) => ({ value, label }))}
            helperText="Quy tắc tạo / nhập lead: thử trực tiếp ở form Tạo lead (CRM)." 
            value={context} onChange={(v: any) => setContext(String(v?.target?.value ?? v) as DuplicateContext)} />
          <Select label="Pháp nhân" isClearable={false}
            options={[{ value: '__NONE__', label: 'Mức chung' }, ...legalEntities.map((le) => ({ value: le.id, label: le.name }))]}
            value={legalEntityId || '__NONE__'}
            onChange={(v: any) => { const n = String(v?.target?.value ?? v ?? ''); setLegalEntityId(n === '__NONE__' ? '' : n); }} />
          <Input id="dup-test-id" label="Số CCCD" value={input.idNumber} onChange={(e) => setInput({ ...input, idNumber: e.target.value })} />
          <Input id="dup-test-name" label="Họ và tên" value={input.fullName} onChange={(e) => setInput({ ...input, fullName: e.target.value })} />
          <Input id="dup-test-dob" label="Ngày sinh" type="date" value={input.dateOfBirth} onChange={(e) => setInput({ ...input, dateOfBirth: e.target.value })} />
          <Input id="dup-test-phone" label="Số điện thoại" value={input.phone} onChange={(e) => setInput({ ...input, phone: e.target.value })} />
          <Input id="dup-test-email" label="Email" value={input.email} onChange={(e) => setInput({ ...input, email: e.target.value })} />
        </div>
        {check.data && check.data.matches.length === 0 && !check.isChecking && (
          <p className="text-sm text-emerald-700 dark:text-emerald-300">Không khớp quy tắc nào — sẽ được tạo mới bình thường.</p>
        )}
        <DuplicateMatchesPanel matches={check.data?.matches ?? []} isChecking={check.isChecking} state={{ ignoredPartyIds: [], reason: '' }} onChange={() => undefined} />
      </div>
    </Modal>
  );
};

export default DuplicateRulesPage;
