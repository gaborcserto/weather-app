import type { PrecipitationIntensity } from '@weather-news/contracts';

/** Particle families drawn over the scene; each condition maps to at most one. */
export type ParticleStyle = 'drizzle' | 'rain' | 'snow';

export interface Particle {
  x: number;
  y: number;
  /** 0 is the farthest layer and 1 the nearest; nearer particles are larger, faster and clearer. */
  readonly depth: number;
  readonly length: number;
  readonly speed: number;
  readonly alpha: number;
  /** Snow only: horizontal sway phase in radians. */
  readonly phase: number;
}

export interface ParticleField {
  readonly style: ParticleStyle;
  readonly particles: Particle[];
  readonly width: number;
  readonly height: number;
  /** Horizontal travel per unit of fall, from the observed wind. */
  readonly slant: number;
}

interface Profile {
  /** Particles per square pixel of scene area. */
  readonly density: number;
  readonly length: readonly [number, number];
  readonly speed: readonly [number, number];
  readonly alpha: readonly [number, number];
  readonly lineWidth: number;
}

/**
 * Drizzle is short and faint; rain grows longer, denser and faster with its reported intensity.
 * Ungraded rain (such as thunderstorms) uses the moderate profile unless it is reported as heavy.
 */
const RAIN_PROFILES: Readonly<Record<PrecipitationIntensity, Profile>> = {
  light: {
    density: 0.00011,
    length: [9, 15],
    speed: [520, 700],
    alpha: [0.22, 0.42],
    lineWidth: 1,
  },
  moderate: {
    density: 0.0002,
    length: [12, 20],
    speed: [640, 860],
    alpha: [0.26, 0.5],
    lineWidth: 1.15,
  },
  heavy: {
    density: 0.00032,
    length: [16, 26],
    speed: [820, 1080],
    alpha: [0.3, 0.58],
    lineWidth: 1.4,
  },
};

const DRIZZLE_PROFILE: Profile = {
  density: 0.00012,
  length: [4, 8],
  speed: [240, 360],
  alpha: [0.2, 0.38],
  lineWidth: 0.9,
};

const SNOW_PROFILES: Readonly<Record<PrecipitationIntensity, Profile>> = {
  light: {
    density: 0.00007,
    length: [1.1, 2.2],
    speed: [22, 40],
    alpha: [0.55, 0.85],
    lineWidth: 0,
  },
  moderate: {
    density: 0.00012,
    length: [1.2, 2.6],
    speed: [26, 48],
    alpha: [0.6, 0.9],
    lineWidth: 0,
  },
  heavy: { density: 0.0002, length: [1.3, 3], speed: [32, 60], alpha: [0.65, 0.95], lineWidth: 0 },
};

/** Upper bound regardless of scene size, to keep each frame cheap on large screens. */
export const MAX_PARTICLES = 240;
/** Particles travel this far horizontally per unit of fall at the strongest drift. */
const MAX_SLANT = 0.35;
/** Wind speed in km/h at which particles reach the strongest drift. */
const FULL_DRIFT_WIND_KMH = 50;

export function particleProfile(
  style: ParticleStyle,
  intensity: PrecipitationIntensity | null,
): Profile {
  if (style === 'drizzle') {
    return DRIZZLE_PROFILE;
  }

  return (style === 'snow' ? SNOW_PROFILES : RAIN_PROFILES)[intensity ?? 'moderate'];
}

/**
 * East–west drift from a meteorological wind direction (the bearing it blows from) and speed: −1 is
 * full drift towards the west, 1 towards the east. Missing wind means no drift.
 */
export function windDrift(speedKmh: number | null, fromDegrees: number | null): number {
  if (speedKmh === null || fromDegrees === null || speedKmh <= 0) {
    return 0;
  }

  const strength = Math.min(1, speedKmh / FULL_DRIFT_WIND_KMH);
  // Wind blows towards the opposite bearing, whose east component is −sin(from).
  const drift = -Math.sin((fromDegrees * Math.PI) / 180) * strength;

  return Math.abs(drift) < 1e-9 ? 0 : drift;
}

/** Small deterministic generator (mulberry32) so a scene always has the same distribution. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;

  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;

    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function between(random: () => number, [minimum, maximum]: readonly [number, number]): number {
  return minimum + random() * (maximum - minimum);
}

/** Creates particles once per scene and size; frames only move them, so nothing flickers. */
export function createParticleField(
  style: ParticleStyle,
  intensity: PrecipitationIntensity | null,
  size: { readonly width: number; readonly height: number },
  drift: number,
  seed = 1,
): ParticleField {
  const profile = particleProfile(style, intensity);
  const random = seededRandom(seed);
  const count = Math.min(MAX_PARTICLES, Math.round(size.width * size.height * profile.density));
  const particles = Array.from({ length: count }, (): Particle => {
    const depth = random();
    const nearness = 0.55 + depth * 0.45;

    return {
      x: random() * size.width,
      y: random() * size.height,
      depth,
      length: between(random, profile.length) * nearness,
      speed: between(random, profile.speed) * nearness,
      alpha: between(random, profile.alpha) * (0.6 + depth * 0.4),
      phase: random() * Math.PI * 2,
    };
  });

  return { style, particles, width: size.width, height: size.height, slant: drift * MAX_SLANT };
}

/** Advances every particle by the elapsed seconds, wrapping around the scene edges. */
export function stepParticleField(field: ParticleField, seconds: number, time: number): void {
  const { width, height, slant } = field;
  const margin = 30;

  for (const particle of field.particles) {
    const fall = particle.speed * seconds;
    const sway = field.style === 'snow' ? Math.sin(time * 0.8 + particle.phase) * 12 * seconds : 0;

    particle.y += fall;
    particle.x += fall * slant + sway;

    if (particle.y - particle.length > height) {
      particle.y -= height + particle.length + margin;
    }

    if (particle.x < -margin) {
      particle.x += width + 2 * margin;
    } else if (particle.x > width + margin) {
      particle.x -= width + 2 * margin;
    }
  }
}

/** Draws softly ending streaks for rain and round flakes for snow in the given colour. */
export function drawParticleField(
  context: CanvasRenderingContext2D,
  field: ParticleField,
  color: string,
  intensity: PrecipitationIntensity | null,
): void {
  const lineWidth = particleProfile(field.style, intensity).lineWidth;

  context.clearRect(0, 0, field.width, field.height);
  context.strokeStyle = color;
  context.fillStyle = color;
  context.lineCap = 'round';

  for (const particle of field.particles) {
    context.globalAlpha = particle.alpha;

    if (field.style === 'snow') {
      context.beginPath();
      context.arc(particle.x, particle.y, particle.length, 0, Math.PI * 2);
      context.fill();
      continue;
    }

    context.lineWidth = lineWidth * (0.7 + particle.depth * 0.5);
    context.beginPath();
    context.moveTo(particle.x - particle.length * field.slant, particle.y - particle.length);
    context.lineTo(particle.x, particle.y);
    context.stroke();
  }

  context.globalAlpha = 1;
}
