import { domainMatches, normalizeDomain, normalizeDomainList, validateDomain } from '../src/core/domains';

describe('Website selection', () => {
  test.each([
    ['instagram.com', 'instagram.com'],
    ['Instagram.COM', 'instagram.com'],
    ['https://www.youtube.com/watch?v=abc', 'youtube.com'],
    ['http://user:pw@m.facebook.com:8080/path', 'facebook.com'],
    ['reddit.com.', 'reddit.com'],
    ['*.x.com', 'x.com'],
    ['  news.ycombinator.com  ', 'news.ycombinator.com'],
    ['www.bbc.co.uk', 'bbc.co.uk'],
  ])('normalises %s -> %s', (input, expected) => {
    expect(normalizeDomain(input)).toBe(expected);
  });

  test.each(['', 'localhost', 'not a domain', '192.168.1.1', 'exa_mple.com', '-bad.com', 'foo.c'])(
    'rejects %p',
    (input) => {
      expect(validateDomain(input).ok).toBe(false);
    },
  );

  test('detects duplicates after normalisation', () => {
    const r = normalizeDomainList(['instagram.com', 'https://www.instagram.com/', 'youtube.com', 'bad domain']);
    expect(r.domains).toEqual(['instagram.com', 'youtube.com']);
    expect(r.duplicates).toEqual(['instagram.com']);
    expect(r.invalid).toHaveLength(1);
  });

  test('matches subdomains', () => {
    expect(domainMatches('youtube.com', 'music.youtube.com')).toBe(true);
    expect(domainMatches('youtube.com', 'notyoutube.com')).toBe(false);
  });
});
