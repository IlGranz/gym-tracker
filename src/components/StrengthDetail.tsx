import { QProgress, qText } from 'quiete';
import { Fragment, useMemo } from 'react';
import { Text, View } from 'react-native';
import { dayToTs } from '../lib/days';
import { fmtDayMonth, fmtDecimal, fmtLongDate } from '../lib/format';
import { floorPoints, fmtPoints, levelProgress, pointsColor } from '../lib/strength/points';
import { FORZA } from '../lib/strength/rules';
import {
  doubts, nextGoal, type Block, type Item, type MuscleStrength, type Performance, type Progress, type SetProblem, type StrengthModel, type Tracked,
} from '../lib/strength/score';
import { LineChart } from './LineChart';
import { DetailRow, details, DetailTitle } from './MuscleDetail';
import { Button } from './ui';

export const BLOCKS: Record<Block, string> = {
  variant: 'Variante da confermare',
  ratio: 'Rapporto del cavo da confermare',
  personal: 'Solo progresso personale',
  detail: 'Solo dettaglio',
  off: 'Escluso dai punti',
  machines: 'Macchine escluse',
  cables: 'Cavi esclusi',
};
const PROBLEMS: Record<SetProblem, string> = {
  bodyweight: 'Manca il peso corporeo',
  kg: 'Carico mancante da verificare',
  reps: 'Ripetizioni non valide',
  rir: 'RIR oltre 2',
  long: 'Oltre 12 ripetizioni equivalenti',
};
const rated = (group: number) => FORZA.firstEligible.has(group) || FORZA.weighted.has(group);
/** Why a muscle is grey, in a few words. */
export function whyGrey(group: number, m: MuscleStrength): string {
  if (!rated(group)) return 'Nessun esercizio lo rappresenta';
  const [first] = m.items;
  if (!first) return 'Nessuna serie nei 90 giorni';
  return first.tracked.block ? BLOCKS[first.tracked.block] : first.problem ? PROBLEMS[first.problem] : 'Nessuna serie valida';
}
const kg = (n: number) => fmtDecimal(n, 2) + ' kg';
const reps = (n: number) => `${n} ${n === 1 ? 'ripetizione' : 'ripetizioni'}`;
function setText(p: Performance): string {
  if (p.path === 'free') return `corpo libero × ${p.reps}`;
  const load = p.path === 'added' ? '+' + kg(p.weight!) : kg(p.weight!);
  return `${load} × ${p.reps} · RIR ${p.rir == null ? '0 stimato' : fmtDecimal(p.rir)}`;
}
export function progressText(p: Progress | null): string {
  if (!p) return 'Solo diario';
  if (p.change == null) return `Solo diario, ${p.sessions.length} di 3 sedute per la base`;
  const sign = p.change > 0 ? '+' : p.change < 0 ? '−' : '';
  return `${sign}${fmtDecimal(Math.abs(p.change) * 100)}% dalla tua base`;
}

function Row({ item, first, progress }: { item: Item; first: boolean; progress: Progress | null }) {
  const { tracked, best, share } = item;
  const state = share
    ? `${fmtPoints(best!.points!)} · ${Math.round(share * 100)}%`
    : tracked.block
      ? BLOCKS[tracked.block]
      : item.problem
        ? PROBLEMS[item.problem]
        : 'Riserva';
  return (
    <View style={{ paddingVertical: 11, borderTopWidth: first ? 0 : 1, borderColor: '#ffffff0d', gap: 3 }}>
      <View accessible style={{ flexDirection: 'row', gap: 10 }}>
        <Text style={[details.label, { fontSize: 13 }]}>{tracked.name}</Text>
        <Text style={{ ...qText.headline, fontSize: 13, color: share ? '#eef2f5' : '#a6afb6', flexShrink: 1, textAlign: 'right' }}>{state}</Text>
      </View>
      {best && (
        <Text style={details.note}>
          {`${setText(best)}, ${fmtDayMonth(dayToTs(best.day))}`}
          {!share && (!tracked.block || tracked.block === 'detail') && best.points != null ? ` · ${fmtPoints(best.points)} punti` : ''}
        </Text>
      )}
      <Text style={details.note}>{progressText(progress)}</Text>
    </View>
  );
}

