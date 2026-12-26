import { router, useFocusEffect } from 'expo-router';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { FlatList, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { showAlert } from '../../lib/alert';
import { GymEmpty } from '../../components/GymMascot';
import { LineChart } from '../../components/LineChart';
import { useActiveBarSpace } from '../../components/ActiveWorkoutBar';
import { Button, Card, Muted, SectionTitle } from '../../components/ui';
import { dateKey, fmtLongDate, fmtNum, fmtShortDate, parseNum } from '../../lib/format';
import { deleteMeasurement, getMeasurementByDate, listMeasurements, MEASUREMENT_FIELDS, saveMeasurement } from '../../lib/repo';
import { syncInBackground } from '../../lib/sheets';
import { C, S, themed } from '../../lib/theme';
import { QChip, QField, QLoadingButton, qTabBarSpace, qText, useQ } from 'quiete';
import type { Measurement, MeasurementField } from '../../lib/types';
import { useTopBarSpace } from '../../components/AppHeader';

type Draft = Record<MeasurementField, string>;

// Body fat is not shown any more. The draft still carries it, so a value saved
// earlier is kept when the day is saved again.
const SHOWN_FIELDS = MEASUREMENT_FIELDS.filter((f) => f.key !== 'bodyfat');

function draftFor(date: string): { values: Draft; notes: string } {
  const m = getMeasurementByDate(date);
  const values = Object.fromEntries(MEASUREMENT_FIELDS.map((f) => [f.key, fmtNum(m?.[f.key])])) as Draft;
  return { values, notes: m?.notes ?? '' };
}

/** Deep equality for the small plain rows read from SQLite. */
function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Noon of a date key, so day arithmetic never trips over DST changes. */
function keyToTs(key: string): number {
  return new Date(`${key}T12:00:00`).getTime();
}

export default function MeasurementsScreen() {
  const insets = useSafeAreaInsets();
  const topSpace = useTopBarSpace();
  const { haptic } = useQ();
  const barSpace = useActiveBarSpace();
  const [date, setDate] = useState(() => dateKey(Date.now()));
  const [draft, setDraft] = useState(() => draftFor(dateKey(Date.now())));
  // True once the user types in the form: a sync must not overwrite it.
  const [dirty, setDirty] = useState(false);
  const [list, setList] = useState(listMeasurements);
  const [chartField, setChartField] = useState<MeasurementField>('weight');
  // Read by the sync callback, which outlives a render.
  const dateRef = useRef(date);
  const dirtyRef = useRef(dirty);
  useEffect(() => {
    dateRef.current = date;
    dirtyRef.current = dirty;
  }, [date, dirty]);

  /** Re-reads the list, and the form unless the user is editing it. State changes only when
   *  the data did: every focus and every sync reloads, and re-rendering the whole tab for
   *  nothing made it stutter. */
  const reload = useCallback(() => {
    const next = listMeasurements();
    setList((prev) => (same(prev, next) ? prev : next));
    if (!dirtyRef.current) {
      const d = draftFor(dateRef.current);
      setDraft((prev) => (same(prev, d) ? prev : d));
    }
  }, []);

  // Values typed in the measurements sheet show up when the tab opens.
  useFocusEffect(
    useCallback(() => {
      reload();
      syncInBackground().then(reload);
    }, [reload]),
  );

  const editDraft = (update: (d: { values: Draft; notes: string }) => { values: Draft; notes: string }) => {
    setDirty(true);
    setDraft(update);
  };

  const openDay = useCallback((key: string) => {
    setDate(key);
    setDraft(draftFor(key));
    setDirty(false);
  }, []);

  const last = list[0];
  // Fixed at mount; reopening the app picks up a new day.
  const [today] = useState(() => dateKey(Date.now()));

  const changeDay = (delta: number) => {
    const next = dateKey(keyToTs(date) + delta * 86400000);
    if (next > today) return;
    openDay(next);
  };

  const save = async () => {
    const values = Object.fromEntries(MEASUREMENT_FIELDS.map((f) => [f.key, parseNum(draft.values[f.key])])) as Record<
      MeasurementField,
      number | null
    >;
    if (Object.values(values).every((v) => v == null)) {
      // Shown under the button by QLoadingButton.
      throw new Error('Inserisci almeno una misura.');
    }
    saveMeasurement(date, values, draft.notes.trim() || null);
    setDirty(false);
    setList(listMeasurements());
    syncInBackground().then(reload);
  };

  const confirmDelete = useCallback(
    (m: Measurement) =>
      showAlert('Eliminare le misure?', fmtLongDate(keyToTs(m.date)), [
        { text: 'Annulla', style: 'cancel' },
        {
          text: 'Elimina',
          style: 'destructive',
          onPress: () => {
            deleteMeasurement(m.id);
            setList(listMeasurements());
            if (m.date === dateRef.current) openDay(m.date);
            syncInBackground().then(reload);
          },
        },
      ]),
    [openDay, reload],
  );

  const field = MEASUREMENT_FIELDS.find((f) => f.key === chartField)!;
  // Memoized with the chart and the history, so typing in the form redraws neither.
  const points = useMemo(
    () =>
      [...list]
        .reverse()
        .filter((m) => m[chartField] != null)
        .map((m) => ({ x: keyToTs(m.date), y: m[chartField] as number })),
    [list, chartField],
  );

  const renderItem = useCallback(
    ({ item }: { item: Measurement }) => <HistoryItem m={item} onOpen={openDay} onDelete={confirmDelete} />,
    [openDay, confirmDelete],
  );

  // The form and the chart scroll as the list's header. The history is a virtualized list: only
  // the cards near the screen are drawn, so opening the tab costs the same however many days are
  // saved, and every day stays reachable by scrolling.
  const header = (
    <>
      <Button title="Mappa muscolare" icon="body-outline" variant="secondary" onPress={() => router.push('/muscoli')} style={{ marginBottom: S[4] }} />
      <Card>
        <View style={styles.dateRow}>
          <Pressable onPress={() => { haptic('selection'); changeDay(-1); }} style={styles.arrow} accessibilityRole="button" accessibilityLabel="Giorno precedente">
            <Ionicons name="chevron-back" size={24} color={C.accentInk} />
          </Pressable>
          <Text style={styles.date}>{date === today ? 'Oggi' : fmtLongDate(keyToTs(date))}</Text>
          <Pressable
            onPress={() => { haptic('selection'); changeDay(1); }}
            disabled={date === today}
            style={[styles.arrow, date === today && { opacity: 0.4 }]}
            accessibilityRole="button"
            accessibilityLabel="Giorno successivo"
          >
            <Ionicons name="chevron-forward" size={24} color={C.accentInk} />
          </Pressable>
        </View>

        <View style={styles.grid}>
          {SHOWN_FIELDS.map((f) => (
            <QField
              key={f.key}
              style={styles.field}
              label={f.unit === 'cm' ? f.label : `${f.label} (${f.unit})`}
              value={draft.values[f.key]}
              onChangeText={(t) => editDraft((d) => ({ ...d, values: { ...d.values, [f.key]: t } }))}
              hint={last?.[f.key] != null ? fmtNum(last[f.key]) : undefined}
              keyboardType="decimal-pad"
            />
          ))}
        </View>
        <QField
          style={styles.notes}
          label="Note (facoltative)"
          value={draft.notes}
          onChangeText={(t) => editDraft((d) => ({ ...d, notes: t }))}
          multiline
        />
        <View style={{ marginTop: S[4] }}>
          <QLoadingButton
            label="Salva misure"
            block
            doneText={`Misure del ${fmtShortDate(keyToTs(date))} salvate.`}
            onPress={save}
          />
        </View>
      </Card>

      <SectionTitle>Andamento</SectionTitle>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {SHOWN_FIELDS.map((f) => (
          <QChip key={f.key} label={f.label} on={chartField === f.key} onPress={() => setChartField(f.key)} />
        ))}
      </ScrollView>
      <Card>
        <LineChart points={points} unit={` ${field.unit}`} />
      </Card>

      <SectionTitle>Storico</SectionTitle>
    </>
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <FlatList
        data={list}
        keyExtractor={keyOf}
        renderItem={renderItem}
        ListHeaderComponent={header}
        ListEmptyComponent={<GymEmpty variant="pose" pose="welcome" title="Nessuna misura salvata" text="Aggiungi la prima qui sopra." />}
        ListFooterComponent={
          list.length > 0 ? <Muted style={{ marginTop: S[4] }}>Tocca per modificare, tieni premuto per eliminare.</Muted> : undefined
        }
        ItemSeparatorComponent={Gap}
        initialNumToRender={4}
        maxToRenderPerBatch={4}
        windowSize={5}
        contentContainerStyle={[styles.content, { paddingTop: topSpace, paddingBottom: qTabBarSpace(insets.bottom) + barSpace }]}
        keyboardShouldPersistTaps="handled"
      />
    </KeyboardAvoidingView>
  );
}

const keyOf = (m: Measurement) => String(m.id);

function Gap() {
  return <View style={{ height: S[4] }} />;
}

/** One saved day. A long press arms the delete (medium); a tap opens the day (light). */
const HistoryItem = memo(function HistoryItem({
  m,
  onOpen,
  onDelete,
}: {
  m: Measurement;
  onOpen: (date: string) => void;
  onDelete: (m: Measurement) => void;
}) {
  const { haptic } = useQ();
  return (
    <Pressable
      onLongPress={() => { haptic('medium'); onDelete(m); }}
      onPress={() => { haptic('light'); onOpen(m.date); }}
    >
      <Card>
        <Text style={styles.histDate}>{fmtShortDate(keyToTs(m.date))}</Text>
        <Text style={styles.histValues}>
          {SHOWN_FIELDS.filter((f) => m[f.key] != null)
            .map((f) => `${f.label} ${fmtNum(m[f.key])}${f.unit === '%' ? '%' : ''}`)
            .join(' · ')}
        </Text>
        {m.notes ? <Text style={styles.histNotes}>{m.notes}</Text> : null}
      </Card>
    </Pressable>
  );
});

const styles = themed(() => StyleSheet.create({
  content: { padding: S[4], paddingBottom: S[6] },
  dateRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: S[3] },
  arrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  date: { ...qText.headline, color: C.ink },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: S[3] },
  field: { width: '48%' },
  notes: { marginTop: S[3] },
  // Room for the clay shadows of the chips.
  chips: { gap: S[2], paddingVertical: S[3], paddingHorizontal: S[1] },
  histDate: { ...qText.headline, color: C.ink },
  histValues: { ...qText.caption, color: C.inkMuted, marginTop: S[1], fontVariant: ['tabular-nums'] },
  histNotes: { ...qText.caption, color: C.inkMuted, marginTop: S[1], fontStyle: 'italic' },
}));
