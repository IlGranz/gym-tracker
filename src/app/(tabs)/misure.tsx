import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { LineChart } from '../../components/LineChart';
import { Button, Card, Muted, SectionTitle } from '../../components/ui';
import { dateKey, fmtLongDate, fmtNum, fmtShortDate, parseNum } from '../../lib/format';
import { deleteMeasurement, getMeasurementByDate, listMeasurements, MEASUREMENT_FIELDS, saveMeasurement } from '../../lib/repo';
import { syncInBackground } from '../../lib/sheets';
import { C } from '../../lib/theme';
import type { Measurement, MeasurementField } from '../../lib/types';

type Draft = Record<MeasurementField, string>;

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
  const [date, setDate] = useState(() => dateKey(Date.now()));
  const [draft, setDraft] = useState(() => draftFor(dateKey(Date.now())));
  const [list, setList] = useState(listMeasurements);
  const [chartField, setChartField] = useState<MeasurementField>('weight');
  useFocusEffect(useCallback(() => setList(listMeasurements()), []));

  const last = list[0];
  // Fixed at mount; reopening the app picks up a new day.
  const [today] = useState(() => dateKey(Date.now()));

  const changeDay = (delta: number) => {
    const next = dateKey(keyToTs(date) + delta * 86400000);
    if (next > today) return;
    setDate(next);
    setDraft(draftFor(next));
  };

  const save = () => {
    const values = Object.fromEntries(MEASUREMENT_FIELDS.map((f) => [f.key, parseNum(draft.values[f.key])])) as Record<
      MeasurementField,
      number | null
    >;
    if (Object.values(values).every((v) => v == null)) {
      Alert.alert('Nessun valore', 'Inserisci almeno una misura.');
      return;
    }
    saveMeasurement(date, values, draft.notes.trim() || null);
    setList(listMeasurements());
    syncInBackground();
    Alert.alert('Salvato', `Misure del ${fmtShortDate(keyToTs(date))} salvate.`);
  };

  const confirmDelete = (m: Measurement) =>
    Alert.alert('Eliminare le misure?', fmtLongDate(keyToTs(m.date)), [
      { text: 'Annulla', style: 'cancel' },
      {
        text: 'Elimina',
        style: 'destructive',
        onPress: () => {
          deleteMeasurement(m.id);
          setList(listMeasurements());
          if (m.date === date) setDraft(draftFor(date));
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
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Card>
          <View style={styles.dateRow}>
            <Pressable onPress={() => changeDay(-1)} hitSlop={12}>
              <Text style={styles.arrow}>‹</Text>
            </Pressable>
            <Text style={styles.date}>{date === today ? 'Oggi' : fmtLongDate(keyToTs(date))}</Text>
            <Pressable onPress={() => changeDay(1)} hitSlop={12} disabled={date === today}>
              <Text style={[styles.arrow, date === today && { opacity: 0.2 }]}>›</Text>
            </Pressable>
          </View>

          <View style={styles.grid}>
            {MEASUREMENT_FIELDS.map((f) => (
              <View key={f.key} style={styles.field}>
                <Text style={styles.label}>
                  {f.label} <Text style={styles.unit}>({f.unit})</Text>
                </Text>
                <TextInput
                  style={styles.input}
                  value={draft.values[f.key]}
                  onChangeText={(t) => setDraft((d) => ({ ...d, values: { ...d.values, [f.key]: t } }))}
                  placeholder={last?.[f.key] != null ? fmtNum(last[f.key]) : '—'}
                  placeholderTextColor={C.faint}
                  keyboardType="decimal-pad"
                  selectTextOnFocus
                />
              </View>
            ))}
          </View>
          <TextInput
            style={[styles.input, styles.notes]}
            value={draft.notes}
            onChangeText={(t) => setDraft((d) => ({ ...d, notes: t }))}
            placeholder="Note (facoltative)"
            placeholderTextColor={C.faint}
            multiline
          />
          <Button title="Salva misure" onPress={save} style={{ marginTop: 12 }} />
        </Card>

        <SectionTitle>Andamento</SectionTitle>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {MEASUREMENT_FIELDS.map((f) => (
            <Pressable
              key={f.key}
              onPress={() => setChartField(f.key)}
              style={[styles.chip, chartField === f.key && styles.chipActive]}
            >
              <Text style={[styles.chipText, chartField === f.key && styles.chipTextActive]}>{f.label}</Text>
            </Pressable>
          ))}
        </ScrollView>
        <Card>
          <LineChart points={points} unit={` ${field.unit}`} />
        </Card>

        <SectionTitle>Storico</SectionTitle>
        {list.length === 0 ? (
          <Muted>Nessuna misura salvata.</Muted>
        ) : (
          <View style={{ gap: 8 }}>
            {list.map((m) => (
              <Pressable key={m.id} onLongPress={() => confirmDelete(m)} onPress={() => {
                setDate(m.date);
                setDraft(draftFor(m.date));
              }}>
                <Card style={{ paddingVertical: 12 }}>
                  <Text style={styles.histDate}>{fmtShortDate(keyToTs(m.date))}</Text>
                  <Text style={styles.histValues}>
                    {MEASUREMENT_FIELDS.filter((f) => m[f.key] != null)
                      .map((f) => `${f.label} ${fmtNum(m[f.key])}${f.unit === '%' ? '%' : ''}`)
                      .join(' · ')}
                  </Text>
                  {m.notes ? <Text style={styles.histNotes}>{m.notes}</Text> : null}
                </Card>
              </Pressable>
            ))}
            <Muted style={{ fontSize: 12 }}>Tocca per modificare, tieni premuto per eliminare.</Muted>
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 48 },
  dateRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  arrow: { color: C.accent, fontSize: 28, fontWeight: '700', paddingHorizontal: 10 },
  date: { color: C.text, fontSize: 17, fontWeight: '800' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10 },
  field: { width: '48%' },
  label: { color: C.muted, fontSize: 13, fontWeight: '700', marginBottom: 4 },
  unit: { color: C.faint, fontWeight: '400' },
  input: {
    backgroundColor: C.card2,
    color: C.text,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 17,
    fontWeight: '600',
  },
  notes: { marginTop: 12, fontSize: 15, fontWeight: '400', minHeight: 44 },
  chips: { gap: 8, paddingBottom: 10 },
  chip: { backgroundColor: C.card, borderRadius: 16, paddingVertical: 7, paddingHorizontal: 12, borderWidth: 1, borderColor: C.border },
  chipActive: { backgroundColor: C.accent, borderColor: C.accent },
  chipText: { color: C.muted, fontSize: 13, fontWeight: '700' },
  chipTextActive: { color: C.accentText },
  histDate: { color: C.text, fontSize: 15, fontWeight: '700' },
  histValues: { color: C.muted, fontSize: 13, marginTop: 4, lineHeight: 19 },
  histNotes: { color: C.faint, fontSize: 13, marginTop: 4, fontStyle: 'italic' },
});
