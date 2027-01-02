import { describe, expect, it } from 'vitest';
import { buildOnePanelSignature } from '../src/server/onepanel.js';
import {
  alertEventForTransition,
  classifyHttpStatus,
  describeContainerTag,
  resolveTagUrl,
} from '../src/server/status.js';

describe('onePanel signature', () => {
  it('uses the documented HMAC-SHA256 format', () => {
    expect(buildOnePanelSignature('test-key', '1700000000')).toBe(
      'cf0e65a8c596da92779958554b82306817e2dc5dbc208966fbc70da9d3dbbbba',
    );
  });
});

describe('resolveTagUrl', () => {
  const tag = {
    urlPrimary: 'http://inside.local',
    urlBackup: 'https://outside.example.com',
  };

  it('uses the primary URL on the primary line', () => {
    expect(resolveTagUrl(tag, 'primary')).toBe(tag.urlPrimary);
  });

  it('uses the backup URL on the backup line', () => {
    expect(resolveTagUrl(tag, 'backup')).toBe(tag.urlBackup);
  });

  it('falls back to the primary URL when no backup URL exists', () => {
    expect(resolveTagUrl({ urlPrimary: tag.urlPrimary, urlBackup: '' }, 'backup')).toBe(tag.urlPrimary);
  });
});

describe('classifyHttpStatus', () => {
  it('treats successful and redirect responses as reachable', () => {
    expect(classifyHttpStatus(200).state).toBe('up');
    expect(classifyHttpStatus(302).state).toBe('up');
  });

  it('treats auth-gated responses as reachable but needs login', () => {
    expect(classifyHttpStatus(401)).toMatchObject({ state: 'up', label: '需登录' });
    expect(classifyHttpStatus(403)).toMatchObject({ state: 'up', label: '需登录' });
  });

  it('warns on other 4xx responses and fails on 5xx', () => {
    expect(classifyHttpStatus(404).state).toBe('warn');
    expect(classifyHttpStatus(500).state).toBe('down');
  });
});

describe('alertEventForTransition', () => {
  it('reports failures, warnings and recoveries only for meaningful transitions', () => {
    expect(alertEventForTransition('up', 'down')).toBe('tag_down');
    expect(alertEventForTransition('up', 'warn')).toBe('tag_warning');
    expect(alertEventForTransition('down', 'up')).toBe('tag_recovered');
    expect(alertEventForTransition('warn', 'up')).toBe('tag_recovered');
    expect(alertEventForTransition('up', 'up')).toBeNull();
    expect(alertEventForTransition('unknown', 'up')).toBeNull();
    expect(alertEventForTransition('up', 'none')).toBeNull();
  });
});

describe('describeContainerTag', () => {
  it('reports unknown when the 1Panel source is unavailable', () => {
    const result = describeContainerTag(['nas'], new Map(), false, 'connection refused');
    expect(result.state).toBe('unknown');
    expect(result.detail).toBe('connection refused');
  });

  it('reports up when every bound container is running', () => {
    const result = describeContainerTag(
      ['nas', 'nas-db'],
      new Map([
        ['nas', 'running'],
        ['nas-db', 'running'],
      ]),
      true,
      null,
    );
    expect(result).toMatchObject({ state: 'up', label: '运行中' });
  });

  it('warns when only some bound containers are running', () => {
    const result = describeContainerTag(
      ['nas', 'nas-db'],
      new Map([
        ['nas', 'running'],
        ['nas-db', 'exited'],
      ]),
      true,
      null,
    );
    expect(result.state).toBe('warn');
    expect(result.label).toBe('部分运行');
  });

  it('reports down when every found container is stopped', () => {
    const result = describeContainerTag(
      ['nas'],
      new Map([['nas', 'exited']]),
      true,
      null,
    );
    expect(result).toMatchObject({ state: 'down', label: '已停止' });
  });

  it('reports the container as missing when it is not in the list', () => {
    const result = describeContainerTag(['missing'], new Map(), true, null);
    expect(result).toMatchObject({ state: 'unknown', label: '未找到容器' });
  });

  it('warns when only part of the configured containers can be found', () => {
    const result = describeContainerTag(
      ['nas', 'gone'],
      new Map([['nas', 'running']]),
      true,
      null,
    );
    expect(result).toMatchObject({ state: 'warn', label: '部分运行' });
    expect(result.detail).toContain('gone');
  });
});
