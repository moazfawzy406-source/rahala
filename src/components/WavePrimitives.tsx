import React from 'react';

/**
 * Seamless 100%-width organic ocean wave paths (symmetric amplitude across 0..1440).
 * Every wave stays 100% full-bleed inside a dir="ltr" overflow-hidden frame:
 *   - NO detached side boxes
 *   - NO RTL start/end flip bugs
 *   - Gentle vertical breathing ("rising & falling water") + tiny horizontal sway
 *     using a wider bleed (-8%..108%) so edges NEVER pull away or leave a seam!
 */
const WIDE_WAVE_TOP =
  'M0,44 C180,10 360,78 540,44 C720,10 900,78 1080,44 C1260,10 1350,58 1440,44 L1440,120 L0,120 Z';

const WIDE_WAVE_ALT =
  'M0,58 C200,88 380,18 580,52 C780,86 960,18 1160,52 C1290,74 1380,46 1440,56 L1440,120 L0,120 Z';

const SIDE_WAVE_MAIN =
  'M46,0 C12,150 76,300 44,450 C14,600 78,750 44,900 C16,1050 74,1140 46,1200 L120,1200 L120,0 Z';

const SIDE_WAVE_BACK =
  'M58,0 C82,160 22,320 56,480 C84,640 24,800 58,960 C82,1080 34,1150 58,1200 L120,1200 L120,0 Z';

/**
 * Horizontal breathing wave divider.
 * Uses dir="ltr" + bleed width (w-[116%] -left-[8%]) so the wave ALWAYS covers 100% of the
 * container while gently undulating up/down and swaying slightly like real calm water.
 *
 * position="bottom": wave crest faces UP, solid fill covers the bottom portion.
 * position="top":    flipped vertically (wave crest faces DOWN, solid fill covers the top portion).
 */
export function AnimatedWaveBand({
  fill,
  backFill,
  position = 'bottom',
  heightClass = 'h-7 sm:h-9',
  slow = false,
  className = '',
}: {
  fill: string;
  backFill?: string;
  position?: 'top' | 'bottom';
  heightClass?: string;
  slow?: boolean;
  className?: string;
}) {
  return (
    <div
      dir="ltr"
      aria-hidden="true"
      className={`pointer-events-none select-none overflow-hidden w-full leading-none ${heightClass} ${
        position === 'top' ? 'rotate-180' : ''
      } ${className}`}
    >
      <div className="relative w-full h-full overflow-hidden">
        {backFill && (
          <svg
            viewBox="0 0 1440 120"
            preserveAspectRatio="none"
            className={`absolute -bottom-1 -left-[8%] w-[116%] h-[112%] opacity-45 ${
              slow ? 'wave-breathe-slow-b' : 'wave-breathe-b'
            }`}
          >
            <path d={WIDE_WAVE_ALT} fill={backFill} />
          </svg>
        )}
        <svg
          viewBox="0 0 1440 120"
          preserveAspectRatio="none"
          className={`absolute -bottom-1 -left-[8%] w-[116%] h-[108%] ${
            slow ? 'wave-breathe-slow-a' : 'wave-breathe-a'
          }`}
        >
          <path d={WIDE_WAVE_TOP} fill={fill} />
        </svg>
      </div>
    </div>
  );
}

/**
 * Vertical breathing wave along the inner (left) edge of the desktop RTL right sidebar.
 * Drawn as sky-blue water undulating smoothly over a transparent background (zero white seam, zero scrollbar!).
 */
export function AnimatedVerticalWave({
  fill,
  backFill,
  className = '',
}: {
  fill: string;
  backFill?: string;
  className?: string;
}) {
  return (
    <div
      dir="ltr"
      aria-hidden="true"
      className={`pointer-events-none select-none overflow-hidden w-8 h-full ${className}`}
    >
      <div className="relative w-full h-full overflow-hidden">
        {backFill && (
          <svg
            viewBox="0 0 120 1200"
            preserveAspectRatio="none"
            className="absolute -right-1 -top-[6%] w-[115%] h-[112%] opacity-45 wave-side-breathe-b"
          >
            <path d={SIDE_WAVE_BACK} fill={backFill} />
          </svg>
        )}
        <svg
          viewBox="0 0 120 1200"
          preserveAspectRatio="none"
          className="absolute -right-1 -top-[6%] w-[115%] h-[112%] wave-side-breathe-a"
        >
          <path d={SIDE_WAVE_MAIN} fill={fill} />
        </svg>
      </div>
    </div>
  );
}

