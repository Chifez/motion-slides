import { z } from 'zod'

export const StableId = z.string().trim().min(1).max(60).regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/)
export const Copy = (max: number) => z.string().trim().min(1).max(max)

export const ComposedImageSchema = z.object({
  src: z.string().trim().min(1).max(262144).describe('HTTPS URL, /api/uploads/... path, or compact raster data:image/*;base64 URI.'),
  alt: z.string().trim().max(240).optional().describe('Accessible description of the image, required unless decorative is true.'),
  decorative: z.boolean().optional().default(false),
  objectFit: z.enum(['cover', 'contain']).optional().default('cover'),
  focalPoint: z.object({
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
  }).optional(),
  mask: z.enum(['none', 'rounded', 'circle', 'pill', 'arch']).optional(),
  caption: Copy(160).optional(),
  attribution: Copy(160).optional(),
})

export const AccentImageSchema = z.object({
  position: z.enum(['left', 'right', 'top', 'background']),
  query: Copy(120).optional(),
  src: z.string().trim().min(1).max(262144).optional(),
  alt: z.string().trim().max(240).optional(),
  attribution: Copy(160).optional(),
  decorative: z.boolean().optional().default(false),
})
