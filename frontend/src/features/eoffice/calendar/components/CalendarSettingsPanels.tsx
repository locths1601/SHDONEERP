import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Edit2, Plus } from 'lucide-react';
import { Button, ChoiceButtons, CustomSelect, Input, Modal, StatusBadge, Switch } from '@/components/common';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { MutationErrorBanner } from '@/components/common/QueryState';
import { FIELD_LABEL, FORM_GRID } from '@/lib/controlSize';
import {
  EQUIPMENT,
  GUEST_MODE_LABEL,
  labelOf,
  LOCATION_MODE_LABEL,
  ROOM_KIND_LABEL,
  toTone,
  TYPE_COLORS,
} from '../calendarUi';
import { useCalendarEventTypes, useManagedRooms, useRoomLegalEntities, useSaveCalendarEventType, useSaveMeetingRoom } from '../hooks/useCalendar';
import type { CalendarEventType, CalendarGuestMode, CalendarLocationMode, CalendarShowAs, MeetingRoom, MeetingRoomKind } from '../types';

// =====================================================================
// Loại sự kiện (LCT-01b) — danh mục dùng chung toàn SHD
// =====================================================================

const typeSchema = z.object({
  code: z.string().trim().min(1, 'Nhập mã.').max(50, 'Tối đa 50 ký tự.').regex(/^[A-Za-z0-9_-]+$/, 'Chỉ gồm chữ không dấu, số, "-" hoặc "_".'),
  name: z.string().trim().min(1, 'Nhập tên loại.').max(100, 'Tối đa 100 ký tự.'),
  color: z.string().min(1),
  sortOrder: z.coerce.number().int('Nhập số nguyên.').min(0, 'Không âm.').max(9999, 'Tối đa 9999.'),
  locationMode: z.enum(['Room', 'RoomOrOnline', 'External', 'None']),
  guestMode: z.enum(['None', 'Optional', 'Required']),
  showAs: z.enum(['Busy', 'Away']),
  requirePreparation: z.boolean(),
  allowVehicleBooking: z.boolean(),
  allowMultiDay: z.boolean(),
  defaultPrivate: z.boolean(),
  enableAttendance: z.boolean(),
  showInWeeklySchedule: z.boolean(),
  isActive: z.boolean(),
});
type TypeForm = z.infer<typeof typeSchema>;

const FLAGS: [keyof TypeForm, string, string][] = [
  ['requirePreparation', 'Yêu cầu chuẩn bị', 'Hiện mục chuẩn bị (nước, đón khách, gửi xe, tài liệu) và báo Hành chính / Lễ tân.'],
  ['allowMultiDay', 'Cho nhiều ngày / cả ngày', 'Cho chọn sự kiện kéo dài nhiều ngày hoặc cả ngày (vd. đi công tác).'],
  ['defaultPrivate', 'Riêng tư mặc định', 'Sự kiện mới của loại này bật sẵn "Riêng tư": người không tham gia chỉ thấy Bận.'],
  ['allowVehicleBooking', 'Cho đặt xe', 'Hiện nút đặt xe công (làm ở EO-11c, sau phần xe công).'],
  ['enableAttendance', 'Điểm danh', 'Bật điểm danh người dự (làm ở ticket sau).'],
  ['showInWeeklySchedule', 'Đưa vào lịch tuần', 'Sự kiện của lãnh đạo thuộc loại này hiện trên Lịch công tác tuần (EO-11b).'],
  ['isActive', 'Đang dùng', 'Ngừng dùng: không chọn được khi thêm lịch; lịch cũ vẫn giữ loại.'],
];

