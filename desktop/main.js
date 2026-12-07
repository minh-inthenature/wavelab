const { app, BrowserWindow, dialog, shell } = require('electron');
const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');

let backendProcess = null;
let mainWindow = null;
let isShuttingDown = false;

const singleInstanceLock = app.requestSingleInstanceLock();
if (!singleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

function findFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        server.close(() => reject(new Error('Failed to allocate a free local TCP port.')));
        return;
      }
      const { port } = address;
      server.close((err) => {
        if (err) reject(err);
        else resolve(port);
      });
    });
  });
}

function resolveBackendLaunch(port) {
  const binaryName = process.platform === 'win32' ? 'wavelab-server.exe' : 'wavelab-server';

  if (app.isPackaged) {
    const binaryPath = path.join(process.resourcesPath, 'backend', binaryName);
    const frontendDistPath = path.join(process.resourcesPath, 'frontend_dist');
    return {
      command: binaryPath,
      args: [
        '--host',
        '127.0.0.1',
        '--port',
        String(port),
        '--frontend-dist',
        frontendDistPath,
      ],
      cwd: path.dirname(binaryPath),
    };
  }

  const repoRoot = path.resolve(__dirname, '..');
  const compiledBinary = path.join(repoRoot, 'backend', 'dist', 'wavelab-server', binaryName);
  const frontendDistPath = path.join(repoRoot, 'frontend', 'dist');

  if (fs.existsSync(compiledBinary)) {
    return {
      command: compiledBinary,
      args: [
        '--host',
        '127.0.0.1',
        '--port',
        String(port),
        '--frontend-dist',
        frontendDistPath,
      ],
      cwd: path.dirname(compiledBinary),
    };
  }

  const venvPython =
    process.platform === 'win32'
      ? path.join(repoRoot, 'backend', '.venv', 'Scripts', 'python.exe')
      : path.join(repoRoot, 'backend', '.venv', 'bin', 'python');

  return {
    command: fs.existsSync(venvPython) ? venvPython : 'python3',
    args: [
      '-m',
      'app.main',
      '--host',
      '127.0.0.1',
      '--port',
      String(port),
      '--frontend-dist',
      frontendDistPath,
    ],
    cwd: path.join(repoRoot, 'backend'),
  };
}

function checkHealthOnce(port) {
  return new Promise((resolve) => {
    const req = http.get(
      {
        hostname: '127.0.0.1',
        port,
        path: '/api/health',
        timeout: 1500,
      },
      (res) => {
        res.resume();
        resolve(res.statusCode === 200);
      },
    );
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function waitForHealth(port, child, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`WaveLab backend exited prematurely with code ${child.exitCode}.`);
    }
    const ok = await checkHealthOnce(port);
    if (ok) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for WaveLab backend /api/health on 127.0.0.1:${port}.`);
}

function stopBackend() {
  const proc = backendProcess;
  backendProcess = null;
  if (!proc || proc.killed || proc.exitCode !== null) return;

  if (process.platform === 'win32') {
    try {
      execFileSync('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
    } catch {
      // Process may have already exited
    }
    return;
  }

  try {
    proc.kill('SIGTERM');
    setTimeout(() => {
      if (proc.exitCode === null) {
        try {
          proc.kill('SIGKILL');
        } catch {
          // Process already exited
        }
      }
    }, 2000).unref();
  } catch {
    // Ignore errors if already exited
  }
}

function createWindow(port) {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    backgroundColor: '#09090B',
    title: 'WaveLab — Digital Signal Processing Studio',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  void mainWindow.loadURL(`http://127.0.0.1:${port}/`);
}

app.whenReady().then(async () => {
  if (!singleInstanceLock) return;

  try {
    const port = await findFreePort();
    const launch = resolveBackendLaunch(port);
    let stderrTail = '';

    backendProcess = spawn(launch.command, launch.args, {
      cwd: launch.cwd,
      env: {
        ...process.env,
        WAVELAB_DESKTOP: '1',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });

    backendProcess.stderr.on('data', (chunk) => {
      stderrTail = `${stderrTail}${chunk.toString()}`.slice(-2000);
    });

    backendProcess.on('exit', (code) => {
      if (!isShuttingDown && mainWindow && !mainWindow.isDestroyed()) {
        dialog.showErrorBox(
          'WaveLab Backend Stopped',
          `The local DSP engine stopped unexpectedly (exit code ${code}).\n\n${stderrTail}`,
        );
        app.quit();
      }
    });

    await waitForHealth(port, backendProcess);
    createWindow(port);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    dialog.showErrorBox('Failed to Start WaveLab', detail);
    stopBackend();
    app.quit();
  }
});

app.on('before-quit', () => {
  isShuttingDown = true;
  stopBackend();
});

app.on('window-all-closed', () => {
  isShuttingDown = true;
  stopBackend();
  app.quit();
});

process.on('SIGINT', () => {
  isShuttingDown = true;
  stopBackend();
  process.exit(0);
});

process.on('SIGTERM', () => {
  isShuttingDown = true;
  stopBackend();
  process.exit(0);
});
