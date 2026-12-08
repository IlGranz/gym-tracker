import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { breath, Button, Card, Muted, SectionTitle } from '../../components/ui';
import { fmtAgo, fmtDuration } from '../../lib/format';
import { activeWorkout, lastWorkoutByRoutine, listRoutines, routineItems, startWorkout } from '../../lib/repo';
import { C, routineColor, S } from '../../lib/theme';
import { useNow } from '../../lib/timer';
import { qText } from '../../ui/quiete/quiete_native';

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
        <Card tint="accent" onPress={() => router.push('/allenamento')}>
          <Text style={styles.activeLabel}>IN CORSO</Text>
          <Text style={styles.activeName}>{active.name}</Text>
          <Muted>{fmtDuration(now - active.started_at)} · tocca per riprendere</Muted>
        </Card>
      )}

      <SectionTitle>Le tue schede</SectionTitle>
      <View style={{ gap: S[4] }}>
        {routines.map((r, i) => {
          const last = lastDone.get(r.id);
          return (
            <Animated.View key={r.id} entering={breath(i)}>
              <Card>
                <View style={styles.routineTop}>
                  <View style={{ flex: 1 }}>
                    <View style={styles.nameRow}>
                      <View style={[styles.dot, { backgroundColor: routineColor(r.position) }]} />
                      <Text style={styles.routineName}>{r.name}</Text>
                    </View>
                    <Muted>
                      {r.items.length} esercizi · {r.sets} serie{last ? ` · ${fmtAgo(last)}` : ''}
                    </Muted>
                  </View>
                  <Button title="Inizia" small variant="secondary" icon="play" onPress={() => start(r.id)} />
                </View>
                <Text style={styles.preview} numberOfLines={2}>
                  {r.items.map((it) => it.name).join(' · ')}
                </Text>
              </Card>
            </Animated.View>
          );
        })}
      </View>

      <Button title="Allenamento libero" variant="secondary" style={{ marginTop: S[5] }} onPress={() => start(null)} />
      <Button title="Modifica schede" variant="ghost" style={{ marginTop: S[2] }} onPress={() => router.push('/schede')} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: S[4], paddingBottom: S[6] },
  activeLabel: { ...qText.label, color: C.accentInk, textTransform: 'uppercase' },
  activeName: { ...qText.title2, color: C.ink, marginVertical: S[1] },
  routineTop: { flexDirection: 'row', alignItems: 'center', gap: S[3] },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: S[2], marginBottom: 2 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  routineName: { ...qText.headline, color: C.ink, flexShrink: 1 },
  preview: { ...qText.caption, color: C.inkMuted, marginTop: S[3] },
});
