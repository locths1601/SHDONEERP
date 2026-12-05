import React, { useState } from 'react';
import { UserPlus } from 'lucide-react';
import { Button, ChoiceButtons, Input, SideDrawer } from '@/components/common';
import { useUserGroups } from '@/features/identity/hooks/useUserGroups';
import { useAccountMutation, userAccountService, type BulkCandidate, type CreateUserAccountResult, type PasswordMode } from './api';
import { EmployeeCandidatePicker } from './pickers';

const SYSTEM_AUTO_GROUPS = ['ADMINISTRATORS', 'ALL_STAFF'];

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (result: CreateUserAccountResult, username: string) => void;
}

/** Tạo một tài khoản; chọn hồ sơ nhân sự thì tự điền tên đăng nhập = mã NV, email = email công việc. */
export const CreateUserAccountDrawer: React.FC<Props> = ({ isOpen, onClose, onCreated }) => {
  const [employee, setEmployee] = useState<BulkCandidate | null>(null);
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [mode, setMode] = useState<PasswordMode>('Temporary');
  const [groupIds, setGroupIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const { data: groups } = useUserGroups({ page: 1, pageSize: 100, isActive: true, scopeType: 'Global' });
  const selectableGroups = (groups?.items ?? []).filter((g) => !SYSTEM_AUTO_GROUPS.includes(g.code));
  const create = useAccountMutation((body: Parameters<typeof userAccountService.create>[0]) => userAccountService.create(body), () => null);

  const reset = () => {
    setEmployee(null); setUsername(''); setEmail(''); setFullName(''); setPhone(''); setMode('Temporary'); setGroupIds([]); setError(null);
  };
  const close = () => { reset(); onClose(); };

  const pickEmployee = (e: BulkCandidate | null) => {
    setEmployee(e);
    if (e) {
      setUsername(e.employeeCode.toLowerCase());
      if (e.workEmail) setEmail(e.workEmail);
      setFullName(e.fullName);
    }
  };

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setError(null);
    if (!username.trim() || !email.trim() || !fullName.trim()) {
      setError('Nhập đủ tên đăng nhập, email và họ tên.');
      return;
    }
    try {
      const result = await create.mutateAsync({
        username: username.trim(), email: email.trim(), fullName: fullName.trim(), phoneNumber: phone.trim() || null,
        employeeId: employee?.employeeId ?? null, passwordMode: mode, initialGroups: groupIds.map((id) => ({ userGroupId: id })),
      });
      const name = username.trim().toLowerCase();
      reset();
      onCreated(result, name);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <SideDrawer isOpen={isOpen} onClose={close} title="Tạo tài khoản" subtitle="Tài khoản đăng nhập cho nhân viên hoặc người dùng khác"
      icon={<UserPlus className="h-4 w-4" />}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={close}>Hủy</Button>
          <Button type="submit" form="create-user-account" isLoading={create.isPending}>Tạo tài khoản</Button>
        </div>
      }>
      <form id="create-user-account" onSubmit={submit} className="space-y-4">
        {error && <div className="rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs font-medium text-rose-700">{error}</div>}

        <section className="space-y-2">
          <EmployeeCandidatePicker value={employee} onChange={pickEmployee} label="Gắn hồ sơ nhân sự (tùy chọn)" />
          <p className="text-xs text-slate-500">Gắn hồ sơ thì tài khoản tự vào nhóm <b>Toàn bộ nhân viên</b> (tự tạo đơn nghỉ việc, phiếu phỏng vấn…).
            {employee && !employee.workEmail && <span className="text-amber-700"> Hồ sơ chưa có email công việc — nhập email ở dưới.</span>}</p>
        </section>

        <div className="grid gap-3 sm:grid-cols-2">
          <Input id="acc-username" label="Tên đăng nhập *" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="off" />
          <Input id="acc-email" label="Email *" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />
          <Input id="acc-fullname" label="Họ và tên *" value={fullName} onChange={(e) => setFullName(e.target.value)} />
          <Input id="acc-phone" label="Số điện thoại" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </div>

        <section className="space-y-1.5">
          <ChoiceButtons<PasswordMode> label="Mật khẩu" value={mode} onChange={setMode}
            options={[{ value: 'Temporary', label: 'Sinh mật khẩu tạm' }, { value: 'None', label: 'Không mật khẩu (chỉ SSO)' }]} />
          <p className="text-xs text-slate-500">
            {mode === 'Temporary'
              ? 'Mật khẩu tạm hiện một lần sau khi tạo; người dùng phải đổi ở lần đăng nhập đầu.'
              : 'Chưa đăng nhập bằng mật khẩu được cho tới khi có SSO hoặc bạn đặt lại mật khẩu.'}
          </p>
        </section>

        {selectableGroups.length > 0 && (
          <section className="space-y-1.5">
            <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">Nhóm quyền ban đầu (phạm vi toàn hệ thống)</span>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {selectableGroups.map((g) => (
                <label key={g.id} className="flex min-w-0 items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm dark:border-slate-700">
                  <input type="checkbox" checked={groupIds.includes(g.id)}
                    onChange={(e) => setGroupIds((ids) => (e.target.checked ? [...ids, g.id] : ids.filter((x) => x !== g.id)))} />
                  <span className="min-w-0 truncate" title={g.description ?? undefined}>{g.name}</span>
                </label>
              ))}
            </div>
            <p className="text-xs text-slate-500">Nhóm theo pháp nhân / đơn vị / chi nhánh: gán ở <b>Nhóm quyền &amp; phạm vi</b> để chọn phạm vi.</p>
          </section>
        )}
      </form>
    </SideDrawer>
  );
};