function EventTypeModal({ type, isOpen, onClose, nextSortOrder }: { type: CalendarEventType | null; isOpen: boolean; onClose: () => void; nextSortOrder: number }) {
  const save = useSaveCalendarEventType();
  const { control, register, handleSubmit, reset, formState } = useForm<TypeForm>({ resolver: zodResolver(typeSchema) });
  useEffect(() => {
    if (!isOpen) return;
    save.reset();
    reset(
      type
        ? { ...type }
        : {
            code: '', name: '', color: 'info', sortOrder: nextSortOrder, locationMode: 'RoomOrOnline', guestMode: 'Optional', showAs: 'Busy',
            requirePreparation: false, allowVehicleBooking: false, allowMultiDay: false, defaultPrivate: false, enableAttendance: false,
            showInWeeklySchedule: true, isActive: true,
          },
    );
  }, [isOpen, type?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const onSubmit = handleSubmit(async (v) => {
    try {
      await save.mutateAsync({
        id: type?.id ?? null,
        payload: { ...v, code: v.code.trim().toUpperCase(), name: v.name.trim(), rowVersionBase64: type?.rowVersionBase64 ?? null },
      });
      onClose();
    } catch {
      // MutationErrorBanner hiện lỗi (409 có nút tải lại).
    }
  });

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      isDirty={formState.isDirty}
      title={type ? `Sửa loại sự kiện: ${type.name}` : 'Thêm loại sự kiện'}
      description="Đổi cấu hình chỉ áp dụng cho lịch thêm hoặc sửa sau đó; lịch đã có giữ nguyên."
      size="lg"
      footer={
        <div className="flex w-full items-center justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={save.isPending}>Hủy</Button>
          <Button onClick={() => void onSubmit()} isLoading={save.isPending}>Lưu</Button>
        </div>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); void onSubmit(); }} className="space-y-3" noValidate>
        <MutationErrorBanner error={save.error} onReloadLatest={() => { save.reset(); onClose(); }} />
        <div className={`${FORM_GRID} sm:grid-cols-2`}>
          <Input id="ct-code" label="Mã" required maxLength={50} autoComplete="off" disabled={!!type} error={formState.errors.code?.message} {...register('code')} />
          <Input id="ct-name" label="Tên loại" required maxLength={100} autoComplete="off" error={formState.errors.name?.message} {...register('name')} />
          <Controller name="color" control={control} render={({ field }) => (
            <CustomSelect id="ct-color" label="Màu" value={field.value} onChange={field.onChange} options={TYPE_COLORS.map((c) => ({ value: c.value, label: c.label }))} />
          )} />
          <Input id="ct-sort" label="Thứ tự" type="number" min={0} max={9999} error={formState.errors.sortOrder?.message} {...register('sortOrder')} />
        </div>
        <Controller name="locationMode" control={control} render={({ field }) => (
          <ChoiceButtons label="Địa điểm" value={field.value} onChange={field.onChange}
            options={(Object.keys(LOCATION_MODE_LABEL) as CalendarLocationMode[]).map((k) => ({ value: k, label: LOCATION_MODE_LABEL[k] }))} />
        )} />
        <div className={`${FORM_GRID} sm:grid-cols-2`}>
          <Controller name="guestMode" control={control} render={({ field }) => (
            <ChoiceButtons label="Khách bên ngoài" value={field.value} onChange={field.onChange}
              options={(Object.keys(GUEST_MODE_LABEL) as CalendarGuestMode[]).map((k) => ({ value: k, label: GUEST_MODE_LABEL[k] }))} />
          )} />
          <Controller name="showAs" control={control} render={({ field }) => (
            <ChoiceButtons<CalendarShowAs> label="Người khác thấy" value={field.value} onChange={field.onChange}
              options={[{ value: 'Busy', label: 'Bận' }, { value: 'Away', label: 'Vắng mặt' }]} />
          )} />
        </div>
        <div className={`${FORM_GRID} sm:grid-cols-2`}>
          {FLAGS.map(([name, label, hint]) => (
            <Controller key={name} name={name} control={control} render={({ field }) => (
              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-md border border-slate-200 px-3 py-2 dark:border-slate-800" title={hint}>
                <span className="text-[13px] text-slate-700 dark:text-slate-200">{label}</span>
                <Switch checked={!!field.value} onCheckedChange={field.onChange} aria-label={label} />
              </label>
            )} />
          ))}
        </div>
      </form>
    </Modal>
  );
}

