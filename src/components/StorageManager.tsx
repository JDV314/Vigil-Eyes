import {
  ArrowUp,
  ChevronDown,
  ChevronRight,
  File,
  Folder,
  FolderOpen,
  HardDrive,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { StorageAnalysisReport, StorageNode } from '../types.ts';
import { formatBytes } from '../utils/format.ts';
import { buildTreemapRects, getClientExtensionColor } from '../utils/treemap.ts';

interface StorageManagerProps {
  targetPath: string;
  quickPaths: { label: string; path: string }[];
  liveCurrentPath: string;
  isScanning: boolean;
  detectedPaths: Set<string>;
  refreshSignal: number;
  onSelectTargetPath: (path: string) => void;
  onOpenLocation: (path: string) => void;
  onNotice: (msg: string) => void;
}

type StorageViewMode = 'tree' | 'files';

function isPathInsideOrEqual(candidatePath: string, folderPath: string): boolean {
  if (!candidatePath || !folderPath) return false;
  if (candidatePath === folderPath) return true;
  return (
    candidatePath.startsWith(folderPath + '/') ||
    candidatePath.startsWith(folderPath + '\\')
  );
}

function formatShortDate(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    month: '2-digit',
    day: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function nodeMatchesFilter(node: StorageNode, query: string): boolean {
  if (!query) return true;
  const q = query.toLowerCase();

  if (node.type === 'file') {
    return (
      node.name.toLowerCase().includes(q) ||
      node.path.toLowerCase().includes(q)
    );
  }

  if (
    node.name.toLowerCase().includes(q) ||
    node.path.toLowerCase().includes(q)
  ) {
    return true;
  }

  return (node.children || []).some((child) => nodeMatchesFilter(child, query));
}

interface StorageTreeRowProps {
  node: StorageNode;
  depth: number;
  expandedSet: Set<string>;
  selectedPath: string | null;
  liveCurrentPath: string;
  isScanning: boolean;
  detectedPaths: Set<string>;
  searchQuery: string;
  onToggleExpand: (path: string) => void;
  onSelect: (node: StorageNode) => void;
  onDrillDown: (dirPath: string) => void;
  onOpenLocation: (path: string) => void;
}

function StorageTreeRows({
  node,
  depth,
  expandedSet,
  selectedPath,
  liveCurrentPath,
  isScanning,
  detectedPaths,
  searchQuery,
  onToggleExpand,
  onSelect,
  onDrillDown,
  onOpenLocation,
}: StorageTreeRowProps) {
  if (!nodeMatchesFilter(node, searchQuery)) {
    return null;
  }

  const isDir = node.type === 'directory';
  const children = node.children || [];
  const isExpanded = isDir && (expandedSet.has(node.path) || Boolean(searchQuery));
  const isSelected = selectedPath === node.path;

  const isActiveFile = isScanning && !isDir && liveCurrentPath === node.path;
  const isActiveFolderBranch =
    isScanning && isDir && isPathInsideOrEqual(liveCurrentPath, node.path);
  const hasExpandedActiveChild =
    isActiveFolderBranch &&
    isExpanded &&
    children.some(
      (c) =>
        c.type === 'directory' && isPathInsideOrEqual(liveCurrentPath, c.path)
    );
  const isCurrentCheckingFolder =
    isActiveFolderBranch && !hasExpandedActiveChild;

  const isThreat = detectedPaths.has(node.path);

  const rowClasses = isThreat
    ? 'bg-neutral-950 text-white dark:bg-white dark:text-black font-medium'
    : isCurrentCheckingFolder
      ? 'bg-neutral-800 text-white dark:bg-neutral-200 dark:text-black font-semibold border-l-4 border-l-black dark:border-l-white'
      : isActiveFolderBranch || isActiveFile
        ? 'bg-neutral-200/80 dark:bg-neutral-800/80 text-black dark:text-white font-medium border-l-2 border-l-black dark:border-l-white'
        : isSelected
          ? 'bg-neutral-100 dark:bg-neutral-900 text-black dark:text-white'
          : 'hover:bg-neutral-50 dark:hover:bg-neutral-900/60 text-neutral-800 dark:text-neutral-200';

  const mutedTextClass = isThreat
    ? 'text-white/80 dark:text-black/80'
    : isCurrentCheckingFolder
      ? 'text-white/85 dark:text-black/85'
      : 'text-neutral-500 dark:text-neutral-400';

  const extColor = !isDir ? getClientExtensionColor(node.extension) : '';

  return (
    <>
      <div
        onClick={() => onSelect(node)}
        onDoubleClick={() =>
          isDir ? onDrillDown(node.path) : onOpenLocation(node.path)
        }
        className={`grid grid-cols-12 items-center gap-2 px-3 py-1.5 text-xs border-b border-neutral-100 dark:border-neutral-900 cursor-pointer transition-colors ${rowClasses}`}
      >
        <div
          className="col-span-5 flex items-center gap-1.5 min-w-0"
          style={{ paddingLeft: `${depth * 14}px` }}
        >
          {isDir ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleExpand(node.path);
              }}
              aria-label={isExpanded ? 'Collapse folder' : 'Expand folder'}
              className={`p-0.5 shrink-0 cursor-pointer ${mutedTextClass}`}
            >
              {isExpanded ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
            </button>
          ) : (
            <span className="w-4 shrink-0" />
          )}

          <span className="shrink-0 flex items-center gap-1">
            {isDir ? (
              isExpanded ? (
                <FolderOpen className="w-3.5 h-3.5 text-amber-500" />
              ) : (
                <Folder className="w-3.5 h-3.5 text-amber-500" />
              )
            ) : isThreat ? (
              <ShieldAlert className="w-3.5 h-3.5" />
            ) : (
              <>
                <span
                  className="ve-swatch-square w-2 h-2 inline-block shrink-0"
                  style={{ backgroundColor: extColor }}
                />
                <File className="w-3.5 h-3.5 text-neutral-400 dark:text-neutral-500" />
              </>
            )}
          </span>

          <span className="truncate font-mono text-[12px]" title={node.path}>
            {node.name}
          </span>

          {isCurrentCheckingFolder && !isThreat && (
            <span className="inline-flex items-center gap-1 font-mono text-[10px] tracking-wider uppercase font-semibold shrink-0 ml-1">
              <span className="w-1.5 h-1.5 bg-white dark:bg-black animate-pulse" />
              CHECKING
            </span>
          )}
          {isThreat && (
            <span className="font-mono text-[10px] tracking-wider uppercase font-semibold shrink-0 ml-1">
              THREAT
            </span>
          )}
        </div>

        <div className="col-span-2 flex items-center gap-1.5 min-w-0">
          <div className="flex-1 h-2 bg-neutral-200 dark:bg-neutral-800 border border-neutral-300/60 dark:border-neutral-700 overflow-hidden">
            <div
              className="ve-progress-fill h-full bg-neutral-700 dark:bg-neutral-300"
              style={{ width: `${Math.min(100, node.percentOfParent)}%` }}
            />
          </div>
          <span
            className={`font-mono text-[11px] tabular-nums w-11 text-right shrink-0 ${mutedTextClass}`}
          >
            {node.percentOfParent.toFixed(1)}%
          </span>
        </div>

        <div className="col-span-1 text-right font-mono text-[11px] tabular-nums truncate">
          {formatBytes(node.size)}
        </div>

        <div
          className={`col-span-1 text-right font-mono text-[11px] tabular-nums hidden sm:block ${mutedTextClass}`}
        >
          {node.itemsCount.toLocaleString()}
        </div>

        <div
          className={`col-span-1 text-right font-mono text-[11px] tabular-nums hidden md:block ${mutedTextClass}`}
        >
          {node.filesCount.toLocaleString()}
        </div>

        <div
          className={`col-span-2 text-right font-mono text-[11px] tabular-nums truncate hidden lg:block ${mutedTextClass}`}
        >
          {formatShortDate(node.modifiedAt)}
        </div>
      </div>

      {isDir &&
        isExpanded &&
        children.map((child) => (
          <StorageTreeRows
            key={child.path}
            node={child}
            depth={depth + 1}
            expandedSet={expandedSet}
            selectedPath={selectedPath}
            liveCurrentPath={liveCurrentPath}
            isScanning={isScanning}
            detectedPaths={detectedPaths}
            searchQuery={searchQuery}
            onToggleExpand={onToggleExpand}
            onSelect={onSelect}
            onDrillDown={onDrillDown}
            onOpenLocation={onOpenLocation}
          />
        ))}
    </>
  );
}

