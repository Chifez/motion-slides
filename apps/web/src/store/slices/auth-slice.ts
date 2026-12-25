import type { StateCreator } from 'zustand'
import type { EditorState } from '../editor-store'
import type { Project } from '@motionslides/shared'
import { authClient } from '@/lib/auth-client'
import { syncProjectsAction, listRemoteProjectsAction } from '@/lib/actions/project'
import { get as getIdb } from 'idb-keyval'

/** Minimal user shape returned by better-auth session */
export interface AppUser {
  id: string
  name: string
  email: string
  image?: string | null
}

export type SessionStatus = 'loading' | 'authenticated' | 'unauthenticated'

export interface AuthSlice {
  user: AppUser | null
  sessionStatus: SessionStatus
  isSyncing: boolean
  syncError: string | null
  setSyncing: (isSyncing: boolean) => void
  checkSession: () => Promise<void>
  logout: () => Promise<void>
  syncProjects: () => Promise<void>
  clearSyncError: () => void
}

export const createAuthSlice: StateCreator<
  EditorState,
  [['zustand/persist', unknown]],
  [],
  AuthSlice
> = (set, get) => ({
  user: null,
  sessionStatus: 'loading',
  isSyncing: false,
  syncError: null,

  setSyncing: (isSyncing) => set({ isSyncing }),
  clearSyncError: () => set({ syncError: null }),

  checkSession: async () => {
    set({ sessionStatus: 'loading' })
      let attempts = 0
      while (attempts < 3) {
        try {
          const { data: session, error } = await authClient.getSession()
          if (error && attempts < 2) {
            attempts++
            await new Promise((r) => setTimeout(r, 400 * attempts))
            continue
          }

          const authenticatedUser = session?.user ?? null
          set({
            user: authenticatedUser,
            sessionStatus: authenticatedUser ? 'authenticated' : 'unauthenticated'
          })

          // Trigger initial cross-device sync as soon as auth resolves (critical on mobile
          // and after OAuth redirects where route loaders run before checkSession finishes).
          if (authenticatedUser && typeof window !== 'undefined') {
            // Wait briefly for IndexedDB hydration if local projects haven't loaded yet.
            const rawPersisted = await getIdb('motionslides-session').catch(() => null)
            if (rawPersisted && get().projects.length === 0) {
              await new Promise((r) => setTimeout(r, 150))
            }
            void get().syncProjects()
          }
          return
        } catch (err) {
          attempts++
          if (attempts < 3) {
            await new Promise((r) => setTimeout(r, 400 * attempts))
          } else {
            set({ user: null, sessionStatus: 'unauthenticated' })
          }
        }
      }
    },

    logout: async () => {
      const localAuthorId = get().localAuthorId
      await authClient.signOut()
      set((state) => ({
        user: null,
        sessionStatus: 'unauthenticated',
        syncError: null,
        projects: state.projects.filter(p => !p.ownerId || p.localAuthorId === localAuthorId)
      }))
    },

      syncProjects: async () => {
        const { projects: localProjects, setSyncing, user, isSyncing } = get()
        if (!user || isSyncing) return

        setSyncing(true)
        set({ syncError: null })
        try {
          // Retrieve the authoritative catalog from the remote repository to synchronize local differences.
          const remoteProjects = await listRemoteProjectsAction()
          if (!Array.isArray(remoteProjects)) {
            throw new Error('Server temporarily unavailable — please retry sync.')
          }

          const toUpload: Project[] = []
          const updatedLocal: Project[] = [...localProjects]
          let localChanged = false

          // Revision-aware sync: never discard unsaved local work when the server advanced.
          localProjects.forEach((local) => {
            if (local.ownerId && local.ownerId !== user.id) {
              return
            }

            const remote = remoteProjects.find((r: Project) => r.id === local.id)

            if (!remote || !local.synced) {
              toUpload.push({ ...local, baseRevision: local.revision } as Project & { baseRevision?: number })
            } else if ((remote.revision ?? 1) > (local.revision ?? 1) || remote.updatedAt > local.updatedAt) {
              // Keep localAuthorId to ensure offline permission checks continue to recognize this client device as the author.
              const idx = updatedLocal.findIndex(p => p.id === local.id)
              updatedLocal[idx] = { ...remote, localAuthorId: local.localAuthorId, synced: true }
              localChanged = true
            }
          })

          // Pull down new remote projects that were created on other client devices.
          remoteProjects.forEach((remote: Project) => {
            if (!localProjects.some(p => p.id === remote.id)) {
              updatedLocal.push({ ...remote, synced: true })
              localChanged = true
            }
          })

          // Push all pending local updates to the server in a single batch to minimize HTTP request overhead.
          // The explicit cast handles the type boundary between our strongly-typed local Project
          // and the Zod schema's Record<string, unknown> for playbackSettings.
          if (toUpload.length > 0) {
            const result = await syncProjectsAction({ data: toUpload as Parameters<typeof syncProjectsAction>[0]['data'] })
            for (const uploaded of result.synced ?? []) {
                const idx = updatedLocal.findIndex(p => p.id === uploaded.id)
                if (idx !== -1) {
                  updatedLocal[idx] = { ...updatedLocal[idx], revision: uploaded.revision, updatedAt: uploaded.updatedAt, synced: true }
                }
            }
            if ((result.synced?.length ?? 0) > 0) {
              localChanged = true
            }
            const conflicts = result.conflicts ?? []
            if (conflicts.length > 0) {
              const conflictedIds = new Set(conflicts.map(conflict => conflict.id))
              for (const id of conflictedIds) {
                const idx = updatedLocal.findIndex(project => project.id === id)
                if (idx !== -1) updatedLocal[idx] = { ...updatedLocal[idx], synced: false }
              }
              set({ syncError: 'A remote update conflicts with local unsaved edits. Review the external update banner before syncing.' })
              localChanged = true
            } else if (!result.success) {
              set({ syncError: result.error ?? result.errors?.[0]?.error ?? 'Server sync failed' })
            }
          }

          if (localChanged) {
            set({ projects: updatedLocal })
          }
        } catch (error: unknown) {
          const message = error instanceof Error ? error.message : 'Sync failed'
          console.error('Failed to sync projects:', message)
          set({ syncError: message })
        } finally {
          setSyncing(false)
        }
      }
  })
