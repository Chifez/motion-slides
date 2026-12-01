import handler, { createServerEntry } from '@tanstack/react-start/server-entry'
import { runWithRequestDb } from '@/lib/db'

export default createServerEntry({
  fetch(request, opts) {
    return runWithRequestDb(async () => handler.fetch(request, opts))
  },
})
