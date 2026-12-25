import { createHash } from 'node:crypto';
import { existsSync, readdirSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import path from 'node:path';
import type { AstroIntegration } from 'astro';
import sharp from 'sharp';
import { THUMBNAIL_WIDTHS, thumbnailPath, thumbnailSource, type ThumbnailWidth } from '../src/lib/thumbnails.ts';

const IMAGES = path.resolve('public/images');
const CACHE = path.resolve('node_modules/.cache/thumbnails');

/** Resize one photo, reusing the result while the source bytes are unchanged. */
async function thumbnail(source: Buffer, width: ThumbnailWidth): Promise<Buffer> {
  const cached = path.join(CACHE, `${createHash('sha1').update(source).digest('hex')}-${width}.webp`);
  if (existsSync(cached)) return readFile(cached);
  const output = await sharp(source).rotate().resize({ width, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
  await writeFile(cached, output);
  return output;
}

/**
 * Product photos are stored as the manufacturer published them (up to 2 MB). Pages link to resized
 * WebP copies instead: written into the build output, and generated on request by the dev server.
 */
export default function thumbnails(): AstroIntegration {
  return {
    name: 'thumbnails',
    hooks: {
      'astro:server:setup': async ({ server }) => {
        await mkdir(CACHE, { recursive: true });
        server.middlewares.use(async (request, response, next) => {
          const wanted = thumbnailSource(decodeURIComponent((request.url ?? '').split('?')[0]));
          const file = wanted && path.join(IMAGES, wanted.file);
          if (!wanted || !file || !existsSync(file)) return next();
          try {
            const body = await thumbnail(await readFile(file), wanted.width);
            response.setHeader('Content-Type', 'image/webp');
            response.end(body);
          } catch (error) { next(error); }
        });
      },
      'astro:build:done': async ({ dir, logger }) => {
        await mkdir(CACHE, { recursive: true });
        const files = readdirSync(IMAGES, { recursive: true, withFileTypes: true })
          .filter((entry) => entry.isFile() && /\.(png|jpe?g|webp|avif)$/i.test(entry.name))
          .map((entry) => path.relative(IMAGES, path.join(entry.parentPath, entry.name)).replaceAll('\\', '/'));
        const queue = [...files];
        await Promise.all(Array.from({ length: availableParallelism() }, async () => {
          for (let file = queue.pop(); file; file = queue.pop()) {
            const source = await readFile(path.join(IMAGES, file));
            for (const width of THUMBNAIL_WIDTHS) {
              const target = new URL(`.${encodeURI(thumbnailPath(`/images/${file}`, width))}`, dir);
              await mkdir(new URL('.', target), { recursive: true });
              await writeFile(target, await thumbnail(source, width));
            }
          }
        }));
        logger.info(`${files.length * THUMBNAIL_WIDTHS.length} thumbnails for ${files.length} photos`);
      },
    },
  };
}
