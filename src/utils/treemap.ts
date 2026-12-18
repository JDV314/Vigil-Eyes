import type { StorageNode } from '../types.ts';

export interface TreemapRect {
  id: string;
  name: string;
  path: string;
  type: 'directory' | 'file';
  size: number;
  extension: string;
  color: string;
  x: number;
  y: number;
  w: number;
  h: number;
  depth: number;
  isHeaderContainer?: boolean;
  isFreeSpace?: boolean;
}

const CLIENT_EXT_COLORS: Record<string, string> = {
  '.zip': '#EAB308',
  '.rar': '#CA8A04',
  '.7z': '#D97706',
  '.tar': '#F59E0B',
  '.gz': '#EAB308',
  '.dll': '#EF4444',
  '.exe': '#DC2626',
  '.msi': '#F97316',
  '.so': '#E11D48',
  '.dylib': '#BE123C',
  '.sys': '#3B82F6',
  '.bin': '#2563EB',
  '.pak': '#6366F1',
  '.db': '#4F46E5',
  '.sqlite': '#4338CA',
  '.mp4': '#A855F7',
  '.mkv': '#9333EA',
  '.mov': '#C026D3',
  '.webm': '#A21CAF',
  '.mp3': '#EC4899',
  '.wav': '#DB2777',
  '.flac': '#BE185D',
  '.png': '#14B8A6',
  '.jpg': '#0D9488',
  '.jpeg': '#0D9488',
  '.webp': '#06B6D4',
  '.svg': '#0891B2',
  '.gif': '#2DD4BF',
  '.ico': '#38BDF8',
  '.ts': '#22C55E',
  '.tsx': '#16A34A',
  '.js': '#84CC16',
  '.jsx': '#65A30D',
  '.mjs': '#4ADE80',
  '.cjs': '#4ADE80',
  '.py': '#10B981',
  '.go': '#06B6D4',
  '.rs': '#EA580C',
  '.css': '#0EA5E9',
  '.html': '#F97316',
  '.json': '#F59E0B',
  '.md': '#64748B',
  '.txt': '#94A3B8',
  '.log': '#78716C',
  '.pdf': '#EF4444',
  '.lock': '#71717A',
  '(no ext)': '#6B7280',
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

export function getClientExtensionColor(ext: string): string {
  const key = ext || '(no ext)';
  if (CLIENT_EXT_COLORS[key]) return CLIENT_EXT_COLORS[key];
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_COLORS[hash % FALLBACK_COLORS.length];
}

interface LayoutBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

function worstAspectRatio(rowAreas: number[], shortSide: number): number {
  if (rowAreas.length === 0 || shortSide <= 0) return Infinity;
  let sum = 0;
  let minA = Infinity;
  let maxA = 0;
  for (const a of rowAreas) {
    sum += a;
    if (a < minA) minA = a;
    if (a > maxA) maxA = a;
  }
  if (sum <= 0 || minA <= 0) return Infinity;
  const s2 = shortSide * shortSide;
  return Math.max((s2 * maxA) / (sum * sum), (sum * sum) / (s2 * minA));
}

function squarify(
  items: { node: StorageNode; area: number }[],
  rect: LayoutBox
): { node: StorageNode; box: LayoutBox }[] {
  const results: { node: StorageNode; box: LayoutBox }[] = [];
  let remaining = items.filter((item) => item.area > 0);
  let cur = { ...rect };

  const layoutRow = (row: { node: StorageNode; area: number }[]) => {
    const rowSum = row.reduce((acc, r) => acc + r.area, 0);
    if (rowSum <= 0 || cur.w <= 0 || cur.h <= 0) return;

    if (cur.w >= cur.h) {
      const stripW = Math.min(cur.w, rowSum / cur.h);
      let yCursor = cur.y;
      for (const item of row) {
        const itemH = stripW > 0 ? item.area / stripW : 0;
        results.push({
          node: item.node,
          box: { x: cur.x, y: yCursor, w: stripW, h: itemH },
        });
        yCursor += itemH;
      }
      cur = {
        x: cur.x + stripW,
        y: cur.y,
        w: Math.max(0, cur.w - stripW),
        h: cur.h,
      };
    } else {
      const stripH = Math.min(cur.h, rowSum / cur.w);
      let xCursor = cur.x;
      for (const item of row) {
        const itemW = stripH > 0 ? item.area / stripH : 0;
        results.push({
          node: item.node,
          box: { x: xCursor, y: cur.y, w: itemW, h: stripH },
        });
        xCursor += itemW;
      }
      cur = {
        x: cur.x,
        y: cur.y + stripH,
        w: cur.w,
        h: Math.max(0, cur.h - stripH),
      };
    }
  };

  let row: { node: StorageNode; area: number }[] = [];
  while (remaining.length > 0) {
    const next = remaining[0];
    const shortSide = Math.max(1, Math.min(cur.w, cur.h));

    if (row.length === 0) {
      row.push(next);
      remaining = remaining.slice(1);
      continue;
    }

    const currentAreas = row.map((r) => r.area);
    const nextAreas = [...currentAreas, next.area];

    if (
      worstAspectRatio(nextAreas, shortSide) <=
      worstAspectRatio(currentAreas, shortSide)
    ) {
      row.push(next);
      remaining = remaining.slice(1);
    } else {
      layoutRow(row);
      row = [];
    }
  }

  if (row.length > 0) {
    layoutRow(row);
  }

  return results;
}

export function buildTreemapRects(
  root: StorageNode,
  width: number,
  height: number,
  freeBytes = 0,
  _topFiles: {
    name: string;
    path: string;
    size: number;
    extension: string;
    color?: string;
  }[] = []
): { folders: TreemapRect[]; leaves: TreemapRect[] } {
  const folders: TreemapRect[] = [];
  const leaves: TreemapRect[] = [];

  if (width < 20 || height < 20) {
    return { folders, leaves };
  }

  let contentWidth = width;
  if (freeBytes > 0 && width >= 120) {
    const totalSpace = root.size + freeBytes;
    const rawShare = totalSpace > 0 ? freeBytes / totalSpace : 1;
    const freeShare =
      root.size <= 0
        ? 1
        : Math.min(0.28, Math.max(0.08, rawShare * 0.45));
    const freeW = Math.max(54, Math.round(width * freeShare));
    const gap = root.size > 0 ? 2 : 0;
    contentWidth = Math.max(0, width - freeW - gap);

    leaves.push({
      id: '__free_space__',
      name: 'Space Free',
      path: `${root.path} (Disk Free Space)`,
      type: 'directory',
      size: freeBytes,
      extension: 'free space',
      color: '#71717A',
      x: contentWidth + gap,
      y: 0,
      w: width - (contentWidth + gap),
      h: height,
      depth: 0,
      isFreeSpace: true,
    });
  }

  if (root.size <= 0 || contentWidth < 20) {
    return { folders, leaves };
  }

  const collectDescendantFiles = (dir: StorageNode): StorageNode[] => {
    const out: StorageNode[] = [];
    const walk = (n: StorageNode) => {
      if (n.type === 'file') {
        if (n.size > 0) out.push(n);
        return;
      }
      if (n.children) {
        for (const c of n.children) walk(c);
      }
    };
    walk(dir);
    return out.sort((a, b) => b.size - a.size);
  };

  const layoutNode = (node: StorageNode, box: LayoutBox, depth: number) => {
    if (box.w < 1.5 || box.h < 1.5 || node.size <= 0) return;

    if (node.type === 'file') {
      leaves.push({
        id: node.path,
        name: node.name,
        path: node.path,
        type: 'file',
        size: node.size,
        extension: node.extension || '(no ext)',
        color: getClientExtensionColor(node.extension),
        x: box.x,
        y: box.y,
        w: box.w,
        h: box.h,
        depth,
      });
      return;
    }

    let cur = node;
    const chainNames: string[] = [];
    if (depth > 0) {
      while (cur.type === 'directory') {
        const activeKids = (cur.children || []).filter((c) => c.size > 0);
        if (activeKids.length === 1 && activeKids[0].type === 'directory') {
          chainNames.push(cur.name);
          cur = activeKids[0];
        } else {
          break;
        }
      }
    }
    const folderLabel =
      chainNames.length > 0 ? `${chainNames.join('/')}/${cur.name}` : cur.name;

    const children = (cur.children || []).filter((c) => c.size > 0);
    if (children.length === 0) return;

    const showFrame = depth > 0 && box.w >= 10 && box.h >= 10;
    const showHeader = showFrame && box.w >= 64 && box.h >= 30 && depth <= 5;
    const headerHeight = showHeader ? 16 : 0;
    const pad = depth === 0 ? 1 : showFrame ? 2 : 0;

    if (showFrame) {
      folders.push({
        id: `folder:${cur.path}`,
        name: folderLabel,
        path: cur.path,
        type: 'directory',
        size: cur.size,
        extension: 'folder',
        color: '#27272A',
        x: box.x,
        y: box.y,
        w: box.w,
        h: box.h,
        depth,
        isHeaderContainer: showHeader,
      });
    }

    const innerBox: LayoutBox = {
      x: box.x + pad,
      y: box.y + (showHeader ? headerHeight + 1 : pad),
      w: Math.max(0, box.w - pad * 2),
      h: Math.max(0, box.h - (showHeader ? headerHeight + pad + 1 : pad * 2)),
    };

    if (innerBox.w < 1.5 || innerBox.h < 1.5) return;

    if (depth < 5 && innerBox.w >= 20 && innerBox.h >= 16) {
      const topChildren = children.slice(0, 120);
      const totalChildBytes = topChildren.reduce((sum, c) => sum + c.size, 0);
      if (totalChildBytes <= 0) return;

      const innerArea = innerBox.w * innerBox.h;
      const scaled = topChildren.map((child) => ({
        node: child,
        area: (child.size / totalChildBytes) * innerArea,
      }));

      const laidOut = squarify(scaled, innerBox);
      for (const item of laidOut) {
        layoutNode(item.node, item.box, depth + 1);
      }
      return;
    }

    const descFiles = collectDescendantFiles(cur).slice(0, 80);
    if (descFiles.length === 0) return;

    const totalFileBytes = descFiles.reduce((sum, f) => sum + f.size, 0);
    if (totalFileBytes <= 0) return;

    const innerArea = innerBox.w * innerBox.h;
    const scaledFiles = descFiles.map((file) => ({
      node: file,
      area: (file.size / totalFileBytes) * innerArea,
    }));

    const laidOutFiles = squarify(scaledFiles, innerBox);
    for (const item of laidOutFiles) {
      if (item.box.w < 1.5 || item.box.h < 1.5) continue;
      leaves.push({
        id: item.node.path,
        name: item.node.name,
        path: item.node.path,
        type: 'file',
        size: item.node.size,
        extension: item.node.extension || '(no ext)',
        color: getClientExtensionColor(item.node.extension),
        x: item.box.x,
        y: item.box.y,
        w: item.box.w,
        h: item.box.h,
        depth: depth + 1,
      });
    }
  };

  const lerpChannel = (a: number, b: number, t: number) =>
    Math.round(a + (b - a) * t);

  const getSizeHeatColor = (
    size: number,
    minSize: number,
    maxSize: number
  ): string => {
    const logVal = Math.log10(Math.max(1, size) + 1);
    const logMin = Math.log10(Math.max(1, minSize) + 1);
    const logMax = Math.log10(Math.max(1, maxSize) + 1);
    const t =
      logMax > logMin
        ? Math.max(0, Math.min(1, (logVal - logMin) / (logMax - logMin)))
        : 0.5;

    const stops: [number, [number, number, number]][] = [
      [0.0, [46, 170, 96]],
      [0.3, [126, 184, 62]],
      [0.55, [224, 152, 44]],
      [0.8, [235, 80, 44]],
      [1.0, [240, 26, 26]],
    ];

    for (let i = 0; i < stops.length - 1; i++) {
      const [p0, c0] = stops[i];
      const [p1, c1] = stops[i + 1];
      if (t >= p0 && t <= p1) {
        const localT = (t - p0) / Math.max(0.0001, p1 - p0);
        const r = lerpChannel(c0[0], c1[0], localT);
        const g = lerpChannel(c0[1], c1[1], localT);
        const b = lerpChannel(c0[2], c1[2], localT);
        return `rgb(${r}, ${g}, ${b})`;
      }
    }
    return 'rgb(240, 26, 26)';
  };

  layoutNode(root, { x: 0, y: 0, w: contentWidth, h: height }, 0);

  const fileLeaves = leaves.filter((l) => !l.isFreeSpace);
  if (fileLeaves.length > 0) {
    let minSize = Infinity;
    let maxSize = 0;
    for (const leaf of fileLeaves) {
      if (leaf.size < minSize) minSize = leaf.size;
      if (leaf.size > maxSize) maxSize = leaf.size;
    }
    for (const leaf of fileLeaves) {
      leaf.color = getSizeHeatColor(leaf.size, minSize, maxSize);
    }
  }

  return { folders, leaves };
}
