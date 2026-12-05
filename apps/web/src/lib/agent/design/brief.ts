import { z } from 'zod'
import { DESIGN_DIRECTION_IDS } from './directions'

export const DesignBriefSchema = z.object({
  audience: z.string().trim().min(1).max(160),
  purpose: z.string().trim().min(1).max(240),
  tone: z.string().trim().min(1).max(120),
  direction: z.enum(DESIGN_DIRECTION_IDS),
  rationale: z.string().trim().min(1).max(300).describe('Why this direction suits the user and subject.'),
  assumptions: z.array(z.string().trim().min(1).max(200)).max(5).default([])
    .describe('Preferences inferred rather than supplied. Do not pretend these are user requirements.'),
})

export const DesignQuestionSchema = z.object({
  question: z.string().trim().min(1).max(300),
  options: z.array(z.string().trim().min(1).max(100)).min(2).max(3),
}).refine(value => new Set(value.options).size === value.options.length, 'Options must be distinct.')

export type DesignQuestion = z.infer<typeof DesignQuestionSchema>
