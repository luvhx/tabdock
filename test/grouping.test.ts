import { describe, expect, it } from 'vitest';
import type { Tag } from '../src/web/types.js';
import { groupTags } from '../src/web/utils.js';

function tag(id: string, group: string): Tag {
  return {
    id,
    name: id,
    group,
    iconUrl: '',
    urlPrimary: 'http://192.168.1.10',
    urlBackup: '',
    statusMode: 'none',
    containers: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

describe('groupTags', () => {
  it('returns no groups for an empty tab list', () => {
    expect(groupTags([])).toEqual([]);
  });

  it('keeps the old flat list when no group is configured', () => {
    const tabs = [tag('a', ''), tag('b', '')];
    expect(groupTags(tabs)).toEqual([{ title: null, tags: tabs }]);
  });

  it('groups by first appearance and puts ungrouped tags last', () => {
    const a = tag('a', '家庭服务');
    const b = tag('b', '网络');
    const c = tag('c', '家庭服务');
    const d = tag('d', '');
    const groups = groupTags([a, b, c, d]);

    expect(groups.map((group) => group.title)).toEqual(['家庭服务', '网络', '未分组']);
    expect(groups[0]?.tags.map((item) => item.id)).toEqual(['a', 'c']);
    expect(groups[2]?.tags.map((item) => item.id)).toEqual(['d']);
  });

  it('does not show an ungrouped heading when every tag has a group', () => {
    const groups = groupTags([tag('a', '网络'), tag('b', '家庭服务')]);
    expect(groups).toHaveLength(2);
    expect(groups.every((group) => group.title !== null)).toBe(true);
  });
});
