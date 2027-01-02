import { describe, expect, it } from 'vitest';
import { crossSiteHintKey, isCrossSiteUrl, siteKey } from '../src/web/site.js';

describe('site comparison', () => {
  it('treats subdomains under the same registrable domain as same-site', () => {
    expect(siteKey('tabquay.m1x.moe')).toBe('m1x.moe');
    expect(siteKey('WEBTOOL.M1X.MOE.')).toBe('m1x.moe');
    expect(isCrossSiteUrl('https://tabquay.m1x.moe:12321', 'https://nginxwebui.m1x.moe')).toBe(false);
  });

  it('detects different registrable domains and schemes', () => {
    expect(isCrossSiteUrl('https://tabquay.m1x.moe:12321', 'https://nginxwebui.sock.moe')).toBe(true);
    expect(isCrossSiteUrl('https://tabquay.m1x.moe', 'http://nginxwebui.m1x.moe')).toBe(true);
  });

  it('ignores ports but separates IP hosts', () => {
    expect(isCrossSiteUrl('http://172.18.0.2:18090', 'http://172.18.0.2:18091')).toBe(false);
    expect(isCrossSiteUrl('http://172.18.0.2:18090', 'http://172.18.0.3:18090')).toBe(true);
  });

  it('builds a stable dismissal key from the tag and target origin', () => {
    expect(crossSiteHintKey('tag-1', 'https://nginxwebui.sock.moe/login?x=1')).toBe(
      'tag-1|https://nginxwebui.sock.moe',
    );
  });
});
