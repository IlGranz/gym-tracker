import Ionicons from '@expo/vector-icons/Ionicons';
import * as DocumentPicker from 'expo-document-picker';
import { router, useFocusEffect } from 'expo-router';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as Updates from 'expo-updates';
import { useCallback, useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { showAlert } from '../../lib/alert';
import { Button, Card, Muted, SectionTitle } from '../../components/ui';
import { useActiveBarSpace } from '../../components/ActiveWorkoutBar';
import { dateKey, fmtRest, fmtShortDate, fmtTime } from '../../lib/format';
import { setHapticsEnabled, useHapticsEnabled } from '../../lib/haptics';
import { importWorkouts, parseImportFile, previewImport } from '../../lib/importData';
import { ensureExercise, getSetting, listExercises, setSetting, SETTING_KEEP_AWAKE } from '../../lib/repo';
import {
  isConfigured,
  MEASUREMENT_HEADER,
  measurementRows,
  pendingCounts,
  resendAll,
  SETTING_LAST_SYNC,
  SETTING_MEASURE_URL,
  SETTING_SECRET,
  SETTING_URL,
  syncInBackground,
  syncPending,
  testConnection,
  toCsv,
  WORKOUT_HEADER,
  workoutRows,
} from '../../lib/sheets';
import { APP_THEMES, C, R, S, setAppTheme, themed, useAppTheme } from '../../lib/theme';
import { QBreathe, QField, QHapticTester, QLoadingButton, QSegment, QStepper, QSwitch, qTabBarSpace, qText, QToast, QUnfold, useQ } from 'quiete';
import { useTopBarSpace } from '../../components/AppHeader';

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const topSpace = useTopBarSpace();
  const hapticsOn = useHapticsEnabled();
  // Also redraws this screen with the new colors when the theme changes.
  const themeName = useAppTheme();
  const { haptic } = useQ();
  const barSpace = useActiveBarSpace();
  const [url, setUrl] = useState(() => getSetting(SETTING_URL) ?? '');
  const [measureUrl, setMeasureUrl] = useState(() => getSetting(SETTING_MEASURE_URL) ?? '');
  const [secret, setSecret] = useState(() => getSetting(SETTING_SECRET) ?? '');
  const [block, setBlock] = useState(() => getSetting('block') ?? '');
  const [keepAwake, setKeepAwake] = useState(() => getSetting(SETTING_KEEP_AWAKE) === '1');
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [status, setStatus] = useState(() => readStatus());
  useFocusEffect(useCallback(() => setStatus(readStatus()), []));

  const [exercises, setExercises] = useState(() => listExercises());
  const [showAll, setShowAll] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showLink, setShowLink] = useState(() => !isConfigured());
  const [newName, setNewName] = useState('');
  const [newBodyweight, setNewBodyweight] = useState(false);
  const [newRest, setNewRest] = useState(120);
  useFocusEffect(useCallback(() => setExercises(listExercises()), []));

  const addExercise = () => {
    const name = newName.trim();
    if (!name) {
      showAlert('Nome mancante', 'Scrivi il nome dell’esercizio.');
      return;
    }
    if (exercises.some((e) => e.name.trim().toLowerCase() === name.toLowerCase())) {
      showAlert('Esercizio già presente', `«${name}» esiste già.`);
      return;
    }
    ensureExercise(name, newBodyweight, newRest);
    setExercises(listExercises());
    setNewName('');
    setNewBodyweight(false);
    setNewRest(120);
    setToast(`Esercizio «${name}» aggiunto.`);
  };

  const run = async (label: string, task: () => Promise<string | void>) => {
    setBusy(label);
    try {
      const msg = await task();
      if (msg) setToast(msg);
    } catch (e) {
      showAlert('Errore', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
      setStatus(readStatus());
    }
  };

  const saveConnection = () => {
    setSetting(SETTING_URL, url.trim() || null);
    setSetting(SETTING_MEASURE_URL, measureUrl.trim() || null);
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
        showAlert('Niente da importare', 'Tutti gli allenamenti del file sono già nell’app.');
        return;
      }
      const dup = p.duplicates ? `\n${p.duplicates} già presenti verranno saltati.` : '';
      showAlert('Importare?', `${p.workouts} allenamenti, ${p.sets} serie.${dup}`, [
        { text: 'Annulla', style: 'cancel' },
        {
          text: 'Importa',
          onPress: () => {
            const s = importWorkouts(file);
            const created = s.newExercises.length ? `\nNuovi esercizi: ${s.newExercises.join(', ')}.` : '';
            const sync = isConfigured() ? '\nOra li invio a Google Fogli.' : '';
            showAlert('Fatto', `Importati ${s.workouts} allenamenti (${s.sets} serie).${created}${sync}`);
            setStatus(readStatus());
            // Refresh the pending count once the background send is done.
            syncInBackground().finally(() => setStatus(readStatus()));
          },
        },
      ]);
    } catch (e) {
      showAlert('Errore', e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: topSpace, paddingBottom: qTabBarSpace(insets.bottom) + barSpace }]} keyboardShouldPersistTaps="handled">
        <SectionTitle>Allenamento</SectionTitle>
        <Card style={{ gap: S[4] }}>
          <QField
            label="Blocco corrente"
            help="Viene salvato su ogni nuovo allenamento e inviato a Fogli."
            hint="es. F1-B Cut"
            value={block}
            onChangeText={setBlock}
            onEndEditing={() => setSetting('block', block.trim() || null)}
          />
          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.switchTitle}>Schermo sempre acceso</Text>
              <Muted>Durante l’allenamento lo schermo non si spegne da solo</Muted>
            </View>
            <QSwitch
              label="Schermo sempre acceso"
              value={keepAwake}
              onValueChange={(v) => {
                setKeepAwake(v);
                setSetting(SETTING_KEEP_AWAKE, v ? '1' : null);
              }}
            />
          </View>
          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.switchTitle}>Vibrazione</Text>
              <Muted>Una breve vibrazione a ogni tocco</Muted>
            </View>
            <QSwitch label="Vibrazione" value={hapticsOn} onValueChange={setHapticsEnabled} />
          </View>
          <QUnfold show={hapticsOn}>
            <View style={{ gap: S[2], paddingTop: S[2] }}>
              <Muted>Prova le intensità</Muted>
              <QHapticTester />
            </View>
          </QUnfold>
        </Card>

        <SectionTitle>Aspetto</SectionTitle>
        <Card style={{ gap: S[3] }}>
          <View>
            <Text style={styles.switchTitle}>Tema</Text>
            <Muted>Il colore di pulsanti, grafici e dettagli</Muted>
          </View>
          <QSegment
            labels={APP_THEMES.map((t) => t.label)}
            index={APP_THEMES.findIndex((t) => t.name === themeName)}
            onChange={(i) => setAppTheme(APP_THEMES[i].name)}
          />
        </Card>

        <SectionTitle>Esercizi</SectionTitle>
        <Card style={{ gap: S[3] }}>
          <ToggleRow title="Nuovo esercizio" open={showNew} onPress={() => setShowNew((v) => !v)} />
          <QUnfold show={showNew}>
            <View style={{ gap: S[4] }}>
              <QField label="Nome" hint="es. Panca inclinata" value={newName} onChangeText={setNewName} />
              <View style={styles.switchRow}>
                <Text style={[styles.switchTitle, { flex: 1 }]}>Corpo libero</Text>
                <QSwitch label="Corpo libero" value={newBodyweight} onValueChange={setNewBodyweight} />
              </View>
              <View style={styles.switchRow}>
                <Text style={[styles.switchTitle, { flex: 1 }]}>Recupero</Text>
                <QStepper value={newRest} min={15} step={15} format={fmtRest} label="recupero" minusLabel="Meno recupero" plusLabel="Più recupero" onChange={setNewRest} />
              </View>
              <Button title="Aggiungi esercizio" small block onPress={addExercise} />
            </View>
          </QUnfold>
          <ToggleRow
            title={`Tutti gli esercizi (${exercises.length})`}
            open={showAll}
            onPress={() => setShowAll((v) => !v)}
          />
          <QUnfold show={showAll}>
            <View>
              {exercises.map((e) => (
                <Pressable
                  key={e.id}
                  style={styles.exerciseRow}
                  onPress={() => {
                    haptic('light');
                    router.push(`/esercizio/${e.id}`);
                  }}
                  accessibilityRole="button"
                >
                  <Text style={styles.exerciseName}>{e.name}</Text>
                  <Muted>{e.bodyweight ? 'Corpo libero' : 'Con carico'}</Muted>
                </Pressable>
              ))}
            </View>
          </QUnfold>
        </Card>

        <SectionTitle>Google Fogli</SectionTitle>
        <Card style={{ gap: S[3] }}>
          <Muted>{status}</Muted>
          <QUnfold show={busy === 'test' || busy === 'resend'}>
            <View style={styles.busy} accessibilityRole="progressbar" accessibilityLabel="Attendi">
              <QBreathe size={72} />
            </View>
          </QUnfold>
          <QLoadingButton
            label="Sincronizza ora"
            doneText="Google Fogli sincronizzato."
            block
            onPress={async () => {
              saveConnection();
              setBusy('sync');
              try {
                if (!isConfigured()) throw new Error('Inserisci prima l’indirizzo di uno script.');
                await syncPending();
              } finally {
                setBusy(null);
                setStatus(readStatus());
              }
            }}
          />
          <ToggleRow title="Collegamento" open={showLink} onPress={() => setShowLink((v) => !v)} />
          <QUnfold show={showLink}>
            <View style={{ gap: S[3] }}>
              <QField
                label="Script allenamenti"
                hint="https://script.google.com/macros/s/…/exec"
                value={url}
                onChangeText={setUrl}
                onEndEditing={saveConnection}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
              />
              <QField
                label="Script misure"
                hint="https://script.google.com/macros/s/…/exec"
                value={measureUrl}
                onChangeText={setMeasureUrl}
                onEndEditing={saveConnection}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
              />
              <QField
                label="Codice segreto"
                help="Facoltativo, uguale a SECRET nello script"
                value={secret}
                onChangeText={setSecret}
                onEndEditing={saveConnection}
                autoCapitalize="none"
                autoCorrect={false}
                secureTextEntry
              />
              <View style={styles.row}>
                <Button
                  title="Prova"
                  small
                  block
                  variant="secondary"
                  style={{ flex: 1 }}
                  disabled={!!busy}
                  onPress={() => {
                    saveConnection();
                    run('test', async () => `Collegato: ${await testConnection()}.`);
                  }}
                />
                <Button
                  title="Reinvia tutto"
                  small
                  block
                  variant="ghost"
                  style={{ flex: 1 }}
                  disabled={!!busy}
                  onPress={() =>
                    showAlert(
                      'Reinviare tutto?',
                      'Il foglio «Allenamenti» verrà riscritto da zero con i dati dell’app, e tutte le misure dell’app verranno scritte nel foglio delle misure.',
                      [
                        { text: 'Annulla', style: 'cancel' },
                        {
                          text: 'Reinvia',
                          onPress: () => {
                            saveConnection();
                            run('resend', async () => {
                              if (!isConfigured()) throw new Error('Inserisci prima l’indirizzo di uno script.');
                              await resendAll();
                              return 'Fogli riscritti con tutti i dati.';
                            });
                          },
                        },
                      ],
                    )
                  }
                />
              </View>
              <Muted>
                Incolla lo script giusto (cartella google-apps-script: Code.gs o Misure.gs) in Estensioni → Apps Script
                del foglio, poi Esegui il deployment come App web con accesso «Chiunque» e copia qui l’URL.
              </Muted>
            </View>
          </QUnfold>
        </Card>

        <SectionTitle>Dati</SectionTitle>
        <View style={styles.row}>
          <Button title="CSV allenamenti" small block variant="secondary" style={{ flex: 1 }} onPress={() => exportCsv('workouts')} />
          <Button title="CSV misure" small block variant="secondary" style={{ flex: 1 }} onPress={() => exportCsv('measurements')} />
        </View>
        <Button title="Importa allenamenti (file JSON)" small block variant="ghost" style={{ marginTop: S[3] }} onPress={pickImport} />

        <Muted style={styles.version}>{versionText()}</Muted>
      </ScrollView>
      <View style={[styles.toast, { bottom: qTabBarSpace(insets.bottom) - S[2] + barSpace }]} pointerEvents="box-none">
        <QToast message={toast} onHide={() => setToast(null)} />
      </View>
    </KeyboardAvoidingView>
  );
}

