import { apiClient } from '../../../lib/apiClient';
import {
  ConfigurableScreen,
  FormDefinitionDetail,
  FormDraftDetails,
  FormPublishedSchema,
  FormGridPublishedSchema,
  FormFieldValue,
  BulkRecordFieldValue,
  CustomCollectionRow,
  CollectionSummary,
} from '../types/systemForms';

const BASE_FORMS_ENDPOINT = '/system/forms';
const BASE_RUNTIME_ENDPOINT = '/system/form-runtime';

export const systemFormsService = {
  // 1. Admin endpoints
  getConfigurableScreens: async (): Promise<ConfigurableScreen[]> => {
    return apiClient.get<ConfigurableScreen[]>(`${BASE_FORMS_ENDPOINT}/configurable-screens`);
  },

  getDefinition: async (formCode: string): Promise<FormDefinitionDetail> => {
    return apiClient.get<FormDefinitionDetail>(`${BASE_FORMS_ENDPOINT}/${formCode}`);
  },

  getDraft: async (formCode: string): Promise<FormDraftDetails> => {
    return apiClient.get<FormDraftDetails>(`${BASE_FORMS_ENDPOINT}/${formCode}/draft`);
  },

  createDraft: async (formCode: string): Promise<FormDraftDetails> => {
    return apiClient.post<FormDraftDetails>(`${BASE_FORMS_ENDPOINT}/${formCode}/draft`, {});
  },

  updateDraft: async (formCode: string, payload: any): Promise<FormDraftDetails> => {
    return apiClient.put<FormDraftDetails>(`${BASE_FORMS_ENDPOINT}/${formCode}/draft`, payload);
  },

  previewDraft: async (formCode: string): Promise<FormDraftDetails> => {
    return apiClient.post<FormDraftDetails>(`${BASE_FORMS_ENDPOINT}/${formCode}/preview`, {});
  },

  publishDraft: async (formCode: string): Promise<FormPublishedSchema> => {
    return apiClient.post<FormPublishedSchema>(`${BASE_FORMS_ENDPOINT}/${formCode}/publish`, {});
  },

  rollback: async (formCode: string, targetVersion: number): Promise<FormPublishedSchema> => {
    return apiClient.post<FormPublishedSchema>(
      `${BASE_FORMS_ENDPOINT}/${formCode}/rollback?targetVersion=${targetVersion}`,
      {}
    );
  },

  // 2. Runtime endpoints
  getPublishedSchema: async (formCode: string): Promise<FormPublishedSchema> => {
    return apiClient.get<FormPublishedSchema>(`${BASE_RUNTIME_ENDPOINT}/${formCode}/schema`);
  },

  getGridPublishedSchema: async (
    formCode: string,
    gridKey: string = 'STUDENT_QUICK_ENTRY'
  ): Promise<FormGridPublishedSchema> => {
    return apiClient.get<FormGridPublishedSchema>(
      `${BASE_RUNTIME_ENDPOINT}/${formCode}/grid-schema?gridKey=${encodeURIComponent(gridKey)}`
    );
  },

  getRecordValues: async (formCode: string, recordId: string): Promise<FormFieldValue[]> => {
    return apiClient.get<FormFieldValue[]>(`${BASE_RUNTIME_ENDPOINT}/${formCode}/records/${recordId}/values`);
  },

  saveRecordValues: async (
    formCode: string,
    recordId: string,
    payload: { values: Record<string, any>; schemaVersion?: number }
  ): Promise<void> => {
    return apiClient.put<void>(`${BASE_RUNTIME_ENDPOINT}/${formCode}/records/${recordId}/values`, payload);
  },

  queryGridValues: async (formCode: string, recordIds: string[]): Promise<BulkRecordFieldValue[]> => {
    return apiClient.post<BulkRecordFieldValue[]>(`${BASE_RUNTIME_ENDPOINT}/${formCode}/grid-values/query`, {
      recordIds,
    });
  },

  getCustomCollectionRows: async (
    formCode: string,
    recordId: string,
    groupCode: string
  ): Promise<CustomCollectionRow[]> => {
    return apiClient.get<CustomCollectionRow[]>(
      `${BASE_RUNTIME_ENDPOINT}/${formCode}/records/${recordId}/collections/${groupCode}`
    );
  },

  saveCustomCollectionRows: async (
    formCode: string,
    recordId: string,
    groupCode: string,
    payload: { rows: any[]; removedRowIds?: string[]; schemaVersion?: number }
  ): Promise<void> => {
    return apiClient.put<void>(
      `${BASE_RUNTIME_ENDPOINT}/${formCode}/records/${recordId}/collections/${groupCode}/rows`,
      payload
    );
  },

  queryCollectionSummaries: async (
    formCode: string,
    groupCode: string,
    recordIds: string[]
  ): Promise<CollectionSummary[]> => {
    return apiClient.post<CollectionSummary[]>(
      `${BASE_RUNTIME_ENDPOINT}/${formCode}/collections/${groupCode}/summaries/query`,
      { recordIds }
    );
  },
};
