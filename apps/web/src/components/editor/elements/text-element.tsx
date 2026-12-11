import { useLayoutEffect, useRef, useEffect } from 'react'
import type { SceneElement, TextContent } from '@motionslides/shared'
import { FONT_WEIGHT_MAP } from '@/constants/editor'
import { useEditorStore } from '@/store/editor-store'
import { usePermissions } from '@/context/permission-context'
import { useMotionContext } from '@/context/motion-context'
import { tokenizeText } from './text/char-tokenizer'
import { useTextMagicMove } from './text/use-text-magic-move'
import { TextAnimationLayer } from './text/text-animation-layer'
import ReactMarkdown from 'react-markdown'

interface Props {
  element: SceneElement
}

export function TextElement({ element }: Props) {
  const content = element.content as TextContent
  const updateElement = useEditorStore((s) => s.updateElement)
  const isEditingId = useEditorStore((s) => s.isEditingId)
  const setEditingId = useEditorStore((s) => s.setEditingId)
  const isPresenting = useEditorStore(s => s.isPresenting)
  const containerRef = useRef<HTMLDivElement>(null)
  const editableRef = useRef<HTMLDivElement>(null)

  const isEditing = isEditingId === element.id

  const { isReadOnly } = usePermissions()
  const { durationSec, ease, transitionAnimation, isTimelinePreview } = useMotionContext()

  const rawText = content.value ?? (content as any).text ?? ''

  const {
    animTokens,
    layoutContainerRef,
    spanRefCallback,
  } = useTextMagicMove({
    elementId: element.id,
    text:      rawText,
    fontSize:  content.fontSize,
    color:     content.color,
    isEditing,
    listStyle: content.listStyle,
  })
  useLayoutEffect(() => {
    if (!element.autoHeight || !containerRef.current) return

    const measure = () => {
      const el = containerRef.current!
      const originalHeight = el.style.height
      el.style.height = 'auto'
      const newHeight = el.scrollHeight
      el.style.height = originalHeight

      if (Math.abs(newHeight - element.size.height) > 1) {
        updateElement(element.id, {
          size: { ...element.size, height: newHeight }
        })
      }
    }

    measure()
  }, [element.id, element.autoHeight, element.size.width, content.value, content.fontSize, content.fontWeight, content.fontFamily, updateElement, element.size.height])
  useEffect(() => {
    if (isEditing && editableRef.current) {
      editableRef.current.focus()
      const range = document.createRange()
      range.selectNodeContents(editableRef.current)
      const selection = window.getSelection()
      if (selection) {
        selection.removeAllRanges()
        selection.addRange(range)
      }
    }
  }, [isEditing])

  const handleBlur = () => {
    if (editableRef.current) {
      const newValue = editableRef.current.innerText
      if (newValue !== (content.value || '')) {
        updateElement(element.id, {
          content: { ...content, value: newValue }
        })
      }
    }
    setEditingId(null)
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault()
      editableRef.current?.blur()
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      setEditingId(null)
    }
  }

  const commonStyle: React.CSSProperties = {
    width:     '100%',
    height:    '100%',
    display:   'flex',
    fontSize:  content.fontSize,
    fontWeight: FONT_WEIGHT_MAP[content.fontWeight],
    fontFamily: `"${content.fontFamily || 'Inter'}", sans-serif`,
    fontStyle: content.fontStyle || 'normal',
    color:     content.color,
    textAlign: content.align,
    lineHeight: content.lineHeight ?? 1.3,
    letterSpacing: content.letterSpacing ?? 'normal',
    ...(content.textGradient ? {
      backgroundImage: content.textGradient,
      WebkitBackgroundClip: 'text',
      WebkitTextFillColor: 'transparent',
    } : {}),
    wordBreak: 'break-word',
    outline:   'none',
  }

  const fontFamily = `"${content.fontFamily || 'Inter'}", sans-serif`
  const fontWeight = FONT_WEIGHT_MAP[content.fontWeight]

  const isAnimationMode =
    (isPresenting || isReadOnly || isTimelinePreview) &&
    !isEditing &&
    !content.listStyle &&
    transitionAnimation === 'magic-move'

  const renderInner = () => {
    if (isEditing) {
      return (
        <div
          ref={editableRef}
          contentEditable
          suppressContentEditableWarning
          onBlur={handleBlur}
          onKeyDown={handleKeyDown}
          style={{
            width:      '100%',
            height:     'auto',
            minHeight:  '1em',
            cursor:     'text',
            outline:    'none',
            border:     'none',
            background: 'transparent',
          }}
        >
          {rawText}
        </div>
      )
    }

    if (content.listStyle === 'bullet' || content.listStyle === 'numbered') {
      const Tag = content.listStyle === 'bullet' ? 'ul' : 'ol'
      const lines = rawText.split('\n').filter(l => l.trim().length > 0)

      return (
        <Tag style={{
          margin:         0,
          paddingLeft:    '1.4em',
          listStyleType:  content.listStyle === 'bullet' ? 'disc' : 'decimal',
          width:          '100%',
        }}>
          {lines.map((line, i) => (
            <li key={i} style={{ marginBottom: '0.2em' }}>
              {line.replace(/^[-*]\s+/, '')}
            </li>
          ))}
        </Tag>
      )
    }

    if (isAnimationMode || isReadOnly || isTimelinePreview) {
      const tokens = tokenizeText(rawText)

      return (
        <div ref={layoutContainerRef} style={{ position: 'relative', width: '100%' }}>

          <div
            aria-hidden="true"
            style={{
              opacity:    0,
              pointerEvents: 'none',
              userSelect: 'none',
              whiteSpace: 'pre-wrap',
              wordBreak:  'break-word',
              lineHeight: content.lineHeight ?? 1.3,
              letterSpacing: content.letterSpacing ?? 'normal',
            }}
          >
            {tokens.map(token =>
              token.char === '\n' ? (
                <br key={token.key} />
              ) : (
                <span
                  key={token.key}
                  ref={
                    token.isWhitespace
                      ? undefined
                      : el => spanRefCallback(token.key, el)
                  }
                >
                  {token.char}
                </span>
              )
            )}
          </div>

          <TextAnimationLayer
            tokens={animTokens}
            durationSec={durationSec}
            ease={ease}
            fontFamily={fontFamily}
            fontWeight={fontWeight}
            fontStyle={content.fontStyle || 'normal'}
            lineHeight={typeof content.lineHeight === 'number' ? content.lineHeight : 1.3}
          />
        </div>
      )
    }

    return (
      <div style={{ width: '100%', whiteSpace: 'pre-wrap', wordBreak: 'break-word', textAlign: content.align }}>
        <ReactMarkdown
          components={{
            p: ({ children }) => <>{children}</>,
            h1: ({ children }) => <span className="font-bold text-xl block">{children}</span>,
            h2: ({ children }) => <span className="font-bold text-lg block">{children}</span>,
            h3: ({ children }) => <span className="font-semibold text-base block">{children}</span>,
            code: ({ children }) => <code className="bg-zinc-800/80 px-1 py-0.5 rounded text-xs font-mono">{children}</code>,
          }}
        >
          {rawText}
        </ReactMarkdown>
      </div>
    )
  }

  return (
    <div
      ref={containerRef}
      data-text-content
      style={{
        ...commonStyle,
        alignItems:     'center',
        flexDirection:  'column',
        justifyContent: 'center',
        overflow:       isEditing ? 'visible' : 'hidden',
        boxSizing:      'border-box',
        ...(content.badge ? {
          alignSelf: 'center',
          width: 'fit-content',
          maxWidth: '100%',
          height: 'fit-content',
          minHeight: 28,
          padding: content.badgeVariant === 'pill' ? '6px 14px' : '5px 12px',
          borderRadius: 999,
          border: `1px solid color-mix(in srgb, ${content.color} ${content.badgeVariant === 'outline' ? '36%' : '26%'}, transparent)`,
          background: content.badgeVariant === 'outline' ? 'transparent' : `color-mix(in srgb, ${content.color} 12%, transparent)`,
          textTransform: 'uppercase',
          letterSpacing: content.letterSpacing ?? '0.12em',
          fontSize: Math.min(content.fontSize || 12, 13),
          fontWeight: 600,
          whiteSpace: 'nowrap',
        } : {}),
      }}
    >
      {renderInner()}
    </div>
  )
}
