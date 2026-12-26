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
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';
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
export type Focus = {
  pose: Pose;
  id: number;
  cx: number;
  cy: number;
  spanX: number;
  spanY: number;
  origin?: { x: number; y: number; width: number };
};

function pose(image: SkImage, frame: number): Pose {
  return { image, x: (frame % 4) * W, y: frame >= 48 ? H : 0 };
}

// One sampler for both the displayed pixel and the pick mask. Use texel centers
// and constant indices so low-end Android GPUs never interpolate muscle IDs.
function shader() {
  return Skia.RuntimeEffect.Make(`
 uniform shader atlas;
 uniform float2 offset;
 uniform float3 placement;
 uniform float2 highlight;
 ${muscles.map((_, i) => 'uniform float3 c' + i + ';').join('\n')}
 half4 sampleBody(float2 uv){
  half4 pixel=atlas.eval(offset+uv+0.5);
  float id=floor(pixel.g*255.0+0.5);
  if(id<0.5)return half4(0);
  float3 color=c0;
  ${muscles
    .slice(1)
    .map((_, i) => 'if(id>' + (i + 1.5) + ')color=c' + (i + 1) + ';')
    .join('\n')}
  float3 lit=abs(id-highlight.x)<0.5 ? float3(185,220,135)*1.06 : float3(195,179,156)*0.68;
  return half4(mix(color,lit,highlight.y)*(pixel.r/225.0),1.0);
 }
 half4 main(float2 p){
  float2 uv=(p-placement.xy)/placement.z-0.5;
  if(uv.x<0.0||uv.x>=479.0||uv.y<0.0||uv.y>=999.0)return half4(0);
  float2 a=floor(uv), f=fract(uv);
  // Interpolate finished colors, never the encoded muscle indices.
  return mix(mix(sampleBody(a),sampleBody(a+float2(1,0)),f.x),
             mix(sampleBody(a+float2(0,1)),sampleBody(a+float2(1,1)),f.x),f.y);
 }`);
}

export function Figure({
  source,
  width,
  stats,
  camera,
}: {
  source: Pose;
  width: number;
  stats: Summary;
  camera?: { focus: Focus; progress: SharedValue<number>; height: number; hero: number };
}) {
  const effect = useMemo(() => shader(), []);
  const base = useMemo(
    () =>
      Object.fromEntries(
        stats.map((row) => {
          const hex = tint(row.direct);
          return ['c' + row.id, [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16))];
        }),
      ),
    [stats],
  );
  const focus = camera?.focus;
  const hero = camera?.hero ?? 0;
  const start = focus?.origin ?? { x: 0, y: 0, width };
  const end = focus
    ? Math.min((width * 0.78) / Math.max(88, focus.spanX), (hero * 0.54) / Math.max(80, focus.spanY), width / 210)
    : width / W;
  const dx = focus ? width / 2 - end * focus.cx : 0;
  const dy = focus ? hero * 0.54 + 8 - end * focus.cy : 0;
  const progress = camera?.progress;
  const selected = (focus?.id ?? 0) + 1;
  const ox = source.x,
    oy = source.y;
  const uniforms = useDerivedValue(() => {
    const t = progress?.value ?? 0;
    return {
      ...base,
      offset: [ox, oy],
      highlight: [selected, t],
      placement: [
        start.x + (dx - start.x) * t,
        start.y + (dy - start.y) * t,
        start.width / W + (end - start.width / W) * t,
      ],
    };
  });
  if (!effect) return <Muted>Mappa non disponibile. Seleziona un muscolo nell’elenco.</Muted>;
  return (
    <Canvas style={{ width, height: camera?.height ?? (width * H) / W }} pointerEvents="none">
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
  // The V3 camera trims the outer few percent of pixels to ignore tiny
  // outliers on the opposite side of the silhouette.
  const xs = new Uint32Array(W),
    ys = new Uint32Array(H),
    side = new Uint32Array(W);
  let total = 0,
    single = 0;
  for (let k = 0; k < W * H; k++) {
    if (data[k * 4 + 1] !== id + 1) continue;
    const u = k % W;
    xs[u]++;
    ys[Math.floor(k / W)]++;
    total++;
    if (unilateral && u < W / 2 === x < W / 2) {
      side[u]++;
      single++;
    }
  }
  if (!total) return null;
  function quantile(hist: Uint32Array, q: number, n = total) {
    let target = Math.floor(n * q);
    for (let i = 0; i < hist.length; i++) {
      target -= hist[i];
      if (target < 0) return i;
    }
    return hist.length - 1;
  }
  const left = quantile(xs, 0.04),
    right = quantile(xs, 0.96),
    top = quantile(ys, 0.035),
    bottom = quantile(ys, 0.965);
  return {
    pose: source,
    id,
    cx: single ? quantile(side, 0.5, single) : (left + right) / 2,
    cy: (top + bottom) / 2,
    spanX: single ? 110 : right - left,
    spanY: bottom - top,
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
  // Only retain the two neighboring atlases and the active one while rotating.
  const neighbors = useRef(new Map<number, ReturnType<typeof decode>>());
  const drag = useRef({ x: 0, y: 0, frame: 0, moved: false });
  useEffect(() => {
    let current = true;
    const cache = neighbors.current;
    const adjacent = [(index + 11) % 12, (index + 1) % 12];
    for (const key of cache.keys()) if (key !== index && !adjacent.includes(key)) cache.delete(key);
    function request(key: number) {
      const pending = cache.get(key);
      if (pending) return pending;
      const task = key === 0 && front.current ? Promise.resolve(front.current) : decode(key).catch(() => null);
      cache.set(key, task);
      return task;
    }
    const load = request(index);
    load
      .then((image) => {
        if (!current) return;
        if (!image) {
          cache.delete(index);
          setFailed(true);
          return;
        }
        if (!index) front.current = image;
        setAtlas({ index, image });
        setFailed(false);
        adjacent.forEach(request);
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
  const size = Math.min(width * (zoom ? 0.78 : 0.5), zoom ? 380 : 238);
  const rotate = (n: number) => setFrame(((n % 96) + 96) % 96);
  return (
    <View style={{ gap: 0 }}>
      <View
        collapsable={false}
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
            // Keep the nearest available angle across the 0/360 and 180 degree seams.
            const first = atlas.index * 4;
            const relative = ((frame - first + 120) % 48) - 24;
            const displayed = (frame - relative + Math.min(3, Math.max(0, relative)) + 96) % 96;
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
                  if (hit) {
                    const { pageX, pageY, locationX, locationY } = e.nativeEvent;
                    onPick({ ...hit, origin: { x: pageX - locationX, y: pageY - locationY, width: size } });
                  }
                }}
              >
                <View
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    bottom: size * 0.012,
                    left: size * 0.17,
                    width: size * 0.66,
                    height: size * 0.045,
                    borderRadius: 100,
                    backgroundColor: '#08090a',
                    boxShadow: '0px 1px 9px 3px #000000aa',
                  }}
                />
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
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'space-evenly',
          alignItems: 'center',
          alignSelf: 'center',
          width: '84%',
        }}
      >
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
          style={{ padding: 10, flexDirection: 'row', alignItems: 'center', gap: 6 }}
        >
          <Ionicons name="sync-outline" size={17} color={C.inkMuted} />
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
