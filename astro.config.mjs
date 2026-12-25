// @ts-check
import { defineConfig, fontProviders } from 'astro/config';
import node from '@astrojs/node';
import react from '@astrojs/react';
import svelte from '@astrojs/svelte';
import keystatic from '@keystatic/astro';
import tailwindcss from '@tailwindcss/vite';
import sitemap from '@astrojs/sitemap';
import thumbnails from './integrations/thumbnails.ts';

const isDev = process.env.NODE_ENV === 'development';

// https://astro.build/config
export default defineConfig({
  site: 'https://hotas.razortek.nl',
  // Every page is prerendered. Cloudflare Pages publishes this directory.
  outDir: 'dist/client',
  // Only the CMS needs a server.
  ...(isDev ? { adapter: node({ mode: 'standalone' }) } : {}),
  integrations: [
    svelte(),
    // The CMS edits files on disk, so it only exists on the dev server. React is there for its UI alone.
    ...(isDev ? [react(), keystatic()] : []),
    // /compare is noindex: its content comes from the visitor's selection.
    sitemap({ filter: (page) => !/\/compare\/?$/.test(page) }),
    thumbnails(),
  ],
  // Downloaded at build time and served from this site: no third-party request per visit.
  fonts: [
    { provider: fontProviders.google(), name: 'DM Sans', cssVariable: '--font-dm-sans', weights: ['400 700'], styles: ['normal'], subsets: ['latin', 'latin-ext'], fallbacks: ['system-ui', 'sans-serif'] },
    { provider: fontProviders.google(), name: 'Barlow Condensed', cssVariable: '--font-barlow-condensed', weights: [600, 700], styles: ['normal'], subsets: ['latin', 'latin-ext'], fallbacks: ['Arial Narrow', 'sans-serif'] },
  ],
  vite: {
    plugins: [tailwindcss()],
    // Scratch folders and build output hold thousands of files the dev server has no use for.
    server: { watch: { ignored: ['**/dist/**', '**/work/**', '**/random_img_dump/**', '**/research-tools/**'] } },
  }
});
