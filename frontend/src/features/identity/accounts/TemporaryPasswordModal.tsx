import React, { useState } from 'react';
import { AlertTriangle, Check, Copy } from 'lucide-react';
import { Button, Modal } from '@/components/common';

/**
 * Hiện mật khẩu tạm đúng 1 lần (backend không lưu bản rõ, không gửi email).
 * Người dùng phải đổi mật khẩu ở lần đăng nhập đầu tiên.
 */
export const TemporaryPasswordModal: React.FC<{ password: string | null; username?: string; onClose: () => void }> = ({ password, username, onClose }) => {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    if (!password) return;
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <Modal isOpen={Boolean(password)} onClose={onClose} title="Mật khẩu tạm" size="md"
      footer={<div className="flex justify-end"><Button onClick={onClose}>Đã lưu lại, đóng</Button></div>}>
      <div className="space-y-3 text-sm">
        {username && <p className="text-slate-600 dark:text-slate-300">Tài khoản <b className="font-mono">{username}</b></p>}
        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/60">
          <code className="min-w-0 flex-1 break-all font-mono text-base tracking-wide text-slate-900 dark:text-slate-100" data-testid="temporary-password">
            {password}
          </code>
          <Button variant="outline" size="sm" onClick={copy} aria-label="Sao chép mật khẩu tạm" className="shrink-0 gap-1">
            {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
            <span className="hidden sm:inline">{copied ? 'Đã sao chép' : 'Sao chép'}</span>
          </Button>
        </div>
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Mật khẩu chỉ hiện <b>một lần</b>. Đóng cửa sổ này là không xem lại được — cần thì đặt lại mật khẩu lần nữa. Người dùng sẽ phải đổi mật khẩu ngay lần đăng nhập đầu tiên.</span>
        </div>
      </div>
    </Modal>
  );
};
