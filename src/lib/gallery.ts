// Keep DOM, keyboard and viewer order identical. A vertical margin expressed as a
// percentage of the grid track width scales with the photos, even before they load.
export function layoutPhotos<T extends { width: number; height: number }>(photos: T[], columns: number) {
  const heights = Array<number>(columns).fill(0);
  return photos.map((picture, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    const ratio = picture.height / picture.width;
    const top = heights[column];
    const height = Number.isFinite(ratio) && ratio > 0 ? ratio : 1;
    heights[column] += height;
    return {
      picture,
      style: {
        gridColumn: column + 1,
        marginTop: row ? `calc(${top * 100}% + ${row} * var(--gutter))` : '0',
        aspectRatio: 1 / height,
      },
    };
  });
}

// Public Worker URLs use /files/:id?preview=1. Only resolve links against the public album.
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
