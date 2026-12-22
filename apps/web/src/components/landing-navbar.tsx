import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Github, Menu, X } from 'lucide-react'
import { Logo } from '@/components/ui/logo'
import { EASE_OUT } from '@/components/marketing/motion-primitives'

const NAV_LINKS = [
  { label: 'Product', href: '#capabilities' },
  { label: 'MCP', href: '#mcp' },
  { label: 'Docs', href: '/docs', route: true },
] as const

export function LandingNavbar() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const shouldReduceMotion = useReducedMotion()

  return (
    <header className="fixed top-0 inset-x-0 z-50 bg-[#070709]/85 backdrop-blur-xl border-b border-white/[0.06]">
      <div className="h-[60px] max-w-[1120px] mx-auto w-full px-[16px] sm:px-[24px] flex items-center justify-between gap-[12px] sm:gap-[16px]">
        <Link to="/" className="no-underline shrink-0" onClick={() => setMobileMenuOpen(false)}>
          <Logo expanded size={26} />
        </Link>

        <nav
          aria-label="Primary"
          className="hidden md:flex items-center gap-[32px] text-[13px] font-medium text-zinc-400"
        >
          {NAV_LINKS.map((item) => (
            'route' in item && item.route ? (
              <Link
                key={item.href}
                to="/docs"
                className="hover:text-zinc-100 transition-colors duration-150 no-underline"
              >
                {item.label}
              </Link>
            ) : (
              <a
                key={item.href}
                href={item.href}
                className="hover:text-zinc-100 transition-colors duration-150 no-underline"
              >
                {item.label}
              </a>
            )
          ))}
        </nav>

        <div className="flex items-center gap-[8px] sm:gap-[10px] shrink-0">
          <a
            href="https://github.com/Chifez/motion-slides"
            target="_blank"
            rel="noreferrer"
            aria-label="MotionSlides on GitHub"
            title="View on GitHub"
            className="hidden sm:flex w-[34px] h-[34px] items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.03] text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.07] hover:border-white/[0.16] transition-[transform,background-color,border-color,color] duration-150 active:scale-[0.97]"
          >
            <Github size={15} />
          </a>

          <Link
            to="/dashboard"
            className="inline-flex items-center justify-center bg-zinc-100 hover:bg-white text-zinc-950 text-[12px] sm:text-[13px] font-semibold px-[13px] sm:px-[16px] py-[7px] sm:py-[8px] rounded-full no-underline transition-[transform,background-color] duration-150 active:scale-[0.97] whitespace-nowrap"
          >
            Open Editor
          </Link>

          <button
            type="button"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="md:hidden w-[34px] h-[34px] flex items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.03] text-zinc-300 hover:text-white hover:bg-white/[0.07] transition-colors duration-150 cursor-pointer"
          >
            {mobileMenuOpen ? <X size={16} /> : <Menu size={16} />}
          </button>
        </div>
      </div>

      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.nav
            aria-label="Mobile navigation"
            initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
            animate={shouldReduceMotion ? { opacity: 1 } : { opacity: 1, height: 'auto' }}
            exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
            transition={{ duration: shouldReduceMotion ? 0.1 : 0.2, ease: EASE_OUT }}
            className="md:hidden overflow-hidden border-t border-white/[0.06] bg-[#070709]/95"
          >
            <div className="px-[16px] py-[12px] flex flex-col gap-[4px]">
              {NAV_LINKS.map((item) => (
                'route' in item && item.route ? (
                  <Link
                    key={item.href}
                    to="/docs"
                    onClick={() => setMobileMenuOpen(false)}
                    className="px-[12px] py-[10px] rounded-[8px] text-[14px] font-medium text-zinc-300 hover:text-white hover:bg-white/[0.04] transition-colors no-underline"
                  >
                    {item.label}
                  </Link>
                ) : (
                  <a
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className="px-[12px] py-[10px] rounded-[8px] text-[14px] font-medium text-zinc-300 hover:text-white hover:bg-white/[0.04] transition-colors no-underline"
                  >
                    {item.label}
                  </a>
                )
              ))}
              <a
                href="https://github.com/Chifez/motion-slides"
                target="_blank"
                rel="noreferrer"
                onClick={() => setMobileMenuOpen(false)}
                className="sm:hidden px-[12px] py-[10px] rounded-[8px] text-[14px] font-medium text-zinc-300 hover:text-white hover:bg-white/[0.04] transition-colors no-underline inline-flex items-center gap-[8px]"
              >
                <Github size={15} />
                GitHub
              </a>
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  )
}
