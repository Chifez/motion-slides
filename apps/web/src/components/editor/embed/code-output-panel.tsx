import { Code, Link2, Copy, Check } from 'lucide-react'

interface CodeOutputPanelProps {
  activeTab: 'iframe' | 'markdown'
  setActiveTab: (tab: 'iframe' | 'markdown') => void
  copied: boolean
  handleCopy: () => void
  iframeCode: string
  markdownCode: string
}

export function CodeOutputPanel({
  activeTab,
  setActiveTab,
  copied,
  handleCopy,
  iframeCode,
  markdownCode,
}: CodeOutputPanelProps) {
  const codeToDisplay = activeTab === 'iframe' ? iframeCode : markdownCode

  return (
    <div className="space-y-3">
      <div className="flex border-b border-(--ms-border) gap-4">
        <button
          type="button"
          onClick={() => setActiveTab('iframe')}
          className={`pb-2.5 text-xs font-semibold border-b-2 bg-transparent border-t-0 border-x-0 cursor-pointer transition-colors flex items-center gap-1.5 ${
            activeTab === 'iframe'
              ? 'border-blue-600 text-blue-500'
              : 'border-transparent text-(--ms-text-muted) hover:text-(--ms-text-secondary)'
          }`}
        >
          <Code size={14} />
          <span>Responsive Iframe</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('markdown')}
          className={`pb-2.5 text-xs font-semibold border-b-2 bg-transparent border-t-0 border-x-0 cursor-pointer transition-colors flex items-center gap-1.5 ${
            activeTab === 'markdown'
              ? 'border-blue-600 text-blue-500'
              : 'border-transparent text-(--ms-text-muted) hover:text-(--ms-text-secondary)'
          }`}
        >
          <Link2 size={14} />
          <span>Markdown Link</span>
        </button>
      </div>

      <div className="relative">
        <pre className="p-4 pr-12 bg-(--ms-bg-base) border border-(--ms-border) rounded-xl font-mono text-[11px] leading-relaxed text-zinc-300 overflow-x-auto whitespace-pre-wrap select-all max-h-[120px]">
          {codeToDisplay}
        </pre>
        <button
          type="button"
          onClick={handleCopy}
          aria-label="Copy embed code to clipboard"
          className={`absolute top-2 right-2 p-2 rounded-lg border-none flex items-center justify-center cursor-pointer transition-transform duration-150 ease-out active:scale-[0.97] shadow-md ${
            copied
              ? 'bg-emerald-600 text-white'
              : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white'
          }`}
          title="Copy to clipboard"
        >
          {copied ? <Check size={14} /> : <Copy size={14} />}
        </button>
      </div>
      <p className="text-[10px] text-(--ms-text-muted) pl-1">
        {activeTab === 'iframe'
          ? 'Paste this responsive HTML snippet into websites, documentation portals, or blogs that permit iframes.'
          : 'Use this Markdown link in GitHub READMEs, Notion, or docs that sanitize raw HTML iframes.'}
      </p>
    </div>
  )
}
