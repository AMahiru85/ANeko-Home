import assert from 'node:assert/strict';
import test from 'node:test';
import { columnWidths, layoutPhotos, photoId, photoLink } from '../src/features/gallery/gallery.ts';

test('masonry fills each pass left to right without reordering the viewer list', () => {
  const photos = [2, 1, 3, .5, 1, 2, 1, .5, 1].map(height => ({ width: 1, height }));
  for (const columns of [2, 3, 4]) {
    const { tiles } = layoutPhotos(photos, columns);
    assert.deepEqual(tiles.map(tile => tile.picture), photos);
    assert.deepEqual(tiles.map(tile => tile.style.gridColumn), photos.map((_, i) => i % columns + 1));
  }
  const { tiles } = layoutPhotos(photos, 4);
  assert.equal(tiles[4].style.marginTop, 'calc(200% + 1 * var(--gutter))');
  assert.equal(tiles[7].style.marginTop, 'calc(50% + 1 * var(--gutter))');
  assert.equal(tiles[8].style.marginTop, 'calc(300% + 2 * var(--gutter))');
});

test('empty lists and missing dimensions do not break subsequent photo positions', () => {
  assert.deepEqual(layoutPhotos([], 2).tiles, []);
  const { tiles } = layoutPhotos([{ width: 0, height: 42 }, { width: 2, height: 1 }], 1);
  assert.equal(tiles[0].style.aspectRatio, 1);
  assert.equal(tiles[1].style.marginTop, 'calc(100% + 1 * var(--gutter))');
});

test('adjusting column widths aligns mixed portrait and landscape photos including partial rows', () => {
  const photos = Array.from({ length: 241 }, (_, i) => ({ width: 100, height: [64, 135, 160, 95, 124][i % 5] + i % 4 * 5 }));
  for (const [columns, width, gap] of [[4, 1280, 16], [3, 900, 16], [2, 358, 9]]) {
    const { tracks } = layoutPhotos(photos, columns);
    const widths = columnWidths(tracks, width, gap);
    assert.ok(Math.abs(widths.reduce((a, b) => a + b) + gap * (columns - 1) - width) < 1e-6);
    const bottoms = Array(columns).fill(-gap);
    photos.forEach((photo, i) => { bottoms[i % columns] += widths[i % columns] * photo.height / photo.width + gap; });
    assert.ok(Math.max(...bottoms) - Math.min(...bottoms) < 1e-6);
  }
});

test('small albums stay uniform and extreme proportions cannot collapse columns', () => {
  const photos = [0.01, 12, 0.01, 12].map(height => ({ width: 1, height }));
  for (const count of [0, 1, 3]) {
    assert.deepEqual(columnWidths(layoutPhotos(photos.slice(0, count), 2).tracks, 409, 9), [200, 200]);
  }
  const widths = columnWidths(layoutPhotos(photos, 2).tracks, 409, 9);
  assert.deepEqual(widths, [230, 170]);
});

test('photo links preserve the gallery language and omit unrelated page parameters', () => {
  const src = 'https://api.example.com/api/files/abc-123?preview=1';
  for (const path of ['/gallery/', '/gallery/en/']) {
    const page = 'https://example.com' + path;
    assert.equal(photoLink(src, page + '?source=site#top'), page + '?photo=abc-123');
  }
  assert.equal(photoId(src), 'abc-123');
  const external = 'https://example.com/other/img.jpg';
  assert.equal(photoId(external), undefined);
  assert.equal(photoLink(external, 'https://example.com/gallery/'), external);
});
