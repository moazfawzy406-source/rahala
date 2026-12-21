import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowCounterClockwise,
  ArrowUp,
  BookmarkSimple,
  CaretDown,
  CaretLeft,
  CaretRight,
  CaretUp,
  Checks,
  Clock,
  Copy,
  List,
  MagnifyingGlass,
  ArrowsIn,
  ArrowsOut,
  TextAa,
} from '@phosphor-icons/react';
import type { StudyDocType, StudyDocumentRecord } from '../../shared/types';
import { Icons } from './Icons';
import {
  MarkdownRenderer,
  countReaderMatches,
  extractTocHeadings,
  type ReaderFontFamily,
  type ReaderFontSize,
  type ReaderLineSpacing,
} from './MarkdownRenderer';

type ReaderWidth = 'comfort' | 'wide' | 'full';
type ReaderPaperTone = 'auto' | 'paper' | 'navy';

interface ReaderPrefs {
  fontFamily: ReaderFontFamily;
  fontSize: ReaderFontSize;
  lineSpacing: ReaderLineSpacing;
  width: ReaderWidth;
  paperTone: ReaderPaperTone;
  tocOpenDesktop: boolean;
}

const PREFS_STORAGE_KEY = 'rahhala:reader_prefs_v1';

const DEFAULT_PREFS: ReaderPrefs = {
  fontFamily: 'plex',
  fontSize: 'md',
  lineSpacing: 'comfort',
  width: 'wide',
  paperTone: 'auto',
  tocOpenDesktop: true,
};

function loadInitialPrefs(): ReaderPrefs {
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ReaderPrefs>;
      return {
        fontFamily:
          parsed.fontFamily === 'plex' ||
          parsed.fontFamily === 'naskh' ||
          parsed.fontFamily === 'amiri' ||
          parsed.fontFamily === 'cairo'
            ? parsed.fontFamily
            : DEFAULT_PREFS.fontFamily,
        fontSize:
          parsed.fontSize === 'sm' ||
          parsed.fontSize === 'md' ||
          parsed.fontSize === 'lg' ||
          parsed.fontSize === 'xl'
            ? parsed.fontSize
            : DEFAULT_PREFS.fontSize,
        lineSpacing:
          parsed.lineSpacing === 'compact' ||
          parsed.lineSpacing === 'comfort' ||
          parsed.lineSpacing === 'airy'
            ? parsed.lineSpacing
            : DEFAULT_PREFS.lineSpacing,
        width:
          parsed.width === 'comfort' || parsed.width === 'wide' || parsed.width === 'full'
            ? parsed.width
            : DEFAULT_PREFS.width,
        paperTone:
          parsed.paperTone === 'auto' ||
          parsed.paperTone === 'paper' ||
          parsed.paperTone === 'navy'
            ? parsed.paperTone
            : DEFAULT_PREFS.paperTone,
        tocOpenDesktop:
          typeof parsed.tocOpenDesktop === 'boolean'
            ? parsed.tocOpenDesktop
            : DEFAULT_PREFS.tocOpenDesktop,
      };
    }
    const legacySize = window.localStorage.getItem('rahhala:reader_font_size');
    if (
      legacySize === 'sm' ||
      legacySize === 'md' ||
      legacySize === 'lg' ||
      legacySize === 'xl'
    ) {
      return { ...DEFAULT_PREFS, fontSize: legacySize };
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_PREFS;
}

const FONT_OPTIONS: Array<{
  id: ReaderFontFamily;
  label: string;
  cssFont: string;
  note: string;
}> = [
  {
    id: 'plex',
    label: 'IBM Plex',
    cssFont: "'IBM Plex Sans Arabic', sans-serif",
    note: 'حديث وواضح',
  },
  {
    id: 'naskh',
    label: 'نسخ',
    cssFont: "'Noto Naskh Arabic', serif",
    note: 'مريح للكتب',
  },
  {
    id: 'amiri',
    label: 'أميري',
    cssFont: "'Amiri', serif",
    note: 'تراثي وأزهري',
  },
  {
    id: 'cairo',
    label: 'كايرو',
    cssFont: "'Cairo', sans-serif",
    note: 'خط المنصة',
  },
];

const WIDTH_OPTIONS: Array<{ id: ReaderWidth; label: string }> = [
  { id: 'comfort', label: 'مريح' },
  { id: 'wide', label: 'واسع' },
  { id: 'full', label: 'كامل' },
];

const LINE_SPACING_OPTIONS: Array<{ id: ReaderLineSpacing; label: string }> = [
  { id: 'compact', label: 'مضغوط' },
  { id: 'comfort', label: 'مريح' },
  { id: 'airy', label: 'واسع' },
];

const TONE_OPTIONS: Array<{
  id: ReaderPaperTone;
  label: string;
  swatch: string;
  ring: string;
}> = [
  { id: 'auto', label: 'تلقائي', swatch: 'linear-gradient(135deg, #F2F8FD 50%, #0B203D 50%)', ring: 'border-[var(--accent)]' },
  { id: 'paper', label: 'ورقي دافئ', swatch: '#F8F3E8', ring: 'border-[#C9B591]' },
  { id: 'navy', label: 'كحلي هادئ', swatch: '#0D1B2E', ring: 'border-[#3E6494]' },
];

