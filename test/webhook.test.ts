import { describe, expect, it } from 'vitest';
import {
  buildWebhookHeaders,
  parseWebhookHeaders,
  sendWebhook,
} from '../src/server/webhook.js';

describe('webhook helpers', () => {
  it('parses custom headers and rejects malformed or blocked headers', () => {
    expect(parseWebhookHeaders('X-Token: abc\nX-Other: 123')).toEqual({
      'X-Token': 'abc',
      'X-Other': '123',
    });
    expect(() => parseWebhookHeaders('bad line')).toThrow('格式');
    expect(() => parseWebhookHeaders('Host: example.com')).toThrow('不允许');
    expect(() => parseWebhookHeaders('Bad Name: value')).toThrow('名称无效');
  });

  it('adds JSON defaults, custom headers and a Bearer token', () => {
    expect(
      buildWebhookHeaders({
        alertWebhookUrl: 'https://example.com/hook',
        alertWebhookToken: 'secret',
        alertWebhookHeaders: 'X-Webhook: yes',
      }),
    ).toMatchObject({
      'Content-Type': 'application/json',
      'User-Agent': 'TabQuay/2.0',
      'X-Webhook': 'yes',
      Authorization: 'Bearer secret',
    });
  });

  it('reports a missing URL without making a request', async () => {
    const result = await sendWebhook(
      { alertWebhookUrl: '', alertWebhookToken: '', alertWebhookHeaders: '' },
      { event: 'test' },
    );
    expect(result).toMatchObject({ ok: false, error: '未配置 Webhook URL' });
  });
});
