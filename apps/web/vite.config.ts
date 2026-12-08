import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import type { Plugin } from 'vite'

// The dev server hands /api to apps/server, on the port that server reads from PORT.
const api = `http://127.0.0.1:${process.env.PORT ?? 8765}`

// robots.txt and sitemap.xml name the site's address, which index.html takes from the same
// VITE_SITE_URL.
const crawlerFiles = (siteUrl: string): Plugin => {
  const robots = [
    '# /api builds bins and serves their files: nothing there for a search index. The page',
    '# asks whether its bin is built to render, so that one stays open.',
    'User-agent: *',
    'Allow: /',
    'Allow: /api/lookup',
    'Disallow: /api/',
    '',
    `Sitemap: ${siteUrl}/sitemap.xml`,
    '',
  ].join('\n')

  const sitemap = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    `  <url><loc>${siteUrl}/</loc></url>`,
    '</urlset>',
    '',
  ].join('\n')

  return {
    name: 'crawler-files',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: robots })
      this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: sitemap })
    },
  }
}

export default defineConfig(({ mode }) => {
  const siteUrl = loadEnv(mode, import.meta.dirname, 'VITE_').VITE_SITE_URL

  if (!siteUrl) {
    throw new Error('VITE_SITE_URL is not set: apps/web/.env names the site')
  }

  return {
    plugins: [react(), tailwindcss(), crawlerFiles(siteUrl)],
    server: {
      proxy: {
        '/api': api,
      },
    },
  }
})
