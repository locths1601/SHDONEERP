/**
 * Barrel export cho @/components/common
 *
 * Quy tắc dùng (xem .cursor/rules/20-frontend-component-rules.mdc):
 *   import { Card, Button, EmptyState, Skeleton, Can, ConfirmDialog, PageContainer, StatCard } from '@/components/common';
 *
 * KHÔNG import trực tiếp từ file con nếu component nằm trong barrel này.
 * Nếu thêm component mới vào common/, PHẢI export từ đây.
 */

// ===== Layout =====
export { PageContainer } from '@/components/common/PageContainer';

// ===== Core UI =====
export { Button } from '@/components/common/Button';
export { Card } from '@/components/common/Card';
export { CollapsibleCard } from '@/components/common/CollapsibleCard';
export { Input } from '@/components/common/Input';
export { MoneyInput } from '@/components/common/MoneyInput';
export { Modal } from '@/components/common/Modal';
export { SideDrawer, DrawerScaleToggle } from '@/components/common/SideDrawer';
export { Tabs } from '@/components/common/Tabs';
export { Breadcrumb } from '@/components/common/Breadcrumb';
export { IconButton } from '@/components/common/IconButton';
export { ListToolbar } from '@/components/common/ListToolbar';
export { InfoRow } from '@/components/common/InfoRow';
export { SortableList } from '@/components/common/SortableList';

// ===== Form input =====
export { DatePicker } from '@/components/common/DatePicker';
export { TimePicker } from '@/components/common/TimePicker';
export type { TimePickerProps } from '@/components/common/TimePicker';
export { CustomSelect } from '@/components/common/CustomSelect';
export type { SelectOption, CustomSelectProps } from '@/components/common/CustomSelect';
export { MultiProjectPicker } from '@/components/common/MultiProjectPicker';
export type { MultiProjectPickerProps, ProjectOption } from '@/components/common/MultiProjectPicker';
export { Switch } from '@/components/ui/switch';

// ===== State / feedback =====
export { Skeleton } from '@/components/common/Skeleton';
export { EmptyState } from '@/components/common/EmptyState';
export { ErrorBoundary } from '@/components/common/ErrorBoundary';
export { ConfirmDialog } from '@/components/common/ConfirmDialog';

// ===== Badges =====
export { Badge } from '@/components/common/Badge';
export { StatusBadge } from '@/components/common/StatusBadge';
export { RoleBadge } from '@/components/common/RoleBadge';
export { GroupBadge } from '@/components/common/GroupBadge';
export { FitGapBadge } from '@/components/common/FitGapBadge';

// ===== Stats / metrics =====
export { StatCard } from '@/components/common/StatCard';

// ===== Data display =====
export { DataTable } from '@/components/common/DataTable';

// ===== User / identity =====
export { UserAvatar } from '@/components/common/UserAvatar';
export { Can } from '@/components/common/Can';
export { RequireAuth } from '@/components/common/RequireAuth';
export { ViewProjectButton } from '@/components/common/ViewProjectButton';

// ===== Theme & Brand =====
export { ThemeToggle } from '@/components/common/ThemeToggle';
export { ThemeCustomizerModal } from '@/components/common/ThemeCustomizerModal';
export { ShdLogo } from '@/components/common/ShdLogo';
export type { ShdLogoProps } from '@/components/common/ShdLogo';

// ===== Rich content =====
export { MarkdownEditor } from '@/components/common/MarkdownEditor';
export { JiraRichEditor } from '@/components/common/JiraRichEditor';
export { JiraRichViewer } from '@/components/common/JiraRichViewer';
export { KnowledgeCodeBlock } from '@/components/knowledge/KnowledgeCodeBlock';


// ===== Onboarding tour =====
export {
  OnboardingTourModal,
  OnboardingFab,
  TourStepDots,
  validateTour,
} from '@/components/common/OnboardingTour';
export type {
  OnboardingTourModalProps,
  OnboardingFabProps,
  OnboardingStep,
  TourDefinition,
} from '@/components/common/OnboardingTour';

// ===== Shared Product Tour infrastructure =====
export {
  ProductTourHost,
  ProductTourProvider,
  ProductTourRenderer,
  ProductTourNavigation,
  ProductTourStep,
  productTourRegistry,
  useProductTour,
  useProductTourStore,
  validateProductTour,
} from '@/components/common/onboarding';
export type {
  MissingTargetBehavior,
  ProductTourDefinition,
  ProductTourImageMedia,
  ProductTourMedia,
  ProductTourPlacement,
  ProductTourRegistry,
  ProductTourStartResult,
  ProductTourStep as ProductTourStepDefinition,
  ProductTourVideoMedia,
  ProductTourPresentation,
} from '@/components/common/onboarding';


export { AttachmentManager } from '@/components/common/AttachmentManager';
export type { AttachmentManagerProps } from '@/components/common/AttachmentManager';

// ===== DataGrid =====
export { DataGrid } from '@/components/common/DataGrid';
export {
  BaseDataGrid,
  DataGridToolbar,
  DataGridActionsCell,
  ExcelCellEditor,
  ConditionalFormattingModal,
  GridFindReplaceModal,
  GridFormulaBar,
  ExcelContextMenu,
  JiraFilterPopover,
  QuickFilterPopover,
  useExcelGrid,
} from '@/components/common/datagrid/index';

export type {
  DataGridColumn,
  DataGridGroupOption,
  DataGridSortState,
  DataGridFilterCondition,
  ConditionalColorRule,
  CellChange,
} from '@/components/common/datagrid/index';

// ===== Bổ sung cho SHDONEERP (tên mà code nghiệp vụ đang import từ barrel) =====
export type { PageContainerProps } from '@/components/common/PageContainer';
export type { ButtonProps } from '@/components/common/Button';
export type { ModalProps } from '@/components/common/Modal';
export type { SideDrawerProps } from '@/components/common/SideDrawer';
export type { TabItem, TabsProps } from '@/components/common/Tabs';
export type { ListToolbarProps, FilterChipItem } from '@/components/common/ListToolbar';
export type { MoneyInputProps } from '@/components/common/MoneyInput';
export { ChoiceButtons } from '@/components/common/ChoiceButtons';
export type { ChoiceButtonsProps, ChoiceOption } from '@/components/common/ChoiceButtons';
export { Select, Textarea, SearchInput } from '@/components/common/Input';
export type { SelectProps, TextareaProps, SearchInputProps, InputProps } from '@/components/common/Input';
export { ReferenceSelect } from '@/components/common/ReferenceSelect';
export type { ReferenceSelectProps } from '@/components/common/ReferenceSelect';
export { OrgUnitTreeSelect } from '@/components/common/OrgUnitTreeSelect';
export type { OrgUnitTreeSelectProps } from '@/components/common/OrgUnitTreeSelect';
export { InlineFilterChips, FilterChip } from '@/components/common/InlineFilterChips';
export type { InlineFilterChipsProps } from '@/components/common/InlineFilterChips';
export { ServerPagination } from '@/components/common/ServerPagination';
export type { ServerPaginationProps } from '@/components/common/ServerPagination';
export { BlockSkeleton, QueryErrorState, TableSkeleton, isConflictError, isForbiddenError } from '@/components/common/QueryState';
export { STATUS_TONE_STYLES, resolveStatusTone } from '@/components/common/StatusBadge';
export type { StatusTone, StatusBadgeProps } from '@/components/common/StatusBadge';
/** Lưới phân trang server cũ (`components/common/DataGrid.tsx`) — khác `DataGrid` của datagrid (BaseDataGrid). */
export type { Column } from '@/components/common/DataGrid';
