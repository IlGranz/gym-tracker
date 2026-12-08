import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated from 'react-native-reanimated';
import { breath, Button, Card, Muted, SectionTitle } from '../../components/ui';
import { fmtAgo, fmtDuration } from '../../lib/format';
import { activeWorkout, lastWorkoutByRoutine, listRoutines, routineItems, startWorkout } from '../../lib/repo';
import { C, clay, routineColor, S } from '../../lib/theme';
import { useNow } from '../../lib/timer';
import { QButton, QSheet, qTabBarSpace, qText } from '../../ui/quiete/quiete_native';

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  // Re-read data whenever the tab comes back into focus.
  const [version, setVersion] = useState(0);
  const [busyOpen, setBusyOpen] = useState(false);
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
      setBusyOpen(true);
      return;
    }
    startWorkout(routineId);
    router.push('/allenamento');
  };

  return (
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: qTabBarSpace(insets.bottom) }]}>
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
                <View style={styles.nameRow}>
                  <View style={[styles.dot, { backgroundColor: routineColor(r.position) }]} />
                  <Text style={styles.routineName}>{r.name}</Text>
                </View>
                <Muted>
                  {r.items.length} esercizi · {r.sets} serie{last ? ` · ${fmtAgo(last)}` : ''}
                </Muted>
                <QButton
                  label="Inizia"
                  variant="ghost"
                  block
                  icon={(c) => <Ionicons name="play" size={20} color={c} />}
                  style={styles.start}
                  onPress={() => start(r.id)}
                />
              </Card>
            </Animated.View>
          );
        })}
      </View>

      <Button title="Allenamento libero" variant="secondary" style={{ marginTop: S[5] }} onPress={() => start(null)} />
      <Button title="Modifica schede" variant="ghost" style={{ marginTop: S[2] }} onPress={() => router.push('/schede')} />

      {/* Shown when a workout is already in progress */}
      <QSheet
        visible={busyOpen}
        onClose={() => setBusyOpen(false)}
        label="Allenamento in corso"
        pages={[
          <View key="busy" style={styles.sheet}>
            <Text style={styles.sheetTitle}>Allenamento in corso</Text>
            <Text style={styles.sheetText}>
              {`Hai già iniziato «${active?.name ?? ''}». Terminalo prima di iniziarne un altro.`}
            </Text>
            <View style={styles.sheetActions}>
              <View style={{ flex: 1 }}>
                <QButton label="Annulla" variant="soft" block onPress={() => setBusyOpen(false)} />
              </View>
              <View style={{ flex: 1 }}>
                <QButton
                  label="Riprendi"
                  block
                  onPress={() => {
                    setBusyOpen(false);
                    router.push('/allenamento');
                  }}
                />
              </View>
            </View>
          </View>,
        ]}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: S[4], paddingBottom: S[6] },
  activeLabel: { ...qText.label, color: C.accentInk, textTransform: 'uppercase' },
  activeName: { ...qText.title2, color: C.ink, marginVertical: S[1] },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: S[2], marginBottom: 2 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  routineName: { ...qText.headline, color: C.ink, flexShrink: 1 },
  sheet: { gap: S[4], paddingBottom: S[2] },
  sheetTitle: { ...qText.title2, color: C.ink },
  sheetText: { ...qText.body, color: C.inkMuted },
  sheetActions: { flexDirection: 'row', gap: S[3] },
  // A quiet olive pill with yellow text (the ghost variant's color), so the
  // grey cards do not all carry a filled accent button.
  start: { marginTop: S[4], backgroundColor: C.accentSoft, ...clay.sm },
});
