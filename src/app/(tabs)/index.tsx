import { GymEmpty } from '../../components/GymMascot';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated from 'react-native-reanimated';
import { breath, Button, Card, Muted, SectionTitle } from '../../components/ui';
import { useActiveBarSpace, useActiveWorkout } from '../../components/ActiveWorkoutBar';
import { fmtAgo } from '../../lib/format';
import { lastWorkoutByRoutine, listRoutinesWithSizes, nextRoutineId, startWorkout } from '../../lib/repo';
import { weeklyStreak } from '../../lib/stats';
import { useFreshData } from '../../lib/useFreshData';
import { C, R, routineColor, S, themed } from '../../lib/theme';
import { QButton, QSheet, qTabBarSpace, qText } from 'quiete';
import { useTopBarSpace } from '../../components/AppHeader';

const SHOW_STREAK = false;

function load() {
  return {
    routines: listRoutinesWithSizes(),
    lastDone: lastWorkoutByRoutine(),
    // The routine after the last one done is the one to do today: marked "Prossima", with the primary button.
    nextId: nextRoutineId(),
    // The weekly streak line is hidden for now (owner's request, 2026-12-15): an open point to revisit.
    streak: SHOW_STREAK ? weeklyStreak() : 0,
  };
}

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const topSpace = useTopBarSpace();
  const barSpace = useActiveBarSpace();
  const [busyOpen, setBusyOpen] = useState(false);
  // Re-read when the tab comes back into focus, if anything changed.
  const { routines, lastDone, nextId, streak } = useFreshData(load);
  const active = useActiveWorkout();

  const start = (routineId: number | null) => {
    if (active) {
      setBusyOpen(true);
      return;
    }
    startWorkout(routineId);
    router.push('/allenamento');
  };

  return (
    <ScrollView contentContainerStyle={[styles.content, { paddingTop: topSpace, paddingBottom: qTabBarSpace(insets.bottom) + barSpace }]}>
      {streak > 0 ? (
        <View style={styles.streak}>
          <Text style={styles.streakNumber}>{streak}</Text>
          <Muted>{streak === 1 ? 'settimana di fila con un allenamento' : 'settimane di fila con un allenamento'}</Muted>
        </View>
      ) : null}
      {routines.length === 0 ? (
        <GymEmpty variant="schede" title="La tua prima scheda" text="Organizza gli esercizi in una scheda o inizia un allenamento libero." />
      ) : <SectionTitle>Le tue schede</SectionTitle>}
      <View style={{ gap: S[4] }}>
        {routines.map((r, i) => {
          const last = lastDone.get(r.id);
          const isNext = r.id === nextId;
          return (
            <Animated.View key={r.id} entering={breath(i)}>
              <Card>
                <View style={styles.nameRow}>
                  <View style={[styles.dot, { backgroundColor: routineColor(r.position) }]} />
                  <Text style={styles.routineName}>{r.name}</Text>
                  {isNext ? <Text style={styles.nextTag}>Prossima</Text> : null}
                </View>
                <Muted>
                  {r.exercises} esercizi · {r.sets} serie{last ? ` · ${fmtAgo(last)}` : ''}
                </Muted>
                <QButton
                  label="Inizia"
                  // The next routine gets the screen's one filled button; the others stay quiet.
                  variant={isNext ? 'primary' : 'ghost'}
                  // Starting a workout is a weighty action, whatever the button looks like.
                  haptic="medium"
                  block
                  icon={(c) => <Ionicons name="play" size={20} color={c} />}
                  style={isNext ? styles.startNext : styles.start}
                  onPress={() => start(r.id)}
                />
              </Card>
            </Animated.View>
          );
        })}
      </View>

      <Button title="Allenamento libero" variant="secondary" style={{ marginTop: S[5] }} onPress={() => start(null)} />
      <Button title={routines.length ? "Modifica schede" : "Crea una scheda"} variant="ghost" style={{ marginTop: S[2] }} onPress={() => router.push('/schede')} />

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

const styles = themed(() => StyleSheet.create({
  content: { padding: S[4], paddingBottom: S[6] },
  streak: { flexDirection: 'row', alignItems: 'baseline', gap: S[2], marginBottom: S[3] },
  streakNumber: { ...qText.numberMd, color: C.ink, fontVariant: ['tabular-nums'] },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: S[2], marginBottom: 2 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  routineName: { ...qText.headline, color: C.ink, flexShrink: 1 },
  // Plain tokens: the accent's own ink on its soft tint.
  nextTag: { ...qText.label, color: C.accentInk, backgroundColor: C.accentSoft, paddingHorizontal: S[2], paddingVertical: 2, borderRadius: R.full, overflow: 'hidden', marginLeft: 'auto' },
  sheet: { gap: S[4], paddingBottom: S[2] },
  sheetTitle: { ...qText.title2, color: C.ink },
  sheetText: { ...qText.body, color: C.inkMuted },
  sheetActions: { flexDirection: 'row', gap: S[3] },
  // A quiet soft-accent pill with accent text (the ghost variant's color), so the
  // grey cards do not all carry a filled accent button.
  // The full clay shadow: QButton splits it into drop shadow and inset layer.
  startNext: { marginTop: S[4] },
  start: { marginTop: S[4], backgroundColor: C.accentSoft, boxShadow: C.shadowClaySm },
}));
