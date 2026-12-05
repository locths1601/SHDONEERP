import React, { useMemo, useRef, useState } from 'react';
import { Upload, FileSpreadsheet, CheckCircle2, AlertCircle, MinusCircle, RefreshCw, GitCommitHorizontal } from 'lucide-react';
import { Button } from '../../../components/common/Button';
import { CustomSelect } from '../../../components/common/CustomSelect';
import { Skeleton } from '../../../components/common/Skeleton';
import { EmptyState } from '../../../components/common/EmptyState';
import { Can } from '../../../components/common/AuthGuards';
import {
  GEOGRAPHY_PERMISSIONS,
  GeographyImportAction,
  GeographyImportPreviewResult,
  GeographyImportRow,
} from '../types/geography';
import {
  useCommitGeographyImport,
  useGeographyImportBatch,
  useGeographySources,
  usePreviewGeographyImport,
} from '../hooks/useGeography';

interface GeographyImportWizardProps {
  onCompleted?: () => void;
}

const ACTION_META: Record<
  GeographyImportAction,
  { label: string; badge: string; icon: React.ReactNode }
> = {
  CREATE: {
    label: 'Tạo mới',
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    icon: <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />,
  },
  UPDATE: {
    label: 'Cập nhật',
    badge: 'bg-blue-50 text-blue-700 border-blue-200',
    icon: <RefreshCw className="w-3.5 h-3.5 text-blue-600" />,
  },
  UNCHANGED: {
    label: 'Không đổi',
    badge: 'bg-slate-100 text-slate-700 border-slate-200',
    icon: <MinusCircle className="w-3.5 h-3.5 text-slate-500" />,
  },
  ERROR: {
    label: 'Lỗi',
    badge: 'bg-red-50 text-red-700 border-red-200',
    icon: <AlertCircle className="w-3.5 h-3.5 text-red-600" />,
  },
};

const CountCard: React.FC<{ label: string; value: number; tone: string }> = ({
  label,
  value,
  tone,
}) => (
  <div className={`rounded-xl border px-4 py-3 ${tone}`}>
    <div className="text-2xl font-bold leading-none">{value}</div>
    <div className="text-xs mt-1 opacity-80">{label}</div>
  </div>
);

