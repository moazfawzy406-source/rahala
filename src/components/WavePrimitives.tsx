import React from 'react';

/**
 * Single-Layer Seamless Ocean Wave Primitives
 * ============================================
 * Design goals (matching Illustrator + user direction):
 *  - ONE clean, smooth wave layer only (no stacked translucent second layer).
 *  - Explicit inline geometry styles (zero fragile arbitrary Tailwind classes).
 *  - +8px solid bleed beyond the connecting edge so subpixel 1px seams NEVER appear.
 *  - Natural continuous gliding motion:
 *      * Top header & Mobile bottom bar: smooth horizontal wave glide (translate3d X).
 *      * Desktop right sidebar: identical wave geometry gliding vertically (translate3d Y).
 *      * Two-tone panels (Dashboard & Account): single smooth horizontal divider wave.
 *      * Subject cards: PURE solid sky-blue wavy silhouette (zero internal lines/layers!).
 */

// Exact 2-period seamless horizontal wave (period = 600 units, total = 1200).
// Slightly richer amplitude (4..96) for a clearly felt yet calm ocean motion.
// Solid body extends down to y=136 (past viewBox height 100) to guarantee zero seam line.
const SINGLE_WAVE_H =
  'M0,50 C150,4 450,96 600,50 C750,4 1050,96 1200,50 L1200,136 L0,136 Z';

// Exact 2-period seamless vertical wave (period = 600 units, total = 1200).
// Matching amplitude (4..96), solid body extends right to x=136 to attach seamlessly to the sidebar.
const SINGLE_WAVE_V =
  'M50,0 C4,150 96,450 50,600 C4,750 96,1050 50,1200 L136,1200 L136,0 Z';

// Single clean curved outer silhouette matching the Illustrator wavy subject cards (Artboards 1 & 5)
const SUBJECT_CARD_SHAPE =
  'M0,18 Q75,0 150,12 Q225,24 300,10 L300,162 Q225,148 150,160 Q75,172 0,154 Z';

/**
 * Single smooth horizontal gliding wave.
 * direction="up":   wave crest faces UP, solid fill covers bottom (for mobile bottom bar & two-tone divider).
 * direction="down": flipped vertically; solid fill attaches to TOP edge, wave crest flows DOWN (for top header).
 */
export function AnimatedWaveBand({
  fill,
  direction = 'up',
  heightPx = 28,
  slow = false,
  style,
}: {
  fill: string;
  direction?: 'up' | 'down';
  heightPx?: number;
  slow?: boolean;
  style?: React.CSSProperties;
}) {
  return (
    <div
      dir="ltr"
      aria-hidden="true"
      style={{
        position: 'relative',
        width: '100%',
        height: `${heightPx}px`,
        overflow: 'hidden',
        pointerEvents: 'none',
        userSelect: 'none',
        lineHeight: 0,
        transform: direction === 'down' ? 'scaleY(-1)' : undefined,
        ...style,
      }}
    >
      <svg
        viewBox="0 0 1200 100"
        preserveAspectRatio="none"
        className={slow ? 'wave-glide-h-slow' : 'wave-glide-h'}
        style={{
          position: 'absolute',
          left: 0,
          bottom: '-2px',
          width: '200%',
          height: 'calc(100% + 4px)',
          display: 'block',
        }}
      >
        <path d={SINGLE_WAVE_H} fill={fill} />
      </svg>
    </div>
  );
}

/**
 * Single smooth vertical gliding wave projecting leftward from the desktop RTL right sidebar.
 * Uses the exact same curve and speed style as the horizontal header wave.
 */
export function AnimatedVerticalWave({
  fill,
  widthPx = 28,
}: {
  fill: string;
  widthPx?: number;
}) {
  return (
    <div
      dir="ltr"
      aria-hidden="true"
      style={{
        position: 'relative',
        width: `${widthPx}px`,
        height: '100%',
        overflow: 'hidden',
        pointerEvents: 'none',
        userSelect: 'none',
      }}
    >
      <svg
        viewBox="0 0 100 1200"
        preserveAspectRatio="none"
        className="wave-glide-v"
        style={{
          position: 'absolute',
          top: 0,
          right: '-2px',
          height: '200%',
          width: 'calc(100% + 4px)',
          display: 'block',
        }}
      >
        <path d={SINGLE_WAVE_V} fill={fill} />
      </svg>
    </div>
  );
}

/**
 * Deep cobalt hero container with the exact same smooth single-layer gliding ocean wave
 * flowing seamlessly along its bottom edge (used on Home "أهلًا بعودتك", Dashboard, Admin, Account).
 * Zero inner lines — the card's actual bottom silhouette moves gently like water!
 */
export function WavyHeroCard({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`relative ${className}`}
      style={{
        filter: 'drop-shadow(0 12px 26px rgba(20, 60, 120, 0.22))',
      }}
    >
      <div
        className="relative z-10 rounded-t-[28px] px-5 sm:px-8 pt-6 sm:pt-8 pb-4 sm:pb-5"
        style={{
          backgroundColor: 'var(--ocean-cobalt)',
          color: 'var(--ocean-ink-on-dark)',
        }}
      >
        {children}
      </div>
      <div style={{ marginTop: '-2px' }}>
        <AnimatedWaveBand
          fill="var(--ocean-cobalt)"
          direction="down"
          heightPx={26}
          slow
        />
      </div>
    </div>
  );
}

