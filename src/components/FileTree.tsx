import {
  ArrowUp,
  ChevronDown,
  ChevronRight,
  File,
  Folder,
  FolderOpen,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { FileTreeNode } from '../types.ts';
import { formatBytes } from '../utils/format.ts';

interface FileTreeProps {
  targetPath: string;
  onSelectTargetPath: (path: string) => void;
  onOpenLocation: (path: string) => void;
  quickPaths: { label: string; path: string }[];
  refreshSignal: number;
  liveCurrentPath: string;
  isScanning: boolean;
  detectedPaths: Set<string>;
}

function getFolderWeight(
  sizeBytes: number,
  maxSiblingBytes: number
): {
  percent: number;
  barColorClass: string;
  tierLabel: string;
} {
  if (sizeBytes <= 0 || maxSiblingBytes <= 0) {
    return {
      percent: 0,
      barColorClass: 'bg-white',
      tierLabel: 'Lightest',
    };
  }
  const logSize = Math.log10(sizeBytes / 1024 + 1);
  const logMax = Math.log10(maxSiblingBytes / 1024 + 1);
  const ratio = logMax > 0 ? Math.min(1, logSize / logMax) : 0;
  const percent = Math.max(10, Math.round(ratio * 100));

  if (ratio >= 0.78) {
    return {
      percent,
      barColorClass: 'bg-red-500',
      tierLabel: 'Heaviest',
    };
  }
  if (ratio >= 0.42) {
    return {
      percent,
      barColorClass: 'bg-yellow-400',
      tierLabel: 'Medium',
    };
  }
  return {
    percent,
    barColorClass: 'bg-white',
    tierLabel: 'Lightest',
  };
}

function getMaxDirSize(nodes: FileTreeNode[]): number {
  let max = 0;
  for (const n of nodes) {
    if (n.type === 'directory' && n.size > max) {
      max = n.size;
    }
  }
  return max;
}

interface TreeBranchProps {
  node: FileTreeNode;
  depth: number;
  maxSiblingDirSize: number;
  expandedMap: Record<string, FileTreeNode[]>;
  loadingMap: Record<string, boolean>;
  onToggleDir: (dirPath: string) => void;
  onSelectTargetPath: (dirPath: string) => void;
  onOpenLocation: (filePath: string) => void;
  liveCurrentPath: string;
  isScanning: boolean;
  detectedPaths: Set<string>;
}

function isPathInsideOrEqual(candidatePath: string, folderPath: string): boolean {
  if (!candidatePath || !folderPath) return false;
  if (candidatePath === folderPath) return true;
  return (
    candidatePath.startsWith(folderPath + '/') ||
    candidatePath.startsWith(folderPath + '\\')
  );
}

function TreeBranch({
  node,
  depth,
  maxSiblingDirSize,
  expandedMap,
  loadingMap,
  onToggleDir,
  onSelectTargetPath,
  onOpenLocation,
  liveCurrentPath,
  isScanning,
  detectedPaths,
}: TreeBranchProps) {
  const isDir = node.type === 'directory';
  const isExpanded = Boolean(expandedMap[node.path]);
  const isLoading = Boolean(loadingMap[node.path]);
  const children = expandedMap[node.path] || [];
  const maxChildDirSize = isDir && isExpanded ? getMaxDirSize(children) : 0;

  const isActiveFile = isScanning && !isDir && liveCurrentPath === node.path;
  const isActiveFolderBranch =
    isScanning && isDir && isPathInsideOrEqual(liveCurrentPath, node.path);
  const hasExpandedActiveChild =
    isActiveFolderBranch &&
    isExpanded &&
    children.some(
      (c) => c.type === 'directory' && isPathInsideOrEqual(liveCurrentPath, c.path)
    );
  const isCurrentCheckingFolder = isActiveFolderBranch && !hasExpandedActiveChild;

  const isThreat = detectedPaths.has(node.path) || node.scanState === 'threat';
  const isClean = !isThreat && node.scanState === 'clean';
  const isQuarantined = node.scanState === 'quarantined';
  const folderWeight = isDir
    ? getFolderWeight(node.size, maxSiblingDirSize)
    : null;

  return (
    <div>
      <div
        className={`group flex items-center justify-between gap-2 py-1.5 px-2 text-xs transition-colors border-b border-neutral-100 dark:border-neutral-900 ${
          isThreat
            ? 'bg-neutral-950 text-white dark:bg-white dark:text-black font-medium'
            : isCurrentCheckingFolder
              ? 'bg-neutral-800 text-white dark:bg-neutral-200 dark:text-black font-semibold border-l-4 border-l-black dark:border-l-white'
              : isActiveFolderBranch || isActiveFile
                ? 'bg-neutral-200/80 dark:bg-neutral-800/80 text-black dark:text-white font-medium border-l-2 border-l-black dark:border-l-white'
                : 'hover:bg-neutral-50 dark:hover:bg-neutral-900/60 text-neutral-800 dark:text-neutral-200'
        }`}
        style={{ paddingLeft: `${depth * 14 + 8}px` }}
      >
        <button
          type="button"
          onClick={() => (isDir ? onToggleDir(node.path) : onOpenLocation(node.path))}
          className="flex items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer focus-visible:outline-none focus-visible:underline"
          title={node.path}
        >
          {isDir ? (
            <span
              className={`shrink-0 ${
                isCurrentCheckingFolder
                  ? 'text-white/80 dark:text-black/80'
                  : 'text-neutral-500 dark:text-neutral-400'
              }`}
            >
              {isExpanded ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
            </span>
          ) : (
            <span className="w-3.5 shrink-0" />
          )}

          <span className="shrink-0">
            {isDir ? (
              isExpanded ? (
                <FolderOpen className="w-3.5 h-3.5" />
              ) : (
                <Folder className="w-3.5 h-3.5" />
              )
            ) : isThreat ? (
              <ShieldAlert className="w-3.5 h-3.5" />
            ) : isClean ? (
              <ShieldCheck className="w-3.5 h-3.5 text-neutral-500 dark:text-neutral-400" />
            ) : (
              <File className="w-3.5 h-3.5 text-neutral-400 dark:text-neutral-500" />
            )}
          </span>

          <span className="truncate font-mono text-[12px]">{node.name}</span>
        </button>

        <div className="flex items-center gap-2 shrink-0">
          {isLoading && (
            <span className="text-[11px] font-mono text-neutral-400">...</span>
          )}
          {isCurrentCheckingFolder && !isThreat && (
            <span className="inline-flex items-center gap-1 font-mono text-[10px] tracking-wider uppercase font-semibold shrink-0">
              <span className="w-1.5 h-1.5 bg-white dark:bg-black animate-pulse" />
              CHECKING
            </span>
          )}
          {isDir && folderWeight && (
            <div
              className="flex items-center gap-2 shrink-0"
              title={`Folder weight: ${formatBytes(node.size)} (${folderWeight.tierLabel})`}
            >
              <div className="w-14 h-1.5 bg-neutral-300 dark:bg-neutral-800 border border-neutral-400/50 dark:border-neutral-700 overflow-hidden shrink-0">
                <div
                  className={`ve-progress-fill h-full ${folderWeight.barColorClass}`}
                  style={{ width: `${folderWeight.percent}%` }}
                />
              </div>
              <span
                className={`font-mono text-[11px] tabular-nums w-16 text-right shrink-0 ${
                  isCurrentCheckingFolder
                    ? 'text-white/85 dark:text-black/85'
                    : 'text-neutral-500 dark:text-neutral-400'
                }`}
              >
                {formatBytes(node.size)}
              </span>
            </div>
          )}
          {!isDir && (
            <span
              className={`font-mono text-[11px] tabular-nums ${
                isThreat
                  ? 'text-white/80 dark:text-black/80'
                  : 'text-neutral-400 dark:text-neutral-500'
              }`}
            >
              {formatBytes(node.size)}
            </span>
          )}
          {isThreat && (
            <span className="font-mono text-[10px] tracking-wider uppercase font-semibold">
              THREAT
            </span>
          )}
          {isQuarantined && (
            <span className="font-mono text-[10px] tracking-wider uppercase text-neutral-500">
              VAULT
            </span>
          )}
          {isDir ? (
            <button
              type="button"
              onClick={() => onSelectTargetPath(node.path)}
              className={`opacity-0 group-hover:opacity-100 focus:opacity-100 px-1.5 py-0.5 text-[10px] font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isCurrentCheckingFolder
                  ? 'border-white/40 dark:border-black/40 hover:bg-white hover:text-black dark:hover:bg-black dark:hover:text-white'
                  : 'border-neutral-300 dark:border-neutral-700 hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black'
              }`}
              title="Set folder as scan target"
            >
              Target
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onOpenLocation(node.path)}
              className={`opacity-0 group-hover:opacity-100 focus:opacity-100 px-1.5 py-0.5 text-[10px] font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isThreat
                  ? 'border-white/40 dark:border-black/40 hover:bg-white hover:text-black dark:hover:bg-black dark:hover:text-white'
                  : 'border-neutral-300 dark:border-neutral-700 hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black'
              }`}
              title="Open file location"
            >
              Locate
            </button>
          )}
        </div>
      </div>

      {isDir && isExpanded && (
        <div>
          {children.length === 0 && !isLoading ? (
            <div
              className="py-1.5 text-[11px] text-neutral-400 dark:text-neutral-600 font-mono"
              style={{ paddingLeft: `${(depth + 1) * 14 + 26}px` }}
            >
              Empty directory
            </div>
          ) : (
            children.map((child) => (
              <TreeBranch
                key={child.path}
                node={child}
                depth={depth + 1}
                maxSiblingDirSize={maxChildDirSize}
                expandedMap={expandedMap}
                loadingMap={loadingMap}
                onToggleDir={onToggleDir}
                onSelectTargetPath={onSelectTargetPath}
                onOpenLocation={onOpenLocation}
                liveCurrentPath={liveCurrentPath}
                isScanning={isScanning}
                detectedPaths={detectedPaths}
              />
            ))
          )}
        </div>
      )}
    </div>
  );
}

export function FileTree({
  targetPath,
  onSelectTargetPath,
  onOpenLocation,
  quickPaths,
  refreshSignal,
  liveCurrentPath,
  isScanning,
  detectedPaths,
}: FileTreeProps) {
  const [browsePath, setBrowsePath] = useState<string>(targetPath);
  const [parentPath, setParentPath] = useState<string | null>(null);
  const [rootNodes, setRootNodes] = useState<FileTreeNode[]>([]);
  const [expandedMap, setExpandedMap] = useState<Record<string, FileTreeNode[]>>({});
  const [loadingMap, setLoadingMap] = useState<Record<string, boolean>>({});
  const [loadingRoot, setLoadingRoot] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');

  const loadDirectory = useCallback(async (dirPath: string) => {
    setLoadingRoot(true);
    setErrorMsg('');
    try {
      const res = await fetch(
        `/api/fs/tree?path=${encodeURIComponent(dirPath)}`
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to read directory.');
      }
      setBrowsePath(data.currentPath);
      setParentPath(data.parentPath);
      setRootNodes(data.nodes || []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load directory.');
    } finally {
      setLoadingRoot(false);
    }
  }, []);

  useEffect(() => {
    if (targetPath) {
      void loadDirectory(targetPath);
    }
  }, [targetPath, refreshSignal, loadDirectory]);

  const handleToggleDir = async (dirPath: string) => {
    if (expandedMap[dirPath]) {
      setExpandedMap((prev) => {
        const next = { ...prev };
        delete next[dirPath];
        return next;
      });
      return;
    }

    setLoadingMap((prev) => ({ ...prev, [dirPath]: true }));
    try {
      const res = await fetch(
        `/api/fs/tree?path=${encodeURIComponent(dirPath)}`
      );
      const data = await res.json();
      if (res.ok) {
        setExpandedMap((prev) => ({
          ...prev,
          [dirPath]: data.nodes || [],
        }));
      }
    } finally {
      setLoadingMap((prev) => {
        const next = { ...prev };
        delete next[dirPath];
        return next;
      });
    }
  };

  return (
    <section className="flex flex-col border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0D0D0D] h-[540px] lg:h-auto lg:absolute lg:inset-0">
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-neutral-200 dark:border-neutral-800">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold tracking-tight text-black dark:text-white">
            Local File Tree
          </h2>
          <p className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400 truncate">
            {browsePath}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={!parentPath}
            onClick={() => parentPath && onSelectTargetPath(parentPath)}
            className="p-1.5 border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 disabled:opacity-30 transition-colors cursor-pointer"
            title="Go to parent directory"
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void loadDirectory(browsePath)}
            className="p-1.5 border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors cursor-pointer"
            title="Refresh directory tree"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingRoot ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      <div className="flex items-center gap-1 px-3 py-2 border-b border-neutral-200 dark:border-neutral-800 overflow-x-auto bg-neutral-50 dark:bg-[#0A0A0A]">
        {quickPaths.map((qp) => {
          const active = browsePath === qp.path;
          return (
            <button
              key={qp.path}
              type="button"
              onClick={() => onSelectTargetPath(qp.path)}
              className={`px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-black text-white dark:bg-white dark:text-black'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white hover:bg-neutral-200/60 dark:hover:bg-neutral-800'
              }`}
            >
              {qp.label}
            </button>
          );
        })}
      </div>

      <div className="flex-1 overflow-y-auto">
        {errorMsg ? (
          <div className="p-4 text-xs text-neutral-600 dark:text-neutral-400 font-mono">
            {errorMsg}
          </div>
        ) : loadingRoot && rootNodes.length === 0 ? (
          <div className="p-4 space-y-2">
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className="h-7 bg-neutral-100 dark:bg-neutral-900 animate-pulse"
              />
            ))}
          </div>
        ) : rootNodes.length === 0 ? (
          <div className="p-6 text-center text-xs text-neutral-500 dark:text-neutral-400">
            This directory contains no visible files.
          </div>
        ) : (
          (() => {
            const maxRootDirSize = getMaxDirSize(rootNodes);
            return rootNodes.map((node) => (
              <TreeBranch
                key={node.path}
                node={node}
                depth={0}
                maxSiblingDirSize={maxRootDirSize}
                expandedMap={expandedMap}
                loadingMap={loadingMap}
                onToggleDir={handleToggleDir}
                onSelectTargetPath={onSelectTargetPath}
                onOpenLocation={onOpenLocation}
                liveCurrentPath={liveCurrentPath}
                isScanning={isScanning}
                detectedPaths={detectedPaths}
              />
            ));
          })()
        )}
      </div>
    </section>
  );
}
