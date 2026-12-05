import { apiClient } from '@/lib/apiClient';
import type { CrmMigrationSourcesDto, CrmPipelineMigrationRequest, CrmPipelineMigrationResultDto } from './migrationTypes';

const BASE = '/crm/pipelines';

/** FEAT-12 A2 — chuyển cơ hội đang mở sang phiên bản pipeline đang chạy (chạy thử / chạy thật). */
export const crmMigrationService = {
  getSources: (pipelineId: string) => apiClient.get<CrmMigrationSourcesDto>(`${BASE}/${pipelineId}/migrations`),
  run: (pipelineId: string, payload: CrmPipelineMigrationRequest) => apiClient.post<CrmPipelineMigrationResultDto>(`${BASE}/${pipelineId}/migrations`, payload),
};
