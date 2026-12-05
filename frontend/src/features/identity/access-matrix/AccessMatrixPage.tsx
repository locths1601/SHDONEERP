import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Columns3, RefreshCw, Save, Undo2 } from 'lucide-react';
import { Button, CustomSelect, PageContainer, SearchInput } from '@/components/common';
import { ServerPagination } from '@/components/common/ServerPagination';
import { useAuthStore } from '@/stores/authStore';
import { useAccessMatrix, useMembershipMatrix, useSaveAccessMatrix, type MatrixGroup, type MatrixPermission, type MembershipRow, type PermissionCategory } from './api';
import { ADMIN_GROUP, cellKey, computeChanges, groupRows, reconcileCurrent, toGrantSet } from './matrixModel';
import { MembershipEditorModal } from './MembershipEditorModal';
import { PermissionHoldersModal } from './PermissionHoldersModal';
import { PermissionMatrixGrid } from './PermissionMatrixGrid';
import { ScopeMatrixGrid } from './ScopeMatrixGrid';
import { useViewportFitHeight } from '@/hooks/useViewportFitHeight';

type TabId = 'Functional' | 'Business' | 'Scope';
const TABS: Array<{ id: TabId; label: string; short: string }> = [
  { id: 'Functional', label: 'Quyền chức năng', short: 'Chức năng' },
  { id: 'Business', label: 'Quyền nghiệp vụ', short: 'Nghiệp vụ' },
  { id: 'Scope', label: 'Phạm vi dữ liệu', short: 'Phạm vi' },
];
const HIDDEN_KEY = 'shd.identity.access-matrix.hidden-groups.v1';

const readHidden = (): string[] => {
  try { return JSON.parse(window.localStorage.getItem(HIDDEN_KEY) ?? '[]') as string[]; } catch { return []; }
};

