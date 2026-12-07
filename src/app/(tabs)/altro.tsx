import * as DocumentPicker from 'expo-document-picker';
import { useFocusEffect } from 'expo-router';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Button, Card, Muted, SectionTitle } from '../../components/ui';
import { dateKey, fmtShortDate, fmtTime } from '../../lib/format';
import { importWorkouts, parseImportFile, previewImport } from '../../lib/importData';
import { getSetting, setSetting, SETTING_KEEP_AWAKE } from '../../lib/repo';
import {
  isConfigured,
  MEASUREMENT_HEADER,
  measurementRows,
  pendingCounts,
  resendAll,
  SETTING_LAST_SYNC,
  SETTING_SECRET,
  SETTING_URL,
  syncInBackground,
  syncPending,
  testConnection,
  toCsv,
  WORKOUT_HEADER,
  workoutRows,
} from '../../lib/sheets';
import { C } from '../../lib/theme';

export default function SettingsScreen() {
  const [url, setUrl] = useState(() => getSetting(SETTING_URL) ?? '');
  const [secret, setSecret] = useState(() => getSetting(SETTING_SECRET) ?? '');
  const [block, setBlock] = useState(() => getSetting('block') ?? '');
  const [keepAwake, setKeepAwake] = useState(() => getSetting(SETTING_KEEP_AWAKE) === '1');
  const [busy, setBusy] = useState<string | null>(null);
  const [status, setStatus] = useState(() => readStatus());
  useFocusEffect(useCallback(() => setStatus(readStatus()), []));

  const run = async (label: string, task: () => Promise<string | void>) => {
    setBusy(label);
    try {
      const msg = await task();
      if (msg) Alert.alert('Fatto', msg);
    } catch (e) {
      Alert.alert('Errore', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
      setStatus(readStatus());
    }
  };

  const saveConnection = () => {
    setSetting(SETTING_URL, url.trim() || null);
    setSetting(SETTING_SECRET, secret.trim() || null);
  };

  const exportCsv = (kind: 'workouts' | 'measurements') =>
    run('csv', async () => {
      const csv =
        kind === 'workouts' ? toCsv(WORKOUT_HEADER, workoutRows(null)) : toCsv(MEASUREMENT_HEADER, measurementRows(null));
      const name = `${kind === 'workouts' ? 'allenamenti' : 'misure'}-${dateKey(Date.now())}.csv`;
      const file = new File(Paths.cache, name);
      file.create({ overwrite: true });
      await file.write(csv);
      await Sharing.shareAsync(file.uri, { mimeType: 'text/csv', dialogTitle: name });
    });

  const pickImport = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/plain', '*/*'] });
      if (res.canceled || !res.assets[0]) return;
      const file = parseImportFile(await new File(res.assets[0].uri).text());
      const p = previewImport(file);
      if (p.workouts === 0) {
        Alert.alert('Niente da importare', 'Tutti gli allenamenti del file sono già nell’app.');
        return;
      }
      const dup = p.duplicates ? `\n${p.duplicates} già presenti verranno saltati.` : '';
      Alert.alert('Importare?', `${p.workouts} allenamenti, ${p.sets} serie.${dup}`, [
        { text: 'Annulla', style: 'cancel' },
        {
          text: 'Importa',
          onPress: () => {
            const s = importWorkouts(file);
            const created = s.newExercises.length ? `\nNuovi esercizi: ${s.newExercises.join(', ')}.` : '';
            const sync = isConfigured() ? '\nOra li invio a Google Fogli.' : '';
            Alert.alert('Fatto', `Importati ${s.workouts} allenamenti (${s.sets} serie).${created}${sync}`);
            setStatus(readStatus());
            // Refresh the pending count once the background send is done.
            syncInBackground().finally(() => setStatus(readStatus()));
          },
        },
      ]);
    } catch (e) {
      Alert.alert('Errore', e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <SectionTitle>Google Fogli</SectionTitle>
        <Card style={{ gap: 10 }}>
          <Text style={styles.label}>Indirizzo dello script (URL che finisce con /exec)</Text>
          <TextInput
            style={styles.input}
            value={url}
            onChangeText={setUrl}
            onEndEditing={saveConnection}
            placeholder="https://script.google.com/macros/s/…/exec"
            placeholderTextColor={C.faint}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
          />
          <Text style={styles.label}>Codice segreto (facoltativo, uguale a SECRET nello script)</Text>
          <TextInput
            style={styles.input}
            value={secret}
            onChangeText={setSecret}
            onEndEditing={saveConnection}
            placeholder="—"
            placeholderTextColor={C.faint}
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
          />
          <Muted style={{ fontSize: 13 }}>{status}</Muted>
          {busy && busy !== 'csv' ? <ActivityIndicator color={C.accent} /> : null}
          <View style={styles.row}>
            <Button
              title="Prova"
              small
              variant="secondary"
              style={{ flex: 1 }}
              disabled={!!busy}
              onPress={() => {
                saveConnection();
                run('test', async () => `Collegato a «${await testConnection()}».`);
              }}
            />
            <Button
              title="Sincronizza ora"
              small
              style={{ flex: 1.4 }}
              disabled={!!busy}
              onPress={() => {
                saveConnection();
                run('sync', async () => {
                  if (!isConfigured()) throw new Error('Inserisci prima l’indirizzo dello script.');
                  await syncPending();
                  return 'Dati inviati a Google Fogli.';
                });
              }}
            />
          </View>
          <Button
            title="Reinvia tutto"
            small
            variant="ghost"
            disabled={!!busy}
            onPress={() =>
              Alert.alert(
                'Reinviare tutto?',
                'I fogli «Allenamenti» e «Misure» verranno riscritti da zero con i dati dell’app.',
                [
                  { text: 'Annulla', style: 'cancel' },
                  {
                    text: 'Reinvia',
                    onPress: () => {
                      saveConnection();
                      run('resend', async () => {
                        if (!isConfigured()) throw new Error('Inserisci prima l’indirizzo dello script.');
                        await resendAll();
                        return 'Fogli riscritti con tutti i dati.';
                      });
                    },
                  },
                ],
              )
            }
          />
          <Muted style={{ fontSize: 12, lineHeight: 17 }}>
            Come collegarlo: nel tuo foglio Google apri Estensioni → Apps Script, incolla lo script del progetto
            (cartella google-apps-script), poi Esegui il deployment → Nuovo deployment → App web, con accesso «Chiunque».
            Copia qui l’URL che ti viene dato. Gli allenamenti vengono inviati da soli quando premi «Fine».
          </Muted>
        </Card>

        <SectionTitle>Allenamento</SectionTitle>
        <Card style={{ gap: 14 }}>
          <View>
            <Text style={styles.label}>Blocco corrente</Text>
            <TextInput
              style={styles.input}
              value={block}
              onChangeText={setBlock}
              onEndEditing={() => setSetting('block', block.trim() || null)}
              placeholder="es. F1-B Cut"
              placeholderTextColor={C.faint}
            />
            <Muted style={{ fontSize: 12, marginTop: 4 }}>Viene salvato su ogni nuovo allenamento e inviato a Fogli.</Muted>
          </View>
          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.switchTitle}>Schermo sempre acceso</Text>
              <Muted style={{ fontSize: 12 }}>Durante l’allenamento lo schermo non si spegne da solo</Muted>
            </View>
            <Switch
              value={keepAwake}
              onValueChange={(v) => {
                setKeepAwake(v);
                setSetting(SETTING_KEEP_AWAKE, v ? '1' : null);
              }}
              trackColor={{ true: C.accent, false: C.border }}
              thumbColor={C.text}
            />
          </View>
        </Card>

        <SectionTitle>Dati</SectionTitle>
        <View style={styles.row}>
          <Button title="CSV allenamenti" small variant="secondary" style={{ flex: 1 }} onPress={() => exportCsv('workouts')} />
          <Button title="CSV misure" small variant="secondary" style={{ flex: 1 }} onPress={() => exportCsv('measurements')} />
        </View>
        <Button title="Importa allenamenti (file JSON)" small variant="ghost" style={{ marginTop: 10 }} onPress={pickImport} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function readStatus(): string {
  if (!isConfigured()) return 'Non collegato.';
  const p = pendingCounts();
  const last = Number(getSetting(SETTING_LAST_SYNC) ?? 0);
  const lastText = last ? `Ultimo invio: ${fmtShortDate(last)} alle ${fmtTime(last)}.` : 'Nessun invio ancora.';
  const pending = p.workouts + p.measurements + p.deletions;
  return pending > 0 ? `${lastText} Da inviare: ${pending}.` : `${lastText} Tutto inviato.`;
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 48 },
  label: { color: C.muted, fontSize: 13, fontWeight: '700' },
  input: {
    backgroundColor: C.card2,
    color: C.text,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    marginTop: 4,
  },
  row: { flexDirection: 'row', gap: 10 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  switchTitle: { color: C.text, fontSize: 15, fontWeight: '700' },
});
