import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type { SubjectRecord } from '../../shared/types';
import { Icons } from './Icons';
import { NumberTicker } from './MotionPrimitives';

interface ExamItem {
  order: number;
  subjectKeywords: string[];
  shortName: string;
  code: string;
  day: string;
  isoDate: string; // Local Egypt time 13:00 (+02:00)
  displayDate: string;
  time: string;
}

const YEAR2_EXAMS: ExamItem[] = [
  { order: 1, subjectKeywords: ['ملل', 'نحل'], shortName: 'الملل والنحل', code: 'د 212', day: 'الثلاثاء', isoDate: '2026-12-29T13:00:00+02:00', displayDate: '29 ديسمبر', time: '1:00 – 3:00 م' },
  { order: 2, subjectKeywords: ['نحو', 'صرف', 'عربية'], shortName: 'النحو والصرف', code: 'س 211', day: 'السبت', isoDate: '2027-01-02T13:00:00+02:00', displayDate: '2 يناير', time: '1:00 – 3:00 م' },
  { order: 3, subjectKeywords: ['نظم'], shortName: 'النظم الإسلامية', code: 'ث 212', day: 'الثلاثاء', isoDate: '2027-01-05T13:00:00+02:00', displayDate: '5 يناير', time: '1:00 – 3:00 م' },
  { order: 4, subjectKeywords: ['فلسف'], shortName: 'الفلسفة', code: 'د 213', day: 'السبت', isoDate: '2027-01-09T13:00:00+02:00', displayDate: '9 يناير', time: '1:00 – 3:00 م' },
  { order: 5, subjectKeywords: ['تفسير', 'قرآن', 'قران'], shortName: 'التفسير وعلوم القرآن', code: 'ث 211', day: 'الثلاثاء', isoDate: '2027-01-12T13:00:00+02:00', displayDate: '12 يناير', time: '1:00 – 3:00 م' },
  { order: 6, subjectKeywords: ['خلفاء', 'سيرة', 'سيره'], shortName: 'السيرة والخلفاء', code: 'ث 213', day: 'السبت', isoDate: '2027-01-16T13:00:00+02:00', displayDate: '16 يناير', time: '1:00 – 3:00 م' },
  { order: 7, subjectKeywords: ['توحيد'], shortName: 'التوحيد', code: 'د 211', day: 'الثلاثاء', isoDate: '2027-01-19T13:00:00+02:00', displayDate: '19 يناير', time: '1:00 – 3:00 م' },
];