/** A tappable row that opens or closes the part below it. */
function ToggleRow({ title, open, onPress }: { title: string; open: boolean; onPress: () => void }) {
  const { haptic } = useQ();
  return (
    <Pressable
      style={styles.toggleRow}
      onPress={() => {
        haptic('light');
        onPress();
      }}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
    >
      <Text style={styles.switchTitle}>{title}</Text>
      <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={20} color={C.inkMuted} />
    </Pressable>
  );
}

/** Which code is running: the one built into the APK, or an update from EAS Update. */
function versionText(): string {
  if (!Updates.isEnabled) return 'Versione di sviluppo';
  const version = `Versione ${Updates.runtimeVersion ?? '?'}`;
  const at = Updates.createdAt;
  if (Updates.isEmbeddedLaunch || !at) return `${version} · codice dell'installazione`;
  return `${version} · aggiornamento del ${fmtShortDate(at.getTime())} alle ${fmtTime(at.getTime())}`;
}

function readStatus(): string {
  if (!isConfigured()) return 'Non collegato.';
  const p = pendingCounts();
  const last = Number(getSetting(SETTING_LAST_SYNC) ?? 0);
  const lastText = last ? `Ultima sincronizzazione: ${fmtShortDate(last)} alle ${fmtTime(last)}.` : 'Nessuna sincronizzazione ancora.';
  const pending = p.workouts + p.measurements + p.deletions;
  return pending > 0 ? `${lastText} Da inviare: ${pending}.` : `${lastText} Tutto inviato.`;
}

const styles = themed(() => StyleSheet.create({
  content: { padding: S[4], paddingBottom: S[7] },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: S[4] },
  busy: { alignItems: 'center', borderRadius: R.lg },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: S[3], minHeight: 56 },
  switchTitle: { ...qText.headline, color: C.ink },
  toggleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: S[3], minHeight: 44 },
  exerciseRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: S[3], minHeight: 44 },
  exerciseName: { ...qText.body, color: C.ink, flex: 1 },
  // bottom is set inline: just above the floating tab bar.
  toast: { position: 'absolute', left: S[4], right: S[4] },
  version: { marginTop: S[6], textAlign: 'center' },
}));
