import type { JSX } from 'preact';

interface IconProps {
  size?: number;
  className?: string;
}

const baseProps = (size: number, className?: string): JSX.IntrinsicElements['svg'] => ({
  width: size,
  height: size,
  viewBox: '0 0 16 16',
  fill: 'none',
  stroke: 'currentColor',
  'stroke-width': '1.55',
  'stroke-linecap': 'round',
  'stroke-linejoin': 'round',
  className,
  'aria-hidden': true,
});

export function IconLogo({ size = 24, className }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 256 256"
      fill="none"
      shape-rendering="geometricPrecision"
      className={className}
      aria-hidden={true}
    >
      <defs>
        <linearGradient id="rtHdrLogoBg" x1="20" y1="16" x2="236" y2="240" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#1B2740" />
          <stop offset="52%" stop-color="#0E1627" />
          <stop offset="100%" stop-color="#070B13" />
        </linearGradient>
        <radialGradient
          id="rtHdrGlowTL"
          cx="0"
          cy="0"
          r="1"
          gradientUnits="userSpaceOnUse"
          gradientTransform="translate(70 184) rotate(-38) scale(160 120)"
        >
          <stop offset="0%" stop-color="#34D399" stop-opacity="0.22" />
          <stop offset="100%" stop-color="#34D399" stop-opacity="0" />
        </radialGradient>
        <radialGradient
          id="rtHdrGlowTR"
          cx="0"
          cy="0"
          r="1"
          gradientUnits="userSpaceOnUse"
          gradientTransform="translate(194 78) rotate(135) scale(130)"
        >
          <stop offset="0%" stop-color="#38BDF8" stop-opacity="0.26" />
          <stop offset="100%" stop-color="#38BDF8" stop-opacity="0" />
        </radialGradient>
        <linearGradient id="rtHdrLogoRim" x1="24" y1="20" x2="232" y2="236" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#F8FAFC" stop-opacity="0.58" />
          <stop offset="48%" stop-color="#94A3B8" stop-opacity="0.18" />
          <stop offset="100%" stop-color="#38BDF8" stop-opacity="0.62" />
        </linearGradient>
        <linearGradient id="rtHdrLogoSheen" x1="128" y1="16" x2="128" y2="112" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.16" />
          <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0" />
        </linearGradient>
        <linearGradient id="rtHdrCurveGrad" x1="56" y1="184" x2="196" y2="78" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#34D399" />
          <stop offset="52%" stop-color="#22D3EE" />
          <stop offset="100%" stop-color="#60A5FA" />
        </linearGradient>
        <linearGradient id="rtHdrAreaGrad" x1="126" y1="82" x2="126" y2="192" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#22D3EE" stop-opacity="0.24" />
          <stop offset="100%" stop-color="#34D399" stop-opacity="0.02" />
        </linearGradient>
      </defs>

      <rect x="14" y="14" width="228" height="228" rx="58" fill="url(#rtHdrLogoBg)" />
      <rect x="14" y="14" width="228" height="228" rx="58" fill="url(#rtHdrGlowTL)" />
      <rect x="14" y="14" width="228" height="228" rx="58" fill="url(#rtHdrGlowTR)" />
      <path d="M18 72 C18 40, 40 18, 72 18 H184 C216 18, 238 40, 238 72 V102 C182 88, 74 88, 18 102 Z" fill="url(#rtHdrLogoSheen)" />
      <rect x="15.75" y="15.75" width="224.5" height="224.5" rx="56.25" stroke="url(#rtHdrLogoRim)" stroke-width="3.5" />

      <g fill="#E2E8F0" fill-opacity="0.32">
        <circle cx="58" cy="56" r="4.5" />
        <circle cx="76" cy="56" r="4.5" />
        <circle cx="94" cy="56" r="4.5" />
      </g>
      <rect x="114" y="52.5" width="84" height="7" rx="3.5" fill="#94A3B8" fill-opacity="0.18" />

      <g stroke="#94A3B8" stroke-opacity="0.22" stroke-width="5.5" stroke-linecap="round">
        <line x1="56" y1="96" x2="200" y2="96" />
        <line x1="56" y1="138" x2="200" y2="138" />
        <line x1="56" y1="180" x2="200" y2="180" />
      </g>

      <path
        d="M60 184 C106 178, 138 148, 194 128"
        stroke="#94A3B8"
        stroke-opacity="0.42"
        stroke-width="7.5"
        stroke-linecap="round"
        stroke-dasharray="10 12"
      />

      <path
        d="M60 176 C108 168, 134 108, 192 82 L192 184 L60 184 Z"
        fill="url(#rtHdrAreaGrad)"
        fill-opacity="0.85"
      />

      <path
        d="M60 176 C108 168, 134 108, 192 82"
        stroke="url(#rtHdrCurveGrad)"
        stroke-width="15.5"
        stroke-linecap="round"
        stroke-linejoin="round"
      />

      <circle cx="192" cy="82" r="24" fill="#38BDF8" fill-opacity="0.24" />
      <circle cx="192" cy="82" r="15" fill="#22D3EE" fill-opacity="0.42" />
      <circle cx="192" cy="82" r="9.5" fill="#FFFFFF" />
    </svg>
  );
}

