import { apiClient } from '../../lib/apiClient';
import type { BulkOperationResult } from '../studentDirectory/types/studentDirectory';
import type {
  ApplicableChecklistTemplate,
  ApplyStudentChecklistRequest,
  BulkApplyStudentChecklistRequest,
  ChecklistTemplateDetail,
  ChecklistTemplateListItem,
  SaveChecklistTemplateRequest,
  StudentChecklist,
  StudentDossierTracking,
  DossierFunnel,
  UpdateStudentChecklistItemRequest,
} from './types';

const TEMPLATES = '/students/checklist-templates';

export const studentChecklistService = {
  // ---------------- Cấu hình bộ checklist ----------------
  getTemplates: (params?: { searchTerm?: string; status?: string }) =>
    apiClient.get<ChecklistTemplateListItem[]>(TEMPLATES, params),

  getTemplate: (id: string) => apiClient.get<ChecklistTemplateDetail>(`${TEMPLATES}/${id}`),

  createTemplate: (payload: SaveChecklistTemplateRequest) => apiClient.post<string>(TEMPLATES, payload),

  updateTemplate: (id: string, payload: SaveChecklistTemplateRequest) =>
    apiClient.put<string>(`${TEMPLATES}/${id}`, payload),

  createNewVersion: (id: string) => apiClient.post<string>(`${TEMPLATES}/${id}/new-version`),

  /** Sao chép sang mã mới — tạo bản nháp phiên bản 1 (nguồn ở trạng thái nào cũng được). */
  copyTemplate: (id: string, payload: { code: string; name?: string }) =>
    apiClient.post<string>(`${TEMPLATES}/${id}/copy`, payload),

  publishTemplate: (id: string, rowVersion: string) =>
    apiClient.post<string>(`${TEMPLATES}/${id}/publish`, { rowVersion }),

  retireTemplate: (id: string, rowVersion: string) =>
    apiClient.post<string>(`${TEMPLATES}/${id}/retire`, { rowVersion }),

  deleteTemplate: (id: string, rowVersion: string) =>
    apiClient.post<string>(`${TEMPLATES}/${id}/delete`, { rowVersion }),

  // ---------------- Checklist của học viên ----------------
  getStudentChecklist: (partyId: string) => apiClient.get<StudentChecklist>(`/students/${partyId}/checklist`),

  getApplicableTemplates: (partyId: string, asOfDate?: string) =>
    apiClient.get<ApplicableChecklistTemplate[]>(
      `/students/${partyId}/checklist/applicable-templates`,
      asOfDate ? { asOfDate } : undefined
    ),

  applyToStudent: (partyId: string, payload: ApplyStudentChecklistRequest) =>
    apiClient.post<string>(`/students/${partyId}/checklist`, payload),

  bulkApply: (payload: BulkApplyStudentChecklistRequest) =>
    apiClient.post<BulkOperationResult>('/students/checklists/bulk-apply', payload),

  updateItem: (itemId: string, payload: UpdateStudentChecklistItemRequest) =>
    apiClient.put<string>(`/students/checklist-items/${itemId}`, payload),

  updateEnrollmentDate: (partyId: string, enrollmentDate: string) =>
    apiClient.put<string>(`/students/${partyId}/enrollment-date`, { enrollmentDate }),

  attachItemDocument: (itemId: string, file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return apiClient.upload<string>(`/students/checklist-items/${itemId}/document`, formData);
  },

  // ---------------- Trạng thái học viên & mốc tiến độ ----------------
  getTracking: (partyId: string) => apiClient.get<StudentDossierTracking>(`/students/${partyId}/dossier-tracking`),

  changeMilestone: (partyId: string, milestoneItemId: string, note?: string | null) =>
    apiClient.put<string>(`/students/${partyId}/dossier-milestone`, { milestoneItemId, note: note || null }),

  bulkChangeMilestone: (partyIds: string[], milestoneItemId: string, note?: string | null) =>
    apiClient.post<BulkOperationResult>('/students/dossier-milestones/bulk', { partyIds, milestoneItemId, note: note || null }),

  getFunnel: (params: { legalEntityId?: string; businessUnitId?: string; branchId?: string }) =>
    apiClient.get<DossierFunnel>('/students/dossier-funnel', params),

  changeTrainingStatus: (partyId: string, trainingStatusItemId: string) =>
    apiClient.put<string>(`/students/${partyId}/training-status`, { trainingStatusItemId }),
};
