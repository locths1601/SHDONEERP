import React, { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { User, Building, Users } from 'lucide-react';
import { SideDrawer, Button, Input, Textarea, CustomSelect } from '@/components/common';
import { MutationErrorBanner } from '@/components/common/QueryState';
import { useCreatePersonParty, useCreateOrgParty } from '../hooks/useParties';
import { useLegalEntityLookup } from '../../organization/hooks/useLegalEntities';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

interface PersonFormData {
  code: string;
  firstName: string;
  lastName: string;
  dateOfBirth?: string;
  gender?: string;
  nationality?: string;
  email?: string;
  phoneNumber?: string;
  address?: string;
  initialRoleType?: string;
  legalEntityId?: string;
}

interface OrgFormData {
  code: string;
  companyName: string;
  tradingName?: string;
  taxId?: string;
  registrationNumber?: string;
  email?: string;
  phoneNumber?: string;
  address?: string;
  initialRoleType?: string;
  legalEntityId?: string;
}

const PERSON_ROLE_OPTIONS = [
  { value: 'Student', label: 'Học viên (Student)' },
  { value: 'Parent', label: 'Phụ huynh (Parent)' },
  { value: 'Applicant', label: 'Ứng viên lao động (Applicant)' },
  { value: 'ContactPerson', label: 'Người liên hệ (ContactPerson)' },
];

const GENDER_OPTIONS = [
  { value: 'Male', label: 'Nam' },
  { value: 'Female', label: 'Nữ' },
  { value: 'Other', label: 'Khác' },
];

const ORG_ROLE_OPTIONS = [
  { value: 'PartnerSchool', label: 'Trường đối tác (PartnerSchool)' },
  { value: 'Agency', label: 'Đại lý tuyển sinh (Agency)' },
  { value: 'Employer', label: 'Doanh nghiệp tiếp nhận (Employer)' },
  { value: 'Vendor', label: 'Nhà cung cấp (Vendor)' },
];

export const PartyFormDrawer: React.FC<Props> = ({ isOpen, onClose }) => {
  const [partyType, setPartyType] = useState<'Person' | 'Organization'>('Person');

  const createPersonMutation = useCreatePersonParty();
  const createOrgMutation = useCreateOrgParty();
  const { data: legalEntities } = useLegalEntityLookup();

  const legalEntityOptions = [
    { value: '', label: '-- Dùng chung toàn hệ sinh thái --' },
    ...(legalEntities ?? []).map((le: any) => ({
      value: le.id,
      label: `${le.code} - ${le.name}`,
    })),
  ];

  const {
    register: registerPerson,
    handleSubmit: handlePersonSubmit,
    reset: resetPerson,
    watch: watchPerson,
    setValue: setValuePerson,
    formState: { errors: personErrors, isDirty: isPersonDirty },
  } = useForm<PersonFormData>({
    defaultValues: {
      code: '',
      firstName: '',
      lastName: '',
      dateOfBirth: '',
      gender: 'Male',
      nationality: 'Việt Nam',
      email: '',
      phoneNumber: '',
      address: '',
      initialRoleType: 'Student',
      legalEntityId: '',
    },
  });

  const {
    register: registerOrg,
    handleSubmit: handleOrgSubmit,
    reset: resetOrg,
    watch: watchOrg,
    setValue: setValueOrg,
    formState: { errors: orgErrors, isDirty: isOrgDirty },
  } = useForm<OrgFormData>({
    defaultValues: {
      code: '',
      companyName: '',
      tradingName: '',
      taxId: '',
      registrationNumber: '',
      email: '',
      phoneNumber: '',
      address: '',
      initialRoleType: 'PartnerSchool',
      legalEntityId: '',
    },
  });

  useEffect(() => {
    if (isOpen) {
      createPersonMutation.reset();
      createOrgMutation.reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const personRole = watchPerson('initialRoleType');
  const personGender = watchPerson('gender');
  const personLegalEntityId = watchPerson('legalEntityId');

  const orgRole = watchOrg('initialRoleType');
  const orgLegalEntityId = watchOrg('legalEntityId');

  const onPersonSubmit = (data: PersonFormData) => {
    createPersonMutation.mutate(
      {
        ...data,
        legalEntityId: data.legalEntityId || undefined,
      },
      {
        onSuccess: () => {
          resetPerson();
          onClose();
        },
      }
    );
  };

  const onOrgSubmit = (data: OrgFormData) => {
    createOrgMutation.mutate(
      {
        ...data,
        legalEntityId: data.legalEntityId || undefined,
      },
      {
        onSuccess: () => {
          resetOrg();
          onClose();
        },
      }
    );
  };

  const isPending = createPersonMutation.isPending || createOrgMutation.isPending;
  const activeError = partyType === 'Person' ? createPersonMutation.error : createOrgMutation.error;
  const isDirty = partyType === 'Person' ? isPersonDirty : isOrgDirty;

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={isDirty}
      title="Thêm mới Hồ sơ Party 360"
      subtitle="Khởi tạo định danh học viên, khách hàng hoặc tổ chức đối tác chung"
      icon={<Users className="w-4 h-4 text-blue-600" />}
      footer={
        <div className="flex items-center justify-end gap-2.5">
          <Button variant="outline" onClick={onClose} disabled={isPending}>
            Hủy
          </Button>
          <Button
            type="submit"
            form={partyType === 'Person' ? 'person-form' : 'org-form'}
            isLoading={isPending}
          >
            Lưu hồ sơ
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {activeError && <MutationErrorBanner error={activeError} />}
        {/* Toggle Type */}
        <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl mb-4">
          <button
            type="button"
            onClick={() => setPartyType('Person')}
            className={`flex items-center justify-center gap-2 py-2 rounded-lg text-sm font-semibold transition cursor-pointer ${
              partyType === 'Person'
                ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-sky-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
            }`}
          >
            <User className="w-4 h-4" />
            Cá nhân (Person)
          </button>
          <button
            type="button"
            onClick={() => setPartyType('Organization')}
            className={`flex items-center justify-center gap-2 py-2 rounded-lg text-sm font-semibold transition cursor-pointer ${
              partyType === 'Organization'
                ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-sky-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
            }`}
          >
            <Building className="w-4 h-4" />
            Tổ chức (Organization)
          </button>
        </div>

        {partyType === 'Person' ? (
          <form id="person-form" onSubmit={handlePersonSubmit(onPersonSubmit)} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3">
              <Input
                label="Mã định danh"
                required
                placeholder="VD: STU-2026-001"
                error={personErrors.code?.message}
                {...registerPerson('code', { required: 'Mã không được để trống' })}
              />

              <CustomSelect
                label="Vai trò khởi tạo"
                required
                value={personRole}
                onChange={(val) => val && setValuePerson('initialRoleType', val, { shouldDirty: true })}
                options={PERSON_ROLE_OPTIONS}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3">
              <Input
                label="Họ và đệm"
                required
                placeholder="VD: Nguyễn Văn"
                error={personErrors.lastName?.message}
                {...registerPerson('lastName', { required: 'Họ đệm không được để trống' })}
              />

              <Input
                label="Tên"
                required
                placeholder="VD: An"
                error={personErrors.firstName?.message}
                {...registerPerson('firstName', { required: 'Tên không được để trống' })}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Input
                label="Ngày sinh"
                type="date"
                {...registerPerson('dateOfBirth')}
              />

              <CustomSelect
                label="Giới tính"
                value={personGender}
                onChange={(val) => val && setValuePerson('gender', val, { shouldDirty: true })}
                options={GENDER_OPTIONS}
              />

              <Input
                label="Quốc tịch"
                placeholder="Việt Nam"
                {...registerPerson('nationality')}
              />
            </div>

            <div className="border-t border-slate-100 dark:border-slate-800 pt-3 space-y-3">
              <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                Thông tin liên hệ & Pháp nhân gắn kết
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3">
                <Input
                  label="Email chính"
                  type="email"
                  placeholder="student@example.com"
                  {...registerPerson('email')}
                />
                <Input
                  label="Số điện thoại"
                  placeholder="0912345678"
                  {...registerPerson('phoneNumber')}
                />
              </div>

              <Textarea
                label="Địa chỉ"
                rows={2}
                placeholder="Số nhà, đường, phường/xã, quận/huyện..."
                {...registerPerson('address')}
              />

              <CustomSelect
                label="Pháp nhân quản lý/phục vụ"
                value={personLegalEntityId}
                onChange={(val) => setValuePerson('legalEntityId', val || '', { shouldDirty: true })}
                options={legalEntityOptions}
                placeholder="-- Dùng chung toàn hệ sinh thái --"
              />
            </div>
          </form>
        ) : (
          <form id="org-form" onSubmit={handleOrgSubmit(onOrgSubmit)} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3">
              <Input
                label="Mã đối tác"
                required
                placeholder="VD: PARTNER-SEOUL-01"
                error={orgErrors.code?.message}
                {...registerOrg('code', { required: 'Mã không được để trống' })}
              />

              <CustomSelect
                label="Vai trò khởi tạo"
                required
                value={orgRole}
                onChange={(val) => val && setValueOrg('initialRoleType', val, { shouldDirty: true })}
                options={ORG_ROLE_OPTIONS}
              />
            </div>

            <Input
              label="Tên công ty / tổ chức"
              required
              placeholder="VD: Trường Đại học Quốc tế Seoul"
              error={orgErrors.companyName?.message}
              {...registerOrg('companyName', { required: 'Tên không được để trống' })}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3">
              <Input
                label="Tên thương mại"
                placeholder="VD: Seoul Tech University"
                {...registerOrg('tradingName')}
              />

              <Input
                label="Mã số thuế"
                placeholder="VD: 0102030405"
                {...registerOrg('taxId')}
              />
            </div>

            <div className="border-t border-slate-100 dark:border-slate-800 pt-3 space-y-3">
              <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                Thông tin liên hệ & Pháp nhân gắn kết
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3">
                <Input
                  label="Email đối tác"
                  type="email"
                  placeholder="contact@partner.edu.kr"
                  {...registerOrg('email')}
                />

                <Input
                  label="Số điện thoại"
                  placeholder="+82 2-1234-5678"
                  {...registerOrg('phoneNumber')}
                />
              </div>

              <Textarea
                label="Địa chỉ trụ sở"
                rows={2}
                placeholder="Địa chỉ trụ sở đối tác..."
                {...registerOrg('address')}
              />

              <CustomSelect
                label="Pháp nhân ký kết / tiếp nhận"
                value={orgLegalEntityId}
                onChange={(val) => setValueOrg('legalEntityId', val || '', { shouldDirty: true })}
                options={legalEntityOptions}
                placeholder="-- Dùng chung toàn hệ sinh thái --"
              />
            </div>
          </form>
        )}
      </div>
    </SideDrawer>
  );
};

export default PartyFormDrawer;
