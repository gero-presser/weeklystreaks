import { writeFile } from 'node:fs/promises';

const manifest = {
  name: 'WeeklyStreaks',
  short_name: 'WeeklyStreaks',
  description: 'Persönliche wöchentliche Aktivitäten und Serien',
  lang: 'de',
  start_url: '/weeklystreaks/',
  scope: '/weeklystreaks/',
  display: 'standalone',
  background_color: '#ffffff',
  theme_color: '#2563eb',
  icons: [
    { src: '/weeklystreaks/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: '/weeklystreaks/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' }
  ]
};

await writeFile(new URL('../dist/manifest.webmanifest', import.meta.url), JSON.stringify(manifest));
