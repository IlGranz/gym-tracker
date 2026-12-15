import Ionicons from '@expo/vector-icons/Ionicons';
import { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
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
import { C, clay, clayInset, R, S, themed } from '../lib/theme';
import { onWorkoutDataChanged } from '../lib/workoutLive';
import type { RecordOrigin } from '../lib/recordMotion';
import type { SetRow, WorkoutItem } from '../lib/types';
import { ExercisePicker } from './ExercisePicker';
import { QButton, QCard, QClayInset, QDeleteButton, QHalo, QPressable, QSheet, QUnfold, qFont, qText, useQ, type QViewRef } from 'quiete';
import { Button } from './ui';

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
}: {
  workoutId: number;
  onSetCompleted?: (info: SetCompletedInfo) => void;
  header?: (stats: WorkoutStats) => ReactNode;
  footer?: ReactNode;
  /** Called whenever the count of done / total sets changes. */
  onStats?: (stats: WorkoutStats) => void;
}) {
  const load = () => ({ items: workoutItems(workoutId), sets: workoutSets(workoutId) });
  const [{ items, sets }, setData] = useState(load);
  const reload = () => setData(load());
  const [pickerOpen, setPickerOpen] = useState(false);

  // Sets completed from the notification while the app was in the background.
  useEffect(
    () => onWorkoutDataChanged(() => setData({ items: workoutItems(workoutId), sets: workoutSets(workoutId) })),
    [workoutId],
  );

  // Last time's sets of each exercise, shown as hints: working sets and warm-ups apart.
  const previous = useMemo(() => {
    const map = new Map<number, { working: SetRow[]; warmups: SetRow[] }>();
    for (const it of items) {
      if (!map.has(it.exercise_id)) {
        map.set(it.exercise_id, {
          working: previousSets(it.exercise_id, workoutId),
          warmups: previousWarmups(it.exercise_id, workoutId),
        });
      }
    }
    return map;
  }, [items, workoutId]);

  // Warm-ups are logged but never counted.
  const working = sets.filter((s) => !s.warmup);
  const stats = {
    done: working.filter((s) => s.done).length,
    total: working.length,
    // Total volume lifted so far: weight x reps of the completed sets.
    volume: working.reduce((sum, s) => (s.done ? sum + (s.weight ?? 0) * (s.reps ?? 0) : sum), 0),
  };
  useEffect(() => {
    onStats?.({ done: stats.done, total: stats.total, volume: stats.volume });
  }, [stats.done, stats.total, stats.volume]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleCompleted = (set: SetRow, item: WorkoutItem, origin: RecordOrigin) => {
    reload();
    if (!onSetCompleted) return;
    // Find the next working set still to do, in workout order, to name it in the timer.
    const fresh = workoutSets(workoutId);
    const next = fresh.find((s) => !s.done && !s.warmup);
    const nextItem = next ? items.find((i) => i.id === next.item_id) : undefined;
    onSetCompleted({ set, item, origin, nextLabel: nextItem?.name ?? null });
  };

  return (
    <View style={{ gap: S[4] }}>
      {header?.(stats)}
      {items.map((item, i) => (
        <ExerciseCard
          key={item.id}
          item={item}
          sets={sets.filter((s) => s.item_id === item.id)}
          previous={previous.get(item.exercise_id) ?? { working: [], warmups: [] }}
          canMoveUp={i > 0}
          canMoveDown={i < items.length - 1}
          onMove={(dir) => {
            moveWorkoutItem(workoutId, item.id, dir);
            reload();
          }}
          onChanged={reload}
          onCompleted={(s, origin) => handleCompleted(s, item, origin)}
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


function ExerciseCard({
  item,
  sets,
  previous,
  canMoveUp,
  canMoveDown,
  onMove,
  onChanged,
  onCompleted,
}: {
  item: WorkoutItem;
  sets: SetRow[];
  previous: { working: SetRow[]; warmups: SetRow[] };
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMove: (dir: -1 | 1) => void;
  onChanged: () => void;
  onCompleted: (set: SetRow, origin: RecordOrigin) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const { haptic } = useQ();
  // Sets already there when the card appeared; any other set was added on screen and unfolds.
  const [initialIds] = useState(() => new Set(sets.map((s) => s.id)));
  const working = sets.filter((s) => !s.warmup);
  const allDone = working.length > 0 && working.every((s) => s.done);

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
                  <QButton label="Su" small block variant="soft" disabled={!canMoveUp} onPress={() => onMove(-1)}
                    icon={(c) => <Ionicons name="arrow-up" size={20} color={c} />} />
                </View>
                <View style={{ flex: 1 }}>
                  <QButton label="Giù" small block variant="soft" disabled={!canMoveDown} onPress={() => onMove(1)}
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

/** Opens a set added while its card is on screen with Quiete's Unfold: its room grows from 0
 *  and the row slides down and fades in, so the card grows smoothly instead of jumping. */
function UnfoldIn({ children }: { children: ReactNode }) {
  const [show, setShow] = useState(false);
  // Open on the next frame, so the row first mounts closed and the Unfold has something to play.
  useEffect(() => {
    const id = requestAnimationFrame(() => setShow(true));
    return () => cancelAnimationFrame(id);
  }, []);
  return <QUnfold show={show}>{children}</QUnfold>;
}

function SetRowView({
  set,
  number,
  prev,
  bodyweight,
  joinTop,
  joinBottom,
  onChanged,
  onCompleted,
}: {
  set: SetRow;
  /** 1-based number among the working sets; unused for a warm-up. */
  number: number;
  prev: SetRow | undefined;
  bodyweight: boolean;
  joinTop: boolean;
  joinBottom: boolean;
  onChanged: () => void;
  onCompleted: (set: SetRow, origin: RecordOrigin) => void;
}) {
  // Inputs keep their own text so partial values like "82," are not lost.
  const [weight, setWeight] = useState(fmtNum(set.weight));
  const [reps, setReps] = useState(set.reps == null ? '' : String(set.reps));
  const checkRef = useRef<QViewRef>(null);
  const [rir, setRir] = useState(fmtNum(set.rir));
  const done = set.done === 1;
  const { haptic } = useQ();

  const save = (w: string, r: string, ri: string) => {
    const repsNum = parseNum(r);
    updateSet(set.id, {
      weight: parseNum(w),
      reps: repsNum == null ? null : Math.round(repsNum),
      rir: parseNum(ri),
    });
  };

  const toggle = () => {
    if (done) {
      setDone(set.id, false);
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
        accessibilityLabel={set.warmup ? 'Riscaldamento' : `Serie ${number}`}
      >
        <Text style={[styles.setNum, set.warmup ? styles.warmupNum : null]}>{set.warmup ? 'W' : number}</Text>
      </Pressable>
      <Text style={[styles.prev, styles.cPrev]} numberOfLines={1}>
        {prevText}
      </Text>
      <TextInput
        style={[styles.input, styles.cKg]}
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
          style={[styles.check, done ? styles.checkDone : clay.sm]}
        >
          <QClayInset shadow={done ? clayInset.pressed : clayInset.sm} radius={R.full} />
          <Ionicons name="checkmark" size={20} color={done ? C.accentInk : C.inkMuted} />
        </QPressable>
      </View>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  cardHeader: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: S[2] },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: S[2] },
  exName: { ...qText.headline, color: C.ink, flexShrink: 1 },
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
    borderRadius: R.full,
    backgroundColor: C.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkDone: { backgroundColor: C.accentSoft, ...clay.pressed },
  cSet: { width: 32 },
  cPrev: { flex: 1 },
  cKg: { width: 58 },
  cReps: { width: 50 },
  cRir: { width: 44 },
  cCheck: { width: 40 },
}));
