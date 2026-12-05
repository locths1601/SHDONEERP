import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { KeyRound, Lock, LockOpen, Plus, Trash2, UserCog } from 'lucide-react';
import { Button, ConfirmDialog, Input, Modal, SideDrawer, StatusBadge, Tabs, Textarea, type TabItem } from '@/components/common';
import { Can } from '@/components/common/AuthGuards';
import { formatUtcDateTime } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';
import { ProviderMark } from '@/features/identity/sso/SsoButtons';
import type { UserExternalLogin } from '@/features/identity/sso/api';
import { ACCOUNT_STATUS, deriveAccountStatus, lockSourceLabel, loginMethodLabel } from './accountStatus';
import { useAccountMutation, useUserAccount, userAccountService, type BulkCandidate } from './api';
import { EmployeeCandidatePicker } from './pickers';
import { TemporaryPasswordModal } from './TemporaryPasswordModal';

const SCOPE_LABEL: Record<string, string> = { Global: 'Toàn hệ thống', LegalEntity: 'Pháp nhân', BusinessUnit: 'Đơn vị', Branch: 'Chi nhánh' };

const Fact: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="grid grid-cols-[9rem_1fr] gap-2 py-1 text-sm max-sm:grid-cols-1 max-sm:gap-0.5">
    <span className="text-slate-500">{label}</span>
    <span className="min-w-0 break-words text-slate-800 dark:text-slate-100">{children}</span>
  </div>
);

