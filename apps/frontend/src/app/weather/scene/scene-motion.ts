import type { PrecipitationIntensity } from '@weather-news/contracts';

import { mediaQuery } from '../../core/media-query';
import {
  createParticleField,
  drawParticleField,
  type ParticleField,
  type ParticleStyle,
  stepParticleField,
} from './weather-particles';

export interface MotionConfig {
  readonly active: boolean;
  readonly particles: ParticleStyle | null;
  readonly intensity: PrecipitationIntensity | null;
  readonly drift: number;
}

interface Offset {
  x: number;
  y: number;
}

/**
 * Largest pointer offset in pixels for the nearest layer at a viewport edge; CSS scales it down
 * by depth, so far clouds move about a quarter as much. The hills overhang the panel by more.
 */
export const POINTER_RANGE_PX = { x: 40, y: 18 } as const;
/** Exponential approach rate of the pointer offset per second; higher settles faster. */
const POINTER_EASING = 4;
const SETTLED_PX = 0.02;
/** Longest frame step, so a resumed tab does not make particles jump. */
const MAX_STEP_SECONDS = 0.05;
const MAX_PIXEL_RATIO = 2;
/** Pointer types that steer the parallax; touch input scrolls and taps normally instead. */
const TRACKED_POINTERS: ReadonlySet<string> = new Set(['mouse', 'pen']);
const RAIN_COLOR = 'rgb(226 237 246)';
const SNOW_COLOR = 'rgb(255 255 255)';

/** Position along one viewport axis from −1 at the start edge to 1 at the end, 0 at the centre. */
export function viewportShare(position: number, size: number): number {
  return Math.min(1, Math.max(-1, (position / size) * 2 - 1));
}

/**
 * Imperative motion for the weather scene, kept outside Angular change detection. Ambient drift and
 * sway are compositor CSS animations that this class only pauses; pointer parallax and particles
 * share one requestAnimationFrame loop that runs only while it has work and stops when the scene is
 * hidden, off screen, inactive or reduced motion is requested.
 */
export class SceneMotion {
  private config: MotionConfig = { active: false, particles: null, intensity: null, drift: 0 };
  private field: ParticleField | null = null;
  private readonly target: Offset = { x: 0, y: 0 };
  private readonly offset: Offset = { x: 0, y: 0 };
  /** Created on first use, so scenes without particles never touch the canvas. */
  private context: CanvasRenderingContext2D | null = null;
  private frame = 0;
  private lastTime: number | null = null;
  private pageVisible: boolean;
  private onScreen = true;
  private readonly cleanup: (() => void)[] = [];

  private constructor(
    private readonly host: HTMLElement,
    private readonly canvas: HTMLCanvasElement,
    private readonly view: Window,
    private readonly reducedMotion: MediaQueryList | null,
  ) {
    this.pageVisible = host.ownerDocument.visibilityState !== 'hidden';
    this.listen();
  }

  /** Starts motion for a rendered scene; null where the environment has no window. */
  static attach(host: HTMLElement, canvas: HTMLCanvasElement): SceneMotion | null {
    const document = host.ownerDocument;
    const view = document.defaultView;

    if (!view) {
      return null;
    }

    return new SceneMotion(
      host,
      canvas,
      view,
      mediaQuery(document, '(prefers-reduced-motion: reduce)'),
    );
  }

  configure(config: MotionConfig): void {
    this.config = config;
    this.rebuildField();
    this.update();
  }

  destroy(): void {
    this.view.cancelAnimationFrame(this.frame);
    this.frame = 0;

    for (const release of this.cleanup.splice(0)) {
      release();
    }
  }

  private get motionAllowed(): boolean {
    return !this.reducedMotion?.matches;
  }

  /** Ambient animation and particles run only for a visible, active scene that may move. */
  private get running(): boolean {
    return this.config.active && this.motionAllowed && this.pageVisible && this.onScreen;
  }

  /**
   * The scene follows the pointer anywhere in the viewport, so listeners sit on the window and
   * document rather than on the panel. They are passive and only record a target; the frame loop
   * does the rest outside change detection.
   */
  private listen(): void {
    const document = this.host.ownerDocument;
    const visibility = () => {
      this.pageVisible = document.visibilityState !== 'hidden';
      this.update();
    };
    const preference = () => {
      this.release();
      this.update();
    };

    this.on(document, 'visibilitychange', visibility);

    if (this.reducedMotion) {
      this.on(this.reducedMotion, 'change', preference);
    }

    this.on(this.view, 'pointermove', (event) => this.point(event as PointerEvent), {
      passive: true,
    });
    // Leaving the viewport reports no element to move to; leaving the panel does not release.
    this.on(document, 'pointerout', (event) => {
      if (!(event as PointerEvent).relatedTarget) {
        this.release();
      }
    });
    this.on(this.view, 'blur', () => this.release());

    this.observe();
  }

