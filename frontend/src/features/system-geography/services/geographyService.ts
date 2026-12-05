import { apiClient } from '../../../lib/apiClient';
import {
  ChangeGeographyStatusPayload,
  CreateGeographyCountryPayload,
  CreateGeographySourcePayload,
  CreateGeographyUnitPayload,
  CreateGeographyUnitTypePayload,
  GeographyCountry,
  GeographyImportBatch,
  GeographyImportCommitResult,
  GeographyImportDetail,
  GeographyImportFilter,
  GeographyImportPreviewResult,
  GeographyPagedResult,
  GeographySource,
  GeographySourceFilter,
  GeographyUnit,
  GeographyUnitFilter,
  GeographyUnitResolveResult,
  GeographyUnitTreeNode,
  GeographyUnitType,
  GeographyUnitTypeFilter,
  GeographyUnitVersion,
  MergeGeographyUnitPayload,
  UpdateGeographyCountryPayload,
  UpdateGeographySourcePayload,
  UpdateGeographyUnitPayload,
  UpdateGeographyUnitTypePayload,
} from '../types/geography';

const BASE_ENDPOINT = '/system/geography';

const COUNTRIES_ENDPOINT = `${BASE_ENDPOINT}/countries`;
const UNITS_ENDPOINT = `${BASE_ENDPOINT}/units`;
const UNIT_TYPES_ENDPOINT = `${BASE_ENDPOINT}/unit-types`;
const SOURCES_ENDPOINT = `${BASE_ENDPOINT}/sources`;
const IMPORTS_ENDPOINT = `${BASE_ENDPOINT}/imports`;

/**
 * Backend bind query string theo tên property của filter DTO (`Page`, `PageSize`).
 * Gửi đúng hai tham số này — không có tham số `pageNumber` nào được backend bind.
 */
const paginationParams = (page?: number, pageSize?: number) => ({
  page: page ?? 1,
  pageSize: pageSize ?? 20,
});

