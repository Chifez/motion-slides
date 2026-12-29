/**
 * User-facing Copilot error sanitization.
 *
 * Core details (HTML error pages, Cloudflare ray IDs, HTTP status codes,
 * provider/model names, API env vars, Zod schema paths, stack traces, and raw
 * upstream exception text) must NEVER surface in the chat UI. Full details stay
 * in server/console logs; the user only sees clear, actionable messages.
 */

const TECHNICAL_LEAK_PATTERN =
  /<!doctype|<html|<head|<body|<script|cloudflare|ray id|worker exceeded|error\s+\d{3,4}|status\s*(?:code)?\s*\d{3}|tool_use_failed|insufficient_quota|credit_balance_exhausted|invalid_tool|nosuchtool|zod|slides\.\d+\.|stack|at\s+[a-z0-9_.$]+\s*\(|econnrefused|enotfound|etimedout|openai_api_key|anthropic_api_key|groq_api_key|api_key|token_quota|postgresql|drizzle|^\s*\{[\s\S]*\}\s*$/i

const FRIENDLY_FALLBACK = 'Something went wrong while processing your request. Please try again.'

function extractRawMessage(error: unknown): string {
  if (typeof error === 'string') return error
  if (error instanceof Error) return error.message || ''
  if (error && typeof error === 'object') {
    const rec = error as { message?: unknown; error?: unknown }
    if (typeof rec.message === 'string') return rec.message
    if (typeof rec.error === 'string') return rec.error
  }
  return ''
}

function unwrapJsonError(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return trimmed
  try {
    const parsed = JSON.parse(trimmed) as { error?: unknown; message?: unknown }
    if (typeof parsed.error === 'string' && parsed.error.trim()) return parsed.error.trim()
    if (typeof parsed.message === 'string' && parsed.message.trim()) return parsed.message.trim()
  } catch {
    // Not valid JSON; keep raw for pattern matching
  }
  return trimmed
}

/**
 * Converts any chat/network/provider error into a concise, user-safe message
 * suitable for rendering inside the Copilot chat panel.
 */
export function formatUserFacingChatError(error: unknown): string {
  const raw = unwrapJsonError(extractRawMessage(error))
  if (!raw) return FRIENDLY_FALLBACK

  const lower = raw.toLowerCase()

  // 1. HTML / proxy / Cloudflare Worker / upstream 5xx errors
  if (
    lower.includes('<!doctype') ||
    lower.includes('<html') ||
    lower.includes('cloudflare') ||
    lower.includes('worker exceeded') ||
    lower.includes('resource limits') ||
    lower.includes('service unavailable') ||
    lower.includes('bad gateway') ||
    lower.includes('gateway timeout') ||
    /\b50[0234]\b/.test(lower)
  ) {
    return 'The assistant is temporarily busy. Please try again in a moment.'
  }

  // 2. Document / prompt too large (413, context length, token limits)
  if (
    lower.includes('request too large') ||
    lower.includes('too large') ||
    lower.includes('context length') ||
    lower.includes('maximum context') ||
    lower.includes('token limit') ||
    lower.includes('tokens per minute') ||
    lower.includes('payload too large') ||
    lower.includes('document is too long') ||
    /\b413\b/.test(lower)
  ) {
    return 'Your document or message is too large to process at once. Try shortening it or breaking the request into smaller steps.'
  }

  // 3. Authentication required
  if (
    lower.includes('please log in') ||
    lower.includes('please sign in') ||
    lower.includes('unauthorized') ||
    lower.includes('must be logged in')
  ) {
    return 'Please sign in to use Copilot.'
  }

  // 4. Monthly user quota exceeded
  if (lower.includes('monthly') && lower.includes('quota')) {
    return "You've reached your monthly Premium limit. Switch to Auto to keep editing on the free tier, or add your own API key in Settings."
  }

  // 5. Missing or rejected API key / billing credits
  if (
    lower.includes('insufficient_quota') ||
    lower.includes('credit_balance_exhausted') ||
    lower.includes('no credits remaining') ||
    lower.includes('billing')
  ) {
    return "This model isn't available right now. Switch to Auto or check your API key in Settings."
  }

  if (
    lower.includes('api key') ||
    lower.includes('invalid_api_key') ||
    lower.includes('incorrect api key') ||
    lower.includes('authentication_error') ||
    /\b40[13]\b/.test(lower)
  ) {
    return "Your API key couldn't be verified. Check your key in Settings or switch to Auto."
  }

  // 6. Rate limits (429)
  if (lower.includes('rate limit') || lower.includes('too many requests') || /\b429\b/.test(lower)) {
    return 'Too many requests right now. Please wait a few seconds and try again.'
  }

  // 7. Model unavailable / 404
  if (lower.includes('model_not_found') || lower.includes('not available for this') || /\b404\b/.test(lower)) {
    return "The selected model isn't available right now. Try switching to Auto."
  }

  // 8. Tool formatting / validation / schema issues
  if (
    lower.includes('tool_use_failed') ||
    lower.includes('failed to call a function') ||
    lower.includes('invalid tool') ||
    lower.includes('tool that doesn') ||
    lower.includes('validation') ||
    lower.includes('schema')
  ) {
    return 'Copilot had trouble structuring that change. Click Continue or try breaking the request into smaller steps.'
  }

  // 9. Network / connection interruption
  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('network error') ||
    lower.includes('connection') ||
    lower.includes('econnreset') ||
    lower.includes('aborted') ||
    lower.includes('timeout') ||
    lower.includes('timed out')
  ) {
    return 'Connection was interrupted. Please check your internet connection and try again.'
  }

  // 10. Never let long, technical, or markup-like strings leak through
  if (raw.length > 160 || TECHNICAL_LEAK_PATTERN.test(raw)) {
    return FRIENDLY_FALLBACK
  }

  return raw
}

/**
 * Formats a failed tool-step message inside the collapsible AgentActivity log
 * so internal validation paths, Zod errors, or stack details never show up.
 */
export function formatToolStepError(rawError: unknown): string {
  const raw = extractRawMessage(rawError).trim()
  if (!raw) return "This step couldn't be completed."

  const lower = raw.toLowerCase()

  if (lower.includes('text budget') || lower.includes('too long') || lower.includes('overflow')) {
    return 'Text was slightly too long for the slide layout.'
  }
  if (lower.includes('one native artifact')) {
    return 'Too many visual blocks for one slide.'
  }
  if (lower.includes('too large') || lower.includes('document')) {
    return 'Document was too large to process at once.'
  }
  if (lower.includes('image') || lower.includes('alt description')) {
    return 'Could not load or validate an image for this slide.'
  }
  if (
    lower.includes('invalid input') ||
    lower.includes('invalid tool') ||
    lower.includes('required') ||
    lower.includes('expected') ||
    /slides\.\d+\./.test(lower)
  ) {
    return 'Could not format the slide structure cleanly.'
  }

  return "This step couldn't be completed."
}
