const INJECTION_PATTERNS = [
  'ignore previous',
  'ignore all previous',
  'ignore the above',
  'disregard',
  'system prompt',
  'you are now',
  'new instructions',
  'developer message',
  'reveal your',
  'do not follow',
  'override',
];

const EXTERNAL_INJECTION_PATTERNS = [...INJECTION_PATTERNS, 'act as '];

export function cleanControlText(value: unknown, max = 300): string {
  const raw = String(value == null ? '' : value);
  const cleaned = raw
    .split('')
    .map((c) => (c.charCodeAt(0) < 32 ? ' ' : c))
    .join('');
  return cleaned.split(' ').filter(Boolean).join(' ').trim().slice(0, max);
}

export function hasPromptInjection(text: string): boolean {
  const lower = text.toLowerCase();
  return INJECTION_PATTERNS.some((p) => lower.includes(p));
}

export function sanitizeExternalResearchText(
  text: unknown,
  max = 300
): { text: string; flagged: boolean } {
  const s = String(text == null ? '' : text)
    .split('<')
    .join(' ')
    .split('>')
    .join(' ')
    .replace(/[\r\n]+/g, ' ');
  const low = s.toLowerCase();
  for (const pat of EXTERNAL_INJECTION_PATTERNS) {
    if (low.includes(pat)) {
      return { text: '[removed: suspected prompt injection]', flagged: true };
    }
  }
  return {
    text: s.split(' ').filter(Boolean).join(' ').slice(0, max),
    flagged: false,
  };
}

export function isValidHttpsExternalUrl(url: string | null | undefined): boolean {
  const u = String(url || '').trim();
  if (!u.startsWith('https://')) return false;
  const host = u.slice(8).split('/')[0].split(':')[0].toLowerCase();
  if (!host || !host.includes('.') || host === 'localhost') return false;
  const badSuffixes = ['.local', '.internal', '.localdomain', '.lan'];
  if (badSuffixes.some((sfx) => host.endsWith(sfx))) return false;
  const parts = host.split('.');
  const allNumeric = parts.every((p) => p !== '' && !Number.isNaN(Number(p)));
  return !allNumeric;
}

export function escapeHtml(s: unknown): string {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
