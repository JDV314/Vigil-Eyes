import { AlertTriangle, Power, RefreshCw, X, Zap } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { ProcessInfo } from '../types.ts';

interface CloseAppsModalProps {
  open: boolean;
  processes: ProcessInfo[];
  onRefresh: () => Promise<void>;
  onTerminatePids: (pids: number[]) => Promise<{
    terminatedCount: number;
    failedCount: number;
    error?: string;
  }>;
  onClose: () => void;
}

export function CloseAppsModal({
  open,
  processes,
  onRefresh,
  onTerminatePids,
  onClose,
}: CloseAppsModalProps) {
  const [selectedPids, setSelectedPids] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string>('');

  const closableProcesses = useMemo(() => {
    return processes.filter((p) => p.canTerminate !== false && p.pid > 1);
  }, [processes]);

  if (!open) return null;

  const allChecked =
    closableProcesses.length > 0 &&
    closableProcesses.every((p) => selectedPids.has(p.pid));

  const togglePid = (pid: number) => {
    setSelectedPids((prev) => {
      const next = new Set(prev);
      if (next.has(pid)) {
        next.delete(pid);
      } else {
        next.add(pid);
      }
      return next;
    });
  };

  const handleToggleAll = () => {
    if (allChecked) {
      setSelectedPids(new Set());
    } else {
      setSelectedPids(new Set(closableProcesses.map((p) => p.pid)));
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const handleTerminate = async (pids: number[]) => {
    if (pids.length === 0) return;
    setBusy(true);
    setStatusMsg('');
    try {
      const res = await onTerminatePids(pids);
      setSelectedPids((prev) => {
        const next = new Set(prev);
        for (const p of pids) next.delete(p);
        return next;
      });
      if (res.error) {
        setStatusMsg(res.error);
      } else if (res.failedCount > 0) {
        setStatusMsg(
          `Closed ${res.terminatedCount} app(s); ${res.failedCount} protected or restricted.`
        );
      } else {
        setStatusMsg(
          `Closed ${res.terminatedCount} running app(s) to free system resources.`
        );
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 dark:bg-black/80 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="close-apps-title"
        className="w-full max-w-2xl border border-black dark:border-white bg-white dark:bg-[#0D0D0D] text-black dark:text-white flex flex-col max-h-[85vh]"
      >
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 shrink-0">
          <div className="flex items-center gap-2.5">
            <Zap className="w-4 h-4 shrink-0" />
            <h3 id="close-apps-title" className="text-sm font-semibold">
              Maximize Scan Performance — Shut Off Running Apps
            </h3>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="p-1 text-neutral-500 hover:text-black dark:hover:text-white cursor-pointer"
            aria-label="Close popup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          <div className="p-3.5 border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#080808] flex items-start gap-2.5 text-xs">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <p className="text-neutral-700 dark:text-neutral-300 leading-relaxed">
              High-Speed Scan Mode is enabled. You can shut off background apps below to free CPU and disk bandwidth before scanning. Protected OS processes and Vigil Eyes itself are automatically shielded.
            </p>
          </div>

          {statusMsg && (
            <div className="px-3.5 py-2 border border-black dark:border-white font-mono text-xs">
              {statusMsg}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
              {closableProcesses.length} running app(s) available to close
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={refreshing || busy}
                onClick={() => void handleRefresh()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors cursor-pointer"
              >
                <RefreshCw
                  className={`w-3 h-3 ${refreshing ? 'animate-spin' : ''}`}
                />
                Refresh
              </button>
              <button
                type="button"
                disabled={closableProcesses.length === 0 || busy}
                onClick={handleToggleAll}
                className="px-2.5 py-1 text-xs font-medium border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-900 disabled:opacity-35 transition-colors cursor-pointer"
              >
                {allChecked ? 'Uncheck All' : 'Check All'}
              </button>
            </div>
          </div>

          <div className="border border-neutral-200 dark:border-neutral-800 max-h-72 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-900">
            {closableProcesses.length === 0 ? (
              <div className="p-6 text-center text-xs text-neutral-500 dark:text-neutral-400">
                No background user apps are currently running.
              </div>
            ) : (
              closableProcesses.map((proc) => {
                const checked = selectedPids.has(proc.pid);
                return (
                  <div
                    key={`${proc.pid}-${proc.name}`}
                    className={`flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs ${
                      checked ? 'bg-neutral-50 dark:bg-neutral-900/60' : ''
                    }`}
                  >
                    <label className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={busy}
                        onChange={() => togglePid(proc.pid)}
                        className="w-4 h-4 accent-black dark:accent-white shrink-0 cursor-pointer"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-black dark:text-white truncate">
                            {proc.name}
                          </span>
                          <span className="font-mono text-[11px] tabular-nums text-neutral-500 dark:text-neutral-400">
                            PID {proc.pid}
                          </span>
                          <span className="font-mono text-[11px] tabular-nums text-neutral-400 dark:text-neutral-500">
                            CPU {proc.cpu.toFixed(1)}% · MEM {proc.mem.toFixed(1)}%
                          </span>
                        </div>
                        <div
                          className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400 truncate"
                          title={proc.commandLine}
                        >
                          {proc.exePath || proc.commandLine}
                        </div>
                      </div>
                    </label>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleTerminate([proc.pid])}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-neutral-300 dark:border-neutral-700 hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Power className="w-3 h-3" />
                      Shut Off
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-t border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0A0A0A] shrink-0">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium border border-neutral-300 dark:border-neutral-700 text-black dark:text-white hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors cursor-pointer"
          >
            Keep Running & Continue
          </button>

          <button
            type="button"
            disabled={busy || selectedPids.size === 0}
            onClick={() => void handleTerminate(Array.from(selectedPids))}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-black text-white dark:bg-white dark:text-black hover:opacity-85 disabled:opacity-35 transition-opacity cursor-pointer"
          >
            <Power className="w-3.5 h-3.5" />
            {busy
              ? 'Closing Apps...'
              : `Shut Off Selected (${selectedPids.size})`}
          </button>
        </div>
      </div>
    </div>
  );
}
