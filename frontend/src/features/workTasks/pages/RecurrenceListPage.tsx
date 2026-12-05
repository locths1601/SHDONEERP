import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Pause, Pencil, Play, Plus, Repeat, Search, Sparkles, Trash2 } from 'lucide-react';
import { PageContainer } from '@/components/common/PageContainer';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { Button } from '@/components/common/Button';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { SegmentedControl } from '../components/TaskUi';
import { Can } from '@/components/common/Can';
import { formatDateOnly } from '@/lib/utils';
import { useRecurrenceCommand, useRecurrences } from '../hooks';
import { describeSchedule, TASK_PERMISSIONS, type RecurrenceListItem } from '../types';
import { TaskPriorityBadge } from '../components/TaskBadges';
import { RecurrenceFormDrawer } from '../components/RecurrenceFormDrawer';
import { StatusBadge } from '@/components/common/StatusBadge';

export const RecurrenceListPage: React.FC = () => {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [active, setActive] = useState('true');
  const { data = [], isLoading, isError, error, refetch } = useRecurrences({
    searchTerm: search.trim() || undefined,
    isActive: active === '' ? undefined : active === 'true',
  });
  const command = useRecurrenceCommand();
  const [formOpen, setFormOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<RecurrenceListItem | null>(null);

  const columns: Column<RecurrenceListItem>[] = [
    {
      key: 'title',
      header: 'Công việc định kỳ',
      minWidth: '260px',
      stickyLeft: true,
      render: (r) => (
        <div className="min-w-0">
          <div className="font-medium truncate">{r.title}</div>
          <div className="text-xs text-slate-500 truncate">{describeSchedule(r)}</div>
        </div>
      ),
    },
    { key: 'assignee', header: 'Người thực hiện', width: '170px', render: (r) => <span className="truncate block">{r.assigneeName}</span> },
    { key: 'priority', header: 'Ưu tiên', width: '110px', render: (r) => <TaskPriorityBadge priority={r.priority} /> },
    {
      key: 'period',
      header: 'Hiệu lực',
      width: '170px',
      render: (r) => (
        <span className="text-xs">
          {formatDateOnly(r.startDate)} → {r.endDate ? formatDateOnly(r.endDate) : 'không thời hạn'}
        </span>
      ),
    },
    {
      key: 'generated',
      header: 'Đã sinh',
      width: '150px',
      render: (r) => (
        <button type="button" className="text-left text-xs hover:underline" onClick={(e) => { e.stopPropagation(); navigate(`/tasks?view=all&status=all&recurrenceId=${r.id}`); }}>
          {r.generatedCount} việc · {r.openCount} đang mở
          {r.lastGeneratedDate && <div className="text-slate-500">đến {formatDateOnly(r.lastGeneratedDate)}</div>}
        </button>
      ),
    },
    {
      key: 'state',
      header: 'Trạng thái',
      width: '110px',
      render: (r) => <StatusBadge status={r.isActive ? 'Active' : 'Paused'} label={r.isActive ? 'Đang chạy' : 'Tạm dừng'} size="sm" />,
    },
    {
      key: 'actions',
      header: '',
      width: '150px',
      stickyRight: true,
      render: (r) => (
        <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          <Can permission={TASK_PERMISSIONS.edit}>
            <Button size="xs" variant="ghost" icon={Pencil} aria-label="Sửa" title="Sửa" onClick={() => { setEditId(r.id); setFormOpen(true); }} />
            <Button
              size="xs"
              variant="ghost"
              icon={r.isActive ? Pause : Play}
              aria-label={r.isActive ? 'Tạm dừng' : 'Tiếp tục'}
              title={r.isActive ? 'Tạm dừng' : 'Tiếp tục'}
              onClick={() => command.mutate({ id: r.id, command: r.isActive ? 'pause' : 'resume', rowVersion: r.rowVersion })}
            />
          </Can>
          {r.isActive && (
            <Can permission={TASK_PERMISSIONS.create}>
              <Button size="xs" variant="ghost" icon={Sparkles} aria-label="Sinh ngay" title="Sinh ngay các lần sắp tới" onClick={() => command.mutate({ id: r.id, command: 'generate', rowVersion: r.rowVersion })} />
            </Can>
          )}
          <Can permission={TASK_PERMISSIONS.delete}>
            <Button size="xs" variant="ghost" icon={Trash2} aria-label="Xoá" title="Xoá mẫu" onClick={() => setToDelete(r)} />
          </Can>
        </div>
      ),
    },
  ];

  return (
    <PageContainer
      compact
      title="Công việc định kỳ"
      subtitle="Việc lặp lại theo ngày (sáng/chiều), theo tuần (các thứ), theo tháng (các ngày)"
      breadcrumbs={[{ label: 'Công việc' }, { label: 'Định kỳ' }]}
      actions={
        <Can permission={TASK_PERMISSIONS.create}>
          <Button icon={Plus} onClick={() => { setEditId(null); setFormOpen(true); }}>
            <span className="hidden sm:inline">Tạo việc định kỳ</span>
          </Button>
        </Can>
      }
    >
      <div className="flex items-center gap-2 min-w-0">
        <div className="relative flex-1 sm:flex-none sm:w-72 min-w-0">
          <Search className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm tiêu đề, người thực hiện…"
            aria-label="Tìm công việc định kỳ"
            className="w-full h-[30px] short:h-[26px] pl-8 pr-3 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[13px] focus:border-sky-400 focus:ring-2 focus:ring-sky-100 dark:focus:ring-sky-900/40 outline-none transition"
          />
        </div>
        <SegmentedControl<string>
          ariaLabel="Lọc trạng thái mẫu"
          value={active}
          onChange={setActive}
          options={[
            { value: 'true', label: 'Đang chạy' },
            { value: 'false', label: 'Tạm dừng' },
            { value: '', label: 'Tất cả' },
          ]}
        />
      </div>

      {isError ? (
        <div className="rounded-lg border border-red-200 dark:border-red-900 p-6 text-center space-y-2">
          <p className="text-sm text-red-600">{(error as any)?.message || 'Không tải được danh sách.'}</p>
          <Button size="sm" variant="outline" onClick={() => refetch()}>Thử lại</Button>
        </div>
      ) : (
        <DataGrid<RecurrenceListItem>
          density="compact"
          columns={columns}
          data={data}
          rowKey={(r) => r.id}
          isLoading={isLoading}
          onRowClick={(r) => { setEditId(r.id); setFormOpen(true); }}
          emptyTitle="Chưa có công việc định kỳ"
          emptyDescription="Tạo mẫu cho các việc lặp lại như kiểm tra inbox mỗi sáng, báo cáo tuần, đối soát cuối tháng."
          emptyAction={
            <Can permission={TASK_PERMISSIONS.create}>
              <Button size="sm" icon={Repeat} onClick={() => { setEditId(null); setFormOpen(true); }}>Tạo việc định kỳ</Button>
            </Can>
          }
        />
      )}

      <RecurrenceFormDrawer isOpen={formOpen} recurrenceId={editId} onClose={() => setFormOpen(false)} />
      <ConfirmDialog
        isOpen={Boolean(toDelete)}
        onClose={() => setToDelete(null)}
        title="Xoá mẫu công việc định kỳ?"
        description={`"${toDelete?.title ?? ''}" sẽ ngừng sinh công việc mới. Các công việc đã sinh vẫn được giữ nguyên.`}
        variant="danger"
        confirmLabel="Xoá mẫu"
        loading={command.isPending}
        onConfirm={async () => {
          if (!toDelete) return;
          try {
            await command.mutateAsync({ id: toDelete.id, command: 'delete', rowVersion: toDelete.rowVersion });
            setToDelete(null);
          } catch {
            // toast trong hook
          }
        }}
      />
    </PageContainer>
  );
};
