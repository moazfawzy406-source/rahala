import React, { useEffect, useRef, useState } from 'react';
import { motion, useSpring } from 'motion/react';

/**
 * SpotlightCard — inspired by React Bits / Magic UI.
 * Subtle pointer-tracking radial glow using Rahhala's active theme `--accent`.
 */
export function SpotlightCard({
  children,
  className = '',
  spotlightOpacity = 0.12,
  onClick,
  ...rest
}: React.HTMLAttributes<HTMLDivElement> & {
  spotlightOpacity?: number;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setPos({ x: e.clientX - rect.left, y: e.clientY - rect.top });
  };

  return (
    <div
      ref={ref}
      onMouseMove={handleMove}
      onMouseLeave={() => setPos(null)}
      onClick={onClick}
      className={`relative overflow-hidden ${className}`}
      {...rest}
    >
      {pos && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-300"
          style={{
            opacity: spotlightOpacity,
            background: `radial-gradient(320px circle at ${pos.x}px ${pos.y}px, var(--accent), transparent 65%)`,
          }}
        />
      )}
      <div className="relative z-10">{children}</div>
    </div>
  );
}

/**
 * NumberTicker — inspired by Magic UI.
 * Smooth spring-animated counter respecting `tabular-nums`.
 */
export function NumberTicker({
  value,
  suffix = '',
  className = '',
}: {
  value: number;
  suffix?: string;
  className?: string;
}) {
  const spring = useSpring(0, { stiffness: 120, damping: 20, mass: 0.8 });
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    spring.set(value);
  }, [spring, value]);

  useEffect(() => {
    const unsub = spring.on('change', (latest) => {
      setDisplay(Math.round(latest));
    });
    return unsub;
  }, [spring]);

  return (
    <span className={`tabular-nums ${className}`}>
      {display}
      {suffix}
    </span>
  );
}

/**
 * LivePulseDot — calm pulsing status dot for live Majalis rooms.
 */
export function LivePulseDot({ className = '' }: { className?: string }) {
  return (
    <span className={`relative inline-flex h-2.5 w-2.5 shrink-0 ${className}`} aria-hidden="true">
      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[var(--success)] opacity-60" />
      <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[var(--success)]" />
    </span>
  );
}

/**
 * MotionCard — calm staggered entrance card matching Motion Primitives.
 */
export function MotionCard({
  children,
  index = 0,
  className = '',
}: {
  children: React.ReactNode;
  index?: number;
  className?: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: 0.24,
        delay: Math.min(index * 0.035, 0.25),
        ease: [0.16, 1, 0.3, 1],
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
