import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button, Card, Muted, SectionTitle } from '../../components/ui';
import { fmtAgo, fmtDuration } from '../../lib/format';
import { activeWorkout, lastWorkoutByRoutine, listRoutines, routineItems, startWorkout } from '../../lib/repo';
import { C, routineColor } from '../../lib/theme';
import { useNow } from '../../lib/timer';

export default function HomeScreen() {
  // Re-read data whenever the tab comes back into focus.
  const [version, setVersion] = useState(0);
  useFocusEffect(useCallback(() => setVersion((v) => v + 1), []));

  const active = activeWorkout();
  const routines = listRoutines().map((r) => {
    const items = routineItems(r.id);
    return { ...r, items, sets: items.reduce((s, i) => s + i.sets, 0) };
  });
  const lastDone = lastWorkoutByRoutine();
  const now = useNow(30000, active != null);
  void version;

  const start = (routineId: number | null) => {
    if (active) {
      Alert.alert('Allenamento in corso', `Hai già iniziato "${active.name}". Terminalo prima di iniziarne un altro.`, [
        { text: 'Annulla', style: 'cancel' },
        { text: 'Riprendi', onPress: () => router.push('/allenamento') },
      ]);
      return;
    }
    startWorkout(routineId);
    router.push('/allenamento');
  };

  return (
    <ScrollView contentContainerStyle={styles.content}>
      {active && (
        <Pressable onPress={() => router.push('/allenamento')}>
          <Card style={styles.activeCard}>
            <Text style={styles.activeLabel}>IN CORSO</Text>
            <Text style={styles.activeName}>{active.name}</Text>
            <Muted>{fmtDuration(now - active.started_at)} · tocca per riprendere</Muted>
          </Card>
        </Pressable>
      )}

      <SectionTitle>Le tue schede</SectionTitle>
      <View style={{ gap: 12 }}>
        {routines.map((r) => {
          const last = lastDone.get(r.id);
          return (
            <Card key={r.id} style={[styles.routine, { borderLeftColor: routineColor(r.position) }]}>
              <View style={styles.routineTop}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.routineName}>{r.name}</Text>
                  <Muted>
                    {r.items.length} esercizi · {r.sets} serie{last ? ` · ${fmtAgo(last)}` : ''}
                  </Muted>
                </View>
                <Button title="Inizia" small onPress={() => start(r.id)} />
              </View>
              <Text style={styles.preview} numberOfLines={2}>
                {r.items.map((i) => i.name).join(' · ')}
              </Text>
            </Card>
          );
        })}
      </View>

      <Button title="Allenamento libero" variant="secondary" style={{ marginTop: 16 }} onPress={() => start(null)} />
      <Button title="Modifica schede" variant="ghost" style={{ marginTop: 4 }} onPress={() => router.push('/schede')} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 40 },
  activeCard: { borderColor: C.accent, backgroundColor: '#2A2010' },
  activeLabel: { color: C.accent, fontSize: 12, fontWeight: '800', letterSpacing: 1 },
  activeName: { color: C.text, fontSize: 20, fontWeight: '800', marginVertical: 4 },
  routine: { borderLeftWidth: 4 },
  routineTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  routineName: { color: C.text, fontSize: 18, fontWeight: '800', marginBottom: 2 },
  preview: { color: C.faint, fontSize: 13, marginTop: 10, lineHeight: 18 },
});
