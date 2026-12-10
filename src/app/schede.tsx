import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useActiveBarSpace } from '../components/ActiveWorkoutBar';
import { Button, Card, Muted } from '../components/ui';
import { createRoutine, listRoutines, moveRoutine, routineItems } from '../lib/repo';
import { C, clay, clayInset, R, routineColor, S, themed } from '../lib/theme';
import { QClayInset, QPressable, qText, useQ } from 'quiete';
import { useTopBarSpace } from '../components/AppHeader';

function load() {
  return listRoutines().map((r) => {
    const items = routineItems(r.id);
    return { ...r, exercises: items.length, sets: items.reduce((s, i) => s + i.sets, 0) };
  });
}

/** List of routines: open, reorder, create. */
export default function RoutinesScreen() {
  const insets = useSafeAreaInsets();
  const topSpace = useTopBarSpace();
  const { haptic } = useQ();
  const barSpace = useActiveBarSpace();
  const [routines, setRoutines] = useState(load);
  useFocusEffect(useCallback(() => setRoutines(load()), []));

  const move = (id: number, dir: -1 | 1) => {
    moveRoutine(id, dir);
    setRoutines(load());
  };

  const create = () => {
    const id = createRoutine('Nuova scheda');
    router.push(`/scheda/${id}`);
  };

  return (
    <ScrollView contentContainerStyle={[styles.content, { paddingTop: topSpace, paddingBottom: insets.bottom + S[6] + barSpace }]}>
      {routines.map((r, i) => (
        <Card key={r.id} style={styles.item}>
          {/* Only the name opens the routine, so the arrow buttons are not nested in another button. */}
          <Pressable style={{ flex: 1 }} onPress={() => { haptic('light'); router.push(`/scheda/${r.id}`); }} accessibilityRole="button">
            <View style={styles.nameRow}>
              <View style={[styles.dot, { backgroundColor: routineColor(r.position) }]} />
              <Text style={styles.name}>{r.name}</Text>
            </View>
            <Muted>
              {r.exercises} esercizi · {r.sets} serie
            </Muted>
          </Pressable>
          <ArrowButton icon="arrow-up" label="Sposta su" disabled={i === 0} onPress={() => move(r.id, -1)} />
          <ArrowButton icon="arrow-down" label="Sposta giù" disabled={i === routines.length - 1} onPress={() => move(r.id, 1)} />
        </Card>
      ))}
      <Button title="Nuova scheda" icon="add" variant="secondary" onPress={create} style={{ marginTop: S[2] }} />
      <Muted>
        Le modifiche valgono per i prossimi allenamenti; quelli già fatti non cambiano.
      </Muted>
    </ScrollView>
  );
}

/** A small round clay button with an arrow, for reordering. */
function ArrowButton({
  icon,
  label,
  disabled,
  onPress,
}: {
  icon: 'arrow-up' | 'arrow-down';
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <QPressable onPress={onPress} disabled={disabled} accessibilityLabel={label} style={[styles.arrowBtn, disabled ? styles.disabled : clay.sm]}>
      {disabled ? null : <QClayInset shadow={clayInset.sm} radius={R.full} />}
      <Ionicons name={icon} size={20} color={C.ink} />
    </QPressable>
  );
}

const styles = themed(() => StyleSheet.create({
  content: { padding: S[4], paddingBottom: S[6], gap: S[4] },
  item: { flexDirection: 'row', alignItems: 'center', gap: S[3] },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: S[2], marginBottom: 2 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  name: { ...qText.headline, color: C.ink, flexShrink: 1 },
  arrowBtn: {
    backgroundColor: C.surfaceRaised,
    borderRadius: R.full,
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: { opacity: 0.4 },
}));
