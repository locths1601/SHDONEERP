import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { Button, ChoiceButtons, CustomSelect, DatePicker, Input, Modal, Textarea } from '@/components/common';
import { useLegalEntityLookup } from '@/features/hrm-shared/useLegalEntityLookup';
import { employeeService } from '@/services/employeeService';
import { orgUnitService } from '@/services/orgUnitService';
import { FIELD_ERROR, FIELD_LABEL, FORM_GRID } from '@/lib/controlSize';
import { useAssetCategories, useAssetMutations } from '../api';
import type { AssetRequestType } from '../types';

interface AssetRequestFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  selfService?: boolean;
  defaultLegalEntityId?: string | null;
  defaultEmployeeId?: string | null;
}

interface LineDraft {
  key: string;
  categoryId: string;
  preferredModelName: string;
  requestedQty: string;
  notes: string;
}

export const AssetRequestFormModal: React.FC<AssetRequestFormModalProps> = ({
  isOpen,
  onClose,
  selfService = false,
  defaultLegalEntityId,
  defaultEmployeeId,
}) => {
  const { data: legalEntities = [] } = useLegalEntityLookup();
  const { data: categories = [] } = useAssetCategories(false);
  const { createRequest } = useAssetMutations();

  const [legalEntityId, setLegalEntityId] = useState('');
  const [targetEmployeeId, setTargetEmployeeId] = useState('');
  const [targetOrgUnitId, setTargetOrgUnitId] = useState('');
  const [requestType, setRequestType] = useState<AssetRequestType>('NewAllocation');
  const [neededByDate, setNeededByDate] = useState('');
  const [returnByDate, setReturnByDate] = useState('');
  const [reason, setReason] = useState('');
  const [items, setItems] = useState<LineDraft[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const { data: employees = [] } = useQuery({
    queryKey: ['asset-req-employees', legalEntityId],
    queryFn: () => employeeService.getLookup({ legalEntityId, onlyActive: true }),
    enabled: isOpen && !selfService && Boolean(legalEntityId),
  });

  const { data: orgUnits = [] } = useQuery({
    queryKey: ['asset-req-orgunits', legalEntityId],
    queryFn: () => orgUnitService.getLookup(legalEntityId, true),
    enabled: isOpen && Boolean(legalEntityId),
  });

  useEffect(() => {
    if (!isOpen) return;
    setErrors({});
    setLegalEntityId(defaultLegalEntityId || legalEntities[0]?.id || '');
    setTargetEmployeeId(defaultEmployeeId || '');
    setTargetOrgUnitId('');
    setRequestType('NewAllocation');
    setNeededByDate('');
    setReturnByDate('');
    setReason('');
    setItems([
      {
        key: String(Date.now()),
        categoryId: categories[0]?.id || '',
        preferredModelName: '',
        requestedQty: '1',
        notes: '',
      },
    ]);
  }, [isOpen, defaultLegalEntityId, defaultEmployeeId, legalEntities, categories]);

  const addLine = () => {
    setItems((prev) => [
      ...prev,
      {
        key: `${Date.now()}-${prev.length}`,
        categoryId: categories[0]?.id || '',
        preferredModelName: '',
        requestedQty: '1',
        notes: '',
      },
    ]);
  };

  const updateLine = (key: string, patch: Partial<LineDraft>) => {
    setItems((prev) => prev.map((it) => (it.key === key ? { ...it, ...patch } : it)));
  };

  const removeLine = (key: string) => {
    setItems((prev) => (prev.length > 1 ? prev.filter((it) => it.key !== key) : prev));
  };

  const submitForm = async (submitImmediately: boolean) => {
    const nextErr: Record<string, string> = {};
    if (!selfService && !legalEntityId) nextErr.legalEntityId = 'Vui lòng chọn pháp nhân.';
    if (!selfService && !targetEmployeeId) nextErr.targetEmployeeId = 'Vui lòng chọn nhân sự nhận tài sản.';
    if (requestType === 'TemporaryLoan' && !returnByDate) {
      nextErr.returnByDate = 'Mượn tạm bắt buộc nhập ngày dự kiến trả.';
    }
    if (!reason.trim()) nextErr.reason = 'Vui lòng nhập lý do đề xuất.';
    if (items.length === 0 || items.some((i) => !i.categoryId || Number(i.requestedQty) <= 0)) {
      nextErr.items = 'Mỗi dòng tài sản phải chọn nhóm và số lượng > 0.';
    }
    setErrors(nextErr);
    if (Object.keys(nextErr).length > 0) return;

    await createRequest.mutateAsync({
      legalEntityId: legalEntityId || null,
      requestType,
      targetEmployeeId: selfService ? null : targetEmployeeId,
      targetOrgUnitId: targetOrgUnitId || null,
      neededByDate: neededByDate || null,
      returnByDate: requestType === 'TemporaryLoan' ? returnByDate : null,
      reason: reason.trim(),
      submitImmediately,
      items: items.map((i) => ({
        categoryId: i.categoryId,
        preferredModelName: i.preferredModelName.trim() || null,
        requestedQty: Number(i.requestedQty),
        notes: i.notes.trim() || null,
      })),
    });
    onClose();
  };

  const busy = createRequest.isPending;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={selfService ? 'Đề xuất cấp phát / mượn tài sản' : 'Tạo phiếu đề xuất cấp phát cho nhân sự'}
      description="Phiếu sau khi gửi sẽ chuyển tới người có thẩm quyền phê duyệt trước khi kho xuất bàn giao."
      size="lg"
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" size="md" onClick={onClose} disabled={busy}>
            Hủy
          </Button>
          <Button type="button" variant="outline" size="md" onClick={() => submitForm(false)} isLoading={busy}>
            Lưu nháp
          </Button>
          <Button type="button" size="md" onClick={() => submitForm(true)} isLoading={busy}>
            Gửi duyệt ngay
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <div>
          <span className={FIELD_LABEL}>Loại đề xuất</span>
          <ChoiceButtons
            value={requestType}
            onChange={(v) => setRequestType(v as AssetRequestType)}
            options={[
              { value: 'NewAllocation', label: 'Cấp phát mới' },
              { value: 'TemporaryLoan', label: 'Mượn tạm có hạn' },
              { value: 'Replacement', label: 'Đổi / Thay thế máy hỏng' },
            ]}
          />
        </div>

        {!selfService && (
          <div className={`${FORM_GRID} grid-cols-1 md:grid-cols-2`}>
            <div>
              <CustomSelect
                label="Pháp nhân"
                required
                value={legalEntityId}
                onChange={(v) => {
                  setLegalEntityId(v);
                  setTargetEmployeeId('');
                  setTargetOrgUnitId('');
                }}
                options={legalEntities.map((le) => ({ value: le.id, label: le.name }))}
                error={errors.legalEntityId}
              />
            </div>
            <div>
              <CustomSelect
                label="Nhân sự nhận tài sản"
                required
                searchable
                value={targetEmployeeId}
                onChange={setTargetEmployeeId}
                placeholder="Tìm mã NV hoặc họ tên..."
                options={employees.map((emp) => ({
                  value: emp.id,
                  label: `${emp.fullName} (${emp.employeeCode})`,
                  sublabel: [emp.jobTitle, emp.department].filter(Boolean).join(' · '),
                }))}
                error={errors.targetEmployeeId}
              />
            </div>
          </div>
        )}

        <div className={`${FORM_GRID} grid-cols-1 md:grid-cols-3`}>
          <div>
            <CustomSelect
              label="Bộ phận sử dụng"
              isClearable
              searchable
              value={targetOrgUnitId}
              onChange={setTargetOrgUnitId}
              placeholder="Không bắt buộc"
              options={orgUnits.map((ou) => ({ value: ou.id, label: ou.name, sublabel: ou.code }))}
            />
          </div>
          <div>
            <span className={FIELD_LABEL}>Ngày cần sử dụng</span>
            <DatePicker value={neededByDate} onChange={setNeededByDate} placeholder="dd/MM/yyyy" />
          </div>
          {requestType === 'TemporaryLoan' && (
            <div>
              <span className={FIELD_LABEL}>Ngày dự kiến trả *</span>
              <DatePicker value={returnByDate} onChange={setReturnByDate} placeholder="dd/MM/yyyy" error={errors.returnByDate} />
            </div>
          )}
        </div>

        <Textarea
          label="Lý do / Mục đích sử dụng *"
          rows={2}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="VD: Cấp phát thiết bị cho nhân sự mới nhận việc / Mượn máy chiếu đào tạo..."
          error={errors.reason}
        />

        <div className="space-y-2 rounded-lg border border-border p-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Danh sách thiết bị / CCDC đề xuất
            </span>
            <Button type="button" size="xs" variant="outline" onClick={addLine}>
              <Plus className="mr-1 h-3 w-3" />
              Thêm dòng
            </Button>
          </div>
          {items.map((line) => (
            <div key={line.key} className="grid grid-cols-1 gap-2 rounded-md bg-muted/30 p-2.5 md:grid-cols-12 md:items-end">
              <div className="md:col-span-4">
                <CustomSelect
                  size="sm"
                  label="Nhóm tài sản"
                  value={line.categoryId}
                  onChange={(v) => updateLine(line.key, { categoryId: v })}
                  options={categories.map((c) => ({ value: c.id, label: c.name }))}
                />
              </div>
              <div className="md:col-span-4">
                <Input
                  controlSize="sm"
                  label="Cấu hình / Model mong muốn"
                  value={line.preferredModelName}
                  onChange={(e) => updateLine(line.key, { preferredModelName: e.target.value })}
                  placeholder="VD: Laptop 16GB RAM"
                />
              </div>
              <div className="md:col-span-2">
                <Input
                  controlSize="sm"
                  label="Số lượng"
                  type="number"
                  min={1}
                  value={line.requestedQty}
                  onChange={(e) => updateLine(line.key, { requestedQty: e.target.value })}
                />
              </div>
              <div className="flex items-center justify-end gap-1 md:col-span-2">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={items.length === 1}
                  onClick={() => removeLine(line.key)}
                  title="Xóa dòng"
                >
                  <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                </Button>
              </div>
            </div>
          ))}
          {errors.items && <p className={FIELD_ERROR}>{errors.items}</p>}
        </div>
      </div>
    </Modal>
  );
};
