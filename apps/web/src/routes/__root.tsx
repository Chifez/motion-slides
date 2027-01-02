import { HeadContent, Scripts, createRootRoute } from '@tanstack/react-router'
import appCss from '../styles.css?url'
import { useEffect } from 'react'
import { useEditorStore } from '@/store/editor-store'
import { SyncFooter } from '@/components/ui/sync-footer'
import { useSyncManager } from '@/hooks/use-sync-manager'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 1000 * 60 * 5,
    },
  },
})

const THEME_SCRIPT = `
  (function () {
    try {
      var theme = localStorage.getItem('ms-theme');
      if (!theme && window.matchMedia('(prefers-color-scheme: dark)').matches) {
        theme = 'dark';
      }
      if (theme === 'dark') document.documentElement.classList.add('dark');
    } catch (e) {}
  })();
`

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'MotionSlides — Presentations for Systems, Code & Motion' },
      {
        name: 'description',
        content:
          'MotionSlides is an open-source, motion-first presentation engine for developers and teams. Build interactive diagrams, animated code slides, and keynote decks.',
      },

      // Open Graph / Facebook
      { property: 'og:type', content: 'website' },
      { property: 'og:site_name', content: 'MotionSlides' },
      { property: 'og:url', content: 'https://motionslides.app' },
      { property: 'og:title', content: 'MotionSlides' },
      {
        property: 'og:description',
        content:
          'Open-source, motion-first presentation engine for developers and teams. Build interactive diagrams, animated code slides, and keynote decks.',
      },
      { property: 'og:image', content: 'https://motionslides.app/og-image.png?v=2' },
      { property: 'og:image:width', content: '1200' },
      { property: 'og:image:height', content: '630' },
      { property: 'og:image:type', content: 'image/png' },
      { property: 'og:image:alt', content: 'MotionSlides — Presentations engineered for systems, code, and motion.' },

      // PWA & iOS
      { name: 'mobile-web-app-capable', content: 'yes' },
      { name: 'apple-mobile-web-app-capable', content: 'yes' },
      { name: 'apple-mobile-web-app-status-bar-style', content: 'black-translucent' },
      { name: 'apple-mobile-web-app-title', content: 'MotionSlides' },

      // Twitter
      { name: 'twitter:card', content: 'summary_large_image' },
      { name: 'twitter:url', content: 'https://motionslides.app' },
      { name: 'twitter:title', content: 'MotionSlides' },
      {
        name: 'twitter:description',
        content:
          'Open-source, motion-first presentation engine for developers and teams. Build interactive diagrams, animated code slides, and keynote decks.',
      },
      { name: 'twitter:image', content: 'https://motionslides.app/og-image.png?v=2' },
    ],
    links: [
      { rel: 'stylesheet', href: appCss },
      { rel: 'manifest', href: '/manifest.json' },
      { rel: 'icon', type: 'image/png', sizes: '32x32', href: '/favicon-32x32.png' },
      { rel: 'icon', type: 'image/png', sizes: '16x16', href: '/favicon-16x16.png' },
      { rel: 'apple-touch-icon', sizes: '180x180', href: '/apple-touch-icon.png' },
    ],
  }),
  shellComponent: RootDocument,
})

import { ToastContainer } from '@/components/ui/toast-container'

function RootDocument({ children }: { children: React.ReactNode }) {
  const checkSession = useEditorStore((s) => s.checkSession)
  const initializeIdentity = useEditorStore((s) => s.initializeIdentity)
  const theme = useEditorStore((s) => s.theme)

  useSyncManager()

  // Bootstrap auth + identity once on mount
  useEffect(() => {
    checkSession()
    initializeIdentity()
    document.body.classList.add('transitions-enabled')

    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search)
      const error = params.get('error') || params.get('error_description')
      if (error) {
        const decoded = decodeURIComponent(error)
        let friendlyMessage = decoded
        if (decoded === 'please_restart_the_process' || decoded === 'state_mismatch') {
          friendlyMessage = 'Authentication session expired or origin mismatched. Please try signing in again.'
        } else if (decoded === 'oauth_error') {
          friendlyMessage = 'Social sign-in was cancelled or encountered an error. Please try again.'
        } else if (decoded === 'beta_access_denied' || decoded.includes('private_beta') || decoded.includes('allowlist')) {
          friendlyMessage = params.get('error_description')
            ? decodeURIComponent(params.get('error_description')!)
            : 'Access Denied: MotionSlides is currently in private beta. Your email is not on the allowlist.'
        } else {
          friendlyMessage = friendlyMessage.replace(/_/g, ' ')
        }
        useEditorStore.getState().showToast(friendlyMessage, 'error')
        const url = new URL(window.location.href)
        url.searchParams.delete('error')
        url.searchParams.delete('error_description')
        window.history.replaceState({}, '', url.pathname + (url.search || '') + (url.hash || ''))
      }
    }
  }, [checkSession, initializeIdentity])

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark')
  }, [theme])

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="bg-(--ms-bg-base) text-(--ms-text-primary)">

    <QueryClientProvider client={queryClient}>
      {children}
      <SyncFooter />
      <ToastContainer />
    </QueryClientProvider>
        <Scripts />
      </body>
    </html>
  )
}