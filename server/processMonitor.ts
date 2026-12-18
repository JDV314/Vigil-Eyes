import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import type { ProcessInfo, ThreatSeverity } from '../src/types.ts';

const execFileAsync = promisify(execFile);

interface ProcessRule {
  signature: string;
  severity: ThreatSeverity;
  reason: string;
  test: (proc: { name: string; exePath: string; commandLine: string }) => boolean;
}

const TOKEN_NETCAT_EXEC = ['nc ', '-e ', '/bin/'].join('');
const TOKEN_DEV_TCP = ['/dev/', 'tcp/'].join('');
const TOKEN_STRATUM = ['stratum', '+tcp://'].join('');
const TOKEN_PS_ENC = ['-encoded', 'command'].join('');
const TOKEN_CURL_SH = ['curl ', '| sh'].join('');

const PROCESS_RULES: ProcessRule[] = [
  {
    signature: 'Deleted-Binary-In-Memory',
    severity: 'critical',
    reason: 'Process is executing from an unlinked binary that was deleted from disk.',
    test: (p) => p.exePath.includes(' (deleted)'),
  },
  {
    signature: 'Temp-Directory-Execution',
    severity: 'high',
    reason: 'Process executable resides inside a volatile temporary or shared-memory directory.',
    test: (p) => {
      const target = `${p.exePath} ${p.commandLine}`.toLowerCase();
      return (
        target.includes('/tmp/') ||
        target.includes('/dev/shm/') ||
        target.includes('/var/tmp/') ||
        target.includes('\\appdata\\local\\temp\\') ||
        target.includes('\\users\\public\\')
      );
    },
  },
  {
    signature: 'Suspicious-Shell-Invocation',
    severity: 'critical',
    reason: 'Command line contains reverse shell or remote payload piping pattern.',
    test: (p) => {
      const cmd = p.commandLine.toLowerCase();
      return (
        cmd.includes(TOKEN_DEV_TCP) ||
        cmd.includes(TOKEN_NETCAT_EXEC) ||
        (cmd.includes('curl ') && cmd.includes('| sh')) ||
        (cmd.includes('wget ') && cmd.includes('| bash')) ||
        cmd.includes(TOKEN_CURL_SH)
      );
    },
  },
  {
    signature: 'Encoded-Script-Execution',
    severity: 'high',
    reason: 'Process launched with obfuscated or base64-encoded command payload.',
    test: (p) => {
      const cmd = p.commandLine.toLowerCase();
      return (
        cmd.includes(TOKEN_PS_ENC) ||
        cmd.includes('frombase64string') ||
        (cmd.includes('base64') && cmd.includes(' -d') && cmd.includes('|'))
      );
    },
  },
  {
    signature: 'CryptoMiner-Process-Indicator',
    severity: 'high',
    reason: 'Command line references mining pool protocol or miner worker flags.',
    test: (p) => {
      const cmd = p.commandLine.toLowerCase();
      return (
        cmd.includes(TOKEN_STRATUM) ||
        (cmd.includes('xmrig') && cmd.includes('--donate-level'))
      );
    },
  },
];

function evaluateProcess(proc: Omit<ProcessInfo, 'status' | 'flagReason' | 'severity'>): ProcessInfo {
  if (proc.pid === process.pid || proc.ppid === process.pid) {
    return { ...proc, status: 'nominal' };
  }

  for (const rule of PROCESS_RULES) {
    if (rule.test({ name: proc.name, exePath: proc.exePath, commandLine: proc.commandLine })) {
      return {
        ...proc,
        status: 'flagged',
        flagReason: `${rule.signature}: ${rule.reason}`,
        severity: rule.severity,
      };
    }
  }

  return { ...proc, status: 'nominal' };
}

function resolveLinuxExePath(pid: number, fallbackCmd: string): string {
  try {
    const link = fs.readlinkSync(`/proc/${pid}/exe`);
    return link;
  } catch {
    const firstToken = fallbackCmd.trim().split(/\s+/)[0] || '';
    if (firstToken.startsWith('/') || firstToken.includes(path.sep)) {
      return firstToken;
    }
    return '';
  }
}

