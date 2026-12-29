'use client'

import type { Slide } from '@motionslides/shared'
import { PermissionProvider } from '@/context/permission-context'
import type { AccessControl } from '@/hooks/use-access-control'
import { ElementRenderer } from './element-renderer'

const READ_ONLY_PERMISSIONS: AccessControl = {
  mode: 'view',
  canEdit: false,
  isReadOnly: true,
  autoplay: false,
  isAuthenticated: false,
  isDenied: false,
  isPending: false,
}

interface StaticSlideCanvasProps {
  slide: Slide
  width: number
  height: number
}

/**
 * Renders a static, non-interactive 1:1 slide element tree at its native coordinate size.
 * Loaded lazily on the client by `StaticSlidePreview` so heavy renderers (Shiki, Recharts)
 * never enter the dashboard SSR bundle.
 */
export function StaticSlideCanvas({ slide, width, height }: StaticSlideCanvasProps) {
  const sortedElements = [...slide.elements].sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0))

  return (
    <PermissionProvider value={READ_ONLY_PERMISSIONS}>
      <div
        className="relative overflow-hidden pointer-events-none select-none"
        style={{ width, height }}
      >
        {sortedElements.map((element) => {
          const isLine = element.type === 'line'
          return (
            <div
              key={element.id}
              style={{
                position: 'absolute',
                left: element.position.x,
                top: element.position.y,
                width: element.size.width,
                height: element.size.height,
                transform: !isLine && element.rotation ? `rotate(${element.rotation}deg)` : undefined,
                opacity: element.opacity ?? 1,
                zIndex: element.zIndex ?? 0,
                overflow: isLine ? 'visible' : undefined,
              }}
            >
              <ElementRenderer element={element} isSelected={false} />
            </div>
          )
        })}
      </div>
    </PermissionProvider>
  )
}

export default StaticSlideCanvas
