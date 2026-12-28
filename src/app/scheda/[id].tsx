import { GymEmpty } from '../../components/GymMascot';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { KeyboardAvoidingView, StyleSheet, Text, TextInput, View } from 'react-native';
import { showAlert } from '../../lib/alert';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ExercisePicker } from '../../components/ExercisePicker';
import { useActiveBarSpace } from '../../components/ActiveWorkoutBar';
import { RoutineBodyPage, RoutineTotals } from '../../components/RoutineBody';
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
import { routineWeek } from '../../lib/routineVolume';
import { C, R, S, themed } from '../../lib/theme';
import { QCard, QDeleteButton, QField, QIconButton, QStepper, qFont, qText } from 'quiete';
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
  const [week, setWeek] = useState(() => routineWeek(routineId));
  const [pickerOpen, setPickerOpen] = useState(false);

  if (!routine) return <Placeholder title="Scheda non trovata" text="Potrebbe essere stata eliminata." />;

  const reload = () => {
    setItems(routineItems(routineId));
    setWeek(routineWeek(routineId));
  };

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
      <RoutineBodyPage sets={week.sets} unmapped={week.unmapped} top={topSpace} bottom={insets.bottom + barSpace}>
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
        <RoutineTotals exercises={items.length} sets={totalSets} />

        {items.length === 0 ? <GymEmpty variant="pose" pose="welcome" title="Nessun esercizio" text="Aggiungi il primo qui sotto." /> : null}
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
      </RoutineBodyPage>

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
        <QIconButton icon={(c, size) => <Ionicons name="arrow-up" size={size} color={c} />} label="Sposta su" disabled={!canMoveUp} onPress={() => onMove(-1)} />
        <QIconButton icon={(c, size) => <Ionicons name="arrow-down" size={size} color={c} />} label="Sposta giù" disabled={!canMoveDown} onPress={() => onMove(1)} />
        <QIconButton icon="close" label="Rimuovi" color={C.danger} onPress={onRemove} />
      </View>

      <View style={styles.controls}>
        <View style={styles.control}>
          <Text style={styles.controlLabel}>Serie</Text>
          <QStepper
            roll
            value={item.sets}
            min={1}
            label="serie"
            minusLabel="Meno serie"
            plusLabel="Più serie"
            onChange={(sets) => onChange({ sets })}
          />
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
          <QStepper
            roll
            value={item.rest_sec}
            min={MIN_REST}
            step={REST_STEP}
            format={fmtRest}
            label="recupero"
            minusLabel="Meno recupero"
            plusLabel="Più recupero"
            onChange={(rest_sec) => onChange({ rest_sec })}
          />
        </View>
      </View>
    </QCard>
  );
}

const styles = themed(() => StyleSheet.create({
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: S[2], marginBottom: S[3] },
  exName: { ...qText.headline, flex: 1, color: C.ink },
  controls: { flexDirection: 'row', flexWrap: 'wrap', gap: S[4] },
  control: { gap: S[1] },
  controlLabel: { ...qText.label, color: C.inkMuted, textTransform: 'uppercase' },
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
  delete: { alignItems: 'center', gap: S[3], marginTop: S[5] },
}));
