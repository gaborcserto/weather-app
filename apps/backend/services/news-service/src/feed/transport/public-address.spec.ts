import { describe, expect, it } from 'vitest';

import { isPublicAddress } from './public-address';

describe('public address classification', () => {
  it.each([
    '127.0.0.1',
    '10.0.0.1',
    '169.254.169.254',
    '100.64.0.1',
    '192.0.2.1',
    '::1',
    '::ffff:127.0.0.1',
    '2001:db8::1',
    '2002::1',
    '3ffe::1',
    '3000::1',
    '2000::1',
    '2001:1000::1',
    '2d00::1',
    'not-an-ip',
  ])('rejects %s', (address) => {
    expect(isPublicAddress(address)).toBe(false);
  });
  it.each(['8.8.8.8', '2606:4700:4700::1111'])('accepts public address %s', (address) => {
    expect(isPublicAddress(address)).toBe(true);
  });
});
