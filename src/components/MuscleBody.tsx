import Ionicons from '@expo/vector-icons/Ionicons';
import { QIconButton } from 'quiete';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import {
  closeUp,
  mixCamera,
  mixRect,
  nearestTurn,
  pickMuscle,
  seenFromBehind,
  wholeBody,
  type BodyView,
  type Camera,
  type Rect,
} from '../lib/body3d';
import { C } from '../lib/theme';
import { BodyCanvas, regionColors } from './BodyCanvas';
import { BodyScene, easeInOut, easeOut, loadBody } from './bodyScene';
import { Button, Muted } from './ui';

/** A tapped muscle, with the camera and the place on screen it was tapped in. */
export type Focus = { id: number; side: 1 | -1; origin: BodyView };

/** The scene of the main view: front and back side by side, or one figure to look at closely. */
class BodyMap extends BodyScene {
  single: number | null = null;
  private slots(single: number | null): Rect[] {
    const { width, height } = this.canvas;
    if (single === null) return [0, 1].map((i) => ({ x: (i * width) / 2, y: 0, width: width / 2, height }));
    return [0, 1].map((i) => ({ x: (i - single) * width, y: 0, width, height }));
  }
  resize(width: number, height: number) {
    this.canvas = { width, height };
    this.single = null;
    this.views = this.slots(null).map((rect, i) => ({ rect, camera: wholeBody(rect, i * Math.PI) }));
    this.invalidate();
  }
  /** Moves the two figures to their places, and the cameras too when given. */
  arrange(single: number | null, cameras?: Camera[]) {
    this.single = single;
    this.spin = 0;
    const from = this.views.map((v) => ({ ...v })),
      rects = this.slots(single);
    this.tween('arrange', 380, easeInOut, (t) =>
      this.views.forEach((view, i) => {
        view.rect = mixRect(from[i].rect, rects[i], t);
        if (cameras) view.camera = mixCamera(from[i].camera, cameras[i], t);
      }),
    );
  }
  pair(yaw?: number) {
    const now = this.views[this.single ?? 0].camera.yaw - (this.single ?? 0) * Math.PI;
    const front = yaw === undefined ? now : nearestTurn(now, yaw);
    this.arrange(
      null,
      this.slots(null).map((rect, i) => ({
        ...wholeBody(rect, front + i * Math.PI),
      })),
    );
  }
  enlarge() {
    const rects = this.slots(0);
    this.arrange(
      0,
      this.views.map((v, i) => {
        const whole = wholeBody(rects[i], v.camera.yaw);
        return { ...whole, span: whole.span / 1.7, target: [0, 11.6, 0.1] };
      }),
    );
  }
  turn(angle: number) {
    this.spin = 0;
    const from = this.views.map((v) => v.camera.yaw);
    this.tween('turn', 420, easeOut, (t) =>
      this.views.forEach((v, i) => {
        v.camera = { ...v.camera, yaw: from[i] + angle * t };
      }),
    );
  }
  at(x: number) {
    return this.single ?? (x < this.canvas.width / 2 ? 0 : 1);
  }
}

