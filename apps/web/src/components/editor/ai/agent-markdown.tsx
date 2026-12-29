import { isValidElement, useEffect, useState, type ReactNode } from 'react'
import ReactMarkdown, { defaultUrlTransform, type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { ArrowUpRight, Check, Copy } from 'lucide-react'
import { useEditorStore } from '@/store/editor-store'
import { CODE_LANGUAGES } from '@/constants/editor'
import { getTokenizedLines, type TokenInfo } from '@/lib/shiki-highlighter'

/**
 * Agent prose. 13px / 22px Inter, primary ink, no container: the agent speaks directly
 * on the panel surface; only the user's message gets a surface.
 *
 * - "Slide N" mentions become interactive pills that jump the canvas to that slide.
 * - Inline code renders as refined Antigravity-style monospace pills (with live color
 *   swatches for hex tokens like `#0A0F1A`).
 * - Fenced code blocks render as structured cards with a language header, one-click
 *   copy button, and Shiki syntax highlighting.
 * - GFM tables and `<br>` tags from model output render cleanly without raw markup.
 */

const SLIDE_SCHEME = 'ms-slide:'
const CODE_SEGMENT = /(```[\s\S]*?```|`[^`\n]*`)/g
const SLIDE_MENTION = /(?<!\[)\bSlide (\d{1,3})\b(?!\])/g
const HEX_COLOR_PATTERN = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/

const LOADED_SHIKI_LANGS = new Set<string>(CODE_LANGUAGES.map((l) => l.value))
const SHIKI_LANG_ALIASES: Record<string, string> = {
  js: 'javascript',
  jsx: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  py: 'python',
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  curl: 'bash',
  jsonc: 'json',
  'c++': 'cpp',
  cxx: 'cpp',
  cc: 'cpp',
  xml: 'html',
  svg: 'html',
  scss: 'css',
}

function resolveShikiLanguage(rawLang: string): string | null {
  const normalized = rawLang.trim().toLowerCase()
  if (!normalized) return null
  if (LOADED_SHIKI_LANGS.has(normalized)) return normalized
  const alias = SHIKI_LANG_ALIASES[normalized]
  return alias && LOADED_SHIKI_LANGS.has(alias) ? alias : null
}

function normalizeTableAndLineBreaks(segment: string): string {
  return segment
    .split('\n')
    .map((line) => {
      if (!/<br\s*\/?>/i.test(line)) return line
      // Inside GFM table rows, raw newlines break the row; convert <br> into a clean inline break.
      if (/^\s*\|/.test(line)) {
        return line
          .replace(/(?:<br\s*\/?>\s*)+(?=[•·\-*])/gi, ' ')
          .replace(/(?:<br\s*\/?>\s*)+/gi, ' · ')
      }
      // In regular prose, turn literal HTML <br> tags into markdown hard line breaks.
      return line.replace(/<br\s*\/?>/gi, '  \n')
    })
    .join('\n')
}

export function prepareAgentMarkdown(markdown: string, slideCount: number): string {
  return markdown
    .split(CODE_SEGMENT)
    .map((segment, index) => {
      // Odd indices are code blocks or inline code spans; leave them verbatim.
      if (index % 2 === 1) return segment
      const cleaned = normalizeTableAndLineBreaks(segment)
      if (slideCount === 0) return cleaned
      return cleaned.replace(SLIDE_MENTION, (match, digits: string) => {
        const slideNumber = Number(digits)
        return slideNumber >= 1 && slideNumber <= slideCount
          ? `[Slide ${slideNumber}](${SLIDE_SCHEME}${slideNumber})`
          : match
      })
    })
    .join('')
}

function transformUrl(url: string): string {
  return url.startsWith(SLIDE_SCHEME) ? url : defaultUrlTransform(url)
}

function extractTextContent(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(extractTextContent).join('')
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return extractTextContent(node.props.children)
  }
  return ''
}

function SlideReference({ slideNumber }: { slideNumber: number }) {
  const setActiveSlide = useEditorStore((s) => s.setActiveSlide)
  return (
    <button
      type="button"
      onClick={() => setActiveSlide(slideNumber - 1)}
      className="ms-focus-ring mx-0.5 inline-flex cursor-pointer items-center gap-0.5 rounded-[5px] border border-(--ms-accent)/30 bg-(--ms-accent)/10 px-1.5 py-px align-baseline text-[11.5px] leading-[18px] font-medium text-(--ms-accent) transition-[transform,border-color,background-color] duration-150 hover:border-(--ms-accent)/55 hover:bg-(--ms-accent)/15 active:scale-[0.97]"
    >
      Slide {slideNumber}
      <ArrowUpRight size={10} />
    </button>
  )
}

function InlineCodePill({ children }: { children: ReactNode }) {
  const rawText = extractTextContent(children).trim()
  const isHexColor = HEX_COLOR_PATTERN.test(rawText)

  return (
    <code className="mx-px inline-flex max-w-full items-center gap-1 rounded-[5px] border border-(--ms-border)/80 bg-(--ms-bg-elevated) px-[5px] py-[0.5px] align-baseline font-mono text-[11.5px] leading-[1.35] break-all text-(--ms-text-primary)">
      {isHexColor && (
        <span
          aria-hidden="true"
          className="inline-block size-2.5 shrink-0 rounded-[3px] border border-white/20"
          style={{ backgroundColor: rawText }}
        />
      )}
      <span>{children}</span>
    </code>
  )
}

function CodeBlockCard({ code, language }: { code: string; language: string }) {
  const [copied, setCopied] = useState(false)
  const [tokenLines, setTokenLines] = useState<TokenInfo[][] | null>(null)

  const displayLang = language.trim().toLowerCase() || 'code'
  const shikiLang = resolveShikiLanguage(language)

  useEffect(() => {
    if (!shikiLang || !code) {
      setTokenLines(null)
      return
    }
    let ignore = false
    getTokenizedLines(code, shikiLang)
      .then((lines) => {
        if (!ignore) setTokenLines(lines)
      })
      .catch(() => {
        if (!ignore) setTokenLines(null)
      })
    return () => {
      ignore = true
    }
  }, [code, shikiLang])

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    } catch (err) {
      console.error('Failed to copy code block:', err)
    }
  }

  return (
    <div className="my-1 overflow-hidden rounded-[10px] border border-(--ms-border-strong)/80 bg-(--ms-bg-base)">
      <div className="flex items-center justify-between gap-2 border-b border-(--ms-border)/70 bg-(--ms-bg-elevated)/70 px-3 py-1.5 select-none">
        <span className="font-mono text-[11px] leading-4 font-medium text-(--ms-text-muted)">
          {displayLang}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          aria-label={copied ? 'Copied code' : 'Copy code'}
          className="ms-focus-ring inline-flex cursor-pointer items-center gap-1 rounded-md border-none bg-transparent px-1.5 py-0.5 text-[11px] leading-4 text-(--ms-text-muted) transition-[transform,color,background-color] duration-150 hover:bg-(--ms-bg-surface) hover:text-(--ms-text-primary) active:scale-[0.96]"
        >
          {copied ? <Check size={11} className="text-emerald-400" /> : <Copy size={11} />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>

      <pre className="custom-scrollbar m-0 overflow-x-auto px-3.5 py-3 font-mono text-[12px] leading-[1.6] text-(--ms-text-primary)">
        <code className="block min-w-fit bg-transparent p-0 font-mono text-inherit">
          {tokenLines
            ? tokenLines.map((line, lineIdx) => (
                <span key={lineIdx} className="block">
                  {line.length === 0 ? (
                    '\u200B'
                  ) : (
                    line.map((tok, tokIdx) => (
                      <span
                        key={tokIdx}
                        style={{
                          color: tok.color,
                          fontStyle: tok.fontStyle & 1 ? 'italic' : undefined,
                          fontWeight: tok.fontStyle & 2 ? 600 : undefined,
                        }}
                      >
                        {tok.content}
                      </span>
                    ))
                  )}
                </span>
              ))
            : code}
        </code>
      </pre>
    </div>
  )
}

const components: Components = {
  a({ href, children }) {
    if (href?.startsWith(SLIDE_SCHEME)) {
      return <SlideReference slideNumber={Number(href.slice(SLIDE_SCHEME.length))} />
    }
    return (
      <a
        href={href}
        target="_blank"
        rel="noreferrer noopener"
        className="ms-focus-ring rounded-sm text-(--ms-accent) underline decoration-(--ms-accent)/40 underline-offset-2 hover:decoration-(--ms-accent)"
      >
        {children}
      </a>
    )
  },
  ul: ({ children }) => (
    <ul style={{ gap: 8, paddingLeft: 18 }} className="flex list-disc flex-col marker:text-(--ms-text-muted)">
      {children}
    </ul>
  ),
  ol: ({ children }) => (
    <ol style={{ gap: 8, paddingLeft: 18 }} className="flex list-decimal flex-col marker:text-(--ms-text-muted)">
      {children}
    </ol>
  ),
  h1: ({ children }) => <h3 className="pt-1 text-[14px] leading-[20px] font-semibold tracking-tight">{children}</h3>,
  h2: ({ children }) => <h3 className="pt-1 text-[13px] leading-[20px] font-semibold">{children}</h3>,
  h3: ({ children }) => <h4 className="pt-1 text-[13px] leading-[20px] font-semibold text-(--ms-text-secondary)">{children}</h4>,
  strong: ({ children }) => <strong className="font-semibold text-(--ms-text-primary)">{children}</strong>,
  blockquote: ({ children }) => (
    <blockquote className="border-l-2 border-(--ms-border-strong) pl-3 text-(--ms-text-secondary)">{children}</blockquote>
  ),
  hr: () => <hr className="border-(--ms-border)" />,
  table: ({ children }) => (
    <div className="custom-scrollbar my-1 overflow-x-auto rounded-[10px] border border-(--ms-border) bg-(--ms-bg-base)/60">
      <table className="w-full border-collapse text-left text-[12px] leading-[18px]">{children}</table>
    </div>
  ),
  thead: ({ children }) => (
    <thead className="border-b border-(--ms-border) bg-(--ms-bg-elevated)/80 text-[11px] font-medium text-(--ms-text-secondary)">
      {children}
    </thead>
  ),
  tbody: ({ children }) => <tbody className="divide-y divide-(--ms-border)/60">{children}</tbody>,
  tr: ({ children }) => <tr className="transition-colors hover:bg-(--ms-bg-elevated)/40">{children}</tr>,
  th: ({ children }) => <th className="px-2.5 py-2 font-medium whitespace-nowrap">{children}</th>,
  td: ({ children }) => <td className="px-2.5 py-2 align-top text-(--ms-text-primary)">{children}</td>,
  pre: ({ children }) => {
    // Extract language + raw code text from the nested <code> child produced by react-markdown
    if (isValidElement<{ className?: string; children?: ReactNode }>(children)) {
      const className = children.props.className ?? ''
      const langMatch = /language-([\w+#.-]+)/.exec(className)
      const language = langMatch ? langMatch[1] : ''
      const rawCode = extractTextContent(children.props.children).replace(/\n$/, '')
      return <CodeBlockCard code={rawCode} language={language} />
    }
    return <CodeBlockCard code={extractTextContent(children).replace(/\n$/, '')} language="" />
  },
  code: ({ children, className }) => {
    // Fenced code blocks are intercepted by `pre` above; everything reaching here is inline code.
    if (className && /language-/.test(className)) {
      return <code className={`font-mono text-xs ${className}`}>{children}</code>
    }
    return <InlineCodePill>{children}</InlineCodePill>
  },
}

export function AgentMarkdown({ children }: { children: string }) {
  const slideCount = useEditorStore((s) => s.projects.find((p) => p.id === s.activeProjectId)?.slides.length ?? 0)

  return (
    <div
      style={{ gap: 14 }}
      className="flex flex-col text-[13px] leading-[22px] tracking-[-0.006em] wrap-break-word text-(--ms-text-primary)"
    >
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components} urlTransform={transformUrl}>
        {prepareAgentMarkdown(children, slideCount)}
      </ReactMarkdown>
    </div>
  )
}
