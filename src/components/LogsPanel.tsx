import { FolderOpen, Trash2 } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { LogEntry } from '../types.ts';
import { formatTime } from '../utils/format.ts';

interface LogsPanelProps {
  logs: LogEntry[];
  onClear: () => void;
  onOpenLocation: (path: string) => void;
}

export function LogsPanel({ logs, onClear, onOpenLocation }: LogsPanelProps) {
  const [filter, setFilter] = useState<'all' | 'threat' | 'process' | 'action'>(
    'all'
  );
  const filterWrapRef = useRef<HTMLDivElement | null>(null);
  const filterBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useLayoutEffect(() => {
    const sync = () => {
      const wrap = filterWrapRef.current;
      const btn = filterBtnRefs.current[filter];
      if (!wrap || !btn) return;
      wrap.style.setProperty('--ve-slide-x', `${btn.offsetLeft}px`);
      wrap.style.setProperty('--ve-slide-w', `${btn.offsetWidth}px`);
    };
    sync();
    window.addEventListener('resize', sync);
    return () => window.removeEventListener('resize', sync);
  }, [filter]);

  const filtered = useMemo(() => {
    if (filter === 'all') return logs;
    return logs.filter((entry) => entry.level === filter);
  }, [logs, filter]);

  return (
    <section className="flex flex-col border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0D0D0D] h-[264px]">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-neutral-200 dark:border-neutral-800">
        <div className="flex items-center gap-3">
          <h2 className="text-sm font-semibold tracking-tight text-black dark:text-white">
            Scan & Process Logs
          </h2>
          <span className="text-xs font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
            {filtered.length} entries
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div
            ref={filterWrapRef}
            className="relative flex items-center border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0A0A0A] p-0.5 overflow-hidden"
          >
            <span
              aria-hidden="true"
              className="ve-pos-indicator pointer-events-none absolute inset-y-0.5 left-0 bg-black dark:bg-white"
            />
            {(
              [
                ['all', 'All'],
                ['threat', 'Threats'],
                ['process', 'Process'],
                ['action', 'Actions'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                ref={(el) => {
                  filterBtnRefs.current[key] = el;
                }}
                type="button"
                onClick={() => setFilter(key)}
                className={`relative z-10 px-2 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filter === key
                    ? 'text-white dark:text-black'
                    : 'text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onClear}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors cursor-pointer"
            title="Clear logs"
          >
            <Trash2 className="w-3 h-3" />
            Clear
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-900 font-mono text-[11px]">
        {filtered.length === 0 ? (
          <div className="p-6 text-center text-neutral-500 dark:text-neutral-400 font-sans text-xs">
            No log entries match the selected filter.
          </div>
        ) : (
          filtered.map((entry) => {
            const isThreat = entry.level === 'threat';
            return (
              <div
                key={entry.id}
                className={`flex items-start justify-between gap-3 px-4 py-2 ${
                  isThreat
                    ? 'bg-neutral-950 text-white dark:bg-white dark:text-black'
                    : 'text-neutral-700 dark:text-neutral-300'
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <span
                    className={`tabular-nums shrink-0 ${
                      isThreat
                        ? 'text-white/75 dark:text-black/75'
                        : 'text-neutral-400 dark:text-neutral-500'
                    }`}
                  >
                    {formatTime(entry.timestamp)}
                  </span>
                  <span
                    className={`uppercase font-semibold w-14 shrink-0 ${
                      isThreat
                        ? 'text-white dark:text-black'
                        : 'text-neutral-500 dark:text-neutral-400'
                    }`}
                  >
                    {entry.level}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="break-words">{entry.message}</div>
                    {entry.path && (
                      <div
                        className={`truncate text-[10px] mt-0.5 ${
                          isThreat
                            ? 'text-white/75 dark:text-black/75'
                            : 'text-neutral-400 dark:text-neutral-500'
                        }`}
                        title={entry.path}
                      >
                        {entry.path}
                      </div>
                    )}
                  </div>
                </div>

                {entry.path && (
                  <button
                    type="button"
                    onClick={() => onOpenLocation(entry.path!)}
                    className={`shrink-0 p-1 border transition-colors cursor-pointer ${
                      isThreat
                        ? 'border-white/35 dark:border-black/35 hover:bg-white hover:text-black dark:hover:bg-black dark:hover:text-white'
                        : 'border-neutral-200 dark:border-neutral-800 hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black'
                    }`}
                    title="Open file location"
                  >
                    <FolderOpen className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
