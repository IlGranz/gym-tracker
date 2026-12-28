import { GLView } from 'expo-gl';
import { useEffect, useMemo, useRef } from 'react';
import { View, type GestureResponderEvent, type ViewProps } from 'react-native';
import { body, pan, pinch, wholeBody, type BodyView } from '../lib/body3d';
import { muscles, tint, type Summary } from '../lib/muscles';
import { BodyRenderer, BodyScene, loadBody } from './bodyScene';

// The approved clay. Muscles without sets keep it, the others take the color of their volume.
const IVORY = '#ebdccd',
  HEAD = '#e6d5c3';
const channels = (hex: string) => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16));
const linear = (v: number) => (v <= 10.3 ? v / 255 / 12.92 : Math.pow((v / 255 + 0.055) / 1.055, 2.4));

/** Color of every region, from the weekly sets. `focus` lights one group and dims the rest. */
export function regionColors(stats: Summary, focus?: { group: number; amount: number }) {
  const groups = muscles.map((_, id) => channels(id && stats[id].direct ? tint(stats[id].direct) : IVORY));
  const out = new Float32Array(body.regions.length * 4);
  body.regions.forEach((region, i) => {
    const color = region.name === 'head' ? channels(HEAD) : groups[region.group];
    const goal =
      region.group === focus?.group ? [176, 205, 134] : color.map((v, k) => v * 0.3 + [195, 179, 156][k] * 0.38);
    for (let k = 0; k < 3; k++) out[i * 4 + k] = linear(color[k] + (goal[k] - color[k]) * (focus?.amount ?? 0));
    out[i * 4 + 3] = region.fibre;
  });
  return out;
}

type Options = {
  /** Index of the view a second finger zooms, after switching to a single figure if needed. */
  zoomView: (x: number) => number;
  onTap?: (x: number, y: number, e: GestureResponderEvent) => void;
  /** Tells the page to stop scrolling while the body follows the finger. */
  onHold?: (held: boolean) => void;
};

/** One finger turns the body (and moves it when zoomed in), two fingers zoom and drag it. */
class Gestures {
  private mode: 'none' | 'tap' | 'turn' | 'pinch' | 'page' = 'none';
  private x = 0;
  private y = 0;
  private time = 0;
  private speed = 0;
  private gap = 0;
  private view = 0;
  options: Options = { zoomView: () => 0 };
  constructor(private scene: BodyScene) {}
  update(options: Options) {
    this.options = options;
  }
  private whole(view: BodyView) {
    return wholeBody(view.rect).span;
  }
  private hold(mode: 'turn' | 'pinch') {
    this.mode = mode;
    this.scene.touching = true;
    this.options.onHold?.(true);
  }
  private fingers(e: GestureResponderEvent) {
    const [a, b] = e.nativeEvent.touches;
    return {
      x: (a.locationX + b.locationX) / 2,
      y: (a.locationY + b.locationY) / 2,
      gap: Math.max(12, Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY)),
    };
  }
  grant = (e: GestureResponderEvent) => {
    this.scene.spin = 0;
    this.speed = 0;
    this.mode = 'tap';
    this.x = e.nativeEvent.pageX;
    this.y = e.nativeEvent.pageY;
    this.time = performance.now();
  };
  move = (e: GestureResponderEvent) => {
    const { scene } = this;
    if (e.nativeEvent.touches.length === 2) {
      const now = this.fingers(e);
      if (this.mode !== 'pinch') {
        this.view = this.options.zoomView(now.x);
        this.hold('pinch');
      } else {
        const view = scene.views[this.view];
        // Fingers are measured from the corner of the figure's own rectangle.
        const from = { x: this.x - view.rect.x, y: this.y - view.rect.y },
          to = { x: now.x - view.rect.x, y: now.y - view.rect.y };
        view.camera = pinch(view.camera, view.rect, now.gap / this.gap, from, to, this.whole(view));
        scene.invalidate();
      }
      this.x = now.x;
      this.y = now.y;
      this.gap = now.gap;
      return;
    }
    if (this.mode === 'pinch' || this.mode === 'page' || this.mode === 'none') return;
    const dx = e.nativeEvent.pageX - this.x,
      dy = e.nativeEvent.pageY - this.y;
    const zoomed = scene.views.some((v) => v.camera.span < this.whole(v) * 0.97);
    if (this.mode === 'tap') {
      if (Math.hypot(dx, dy) < 8) return;
      if (!zoomed && Math.abs(dy) > Math.abs(dx)) {
        this.mode = 'page';
        return;
      }
      this.hold('turn');
    }
    const now = performance.now();
    const turn = (-dx * Math.PI * 1.4) / scene.canvas.width;
    this.speed = this.speed * 0.55 + (turn / Math.max(4, now - this.time)) * 0.45;
    for (const view of scene.views) {
      view.camera = { ...view.camera, yaw: view.camera.yaw + turn };
      if (zoomed) view.camera = pan(view.camera, view.rect, 0, dy, this.whole(view));
    }
    this.x = e.nativeEvent.pageX;
    this.y = e.nativeEvent.pageY;
    this.time = now;
    scene.invalidate();
  };
  release = (e: GestureResponderEvent) => {
    const { mode, scene } = this;
    this.end();
    if (mode === 'tap') this.options.onTap?.(e.nativeEvent.locationX, e.nativeEvent.locationY, e);
    if (mode === 'turn' && performance.now() - this.time < 60)
      scene.spin = Math.max(-0.012, Math.min(0.012, this.speed));
    scene.release();
  };
  terminate = () => {
    this.end();
    this.scene.release();
  };
  private end() {
    this.mode = 'none';
    this.options.onHold?.(false);
  }
  mayStop = () => this.mode === 'tap' || this.mode === 'page';
}

/** The live 3D body: a GL surface that draws `scene` and turns with the finger. */
export function BodyCanvas({
  scene,
  width,
  height,
  touchHeight = height,
  onReady,
  onError,
  style,
  ...options
}: Options & {
  scene: BodyScene;
  width: number;
  height: number;
  touchHeight?: number;
  onReady?: () => void;
  onError?: () => void;
  style?: ViewProps['style'];
}) {
  const gestures = useMemo(() => new Gestures(scene), [scene]);
  useEffect(() => gestures.update(options));
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      scene.detach();
    };
  }, [scene]);
  return (
    <View style={[{ width, height }, style]} pointerEvents="box-none">
      <GLView
        key={width + 'x' + height}
        pointerEvents="none"
        style={{ width, height }}
        onContextCreate={(gl) => {
          loadBody()
            .then((data) => {
              if (!alive.current) return;
              scene.attach(new BodyRenderer(gl, data));
              onReady?.();
            })
            .catch((e) => {
              console.warn('Muscle map', e);
              if (alive.current) onError?.();
            });
        }}
      />
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel="Modello 3D del corpo. Usa l’elenco sotto per scegliere un muscolo."
        style={{ position: 'absolute', left: 0, right: 0, top: 0, height: touchHeight }}
        onStartShouldSetResponder={() => true}
        onResponderGrant={gestures.grant}
        onResponderMove={gestures.move}
        onResponderRelease={gestures.release}
        onResponderTerminate={gestures.terminate}
        onResponderTerminationRequest={gestures.mayStop}
      />
    </View>
  );
}
