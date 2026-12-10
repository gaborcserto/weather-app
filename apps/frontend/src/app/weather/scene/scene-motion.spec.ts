import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { POINTER_RANGE_PX, SceneMotion, viewportShare } from './scene-motion';

/** Controllable stand-in for a media query list. */
class FakeQuery extends EventTarget {
  constructor(public matches: boolean) {
    super();
  }

  set(matches: boolean): void {
    this.matches = matches;
    this.dispatchEvent(new Event('change'));
  }
}

const frames = new Map<number, FrameRequestCallback>();
let nextFrame = 1;
let clock = 0;
let intersection: ((entries: { isIntersecting: boolean }[]) => void) | null = null;
let reducedMotion = new FakeQuery(false);
/** The eased offset once the pointer rests in the bottom-right corner of the viewport. */
const FULL_OFFSET = {
  x: `${POINTER_RANGE_PX.x.toFixed(2)}px`,
  y: `${POINTER_RANGE_PX.y.toFixed(2)}px`,
};
const context = {
  clearRect: vi.fn(),
  setTransform: vi.fn(),
  beginPath: vi.fn(),
  moveTo: vi.fn(),
  lineTo: vi.fn(),
  stroke: vi.fn(),
  arc: vi.fn(),
  fill: vi.fn(),
};

/** Runs the pending animation frames, one frame at a time. */
function runFrames(count: number, step = 16): void {
  for (let index = 0; index < count; index += 1) {
    clock += step;
    const pending = [...frames.entries()];
    frames.clear();

    for (const [, callback] of pending) {
      callback(clock);
    }
  }
}

function scene(): { host: HTMLElement; motion: SceneMotion } {
  const surface = document.createElement('section');
  const host = document.createElement('div');
  const canvas = document.createElement('canvas');
  Object.defineProperty(host, 'clientWidth', { value: 400 });
  Object.defineProperty(host, 'clientHeight', { value: 200 });
  surface.append(host);
  document.body.append(surface);
  const motion = SceneMotion.attach(host, canvas);

  if (!motion) {
    throw new Error('A document with a window always attaches motion');
  }

  return { host, motion };
}

/** Moves the pointer over an element elsewhere on the page, outside the weather panel. */
function movePointer(clientX: number, clientY: number, pointerType = 'mouse'): void {
  const elsewhere = document.createElement('header');
  const event = new MouseEvent('pointermove', { clientX, clientY, bubbles: true });

  Object.defineProperty(event, 'pointerType', { value: pointerType });
  document.body.append(elsewhere);
  elsewhere.dispatchEvent(event);
}

/** The pointer leaves an element; a null destination means it left the viewport. */
function pointerOut(relatedTarget: EventTarget | null): void {
  document.body.dispatchEvent(new MouseEvent('pointerout', { bubbles: true, relatedTarget }));
}

function offset(host: HTMLElement): { x: string; y: string } {
  return {
    x: host.style.getPropertyValue('--pointer-x'),
    y: host.style.getPropertyValue('--pointer-y'),
  };
}

function setVisibility(state: DocumentVisibilityState): void {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: state });
  document.dispatchEvent(new Event('visibilitychange'));
}

const rain = { active: true, particles: 'rain', intensity: 'heavy', drift: 0.4 } as const;

beforeEach(() => {
  reducedMotion = new FakeQuery(false);
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    const id = nextFrame++;
    frames.set(id, callback);

    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
  vi.stubGlobal('innerWidth', 1000);
  vi.stubGlobal('innerHeight', 800);
  vi.stubGlobal('matchMedia', (query: string) =>
    query.includes('reduced-motion') ? reducedMotion : new FakeQuery(false),
  );
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
        intersection = callback;
      }

      observe(): void {}

      disconnect(): void {
        intersection = null;
      }
    },
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    context as unknown as CanvasRenderingContext2D,
  );
});

