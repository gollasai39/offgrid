/**
 * Website target normalisation and validation.
 *
 * Users type anything from "Instagram.com" to "https://www.instagram.com/explore?x=1".
 * We store the registrable host without scheme, credentials, port, path, a
 * leading "www." or "m." prefix, or a trailing dot. Blocking a domain covers
 * its subdomains in every enforcement engine.
 */

export type DomainValidation =
  | { ok: true; domain: string }
  | { ok: false; reason: string };

const LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;
const TLD = /^(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/;
const STRIP_PREFIXES = ['www.', 'm.', 'mobile.'];

export function normalizeDomain(input: string): string {
  let s = (input ?? '').trim().toLowerCase();
  if (!s) return '';
  // Drop scheme.
  s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//, '');
  // Drop path, query, fragment.
  s = s.split(/[/?#]/)[0];
  // Drop credentials.
  const at = s.lastIndexOf('@');
  if (at !== -1) s = s.slice(at + 1);
  // Drop port.
  s = s.replace(/:\d*$/, '');
  // Drop wildcard and trailing dot.
  s = s.replace(/^\*\./, '').replace(/\.$/, '');
  for (const p of STRIP_PREFIXES) {
    if (s.startsWith(p) && s.split('.').length > 2) {
      s = s.slice(p.length);
      break;
    }
  }
  return s;
}

export function validateDomain(input: string): DomainValidation {
  const domain = normalizeDomain(input);
  if (!domain) return { ok: false, reason: 'Enter a website address.' };
  if (domain.length > 253) return { ok: false, reason: 'That address is too long.' };
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(domain)) {
    return { ok: false, reason: 'IP addresses are not supported. Enter a domain like example.com.' };
  }
  const labels = domain.split('.');
  if (labels.length < 2) return { ok: false, reason: 'Include the ending, like .com or .in.' };
  if (!labels.every((l) => LABEL.test(l))) {
    return { ok: false, reason: 'Use only letters, numbers, dots and hyphens.' };
  }
  if (!TLD.test(labels[labels.length - 1])) {
    return { ok: false, reason: 'That ending does not look like a real domain.' };
  }
  return { ok: true, domain };
}

/** Normalise, validate and de-duplicate a list. Returns accepted and rejected entries. */
export function normalizeDomainList(inputs: string[]): {
  domains: string[];
  invalid: { input: string; reason: string }[];
  duplicates: string[];
} {
  const seen = new Set<string>();
  const domains: string[] = [];
  const invalid: { input: string; reason: string }[] = [];
  const duplicates: string[] = [];
  for (const input of inputs) {
    const v = validateDomain(input);
    if (!v.ok) {
      invalid.push({ input, reason: v.reason });
      continue;
    }
    if (seen.has(v.domain)) {
      duplicates.push(v.domain);
      continue;
    }
    seen.add(v.domain);
    domains.push(v.domain);
  }
  return { domains, invalid, duplicates };
}

/** True when `host` is `domain` or one of its subdomains. */
export function domainMatches(domain: string, host: string): boolean {
  const h = normalizeDomain(host);
  return h === domain || h.endsWith(`.${domain}`);
}

export const SUGGESTED_WEBSITES = [
  'instagram.com',
  'youtube.com',
  'facebook.com',
  'reddit.com',
  'x.com',
  'tiktok.com',
  'netflix.com',
  'linkedin.com',
  'amazon.in',
  'flipkart.com',
  'hotstar.com',
  'snapchat.com',
];