export const GeographyImportWizard: React.FC<GeographyImportWizardProps> = ({ onCompleted }) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [sourceId, setSourceId] = useState<string>('');
  const [preview, setPreview] = useState<GeographyImportPreviewResult | null>(null);

  const { data: sourcesData } = useGeographySources({ page: 1, pageSize: 200 });
  const previewMutation = usePreviewGeographyImport();
  const commitMutation = useCommitGeographyImport();

  // Chi tiết batch (GET /imports/{batchId}) trả về batch KÈM mảng `rows`
  // (GeographyImportDetailDto) — nguồn dữ liệu chính để vẽ bảng chi tiết từng dòng.
  const batchId = preview?.batchId ?? null;
  const batchDetailQuery = useGeographyImportBatch(batchId);
  const batchDetail = batchDetailQuery.data;

  const sources = useMemo(() => sourcesData?.items ?? [], [sourcesData]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setSelectedFile(file);
    setPreview(null);
  };

  const handlePreview = async () => {
    if (!selectedFile) return;
    try {
      const result = await previewMutation.mutateAsync({
        file: selectedFile,
        sourceId: sourceId || undefined,
      });
      setPreview(result);
    } catch {
      setPreview(null);
    }
  };

  const handleCommit = async () => {
    if (!preview) return;
    try {
      await commitMutation.mutateAsync(preview.batchId);
      setPreview(null);
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      onCompleted?.();
    } catch {
      // Thông báo lỗi đã do hook hiển thị bằng toast.
    }
  };

  // Ưu tiên `rows` của chi tiết batch (đã lưu staging); fallback về rows của preview.
  const rows: GeographyImportRow[] = batchDetail?.rows ?? preview?.rows ?? [];
  const totalRows = batchDetail?.totalRows ?? preview?.totalRows ?? 0;
  const createCount = batchDetail?.createCount ?? preview?.createCount ?? 0;
  const updateCount = batchDetail?.updateCount ?? preview?.updateCount ?? 0;
  const unchangedCount = batchDetail?.unchangedCount ?? preview?.unchangedCount ?? 0;
  const errorCount = batchDetail?.errorCount ?? preview?.errorCount ?? 0;
  const hasErrors = errorCount > 0;
  const isLoadingRows = batchDetailQuery.isLoading && !batchDetail;

  return (
    <div className="space-y-4">
      {/* Bước 1: chọn tệp */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-5 space-y-4">
        <div className="flex items-center gap-2">
          <span className="w-6 h-6 rounded-full bg-blue-900 text-white text-xs font-bold flex items-center justify-center">
            1
          </span>
          <h3 className="text-sm font-semibold text-slate-800">Chọn tệp CSV để kiểm tra</h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-3">
          <div>
            <label htmlFor="geo-import-file" className="block text-sm font-medium text-slate-700 mb-1">
              Tệp CSV <span className="text-red-500">*</span>
            </label>
            <input
              id="geo-import-file"
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={handleFileChange}
              className="w-full text-sm text-slate-600 file:mr-3 file:py-2 file:px-4 file:rounded-lg file:border-0 file:bg-blue-900 file:text-white file:text-sm file:font-medium hover:file:bg-blue-800"
            />
            <p className="mt-1 text-xs text-slate-400">
              Tối đa 5 MB. Cột bắt buộc: <span className="font-mono">Code, Name, UnitTypeCode</span>;
              tuỳ chọn: <span className="font-mono">ParentCode, CountryCode</span>.
            </p>
          </div>

          <div>
            <label htmlFor="geo-import-source" className="block text-sm font-medium text-slate-700 mb-1">
              Nguồn dữ liệu (tuỳ chọn)
            </label>
            <CustomSelect
              id="geo-import-source"
              value={sourceId}
              onChange={(v) => setSourceId(v)}
              placeholder="-- Không gắn nguồn --"
              options={[
                { value: '', label: '-- Không gắn nguồn --' },
                ...sources.map((s) => ({ value: s.id, label: `[${s.code}] ${s.name}` })),
              ]}
            />
            <p className="mt-1 text-xs text-slate-400">
              Nguồn được ghi vào phiên bản hiệu lực của từng đơn vị để truy vết dữ liệu.
            </p>
          </div>
        </div>

        <Can permission={GEOGRAPHY_PERMISSIONS.import}>
          <div className="flex justify-end">
            <Button
              onClick={handlePreview}
              isLoading={previewMutation.isPending}
              disabled={!selectedFile}
              icon={<Upload className="w-4 h-4" />}
            >
              Kiểm tra dữ liệu
            </Button>
          </div>
        </Can>
      </div>

      {/* Bước 2: kết quả preview */}
      {previewMutation.isPending ? (
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-5 space-y-3">
          <Skeleton className="h-6 w-56" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : !preview ? (
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm">
          <EmptyState
            icon={<FileSpreadsheet className="w-6 h-6" />}
            title="Chưa có kết quả kiểm tra"
            description="Chọn tệp CSV rồi bấm “Kiểm tra dữ liệu” để xem trước các thay đổi trước khi ghi vào hệ thống."
          />
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-2">
            <span className="w-6 h-6 rounded-full bg-blue-900 text-white text-xs font-bold flex items-center justify-center">
              2
            </span>
            <h3 className="text-sm font-semibold text-slate-800">Kết quả kiểm tra</h3>
            <span className="text-xs text-slate-500">Batch: {preview.batchId}</span>
          </div>

          <div className="p-5 space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
              <CountCard
                label="Tổng số dòng"
                value={totalRows}
                tone="bg-slate-50 text-slate-800 border-slate-200"
              />
              <CountCard
                label="Tạo mới"
                value={createCount}
                tone="bg-emerald-50 text-emerald-800 border-emerald-200"
              />
              <CountCard
                label="Cập nhật"
                value={updateCount}
                tone="bg-blue-50 text-blue-800 border-blue-200"
              />
              <CountCard
                label="Không đổi"
                value={unchangedCount}
                tone="bg-slate-50 text-slate-700 border-slate-200"
              />
              <CountCard
                label="Lỗi"
                value={errorCount}
                tone="bg-red-50 text-red-800 border-red-200"
              />
            </div>

            {hasErrors && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Batch còn {errorCount} dòng lỗi nên chưa thể commit. Sửa tệp CSV gốc và kiểm tra lại.
                </span>
              </div>
            )}

            {isLoadingRows ? (
              <div className="border border-slate-200 rounded-lg p-4 space-y-2">
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
              </div>
            ) : rows.length > 0 ? (
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="max-h-96 overflow-y-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase tracking-wider sticky top-0">
                      <tr>
                        <th className="px-3 py-2 font-semibold">Dòng</th>
                        <th className="px-3 py-2 font-semibold">Mã</th>
                        <th className="px-3 py-2 font-semibold">Tên</th>
                        <th className="px-3 py-2 font-semibold">Cha</th>
                        <th className="px-3 py-2 font-semibold">Loại</th>
                        <th className="px-3 py-2 font-semibold">Quốc gia</th>
                        <th className="px-3 py-2 font-semibold">Hành động</th>
                        <th className="px-3 py-2 font-semibold">Lỗi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {rows.map((row) => {
                        const meta = ACTION_META[row.action] ?? ACTION_META.UNCHANGED;
                        return (
                          <tr key={`${row.rowNumber}-${row.code ?? ''}`} className="text-slate-700">
                            <td className="px-3 py-2 font-mono text-slate-500">{row.rowNumber}</td>
                            <td className="px-3 py-2 font-mono font-semibold">{row.code || '—'}</td>
                            <td className="px-3 py-2">{row.name || '—'}</td>
                            <td className="px-3 py-2 font-mono text-slate-500">{row.parentCode || '—'}</td>
                            <td className="px-3 py-2 font-mono text-slate-500">{row.unitTypeCode || '—'}</td>
                            <td className="px-3 py-2 font-mono text-slate-500">{row.countryCode || '—'}</td>
                            <td className="px-3 py-2">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border font-semibold ${meta.badge}`}
                              >
                                {meta.icon}
                                {meta.label}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-red-600">{row.errorMessage || '—'}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}

            <Can permission={GEOGRAPHY_PERMISSIONS.import}>
              <div className="flex justify-end gap-3">
                <Button
                  variant="outline"
                  onClick={() => {
                    setPreview(null);
                    setSelectedFile(null);
                    if (fileInputRef.current) fileInputRef.current.value = '';
                  }}
                  disabled={commitMutation.isPending}
                >
                  Huỷ bỏ
                </Button>
                <Button
                  onClick={handleCommit}
                  isLoading={commitMutation.isPending}
                  disabled={hasErrors || errorCount > 0}
                  icon={<GitCommitHorizontal className="w-4 h-4" />}
                >
                  Ghi dữ liệu
                </Button>
              </div>
            </Can>
          </div>
        </div>
      )}
    </div>
  );
};
