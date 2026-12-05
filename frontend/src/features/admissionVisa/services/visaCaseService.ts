import { apiClient } from '@/lib/apiClient';
import type {
  CreateVisaAttemptPayload,
  RecordVisaResultPayload,
  UpdateVisaAttemptProgressPayload,
  VisaCaseDto,
} from '../types';

export const visaCaseService = {
  /** null khi hồ sơ du học chưa có lần nộp visa nào. */
  getByApplication: (applicationId: string) =>
    apiClient.get<VisaCaseDto | null>(`/admissions/applications/${applicationId}/visa`),

  createAttempt: (applicationId: string, payload: CreateVisaAttemptPayload) =>
    apiClient.post<string>(`/admissions/applications/${applicationId}/visa/attempts`, payload),

  updateProgress: (attemptId: string, payload: UpdateVisaAttemptProgressPayload) =>
    apiClient.post(`/admissions/visa/attempts/${attemptId}/progress`, payload),

  recordResult: (attemptId: string, payload: RecordVisaResultPayload) =>
    apiClient.post(`/admissions/visa/attempts/${attemptId}/result`, payload),
};
