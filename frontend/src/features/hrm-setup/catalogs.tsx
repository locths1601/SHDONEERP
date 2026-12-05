import { Badge } from '@/components/common';
import type { HrmSetupCatalogDef, HrmSetupCatalogKey, HrmSetupItem } from './types';

const yesNo = (value: unknown) =>
  value ? (
    <Badge variant="success" size="sm" className="whitespace-nowrap">Có</Badge>
  ) : (
    <span className="text-xs text-slate-400">—</span>
  );


export const LEGAL_CATEGORY_OPTIONS = [
  { value: 'LaborContract', label: 'Hợp đồng lao động' },
  { value: 'ProbationAgreement', label: 'Thỏa thuận thử việc' },
  { value: 'ServiceContract', label: 'Hợp đồng dịch vụ / CTV' },
  { value: 'InternshipAgreement', label: 'Thỏa thuận thực tập' },
  { value: 'Other', label: 'Khác' },
];

export const PAY_CATEGORY_OPTIONS = [
  { value: 'Allowance', label: 'Phụ cấp' },
  { value: 'BaseSalary', label: 'Lương cơ bản' },
];

export const PAY_METHOD_OPTIONS = [
  { value: 'Fixed', label: 'Số tiền cố định' },
  { value: 'PercentOfBase', label: '% lương cơ bản' },
];

export const PAY_FREQUENCY_OPTIONS = [
  { value: 'Monthly', label: 'Hằng tháng' },
  { value: 'Daily', label: 'Theo ngày công' },
  { value: 'Yearly', label: 'Hằng năm' },
  { value: 'OneTime', label: 'Một lần' },
];

export const NATURE_OPTIONS = [
  { value: 'Voluntary', label: 'Tự nguyện' },
  { value: 'Involuntary', label: 'Không tự nguyện' },
  { value: 'Neutral', label: 'Khách quan / Tự nhiên' },
];

const optionLabel = (options: { value: string; label: string }[], value: unknown) =>
  options.find((o) => o.value === value)?.label ?? String(value ?? '');

const natureBadge = (nature: unknown) => {
  const variant = nature === 'Voluntary' ? 'info' : nature === 'Involuntary' ? 'danger' : 'neutral';
  return (
    <Badge variant={variant} size="sm" className="whitespace-nowrap">
      {optionLabel(NATURE_OPTIONS, nature)}
    </Badge>
  );
};

const NATURE_DOT: Record<string, string> = {
  Voluntary: 'bg-sky-500',
  Involuntary: 'bg-rose-500',
  Neutral: 'bg-slate-400',
};

const isFixedTerm = (v: Record<string, unknown>) => Boolean(v.hasFixedTerm);

export const BADGE_TONE_OPTIONS = [
  { value: 'success', label: 'Xanh lá (Hoạt động)' },
  { value: 'warning', label: 'Vàng cam (Thử việc / Lưu ý)' },
  { value: 'info', label: 'Xanh dương (Thông tin)' },
  { value: 'danger', label: 'Đỏ (Cảnh báo)' },
  { value: 'neutral', label: 'Xám trung tính (Đã nghỉ)' },
];