/** Danh mục loại sự kiện của Lịch công tác (LCT-01b). */
export function CalendarEventTypesPanel() {
  const { data = [], isLoading, isError, error, refetch } = useCalendarEventTypes(true);
  const [editing, setEditing] = useState<{ open: boolean; type: CalendarEventType | null }>({ open: false, type: null });

  const columns: Column<CalendarEventType>[] = [
    {
      key: 'name',
      header: 'Loại sự kiện',
      minWidth: '200px',
      accessorFn: (r) => r.name,
      render: (r) => (
        <div className="min-w-0">
          <StatusBadge status={r.name} label={r.name} tone={toTone(r.color)} size="sm" />
          <div className="mt-0.5 font-mono text-2xs text-slate-500">{r.code}</div>
        </div>
      ),
    },
    { key: 'locationMode', header: 'Địa điểm', minWidth: '180px', accessorFn: (r) => LOCATION_MODE_LABEL[r.locationMode], render: (r) => <span className="text-xs">{LOCATION_MODE_LABEL[r.locationMode]}</span> },
    { key: 'guestMode', header: 'Khách', width: '100px', accessorFn: (r) => GUEST_MODE_LABEL[r.guestMode], render: (r) => <span className="text-xs">{GUEST_MODE_LABEL[r.guestMode]}</span> },
    {
      key: 'flags',
      header: 'Tùy chọn',
      minWidth: '200px',
      accessorFn: (r) => FLAGS.filter(([k]) => k !== 'isActive' && r[k as keyof CalendarEventType]).map(([, l]) => l).join(', '),
      render: (r) => {
        const on = FLAGS.filter(([k]) => k !== 'isActive' && r[k as keyof CalendarEventType]).map(([, l]) => l);
        return <span className={`text-xs ${on.length ? '' : 'text-slate-400'}`}>{on.length ? on.join(', ') : '—'}</span>;
      },
    },
    { key: 'eventCount', header: 'Số lịch', width: '90px', align: 'right', accessorFn: (r) => r.eventCount, render: (r) => <span className={`tabular-nums text-xs ${r.eventCount === 0 ? 'text-slate-400' : ''}`}>{r.eventCount}</span> },
    {
      key: 'isActive',
      header: 'Trạng thái',
      width: '120px',
      accessorFn: (r) => (r.isActive ? 'Đang dùng' : 'Ngừng dùng'),
      render: (r) => <StatusBadge status={r.isActive ? 'Active' : 'Inactive'} label={r.isActive ? 'Đang dùng' : 'Ngừng dùng'} size="sm" />,
    },
    {
      key: 'actions',
      header: '',
      width: '56px',
      align: 'right',
      stickyRight: true,
      render: (r) => (
        <Button variant="ghost" size="xs" className="w-7 px-0" title={`Sửa ${r.name}`} aria-label={`Sửa ${r.name}`} onClick={() => setEditing({ open: true, type: r })}>
          <Edit2 className="h-3.5 w-3.5" />
        </Button>
      ),
    },
  ];

  return (
    <>
      <DataGrid
        columns={columns}
        data={data}
        rowKey={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        error={error}
        onRetry={() => refetch()}
        errorTitle="Không tải được loại sự kiện"
        emptyTitle="Chưa có loại sự kiện"
        density="compact"
        stickyHeader
        gridStorageKey="eoffice-calendar-event-types"
        onRowClick={(r) => setEditing({ open: true, type: r })}
        toolbarExtraRight={
          <Button size="sm" className="shrink-0" onClick={() => setEditing({ open: true, type: null })}>
            <Plus className="h-3.5 w-3.5 sm:mr-1" />
            <span className="hidden sm:inline">Thêm loại</span>
          </Button>
        }
      />
      <EventTypeModal
        isOpen={editing.open}
        type={editing.type}
        nextSortOrder={(data.reduce((m, c) => Math.max(m, c.sortOrder), 0) || 0) + 10}
        onClose={() => setEditing({ open: false, type: null })}
      />
    </>
  );
}

// =====================================================================
// Phòng họp / khu tiếp khách (LCT-01) — theo pháp nhân
// =====================================================================

const roomSchema = z.object({
  legalEntityId: z.string().min(1, 'Chọn pháp nhân.'),
  name: z.string().trim().min(1, 'Nhập tên phòng.').max(100, 'Tối đa 100 ký tự.'),
  kind: z.enum(['MeetingRoom', 'ReceptionArea']),
  capacity: z.coerce.number().int('Nhập số nguyên.').min(1, 'Ít nhất 1 chỗ.').max(2000, 'Tối đa 2000.'),
  equipment: z.array(z.string()),
  location: z.string().trim().max(200, 'Tối đa 200 ký tự.'),
  sortOrder: z.coerce.number().int('Nhập số nguyên.').min(0, 'Không âm.').max(9999, 'Tối đa 9999.'),
  isActive: z.boolean(),
});
type RoomForm = z.infer<typeof roomSchema>;

function RoomModal({ room, isOpen, onClose, legalEntities }: {
  room: MeetingRoom | null;
  isOpen: boolean;
  onClose: () => void;
  legalEntities: { id: string; name: string }[];
}) {
  const save = useSaveMeetingRoom();
  const { control, register, handleSubmit, reset, formState } = useForm<RoomForm>({ resolver: zodResolver(roomSchema) });
  useEffect(() => {
    if (!isOpen) return;
    save.reset();
    reset(
      room
        ? { legalEntityId: room.legalEntityId, name: room.name, kind: room.kind, capacity: room.capacity, equipment: room.equipmentCodes, location: room.location ?? '', sortOrder: room.sortOrder, isActive: room.isActive }
        : { legalEntityId: legalEntities.length === 1 ? legalEntities[0].id : '', name: '', kind: 'MeetingRoom', capacity: 8, equipment: [], location: '', sortOrder: 10, isActive: true },
    );
  }, [isOpen, room?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const onSubmit = handleSubmit(async (v) => {
    try {
      await save.mutateAsync({
        id: room?.id ?? null,
        payload: { ...v, name: v.name.trim(), location: v.location.trim() || null, rowVersionBase64: room?.rowVersionBase64 ?? null },
      });
      onClose();
    } catch {
      // MutationErrorBanner hiện lỗi.
    }
  });

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      isDirty={formState.isDirty}
      title={room ? `Sửa phòng: ${room.name}` : 'Thêm phòng'}
      size="md"
      footer={
        <div className="flex w-full items-center justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={save.isPending}>Hủy</Button>
          <Button onClick={() => void onSubmit()} isLoading={save.isPending}>Lưu</Button>
        </div>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); void onSubmit(); }} className="space-y-3" noValidate>
        <MutationErrorBanner error={save.error} onReloadLatest={() => { save.reset(); onClose(); }} />
        <Controller name="legalEntityId" control={control} render={({ field }) => (
          <CustomSelect id="room-le" label="Pháp nhân" required searchable value={field.value} onChange={field.onChange} disabled={!!room}
            options={legalEntities.map((l) => ({ value: l.id, label: l.name }))} error={formState.errors.legalEntityId?.message} />
        )} />
        <div className={`${FORM_GRID} sm:grid-cols-2`}>
          <Input id="room-name" label="Tên phòng" required maxLength={100} autoComplete="off" error={formState.errors.name?.message} {...register('name')} />
          <Controller name="kind" control={control} render={({ field }) => (
            <ChoiceButtons<MeetingRoomKind> label="Loại" value={field.value} onChange={field.onChange}
              options={(Object.keys(ROOM_KIND_LABEL) as MeetingRoomKind[]).map((k) => ({ value: k, label: ROOM_KIND_LABEL[k] }))} />
          )} />
          <Input id="room-capacity" label="Sức chứa" required type="number" min={1} max={2000} error={formState.errors.capacity?.message} {...register('capacity')} />
          <Input id="room-sort" label="Thứ tự" type="number" min={0} max={9999} error={formState.errors.sortOrder?.message} {...register('sortOrder')} />
        </div>
        <Input id="room-location" label="Vị trí" maxLength={200} autoComplete="off" placeholder="VD: Tầng 3, toà A" error={formState.errors.location?.message} {...register('location')} />
        <Controller name="equipment" control={control} render={({ field }) => (
          <div>
            <span className={FIELD_LABEL}>Thiết bị</span>
            <div className="flex flex-wrap gap-x-4 gap-y-1.5">
              {EQUIPMENT.map((q) => (
                <label key={q.value} className="inline-flex cursor-pointer items-center gap-1.5 text-[13px] text-slate-700 dark:text-slate-200">
                  <input type="checkbox" className="h-3.5 w-3.5 rounded border-slate-300 text-sky-600" checked={field.value.includes(q.value)}
                    onChange={(e) => field.onChange(e.target.checked ? [...field.value, q.value] : field.value.filter((x) => x !== q.value))} />
                  {q.label}
                </label>
              ))}
            </div>
          </div>
        )} />
        <Controller name="isActive" control={control} render={({ field }) => (
          <label className="flex cursor-pointer items-center justify-between gap-3" title="Ngừng hoạt động: không đặt được; lịch đã đặt vẫn giữ.">
            <span className="text-[13px] text-slate-700 dark:text-slate-200">Đang hoạt động</span>
            <Switch checked={field.value} onCheckedChange={field.onChange} aria-label="Đang hoạt động" />
          </label>
        )} />
      </form>
    </Modal>
  );
}

