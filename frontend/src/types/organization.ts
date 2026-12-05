export type OrgUnitType = 'Division' | 'Department' | 'Section' | 'Team' | 'Unit';
export type OrgUnitStatus = 'Active' | 'Inactive' | 'Archived';

export interface OrgUnitTreeItem {
  id: string;
  legalEntityId: string;
  legalEntityName: string;
  parentOrgUnitId: string | null;
  code: string;
  name: string;
  shortName: string | null;
  orgUnitType: OrgUnitType;
  description: string | null;
  sortOrder: number;
  businessUnitId: string | null;
  businessUnitName: string | null;
  leaderName?: string | null;
  status: OrgUnitStatus;
  effectiveFrom: string;
  effectiveTo: string | null;
  createdAtUtc: string;
  level: number;
  hierarchyPath: string;
  childCount: number;
  activeEmployeeCount: number;
  children: OrgUnitTreeItem[];
}

export interface OrgUnitHierarchyHistoryItem {
  id: string;
  orgUnitId: string;
  parentOrgUnitId: string | null;
  parentOrgUnitName: string | null;
  effectiveFrom: string;
  effectiveTo: string | null;
  changeReason: string | null;
  actorUsername: string | null;
  createdAtUtc: string;
}

export interface OrgUnitDetailItem extends OrgUnitTreeItem {
  parentOrgUnitName: string | null;
  rowVersionBase64: string | null;
  histories: OrgUnitHierarchyHistoryItem[];
}

export interface OrgUnitLookupItem {
  id: string;
  legalEntityId: string;
  legalEntityName: string;
  parentOrgUnitId: string | null;
  parentOrgUnitName: string | null;
  code: string;
  name: string;
  shortName: string | null;
  orgUnitType: OrgUnitType;
  leaderName?: string | null;
  status: OrgUnitStatus;
  sortOrder: number;
}

export interface CreateOrgUnitRequest {
  legalEntityId: string;
  parentOrgUnitId?: string | null;
  code: string;
  name: string;
  shortName?: string | null;
  orgUnitType: OrgUnitType;
  description?: string | null;
  leaderName?: string | null;
  sortOrder?: number;
  businessUnitId?: string | null;
  status?: OrgUnitStatus;
  effectiveFrom?: string | null;
  effectiveTo?: string | null;
}

export interface UpdateOrgUnitRequest {
  name: string;
  shortName?: string | null;
  orgUnitType: OrgUnitType;
  description?: string | null;
  leaderName?: string | null;
  sortOrder?: number;
  businessUnitId?: string | null;
  status?: OrgUnitStatus;
  effectiveTo?: string | null;
  rowVersionBase64: string;
}

export interface MoveOrgUnitRequest {
  newParentOrgUnitId?: string | null;
  changeReason?: string | null;
  effectiveFrom?: string | null;
  rowVersionBase64: string;
}
