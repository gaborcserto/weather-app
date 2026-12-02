import { gatewayAddress, serviceAddress, tcpTimeout } from './config';

test('uses loopback defaults and accepts configured addresses', () => {
  expect(serviceAddress('weather', {})).toEqual({ host: '127.0.0.1', port: 3001 });
  expect(gatewayAddress({ HOST: 'localhost', PORT: '4500' })).toEqual({
    host: 'localhost',
    port: 4500,
  });
});

test('rejects invalid hosts, ports and timeouts', () => {
  expect(() => serviceAddress('news', { NEWS_HOST: 'bad host' })).toThrow('Invalid NEWS_HOST');
  expect(() => serviceAddress('news', { NEWS_PORT: '12x' })).toThrow('Invalid NEWS_PORT');
  expect(() => tcpTimeout({ TCP_TIMEOUT_MS: '30001' })).toThrow('Invalid TCP_TIMEOUT_MS');
});
