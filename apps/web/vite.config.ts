/// <reference types="vitest/config" />

import path from 'path'
import { defineConfig } from 'vite'
import { devtools } from '@tanstack/devtools-vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import { nitro } from 'nitro/vite'
import viteReact from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

const isTest = process.env.VITEST === 'true'

const config = defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  plugins: [
    devtools(),
    tailwindcss(),
    ...(!isTest ? [nitro({
      preset: (process.env.NITRO_PRESET as any) || 'cloudflare_module',
      compatibilityDate: '2026-03-01',
      cloudflare: {
        deployConfig: true,
        nodeCompat: true,
        wrangler: {
          compatibility_flags: ['nodejs_compat', 'new_module_registry'],
          ai: {
            binding: 'AI',
          },
          r2_buckets: [
            {
              binding: 'MOTIONSLIDES_R2',
              bucket_name: 'motionslides',
            },
          ],
          vars: {
            BETTER_AUTH_URL: 'https://motionslides.app',
            BETTER_AUTH_TRUSTED_ORIGINS: 'https://motionslides.app,https://www.motionslides.app',
            VITE_EXPORT_SERVER_URL: 'https://motionslides-export.fly.dev',
            EXPORT_SERVER_URL: 'https://motionslides-export.fly.dev',
            VITE_FORCE_TOUR: 'false',
            PRIVATE_BETA: 'false',
            REQUIRE_EMAIL_VERIFICATION: 'true',
            DEFAULT_TOKEN_QUOTA: '100000',
            EMAIL_PROVIDER: 'resend',
            EMAIL_FROM: 'MotionSlides <auth@motionslides.app>',
          },
        },
      },
    })] : []),
    // Start's SSR transforms inline React; DOM tests need the same React instance as react-dom.
    ...(!isTest ? [tanstackStart()] : []),
    viteReact(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script',
      manifest: false, // We'll use the one in public/manifest.json
      devOptions: {
        enabled: process.env.VITE_PWA_DEV === 'true',
      },
      workbox: {
        globPatterns: ['**/*.{js,css,ico,png,svg,woff2}'],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/images\.unsplash\.com\/.*/i,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'unsplash-image-cache',
              expiration: {
                maxEntries: 50,
                maxAgeSeconds: 60 * 60 * 24 * 30 // 30 Days
              },
              cacheableResponse: {
                statuses: [0, 200]
              }
            }
          },
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-cache',
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 * 365 // 1 year
              },
              cacheableResponse: {
                statuses: [0, 200]
              }
            }
          }
        ]
      }
    })
  ],
  test: {
    setupFiles: ['./src/test-setup.ts'],
  },
} as any)

export default config
