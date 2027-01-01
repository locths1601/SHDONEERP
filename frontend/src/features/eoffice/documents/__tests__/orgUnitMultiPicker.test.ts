import { describe, expect, it } from 'vitest';
import { orderAsTree } from '../components/OrgUnitMultiPicker';

describe('OrgUnitMultiPicker — thứ tự cây', () => {
  it('cha trước con, thụt theo độ sâu; cha ngoài danh sách thì coi là gốc', () => {
    const tree = orderAsTree([
      { id: 'c', name: 'Tổ con', code: null, parentOrgUnitId: 'p' },
      { id: 'p', name: 'Phòng cha', code: null, parentOrgUnitId: null },
      { id: 'o', name: 'Phòng mồ côi', code: null, parentOrgUnitId: 'khong-co' },
    ]);
    expect(tree.map((t) => [t.option.id, t.depth])).toEqual([['p', 0], ['c', 1], ['o', 0]]);
  });
});
