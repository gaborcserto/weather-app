import { expect, test } from 'vitest';

import { gatewayAddress, newsTcpTimeout, serviceAddress, tcpTimeout } from './config';

test('uses loopback defaults and accepts configured addresses', () => {
  expect(serviceAddress('weather', {})).toEqual({ host: '127.0.0.1', port: 3001 });
  expect(gatewayAddress({ HOST: 'localhost', PORT: '4500' })).toEqual({
    host: 'localhost',
    port: 4500,
  });
});

test('gives News a separate transport margin above the aggregate deadline', () => {
  expect(newsTcpTimeout({ TCP_TIMEOUT_MS: '500' })).toBe(11000);
  expect(newsTcpTimeout({ NEWS_TCP_TIMEOUT_MS: '10000' })).toBe(10000);
  expect(newsTcpTimeout({ NEWS_TCP_TIMEOUT_MS: '30000' })).toBe(30000);
  for (const setting of ['9999', '30001', 'bad', '']) {
    expect(() => newsTcpTimeout({ NEWS_TCP_TIMEOUT_MS: setting })).toThrow(
      'Invalid NEWS_TCP_TIMEOUT_MS',
    );
  }
  expect(tcpTimeout({ NEWS_TCP_TIMEOUT_MS: '20000' })).toBe(3000);
});

test('rejects invalid hosts, ports and timeouts', () => {
  expect(() => serviceAddress('news', { NEWS_HOST: 'bad host' })).toThrow('Invalid NEWS_HOST');
  expect(() => serviceAddress('news', { NEWS_PORT: '12x' })).toThrow('Invalid NEWS_PORT');
  expect(() => tcpTimeout({ TCP_TIMEOUT_MS: '30001' })).toThrow('Invalid TCP_TIMEOUT_MS');
});
