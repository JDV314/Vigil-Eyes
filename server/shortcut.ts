import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

export type ShortcutPlatform =
  | 'python'
  | 'windows'
  | 'macos'
  | 'linux'
  | 'linux-desktop';

export interface DesktopShortcutResult {
  created: boolean;
  headless: boolean;
  platform: NodeJS.Platform;
  shortcutPath: string;
  targetPath: string;
  message: string;
}

export interface BuildExeResult {
  built: boolean;
  exePath: string;
  desktopExePath?: string;
  sizeBytes: number;
  method: 'dotnet-csc' | 'bun-compile';
  downloadUrl: string;
  message: string;
}

const UNSAFE_PATH_CHARS = /[\0\r\n;&|`$<>'"]/;

export function sanitizeProjectDir(raw?: string): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (UNSAFE_PATH_CHARS.test(trimmed)) {
    throw new Error('Project path contains unsupported special characters.');
  }
  return trimmed;
}

export function buildPythonLauncher(projectDir?: string): string {
  const safeDir = sanitizeProjectDir(projectDir);
  const templatePath = path.join(process.cwd(), 'vigil_eyes.py');
  let source = fs.readFileSync(templatePath, 'utf8');
  if (safeDir) {
    const escaped = safeDir.replace(/\\/g, '\\\\');
    source = source.replace(
      'DEFAULT_PROJECT_DIR = ""',
      `DEFAULT_PROJECT_DIR = "${escaped}"`
    );
  }
  return source;
}

export function buildWindowsBat(projectDir?: string): string {
  const safeDir = sanitizeProjectDir(projectDir);
  const cdLine = safeDir ? `cd /d "${safeDir}"` : 'cd /d "%~dp0"';

  const lines = [
    '@echo off',
    'title Vigil Eyes - Local Launcher',
    cdLine,
    '',
    'where node >nul 2>nul',
    'if errorlevel 1 (',
    '  echo [Vigil Eyes] Node.js is required to run Vigil Eyes locally on this PC.',
    '  echo Download Node.js LTS from https://nodejs.org and try again.',
    '  pause',
    '  exit /b 1',
    ')',
    '',
    'if not exist "node_modules" (',
    '  echo [Vigil Eyes] Installing local dependencies for first launch...',
    '  call npm install',
    '  if errorlevel 1 (',
    '    echo [Vigil Eyes] Dependency installation failed.',
    '    pause',
    '    exit /b 1',
    '  )',
    ')',
    '',
    'powershell -NoProfile -NonInteractive -Command "try { $r = Invoke-WebRequest -UseBasicParsing -Uri \'http://localhost:3000/api/system\' -TimeoutSec 1; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }" >nul 2>nul',
    'if errorlevel 1 (',
    '  echo [Vigil Eyes] Starting local security server on port 3000...',
    '  start "Vigil Eyes Server" /min cmd /c "npx tsx server.ts"',
    '  set /a TRIES=0',
    '  :WAIT_LOOP',
    '  if %TRIES% GEQ 25 goto OPEN_APP',
    '  set /a TRIES+=1',
    '  timeout /t 1 /nobreak >nul',
    '  powershell -NoProfile -NonInteractive -Command "try { $r = Invoke-WebRequest -UseBasicParsing -Uri \'http://localhost:3000/api/system\' -TimeoutSec 1; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }" >nul 2>nul',
    '  if errorlevel 1 goto WAIT_LOOP',
    ')',
    '',
    ':OPEN_APP',
    'echo [Vigil Eyes] Opening Vigil Eyes dashboard at http://localhost:3000',
    'start "" "http://localhost:3000"',
    'exit /b 0',
  ];

  return lines.join('\r\n') + '\r\n';
}

export function buildUnixLauncher(
  targetOs: 'macos' | 'linux',
  projectDir?: string
): string {
  const safeDir = sanitizeProjectDir(projectDir);
  const cdLine = safeDir ? `cd "${safeDir}" || exit 1` : 'cd "$(dirname "$0")" || exit 1';
  const openCmd =
    targetOs === 'macos'
      ? 'open "http://localhost:3000"'
      : 'xdg-open "http://localhost:3000" >/dev/null 2>&1 &';

  const lines = [
    '#!/usr/bin/env bash',
    cdLine,
    '',
    'if ! command -v node >/dev/null 2>&1; then',
    '  echo "[Vigil Eyes] Node.js is required to run Vigil Eyes locally on this PC."',
    '  echo "Install Node.js LTS from https://nodejs.org and try again."',
    '  exit 1',
    'fi',
    '',
    'if [ ! -d "node_modules" ]; then',
    '  echo "[Vigil Eyes] Installing local dependencies for first launch..."',
    '  npm install || exit 1',
    'fi',
    '',
    'is_running() {',
    '  if command -v curl >/dev/null 2>&1; then',
    '    curl -sf "http://localhost:3000/api/system" >/dev/null 2>&1',
    '  else',
    '    node -e "fetch(\'http://localhost:3000/api/system\').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"',
    '  fi',
    '}',
    '',
    'if ! is_running; then',
    '  echo "[Vigil Eyes] Starting local security server on port 3000..."',
    '  nohup npx tsx server.ts >/tmp/vigil-eyes.log 2>&1 &',
    '  TRIES=0',
    '  while [ $TRIES -lt 25 ]; do',
    '    TRIES=$((TRIES + 1))',
    '    sleep 1',
    '    if is_running; then',
    '      break',
    '    fi',
    '  done',
    'fi',
    '',
    'echo "[Vigil Eyes] Opening Vigil Eyes dashboard at http://localhost:3000"',
    openCmd,
    '',
  ];

  return lines.join('\n');
}

export function buildLinuxDesktopEntry(projectDir?: string): string {
  const safeDir = sanitizeProjectDir(projectDir) || process.cwd();
  const launcherScript = path.join(safeDir, 'launch-vigil-eyes.sh');
  const iconPath = path.join(
    safeDir,
    'public',
    'assets',
    'reqassets',
    'New_Project_25_8CFB172__1__736f72aa.png'
  );

  return [
    '[Desktop Entry]',
    'Version=1.0',
    'Type=Application',
    'Name=Vigil Eyes',
    'Comment=Launch Vigil Eyes local PC scanner and dashboard',
    `Path=${safeDir}`,
    `Exec="${launcherScript}"`,
    `Icon=${iconPath}`,
    'Terminal=true',
    'Categories=Utility;Security;',
    'StartupNotify=true',
    '',
  ].join('\n');
}

export function getShortcutDownloadPayload(
  target: ShortcutPlatform,
  projectDir?: string
): { filename: string; mimeType: string; content: string } {
  switch (target) {
    case 'python':
      return {
        filename: 'vigil_eyes.py',
        mimeType: 'text/x-python; charset=utf-8',
        content: buildPythonLauncher(projectDir),
      };
    case 'windows':
      return {
        filename: 'Launch Vigil Eyes.bat',
        mimeType: 'application/x-bat; charset=utf-8',
        content: buildWindowsBat(projectDir),
      };
    case 'macos':
      return {
        filename: 'Launch Vigil Eyes.command',
        mimeType: 'text/x-shellscript; charset=utf-8',
        content: buildUnixLauncher('macos', projectDir),
      };
    case 'linux-desktop':
      return {
        filename: 'vigil-eyes.desktop',
        mimeType: 'application/x-desktop; charset=utf-8',
        content: buildLinuxDesktopEntry(projectDir),
      };
    case 'linux':
    default:
      return {
        filename: 'launch-vigil-eyes.sh',
        mimeType: 'text/x-shellscript; charset=utf-8',
        content: buildUnixLauncher('linux', projectDir),
      };
  }
}

export async function buildWindowsExeOnPC(
  customProjectDir?: string
): Promise<BuildExeResult> {
  const safeDir = sanitizeProjectDir(customProjectDir);
  const workspaceDir = process.cwd();
  const targetDirForLauncher = safeDir || workspaceDir;
  const outDir = path.join(workspaceDir, 'dist-exe');
  fs.mkdirSync(outDir, { recursive: true });
  const outExe = path.join(outDir, 'VigilEyes.exe');

  if (os.platform() === 'win32') {
    const cscPaths = [
      'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe',
      'C:\\Windows\\Microsoft.NET\\Framework\\v4.0.30319\\csc.exe',
    ];
    const csc = cscPaths.find((p) => fs.existsSync(p));
    if (csc) {
      const pySource = fs.readFileSync(
        path.join(workspaceDir, 'vigil_eyes.py'),
        'utf8'
      );
      const match = pySource.match(
        /CSHARP_LAUNCHER_SOURCE = r'''([\s\S]*?)'''/
      );
      if (!match) {
        throw new Error('Missing C# launcher template.');
      }
      const csCode = match[1].replace(
        '__PROJECT_DIR__',
        targetDirForLauncher
      );
      const tmpCs = path.join(os.tmpdir(), `VigilEyes_${Date.now()}.cs`);
      fs.writeFileSync(tmpCs, csCode, 'utf8');

      try {
        await new Promise<void>((resolve, reject) => {
          execFile(
            csc,
            [
              '/nologo',
              '/target:winexe',
              `/out:${outExe}`,
              '/r:System.Windows.Forms.dll',
              tmpCs,
            ],
            (err) => {
              if (err) reject(err);
              else resolve();
            }
          );
        });
      } finally {
        try {
          fs.unlinkSync(tmpCs);
        } catch {
        }
      }

      const desktopDir = path.join(os.homedir(), 'Desktop');
      let desktopExePath: string | undefined;
      if (fs.existsSync(desktopDir)) {
        desktopExePath = path.join(desktopDir, 'VigilEyes.exe');
        try {
          fs.copyFileSync(outExe, desktopExePath);
        } catch {
          desktopExePath = undefined;
        }
      }

      const stat = fs.statSync(outExe);
      return {
        built: true,
        exePath: outExe,
        desktopExePath,
        sizeBytes: stat.size,
        method: 'dotnet-csc',
        downloadUrl: '/api/system/download-exe',
        message: desktopExePath
          ? `Compiled native VigilEyes.exe and copied it to Desktop (${desktopExePath}).`
          : `Compiled native VigilEyes.exe at ${outExe}.`,
      };
    }
  }

  const winEntry = path.join(workspaceDir, 'scripts', 'win-launcher.ts');
  let entryToCompile = winEntry;
  let tempEntryPath = '';

  if (safeDir) {
    const template = fs.readFileSync(winEntry, 'utf8');
    const escaped = safeDir.replace(/\\/g, '\\\\');
    tempEntryPath = path.join(os.tmpdir(), `vigil-win-entry-${Date.now()}.ts`);
    fs.writeFileSync(
      tempEntryPath,
      template.replace(
        "const BAKED_PROJECT_DIR = '';",
        `const BAKED_PROJECT_DIR = '${escaped}';`
      ),
      'utf8'
    );
    entryToCompile = tempEntryPath;
  }

  try {
    await new Promise<void>((resolve, reject) => {
      execFile(
        'bun',
        [
          'build',
          '--compile',
          '--target=bun-windows-x64',
          entryToCompile,
          '--outfile',
          outExe,
        ],
        { cwd: workspaceDir },
        (err) => {
          if (err) reject(err);
          else resolve();
        }
      );
    });
  } finally {
    if (tempEntryPath) {
      try {
        fs.unlinkSync(tempEntryPath);
      } catch {
      }
    }
  }

  const stat = fs.statSync(outExe);
  return {
    built: true,
    exePath: outExe,
    sizeBytes: stat.size,
    method: 'bun-compile',
    downloadUrl: '/api/system/download-exe',
    message: `Compiled standalone Windows executable VigilEyes.exe (${Math.round(stat.size / (1024 * 1024))} MB).`,
  };
}

export function getBuiltExePath(): string | null {
  const exePath = path.join(process.cwd(), 'dist-exe', 'VigilEyes.exe');
  return fs.existsSync(exePath) ? exePath : null;
}

export async function createDesktopShortcutOnPC(
  customProjectDir?: string
): Promise<DesktopShortcutResult> {
  const safeDir = sanitizeProjectDir(customProjectDir);
  const projectDir = safeDir ? path.resolve(safeDir) : process.cwd();
  const platform = os.platform();
  const homeDir = os.homedir();
  const desktopDir = path.join(homeDir, 'Desktop');

  if (platform === 'win32') {
    let targetForShortcut = path.join(projectDir, 'Launch Vigil Eyes.bat');
    fs.writeFileSync(targetForShortcut, buildWindowsBat(projectDir), 'utf8');

    try {
      const exeRes = await buildWindowsExeOnPC(projectDir);
      if (exeRes.built && fs.existsSync(exeRes.exePath)) {
        targetForShortcut = exeRes.exePath;
      }
    } catch {
    }

    const targetDesktop = fs.existsSync(desktopDir) ? desktopDir : homeDir;
    const shortcutPath = path.join(targetDesktop, 'Vigil Eyes.lnk');

    const psScript = [
      '$ws = New-Object -ComObject WScript.Shell;',
      '$sc = $ws.CreateShortcut($env:VE_SHORTCUT_PATH);',
      '$sc.TargetPath = $env:VE_TARGET_PATH;',
      '$sc.WorkingDirectory = $env:VE_WORKDIR;',
      '$sc.Description = "Launch Vigil Eyes Local Security Scanner";',
      '$sc.WindowStyle = 7;',
      '$sc.Save();',
    ].join(' ');

    await new Promise<void>((resolve, reject) => {
      execFile(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-Command', psScript],
        {
          env: {
            ...process.env,
            VE_SHORTCUT_PATH: shortcutPath,
            VE_TARGET_PATH: targetForShortcut,
            VE_WORKDIR: projectDir,
          },
        },
        (err) => {
          if (err) reject(err);
          else resolve();
        }
      );
    });

    return {
      created: true,
      headless: false,
      platform,
      shortcutPath,
      targetPath: targetForShortcut,
      message: `Desktop shortcut created at ${shortcutPath}`,
    };
  }

  if (platform === 'darwin') {
    const targetDesktop = fs.existsSync(desktopDir) ? desktopDir : '';
    if (!targetDesktop) {
      return {
        created: false,
        headless: true,
        platform,
        shortcutPath: '',
        targetPath: projectDir,
        message:
          'No macOS Desktop folder was found in this environment. Download the .command launcher below and move it to your Desktop.',
      };
    }

    const shortcutPath = path.join(targetDesktop, 'Vigil Eyes.command');
    fs.writeFileSync(
      shortcutPath,
      buildUnixLauncher('macos', projectDir),
      { mode: 0o755 }
    );
    fs.chmodSync(shortcutPath, 0o755);

    return {
      created: true,
      headless: false,
      platform,
      shortcutPath,
      targetPath: projectDir,
      message: `macOS Desktop launcher created at ${shortcutPath}`,
    };
  }

  const launcherPath = path.join(projectDir, 'launch-vigil-eyes.sh');
  if (fs.existsSync(projectDir)) {
    try {
      fs.writeFileSync(launcherPath, buildUnixLauncher('linux', projectDir), {
        mode: 0o755,
      });
      fs.chmodSync(launcherPath, 0o755);
    } catch {
    }
  }

  if (!fs.existsSync(desktopDir) && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) {
    return {
      created: false,
      headless: true,
      platform,
      shortcutPath: '',
      targetPath: launcherPath,
      message:
        'Running in a headless environment with no Desktop folder. Use the download buttons below to save the shortcut on your local PC.',
    };
  }

  const targetDesktop = fs.existsSync(desktopDir) ? desktopDir : homeDir;
  const shortcutPath = path.join(targetDesktop, 'vigil-eyes.desktop');
  fs.writeFileSync(shortcutPath, buildLinuxDesktopEntry(projectDir), {
    mode: 0o755,
  });
  fs.chmodSync(shortcutPath, 0o755);

  return {
    created: true,
    headless: false,
    platform,
    shortcutPath,
    targetPath: launcherPath,
    message: `Linux desktop shortcut created at ${shortcutPath}`,
  };
}
