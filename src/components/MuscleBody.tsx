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
import { useEffect, useCallback, useMemo, useRef, useState } from 'react';
import {
  useDerivedValue,
  useSharedValue,
  withTiming,
  cancelAnimation,
  type SharedValue,
} from 'react-native-reanimated';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { muscles, tint, type Summary } from '../lib/muscles';
import { Muted, Button } from './ui';
import { C } from '../lib/theme';

const spin = [
  require('../../assets/muscles/spin0.webp'),
  require('../../assets/muscles/spin1.webp'),
  require('../../assets/muscles/spin2.webp'),
  require('../../assets/muscles/spin3.webp'),
];
const detail = [
  require('../../assets/muscles/detail0.webp'),
  require('../../assets/muscles/detail1.webp'),
  require('../../assets/muscles/detail2.webp'),
  require('../../assets/muscles/detail3.webp'),
  require('../../assets/muscles/detail4.webp'),
  require('../../assets/muscles/detail5.webp'),
  require('../../assets/muscles/detail6.webp'),
  require('../../assets/muscles/detail7.webp'),
  require('../../assets/muscles/detail8.webp'),
  require('../../assets/muscles/detail9.webp'),
  require('../../assets/muscles/detail10.webp'),
  require('../../assets/muscles/detail11.webp'),
  require('../../assets/muscles/detail12.webp'),
  require('../../assets/muscles/detail13.webp'),
  require('../../assets/muscles/detail14.webp'),
  require('../../assets/muscles/detail15.webp'),
  require('../../assets/muscles/detail16.webp'),
  require('../../assets/muscles/detail17.webp'),
  require('../../assets/muscles/detail18.webp'),
  require('../../assets/muscles/detail19.webp'),
  require('../../assets/muscles/detail20.webp'),
  require('../../assets/muscles/detail21.webp'),
  require('../../assets/muscles/detail22.webp'),
  require('../../assets/muscles/detail23.webp'),
];

const W = 288,
  H = 600;
type Pose = { image: SkImage; x: number; y: number; factor: number };
export type Focus = {
  pose: Pose;
  id: number;
  cx: number;
  cy: number;
  spanX: number;
  spanY: number;
  origin?: { x: number; y: number; width: number };
};

function pose(images: SkImage[], frame: number): Pose {
  return {
    image: images[Math.floor(frame / 24)],
    x: (frame % 6) * W,
    y: Math.floor((frame % 24) / 6) * H,
    factor: 1,
  };
}
function normalized(frame: number) {
  return ((frame % 96) + 96) % 96;
}
const decode = (asset: number) => loadData(asset, (data) => Skia.Image.MakeImageFromEncoded(data));

// Rotation keeps all four atlases bound. Only the frame uniform changes during a drag.
function shader(rotating: boolean) {
  return Skia.RuntimeEffect.Make(`
 uniform shader atlas;
 ${rotating ? 'uniform shader b; uniform shader c; uniform shader d;' : ''}
 uniform float3 placement;
 uniform float2 highlight;
 uniform float2 offset;
 ${rotating ? 'uniform float frame;' : ''}
 uniform float factor;
 ${muscles.map((_, i) => 'uniform float3 c' + i + ';').join('\n')}
 half4 sampleBody(float2 uv){
  float2 q=offset+uv+0.5;
  half4 pixel;
  ${
    rotating
      ? `
    float k=mod(frame,24.0);
    q+=float2(mod(k,6.0)*288.0,floor(k/6.0)*600.0);
    if(frame<24.0)pixel=atlas.eval(q);
    else if(frame<48.0)pixel=b.eval(q);
    else if(frame<72.0)pixel=c.eval(q);
    else pixel=d.eval(q);
  `
      : 'pixel=atlas.eval(q);'
  }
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
  float2 uv=(p-placement.xy)/placement.z*factor-0.5;
  if(uv.x<0.0||uv.x>=288.0*factor-1.0||uv.y<0.0||uv.y>=600.0*factor-1.0)return half4(0);
  float2 a=floor(uv), f=fract(uv);
  // Interpolate finished colors, never the encoded muscle indices.
  return mix(mix(sampleBody(a),sampleBody(a+float2(1,0)),f.x),
             mix(sampleBody(a+float2(0,1)),sampleBody(a+float2(1,1)),f.x),f.y);
 }`);
}

