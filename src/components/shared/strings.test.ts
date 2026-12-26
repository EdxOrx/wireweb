import { describe, expect, it } from 'vitest';
import { DEFAULT_STRINGS, resolveStrings } from './strings.js';
import { formatDay, formatTime } from './utils.js';

describe('resolveStrings', () => {
  it('keeps the defaults for missing and undefined texts', () => {
    const strings = resolveStrings({ send: 'Enviar', online: undefined });
    expect(strings).toEqual({ ...DEFAULT_STRINGS, send: 'Enviar' });
  });

  it('keeps empty texts, which hide things like the subtitle', () => {
    expect(resolveStrings({ subtitle: '' }).subtitle).toBe('');
  });
});

describe('dates', () => {
  const now = new Date(2026, 9, 7, 15, 30).getTime();
  const strings = resolveStrings({ today: 'Hoy', yesterday: 'Ayer' });

  it('uses the given strings and locale for days', () => {
    expect(formatDay(now, strings, 'es', now)).toBe('Hoy');
    expect(formatDay(new Date(2026, 9, 6).getTime(), strings, 'es', now)).toBe('Ayer');
    expect(formatDay(new Date(2026, 9, 5).getTime(), strings, 'es', now)).toMatch(/^lunes/);
  });

  it('uses the given locale for times', () => {
    expect(formatTime(now, 'es-ES')).toBe('15:30');
    expect(formatTime(now, 'en-US')).toMatch(/^03:30\sPM$/);
  });
});
