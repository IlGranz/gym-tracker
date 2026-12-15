import { GymEmpty } from './GymMascot';
import { useMemo, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ensureExercise, listExercises } from '../lib/repo';
import { C, S, themed } from '../lib/theme';
import { QButton, QField, qFont, qText, useQ } from 'quiete';

/** Full-screen list to pick an exercise, or create a new one from the search text. */
export function ExercisePicker({
  visible,
  onClose,
  onPick,
}: {
  visible: boolean;
  onClose: () => void;
  onPick: (exerciseId: number) => void;
}) {
  const [query, setQuery] = useState('');
  // Reload the list every time the picker opens.
  const exercises = useMemo(() => (visible ? listExercises() : []), [visible]);

  const q = query.trim().toLowerCase();
  const filtered = q ? exercises.filter((e) => e.name.toLowerCase().includes(q)) : exercises;
  const exact = exercises.some((e) => e.name.toLowerCase() === q);

  const { haptic } = useQ();
  // Picking adds the exercise to the workout: the add action, medium.
  const pick = (id: number) => {
    haptic('medium');
    setQuery('');
    onPick(id);
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.root}>
        <View style={styles.header}>
          <QField style={{ flex: 1 }} label="Cerca o crea un esercizio" value={query} onChangeText={setQuery} autoFocus autoCorrect={false} />
          <View style={{ paddingTop: 10 }}>
            <QButton label="Chiudi" variant="ghost" onPress={onClose} />
          </View>
        </View>
        <FlatList
          data={filtered}
          keyExtractor={(e) => String(e.id)}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={
            q && !exact ? (
              <Pressable style={styles.row} onPress={() => pick(ensureExercise(query))}>
                <View style={styles.createRow}>
                  <Ionicons name="add" size={22} color={C.accentInk} />
                  <Text style={styles.create}>Crea «{query.trim()}»</Text>
                </View>
              </Pressable>
            ) : undefined
          }
          ListEmptyComponent={q ? <GymEmpty variant="pose" pose="focused" title="Nessun esercizio con questo nome" text="Puoi crearlo con il pulsante qui sopra." /> : undefined}
          renderItem={({ item }) => (
            <Pressable style={styles.row} onPress={() => pick(item.id)}>
              <Text style={styles.name}>{item.name}</Text>
              {item.bodyweight ? <Text style={styles.tag}>corpo libero</Text> : null}
            </Pressable>
          )}
        />
      </SafeAreaView>
    </Modal>
  );
}

const styles = themed(() => StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  header: { flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: S[4], paddingVertical: S[3], gap: S[2] },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: S[4],
    minHeight: 56,
    borderBottomWidth: 1,
    borderColor: C.line,
  },
  name: { ...qText.body, color: C.ink, flexShrink: 1 },
  tag: { ...qText.caption, color: C.inkMuted },
  createRow: { flexDirection: 'row', alignItems: 'center', gap: S[2] },
  create: { ...qText.body, ...qFont('700'), color: C.accentInk },
}));
