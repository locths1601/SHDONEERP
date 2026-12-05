import { useEffect, useMemo, useRef, useState } from "react";
import {
  Download,
  FileQuestion,
  RotateCw,
  ZoomIn,
  ZoomOut,
  Maximize,
} from "lucide-react";
import { Button } from "./Button";
import { IconButton } from "./IconButton";
import { QueryErrorState } from "./QueryState";
import { Skeleton } from "./Skeleton";
import { TooltipProvider } from "@/components/ui/tooltip";

export type FilePreviewKind = "pdf" | "image" | "unsupported";

/** Kiểu nội dung được phép hiển thị trực tiếp. Không có SVG / HTML: chúng có thể chạy mã. */
const PREVIEW_TYPES: Record<string, FilePreviewKind> = {
  "application/pdf": "pdf",
  "image/jpeg": "image",
  "image/png": "image",
  "image/webp": "image",
  "image/gif": "image",
};

const EXTENSION_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
};

/** Kiểu máy chủ trả về khi không biết rõ: chỉ khi đó mới đoán theo đuôi file. */
const GENERIC_TYPES = new Set([
  "",
  "application/octet-stream",
  "binary/octet-stream",
  "application/x-download",
]);

const normalizeType = (contentType: string) =>
  contentType.split(";")[0].trim().toLowerCase();

/** Kiểu an toàn để gắn lại cho dữ liệu khi xem; `null` nếu không xem trực tiếp được. */
export const getPreviewContentType = (
  contentType: string,
  fileName: string,
): string | null => {
  const type = normalizeType(contentType);
  if (PREVIEW_TYPES[type]) return type;
  if (!GENERIC_TYPES.has(type)) return null;
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
  return EXTENSION_TYPES[ext] ?? null;
};

export const getFilePreviewKind = (
  contentType: string,
  fileName: string,
): FilePreviewKind => {
  const type = getPreviewContentType(contentType, fileName);
  return type ? PREVIEW_TYPES[type] : "unsupported";
};

export interface FileViewerFile {
  blob: Blob;
  fileName: string;
  contentType: string;
}

export interface FileViewerProps {
  file?: FileViewerFile;
  isLoading?: boolean;
  error?: unknown;
  onRetry?: () => void;
  onDownload: () => void;
}

const ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];

/**
 * Ảnh trong khung xem. Khung bao có đúng kích thước ảnh SAU khi xoay và phóng to, ảnh xoay quanh tâm khung:
 * thanh cuộn luôn phủ trọn ảnh, không phần nào bị đẩy ra ngoài. `zoom = null` là "vừa khung".
 */
function ImageStage({
  url,
  alt,
  zoom,
  rotation,
}: {
  url: string;
  alt: string;
  zoom: number | null;
  rotation: number;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [room, setRoom] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) =>
      setRoom({ w: entry.contentRect.width, h: entry.contentRect.height }),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const sideways = rotation % 180 !== 0;
  const boxW = natural ? (sideways ? natural.h : natural.w) : 0;
  const boxH = natural ? (sideways ? natural.w : natural.h) : 0;
  const scale =
    zoom ?? (natural && room ? Math.min(1, room.w / boxW, room.h / boxH) : 1);

  return (
    <div
      ref={stageRef}
      className="flex min-h-0 w-full flex-1 overflow-auto p-4"
    >
      <div
        className="relative m-auto shrink-0"
        style={
          natural
            ? {
                width: boxW * scale,
                height: boxH * scale,
              }
            : undefined
        }
      >
        <img
          src={url}
          alt={alt}
          onLoad={(e) =>
            setNatural({
              w: e.currentTarget.naturalWidth,
              h: e.currentTarget.naturalHeight,
            })
          }
          className={
            natural
              ? "absolute left-1/2 top-1/2 max-w-none shadow-sm"
              : "invisible"
          }
          style={{
            width: natural ? natural.w * scale : undefined,
            height: natural ? natural.h * scale : undefined,
            transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
          }}
        />
      </div>
    </div>
  );
}

/**
 * Xem trực tiếp một tệp đã tải vào bộ nhớ: PDF qua trình xem có sẵn của trình duyệt,
 * ảnh hiển thị thẳng (phóng to / xoay). Tệp khác chỉ cho tải về.
 */
