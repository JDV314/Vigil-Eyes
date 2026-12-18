import fs from 'fs';
import os from 'os';
import path from 'path';
import type {
  StorageAnalysisReport,
  StorageDiskInfo,
  StorageExtensionStat,
  StorageFlatFile,
  StorageNode,
} from '../src/types.ts';
import { isProtectedSystemPath, QUARANTINE_DIR } from './quarantine.ts';

const MAX_SCAN_ENTRIES = 45000;
const MAX_SCAN_DEPTH = 8;
const MAX_CHILDREN_PER_DIR = 120;
const MAX_TOP_FILES = 500;

const SKIP_DIRS = new Set(['/proc', '/sys', '/dev', '/run', QUARANTINE_DIR]);

const EXT_META: Record<string, { label: string; color: string }> = {
  '.zip': { label: 'ZIP Archive', color: '#EAB308' },
  '.rar': { label: 'RAR Archive', color: '#CA8A04' },
  '.7z': { label: '7-Zip Archive', color: '#D97706' },
  '.tar': { label: 'TAR Archive', color: '#F59E0B' },
  '.gz': { label: 'GZip Archive', color: '#EAB308' },
  '.dll': { label: 'Dynamic Library', color: '#EF4444' },
  '.exe': { label: 'Executable', color: '#DC2626' },
  '.msi': { label: 'Windows Installer', color: '#F97316' },
  '.so': { label: 'Shared Object', color: '#E11D48' },
  '.dylib': { label: 'macOS Library', color: '#BE123C' },
  '.sys': { label: 'System File', color: '#3B82F6' },
  '.bin': { label: 'Binary Image', color: '#2563EB' },
  '.pak': { label: 'Package Data', color: '#6366F1' },
  '.db': { label: 'Database File', color: '#4F46E5' },
  '.sqlite': { label: 'SQLite Database', color: '#4338CA' },
  '.mp4': { label: 'MP4 Video', color: '#A855F7' },
  '.mkv': { label: 'MKV Video', color: '#9333EA' },
  '.mov': { label: 'MOV Video', color: '#C026D3' },
  '.webm': { label: 'WebM Video', color: '#A21CAF' },
  '.mp3': { label: 'MP3 Audio', color: '#EC4899' },
  '.wav': { label: 'WAV Audio', color: '#DB2777' },
  '.flac': { label: 'FLAC Audio', color: '#BE185D' },
  '.png': { label: 'PNG Image', color: '#14B8A6' },
  '.jpg': { label: 'JPEG Image', color: '#0D9488' },
  '.jpeg': { label: 'JPEG Image', color: '#0D9488' },
  '.webp': { label: 'WebP Image', color: '#06B6D4' },
  '.svg': { label: 'SVG Vector', color: '#0891B2' },
  '.gif': { label: 'GIF Image', color: '#2DD4BF' },
  '.ico': { label: 'Icon Asset', color: '#38BDF8' },
  '.ts': { label: 'TypeScript Source', color: '#22C55E' },
  '.tsx': { label: 'TypeScript React', color: '#16A34A' },
  '.js': { label: 'JavaScript Source', color: '#84CC16' },
  '.jsx': { label: 'JavaScript React', color: '#65A30D' },
  '.mjs': { label: 'ES Module', color: '#4ADE80' },
  '.cjs': { label: 'CommonJS Module', color: '#4ADE80' },
  '.py': { label: 'Python Script', color: '#10B981' },
  '.go': { label: 'Go Source', color: '#06B6D4' },
  '.rs': { label: 'Rust Source', color: '#EA580C' },
  '.css': { label: 'Stylesheet', color: '#0EA5E9' },
  '.html': { label: 'HTML Document', color: '#F97316' },
  '.json': { label: 'JSON Data', color: '#F59E0B' },
  '.md': { label: 'Markdown Doc', color: '#64748B' },
  '.txt': { label: 'Text Document', color: '#94A3B8' },
  '.log': { label: 'Log File', color: '#78716C' },
  '.pdf': { label: 'PDF Document', color: '#EF4444' },
  '.lock': { label: 'Lockfile', color: '#71717A' },
  '(no ext)': { label: 'No Extension', color: '#6B7280' },
};

