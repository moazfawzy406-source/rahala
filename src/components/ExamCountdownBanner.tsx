import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type { SubjectRecord } from '../../shared/types';
import { Icons } from './Icons';
import { NumberTicker, SpotlightCard } from './MotionPrimitives';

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
    >
      <SpotlightCard className="rahhala-card rahhala-card-interactive p-4 sm:p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
              <Icons.Clock className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
                  الامتحان القادم ({nextExam.order}/7)
                </span>
                <span className="text-[11px] font-bold text-[var(--text-secondary)]">
                  {nextExam.day} {nextExam.displayDate} · {nextExam.time}
                </span>
              </div>
              <h2 className="text-base sm:text-lg font-extrabold text-[var(--text-primary)] mt-1 truncate">
                {nextExam.shortName}
                <span className="text-xs font-bold text-[var(--text-secondary)] mr-2">
                  ({nextExam.code})
                </span>
              </h2>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div className="flex items-center gap-1.5">
              {[
                { val: days, lbl: 'يوم' },
                { val: hours, lbl: 'ساعة' },
                { val: mins, lbl: 'دقيقة' },
              ].map((u) => (
                <div
                  key={u.lbl}
                  className="min-w-[54px] px-2.5 py-1.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--divider)] text-center"
                >
                  <div className="text-base font-extrabold text-[var(--accent)] leading-none">
                    <NumberTicker value={u.val} />
                  </div>
                  <div className="text-[10px] font-bold text-[var(--text-secondary)] mt-0.5">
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
                className="min-h-[42px] px-4 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-extrabold hover:bg-[var(--accent-hi)] transition-colors"
              >
                مذاكرة المادة
              </motion.button>
            )}

            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              aria-expanded={expanded}
              className="min-h-[42px] px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--divider)] text-xs font-bold text-[var(--text-primary)] hover:border-[var(--accent)] flex items-center gap-1"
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
              <div className="mt-4 pt-4 border-t border-[var(--divider)] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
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
                      className={`p-3 rounded-2xl border text-right transition-colors ${
                        isNext
                          ? 'bg-[var(--accent-soft)] border-[var(--accent)]'
                          : isPast
                          ? 'bg-[var(--bg-surface)]/40 border-[var(--divider)] opacity-60'
                          : 'bg-[var(--bg-surface)] border-[var(--divider)] hover:border-[var(--accent)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                        <span className={isNext ? 'text-[var(--accent)]' : 'text-[var(--text-secondary)]'}>
                          {ex.day} {ex.displayDate}
                        </span>
                        <span className="text-[var(--text-secondary)] tabular-nums">{ex.code}</span>
                      </div>
                      <div className="text-xs font-extrabold text-[var(--text-primary)] mt-1 truncate">
                        {ex.order}. {ex.shortName}
                      </div>
                    </button>
                  );
                })}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </SpotlightCard>
    </motion.section>
  );
}
