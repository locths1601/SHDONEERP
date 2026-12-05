import React, { useMemo } from 'react';
import { Printer } from 'lucide-react';
import { Button, Modal } from '@/components/common';

interface QrLabelModalProps {
  isOpen: boolean;
  onClose: () => void;
  assetCode: string;
  assetName: string;
  legalEntityName: string;
  serialNumber?: string | null;
}

/** Tạo ma trận 21x21 deterministic dựa trên chuỗi mã tài sản để in/hiển thị tem nhãn. */
function buildDeterministicMatrix(value: string): boolean[][] {
  const size = 21;
  const grid = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const paintFinder = (r0: number, c0: number) => {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const border = r === 0 || r === 6 || c === 0 || c === 6;
        const inner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        grid[r0 + r][c0 + c] = border || inner;
      }
    }
  };
  paintFinder(0, 0);
  paintFinder(0, size - 7);
  paintFinder(size - 7, 0);

  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const inTopLeft = r < 8 && c < 8;
      const inTopRight = r < 8 && c >= size - 8;
      const inBottomLeft = r >= size - 8 && c < 8;
      if (inTopLeft || inTopRight || inBottomLeft) continue;
      hash ^= (r * 31 + c * 17) & 0xff;
      hash = Math.imul(hash, 16777619);
      grid[r][c] = (hash & 1) === 1;
    }
  }
  return grid;
}

export const QrLabelModal: React.FC<QrLabelModalProps> = ({
  isOpen,
  onClose,
  assetCode,
  assetName,
  legalEntityName,
  serialNumber,
}) => {
  const matrix = useMemo(() => buildDeterministicMatrix(assetCode), [assetCode]);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Tem nhãn định danh tài sản"
      description="In và dán trực tiếp lên thiết bị để phục vụ tra cứu và kiểm kê."
      size="sm"
      footer={
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" size="md" onClick={onClose}>
            Đóng
          </Button>
          <Button type="button" size="md" onClick={() => window.print()}>
            <Printer className="mr-1.5 h-4 w-4" />
            In tem nhãn
          </Button>
        </div>
      }
    >
      <div className="mx-auto max-w-xs rounded-lg border-2 border-dashed border-slate-300 bg-white p-4 text-slate-900 dark:border-slate-700">
        <div className="flex items-center gap-3">
          <svg
            viewBox="0 0 21 21"
            className="h-20 w-20 shrink-0 rounded border border-slate-200 bg-white p-1"
            aria-label={`Mã QR ${assetCode}`}
          >
            {matrix.map((row, r) =>
              row.map((on, c) =>
                on ? <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#0f172a" /> : null
              )
            )}
          </svg>
          <div className="min-w-0 flex-1 space-y-1">
            <p className="truncate text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              {legalEntityName}
            </p>
            <p className="font-mono text-sm font-bold text-slate-900">{assetCode}</p>
            <p className="line-clamp-2 text-xs font-medium text-slate-700">{assetName}</p>
            {serialNumber && (
              <p className="truncate font-mono text-[11px] text-slate-500">SN: {serialNumber}</p>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
};
