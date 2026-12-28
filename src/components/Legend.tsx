import { memo } from 'react';
import { View } from 'react-native';
import { VOLUME_LEVELS } from '../lib/muscleVolume';
import { IVORY } from './BodyCanvas';
import { Muted } from './ui';

export const VOLUME_LEGEND = [{ label: 'Nessuna', color: IVORY }, ...VOLUME_LEVELS.map((l) => ({ label: l.name, color: l.color }))];

/** What the colors of the 3D body mean. */
export const Legend = memo(function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <View
      style={{
        flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 12, rowGap: 6, minHeight: 56, alignContent: 'center',
        borderTopWidth: 1, borderColor: '#ffffff09', paddingTop: 10,
      }}
    >
      {items.map((i) => (
        <View key={i.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          <View style={{ backgroundColor: i.color, width: 12, height: 12, borderRadius: 4 }} />
          <Muted>{i.label}</Muted>
        </View>
      ))}
    </View>
  );
});