export function FileViewer({
  file,
  isLoading,
  error,
  onRetry,
  onDownload,
}: FileViewerProps) {
  const previewType = file
    ? getPreviewContentType(file.contentType, file.fileName)
    : null;
  const kind: FilePreviewKind = previewType
    ? PREVIEW_TYPES[previewType]
    : "unsupported";

  // Gắn lại kiểu an toàn đã kiểm cho dữ liệu, không dùng kiểu gốc máy chủ gửi.
  const url = useMemo(
    () =>
      file && previewType
        ? URL.createObjectURL(new Blob([file.blob], { type: previewType }))
        : null,
    [file, previewType],
  );
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );

  const [zoomIndex, setZoomIndex] = useState(2);
  const [fit, setFit] = useState(true);
  const [rotation, setRotation] = useState(0);
  const zoom = ZOOM_STEPS[zoomIndex];

  const title = file?.fileName ?? "Xem tệp";

  return (
    <TooltipProvider delayDuration={150}>
      <div className="flex h-dvh min-h-0 flex-col bg-slate-100 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
        <header className="flex h-12 shrink-0 items-center gap-2 border-b border-slate-200 bg-white px-4 dark:border-slate-800 dark:bg-slate-900">
          <h1
            className="min-w-0 flex-1 truncate text-sm font-semibold"
            title={title}
          >
            {isLoading ? "Đang tải tệp…" : title}
          </h1>
          {file && kind === "image" && (
            <div className="flex shrink-0 items-center gap-1">
              <IconButton
                icon={ZoomOut}
                label="Thu nhỏ"
                size="sm"
                disabled={!fit && zoomIndex === 0}
                onClick={() => {
                  setFit(false);
                  setZoomIndex((i) => Math.max(0, fit ? 1 : i - 1));
                }}
              />
              <span className="w-12 text-center text-xs tabular-nums text-slate-500 dark:text-slate-400">
                {fit ? "Vừa" : `${Math.round(zoom * 100)}%`}
              </span>
              <IconButton
                icon={ZoomIn}
                label="Phóng to"
                size="sm"
                disabled={!fit && zoomIndex === ZOOM_STEPS.length - 1}
                onClick={() => {
                  setFit(false);
                  setZoomIndex((i) =>
                    fit ? 3 : Math.min(ZOOM_STEPS.length - 1, i + 1),
                  );
                }}
              />
              <IconButton
                icon={Maximize}
                label="Vừa khung"
                size="sm"
                disabled={fit}
                onClick={() => setFit(true)}
              />
              <IconButton
                icon={RotateCw}
                label="Xoay 90°"
                size="sm"
                onClick={() => setRotation((r) => (r + 90) % 360)}
              />
            </div>
          )}
          {file && (
            <Button
              size="sm"
              variant="outline"
              leftIcon={<Download className="h-3.5 w-3.5" />}
              onClick={onDownload}
            >
              <span className="max-sm:hidden">Tải về</span>
              <span className="sr-only sm:hidden">Tải về</span>
            </Button>
          )}
        </header>

        <main className="relative flex min-h-0 flex-1 overflow-auto">
          {isLoading ? (
            <div
              className="m-auto w-full max-w-3xl space-y-3 p-6"
              role="status"
              aria-busy="true"
              aria-label="Đang tải tệp"
            >
              <Skeleton className="h-6 w-1/3" />
              <Skeleton className="h-[60dvh] w-full" />
            </div>
          ) : error ? (
            <div className="m-auto w-full max-w-lg p-6">
              <QueryErrorState
                error={error}
                onRetry={onRetry}
                title="Không mở được tệp"
              />
            </div>
          ) : !file ? null : kind === "pdf" && url ? (
            <iframe
              src={url}
              title={file.fileName}
              className="h-full w-full flex-1 border-0 bg-white"
            />
          ) : kind === "image" && url ? (
            <ImageStage
              url={url}
              alt={file.fileName}
              zoom={fit ? null : zoom}
              rotation={rotation}
            />
          ) : (
            <div className="m-auto flex max-w-md flex-col items-center gap-3 p-6 text-center">
              <FileQuestion className="h-10 w-10 text-slate-400" aria-hidden />
              <p className="text-sm">
                Tệp này không xem trực tiếp được trên trình duyệt.
              </p>
              <Button
                leftIcon={<Download className="h-4 w-4" />}
                onClick={onDownload}
              >
                Tải về
              </Button>
            </div>
          )}
        </main>
      </div>
    </TooltipProvider>
  );
}
