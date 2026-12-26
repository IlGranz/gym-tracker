import Ionicons from '@expo/vector-icons/Ionicons';
import { QIconButton } from 'quiete';
import {
  AlphaType,
  Canvas,
  ColorType,
  Fill,
  ImageShader,
  Shader,
  Skia,
  loadData,
  type SkImage,
} from '@shopify/react-native-skia';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { muscles, tint, type Summary } from '../lib/muscles';
import { Muted, Button } from './ui';
import { C } from '../lib/theme';

// Four angles per atlas, with the opposite views immediately below.
// Red = luminance. Green = group + 1 (0 is outside the silhouette).
const assets = [
  require('../../assets/muscles/angle0.webp'),
  require('../../assets/muscles/angle1.webp'),
  require('../../assets/muscles/angle2.webp'),
  require('../../assets/muscles/angle3.webp'),
  require('../../assets/muscles/angle4.webp'),
  require('../../assets/muscles/angle5.webp'),
  require('../../assets/muscles/angle6.webp'),
  require('../../assets/muscles/angle7.webp'),
  require('../../assets/muscles/angle8.webp'),
  require('../../assets/muscles/angle9.webp'),
  require('../../assets/muscles/angle10.webp'),
  require('../../assets/muscles/angle11.webp'),
];
const W = 480,
  H = 1000;
export type Pose = { image: SkImage; x: number; y: number };
export type Focus = { pose: Pose; id: number; cx: number; cy: number; scale: number };

function pose(image: SkImage, frame: number): Pose {
  return { image, x: (frame % 4) * W, y: frame >= 48 ? H : 0 };
}

// One sampler for both the displayed pixel and the pick mask. Use texel centers
// and constant indices so low-end Android GPUs never interpolate muscle IDs.
function shader() {
  return Skia.RuntimeEffect.Make(`
 uniform shader atlas;
 uniform float2 offset;
 uniform float ratio;
 ${muscles.map((_, i) => 'uniform float3 c' + i + ';').join('\n')}
 half4 main(float2 p){
  half4 pixel=atlas.eval(offset+floor(p*ratio)+0.5);
  float id=floor(pixel.g*255.0+0.5);
  if(id<0.5)return half4(0);
  float3 color=c0;
  ${muscles
    .slice(1)
    .map((_, i) => 'if(id>' + (i + 1.5) + ')color=c' + (i + 1) + ';')
    .join('\n')}
  return half4(color*pixel.r,1.0);
 }`);
}
export function Figure({
  source,
  width,
  stats,
  selected = 0,
}: {
  source: Pose;
  width: number;
  stats: Summary;
  selected?: number;
}) {
  const effect = useMemo(() => shader(), []);
  const uniforms = useMemo(() => {
    const colors = Object.fromEntries(
      stats.map((row) => {
        const hex = selected ? (row.id === selected ? '#b9dc87' : '#827869') : tint(row.direct);
        return ['c' + row.id, [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16) / 225)];
      }),
    );
    return { ...colors, ratio: W / width, offset: [source.x, source.y] };
  }, [selected, stats, width, source.x, source.y]);
  if (!effect) return <Muted>Mappa non disponibile. Seleziona un muscolo nell’elenco.</Muted>;
  return (
    <Canvas style={{ width, height: (width * H) / W }} pointerEvents="none">
      <Fill>
        <Shader source={effect} uniforms={uniforms}>
          <ImageShader image={source.image} fit="none" />
        </Shader>
      </Fill>
    </Canvas>
  );
}

function locate(source: Pose, requested: number, x = 240, y = 500, radius = 0): Focus | null {
  const data = source.image.readPixels(source.x, source.y, {
    width: W,
    height: H,
    alphaType: AlphaType.Opaque,
    colorType: ColorType.RGBA_8888,
  });
  if (!data) return null;
  let id = requested,
    best = radius ** 2;
  if (!id)
    for (let j = Math.max(0, Math.floor(y - radius)); j < Math.min(H, y + radius); j++) {
      for (let i = Math.max(0, Math.floor(x - radius)); i < Math.min(W, x + radius); i++) {
        const group = data[(j * W + i) * 4 + 1] - 1,
          d = (i - x) ** 2 + (j - y) ** 2;
        if (group > 0 && group < muscles.length && d < best) {
          best = d;
          id = group;
        }
      }
    }
  if (!id) return null;
  const unilateral = !requested && [4, 5, 6, 7, 8, 9, 11, 16].includes(id);
  let left = W,
    right = 0,
    top = H,
    bottom = 0;
  for (let k = 0; k < W * H; k++) {
    if (data[k * 4 + 1] !== id + 1) continue;
    const u = k % W,
      v = Math.floor(k / W);
    if (unilateral && u < W / 2 !== x < W / 2) continue;
    left = Math.min(left, u);
    right = Math.max(right, u);
    top = Math.min(top, v);
    bottom = Math.max(bottom, v);
  }
  if (left > right) return null;
  return {
    pose: source,
    id,
    cx: (left + right) / 2 / W,
    cy: (top + bottom) / 2 / H,
    scale: Math.min(2.45, 375 / (right - left + 1), 215 / (bottom - top + 1)),
  };
}

