import { and, eq, inArray } from 'drizzle-orm'
import type { Project, SceneElement } from '@motionslides/shared'
import type { VerifiedPatContext } from '@/lib/auth-pat'
import { db, withDbRetry } from '@/lib/db'
import { projects } from '@/lib/db/schema'

function allowedWhere(context: VerifiedPatContext) {
  return context.projectIds !== null
    ? and(eq(projects.ownerId, context.userId), inArray(projects.id, context.projectIds))
    : eq(projects.ownerId, context.userId)
}

export async function listAccessibleProjects(context: VerifiedPatContext) {
  if (context.projectIds !== null && context.projectIds.length === 0) {
    return []
  }
  const rows = await withDbRetry(() => db.query.projects.findMany({ where: allowedWhere(context) }))
  return rows.map(row => ({
    id: row.id,
    name: row.name,
    revision: row.revision,
    slideCount: Array.isArray(row.slides) ? row.slides.length : 0,
    visibility: row.visibility,
    updatedAt: row.updatedAt,
  }))
}

async function loadProject(context: VerifiedPatContext, projectId: string) {
  if (context.projectIds && !context.projectIds.includes(projectId)) throw new Error('Project is outside this token allowlist.')
  const row = await withDbRetry(() => db.query.projects.findFirst({
    where: and(eq(projects.id, projectId), eq(projects.ownerId, context.userId)),
  }))
  if (!row) throw new Error('Project not found.')
  return row
}

export const MCP_RESOURCES = [
  { uri: 'motionslides://projects', name: 'MotionSlides projects', mimeType: 'application/json' },
]

export const MCP_RESOURCE_TEMPLATES = [
  {
    uriTemplate: 'motionslides://projects/{projectId}/outline',
    name: 'Project outline',
    mimeType: 'application/json',
  },
  {
    uriTemplate: 'motionslides://projects/{projectId}/slides/{slideIndex}',
    name: 'Full slide AST',
    mimeType: 'application/json',
  },
]

export function projectIdFromResourceUri(uri: string): string | undefined {
  return uri.match(/^motionslides:\/\/projects\/([^/]+)\/(?:outline|slides\/\d+)$/)?.[1]
}

export async function readMcpResource(context: VerifiedPatContext, uri: string) {
  if (uri === 'motionslides://projects') {
    return { uri, mimeType: 'application/json', text: JSON.stringify(await listAccessibleProjects(context), null, 2) }
  }

  const outlineMatch = uri.match(/^motionslides:\/\/projects\/([^/]+)\/outline$/)
  if (outlineMatch) {
    const row = await loadProject(context, outlineMatch[1])
    const slides = row.slides as Project['slides']
    const outline = {
      id: row.id,
      name: row.name,
      revision: row.revision,
      transitions: row.transitions,
      slides: slides.map((slide, index) => ({
        index,
        id: slide.id,
        name: slide.name,
        background: slide.background,
        elementCount: slide.elements.length,
        elementTypes: [...new Set(slide.elements.map(element => element.type))],
        script: slide.script,
      })),
    }
    return { uri, mimeType: 'application/json', text: JSON.stringify(outline, null, 2) }
  }

  const slideMatch = uri.match(/^motionslides:\/\/projects\/([^/]+)\/slides\/(\d+)$/)
  if (slideMatch) {
    const row = await loadProject(context, slideMatch[1])
    const slide = (row.slides as Project['slides'])[Number(slideMatch[2])]
    if (!slide) throw new Error('Slide not found.')
    return {
      uri,
      mimeType: 'application/json',
      text: JSON.stringify({ ...slide, elements: slide.elements as SceneElement[] }, null, 2),
    }
  }
  throw new Error('Unknown MotionSlides resource URI.')
}
