'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowRight, Search, X, type LucideIcon } from 'lucide-react';
import { t } from '@/lib/i18n';
import type { Locale } from '@/lib/types';

export interface CommandPaletteAction {
  id: string;
  group: 'navigate' | 'action';
  labelHi: string;
  labelEn: string;
  hintHi?: string;
  hintEn?: string;
  keywords: string[];
  icon: LucideIcon;
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  locale: Locale;
  actions: CommandPaletteAction[];
  onClose: () => void;
}

export function CommandPalette({ open, locale, actions, onClose }: CommandPaletteProps) {
  const titleId = useId();
  const inputId = useId();
  const listboxId = useId();

  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<Array<HTMLLIElement | null>>([]);
  const openRef = useRef(open);

  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    openRef.current = open;
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
      inputRef.current?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Fallback light-dismiss for browsers without native <dialog closedby="any">
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;

    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };

    const handlePointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const handlePointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e) && dialog.open) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener('pointerdown', handlePointerDown);
    dialog.addEventListener('pointerup', handlePointerUp);
    return () => {
      dialog.removeEventListener('pointerdown', handlePointerDown);
      dialog.removeEventListener('pointerup', handlePointerUp);
    };
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter((action) => {
      const haystack = [
        action.labelHi,
        action.labelEn,
        action.hintHi ?? '',
        action.hintEn ?? '',
        ...action.keywords,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [actions, query]);

  const safeActiveIndex = filtered.length === 0 ? 0 : Math.min(activeIndex, filtered.length - 1);

  const handleClose = () => {
    setQuery('');
    setActiveIndex(0);
    if (dialogRef.current?.open) {
      dialogRef.current.close();
    }
    if (openRef.current) {
      onClose();
    }
  };

  const runAction = (action: CommandPaletteAction) => {
    setQuery('');
    setActiveIndex(0);
    onClose();
    if (dialogRef.current?.open) {
      dialogRef.current.close();
    }
    action.onSelect();
  };

  const moveSelection = (delta: number) => {
    if (filtered.length === 0) return;
    const next = (safeActiveIndex + delta + filtered.length) % filtered.length;
    setActiveIndex(next);
    optionRefs.current[next]?.scrollIntoView({ block: 'nearest' });
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      moveSelection(1);
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      moveSelection(-1);
      return;
    }
    if (e.key === 'Enter') {
      // IME-safe check for Devanagari and CJK composition confirmation
      if (e.nativeEvent.isComposing || e.keyCode === 229) {
        return;
      }
      e.preventDefault();
      const target = filtered[safeActiveIndex];
      if (target) {
        runAction(target);
      }
    }
  };

  const activeOptionId =
    filtered.length > 0 ? `${listboxId}-opt-${filtered[safeActiveIndex].id}` : undefined;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={() => {
        setQuery('');
        setActiveIndex(0);
        if (openRef.current) onClose();
      }}
      {...({ closedby: 'any' } as Record<string, string>)}
      className="m-auto mt-[12vh] w-[min(calc(100vw-2rem),34rem)] max-h-[75vh] overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-0 text-slate-900 dark:text-slate-100 shadow-2xl [overscroll-behavior:contain] backdrop:bg-slate-950/50 backdrop:backdrop-blur-[2px] backdrop:[overflow:hidden] backdrop:[overscroll-behavior:contain]"
    >
      <div className="flex max-h-[75vh] flex-col">
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 px-4 py-2.5">
          <h1 id={titleId} className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            {t(locale, 'commandPaletteTitle')}
          </h1>
          <button
            type="button"
            onClick={handleClose}
            aria-label={t(locale, 'commandPaletteClose')}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="relative flex items-center border-b border-slate-200 dark:border-slate-800 px-3 focus-within:border-[#1e3a5f] dark:focus-within:border-sky-400">
          <Search className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
          <label htmlFor={inputId} className="sr-only">
            {t(locale, 'commandPalettePlaceholder')}
          </label>
          <input
            ref={inputRef}
            id={inputId}
            type="search"
            role="combobox"
            aria-expanded={filtered.length > 0}
            aria-controls={listboxId}
            aria-autocomplete="list"
            aria-activedescendant={activeOptionId}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={handleInputKeyDown}
            placeholder={t(locale, 'commandPalettePlaceholder')}
            autoComplete="off"
            spellCheck={false}
            className="w-full rounded-md bg-transparent px-3 py-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#1e3a5f] dark:focus-visible:outline-sky-400"
          />
        </div>

        <ul
          id={listboxId}
          role="listbox"
          aria-labelledby={titleId}
          className="flex-1 overflow-y-auto p-2 space-y-1"
        >
          {filtered.length === 0 ? (
            <li
              role="presentation"
              className="px-3 py-8 text-center text-xs text-slate-500 dark:text-slate-400"
            >
              {t(locale, 'commandPaletteEmpty')}
            </li>
          ) : (
            filtered.map((action, idx) => {
              const Icon = action.icon;
              const active = idx === safeActiveIndex;
              const label = locale === 'hi' ? action.labelHi : action.labelEn;
              const hint = locale === 'hi' ? action.hintHi : action.hintEn;
              const groupLabel =
                action.group === 'navigate'
                  ? locale === 'hi' ? 'दृश्य' : 'View'
                  : locale === 'hi' ? 'क्रिया' : 'Action';

              return (
                <li
                  key={action.id}
                  ref={(el) => {
                    optionRefs.current[idx] = el;
                  }}
                  id={`${listboxId}-opt-${action.id}`}
                  role="option"
                  aria-selected={active}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => runAction(action)}
                  className={`flex cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors ${
                    active
                      ? 'bg-[#1e3a5f] text-white dark:bg-sky-500 dark:text-slate-950'
                      : 'text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        active ? 'text-white dark:text-slate-950' : 'text-[#1e3a5f] dark:text-sky-400'
                      }`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <p className="truncate font-medium">{label}</p>
                      {hint && (
                        <p
                          className={`truncate text-[11px] ${
                            active ? 'text-slate-200 dark:text-slate-800' : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {hint}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                        active
                          ? 'bg-white/20 text-white dark:bg-slate-950/15 dark:text-slate-950'
                          : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      {groupLabel}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 opacity-75" aria-hidden="true" />
                  </div>
                </li>
              );
            })
          )}
        </ul>

        <div className="flex items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 px-4 py-2 text-[11px] text-slate-500 dark:text-slate-400">
          <span>
            {locale === 'hi'
              ? '↑↓ चुनें · Enter खोलें · Esc बंद करें'
              : '↑↓ Select · Enter Open · Esc Close'}
          </span>
          <span className="font-mono">Ctrl/Cmd + K</span>
        </div>
      </div>
    </dialog>
  );
}