export function MuscleBody({
  colors,
  onPick,
  onHold,
}: {
  /** One color per muscle group; a new list fades in on the model already on screen. */
  colors: string[];
  onPick: (f: Focus) => void;
  onHold?: (held: boolean) => void;
}) {
  const [map] = useState(() => new BodyMap());
  const [width, setWidth] = useState(0);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [large, setLarge] = useState(false);
  const height = Math.round(Math.min(width * 1.32, 520));
  useEffect(() => {
    if (width) map.resize(width, height);
  }, [map, width, height]);
  useEffect(() => map.setColors(regionColors(colors)), [map, colors]);
  return (
    <View>
      <View
        onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))}
        style={{ height: height || 440, justifyContent: 'center' }}
      >
        {width > 0 && state !== 'failed' && (
          <BodyCanvas
            key={attempt}
            scene={map}
            width={width}
            height={height}
            onHold={onHold}
            onReady={() => setState('ready')}
            onError={() => setState('failed')}
            zoomView={(x) => {
              if (map.single === null) {
                map.arrange(map.at(x));
                setLarge(true);
              }
              return map.single ?? 0;
            }}
            onTap={async (x, y, e) => {
              const { pageX, pageY } = e.nativeEvent;
              const view = map.views[map.at(x)];
              const hit = pickMuscle(await loadBody(), view, x, y);
              if (!hit) return;
              const rect = { ...view.rect, x: pageX - x + view.rect.x, y: pageY - y + view.rect.y };
              onPick({ id: hit.group, side: hit.side, origin: { camera: view.camera, rect } });
            }}
          />
        )}
        {state === 'loading' && (
          <ActivityIndicator color={C.accentInk} style={{ position: 'absolute', alignSelf: 'center' }} />
        )}
        {state === 'failed' && (
          <View style={{ alignItems: 'center', gap: 12 }}>
            <Muted>Impossibile mostrare il modello 3D.</Muted>
            <Button
              title="Riprova"
              onPress={() => {
                setState('loading');
                setAttempt(attempt + 1);
              }}
            />
          </View>
        )}
      </View>
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'space-evenly',
          alignItems: 'center',
          alignSelf: 'center',
          width: '88%',
        }}
      >
        <QIconButton
          flat
          color={C.accentInk}
          label="Ruota a sinistra"
          icon={(color, size) => <Ionicons name="chevron-back" size={size} color={color} />}
          onPress={() => map.turn(Math.PI / 4)}
        />
        <Pressable
          onPress={() => {
            map.pair(0);
            setLarge(false);
          }}
          accessibilityRole="button"
          accessibilityLabel="Torna alla vista iniziale"
          style={{ padding: 10, flexDirection: 'row', alignItems: 'center', gap: 6 }}
        >
          <Ionicons name="sync-outline" size={17} color={C.inkMuted} />
          <Muted>Vista iniziale</Muted>
        </Pressable>
        <QIconButton
          flat
          color={C.accentInk}
          label="Ruota a destra"
          icon={(color, size) => <Ionicons name="chevron-forward" size={size} color={color} />}
          onPress={() => map.turn(-Math.PI / 4)}
        />
        <QIconButton
          flat
          color={C.accentInk}
          label={large ? 'Mostra fronte e retro' : 'Ingrandisci'}
          icon={(color, size) => <Ionicons name={large ? 'people-outline' : 'search-outline'} size={size} color={color} />}
          onPress={() => {
            if (large) map.pair();
            else map.enlarge();
            setLarge(!large);
          }}
        />
      </View>
    </View>
  );
}

/** Scene of a muscle's page: the camera flies from where the body was to the muscle, and back. */
class CloseUp extends BodyScene {
  private start: BodyView | null = null;
  private light = 0;
  private id = 0;
  private groups: string[] = [];
  private lit?: string;
  /** Colors of the muscles; once the page is open a change fades in place. */
  paint(id: number, groups: string[], lit: string | undefined, animate: boolean) {
    this.id = id;
    this.groups = groups;
    this.lit = lit;
    if (animate) this.show(true);
  }
  private show(animate: boolean) {
    this.setColors(regionColors(this.groups, { group: this.id, amount: this.light, lit: this.lit }), animate);
  }
  open(id: number, area: Rect, focus?: Focus) {
    this.start = focus?.origin ?? { rect: area, camera: wholeBody(area, seenFromBehind(id) ? Math.PI : 0) };
    const goal = { rect: area, camera: closeUp(id, area, focus?.side) };
    this.fly(this.start, goal, 1, 680);
  }
  close() {
    if (this.start && this.views[0]) this.fly({ ...this.views[0] }, this.start, 0, 380);
  }
  private fly(a: BodyView, b: BodyView, light: number, ms: number) {
    const from = this.light;
    this.spin = 0;
    this.cancel('colors');
    const step = (t: number) => {
      this.views = [{ camera: mixCamera(a.camera, b.camera, t), rect: mixRect(a.rect, b.rect, t) }];
      this.light = from + (light - from) * t;
      this.show(false);
    };
    step(0);
    this.tween('fly', ms, easeInOut, step);
  }
}

export function MuscleCloseUp({
  id,
  focus,
  colors,
  lit,
  width,
  height,
  area,
  closing,
  onReady,
}: {
  id: number;
  focus?: Focus;
  colors: string[];
  /** Color of the muscle in focus; the usual green when missing. */
  lit?: string;
  width: number;
  height: number;
  area: Rect;
  closing: boolean;
  onReady: () => void;
}) {
  const [scene] = useState(() => new CloseUp());
  const ready = useRef(false);
  const start = useCallback(() => {
    scene.resizeTo(width, height);
    scene.paint(id, colors, lit, false);
    scene.open(id, area, focus);
    ready.current = true;
    onReady();
    // The flight starts once, from the values the page opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene]);
  useEffect(() => {
    if (ready.current) scene.paint(id, colors, lit, true);
  }, [scene, id, colors, lit]);
  useEffect(() => {
    if (closing) scene.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closing]);
  return (
    <BodyCanvas
      scene={scene}
      width={width}
      height={height}
      touchHeight={area.y + area.height}
      zoomView={() => 0}
      onReady={start}
      onError={onReady}
    />
  );
}
