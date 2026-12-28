import { QField, QSwitch, qText } from 'quiete';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { dayToTs } from '../lib/days';
import { fmtDecimal, fmtLongDate, parseNum } from '../lib/format';
import { saveConfig, setInclusion, type ExerciseConfig } from '../lib/strength/config';
import { muscles } from '../lib/muscles';
import { setLink } from '../lib/strength/links';
import { FORZA } from '../lib/strength/rules';
import type { StrengthModel, Tracked } from '../lib/strength/score';
import { C } from '../lib/theme';
import { BLOCKS, progressText } from './StrengthDetail';
import { Button, Card, Muted } from './ui';

const title = () => ({ ...qText.headline, color: C.ink });
function Toggle({ label, help, value, onChange }: { label: string; help?: string; value: boolean; onChange: (on: boolean) => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <View style={{ flex: 1 }}>
        <Text style={title()}>{label}</Text>
        {help && <Muted>{help}</Muted>}
      </View>
      <QSwitch label={label} value={value} onValueChange={onChange} />
    </View>
  );
}
function Line({ name, note, onPress }: { name: string; note: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={{ minHeight: 48, paddingVertical: 6, justifyContent: 'center' }}>
      <Text style={{ ...qText.body, color: C.ink }}>{name} ›</Text>
      <Muted>{note}</Muted>
    </Pressable>
  );
}

/** Below the map: what enters the score, what waits for a confirmation and what is not linked. */
export function StrengthExercises({ model, day, onOpen, onLink, onChanged }: {
  model: StrengthModel;
  day: number;
  onOpen: (t: Tracked) => void;
  onLink: (e: { id: number; name: string }) => void;
  onChanged: () => void;
}) {
  const waiting = model.tracked.filter((t) => t.block === 'variant' || t.block === 'ratio');
  const others = model.tracked.filter((t) => !waiting.includes(t));
  const toggle = (kind: 'machines' | 'cables') => (on: boolean) => {
    setInclusion(kind, on);
    onChanged();
  };
  return (
    <>
      {!!waiting.length && (
        <Card style={{ gap: 4 }}>
          <Text style={[title(), { marginBottom: 2 }]}>Da confermare</Text>
          <Muted>Danno punti solo dopo la tua conferma.</Muted>
          {waiting.map((t) => (
            <Line key={t.id} name={t.name} note={t.block === 'ratio' ? 'Rapporto 1:1 e configurazione costante' : t.spec.note} onPress={() => onOpen(t)} />
          ))}
        </Card>
      )}
      <Card style={{ gap: 14 }}>
        <Toggle label="Conta le macchine" help="Leg press, leg extension, leg curl, calf." value={model.inclusion.machines} onChange={toggle('machines')} />
        <Toggle label="Conta i cavi" help="Pulley, pushdown, curl e alzate al cavo." value={model.inclusion.cables} onChange={toggle('cables')} />
      </Card>
      <Card style={{ gap: 4 }}>
        <Text style={[title(), { marginBottom: 6 }]}>Esercizi e attrezzi</Text>
        {others.map((t) => (
          <Line
            key={t.id}
            name={t.name}
            note={[
              [t.config.tool, t.config.brand, t.config.model].filter(Boolean).join(' '),
              t.block && BLOCKS[t.block],
              progressText(model.progress(t, day)),
            ]
              .filter(Boolean)
              .join(' · ')}
            onPress={() => onOpen(t)}
          />
        ))}
        {!others.length && <Muted>Compariranno qui dopo il primo allenamento.</Muted>}
      </Card>
      {!!model.unlinked.length && (
        <Card style={{ gap: 4 }}>
          <Text style={[title(), { marginBottom: 2 }]}>Non collegati</Text>
          <Muted>Il nome non corrisponde a nessun esercizio delle soglie. Puoi sceglierlo tu.</Muted>
          {model.unlinked.map((e) => (
            <Line key={e.id} name={e.name} note="Scegli il collegamento" onPress={() => onLink(e)} />
          ))}
        </Card>
      )}
      <Muted>{`${FORZA.scope} Soglie versione ${FORZA.version}.`}</Muted>
    </>
  );
}