/** Chọn nhóm hiển thị thành cột (ghi nhớ trên trình duyệt). */
const GroupColumnPicker: React.FC<{ groups: MatrixGroup[]; hidden: string[]; onChange: (hidden: string[]) => void }> = ({ groups, hidden, onChange }) => {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDoc = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);
  const shown = groups.filter((g) => !hidden.includes(g.id)).length;
  return (
    <div className="relative" ref={box}>
      <Button variant="outline" size="sm" className="gap-1" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label="Chọn nhóm hiển thị" title="Chọn nhóm hiển thị">
        <Columns3 className="h-4 w-4" /><span className="hidden md:inline">Nhóm {shown}/{groups.length}</span>
      </Button>
      {open && (
        <div className="absolute right-0 z-40 mt-1 max-h-80 w-64 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2 shadow-lg dark:border-slate-700 dark:bg-slate-900">
          {groups.map((g) => (
            <label key={g.id} className="flex items-center gap-2 rounded px-2 py-1 text-sm hover:bg-slate-50 dark:hover:bg-slate-800">
              <input type="checkbox" checked={!hidden.includes(g.id)}
                onChange={(e) => onChange(e.target.checked ? hidden.filter((x) => x !== g.id) : [...hidden, g.id])} />
              <span className="min-w-0 truncate">{g.name}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
};

/**
 * Quản trị hệ thống → Ma trận phân quyền (thiết kế 2026-11-27 §5.5): nhóm × quyền chức năng / nghiệp vụ,
 * người dùng × nhóm với phạm vi dữ liệu.
 */
export const AccessMatrixPage: React.FC = () => {
  // Rule 25 mục 4: chiều cao khung bảng đo theo chỗ còn lại của màn hình, không đoán hằng số.
  const viewportFit = useViewportFitHeight({ minHeight: 300 });
  const isAdmin = useAuthStore((s) => s.isSystemAdmin());
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canAssign = hasPermission('identity.permission.assign');
  const canEditMembers = hasPermission('identity.group.assign');
  const [tab, setTab] = useState<TabId>('Functional');
  const [search, setSearch] = useState('');
  const [module, setModule] = useState('');
  const [diffOnly, setDiffOnly] = useState(false);
  const [hidden, setHidden] = useState<string[]>(readHidden);
  const [holders, setHolders] = useState<MatrixPermission | null>(null);
  const [conflict, setConflict] = useState(false);
  const [editing, setEditing] = useState<{ user: MembershipRow; group: MatrixGroup } | null>(null);
  const [scopeSearch, setScopeSearch] = useState('');
  const [scopeQuery, setScopeQuery] = useState({ searchTerm: undefined as string | undefined, pageNumber: 1, pageSize: 50 });

  const { data, isLoading, isError, error, refetch, isFetching } = useAccessMatrix();
  const original = useMemo(() => toGrantSet(data?.grants ?? []), [data]);
  const [current, setCurrent] = useState<Set<string>>(new Set());
  const prevOriginal = useRef<Set<string>>(new Set());
  useEffect(() => {
    // Tải lại không được làm mất các ô đã tick chưa lưu (review đợt 2 I1)
    setCurrent((prev) => reconcileCurrent(prevOriginal.current, prev, original));
    prevOriginal.current = original;
  }, [original]);
  useEffect(() => { try { window.localStorage.setItem(HIDDEN_KEY, JSON.stringify(hidden)); } catch { /* bỏ qua */ } }, [hidden]);
  useEffect(() => {
    const t = window.setTimeout(() => setScopeQuery((q) => ({ ...q, pageNumber: 1, searchTerm: scopeSearch.trim() || undefined })), 300);
    return () => window.clearTimeout(t);
  }, [scopeSearch]);

  const groups = useMemo(() => (data?.groups ?? []).filter((g) => !hidden.includes(g.id)), [data, hidden]);
  const modules = useMemo(() => [...new Set((data?.permissions ?? []).map((p) => p.moduleName))], [data]);
  const blocks = useMemo(() => (tab === 'Scope' || !data ? [] : groupRows(data.permissions, {
    category: tab as PermissionCategory, search, module: module || undefined, diffOnly, groups, current,
  })), [data, tab, search, module, diffOnly, groups, current]);
  const changes = useMemo(() => computeChanges(original, current), [original, current]);
  const save = useSaveAccessMatrix();
  const members = useMembershipMatrix(scopeQuery, tab === 'Scope');

  const toggle = (groupId: string, permissionId: string, value: boolean) =>
    setCurrent((s) => { const n = new Set(s); const k = cellKey(groupId, permissionId); if (value) n.add(k); else n.delete(k); return n; });
  const toggleMany = (groupId: string, permissionIds: string[], value: boolean) =>
    setCurrent((s) => { const n = new Set(s); permissionIds.forEach((p) => { const k = cellKey(groupId, p); if (value) n.add(k); else n.delete(k); }); return n; });

  const onSave = async () => {
    if (!data) return;
    const touched = [...new Set(changes.map((c) => c.userGroupId))];
    const groupVersions = touched.map((id) => ({ userGroupId: id, rowVersionBase64: data.groups.find((g) => g.id === id)?.rowVersionBase64 ?? '' }));
    try { await save.mutateAsync({ changes, groupVersions }); }
    catch (e) { if ((e as { status?: number }).status === 409) setConflict(true); }
  };

  const allStaffShown = groups.some((g) => g.code === 'ALL_STAFF');
  const forbidden = (error as { status?: number } | null)?.status === 403;

  return (
    <PageContainer compact title="Ma trận phân quyền" subtitle="Nhóm × quyền chức năng / nghiệp vụ và người dùng × nhóm theo phạm vi dữ liệu"
      headerMeta={data ? <span className="whitespace-nowrap text-xs text-slate-500">{data.permissions.length} quyền · {data.groups.length} nhóm</span> : undefined}
      breadcrumbs={[{ label: 'Trang chủ', href: '/' }, { label: 'Quản trị hệ thống' }, { label: 'Ma trận phân quyền' }]}>
      <div className="space-y-2.5 pb-16">
        <div className="flex min-w-0 items-center justify-between gap-2 py-0.5">
          <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto scrollbar-none">
            <div role="tablist" aria-label="Lớp phân quyền" className="flex shrink-0 rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800">
              {TABS.map((t) => (
                <button key={t.id} role="tab" type="button" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
                  className={`whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium short:py-0.5 ${tab === t.id ? 'bg-white text-blue-700 shadow-sm dark:bg-slate-900 dark:text-blue-300' : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'}`}>
                  <span className="hidden sm:inline">{t.label}</span><span className="sm:hidden">{t.short}</span>
                </button>
              ))}
            </div>
            {tab === 'Scope' ? (
              <div className="w-56 shrink-0 max-sm:w-40"><SearchInput value={scopeSearch} onChange={setScopeSearch} placeholder="Tên, tên đăng nhập, mã NV" /></div>
            ) : (
              <>
                <div className="w-52 shrink-0 max-sm:w-40"><SearchInput value={search} onChange={setSearch} placeholder="Tên hoặc mã quyền" /></div>
                <div className="w-48 shrink-0">
                  <CustomSelect size="sm" value={module} onChange={(v) => setModule(v || '')} ariaLabel="Phân hệ" placeholder="Mọi phân hệ"
                    options={[{ value: '', label: 'Mọi phân hệ' }, ...modules.map((m) => ({ value: m, label: m }))]} />
                </div>
                <label className="flex shrink-0 items-center gap-1.5 whitespace-nowrap text-xs text-slate-600 dark:text-slate-300">
                  <input type="checkbox" checked={diffOnly} onChange={(e) => setDiffOnly(e.target.checked)} /> Chỉ hàng khác nhau
                </label>
              </>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {data && <GroupColumnPicker groups={data.groups} hidden={hidden} onChange={setHidden} />}
            <Button variant="outline" size="sm" aria-label="Làm mới" title="Làm mới" onClick={() => { refetch(); if (tab === 'Scope') members.refetch(); }}>
              <RefreshCw className={`h-4 w-4 ${isFetching || members.isFetching ? 'animate-spin' : ''}`} />
            </Button>
          </div>
        </div>

        {conflict && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            <span>Có nhóm vừa được người khác chỉnh. Tải lại ma trận để xem bản mới nhất (các thay đổi chưa lưu sẽ mất).</span>
            <Button size="sm" variant="outline" onClick={() => { setConflict(false); prevOriginal.current = new Set(); setCurrent(new Set()); refetch(); }}>Tải lại</Button>
          </div>
        )}
        {tab !== 'Scope' && allStaffShown && changes.some((c) => data?.groups.find((g) => g.id === c.userGroupId)?.code === 'ALL_STAFF') && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200 short:whitespace-nowrap short:overflow-hidden short:text-ellipsis">
            Bạn đang đổi quyền của nhóm <b>Toàn bộ nhân viên</b> — áp dụng cho mọi tài khoản đã gắn hồ sơ nhân sự.
          </div>
        )}

        <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
          {isLoading ? (
            <div className="py-16 text-center text-xs text-slate-400">Đang tải ma trận…</div>
          ) : isError ? (
            <div className="space-y-2 py-12 text-center text-xs text-rose-500">
              <p>{forbidden ? 'Bạn không có quyền xem ma trận phân quyền.' : (error as Error | null)?.message || 'Không tải được ma trận.'}</p>
              {!forbidden && <Button variant="outline" size="sm" onClick={() => refetch()}>Thử lại</Button>}
            </div>
          ) : groups.length === 0 ? (
            <div className="py-16 text-center text-xs text-slate-400">Chưa chọn nhóm nào để hiển thị — bấm nút <b>Nhóm</b> để chọn.</div>
          ) : tab === 'Scope' ? (
            <>
              <div ref={viewportFit.ref} style={viewportFit.style} className="relative min-h-[300px] overflow-auto short:min-h-[240px]">
                {members.isLoading ? (
                  <div className="py-16 text-center text-xs text-slate-400">Đang tải người dùng…</div>
                ) : (members.data?.items.length ?? 0) === 0 ? (
                  <div className="py-16 text-center text-xs text-slate-400">Không có người dùng phù hợp.</div>
                ) : (
                  <ScopeMatrixGrid rows={members.data!.items} groups={groups} onOpen={(user, group) => setEditing({ user, group })} />
                )}
              </div>
              <ServerPagination page={scopeQuery.pageNumber} pageSize={scopeQuery.pageSize} totalItems={members.data?.totalItems ?? 0} isFetching={members.isFetching} itemLabel="người dùng"
                onPageChange={(p) => setScopeQuery((q) => ({ ...q, pageNumber: p }))} onPageSizeChange={(size) => setScopeQuery((q) => ({ ...q, pageNumber: 1, pageSize: size }))} />
            </>
          ) : (
            <div ref={viewportFit.ref} style={viewportFit.style} className="relative min-h-[300px] overflow-auto short:min-h-[240px]">
              <PermissionMatrixGrid blocks={blocks} groups={groups} current={current} original={original} isAdmin={isAdmin} canAssign={canAssign}
                onToggle={toggle} onToggleMany={toggleMany} onShowHolders={setHolders} />
            </div>
          )}
        </div>
      </div>

      {tab !== 'Scope' && changes.length > 0 && (
        <div className="fixed inset-x-0 bottom-3 z-40 flex justify-center px-4">
          <div className="flex w-full max-w-xl items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-xl dark:border-slate-700 dark:bg-slate-900">
            <span className="text-sm text-slate-700 dark:text-slate-200"><b>{changes.length}</b> thay đổi chưa lưu</span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" className="gap-1" onClick={() => setCurrent(new Set(original))}><Undo2 className="h-4 w-4" /><span className="hidden sm:inline">Hủy</span></Button>
              <Button size="sm" className="gap-1" isLoading={save.isPending} onClick={onSave}><Save className="h-4 w-4" /> Lưu</Button>
            </div>
          </div>
        </div>
      )}

      <PermissionHoldersModal permission={holders} onClose={() => setHolders(null)} />
      <MembershipEditorModal user={editing ? members.data?.items.find((u) => u.userId === editing.user.userId) ?? editing.user : null}
        group={editing?.group ?? null} canEdit={canEditMembers && (editing?.group.code !== ADMIN_GROUP || isAdmin)} onClose={() => setEditing(null)} />
    </PageContainer>
  );
};