afterEach(() => {
  frames.clear();
  intersection = null;
  Reflect.deleteProperty(document, 'visibilityState');
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe('SceneMotion', () => {
  it('runs one frame loop for an active scene with particles', () => {
    const { host, motion } = scene();
    motion.configure(rain);

    expect(host.dataset['motion']).toBe('running');
    expect(frames.size).toBe(1);

    runFrames(3);

    expect(frames.size).toBe(1);
    expect(context.stroke).toHaveBeenCalled();
    motion.destroy();
  });

  it('keeps ambient motion running without any pointer input', () => {
    const { host, motion } = scene();
    motion.configure({ ...rain, particles: null });

    expect(host.dataset['motion']).toBe('running');
    // Without particles or pointer movement, CSS animates the scene and no frames are needed.
    expect(frames.size).toBe(0);
    motion.destroy();
  });

  it('stops while the scene is inactive, so the blurred backdrop stays still', () => {
    const { host, motion } = scene();
    motion.configure({ ...rain, active: false });

    expect(host.dataset['motion']).toBe('still');
    expect(frames.size).toBe(0);
    motion.destroy();
  });

  it('pauses while the page is hidden and resumes when it returns', () => {
    const { host, motion } = scene();
    motion.configure(rain);
    setVisibility('hidden');
    runFrames(1);

    expect(host.dataset['motion']).toBe('still');
    expect(frames.size).toBe(0);

    setVisibility('visible');

    expect(host.dataset['motion']).toBe('running');
    expect(frames.size).toBe(1);
    motion.destroy();
  });

  it('pauses while the scene is off screen', () => {
    const { host, motion } = scene();
    motion.configure(rain);
    intersection?.([{ isIntersecting: false }]);
    runFrames(1);

    expect(host.dataset['motion']).toBe('still');
    expect(frames.size).toBe(0);
    motion.destroy();
  });

  it('draws one still frame and runs no loop when reduced motion is requested', () => {
    reducedMotion = new FakeQuery(true);
    const { host, motion } = scene();
    motion.configure(rain);

    expect(host.dataset['motion']).toBe('still');
    expect(context.stroke).toHaveBeenCalled();
    expect(frames.size).toBe(0);

    movePointer(900, 700);

    expect(frames.size).toBe(0);
    motion.destroy();
  });

  it('stops when reduced motion is requested while running', () => {
    const { host, motion } = scene();
    motion.configure(rain);
    reducedMotion.set(true);
    runFrames(1);

    expect(host.dataset['motion']).toBe('still');
    expect(frames.size).toBe(0);
    motion.destroy();
  });

  it('follows the pointer anywhere in the viewport, eased and relative to its centre', () => {
    const { host, motion } = scene();
    motion.configure({ ...rain, particles: null });
    movePointer(1000, 800);
    runFrames(2);
    const partway = Number.parseFloat(offset(host).x);

    expect(partway).toBeGreaterThan(0);
    expect(partway).toBeLessThan(POINTER_RANGE_PX.x);

    runFrames(150);

    expect(offset(host)).toEqual(FULL_OFFSET);
    expect(frames.size).toBe(0);

    movePointer(0, 400);
    runFrames(150);

    expect(offset(host)).toEqual({ x: `-${POINTER_RANGE_PX.x.toFixed(2)}px`, y: '0.00px' });
    motion.destroy();
  });

  it('keeps the offset when the pointer leaves the panel but stays in the viewport', () => {
    const { host, motion } = scene();
    motion.configure({ ...rain, particles: null });
    movePointer(1000, 800);
    runFrames(150);
    pointerOut(document.body);
    runFrames(150);

    expect(offset(host)).toEqual(FULL_OFFSET);
    motion.destroy();
  });

  it('eases back to neutral when the pointer leaves the viewport or the window loses focus', () => {
    const { host, motion } = scene();
    motion.configure({ ...rain, particles: null });
    movePointer(1000, 800);
    runFrames(150);
    pointerOut(null);
    runFrames(2);

    expect(Number.parseFloat(offset(host).x)).toBeGreaterThan(0);

    runFrames(150);

    expect(offset(host)).toEqual({ x: '0.00px', y: '0.00px' });

    movePointer(1000, 800);
    runFrames(150);
    window.dispatchEvent(new Event('blur'));
    runFrames(150);

    expect(offset(host)).toEqual({ x: '0.00px', y: '0.00px' });
    expect(host.dataset['motion']).toBe('running');
    motion.destroy();
  });

  it('defers pointer easing while off screen and catches up once visible', () => {
    const { host, motion } = scene();
    motion.configure({ ...rain, particles: null });
    intersection?.([{ isIntersecting: false }]);
    movePointer(1000, 800);

    expect(frames.size).toBe(0);

    intersection?.([{ isIntersecting: true }]);
    runFrames(150);

    expect(offset(host)).toEqual(FULL_OFFSET);
    motion.destroy();
  });

  it('follows mouse and pen but leaves touch alone, whatever the primary pointer is', () => {
    const { host, motion } = scene();
    motion.configure({ ...rain, particles: null });
    movePointer(1000, 800, 'touch');

    expect(frames.size).toBe(0);

    // A hybrid laptop reports a coarse primary pointer; its mouse still drives the parallax.
    movePointer(1000, 800, 'pen');
    runFrames(150);

    expect(offset(host)).toEqual(FULL_OFFSET);
    motion.destroy();
  });

  it('cancels its frame and stops listening when destroyed', () => {
    const { host, motion } = scene();
    motion.configure(rain);
    motion.destroy();

    expect(frames.size).toBe(0);
    expect(intersection).toBeNull();

    setVisibility('hidden');
    movePointer(1000, 800);

    expect(host.dataset['motion']).toBe('running');
    expect(frames.size).toBe(0);
  });
});

describe('viewportShare', () => {
  it('maps the viewport from −1 to 1 around its centre and clamps outside it', () => {
    expect(viewportShare(0, 1000)).toBe(-1);
    expect(viewportShare(500, 1000)).toBe(0);
    expect(viewportShare(1000, 1000)).toBe(1);
    expect(viewportShare(1400, 1000)).toBe(1);
  });
});