/** Strength of a muscle on the selected day: level, reference set, next goals and what it is made of. */
export function StrengthDetail({ model, group, day, onConfirm, onSetup }: {
  model: StrengthModel;
  group: number;
  day: number;
  onConfirm: (t: Tracked) => void;
  onSetup: (t: Tracked) => void;
}) {
  const m = model.at(day)[group];
  const trend = useMemo(() => model.trend(group, day).map((p) => ({ x: dayToTs(p.day), y: floorPoints(p.value) })), [model, group, day]);
  const lead = m.items.find((i) => i.share > 0);
  const best = lead?.best;
  const level = m.level == null ? null : FORZA.levels[m.level];
  const next = m.level == null ? undefined : FORZA.levels[m.level + 1];
  const progress = m.points == null ? null : levelProgress(m.points);
  const goal = nextGoal(m, model.bodyweight(day)?.kg ?? null);
  const record = lead && model.record(lead.tracked, day);
  const counted = m.items.filter((i) => i.share > 0);
  const unsure = [...new Set(counted.flatMap(doubts))];
  const pending = m.items.filter((i) => i.tracked.block === 'variant' || i.tracked.block === 'ratio');
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ width: 15, height: 15, borderRadius: 5, backgroundColor: pointsColor(m.points) }} />
        <Text style={{ ...qText.headline, fontSize: 18, color: '#eef2f5', flex: 1 }}>{level?.name ?? 'Non valutato'}</Text>
        {m.points != null && (
          <Text accessibilityLabel={`${fmtPoints(m.points)} punti su 100`} style={{ ...qText.headline, fontSize: 28, lineHeight: 36, color: '#eef2f5', fontVariant: ['tabular-nums'] }}>
            {fmtPoints(m.points)}
            <Text style={{ fontSize: 13, color: '#a6afb6' }}> / 100</Text>
          </Text>
        )}
      </View>
      {next && progress != null && (
        <View style={{ marginTop: 10, gap: 6 }}>
          <QProgress value={progress} label={`Verso ${next.name}`} />
          <Text style={details.note}>{`${Math.floor(progress * 100 + 1e-6)}% della fascia, verso ${next.name}`}</Text>
        </View>
      )}
      {m.points == null && <Text style={[details.note, { marginTop: 8 }]}>{whyGrey(group, m)}.</Text>}

      {pending.map(({ tracked: t }) => (
        <View key={t.id} style={[details.card, { paddingVertical: 14, gap: 10 }]}>
          <Text style={[details.label, { fontSize: 14 }]}>
            {t.block === 'ratio' ? `${t.name}: la colonna ha rapporto 1:1 e la configurazione è sempre la stessa?` : `${t.name}: è questa variante?`}
          </Text>
          {t.block === 'variant' && <Text style={details.note}>{t.spec.note}.</Text>}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button title="Confermo" small onPress={() => onConfirm(t)} />
            <Button title="Dettagli" small variant="ghost" onPress={() => onSetup(t)} />
          </View>
        </View>
      ))}

      {lead && best && (
        <>
          <DetailTitle>Serie di riferimento</DetailTitle>
          <View style={details.card}>
            <DetailRow first label={lead.tracked.name} value={fmtLongDate(dayToTs(best.day))} />
            <DetailRow label="Serie" value={setText(best)} />
            {best.oneRm != null && <DetailRow label="Massimale stimato" value={kg(best.oneRm)} />}
            <DetailRow
              label="Peso corporeo"
              tag={best.bodyweightEstimated ? 'pesata precedente' : undefined}
              value={best.bodyweight == null ? 'non serve' : kg(best.bodyweight)}
            />
            {record && (
              <DetailRow
                label="Record assoluto"
                value={`${record.unit === 'reps' ? reps(record.value) : (record.unit === 'added' ? '+' : '') + kg(record.value)}, ${fmtDayMonth(dayToTs(record.day))}`}
              />
            )}
          </View>
        </>
      )}

      {goal && (
        <>
          <DetailTitle>{`Prossimo traguardo · ${FORZA.levels[goal.level].name}`}</DetailTitle>
          {goal.options.map(({ item, epley, freeReps, addedKg }) => (
            <Fragment key={item.tracked.id}>
              <View style={details.card}>
                {epley && (
                  <>
                    <DetailRow first label={item.tracked.name} value={kg(epley.oneRm)} />
                    <DetailRow label="Mancano" value={epley.missing ? kg(epley.missing) : 'niente, basta ripetere la serie'} />
                    {epley.targets.map((t) => (
                      <DetailRow key={t.reps} label={`${t.reps} ripetizioni a RIR 0`} value={kg(t.weight)} />
                    ))}
                  </>
                )}
                {freeReps != null && <DetailRow first label="A corpo libero" value={reps(freeReps)} />}
                {addedKg != null && <DetailRow first={freeReps == null} label={freeReps == null ? 'Con zavorra' : 'Oppure con zavorra'} value={`+${kg(addedKg)} × 1`} />}
                {!epley && freeReps == null && addedKg == null && <DetailRow first label="Con zavorra" value="serve una pesata" />}
              </View>
            </Fragment>
          ))}
          <Text style={[details.note, { marginTop: 8 }]}>
            {goal.needsMore ? 'Un solo esercizio non basta: serve migliorarli entrambi.' : ''}
            {!goal.needsMore && counted.length > 1
              ? goal.options.length > 1
                ? 'Basta uno dei due, con l’altro invariato. '
                : `Con ${counted.find((i) => i !== goal.options[0].item)!.tracked.name} invariato. `
              : ''}
            {!goal.needsMore && goal.bodyweight != null
              ? `Calcolato a ${fmtDecimal(goal.bodyweight, 2)} kg di peso corporeo${best?.bodyweight != null && goal.bodyweight !== best.bodyweight ? `, la serie era a ${fmtDecimal(best.bodyweight, 2)} kg` : ''}.`
              : ''}
          </Text>
        </>
      )}

      {!!m.items.length && (
        <>
          <DetailTitle>Esercizi nei 90 giorni</DetailTitle>
          <View style={details.card}>
            {m.items.map((i, n) => (
              <Row key={i.tracked.id} item={i} first={!n} progress={model.progress(i.tracked, day)} />
            ))}
          </View>
        </>
      )}
      {!!unsure.length && <Text style={[details.note, { marginTop: 8 }]}>{`Stima meno sicura: ${unsure.join(', ')}.`}</Text>}

      {trend.length > 1 && (
        <>
          <DetailTitle>Punti nel tempo</DetailTitle>
          <View style={[details.card, { paddingVertical: 12 }]}>
            <LineChart points={trend} height={110} />
          </View>
        </>
      )}
    </>
  );
}