const WIDTH_CLASS: Record<ReaderWidth, string> = {
  comfort: 'max-w-[74ch]',
  wide: 'max-w-[100ch]',
  full: 'max-w-none',
};

export interface ProfessionalReaderProps {
  doc: StudyDocumentRecord | null;
  docTypeLabels: Record<StudyDocType, string>;
  loading: boolean;
  pdfUrl: string | null;
  orderedDocs: StudyDocumentRecord[];
  readerIndex: number;
  prevDoc: StudyDocumentRecord | null;
  nextDoc: StudyDocumentRecord | null;
  onClose: () => void;
  onOpenDoc: (doc: StudyDocumentRecord) => void;
  onToggleBookmark: (doc: StudyDocumentRecord) => void;
  onToggleComplete: (doc: StudyDocumentRecord) => void;
  onCompleteAndNext: () => void;
  onDownloadPdf: (assetId: string) => void;
  onToast: (msg: string, isError?: boolean) => void;
}

export function ProfessionalReader({
  doc,
  docTypeLabels,
  loading,
  pdfUrl,
  orderedDocs,
  readerIndex,
  prevDoc,
  nextDoc,
  onClose,
  onOpenDoc,
  onToggleBookmark,
  onToggleComplete,
  onCompleteAndNext,
  onDownloadPdf,
  onToast,
}: ProfessionalReaderProps) {
  const [prefs, setPrefs] = useState<ReaderPrefs>(loadInitialPrefs);
  const [fullscreen, setFullscreen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [mobileTocOpen, setMobileTocOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);
  const [scrollPct, setScrollPct] = useState(0);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [activeHeadingId, setActiveHeadingId] = useState<string | null>(null);
  const [copiedText, setCopiedText] = useState(false);

  const bodyRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const settingsWrapRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);

  // Persist reader preferences safely
  useEffect(() => {
    try {
      window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // ignore storage errors
    }
  }, [prefs]);

  const updatePref = useCallback(<K extends keyof ReaderPrefs>(key: K, val: ReaderPrefs[K]) => {
    setPrefs((prev) => ({ ...prev, [key]: val }));
  }, []);

  const isMarkdown = doc?.format === 'markdown';
  const markdownBody = isMarkdown ? doc?.markdownBody || '' : '';

  const wordCount = useMemo(() => {
    if (!markdownBody.trim()) return 0;
    return markdownBody.trim().split(/\s+/).filter(Boolean).length;
  }, [markdownBody]);

  const estimatedMinutes = useMemo(() => {
    if (wordCount === 0) return 0;
    return Math.max(1, Math.round(wordCount / 180));
  }, [wordCount]);

  const remainingMinutes = useMemo(() => {
    if (estimatedMinutes <= 0) return 0;
    if (scrollPct >= 97) return 0;
    return Math.max(1, Math.ceil((estimatedMinutes * (100 - scrollPct)) / 100));
  }, [estimatedMinutes, scrollPct]);

  const toc = useMemo(
    () => (isMarkdown && markdownBody ? extractTocHeadings(markdownBody) : []),
    [isMarkdown, markdownBody]
  );

  const startsWithH1 = useMemo(() => {
    if (!markdownBody) return false;
    const firstNonEmpty = markdownBody.replace(/\r\n/g, '\n').split('\n').find((l) => l.trim() !== '');
    return Boolean(firstNonEmpty && /^#\s+/.test(firstNonEmpty.trim()));
  }, [markdownBody]);

  const hasToc = toc.length >= 2;

  const matchCount = useMemo(
    () => (searchOpen && isMarkdown && searchQuery.trim() ? countReaderMatches(markdownBody, searchQuery) : 0),
    [searchOpen, isMarkdown, markdownBody, searchQuery]
  );

  // Reset per-document transient UI state whenever the active document changes
  useEffect(() => {
    setScrollPct(0);
    setShowScrollTop(false);
    setCopiedText(false);
    setMobileTocOpen(false);
    setActiveHeadingId(toc[0]?.id ?? null);
    setActiveMatchIdx(0);
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [doc?.id, loading]); // eslint-disable-line react-hooks/exhaustive-deps

  // Reset active match index when query changes
  useEffect(() => {
    setActiveMatchIdx(0);
  }, [searchQuery]);

  // Smoothly scroll to the active search match
  useEffect(() => {
    if (!searchOpen || matchCount === 0 || !bodyRef.current) return;
    const target = bodyRef.current.querySelector<HTMLElement>(
      `[data-reader-match-idx="${activeMatchIdx}"]`
    );
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [searchOpen, searchQuery, activeMatchIdx, matchCount]);

  // Focus search input when opening search strip
  useEffect(() => {
    if (searchOpen) {
      const id = window.setTimeout(() => searchInputRef.current?.focus(), 40);
      return () => window.clearTimeout(id);
    }
  }, [searchOpen]);

  // Close settings popover on outside click
  useEffect(() => {
    if (!settingsOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (settingsWrapRef.current && !settingsWrapRef.current.contains(e.target as Node)) {
        setSettingsOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [settingsOpen]);

  const computeScrollMetrics = useCallback(() => {
    const el = bodyRef.current;
    if (!el) return;
    const max = el.scrollHeight - el.clientHeight;
    const pct = max > 0 ? Math.min(100, Math.round((el.scrollTop / max) * 100)) : 100;
    setScrollPct(pct);
    setShowScrollTop(el.scrollTop > 420);

    if (hasToc) {
      const containerTop = el.getBoundingClientRect().top;
      let currentId: string | null = toc[0]?.id ?? null;
      for (const h of toc) {
        const node = el.querySelector<HTMLElement>(`#${h.id}`);
        if (!node) continue;
        const offset = node.getBoundingClientRect().top - containerTop;
        if (offset <= 120) {
          currentId = h.id;
        } else {
          break;
        }
      }
      setActiveHeadingId(currentId);
    }
  }, [hasToc, toc]);

  const handleScroll = useCallback(() => {
    if (rafRef.current !== null) return;
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      computeScrollMetrics();
    });
  }, [computeScrollMetrics]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const jumpToHeading = useCallback((id: string) => {
    const el = bodyRef.current;
    if (!el) return;
    const target = el.querySelector<HTMLElement>(`#${id}`);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setActiveHeadingId(id);
    }
    setMobileTocOpen(false);
  }, []);

  const handleCopyText = useCallback(async () => {
    if (!markdownBody) return;
    try {
      await navigator.clipboard.writeText(markdownBody);
      setCopiedText(true);
      onToast('تم نسخ نص المستند');
      window.setTimeout(() => setCopiedText(false), 2000);
    } catch {
      onToast('تعذر النسخ التلقائي', true);
    }
  }, [markdownBody, onToast]);

  const toggleToc = useCallback(() => {
    if (window.innerWidth >= 1024) {
      updatePref('tocOpenDesktop', !prefs.tocOpenDesktop);
    } else {
      setMobileTocOpen((v) => !v);
    }
  }, [prefs.tocOpenDesktop, updatePref]);

  const stepMatch = useCallback(
    (delta: 1 | -1) => {
      if (matchCount === 0) return;
      setActiveMatchIdx((prev) => (prev + delta + matchCount) % matchCount);
    },
    [matchCount]
  );

  // Layered keyboard shortcuts inside reader
  useEffect(() => {
    if (!doc) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const inInput = tag === 'input' || tag === 'textarea' || tag === 'select';

      if (e.key === 'Escape') {
        if (searchOpen) {
          setSearchOpen(false);
          setSearchQuery('');
        } else if (settingsOpen) {
          setSettingsOpen(false);
        } else if (mobileTocOpen) {
          setMobileTocOpen(false);
        } else {
          onClose();
        }
        return;
      }

      if (inInput) return;

      if (e.key === '/' && isMarkdown) {
        e.preventDefault();
        setSearchOpen(true);
      } else if (e.key === 'f' || e.key === 'F' || e.key === 'ب') {
        setFullscreen((v) => !v);
      } else if ((e.key === 't' || e.key === 'T' || e.key === 'ف') && hasToc) {
        toggleToc();
      } else if (e.key === 'ArrowLeft' && nextDoc) {
        onOpenDoc(nextDoc);
      } else if (e.key === 'ArrowRight' && prevDoc) {
        onOpenDoc(prevDoc);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    doc,
    isMarkdown,
    hasToc,
    searchOpen,
    settingsOpen,
    mobileTocOpen,
    nextDoc,
    prevDoc,
    onClose,
    onOpenDoc,
    toggleToc,
  ]);

  const toneClass =
    prefs.paperTone === 'paper'
      ? 'reader-tone-paper'
      : prefs.paperTone === 'navy'
      ? 'reader-tone-navy'
      : 'reader-tone-auto';

  const fontClass = `reader-font-${prefs.fontFamily}`;

  const renderTocList = () => (
    <nav aria-label="فهرس المحتويات" className="flex-1 overflow-y-auto rahhala-scroll p-3 space-y-0.5">
      {toc.map((h) => {
        const isActive = activeHeadingId === h.id;
        const indentClass =
          h.level <= 1
            ? 'pr-2.5 font-bold text-[13px]'
            : h.level === 2
            ? 'pr-3 font-semibold text-[13px]'
            : h.level === 3
            ? 'pr-6 text-[12.5px]'
            : 'pr-9 text-[12px]';
        return (
          <button
            key={h.id}
            type="button"
            onClick={() => jumpToHeading(h.id)}
            className={`reader-meta-pill w-full text-right rounded-xl py-2 pl-2.5 leading-snug transition-colors flex items-start gap-2 ${indentClass} ${
              isActive
                ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-bold'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]'
            }`}
          >
            <span
              className={`mt-1.5 w-1.5 h-1.5 rounded-full shrink-0 transition-opacity ${
                isActive ? 'bg-[var(--accent)] opacity-100' : 'bg-[var(--divider)] opacity-70'
              }`}
              aria-hidden="true"
            />
            <span className="line-clamp-2">{h.text}</span>
          </button>
        );
      })}
    </nav>
  );

  return (
    <AnimatePresence>
      {doc && (
        <motion.div
          key="professional-reader-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className={`fixed inset-0 z-50 flex items-center justify-center bg-black/78 sm:bg-black/70 sm:backdrop-blur-sm ${
            fullscreen ? 'p-0' : 'p-0 sm:p-3 lg:p-4'
          }`}
          role="dialog"
          aria-modal="true"
          aria-label={doc.title}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.985, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.985, y: 8 }}
            transition={{ type: 'spring', stiffness: 380, damping: 32 }}
            className={`rahhala-reader-shell ${toneClass} relative w-full bg-[var(--bg-card)] text-[var(--text-primary)] border-[var(--divider)] shadow-2xl flex flex-col overflow-hidden ${
              fullscreen
                ? 'h-dvh max-w-none rounded-none border-0'
                : 'h-dvh rounded-none border-0 sm:h-[94vh] sm:w-[96vw] sm:max-w-[1520px] sm:rounded-3xl sm:border'
            }`}
          >
            {/* Top Toolbar */}
            <header className="relative z-20 px-3 sm:px-5 lg:px-6 py-2.5 sm:py-3 border-b border-[var(--divider)] bg-[var(--bg-elevated)] flex items-center justify-between gap-2 shrink-0">
              {/* Right side: TOC toggle + badge + title + reading meta */}
              <div className="flex items-center gap-2 min-w-0 flex-1">
                {isMarkdown && hasToc && (
                  <button
                    type="button"
                    onClick={toggleToc}
                    title="فهرس المحتويات (T)"
                    aria-label="فهرس المحتويات"
                    className={`min-h-[36px] min-w-[36px] px-2.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 shrink-0 transition-colors ${
                      (prefs.tocOpenDesktop || mobileTocOpen)
                        ? 'bg-[var(--accent-soft)] border-[var(--accent)]/50 text-[var(--accent)]'
                        : 'bg-[var(--bg-surface)] border-[var(--divider)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <List className="w-4 h-4" weight="bold" />
                    <span className="hidden md:inline reader-meta-pill">الفهرس</span>
                  </button>
                )}

                <span className="reader-meta-pill hidden sm:inline-flex text-[11px] px-2.5 py-1 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] font-bold shrink-0">
                  {docTypeLabels[doc.docType]}
                </span>

                <div className="min-w-0 flex-1">
                  <h2 className="reader-meta-pill text-sm sm:text-[15px] font-bold text-[var(--text-primary)] truncate leading-tight">
                    {doc.title}
                  </h2>
                  {isMarkdown && estimatedMinutes > 0 && (
                    <p className="reader-meta-pill text-[11px] text-[var(--text-secondary)] flex items-center gap-1.5 mt-0.5 tabular-nums truncate">
                      <Clock className="w-3 h-3 shrink-0" />
                      <span>~{estimatedMinutes} د</span>
                      {scrollPct > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[var(--accent)] font-bold">{scrollPct}%</span>
                          {remainingMinutes > 0 && (
                            <span className="hidden sm:inline">· متبقي ~{remainingMinutes} د</span>
                          )}
                        </>
                      )}
                    </p>
                  )}
                </div>
              </div>

              {/* Left side: Search + Aa settings + Copy + Fullscreen + Bookmark + Complete + Close */}
              <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                {isMarkdown && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setSearchOpen((v) => {
                          if (v) setSearchQuery('');
                          return !v;
                        });
                      }}
                      title="بحث داخل المستند (/)"
                      aria-label="بحث داخل المستند"
                      className={`min-h-[36px] min-w-[36px] rounded-xl border flex items-center justify-center transition-colors ${
                        searchOpen
                          ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                          : 'bg-[var(--bg-surface)] border-[var(--divider)] text-[var(--text-secondary)] hover:text-[var(--accent)]'
                      }`}
                    >
                      <MagnifyingGlass className="w-4 h-4" weight="bold" />
                    </button>

                    {/* Typography & Paper Settings Popover */}
                    <div ref={settingsWrapRef} className="relative">
                      <button
                        type="button"
                        onClick={() => setSettingsOpen((v) => !v)}
                        title="إعدادات الخط والعرض"
                        aria-label="إعدادات الخط والعرض"
                        className={`min-h-[36px] px-2.5 rounded-xl border text-xs font-bold flex items-center gap-1 transition-colors ${
                          settingsOpen
                            ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                            : 'bg-[var(--bg-surface)] border-[var(--divider)] text-[var(--text-primary)] hover:border-[var(--accent)]'
                        }`}
                      >
                        <TextAa className="w-4 h-4" weight="bold" />
                        <span className="hidden md:inline reader-meta-pill">المظهر</span>
                      </button>

                      <AnimatePresence>
                        {settingsOpen && (
                          <motion.div
                            initial={{ opacity: 0, y: 6, scale: 0.97 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, y: 4, scale: 0.97 }}
                            transition={{ duration: 0.14 }}
                            className="reader-meta-pill fixed sm:absolute top-[58px] sm:top-[calc(100%+10px)] left-3 right-3 sm:right-auto sm:left-0 sm:w-[320px] z-40 rounded-2xl bg-[var(--bg-elevated)] border border-[var(--divider)] shadow-2xl p-4 space-y-4"
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-bold text-[var(--text-primary)]">
                                إعدادات القراءة
                              </span>
                              <button
                                type="button"
                                onClick={() => setPrefs((p) => ({ ...DEFAULT_PREFS, tocOpenDesktop: p.tocOpenDesktop }))}
                                className="text-[11px] font-bold text-[var(--text-secondary)] hover:text-[var(--accent)] flex items-center gap-1"
                              >
                                <ArrowCounterClockwise className="w-3.5 h-3.5" />
                                <span>افتراضي</span>
                              </button>
                            </div>

                            {/* Font family */}
                            <div className="space-y-1.5">
                              <p className="text-[11px] font-bold text-[var(--text-secondary)]">نوع الخط</p>
                              <div className="grid grid-cols-2 gap-1.5">
                                {FONT_OPTIONS.map((f) => {
                                  const active = prefs.fontFamily === f.id;
                                  return (
                                    <button
                                      key={f.id}
                                      type="button"
                                      onClick={() => updatePref('fontFamily', f.id)}
                                      style={{ fontFamily: f.cssFont }}
                                      className={`rounded-xl px-3 py-2 text-right border transition-colors ${
                                        active
                                          ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)]'
                                          : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--divider)] hover:border-[var(--accent)]'
                                      }`}
                                    >
                                      <div className="text-sm font-bold leading-tight">{f.label}</div>
                                      <div className={`text-[10px] mt-0.5 ${active ? 'opacity-85' : 'text-[var(--text-secondary)]'}`}>
                                        {f.note}
                                      </div>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            {/* Font size */}
                            <div className="space-y-1.5">
                              <p className="text-[11px] font-bold text-[var(--text-secondary)]">حجم الخط</p>
                              <div className="grid grid-cols-4 gap-1 bg-[var(--bg-surface)] border border-[var(--divider)] rounded-xl p-1">
                                {(['sm', 'md', 'lg', 'xl'] as const).map((sz) => (
                                  <button
                                    key={sz}
                                    type="button"
                                    onClick={() => updatePref('fontSize', sz)}
                                    className={`min-h-[34px] rounded-lg text-xs font-bold transition-colors ${
                                      prefs.fontSize === sz
                                        ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                                    }`}
                                  >
                                    {sz === 'sm' ? 'أ-' : sz === 'md' ? 'أ' : sz === 'lg' ? 'أ+' : 'أ++'}
                                  </button>
                                ))}
                              </div>
                            </div>

                            {/* Line spacing */}
                            <div className="space-y-1.5">
                              <p className="text-[11px] font-bold text-[var(--text-secondary)]">تباعد الأسطر</p>
                              <div className="grid grid-cols-3 gap-1 bg-[var(--bg-surface)] border border-[var(--divider)] rounded-xl p-1">
                                {LINE_SPACING_OPTIONS.map((opt) => (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => updatePref('lineSpacing', opt.id)}
                                    className={`min-h-[32px] rounded-lg text-xs font-bold transition-colors ${
                                      prefs.lineSpacing === opt.id
                                        ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                ))}
                              </div>
                            </div>

                            {/* Reading width (desktop/tablet) */}
                            <div className="hidden sm:block space-y-1.5">
                              <p className="text-[11px] font-bold text-[var(--text-secondary)]">عرض صفحة القراءة</p>
                              <div className="grid grid-cols-3 gap-1 bg-[var(--bg-surface)] border border-[var(--divider)] rounded-xl p-1">
                                {WIDTH_OPTIONS.map((opt) => (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => updatePref('width', opt.id)}
                                    className={`min-h-[32px] rounded-lg text-xs font-bold transition-colors ${
                                      prefs.width === opt.id
                                        ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                ))}
                              </div>
                            </div>

                            {/* Reader-scoped paper tone */}
                            <div className="space-y-1.5">
                              <p className="text-[11px] font-bold text-[var(--text-secondary)]">لون الورقة (داخل القارئ)</p>
                              <div className="grid grid-cols-3 gap-1.5">
                                {TONE_OPTIONS.map((t) => {
                                  const active = prefs.paperTone === t.id;
                                  return (
                                    <button
                                      key={t.id}
                                      type="button"
                                      onClick={() => updatePref('paperTone', t.id)}
                                      className={`rounded-xl px-2 py-2 border flex flex-col items-center gap-1.5 transition-colors ${
                                        active
                                          ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                                          : 'bg-[var(--bg-surface)] border-[var(--divider)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                                      }`}
                                    >
                                      <span
                                        className={`w-6 h-6 rounded-full border-2 ${t.ring}`}
                                        style={{ background: t.swatch }}
                                        aria-hidden="true"
                                      />
                                      <span className="text-[11px] font-bold whitespace-nowrap">{t.label}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>

                    <button
                      type="button"
                      onClick={handleCopyText}
                      title="نسخ النص"
                      aria-label="نسخ النص"
                      className="hidden sm:flex min-h-[36px] min-w-[36px] rounded-xl bg-[var(--bg-surface)] border border-[var(--divider)] text-[var(--text-secondary)] hover:text-[var(--accent)] items-center justify-center"
                    >
                      {copiedText ? (
                        <Checks className="w-4 h-4 text-[var(--success)]" weight="bold" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => setFullscreen((v) => !v)}
                  title={fullscreen ? 'تصغير النافذة (F)' : 'ملء الشاشة (F)'}
                  aria-label={fullscreen ? 'تصغير النافذة' : 'ملء الشاشة'}
                  className="hidden sm:flex min-h-[36px] min-w-[36px] rounded-xl bg-[var(--bg-surface)] border border-[var(--divider)] text-[var(--text-secondary)] hover:text-[var(--accent)] items-center justify-center"
                >
                  {fullscreen ? <ArrowsIn className="w-4 h-4" /> : <ArrowsOut className="w-4 h-4" />}
                </button>

                <button
                  type="button"
                  onClick={() => onToggleBookmark(doc)}
                  title={doc.bookmarkedByMe ? 'إزالة من المحفوظات' : 'حفظ للمراجعة'}
                  aria-label={doc.bookmarkedByMe ? 'إزالة من المحفوظات' : 'حفظ للمراجعة'}
                  className={`hidden sm:flex min-h-[36px] min-w-[36px] sm:px-2.5 rounded-xl text-xs font-bold items-center justify-center gap-1 border transition-colors ${
                    doc.bookmarkedByMe
                      ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                      : 'bg-[var(--bg-surface)] border-[var(--divider)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <BookmarkSimple
                    className="w-4 h-4"
                    weight={doc.bookmarkedByMe ? 'fill' : 'regular'}
                  />
                  <span className="hidden xl:inline reader-meta-pill">
                    {doc.bookmarkedByMe ? 'محفوظ' : 'حفظ'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleComplete(doc)}
                  title={doc.readCompletedByMe ? 'إلغاء علامة الإتمام' : 'تحديد كمُكتمل'}
                  aria-label={doc.readCompletedByMe ? 'إلغاء علامة الإتمام' : 'تحديد كمُكتمل'}
                  className={`hidden sm:flex min-h-[36px] min-w-[36px] sm:px-2.5 rounded-xl text-xs font-bold items-center justify-center gap-1 border transition-colors ${
                    doc.readCompletedByMe
                      ? 'bg-[var(--success-soft)] border-[var(--success)] text-[var(--success)]'
                      : 'bg-[var(--bg-surface)] border-[var(--divider)] text-[var(--text-primary)] hover:border-[var(--accent)]'
                  }`}
                >
                  <Icons.Check className="w-4 h-4" />
                  <span className="hidden xl:inline reader-meta-pill">
                    {doc.readCompletedByMe ? 'مُكتمل' : 'إتمام'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={onClose}
                  title="إغلاق القارئ (Esc)"
                  aria-label="إغلاق القارئ"
                  className="min-h-[36px] min-w-[36px] rounded-xl bg-[var(--bg-surface)] border border-[var(--divider)] flex items-center justify-center text-[var(--text-primary)] hover:border-[var(--accent)]"
                >
                  <Icons.X className="w-4 h-4" />
                </button>
              </div>
            </header>

            {/* Expandable In-Document Search Bar */}
            <AnimatePresence initial={false}>
              {searchOpen && isMarkdown && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.16 }}
                  className="overflow-hidden border-b border-[var(--divider)] bg-[var(--bg-surface)] shrink-0"
                >
                  <div className="px-3 sm:px-6 py-2 flex items-center gap-2">
                    <MagnifyingGlass className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          stepMatch(e.shiftKey ? -1 : 1);
                        }
                      }}
                      placeholder="ابحث داخل المستند (يتجاهل التشكيل والهمزات)..."
                      className="flex-1 min-w-0 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 outline-none py-1"
                    />
                    {searchQuery.trim() && (
                      <span className="reader-meta-pill text-xs font-bold text-[var(--text-secondary)] tabular-nums shrink-0">
                        {matchCount > 0 ? `${activeMatchIdx + 1} / ${matchCount}` : 'لا نتائج'}
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={matchCount === 0}
                      onClick={() => stepMatch(-1)}
                      aria-label="النتيجة السابقة"
                      className="min-h-[30px] min-w-[30px] rounded-lg border border-[var(--divider)] bg-[var(--bg-card)] flex items-center justify-center text-[var(--text-primary)] disabled:opacity-35"
                    >
                      <CaretUp className="w-3.5 h-3.5" weight="bold" />
                    </button>
                    <button
                      type="button"
                      disabled={matchCount === 0}
                      onClick={() => stepMatch(1)}
                      aria-label="النتيجة التالية"
                      className="min-h-[30px] min-w-[30px] rounded-lg border border-[var(--divider)] bg-[var(--bg-card)] flex items-center justify-center text-[var(--text-primary)] disabled:opacity-35"
                    >
                      <CaretDown className="w-3.5 h-3.5" weight="bold" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSearchOpen(false);
                        setSearchQuery('');
                      }}
                      aria-label="إغلاق البحث"
                      className="min-h-[30px] min-w-[30px] rounded-lg hover:bg-[var(--bg-card)] flex items-center justify-center text-[var(--text-secondary)]"
                    >
                      <Icons.X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Live Reading Progress Bar */}
            {isMarkdown && (
              <div className="h-[3px] w-full bg-[var(--bg-surface)] shrink-0 overflow-hidden">
                <div
                  className="h-full bg-[var(--accent)] transition-[width] duration-150 ease-out"
                  style={{ width: `${scrollPct}%` }}
                />
              </div>
            )}

            {/* Main Workspace: Sticky TOC Sidebar (Desktop) + Reading Pane */}
            <div className="relative flex-1 min-h-0 flex overflow-hidden">
              {/* Desktop Sticky TOC Sidebar (RTL Right Side) */}
              {isMarkdown && hasToc && prefs.tocOpenDesktop && (
                <aside className="hidden lg:flex flex-col w-64 xl:w-72 shrink-0 border-l border-[var(--divider)] bg-[var(--bg-elevated)]/70">
                  <div className="px-4 py-3 border-b border-[var(--divider)] flex items-center justify-between">
                    <span className="reader-meta-pill text-xs font-bold text-[var(--text-primary)]">
                      فهرس المستند
                    </span>
                    <span className="reader-meta-pill text-[11px] font-bold text-[var(--text-secondary)] tabular-nums">
                      {toc.length} قسم
                    </span>
                  </div>
                  {renderTocList()}
                  {estimatedMinutes > 0 && (
                    <div className="px-4 py-3 border-t border-[var(--divider)] space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] reader-meta-pill text-[var(--text-secondary)] tabular-nums">
                        <span>تقدم القراءة</span>
                        <span className="font-bold text-[var(--accent)]">{scrollPct}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[var(--bg-surface)] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-150"
                          style={{ width: `${scrollPct}%` }}
                        />
                      </div>
                    </div>
                  )}
                </aside>
              )}

              {/* Mobile Slide-Over TOC Drawer */}
              <AnimatePresence>
                {isMarkdown && hasToc && mobileTocOpen && (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.16 }}
                    className="lg:hidden fixed inset-0 z-30 bg-black/45 flex justify-start"
                    onClick={(e) => {
                      if (e.target === e.currentTarget) setMobileTocOpen(false);
                    }}
                  >
                    <motion.aside
                      initial={{ x: '100%' }}
                      animate={{ x: 0 }}
                      exit={{ x: '100%' }}
                      transition={{ type: 'spring', stiffness: 360, damping: 32 }}
                      className="w-[82vw] max-w-[320px] h-full bg-[var(--bg-elevated)] border-l border-[var(--divider)] shadow-2xl flex flex-col"
                    >
                      <div className="px-4 py-3.5 border-b border-[var(--divider)] flex items-center justify-between">
                        <span className="reader-meta-pill text-sm font-bold text-[var(--text-primary)]">
                          فهرس المستند ({toc.length})
                        </span>
                        <button
                          type="button"
                          onClick={() => setMobileTocOpen(false)}
                          aria-label="إغلاق الفهرس"
                          className="min-h-[34px] min-w-[34px] rounded-xl bg-[var(--bg-surface)] border border-[var(--divider)] flex items-center justify-center"
                        >
                          <Icons.X className="w-4 h-4" />
                        </button>
                      </div>
                      {renderTocList()}
                    </motion.aside>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Scrollable Reading Surface over static zero-cost paper texture */}
              <div className="relative flex-1 min-w-0 overflow-hidden flex flex-col">
                <div aria-hidden="true" className="rahhala-reader-paper-layer" />
                <div
                  ref={bodyRef}
                  onScroll={handleScroll}
                  className="relative z-10 flex-1 min-w-0 overflow-y-auto rahhala-scroll"
                >
                {loading ? (
                  <div className="py-24 text-center reader-meta-pill text-sm text-[var(--text-secondary)]">
                    جارٍ تحميل المحتوى...
                  </div>
                ) : isMarkdown ? (
                  <div className="px-4 sm:px-8 md:px-12 lg:px-14 xl:px-16 py-6 sm:py-9 lg:py-11">
                    <article
                      className={`rahhala-reader-prose ${fontClass} ${WIDTH_CLASS[prefs.width]} mx-auto pb-16`}
                    >
                      {/* Clean Editorial Document Header (skips duplicate H1 if markdown already starts with one) */}
                      <div className={startsWithH1 ? 'mb-3' : 'mb-8 pb-6 border-b border-[var(--divider)]'}>
                        <div className="reader-meta-pill flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
                          <span className="px-2.5 py-0.5 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] font-bold">
                            {docTypeLabels[doc.docType]}
                          </span>
                          {wordCount > 0 && (
                            <span className="tabular-nums">{wordCount.toLocaleString('ar-EG')} كلمة</span>
                          )}
                          {estimatedMinutes > 0 && (
                            <span className="tabular-nums">· ~{estimatedMinutes} د قراءة</span>
                          )}
                        </div>
                        {!startsWithH1 && (
                          <>
                            <h1 className="mt-3 mb-0 text-2xl sm:text-3xl font-bold text-[var(--text-primary)] leading-[1.48]">
                              {doc.title}
                            </h1>
                            {doc.description && (
                              <p className="mt-3 mb-0 text-[0.95em] text-[var(--text-secondary)] leading-relaxed">
                                {doc.description}
                              </p>
                            )}
                          </>
                        )}
                      </div>

                      <MarkdownRenderer
                        content={markdownBody}
                        fontSize={prefs.fontSize}
                        fontFamily={prefs.fontFamily}
                        lineSpacing={prefs.lineSpacing}
                        searchQuery={searchOpen ? searchQuery : ''}
                        activeMatchIdx={activeMatchIdx}
                      />
                    </article>
                  </div>
                ) : doc.format === 'pdf' && doc.assetId ? (
                  <div className="h-full flex flex-col gap-3 p-4 sm:p-6">
                    <div className="flex items-center justify-between gap-2">
                      <span className="reader-meta-pill text-xs sm:text-sm font-bold text-[var(--text-secondary)] truncate">
                        {doc.assetFilename || 'ملف PDF محمي'}
                      </span>
                      <button
                        type="button"
                        onClick={() => onDownloadPdf(doc.assetId!)}
                        className="reader-meta-pill min-h-[38px] px-4 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-bold flex items-center gap-1.5"
                      >
                        <Icons.Download className="w-4 h-4" />
                        <span>تحميل PDF</span>
                      </button>
                    </div>
                    {pdfUrl && (
                      <iframe
                        src={pdfUrl}
                        title={doc.title}
                        className="w-full flex-1 min-h-[72vh] rounded-2xl border border-[var(--divider)] bg-white"
                      />
                    )}
                  </div>
                ) : doc.externalUrl ? (
                  <div className="py-20 px-6 text-center space-y-5 max-w-lg mx-auto">
                    <h1 className="reader-meta-pill text-xl font-bold text-[var(--text-primary)] leading-relaxed">
                      {doc.title}
                    </h1>
                    {doc.description && (
                      <p className="reader-meta-pill text-sm sm:text-base text-[var(--text-secondary)] leading-8">
                        {doc.description}
                      </p>
                    )}
                    <a
                      href={doc.externalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="reader-meta-pill inline-flex min-h-[46px] px-6 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-sm font-bold items-center gap-2"
                    >
                      <Icons.Link className="w-4 h-4" />
                      <span>فتح المرجع</span>
                    </a>
                  </div>
                ) : null}
                </div>
              </div>

              {/* Floating Scroll-to-Top Button */}
              <AnimatePresence>
                {isMarkdown && showScrollTop && (
                  <motion.button
                    initial={{ opacity: 0, scale: 0.85, y: 8 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.85, y: 8 }}
                    transition={{ duration: 0.16 }}
                    type="button"
                    onClick={() => bodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
                    title="العودة للأعلى"
                    aria-label="العودة للأعلى"
                    className="absolute bottom-4 left-4 z-20 w-10 h-10 rounded-full bg-[var(--bg-elevated)] border border-[var(--divider)] shadow-lg text-[var(--accent)] hover:border-[var(--accent)] flex items-center justify-center"
                  >
                    <ArrowUp className="w-4 h-4" weight="bold" />
                  </motion.button>
                )}
              </AnimatePresence>
            </div>

            {/* Bottom Navigation Footer */}
            {orderedDocs.length > 0 && (
              <footer className="reader-meta-pill px-3 sm:px-6 py-2.5 sm:py-3 border-t border-[var(--divider)] bg-[var(--bg-elevated)] flex items-center justify-between gap-2 shrink-0">
                <button
                  type="button"
                  disabled={!prevDoc}
                  title={prevDoc ? `السابق: ${prevDoc.title}` : undefined}
                  onClick={() => prevDoc && onOpenDoc(prevDoc)}
                  className="min-h-[38px] px-3 sm:px-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--divider)] text-xs font-bold text-[var(--text-primary)] hover:border-[var(--accent)] disabled:opacity-35 flex items-center gap-1.5 max-w-[34%]"
                >
                  <CaretRight className="w-4 h-4 shrink-0" weight="bold" />
                  <span className="hidden sm:inline truncate">
                    {prevDoc ? prevDoc.title : 'السابق'}
                  </span>
                </button>

                <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => onToggleBookmark(doc)}
                    aria-label={doc.bookmarkedByMe ? 'إزالة من المحفوظات' : 'حفظ للمراجعة'}
                    className={`sm:hidden min-h-[38px] min-w-[38px] rounded-xl border flex items-center justify-center transition-colors ${
                      doc.bookmarkedByMe
                        ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                        : 'bg-[var(--bg-surface)] border-[var(--divider)] text-[var(--text-secondary)]'
                    }`}
                  >
                    <BookmarkSimple
                      className="w-4 h-4"
                      weight={doc.bookmarkedByMe ? 'fill' : 'regular'}
                    />
                  </button>
                  {readerIndex >= 0 && (
                    <span className="text-xs font-bold text-[var(--text-secondary)] tabular-nums">
                      {readerIndex + 1} / {orderedDocs.length}
                    </span>
                  )}
                  <motion.button
                    whileTap={{ scale: 0.96 }}
                    type="button"
                    onClick={onCompleteAndNext}
                    className="min-h-[38px] px-4 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-bold hover:opacity-95 flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Icons.Check className="w-3.5 h-3.5" />
                    <span>{nextDoc ? 'إتمام والتالي' : 'إتمام وإنهاء'}</span>
                  </motion.button>
                </div>

                <button
                  type="button"
                  disabled={!nextDoc}
                  title={nextDoc ? `التالي: ${nextDoc.title}` : undefined}
                  onClick={() => nextDoc && onOpenDoc(nextDoc)}
                  className="min-h-[38px] px-3 sm:px-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--divider)] text-xs font-bold text-[var(--text-primary)] hover:border-[var(--accent)] disabled:opacity-35 flex items-center gap-1.5 max-w-[34%]"
                >
                  <span className="hidden sm:inline truncate">
                    {nextDoc ? nextDoc.title : 'التالي'}
                  </span>
                  <CaretLeft className="w-4 h-4 shrink-0" weight="bold" />
                </button>
              </footer>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
