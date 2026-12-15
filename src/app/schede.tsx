import { GymEmpty } from '../components/GymMascot';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useActiveBarSpace } from '../components/ActiveWorkoutBar';
import { Button, Card, Muted } from '../components/ui';
import { createRoutine, listRoutinesWithSizes as load, moveRoutine } from '../lib/repo';
import { C, routineColor, S, themed } from '../lib/theme';
import { QIconButton, qText, useQ } from 'quiete';
import { useTopBarSpace } from '../components/AppHeader';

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
          <QIconButton icon={(c, size) => <Ionicons name="arrow-up" size={size} color={c} />} label="Sposta su" disabled={i === 0} onPress={() => move(r.id, -1)} />
          <QIconButton icon={(c, size) => <Ionicons name="arrow-down" size={size} color={c} />} label="Sposta giù" disabled={i === routines.length - 1} onPress={() => move(r.id, 1)} />
        </Card>
      ))}
      {routines.length === 0 ? <GymEmpty variant="schede" title="Nessuna scheda ancora" text="Crea la prima: ci metti gli esercizi che fai di solito." /> : null}
      <Button title="Nuova scheda" icon="add" variant="secondary" onPress={create} style={{ marginTop: S[2] }} />
      <Muted>
        Le modifiche valgono per i prossimi allenamenti; quelli già fatti non cambiano.
      </Muted>
    </ScrollView>
  );
}

const styles = themed(() => StyleSheet.create({
  content: { padding: S[4], paddingBottom: S[6], gap: S[4] },
  item: { flexDirection: 'row', alignItems: 'center', gap: S[3] },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: S[2], marginBottom: 2 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  name: { ...qText.headline, color: C.ink, flexShrink: 1 },
}));
