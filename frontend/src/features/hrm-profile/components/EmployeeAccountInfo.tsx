import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Pencil } from 'lucide-react';
import { Button, Input, Modal, StatusBadge } from '@/components/common';
import { Can } from '@/components/common/AuthGuards';
import { useAccountMutation, useEmployeeAccount, userAccountService } from '@/features/identity/accounts/api';
import { InfoLine } from './ProfileCard';
import { toast } from 'sonner';
import { formatPhone } from '@/features/hrm-shared/contactCard';

type EditField = 'email' | 'phone';

/** Cùng quy tắc với backend (Employee.SetWorkPhone): bỏ khoảng trắng . - ( ); 8–15 chữ số, '+' chỉ ở đầu. */
export const isValidWorkPhone = (raw: string) => {
  const compact = raw.trim().replace(/[\s.\-()]/g, '');
  return compact === '' || /^\+?\d{8,15}$/.test(compact);
};

/**
 * Email + SĐT công việc (thẻ liên hệ nhanh; email còn dùng khớp tài khoản / SSO) và tài khoản đăng nhập của hồ sơ,
 * trong thẻ "Công việc hiện tại".
 */
export const EmployeeAccountInfo: React.FC<{ employeeId: string; fallbackUsername?: string | null }> = ({ employeeId, fallbackUsername }) => {
  const { data } = useEmployeeAccount(employeeId);
  const [editing, setEditing] = useState<EditField | null>(null);
  const [value, setValue] = useState('');
  const [tried, setTried] = useState(false);
  const save = useAccountMutation(
    ({ field, v }: { field: EditField; v: string | null }) =>
      field === 'email' ? userAccountService.setWorkEmail(employeeId, v) : userAccountService.setWorkPhone(employeeId, v),
    () => null,
  );
  const open = (field: EditField) => { setValue((field === 'email' ? data?.workEmail : data?.workPhone) ?? ''); setTried(false); setEditing(field); };
  const phoneError = editing === 'phone' && tried && !isValidWorkPhone(value) ? 'Số không hợp lệ — 8 đến 15 chữ số, có thể bắt đầu bằng +.' : undefined;

  const username = data?.username ?? fallbackUsername;
  return (
    <>
      <InfoLine label="Email công việc" value={
        <span className="inline-flex items-center gap-1">
          {data?.workEmail ? <span className="break-all">{data.workEmail}</span> : <span className="font-normal text-slate-400">—</span>}
          <Can permission="hrm.employee.edit">
            <button type="button" className="rounded p-0.5 text-slate-400 hover:text-blue-600" aria-label="Sửa email công việc" title="Sửa email công việc"
              onClick={() => open('email')}>
              <Pencil className="h-3.5 w-3.5" />
            </button>
          </Can>
        </span>
      } />
      <InfoLine label="SĐT công việc" value={
        <span className="inline-flex items-center gap-1">
          {data?.workPhone
            ? <a href={`tel:${data.workPhone}`} className="tabular-nums text-blue-700 hover:underline dark:text-blue-400">{formatPhone(data.workPhone)}</a>
            : <span className="font-normal text-slate-400">—</span>}
          <Can permission="hrm.employee.edit">
            <button type="button" className="rounded p-0.5 text-slate-400 hover:text-blue-600" aria-label="Sửa SĐT công việc" title="Sửa SĐT công việc"
              onClick={() => open('phone')}>
              <Pencil className="h-3.5 w-3.5" />
            </button>
          </Can>
        </span>
      } />
      <InfoLine label="Tài khoản đăng nhập" value={username ? (
        <span className="inline-flex items-center gap-1.5">
          <Can permission="identity.user.view" fallback={<span className="font-mono">{username}</span>}>
            {data?.userId
              ? <Link to={`/admin/users?userId=${data.userId}`} className="font-mono text-blue-700 hover:underline dark:text-blue-400">{username}</Link>
              : <span className="font-mono">{username}</span>}
          </Can>
          {data?.isUserActive === false && <StatusBadge status="Locked" label="Đã khóa" tone="danger" size="sm" />}
        </span>
      ) : (
        <Can permission="identity.user.create" fallback={undefined}>
          <Link to="/admin/users" className="font-normal text-blue-700 hover:underline dark:text-blue-400">Chưa có — tạo tài khoản</Link>
        </Can>
      )} />

      <Modal isOpen={editing !== null} onClose={() => setEditing(null)} title={editing === 'phone' ? 'SĐT công việc' : 'Email công việc'} size="md"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setEditing(null)}>Đóng</Button>
            <Button isLoading={save.isPending} onClick={async () => {
              if (!editing) return;
              if (editing === 'phone' && !isValidWorkPhone(value)) { setTried(true); return; }
              try {
                await save.mutateAsync({ field: editing, v: value.trim() || null });
                toast.success(editing === 'phone' ? 'Đã cập nhật SĐT công việc.' : 'Đã cập nhật email công việc.');
                setEditing(null);
              } catch { /* toast lỗi đã hiện */ }
            }}>Lưu</Button>
          </div>
        }>
        {editing === 'phone' ? (
          <Input id="work-phone" label="SĐT công việc" type="tel" inputMode="tel" value={value} error={phoneError}
            onChange={(e) => { setValue(e.target.value); if (tried) setTried(!isValidWorkPhone(e.target.value)); }}
            placeholder="VD: 0912 345 678 hoặc 028 3823 4567"
            helperText="Số liên hệ công việc (công ty cấp / số bàn) — hiện trên thẻ liên hệ nhanh cho mọi người trong SHD. Để trống để xoá." />
        ) : (
          <div className="space-y-2">
            <Input id="work-email" label="Email công việc" type="email" value={value} onChange={(e) => setValue(e.target.value)} placeholder="ten.ho@congty.vn" />
            <p className="text-xs text-slate-500">Email công ty cấp — dùng để tạo tài khoản hàng loạt, đăng nhập SSO (Microsoft / Google) và hiện trên thẻ liên hệ nhanh. Mỗi email chỉ thuộc một nhân viên đang làm việc.</p>
          </div>
        )}
      </Modal>
    </>
  );
};
