import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button, Muted } from '../components/ui';
import { createRoutine, listRoutines, moveRoutine, routineItems } from '../lib/repo';
import { C, routineColor } from '../lib/theme';

function load() {
  return listRoutines().map((r) => {
    const items = routineItems(r.id);
    return { ...r, exercises: items.length, sets: items.reduce((s, i) => s + i.sets, 0) };
  });
}

/** List of routines: open, reorder, create. */
export default function RoutinesScreen() {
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
    <ScrollView contentContainerStyle={styles.content}>
      {routines.map((r, i) => (
        <Pressable
          key={r.id}
          onPress={() => router.push(`/scheda/${r.id}`)}
          style={({ pressed }) => [styles.item, { borderLeftColor: routineColor(r.position), opacity: pressed ? 0.7 : 1 }]}
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.name}>{r.name}</Text>
            <Muted>
              {r.exercises} esercizi · {r.sets} serie
            </Muted>
          </View>
          <Pressable onPress={() => move(r.id, -1)} disabled={i === 0} hitSlop={8} style={styles.arrowBtn}>
            <Text style={[styles.arrow, i === 0 && styles.disabled]}>↑</Text>
          </Pressable>
          <Pressable onPress={() => move(r.id, 1)} disabled={i === routines.length - 1} hitSlop={8} style={styles.arrowBtn}>
            <Text style={[styles.arrow, i === routines.length - 1 && styles.disabled]}>↓</Text>
          </Pressable>
        </Pressable>
      ))}
      <Button title="+ Nuova scheda" variant="secondary" onPress={create} style={{ marginTop: 6 }} />
      <Muted style={{ fontSize: 12, marginTop: 8 }}>
        Le modifiche valgono per i prossimi allenamenti; quelli già fatti non cambiano.
      </Muted>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 40, gap: 10 },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.card,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: C.border,
    borderLeftWidth: 4,
    gap: 6,
  },
  name: { color: C.text, fontSize: 17, fontWeight: '800', marginBottom: 2 },
  arrowBtn: { backgroundColor: C.card2, borderRadius: 8, width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  arrow: { color: C.text, fontSize: 18, fontWeight: '800' },
  disabled: { opacity: 0.25 },
});