export function Figure({
  source,
  images,
  angle,
  delta = 0,
  width,
  stats,
  camera,
}: {
  source?: Pose;
  images?: SkImage[];
  angle?: SharedValue<number>;
  delta?: number;
  width: number;
  stats: Summary;
  camera?: { focus: Focus; progress: SharedValue<number>; height: number; hero: number };
}) {
  const rotating = !!images;
  const effect = useMemo(() => shader(rotating), [rotating]);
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
    ? Math.min((width * 0.78) / Math.max(68, focus.spanX), (hero * 0.54) / Math.max(55, focus.spanY), width / 145)
    : width / W;
  const dx = focus ? width / 2 - end * focus.cx : 0;
  const dy = focus ? hero * 0.54 + 8 - end * focus.cy : 0;
  const progress = camera?.progress;
  const selected = (focus?.id ?? 0) + 1;
  const ox = source?.x ?? 0,
    oy = source?.y ?? 0,
    factor = source?.factor ?? 1;
  const uniforms = useDerivedValue(() => {
    const t = progress?.value ?? 0;
    return {
      ...base,
      factor,
      ...(angle ? { frame: (((Math.round(angle.value) + delta) % 96) + 96) % 96 } : {}),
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
          {images ? (
            images.map((image, i) => <ImageShader key={i} image={image} fit="none" />)
          ) : source ? (
            <ImageShader image={source.image} fit="none" />
          ) : null}
        </Shader>
      </Fill>
    </Canvas>
  );
}

function locate(source: Pose, requested: number, x = W / 2, y = H / 2, tapped = false): Focus | null {
  const data = source.image.readPixels(source.x, source.y, {
    width: W,
    height: H,
    alphaType: AlphaType.Opaque,
    colorType: ColorType.RGBA_8888,
  });
  if (!data) return null;
  // The pixel under the finger must belong to a visible region, even at a seam.
  if (x < 0 || y < 0 || x >= W || y >= H) return null;
  const id = requested || data[4 * (Math.floor(y) * W + Math.floor(x)) + 1] - 1;
  if (id <= 0 || id >= muscles.length) return null;
  const unilateral = tapped && [4, 5, 6, 7, 8, 9, 11, 16].includes(id);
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
    spanX: single ? 66 : right - left,
    spanY: bottom - top,
  };
}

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
    [rest, setRest] = useState(0),
    [zoom, setZoom] = useState(false);

  const angle = useSharedValue(0);
  const [images, setImages] = useState<SkImage[] | null>(null);
  const [failed, setFailed] = useState(false),
    [retry, setRetry] = useState(0);
  const drag = useRef({ x: 0, y: 0, frame: 0, moved: false });
  const ticket = useRef(0);
  const cache = useRef<{ index: number; load: Promise<SkImage | null> } | null>(null);
  const preload = useCallback((index: number) => {
    if (cache.current?.index !== index) cache.current = { index, load: decode(detail[index]).catch(() => null) };
    return cache.current.load;
  }, []);
  useEffect(() => {
    let active = true;
    const invalidate = () => {
      ticket.current++;
    };
    Promise.all(spin.map(decode))
      .then((list) => {
        if (!active) return;
        if (list.some((x) => !x)) setFailed(true);
        else setImages(list as SkImage[]);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
      invalidate();
    };
  }, [retry]);
  useEffect(() => {
    if (!images) return;
    const timeout = setTimeout(() => {
      void preload(rest / 4);
    }, 160);
    return () => clearTimeout(timeout);
  }, [images, rest, preload]);
  const open = useCallback(
    async (frame: number, requested: number, x?: number, y?: number, origin?: Focus['origin']) => {
      if (!images) return;
      const request = ++ticket.current;
      const hit = locate(pose(images, frame), requested, x, y, !!origin);
      if (!hit) return;
      hit.origin = origin;
      if (frame % 4 === 0) {
        const large = await preload(frame / 4);
        if (request !== ticket.current) return;
        if (large) hit.pose = { image: large, x: 0, y: 0, factor: 4 };
      }
      onPick(hit);
    },
    [images, onPick, preload],
  );
  useEffect(() => {
    onReady((id) => {
      void open([2, 3, 6, 8, 13, 14, 15].includes(id) ? 48 : 0, id);
    });
  }, [onReady, open]);
  const size = Math.min(width * (zoom ? 0.78 : 0.5), zoom ? 380 : 238);
  const rotate = (value: number, duration = 210) => {
    ticket.current++;
    const target = Math.round(value / 4) * 4;
    setRest(normalized(target));
    angle.set(withTiming(target, { duration }));
  };
  return (
    <View style={{ gap: 0 }}>
      <View
        onStartShouldSetResponder={() => true}
        onResponderGrant={(e) => {
          ticket.current++;
          cancelAnimation(angle);
          drag.current = {
            x: e.nativeEvent.pageX,
            y: e.nativeEvent.pageY,
            frame: angle.get(),
            moved: false,
          };
        }}
        onResponderMove={(e) => {
          const d = drag.current,
            dx = e.nativeEvent.pageX - d.x;
          if (Math.abs(dx) > 10 || d.moved) {
            d.moved = true;
            angle.set(d.frame + (dx * 72) / width);
          }
        }}
        onResponderTerminate={() => rotate(angle.get(), 100)}
        onResponderTerminationRequest={() => !drag.current.moved}
        onResponderRelease={(e) => {
          const d = drag.current;
          if (d.moved || Math.abs(e.nativeEvent.pageY - d.y) > 14) {
            rotate(angle.get(), 110);
            return;
          }
          if (!images || !size) return;
          const { pageX, pageY, locationY } = e.nativeEvent;
          const local = e.nativeEvent.locationX - (width - size * (zoom ? 1 : 2)) / 2;
          const delta = !zoom && local >= size ? 48 : 0;
          const locationX = local - (delta ? size : 0);
          const frame = normalized(Math.round(d.frame) + delta);
          void open(frame, 0, (locationX * W) / size, (locationY * W) / size, {
            x: pageX - locationX,
            y: pageY - locationY,
            width: size,
          });
        }}
        collapsable={false}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        style={{
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'row',
          height: size ? (size * H) / W : 320,
        }}
      >
        {images && size > 0 ? (
          [0, 48].slice(0, zoom ? 1 : 2).map((delta) => {
            return (
              <View key={delta} pointerEvents="none">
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
                <Figure images={images} angle={angle} delta={delta} width={size} stats={stats} />
              </View>
            );
          })
        ) : failed ? (
          <Muted>Impossibile caricare il modello.</Muted>
        ) : (
          <ActivityIndicator color={C.accentInk} />
        )}
      </View>
      {failed && (
        <Button
          title="Riprova"
          onPress={() => {
            setFailed(false);
            setRetry((r) => r + 1);
          }}
        />
      )}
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
          onPress={() => rotate(rest - 12)}
        />
        <Pressable
          onPress={() => rotate(Math.round(angle.get() / 96) * 96)}
          accessibilityRole="button"
          accessibilityLabel="Torna alla vista iniziale"
          style={{ padding: 10, flexDirection: 'row', alignItems: 'center', gap: 6 }}
        >
          <Ionicons name="sync-outline" size={17} color={C.inkMuted} />
          <Muted>{rest ? Math.round(rest * 3.75) + '°' : 'Ruota'}</Muted>
        </Pressable>
        <QIconButton
          flat
          color={C.accentInk}
          label="Ruota a destra"
          icon={(color, size) => <Ionicons name="chevron-forward" size={size} color={color} />}
          onPress={() => rotate(rest + 12)}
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