/** Phòng họp và khu tiếp khách của các pháp nhân người dùng được thiết lập (LCT-01). */
export function CalendarRoomsPanel() {
  const { data = [], isLoading, isError, error, refetch } = useManagedRooms();
  const roomLegalEntities = useRoomLegalEntities();
  const [editing, setEditing] = useState<{ open: boolean; room: MeetingRoom | null }>({ open: false, room: null });
  const legalEntities = (roomLegalEntities.data ?? []).map((l) => ({ id: l.id, name: l.name }));

  const columns: Column<MeetingRoom>[] = [
    {
      key: 'name',
      header: 'Phòng',
      minWidth: '200px',
      accessorFn: (r) => r.name,
      render: (r) => (
        <div className="min-w-0">
          <div className="truncate font-medium text-slate-800 dark:text-slate-100">{r.name}</div>
          {r.location && <div className="truncate text-2xs text-slate-500">{r.location}</div>}
        </div>
      ),
    },
    { key: 'legalEntityName', header: 'Pháp nhân', minWidth: '180px', accessorFn: (r) => r.legalEntityName, render: (r) => <span className="truncate text-xs">{r.legalEntityName}</span> },
    { key: 'kind', header: 'Loại', width: '130px', accessorFn: (r) => ROOM_KIND_LABEL[r.kind], render: (r) => <span className="text-xs">{ROOM_KIND_LABEL[r.kind]}</span> },
    { key: 'capacity', header: 'Sức chứa', width: '90px', align: 'right', accessorFn: (r) => r.capacity, render: (r) => <span className="tabular-nums text-xs">{r.capacity}</span> },
    {
      key: 'equipment',
      header: 'Thiết bị',
      minWidth: '160px',
      accessorFn: (r) => r.equipmentCodes.map((c) => labelOf(EQUIPMENT, c)).join(', '),
      render: (r) => <span className={`text-xs ${r.equipmentCodes.length ? '' : 'text-slate-400'}`}>{r.equipmentCodes.length ? r.equipmentCodes.map((c) => labelOf(EQUIPMENT, c)).join(', ') : '—'}</span>,
    },
    { key: 'upcomingCount', header: 'Lịch sắp tới', width: '100px', align: 'right', accessorFn: (r) => r.upcomingCount, render: (r) => <span className={`tabular-nums text-xs ${r.upcomingCount === 0 ? 'text-slate-400' : ''}`}>{r.upcomingCount}</span> },
    {
      key: 'isActive',
      header: 'Trạng thái',
      width: '130px',
      accessorFn: (r) => (r.isActive ? 'Hoạt động' : 'Ngừng hoạt động'),
      render: (r) => <StatusBadge status={r.isActive ? 'Active' : 'Inactive'} label={r.isActive ? 'Hoạt động' : 'Ngừng hoạt động'} size="sm" />,
    },
    {
      key: 'actions',
      header: '',
      width: '56px',
      align: 'right',
      stickyRight: true,
      render: (r) => (
        <Button variant="ghost" size="xs" className="w-7 px-0" title={`Sửa ${r.name}`} aria-label={`Sửa ${r.name}`} onClick={() => setEditing({ open: true, room: r })}>
          <Edit2 className="h-3.5 w-3.5" />
        </Button>
      ),
    },
  ];

  return (
    <>
      <DataGrid
        columns={columns}
        data={data}
        rowKey={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        error={error}
        onRetry={() => refetch()}
        errorTitle="Không tải được danh sách phòng"
        emptyTitle="Chưa có phòng"
        density="compact"
        stickyHeader
        gridStorageKey="eoffice-calendar-rooms"
        onRowClick={(r) => setEditing({ open: true, room: r })}
        toolbarExtraRight={
          <Button size="sm" className="shrink-0" onClick={() => setEditing({ open: true, room: null })}>
            <Plus className="h-3.5 w-3.5 sm:mr-1" />
            <span className="hidden sm:inline">Thêm phòng</span>
          </Button>
        }
      />
      <RoomModal isOpen={editing.open} room={editing.room} legalEntities={legalEntities} onClose={() => setEditing({ open: false, room: null })} />
    </>
  );
}
