import React from 'react';

interface BookSpec {
  id: string;
  x: string;
  y: string;
  size: number;
  rot: number;
  dur: number;
  delay: number;
  variant: 'a' | 'b';
}

interface StreakSpec {
  id: string;
  x: string;
  y: string;
  size: number;
  rot: number;
  dur: number;
  delay: number;
}

// Balanced scatter matching artboards 6–9 (mobile & desktop) with generous breathing room
const BOOKS: BookSpec[] = [
  { id: 'b1', x: '4%', y: '7%', size: 68, rot: -28, dur: 14, delay: 0, variant: 'a' },
  { id: 'b2', x: '22%', y: '4%', size: 42, rot: 20, dur: 12, delay: -3, variant: 'b' },
  { id: 'b3', x: '38%', y: '13%', size: 70, rot: -16, dur: 15, delay: -6, variant: 'a' },
  { id: 'b4', x: '58%', y: '5%', size: 54, rot: 14, dur: 13, delay: -2, variant: 'b' },
  { id: 'b5', x: '77%', y: '9%', size: 66, rot: -22, dur: 16, delay: -8, variant: 'a' },
  { id: 'b6', x: '91%', y: '17%', size: 46, rot: 28, dur: 11, delay: -4, variant: 'b' },

  { id: 'b7', x: '11%', y: '28%', size: 62, rot: 24, dur: 15, delay: -5, variant: 'b' },
  { id: 'b8', x: '29%', y: '34%', size: 48, rot: -32, dur: 13, delay: -1, variant: 'a' },
  { id: 'b9', x: '49%', y: '29%', size: 64, rot: 8, dur: 14, delay: -7, variant: 'a' },
  { id: 'b10', x: '68%', y: '36%', size: 56, rot: -12, dur: 16, delay: -3, variant: 'b' },
  { id: 'b11', x: '86%', y: '41%', size: 68, rot: 18, dur: 12, delay: -9, variant: 'a' },

  { id: 'b12', x: '5%', y: '54%', size: 56, rot: -18, dur: 13, delay: -4, variant: 'a' },
  { id: 'b13', x: '20%', y: '62%', size: 68, rot: 12, dur: 15, delay: -6, variant: 'b' },
  { id: 'b14', x: '41%', y: '57%', size: 44, rot: 26, dur: 12, delay: -2, variant: 'a' },
  { id: 'b15', x: '61%', y: '63%', size: 66, rot: -24, dur: 14, delay: -8, variant: 'b' },
  { id: 'b16', x: '81%', y: '60%', size: 52, rot: 16, dur: 16, delay: -1, variant: 'a' },

  { id: 'b17', x: '13%', y: '82%', size: 66, rot: 14, dur: 14, delay: -5, variant: 'b' },
  { id: 'b18', x: '34%', y: '86%', size: 58, rot: -26, dur: 16, delay: -3, variant: 'a' },
  { id: 'b19', x: '55%', y: '81%', size: 50, rot: 22, dur: 12, delay: -7, variant: 'b' },
  { id: 'b20', x: '74%', y: '88%', size: 68, rot: -14, dur: 15, delay: -4, variant: 'a' },
  { id: 'b21', x: '92%', y: '82%', size: 44, rot: -30, dur: 13, delay: -2, variant: 'b' },
];

const STREAKS: StreakSpec[] = [
  { id: 's1', x: '14%', y: '14%', size: 66, rot: -36, dur: 9, delay: 0 },
  { id: 's2', x: '47%', y: '9%', size: 54, rot: 18, dur: 11, delay: -4 },
  { id: 's3', x: '71%', y: '18%', size: 64, rot: 46, dur: 10, delay: -2 },
  { id: 's4', x: '87%', y: '6%', size: 50, rot: -18, dur: 12, delay: -6 },

  { id: 's5', x: '4%', y: '39%', size: 58, rot: 54, dur: 10, delay: -3 },
  { id: 's6', x: '36%', y: '41%', size: 64, rot: -28, dur: 12, delay: -7 },
  { id: 's7', x: '57%', y: '44%', size: 52, rot: 82, dur: 9, delay: -1 },
  { id: 's8', x: '77%', y: '48%', size: 66, rot: -42, dur: 11, delay: -5 },
  { id: 's9', x: '94%', y: '32%', size: 48, rot: 22, dur: 10, delay: -4 },

  { id: 's10', x: '16%', y: '71%', size: 60, rot: -14, dur: 12, delay: -6 },
  { id: 's11', x: '32%', y: '69%', size: 50, rot: 64, dur: 9, delay: -2 },
  { id: 's12', x: '51%', y: '70%', size: 66, rot: -48, dur: 11, delay: -8 },
  { id: 's13', x: '69%', y: '74%', size: 54, rot: 28, dur: 10, delay: -3 },
  { id: 's14', x: '88%', y: '71%', size: 62, rot: -74, dur: 12, delay: -5 },

  { id: 's15', x: '7%', y: '92%', size: 58, rot: 24, dur: 10, delay: -1 },
  { id: 's16', x: '46%', y: '93%', size: 56, rot: -22, dur: 11, delay: -4 },
  { id: 's17', x: '83%', y: '94%', size: 52, rot: 40, dur: 9, delay: -7 },
];

