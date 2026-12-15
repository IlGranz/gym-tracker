import { freshDb, local, logWorkout } from '../../../test/helpers';
import { db } from '../db';
import { setSetting, updateSet, workoutSets } from '../repo';
import { resendAll, SETTING_URL, syncPending } from '../sheets';
import { setsVolume } from '../stats';

/** A fake Apps Script: answers ok after `hold` resolves, and records each request body. */
function fakeScript() {
  const calls: { action: string; ops?: { ids: number[]; rows: unknown[][]; replace?: boolean }[] }[] = [];
  let active = 0;
  let maxActive = 0;
  const pending: (() => void)[] = [];
  global.fetch = jest.fn(async (_url: unknown, init?: { body?: unknown }) => {
    calls.push(JSON.parse(String(init?.body)));
    active++;
    maxActive = Math.max(maxActive, active);
    await new Promise<void>((resolve) => pending.push(resolve));
    active--;
    return { text: async () => JSON.stringify({ ok: true }) } as Response;
  }) as typeof fetch;
  return {
    calls,
    maxActive: () => maxActive,
    /** Resolves once a request is on its way. */
    sent: async () => {
      while (pending.length === 0) await Promise.resolve();
    },
    /** Lets the oldest request waiting for an answer finish. */
    answer: async () => {
      while (pending.length === 0) await Promise.resolve();
      pending.shift()!();
    },
  };
}

const synced = (wid: number) => db.getFirstSync<{ synced: number }>('SELECT synced FROM workouts WHERE id = ?', wid)!.synced;

beforeEach(() => {
  freshDb();
  setSetting(SETTING_URL, 'https://script.example/exec');
});

describe('syncPending', () => {
  it('sends unsynced workouts and marks them synced', async () => {
    const script = fakeScript();
    const wid = logWorkout(local(2026, 12, 7), [{ exercise: 'Panca piana', sets: [{ weight: 80, reps: 5 }] }]);
    const sync = syncPending();
    await script.answer();
    await sync;
    expect(script.calls[0].ops![0].ids).toEqual([wid]);
    expect(synced(wid)).toBe(1);
  });

  it('keeps a workout unsynced when it changes while being sent', async () => {
    const script = fakeScript();
    const wid = logWorkout(local(2026, 12, 7), [{ exercise: 'Panca piana', sets: [{ weight: 80, reps: 5 }] }]);
    const sync = syncPending();
    await script.sent();
    updateSet(workoutSets(wid)[0].id, { weight: 85, reps: 5, rir: null });
    await script.answer();
    await sync;
    expect(synced(wid)).toBe(0);
  });

  it('shares the sync already running', async () => {
    const script = fakeScript();
    logWorkout(local(2026, 12, 7), [{ exercise: 'Panca piana', sets: [{ weight: 80, reps: 5 }] }]);
    const a = syncPending();
    expect(syncPending()).toBe(a);
    await script.answer();
    await a;
    expect(script.calls).toHaveLength(1);
  });
});

describe('resendAll', () => {
  it('waits for the sync in progress instead of running beside it', async () => {
    const script = fakeScript();
    logWorkout(local(2026, 12, 7), [{ exercise: 'Panca piana', sets: [{ weight: 80, reps: 5 }] }]);
    const a = syncPending();
    const b = resendAll();
    await script.answer();
    await a;
    await script.answer();
    await b;
    expect(script.maxActive()).toBe(1);
    expect(script.calls.map((c) => c.ops![0].replace)).toEqual([false, true]);
  });

  it('still runs after a failed sync', async () => {
    global.fetch = jest.fn(async () => ({ text: async () => 'not json' }) as Response) as typeof fetch;
    logWorkout(local(2026, 12, 7), [{ exercise: 'Panca piana', sets: [{ weight: 80, reps: 5 }] }]);
    const a = syncPending();
    const b = resendAll();
    await expect(a).rejects.toThrow('Risposta non valida');
    await expect(b).rejects.toThrow('Risposta non valida');
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });
});

describe('setsVolume', () => {
  it('counts completed working sets only', () => {
    expect(
      setsVolume([
        { weight: 80, reps: 5, done: 1, warmup: 0 },
        { weight: 40, reps: 10, done: 1, warmup: 1 },
        { weight: 80, reps: 5, done: 0, warmup: 0 },
        { weight: null, reps: 8, done: 1, warmup: 0 },
      ]),
    ).toBe(400);
  });
});