/**
 * Two-tone seamless ocean wave panel matching Dashboard (artboard 2) & Account (artboard 4).
 * Top = solid --ocean-azure; ONE smooth animated wave divides seamlessly into --ocean-azure-low.
 * Uses explicit negative margin overlap so zero 1px line can EVER appear.
 */
export function WavyTwoTonePanel({
  topContent,
  bottomContent,
  className = '',
}: {
  topContent: React.ReactNode;
  bottomContent?: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`relative rounded-[26px] overflow-hidden shadow-lg ${className}`}
      style={{ backgroundColor: 'var(--ocean-azure)' }}
    >
      <div
        className="relative z-10 px-5 sm:px-7 pt-5 sm:pt-6 pb-2"
        style={{ color: 'var(--ocean-ink-on-dark)' }}
      >
        {topContent}
      </div>
      {bottomContent !== undefined && (
        <div style={{ marginTop: '2px' }}>
          <AnimatedWaveBand
            fill="var(--ocean-azure-low)"
            direction="up"
            heightPx={26}
            slow
          />
          <div
            style={{
              backgroundColor: 'var(--ocean-azure-low)',
              marginTop: '-2px',
              color: 'var(--ocean-ink-on-dark)',
            }}
            className="relative z-10 px-5 sm:px-7 pt-2 pb-5 sm:pb-6"
          >
            {bottomContent}
          </div>
        </div>
      )}
    </section>
  );
}

/**
 * Pure solid sky-blue wavy subject card matching Artboards 1 & 5 in Illustrator.
 * Zero inner lines, zero stacked layers, zero side notches — the outer shape itself is softly wavy!
 */
export function WavySubjectCard({
  title,
  subtitle,
  onClick,
  className = '',
}: {
  title: string;
  subtitle: string;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`wave-subject-card relative text-right w-full min-h-[132px] sm:min-h-[150px] flex flex-col justify-between p-5 sm:p-6 cursor-pointer ${className}`}
      style={{ backgroundColor: 'transparent', border: 'none' }}
    >
      {/* Pure single wavy sky-blue shape (exact Illustrator silhouette) */}
      <svg
        viewBox="0 0 300 172"
        preserveAspectRatio="none"
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          display: 'block',
          filter: 'drop-shadow(0 6px 14px rgba(44, 94, 173, 0.14))',
        }}
      >
        <path d={SUBJECT_CARD_SHAPE} fill="var(--ocean-sky)" />
      </svg>

      <span
        className="relative z-10 text-[16px] sm:text-[19px] font-extrabold leading-snug pt-2"
        style={{ color: 'var(--ocean-card-ink)' }}
      >
        {title}
      </span>

      <span
        className="relative z-10 text-[12px] sm:text-[13px] font-bold tabular-nums opacity-90 pb-2"
        style={{ color: 'var(--ocean-card-muted)' }}
      >
        {subtitle}
      </span>
    </button>
  );
}

/**
 * Reusable Diamond-Bullet Sky-Blue Pill Accordion Bar (Admin artboard 3 & Subject views).
 */
export function WavyPillAccordion({
  title,
  open,
  onToggle,
  badge,
  children,
}: {
  title: string;
  open: boolean;
  onToggle: () => void;
  badge?: number | string;
  children: React.ReactNode;
}) {
  return (
    <div className="w-full">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="rahhala-illus-bar relative z-10 w-full min-h-[54px] sm:min-h-[58px] px-5 sm:px-7 rounded-full flex items-center justify-between gap-3 cursor-pointer"
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <span
            aria-hidden="true"
            className="w-3 h-3 rotate-45 rounded-[2px] shrink-0"
            style={{ backgroundColor: 'var(--illus-bar-icon)' }}
          />
          <span className="text-[15px] sm:text-[18px] font-extrabold truncate">{title}</span>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {badge !== undefined && badge !== 0 && badge !== '' && (
            <span
              className="text-[11px] font-extrabold tabular-nums px-2 py-0.5 rounded-full"
              style={{
                backgroundColor: 'rgba(255,255,255,0.26)',
                color: 'var(--illus-bar-fg)',
              }}
            >
              {badge}
            </span>
          )}
          <svg
            viewBox="0 0 24 24"
            fill="none"
            className={`w-5 h-5 transition-transform duration-200 ${open ? '-rotate-90' : ''}`}
            style={{ color: 'var(--illus-bar-icon)' }}
          >
            <path
              d="M15 5l-7 7 7 7"
              stroke="currentColor"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      </button>

      {open && (
        <div className="overflow-hidden mx-2.5 sm:mx-5 -mt-2 transition-all">
          <div className="rahhala-illus-drawer rounded-b-[26px] pt-5 pb-4 px-4 sm:px-6 shadow-inner">
            {children}
          </div>
        </div>
      )}
    </div>
  );
}
