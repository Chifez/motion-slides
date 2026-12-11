import { tool } from 'ai'
import { z } from 'zod'
import { importStockImage, searchStockImages } from './stock-images'
import { GenerateIllustrationSchema, generateIllustrationAsset } from './illustration'

export const SearchVisualAssetsSchema = z.object({
  query: z.string().trim().min(2).max(120),
  orientation: z.enum(['landscape', 'portrait', 'squarish']).default('landscape'),
  direction: z.enum(['editorial', 'vibrant', 'studio', 'botanical', 'technical', 'minimal']).optional(),
})
export const ImportVisualAssetSchema = z.object({ assetRef: z.string().trim().min(1).max(100) })

/** Server-executed AI SDK tools. Neither the agent engine nor browser editor imports media I/O. */
export function serverMediaTools(request: Request, personalOpenAIKey?: string) {
  return {
    searchVisualAssets: tool({
      description: 'Search for intentional visual assets. Returns Pexels photographs when configured, otherwise first-party editorial plates. Inspect attribution and aspect ratio; call importVisualAsset on the chosen assetRef before composing the slide.',
      inputSchema: SearchVisualAssetsSchema,
      execute: async input => ({ candidates: await searchStockImages(input.query, input.orientation, input.direction) }),
    }),
    importVisualAsset: tool({
      description: 'Import one chosen visual asset and receive a stable local src, alt and attribution for composeDeck, recomposeSlide or addImageElement. Use only an assetRef returned by searchVisualAssets.',
      inputSchema: ImportVisualAssetSchema,
      execute: async input => importStockImage(input.assetRef, request),
    }),
    ...(personalOpenAIKey ? {
      generateIllustrationAsset: tool({
        description: 'Generate one palette-matched editorial illustration using the signed-in user’s own OpenAI API key. Return a verified local image source, alt and attribution. This incurs an image-generation charge on the user’s key.',
        inputSchema: GenerateIllustrationSchema,
        execute: async input => generateIllustrationAsset(input, personalOpenAIKey, request),
      }),
    } : {}),
  }
}