function normalizeAr(s: string) {
  return s
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function getCountdownParts(targetMs: number, nowMs: number) {
  const diff = Math.max(0, targetMs - nowMs);
  const days = Math.floor(diff / 86_400_000);
  const hours = Math.floor((diff % 86_400_000) / 3_600_000);
  const mins = Math.floor((diff % 3_600_000) / 60_000);
  return { days, hours, mins, done: diff <= 0 };
}

export function ExamCountdownBanner({
  subjects,
  nowTick,
  onSelectSubject,
}: {
  subjects: SubjectRecord[];
  nowTick: number;
  onSelectSubject: (subjectId: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);

  const matchSubjectId = (keywords: string[]) =>
    subjects.find((s) => keywords.some((k) => normalizeAr(s.name).includes(normalizeAr(k))))?.id ?? null;

  const nextExam = useMemo(() => {
    return YEAR2_EXAMS.find((ex) => new Date(ex.isoDate).getTime() + 2 * 3_600_000 > nowTick) ?? null;
  }, [nowTick]);

  if (!nextExam) return null;

  const targetMs = new Date(nextExam.isoDate).getTime();
  const { days, hours, mins } = getCountdownParts(targetMs, nowTick);
  const nextSubjectId = matchSubjectId(nextExam.subjectKeywords);

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
      className="relative overflow-hidden rounded-[22px] shadow-md"
      style={{ backgroundColor: 'var(--ocean-azure)' }}
    >
      {/* Seamless rising/falling wave along lower edge of the Exam Ribbon */}
      <div
        dir="ltr"
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 left-0 right-0 h-8 overflow-hidden"
      >
        <svg
          viewBox="0 0 1440 120"
          preserveAspectRatio="none"
          className="absolute -bottom-2 -left-[8%] w-[116%] h-[120%] opacity-22 wave-breathe-slow-a"
        >
          <path
            d="M0,44 C180,10 360,78 540,44 C720,10 900,78 1080,44 C1260,10 1350,58 1440,44 L1440,120 L0,120 Z"
            fill="#FFFFFF"
          />
        </svg>
      </div>

      <div className="relative z-10 px-4 sm:px-6 py-4 sm:py-5 text-white">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span
              aria-hidden="true"
              className="w-2.5 h-2.5 rotate-45 rounded-[2px] bg-white/90 shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[15px] sm:text-[18px] font-extrabold text-white">
                  الامتحان القادم ({nextExam.order}/7)
                </span>
                <span className="text-xs sm:text-sm font-bold text-white/90">
                  — {nextExam.shortName} ({nextExam.code})
                </span>
              </div>
              <p className="text-[11px] sm:text-xs font-semibold text-white/85 mt-0.5">
                {nextExam.day} {nextExam.displayDate} · {nextExam.time}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="flex items-center gap-1.5">
              {[
                { val: days, lbl: 'يوم' },
                { val: hours, lbl: 'ساعة' },
                { val: mins, lbl: 'دقيقة' },
              ].map((u) => (
                <div
                  key={u.lbl}
                  className="min-w-[52px] px-2.5 py-1.5 rounded-2xl bg-white/18 backdrop-blur-sm border border-white/25 text-center"
                >
                  <div className="text-sm sm:text-base font-extrabold text-white leading-none tabular-nums">
                    <NumberTicker value={u.val} />
                  </div>
                  <div className="text-[10px] font-bold text-white/85 mt-0.5">
                    {u.lbl}
                  </div>
                </div>
              ))}
            </div>

            {nextSubjectId && (
              <motion.button
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.96 }}
                type="button"
                onClick={() => onSelectSubject(nextSubjectId)}
                className="min-h-[38px] px-4 rounded-full text-xs font-extrabold transition-colors shadow-sm cursor-pointer"
                style={{
                  backgroundColor: 'var(--ocean-pill-bg)',
                  color: 'var(--ocean-pill-fg)',
                }}
              >
                مذاكرة المادة
              </motion.button>
            )}

            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              aria-expanded={expanded}
              className="min-h-[38px] px-3.5 rounded-full bg-white/18 hover:bg-white/28 border border-white/30 text-xs font-bold text-white flex items-center gap-1 cursor-pointer"
            >
              <span>الجدول</span>
              <Icons.ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${expanded ? 'rotate-180' : ''}`}
              />
            </button>
          </div>
        </div>

        <AnimatePresence initial={false}>
          {expanded && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="overflow-hidden"
            >
              <div className="mt-4 pt-4 border-t border-white/25 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                {YEAR2_EXAMS.map((ex) => {
                  const sid = matchSubjectId(ex.subjectKeywords);
                  const isPast = new Date(ex.isoDate).getTime() + 2 * 3_600_000 <= nowTick;
                  const isNext = ex.order === nextExam.order;
                  return (
                    <button
                      key={ex.order}
                      type="button"
                      disabled={!sid}
                      onClick={() => sid && onSelectSubject(sid)}
                      className={`p-3 rounded-2xl border text-right transition-colors cursor-pointer ${
                        isNext
                          ? 'bg-white text-[#2C5EAD] border-white shadow-sm'
                          : isPast
                          ? 'bg-white/10 border-white/15 text-white/60'
                          : 'bg-white/15 border-white/25 text-white hover:bg-white/25'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                        <span>
                          {ex.day} {ex.displayDate}
                        </span>
                        <span className="tabular-nums opacity-80">{ex.code}</span>
                      </div>
                      <div className="text-xs font-extrabold mt-1 truncate">
                        {ex.order}. {ex.shortName}
                      </div>
                    </button>
                  );
                })}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.section>
  );
}
