import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { showAlert } from '../../lib/alert';
import { LineChart } from '../../components/LineChart';
import { Card, Muted, SectionTitle } from '../../components/ui';
import { dateKey, fmtLongDate, fmtNum, fmtShortDate, parseNum } from '../../lib/format';
import { deleteMeasurement, getMeasurementByDate, listMeasurements, MEASUREMENT_FIELDS, saveMeasurement } from '../../lib/repo';
import { syncInBackground } from '../../lib/sheets';
import { C, S } from '../../lib/theme';
import { QChip, QField, QLoadingButton, qTabBarSpace, qText } from '../../ui/quiete/quiete_native';
import type { Measurement, MeasurementField } from '../../lib/types';

type Draft = Record<MeasurementField, string>;

// Body fat is not shown any more. The draft still carries it, so a value saved
// earlier is kept when the day is saved again.
const SHOWN_FIELDS = MEASUREMENT_FIELDS.filter((f) => f.key !== 'bodyfat');

function draftFor(date: string): { values: Draft; notes: string } {
  const m = getMeasurementByDate(date);
  const values = Object.fromEntries(MEASUREMENT_FIELDS.map((f) => [f.key, fmtNum(m?.[f.key])])) as Draft;
  return { values, notes: m?.notes ?? '' };
}

/** Noon of a date key, so day arithmetic never trips over DST changes. */
function keyToTs(key: string): number {
  return new Date(`${key}T12:00:00`).getTime();
}

export default function MeasurementsScreen() {
  const insets = useSafeAreaInsets();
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

  /** Re-reads the list, and the form unless the user is editing it. */
  const reload = useCallback(() => {
    setList(listMeasurements());
    if (!dirtyRef.current) setDraft(draftFor(dateRef.current));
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

  const openDay = (key: string) => {
    setDate(key);
    setDraft(draftFor(key));
    setDirty(false);
  };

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

  const confirmDelete = (m: Measurement) =>
    showAlert('Eliminare le misure?', fmtLongDate(keyToTs(m.date)), [
      { text: 'Annulla', style: 'cancel' },
      {
        text: 'Elimina',
        style: 'destructive',
        onPress: () => {
          deleteMeasurement(m.id);
          setList(listMeasurements());
          if (m.date === date) openDay(date);
          syncInBackground().then(reload);
        },
      },
    ]);

  const field = MEASUREMENT_FIELDS.find((f) => f.key === chartField)!;
  const points = [...list]
    .reverse()
    .filter((m) => m[chartField] != null)
    .map((m) => ({ x: keyToTs(m.date), y: m[chartField] as number }));

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: qTabBarSpace(insets.bottom) }]} keyboardShouldPersistTaps="handled">
        <Card>
          <View style={styles.dateRow}>
            <Pressable onPress={() => changeDay(-1)} style={styles.arrow} accessibilityRole="button" accessibilityLabel="Giorno precedente">
              <Ionicons name="chevron-back" size={24} color={C.accentInk} />
            </Pressable>
            <Text style={styles.date}>{date === today ? 'Oggi' : fmtLongDate(keyToTs(date))}</Text>
            <Pressable
              onPress={() => changeDay(1)}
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
        {list.length === 0 ? (
          <Muted>Nessuna misura salvata.</Muted>
        ) : (
          <View style={{ gap: S[4] }}>
            {list.map((m) => (
              <Pressable key={m.id} onLongPress={() => confirmDelete(m)} onPress={() => openDay(m.date)}>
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
            ))}
            <Muted>Tocca per modificare, tieni premuto per eliminare.</Muted>
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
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
});
