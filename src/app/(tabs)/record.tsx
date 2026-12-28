import { GymEmpty } from '../../components/GymMascot';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useActiveBarSpace } from '../../components/ActiveWorkoutBar';
import { fmtAgo, fmtNum } from '../../lib/format';
import { exerciseOverviews, type ExerciseOverview } from '../../lib/stats';
import { C, S, themed } from '../../lib/theme';
import { QCard, QField, qTabBarSpace, qText } from 'quiete';
import { valueText } from '../../components/ui';
import { useTopBarSpace } from '../../components/AppHeader';

export default function RecordsScreen() {
  const insets = useSafeAreaInsets();
  const topSpace = useTopBarSpace();
  const barSpace = useActiveBarSpace();
  const [list, setList] = useState(exerciseOverviews);
  useFocusEffect(useCallback(() => setList(exerciseOverviews()), []));
  const [query, setQuery] = useState('');

  if (list.length === 0) {
    return (
      <ScrollView contentContainerStyle={{
        flexGrow: 1, justifyContent: 'center', paddingHorizontal: S[5],
        paddingTop: topSpace, paddingBottom: qTabBarSpace(insets.bottom) + barSpace,
      }}>
        <GymEmpty variant="record" title="Ancora nessun record" text="Completa la prima serie per vedere qui i tuoi risultati per esercizio." />
      </ScrollView>
    );
  }

  const q = query.trim().toLowerCase();
  const shown = q ? list.filter((e) => e.name.toLowerCase().includes(q)) : list;

  return (
    <FlatList
      data={shown}
      keyExtractor={(e) => String(e.exercise_id)}
      contentContainerStyle={[styles.content, { paddingTop: topSpace, paddingBottom: qTabBarSpace(insets.bottom) + barSpace }]}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={
        <QField label="Cerca esercizio" value={query} onChangeText={setQuery} style={styles.search} autoCorrect={false} />
      }
      ItemSeparatorComponent={() => <View style={{ height: S[4] }} />}
      renderItem={({ item }) => <RecordRow e={item} />}
      ListEmptyComponent={<GymEmpty variant="pose" pose="focused" title="Nessun esercizio con questo nome" text="Prova con un'altra parola." />}
    />
  );
}

function RecordRow({ e }: { e: ExerciseOverview }) {
  const { maxWeight, bestE1rm, maxReps } = e.records;
  return (
    <QCard onPress={() => router.push(`/esercizio/${e.exercise_id}`)} style={styles.row}>
      <View style={{ flex: 1 }}>
        <Text style={styles.name}>{e.name}</Text>
        <Text style={styles.meta}>
          {e.sessions} {e.sessions === 1 ? 'sessione' : 'sessioni'} · {fmtAgo(e.last)}
        </Text>
      </View>
      <View style={styles.values}>
        {e.bodyweight && !bestE1rm ? (
          <Big value={String(maxReps?.value ?? '—')} label="reps max" />
        ) : (
          <>
            <Big value={bestE1rm ? fmtNum(Math.round(bestE1rm.value)) : '—'} label="1RM stim." />
            <Big value={maxWeight ? fmtNum(maxWeight.value) : '—'} label="kg max" />
          </>
        )}
      </View>
    </QCard>
  );
}

function Big({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ alignItems: 'flex-end', minWidth: 58 }}>
      <Text style={styles.bigValue}>{value}</Text>
      <Text style={styles.bigLabel}>{label}</Text>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  content: { padding: S[4], paddingBottom: S[6] },
  search: { marginBottom: S[5] },
  row: { flexDirection: 'row', alignItems: 'center', gap: S[3] },
  name: { ...qText.headline, color: C.ink },
  meta: { ...qText.caption, color: C.inkMuted, marginTop: 2 },
  values: { flexDirection: 'row', gap: S[4] },
  bigValue: { ...valueText, color: C.accentInk, fontVariant: ['tabular-nums'] },
  bigLabel: { ...qText.caption, fontSize: 11, lineHeight: 14, color: C.inkMuted },
}));