export function IconTable({ size = 14, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <rect x="2" y="2.5" width="12" height="11" rx="2" />
      <line x1="2" y1="6.5" x2="14" y2="6.5" />
      <line x1="6.5" y1="6.5" x2="6.5" y2="13.5" />
    </svg>
  );
}

export function IconChart({ size = 14, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <path d="M2.5 2.5v11h11" />
      <path d="M4.5 10.5l3-3.2 2.3 1.8 3.7-4.4" />
    </svg>
  );
}

export function IconImages({ size = 14, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <rect x="2.2" y="3" width="11.6" height="10" rx="2" />
      <circle cx="5.8" cy="6.4" r="1" />
      <path d="M3 11.5l3.2-3 2.3 2 2.2-2.2 2.6 3.2" />
    </svg>
  );
}

export function IconFolder({ size = 14, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <path d="M2 4.5a1.5 1.5 0 011.5-1.5h2.7l1.3 1.5h5a1.5 1.5 0 011.5 1.5v5.5a1.5 1.5 0 01-1.5 1.5h-9A1.5 1.5 0 012 11.5v-7z" />
    </svg>
  );
}

export function IconChevronDown({ size = 13, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <path d="M4.2 6.2L8 9.8l3.8-3.6" />
    </svg>
  );
}

export function IconChevronLeft({ size = 13, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <path d="M9.8 4.2L6.2 8l3.6 3.8" />
    </svg>
  );
}

export function IconChevronRight({ size = 13, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <path d="M6.2 4.2L9.8 8l-3.6 3.8" />
    </svg>
  );
}

export function IconRefresh({ size = 14, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <path d="M13.2 7.2A5.3 5.3 0 003.8 4.8L2.5 6.1" />
      <path d="M2.5 3.3v2.8h2.8" />
      <path d="M2.8 8.8a5.3 5.3 0 009.4 2.4l1.3-1.3" />
      <path d="M13.5 12.7V9.9h-2.8" />
    </svg>
  );
}

export function IconSparkles({ size = 14, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <path d="M8 2.2l1.2 3.3L12.5 6.7 9.2 7.9 8 11.2 6.8 7.9 3.5 6.7l3.3-1.2L8 2.2z" />
      <path d="M12.5 10.8l.5 1.3 1.3.5-1.3.5-.5 1.3-.5-1.3-1.3-.5 1.3-.5.5-1.3z" />
    </svg>
  );
}

export function IconPaperclip({ size = 14, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <path d="M12.3 7.2l-5 5a3 3 0 01-4.2-4.2l5.4-5.4a2 2 0 012.8 2.8L6 10.7a1 1 0 01-1.4-1.4l4.8-4.8" />
    </svg>
  );
}

export function IconCopy({ size = 14, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
      <path d="M10.5 5.5V4a1.5 1.5 0 00-1.5-1.5H4A1.5 1.5 0 002.5 4v5A1.5 1.5 0 004 10.5h1.5" />
    </svg>
  );
}

export function IconCheck({ size = 11, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)} stroke-width="2.1">
      <path d="M3.2 8.4l3 3.1 6.6-6.8" />
    </svg>
  );
}

export function IconMinus({ size = 11, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)} stroke-width="2.1">
      <line x1="3.5" y1="8" x2="12.5" y2="8" />
    </svg>
  );
}