const FALLBACK_COLORS = [
  '#3B82F6',
  '#10B981',
  '#F59E0B',
  '#EC4899',
  '#8B5CF6',
  '#14B8A6',
  '#F97316',
  '#06B6D4',
  '#84CC16',
  '#EF4444',
];

export function getExtensionMeta(ext: string): { label: string; color: string } {
  const key = ext || '(no ext)';
  if (EXT_META[key]) return EXT_META[key];

  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  const clean = key.startsWith('.') ? key.slice(1).toUpperCase() : key;
  return {
    label: clean ? `${clean} File` : 'File',
    color: FALLBACK_COLORS[hash % FALLBACK_COLORS.length],
  };
}

function getDiskSpaceInfo(targetPath: string, fallbackUsed: number): StorageDiskInfo {
  try {
    const statfs = (fs as unknown as {
      statfsSync?: (p: string) => {
        bsize: number;
        blocks: number;
        bavail: number;
        bfree: number;
      };
    }).statfsSync;

    if (typeof statfs === 'function') {
      const s = statfs(targetPath);
      const bsize = Number(s.bsize) || 4096;
      const totalBytes = Math.max(0, Number(s.blocks) * bsize);
      const freeBytes = Math.max(0, Number(s.bavail ?? s.bfree) * bsize);
      const usedBytes = Math.max(0, totalBytes - freeBytes);
      if (totalBytes > 0) {
        const usedPercent = Number(((usedBytes / totalBytes) * 100).toFixed(1));
        const freePercent = Number(((freeBytes / totalBytes) * 100).toFixed(1));
        return { totalBytes, usedBytes, freeBytes, usedPercent, freePercent };
      }
    }
  } catch {
  }

  return {
    totalBytes: fallbackUsed,
    usedBytes: fallbackUsed,
    freeBytes: 0,
    usedPercent: fallbackUsed > 0 ? 100 : 0,
    freePercent: 0,
  };
}