/** Chi tiết một tài khoản: thông tin (sửa), hồ sơ nhân sự (gắn / bỏ), nhóm & phạm vi; khóa / mở / đặt lại mật khẩu. */
export const UserAccountDrawer: React.FC<{ id: string | null; onClose: () => void }> = ({ id, onClose }) => {
  const { data: u, isLoading, isError, error, refetch } = useUserAccount(id);
  const currentUserId = useAuthStore((s) => s.user?.id);
  const [tab, setTab] = useState('info');
  const [form, setForm] = useState({ email: '', fullName: '', phoneNumber: '' });
  const [lockOpen, setLockOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [resetOpen, setResetOpen] = useState(false);
  const [tempPassword, setTempPassword] = useState<string | null>(null);
  const [addEmployee, setAddEmployee] = useState<BulkCandidate | null>(null);
  const [conflict, setConflict] = useState(false);
  const [unlinkTarget, setUnlinkTarget] = useState<UserExternalLogin | null>(null);

  useEffect(() => { setTab('info'); }, [id]);
  useEffect(() => {
    if (u) { setForm({ email: u.email, fullName: u.fullName, phoneNumber: u.phoneNumber ?? '' }); setConflict(false); }
  }, [u]);

  const update = useAccountMutation((v: typeof form) =>
    userAccountService.update(id!, { ...v, phoneNumber: v.phoneNumber || null, rowVersionBase64: u?.rowVersionBase64 ?? '' }), () => 'Đã lưu thông tin tài khoản.');
  const lock = useAccountMutation((r: string) => userAccountService.lock(id!, r), () => 'Đã khóa tài khoản và đăng xuất mọi phiên.');
  const unlock = useAccountMutation(() => userAccountService.unlock(id!), () => 'Đã mở khóa tài khoản.');
  const reset = useAccountMutation(() => userAccountService.resetPassword(id!), () => null);
  const unlinkSso = useAccountMutation((loginId: string) => userAccountService.removeExternalLogin(id!, loginId), () => 'Đã gỡ liên kết đăng nhập.');
  const links = useAccountMutation((ids: string[]) => userAccountService.setEmployeeLinks(id!, ids), () => 'Đã cập nhật hồ sơ nhân sự gắn với tài khoản.');

  const status = u ? deriveAccountStatus(u) : null;
  const isSelf = Boolean(u && u.id === currentUserId);
  const tabs: TabItem[] = [
    { id: 'info', label: 'Thông tin' },
    { id: 'employees', label: 'Hồ sơ nhân sự', count: u?.employees.length },
    { id: 'groups', label: 'Nhóm & phạm vi', count: u?.memberships.length },
    { id: 'logins', label: 'Đăng nhập', count: u?.externalLogins?.length },
  ];
  const dirty = Boolean(u && (form.email !== u.email || form.fullName !== u.fullName || form.phoneNumber !== (u.phoneNumber ?? '')));

  const save = async () => {
    try { await update.mutateAsync(form); } catch (e) { if ((e as { status?: number }).status === 409) setConflict(true); }
  };

  return (
    <SideDrawer isOpen={Boolean(id)} onClose={onClose} icon={<UserCog className="h-4 w-4" />}
      title={u ? u.fullName : 'Tài khoản'} subtitle={u ? `${u.username} · ${u.email}` : undefined}
      footer={u ? (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Can permission="identity.user.manage">
            <Button variant="outline" className="gap-1" onClick={() => setResetOpen(true)}><KeyRound className="h-4 w-4" /> Đặt lại mật khẩu</Button>
            {u.isActive ? (
              <Button variant="danger" className="gap-1" disabled={isSelf} title={isSelf ? 'Không thể tự khóa tài khoản của mình' : undefined}
                onClick={() => { setReason(''); setLockOpen(true); }}><Lock className="h-4 w-4" /> Khóa</Button>
            ) : (
              <Button className="gap-1" isLoading={unlock.isPending} onClick={() => unlock.mutate(undefined)}><LockOpen className="h-4 w-4" /> Mở khóa</Button>
            )}
          </Can>
        </div>
      ) : undefined}>
      {isLoading ? (
        <p className="p-4 text-sm text-slate-500">Đang tải…</p>
      ) : isError || !u ? (
        <div className="space-y-2 p-6 text-center text-sm text-rose-500">
          <p>{(error as Error | null)?.message || 'Không tải được tài khoản (có thể bạn không có quyền xem).'}</p>
          <Button variant="outline" size="sm" onClick={() => refetch()}>Thử lại</Button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {status && <StatusBadge status={status} label={ACCOUNT_STATUS[status].label} tone={ACCOUNT_STATUS[status].tone} />}
            {u.isAdministrator && <StatusBadge status="admin" label="Quản trị viên" tone="purple" />}
            {!u.isActive && u.lockSource && <span className="text-xs text-slate-500">{lockSourceLabel(u.lockSource)}{u.lockReason ? ` — ${u.lockReason}` : ''}</span>}
          </div>
          <Tabs tabs={tabs} activeTab={tab} onChange={setTab} size="sm" />

          {tab === 'info' && (
            <div className="space-y-4">
              {conflict && (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  <span>Tài khoản vừa được người khác sửa. Tải lại để xem bản mới nhất.</span>
                  <Button size="sm" variant="outline" onClick={() => { setConflict(false); refetch(); }}>Tải lại</Button>
                </div>
              )}
              <section className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                <Fact label="Tên đăng nhập"><span className="font-mono">{u.username}</span></Fact>
                <Fact label="Đăng nhập bằng">{loginMethodLabel(u.hasPassword, (u.externalLogins?.length ?? 0) > 0)}</Fact>
                <Fact label="Lần đăng nhập cuối">{u.lastLoginAtUtc ? formatUtcDateTime(u.lastLoginAtUtc) : 'Chưa đăng nhập'}</Fact>
                <Fact label="Đổi mật khẩu lúc">{u.passwordChangedAtUtc ? formatUtcDateTime(u.passwordChangedAtUtc) : '—'}</Fact>
                {u.lockoutEndUtc && new Date(u.lockoutEndUtc) > new Date() && (
                  <Fact label="Khóa tạm tới"><span className="text-amber-700">{formatUtcDateTime(u.lockoutEndUtc)} (đăng nhập sai nhiều lần)</span></Fact>
                )}
                <Fact label="Tạo lúc">{formatUtcDateTime(u.createdAtUtc)}{u.createdByName ? ` · bởi ${u.createdByName}` : ''}</Fact>
              </section>
              <Can permission="identity.user.edit" fallback={null}>
                <section className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Input id="acc-edit-email" label="Email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
                    <Input id="acc-edit-name" label="Họ và tên" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
                    <Input id="acc-edit-phone" label="Số điện thoại" value={form.phoneNumber} onChange={(e) => setForm({ ...form, phoneNumber: e.target.value })} />
                  </div>
                  <div className="flex justify-end">
                    <Button disabled={!dirty} isLoading={update.isPending} onClick={save}>Lưu thông tin</Button>
                  </div>
                </section>
              </Can>
            </div>
          )}

          {tab === 'employees' && (
            <div className="space-y-3">
              {u.employees.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-sm text-slate-500 dark:border-slate-700">
                  Chưa gắn hồ sơ nhân sự — tài khoản này chưa dùng được các chức năng tự phục vụ (đơn nghỉ việc, phiếu phỏng vấn…).
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                  {u.employees.map((e) => (
                    <li key={e.employeeId} className="flex min-w-0 items-center justify-between gap-2 px-3 py-2">
                      <div className="min-w-0">
                        <Link to={`/hrm/employees/${e.employeeId}`} className="block truncate font-medium text-blue-700 hover:underline dark:text-blue-400">{e.employeeCode} · {e.fullName}</Link>
                        <span className="block truncate text-xs text-slate-500">{[e.jobTitle, e.legalEntityName, e.workEmail].filter(Boolean).join(' · ')}</span>
                      </div>
                      <Can permission="identity.user.edit">
                        <Button variant="ghost" size="sm" aria-label={`Bỏ gắn ${e.employeeCode}`} title="Bỏ gắn hồ sơ" isLoading={links.isPending}
                          onClick={() => links.mutate(u.employees.filter((x) => x.employeeId !== e.employeeId).map((x) => x.employeeId))}>
                          <Trash2 className="h-4 w-4 text-rose-600" />
                        </Button>
                      </Can>
                    </li>
                  ))}
                </ul>
              )}
              <Can permission="identity.user.edit">
                <div className="flex items-end gap-2">
                  <div className="min-w-0 flex-1"><EmployeeCandidatePicker value={addEmployee} onChange={setAddEmployee} label="Gắn thêm hồ sơ" id="acc-link-employee" /></div>
                  <Button className="shrink-0 gap-1" disabled={!addEmployee} isLoading={links.isPending}
                    onClick={async () => {
                      if (!addEmployee) return;
                      try { await links.mutateAsync([...u.employees.map((x) => x.employeeId), addEmployee.employeeId]); setAddEmployee(null); } catch { /* toast */ }
                    }}><Plus className="h-4 w-4" /> Gắn</Button>
                </div>
              </Can>
            </div>
          )}

          {tab === 'logins' && (
            <div className="space-y-3">
              {(u.externalLogins ?? []).length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-sm text-slate-500 dark:border-slate-700">Chưa liên kết Microsoft / Google.</p>
              ) : (
                <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                  {u.externalLogins.map((l) => (
                    <li key={l.id} className="flex items-center justify-between gap-2 px-3 py-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <ProviderMark provider={l.provider} className="h-5 w-5 shrink-0" />
                        <div className="min-w-0 text-sm">
                          <span className="block font-medium text-slate-800 dark:text-slate-100">{l.provider}</span>
                          <span className="block break-all text-xs text-slate-500">
                            {l.emailAtLink ?? '—'} · liên kết {formatUtcDateTime(l.linkedAtUtc)}{l.lastUsedAtUtc ? ` · dùng gần nhất ${formatUtcDateTime(l.lastUsedAtUtc)}` : ''}
                          </span>
                        </div>
                      </div>
                      <Can permission="identity.user.manage" fallback={null}>
                        <Button variant="ghost" size="sm" aria-label={`Gỡ liên kết ${l.provider}`} onClick={() => setUnlinkTarget(l)}>
                          <Trash2 className="h-4 w-4 text-rose-600" />
                        </Button>
                      </Can>
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-xs text-slate-500">
                Nhân viên có email công việc trên hồ sơ được tự liên kết ở lần đăng nhập SSO đầu tiên. Quản trị viên và tài khoản không gắn hồ sơ tự liên kết ở trang Tài khoản của tôi.
              </p>
            </div>
          )}

          {tab === 'groups' && (
            <div className="space-y-3">
              {u.memberships.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-sm text-slate-500 dark:border-slate-700">Chưa thuộc nhóm quyền nào.</p>
              ) : (
                <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                  {u.memberships.map((m) => (
                    <li key={m.membershipId} className="px-3 py-2">
                      <span className="block font-medium text-slate-800 dark:text-slate-100">{m.groupName}</span>
                      <span className="block text-xs text-slate-500">
                        {SCOPE_LABEL[m.scopeType] ?? m.scopeType}
                        {[m.scopeLegalEntityName, m.scopeBusinessUnitName, m.scopeBranchName].filter(Boolean).length > 0 &&
                          `: ${[m.scopeLegalEntityName, m.scopeBusinessUnitName, m.scopeBranchName].filter(Boolean).join(' / ')}`}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-xs text-slate-500">Thêm / gỡ nhóm và phạm vi ở <Link to="/admin/user-groups" className="text-blue-700 hover:underline dark:text-blue-400">Nhóm quyền &amp; phạm vi</Link>.</p>
            </div>
          )}
        </div>
      )}

      <Modal isOpen={lockOpen} onClose={() => setLockOpen(false)} title="Khóa tài khoản" size="md"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setLockOpen(false)}>Đóng</Button>
            <Button variant="danger" disabled={!reason.trim()} isLoading={lock.isPending}
              onClick={async () => { try { await lock.mutateAsync(reason.trim()); setLockOpen(false); } catch { /* toast */ } }}>Khóa tài khoản</Button>
          </div>
        }>
        <div className="space-y-3">
          <p className="text-sm text-slate-600 dark:text-slate-300">Người dùng bị đăng xuất khỏi mọi thiết bị và không đăng nhập được cho tới khi mở khóa.</p>
          <Textarea id="acc-lock-reason" label="Lý do khóa *" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
      </Modal>

      <ConfirmDialog isOpen={resetOpen} onClose={() => setResetOpen(false)} variant="warning" title="Đặt lại mật khẩu?"
        description="Hệ thống sinh mật khẩu tạm mới, đăng xuất mọi phiên hiện tại của người dùng. Người dùng phải đổi mật khẩu ở lần đăng nhập kế tiếp."
        confirmLabel="Đặt lại"
        onConfirm={async () => {
          setResetOpen(false);
          try { const r = await reset.mutateAsync(undefined); setTempPassword(r.temporaryPassword); } catch { /* toast */ }
        }} />
      <ConfirmDialog isOpen={Boolean(unlinkTarget)} onClose={() => setUnlinkTarget(null)} variant="danger" title={`Gỡ liên kết ${unlinkTarget?.provider ?? ''}?`}
        description={u && !u.hasPassword && (u.externalLogins?.length ?? 0) <= 1
          ? 'Tài khoản này chưa có mật khẩu — gỡ liên kết cuối cùng thì người dùng chỉ đăng nhập lại được bằng SSO nếu email công việc trên hồ sơ khớp, hoặc khi được đặt lại mật khẩu.'
          : 'Người dùng không đăng nhập bằng tài khoản này được nữa cho tới khi liên kết lại. Phiên đang mở không bị đăng xuất.'}
        confirmLabel="Gỡ liên kết"
        onConfirm={async () => {
          const target = unlinkTarget;
          setUnlinkTarget(null);
          if (target) { try { await unlinkSso.mutateAsync(target.id); } catch { /* toast */ } }
        }} />
      <TemporaryPasswordModal password={tempPassword} username={u?.username} onClose={() => setTempPassword(null)} />
    </SideDrawer>
  );
};
