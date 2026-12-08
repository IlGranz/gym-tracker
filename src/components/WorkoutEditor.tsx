import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { showAlert } from '../lib/alert';
import { fmtNum, fmtRest, parseNum } from '../lib/format';
import {
  addSet,
  addWorkoutItem,
  moveWorkoutItem,
  previousSets,
  removeSet,
  removeWorkoutItem,
  setDone,
  updateSet,
  updateWorkoutItem,
  workoutItems,
  workoutSets,
} from '../lib/repo';
import { C, clay, R, S } from '../lib/theme';
import { onWorkoutDataChanged } from '../lib/workoutLive';
import type { SetRow, WorkoutItem } from '../lib/types';
import { ExercisePicker } from './ExercisePicker';
import { QButton, QCard, QDeleteButton, QPressable, QSheet, qEase, qFont, qText, qTokens } from '../ui/quiete/quiete_native';
import { Button } from './ui';

export type SetCompletedInfo = {
  set: SetRow;
  item: WorkoutItem;
  /** Exercise name of the next set still to do, or null when all are done. */
  nextLabel: string | null;
};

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

  const previous = useMemo(() => {
    const map = new Map<number, SetRow[]>();
    for (const it of items) {
      if (!map.has(it.exercise_id)) map.set(it.exercise_id, previousSets(it.exercise_id, workoutId));
    }
    return map;
  }, [items, workoutId]);

  const stats = {
    done: sets.filter((s) => s.done).length,
    total: sets.length,
    // Total volume lifted so far: weight x reps of the completed sets.
    volume: sets.reduce((sum, s) => (s.done ? sum + (s.weight ?? 0) * (s.reps ?? 0) : sum), 0),
  };
  useEffect(() => {
    onStats?.({ done: stats.done, total: stats.total, volume: stats.volume });
  }, [stats.done, stats.total, stats.volume]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleCompleted = (set: SetRow, item: WorkoutItem) => {
    reload();
    if (!onSetCompleted) return;
    // Find the next set still to do, in workout order, to name it in the timer.
    const fresh = workoutSets(workoutId);
    const next = fresh.find((s) => !s.done);
    const nextItem = next ? items.find((i) => i.id === next.item_id) : undefined;
    onSetCompleted({ set, item, nextLabel: nextItem?.name ?? null });
  };

  return (
    <View style={{ gap: S[4] }}>
      {header?.(stats)}
      {items.map((item, i) => (
        <ExerciseCard
          key={item.id}
          item={item}
          sets={sets.filter((s) => s.item_id === item.id)}
          previous={previous.get(item.exercise_id) ?? []}
          canMoveUp={i > 0}
          canMoveDown={i < items.length - 1}
          onMove={(dir) => {
            moveWorkoutItem(workoutId, item.id, dir);
            reload();
          }}
          onChanged={reload}
          onCompleted={(s) => handleCompleted(s, item)}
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
  previous: SetRow[];
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMove: (dir: -1 | 1) => void;
  onChanged: () => void;
  onCompleted: (set: SetRow) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const allDone = sets.length > 0 && sets.every((s) => s.done);
  const glow = useDoneGlow(allDone);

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
    <View>
      <Animated.View pointerEvents="none" style={[styles.doneGlow, glow]} />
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
          <Pressable onPress={() => setMenuOpen(true)} hitSlop={8} style={styles.menuBtn} accessibilityRole="button" accessibilityLabel="Opzioni esercizio">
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

        {sets.map((s, i) => (
          <SetRowView
            // Remount when the set is completed elsewhere (notification), so the
            // fields show the saved values.
            key={`${s.id}:${s.done_at ?? 0}`}
            set={s}
            prev={previous[s.idx]}
            bodyweight={item.bodyweight === 1}
            // Done rows next to each other form one highlighted block.
            joinTop={s.done === 1 && sets[i - 1]?.done === 1}
            joinBottom={s.done === 1 && sets[i + 1]?.done === 1}
            onChanged={onChanged}
            onCompleted={onCompleted}
          />
        ))}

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
    </View>
  );
}

const D = qTokens.duration;

/**
 * Halo behind an exercise card whose sets are all done. When the last set gets
 * checked it breathes in once, then settles into a faint steady glow; it fades
 * out when a set is unchecked. A card that is already done when it mounts
 * shows the settled glow straight away.
 */
function useDoneGlow(allDone: boolean) {
  const reduce = useReducedMotion();
  const glow = useSharedValue(allDone ? GLOW_REST : 0);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (!allDone) {
      glow.value = reduce ? 0 : withTiming(0, { duration: D.base, easing: qEase.fluid });
    } else if (reduce) {
      glow.value = GLOW_REST;
    } else {
      glow.value = withSequence(
        withTiming(1, { duration: D.slow, easing: qEase.soft }),
        withTiming(GLOW_REST, { duration: D.gentle, easing: qEase.fluid }),
      );
    }
  }, [allDone, reduce, glow]);
  return useAnimatedStyle(() => ({ opacity: glow.value }));
}

/** Opacity of the steady glow left after the breath. */
const GLOW_REST = 0.3;

function SetRowView({
  set,
  prev,
  bodyweight,
  joinTop,
  joinBottom,
  onChanged,
  onCompleted,
}: {
  set: SetRow;
  prev: SetRow | undefined;
  bodyweight: boolean;
  joinTop: boolean;
  joinBottom: boolean;
  onChanged: () => void;
  onCompleted: (set: SetRow) => void;
}) {
  // Inputs keep their own text so partial values like "82," are not lost.
  const [weight, setWeight] = useState(fmtNum(set.weight));
  const [reps, setReps] = useState(set.reps == null ? '' : String(set.reps));
  const [rir, setRir] = useState(fmtNum(set.rir));
  const done = set.done === 1;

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
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onCompleted(set);
  };

  const confirmRemove = () =>
    showAlert('Eliminare la serie?', undefined, [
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

  const prevText = prev
    ? `${prev.weight != null ? `${fmtNum(prev.weight)}×` : ''}${prev.reps ?? ''}${prev.rir != null ? ` @${fmtNum(prev.rir)}` : ''}`
    : '—';

  return (
    <View style={[styles.setRow, done && styles.setRowDone, joinTop && styles.joinTop, joinBottom && styles.joinBottom]}>
      <Pressable onLongPress={confirmRemove} style={styles.cSet} hitSlop={6}>
        <Text style={styles.setNum}>{set.idx + 1}</Text>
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
        selectTextOnFocus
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
        selectTextOnFocus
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
        selectTextOnFocus
      />
      <View style={styles.cCheck}>
        <QPressable
          onPress={toggle}
          accessibilityLabel={done ? 'Serie completata' : 'Completa la serie'}
          style={[styles.check, done ? styles.checkDone : clay.sm]}
        >
          <Ionicons name="checkmark" size={20} color={done ? C.accentInk : C.inkMuted} />
        </QPressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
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
  setRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: S[1], gap: 6, borderRadius: R.md },
  setRowDone: { backgroundColor: C.accentSoft },
  // Accent halo drawn by a layer the size of the card, behind it.
  doneGlow: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: R.lg,
    backgroundColor: C.surface,
    boxShadow: '0 0 32px 6px rgba(242, 207, 60, 0.55)',
  },
  // Square the corners that touch a neighbouring done row.
  joinTop: { borderTopLeftRadius: 0, borderTopRightRadius: 0 },
  joinBottom: { borderBottomLeftRadius: 0, borderBottomRightRadius: 0 },
  setNum: { ...qText.callout, ...qFont('700'), color: C.ink, textAlign: 'center' },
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
  cSet: { width: 38 },
  cPrev: { flex: 1 },
  cKg: { width: 62 },
  cReps: { width: 50 },
  cRir: { width: 44 },
  cCheck: { width: 40 },
});
