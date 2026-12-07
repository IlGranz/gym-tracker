import * as Haptics from 'expo-haptics';
import { ReactNode, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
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
import { C } from '../lib/theme';
import type { SetRow, WorkoutItem } from '../lib/types';
import { ExercisePicker } from './ExercisePicker';
import { Button } from './ui';

export type SetCompletedInfo = {
  set: SetRow;
  item: WorkoutItem;
  /** Exercise name of the next set still to do, or null when all are done. */
  nextLabel: string | null;
};

export type WorkoutStats = { done: number; total: number };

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
}: {
  workoutId: number;
  onSetCompleted?: (info: SetCompletedInfo) => void;
  header?: (stats: WorkoutStats) => ReactNode;
  footer?: ReactNode;
}) {
  const load = () => ({ items: workoutItems(workoutId), sets: workoutSets(workoutId) });
  const [{ items, sets }, setData] = useState(load);
  const reload = () => setData(load());
  const [pickerOpen, setPickerOpen] = useState(false);

  const previous = useMemo(() => {
    const map = new Map<number, SetRow[]>();
    for (const it of items) {
      if (!map.has(it.exercise_id)) map.set(it.exercise_id, previousSets(it.exercise_id, workoutId));
    }
    return map;
  }, [items, workoutId]);

  const stats = { done: sets.filter((s) => s.done).length, total: sets.length };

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
    <View style={{ gap: 14 }}>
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
      <Button title="+ Aggiungi esercizio" variant="secondary" onPress={() => setPickerOpen(true)} />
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

  const confirmRemove = () =>
    Alert.alert('Rimuovere esercizio?', `${item.name} e le sue serie verranno eliminati.`, [
      { text: 'Annulla', style: 'cancel' },
      {
        text: 'Rimuovi',
        style: 'destructive',
        onPress: () => {
          removeWorkoutItem(item.id);
          onChanged();
        },
      },
    ]);

  const changeRest = (delta: number) => {
    updateWorkoutItem(item.id, { rest_sec: Math.max(15, item.rest_sec + delta) });
    onChanged();
  };

  return (
    <View style={[styles.card, allDone && { borderColor: C.success }]}>
      <View style={styles.cardHeader}>
        <View style={{ flex: 1 }}>
          <Text style={styles.exName}>{item.name}</Text>
          <Text style={styles.target}>
            {item.target_rir ? `RIR ${item.target_rir} · ` : ''}Recupero {fmtRest(item.rest_sec)}
          </Text>
        </View>
        <Pressable onPress={() => setMenuOpen((o) => !o)} hitSlop={12} style={styles.menuBtn}>
          <Text style={styles.menuBtnText}>⋯</Text>
        </Pressable>
      </View>

      {menuOpen && (
        <View style={styles.menu}>
          <MenuChip label="↑ Su" disabled={!canMoveUp} onPress={() => onMove(-1)} />
          <MenuChip label="↓ Giù" disabled={!canMoveDown} onPress={() => onMove(1)} />
          <MenuChip label="Rec −15s" onPress={() => changeRest(-15)} />
          <MenuChip label="Rec +15s" onPress={() => changeRest(15)} />
          <MenuChip label="Rimuovi" danger onPress={confirmRemove} />
        </View>
      )}

      <View style={styles.colHeader}>
        <Text style={[styles.colText, styles.cSet]}>SERIE</Text>
        <Text style={[styles.colText, styles.cPrev]}>PRECEDENTE</Text>
        <Text style={[styles.colText, styles.cKg]}>{item.bodyweight ? '+KG' : 'KG'}</Text>
        <Text style={[styles.colText, styles.cReps]}>REPS</Text>
        <Text style={[styles.colText, styles.cRir]}>RIR</Text>
        <View style={styles.cCheck} />
      </View>

      {sets.map((s) => (
        <SetRowView
          key={s.id}
          set={s}
          prev={previous[s.idx]}
          bodyweight={item.bodyweight === 1}
          onChanged={onChanged}
          onCompleted={onCompleted}
        />
      ))}

      <Pressable
        style={styles.addSet}
        onPress={() => {
          addSet(item.id);
          onChanged();
        }}
      >
        <Text style={styles.addSetText}>+ Aggiungi serie</Text>
      </Pressable>
    </View>
  );
}

function MenuChip({ label, onPress, disabled, danger }: { label: string; onPress: () => void; disabled?: boolean; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} style={[styles.chip, disabled && { opacity: 0.35 }]}>
      <Text style={[styles.chipText, danger && { color: C.danger }]}>{label}</Text>
    </Pressable>
  );
}

function SetRowView({
  set,
  prev,
  bodyweight,
  onChanged,
  onCompleted,
}: {
  set: SetRow;
  prev: SetRow | undefined;
  bodyweight: boolean;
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
      Alert.alert('Mancano le ripetizioni', 'Inserisci quante ripetizioni hai fatto.');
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
    Alert.alert('Eliminare la serie?', undefined, [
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
    <View style={[styles.setRow, done && styles.setRowDone]}>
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
        placeholderTextColor={C.faint}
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
        placeholderTextColor={C.faint}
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
        placeholderTextColor={C.faint}
        keyboardType="decimal-pad"
        selectTextOnFocus
      />
      <Pressable onPress={toggle} style={[styles.check, styles.cCheck, done && styles.checkDone]} hitSlop={6}>
        <Text style={[styles.checkText, done && { color: C.bg }]}>✓</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: C.card,
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: C.border,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 8 },
  exName: { color: C.accent, fontSize: 17, fontWeight: '800' },
  target: { color: C.muted, fontSize: 13, marginTop: 2 },
  menuBtn: { paddingHorizontal: 8 },
  menuBtnText: { color: C.muted, fontSize: 22, fontWeight: '800', lineHeight: 22 },
  menu: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  chip: { backgroundColor: C.card2, borderRadius: 8, paddingVertical: 7, paddingHorizontal: 10 },
  chipText: { color: C.text, fontSize: 13, fontWeight: '600' },
  colHeader: { flexDirection: 'row', alignItems: 'center', paddingVertical: 4, gap: 6 },
  colText: { color: C.faint, fontSize: 11, fontWeight: '700', textAlign: 'center' },
  setRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 4, gap: 6, borderRadius: 8 },
  setRowDone: { backgroundColor: C.successBg },
  setNum: { color: C.text, fontSize: 15, fontWeight: '700', textAlign: 'center' },
  prev: { color: C.muted, fontSize: 13, textAlign: 'center' },
  input: {
    backgroundColor: C.card2,
    color: C.text,
    borderRadius: 8,
    paddingVertical: 8,
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
  },
  check: {
    height: 38,
    borderRadius: 8,
    backgroundColor: C.card2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkDone: { backgroundColor: C.success },
  checkText: { color: C.muted, fontSize: 18, fontWeight: '900' },
  cSet: { width: 34 },
  cPrev: { flex: 1 },
  cKg: { width: 62 },
  cReps: { width: 50 },
  cRir: { width: 44 },
  cCheck: { width: 40 },
  addSet: { marginTop: 8, paddingVertical: 10, alignItems: 'center', borderRadius: 8, backgroundColor: C.card2 },
  addSetText: { color: C.text, fontSize: 14, fontWeight: '700' },
});
