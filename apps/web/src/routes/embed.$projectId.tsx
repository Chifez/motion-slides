import { lazy, Suspense } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import type { Project } from '@motionslides/shared'
import { useEditorStore } from '@/store/editor-store'
import { HydrationGuard } from '@/components/editor/hydration-guard'
import { PermissionProvider } from '@/context/permission-context'
import { LoadingPage } from '@/components/ui/loading-page'
import { getEmbedProjectAction } from '@/lib/actions/project'
import { toPublicEmbedProject } from '@/lib/embed-dto'
import type { EmbedSettings } from '@/components/editor/embed/embed-container'

// Lazy-load the client canvas player so SSR only handles metadata/loader and stays lean on Workers.
const EmbedContainer = lazy(() =>
  import('@/components/editor/embed/embed-container').then((m) => ({ default: m.EmbedContainer })),
)

const booleanQueryParam = z
  .union([z.boolean(), z.enum(['true', 'false'])])
  .optional()
  .catch(undefined)

const embedSearchSchema = z.object({
  theme: z.enum(['dark', 'light']).optional().catch('dark'),
  autoplay: booleanQueryParam,
  loop: booleanQueryParam,
  controls: booleanQueryParam,
  key: z.string().optional(),
})

function resolveBoolParam(val: boolean | 'true' | 'false' | undefined, fallback: boolean): boolean {
  if (val === undefined) return fallback
  if (typeof val === 'boolean') return val
  return val === 'true'
}

interface EmbedLoaderData {
  project: Project | null
  accessDenied: boolean
}

export const Route = createFileRoute('/embed/$projectId')({
  validateSearch: (search) => embedSearchSchema.parse(search),
  loaderDeps: ({ search: { key } }) => ({ key }),
  loader: async ({ params, deps }): Promise<EmbedLoaderData> => {
    try {
      const response = await getEmbedProjectAction({
        data: { projectId: params.projectId, shareKey: deps.key },
      })

      if (response.status === 'ok' && response.project) {
        return { project: response.project, accessDenied: false }
      }
      if (response.status === 'access_denied') {
        return { project: null, accessDenied: true }
      }
    } catch {
      // Network offline or transient server error: allow read-only local fallback only on same-origin client
    }

    if (typeof window !== 'undefined') {
      const store = useEditorStore.getState()
      const localProject = store.projects.find((p) => p.id === params.projectId)
      const isLocalOwner =
        localProject &&
        ((store.user && localProject.ownerId === store.user.id) ||
          (store.localAuthorId && localProject.localAuthorId === store.localAuthorId))
      if (localProject && isLocalOwner) {
        return { project: toPublicEmbedProject(localProject), accessDenied: false }
      }
    }

    return { project: null, accessDenied: false }
  },
  head: ({ loaderData }) => {
    const data = loaderData as EmbedLoaderData | undefined
    const project = data?.project
    const title = project ? `Embed: ${project.name} - MotionSlides` : 'Embed - MotionSlides'
    const desc = project
      ? `Embedded presentation player for "${project.name}" on MotionSlides.`
      : 'Embedded presentation player on MotionSlides.'

    return {
      meta: [
        { title },
        { name: 'description', content: desc },
        { property: 'og:title', content: title },
        { property: 'og:description', content: desc },
        { property: 'og:image', content: 'https://motionslides.app/og-image.png?v=2' },
        { name: 'twitter:title', content: title },
        { name: 'twitter:description', content: desc },
        { name: 'twitter:image', content: 'https://motionslides.app/og-image.png?v=2' },
      ],
    }
  },
  pendingComponent: LoadingPage,
  component: EmbedPage,
})

const EMBED_ACCESS = {
  mode: 'present' as const,
  canEdit: false,
  isReadOnly: true,
  autoplay: false,
  isAuthenticated: false,
  isDenied: false,
  isPending: false,
}

function EmbedPage() {
  const loaderData = Route.useLoaderData() as EmbedLoaderData
  const search = Route.useSearch()
  const { projectId } = Route.useParams()

  const settings: EmbedSettings = {
    theme: search.theme === 'light' ? 'light' : 'dark',
    autoplay: resolveBoolParam(search.autoplay, false),
    loop: resolveBoolParam(search.loop, true),
    controls: resolveBoolParam(search.controls, true),
  }

  const title = loaderData.project
    ? `Embed: ${loaderData.project.name} - MotionSlides`
    : 'Embed - MotionSlides'

  return (
    <>
      <title>{title}</title>
      <HydrationGuard>
        <PermissionProvider value={EMBED_ACCESS}>
          <Suspense fallback={<LoadingPage />}>
            <EmbedContainer
              projectId={projectId}
              loaderProject={loaderData.project}
              accessDenied={loaderData.accessDenied}
              previewSettings={settings}
            />
          </Suspense>
        </PermissionProvider>
      </HydrationGuard>
    </>
  )
}
