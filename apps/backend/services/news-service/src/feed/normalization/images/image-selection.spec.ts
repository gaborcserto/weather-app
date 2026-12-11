import { describe, expect, it } from 'vitest';

import { dimension, imageUrl, selectImage } from './image-selection';

const hosts = ['img.example.com'];
const image = (url: string, width: number | null = null, height: number | null = null) => ({
  url,
  width,
  height,
});

describe('dimension', () => {
  it.each([
    ['640', 640],
    [' 90 ', 90],
    ['0', null],
    ['-4', null],
    ['12.5', null],
    ['10001', null],
    ['100%', null],
    [undefined, null],
  ])('reads %o as %o', (value, expected) => {
    expect(dimension(value)).toBe(expected);
  });
});

describe('imageUrl', () => {
  it('accepts HTTPS images on an allowlisted host and drops the fragment', () => {
    expect(imageUrl('https://IMG.example.com/a/photo.JPG?w=640#top', hosts)).toBe(
      'https://img.example.com/a/photo.JPG?w=640',
    );
    expect(imageUrl('https://img.example.com/resize/abc123', hosts)).toBe(
      'https://img.example.com/resize/abc123',
    );
  });

  it.each([
    'http://img.example.com/a.jpg',
    'https://user:secret@img.example.com/a.jpg',
    'https://img.example.com:8443/a.jpg',
    'https://other.example.com/a.jpg',
    'https://sub.img.example.com/a.jpg',
    'https://img.example.com.evil.test/a.jpg',
    'https://127.0.0.1/a.jpg',
    'https://[::1]/a.jpg',
    'https://img.example.com/a.svg',
    'https://img.example.com/clip.mp4',
    'https://img.example.com/a b.jpg',
    'data:image/png;base64,AAAA',
    'javascript:alert(1)',
    '//img.example.com/a.jpg',
    '/a.jpg',
    `https://img.example.com/${'a'.repeat(2048)}.jpg`,
    '',
  ])('rejects %s', (raw) => {
    expect(imageUrl(raw, hosts)).toBeNull();
  });
});

describe('selectImage', () => {
  it('prefers a preview-sized crop near 16:9, then the smallest such width', () => {
    const selected = selectImage(
      [
        image('https://img.example.com/thumb.jpg', 160, 90),
        image('https://img.example.com/square.jpg', 800, 800),
        image('https://img.example.com/huge.jpg', 2048, 1152),
        image('https://img.example.com/wide.jpg', 960, 540),
      ],
      hosts,
    );

    expect(selected).toEqual({ url: 'https://img.example.com/wide.jpg', width: 960, height: 540 });
  });

  it('falls back to unknown sizes, then the largest thumbnail, keeping feed order on ties', () => {
    expect(
      selectImage(
        [
          image('https://img.example.com/small.jpg', 120, 68),
          image('https://img.example.com/first.jpg'),
          image('https://img.example.com/second.jpg'),
        ],
        hosts,
      )?.url,
    ).toBe('https://img.example.com/first.jpg');
    expect(
      selectImage(
        [
          image('https://img.example.com/small.jpg', 120, 68),
          image('https://img.example.com/larger.jpg', 300, 169),
        ],
        hosts,
      )?.url,
    ).toBe('https://img.example.com/larger.jpg');
  });

  it('skips invalid candidates and returns null when none remain', () => {
    expect(
      selectImage(
        [
          image('https://tracker.example.net/p.jpg', 1200, 675),
          image('https://img.example.com/ok.png'),
        ],
        hosts,
      ),
    ).toEqual({ url: 'https://img.example.com/ok.png', width: null, height: null });
    expect(selectImage([image('http://img.example.com/a.jpg')], hosts)).toBeNull();
    expect(selectImage([], hosts)).toBeNull();
  });
});