export const HRM_SETUP_CATALOGS: HrmSetupCatalogDef[] = [
  {
    key: 'employee-statuses',
    label: 'Trạng thái nhân sự',
    shortLabel: 'Trạng thái NV',
    createLabel: 'Thêm trạng thái nhân sự',
    codeExample: 'SEASONAL_ACTIVE',
    description:
      'Trạng thái làm việc của nhân sự dùng trong bộ lọc danh sách và màn hình tiếp nhận mới. Bốn trạng thái vòng đời cốt lõi (Thử việc, Chính thức, Tạm nghỉ, Đã nghỉ việc) là danh mục hệ thống.',
    scoped: false,
    fields: [
      { key: 'badgeTone', label: 'Màu hiển thị', type: 'select', required: true, defaultValue: 'info', options: BADGE_TONE_OPTIONS },
      { key: 'allowedOnOnboarding', label: 'Cho phép chọn khi tiếp nhận mới', type: 'boolean', defaultValue: true,
        helper: 'Chỉ những trạng thái bật cờ này mới hiển thị ở màn hình tiếp nhận nhân sự.' },
      { key: 'countsAsWorking', label: 'Tính là đang còn quan hệ lao động', type: 'boolean', defaultValue: true },
    ],
    columns: [
      { key: 'badgeTone', label: 'Hiển thị', width: '120px', render: (i) => {
          const tone = (['success', 'warning', 'info', 'danger', 'neutral'].includes(String(i.badgeTone ?? '')) ? String(i.badgeTone) : 'info') as 'success' | 'warning' | 'info' | 'danger' | 'neutral';
          return <Badge variant={tone} size="sm" className="whitespace-nowrap">{i.name}</Badge>;
      }},
      { key: 'allowedOnOnboarding', label: 'Tiếp nhận mới', width: '120px', render: (i) => yesNo(i.allowedOnOnboarding) },
      { key: 'countsAsWorking', label: 'Còn hiệu lực', width: '110px', render: (i) => yesNo(i.countsAsWorking) },
    ],
  },
  {
    key: 'employment-types',
    label: 'Loại hình lao động',
    shortLabel: 'Loại hình LĐ',
    createLabel: 'Thêm loại hình lao động',
    codeExample: 'SEASONAL',
    description:
      'Chính thức, bán thời gian, thời vụ, ngắn hạn, cộng tác viên, thực tập… Thử việc không phải loại hình lao động — thử việc đi theo loại hợp đồng (DEC-ORG-11).',
    scoped: true,
    fields: [
      { key: 'requiresLaborContract', label: 'Phải ký hợp đồng lao động', type: 'boolean', defaultValue: true,
        helper: 'Tắt với cộng tác viên, thực tập sinh (không phải quan hệ lao động).' },
      { key: 'socialInsuranceApplicable', label: 'Thuộc diện đóng BHXH', type: 'boolean', defaultValue: true },
      { key: 'countsInHeadcount', label: 'Tính vào định biên / headcount', type: 'boolean', defaultValue: true },
    ],
    columns: [
      { key: 'requiresLaborContract', label: 'HĐLĐ', width: '80px', render: (i) => yesNo(i.requiresLaborContract) },
      { key: 'socialInsuranceApplicable', label: 'BHXH', width: '80px', render: (i) => yesNo(i.socialInsuranceApplicable) },
      { key: 'countsInHeadcount', label: 'Headcount', width: '100px', render: (i) => yesNo(i.countsInHeadcount) },
    ],
  },
  {
    key: 'contract-types',
    label: 'Loại hợp đồng',
    shortLabel: 'Loại HĐ',
    createLabel: 'Thêm loại hợp đồng',
    codeExample: 'FIXED_TERM_12M',
    description:
      'Bật "Hợp đồng thử việc" để hệ thống xác định nhân sự đang thử việc theo hợp đồng hiệu lực. Các tham số thời hạn chỉ dùng để cảnh báo cho tới khi Pháp chế xác nhận.',
    scoped: true,
    fields: [
      { key: 'legalCategory', label: 'Nhóm pháp lý', type: 'select', required: true, defaultValue: 'LaborContract',
        options: LEGAL_CATEGORY_OPTIONS },
      { key: 'isProbation', label: 'Hợp đồng thử việc', type: 'boolean', defaultValue: false,
        helper: 'Nhân sự có hợp đồng hiệu lực thuộc loại này được coi là đang thử việc.' },
      { key: 'hasFixedTerm', label: 'Có thời hạn', type: 'boolean', defaultValue: true },
      { key: 'minMonths', label: 'Thời hạn tối thiểu (tháng)', type: 'number', defaultValue: null, min: 0,
        visibleWhen: isFixedTerm, pendingLegalConfirmation: true },
      { key: 'maxMonths', label: 'Thời hạn tối đa (tháng)', type: 'number', defaultValue: null, min: 0,
        visibleWhen: isFixedTerm, pendingLegalConfirmation: true },
      { key: 'maxRenewals', label: 'Số lần ký tiếp tối đa', type: 'number', defaultValue: null, min: 0,
        visibleWhen: isFixedTerm, pendingLegalConfirmation: true },
      { key: 'maxProbationDays', label: 'Số ngày thử việc tối đa', type: 'number', defaultValue: null, min: 0,
        visibleWhen: (v) => Boolean(v.isProbation), pendingLegalConfirmation: true },
      { key: 'socialInsuranceApplicable', label: 'Thuộc diện đóng BHXH', type: 'boolean', defaultValue: true },
      { key: 'numberingPattern', label: 'Mẫu đánh số hợp đồng', type: 'text', defaultValue: '',
        helper: 'Ví dụ: {LE}/{YYYY}/HĐLĐ-{SEQ:0000}' },
    ],
    columns: [
      { key: 'legalCategory', label: 'Nhóm pháp lý', width: '170px', render: (i) => optionLabel(LEGAL_CATEGORY_OPTIONS, i.legalCategory) },
      { key: 'isProbation', label: 'Thử việc', width: '90px', render: (i) =>
          i.isProbation ? <Badge variant="warning" size="sm" className="whitespace-nowrap">Thử việc</Badge> : <span className="text-xs text-slate-400">—</span> },
      { key: 'hasFixedTerm', label: 'Có thời hạn', width: '100px', render: (i) => yesNo(i.hasFixedTerm) },
      { key: 'minMonths', label: 'Tối thiểu (tháng)', width: '120px', render: (i) =>
          i.hasFixedTerm && i.minMonths != null ? String(i.minMonths) : <span className="text-xs text-slate-400">—</span> },
      { key: 'maxMonths', label: 'Tối đa (tháng)', width: '110px', render: (i) =>
          i.hasFixedTerm && i.maxMonths != null ? String(i.maxMonths) : <span className="text-xs text-slate-400">—</span> },
      { key: 'maxRenewals', label: 'Ký tiếp tối đa (lần)', width: '140px', render: (i) =>
          i.hasFixedTerm && i.maxRenewals != null ? String(i.maxRenewals) : <span className="text-xs text-slate-400">—</span> },
      { key: 'maxProbationDays', label: 'Thử việc tối đa (ngày)', width: '150px', render: (i) =>
          i.isProbation && i.maxProbationDays != null ? String(i.maxProbationDays) : <span className="text-xs text-slate-400">—</span> },
      { key: 'socialInsuranceApplicable', label: 'BHXH', width: '70px', render: (i) => yesNo(i.socialInsuranceApplicable) },
      { key: 'numberingPattern', label: 'Mẫu số HĐ', width: '220px', render: (i) =>
          i.numberingPattern ? <span className="font-mono text-xs">{String(i.numberingPattern)}</span> : <span className="text-xs text-slate-400">Nhập tay</span> },
    ],
    validate: (v) => {
      const errors: Record<string, string> = {};
      if (v.isProbation && !v.hasFixedTerm) errors.hasFixedTerm = 'Hợp đồng thử việc phải có thời hạn.';
      const min = v.minMonths as number | null;
      const max = v.maxMonths as number | null;
      if (v.hasFixedTerm && min != null && max != null && min > max)
        errors.maxMonths = 'Thời hạn tối đa phải lớn hơn hoặc bằng tối thiểu.';
      return errors;
    },
  },
  {
    key: 'contract-amendment-types',
    label: 'Loại phụ lục hợp đồng',
    shortLabel: 'Loại phụ lục',
    createLabel: 'Thêm loại phụ lục',
    codeExample: 'SALARY_ADJUST',
    description: 'Phân loại phụ lục và các ràng buộc đi kèm khi lập phụ lục (gói lương, quyết định nhân sự).',
    scoped: true,
    fields: [
      { key: 'requiresCompensationPackage', label: 'Bắt buộc gắn gói lương mới', type: 'boolean', defaultValue: false },
      { key: 'requiresDecision', label: 'Bắt buộc gắn quyết định nhân sự', type: 'boolean', defaultValue: false },
    ],
    columns: [
      { key: 'requiresCompensationPackage', label: 'Cần gói lương', width: '120px', render: (i) => yesNo(i.requiresCompensationPackage) },
      { key: 'requiresDecision', label: 'Cần quyết định', width: '120px', render: (i) => yesNo(i.requiresDecision) },
    ],
  },
  {
    key: 'termination-reason-groups',
    label: 'Nhóm lý do nghỉ việc',
    shortLabel: 'Nhóm lý do',
    createLabel: 'Thêm nhóm lý do',
    codeExample: 'VOLUNTARY',
    description: 'Nhóm lý do quyết định tính chất nghỉ việc (tự nguyện / không tự nguyện / khách quan) dùng cho báo cáo tỷ lệ nghỉ việc.',
    scoped: true,
    fields: [
      { key: 'nature', label: 'Tính chất', type: 'select', required: true, defaultValue: 'Voluntary', options: NATURE_OPTIONS },
    ],
    columns: [
      { key: 'nature', label: 'Tính chất', width: '160px', render: (i) => natureBadge(i.nature) },
      { key: 'activeReasonCount', label: 'Số lý do', width: '90px', render: (i) => String(i.activeReasonCount ?? 0) },
    ],
  },
  {
    key: 'termination-reasons',
    label: 'Lý do nghỉ việc',
    shortLabel: 'Lý do nghỉ việc',
    createLabel: 'Thêm lý do nghỉ việc',
    codeExample: 'VOL_RELOCATION',
    description: 'Lý do chi tiết thuộc từng nhóm. "Chuyển pháp nhân nội bộ" không tính vào tỷ lệ nghỉ việc.',
    scoped: true,
    fields: [
      { key: 'groupId', label: 'Nhóm lý do', type: 'lookup', lookupCatalog: 'termination-reason-groups', required: true, defaultValue: '' },
      { key: 'isRegrettable', label: 'Nghỉ việc đáng tiếc', type: 'boolean', defaultValue: false,
        helper: 'Đánh dấu khi mất người có năng lực tốt — dùng cho báo cáo giữ chân nhân tài.' },
      { key: 'defaultRehireEligible', label: 'Mặc định được tái tuyển dụng', type: 'boolean', defaultValue: true },
      { key: 'countsInTurnover', label: 'Tính vào tỷ lệ nghỉ việc', type: 'boolean', defaultValue: true },
      { key: 'requiresExitInterview', label: 'Bắt buộc phỏng vấn nghỉ việc', type: 'boolean', defaultValue: false },
      { key: 'legalBasisNote', label: 'Căn cứ pháp lý / ghi chú', type: 'text', defaultValue: '' },
    ],
    columns: [
      { key: 'groupName', label: 'Nhóm', width: '200px', render: (i: HrmSetupItem) => (
          <span className="truncate text-xs text-slate-700 dark:text-slate-200" title={String(i.groupName ?? '')}>{String(i.groupName ?? '')}</span>
        ) },
      { key: 'nature', label: 'Tính chất', width: '170px', render: (i: HrmSetupItem) => (
          <span className="flex items-center gap-2 text-xs">
            <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${NATURE_DOT[String(i.nature)] ?? 'bg-slate-400'}`} />
            {optionLabel(NATURE_OPTIONS, i.nature)}
          </span>
        ) },
      { key: 'countsInTurnover', label: 'Tính turnover', width: '110px', render: (i) => yesNo(i.countsInTurnover) },
      { key: 'defaultRehireEligible', label: 'Tái tuyển', width: '90px', render: (i) => yesNo(i.defaultRehireEligible) },
      { key: 'isRegrettable', label: 'Đáng tiếc', width: '90px', render: (i) => yesNo(i.isRegrettable) },
      { key: 'requiresExitInterview', label: 'PV nghỉ việc', width: '110px', render: (i) => yesNo(i.requiresExitInterview) },
      { key: 'legalBasisNote', label: 'Căn cứ pháp lý', width: '220px', render: (i) =>
          i.legalBasisNote ? <span className="line-clamp-2 text-xs text-slate-600 dark:text-slate-300" title={String(i.legalBasisNote)}>{String(i.legalBasisNote)}</span>
            : <span className="text-xs text-slate-400">—</span> },
    ],
  },
  {
    key: 'generations',
    label: 'Thế hệ',
    shortLabel: 'Thế hệ',
    createLabel: 'Thêm thế hệ',
    codeExample: 'GEN_Z',
    description: 'Thế hệ xác định theo NĂM SINH (DEC-ORG-08). Khoảng năm sinh giữa các thế hệ đang dùng không được chồng lấn. Danh mục dùng chung tập đoàn.',
    scoped: false,
    fields: [
      { key: 'birthYearFrom', label: 'Năm sinh từ', type: 'number', required: true, defaultValue: null, min: 1900, max: 2200 },
      { key: 'birthYearTo', label: 'Năm sinh đến', type: 'number', defaultValue: null, min: 1900, max: 2200,
        helper: 'Để trống nếu chưa có mốc kết thúc.' },
    ],
    columns: [
      { key: 'birthYearFrom', label: 'Năm sinh từ', width: '110px', render: (i) => (i.birthYearFrom != null ? String(i.birthYearFrom) : <span className="text-xs text-slate-400">—</span>) },
      { key: 'birthYearTo', label: 'Năm sinh đến', width: '110px', render: (i) => (i.birthYearTo != null ? String(i.birthYearTo) : <span className="text-xs text-slate-400">Chưa có mốc</span>) },
    ],
    validate: (v) => {
      const from = v.birthYearFrom as number | null;
      const to = v.birthYearTo as number | null;
      const errors: Record<string, string> = {};
      if (from != null && to != null && to < from) errors.birthYearTo = 'Năm sinh đến phải ≥ năm sinh từ.';
      return errors;
    },
  },
  {
    key: 'age-bands',
    label: 'Nhóm tuổi',
    shortLabel: 'Nhóm tuổi',
    createLabel: 'Thêm nhóm tuổi',
    codeExample: 'AGE_25_34',
    description: 'Nhóm tuổi tính theo tuổi tại ngày báo cáo (DEC-ORG-08). Các khoảng tuổi đang dùng không được chồng lấn. Danh mục dùng chung tập đoàn.',
    scoped: false,
    fields: [
      { key: 'ageFrom', label: 'Tuổi từ', type: 'number', required: true, defaultValue: null, min: 0, max: 150 },
      { key: 'ageTo', label: 'Tuổi đến', type: 'number', defaultValue: null, min: 0, max: 150,
        helper: 'Để trống cho nhóm không giới hạn trên (vd. từ 55 tuổi).' },
    ],
    columns: [
      { key: 'ageFrom', label: 'Tuổi từ', width: '90px', render: (i) => (i.ageFrom != null ? String(i.ageFrom) : <span className="text-xs text-slate-400">—</span>) },
      { key: 'ageTo', label: 'Tuổi đến', width: '90px', render: (i) => (i.ageTo != null ? String(i.ageTo) : <span className="text-xs text-slate-400">Trở lên</span>) },
    ],
    validate: (v) => {
      const from = v.ageFrom as number | null;
      const to = v.ageTo as number | null;
      const errors: Record<string, string> = {};
      if (from != null && to != null && to < from) errors.ageTo = 'Tuổi đến phải ≥ tuổi từ.';
      return errors;
    },
  },
];

export const ROLE_TYPE_OPTIONS = [
  { value: 'Salesman', label: 'Kinh doanh / Tư vấn (Sales)' },
  { value: 'ProcessingOfficer', label: 'Xử lý hồ sơ' },
  { value: 'Teacher', label: 'Giảng dạy' },
  { value: 'Accountant', label: 'Kế toán' },
  { value: 'Manager', label: 'Quản lý' },
  { value: 'Other', label: 'Khác' },
];

/** S3 — chức danh, nhóm chức danh, chức vụ chuẩn (HRM-SETUP-001 mục 3, 4.1). */
HRM_SETUP_CATALOGS.push(
  {
    key: 'job-families',
    label: 'Nhóm chức danh',
    shortLabel: 'Nhóm chức danh',
    createLabel: 'Thêm nhóm chức danh',
    codeExample: 'SALES',
    description: 'Nhóm nghề / chuyên môn để gom chức danh: Kinh doanh, Học thuật, Vận hành hồ sơ, Tài chính, Nhân sự, CNTT…',
    scoped: true,
    managePermission: 'hrm.setup.job',
    fields: [],
    columns: [
      { key: 'activeJobCount', label: 'Số chức danh', width: '120px', render: (i) => String(i.activeJobCount ?? 0) },
    ],
  },
  {
    key: 'jobs',
    label: 'Chức danh',
    shortLabel: 'Chức danh',
    createLabel: 'Thêm chức danh',
    codeExample: 'SALES_SPECIALIST',
    description:
      'Chức danh trả lời "làm nghề gì" (Chuyên viên tư vấn, Kế toán viên, Giảng viên…). Khác chức vụ — vai trò quản lý trong đơn vị (Trưởng phòng, Nhân viên…). Năng lực nghiệp vụ của chức danh được gán cho nhân sự khi phân công.',
    scoped: true,
    managePermission: 'hrm.setup.job',
    fields: [
      { key: 'jobFamilyId', label: 'Nhóm chức danh', type: 'lookup', lookupCatalog: 'job-families', defaultValue: '' },
      { key: 'defaultEmployeeRoleType', label: 'Năng lực nghiệp vụ mặc định', type: 'select', defaultValue: '', options: ROLE_TYPE_OPTIONS,
        helper: 'Vd. chức danh "Chuyên viên tư vấn tuyển sinh" ⇒ Kinh doanh: nhân sự được nhận lead.' },
    ],
    columns: [
      { key: 'jobFamilyName', label: 'Nhóm', width: '200px', render: (i) =>
          i.jobFamilyName ? <span className="truncate text-xs text-slate-700 dark:text-slate-200">{String(i.jobFamilyName)}</span>
            : <span className="text-xs text-slate-400">—</span> },
      { key: 'defaultEmployeeRoleType', label: 'Năng lực', width: '150px', render: (i) =>
          i.defaultEmployeeRoleType ? optionLabel(ROLE_TYPE_OPTIONS, i.defaultEmployeeRoleType) : <span className="text-xs text-slate-400">—</span> },
      { key: 'activeHolderCount', label: 'Đang giữ', width: '90px', render: (i) => String(i.activeHolderCount ?? 0) },
    ],
  },
  {
    key: 'position-types',
    label: 'Chức vụ chuẩn',
    shortLabel: 'Chức vụ chuẩn',
    createLabel: 'Thêm chức vụ chuẩn',
    codeExample: 'DEPT_HEAD',
    description:
      'Bộ chức vụ chuẩn dùng chung tập đoàn (Giám đốc, Trưởng phòng, Phó phòng, Trưởng nhóm, Nhân viên…) để so sánh thẩm quyền giữa các phòng và đặt quy tắc phê duyệt chung. Chức vụ của từng đơn vị khai báo ở màn "Chức vụ theo bộ phận".',
    scoped: false,
    managePermission: 'hrm.setup.position',
    fields: [
      { key: 'authorityLevel', label: 'Cấp thẩm quyền', type: 'number', required: true, defaultValue: 9, min: 1, max: 99,
        helper: '1 là cao nhất. Dùng cho quy tắc duyệt kiểu "cần cấp ≤ 3 duyệt".' },
      { key: 'isManagerial', label: 'Là chức vụ quản lý', type: 'boolean', defaultValue: false },
      { key: 'isHeadOfUnit', label: 'Là trưởng đơn vị', type: 'boolean', defaultValue: false,
        helper: 'Người giữ chức vụ này được hiển thị là trưởng đơn vị trên sơ đồ.' },
    ],
    columns: [
      { key: 'authorityLevel', label: 'Cấp', width: '70px', render: (i) => String(i.authorityLevel ?? '') },
      { key: 'isManagerial', label: 'Quản lý', width: '90px', render: (i) => yesNo(i.isManagerial) },
      { key: 'isHeadOfUnit', label: 'Trưởng ĐV', width: '100px', render: (i) => yesNo(i.isHeadOfUnit) },
      { key: 'orgUnitPositionCount', label: 'Số đơn vị dùng', width: '120px', render: (i) => String(i.orgUnitPositionCount ?? 0) },
    ],
    validate: (v): Record<string, string> => (v.isHeadOfUnit && !v.isManagerial ? { isManagerial: 'Trưởng đơn vị phải là chức vụ quản lý.' } : {}),
  },
  {
    key: 'pay-components',
    label: 'Khoản lương / phụ cấp',
    shortLabel: 'Lương / phụ cấp',
    createLabel: 'Thêm khoản phụ cấp',
    codeExample: 'PC_XANG_XE',
    description:
      'Các khoản dùng khi nhập lương: số tiền cố định hoặc % lương cơ bản. Khoản có "Tính BHXH" được cộng vào lương đóng BHXH tự tính (HR vẫn sửa được kèm lý do). Cờ BHXH / thuế chờ Pháp chế xác nhận. HRM chỉ lưu mức thỏa thuận, không tính lương tháng.',
    scoped: true,
    managePermission: 'hrm.setup.pay',
    fields: [
      { key: 'category', label: 'Nhóm', type: 'select', required: true, defaultValue: 'Allowance', options: PAY_CATEGORY_OPTIONS },
      { key: 'calculationMethod', label: 'Cách tính', type: 'select', required: true, defaultValue: 'Fixed', options: PAY_METHOD_OPTIONS,
        visibleWhen: (v) => v.category !== 'BaseSalary' },
      { key: 'defaultAmount', label: 'Số tiền gợi ý (đ)', type: 'number', defaultValue: null, min: 0,
        helper: 'Điền sẵn khi chọn khoản này lúc nhập lương. Bỏ trống nếu mỗi người một mức.',
        visibleWhen: (v) => v.category !== 'BaseSalary' && v.calculationMethod !== 'PercentOfBase' },
      { key: 'defaultPercent', label: 'Tỷ lệ % gợi ý', type: 'number', defaultValue: null, min: 0, max: 1000,
        helper: 'VD: 5 = 5% lương cơ bản. Hệ thống tự quy đổi ra số tiền.',
        visibleWhen: (v) => v.calculationMethod === 'PercentOfBase' && v.category !== 'BaseSalary' },
      { key: 'isInsurable', label: 'Tính vào lương đóng BHXH', type: 'boolean', defaultValue: false, pendingLegalConfirmation: true },
      { key: 'isTaxable', label: 'Chịu thuế TNCN', type: 'boolean', defaultValue: true, pendingLegalConfirmation: true },
      { key: 'taxExemptAmount', label: 'Mức miễn thuế mỗi kỳ (đ)', type: 'number', defaultValue: null, min: 0, pendingLegalConfirmation: true,
        visibleWhen: (v) => Boolean(v.isTaxable) },
      { key: 'frequency', label: 'Tần suất', type: 'select', required: true, defaultValue: 'Monthly', options: PAY_FREQUENCY_OPTIONS,
        helper: 'Chỉ khoản hằng tháng được cộng vào lương đóng BHXH.' },
      { key: 'minPositionTypeId', label: 'Áp dụng từ chức vụ', type: 'lookup', lookupCatalog: 'position-types', defaultValue: '', emptyLabel: 'Mọi chức vụ',
        helper: 'VD: Phụ cấp trách nhiệm chỉ cho Trưởng nhóm trở lên. Nhập cho người cấp thấp hơn chỉ bị cảnh báo, không bị chặn.',
        visibleWhen: (v) => v.category !== 'BaseSalary' },
    ],
    columns: [
      { key: 'category', label: 'Nhóm', width: '120px', render: (i) =>
          i.category === 'BaseSalary' ? <Badge variant="info" size="sm" className="whitespace-nowrap">Lương cơ bản</Badge> : optionLabel(PAY_CATEGORY_OPTIONS, i.category) },
      { key: 'calculationMethod', label: 'Cách tính', width: '140px', render: (i) =>
          i.category === 'BaseSalary' ? 'Số tiền cố định' : optionLabel(PAY_METHOD_OPTIONS, i.calculationMethod) },
      { key: 'defaultAmount', label: 'Số tiền gợi ý', width: '130px', render: (i) =>
          i.defaultAmount != null ? `${new Intl.NumberFormat('vi-VN').format(Number(i.defaultAmount))} đ` : <span className="text-xs text-slate-400">—</span> },
      { key: 'defaultPercent', label: '% gợi ý', width: '80px', render: (i) =>
          i.defaultPercent != null ? `${i.defaultPercent}%` : <span className="text-xs text-slate-400">—</span> },
      { key: 'isInsurable', label: 'BHXH', width: '70px', render: (i) => yesNo(i.isInsurable) },
      { key: 'isTaxable', label: 'Thuế', width: '70px', render: (i) => yesNo(i.isTaxable) },
      { key: 'taxExemptAmount', label: 'Miễn thuế / kỳ', width: '130px', render: (i) =>
          i.isTaxable && i.taxExemptAmount != null ? `${new Intl.NumberFormat('vi-VN').format(Number(i.taxExemptAmount))} đ` : <span className="text-xs text-slate-400">—</span> },
      { key: 'frequency', label: 'Tần suất', width: '110px', render: (i) => optionLabel(PAY_FREQUENCY_OPTIONS, i.frequency) },
      { key: 'minPositionTypeName', label: 'Áp dụng từ', width: '130px', render: (i) =>
          i.minPositionTypeName ? String(i.minPositionTypeName) : <span className="text-xs text-slate-400">Mọi chức vụ</span> },
      { key: 'usageCount', label: 'Đang dùng', width: '90px', render: (i) => String(i.usageCount ?? 0) },
    ],
    validate: (v): Record<string, string> =>
      v.category === 'BaseSalary' && v.calculationMethod === 'PercentOfBase' ? { calculationMethod: 'Lương cơ bản phải là số tiền cố định.' } : {},
  },
);

export const getCatalogDef = (key: HrmSetupCatalogKey) =>
  HRM_SETUP_CATALOGS.find((c) => c.key === key) ?? HRM_SETUP_CATALOGS[0];
