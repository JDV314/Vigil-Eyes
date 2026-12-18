import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { QuarantineItem, ThreatSeverity } from '../src/types.ts';

export const QUARANTINE_DIR = path.resolve(process.cwd(), '.monolith-quarantine');
const MANIFEST_PATH = path.resolve(QUARANTINE_DIR, 'manifest.json');

function ensureVault(): void {
  if (!fs.existsSync(QUARANTINE_DIR)) {
    fs.mkdirSync(QUARANTINE_DIR, { recursive: true, mode: 0o700 });
  }
  if (!fs.existsSync(MANIFEST_PATH)) {
    fs.writeFileSync(MANIFEST_PATH, JSON.stringify([], null, 2), 'utf8');
  }
}

export function listQuarantineItems(): QuarantineItem[] {
  ensureVault();
  try {
    const raw = fs.readFileSync(MANIFEST_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveManifest(items: QuarantineItem[]): void {
  ensureVault();
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(items, null, 2), 'utf8');
}

function computeFileSha256(filePath: string): string {
  const hash = crypto.createHash('sha256');
  const fd = fs.openSync(filePath, 'r');
  try {
    const buf = Buffer.allocUnsafe(65536);
    let bytesRead = 0;
    while ((bytesRead = fs.readSync(fd, buf, 0, buf.length, null)) > 0) {
      hash.update(buf.subarray(0, bytesRead));
    }
    return hash.digest('hex');
  } finally {
    fs.closeSync(fd);
  }
}

export function isProtectedSystemPath(targetPath: string): boolean {
  const normalized = path.resolve(targetPath);
  const protectedPrefixes = [
    '/bin',
    '/sbin',
    '/usr/bin',
    '/usr/sbin',
    '/lib',
    '/lib64',
    '/boot',
    '/etc',
    '/proc',
    '/sys',
    '/dev',
    'C:\\Windows\\System32',
    'C:\\Windows\\SysWOW64',
  ];
  return protectedPrefixes.some(
    (prefix) =>
      normalized === prefix || normalized.startsWith(prefix + path.sep)
  );
}

export function quarantineFile(
  rawFilePath: string,
  signature: string,
  severity: ThreatSeverity
): QuarantineItem {
  ensureVault();
  if (!rawFilePath || rawFilePath.includes('\0')) {
    throw new Error('Invalid file path.');
  }

  const resolved = path.resolve(rawFilePath);
  if (resolved.startsWith(QUARANTINE_DIR + path.sep)) {
    throw new Error('File is already inside the quarantine vault.');
  }
  if (isProtectedSystemPath(resolved)) {
    throw new Error('Cannot quarantine critical operating system path.');
  }

  const stat = fs.lstatSync(resolved);
  if (!stat.isFile()) {
    throw new Error('Target is not a regular file.');
  }

  const id = crypto.randomUUID();
  const fileName = path.basename(resolved);
  const vaultFileName = `${id}.qtn`;
  const vaultPath = path.resolve(QUARANTINE_DIR, vaultFileName);

  if (!vaultPath.startsWith(QUARANTINE_DIR + path.sep)) {
    throw new Error('Invalid quarantine vault destination.');
  }

  const sha256 = computeFileSha256(resolved);
  const sizeBytes = stat.size;

  fs.copyFileSync(resolved, vaultPath);
  try {
    fs.chmodSync(vaultPath, 0o600);
  } catch {
  }
  fs.unlinkSync(resolved);

  const item: QuarantineItem = {
    id,
    fileName,
    originalPath: resolved,
    vaultFileName,
    sha256,
    sizeBytes,
    signature: signature || 'Manual-Quarantine',
    severity: severity || 'high',
    quarantinedAt: new Date().toISOString(),
  };

  const items = listQuarantineItems();
  items.unshift(item);
  saveManifest(items);
  return item;
}

export function restoreQuarantineItem(id: string): QuarantineItem {
  ensureVault();
  const items = listQuarantineItems();
  const index = items.findIndex((item) => item.id === id);
  if (index === -1) {
    throw new Error('Quarantine item not found.');
  }

  const item = items[index];
  const vaultPath = path.resolve(QUARANTINE_DIR, item.vaultFileName);
  if (!vaultPath.startsWith(QUARANTINE_DIR + path.sep)) {
    throw new Error('Invalid quarantine vault path.');
  }
  if (!fs.existsSync(vaultPath)) {
    throw new Error('Quarantined payload is missing from vault.');
  }

  const restoreTarget = path.resolve(item.originalPath);
  const parentDir = path.dirname(restoreTarget);
  if (!fs.existsSync(parentDir)) {
    fs.mkdirSync(parentDir, { recursive: true });
  }

  fs.copyFileSync(vaultPath, restoreTarget);
  fs.unlinkSync(vaultPath);

  items.splice(index, 1);
  saveManifest(items);
  return item;
}

export function deleteQuarantineItem(id: string): QuarantineItem {
  ensureVault();
  const items = listQuarantineItems();
  const index = items.findIndex((item) => item.id === id);
  if (index === -1) {
    throw new Error('Quarantine item not found.');
  }

  const item = items[index];
  const vaultPath = path.resolve(QUARANTINE_DIR, item.vaultFileName);
  if (!vaultPath.startsWith(QUARANTINE_DIR + path.sep)) {
    throw new Error('Invalid quarantine vault path.');
  }

  if (fs.existsSync(vaultPath)) {
    fs.unlinkSync(vaultPath);
  }

  items.splice(index, 1);
  saveManifest(items);
  return item;
}

export function deleteDetectedFile(rawFilePath: string): { deletedPath: string } {
  if (!rawFilePath || rawFilePath.includes('\0')) {
    throw new Error('Invalid file path.');
  }

  const resolved = path.resolve(rawFilePath);
  if (isProtectedSystemPath(resolved)) {
    throw new Error('Refusing to delete critical operating system file.');
  }
  if (resolved.startsWith(QUARANTINE_DIR + path.sep)) {
    throw new Error('Use the quarantine vault controls to delete quarantined files.');
  }

  const stat = fs.lstatSync(resolved);
  if (!stat.isFile()) {
    throw new Error('Target is not a regular file.');
  }

  fs.unlinkSync(resolved);
  return { deletedPath: resolved };
}