export const geographyService = {
  // ------------------------------------------------------------------
  // Countries (đơn vị cấp gốc)
  // ------------------------------------------------------------------
  getCountries: async (filter: GeographySourceFilter = {}): Promise<GeographyPagedResult<GeographyCountry>> => {
    const params: Record<string, any> = {
      ...paginationParams(filter.page, filter.pageSize),
      sortBy: filter.sortBy || 'Code',
      sortOrder: filter.sortOrder || 'ASC',
    };

    if (filter.searchTerm) params.searchTerm = filter.searchTerm;
    if (filter.isActive !== '' && filter.isActive !== undefined) params.isActive = filter.isActive;

    return apiClient.get<GeographyPagedResult<GeographyCountry>>(COUNTRIES_ENDPOINT, params);
  },

  getCountryById: async (id: string): Promise<GeographyCountry> => {
    return apiClient.get<GeographyCountry>(`${COUNTRIES_ENDPOINT}/${id}`);
  },

  createCountry: async (payload: CreateGeographyCountryPayload): Promise<string> => {
    return apiClient.post<string>(COUNTRIES_ENDPOINT, payload);
  },

  updateCountry: async (id: string, payload: UpdateGeographyCountryPayload): Promise<void> => {
    return apiClient.put<void>(`${COUNTRIES_ENDPOINT}/${id}`, payload);
  },

  activateCountry: async (id: string, payload: ChangeGeographyStatusPayload): Promise<void> => {
    return apiClient.put<void>(`${COUNTRIES_ENDPOINT}/${id}/activate`, payload);
  },

  deactivateCountry: async (id: string, payload: ChangeGeographyStatusPayload): Promise<void> => {
    return apiClient.put<void>(`${COUNTRIES_ENDPOINT}/${id}/deactivate`, payload);
  },

  // ------------------------------------------------------------------
  // Units (đơn vị địa lý phân cấp)
  // ------------------------------------------------------------------
  getUnits: async (filter: GeographyUnitFilter = {}): Promise<GeographyPagedResult<GeographyUnit>> => {
    const params: Record<string, any> = {
      ...paginationParams(filter.page, filter.pageSize),
      sortBy: filter.sortBy || 'Code',
      sortOrder: filter.sortOrder || 'ASC',
    };

    if (filter.countryId) params.countryId = filter.countryId;
    if (filter.parentUnitId) params.parentUnitId = filter.parentUnitId;
    if (filter.unitTypeCode) params.unitTypeCode = filter.unitTypeCode;
    if (filter.searchTerm) params.searchTerm = filter.searchTerm;
    if (filter.asOfDate) params.asOfDate = filter.asOfDate;
    if (filter.isActive !== '' && filter.isActive !== undefined) params.isActive = filter.isActive;

    return apiClient.get<GeographyPagedResult<GeographyUnit>>(UNITS_ENDPOINT, params);
  },

  getUnitById: async (id: string): Promise<GeographyUnit> => {
    return apiClient.get<GeographyUnit>(`${UNITS_ENDPOINT}/${id}`);
  },

  getUnitTree: async (countryId?: string, asOf?: string): Promise<GeographyUnitTreeNode[]> => {
    const params: Record<string, any> = {};
    if (countryId) params.countryId = countryId;
    if (asOf) params.asOf = asOf;

    return apiClient.get<GeographyUnitTreeNode[]>(`${UNITS_ENDPOINT}/tree`, params);
  },

  getUnitChildren: async (
    id: string,
    asOf?: string,
    page?: number,
    pageSize?: number
  ): Promise<GeographyPagedResult<GeographyUnit>> => {
    const params: Record<string, any> = {
      ...paginationParams(page ?? 1, pageSize ?? 100),
    };
    if (asOf) params.asOf = asOf;

    return apiClient.get<GeographyPagedResult<GeographyUnit>>(`${UNITS_ENDPOINT}/${id}/children`, params);
  },

  getUnitHistory: async (
    id: string,
    page?: number,
    pageSize?: number
  ): Promise<GeographyPagedResult<GeographyUnitVersion>> => {
    return apiClient.get<GeographyPagedResult<GeographyUnitVersion>>(
      `${UNITS_ENDPOINT}/${id}/history`,
      paginationParams(page ?? 1, pageSize ?? 20)
    );
  },

  resolveUnitAsOf: async (id: string, asOf?: string): Promise<GeographyUnitResolveResult> => {
    const params: Record<string, any> = {};
    if (asOf) params.asOf = asOf;

    return apiClient.get<GeographyUnitResolveResult>(`${UNITS_ENDPOINT}/${id}/resolve`, params);
  },

  createUnit: async (payload: CreateGeographyUnitPayload): Promise<string> => {
    return apiClient.post<string>(UNITS_ENDPOINT, payload);
  },

  updateUnit: async (id: string, payload: UpdateGeographyUnitPayload): Promise<void> => {
    return apiClient.put<void>(`${UNITS_ENDPOINT}/${id}`, payload);
  },

  mergeUnit: async (id: string, payload: MergeGeographyUnitPayload): Promise<void> => {
    return apiClient.post<void>(`${UNITS_ENDPOINT}/${id}/merge`, payload);
  },

  activateUnit: async (id: string, payload: ChangeGeographyStatusPayload): Promise<void> => {
    return apiClient.put<void>(`${UNITS_ENDPOINT}/${id}/activate`, payload);
  },

  deactivateUnit: async (id: string, payload: ChangeGeographyStatusPayload): Promise<void> => {
    return apiClient.put<void>(`${UNITS_ENDPOINT}/${id}/deactivate`, payload);
  },

  // ------------------------------------------------------------------
  // Unit types (taxonomy cấp)
  // ------------------------------------------------------------------
  getUnitTypes: async (
    filter: GeographyUnitTypeFilter = {}
  ): Promise<GeographyPagedResult<GeographyUnitType>> => {
    const params: Record<string, any> = {
      ...paginationParams(filter.page, filter.pageSize),
      sortBy: filter.sortBy || 'SortOrder',
      sortOrder: filter.sortOrder || 'ASC',
    };

    if (filter.searchTerm) params.searchTerm = filter.searchTerm;
    if (filter.parentTypeId) params.parentTypeId = filter.parentTypeId;
    if (filter.isActive !== '' && filter.isActive !== undefined) params.isActive = filter.isActive;

    return apiClient.get<GeographyPagedResult<GeographyUnitType>>(UNIT_TYPES_ENDPOINT, params);
  },

  getUnitTypeById: async (id: string): Promise<GeographyUnitType> => {
    return apiClient.get<GeographyUnitType>(`${UNIT_TYPES_ENDPOINT}/${id}`);
  },

  createUnitType: async (payload: CreateGeographyUnitTypePayload): Promise<string> => {
    return apiClient.post<string>(UNIT_TYPES_ENDPOINT, payload);
  },

  updateUnitType: async (id: string, payload: UpdateGeographyUnitTypePayload): Promise<void> => {
    return apiClient.put<void>(`${UNIT_TYPES_ENDPOINT}/${id}`, payload);
  },

  activateUnitType: async (id: string, payload: ChangeGeographyStatusPayload): Promise<void> => {
    return apiClient.put<void>(`${UNIT_TYPES_ENDPOINT}/${id}/activate`, payload);
  },

  deactivateUnitType: async (id: string, payload: ChangeGeographyStatusPayload): Promise<void> => {
    return apiClient.put<void>(`${UNIT_TYPES_ENDPOINT}/${id}/deactivate`, payload);
  },

  // ------------------------------------------------------------------
  // Sources (nguồn dữ liệu địa giới)
  // ------------------------------------------------------------------
  getSources: async (filter: GeographySourceFilter = {}): Promise<GeographyPagedResult<GeographySource>> => {
    const params: Record<string, any> = {
      ...paginationParams(filter.page, filter.pageSize),
      sortBy: filter.sortBy || 'Code',
      sortOrder: filter.sortOrder || 'ASC',
    };

    if (filter.searchTerm) params.searchTerm = filter.searchTerm;
    if (filter.isActive !== '' && filter.isActive !== undefined) params.isActive = filter.isActive;

    return apiClient.get<GeographyPagedResult<GeographySource>>(SOURCES_ENDPOINT, params);
  },

  getSourceById: async (id: string): Promise<GeographySource> => {
    return apiClient.get<GeographySource>(`${SOURCES_ENDPOINT}/${id}`);
  },

  createSource: async (payload: CreateGeographySourcePayload): Promise<string> => {
    return apiClient.post<string>(SOURCES_ENDPOINT, payload);
  },

  updateSource: async (id: string, payload: UpdateGeographySourcePayload): Promise<void> => {
    return apiClient.put<void>(`${SOURCES_ENDPOINT}/${id}`, payload);
  },

  activateSource: async (id: string, payload: ChangeGeographyStatusPayload): Promise<void> => {
    return apiClient.put<void>(`${SOURCES_ENDPOINT}/${id}/activate`, payload);
  },

  deactivateSource: async (id: string, payload: ChangeGeographyStatusPayload): Promise<void> => {
    return apiClient.put<void>(`${SOURCES_ENDPOINT}/${id}/deactivate`, payload);
  },

  // ------------------------------------------------------------------
  // Imports (upload -> preview -> commit)
  // ------------------------------------------------------------------
  getImportBatches: async (
    filter: GeographyImportFilter = {}
  ): Promise<GeographyPagedResult<GeographyImportBatch>> => {
    const params: Record<string, any> = {
      ...paginationParams(filter.page, filter.pageSize),
      sortBy: filter.sortBy || 'CreatedAtUtc',
      sortOrder: filter.sortOrder || 'DESC',
    };

    if (filter.searchTerm) params.searchTerm = filter.searchTerm;
    if (filter.status) params.status = filter.status;

    return apiClient.get<GeographyPagedResult<GeographyImportBatch>>(IMPORTS_ENDPOINT, params);
  },

  getImportBatch: async (batchId: string): Promise<GeographyImportDetail> => {
    // Backend trả `GeographyImportDetailDto` = toàn bộ trường của batch + mảng `rows`.
    return apiClient.get<GeographyImportDetail>(`${IMPORTS_ENDPOINT}/${batchId}`);
  },

  previewImport: async (file: File, sourceId?: string): Promise<GeographyImportPreviewResult> => {
    const formData = new FormData();
    formData.append('file', file);
    if (sourceId) formData.append('sourceId', sourceId);

    return apiClient.upload<GeographyImportPreviewResult>(`${IMPORTS_ENDPOINT}/preview`, formData);
  },

  commitImport: async (batchId: string): Promise<GeographyImportCommitResult> => {
    return apiClient.post<GeographyImportCommitResult>(`${IMPORTS_ENDPOINT}/${batchId}/commit`);
  },
};
