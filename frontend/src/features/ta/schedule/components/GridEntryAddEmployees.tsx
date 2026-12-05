import React, { useEffect, useId, useState } from 'react';
import { UserPlus } from 'lucide-react';
import { Button, ChoiceButtons, OrgUnitTreeSelect } from '@/components/common';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { FIELD_HELP } from '@/lib/controlSize';
import { EmployeeMultiSelect } from '../../shared';

export type GridEntryAddRequest = { employeeIds: string[] } | { orgUnitId: string };

type Mode = 'pick' | 'unit';

const MODE_OPTIONS: { value: Mode; label: string }[] = [
  { value: 'pick', label: 'Chọn nhân viên' },
  { value: 'unit', label: 'Cả đơn vị' },
];

interface Props {
  /** Pháp nhân của bộ lọc Bảng phân ca (nếu có): danh sách chọn chỉ hiện nhân viên / đơn vị của pháp nhân đó. */
  legalEntityId?: string;
  /** Số nhân viên còn thêm được trước khi lưới chạm trần. */
  remaining: number;
  max: number;
  /** Nhân viên đang có trên lưới: ẩn khỏi danh sách chọn để không chọn trùng. */
  memberIds: readonly string[];
  disabled?: boolean;
  isPending: boolean;
  /** Đọc bảng phân ca cho nhân viên được chọn rồi nối vào lưới; gọi `done` khi xong để đóng ô chọn. */
  onAdd: (request: GridEntryAddRequest, done: () => void) => void;
}

/**
 * "Thêm nhân viên" của lưới nhập (T40): ô chọn nổi ngay trên thanh công cụ — chọn từng người (tìm theo mã / tên) hoặc
 * cả một đơn vị (gồm đơn vị con). Dòng thêm vào được nạp sẵn mẫu ngày đang có của khoảng ngày đang xem.
 */
export const GridEntryAddEmployees: React.FC<Props> = ({ legalEntityId, remaining, max, memberIds, disabled, isPending, onAdd }) => {
  const baseId = useId();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>('pick');
  const [employeeIds, setEmployeeIds] = useState<string[]>([]);
  const [orgUnitId, setOrgUnitId] = useState('');
  useEffect(() => {
    if (!open) return;
    setEmployeeIds([]);
    setOrgUnitId('');
  }, [open]);

  const full = remaining <= 0;
  const canAdd = !isPending && !full && (mode === 'pick' ? employeeIds.length > 0 : Boolean(orgUnitId));
  const submit = () => {
    if (!canAdd) return;
    onAdd(mode === 'pick' ? { employeeIds } : { orgUnitId }, () => setOpen(false));
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="shrink-0"
          disabled={disabled || full}
          aria-label="Thêm nhân viên"
          title={full ? `Lưới đã đủ ${max} nhân viên — bỏ bớt nhân viên trước khi thêm` : 'Thêm nhân viên vào lưới (chọn từng người hoặc cả đơn vị)'}
        >
          <UserPlus className="h-3.5 w-3.5 lg:mr-1.5" />
          <span className="hidden lg:inline">Thêm nhân viên</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 space-y-3 p-3 sm:w-96 short:space-y-2 short:p-2.5" aria-label="Thêm nhân viên vào lưới">
        <ChoiceButtons<Mode> size="sm" ariaLabel="Cách thêm nhân viên" value={mode} onChange={setMode} options={MODE_OPTIONS} />
        {mode === 'pick' ? (
          <EmployeeMultiSelect id={`${baseId}-employees`} value={employeeIds} onChange={setEmployeeIds} legalEntityId={legalEntityId}
            max={Math.max(remaining, 0)}
            excludeIds={memberIds}
            allExcludedText="Mọi nhân viên trong phạm vi này đã có trên lưới."
          />
        ) : (
          <div>
            <OrgUnitTreeSelect
              id={`${baseId}-unit`}
              label="Đơn vị"
              value={orgUnitId || null}
              onChange={(id) => setOrgUnitId(id || '')}
              legalEntityId={legalEntityId}
              placeholder="Chọn đơn vị"
              size="sm"
              isClearable
            />
            <p className={FIELD_HELP}>Thêm mọi nhân viên của đơn vị và đơn vị con (còn thêm được {remaining}/{max}).</p>
          </div>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={() => setOpen(false)}>
            Hủy
          </Button>
          <Button size="sm" disabled={!canAdd} isLoading={isPending} onClick={submit}>
            Thêm vào lưới
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
};
