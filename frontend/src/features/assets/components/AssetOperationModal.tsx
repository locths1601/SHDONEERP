import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, ChoiceButtons, CustomSelect, DatePicker, Input, Modal, MoneyInput, Textarea } from '@/components/common';
import { employeeService } from '@/services/employeeService';
import { orgUnitService } from '@/services/orgUnitService';
import { FIELD_LABEL, FORM_GRID } from '@/lib/controlSize';
import { isConcurrencyConflict, useAssetMutations } from '../api';
import { ASSET_CONDITION_LABELS, type AssetAllocationItem, type AssetListItem } from '../types';

export type AssetOperationMode = 'allocate' | 'return' | 'transfer';

interface AssetOperationModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode: AssetOperationMode;
  asset: AssetListItem | null;
  allocation?: AssetAllocationItem | null;
  onReloadConflict?: () => void;
}

export const AssetOperationModal: React.FC<AssetOperationModalProps> = ({
  isOpen,
  onClose,
  mode,
  asset,
  allocation,
  onReloadConflict,
}) => {
  const { allocate, returnAsset, transfer } = useAssetMutations();

  const [custodianType, setCustodianType] = useState<'Employee' | 'OrgUnit' | 'LocationRoom'>('Employee');
  const [employeeId, setEmployeeId] = useState('');
  const [orgUnitId, setOrgUnitId] = useState('');
  const [locationName, setLocationName] = useState('');
  const [allocationType, setAllocationType] = useState<'Assigned' | 'TemporaryLoan'>('Assigned');
  const [expectedReturnDate, setExpectedReturnDate] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [condition, setCondition] = useState('Good');
  const [returnHandling, setReturnHandling] = useState<'stock' | 'maintenance' | 'lost'>('stock');
  const [compensationAmount, setCompensationAmount] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [conflictBanner, setConflictBanner] = useState(false);

  const legalEntityId = asset?.ownerLegalEntityId;

  const { data: employees = [] } = useQuery({
    queryKey: ['asset-emp-lookup', legalEntityId],
    queryFn: () => employeeService.getLookup({ legalEntityId, onlyActive: true }),
    enabled: isOpen && Boolean(legalEntityId) && mode !== 'return',
  });

  const { data: orgUnits = [] } = useQuery({
    queryKey: ['asset-org-lookup', legalEntityId],
    queryFn: () => orgUnitService.getLookup(legalEntityId, true),
    enabled: isOpen && Boolean(legalEntityId) && mode !== 'return',
  });

  useEffect(() => {
    if (!isOpen) return;
    setErrors({});
    setConflictBanner(false);
    setCustodianType('Employee');
    setEmployeeId('');
    setOrgUnitId('');
    setLocationName('');
    setAllocationType('Assigned');
    setExpectedReturnDate('');
    setQuantity(mode === 'allocate' ? '1' : String(allocation?.quantity ?? 1));
    setCondition(asset?.condition ?? 'Good');
    setReturnHandling('stock');
    setCompensationAmount(null);
    setNote('');
  }, [isOpen, mode, asset, allocation]);

  if (!asset) return null;

  const maxQty = mode === 'allocate' ? asset.availableQty : allocation?.quantity ?? 1;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextErr: Record<string, string> = {};
    const qtyNum = Number(quantity);
    if (!Number.isInteger(qtyNum) || qtyNum <= 0 || qtyNum > maxQty) {
      nextErr.quantity = `Số lượng phải từ 1 đến ${maxQty}.`;
    }

    if (mode === 'allocate' || mode === 'transfer') {
      if (custodianType === 'Employee' && !employeeId) nextErr.employeeId = 'Vui lòng chọn nhân viên nhận.';
      if (custodianType === 'OrgUnit' && !orgUnitId) nextErr.orgUnitId = 'Vui lòng chọn đơn vị sử dụng.';
      if (custodianType === 'LocationRoom' && !locationName.trim()) nextErr.locationName = 'Vui lòng nhập phòng / vị trí.';
      if (mode === 'allocate' && allocationType === 'TemporaryLoan' && !expectedReturnDate) {
        nextErr.expectedReturnDate = 'Cho mượn tạm phải có ngày dự kiến trả.';
      }
    }

    setErrors(nextErr);
    if (Object.keys(nextErr).length > 0) return;

    try {
      if (mode === 'allocate') {
        await allocate.mutateAsync({
          assetId: asset.id,
          custodianType,
          custodianEmployeeId: custodianType === 'Employee' ? employeeId : null,
          custodianOrgUnitId: custodianType === 'OrgUnit' ? orgUnitId : null,
          locationName: locationName.trim() || null,
          allocationType,
          quantity: qtyNum,
          expectedReturnDate: allocationType === 'TemporaryLoan' ? expectedReturnDate : null,
          conditionAtHandover: condition,
          note: note.trim() || null,
          rowVersionBase64: asset.rowVersionBase64,
        });
      } else if (mode === 'return' && allocation) {
        await returnAsset.mutateAsync({
          allocationId: allocation.id,
          quantity: qtyNum,
          returnCondition: condition,
          moveToMaintenance: returnHandling === 'maintenance',
          markAsLost: returnHandling === 'lost',
          compensationAmount: returnHandling === 'lost' ? compensationAmount : null,
          note: note.trim() || null,
          rowVersionBase64: allocation.rowVersionBase64,
        });
      } else if (mode === 'transfer' && allocation) {
        await transfer.mutateAsync({
          allocationId: allocation.id,
          toCustodianType: custodianType,
          toEmployeeId: custodianType === 'Employee' ? employeeId : null,
          toOrgUnitId: custodianType === 'OrgUnit' ? orgUnitId : null,
          toLocationName: locationName.trim() || null,
          quantity: qtyNum,
          note: note.trim() || null,
          rowVersionBase64: allocation.rowVersionBase64,
        });
      }
      onClose();
    } catch (err) {
      if (isConcurrencyConflict(err)) setConflictBanner(true);
    }
  };

  const title =
    mode === 'allocate'
      ? `Cấp phát tài sản — ${asset.assetCode}`
      : mode === 'return'
        ? `Thu hồi tài sản — ${asset.assetCode}`
        : `Điều chuyển tài sản — ${asset.assetCode}`;

  const busy = allocate.isPending || returnAsset.isPending || transfer.isPending;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      description={`${asset.name}${asset.serialNumber ? ` · SN: ${asset.serialNumber}` : ''}`}
      size="md"
      footer={
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" size="md" onClick={onClose} disabled={busy}>
            Hủy
          </Button>
          <Button type="submit" form="asset-op-form" size="md" isLoading={busy} variant={returnHandling === 'lost' ? 'destructive' : 'primary'}>
            {mode === 'allocate' ? 'Xác nhận cấp phát' : mode === 'return' ? 'Xác nhận thu hồi' : 'Xác nhận điều chuyển'}
          </Button>
        </div>
      }
    >
      <form id="asset-op-form" onSubmit={handleSubmit} className="space-y-3">
        {conflictBanner && (
          <div className="flex items-center justify-between gap-3 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            <span>Dữ liệu vừa bị thay đổi bởi người dùng khác. Hãy tải lại trước khi thử lại.</span>
            {onReloadConflict && (
              <Button type="button" size="xs" variant="outline" onClick={onReloadConflict}>
                Tải lại
              </Button>
            )}
          </div>
        )}

        {(mode === 'allocate' || mode === 'transfer') && (
          <>
            <div>
              <span className={FIELD_LABEL}>Đối tượng nhận bàn giao</span>
              <ChoiceButtons
                value={custodianType}
                onChange={(v) => setCustodianType(v as 'Employee' | 'OrgUnit' | 'LocationRoom')}
                options={[
                  { value: 'Employee', label: 'Nhân viên' },
                  { value: 'OrgUnit', label: 'Phòng ban / ĐV' },
                  { value: 'LocationRoom', label: 'Phòng chức năng' },
                ]}
              />
            </div>

            {custodianType === 'Employee' && (
              <CustomSelect
                label="Nhân viên nhận (cùng pháp nhân)"
                required
                searchable
                value={employeeId}
                onChange={setEmployeeId}
                placeholder="Tìm mã NV hoặc họ tên..."
                options={employees.map((emp) => ({
                  value: emp.id,
                  label: `${emp.fullName} (${emp.employeeCode})`,
                  sublabel: [emp.jobTitle, emp.department].filter(Boolean).join(' · '),
                }))}
                error={errors.employeeId}
              />
            )}

            {custodianType === 'OrgUnit' && (
              <CustomSelect
                label="Đơn vị / Phòng ban sử dụng"
                required
                searchable
                value={orgUnitId}
                onChange={setOrgUnitId}
                placeholder="Chọn đơn vị..."
                options={orgUnits.map((ou) => ({ value: ou.id, label: ou.name, sublabel: ou.code }))}
                error={errors.orgUnitId}
              />
            )}

            <div className={`${FORM_GRID} grid-cols-1 md:grid-cols-2`}>
              <div>
                <Input
                  label={custodianType === 'LocationRoom' ? 'Tên phòng / Vị trí đặt *' : 'Vị trí sử dụng'}
                  value={locationName}
                  onChange={(e) => setLocationName(e.target.value)}
                  placeholder="VD: Phòng họp Tầng 4"
                  error={errors.locationName}
                />
              </div>
              <div>
                <Input
                  label={`Số lượng (tối đa ${maxQty})`}
                  type="number"
                  min={1}
                  max={maxQty}
                  disabled={asset.trackingMode === 'Serialized'}
                  value={asset.trackingMode === 'Serialized' ? '1' : quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  error={errors.quantity}
                />
              </div>
            </div>

            {mode === 'allocate' && (
              <div className={`${FORM_GRID} grid-cols-1 md:grid-cols-2`}>
                <div>
                  <CustomSelect
                    label="Hình thức bàn giao"
                    value={allocationType}
                    onChange={(v) => setAllocationType(v as 'Assigned' | 'TemporaryLoan')}
                    options={[
                      { value: 'Assigned', label: 'Giao sử dụng lâu dài' },
                      { value: 'TemporaryLoan', label: 'Cho mượn tạm có hạn' },
                    ]}
                  />
                </div>
                {allocationType === 'TemporaryLoan' ? (
                  <div>
                    <span className={FIELD_LABEL}>Ngày dự kiến trả *</span>
                    <DatePicker value={expectedReturnDate} onChange={setExpectedReturnDate} error={errors.expectedReturnDate} />
                  </div>
                ) : (
                  <div>
                    <CustomSelect
                      label="Tình trạng lúc bàn giao"
                      value={condition}
                      onChange={setCondition}
                      options={Object.entries(ASSET_CONDITION_LABELS).map(([k, v]) => ({ value: k, label: v }))}
                    />
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {mode === 'return' && (
          <>
            <div>
              <span className={FIELD_LABEL}>Hướng xử lý sau thu hồi</span>
              <ChoiceButtons
                value={returnHandling}
                onChange={(v) => setReturnHandling(v as 'stock' | 'maintenance' | 'lost')}
                options={[
                  { value: 'stock', label: 'Nhập lại kho sẵn sàng' },
                  { value: 'maintenance', label: 'Chuyển sửa chữa / bảo trì' },
                  { value: 'lost', label: 'Báo mất / Bồi thường' },
                ]}
              />
            </div>
            <div className={`${FORM_GRID} grid-cols-1 md:grid-cols-2`}>
              <div>
                <Input
                  label={`Số lượng thu hồi (tối đa ${maxQty})`}
                  type="number"
                  min={1}
                  max={maxQty}
                  disabled={asset.trackingMode === 'Serialized'}
                  value={asset.trackingMode === 'Serialized' ? '1' : quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  error={errors.quantity}
                />
              </div>
              <div>
                <CustomSelect
                  label="Tình trạng thực tế"
                  value={condition}
                  onChange={setCondition}
                  options={Object.entries(ASSET_CONDITION_LABELS).map(([k, v]) => ({ value: k, label: v }))}
                />
              </div>
            </div>
            {returnHandling === 'lost' && (
              <MoneyInput
                label="Giá trị bồi thường đề xuất (VNĐ)"
                value={compensationAmount}
                onChange={setCompensationAmount}
              />
            )}
          </>
        )}

        <Textarea
          label="Ghi chú biên bản"
          rows={2}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Phụ kiện kèm theo (sạc, túi chống sốc...) hoặc lý do thao tác..."
        />
      </form>
    </Modal>
  );
};
