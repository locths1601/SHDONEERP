import type { TaLogImportBatchError } from '../types';

/** `errorsJson` của một đợt nhập → danh sách dòng bị bỏ qua; rỗng / hỏng → mảng rỗng (không làm vỡ màn hình). */
export function parseBatchErrors(errorsJson: string | null | undefined): TaLogImportBatchError[] {
  if (!errorsJson) return [];
  try {
    const parsed: unknown = JSON.parse(errorsJson);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((e): e is Record<string, unknown> => typeof e === 'object' && e !== null && typeof (e as { row?: unknown }).row === 'number')
      .map((e) => ({
        row: e.row as number,
        code: typeof e.code === 'string' ? e.code : '',
        time: typeof e.time === 'string' ? e.time : '',
        result: e.result as TaLogImportBatchError['result'],
        message: typeof e.message === 'string' ? e.message : null,
      }));
  } catch {
    return [];
  }
}
