import {
  AlertTriangle,
  ArrowDownAZ,
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FolderArchive,
  FolderMinus,
  FolderOpen,
  FolderX,
  HardDrive,
  Info,
  Lock,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type {
  DetectedThreat,
  LeftoverFolderCategory,
  LeftoverFolderItem,
  ScanSummaryReport,
} from '../types.ts';
import { formatBytes, formatDuration, formatTime } from '../utils/format.ts';

interface SummaryReportProps {
  reports: ScanSummaryReport[];
  selectedReportId: string | null;
  onSelectReport: (id: string) => void;
  onOpenLocation: (path: string) => void;
  onQuarantineThreat: (threat: DetectedThreat) => Promise<void>;
  onDeleteThreat: (threat: DetectedThreat) => Promise<void>;
  onDeleteBatchThreats: (threats: DetectedThreat[]) => Promise<void>;
  busyThreatId: string | null;
  onNotice?: (msg: string) => void;
}

type ReportStep = 'summary' | 'list' | 'leftovers';
type SortField = 'lethality' | 'alphabet';
type SortDir = 'desc' | 'asc';

export function SummaryReport({
  reports,
  selectedReportId,
  onSelectReport,
  onOpenLocation,
  onQuarantineThreat,
  onDeleteThreat,
  onDeleteBatchThreats,
  busyThreatId,
  onNotice,
}: SummaryReportProps) {
  const [step, setStep] = useState<ReportStep>('summary');
  const [sortField, setSortField] = useState<SortField>('lethality');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [triageFilter, setTriageFilter] = useState<
    'all' | 'delete_recommended' | 'review_false_positive'
  >('all');

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [usedCheckAll, setUsedCheckAll] = useState<boolean>(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [batchModalOpen, setBatchModalOpen] = useState<boolean>(false);
  const [batchIsCheckAllWarning, setBatchIsCheckAllWarning] =
    useState<boolean>(false);
  const [lockSeconds, setLockSeconds] = useState<number>(0);
  const [batchDeleting, setBatchDeleting] = useState<boolean>(false);

  const report =
    reports.find((r) => r.scanId === selectedReportId) || reports[0] || null;

  const [leftovers, setLeftovers] = useState<LeftoverFolderItem[]>(
    report?.leftoverFolders || []
  );
  const [loadingLeftovers, setLoadingLeftovers] = useState<boolean>(false);
  const [selectedLeftoverIds, setSelectedLeftoverIds] = useState<Set<string>>(
    new Set()
  );
  const [leftoverFilter, setLeftoverFilter] = useState<
    'all' | 'program_files' | 'documents' | 'app_data' | 'empty_folder'
  >('all');
  const [leftoverSearch, setLeftoverSearch] = useState<string>('');
  const [confirmDeleteLeftover, setConfirmDeleteLeftover] =
    useState<LeftoverFolderItem | null>(null);
  const [batchDeleteLeftoversModal, setBatchDeleteLeftoversModal] =
    useState<boolean>(false);
  const [cleaningLeftovers, setCleaningLeftovers] = useState<boolean>(false);

  const filterWrapRef = useRef<HTMLDivElement | null>(null);
  const filterBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const sortWrapRef = useRef<HTMLDivElement | null>(null);
  const sortBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const fetchLeftovers = async (targetPath?: string) => {
    setLoadingLeftovers(true);
    try {
      const url = targetPath
        ? `/api/system/leftover-folders?targetPath=${encodeURIComponent(
            targetPath
          )}`
        : '/api/system/leftover-folders';
      const res = await fetch(url);
      if (!res.ok) throw new Error('Failed to fetch leftover folders');
      const data = await res.json();
      setLeftovers(Array.isArray(data.folders) ? data.folders : []);
    } catch (err) {
      console.error('Error fetching leftovers:', err);
    } finally {
      setLoadingLeftovers(false);
    }
  };

  useEffect(() => {
    setStep('summary');
    setSelectedIds(new Set());
    setUsedCheckAll(false);
    setBatchModalOpen(false);
    if (report?.leftoverFolders && report.leftoverFolders.length > 0) {
      setLeftovers(report.leftoverFolders);
    } else {
      void fetchLeftovers(report?.targetPath);
    }
    setSelectedLeftoverIds(new Set());
    setConfirmDeleteLeftover(null);
    setBatchDeleteLeftoversModal(false);
  }, [report?.scanId, report?.targetPath]);

  useLayoutEffect(() => {
    if (step !== 'list') return;
    const syncIndicators = () => {
      const fWrap = filterWrapRef.current;
      const fBtn = filterBtnRefs.current[triageFilter];
      if (fWrap && fBtn) {
        fWrap.style.setProperty('--ve-slide-x', `${fBtn.offsetLeft}px`);
        fWrap.style.setProperty('--ve-slide-w', `${fBtn.offsetWidth}px`);
      }
      const sWrap = sortWrapRef.current;
      const sBtn = sortBtnRefs.current[sortField];
      if (sWrap && sBtn) {
        sWrap.style.setProperty('--ve-slide-x', `${sBtn.offsetLeft}px`);
        sWrap.style.setProperty('--ve-slide-w', `${sBtn.offsetWidth}px`);
      }
    };
    syncIndicators();
    window.addEventListener('resize', syncIndicators);
    return () => window.removeEventListener('resize', syncIndicators);
  }, [step, triageFilter, sortField, sortDir, report?.scanId]);

  useEffect(() => {
    if (!batchModalOpen || !batchIsCheckAllWarning || lockSeconds <= 0) return;
    const timer = setTimeout(() => {
      setLockSeconds((s) => Math.max(0, s - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [batchModalOpen, batchIsCheckAllWarning, lockSeconds]);

  const necessaryItems = useMemo(() => {
    if (!report) return [];
    return report.detections.filter(
      (d) =>
        (d.recommendation || 'delete_recommended') === 'delete_recommended'
    );
  }, [report]);

  const falsePositiveItems = useMemo(() => {
    if (!report) return [];
    return report.detections.filter(
      (d) => d.recommendation === 'review_false_positive'
    );
  }, [report]);

  const sortedList = useMemo(() => {
    if (!report) return [];
    const base = report.detections.filter((d) => {
      if (triageFilter === 'all') return true;
      const rec = d.recommendation || 'delete_recommended';
      return rec === triageFilter;
    });

    return [...base].sort((a, b) => {
      if (sortField === 'alphabet') {
        const cmp = a.name.localeCompare(b.name, undefined, {
          sensitivity: 'base',
        });
        return sortDir === 'asc' ? cmp : -cmp;
      }
      const scoreA = a.lethalityScore ?? (a.severity === 'critical' ? 95 : a.severity === 'high' ? 75 : 40);
      const scoreB = b.lethalityScore ?? (b.severity === 'critical' ? 95 : b.severity === 'high' ? 75 : 40);
      if (scoreA !== scoreB) {
        return sortDir === 'desc' ? scoreB - scoreA : scoreA - scoreB;
      }
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    });
  }, [report, triageFilter, sortField, sortDir]);

  const selectableItems = useMemo(() => {
    return sortedList.filter(
      (d) => d.actionState === 'unhandled' && d.source === 'file'
    );
  }, [sortedList]);

  const selectedItems = useMemo(() => {
    if (!report) return [];
    return report.detections.filter(
      (d) =>
        selectedIds.has(d.id) &&
        d.actionState === 'unhandled' &&
        d.source === 'file'
    );
  }, [report, selectedIds]);

  const allSelectableChecked =
    selectableItems.length > 0 &&
    selectableItems.every((item) => selectedIds.has(item.id));

  const handleToggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir(field === 'lethality' ? 'desc' : 'asc');
    }
  };

  const handleToggleItem = (id: string) => {
    setUsedCheckAll(false);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleCheckAll = () => {
    if (allSelectableChecked) {
      setSelectedIds(new Set());
      setUsedCheckAll(false);
    } else {
      setSelectedIds(new Set(selectableItems.map((i) => i.id)));
      setUsedCheckAll(true);
    }
  };

  const handleOpenBatchDelete = () => {
    if (selectedItems.length === 0) return;
    const isCheckAllTrigger = usedCheckAll || allSelectableChecked;
    setBatchIsCheckAllWarning(isCheckAllTrigger);
    setLockSeconds(isCheckAllTrigger ? 5 : 0);
    setBatchModalOpen(true);
  };

  const handleConfirmBatchDelete = async () => {
    if (batchIsCheckAllWarning && lockSeconds > 0) return;
    setBatchDeleting(true);
    try {
      await onDeleteBatchThreats(selectedItems);
      setSelectedIds(new Set());
      setUsedCheckAll(false);
      setBatchModalOpen(false);
    } finally {
      setBatchDeleting(false);
    }
  };

  const handleCopyPath = async (id: string, filePath: string) => {
    try {
      await navigator.clipboard.writeText(filePath);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
    }
  };

  const handleDownloadJson = () => {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vigil-eyes-scan-report-${report.scanId.slice(0, 8)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDeleteSingleLeftover = async (folder: LeftoverFolderItem) => {
    setCleaningLeftovers(true);
    try {
      const res = await fetch('/api/system/delete-leftover-folder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: folder.path }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to delete leftover folder');
      }
      const data = await res.json();
      setLeftovers((prev) => prev.filter((f) => f.path !== folder.path));
      setSelectedLeftoverIds((prev) => {
        const next = new Set(prev);
        next.delete(folder.id);
        return next;
      });
      setConfirmDeleteLeftover(null);
      onNotice?.(
        `Cleaned leftover folder "${folder.name}" (${formatBytes(
          data.reclaimedBytes || folder.sizeBytes
        )} reclaimed).`
      );
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to delete folder.');
    } finally {
      setCleaningLeftovers(false);
    }
  };

  const handleDeleteBatchLeftovers = async () => {
    const toDelete = leftovers.filter((f) => selectedLeftoverIds.has(f.id));
    if (toDelete.length === 0) return;
    setCleaningLeftovers(true);
    try {
      const res = await fetch('/api/system/delete-leftovers-batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paths: toDelete.map((f) => f.path) }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to batch clean leftover folders');
      }
      const data = await res.json();
      const deletedPaths = new Set(
        (data.deleted || []).map((d: { path: string }) => d.path)
      );
      setLeftovers((prev) => prev.filter((f) => !deletedPaths.has(f.path)));
      setSelectedLeftoverIds((prev) => {
        const next = new Set(prev);
        toDelete.forEach((f) => {
          if (deletedPaths.has(f.path)) next.delete(f.id);
        });
        return next;
      });
      setBatchDeleteLeftoversModal(false);
      onNotice?.(
        `Cleaned ${data.deleted?.length || toDelete.length} leftover folder(s) (${formatBytes(
          data.totalReclaimedBytes || 0
        )} reclaimed).`
      );
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to batch delete folders.');
    } finally {
      setCleaningLeftovers(false);
    }
  };

  const totalLeftoverBytes = useMemo(() => {
    return leftovers.reduce((acc, f) => acc + (f.sizeBytes || 0), 0);
  }, [leftovers]);

  const leftoverCounts = useMemo(() => {
    let programFiles = 0;
    let documents = 0;
    let appData = 0;
    let emptyFolders = 0;

    for (const f of leftovers) {
      if (f.category === 'program_files') programFiles++;
      if (f.category === 'documents') documents++;
      if (f.category === 'app_data') appData++;
      if (f.category === 'empty_folder' || f.empty) emptyFolders++;
    }

    return {
      total: leftovers.length,
      programFiles,
      documents,
      appData,
      emptyFolders,
    };
  }, [leftovers]);

  const filteredLeftovers = useMemo(() => {
    return leftovers.filter((item) => {
      if (leftoverFilter !== 'all') {
        if (leftoverFilter === 'empty_folder') {
          if (!item.empty && item.category !== 'empty_folder') return false;
        } else if (item.category !== leftoverFilter) {
          return false;
        }
      }
      if (leftoverSearch.trim()) {
        const q = leftoverSearch.toLowerCase();
        return (
          item.name.toLowerCase().includes(q) ||
          item.path.toLowerCase().includes(q) ||
          item.reason.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [leftovers, leftoverFilter, leftoverSearch]);

  const allVisibleLeftoversChecked = useMemo(() => {
    if (filteredLeftovers.length === 0) return false;
    return filteredLeftovers.every((f) => selectedLeftoverIds.has(f.id));
  }, [filteredLeftovers, selectedLeftoverIds]);

  const toggleSelectAllLeftovers = () => {
    if (allVisibleLeftoversChecked) {
      setSelectedLeftoverIds((prev) => {
        const next = new Set(prev);
        filteredLeftovers.forEach((f) => next.delete(f.id));
        return next;
      });
    } else {
      setSelectedLeftoverIds((prev) => {
        const next = new Set(prev);
        filteredLeftovers.forEach((f) => next.add(f.id));
        return next;
      });
    }
  };

  const selectedLeftoverBytes = useMemo(() => {
    return leftovers
      .filter((f) => selectedLeftoverIds.has(f.id))
      .reduce((acc, f) => acc + (f.sizeBytes || 0), 0);
  }, [leftovers, selectedLeftoverIds]);

  if (!report) {
    return (
      <section className="border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0D0D0D] p-12 text-center">
        <ShieldCheck className="w-7 h-7 mx-auto mb-3 text-neutral-400 dark:text-neutral-600" />
        <h2 className="text-base font-semibold text-black dark:text-white">
          No Scan Summary Report Yet
        </h2>
        <p className="text-xs text-neutral-500 dark:text-neutral-400 max-w-md mx-auto mt-1">
          Start a file and process scan from the dashboard. When the scan completes, a full report separating necessary deletions from likely false positives will appear here.
        </p>
      </section>
    );
  }

  return (
    <section className="space-y-6">
      <div className="border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0D0D0D]">
        <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 border-b border-neutral-200 dark:border-neutral-800">
          <div>
            <div className="flex items-center gap-2.5">
              <h2 className="text-base font-semibold tracking-tight text-black dark:text-white">
                Post-Scan Summary Report
              </h2>
              <span className="font-mono text-[11px] uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                {report.status} · {report.mode}
              </span>
            </div>
            <p className="text-xs font-mono text-neutral-500 dark:text-neutral-400 mt-0.5 break-all">
              Target: {report.targetPath} · Completed {formatTime(report.completedAt)}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {reports.length > 1 && (
              <select
                value={report.scanId}
                onChange={(e) => onSelectReport(e.target.value)}
                className="px-2.5 py-1.5 text-xs font-mono border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0A0A0A] text-black dark:text-white focus:outline-none"
                aria-label="Select historical scan report"
              >
                {reports.map((r, i) => (
                  <option key={r.scanId} value={r.scanId}>
                    {i === 0 ? 'Latest' : `Run #${reports.length - i}`} ·{' '}
                    {formatTime(r.completedAt)} ({r.threatsDetected} threats)
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={handleDownloadJson}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-neutral-300 dark:border-neutral-700 text-black dark:text-white hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export JSON
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-neutral-200 dark:divide-neutral-800">
          <div className="p-4">
            <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
              Files Checked
            </div>
            <div className="text-2xl font-semibold font-mono tabular-nums text-black dark:text-white mt-1">
              {report.filesScanned.toLocaleString()}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-neutral-400 dark:text-neutral-500 mt-0.5">
              {formatBytes(report.bytesScanned)} inspected
            </div>
          </div>

          <div className="p-4">
            <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
              Running Processes Audited
            </div>
            <div className="text-2xl font-semibold font-mono tabular-nums text-black dark:text-white mt-1">
              {report.processesScanned.toLocaleString()}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-neutral-400 dark:text-neutral-500 mt-0.5">
              {report.processThreats} process alert(s)
            </div>
          </div>

          <div className="p-4">
            <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
              Threats Detected
            </div>
            <div className="text-2xl font-semibold font-mono tabular-nums text-black dark:text-white mt-1">
              {report.threatsDetected}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-neutral-400 dark:text-neutral-500 mt-0.5">
              {necessaryItems.length} necessary · {falsePositiveItems.length} false positive
            </div>
          </div>

          <div className="p-4">
            <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
              Total Scan Duration
            </div>
            <div className="text-2xl font-semibold font-mono tabular-nums text-black dark:text-white mt-1">
              {formatDuration(report.durationMs)}
            </div>
            <div className="text-[11px] font-mono text-neutral-400 dark:text-neutral-500 mt-0.5">
              Non-destructive audit
            </div>
          </div>
        </div>
      </div>

      <div className="flex border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0D0D0D] overflow-x-auto divide-x divide-neutral-200 dark:border-neutral-800">
        <button
          type="button"
          onClick={() => setStep('summary')}
          className={`flex-1 flex items-center justify-center gap-2.5 px-4 py-3 text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
            step === 'summary'
              ? 'bg-black text-white dark:bg-white dark:text-black'
              : 'text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white hover:bg-neutral-50 dark:hover:bg-neutral-900'
          }`}
        >
          <span className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-mono border border-current">
            1
          </span>
          <span>1. Scan Overview</span>
        </button>

        <button
          type="button"
          onClick={() => setStep('list')}
          className={`flex-1 flex items-center justify-center gap-2.5 px-4 py-3 text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
            step === 'list'
              ? 'bg-black text-white dark:bg-white dark:text-black'
              : 'text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white hover:bg-neutral-50 dark:hover:bg-neutral-900'
          }`}
        >
          <span className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-mono border border-current">
            2
          </span>
          <span>2. Threat Review ({report.detections.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setStep('leftovers')}
          className={`flex-1 flex items-center justify-center gap-2.5 px-4 py-3 text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
            step === 'leftovers'
              ? 'bg-black text-white dark:bg-white dark:text-black'
              : 'text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white hover:bg-neutral-50 dark:hover:bg-neutral-900'
          }`}
        >
          <span className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-mono border border-current">
            3
          </span>
          <span>3. Unused & Leftover Folders ({leftovers.length})</span>
          {leftovers.length > 0 && (
            <span className="px-1.5 py-0.5 text-[10px] font-mono uppercase bg-neutral-200 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 rounded">
              {formatBytes(totalLeftoverBytes)}
            </span>
          )}
        </button>
      </div>

      {step === 'summary' && (
        <div className="border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0D0D0D]">
          <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-black dark:text-white">
                Detection Triage Summary
              </h3>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                Classification separating high-confidence threats that are necessary to delete from heuristic flags that may be legitimate false positives.
              </p>
            </div>
            <span className="font-mono text-xs tabular-nums text-neutral-500 dark:text-neutral-400">
              Step 1 of 3 · Scan Overview
            </span>
          </div>

          {report.detections.length === 0 ? (
            <div className="p-10 text-center">
              <ShieldCheck className="w-6 h-6 mx-auto mb-2.5 text-neutral-500 dark:text-neutral-400" />
              <p className="text-sm font-medium text-black dark:text-white">
                Zero malicious files or suspicious processes found
              </p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                All {report.filesScanned.toLocaleString()} checked files and{' '}
                {report.processesScanned.toLocaleString()} active processes passed verification.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-neutral-200 dark:divide-neutral-800">
              <div className="p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <ShieldAlert className="w-4 h-4 text-black dark:text-white" />
                      <h4 className="text-sm font-semibold text-black dark:text-white">
                        Necessary to Delete
                      </h4>
                    </div>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                      Verified threat signatures, disguised executables, or reverse-shell patterns. Safe and recommended to remove or quarantine.
                    </p>
                  </div>
                  <span className="text-xl font-mono font-semibold tabular-nums text-black dark:text-white shrink-0">
                    {necessaryItems.length}
                  </span>
                </div>

                {necessaryItems.length === 0 ? (
                  <div className="p-4 border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0A0A0A] text-xs text-neutral-500 dark:text-neutral-400">
                    No confirmed high-risk malware signatures detected.
                  </div>
                ) : (
                  <div className="divide-y divide-neutral-200 dark:divide-neutral-800 border border-neutral-200 dark:border-neutral-800">
                    {necessaryItems.map((item) => (
                      <div key={item.id} className="p-3 space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-mono font-semibold text-black dark:text-white truncate">
                            {item.name}
                          </span>
                          <span className="font-mono text-[11px] tabular-nums text-black dark:text-white shrink-0">
                            Lethality {item.lethalityScore ?? 90}/100
                          </span>
                        </div>
                        <div className="font-mono text-[11px] text-neutral-600 dark:text-neutral-400">
                          {item.signature} · {item.severity.toUpperCase()}
                          {item.actionState !== 'unhandled' &&
                            ` · ${item.actionState.toUpperCase()}`}
                        </div>
                        <div
                          className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400 truncate"
                          title={item.path}
                        >
                          {item.path}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-neutral-600 dark:text-neutral-300" />
                      <h4 className="text-sm font-semibold text-black dark:text-white">
                        Likely False Positive
                      </h4>
                    </div>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                      Heuristic triggers often caused by legitimate packed installers, compilers, or developer tools. Inspect before deleting.
                    </p>
                  </div>
                  <span className="text-xl font-mono font-semibold tabular-nums text-black dark:text-white shrink-0">
                    {falsePositiveItems.length}
                  </span>
                </div>

                {falsePositiveItems.length === 0 ? (
                  <div className="p-4 border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0A0A0A] text-xs text-neutral-500 dark:text-neutral-400">
                    No heuristic false-positive candidates flagged.
                  </div>
                ) : (
                  <div className="divide-y divide-neutral-200 dark:divide-neutral-800 border border-neutral-200 dark:border-neutral-800">
                    {falsePositiveItems.map((item) => (
                      <div key={item.id} className="p-3 space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-mono font-semibold text-black dark:text-white truncate">
                            {item.name}
                          </span>
                          <span className="font-mono text-[11px] tabular-nums text-neutral-500 dark:text-neutral-400 shrink-0">
                            Lethality {item.lethalityScore ?? 45}/100
                          </span>
                        </div>
                        <div className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                          {item.signature} · {item.severity.toUpperCase()}
                          {item.actionState !== 'unhandled' &&
                            ` · ${item.actionState.toUpperCase()}`}
                        </div>
                        <div
                          className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400 truncate"
                          title={item.path}
                        >
                          {item.path}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="p-4 border-t border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#0A0A0A]/70 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <FolderArchive className="w-4 h-4 text-neutral-600 dark:text-neutral-400 mt-0.5 shrink-0" />
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-black dark:text-white">
                    Unused & Leftover Folders Detected
                  </span>
                  <span className="px-1.5 py-0.5 font-mono text-[10px] bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 rounded">
                    {leftovers.length} folder{leftovers.length !== 1 ? 's' : ''} ({formatBytes(totalLeftoverBytes)})
                  </span>
                </div>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 max-w-2xl">
                  Uninstalled programs often leave empty directories, stale caches, and log remnants behind in Program Files and Documents. You can review and reclaim this space in Step 3.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setStep('leftovers')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-neutral-300 dark:border-neutral-700 text-black dark:text-white hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Review Leftovers ({leftovers.length})
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 border-t border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0A0A0A]">
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              {report.detections.length > 0
                ? 'Proceed to review detected threats, or jump directly to unused software traces.'
                : 'No active threats detected. Proceed to review unused folders and leftover software traces.'}
            </p>
            <div className="flex items-center gap-2">
              {report.detections.length > 0 ? (
                <>
                  <button
                    type="button"
                    onClick={() => setStep('leftovers')}
                    className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium border border-neutral-300 dark:border-neutral-700 text-black dark:text-white hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Unused Folders ({leftovers.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setStep('list')}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-black text-white dark:bg-white dark:text-black hover:opacity-85 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Next: Review Threats ({report.detections.length})
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setStep('leftovers')}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-black text-white dark:bg-white dark:text-black hover:opacity-85 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Next: Review Unused & Leftover Folders ({leftovers.length})
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {step === 'list' && (
        <div className="border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0D0D0D]">
          <div className="px-5 py-3.5 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setStep('summary')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-neutral-300 dark:border-neutral-700 text-black dark:text-white hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Summary
              </button>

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
                    ['delete_recommended', `Necessary (${necessaryItems.length})`],
                    [
                      'review_false_positive',
                      `False Positive (${falsePositiveItems.length})`,
                    ],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    ref={(el) => {
                      filterBtnRefs.current[key] = el;
                    }}
                    type="button"
                    onClick={() => setTriageFilter(key)}
                    className={`relative z-10 px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      triageFilter === key
                        ? 'text-white dark:text-black'
                        : 'text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <span className="text-[11px] text-neutral-500 dark:text-neutral-400 mr-1">
                Sort:
              </span>
              <div
                ref={sortWrapRef}
                className="relative flex items-center border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0A0A0A] p-0.5 overflow-hidden"
              >
                <span
                  aria-hidden="true"
                  className="ve-pos-indicator pointer-events-none absolute inset-y-0.5 left-0 bg-black dark:bg-white"
                />
                <button
                  ref={(el) => {
                    sortBtnRefs.current['lethality'] = el;
                  }}
                  type="button"
                  onClick={() => handleToggleSort('lethality')}
                  className={`relative z-10 inline-flex items-center justify-center gap-1.5 px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    sortField === 'lethality'
                      ? 'text-white dark:text-black'
                      : 'text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white'
                  }`}
                >
                  <ArrowUpDown className="w-3 h-3" />
                  Lethality{' '}
                  {sortField === 'lethality'
                    ? sortDir === 'desc'
                      ? '(High–Low)'
                      : '(Low–High)'
                    : ''}
                </button>

                <button
                  ref={(el) => {
                    sortBtnRefs.current['alphabet'] = el;
                  }}
                  type="button"
                  onClick={() => handleToggleSort('alphabet')}
                  className={`relative z-10 inline-flex items-center justify-center gap-1.5 px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    sortField === 'alphabet'
                      ? 'text-white dark:text-black'
                      : 'text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white'
                  }`}
                >
                  <ArrowDownAZ className="w-3 h-3" />
                  Alphabet{' '}
                  {sortField === 'alphabet'
                    ? sortDir === 'asc'
                      ? '(A–Z)'
                      : '(Z–A)'
                    : ''}
                </button>
              </div>

              <span
                className="h-4 w-px bg-neutral-200 dark:bg-neutral-800 mx-1"
                aria-hidden="true"
              />

              <button
                type="button"
                disabled={selectableItems.length === 0}
                onClick={handleCheckAll}
                className="px-3 py-1.5 text-xs font-medium border border-neutral-300 dark:border-neutral-700 text-black dark:text-white hover:bg-neutral-100 dark:hover:bg-neutral-900 disabled:opacity-35 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {allSelectableChecked ? 'Uncheck All' : 'Check All'}
              </button>

              <button
                type="button"
                disabled={selectedItems.length === 0}
                onClick={handleOpenBatchDelete}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-black text-white dark:bg-white dark:text-black hover:opacity-85 disabled:opacity-30 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Checked ({selectedItems.length})
              </button>

              <span
                className="h-4 w-px bg-neutral-200 dark:bg-neutral-800 mx-1"
                aria-hidden="true"
              />

              <button
                type="button"
                onClick={() => setStep('leftovers')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-neutral-300 dark:border-neutral-700 text-black dark:text-white hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Next: Unused Folders ({leftovers.length})
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {sortedList.length === 0 ? (
            <div className="p-10 text-center text-xs text-neutral-500 dark:text-neutral-400">
              No detected items match the selected filter.
            </div>
          ) : (
            <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
              {sortedList.map((threat) => {
                const isBusy = busyThreatId === threat.id;
                const confirming = confirmDeleteId === threat.id;
                const handled = threat.actionState !== 'unhandled';
                const isFile = threat.source === 'file';
                const canSelect = isFile && !handled;
                const isChecked = canSelect && selectedIds.has(threat.id);
                const isNecessary =
                  (threat.recommendation || 'delete_recommended') ===
                  'delete_recommended';
                const score =
                  threat.lethalityScore ??
                  (threat.severity === 'critical'
                    ? 95
                    : threat.severity === 'high'
                      ? 75
                      : 40);

                return (
                  <div
                    key={threat.id}
                    className={`p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 transition-colors ${
                      isChecked
                        ? 'bg-neutral-50 dark:bg-neutral-900/60'
                        : ''
                    }`}
                  >
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <div className="pt-0.5 shrink-0">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          disabled={!canSelect}
                          onChange={() => handleToggleItem(threat.id)}
                          aria-label={`Select ${threat.name}`}
                          className="w-4 h-4 accent-black dark:accent-white cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                        />
                      </div>

                      <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <ShieldAlert className="w-4 h-4 shrink-0 text-black dark:text-white" />
                          <span className="font-semibold text-black dark:text-white">
                            {threat.name}
                          </span>
                          <span className="text-neutral-400">·</span>
                          <span className="font-mono text-[11px] uppercase font-semibold text-black dark:text-white">
                            {threat.severity} ({score}/100)
                          </span>
                          <span className="text-neutral-400">·</span>
                          <span
                            className={`font-mono text-[11px] font-semibold ${
                              isNecessary
                                ? 'text-black dark:text-white'
                                : 'text-neutral-500 dark:text-neutral-400'
                            }`}
                          >
                            {isNecessary
                              ? 'Necessary to Delete'
                              : 'Likely False Positive'}
                          </span>
                          <span className="text-neutral-400">·</span>
                          <span className="font-mono text-[11px] text-neutral-600 dark:text-neutral-300">
                            {threat.signature}
                          </span>
                          {handled && (
                            <>
                              <span className="text-neutral-400">·</span>
                              <span className="font-mono text-[11px] uppercase font-semibold underline">
                                {threat.actionState}
                              </span>
                            </>
                          )}
                        </div>

                        <p className="text-xs text-neutral-600 dark:text-neutral-400">
                          {threat.recommendationReason || threat.details}
                        </p>

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <code className="px-2 py-1 text-[11px] font-mono bg-neutral-100 dark:bg-neutral-900 text-black dark:text-white border border-neutral-200 dark:border-neutral-800 break-all">
                            {threat.path}
                          </code>
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopyPath(threat.id, threat.path)
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300 hover:text-black dark:hover:text-white cursor-pointer"
                          >
                            {copiedId === threat.id ? (
                              <>
                                <Check className="w-3 h-3" /> Copied
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" /> Copy Path
                              </>
                            )}
                          </button>
                          {threat.sha256 && (
                            <span className="font-mono text-[10px] text-neutral-400 dark:text-neutral-500">
                              SHA256 {threat.sha256.slice(0, 16)} ·{' '}
                              {formatBytes(threat.sizeBytes || 0)}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0 pl-7 lg:pl-0">
                      <button
                        type="button"
                        disabled={threat.actionState === 'deleted'}
                        onClick={() => onOpenLocation(threat.path)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-neutral-300 dark:border-neutral-700 text-black dark:text-white hover:bg-neutral-100 dark:hover:bg-neutral-900 disabled:opacity-35 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        Open Location
                      </button>

                      {isFile && !handled && (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void onQuarantineThreat(threat)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-neutral-300 dark:border-neutral-700 text-black dark:text-white hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Lock className="w-3.5 h-3.5" />
                            Quarantine
                          </button>

                          {confirming ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => {
                                  setConfirmDeleteId(null);
                                  void onDeleteThreat(threat);
                                }}
                                className="px-3 py-1.5 text-xs font-medium bg-black text-white dark:bg-white dark:text-black hover:opacity-85 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                Confirm Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2.5 py-1.5 text-xs font-medium border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteId(threat.id)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-black text-white dark:bg-white dark:text-black hover:opacity-85 disabled:opacity-40 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Delete
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 border-t border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0A0A0A]">
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-black dark:text-white">
                Finished reviewing threats? Check for uninstalled program traces.
              </p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Deleted software often leaves orphaned folders, uninstaller logs, and dead caches in Program Files and Documents.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setStep('leftovers')}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-black text-white dark:bg-white dark:text-black hover:opacity-85 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
            >
              Next: Review Leftovers ({leftovers.length})
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {step === 'leftovers' && (
        <div className="border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0D0D0D]">
          <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <FolderArchive className="w-4 h-4 text-black dark:text-white shrink-0" />
                <h3 className="text-sm font-semibold text-black dark:text-white">
                  Unused & Leftover Folders
                </h3>
              </div>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1 max-w-3xl leading-relaxed">
                When software is uninstalled, it frequently leaves behind residual folders containing orphaned configs, logs, crash dumps, and uninstaller metadata—especially in <strong className="font-semibold text-black dark:text-white">Program Files</strong> and <strong className="font-semibold text-black dark:text-white">Documents</strong>. Review detected folder remnants below to reclaim disk space.
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={loadingLeftovers}
                onClick={() => void fetchLeftovers(report.targetPath)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-neutral-300 dark:border-neutral-700 text-black dark:text-white hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors whitespace-nowrap cursor-pointer"
                title="Rescan system locations for leftover program traces"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${
                    loadingLeftovers ? 'animate-spin' : ''
                  }`}
                />
                Rescan Traces
              </button>

              <button
                type="button"
                onClick={() => setStep('list')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-neutral-300 dark:border-neutral-700 text-black dark:text-white hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors whitespace-nowrap cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Threats
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-neutral-200 dark:divide-neutral-800 border-b border-neutral-200 dark:border-neutral-800">
            <div className="p-4">
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                Total Leftovers Found
              </div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-black dark:text-white mt-1">
                {leftovers.length}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-neutral-400 dark:text-neutral-500 mt-0.5">
                {formatBytes(totalLeftoverBytes)} recoverable
              </div>
            </div>

            <div className="p-4">
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                Program Files Traces
              </div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-black dark:text-white mt-1">
                {leftoverCounts.programFiles}
              </div>
              <div className="text-[11px] font-mono text-neutral-400 dark:text-neutral-500 mt-0.5">
                No active binaries left
              </div>
            </div>

            <div className="p-4">
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                Documents Leftovers
              </div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-black dark:text-white mt-1">
                {leftoverCounts.documents}
              </div>
              <div className="text-[11px] font-mono text-neutral-400 dark:text-neutral-500 mt-0.5">
                Old game/app folders
              </div>
            </div>

            <div className="p-4">
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                AppData & Empty Folders
              </div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-black dark:text-white mt-1">
                {leftoverCounts.appData + leftoverCounts.emptyFolders}
              </div>
              <div className="text-[11px] font-mono text-neutral-400 dark:text-neutral-500 mt-0.5">
                {leftoverCounts.emptyFolders} zero-file directory remnants
              </div>
            </div>
          </div>

          <div className="px-5 py-3 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-3 bg-neutral-50/50 dark:bg-[#0A0A0A]/50">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: 'all', label: `All (${leftovers.length})` },
                {
                  id: 'program_files',
                  label: `Program Files (${leftoverCounts.programFiles})`,
                },
                {
                  id: 'documents',
                  label: `Documents (${leftoverCounts.documents})`,
                },
                {
                  id: 'app_data',
                  label: `AppData (${leftoverCounts.appData})`,
                },
                {
                  id: 'empty_folder',
                  label: `Empty Folders (${leftoverCounts.emptyFolders})`,
                },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() =>
                    setLeftoverFilter(
                      f.id as
                        | 'all'
                        | 'program_files'
                        | 'documents'
                        | 'app_data'
                        | 'empty_folder'
                    )
                  }
                  className={`px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer border ${
                    leftoverFilter === f.id
                      ? 'bg-black text-white dark:bg-white dark:text-black border-black dark:border-white'
                      : 'border-neutral-300 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-900'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none" />
                <input
                  type="text"
                  value={leftoverSearch}
                  onChange={(e) => setLeftoverSearch(e.target.value)}
                  placeholder="Filter by name or path..."
                  className="pl-8 pr-3 py-1 text-xs border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#0A0A0A] text-black dark:text-white focus:outline-none w-48 sm:w-60"
                />
                {leftoverSearch && (
                  <button
                    type="button"
                    onClick={() => setLeftoverSearch('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-black dark:hover:text-white"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              <span
                className="h-4 w-px bg-neutral-200 dark:bg-neutral-800 mx-1"
                aria-hidden="true"
              />

              <button
                type="button"
                disabled={filteredLeftovers.length === 0}
                onClick={toggleSelectAllLeftovers}
                className="px-3 py-1 text-xs font-medium border border-neutral-300 dark:border-neutral-700 text-black dark:text-white hover:bg-neutral-100 dark:hover:bg-neutral-900 disabled:opacity-35 transition-colors whitespace-nowrap cursor-pointer"
              >
                {allVisibleLeftoversChecked ? 'Uncheck All' : 'Select All Visible'}
              </button>

              <button
                type="button"
                disabled={selectedLeftoverIds.size === 0}
                onClick={() => setBatchDeleteLeftoversModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold bg-black text-white dark:bg-white dark:text-black hover:opacity-85 disabled:opacity-30 transition-opacity whitespace-nowrap cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clean Selected ({selectedLeftoverIds.size})
              </button>
            </div>
          </div>

          {filteredLeftovers.length === 0 ? (
            <div className="p-12 text-center">
              <ShieldCheck className="w-7 h-7 mx-auto mb-2.5 text-neutral-400 dark:text-neutral-600" />
              <p className="text-sm font-semibold text-black dark:text-white">
                No Leftover Traces Match Filter
              </p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1 max-w-md mx-auto">
                {leftovers.length === 0
                  ? 'All software trace locations are clean. No residual directories or empty software remnants were found.'
                  : 'Try clearing your search query or switching to another category.'}
              </p>
              {leftoverSearch && (
                <button
                  type="button"
                  onClick={() => setLeftoverSearch('')}
                  className="mt-3 px-3 py-1.5 text-xs font-medium border border-neutral-300 dark:border-neutral-700 text-black dark:text-white hover:bg-neutral-100 dark:hover:bg-neutral-900 cursor-pointer"
                >
                  Clear Search Filter
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
              {filteredLeftovers.map((item) => {
                const isChecked = selectedLeftoverIds.has(item.id);
                const isProgramFiles = item.category === 'program_files';
                const isDocuments = item.category === 'documents';
                const isAppData = item.category === 'app_data';
                const isEmpty = item.category === 'empty_folder' || item.empty;

                return (
                  <div
                    key={item.id}
                    className={`p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 transition-colors ${
                      isChecked
                        ? 'bg-neutral-50/80 dark:bg-neutral-900/40'
                        : 'hover:bg-neutral-50/40 dark:hover:bg-neutral-900/20'
                    }`}
                  >
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => {
                          setSelectedLeftoverIds((prev) => {
                            const next = new Set(prev);
                            if (next.has(item.id)) next.delete(item.id);
                            else next.add(item.id);
                            return next;
                          });
                        }}
                        aria-label={`Select ${item.name} for cleanup`}
                        className="mt-1 h-4 w-4 rounded-none accent-black dark:accent-white cursor-pointer shrink-0"
                      />

                      <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-mono uppercase tracking-wider font-semibold border border-neutral-300 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-800 text-black dark:text-white">
                            {isProgramFiles && (
                              <FolderArchive className="w-3 h-3 shrink-0" />
                            )}
                            {isDocuments && (
                              <FolderOpen className="w-3 h-3 shrink-0" />
                            )}
                            {isAppData && (
                              <FolderMinus className="w-3 h-3 shrink-0" />
                            )}
                            {isEmpty && (
                              <FolderX className="w-3 h-3 shrink-0" />
                            )}
                            {item.categoryLabel}
                          </span>

                          <span
                            className={`px-2 py-0.5 text-[10px] font-mono uppercase tracking-wider font-semibold border ${
                              item.recommendation === 'safe_to_clean'
                                ? 'border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900 text-neutral-800 dark:text-neutral-200'
                                : 'border-amber-400 dark:border-amber-600 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            {item.recommendation === 'safe_to_clean'
                              ? 'Safe to Clean'
                              : 'Review First'}
                          </span>

                          {item.empty && (
                            <span className="px-1.5 py-0.5 text-[10px] font-mono uppercase text-neutral-500 dark:text-neutral-400">
                              Empty Folder
                            </span>
                          )}
                        </div>

                        <div>
                          <h4 className="font-mono text-sm font-semibold text-black dark:text-white break-all">
                            {item.name}
                          </h4>
                          <div className="flex items-center gap-2 mt-0.5">
                            <span
                              className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400 break-all select-all"
                              title={item.path}
                            >
                              {item.path}
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleCopyPath(item.id, item.path)}
                              className="p-1 text-neutral-400 hover:text-black dark:hover:text-white transition-colors cursor-pointer shrink-0"
                              title="Copy path to clipboard"
                              aria-label="Copy folder path"
                            >
                              {copiedId === item.id ? (
                                <Check className="w-3.5 h-3.5 text-black dark:text-white" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenLocation(item.path)}
                              className="p-1 text-neutral-400 hover:text-black dark:hover:text-white transition-colors cursor-pointer shrink-0"
                              title="Locate folder in File Explorer / Storage Manager"
                              aria-label="Locate folder in storage"
                            >
                              <FolderOpen className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="p-2.5 bg-neutral-50 dark:bg-[#0A0A0A] border-l-2 border-neutral-400 dark:border-neutral-600 text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
                          <span className="font-semibold text-black dark:text-white font-mono text-[11px] mr-1.5">
                            Trace Diagnostic:
                          </span>
                          {item.reason}
                        </div>

                        <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono text-neutral-500 dark:text-neutral-400 pt-0.5">
                          <span>
                            Size on disk:{' '}
                            <strong className="text-black dark:text-white font-semibold">
                              {formatBytes(item.sizeBytes)}
                            </strong>
                          </span>
                          <span>·</span>
                          <span>
                            Files:{' '}
                            <strong className="text-black dark:text-white font-semibold">
                              {item.fileCount}
                            </strong>
                          </span>
                          <span>·</span>
                          <span>Modified: {formatTime(item.lastModified)}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-end md:self-center shrink-0">
                      <button
                        type="button"
                        onClick={() => onOpenLocation(item.path)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-neutral-300 dark:border-neutral-700 text-black dark:text-white hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors cursor-pointer"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        Locate
                      </button>

                      <button
                        type="button"
                        onClick={() => setConfirmDeleteLeftover(item)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-black text-white dark:bg-white dark:text-black hover:opacity-85 transition-opacity cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete Folder
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 border-t border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0A0A0A]">
            <button
              type="button"
              onClick={() => setStep('list')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-neutral-300 dark:border-neutral-700 text-black dark:text-white hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors whitespace-nowrap cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Threat Review
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setStep('summary')}
                className="px-3 py-1.5 text-xs font-medium border border-neutral-300 dark:border-neutral-700 text-black dark:text-white hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors whitespace-nowrap cursor-pointer"
              >
                Scan Summary
              </button>

              {selectedLeftoverIds.size > 0 && (
                <button
                  type="button"
                  onClick={() => setBatchDeleteLeftoversModal(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-black text-white dark:bg-white dark:text-black hover:opacity-85 transition-opacity whitespace-nowrap cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clean {selectedLeftoverIds.size} Selected Folder(s) ({formatBytes(selectedLeftoverBytes)})
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {confirmDeleteLeftover && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 dark:bg-black/80 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="single-leftover-title"
            className="w-full max-w-lg border border-black dark:border-white bg-white dark:bg-[#0D0D0D] text-black dark:text-white"
          >
            <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-neutral-200 dark:border-neutral-800">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-500" />
                <h3 id="single-leftover-title" className="text-sm font-semibold">
                  Delete Leftover Folder Remnant
                </h3>
              </div>
              <button
                type="button"
                disabled={cleaningLeftovers}
                onClick={() => setConfirmDeleteLeftover(null)}
                className="p-1 text-neutral-500 hover:text-black dark:hover:text-white cursor-pointer"
                aria-label="Close dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3">
              <p className="text-xs text-neutral-600 dark:text-neutral-300">
                You are about to permanently delete this unused leftover folder and all files inside it:
              </p>

              <div className="p-3 border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0A0A0A] space-y-1.5 font-mono text-xs">
                <div className="font-semibold text-black dark:text-white break-all">
                  {confirmDeleteLeftover.name}
                </div>
                <div className="text-[11px] text-neutral-500 dark:text-neutral-400 break-all select-all">
                  {confirmDeleteLeftover.path}
                </div>
                <div className="text-[11px] text-neutral-500 dark:text-neutral-400 pt-1">
                  Category: {confirmDeleteLeftover.categoryLabel} · Size:{' '}
                  {formatBytes(confirmDeleteLeftover.sizeBytes)} ({confirmDeleteLeftover.fileCount} files)
                </div>
              </div>

              <p className="text-xs text-neutral-500 dark:text-neutral-400 italic">
                Reason: {confirmDeleteLeftover.reason}
              </p>
            </div>

            <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-t border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0A0A0A]">
              <button
                type="button"
                disabled={cleaningLeftovers}
                onClick={() => setConfirmDeleteLeftover(null)}
                className="px-4 py-2 text-xs font-medium border border-neutral-300 dark:border-neutral-700 text-black dark:text-white hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors cursor-pointer"
              >
                Cancel
              </button>

              <button
                type="button"
                disabled={cleaningLeftovers}
                onClick={() => void handleDeleteSingleLeftover(confirmDeleteLeftover)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-black text-white dark:bg-white dark:text-black hover:opacity-85 disabled:opacity-40 transition-opacity cursor-pointer font-mono"
              >
                {cleaningLeftovers ? 'Deleting...' : 'Confirm Delete Folder'}
              </button>
            </div>
          </div>
        </div>
      )}

      {batchDeleteLeftoversModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 dark:bg-black/80 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="batch-leftovers-title"
            className="w-full max-w-xl border border-black dark:border-white bg-white dark:bg-[#0D0D0D] text-black dark:text-white"
          >
            <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-neutral-200 dark:border-neutral-800">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-500" />
                <h3 id="batch-leftovers-title" className="text-sm font-semibold">
                  Clean {selectedLeftoverIds.size} Selected Leftover Folder(s)
                </h3>
              </div>
              <button
                type="button"
                disabled={cleaningLeftovers}
                onClick={() => setBatchDeleteLeftoversModal(false)}
                className="p-1 text-neutral-500 hover:text-black dark:hover:text-white cursor-pointer"
                aria-label="Close dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <p className="text-xs text-neutral-600 dark:text-neutral-300">
                You are about to permanently remove{' '}
                <strong className="text-black dark:text-white font-semibold">
                  {selectedLeftoverIds.size} leftover folder(s)
                </strong>{' '}
                from disk, reclaiming{' '}
                <strong className="text-black dark:text-white font-semibold">
                  {formatBytes(selectedLeftoverBytes)}
                </strong>
                . These are residual folders left behind by uninstalled software.
              </p>

              <div className="max-h-52 overflow-y-auto border border-neutral-200 dark:border-neutral-800 divide-y divide-neutral-100 dark:divide-neutral-900">
                {leftovers
                  .filter((f) => selectedLeftoverIds.has(f.id))
                  .map((f) => (
                    <div
                      key={f.id}
                      className="px-3.5 py-2 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-mono font-medium text-black dark:text-white truncate">
                          {f.name}
                        </div>
                        <div
                          className="font-mono text-[10px] text-neutral-400 dark:text-neutral-500 truncate"
                          title={f.path}
                        >
                          {f.path}
                        </div>
                      </div>
                      <span className="font-mono text-[11px] shrink-0 tabular-nums text-neutral-500 dark:text-neutral-400">
                        {formatBytes(f.sizeBytes)}
                      </span>
                    </div>
                  ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-t border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0A0A0A]">
              <button
                type="button"
                disabled={cleaningLeftovers}
                onClick={() => setBatchDeleteLeftoversModal(false)}
                className="px-4 py-2 text-xs font-medium border border-neutral-300 dark:border-neutral-700 text-black dark:text-white hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors cursor-pointer"
              >
                Cancel
              </button>

              <button
                type="button"
                disabled={cleaningLeftovers || selectedLeftoverIds.size === 0}
                onClick={() => void handleDeleteBatchLeftovers()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-black text-white dark:bg-white dark:text-black hover:opacity-85 disabled:opacity-40 transition-opacity cursor-pointer font-mono"
              >
                {cleaningLeftovers
                  ? 'Cleaning...'
                  : `Confirm Clean (${selectedLeftoverIds.size})`}
              </button>
            </div>
          </div>
        </div>
      )}

      {batchModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 dark:bg-black/80 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="batch-delete-title"
            className="w-full max-w-xl border border-black dark:border-white bg-white dark:bg-[#0D0D0D] text-black dark:text-white"
          >
            <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-neutral-200 dark:border-neutral-800">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <h3 id="batch-delete-title" className="text-sm font-semibold">
                  {batchIsCheckAllWarning
                    ? 'System Warning: Delete All Checked Files'
                    : `Delete ${selectedItems.length} Checked File(s)`}
                </h3>
              </div>
              <button
                type="button"
                disabled={batchDeleting}
                onClick={() => setBatchModalOpen(false)}
                className="p-1 text-neutral-500 hover:text-black dark:hover:text-white cursor-pointer"
                aria-label="Close delete confirmation"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {batchIsCheckAllWarning ? (
                <div className="p-4 border border-black dark:border-white bg-neutral-950 text-white dark:bg-white dark:text-black space-y-1.5">
                  <p className="text-xs font-semibold uppercase tracking-wider font-mono">
                    Warning: This action might break the machine
                  </p>
                  <p className="text-xs leading-relaxed opacity-90">
                    You selected Check All to delete every flagged item simultaneously. Deleting likely false positives, packed runtime binaries, or developer tools can disable installed apps or destabilize your operating system.
                  </p>
                </div>
              ) : (
                <p className="text-xs text-neutral-600 dark:text-neutral-300">
                  You are about to permanently remove {selectedItems.length}{' '}
                  selected file(s) from disk. This action cannot be undone.
                </p>
              )}

              <div className="max-h-48 overflow-y-auto border border-neutral-200 dark:border-neutral-800 divide-y divide-neutral-100 dark:divide-neutral-900">
                {selectedItems.map((item) => (
                  <div
                    key={item.id}
                    className="px-3 py-2 flex items-center justify-between gap-3 text-xs"
                  >
                    <span
                      className="font-mono truncate text-black dark:text-white"
                      title={item.path}
                    >
                      {item.path}
                    </span>
                    <span className="font-mono text-[10px] uppercase shrink-0 text-neutral-500 dark:text-neutral-400">
                      {item.recommendation === 'review_false_positive'
                        ? 'False Positive'
                        : 'Necessary'}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-t border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0A0A0A]">
              <button
                type="button"
                disabled={batchDeleting}
                onClick={() => setBatchModalOpen(false)}
                className="px-4 py-2 text-xs font-medium border border-neutral-300 dark:border-neutral-700 text-black dark:text-white hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors cursor-pointer"
              >
                Cancel
              </button>

              <button
                type="button"
                disabled={
                  batchDeleting ||
                  (batchIsCheckAllWarning && lockSeconds > 0)
                }
                onClick={() => void handleConfirmBatchDelete()}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-black text-white dark:bg-white dark:text-black hover:opacity-85 disabled:opacity-40 disabled:cursor-not-allowed transition-opacity cursor-pointer font-mono tabular-nums"
              >
                {batchDeleting
                  ? 'Deleting...'
                  : batchIsCheckAllWarning && lockSeconds > 0
                    ? `Confirm Delete (Locked ${lockSeconds}s)`
                    : `Confirm Delete (${selectedItems.length})`}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
