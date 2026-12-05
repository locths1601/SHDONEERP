import React, { useState } from 'react';
import { AlertTriangle, Check, Copy } from 'lucide-react';
import { Button, Modal } from '@/components/common';
import { copyText } from '@/lib/clipboard';
import { DEVICE_PUSH_MAX_LOGS, DEVICE_PUSH_PATH } from '../constants';
import type { TaDeviceKeyIssued } from '../types';

interface Props {
  /** Khóa vừa cấp; null = đóng. Chỉ sống trong state của nơi gọi — đóng hộp thoại là khóa biến mất khỏi trang. */
  issued: TaDeviceKeyIssued | null;
  deviceName: string | null;
  onClose: () => void;
}

const PUSH_EXAMPLE = `{ "logs": [ { "attendanceCode": "1001", "time": "2026-12-01T08:03:00" } ] }`;

/**
 * Hiện khóa API của thiết bị đúng MỘT lần (máy chủ chỉ lưu hash, không trả lại khóa). Kèm cách máy / middleware gửi log để người
 * cài máy làm theo. Mất khóa thì tạo khóa mới.
 */
export const DeviceKeyDialog: React.FC<Props> = ({ issued, deviceName, onClose }) => {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    if (!issued) return;
    const ok = await copyText(issued.apiKey);
    setCopied(ok);
    if (ok) window.setTimeout(() => setCopied(false), 2000);
  };

  const close = () => {
    setCopied(false);
    onClose();
  };

  return (
    <Modal
      isOpen={Boolean(issued)}
      onClose={close}
      title="Khóa API của thiết bị"
      description={deviceName ?? undefined}
      size="lg"
      footer={
        <div className="flex justify-end">
          <Button onClick={close}>Đã lưu khóa, đóng</Button>
        </div>
      }
    >
      {issued && (
        <div className="space-y-3 text-sm">
          <div className="flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/60">
            <code className="min-w-0 flex-1 break-all font-mono text-sm text-slate-900 dark:text-slate-100" data-testid="ta-device-api-key">
              {issued.apiKey}
            </code>
            <Button variant="outline" size="sm" onClick={copy} aria-label="Sao chép khóa API" className="shrink-0 gap-1">
              {copied ? <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" /> : <Copy className="h-4 w-4" />}
              <span className="hidden sm:inline">{copied ? 'Đã sao chép' : 'Sao chép'}</span>
            </Button>
          </div>

          <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span>
              Khóa <b>chỉ hiện một lần</b>: hệ thống không lưu khóa gốc nên không xem lại được. Hãy nhập ngay vào máy chấm công / middleware. Mất khóa thì
              bấm “Tạo khóa mới” — khóa cũ hết hiệu lực ngay. Không gửi khóa qua chat hay email.
            </span>
          </div>

          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-xs">
            <dt className="text-slate-500 dark:text-slate-400">Địa chỉ</dt>
            <dd className="min-w-0 break-all font-mono text-slate-800 dark:text-slate-100">POST {DEVICE_PUSH_PATH}</dd>
            <dt className="text-slate-500 dark:text-slate-400">Header</dt>
            <dd className="min-w-0 break-all font-mono text-slate-800 dark:text-slate-100">{issued.headerName}: &lt;khóa ở trên&gt;</dd>
            <dt className="text-slate-500 dark:text-slate-400">Nội dung</dt>
            <dd className="min-w-0 break-all font-mono text-slate-800 dark:text-slate-100">{PUSH_EXAMPLE}</dd>
            <dt className="text-slate-500 dark:text-slate-400">Ghi chú</dt>
            <dd className="min-w-0 text-slate-700 dark:text-slate-200">
              Giờ là giờ địa phương của pháp nhân (hoặc kèm múi giờ, vd. <span className="font-mono">+07:00</span>). Mã chấm công tra trong hồ sơ chấm công của
              pháp nhân của thiết bị. Tối đa {DEVICE_PUSH_MAX_LOGS.toLocaleString('vi-VN')} log mỗi lần; log trùng (cùng nhân viên, cùng phút) chỉ bị bỏ qua nên gửi
              lại cùng lô là an toàn.
            </dd>
          </dl>
        </div>
      )}
    </Modal>
  );
};
