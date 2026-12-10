import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { KeyboardAvoidingView, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { showAlert } from '../../lib/alert';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ExercisePicker } from '../../components/ExercisePicker';
import { useActiveBarSpace } from '../../components/ActiveWorkoutBar';
import { Button, Muted, Placeholder, type IconName } from '../../components/ui';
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
import { C, clay, clayInset, R, S, themed } from '../../lib/theme';
import { QClayInset, QCard, QDeleteButton, QField, QPressable, qFont, qText } from 'quiete';
import type { RoutineItem } from '../../lib/types';
import { useTopBarSpace } from '../../components/AppHeader';

const REST_STEP = 15;
const MIN_REST = 15;

/** Edit one routine: name, exercises, sets, target RIR and rest. */
export default function RoutineEditorScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const routineId = Number(id);
  const insets = useSafeAreaInsets();
  const topSpace = useTopBarSpace();
  const barSpace = useActiveBarSpace();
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

  const remove = () => {
    deleteRoutine(routineId);
    router.back();
  };

  const totalSets = items.reduce((s, i) => s + i.sets, 0);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <Stack.Screen options={{ title: name.trim() || 'Scheda' }} />
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: topSpace, paddingBottom: insets.bottom + 40 + barSpace }]} keyboardShouldPersistTaps="handled">
        <QField
          label="Nome"
          hint="Nome della scheda"
          value={name}
          onChangeText={(t) => {
            setName(t);
            // Save as you type so leaving the screen never loses the name.
            if (t.trim()) renameRoutine(routineId, t);
          }}
          onEndEditing={saveName}
        />
        <Muted style={{ marginTop: S[2], marginBottom: S[5] }}>
          {items.length} esercizi · {totalSets} serie
        </Muted>

        <View style={{ gap: S[4] }}>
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
                showAlert('Rimuovere l’esercizio?', item.name, [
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

        <Button title="Aggiungi esercizio" icon="add" variant="secondary" onPress={() => setPickerOpen(true)} style={{ marginTop: S[5] }} />
        <View style={styles.delete}>
          <Muted style={{ textAlign: 'center' }}>Gli allenamenti già fatti con questa scheda restano nello storico.</Muted>
          <QDeleteButton label="Elimina scheda" confirmLabel="Conferma" cancelLabel="Annulla" onConfirm={remove} />
        </View>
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
    <QCard>
      <View style={styles.cardHeader}>
        <Text style={styles.exName} numberOfLines={1}>
          {item.name}
        </Text>
        <SmallBtn icon="arrow-up" label="Sposta su" disabled={!canMoveUp} onPress={() => onMove(-1)} />
        <SmallBtn icon="arrow-down" label="Sposta giù" disabled={!canMoveDown} onPress={() => onMove(1)} />
        <SmallBtn icon="close" label="Rimuovi" danger onPress={onRemove} />
      </View>

      <View style={styles.controls}>
        <View style={styles.control}>
          <Text style={styles.controlLabel}>Serie</Text>
          <View style={styles.stepper}>
            <SmallBtn icon="remove" label="Meno serie" disabled={item.sets <= 1} onPress={() => onChange({ sets: item.sets - 1 })} />
            <Text style={styles.stepValue}>{item.sets}</Text>
            <SmallBtn icon="add" label="Più serie" onPress={() => onChange({ sets: item.sets + 1 })} />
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
            placeholderTextColor={C.inkFaint}
            selectionColor={C.accentInk}
            cursorColor={C.accentInk}
            autoCapitalize="none"
          />
        </View>

        <View style={styles.control}>
          <Text style={styles.controlLabel}>Recupero</Text>
          <View style={styles.stepper}>
            <SmallBtn
              icon="remove"
              label="Meno recupero"
              disabled={item.rest_sec <= MIN_REST}
              onPress={() => onChange({ rest_sec: Math.max(MIN_REST, item.rest_sec - REST_STEP) })}
            />
            <Text style={[styles.stepValue, { minWidth: 88 }]}>{fmtRest(item.rest_sec)}</Text>
            <SmallBtn icon="add" label="Più recupero" onPress={() => onChange({ rest_sec: item.rest_sec + REST_STEP })} />
          </View>
        </View>
      </View>
    </QCard>
  );
}

function SmallBtn({
  icon,
  label,
  onPress,
  disabled,
  danger,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <QPressable onPress={onPress} disabled={disabled} accessibilityLabel={label} style={[styles.smallBtn, disabled ? styles.disabled : clay.sm]}>
      {disabled ? null : <QClayInset shadow={clayInset.sm} radius={R.full} />}
      <Ionicons name={icon} size={20} color={danger ? C.danger : C.ink} />
    </QPressable>
  );
}

const styles = themed(() => StyleSheet.create({
  content: { padding: S[4] },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: S[2], marginBottom: S[3] },
  exName: { ...qText.headline, flex: 1, color: C.ink },
  controls: { flexDirection: 'row', flexWrap: 'wrap', gap: S[4] },
  control: { gap: S[1] },
  controlLabel: { ...qText.label, color: C.inkMuted, textTransform: 'uppercase' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: S[2] },
  stepValue: { ...qText.headline, ...qFont('800'), color: C.ink, minWidth: 22, textAlign: 'center', fontVariant: ['tabular-nums'] },
  rirInput: {
    ...qText.body,
    ...qFont('600'),
    color: C.ink,
    height: 40,
    paddingVertical: 0,
    paddingHorizontal: S[3],
    borderWidth: 1.5,
    borderColor: C.lineField,
    borderRadius: R.md,
    minWidth: 80,
    textAlign: 'center',
  },
  smallBtn: {
    backgroundColor: C.surfaceRaised,
    borderRadius: R.full,
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: { opacity: 0.4 },
  delete: { alignItems: 'center', gap: S[3], marginTop: S[5] },
}));
