import { describe, expect, it } from 'vitest';
import type { OrgUnitTreeItem } from '@/types/organization';
import {
  buildOrgChartSvg,
  buildOrgUnitsCsv,
  computeMatchedAndAncestorSets,
  computeReportingChainIds,
  enrichOrgTree,
} from '../components/orgChartUtils';

function makeUnit(
  overrides: Partial<OrgUnitTreeItem> & Pick<OrgUnitTreeItem, 'id' | 'code' | 'name'>
): OrgUnitTreeItem {
  return {
    legalEntityId: 'le-1',
    legalEntityName: 'SHD Corp',
    parentOrgUnitId: null,
    shortName: null,
    orgUnitType: 'Department',
    description: null,
    sortOrder: 10,
    businessUnitId: null,
    businessUnitName: null,
    leaderName: 'Nguyễn Văn A',
    status: 'Active',
    effectiveFrom: '2025-01-01',
    effectiveTo: null,
    createdAtUtc: '2025-01-01T00:00:00Z',
    level: 0,
    hierarchyPath: '/root',
    childCount: 0,
    activeEmployeeCount: 0,
    children: [],
    ...overrides,
  };
}

describe('orgChartUtils', () => {
  const sampleTree: OrgUnitTreeItem[] = [
    makeUnit({
      id: 'root',
      code: 'DIV-OPS',
      name: 'Khối Vận hành',
      orgUnitType: 'Division',
      level: 0,
      activeEmployeeCount: 2,
      children: [
        makeUnit({
          id: 'dept-1',
          code: 'DEPT-IT',
          name: 'Phòng Công nghệ',
          parentOrgUnitId: 'root',
          level: 1,
          activeEmployeeCount: 3,
          leaderName: null,
          children: [
            makeUnit({
              id: 'team-1',
              code: 'TEAM-FE',
              name: 'Nhóm Frontend',
              orgUnitType: 'Team',
              parentOrgUnitId: 'dept-1',
              level: 2,
              activeEmployeeCount: 5,
            }),
            makeUnit({
              id: 'team-2',
              code: 'TEAM-BE',
              name: 'Nhóm Backend',
              orgUnitType: 'Team',
              parentOrgUnitId: 'dept-1',
              level: 2,
              activeEmployeeCount: 7,
            }),
            makeUnit({
              id: 'team-3',
              code: 'TEAM-QA',
              name: 'Nhóm QA',
              orgUnitType: 'Team',
              parentOrgUnitId: 'dept-1',
              level: 2,
              activeEmployeeCount: 4,
            }),
          ],
        }),
        makeUnit({
          id: 'dept-2',
          code: 'DEPT-HR',
          name: 'Phòng Nhân sự',
          parentOrgUnitId: 'root',
          level: 1,
          activeEmployeeCount: 6,
        }),
      ],
    }),
  ];

  it('computes leaf flags, allChildrenAreLeaves, and roll-up headcount accurately', () => {
    const enriched = enrichOrgTree(sampleTree);
    const root = enriched[0];
    expect(root.subtreeEmployeeCount).toBe(27);
    expect(root.isLeaf).toBe(false);
    expect(root.allChildrenAreLeaves).toBe(false);

    const deptIt = root.children[0];
    expect(deptIt.id).toBe('dept-1');
    expect(deptIt.allChildrenAreLeaves).toBe(true);
    expect(deptIt.isMissingLeader).toBe(true);
    expect(deptIt.subtreeEmployeeCount).toBe(19);
  });

  it('computes reporting chain (ancestors + self + direct children)', () => {
    const enriched = enrichOrgTree(sampleTree);
    const chain = computeReportingChainIds(enriched, 'dept-1');
    expect(Array.from(chain).sort()).toEqual(['dept-1', 'root', 'team-1', 'team-2', 'team-3']);
  });

  it('returns deterministic matchedOrderedIds for search match stepping', () => {
    const enriched = enrichOrgTree(sampleTree);
    const { matchedOrderedIds, ancestorIds } = computeMatchedAndAncestorSets(
      enriched,
      'nhom',
      'all'
    );
    expect(matchedOrderedIds).toEqual(['team-2', 'team-1', 'team-3']);
    expect(ancestorIds.has('root')).toBe(true);
    expect(ancestorIds.has('dept-1')).toBe(true);
  });

  it('builds valid UTF-8 BOM CSV and XML-safe SVG exports', () => {
    const enriched = enrichOrgTree(sampleTree);
    const csv = buildOrgUnitsCsv(enriched);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('DEPT-IT');
    expect(csv).toContain('Khối Vận hành');

    const svg = buildOrgChartSvg(enriched, new Set(['dept-1']), 'Sơ đồ SHD & Partners');
    expect(svg).toContain('<svg ');
    expect(svg).toContain('Sơ đồ SHD &amp; Partners');
    expect(svg).toContain('+3 ĐV');
  });
});
