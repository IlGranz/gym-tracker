import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Placeholder } from '../../components/ui';
import { fmtAgo, fmtNum } from '../../lib/format';
import { exerciseOverviews, type ExerciseOverview } from '../../lib/stats';
import { C } from '../../lib/theme';

export default function RecordsScreen() {
  const [list, setList] = useState(exerciseOverviews);
  useFocusEffect(useCallback(() => setList(exerciseOverviews()), []));
  const [query, setQuery] = useState('');

  if (list.length === 0) {
    return <Placeholder title="Ancora nessun record" text="Completa qualche serie e qui vedrai i tuoi record per ogni esercizio." />;
  }

  const q = query.trim().toLowerCase();
  const shown = q ? list.filter((e) => e.name.toLowerCase().includes(q)) : list;

  return (
    <FlatList
      data={shown}
      keyExtractor={(e) => String(e.exercise_id)}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={
        <TextInput
          style={styles.search}
          placeholder="Cerca esercizio"
          placeholderTextColor={C.faint}
          value={query}
          onChangeText={setQuery}
        />
      }
      ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
      renderItem={({ item }) => <RecordRow e={item} />}
    />
  );
}

function RecordRow({ e }: { e: ExerciseOverview }) {
  const { maxWeight, bestE1rm, maxReps } = e.records;
  return (
    <Pressable
      onPress={() => router.push(`/esercizio/${e.exercise_id}`)}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.7 : 1 }]}
    >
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
    </Pressable>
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

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 40 },
  search: {
    backgroundColor: C.card,
    color: C.text,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
    borderWidth: 1,
    borderColor: C.border,
    marginBottom: 14,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.card,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: C.border,
    gap: 10,
  },
  name: { color: C.text, fontSize: 16, fontWeight: '800' },
  meta: { color: C.muted, fontSize: 13, marginTop: 2 },
  values: { flexDirection: 'row', gap: 14 },
  bigValue: { color: C.gold, fontSize: 18, fontWeight: '800' },
  bigLabel: { color: C.faint, fontSize: 11 },
});
