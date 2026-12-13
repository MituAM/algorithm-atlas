import { describe, expect, it } from 'vitest';
import { formatDistance, formatDuration, formatMinutes, formatMs } from './format';

describe('formatting', () => {
  it('formats distances', () => {
    expect(formatDistance(840)).toBe('840 m');
    expect(formatDistance(4321)).toBe('4.32 km');
    expect(formatDistance(15_440)).toBe('15.4 km');
    expect(formatDistance(Infinity)).toBe('–');
  });

  it('formats durations', () => {
    expect(formatDuration(42)).toBe('42 s');
    expect(formatDuration(17 * 60 + 10)).toBe('17 min');
    expect(formatDuration(3 * 3600 + 5 * 60)).toBe('3 h 5 min');
  });

  it('formats runtimes', () => {
    expect(formatMs(0.04)).toBe('<0.1 ms');
    expect(formatMs(3.456)).toBe('3.46 ms');
    expect(formatMs(25.31)).toBe('25.3 ms');
  });

  it('formats minutes with a decimal', () => {
    expect(formatMinutes(611)).toBe('10.2 min');
    expect(formatMinutes(Infinity)).toBe('–');
  });
});