/**
 * Deep cobalt hero container with seamless rising/falling wave crests inside top & bottom.
 * Never clips corners or slides in from the side.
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
      className={`relative rounded-[28px] overflow-hidden shadow-xl ${className}`}
      style={{ backgroundColor: 'var(--ocean-cobalt)' }}
    >
      {/* Seamless top breathing wave crest */}
      <div dir="ltr" aria-hidden="true" className="pointer-events-none absolute top-0 left-0 right-0 h-14 overflow-hidden">
        <svg
          viewBox="0 0 1440 120"
          preserveAspectRatio="none"
          className="absolute -top-2 -left-[8%] w-[116%] h-[120%] rotate-180 opacity-20 wave-breathe-slow-a"
        >
          <path d={WIDE_WAVE_TOP} fill="#80CEFD" />
        </svg>
      </div>

      {/* Seamless bottom breathing wave swell */}
      <div dir="ltr" aria-hidden="true" className="pointer-events-none absolute bottom-0 left-0 right-0 h-10 overflow-hidden">
        <svg
          viewBox="0 0 1440 120"
          preserveAspectRatio="none"
          className="absolute -bottom-2 -left-[8%] w-[116%] h-[120%] opacity-15 wave-breathe-slow-b"
        >
          <path d={WIDE_WAVE_ALT} fill="#80CEFD" />
        </svg>
      </div>

      <div
        className="relative z-10 px-5 sm:px-8 py-6 sm:py-8"
        style={{ color: 'var(--ocean-ink-on-dark)' }}
      >
        {children}
      </div>
    </div>
  );
}

/**
 * Two-tone seamless ocean wave panel matching Dashboard (artboard 2) & Account (artboard 4).
 * Top band = --ocean-azure; gentle rising/falling wave divides cleanly into --ocean-azure-low.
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
        className="relative z-10 px-5 sm:px-7 pt-5 sm:pt-6 pb-3"
        style={{ color: 'var(--ocean-ink-on-dark)' }}
      >
        {topContent}
      </div>
      {bottomContent !== undefined && (
        <div className="relative" style={{ backgroundColor: 'var(--ocean-azure-low)' }}>
          <div className="relative -mt-1 pointer-events-none" style={{ backgroundColor: 'var(--ocean-azure)' }}>
            <AnimatedWaveBand
              fill="var(--ocean-azure-low)"
              backFill="rgba(196, 226, 245, 0.35)"
              heightClass="h-8 sm:h-9"
              slow
            />
          </div>
          <div
            className="relative z-10 px-5 sm:px-7 pt-2 sm:pt-3 pb-5 sm:pb-6"
            style={{ color: 'var(--ocean-ink-on-dark)' }}
          >
            {bottomContent}
          </div>
        </div>
      )}
    </section>
  );
}

/**
 * Wavy sky-blue subject card matching Home Artboards 1 & 5.
 * Both top & bottom waves are full-bleed (dir="ltr" -left-[8%] w-[116%]) and gently
 * undulate UP/DOWN — zero corner gaps, zero side boxes!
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
      className={`wave-subject-card relative text-right w-full overflow-hidden rounded-[22px] min-h-[126px] sm:min-h-[144px] flex flex-col justify-between p-4 sm:p-5 shadow-md cursor-pointer ${className}`}
      style={{ backgroundColor: 'var(--ocean-sky)' }}
    >
      {/* Seamless top crest gently breathing up & down */}
      <div
        dir="ltr"
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-0 right-0 h-10 overflow-hidden"
      >
        <svg
          viewBox="0 0 1440 120"
          preserveAspectRatio="none"
          className="absolute -top-2 -left-[8%] w-[116%] h-[120%] rotate-180 opacity-24 wave-breathe-slow-a"
        >
          <path d={WIDE_WAVE_TOP} fill="#FFFFFF" />
        </svg>
      </div>

      {/* Seamless bottom swell gently breathing up & down */}
      <div
        dir="ltr"
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 left-0 right-0 h-10 overflow-hidden"
      >
        <svg
          viewBox="0 0 1440 120"
          preserveAspectRatio="none"
          className="absolute -bottom-2 -left-[8%] w-[116%] h-[120%] opacity-22 wave-breathe-slow-b"
        >
          <path d={WIDE_WAVE_ALT} fill="var(--ocean-cobalt)" />
        </svg>
      </div>

      <span
        className="relative z-10 text-[16px] sm:text-[19px] font-extrabold leading-snug"
        style={{ color: 'var(--ocean-card-ink)' }}
      >
        {title}
      </span>

      <span
        className="relative z-10 text-[12px] sm:text-[13px] font-bold tabular-nums opacity-90 pt-3"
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
