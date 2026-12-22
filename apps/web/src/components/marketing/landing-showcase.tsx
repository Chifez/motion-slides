import { useEffect, useState, useLayoutEffect, useRef } from "react";
import {
  motion,
  AnimatePresence,
  useInView,
  useReducedMotion,
} from "framer-motion";
import { EASE_OUT, MAGIC_SPRING, useIsLargeDesktop } from "./motion-primitives";
import {
  Play,
  Pause,
  GitBranch,
  ZoomIn,
} from "lucide-react";
import {
  buildElbowPoints,
  buildRoundedPath,
  getPathMidpoint,
} from "@/components/editor/elements/line-helpers";
import { getArrow } from "perfect-arrows";

// ─── Canvas constants ────────────────────────────────────────────────────────
const BASE_WIDTH = 1000;
const BASE_HEIGHT = 562.5;

// ─── Mini shape renderers ────────────────────────────────────────────────────
function CircleShape({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 100 100" className="w-full h-full">
      <circle
        cx="50"
        cy="50"
        r="45"
        fill="#09090b"
        stroke={color}
        strokeWidth="1.5"
      />
    </svg>
  );
}
function ServerShape({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 100 100" className="w-full h-full p-1.5">
      <rect
        x="8"
        y="10"
        width="84"
        height="22"
        rx="3.5"
        fill="#09090b"
        stroke={color}
        strokeWidth="1.5"
      />
      <rect
        x="8"
        y="39"
        width="84"
        height="22"
        rx="3.5"
        fill="#09090b"
        stroke={color}
        strokeWidth="1.5"
      />
      <rect
        x="8"
        y="68"
        width="84"
        height="22"
        rx="3.5"
        fill="#09090b"
        stroke={color}
        strokeWidth="1.5"
      />
      <circle cx="80" cy="21" r="3.5" fill={color} />
      <circle cx="80" cy="50" r="3.5" fill={color} />
      <circle cx="80" cy="79" r="3.5" fill={color} />
    </svg>
  );
}
function DatabaseShape({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 100 100" className="w-full h-full p-1.5">
      <ellipse
        cx="50"
        cy="18"
        rx="38"
        ry="9"
        fill="#09090b"
        stroke={color}
        strokeWidth="1.5"
      />
      <path
        d="M12 18 L12 82 A38 9 0 0 0 88 82 L88 18"
        fill="none"
        stroke={color}
        strokeWidth="1.5"
      />
      <path d="M12 18 L12 82 L88 82 L88 18 Z" fill="#09090b" stroke="none" />
      <ellipse
        cx="50"
        cy="82"
        rx="38"
        ry="9"
        fill="#09090b"
        stroke={color}
        strokeWidth="1.5"
      />
    </svg>
  );
}
function AwsIconShape({ iconPath }: { iconPath: string }) {
  return (
    <div className="w-full h-full flex items-center justify-center p-2 bg-[#09090b] border border-zinc-800 rounded-2xl shadow-lg">
      <img
        src={`/${encodeURI(iconPath)}`}
        alt="AWS Icon"
        className="max-w-[80%] max-h-[80%] object-contain pointer-events-none"
      />
    </div>
  );
}

// ─── Code token data ─────────────────────────────────────────────────────────
const CODE_SLIDE_4 = [
  { key: "fn-def", text: "function renderCanvas() {", type: "keyword" },
  { key: "const-stage", text: "  const stage = getStage();", type: "variable" },
  { key: "anim-stage", text: "  stage.animate();", type: "expression" },
  { key: "fn-end", text: "}", type: "keyword" },
];
const CODE_SLIDE_5 = [
  { key: "fn-def", text: "function renderCanvas() {", type: "keyword" },
  { key: "const-stage", text: "  const stage = getStage();", type: "variable" },
  {
    key: "comment-line",
    text: "  // Magic Move resolves transitions",
    type: "comment",
  },
  { key: "anim-stage", text: "  stage.animate();", type: "expression" },
  { key: "log-line", text: "  logState('rendered');", type: "expression" },
  { key: "fn-end", text: "}", type: "keyword" },
];

