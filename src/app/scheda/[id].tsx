import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ExercisePicker } from '../../components/ExercisePicker';
import { Button, Muted, Placeholder } from '../../components/ui';
import { fmtRest } from '../../lib/format';
import {
  addRoutineItem,
  deleteRoutine,
  deleteRoutineItem,
  getRoutine,
  moveRoutineItem,
  renameRoutine,
  routineItems,
  updateRoutineItem,
} from '../../lib/repo';
import { C } from '../../lib/theme';
import type { RoutineItem } from '../../lib/types';

const REST_STEP = 15;
const MIN_REST = 15;

/** Edit one routine: name, exercises, sets, target RIR and rest. */
export default function RoutineEditorScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const routineId = Number(id);
  const insets = useSafeAreaInsets();
  const [routine] = useState(() => getRoutine(routineId));
  const [name, setName] = useState(routine?.name ?? '');
  const [items, setItems] = useState(() => routineItems(routineId));
  const [pickerOpen, setPickerOpen] = useState(false);

  if (!routine) return <Placeholder title="Scheda non trovata" text="Potrebbe essere stata eliminata." />;

  const reload = () => setItems(routineItems(routineId));

  const saveName = () => {
    const trimmed = name.trim();
    if (trimmed) renameRoutine(routineId, trimmed);
    else setName(routine.name);
  };

  const confirmDelete = () =>
    Alert.alert(
      'Eliminare la scheda?',
      `«${name}» verrà eliminata. Gli allenamenti già fatti con questa scheda restano nello storico.`,
      [
        { text: 'Annulla', style: 'cancel' },
        {
          text: 'Elimina',
          style: 'destructive',
          onPress: () => {
            deleteRoutine(routineId);
            router.back();
          },
        },
      ],
    );

  const totalSets = items.reduce((s, i) => s + i.sets, 0);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={insets.top + 56}>
      <Stack.Screen options={{ title: name.trim() || 'Scheda' }} />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 40 }]} keyboardShouldPersistTaps="handled">
        <Text style={styles.label}>Nome</Text>
        <TextInput
          style={styles.nameInput}
          value={name}
          onChangeText={(t) => {
            setName(t);
            // Save as you type so leaving the screen never loses the name.
            if (t.trim()) renameRoutine(routineId, t);
          }}
          onEndEditing={saveName}
          placeholder="Nome della scheda"
          placeholderTextColor={C.faint}
        />
        <Muted style={{ marginTop: 6, marginBottom: 14 }}>
          {items.length} esercizi · {totalSets} serie
        </Muted>

        <View style={{ gap: 10 }}>
          {items.map((item, i) => (
            <ItemCard
              key={item.id}
              item={item}
              canMoveUp={i > 0}
              canMoveDown={i < items.length - 1}
              onChange={(patch) => {
                updateRoutineItem(item.id, patch);
                reload();
              }}
              onMove={(dir) => {
                moveRoutineItem(routineId, item.id, dir);
                reload();
              }}
              onRemove={() =>
                Alert.alert('Rimuovere l’esercizio?', item.name, [
                  { text: 'Annulla', style: 'cancel' },
                  {
                    text: 'Rimuovi',
                    style: 'destructive',
                    onPress: () => {
                      deleteRoutineItem(item.id);
                      reload();
                    },
                  },
                ])
              }
            />
          ))}
        </View>

        <Button title="+ Aggiungi esercizio" variant="secondary" onPress={() => setPickerOpen(true)} style={{ marginTop: 14 }} />
        <Button title="Elimina scheda" variant="danger" onPress={confirmDelete} style={{ marginTop: 8 }} />
      </ScrollView>

      <ExercisePicker
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onPick={(exerciseId) => {
          addRoutineItem(routineId, exerciseId);
          setPickerOpen(false);
          reload();
        }}
      />
    </KeyboardAvoidingView>
  );
}

function ItemCard({
  item,
  canMoveUp,
  canMoveDown,
  onChange,
  onMove,
  onRemove,
}: {
  item: RoutineItem;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onChange: (patch: Partial<Pick<RoutineItem, 'sets' | 'target_rir' | 'rest_sec'>>) => void;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
}) {
  // Kept locally so typing "1-" on the way to "1-2" is not interrupted.
  const [rir, setRir] = useState(item.target_rir ?? '');

  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={styles.exName} numberOfLines={1}>
          {item.name}
        </Text>
        <SmallBtn label="↑" disabled={!canMoveUp} onPress={() => onMove(-1)} />
        <SmallBtn label="↓" disabled={!canMoveDown} onPress={() => onMove(1)} />
        <SmallBtn label="✕" danger onPress={onRemove} />
      </View>

      <View style={styles.controls}>
        <View style={styles.control}>
          <Text style={styles.controlLabel}>Serie</Text>
          <View style={styles.stepper}>
            <SmallBtn label="−" disabled={item.sets <= 1} onPress={() => onChange({ sets: item.sets - 1 })} />
            <Text style={styles.stepValue}>{item.sets}</Text>
            <SmallBtn label="+" onPress={() => onChange({ sets: item.sets + 1 })} />
          </View>
        </View>

        <View style={styles.control}>
          <Text style={styles.controlLabel}>RIR obiettivo</Text>
          <TextInput
            style={styles.rirInput}
            value={rir}
            onChangeText={(t) => {
              setRir(t);
              // Saved directly, without reloading the list, so typing is not interrupted.
              updateRoutineItem(item.id, { target_rir: t.trim() || null });
            }}
            placeholder="es. 1-2"
            placeholderTextColor={C.faint}
            autoCapitalize="none"
          />
        </View>

        <View style={styles.control}>
          <Text style={styles.controlLabel}>Recupero</Text>
          <View style={styles.stepper}>
            <SmallBtn
              label="−"
              disabled={item.rest_sec <= MIN_REST}
              onPress={() => onChange({ rest_sec: Math.max(MIN_REST, item.rest_sec - REST_STEP) })}
            />
            <Text style={[styles.stepValue, { minWidth: 54 }]}>{fmtRest(item.rest_sec)}</Text>
            <SmallBtn label="+" onPress={() => onChange({ rest_sec: item.rest_sec + REST_STEP })} />
          </View>
        </View>
      </View>
    </View>
  );
}

function SmallBtn({ label, onPress, disabled, danger }: { label: string; onPress: () => void; disabled?: boolean; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} hitSlop={6} style={[styles.smallBtn, disabled && { opacity: 0.25 }]}>
      <Text style={[styles.smallBtnText, danger && { color: C.danger }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16 },
  label: { color: C.muted, fontSize: 13, fontWeight: '700', marginBottom: 4 },
  nameInput: {
    backgroundColor: C.card,
    color: C.text,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 18,
    fontWeight: '800',
    borderWidth: 1,
    borderColor: C.border,
  },
  card: { backgroundColor: C.card, borderRadius: 14, padding: 12, borderWidth: 1, borderColor: C.border },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 },
  exName: { flex: 1, color: C.accent, fontSize: 16, fontWeight: '800' },
  controls: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  control: { gap: 4 },
  controlLabel: { color: C.faint, fontSize: 11, fontWeight: '700', textTransform: 'uppercase' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stepValue: { color: C.text, fontSize: 16, fontWeight: '800', minWidth: 22, textAlign: 'center' },
  rirInput: {
    backgroundColor: C.card2,
    color: C.text,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 15,
    fontWeight: '700',
    minWidth: 80,
    textAlign: 'center',
  },
  smallBtn: { backgroundColor: C.card2, borderRadius: 8, width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  smallBtnText: { color: C.text, fontSize: 17, fontWeight: '800' },
});
