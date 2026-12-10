import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { Spinner, SpinnerSize } from './spinner';

async function render(inputs: { size?: SpinnerSize; label?: string } = {}): Promise<HTMLElement> {
  const fixture = TestBed.createComponent(Spinner);

  for (const [name, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(name, value);
  }

  await fixture.whenStable();

  return fixture.nativeElement as HTMLElement;
}

describe('Spinner', () => {
  it('is a single decorative element by default, leaving the busy state to its control', async () => {
    const element = await render();

    expect(element.getAttribute('aria-hidden')).toBe('true');
    expect(element.hasAttribute('role')).toBe(false);
    expect(element.children).toHaveLength(0);
    expect(element.querySelector('svg')).toBeNull();
  });

  it.each<[SpinnerSize, string[]]>([
    ['small', ['spinner-small']],
    ['medium', []],
    ['large', ['spinner-large']],
  ])('supports the %s size', async (size, classes) => {
    const element = await render({ size });

    expect([...element.classList].filter((name) => name.startsWith('spinner-'))).toEqual(classes);
  });

  it('announces itself as a status when it stands alone with a label', async () => {
    const element = await render({ label: 'Loading weather…' });

    expect(element.getAttribute('role')).toBe('status');
    expect(element.getAttribute('aria-label')).toBe('Loading weather…');
    expect(element.hasAttribute('aria-hidden')).toBe(false);
  });
});
