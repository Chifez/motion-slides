import { useQuery } from '@tanstack/react-query'
import { getUserQuotaAction } from '@/lib/actions/ai-studio'
import type { UserQuotaInfo } from '@/lib/agent/quota-display'

export const USER_QUOTA_QUERY_KEY = ['user-quota'] as const

export function useUserQuota(userId: string | null | undefined, enabled = true) {
  return useQuery<UserQuotaInfo | null>({
    queryKey: [...USER_QUOTA_QUERY_KEY, userId ?? 'guest'],
    enabled: Boolean(userId) && enabled,
    staleTime: 60_000,
    retry: false,
    queryFn: async () => {
      try {
        return await getUserQuotaAction()
      } catch {
        return null
      }
    },
  })
}