export function StorageManager({
  targetPath,
  quickPaths,
  liveCurrentPath,
  isScanning,
  detectedPaths,
  refreshSignal,
  onSelectTargetPath,
  onOpenLocation,
  onNotice,
}: StorageManagerProps) {
  const [browsePath, setBrowsePath] = useState<string>(targetPath);
  const [pathDraft, setPathDraft] = useState<string>(targetPath);
  const [analysis, setAnalysis] = useState<StorageAnalysisReport | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');

  const [viewMode, setViewMode] = useState<StorageViewMode>('tree');
  const [expandedSet, setExpandedSet] = useState<Set<string>>(() => new Set());
  const [selectedItem, setSelectedItem] = useState<{
    name: string;
    path: string;
    type: 'directory' | 'file';
    size: number;
  } | null>(null);
  const [hoveredInfo, setHoveredInfo] = useState<{
    path: string;
    size: number;
    extension: string;
  } | null>(null);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [confirmDeletePath, setConfirmDeletePath] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<boolean>(false);

  const viewWrapRef = useRef<HTMLDivElement | null>(null);
  const viewBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const treemapContainerRef = useRef<HTMLDivElement | null>(null);
  const [treemapSize, setTreemapSize] = useState<{ w: number; h: number }>({
    w: 960,
    h: 320,
  });

  useLayoutEffect(() => {
    const updateViewIndicator = () => {
      const wrap = viewWrapRef.current;
      const btn = viewBtnRefs.current[viewMode];
      if (!wrap || !btn) return;
      wrap.style.setProperty('--ve-slide-x', `${btn.offsetLeft}px`);
      wrap.style.setProperty('--ve-slide-w', `${btn.offsetWidth}px`);
    };
    updateViewIndicator();
    window.addEventListener('resize', updateViewIndicator);
    return () => window.removeEventListener('resize', updateViewIndicator);
  }, [viewMode]);

  useEffect(() => {
    const el = treemapContainerRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setTreemapSize({ w: rect.width, h: rect.height });
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [analysis]);

  const runStorageScan = useCallback(async (dirPath: string) => {
    if (!dirPath) return;
    setLoading(true);
    setErrorMsg('');
    setConfirmDeletePath(null);
    try {
      const res = await fetch(
        `/api/fs/storage?path=${encodeURIComponent(dirPath)}`
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Unable to analyze storage.');
      }
      const report = data as StorageAnalysisReport;
      setAnalysis(report);
      setBrowsePath(report.targetPath);
      setPathDraft(report.targetPath);
      setExpandedSet(new Set([report.root.path]));
      setSelectedItem({
        name: report.root.name,
        path: report.root.path,
        type: 'directory',
        size: report.root.size,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to analyze storage.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const initial = browsePath || targetPath;
    if (initial) {
      void runStorageScan(initial);
    }
  }, [targetPath, refreshSignal]);

  const handleToggleExpand = (dirPath: string) => {
    setExpandedSet((prev) => {
      const next = new Set(prev);
      if (next.has(dirPath)) next.delete(dirPath);
      else next.add(dirPath);
      return next;
    });
  };

  const handleDeleteSelected = async (itemPath: string) => {
    setDeleting(true);
    try {
      const res = await fetch('/api/fs/delete-item', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: itemPath }),
      });
      const data = await res.json();
      if (!res.ok) {
        onNotice(data.error || 'Unable to delete item.');
        return;
      }
      setConfirmDeletePath(null);
      onNotice(`Deleted ${data.deletedPath} to reclaim storage space.`);
      await runStorageScan(browsePath);
    } catch {
      onNotice('Failed to delete storage item.');
    } finally {
      setDeleting(false);
    }
  };

  const filteredTopFiles = useMemo(() => {
    if (!analysis) return [];
    const q = searchQuery.trim().toLowerCase();
    return analysis.topFiles.filter((f) => {
      if (
        q &&
        !f.name.toLowerCase().includes(q) &&
        !f.path.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [analysis, searchQuery]);

  const treemapRects = useMemo(() => {
    if (!analysis) return { folders: [], leaves: [] };
    return buildTreemapRects(
      analysis.root,
      treemapSize.w,
      treemapSize.h,
      analysis.disk.freeBytes,
      analysis.topFiles
    );
  }, [analysis, treemapSize.w, treemapSize.h]);

  const treemapFileCount = useMemo(
    () => treemapRects.leaves.filter((l) => !l.isFreeSpace).length,
    [treemapRects.leaves]
  );

  const canDeleteSelected = Boolean(
    selectedItem && analysis && selectedItem.path !== analysis.root.path
  );

  return (
    <div className="space-y-4">
      {errorMsg && (
        <section className="border border-black dark:border-white bg-white dark:bg-[#0D0D0D] px-4 py-3 text-xs font-mono text-black dark:text-white">
          {errorMsg}
        </section>
      )}

      <section className="border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0D0D0D] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div
            ref={viewWrapRef}
            className="relative flex items-center border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#080808] p-0.5 shrink-0 overflow-hidden"
          >
            <span
              aria-hidden="true"
              className="ve-pos-indicator pointer-events-none absolute inset-y-0.5 left-0 bg-black dark:bg-white"
            />
            {(
              [
                ['tree', 'Tree View'],
                ['files', 'File View'],
              ] as [StorageViewMode, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                ref={(el) => {
                  viewBtnRefs.current[id] = el;
                }}
                type="button"
                onClick={() => setViewMode(id)}
                className={`relative z-10 px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  viewMode === id
                    ? 'text-white dark:text-black'
                    : 'text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter files or folders..."
              className="pl-8 pr-3 py-1.5 text-xs font-mono border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#080808] text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-white w-52 sm:w-64"
            />
          </div>
        </div>

        {selectedItem && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span
              className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400 max-w-[220px] truncate"
              title={selectedItem.path}
            >
              {selectedItem.name} ({formatBytes(selectedItem.size)})
            </span>

            {selectedItem.type === 'directory' &&
              analysis &&
              selectedItem.path !== analysis.root.path && (
                <button
                  type="button"
                  onClick={() => void runStorageScan(selectedItem.path)}
                  className="px-2.5 py-1 text-[11px] font-medium border border-neutral-300 dark:border-neutral-700 text-black dark:text-white hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors cursor-pointer"
                >
                  Open Folder
                </button>
              )}

            {selectedItem.type === 'directory' && (
              <button
                type="button"
                onClick={() => {
                  onSelectTargetPath(selectedItem.path);
                  onNotice(`Scan target set to ${selectedItem.path}`);
                }}
                className="px-2.5 py-1 text-[11px] font-medium border border-neutral-300 dark:border-neutral-700 text-black dark:text-white hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors cursor-pointer"
              >
                Set Scan Target
              </button>
            )}

            <button
              type="button"
              onClick={() => onOpenLocation(selectedItem.path)}
              className="px-2.5 py-1 text-[11px] font-medium border border-neutral-300 dark:border-neutral-700 text-black dark:text-white hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors cursor-pointer"
            >
              Locate
            </button>

            {canDeleteSelected &&
              (confirmDeletePath === selectedItem.path ? (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={() => void handleDeleteSelected(selectedItem.path)}
                    className="px-2.5 py-1 text-[11px] font-semibold bg-red-600 text-white hover:bg-red-700 disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    {deleting ? 'Deleting...' : 'Confirm Delete'}
                  </button>
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={() => setConfirmDeletePath(null)}
                    className="px-2 py-1 text-[11px] border border-neutral-300 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeletePath(selectedItem.path)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-neutral-300 dark:border-neutral-700 text-black dark:text-white hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  Delete
                </button>
              ))}
          </div>
        )}
      </section>

      <section className="border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0D0D0D] flex flex-col h-[390px]">
          {viewMode === 'tree' ? (
            <>
              <div className="grid grid-cols-12 gap-2 px-3 py-2 text-[11px] font-medium text-neutral-500 dark:text-neutral-400 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0A0A0A] shrink-0">
                <div className="col-span-5">Folder / File</div>
                <div className="col-span-2">% of Parent</div>
                <div className="col-span-1 text-right">Size</div>
                <div className="col-span-1 text-right hidden sm:block">Items</div>
                <div className="col-span-1 text-right hidden md:block">Files</div>
                <div className="col-span-2 text-right hidden lg:block">
                  Modified
                </div>
              </div>

              <div className="flex-1 overflow-y-auto">
                {!analysis ? (
                  <div className="p-6 text-center text-xs text-neutral-500 dark:text-neutral-400">
                    {loading
                      ? 'Scanning filesystem storage tree...'
                      : 'Click Scan Storage to analyze directory space.'}
                  </div>
                ) : (
                  <StorageTreeRows
                    node={analysis.root}
                    depth={0}
                    expandedSet={expandedSet}
                    selectedPath={selectedItem?.path || null}
                    liveCurrentPath={liveCurrentPath}
                    isScanning={isScanning}
                    detectedPaths={detectedPaths}
                    searchQuery={searchQuery}
                    onToggleExpand={handleToggleExpand}
                    onSelect={(node) => {
                      setConfirmDeletePath(null);
                      setSelectedItem({
                        name: node.name,
                        path: node.path,
                        type: node.type,
                        size: node.size,
                      });
                    }}
                    onDrillDown={(p) => void runStorageScan(p)}
                    onOpenLocation={onOpenLocation}
                  />
                )}
              </div>
            </>
          ) : (
            <>
              <div className="grid grid-cols-12 gap-2 px-3 py-2 text-[11px] font-medium text-neutral-500 dark:text-neutral-400 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0A0A0A] shrink-0">
                <div className="col-span-6">File Path</div>
                <div className="col-span-2 text-right">% of Total</div>
                <div className="col-span-2 text-right">Size</div>
                <div className="col-span-2 text-right">Modified</div>
              </div>

              <div className="flex-1 overflow-y-auto">
                {filteredTopFiles.length === 0 ? (
                  <div className="p-6 text-center text-xs text-neutral-500 dark:text-neutral-400">
                    No files match the current filter.
                  </div>
                ) : (
                  filteredTopFiles.map((file) => {
                    const isFileChecking =
                      isScanning && liveCurrentPath === file.path;
                    const isThreat = detectedPaths.has(file.path);
                    const isSelected = selectedItem?.path === file.path;

                    return (
                      <div
                        key={file.path}
                        onClick={() => {
                          setConfirmDeletePath(null);
                          setSelectedItem({
                            name: file.name,
                            path: file.path,
                            type: 'file',
                            size: file.size,
                          });
                        }}
                        onDoubleClick={() => onOpenLocation(file.path)}
                        className={`grid grid-cols-12 items-center gap-2 px-3 py-1.5 text-xs border-b border-neutral-100 dark:border-neutral-900 cursor-pointer transition-colors ${
                          isThreat
                            ? 'bg-neutral-950 text-white dark:bg-white dark:text-black font-medium'
                            : isFileChecking
                              ? 'bg-neutral-800 text-white dark:bg-neutral-200 dark:text-black font-semibold border-l-4 border-l-black dark:border-l-white'
                              : isSelected
                                ? 'bg-neutral-100 dark:bg-neutral-900 text-black dark:text-white'
                                : 'hover:bg-neutral-50 dark:hover:bg-neutral-900/60 text-neutral-800 dark:text-neutral-200'
                        }`}
                      >
                        <div className="col-span-6 flex items-center gap-2 min-w-0">
                          <span
                            className="ve-swatch-square w-2.5 h-2.5 shrink-0"
                            style={{ backgroundColor: file.color }}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono text-[12px] truncate">
                                {file.name}
                              </span>
                              {isFileChecking && (
                                <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase font-semibold shrink-0">
                                  <span className="w-1.5 h-1.5 bg-white dark:bg-black animate-pulse" />
                                  CHECKING
                                </span>
                              )}
                            </div>
                            <div className="font-mono text-[10px] text-neutral-500 dark:text-neutral-400 truncate">
                              {file.path}
                            </div>
                          </div>
                        </div>

                        <div className="col-span-2 text-right font-mono text-[11px] tabular-nums text-neutral-500 dark:text-neutral-400">
                          {file.percentOfTotal.toFixed(1)}%
                        </div>
                        <div className="col-span-2 text-right font-mono text-[11px] tabular-nums">
                          {formatBytes(file.size)}
                        </div>
                        <div className="col-span-2 text-right font-mono text-[11px] tabular-nums text-neutral-500 dark:text-neutral-400 truncate">
                          {formatShortDate(file.modifiedAt)}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </>
          )}
      </section>

      <section className="border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0D0D0D] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <HardDrive className="w-4 h-4 text-black dark:text-white shrink-0" />
            <div>
              <h2 className="text-base font-semibold tracking-tight text-black dark:text-white">
                Storage Manager
              </h2>
              <p className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400">
                {loading
                  ? 'Analyzing disk tree & extension sizes...'
                  : analysis
                    ? `Scan complete in ${(analysis.scanDurationMs / 1000).toFixed(2)}s${analysis.truncated ? ' (capped at 45,000 entries)' : ''}`
                    : 'Select a folder or drive to inspect storage usage.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 flex-1 max-w-2xl justify-end">
            {quickPaths.length > 0 && (
              <select
                aria-label="Quick storage target"
                value={
                  quickPaths.some((q) => q.path === pathDraft) ? pathDraft : ''
                }
                onChange={(e) => {
                  if (!e.target.value) return;
                  setPathDraft(e.target.value);
                  void runStorageScan(e.target.value);
                }}
                className="px-2.5 py-2 text-xs font-medium border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#080808] text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-white cursor-pointer"
              >
                <option value="" disabled>
                  Quick Drives
                </option>
                {quickPaths.map((qp) => (
                  <option key={qp.path} value={qp.path}>
                    {qp.label}
                  </option>
                ))}
              </select>
            )}

            <input
              type="text"
              value={pathDraft}
              onChange={(e) => setPathDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  void runStorageScan(pathDraft);
                }
              }}
              placeholder="Directory or drive path..."
              className="flex-1 min-w-[200px] px-3 py-2 text-xs font-mono border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#080808] text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-white"
            />

            <button
              type="button"
              disabled={!analysis?.parentPath || loading}
              onClick={() =>
                analysis?.parentPath && void runStorageScan(analysis.parentPath)
              }
              className="p-2 border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 disabled:opacity-35 transition-colors cursor-pointer"
              title="Up to parent directory"
            >
              <ArrowUp className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={() => void runStorageScan(pathDraft || browsePath)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-black text-white dark:bg-white dark:text-black hover:opacity-85 disabled:opacity-50 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
              />
              {loading ? 'Scanning...' : 'Scan Storage'}
            </button>
          </div>
        </div>

        {analysis && (
          <div className="space-y-2.5 pt-1 border-t border-neutral-200 dark:border-neutral-800">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs pt-2">
              <div>
                <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  Total Disk Space
                </div>
                <div className="font-mono font-semibold tabular-nums text-black dark:text-white mt-0.5">
                  {formatBytes(analysis.disk.totalBytes)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  Space Used
                </div>
                <div className="font-mono font-semibold tabular-nums text-black dark:text-white mt-0.5">
                  {formatBytes(analysis.disk.usedBytes)}{' '}
                  <span className="text-neutral-500 dark:text-neutral-400 font-normal">
                    ({analysis.disk.usedPercent}%)
                  </span>
                </div>
              </div>
              <div>
                <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  Space Free
                </div>
                <div className="font-mono font-semibold tabular-nums text-black dark:text-white mt-0.5">
                  {formatBytes(analysis.disk.freeBytes)}{' '}
                  <span className="text-neutral-500 dark:text-neutral-400 font-normal">
                    ({analysis.disk.freePercent}%)
                  </span>
                </div>
              </div>
              <div>
                <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  Selected Target Size
                </div>
                <div className="font-mono font-semibold tabular-nums text-black dark:text-white mt-0.5">
                  {formatBytes(analysis.root.size)}{' '}
                  <span className="text-neutral-500 dark:text-neutral-400 font-normal">
                    ({analysis.root.filesCount.toLocaleString()} files)
                  </span>
                </div>
              </div>
            </div>

            <div
              role="progressbar"
              aria-valuenow={analysis.disk.usedPercent}
              aria-valuemin={0}
              aria-valuemax={100}
              className="w-full h-2 bg-neutral-200 dark:bg-neutral-800 overflow-hidden"
            >
              <div
                className="ve-progress-fill h-full bg-black dark:bg-white"
                style={{ width: `${analysis.disk.usedPercent}%` }}
              />
            </div>
          </div>
        )}
      </section>

      <section className="border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0D0D0D] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0A0A0A]">
          <span className="font-mono text-[11px] text-neutral-600 dark:text-neutral-300 truncate">
            [{analysis?.targetPath || browsePath}] · {treemapFileCount} individual files
          </span>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-mono text-neutral-500 dark:text-neutral-400">
              <span
                aria-hidden="true"
                className="ve-swatch-square w-2.5 h-2.5 border border-black/20 dark:border-white/20 bg-[#71717A]"
              />
              <span>Free</span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-[10px] font-mono text-neutral-500 dark:text-neutral-400">
              <span>Smaller</span>
              <span
                aria-hidden="true"
                className="w-20 h-2 border border-black/20 dark:border-white/20"
                style={{
                  backgroundImage:
                    'linear-gradient(to right, rgb(46, 170, 96), rgb(224, 152, 44), rgb(240, 26, 26))',
                }}
              />
              <span>Larger</span>
            </span>
            <span className="text-[11px] text-neutral-500 dark:text-neutral-400 hidden sm:inline">
              Click to select · Double-click folder to open
            </span>
          </div>
        </div>

        <div
          ref={treemapContainerRef}
          onMouseLeave={() => setHoveredInfo(null)}
          className="relative w-full h-[330px] bg-neutral-950 select-none overflow-hidden"
        >
          {treemapRects.folders.map((folder) => {
            const folderScanning =
              isScanning && isPathInsideOrEqual(liveCurrentPath, folder.path);
            const isSelected = selectedItem?.path === folder.path;

            return (
              <div
                key={folder.id}
                onMouseEnter={() =>
                  setHoveredInfo({
                    path: folder.path,
                    size: folder.size,
                    extension: 'folder',
                  })
                }
                onClick={() => {
                  setConfirmDeletePath(null);
                  setSelectedItem({
                    name: folder.name,
                    path: folder.path,
                    type: 'directory',
                    size: folder.size,
                  });
                }}
                onDoubleClick={() => void runStorageScan(folder.path)}
                style={{
                  left: `${folder.x}px`,
                  top: `${folder.y}px`,
                  width: `${folder.w}px`,
                  height: `${folder.h}px`,
                }}
                className={`absolute border transition-opacity cursor-pointer ${
                  folderScanning
                    ? 'border-white ring-1 ring-white z-20'
                    : isSelected
                      ? 'border-white z-10'
                      : 'border-neutral-700/90'
                } bg-neutral-900/90`}
              >
                {folder.isHeaderContainer && (
                  <div
                    className={`h-4 px-1.5 text-[10px] font-mono truncate leading-4 ${
                      folderScanning
                        ? 'bg-white text-black font-semibold'
                        : 'bg-neutral-800 text-neutral-200'
                    }`}
                  >
                    {folder.name}/ ({formatBytes(folder.size)})
                  </div>
                )}
              </div>
            );
          })}

          {treemapRects.leaves.map((leaf) => {
            if (leaf.isFreeSpace) {
              return (
                <div
                  key={leaf.id}
                  onMouseEnter={() =>
                    setHoveredInfo({
                      path: leaf.path,
                      size: leaf.size,
                      extension: `${analysis?.disk.freePercent ?? 0}% free`,
                    })
                  }
                  style={{
                    left: `${leaf.x}px`,
                    top: `${leaf.y}px`,
                    width: `${leaf.w}px`,
                    height: `${leaf.h}px`,
                    backgroundColor: leaf.color,
                    backgroundImage:
                      'linear-gradient(135deg, rgba(255,255,255,0.10) 0%, rgba(0,0,0,0.25) 100%)',
                  }}
                  className="absolute border border-neutral-500/70 overflow-hidden select-none"
                  title={`Space Free (${formatBytes(leaf.size)})`}
                >
                  {leaf.w >= 54 && leaf.h >= 24 && (
                    <div className="px-1.5 py-1 text-[10px] font-mono text-neutral-100 drop-shadow-[0_1px_1px_rgba(0,0,0,0.85)] truncate">
                      Space Free ({formatBytes(leaf.size)})
                    </div>
                  )}
                </div>
              );
            }

            const isLeafScanning =
              isScanning && isPathInsideOrEqual(liveCurrentPath, leaf.path);
            const isSelected = selectedItem?.path === leaf.path;

            return (
              <div
                key={leaf.id}
                onMouseEnter={() =>
                  setHoveredInfo({
                    path: leaf.path,
                    size: leaf.size,
                    extension: leaf.extension,
                  })
                }
                onClick={() => {
                  setConfirmDeletePath(null);
                  setSelectedItem({
                    name: leaf.name,
                    path: leaf.path,
                    type: leaf.type,
                    size: leaf.size,
                  });
                }}
                onDoubleClick={() =>
                  leaf.type === 'directory'
                    ? void runStorageScan(leaf.path)
                    : onOpenLocation(leaf.path)
                }
                style={{
                  left: `${leaf.x}px`,
                  top: `${leaf.y}px`,
                  width: `${leaf.w}px`,
                  height: `${leaf.h}px`,
                  backgroundColor: leaf.color,
                  backgroundImage:
                    'linear-gradient(135deg, rgba(255,255,255,0.22) 0%, rgba(0,0,0,0.34) 100%)',
                }}
                className={`absolute border cursor-pointer transition-opacity overflow-hidden ${
                  isLeafScanning
                    ? 'border-2 border-white ring-2 ring-white animate-pulse z-30'
                    : isSelected
                      ? 'border-2 border-white z-20'
                      : 'border-black/60 hover:border-white/90'
                }`}
                title={`${leaf.path} (${formatBytes(leaf.size)})`}
              >
                {leaf.w >= 64 && leaf.h >= 24 && (
                  <div className="px-1 py-0.5 text-[10px] font-mono text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.9)] truncate">
                    {leaf.name}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-4 px-4 py-2 border-t border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0A0A0A] text-[11px] font-mono">
          <span
            className="truncate text-neutral-700 dark:text-neutral-300"
            title={hoveredInfo?.path || selectedItem?.path || ''}
          >
            {hoveredInfo
              ? hoveredInfo.path
              : selectedItem
                ? selectedItem.path
                : 'Hover any treemap block to inspect file path and size.'}
          </span>
          <span className="text-neutral-500 dark:text-neutral-400 shrink-0 tabular-nums">
            {hoveredInfo
              ? `${formatBytes(hoveredInfo.size)} · ${hoveredInfo.extension}`
              : selectedItem
                ? `${formatBytes(selectedItem.size)} · ${selectedItem.type}`
                : ''}
          </span>
        </div>
      </section>
    </div>
  );
}
