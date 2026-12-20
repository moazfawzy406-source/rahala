import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CaretLeft } from '@phosphor-icons/react';

/**
 * Seamless horizontal looping wave path (2 identical periods in 1200 units: 0..600 and 600..1200).
 * Translating -50% shifts by one exact period for a zero-jump infinite ocean drift.
 */
const WAVE_PATH_SMOOTH =
  'M0,56 C100,14 200,98 300,56 C400,14 500,98 600,56 C700,14 800,98 900,56 C1000,14 1100,98 1200,56 L1200,120 L0,120 Z';

const WAVE_PATH_ALT =
  'M0,62 C110,104 190,16 300,62 C410,104 490,16 600,62 C710,104 790,16 900,62 C1010,104 1090,16 1200,62 L1200,120 L0,120 Z';

const WAVE_VERTICAL_A =
  'M56,0 C14,100 98,200 56,300 C14,400 98,500 56,600 C14,700 98,800 56,900 C14,1000 98,1100 56,1200 L120,1200 L120,0 Z';

const WAVE_VERTICAL_B =
  'M62,0 C104,110 16,190 62,300 C104,410 16,490 62,600 C104,710 16,790 62,900 C104,1010 16,1090 62,1200 L120,1200 L120,0 Z';

/**
 * Dual-layer parallax horizontal animated wave edge.
 * position="bottom" draws water filling the bottom area (masking a blue header down into bg).
 * position="top" flips vertically to draw water cresting upward from the bottom edge.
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
      aria-hidden="true"
      className={`pointer-events-none select-none overflow-hidden w-full leading-none ${heightClass} ${
        position === 'top' ? 'rotate-180' : ''
      } ${className}`}
    >
      <div className="relative w-full h-full">
        {backFill && (
          <svg
            viewBox="0 0 1200 120"
            preserveAspectRatio="none"
            className={`absolute inset-y-0 left-0 w-[200%] h-full opacity-55 ${
              slow ? 'wave-layer-slow-b' : 'wave-layer-b'
            }`}
          >
            <path d={WAVE_PATH_ALT} fill={backFill} />
          </svg>
        )}
        <svg
          viewBox="0 0 1200 120"
          preserveAspectRatio="none"
          className={`absolute inset-y-0 left-0 w-[200%] h-full ${
            slow ? 'wave-layer-slow-a' : 'wave-layer-a'
          }`}
        >
          <path d={WAVE_PATH_SMOOTH} fill={fill} />
        </svg>
      </div>
    </div>
  );
}

/**
 * Dual-layer vertical animated wave along the inner edge of the desktop right sidebar (RTL).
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
      aria-hidden="true"
      className={`pointer-events-none select-none overflow-hidden w-9 h-full ${className}`}
    >
      <div className="relative w-full h-full">
        {backFill && (
          <svg
            viewBox="0 0 120 1200"
            preserveAspectRatio="none"
            className="absolute inset-x-0 top-0 w-full h-[200%] opacity-55 wave-layer-v-b"
          >
            <path d={WAVE_VERTICAL_B} fill={backFill} />
          </svg>
        )}
        <svg
          viewBox="0 0 120 1200"
          preserveAspectRatio="none"
          className="absolute inset-x-0 top-0 w-full h-[200%] wave-layer-v-a"
        >
          <path d={WAVE_VERTICAL_A} fill={fill} />
        </svg>
      </div>
    </div>
  );
}

/**
 * Deep cobalt hero container with gentle animated top ocean crest matching artboards 1–5.
 */
export function WavyHeroCard({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`relative rounded-[28px] overflow-hidden shadow-xl ${className}`}>
      {/* Flowing subtle top wave highlight inside the cobalt hero */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-0 right-0 h-14 overflow-hidden opacity-25"
      >
        <svg
          viewBox="0 0 1200 120"
          preserveAspectRatio="none"
          className="w-[200%] h-full wave-layer-slow-a rotate-180"
        >
          <path d={WAVE_PATH_SMOOTH} fill="#80CEFD" />
        </svg>
      </div>
      <div
        className="relative z-10 px-5 sm:px-8 py-6 sm:py-8"
        style={{ color: 'var(--ocean-ink-on-dark)' }}
      >
        {children}
      </div>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 left-0 right-0 h-6 overflow-hidden opacity-15"
      >
        <svg
          viewBox="0 0 1200 120"
          preserveAspectRatio="none"
          className="w-[200%] h-full wave-layer-b"
        >
          <path d={WAVE_PATH_ALT} fill="#80CEFD" />
        </svg>
      </div>
    </div>
  );
}

/**
 * Two-tone animated ocean wave panel matching Dashboard (artboard 2) & Account (artboard 4).
 * Top band = --ocean-azure; Animated wave sweeps seamlessly into --ocean-azure-low bottom body.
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
        className="relative z-10 px-5 sm:px-7 pt-5 sm:pt-6 pb-4"
        style={{ color: 'var(--ocean-ink-on-dark)' }}
      >
        {topContent}
      </div>
      {bottomContent !== undefined && (
        <div className="relative" style={{ backgroundColor: 'var(--ocean-azure-low)' }}>
          <div className="absolute -top-6 sm:-top-7 left-0 right-0 pointer-events-none">
            <AnimatedWaveBand
              fill="var(--ocean-azure-low)"
              backFill="rgba(196, 226, 245, 0.35)"
              heightClass="h-6 sm:h-7"
              slow
            />
          </div>
          <div
            className="relative z-10 px-5 sm:px-7 pt-3 sm:pt-4 pb-5 sm:pb-6"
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
      {/* Subtle drifting crest inside top edge */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-0 right-0 h-8 overflow-hidden opacity-25"
      >
        <svg
          viewBox="0 0 1200 120"
          preserveAspectRatio="none"
          className="w-[200%] h-full rotate-180 wave-layer-slow-a"
        >
          <path d={WAVE_PATH_SMOOTH} fill="#FFFFFF" />
        </svg>
      </div>
      {/* Subtle drifting swell along bottom edge */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 left-0 right-0 h-7 overflow-hidden opacity-25"
      >
        <svg
          viewBox="0 0 1200 120"
          preserveAspectRatio="none"
          className="w-[200%] h-full wave-layer-slow-b"
        >
          <path d={WAVE_PATH_ALT} fill="var(--ocean-cobalt)" />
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
          <motion.span
            animate={{ rotate: open ? -90 : 0 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="flex items-center justify-center"
            style={{ color: 'var(--illus-bar-icon)' }}
          >
            <CaretLeft weight="bold" className="w-5 h-5" />
          </motion.span>
        </div>
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden mx-2.5 sm:mx-5 -mt-2"
          >
            <div className="rahhala-illus-drawer rounded-b-[26px] pt-5 pb-4 px-4 sm:px-6 shadow-inner">
              {children}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