const decode = (index: number) => loadData(assets[index], (data) => Skia.Image.MakeImageFromEncoded(data));
export function MuscleBody({
  stats,
  onPick,
  onReady,
}: {
  stats: Summary;
  onPick: (f: Focus) => void;
  onReady: (choose: (id: number) => void) => void;
}) {
  const [width, setWidth] = useState(0),
    [frame, setFrame] = useState(0),
    [zoom, setZoom] = useState(false);
  const [atlas, setAtlas] = useState<{ index: number; image: SkImage } | null>(null);
  const [failed, setFailed] = useState(false),
    [retry, setRetry] = useState(0);
  const index = Math.floor((frame % 48) / 4);
  const front = useRef<SkImage | null>(null);
  const drag = useRef({ x: 0, y: 0, frame: 0, moved: false });
  useEffect(() => {
    let current = true;
    const load = index === 0 && front.current ? Promise.resolve(front.current) : decode(index);
    load
      .then((image) => {
        if (!current) return;
        if (!image) {
          setFailed(true);
          return;
        }
        if (!index) front.current = image;
        setAtlas({ index, image });
        setFailed(false);
      })
      .catch(() => {
        if (current) setFailed(true);
      });
    return () => {
      current = false;
    };
  }, [index, retry]);
  useEffect(() => {
    onReady((id) => {
      const image = front.current;
      if (!image) return;
      const back = [2, 3, 6, 8, 13, 14, 15].includes(id);
      const hit = locate(pose(image, back ? 48 : 0), id) ?? locate(pose(image, back ? 0 : 48), id);
      if (hit) onPick(hit);
    });
  }, [onReady, onPick]);
  const size = Math.min(width * (zoom ? 0.8 : 0.5), zoom ? 380 : 238);
  const rotate = (n: number) => setFrame(((n % 96) + 96) % 96);
  return (
    <View style={{ gap: 8 }}>
      <View
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        style={{
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'row',
          height: size ? (size * H) / W : 320,
        }}
      >
        {atlas && size > 0 ? (
          [0, 48].slice(0, zoom ? 1 : 2).map((delta) => {
            const displayed = atlas.index === index ? frame : atlas.index * 4 + (frame >= 48 ? 48 : 0);
            const source = pose(atlas.image, (displayed + delta) % 96);
            return (
              <View
                key={delta}
                onStartShouldSetResponder={() => true}
                onResponderGrant={(e) => {
                  drag.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY, frame, moved: false };
                }}
                onResponderMove={(e) => {
                  const d = drag.current,
                    dx = e.nativeEvent.pageX - d.x;
                  if (Math.abs(dx) > 10 || d.moved) {
                    d.moved = true;
                    rotate(d.frame + Math.round((dx * 96) / width));
                  }
                }}
                onResponderTerminationRequest={() => !drag.current.moved}
                onResponderRelease={(e) => {
                  const d = drag.current;
                  if (d.moved || Math.abs(e.nativeEvent.pageY - d.y) > 14) return;
                  const hit = locate(
                    source,
                    0,
                    (e.nativeEvent.locationX * W) / size,
                    (e.nativeEvent.locationY * W) / size,
                    (14 * W) / size,
                  );
                  if (hit) onPick(hit);
                }}
              >
                <Figure source={source} width={size} stats={stats} />
              </View>
            );
          })
        ) : failed ? (
          <Muted>Impossibile caricare il modello.</Muted>
        ) : (
          <ActivityIndicator color={C.accentInk} />
        )}
      </View>
      {failed && <Button title="Riprova" onPress={() => setRetry((r) => r + 1)} />}
      <View style={{ flexDirection: 'row', justifyContent: 'space-evenly', alignItems: 'center' }}>
        <QIconButton
          flat
          color={C.accentInk}
          label="Ruota a sinistra"
          icon={(color, size) => <Ionicons name="chevron-back" size={size} color={color} />}
          onPress={() => rotate(frame - 12)}
        />
        <Pressable
          onPress={() => rotate(0)}
          accessibilityRole="button"
          accessibilityLabel="Torna alla vista iniziale"
          style={{ padding: 10 }}
        >
          <Muted>{frame ? Math.round(frame * 3.75) + '°' : 'Ruota'}</Muted>
        </Pressable>
        <QIconButton
          flat
          color={C.accentInk}
          label="Ruota a destra"
          icon={(color, size) => <Ionicons name="chevron-forward" size={size} color={color} />}
          onPress={() => rotate(frame + 12)}
        />
        <QIconButton
          flat
          color={C.accentInk}
          label="Cambia ingrandimento"
          icon={(color, size) => <Ionicons name="search-outline" size={size} color={color} />}
          onPress={() => setZoom(!zoom)}
        />
      </View>
    </View>
  );
}
