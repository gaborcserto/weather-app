import { describe, expect, it } from 'vitest';

import {
  createParticleField,
  MAX_PARTICLES,
  particleProfile,
  seededRandom,
  stepParticleField,
  windDrift,
} from './weather-particles';

const size = { width: 800, height: 400 };

describe('seededRandom', () => {
  it('repeats its sequence for a seed and stays within 0–1', () => {
    const first = seededRandom(7);
    const second = seededRandom(7);
    const values = Array.from({ length: 50 }, () => first());

    expect(values).toEqual(Array.from({ length: 50 }, () => second()));
    expect(values.every((value) => value >= 0 && value < 1)).toBe(true);
    expect(new Set(values).size).toBe(values.length);
  });
});

describe('createParticleField', () => {
  it('creates the same varied field for the same scene', () => {
    const first = createParticleField('rain', 'moderate', size, 0);
    const second = createParticleField('rain', 'moderate', size, 0);
    const lengths = new Set(first.particles.map(({ length }) => length.toFixed(2)));

    expect(first).toEqual(second);
    expect(lengths.size).toBeGreaterThan(first.particles.length / 2);
  });

  it('grows rain density, length and speed with the reported intensity', () => {
    const light = createParticleField('rain', 'light', size, 0);
    const moderate = createParticleField('rain', 'moderate', size, 0);
    const heavy = createParticleField('rain', 'heavy', size, 0);
    const average = (values: readonly number[]) =>
      values.reduce((sum, value) => sum + value, 0) / values.length;

    expect(light.particles.length).toBeLessThan(moderate.particles.length);
    expect(moderate.particles.length).toBeLessThan(heavy.particles.length);
    expect(average(heavy.particles.map(({ length }) => length))).toBeGreaterThan(
      average(light.particles.map(({ length }) => length)),
    );
    expect(average(heavy.particles.map(({ speed }) => speed))).toBeGreaterThan(
      average(light.particles.map(({ speed }) => speed)),
    );
  });

  it('draws drizzle shorter and slower than light rain', () => {
    const drizzle = particleProfile('drizzle', 'heavy');
    const rain = particleProfile('rain', 'light');

    expect(drizzle.length[1]).toBeLessThan(rain.length[0]);
    expect(drizzle.speed[1]).toBeLessThan(rain.speed[0]);
  });

  it('uses the moderate profile for ungraded precipitation', () => {
    expect(particleProfile('rain', null)).toBe(particleProfile('rain', 'moderate'));
    expect(particleProfile('snow', null)).toBe(particleProfile('snow', 'moderate'));
  });

  it('caps the particle count on large scenes', () => {
    const field = createParticleField('rain', 'heavy', { width: 3840, height: 2160 }, 0);

    expect(field.particles).toHaveLength(MAX_PARTICLES);
  });

  it('creates no particles for an empty scene', () => {
    expect(createParticleField('snow', 'light', { width: 0, height: 0 }, 0).particles).toEqual([]);
  });
});

describe('stepParticleField', () => {
  it('moves particles down and sideways with the drift', () => {
    const field = createParticleField('rain', 'moderate', size, 1);
    const [particle] = field.particles;
    const start = { x: particle?.x ?? 0, y: particle?.y ?? 0 };

    stepParticleField(field, 0.01, 0);

    expect(particle?.y).toBeGreaterThan(start.y);
    expect(particle?.x).toBeGreaterThan(start.x);
  });

  it('wraps particles back into the scene', () => {
    const field = createParticleField('snow', 'heavy', size, -1);

    for (let frame = 0; frame < 400; frame += 1) {
      stepParticleField(field, 0.05, frame * 0.05);
    }

    for (const particle of field.particles) {
      expect(particle.y).toBeLessThanOrEqual(size.height + particle.length);
      expect(particle.x).toBeGreaterThanOrEqual(-30);
      expect(particle.x).toBeLessThanOrEqual(size.width + 30);
    }
  });
});

describe('windDrift', () => {
  it('drifts downwind of the meteorological source direction', () => {
    expect(windDrift(50, 270)).toBeCloseTo(1);
    expect(windDrift(50, 90)).toBeCloseTo(-1);
    expect(windDrift(25, 270)).toBeCloseTo(0.5);
  });

  it('has no sideways drift for northerly, southerly, calm or missing wind', () => {
    expect(windDrift(40, 0)).toBe(0);
    expect(windDrift(40, 180)).toBe(0);
    expect(windDrift(0, 270)).toBe(0);
    expect(windDrift(null, 270)).toBe(0);
    expect(windDrift(30, null)).toBe(0);
  });

  it('limits drift at strong wind', () => {
    expect(windDrift(120, 270)).toBeCloseTo(1);
  });
});