function OpenBookGlyph() {
  return (
    <svg
      viewBox="0 0 80 64"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="w-full h-full"
    >
      {/* Back outer cover & stacked pages */}
      <path d="M8 14 C19 10, 31 12, 40 18 C49 12, 61 10, 72 14 L72 52 C61 48, 49 50, 40 56 C31 50, 19 48, 8 52 Z" />
      <path d="M12 12 C22 9, 32 11, 40 16 C48 11, 58 9, 68 12" />
      <path d="M8 47 C19 43, 31 45, 40 51 C49 45, 61 43, 72 47" />
      {/* Center spine */}
      <line x1="40" y1="18" x2="40" y2="56" />
      {/* Delicate outer edge layers */}
      <path d="M12 15 L12 46" opacity="0.7" />
      <path d="M68 15 L68 46" opacity="0.7" />
    </svg>
  );
}

function StarStreakGlyph() {
  return (
    <svg
      viewBox="0 0 80 48"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="w-full h-full"
    >
      {/* Parallel motion lines */}
      <line x1="8" y1="18" x2="36" y2="18" />
      <line x1="44" y1="18" x2="54" y2="18" />
      <line x1="16" y1="24" x2="66" y2="24" />
      <line x1="22" y1="30" x2="58" y2="30" />
      <line x1="65" y1="30" x2="72" y2="30" />
      {/* Small outline 5-point stars */}
      <path d="M26 7 L27.2 10 L30.4 10.2 L28 12.2 L28.8 15.2 L26 13.5 L23.2 15.2 L24 12.2 L21.6 10.2 L24.8 10 Z" />
      <path d="M62 11 L63 13.4 L65.5 13.6 L63.6 15.2 L64.2 17.6 L62 16.3 L59.8 17.6 L60.4 15.2 L58.5 13.6 L61 13.4 Z" />
      <path d="M40 36 L41 38.4 L43.5 38.6 L41.6 40.2 L42.2 42.6 L40 41.3 L37.8 42.6 L38.4 40.2 L36.5 38.6 L39 38.4 Z" />
      {/* Tiny sparkle circles */}
      <circle cx="14" cy="11" r="2.2" />
      <circle cx="52" cy="9" r="1.9" />
      <circle cx="71" cy="21" r="2.1" />
      <circle cx="14" cy="33" r="2" />
      <circle cx="55" cy="39" r="2.3" />
    </svg>
  );
}

/**
 * Full-screen animated vector background derived directly from the 4 new Illustrator
 * artboards (mobile/desktop × light/dark). Pure GPU transform/opacity keyframes
 * run smoothly at 60 FPS on both desktop and mobile with minimal battery usage.
 */
export function DoodleBackground() {
  return (
    <div
      aria-hidden="true"
      className="rahhala-doodle-backdrop fixed inset-0 pointer-events-none overflow-hidden select-none"
      style={{ zIndex: 0 }}
    >
      {BOOKS.map((b) => (
        <span
          key={b.id}
          className={b.variant === 'a' ? 'doodle-float-a' : 'doodle-float-b'}
          style={{
            position: 'absolute',
            left: b.x,
            top: b.y,
            width: `${b.size}px`,
            height: `${Math.round(b.size * 0.8)}px`,
            transform: 'translate(-50%, -50%)',
            animationDuration: `${b.dur}s`,
            animationDelay: `${b.delay}s`,
          }}
        >
          <span
            className="block w-full h-full"
            style={{ transform: `rotate(${b.rot}deg)` }}
          >
            <OpenBookGlyph />
          </span>
        </span>
      ))}

      {STREAKS.map((s) => (
        <span
          key={s.id}
          className="doodle-twinkle"
          style={{
            position: 'absolute',
            left: s.x,
            top: s.y,
            width: `${s.size}px`,
            height: `${Math.round(s.size * 0.6)}px`,
            transform: `translate(-50%, -50%)`,
            animationDuration: `${s.dur}s`,
            animationDelay: `${s.delay}s`,
          }}
        >
          <span
            className="block w-full h-full"
            style={{ transform: `rotate(${s.rot}deg)` }}
          >
            <StarStreakGlyph />
          </span>
        </span>
      ))}
    </div>
  );
}
