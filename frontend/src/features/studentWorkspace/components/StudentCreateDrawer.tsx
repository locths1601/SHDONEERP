import React, { useState } from 'react';
import { UserPlus, AlertCircle } from 'lucide-react';
import { useCreateStudent } from '../hooks/useStudents';
import { useLegalEntitiesPaged } from '../../organization/hooks/useLegalEntities';
import {
  SideDrawer,
  Button,
  Input,
  CustomSelect,
  DatePicker,
  ConfirmDialog,
} from '@/components/common';
import { FORM_GRID, FORM_SECTION } from '@/lib/controlSize';

interface StudentCreateDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

export const StudentCreateDrawer: React.FC<StudentCreateDrawerProps> = ({ isOpen, onClose }) => {
  const initialForm = {
    code: '',
    legalEntityId: '',
    firstName: '',
    lastName: '',
    dateOfBirth: '',
    gender: 'Nam',
    nationality: 'Việt Nam',
    primaryPhone: '',
    primaryEmail: '',
    address: '',
  };
  const [formData, setFormData] = useState(initialForm);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);

  const isDirty = Boolean(
    formData.firstName.trim() ||
    formData.lastName.trim() ||
    formData.code.trim() ||
    formData.dateOfBirth ||
    formData.primaryPhone.trim() ||
    formData.primaryEmail.trim() ||
    formData.address.trim()
  );

  const handleRequestClose = () => {
    if (isDirty && !createStudentMutation.isPending) {
      setConfirmDiscardOpen(true);
    } else {
      onClose();
    }
  };

  const [validationError, setValidationError] = useState<string | null>(null);

  const { data: legalEntitiesData } = useLegalEntitiesPaged({ page: 1, pageSize: 50 });
  const createStudentMutation = useCreateStudent();

  const legalEntityOptions = [
    { value: '', label: '-- Chọn pháp nhân --' },
    ...(legalEntitiesData?.items || []).map((le) => ({
      value: le.id,
      label: `${le.name} (${le.code})`,
    })),
  ];

  const genderOptions = [
    { value: 'Nam', label: 'Nam' },
    { value: 'Nữ', label: 'Nữ' },
    { value: 'Khác', label: 'Khác' },
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    if (!formData.lastName.trim() || !formData.firstName.trim()) {
      setValidationError('Vui lòng nhập đầy đủ Họ đệm và Tên học viên.');
      return;
    }

    if (!formData.legalEntityId) {
      setValidationError('Vui lòng chọn Pháp nhân quản lý hồ sơ.');
      return;
    }

    try {
      await createStudentMutation.mutateAsync({
        code: formData.code.trim() || undefined,
        legalEntityId: formData.legalEntityId,
        firstName: formData.firstName.trim(),
        lastName: formData.lastName.trim(),
        dateOfBirth: formData.dateOfBirth ? new Date(formData.dateOfBirth).toISOString() : undefined,
        gender: formData.gender,
        nationality: formData.nationality.trim(),
        primaryPhone: formData.primaryPhone.trim() || undefined,
        primaryEmail: formData.primaryEmail.trim() || undefined,
        address: formData.address.trim() || undefined,
      });

      onClose();
    } catch {
      // toast is handled in mutation hook
    }
  };

  const footer = (
    <div className="flex items-center justify-end gap-2 w-full">
      <Button
        type="button"
        variant="outline"
        onClick={handleRequestClose}
        disabled={createStudentMutation.isPending}
      >
        Hủy bỏ
      </Button>
      <Button
        type="submit"
        form="create-student-form"
        disabled={createStudentMutation.isPending}
      >
        {createStudentMutation.isPending ? 'Đang khởi tạo...' : 'Xác nhận tạo hồ sơ'}
      </Button>
    </div>
  );

  return (
    <>
      <SideDrawer
        isOpen={isOpen}
        onClose={handleRequestClose}
        title="Tiếp nhận hồ sơ học viên mới"
        subtitle="Khởi tạo định danh Party 360 với vai trò Học viên (Student)"
        icon={<UserPlus className="w-5 h-5 text-blue-600" />}
        footer={footer}
      >
        <form id="create-student-form" onSubmit={handleSubmit} className="space-y-3">
          {validationError && (
            <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 rounded-md text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{validationError}</span>
            </div>
          )}

          <div className={FORM_SECTION}>
            <div className={`grid-cols-1 sm:grid-cols-2 ${FORM_GRID}`}>
              <Input
                label="Họ và tên đệm *"
                required
                placeholder="Nguyễn Văn"
                value={formData.lastName}
                onChange={(e) => setFormData({ ...formData, lastName: e.target.value })}
              />
              <Input
                label="Tên gọi *"
                required
                placeholder="An"
                value={formData.firstName}
                onChange={(e) => setFormData({ ...formData, firstName: e.target.value })}
              />
              <Input
                label="Mã học viên (tùy chọn)"
                placeholder="HV-2026-XXXX (tự sinh nếu để trống)"
                value={formData.code}
                onChange={(e) => setFormData({ ...formData, code: e.target.value })}
              />
              <CustomSelect
                label="Pháp nhân quản lý *"
                required
                value={formData.legalEntityId}
                onChange={(val) => setFormData({ ...formData, legalEntityId: val })}
                options={legalEntityOptions}
              />
            </div>

            <div className={`grid-cols-1 sm:grid-cols-3 ${FORM_GRID} items-end`}>
              <DatePicker
                label="Ngày sinh"
                value={formData.dateOfBirth}
                onChange={(val) => setFormData({ ...formData, dateOfBirth: val || '' })}
              />
              <CustomSelect
                label="Giới tính"
                value={formData.gender}
                onChange={(val) => setFormData({ ...formData, gender: val })}
                options={genderOptions}
              />
              <Input
                label="Quốc tịch"
                value={formData.nationality}
                onChange={(e) => setFormData({ ...formData, nationality: e.target.value })}
              />
            </div>
          </div>

          <div className={FORM_SECTION}>
            <div className={`grid-cols-1 sm:grid-cols-2 ${FORM_GRID}`}>
              <Input
                label="Số điện thoại"
                type="tel"
                placeholder="0912 345 678"
                value={formData.primaryPhone}
                onChange={(e) => setFormData({ ...formData, primaryPhone: e.target.value })}
              />
              <Input
                label="Email"
                type="email"
                placeholder="hocvien@email.com"
                value={formData.primaryEmail}
                onChange={(e) => setFormData({ ...formData, primaryEmail: e.target.value })}
              />
            </div>

            <Input
              label="Địa chỉ thường trú / Hộ khẩu"
              placeholder="Số nhà, đường, phường/xã, quận/huyện, tỉnh/thành phố"
              value={formData.address}
              onChange={(e) => setFormData({ ...formData, address: e.target.value })}
            />
          </div>
        </form>
      </SideDrawer>

      <ConfirmDialog
        isOpen={confirmDiscardOpen}
        onClose={() => setConfirmDiscardOpen(false)}
        onConfirm={() => {
          setConfirmDiscardOpen(false);
          setFormData(initialForm);
          onClose();
        }}
        title="Bỏ qua thông tin đang nhập?"
        message="Thông tin học viên mới chưa được lưu. Bạn có chắc chắn muốn đóng?"
        confirmLabel="Đóng không lưu"
        cancelLabel="Tiếp tục nhập"
        variant="warning"
      />
    </>
  );
};