// ─── Slide data ───────────────────────────────────────────────────────────────
const MOCK_SLIDES = [
  {
    id: "slide-1",
    title: "Welcome",
    subtitle: "MotionSlides",
    background: "#09090b",
    elements: [
      {
        id: "text-hero",
        type: "text",
        role: "title",
        value: "MotionSlides",
        x: 200,
        y: 200,
        w: 600,
        h: 70,
        fontSize: "54px",
        color: "#ffffff",
        fontWeight: "bold",
      },
      {
        id: "text-sub",
        type: "text",
        role: "body",
        value: "Magic Move & Architecture Diagrams in the Browser",
        x: 150,
        y: 285,
        w: 700,
        h: 40,
        fontSize: "20px",
        color: "#a1a1aa",
      },
    ],
    inspector: {
      label: "Text Element",
      props: [
        { name: "Font", value: "Inter" },
        { name: "Size", value: "54px" },
        { name: "Color", value: "#ffffff" },
        { name: "Opacity", value: "100%" },
      ],
    },
  },
  {
    id: "slide-2",
    title: "Architecture",
    subtitle: "Service Blueprint",
    background: "#09090b",
    elements: [
      {
        id: "section-boundary",
        type: "section",
        label: "AWS VPC Subnet",
        x: 260,
        y: 70,
        w: 420,
        h: 280,
      },
      {
        id: "source-node",
        type: "shape",
        shape: "circle",
        label: "Client App",
        x: 100,
        y: 220,
        w: 90,
        h: 90,
        color: "#3b82f6",
      },
      {
        id: "db-node",
        type: "shape",
        shape: "database",
        label: "Main DB",
        x: 740,
        y: 220,
        w: 90,
        h: 90,
        color: "#3b82f6",
      },
      {
        id: "server-node",
        type: "aws-icon",
        label: "EC2 Server",
        x: 320,
        y: 120,
        w: 90,
        h: 90,
        iconPath:
          "icons/aws/Architecture-Service-Icons_01302026/Arch_Compute/32/Arch_Amazon-EC2_32.svg",
      },
      {
        id: "lambda-node",
        type: "aws-icon",
        label: "Lambda Fn",
        x: 530,
        y: 120,
        w: 90,
        h: 90,
        iconPath:
          "icons/aws/Architecture-Service-Icons_01302026/Arch_Compute/32/Arch_AWS-Lambda_32.svg",
      },
      {
        id: "conn-client-server",
        type: "line",
        from: "source-node",
        to: "server-node",
        label: "request",
        lineType: "elbow",
        style: "dashed",
        startConnection: { handleId: "right" },
        endConnection: { handleId: "left" },
      },
      {
        id: "conn-server-lambda",
        type: "line",
        from: "server-node",
        to: "lambda-node",
        label: "invoke",
        lineType: "straight",
        style: "solid",
        startConnection: { handleId: "right" },
        endConnection: { handleId: "left" },
      },
      {
        id: "conn-lambda-db",
        type: "line",
        from: "lambda-node",
        to: "db-node",
        label: "write",
        lineType: "elbow",
        style: "dashed",
        startConnection: { handleId: "right" },
        endConnection: { handleId: "left" },
      },
      {
        id: "conn-client-db",
        type: "line",
        from: "source-node",
        to: "db-node",
        label: "sync",
        lineType: "elbow",
        style: "solid",
        startConnection: { handleId: "bottom" },
        endConnection: { handleId: "bottom" },
      },
    ],
    inspector: {
      label: "Shape · Circle",
      props: [
        { name: "Fill", value: "Transparent" },
        { name: "Stroke", value: "#3b82f6" },
        { name: "Width", value: "90px" },
        { name: "Height", value: "90px" },
      ],
    },
  },
  {
    id: "slide-3",
    title: "Scaled System",
    subtitle: "Scalable Architecture",
    background: "#09090b",
    elements: [
      {
        id: "section-boundary",
        type: "section",
        label: "AWS VPC Core Network",
        x: 240,
        y: 80,
        w: 700,
        h: 420,
      },
      {
        id: "source-node",
        type: "shape",
        shape: "circle",
        label: "Client App",
        x: 100,
        y: 220,
        w: 90,
        h: 90,
        color: "#3b82f6",
      },
      {
        id: "server-node",
        type: "shape",
        shape: "server",
        label: "App Server",
        x: 300,
        y: 220,
        w: 90,
        h: 90,
        color: "#3b82f6",
      },
      {
        id: "db-node",
        type: "shape",
        shape: "database",
        label: "Local Cache",
        x: 520,
        y: 345,
        w: 90,
        h: 90,
        color: "#3b82f6",
      },
      {
        id: "lambda-node",
        type: "aws-icon",
        label: "Lambda Fn",
        x: 520,
        y: 120,
        w: 90,
        h: 90,
        iconPath:
          "icons/aws/Architecture-Service-Icons_01302026/Arch_Compute/32/Arch_AWS-Lambda_32.svg",
      },
      {
        id: "rds-node",
        type: "aws-icon",
        label: "AWS RDS",
        x: 740,
        y: 345,
        w: 90,
        h: 90,
        iconPath:
          "icons/aws/Architecture-Service-Icons_01302026/Arch_Databases/32/Arch_Amazon-RDS_32.svg",
      },
      {
        id: "s3-node",
        type: "aws-icon",
        label: "S3 Store",
        x: 820,
        y: 230,
        w: 90,
        h: 90,
        iconPath:
          "icons/aws/Architecture-Service-Icons_01302026/Arch_Storage/32/Arch_Amazon-Simple-Storage-Service_32.svg",
      },
      {
        id: "conn-client-server",
        type: "line",
        from: "source-node",
        to: "server-node",
        label: "traffic-in",
        lineType: "elbow",
        style: "dashed",
        startConnection: { handleId: "right" },
        endConnection: { handleId: "left" },
      },
      {
        id: "conn-server-lambda",
        type: "line",
        from: "server-node",
        to: "lambda-node",
        label: "invoke",
        lineType: "elbow",
        style: "solid",
        startConnection: { handleId: "top" },
        endConnection: { handleId: "left" },
      },
      {
        id: "conn-server-db",
        type: "line",
        from: "server-node",
        to: "db-node",
        label: "read",
        lineType: "elbow",
        style: "solid",
        startConnection: { handleId: "bottom" },
        endConnection: { handleId: "left" },
      },
      {
        id: "conn-client-db",
        type: "line",
        from: "source-node",
        to: "db-node",
        label: "sync",
        lineType: "elbow",
        style: "solid",
        startConnection: { handleId: "bottom" },
        endConnection: { handleId: "bottom" },
      },
      {
        id: "conn-lambda-rds",
        type: "line",
        from: "lambda-node",
        to: "rds-node",
        label: "write",
        lineType: "elbow",
        style: "solid",
        startConnection: { handleId: "right" },
        endConnection: { handleId: "left" },
      },
      {
        id: "conn-rds-s3",
        type: "line",
        from: "rds-node",
        to: "s3-node",
        label: "backup",
        lineType: "elbow",
        style: "dashed",
        startConnection: { handleId: "top" },
        endConnection: { handleId: "bottom" },
      },
    ],
    inspector: {
      label: "Connector · Elbow",
      props: [
        { name: "Style", value: "Dashed" },
        { name: "Stroke", value: "#ffffff / 80%" },
        { name: "Width", value: "1.5px" },
        { name: "Arrow", value: "End → " },
      ],
    },
  },
  {
    id: "slide-4",
    title: "Code Diffs",
    subtitle: "Code-Aware Transitions",
    background: "#09090b",
    elements: [
      {
        id: "code-block",
        type: "code",
        lines: CODE_SLIDE_4,
        x: 220,
        y: 130,
        w: 560,
        h: 300,
      },
    ],
    inspector: {
      label: "Code Block",
      props: [
        { name: "Language", value: "TypeScript" },
        { name: "Theme", value: "One Dark Pro" },
        { name: "Lines", value: "4" },
        { name: "Diff Mode", value: "Syntax tokens" },
      ],
    },
  },
  {
    id: "slide-5",
    title: "Line Morphing",
    subtitle: "Dynamic Line Morphing",
    background: "#09090b",
    elements: [
      {
        id: "code-block",
        type: "code",
        lines: CODE_SLIDE_5,
        x: 220,
        y: 130,
        w: 560,
        h: 300,
      },
    ],
    inspector: {
      label: "Code Block",
      props: [
        { name: "Language", value: "TypeScript" },
        { name: "Theme", value: "One Dark Pro" },
        { name: "Lines", value: "6 (+2 added)" },
        { name: "Diff Mode", value: "Syntax tokens" },
      ],
    },
  },
];

