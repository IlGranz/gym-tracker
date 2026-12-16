import { GymEmpty } from './GymMascot';
import Ionicons from '@expo/vector-icons/Ionicons';
import { memo, ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import { showAlert } from '../lib/alert';
import { fmtNum, fmtRest, parseNum } from '../lib/format';
import {
  addSet,
  addWarmupSet,
  addWorkoutItem,
  moveWorkoutItem,
  previousSets,
  previousWarmups,
  removeSet,
  removeWorkoutItem,
  setDone,
  updateSet,
  updateWorkoutItem,
  workoutItems,
  workoutSets,
} from '../lib/repo';
import { recheckRecordMark, setRecordMark, useRecordMark, type RecordMark } from '../lib/recordMarks';
import { setsVolume } from '../lib/stats';
import { C, getAppTheme, R, S, themed } from '../lib/theme';
import { onWorkoutDataChanged } from '../lib/workoutLive';
import type { RecordOrigin } from '../lib/recordMotion';
import type { SetRow, WorkoutItem } from '../lib/types';
import { ExercisePicker } from './ExercisePicker';
import { QButton, QCard, QCheck, QDeleteButton, QHalo, QPressable, QSheet, qFont, qText, useQ, type QViewRef } from 'quiete';
import { Button, UnfoldIn } from './ui';

export type SetCompletedInfo = {
  /** Where the tapped check was on screen, for the record banner's spark. */
  origin: RecordOrigin;
  set: SetRow;
  item: WorkoutItem;
  /** Exercise name of the next set still to do, or null when all are done. */
  nextLabel: string | null;
};

/** Glow strength behind a finished exercise card (Quiete's default is 1). */
const HALO_DONE = 1.3;

export type WorkoutStats = { done: number; total: number; volume: number };

/**
 * Editable list of exercises and sets of one workout. Every change is written
 * to the database immediately, so nothing is lost if the app is closed.
 * Used both for the live workout and for editing a past one.
 */
export function WorkoutEditor({
  workoutId,
  onSetCompleted,
  header,
  footer,
  onStats,
  trackRecords = false,
}: {
  workoutId: number;
  /** The live workout: completed sets that beat a record carry a medal (lib/recordMarks). */
  trackRecords?: boolean;
  onSetCompleted?: (info: SetCompletedInfo) => void;
  header?: (stats: WorkoutStats) => ReactNode;
  footer?: ReactNode;
  /** Called whenever the count of done / total sets changes. */
  onStats?: (stats: WorkoutStats) => void;
}) {
  const load = useCallback(() => ({ items: workoutItems(workoutId), sets: workoutSets(workoutId) }), [workoutId]);
  const [{ items, sets }, setData] = useState(load);
  const reload = useCallback(() => setData(load()), [load]);
  const [pickerOpen, setPickerOpen] = useState(false);

  // Sets completed from the notification while the app was in the background.
  useEffect(() => onWorkoutDataChanged(reload), [reload]);

  // Last time's sets of each exercise, shown as hints: working sets and warm-ups apart.
  // Read again only when the exercises change, not after every set.
  const exerciseKey = items.map((it) => it.exercise_id).join(',');
  const previous = useMemo(() => {
    const map = new Map<number, Previous>();
    for (const id of exerciseKey ? exerciseKey.split(',').map(Number) : []) {
      if (!map.has(id)) map.set(id, { working: previousSets(id, workoutId), warmups: previousWarmups(id, workoutId) });
    }
    return map;
  }, [exerciseKey, workoutId]);

  // Warm-ups are logged but never counted.
  const working = sets.filter((s) => !s.warmup);
  const stats = {
    done: working.filter((s) => s.done).length,
    total: working.length,
    // Total volume lifted so far.
    volume: setsVolume(sets),
  };
  useEffect(() => {
    onStats?.({ done: stats.done, total: stats.total, volume: stats.volume });
  }, [stats.done, stats.total, stats.volume]); // eslint-disable-line react-hooks/exhaustive-deps

  // Callbacks passed to the memoized cards stay the same between renders and read
  // the latest props through this ref.
  const latest = useRef(onSetCompleted);
  useEffect(() => {
    latest.current = onSetCompleted;
  });

  const handleMove = useCallback(
    (itemId: number, dir: -1 | 1) => {
      moveWorkoutItem(workoutId, itemId, dir);
      reload();
    },
    [workoutId, reload],
  );

  const handleCompleted = useCallback(
    (set: SetRow, origin: RecordOrigin) => {
      // One read serves both the screen and the next set's name in the timer.
      const fresh = load();
      setData(fresh);
      const notify = latest.current;
      if (!notify) return;
      const item = fresh.items.find((i) => i.id === set.item_id);
      if (!item) return;
      const next = fresh.sets.find((s) => !s.done && !s.warmup);
      const nextItem = next ? fresh.items.find((i) => i.id === next.item_id) : undefined;
      notify({ set, item, origin, nextLabel: nextItem?.name ?? null });
    },
    [load],
  );

  return (
    <View style={{ gap: S[4] }}>
      {header?.(stats)}
      {items.length === 0 ? <GymEmpty variant="pose" pose="welcome" title="Nessun esercizio" text="Aggiungi il primo qui sotto." /> : null}
      {items.map((item, i) => (
        <ExerciseCard
          key={item.id}
          item={item}
          sets={sets.filter((s) => s.item_id === item.id)}
          previous={previous.get(item.exercise_id) ?? NO_PREVIOUS}
          canMoveUp={i > 0}
          canMoveDown={i < items.length - 1}
          onMove={handleMove}
          onChanged={reload}
          onCompleted={handleCompleted}
          trackRecords={trackRecords}
        />
      ))}
      <Button title="Aggiungi esercizio" icon="add" variant="secondary" onPress={() => setPickerOpen(true)} />
      {footer}
      <ExercisePicker
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onPick={(id) => {
          addWorkoutItem(workoutId, id);
          setPickerOpen(false);
          reload();
        }}
      />
    </View>
  );
}

type Previous = { working: SetRow[]; warmups: SetRow[] };
const NO_PREVIOUS: Previous = { working: [], warmups: [] };

/** True when two flat rows from the database hold the same values. */
function sameRow<T extends object>(a: T, b: T): boolean {
  if (a === b) return true;
  const keys = Object.keys(a) as (keyof T)[];
  return keys.length === Object.keys(b).length && keys.every((k) => a[k] === b[k]);
}

function sameRows<T extends object>(a: T[], b: T[]): boolean {
  return a === b || (a.length === b.length && a.every((row, i) => sameRow(row, b[i])));
}

type ExerciseCardProps = {
  item: WorkoutItem;
  sets: SetRow[];
  previous: Previous;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMove: (itemId: number, dir: -1 | 1) => void;
  onChanged: () => void;
  onCompleted: (set: SetRow, origin: RecordOrigin) => void;
  trackRecords: boolean;
};

/**
 * Every reload reads new row objects: a card renders again only when its own
 * exercise or sets changed, not when a set of another exercise did.
 */
const ExerciseCard = memo(
  ExerciseCardView,
  (a: ExerciseCardProps, b: ExerciseCardProps) =>
    sameRow(a.item, b.item) &&
    sameRows(a.sets, b.sets) &&
    a.previous === b.previous &&
    a.canMoveUp === b.canMoveUp &&
    a.canMoveDown === b.canMoveDown &&
    a.onMove === b.onMove &&
    a.onChanged === b.onChanged &&
    a.onCompleted === b.onCompleted &&
    a.trackRecords === b.trackRecords,
);

function ExerciseCardView({ item, sets, previous, canMoveUp, canMoveDown, onMove, onChanged, onCompleted, trackRecords }: ExerciseCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const { haptic } = useQ();
  // Sets already there when the card appeared; any other set was added on screen and unfolds.
  const [initialIds] = useState(() => new Set(sets.map((s) => s.id)));
  const working = sets.filter((s) => !s.warmup);
  const allDone = working.length > 0 && working.every((s) => s.done);
  // A finished exercise is an important completion: a firm haptic when it becomes finished
  // (not when the card first appears already finished). Quiete drops it if the record's
  // success, or the set's tap, just played.
  const wasDone = useRef(allDone);
  useEffect(() => {
    if (allDone && !wasDone.current) haptic('success');
    wasDone.current = allDone;
  }, [allDone, haptic]);

  const remove = () => {
    setMenuOpen(false);
    removeWorkoutItem(item.id);
    onChanged();
  };

  const changeRest = (delta: number) => {
    updateWorkoutItem(item.id, { rest_sec: Math.max(15, item.rest_sec + delta) });
    onChanged();
  };

  return (
    // A touch stronger than Quiete's default, so a finished exercise stands out in the list.
    <QHalo on={allDone} strength={HALO_DONE}>
      <QCard>
        <View style={styles.cardHeader}>
          <View style={{ flex: 1 }}>
            <View style={styles.nameRow}>
              <Text style={styles.exName}>{item.name}</Text>
              {allDone ? <Ionicons name="checkmark-circle" size={20} color={C.success} accessibilityLabel="Completato" /> : null}
            </View>
            <Text style={styles.target}>
              {item.target_rir ? `RIR ${item.target_rir} · ` : ''}Recupero {fmtRest(item.rest_sec)}
            </Text>
          </View>
          <Pressable onPress={() => { haptic('light'); setMenuOpen(true); }} hitSlop={8} style={styles.menuBtn} accessibilityRole="button" accessibilityLabel="Opzioni esercizio">
            <Ionicons name="ellipsis-horizontal" size={22} color={C.inkMuted} />
          </Pressable>
        </View>

        <QSheet
          visible={menuOpen}
          onClose={() => setMenuOpen(false)}
          label={item.name}
          pages={[
            <View key="menu" style={styles.sheet}>
              <View>
                <Text style={styles.sheetTitle}>{item.name}</Text>
                <Text style={styles.target}>Recupero {fmtRest(item.rest_sec)}</Text>
              </View>
              <View style={styles.sheetRow}>
                <View style={{ flex: 1 }}>
                  <QButton label="Su" small block variant="soft" disabled={!canMoveUp} onPress={() => onMove(item.id, -1)}
                    icon={(c) => <Ionicons name="arrow-up" size={20} color={c} />} />
                </View>
                <View style={{ flex: 1 }}>
                  <QButton label="Giù" small block variant="soft" disabled={!canMoveDown} onPress={() => onMove(item.id, 1)}
                    icon={(c) => <Ionicons name="arrow-down" size={20} color={c} />} />
                </View>
              </View>
              <QButton
                label="Aggiungi riscaldamento"
                small
                block
                variant="soft"
                icon={(c) => <Ionicons name="flame-outline" size={20} color={c} />}
                onPress={() => {
                  setMenuOpen(false);
                  addWarmupSet(item.id);
                  onChanged();
                }}
              />
              <View style={styles.sheetRow}>
                <View style={{ flex: 1 }}>
                  <QButton label="Rec −15s" small block variant="soft" onPress={() => changeRest(-15)} />
                </View>
                <View style={{ flex: 1 }}>
                  <QButton label="Rec +15s" small block variant="soft" onPress={() => changeRest(15)} />
                </View>
              </View>
              <View style={styles.sheetDelete}>
                <QDeleteButton label="Rimuovi" confirmLabel="Conferma" cancelLabel="Annulla" onConfirm={remove} />
              </View>
            </View>,
          ]}
        />

        <View style={styles.colHeader}>
          <Text style={[styles.colText, styles.cSet]}>SERIE</Text>
          <Text style={[styles.colText, styles.cPrev]}>PRECEDENTE</Text>
          <Text style={[styles.colText, styles.cKg]}>{item.bodyweight ? '+KG' : 'KG'}</Text>
          <Text style={[styles.colText, styles.cReps]}>REPS</Text>
          <Text style={[styles.colText, styles.cRir]}>RIR</Text>
          <View style={styles.cCheck} />
        </View>

        {sets.map((s, i) => {
          // Working sets are numbered 1..n after the warm-ups, and matched by that number
          // with last session's working sets; warm-ups with last session's warm-ups.
          const n = working.indexOf(s);
          const w = sets.filter((o) => o.warmup).indexOf(s);
          const joins = (o: SetRow | undefined) => s.done === 1 && o?.done === 1 && o.warmup === s.warmup;
          const row = (
          <SetRowView
            // Remount when the set is completed elsewhere (notification), so the
            // fields show the saved values.
            key={`${s.id}:${s.done_at ?? 0}`}
            set={s}
            number={n + 1}
            prev={s.warmup ? previous.warmups[w] : previous.working[n]}
            bodyweight={item.bodyweight === 1}
            // Done rows of the same kind next to each other form one highlighted block.
            joinTop={joins(sets[i - 1])}
            joinBottom={joins(sets[i + 1])}
            onChanged={onChanged}
            onCompleted={onCompleted}
            trackRecords={trackRecords}
          />
          );
          return initialIds.has(s.id) ? row : <UnfoldIn key={s.id}>{row}</UnfoldIn>;
        })}

        <View style={{ marginTop: S[2] }}>
          <QButton
            label="Aggiungi serie"
            small
            block
            variant="ghost"
            icon={(c) => <Ionicons name="add" size={20} color={c} />}
            onPress={() => {
              addSet(item.id);
              onChanged();
            }}
          />
        </View>
      </QCard>
    </QHalo>
  );
}

type SetRowProps = {
  set: SetRow;
  /** 1-based number among the working sets; unused for a warm-up. */
  number: number;
  prev: SetRow | undefined;
  bodyweight: boolean;
  joinTop: boolean;
  joinBottom: boolean;
  onChanged: () => void;
  onCompleted: (set: SetRow, origin: RecordOrigin) => void;
  trackRecords: boolean;
};

/** A row renders again only when its own set or neighbours changed. */
const SetRowView = memo(
  SetRowInner,
  (a: SetRowProps, b: SetRowProps) =>
    sameRow(a.set, b.set) &&
    a.number === b.number &&
    a.prev === b.prev &&
    a.bodyweight === b.bodyweight &&
    a.joinTop === b.joinTop &&
    a.joinBottom === b.joinBottom &&
    a.onChanged === b.onChanged &&
    a.onCompleted === b.onCompleted &&
    a.trackRecords === b.trackRecords,
);

function SetRowInner({ set, number, prev, bodyweight, joinTop, joinBottom, onChanged, onCompleted, trackRecords }: SetRowProps) {
  // Inputs keep their own text so partial values like "82," are not lost.
  const [weight, setWeight] = useState(fmtNum(set.weight));
  const [reps, setReps] = useState(set.reps == null ? '' : String(set.reps));
  const checkRef = useRef<QViewRef>(null);
  const [rir, setRir] = useState(fmtNum(set.rir));
  const done = set.done === 1;
  const { haptic } = useQ();
  const mark = useRecordMark(set.id);
  const medal = trackRecords && done && !set.warmup ? mark : undefined;

  const save = (w: string, r: string, ri: string) => {
    const repsNum = parseNum(r);
    updateSet(set.id, {
      weight: parseNum(w),
      reps: repsNum == null ? null : Math.round(repsNum),
      rir: parseNum(ri),
    });
    // A correction of a completed set: its medal follows the new values, without moving.
    if (trackRecords && done && !set.warmup) recheckRecordMark(set.id);
  };

  const toggle = () => {
    if (done) {
      setDone(set.id, false);
      if (trackRecords) setRecordMark(set.id, null);
      onChanged();
      return;
    }
    // Empty fields take last session's values, so repeating a set is one tap.
    const w = weight || fmtNum(prev?.weight);
    const r = reps || (prev?.reps != null ? String(prev.reps) : '');
    const ri = rir || fmtNum(prev?.rir);
    if (parseNum(r) == null) {
      showAlert('Mancano le ripetizioni', 'Inserisci quante ripetizioni hai fatto.');
      return;
    }
    setWeight(w);
    setReps(r);
    setRir(ri);
    save(w, r, ri);
    setDone(set.id, true);
    // Measure now: the row remounts once the set is done (its key has done_at).
    const origin: RecordOrigin = { rect: null };
    checkRef.current?.measureInWindow((x, y, width, height) => {
      origin.rect = width && height ? { x, y, width, height } : null;
    });
    onCompleted(set, origin);
  };

  // A long press on the number arms the delete (medium), as Quiete's delete button does.
  const confirmRemove = () => {
    haptic('medium');
    showAlert(set.warmup ? 'Eliminare il riscaldamento?' : 'Eliminare la serie?', undefined, [
      { text: 'Annulla', style: 'cancel' },
      {
        text: 'Elimina',
        style: 'destructive',
        onPress: () => {
          removeSet(set.id);
          onChanged();
        },
      },
    ]);
  };

  const prevText = prev
    ? `${prev.weight != null ? `${fmtNum(prev.weight)}×` : ''}${prev.reps ?? ''}${prev.rir != null ? ` @${fmtNum(prev.rir)}` : ''}`
    : '—';

  return (
    <View style={[styles.setRow, done && styles.setRowDone, joinTop && styles.joinTop, joinBottom && styles.joinBottom]}>
      <Pressable
        onLongPress={confirmRemove}
        style={styles.cSet}
        hitSlop={6}
        accessibilityLabel={set.warmup ? 'Riscaldamento' : medal ? `Serie ${number}, record personale` : `Serie ${number}`}
      >
        {medal ? (
          <RecordMedal number={number} mark={medal} />
        ) : (
          <Text style={[styles.setNum, set.warmup ? styles.warmupNum : null]}>{set.warmup ? 'W' : number}</Text>
        )}
      </Pressable>
      <Text style={[styles.prev, styles.cPrev]} numberOfLines={1}>
        {prevText}
      </Text>
      <TextInput
        style={[styles.input, styles.cKg, medal?.weight ? styles.goldValue : null]}
        value={weight}
        onChangeText={(t) => {
          setWeight(t);
          save(t, reps, rir);
        }}
        placeholder={prev?.weight != null ? fmtNum(prev.weight) : bodyweight ? 'PC' : 'kg'}
        placeholderTextColor={C.inkFaint}
        selectionColor={C.accentInk}
        cursorColor={C.accentInk}
        keyboardType="decimal-pad"
      />
      <TextInput
        style={[styles.input, styles.cReps]}
        value={reps}
        onChangeText={(t) => {
          setReps(t);
          save(weight, t, rir);
        }}
        placeholder={prev?.reps != null ? String(prev.reps) : '—'}
        placeholderTextColor={C.inkFaint}
        selectionColor={C.accentInk}
        cursorColor={C.accentInk}
        keyboardType="number-pad"
      />
      <TextInput
        style={[styles.input, styles.cRir]}
        value={rir}
        onChangeText={(t) => {
          setRir(t);
          save(weight, reps, t);
        }}
        placeholder={prev?.rir != null ? fmtNum(prev.rir) : '—'}
        placeholderTextColor={C.inkFaint}
        selectionColor={C.accentInk}
        cursorColor={C.accentInk}
        keyboardType="decimal-pad"
      />
      <View ref={checkRef} collapsable={false} style={styles.cCheck}>
        <QPressable
          onPress={toggle}
          accessibilityLabel={done ? 'Serie completata' : 'Completa la serie'}
          accessibilityRole="checkbox"
          style={styles.check}
        >
          <QCheck on={done} />
        </QPressable>
      </View>
    </View>
  );
}

/** The record's gold: the medal, its number and the weight that is the record. Fixed colors, the
 *  same in both themes; only the star follows the theme (its own image per theme, as in the banner). */
const GOLD = {
  medal: '#F3CF70',
  ink: '#543808',
  value: '#F9D77D',
  border: 'rgba(228,187,93,0.59)',
  shadow: '0 3px 5px rgba(0,0,0,0.4), inset 1px 1px 2px #FFF1AD, inset -1px -2px 3px rgba(171,101,27,0.6)',
};
const STARS = { gymYellow: require('../../assets/g1/star.png'), gymBlue: require('../../assets/g1/star-blue.png') };
/** Medals that already landed: a row drawn again (or remounted) does not bounce twice. */
const landed = new Set<number>();

/** B V3: the set number on a gold medal, with the theme's star. It lands with a small bounce
 *  when the set was just ticked (not after a correction, nor with reduced motion). */
function RecordMedal({ number, mark }: { number: number; mark: RecordMark }) {
  const { reduce } = useQ();
  const bounce = mark.reveal > 0 && !reduce && !landed.has(mark.reveal);
  const scale = useSharedValue(bounce ? 0.76 : 1);
  const star = useSharedValue(bounce ? 0 : 1);
  useEffect(() => {
    if (!bounce) return;
    landed.add(mark.reveal);
    const curve = Easing.bezier(0.15, 0.7, 0.25, 1);
    scale.value = withSequence(withTiming(1.09, { duration: 195, easing: curve }), withTiming(1, { duration: 105, easing: curve }));
    star.value = withDelay(130, withTiming(1, { duration: 240, easing: Easing.out(Easing.quad) }));
  }, [bounce, mark.reveal, scale, star]);
  const medalStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const starStyle = useAnimatedStyle(() => ({ opacity: star.value, transform: [{ scale: 0.75 + 0.25 * star.value }] }));
  return (
    <Animated.View style={[styles.medal, medalStyle]}>
      <Text style={styles.medalNum}>{number}</Text>
      <Animated.Image source={STARS[getAppTheme()]} fadeDuration={0} style={[styles.medalStar, starStyle]} />
    </Animated.View>
  );
}

const styles = themed(() => StyleSheet.create({
  cardHeader: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: S[2] },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: S[2] },
  exName: { ...qText.headline, ...qFont('700'), color: C.ink, flexShrink: 1 },
  target: { ...qText.caption, color: C.inkMuted, marginTop: 2 },
  menuBtn: { width: 44, height: 44, marginTop: -S[2], marginRight: -S[3], alignItems: 'center', justifyContent: 'center' },
  sheet: { gap: S[4], paddingBottom: S[2] },
  sheetTitle: { ...qText.title2, color: C.ink },
  sheetRow: { flexDirection: 'row', gap: S[4] },
  sheetDelete: { alignItems: 'center', marginTop: S[2] },
  colHeader: { flexDirection: 'row', alignItems: 'center', paddingVertical: S[1], gap: 6 },
  colText: { ...qText.label, fontSize: 11, letterSpacing: 0.2, color: C.inkMuted, textAlign: 'center' },
  // The row reaches a little past its content, so the done highlight does not end flush with the check.
  setRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: S[1], paddingHorizontal: 6, marginHorizontal: -6, gap: 6, borderRadius: R.md },
  setRowDone: { backgroundColor: C.accentSoft },
  // Square the corners that touch a neighbouring done row.
  joinTop: { borderTopLeftRadius: 0, borderTopRightRadius: 0 },
  joinBottom: { borderBottomLeftRadius: 0, borderBottomRightRadius: 0 },
  setNum: { ...qText.callout, ...qFont('700'), color: C.ink, textAlign: 'center' },
  // Warm-ups are marked "W" (warm-up), quieter than the working set numbers.
  warmupNum: { color: C.inkMuted },
  prev: { ...qText.caption, color: C.inkMuted, textAlign: 'center', fontVariant: ['tabular-nums'] },
  input: {
    ...qText.body,
    ...qFont('600'),
    color: C.ink,
    height: 40,
    paddingVertical: 0,
    paddingHorizontal: S[1],
    borderWidth: 1.5,
    borderColor: C.lineField,
    borderRadius: R.md,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  check: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cSet: { width: 32, alignItems: 'center' },
  medal: { width: 32, height: 32, borderRadius: 16, backgroundColor: GOLD.medal, alignItems: 'center', justifyContent: 'center', boxShadow: GOLD.shadow },
  medalNum: { ...qFont('800'), fontSize: 18, lineHeight: 22, color: GOLD.ink, fontVariant: ['tabular-nums'] },
  medalStar: { position: 'absolute', width: 21, height: 21, left: 15, top: 17 },
  goldValue: { ...qFont('800'), color: GOLD.value, borderColor: GOLD.border },
  cPrev: { flex: 1 },
  cKg: { width: 58 },
  cReps: { width: 50 },
  cRir: { width: 44 },
  cCheck: { width: 40 },
}));