/** Links an exercise of the diary to one of the thresholds. */
export function StrengthLink({ exercise, onDone }: { exercise: { id: number; name: string }; onDone: () => void }) {
  const choose = (spec: string | null) => {
    setLink(exercise.id, spec);
    onDone();
  };
  return (
    <>
      <Muted>Scegli solo se è proprio lo stesso esercizio. Il diario e il volume non cambiano.</Muted>
      <Button title="Non collegare" variant="secondary" onPress={() => choose(null)} />
      <Card style={{ gap: 4 }}>
        {[...FORZA.specs.values()].map((s) => (
          <Line key={s.id} name={s.name} note={[s.muscle && muscles[s.muscle], s.note].filter(Boolean).join(' · ') || 'Solo progresso personale'} onPress={() => choose(s.id)} />
        ))}
      </Card>
    </>
  );
}

export function StrengthSetup({ tracked, today, onDone, onRelink }: { tracked: Tracked; today: number; onDone: () => void; onRelink: () => void }) {
  const { spec } = tracked;
  const [config, setConfig] = useState<ExerciseConfig>(tracked.config);
  const [step, setStep] = useState(fmtDecimal(tracked.config.step, 2));
  const set = (patch: Partial<ExerciseConfig>) => setConfig({ ...config, ...patch });
  const stepValue = parseNum(step);
  const badStep = stepValue == null || stepValue < 0.25 || stepValue > 50;
  const field = (label: string, key: 'tool' | 'brand' | 'model' | 'seat' | 'feet' | 'notes', multiline = false) => (
    <QField label={label} value={config[key]} onChangeText={(value) => set({ [key]: value })} multiline={multiline} />
  );
  return (
    <>
      <Muted>Vale solo per Forza. Carichi, volume, record e Google Sheets non cambiano.</Muted>
      {spec.mode !== 'personal_only' && spec.mode !== 'detail_only' && (
        <Card style={{ gap: 14 }}>
          <Toggle
            label="Conta nei punti"
            help="Spento, restano il diario e il progresso personale."
            value={config.counted}
            onChange={(counted) => set({ counted })}
          />
          {spec.confirmVariant && (
            <Toggle label="È questa variante" help={spec.note} value={config.variantConfirmed} onChange={(variantConfirmed) => set({ variantConfirmed })} />
          )}
          {spec.mode === 'conditional' && (
            <Toggle
              label="Rapporto 1:1 e configurazione costante"
              help="Se il rapporto è diverso o non lo sai, lascia spento: resta il progresso personale."
              value={config.ratioConfirmed}
              onChange={(ratioConfirmed) => set({ ratioConfirmed })}
            />
          )}
        </Card>
      )}
      <Card style={{ gap: 14 }}>
        {field('Attrezzo', 'tool')}
        {field('Marca', 'brand')}
        {field('Modello', 'model')}
        {field('Posizione della seduta', 'seat')}
        {field('Posizione dei piedi', 'feet')}
        {field('Note', 'notes', true)}
        <QField
          label="Scatto minimo del carico (kg)"
          value={step}
          onChangeText={setStep}
          keyboardType="decimal-pad"
          help="Serve ad arrotondare i traguardi."
          error={badStep ? 'Scrivi un numero tra 0,25 e 50.' : null}
        />
      </Card>
      <Card style={{ gap: 10 }}>
        <Text style={title()}>Hai cambiato attrezzo o regolazione?</Text>
        <Muted>Le serie prima e dopo il cambio non vengono confrontate tra loro. Il diario resta intero.</Muted>
        {config.changes.map((d) => (
          <View key={d} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Muted>{`Cambio del ${fmtLongDate(dayToTs(d))}`}</Muted>
            <Button title="Togli" small variant="ghost" onPress={() => set({ changes: config.changes.filter((x) => x !== d) })} />
          </View>
        ))}
        {!config.changes.includes(today) && (
          <Button
            title="Segna un cambio da oggi"
            variant="secondary"
            // The 1:1 answer was about the machine before.
            onPress={() => set({ changes: [...config.changes, today], ratioConfirmed: false })}
          />
        )}
      </Card>
      <Button
        title="Salva"
        disabled={badStep}
        onPress={() => {
          saveConfig(tracked.id, { ...config, step: stepValue! });
          onDone();
        }}
      />
      <Button title="Cambia collegamento" variant="ghost" onPress={onRelink} />
      <Muted>{`Collegato a: ${spec.name}.`}</Muted>
    </>
  );
}