  private observe(): void {
    if (typeof ResizeObserver !== 'undefined') {
      const resize = new ResizeObserver(() => {
        this.rebuildField();
        this.update();
      });

      resize.observe(this.host);
      this.cleanup.push(() => resize.disconnect());
    }

    if (typeof IntersectionObserver !== 'undefined') {
      const intersection = new IntersectionObserver(([entry]) => {
        this.onScreen = entry?.isIntersecting ?? true;
        this.update();
      });

      intersection.observe(this.host);
      this.cleanup.push(() => intersection.disconnect());
    }
  }

  private on(
    target: EventTarget,
    type: string,
    listener: (event: Event) => void,
    options?: AddEventListenerOptions,
  ): void {
    target.addEventListener(type, listener, options);
    this.cleanup.push(() => target.removeEventListener(type, listener, options));
  }

  /**
   * Sets the target from a mouse or pen position relative to the viewport centre. The pointer type
   * is checked per event rather than through a `(pointer: fine)` query, which hybrid touch laptops
   * can report as coarse even while a mouse is in use; touch never drives the parallax.
   */
  private point(event: PointerEvent): void {
    const { innerWidth: width, innerHeight: height } = this.view;

    if (
      !this.motionAllowed ||
      !TRACKED_POINTERS.has(event.pointerType) ||
      !this.config.active ||
      width === 0 ||
      height === 0
    ) {
      return;
    }

    this.target.x = viewportShare(event.clientX, width) * POINTER_RANGE_PX.x;
    this.target.y = viewportShare(event.clientY, height) * POINTER_RANGE_PX.y;
    this.schedule();
  }

  /** Eases the pointer offset back to neutral; ambient motion continues independently. */
  private release(): void {
    this.target.x = 0;
    this.target.y = 0;

    if (!this.motionAllowed) {
      this.offset.x = 0;
      this.offset.y = 0;
      this.applyOffset();
    }

    this.schedule();
  }

  private rebuildField(): void {
    const { particles, intensity, drift } = this.config;
    const width = this.host.clientWidth;
    const height = this.host.clientHeight;

    if (!particles || width === 0 || height === 0) {
      this.field = null;
      this.clearCanvas();

      return;
    }

    const ratio = Math.min(MAX_PIXEL_RATIO, this.view.devicePixelRatio || 1);

    this.canvas.width = Math.round(width * ratio);
    this.canvas.height = Math.round(height * ratio);
    this.context ??= this.canvas.getContext('2d');
    this.context?.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.field = createParticleField(particles, intensity, { width, height }, drift);
    // A still scene keeps one representative frame instead of an empty sky.
    this.draw();
  }

  private update(): void {
    this.host.dataset['motion'] = this.running ? 'running' : 'still';

    if (!this.running) {
      this.lastTime = null;
    }

    this.schedule();
  }

  private get settled(): boolean {
    return (
      Math.abs(this.target.x - this.offset.x) < SETTLED_PX &&
      Math.abs(this.target.y - this.offset.y) < SETTLED_PX
    );
  }

  private schedule(): void {
    const needed = !this.settled || (this.field !== null && this.running);

    // Off screen nothing is drawn; the offset catches up with the pointer once visible again.
    if (needed && !this.frame && this.pageVisible && this.onScreen) {
      this.frame = this.view.requestAnimationFrame((time) => this.tick(time));
    }
  }

  private tick(time: number): void {
    this.frame = 0;

    const seconds =
      this.lastTime === null ? 0 : Math.min(MAX_STEP_SECONDS, (time - this.lastTime) / 1000);

    this.lastTime = time;
    this.ease(seconds);

    if (this.field && this.running) {
      stepParticleField(this.field, seconds, time / 1000);
      this.draw();
    }

    this.schedule();
  }

  private ease(seconds: number): void {
    if (this.settled) {
      return;
    }

    const progress = seconds === 0 ? 0.12 : 1 - Math.exp(-POINTER_EASING * seconds);

    this.offset.x += (this.target.x - this.offset.x) * progress;
    this.offset.y += (this.target.y - this.offset.y) * progress;

    if (this.settled) {
      this.offset.x = this.target.x;
      this.offset.y = this.target.y;
    }

    this.applyOffset();
  }

  private applyOffset(): void {
    this.host.style.setProperty('--pointer-x', `${this.offset.x.toFixed(2)}px`);
    this.host.style.setProperty('--pointer-y', `${this.offset.y.toFixed(2)}px`);
  }

  private draw(): void {
    if (!this.context || !this.field) {
      return;
    }

    const color = this.field.style === 'snow' ? SNOW_COLOR : RAIN_COLOR;

    drawParticleField(this.context, this.field, color, this.config.intensity);
  }

  private clearCanvas(): void {
    this.context?.setTransform(1, 0, 0, 1, 0, 0);
    this.context?.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }
}