// ─── Connection point helper ──────────────────────────────────────────────────
function getConnectionPoint(
  node: any,
  handleId: "left" | "right" | "top" | "bottom",
) {
  if (handleId === "left") return { x: node.x, y: node.y + node.h / 2 };
  if (handleId === "right")
    return { x: node.x + node.w, y: node.y + node.h / 2 };
  if (handleId === "top") return { x: node.x + node.w / 2, y: node.y };
  if (handleId === "bottom")
    return { x: node.x + node.w / 2, y: node.y + node.h };
  return { x: node.x + node.w / 2, y: node.y + node.h / 2 };
}

// ─── Scrollytelling beats (mapped 1:1 to MOCK_SLIDES) ───────────────────────
const SHOWCASE_BEATS = [
  {
    id: "slide-1",
    number: "01",
    kicker: "Typography",
    title: "Text Animation",
    description:
      "Masked headlines and kinetic title choreography built natively on the slide stage.",
  },
  {
    id: "slide-2",
    number: "02",
    kicker: "Diagrams",
    title: "Architecture Diagrams",
    description:
      "VPC boundaries, cloud service icons, and port-snapped elbow connectors that route and draw themselves.",
  },
  {
    id: "slide-3",
    number: "03",
    kicker: "Spatial Continuity",
    title: "Magic Move",
    description:
      "Shared elements glide, resize, and re-route seamlessly as your system scales to production.",
  },
  {
    id: "slide-4",
    number: "04",
    kicker: "Developer Native",
    title: "Code Animation",
    description:
      "Syntax-highlighted code blocks live directly on the canvas—never static screenshots.",
  },
  {
    id: "slide-5",
    number: "05",
    kicker: "LCS Morphing",
    title: "Token-Level Diffs",
    description:
      "Unchanged lines glide smoothly into position while newly added code cascades in.",
  },
] as const;

