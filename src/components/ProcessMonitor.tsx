import { FolderOpen, RefreshCw, Search, ShieldAlert } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ProcessInfo } from '../types.ts';

interface ProcessMonitorProps {
  processes: ProcessInfo[];
  onRefresh: () => void;
  onOpenLocation: (path: string) => void;
  compact?: boolean;
}

export function ProcessMonitor({
  processes,
  onRefresh,
  onOpenLocation,
  compact = false,
}: ProcessMonitorProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'flagged'>('all');
  const filterWrapRef = useRef<HTMLDivElement | null>(null);
  const filterBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const flaggedCount = useMemo(
    () => processes.filter((p) => p.status === 'flagged').length,
    [processes]
  );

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
  }, [filter, flaggedCount]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return processes.filter((proc) => {
      if (filter === 'flagged' && proc.status !== 'flagged') return false;
      if (!q) return true;
      return (
        proc.name.toLowerCase().includes(q) ||
        proc.exePath.toLowerCase().includes(q) ||
        proc.commandLine.toLowerCase().includes(q) ||
        String(proc.pid).includes(q)
      );
    });
  }, [processes, query, filter]);

  const displayed = compact ? filtered.slice(0, 12) : filtered;

  return (
    <section className="flex flex-col border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0D0D0D]">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-neutral-200 dark:border-neutral-800">
        <div className="flex items-center gap-3 min-w-0">
          <h2 className="text-sm font-semibold tracking-tight text-black dark:text-white whitespace-nowrap">
            Running Processes
          </h2>
          <span className="text-xs font-mono tabular-nums text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
            {processes.length} active · {flaggedCount} flagged
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div
            ref={filterWrapRef}
            className="relative flex items-center border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0A0A0A] p-0.5 overflow-hidden"
          >
            <span
              aria-hidden="true"
              className="ve-pos-indicator pointer-events-none absolute inset-y-0.5 left-0 bg-black dark:bg-white"
            />
            <button
              ref={(el) => {
                filterBtnRefs.current['all'] = el;
              }}
              type="button"
              onClick={() => setFilter('all')}
              className={`relative z-10 px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === 'all'
                  ? 'text-white dark:text-black'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white'
              }`}
            >
              All
            </button>
            <button
              ref={(el) => {
                filterBtnRefs.current['flagged'] = el;
              }}
              type="button"
              onClick={() => setFilter('flagged')}
              className={`relative z-10 px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === 'flagged'
                  ? 'text-white dark:text-black'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white'
              }`}
            >
              Flagged ({flaggedCount})
            </button>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter PID or path..."
              className="pl-8 pr-2.5 py-1 text-xs border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0A0A0A] text-black dark:text-white placeholder:text-neutral-400 focus:outline-none focus:border-black dark:focus:border-white w-44"
            />
          </div>

          <button
            type="button"
            onClick={onRefresh}
            className="p-1.5 border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors cursor-pointer"
            title="Refresh active processes"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className={`overflow-auto ${compact ? 'max-h-[260px]' : 'max-h-[600px]'}`}>
        {displayed.length === 0 ? (
          <div className="p-6 text-center text-xs text-neutral-500 dark:text-neutral-400">
            {filter === 'flagged'
              ? 'No suspicious processes detected in real-time memory.'
              : 'No running processes match your filter.'}
          </div>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-neutral-800 text-[11px] font-medium text-neutral-500 dark:text-neutral-400 bg-neutral-50 dark:bg-[#0A0A0A]">
                <th className="py-2 px-3 font-medium">PID</th>
                <th className="py-2 px-3 font-medium">Process</th>
                <th className="py-2 px-3 font-medium">Executable Pathway</th>
                <th className="py-2 px-3 font-medium text-right">CPU</th>
                <th className="py-2 px-3 font-medium text-right">MEM</th>
                <th className="py-2 px-3 font-medium">Status</th>
                <th className="py-2 px-3 font-medium text-right">Location</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-900 text-xs">
              {displayed.map((proc) => {
                const isFlagged = proc.status === 'flagged';
                const cleanExe = proc.exePath.replace(' (deleted)', '');
                const canLocate = cleanExe.startsWith('/') || /^[A-Za-z]:\\/.test(cleanExe);

                return (
                  <tr
                    key={`${proc.pid}-${proc.name}`}
                    className={`transition-colors ${
                      isFlagged
                        ? 'bg-neutral-950 text-white dark:bg-white dark:text-black'
                        : 'hover:bg-neutral-50 dark:hover:bg-neutral-900/50 text-neutral-800 dark:text-neutral-200'
                    }`}
                  >
                    <td className="py-2 px-3 font-mono tabular-nums whitespace-nowrap">
                      {proc.pid}
                    </td>
                    <td className="py-2 px-3 font-medium whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        {isFlagged && <ShieldAlert className="w-3.5 h-3.5 shrink-0" />}
                        <span className="truncate max-w-[140px]" title={proc.commandLine}>
                          {proc.name}
                        </span>
                      </div>
                    </td>
                    <td
                      className="py-2 px-3 font-mono text-[11px] max-w-[280px] truncate"
                      title={proc.exePath || proc.commandLine}
                    >
                      {proc.exePath || proc.commandLine}
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums text-right whitespace-nowrap">
                      {proc.cpu.toFixed(1)}%
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums text-right whitespace-nowrap">
                      {proc.mem.toFixed(1)}%
                    </td>
                    <td className="py-2 px-3 font-mono text-[11px] whitespace-nowrap">
                      {isFlagged ? (
                        <span className="font-semibold tracking-wider uppercase" title={proc.flagReason}>
                          FLAGGED
                        </span>
                      ) : (
                        <span className="text-neutral-500 dark:text-neutral-400">
                          NOMINAL
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-3 text-right whitespace-nowrap">
                      {canLocate ? (
                        <button
                          type="button"
                          onClick={() => onOpenLocation(cleanExe)}
                          className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium border transition-colors cursor-pointer ${
                            isFlagged
                              ? 'border-white/40 dark:border-black/40 hover:bg-white hover:text-black dark:hover:bg-black dark:hover:text-white'
                              : 'border-neutral-200 dark:border-neutral-800 hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black'
                          }`}
                        >
                          <FolderOpen className="w-3 h-3" />
                          Open
                        </button>
                      ) : (
                        <span className="text-[11px] text-neutral-400 font-mono">
                          System
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
