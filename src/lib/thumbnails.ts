/** Widths generated for every product photo: list thumbnails, catalog cards, product pages. */
export const THUMBNAIL_WIDTHS = [160, 480, 960] as const;
export type ThumbnailWidth = typeof THUMBNAIL_WIDTHS[number];

/** `/images/vkb/x.png` → `/thumbs/480/vkb/x.png.webp`. The original extension stays, so x.png and x.jpg cannot collide. */
export function thumbnailPath(src: string, width: ThumbnailWidth): string {
  return `${src.replace(/^\/images\//, `/thumbs/${width}/`)}.webp`;
}
/** The inverse of thumbnailPath, or null when the URL is not a thumbnail we generate. */
export function thumbnailSource(path: string): { file: string; width: ThumbnailWidth } | null {
  const match = path.match(/^\/thumbs\/(\d+)\/(.+)\.webp$/);
  const width = THUMBNAIL_WIDTHS.find((candidate) => candidate === Number(match?.[1]));
  return match && width && !match[2].split('/').includes('..') ? { file: match[2], width } : null;
}
