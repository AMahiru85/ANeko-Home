type Track = { ratio: number; count: number };

export function layoutPhotos<T extends { width: number; height: number }>(photos: T[], columns: number) {
  const tracks = Array.from({ length: columns }, () => ({ ratio: 0, count: 0 }));
  const tiles = photos.map((picture, index) => {
    const column = index % columns;
    const track = tracks[column];
    const { ratio: top, count: row } = track;
    const ratio = picture.height / picture.width;
    const height = Number.isFinite(ratio) && ratio > 0 ? ratio : 1;
    track.ratio += height;
    track.count++;
    return {
      picture,
      style: {
        gridColumn: column + 1,
        marginTop: row ? `calc(${top * 100}% + ${row} * var(--gutter))` : '0',
        aspectRatio: 1 / height,
      },
    };
  });
  return { tiles, tracks };
}

export function columnWidths(tracks: Track[], width: number, gap: number) {
  const available = width - (tracks.length - 1) * gap;
  const equal = available / tracks.length;
  if (available <= 0 || tracks.some(t => t.count < 2)) return tracks.map(() => Math.max(1, equal));

  const gaps = tracks.map(t => (t.count - 1) * gap);
  const height = tracks.reduce((sum, t, i) => sum + gaps[i] / t.ratio, available)
    / tracks.reduce((sum, t) => sum + 1 / t.ratio, 0);
  const deltas = tracks.map((t, i) => (height - gaps[i]) / t.ratio - equal);
  const limit = equal * .15;
  const scale = limit / Math.max(limit, ...deltas.map(Math.abs));
  return deltas.map(delta => equal + scale * delta);
}

export function photoId(src: string) {
  return /\/files\/([^/]+)$/.exec(new URL(src).pathname)?.[1];
}

export function photoLink(src: string, page: string) {
  const id = photoId(src);
  if (!id) return src;
  const url = new URL(page);
  url.search = '';
  url.hash = '';
  url.searchParams.set('photo', id);
  return url.href;
}
