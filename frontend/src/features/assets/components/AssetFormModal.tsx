import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, CustomSelect, DatePicker, Input, Modal, MoneyInput, Textarea } from '@/components/common';
import { apiClient } from '@/lib/apiClient';
import { useHasPermission } from '@/hooks/usePermission';
import { useLegalEntityLookup } from '@/features/hrm-shared/useLegalEntityLookup';
import { FIELD_ERROR, FIELD_LABEL, FORM_GRID } from '@/lib/controlSize';
import { ASSET_PERMISSIONS, isConcurrencyConflict, useAssetCategories, useAssetMutations } from '../api';
import { ASSET_CONDITION_LABELS, type AssetDetail, type AssetListItem } from '../types';

interface AssetFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingAsset?: AssetDetail | AssetListItem | null;
  defaultLegalEntityId?: string;
  onReloadConflict?: () => void;
}

interface BranchOption {
  id: string;
  name: string;
}

export const AssetFormModal: React.FC<AssetFormModalProps> = ({
  isOpen,
  onClose,
  editingAsset,
  defaultLegalEntityId,
  onReloadConflict,
}) => {
  const isEdit = Boolean(editingAsset);
  const canViewFinancial = useHasPermission(ASSET_PERMISSIONS.financialView);
  const { data: legalEntities = [] } = useLegalEntityLookup();
  const { data: categories = [] } = useAssetCategories(false);
  const { createAsset, updateAsset } = useAssetMutations();

  const [legalEntityId, setLegalEntityId] = useState('');
  const [branchId, setBranchId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [assetCode, setAssetCode] = useState('');
  const [name, setName] = useState('');
  const [modelName, setModelName] = useState('');
  const [manufacturer, setManufacturer] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [condition, setCondition] = useState('New');
  const [totalQty, setTotalQty] = useState('1');
  const [locationText, setLocationText] = useState('');
  const [purchaseDate, setPurchaseDate] = useState('');
  const [warrantyEndDate, setWarrantyEndDate] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [originalCost, setOriginalCost] = useState<number | null>(null);
  const [usefulLifeMonths, setUsefulLifeMonths] = useState('');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [conflictBanner, setConflictBanner] = useState(false);

  const { data: branches = [] } = useQuery({
    queryKey: ['branches-lookup', legalEntityId],
    queryFn: async () =>
      (await apiClient.get<BranchOption[]>('/organization/branches/lookup', { legalEntityId: legalEntityId || undefined })) ?? [],
    enabled: isOpen && Boolean(legalEntityId),
  });

  useEffect(() => {
    if (!isOpen) return;
    setErrors({});
    setConflictBanner(false);
    if (editingAsset) {
      setLegalEntityId(editingAsset.ownerLegalEntityId);
      setBranchId(editingAsset.managingBranchId ?? '');
      setCategoryId(editingAsset.categoryId);
      setAssetCode(editingAsset.assetCode);
      setName(editingAsset.name);
      setModelName(editingAsset.modelName ?? '');
      setManufacturer(editingAsset.manufacturer ?? '');
      setSerialNumber(editingAsset.serialNumber ?? '');
      setCondition(editingAsset.condition);
      setTotalQty(String(editingAsset.totalQty));
      setLocationText(editingAsset.currentLocationText ?? '');
      setPurchaseDate(editingAsset.purchaseDate ? editingAsset.purchaseDate.slice(0, 10) : '');
      setWarrantyEndDate(editingAsset.warrantyEndDate ? editingAsset.warrantyEndDate.slice(0, 10) : '');
      setInvoiceNumber('invoiceNumber' in editingAsset ? editingAsset.invoiceNumber ?? '' : '');
      setOriginalCost(editingAsset.originalCost ?? null);
      setUsefulLifeMonths('usefulLifeMonths' in editingAsset && editingAsset.usefulLifeMonths ? String(editingAsset.usefulLifeMonths) : '');
      setNotes('notes' in editingAsset ? editingAsset.notes ?? '' : '');
    } else {
      setLegalEntityId(defaultLegalEntityId || legalEntities[0]?.id || '');
      setBranchId('');
      setCategoryId(categories[0]?.id || '');
      setAssetCode('');
      setName('');
      setModelName('');
      setManufacturer('');
      setSerialNumber('');
      setCondition('New');
      setTotalQty('1');
      setLocationText('');
      setPurchaseDate('');
      setWarrantyEndDate('');
      setInvoiceNumber('');
      setOriginalCost(null);
      setUsefulLifeMonths('');
      setNotes('');
    }
  }, [isOpen, editingAsset, defaultLegalEntityId, legalEntities, categories]);

  const selectedCategory = useMemo(
    () => categories.find((c) => c.id === categoryId),
    [categories, categoryId]
  );
  const isSerialized = (editingAsset?.trackingMode ?? selectedCategory?.trackingMode) === 'Serialized';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextErr: Record<string, string> = {};
    if (!isEdit && !legalEntityId) nextErr.legalEntityId = 'Vui lòng chọn pháp nhân sở hữu.';
    if (!isEdit && !categoryId) nextErr.categoryId = 'Vui lòng chọn nhóm tài sản.';
    if (!name.trim()) nextErr.name = 'Tên tài sản là bắt buộc.';
    const qtyNum = Number(totalQty);
    if (!isEdit && !isSerialized && (!Number.isInteger(qtyNum) || qtyNum <= 0)) {
      nextErr.totalQty = 'Số lượng nhập kho phải là số nguyên dương.';
    }
    setErrors(nextErr);
    if (Object.keys(nextErr).length > 0) return;

    try {
      if (isEdit && editingAsset) {
        await updateAsset.mutateAsync({
          id: editingAsset.id,
          payload: {
            managingBranchId: branchId || null,
            name: name.trim(),
            modelName: modelName.trim() || null,
            manufacturer: manufacturer.trim() || null,
            serialNumber: serialNumber.trim() || null,
            condition,
            currentLocationText: locationText.trim() || null,
            purchaseDate: purchaseDate || null,
            warrantyEndDate: warrantyEndDate || null,
            invoiceNumber: canViewFinancial ? invoiceNumber.trim() || null : undefined,
            originalCost: canViewFinancial && originalCost !== null ? originalCost : undefined,
            usefulLifeMonths: usefulLifeMonths ? Number(usefulLifeMonths) : null,
            notes: notes.trim() || null,
            rowVersionBase64: editingAsset.rowVersionBase64,
          },
        });
      } else {
        await createAsset.mutateAsync({
          ownerLegalEntityId: legalEntityId,
          managingBranchId: branchId || null,
          categoryId,
          assetCode: assetCode.trim() || null,
          name: name.trim(),
          modelName: modelName.trim() || null,
          manufacturer: manufacturer.trim() || null,
          serialNumber: serialNumber.trim() || null,
          condition,
          totalQty: isSerialized ? 1 : qtyNum,
          currentLocationText: locationText.trim() || null,
          purchaseDate: purchaseDate || null,
          invoiceNumber: canViewFinancial ? invoiceNumber.trim() || null : null,
          originalCost: canViewFinancial && originalCost ? originalCost : 0,
          usefulLifeMonths: usefulLifeMonths ? Number(usefulLifeMonths) : null,
          warrantyEndDate: warrantyEndDate || null,
          notes: notes.trim() || null,
        });
      }
      onClose();
    } catch (err) {
      if (isConcurrencyConflict(err)) setConflictBanner(true);
    }
  };

  const busy = createAsset.isPending || updateAsset.isPending;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEdit ? `Cập nhật tài sản — ${editingAsset?.assetCode}` : 'Nhập kho tài sản mới'}
      description="Khai báo thông tin định danh, kho quản lý và thông tin bảo hành tài sản."
      size="lg"
      footer={
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" size="md" onClick={onClose} disabled={busy}>
            Hủy
          </Button>
          <Button type="submit" form="asset-form" size="md" isLoading={busy}>
            {isEdit ? 'Lưu thay đổi' : 'Nhập kho tài sản'}
          </Button>
        </div>
      }
    >
      <form id="asset-form" onSubmit={handleSubmit} className="space-y-3">
        {conflictBanner && (
          <div className="flex items-center justify-between gap-3 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            <span>Hồ sơ tài sản này vừa được người khác cập nhật. Vui lòng tải lại dữ liệu mới nhất.</span>
            {onReloadConflict && (
              <Button type="button" size="xs" variant="outline" onClick={onReloadConflict}>
                Tải lại
              </Button>
            )}
          </div>
        )}

        <div className={`${FORM_GRID} grid-cols-1 md:grid-cols-2`}>
          <div>
            <CustomSelect
              label="Pháp nhân sở hữu"
              required
              disabled={isEdit}
              value={legalEntityId}
              onChange={(v) => {
                setLegalEntityId(v);
                setBranchId('');
              }}
              options={legalEntities.map((le) => ({ value: le.id, label: le.name }))}
              error={errors.legalEntityId}
            />
          </div>
          <div>
            <CustomSelect
              label="Chi nhánh quản lý kho"
              isClearable
              value={branchId}
              onChange={setBranchId}
              placeholder="Chọn chi nhánh..."
              options={branches.map((b) => ({ value: b.id, label: b.name }))}
            />
          </div>
          <div>
            <CustomSelect
              label="Nhóm danh mục"
              required
              disabled={isEdit}
              value={categoryId}
              onChange={setCategoryId}
              options={categories.map((c) => ({
                value: c.id,
                label: c.name,
                sublabel: `${c.codePrefix} · ${c.trackingMode === 'Serialized' ? 'Đơn chiếc' : c.trackingMode === 'QuantityPooled' ? 'Theo số lượng' : 'License'}`,
              }))}
              error={errors.categoryId}
            />
          </div>
          <div>
            <Input
              label="Mã tài sản (bỏ trống = tự sinh)"
              disabled={isEdit}
              value={assetCode}
              onChange={(e) => setAssetCode(e.target.value)}
              placeholder="VD: SHDE-LAP-26-0001"
            />
          </div>
          <div className="md:col-span-2">
            <Input
              label="Tên tài sản"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="VD: MacBook Pro 14 M3 16GB/512GB"
              error={errors.name}
            />
          </div>
          <div>
            <Input
              label="Model / Cấu hình"
              value={modelName}
              onChange={(e) => setModelName(e.target.value)}
              placeholder="VD: Latitude 5440 i5-1335U"
            />
          </div>
          <div>
            <Input
              label="Hãng sản xuất"
              value={manufacturer}
              onChange={(e) => setManufacturer(e.target.value)}
              placeholder="VD: Apple, Dell, Logitech"
            />
          </div>
          <div>
            <Input
              label="Serial Number (S/N)"
              value={serialNumber}
              onChange={(e) => setSerialNumber(e.target.value)}
              placeholder={isSerialized ? 'Nhập số serial thiết bị' : 'Không bắt buộc với lô số lượng'}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <CustomSelect
                label="Tình trạng"
                value={condition}
                onChange={setCondition}
                options={Object.entries(ASSET_CONDITION_LABELS).map(([k, v]) => ({ value: k, label: v }))}
              />
            </div>
            <div>
              <Input
                label="Số lượng"
                type="number"
                min={1}
                disabled={isEdit || isSerialized}
                value={isSerialized ? '1' : totalQty}
                onChange={(e) => setTotalQty(e.target.value)}
                error={errors.totalQty}
              />
            </div>
          </div>
          <div>
            <Input
              label="Vị trí lưu kho / đặt thiết bị"
              value={locationText}
              onChange={(e) => setLocationText(e.target.value)}
              placeholder="VD: Kho Tầng 3 - Kệ B2"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <span className={FIELD_LABEL}>Ngày mua</span>
              <DatePicker value={purchaseDate} onChange={setPurchaseDate} placeholder="dd/MM/yyyy" />
            </div>
            <div>
              <span className={FIELD_LABEL}>Hết hạn bảo hành</span>
              <DatePicker value={warrantyEndDate} onChange={setWarrantyEndDate} placeholder="dd/MM/yyyy" />
            </div>
          </div>
        </div>

        {canViewFinancial && (
          <div className={`${FORM_GRID} grid-cols-1 rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/50 md:grid-cols-3`}>
            <div>
              <MoneyInput label="Nguyên giá (VNĐ)" value={originalCost} onChange={setOriginalCost} />
            </div>
            <div>
              <Input
                label="Số hóa đơn"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                placeholder="VD: HD-001234"
              />
            </div>
            <div>
              <Input
                label="Số tháng khấu hao"
                type="number"
                min={1}
                value={usefulLifeMonths}
                onChange={(e) => setUsefulLifeMonths(e.target.value)}
                placeholder={selectedCategory?.defaultUsefulLifeMonths ? String(selectedCategory.defaultUsefulLifeMonths) : '36'}
              />
            </div>
          </div>
        )}

        <div>
          <Textarea
            label="Ghi chú"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Phụ kiện kèm theo hoặc thông tin bổ sung..."
          />
          {errors.form && <p className={FIELD_ERROR}>{errors.form}</p>}
        </div>
      </form>
    </Modal>
  );
};
