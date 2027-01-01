import { describe, expect, it } from 'vitest';
import type { Group, Tag } from '../src/web/types.js';
import { groupTags } from '../src/web/utils.js';

function tag(id: string, groupId: string | null): Tag {
  return {
    id,
    name: id,
    groupId,
    iconUrl: '',
    urlPrimary: 'http://192.168.1.10',
    urlBackup: '',
    statusMode: 'none',
    containers: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

const home: Group = { id: 'home', name: '家庭服务' };
const network: Group = { id: 'network', name: '网络' };

describe('groupTags', () => {
  it('returns no groups for an empty tab list', () => {
    expect(groupTags([], [home])).toEqual([]);
  });

  it('keeps the flat list when no groups are configured', () => {
    const tabs = [tag('a', null), tag('b', null)];
    expect(groupTags(tabs)).toEqual([{ id: null, title: null, tags: tabs }]);
  });

  it('uses configured group order and puts ungrouped tags last', () => {
    const a = tag('a', 'home');
    const b = tag('b', 'network');
    const c = tag('c', 'home');
    const d = tag('d', null);
    const groups = groupTags([a, b, c, d], [network, home]);

    expect(groups.map((group) => group.title)).toEqual(['网络', '家庭服务', '未分组']);
    expect(groups.map((group) => group.id)).toEqual(['network', 'home', null]);
    expect(groups[1]?.tags.map((item) => item.id)).toEqual(['a', 'c']);
    expect(groups[2]?.tags.map((item) => item.id)).toEqual(['d']);
  });

  it('omits empty groups and does not show an ungrouped heading without visible groups', () => {
    const empty = { id: 'empty', name: '空分组' };
    const groups = groupTags([tag('a', 'home')], [empty, home]);
    expect(groups.map((group) => group.title)).toEqual(['家庭服务']);
    expect(groupTags([tag('a', null)], [empty])).toEqual([
      { id: null, title: null, tags: [tag('a', null)] },
    ]);
  });

  it('treats references to unknown groups as ungrouped', () => {
    const groups = groupTags([tag('a', 'missing')], [home]);
    expect(groups).toEqual([{ id: null, title: null, tags: [tag('a', 'missing')] }]);
  });

  it('does not show an ungrouped heading when every tag has a group', () => {
    const groups = groupTags([tag('a', 'network'), tag('b', 'home')], [home, network]);
    expect(groups).toHaveLength(2);
    expect(groups.every((group) => group.title !== null)).toBe(true);
  });
});
