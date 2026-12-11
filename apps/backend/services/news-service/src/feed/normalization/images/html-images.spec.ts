import { describe, expect, it } from 'vitest';

import { htmlImageCandidates } from './html-images';

describe('htmlImageCandidates', () => {
  it('reads img elements in document order without executing or fetching anything', () => {
    const html = `
      <p>Intro <img src="https://img.example.com/pixel.gif" width="1" height="1"></p>
      <figure><img src=" https://img.example.com/lead.jpg " width="1200" height="675" alt="x"></figure>
      <script>document.write('<img src="https://evil.example/x.jpg">')</script>
      <div><span><img src="https://img.example.com/second.webp"></span></div>
      <img alt="no source">`;

    expect(htmlImageCandidates(html)).toEqual([
      { url: 'https://img.example.com/lead.jpg', width: 1200, height: 675 },
      { url: 'https://img.example.com/second.webp', width: null, height: null },
    ]);
  });

  it('ignores markup that only mentions images in text or attributes', () => {
    expect(htmlImageCandidates('<p title="<img src=x>">&lt;img src="a.jpg"&gt;</p>')).toEqual([]);
  });

  it('returns nothing for absent, image-free or oversized content', () => {
    expect(htmlImageCandidates(null)).toEqual([]);
    expect(htmlImageCandidates('<p>No pictures</p>')).toEqual([]);
    expect(
      htmlImageCandidates(`<img src="https://a.example/a.jpg">${'x'.repeat(200_000)}`),
    ).toEqual([]);
  });

  it('bounds the number of candidates', () => {
    const html = Array.from(
      { length: 20 },
      (_, index) => `<img src="https://a.example/${index}.jpg">`,
    ).join('');

    expect(htmlImageCandidates(html)).toHaveLength(8);
  });
});