interface ShowcaseBeatItemProps {
  beat: (typeof SHOWCASE_BEATS)[number];
  index: number;
  isActive: boolean;
  reducedMotion: boolean;
  onActivate: (index: number) => void;
  onSelect: (index: number) => void;
}

function ShowcaseBeatItem({
  beat,
  index,
  isActive,
  reducedMotion,
  onActivate,
  onSelect,
}: ShowcaseBeatItemProps) {
  const ref = useRef<HTMLButtonElement>(null);
  const inView = useInView(ref, { margin: "-42% 0px -42% 0px" });

  useEffect(() => {
    if (inView) onActivate(index);
  }, [inView, index, onActivate]);

  const handleClick = () => {
    onSelect(index);
    ref.current?.scrollIntoView({
      behavior: reducedMotion ? "auto" : "smooth",
      block: "center",
    });
  };

  return (
    <motion.button
      ref={ref}
      type="button"
      onClick={handleClick}
      aria-current={isActive ? "step" : undefined}
      animate={{
        opacity: isActive ? 1 : 0.24,
        x: reducedMotion ? 0 : isActive ? 0 : -4,
      }}
      transition={{ duration: reducedMotion ? 0.01 : 0.35, ease: EASE_OUT }}
      className="relative min-h-[46vh] flex flex-col justify-center text-left w-full border-none bg-transparent cursor-pointer p-0 pl-[20px] py-[24px] group focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-blue-400/60 rounded-[8px]"
    >
      <span
        aria-hidden="true"
        className={`absolute left-0 top-[26%] bottom-[26%] w-[2px] rounded-full transition-colors duration-300 ${isActive ? "bg-blue-400" : "bg-white/[0.08] group-hover:bg-white/[0.2]"
          }`}
      />
      <span
        className={`font-mono text-[11px] uppercase tracking-[0.12em] mb-[10px] transition-colors duration-300 ${isActive ? "text-blue-400" : "text-zinc-500"
          }`}
      >
        {beat.number} · {beat.kicker}
      </span>
      <span className="text-[clamp(24px,2.4vw,30px)] font-semibold tracking-[-0.025em] leading-[1.15] text-white mb-[10px]">
        {beat.title}
      </span>
      <span className="text-[14px] leading-[1.6] text-zinc-400 max-w-[340px]">
        {beat.description}
      </span>
    </motion.button>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
export function LandingShowcase() {
  const shouldReduceMotion = Boolean(useReducedMotion());
  const isLargeDesktop = useIsLargeDesktop();
  const isSplitScroll = isLargeDesktop && !shouldReduceMotion;

  const [slideIndex, setSlideIndex] = useState(0);
  const [userPlayingOverride, setUserPlayingOverride] = useState<boolean | null>(null);
  const [scale, setScale] = useState(1);
  const touchStartXRef = useRef<number | null>(null);

  const isPlaying = isSplitScroll ? false : (userPlayingOverride ?? !shouldReduceMotion);
  const containerRef = useRef<HTMLDivElement>(null);

  // Responsive scale calculation
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const resize = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w > 0 && h > 0) {
        setScale(Math.min(w / BASE_WIDTH, h / BASE_HEIGHT));
      }
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [isSplitScroll]);

  // Autoplay (non-split mode only)
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startAutoplay = () => {
    if (intervalRef.current) clearInterval(intervalRef.current);
    intervalRef.current = setInterval(() => {
      setSlideIndex((prev) => (prev + 1) % MOCK_SLIDES.length);
    }, 4500);
  };

  useLayoutEffect(() => {
    if (!isPlaying) {
      if (intervalRef.current) clearInterval(intervalRef.current);
      return;
    }
    startAutoplay();
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [isPlaying]);

  const handleSlideClick = (i: number) => {
    setSlideIndex(i);
    if (isPlaying) startAutoplay();
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const startX = touchStartXRef.current;
    touchStartXRef.current = null;
    if (startX === null) return;
    const endX = e.changedTouches[0]?.clientX;
    if (endX === undefined) return;
    const deltaX = endX - startX;
    if (Math.abs(deltaX) < 40) return;
    const next =
      deltaX < 0
        ? (slideIndex + 1) % MOCK_SLIDES.length
        : (slideIndex - 1 + MOCK_SLIDES.length) % MOCK_SLIDES.length;
    handleSlideClick(next);
  };

  const activeSlide = MOCK_SLIDES[slideIndex];
  const activeBeat = SHOWCASE_BEATS[slideIndex];
  const nodeTransition = shouldReduceMotion ? { duration: 0.01 } : MAGIC_SPRING;

  const canvasCard = (
    <div className="w-full rounded-[16px] overflow-hidden border border-white/[0.08] bg-[#0B0B0E] shadow-[0_32px_100px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.06)] select-none">
      {/* Minimal top chrome */}
      <div className="h-[42px] flex items-center justify-between gap-[8px] sm:gap-[12px] px-[10px] sm:px-[14px] border-b border-white/[0.06] bg-[#0C0C0F]">
        <div className="flex items-center gap-[8px] min-w-0">
          <span className="text-[11px] text-zinc-300 font-medium truncate">
            video-pipeline-rfc
          </span>
          <div className="hidden sm:inline-flex items-center gap-[4px] bg-white/[0.04] border border-white/[0.08] rounded-[6px] px-[6px] py-[2px] shrink-0">
            <GitBranch size={9} className="text-zinc-400" />
            <span className="text-[10px] font-mono text-zinc-400">main</span>
          </div>
        </div>

        <AnimatePresence mode="wait">
          <motion.span
            key={activeBeat.id}
            initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 5 }}
            animate={{ opacity: 1, y: 0 }}
            exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -5 }}
            transition={{ duration: shouldReduceMotion ? 0.01 : 0.22, ease: EASE_OUT }}
            className="font-mono text-[10px] text-zinc-400 truncate min-w-0 text-right"
          >
            <span className="text-blue-400">{activeBeat.number}</span> · {activeBeat.title}
          </motion.span>
        </AnimatePresence>
      </div>

      {/* Wide 16:9 Canvas Stage */}
      <div
        onTouchStart={!isSplitScroll ? handleTouchStart : undefined}
        onTouchEnd={!isSplitScroll ? handleTouchEnd : undefined}
        className="aspect-[16/9] w-full relative overflow-hidden bg-[#070708] touch-pan-y"
      >
        {/* Subtle dot-grid */}
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{
            backgroundImage:
              "radial-gradient(circle, rgba(255,255,255,0.045) 1px, transparent 1px)",
            backgroundSize: "28px 28px",
          }}
        />

        {/* Zoom badge */}
        <div className="hidden sm:flex absolute top-3 right-3 z-20 items-center gap-1 bg-black/60 backdrop-blur-sm border border-zinc-800 rounded-md px-2 py-1">
          <ZoomIn size={9} className="text-zinc-600" />
          <span className="text-[9px] text-zinc-500 font-mono tabular-nums">
            {Math.round(scale * 100)}%
          </span>
        </div>

        {/* Scaled stage */}
        <div ref={containerRef} className="w-full h-full relative">
          <div
            style={{
              width: BASE_WIDTH,
              height: BASE_HEIGHT,
              position: "absolute",
              left: "50%",
              top: "50%",
              transform: `translate(-50%, -50%) scale(${scale})`,
              transformOrigin: "center center",
            }}
          >
            <div className="absolute inset-0 w-full h-full">
              {/* Sections */}
              <AnimatePresence mode="sync" initial={false}>
                {activeSlide.elements
                  .filter((el) => el.type === "section")
                  .map((sec: any) => (
                    <motion.div
                      key={sec.id}
                      layoutId={`demo-${sec.id}`}
                      className="absolute border border-dashed border-white/10 rounded-2xl flex flex-col justify-start p-3"
                      style={{
                        left: sec.x,
                        top: sec.y,
                        width: sec.w,
                        height: sec.h,
                        background: "rgba(255,255,255,0.02)",
                        zIndex: 1,
                      }}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={nodeTransition}
                    >
                      <div className="inline-flex self-start text-[9px] font-black uppercase tracking-wider bg-[#101012] border border-white/10 rounded px-1.5 py-0.5 text-white/50">
                        {sec.label}
                      </div>
                    </motion.div>
                  ))}
              </AnimatePresence>

              {/* Connectors */}
              <AnimatePresence mode="sync" initial={false}>
                {activeSlide.elements
                  .filter((el) => el.type === "line")
                  .map((line: any, lineIdx: number) => {
                    const fromEl = activeSlide.elements.find(
                      (e) => e.id === line.from,
                    ) as any;
                    const toEl = activeSlide.elements.find(
                      (e) => e.id === line.to,
                    ) as any;
                    if (!fromEl || !toEl) return null;
                    const p1 = line.startConnection?.handleId
                      ? getConnectionPoint(fromEl, line.startConnection.handleId)
                      : { x: fromEl.x + fromEl.w / 2, y: fromEl.y + fromEl.h / 2 };
                    const p2 = line.endConnection?.handleId
                      ? getConnectionPoint(toEl, line.endConnection.handleId)
                      : { x: toEl.x + toEl.w / 2, y: toEl.y + toEl.h / 2 };

                    let pathD = "";
                    let labelX = (p1.x + p2.x) / 2;
                    let labelY = (p1.y + p2.y) / 2;

                    if (line.lineType === "straight") {
                      pathD = `M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} L ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
                    } else if (line.lineType === "curved") {
                      try {
                        const arrow = getArrow(p1.x, p1.y, p2.x, p2.y, {
                          bow: 0.2,
                          stretch: 0.5,
                          padStart: 0,
                          padEnd: 0,
                          straights: false,
                        });
                        const [sx, sy, cx, cy, ex, ey] = arrow;
                        pathD = `M ${sx} ${sy} Q ${cx} ${cy} ${ex} ${ey}`;
                      } catch {
                        pathD = `M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} L ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
                      }
                    } else {
                      const points = buildElbowPoints(p1.x, p1.y, p2.x, p2.y, {
                        startConnection: line.startConnection,
                        endConnection: line.endConnection,
                      } as any);
                      pathD = buildRoundedPath(points, 16);
                      const mid = getPathMidpoint(points);
                      labelX = mid.x;
                      labelY = mid.y;
                    }

                    const strokeColor = "rgba(255,255,255,0.8)";
                    return (
                      <motion.svg
                        key={line.id}
                        className="absolute inset-0 w-full h-full pointer-events-none z-0"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.45 }}
                      >
                        <defs>
                          <marker
                            id={`arrow-${line.id}`}
                            markerWidth="12"
                            markerHeight="12"
                            refX="10"
                            refY="6"
                            orient="auto"
                            markerUnits="userSpaceOnUse"
                          >
                            <path d="M0,0 L0,12 L12,6 z" fill={strokeColor} />
                          </marker>
                        </defs>
                        <motion.path
                          d={pathD}
                          fill="none"
                          stroke={strokeColor}
                          strokeWidth={1.5}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeDasharray={line.style === "dashed" ? "8 5" : undefined}
                          markerEnd={`url(#arrow-${line.id})`}
                          initial={
                            shouldReduceMotion
                              ? { pathLength: 1, opacity: 0.6, d: pathD }
                              : { pathLength: 0, opacity: 0, d: pathD }
                          }
                          animate={{ pathLength: 1, opacity: 0.6, d: pathD }}
                          exit={{ opacity: 0 }}
                          transition={
                            shouldReduceMotion
                              ? { duration: 0.01 }
                              : {
                                duration: 0.55,
                                delay: lineIdx * 0.06,
                                ease: EASE_OUT,
                              }
                          }
                        />
                        <foreignObject
                          x={labelX - 35}
                          y={labelY - 10}
                          width="70"
                          height="20"
                        >
                          <motion.div
                            initial={
                              shouldReduceMotion
                                ? { opacity: 1 }
                                : { opacity: 0, scale: 0.94 }
                            }
                            animate={{ opacity: 1, scale: 1 }}
                            transition={{
                              duration: shouldReduceMotion ? 0.01 : 0.24,
                              delay: shouldReduceMotion ? 0 : lineIdx * 0.06 + 0.16,
                              ease: EASE_OUT,
                            }}
                            className="text-[8px] font-black uppercase text-center text-white/50 bg-[#0c0c0e] border border-white/10 px-1 py-0.5 rounded"
                          >
                            {line.label}
                          </motion.div>
                        </foreignObject>
                      </motion.svg>
                    );
                  })}
              </AnimatePresence>

              {/* Nodes / Text / Code */}
              <AnimatePresence mode="sync" initial={false}>
                {activeSlide.elements
                  .filter((el) => el.type !== "line" && el.type !== "section")
                  .map((el: any) => (
                    <motion.div
                      key={el.id}
                      layoutId={`demo-${el.id}`}
                      className="absolute flex flex-col items-center justify-center"
                      style={{
                        left: el.x,
                        top: el.y,
                        width: el.w,
                        height: el.h,
                        zIndex: 10,
                      }}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={nodeTransition}
                    >
                      {el.type === "shape" && (
                        <div className="w-full h-full flex flex-col items-center justify-center">
                          <div className="w-full h-full flex-1">
                            {el.shape === "circle" && <CircleShape color={el.color} />}
                            {el.shape === "server" && <ServerShape color={el.color} />}
                            {el.shape === "database" && <DatabaseShape color={el.color} />}
                          </div>
                          {el.label && (
                            <span className="text-[13px] font-bold tracking-tight text-white/90 mt-2 block whitespace-nowrap">
                              {el.label}
                            </span>
                          )}
                        </div>
                      )}
                      {el.type === "aws-icon" && (
                        <div className="w-full h-full flex flex-col items-center justify-center">
                          <div className="w-full h-full flex-1">
                            <AwsIconShape iconPath={el.iconPath} />
                          </div>
                          {el.label && (
                            <span className="text-[13px] font-bold tracking-tight text-white/90 mt-2 block whitespace-nowrap">
                              {el.label}
                            </span>
                          )}
                        </div>
                      )}
                      {el.type === "text" && (
                        <div className="w-full text-center">
                          <span
                            style={{
                              fontSize: el.fontSize,
                              fontFamily: "Inter, sans-serif",
                              fontWeight: el.role === "title" ? 600 : (el.fontWeight || "normal"),
                              letterSpacing: el.role === "title" ? "-0.03em" : undefined,
                            }}
                            className="text-white leading-snug block"
                          >
                            {el.value}
                          </span>
                        </div>
                      )}
                      {el.type === "code" && (
                        <div className="w-full h-full bg-[#0a0a0c] border border-zinc-800/80 rounded-2xl p-5 font-mono text-[13px] text-zinc-300 overflow-hidden shadow-2xl flex flex-col">
                          <div className="flex items-center gap-1.5 pb-2.5 mb-3 border-b border-zinc-800/40 opacity-60">
                            <div className="w-2.5 h-2.5 rounded-full bg-red-500/80" />
                            <div className="w-2.5 h-2.5 rounded-full bg-yellow-500/80" />
                            <div className="w-2.5 h-2.5 rounded-full bg-green-500/80" />
                            <span className="text-[9px] uppercase tracking-wider pl-2 text-zinc-400 font-bold">
                              typescript
                            </span>
                          </div>
                          <div className="relative flex-1 text-left">
                            <AnimatePresence mode="popLayout" initial={false}>
                              {el.lines.map((line: any, idx: number) => (
                                <motion.div
                                  key={line.key}
                                  layoutId={`line-${line.key}`}
                                  className="flex items-center font-mono leading-relaxed"
                                  transition={nodeTransition}
                                >
                                  <span className="text-zinc-700 w-4 text-right pr-2 text-[9px] font-mono select-none">
                                    {idx + 1}
                                  </span>
                                  <span
                                    className={
                                      line.type === "comment"
                                        ? "text-zinc-500 italic"
                                        : line.type === "keyword"
                                          ? "text-blue-400 font-semibold"
                                          : line.type === "variable"
                                            ? "text-purple-400"
                                            : "text-zinc-200"
                                    }
                                    style={{
                                      fontFamily: "ui-monospace, monospace",
                                    }}
                                  >
                                    {line.text}
                                  </span>
                                </motion.div>
                              ))}
                            </AnimatePresence>
                          </div>
                        </div>
                      )}
                    </motion.div>
                  ))}
              </AnimatePresence>
            </div>
          </div>
        </div>
      </div>

      {/* Minimal footer bar */}
      <div className="h-[34px] flex items-center justify-between px-[14px] border-t border-white/[0.06] bg-[#09090C]">
        <span className="text-[10px] text-zinc-500 font-mono truncate">
          Slide {slideIndex + 1} / {MOCK_SLIDES.length} · {activeBeat.title}
        </span>
        <div className="flex items-center gap-[6px] shrink-0">
          {MOCK_SLIDES.map((s, i) => (
            <button
              key={s.id}
              type="button"
              aria-label={`Go to slide ${i + 1}`}
              onClick={() => handleSlideClick(i)}
              className={`rounded-full transition-[width,background-color] duration-200 border-none cursor-pointer p-0 ${i === slideIndex
                ? "w-[18px] h-[5px] bg-blue-400"
                : "w-[5px] h-[5px] bg-zinc-700 hover:bg-zinc-500"
                }`}
            />
          ))}
        </div>
      </div>
    </div>
  );

  return (
    <div className="w-full max-w-[1200px] mx-auto">
      {isSplitScroll ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-[32px] lg:gap-[44px] items-start">
          {/* Left scrolling narrative column */}
          <div className="lg:col-span-4 lg:pt-[8vh] lg:pb-[16vh]">
            {SHOWCASE_BEATS.map((beat, i) => (
              <ShowcaseBeatItem
                key={beat.id}
                beat={beat}
                index={i}
                isActive={slideIndex === i}
                reducedMotion={shouldReduceMotion}
                onActivate={setSlideIndex}
                onSelect={setSlideIndex}
              />
            ))}
          </div>

          {/* Right sticky pinned canvas */}
          <div className="lg:col-span-8 lg:sticky lg:top-[84px]">
            {canvasCard}
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-[14px] sm:gap-[16px]">
          {/* Active beat callout above canvas */}
          <div className="px-[4px] min-h-[112px] sm:min-h-[88px]">
            <AnimatePresence mode="wait">
              <motion.div
                key={activeBeat.id}
                initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
                transition={{ duration: shouldReduceMotion ? 0.01 : 0.24, ease: EASE_OUT }}
              >
                <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-blue-400 mb-[6px]">
                  {activeBeat.number} · {activeBeat.kicker}
                </p>
                <h2 className="text-[20px] sm:text-[24px] font-semibold tracking-[-0.025em] text-white mb-[4px] leading-[1.15]">
                  {activeBeat.title}
                </h2>
                <p className="text-[13px] leading-[1.55] text-zinc-400 m-0">
                  {activeBeat.description}
                </p>
              </motion.div>
            </AnimatePresence>
          </div>

          {canvasCard}

          {/* Clean mobile / reduced-motion control strip with live autoplay progress bar */}
          <div className="relative overflow-hidden rounded-[12px] border border-white/[0.08] bg-[#0C0C0F]">
            {isPlaying && !shouldReduceMotion && (
              <motion.div
                key={`progress-${slideIndex}`}
                aria-hidden="true"
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 4.5, ease: "linear" }}
                style={{ transformOrigin: "left" }}
                className="h-[2px] w-full bg-gradient-to-r from-blue-500/80 via-blue-400 to-cyan-300"
              />
            )}
            <div className="flex items-center justify-between gap-[8px] sm:gap-[10px] px-[8px] sm:px-[10px] py-[8px]">
              <div className="flex items-center gap-[6px] overflow-x-auto min-w-0">
                {SHOWCASE_BEATS.map((beat, i) => {
                  const isActive = i === slideIndex;
                  return (
                    <button
                      key={beat.id}
                      type="button"
                      aria-label={`${beat.number} ${beat.title}`}
                      aria-pressed={isActive}
                      onClick={() => handleSlideClick(i)}
                      className={`min-h-[32px] px-[10px] py-[5px] rounded-[7px] font-mono text-[11px] font-medium cursor-pointer border transition-[transform,background-color,border-color,color] duration-150 shrink-0 active:scale-[0.97] ${
                        isActive
                          ? "bg-blue-500/15 text-blue-300 border-blue-500/40"
                          : "bg-transparent text-zinc-400 border-white/[0.08] hover:text-white"
                      }`}
                    >
                      {beat.number}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setUserPlayingOverride(!isPlaying)}
                className="min-h-[32px] inline-flex items-center gap-[6px] px-[10px] py-[5px] rounded-[7px] text-[11px] font-medium cursor-pointer border border-white/[0.08] bg-white/[0.04] hover:bg-white/[0.08] text-zinc-200 transition-[transform,background-color] duration-150 shrink-0 active:scale-[0.97]"
              >
                {isPlaying ? <Pause size={10} /> : <Play size={10} />}
                {isPlaying ? "Pause" : "Play"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
