import { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ensureExercise, listExercises } from '../lib/repo';
import { C } from '../lib/theme';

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

  const pick = (id: number) => {
    setQuery('');
    onPick(id);
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.root}>
        <View style={styles.header}>
          <TextInput
            style={styles.search}
            placeholder="Cerca o crea un esercizio"
            placeholderTextColor={C.faint}
            value={query}
            onChangeText={setQuery}
            autoFocus
          />
          <Pressable onPress={onClose} hitSlop={10}>
            <Text style={styles.close}>Chiudi</Text>
          </Pressable>
        </View>
        <FlatList
          data={filtered}
          keyExtractor={(e) => String(e.id)}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={
            q && !exact ? (
              <Pressable style={styles.row} onPress={() => pick(ensureExercise(query))}>
                <Text style={styles.create}>+ Crea «{query.trim()}»</Text>
              </Pressable>
            ) : undefined
          }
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

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  header: { flexDirection: 'row', alignItems: 'center', padding: 12, gap: 12 },
  search: {
    flex: 1,
    backgroundColor: C.card,
    color: C.text,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    borderWidth: 1,
    borderColor: C.border,
  },
  close: { color: C.accent, fontSize: 16, fontWeight: '700' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderColor: C.border,
  },
  name: { color: C.text, fontSize: 16 },
  tag: { color: C.muted, fontSize: 12 },
  create: { color: C.accent, fontSize: 16, fontWeight: '700' },
});