export function analyzeStorage(rawDirPath?: string): StorageAnalysisReport {
  const started = Date.now();
  const resolvedTarget = path.resolve(rawDirPath || process.cwd());

  if (resolvedTarget.includes('\0')) {
    throw new Error('Invalid directory path.');
  }

  const rootStat = fs.lstatSync(resolvedTarget);
  if (!rootStat.isDirectory()) {
    throw new Error('Target path must be a directory.');
  }

  let visitedEntries = 0;
  let truncated = false;

  const extTotals = new Map<string, { size: number; filesCount: number }>();
  const allFiles: {
    name: string;
    path: string;
    size: number;
    modifiedAt: string;
    extension: string;
    color: string;
  }[] = [];

  function walk(dirPath: string, name: string, depth: number, mtimeIso: string): StorageNode {
    const node: StorageNode = {
      name,
      path: dirPath,
      type: 'directory',
      size: 0,
      percentOfParent: 100,
      itemsCount: 0,
      filesCount: 0,
      foldersCount: 0,
      modifiedAt: mtimeIso,
      extension: '',
      children: [],
    };

    if (SKIP_DIRS.has(dirPath) || depth > MAX_SCAN_DEPTH) {
      return node;
    }

    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dirPath, { withFileTypes: true });
    } catch {
      return node;
    }

    const children: StorageNode[] = [];

    for (const entry of entries) {
      if (visitedEntries >= MAX_SCAN_ENTRIES) {
        truncated = true;
        break;
      }
      visitedEntries++;

      const fullPath = path.join(dirPath, entry.name);
      if (SKIP_DIRS.has(fullPath) || entry.isSymbolicLink()) continue;

      let st: fs.Stats;
      try {
        st = fs.lstatSync(fullPath);
      } catch {
        continue;
      }

      const modIso = st.mtime.toISOString();

      if (entry.isDirectory()) {
        const childDir = walk(fullPath, entry.name, depth + 1, modIso);
        node.size += childDir.size;
        node.filesCount += childDir.filesCount;
        node.foldersCount += 1 + childDir.foldersCount;
        node.itemsCount += 1 + childDir.itemsCount;
        children.push(childDir);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase() || '(no ext)';
        const fileSize = st.size;
        const meta = getExtensionMeta(ext);

        const prevExt = extTotals.get(ext);
        if (prevExt) {
          prevExt.size += fileSize;
          prevExt.filesCount += 1;
        } else {
          extTotals.set(ext, { size: fileSize, filesCount: 1 });
        }

        allFiles.push({
          name: entry.name,
          path: fullPath,
          size: fileSize,
          modifiedAt: modIso,
          extension: ext,
          color: meta.color,
        });

        node.size += fileSize;
        node.filesCount += 1;
        node.itemsCount += 1;

        children.push({
          name: entry.name,
          path: fullPath,
          type: 'file',
          size: fileSize,
          percentOfParent: 0,
          itemsCount: 1,
          filesCount: 1,
          foldersCount: 0,
          modifiedAt: modIso,
          extension: ext,
        });
      }
    }

    children.sort((a, b) => b.size - a.size);

    for (const child of children) {
      child.percentOfParent =
        node.size > 0
          ? Number(((child.size / node.size) * 100).toFixed(1))
          : 0;
    }

    node.children = children.slice(0, MAX_CHILDREN_PER_DIR);
    return node;
  }

  const rootName = path.basename(resolvedTarget) || resolvedTarget;
  const rootNode = walk(
    resolvedTarget,
    rootName,
    0,
    rootStat.mtime.toISOString()
  );
  rootNode.percentOfParent = 100;

  const totalAnalyzedSize = rootNode.size;

  const extensions: StorageExtensionStat[] = Array.from(extTotals.entries())
    .map(([extension, stat]) => {
      const meta = getExtensionMeta(extension);
      return {
        extension,
        label: meta.label,
        color: meta.color,
        size: stat.size,
        percent:
          totalAnalyzedSize > 0
            ? Number(((stat.size / totalAnalyzedSize) * 100).toFixed(1))
            : 0,
        filesCount: stat.filesCount,
      };
    })
    .sort((a, b) => b.size - a.size)
    .slice(0, 100);

  allFiles.sort((a, b) => b.size - a.size);
  const topFiles: StorageFlatFile[] = allFiles
    .slice(0, MAX_TOP_FILES)
    .map((f) => ({
      ...f,
      percentOfTotal:
        totalAnalyzedSize > 0
          ? Number(((f.size / totalAnalyzedSize) * 100).toFixed(1))
          : 0,
    }));

  const disk = getDiskSpaceInfo(resolvedTarget, totalAnalyzedSize);
  const parent = path.dirname(resolvedTarget);

  return {
    targetPath: resolvedTarget,
    parentPath: parent !== resolvedTarget ? parent : null,
    scanDurationMs: Math.max(1, Date.now() - started),
    truncated,
    disk,
    root: rootNode,
    extensions,
    topFiles,
  };
}

export function deleteStorageItem(rawItemPath: string): {
  deletedPath: string;
  type: 'file' | 'directory';
} {
  if (!rawItemPath || rawItemPath.includes('\0')) {
    throw new Error('Invalid storage path.');
  }

  const resolved = path.resolve(rawItemPath);
  const fsRoot = path.parse(resolved).root || '/';
  const homeDir = path.resolve(os.homedir());
  const workspaceDir = path.resolve(process.cwd());

  if (
    resolved === fsRoot ||
    resolved === homeDir ||
    resolved === workspaceDir ||
    isProtectedSystemPath(resolved)
  ) {
    throw new Error('Refusing to delete critical system or root folder.');
  }

  if (resolved.startsWith(QUARANTINE_DIR + path.sep) || resolved === QUARANTINE_DIR) {
    throw new Error('Use the Quarantine panel to manage quarantined files.');
  }

  const stat = fs.lstatSync(resolved);
  if (stat.isDirectory()) {
    fs.rmSync(resolved, { recursive: true, force: false });
    return { deletedPath: resolved, type: 'directory' };
  }

  if (stat.isFile() || stat.isSymbolicLink()) {
    fs.unlinkSync(resolved);
    return { deletedPath: resolved, type: 'file' };
  }

  throw new Error('Unsupported item type.');
}
