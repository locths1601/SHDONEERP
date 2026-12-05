import React, { useState } from 'react';
import { GraduationCap, AlertCircle } from 'lucide-react';
import { useCreateApplication } from '../hooks/useStudents';
import { useLegalEntitiesPaged } from '../../organization/hooks/useLegalEntities';
import {
  SideDrawer,
  Button,
  Input,
  CustomSelect,
  Textarea,
} from '@/components/common';
import { FORM_GRID } from '@/lib/controlSize';
import { cn } from '@/lib/utils';

interface ApplicationCreateDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  studentPartyId: string;
  studentName: string;
}

export const ApplicationCreateDrawer: React.FC<ApplicationCreateDrawerProps> = ({
  isOpen,
  onClose,
  studentPartyId,
  studentName,
}) => {
  const [formData, setFormData] = useState({
    applicationCode: '',
    legalEntityId: '',
    targetMarket: 'Hàn Quốc',
    intakeTerm: '2026-Kỳ Thu',
    programName: 'Du học tiếng Hàn D4-1',
    notes: '',
  });

  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { data: legalEntitiesData } = useLegalEntitiesPaged({ page: 1, pageSize: 50 });
  const createApplicationMutation = useCreateApplication(studentPartyId);

  const marketOptions = [
    { value: 'Hàn Quốc', label: 'Hàn Quốc' },
    { value: 'CHLB Đức', label: 'CHLB Đức' },
    { value: 'Nhật Bản', label: 'Nhật Bản' },
    { value: 'Úc', label: 'Úc' },
    { value: 'Đài Loan', label: 'Đài Loan' },
    { value: 'Canada', label: 'Canada' },
  ];

  const legalEntityOptions = [
    { value: '', label: '-- Chọn pháp nhân phụ trách --' },
    ...(legalEntitiesData?.items || []).map((le) => ({
      value: le.id,
      label: `${le.name} (${le.code})`,
    })),
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!formData.legalEntityId) {
      setErrorMsg('Vui lòng chọn Pháp nhân tiếp nhận hồ sơ.');
      return;
    }

    try {
      await createApplicationMutation.mutateAsync({
        applicationCode: formData.applicationCode.trim() || undefined,
        studentPartyId,
        legalEntityId: formData.legalEntityId,
        targetMarket: formData.targetMarket.trim(),
        intakeTerm: formData.intakeTerm.trim(),
        programName: formData.programName.trim(),
        notes: formData.notes.trim() || undefined,
      });

      onClose();
    } catch {
      // toast in hook
    }
  };

  const footer = (
    <div className="flex items-center justify-end gap-2 w-full">
      <Button
        type="button"
        variant="outline"
        size="md"
        onClick={onClose}
        disabled={createApplicationMutation.isPending}
      >
        Hủy
      </Button>
      <Button
        type="submit"
        size="md"
        form="create-application-form"
        isLoading={createApplicationMutation.isPending}
      >
        {createApplicationMutation.isPending ? 'Đang khởi tạo...' : 'Tạo hồ sơ du học'}
      </Button>
    </div>
  );

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      title="Mở hồ sơ du học & tuyển sinh mới"
      subtitle={`Học viên: ${studentName}`}
      icon={<GraduationCap className="w-5 h-5 text-blue-600 dark:text-sky-400" />}
      footer={footer}
    >
      <form id="create-application-form" onSubmit={handleSubmit} className={cn(FORM_GRID, 'grid-cols-1')}>
        {errorMsg && (
          <div
            role="alert"
            className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg text-xs flex items-center gap-2 dark:bg-rose-950/40 dark:border-rose-900/70 dark:text-rose-200"
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <CustomSelect
          label="Pháp nhân tiếp nhận *"
          required
          value={formData.legalEntityId}
          onChange={(val) => setFormData({ ...formData, legalEntityId: val })}
          options={legalEntityOptions}
        />

        <div className={cn(FORM_GRID, 'grid-cols-1 sm:grid-cols-2 items-end')}>
          <CustomSelect
            label="Thị trường du học *"
            value={formData.targetMarket}
            onChange={(val) => setFormData({ ...formData, targetMarket: val })}
            options={marketOptions}
          />

          <Input
            label="Kỳ tuyển sinh *"
            required
            placeholder="2026-Kỳ Thu hoặc 09/2026"
            value={formData.intakeTerm}
            onChange={(e) => setFormData({ ...formData, intakeTerm: e.target.value })}
          />
        </div>

        <Input
          label="Chương trình đào tạo / Visa *"
          required
          placeholder="VD: Du học tiếng Hàn D4-1, Du học nghề Đức Điều dưỡng..."
          value={formData.programName}
          onChange={(e) => setFormData({ ...formData, programName: e.target.value })}
        />

        <Input
          label="Mã hồ sơ (tùy chọn)"
          placeholder="APP-YYYYMMDD-XXXX (tự sinh nếu để trống)"
          value={formData.applicationCode}
          onChange={(e) => setFormData({ ...formData, applicationCode: e.target.value })}
        />

        <Textarea
          label="Ghi chú mục tiêu học viên"
          rows={3}
          placeholder="Ghi chú nguyện vọng trường, học bổng hoặc yêu cầu visa đặc thù..."
          value={formData.notes}
          onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
        />

        <div className="text-xs text-slate-600 bg-blue-50/60 p-3 rounded-lg border border-blue-100 dark:text-slate-300 dark:bg-blue-950/30 dark:border-blue-900/60">
          Hệ thống sẽ <strong>tự động tạo danh mục 9 checklist tài liệu tiêu chuẩn</strong> (Hộ chiếu, CCCD, Khai sinh, Học bạ, Bằng cấp, Chứng minh tài chính, Khám sức khỏe, Ảnh thẻ) cho hồ sơ này.
        </div>
      </form>
    </SideDrawer>
  );
};
