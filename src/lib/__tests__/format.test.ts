import { local } from '../../../test/helpers';
import {
  dateKey,
  fmtAgo,
  fmtClock,
  fmtDuration,
  fmtNum,
  fmtRest,
  fmtSet,
  fmtShortDate,
  fmtVolume,
  parseNum,
} from '../format';

describe('fmtNum', () => {
  it('drops trailing zeros and rounds to two decimals', () => {
    expect(fmtNum(80)).toBe('80');
    expect(fmtNum(82.5)).toBe('82.5');
    expect(fmtNum(2 / 3)).toBe('0.67');
  });

  it('returns an empty string for missing values', () => {
    expect(fmtNum(null)).toBe('');
    expect(fmtNum(undefined)).toBe('');
  });
});

describe('parseNum', () => {
  it('accepts both decimal separators', () => {
    expect(parseNum('82.5')).toBe(82.5);
    expect(parseNum('82,5')).toBe(82.5);
    expect(parseNum(' 100 ')).toBe(100);
  });

  it('returns null for empty or invalid input', () => {
    expect(parseNum('')).toBeNull();
    expect(parseNum('   ')).toBeNull();
    expect(parseNum('abc')).toBeNull();
    expect(parseNum('1,2,3')).toBeNull();
  });
});

describe('clock and durations', () => {
  it('formats countdowns', () => {
    expect(fmtClock(0)).toBe('0:00');
    expect(fmtClock(65)).toBe('1:05');
    expect(fmtClock(750)).toBe('12:30');
    expect(fmtClock(3723)).toBe('1:02:03');
    expect(fmtClock(-5)).toBe('0:00');
  });

  it('formats workout durations', () => {
    expect(fmtDuration(52 * 60000)).toBe('52 min');
    expect(fmtDuration(65 * 60000)).toBe('1 h 05 min');
    expect(fmtDuration(-1000)).toBe('0 min');
  });

  it('formats rest times', () => {
    expect(fmtRest(45)).toBe('45 s');
    expect(fmtRest(120)).toBe('2 min');
    expect(fmtRest(105)).toBe('1 min 45 s');
  });
});

describe('fmtVolume', () => {
  it('switches to tonnes from 1000 kg', () => {
    expect(fmtVolume(850.4)).toBe('850 kg');
    expect(fmtVolume(999)).toBe('999 kg');
    expect(fmtVolume(1000)).toBe('1 t');
    expect(fmtVolume(4230)).toBe('4.2 t');
  });
});

describe('fmtSet', () => {
  it('shows weight, reps and RIR when present', () => {
    expect(fmtSet(82.5, 3, 0)).toBe('82.5 × 3 @0');
    expect(fmtSet(100, 5, null)).toBe('100 × 5');
  });

  it('leaves out a zero or missing weight (body-weight sets)', () => {
    expect(fmtSet(0, 10, 2)).toBe('10 @2');
    expect(fmtSet(null, 8, null)).toBe('8');
  });

  it('shows a dash when reps are missing', () => {
    expect(fmtSet(60, null, null)).toBe('60 × —');
  });
});

describe('dates', () => {
  it('builds local date keys', () => {
    expect(dateKey(local(2026, 3, 7))).toBe('2026-03-07');
    expect(dateKey(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31');
  });

  it('writes short Italian dates', () => {
    // 7 December 2026 is a Monday.
    expect(fmtShortDate(local(2026, 12, 7))).toBe('lun 7 dic');
  });

  describe('fmtAgo', () => {
    beforeEach(() => {
      jest.useFakeTimers({ now: local(2026, 12, 14, 9, 0) });
    });
    afterEach(() => {
      jest.useRealTimers();
    });

    it('counts calendar days, not 24-hour periods', () => {
      expect(fmtAgo(local(2026, 12, 14, 7, 0))).toBe('oggi');
      expect(fmtAgo(local(2026, 12, 13, 23, 0))).toBe('ieri');
      expect(fmtAgo(local(2026, 12, 11, 20, 0))).toBe('3 giorni fa');
    });

    it('treats future times as today', () => {
      expect(fmtAgo(local(2026, 12, 15))).toBe('oggi');
    });
  });
});