export function IconAlert({ size = 13, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <path d="M8 2.5L14 13H2L8 2.5z" />
      <line x1="8" y1="6.4" x2="8" y2="9.3" />
      <circle cx="8" cy="11.3" r="0.5" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IconCrown({ size = 12, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <path d="M2.5 12h11l.7-6.2-3.3 2.5L8 3.6 5.1 8.3 1.8 5.8 2.5 12z" fill="rgba(251, 191, 36, 0.2)" />
    </svg>
  );
}

export function IconFile({ size = 13, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <path d="M4 2.2h5.2L12.5 5.5v8.3a1 1 0 01-1 1H4a1 1 0 01-1-1V3.2a1 1 0 011-1z" />
      <path d="M9 2.2v3.5h3.5" />
    </svg>
  );
}

export function IconTerminal({ size = 13, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <rect x="2" y="3" width="12" height="10" rx="1.8" />
      <path d="M4.5 6.2l2.3 2-2.3 2" />
      <line x1="8.2" y1="10.2" x2="11.3" y2="10.2" />
    </svg>
  );
}

export function IconSearch({ size = 13, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <circle cx="7" cy="7" r="4.5" />
      <line x1="10.5" y1="10.5" x2="13.5" y2="13.5" />
    </svg>
  );
}

export function IconPin({ size = 13, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <path d="M9.6 2.6l3.8 3.8-1.4 1.4-1.1-.3-2.5 2.5.4 2.2-1.2 1.2-2.2-2.2-2.6 2.6-.6-.6 2.6-2.6-2.2-2.2 1.2-1.2 2.2.4 2.5-2.5-.3-1.1 1.4-1.4z" />
    </svg>
  );
}

export function IconX({ size = 13, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <line x1="3.8" y1="3.8" x2="12.2" y2="12.2" />
      <line x1="12.2" y1="3.8" x2="3.8" y2="12.2" />
    </svg>
  );
}

export function IconGlobe({ size = 13, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <circle cx="8" cy="8" r="5.5" />
      <ellipse cx="8" cy="8" rx="2.4" ry="5.5" />
      <line x1="2.5" y1="8" x2="13.5" y2="8" />
    </svg>
  );
}

export function IconHardDrive({ size = 13, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <rect x="2" y="3.5" width="12" height="9" rx="2" />
      <line x1="2" y1="9.2" x2="14" y2="9.2" />
      <circle cx="11.2" cy="10.9" r="0.6" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IconHelp({ size = 13, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <circle cx="8" cy="8" r="5.8" />
      <path d="M6.4 6.2a1.7 1.7 0 013.2.7c0 1.1-1.6 1.4-1.6 2.3" />
      <circle cx="8" cy="11.5" r="0.5" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IconArrowUp({ size = 11, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)} stroke-width="1.8">
      <line x1="8" y1="12.5" x2="8" y2="3.5" />
      <path d="M4.5 7L8 3.5 11.5 7" />
    </svg>
  );
}

export function IconArrowDown({ size = 11, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)} stroke-width="1.8">
      <line x1="8" y1="3.5" x2="8" y2="12.5" />
      <path d="M4.5 9L8 12.5 11.5 9" />
    </svg>
  );
}

export function IconColumns({ size = 12, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <rect x="2" y="2.8" width="12" height="10.4" rx="1.8" />
      <line x1="6" y1="2.8" x2="6" y2="13.2" />
      <line x1="10" y1="2.8" x2="10" y2="13.2" />
    </svg>
  );
}

export function IconSliders({ size = 12, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <line x1="2.5" y1="5" x2="13.5" y2="5" />
      <line x1="2.5" y1="11" x2="13.5" y2="11" />
      <circle cx="5.5" cy="5" r="1.5" fill="var(--rt-bg, #0b0d12)" />
      <circle cx="10.5" cy="11" r="1.5" fill="var(--rt-bg, #0b0d12)" />
    </svg>
  );
}

export function IconTrash({ size = 12, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <path d="M2.8 4.2h10.4" />
      <path d="M6 4.2V2.8a.8.8 0 01.8-.8h2.4a.8.8 0 01.8.8v1.4" />
      <path d="M4.2 4.2l.6 8.2a1 1 0 001 .9h4.4a1 1 0 001-.9l.6-8.2" />
    </svg>
  );
}

export function IconActivity({ size = 13, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <path d="M1.8 8h2.4l1.7-4.5 3.2 9L11.2 8h3" />
    </svg>
  );
}

export function IconLayers({ size = 12, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <path d="M8 2.4L2.2 5.4 8 8.4l5.8-3L8 2.4z" />
      <path d="M2.2 8.2L8 11.2l5.8-3" />
      <path d="M2.2 10.9L8 13.9l5.8-3" />
    </svg>
  );
}

export function IconExternalLink({ size = 12, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <path d="M9.5 2.5h4v4" />
      <path d="M7.5 8.5l6-6" />
      <path d="M12.5 9v3.2a1.3 1.3 0 01-1.3 1.3H3.8a1.3 1.3 0 01-1.3-1.3V4.8a1.3 1.3 0 011.3-1.3H7" />
    </svg>
  );
}

export function IconRotateCcw({ size = 11, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <path d="M2.6 6.2V3.2h3" />
      <path d="M3 6.2A5.3 5.3 0 118 13.3a5.2 5.2 0 01-4.3-2.2" />
    </svg>
  );
}