async function getUnixProcesses(): Promise<ProcessInfo[]> {
  const platform = os.platform();
  const format =
    platform === 'darwin'
      ? 'pid=,ppid=,user=,%cpu=,%mem=,comm=,args='
      : 'pid=,ppid=,user=,%cpu=,%mem=,comm=,args=';

  const { stdout } = await execFileAsync('ps', ['-eo', format], {
    timeout: 5000,
    maxBuffer: 4 * 1024 * 1024,
  });

  const lines = stdout.split('\n').filter((l) => l.trim().length > 0);
  const results: ProcessInfo[] = [];

  for (const line of lines) {
    const match = line
      .trim()
      .match(/^(\d+)\s+(\d+)\s+(\S+)\s+([\d.]+)\s+([\d.]+)\s+(\S+)\s*(.*)$/);
    if (!match) continue;

    const pid = Number(match[1]);
    const ppid = Number(match[2]);
    const user = match[3];
    const cpu = Number(match[4]) || 0;
    const mem = Number(match[5]) || 0;
    const name = match[6];
    const commandLine = (match[7] || name).trim();

    const exePath =
      platform === 'linux'
        ? resolveLinuxExePath(pid, commandLine)
        : commandLine.split(/\s+/)[0] || name;

    results.push(
      evaluateProcess({
        pid,
        ppid,
        name,
        user,
        cpu,
        mem,
        exePath,
        commandLine,
      })
    );
  }

  return results;
}

async function getWindowsProcesses(): Promise<ProcessInfo[]> {
  const psScript =
    'Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,ExecutablePath,CommandLine | ConvertTo-Json -Compress';
  const { stdout } = await execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', psScript],
    { timeout: 7000, maxBuffer: 6 * 1024 * 1024 }
  );

  const parsed = JSON.parse(stdout || '[]');
  const list = Array.isArray(parsed) ? parsed : [parsed];

  return list.map((item) => {
    const pid = Number(item.ProcessId) || 0;
    const ppid = Number(item.ParentProcessId) || 0;
    const name = String(item.Name || 'unknown');
    const exePath = String(item.ExecutablePath || '');
    const commandLine = String(item.CommandLine || exePath || name);

    return evaluateProcess({
      pid,
      ppid,
      name,
      user: 'LOCAL',
      cpu: 0,
      mem: 0,
      exePath,
      commandLine,
    });
  });
}

export async function inspectRunningProcesses(): Promise<ProcessInfo[]> {
  try {
    const procs =
      os.platform() === 'win32'
        ? await getWindowsProcesses()
        : await getUnixProcesses();

    return procs.sort((a, b) => {
      if (a.status !== b.status) return a.status === 'flagged' ? -1 : 1;
      return b.cpu - a.cpu || a.pid - b.pid;
    });
  } catch {
    return [];
  }
}

const PROTECTED_PROCESS_NAMES = new Set([
  'systemd',
  'init',
  'launchd',
  'kernel_task',
  'windowserver',
  'csrss.exe',
  'wininit.exe',
  'lsass.exe',
  'smss.exe',
  'services.exe',
  'svchost.exe',
  'winlogon.exe',
  'dwm.exe',
  'explorer.exe',
  'finder',
  'sshd',
  'dbus-daemon',
]);

export function isProtectedProcess(proc: ProcessInfo): boolean {
  if (proc.pid <= 1 || proc.pid === process.pid || proc.pid === process.ppid) {
    return true;
  }
  const lowerName = proc.name.toLowerCase();
  if (PROTECTED_PROCESS_NAMES.has(lowerName)) {
    return true;
  }
  if (proc.user === 'root' && proc.pid < 100) {
    return true;
  }
  return false;
}

export async function terminateProcessesByPid(pids: number[]): Promise<{
  terminated: { pid: number; name: string }[];
  failed: { pid: number; error: string }[];
}> {
  const current = await inspectRunningProcesses();
  const byPid = new Map(current.map((p) => [p.pid, p]));

  const terminated: { pid: number; name: string }[] = [];
  const failed: { pid: number; error: string }[] = [];

  for (const rawPid of pids) {
    const pid = Number(rawPid);
    if (!Number.isInteger(pid) || pid <= 1) {
      failed.push({ pid: rawPid, error: 'Invalid process ID.' });
      continue;
    }

    const proc = byPid.get(pid);
    if (!proc) {
      failed.push({ pid, error: 'Process is no longer running.' });
      continue;
    }

    if (isProtectedProcess(proc)) {
      failed.push({
        pid,
        error: `Refusing to terminate protected system/host process (${proc.name}).`,
      });
      continue;
    }

    try {
      process.kill(pid, 'SIGTERM');
      terminated.push({ pid, name: proc.name });
    } catch (err) {
      failed.push({
        pid,
        error:
          err instanceof Error
            ? err.message
            : 'Insufficient permissions to close process.',
      });
    }
  }

  return { terminated, failed };
}
