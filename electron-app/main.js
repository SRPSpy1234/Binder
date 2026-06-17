const { app, BrowserWindow, Menu, Tray, shell, dialog, nativeImage } = require('electron')
const { spawn, execSync } = require('child_process')
const path = require('path')
const fs = require('fs')
const http = require('http')
const os = require('os')

// ── Paths ────────────────────────────────────────────────────────────────────

app.setName("Binder")

// Lock userData to a fixed path so renaming the app never moves user data
app.setPath('userData', path.join(os.homedir(), 'Library', 'Application Support', 'paperless-ngx-desktop'))

const isDev = !app.isPackaged
const resourcesPath = isDev
  ? path.join(__dirname, '..')
  : process.resourcesPath

const srcPath      = path.join(resourcesPath, 'src')
const venvPath     = path.join(resourcesPath, 'venv')
const staticPath   = path.join(resourcesPath, 'static')
const pythonBin    = path.join(venvPath, 'bin', 'python')
const distUiPath   = isDev
  ? path.join(resourcesPath, 'src-ui', 'dist', 'paperless-ngx', 'browser')
  : path.join(resourcesPath, 'dist-ui', 'paperless-ngx', 'browser')

const dataDir      = path.join(app.getPath('userData'), 'data')
const mediaDir     = path.join(dataDir, 'media')
const dbPath       = path.join(dataDir, 'db.sqlite3')
const consumeDir   = path.join(dataDir, 'consume')
const exportDir    = path.join(dataDir, 'export')
const logDir       = path.join(dataDir, 'logs')

const DJANGO_PORT  = 8000

// ── State ────────────────────────────────────────────────────────────────────

let mainWindow   = null
let tray         = null
let redisProc    = null
let djangoProc   = null
let celeryProc   = null
let serverReady  = false

// ── Ensure data dirs ─────────────────────────────────────────────────────────

function ensureDirs() {
  for (const d of [dataDir, mediaDir, consumeDir, exportDir, logDir]) {
    fs.mkdirSync(d, { recursive: true })
  }
}

// ── Django env ───────────────────────────────────────────────────────────────

function djangoEnv() {
  return {
    ...process.env,
    PAPERLESS_DATA_DIR:    dataDir,
    PAPERLESS_MEDIA_ROOT:  mediaDir,
    PAPERLESS_CONSUMPTION_DIR: consumeDir,
    PAPERLESS_EXPORT_DIR:  exportDir,
    PAPERLESS_DBENGINE:    'sqlite',
    PAPERLESS_DBPATH:      dbPath,
    DJANGO_SETTINGS_MODULE: 'paperless.settings',
    PAPERLESS_STATICDIR:    staticPath,
    PAPERLESS_URL:          `http://localhost:${DJANGO_PORT}`,
    PAPERLESS_SECRET_KEY:   getOrCreateSecretKey(),
    PAPERLESS_OCR_LANGUAGE: 'eng',
    PAPERLESS_REDIS:        'redis://localhost:6379',
    PAPERLESS_GOOGLE_DRIVE_OAUTH_CLIENT_ID:     process.env.GOOGLE_DRIVE_CLIENT_ID || '',
    PAPERLESS_GOOGLE_DRIVE_OAUTH_CLIENT_SECRET: process.env.GOOGLE_DRIVE_CLIENT_SECRET || '',
    PAPERLESS_GMAIL_OAUTH_CLIENT_ID:            process.env.GOOGLE_DRIVE_CLIENT_ID || '',
    PAPERLESS_GMAIL_OAUTH_CLIENT_SECRET:        process.env.GOOGLE_DRIVE_CLIENT_SECRET || '',
    PATH: `${venvPath}/bin:/opt/homebrew/bin:/usr/local/bin:${process.env.PATH}`,
  }
}

function getOrCreateSecretKey() {
  const keyFile = path.join(dataDir, '.secret_key')
  if (fs.existsSync(keyFile)) return fs.readFileSync(keyFile, 'utf8').trim()
  const key = require('crypto').randomBytes(50).toString('hex')
  fs.writeFileSync(keyFile, key)
  return key
}

// ── Start Redis ───────────────────────────────────────────────────────────────

function startRedis() {
  return new Promise((resolve) => {
    const bundledRedis = isDev
      ? path.join(__dirname, 'bin', 'redis-server')
      : path.join(process.resourcesPath, 'bin', 'redis-server')
    const redisBin = fs.existsSync(bundledRedis) ? bundledRedis : 'redis-server'
    redisProc = spawn(redisBin, ['--port', '6379', '--daemonize', 'no'], {
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    redisProc.stdout.on('data', (d) => {
      if (d.toString().includes('Ready to accept connections')) resolve()
    })
    redisProc.on('error', (e) => console.error('Redis error:', e))
    setTimeout(resolve, 2000) // fallback
  })
}

// ── Run Django management command ─────────────────────────────────────────────

function runManage(args) {
  return new Promise((resolve, reject) => {
    const proc = spawn(pythonBin, ['manage.py', ...args], {
      cwd: srcPath,
      env: djangoEnv(),
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    proc.stdout.on('data', d => process.stdout.write(d))
    proc.stderr.on('data', d => process.stderr.write(d))
    proc.on('close', code => code === 0 ? resolve() : reject(new Error(`manage.py ${args[0]} exited ${code}`)))
  })
}

// ── Start Django ──────────────────────────────────────────────────────────────

function startDjango() {
  return new Promise((resolve) => {
    djangoProc = spawn(pythonBin, [
      'manage.py', 'runserver', `localhost:${DJANGO_PORT}`, '--noreload'
    ], {
      cwd: srcPath,
      env: djangoEnv(),
      stdio: ['ignore', 'pipe', 'pipe'],
    })

    djangoProc.stdout.on('data', (d) => {
      const s = d.toString()
      process.stdout.write(s)
      if (s.includes('Starting development server')) resolve()
    })
    djangoProc.stderr.on('data', (d) => {
      const s = d.toString()
      process.stderr.write(s)
      if (s.includes('Starting development server')) resolve()
    })
    djangoProc.on('error', e => console.error('Django error:', e))
    setTimeout(resolve, 8000) // fallback
  })
}

// ── Start Celery ──────────────────────────────────────────────────────────────

function startCelery() {
  celeryProc = spawn(pythonBin, [
    '-m', 'celery', '--app=paperless', 'worker', '--loglevel=WARNING',
    '--pool=solo'
  ], {
    cwd: srcPath,
    env: djangoEnv(),
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  celeryProc.on('error', e => console.error('Celery error:', e))
}

// ── LibreOffice auto-install ──────────────────────────────────────────────────

const SOFFICE_PATHS = [
  '/opt/homebrew/bin/soffice',
  '/usr/local/bin/soffice',
  '/Applications/LibreOffice.app/Contents/MacOS/soffice',
  '/usr/bin/soffice',
  'C:\\Program Files\\LibreOffice\\program\\soffice.exe',
  'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe',
]

function findSoffice() {
  try { execSync('which soffice', { stdio: 'ignore' }); return true } catch (_) {}
  try { execSync('where soffice', { stdio: 'ignore' }); return true } catch (_) {}
  return SOFFICE_PATHS.some(p => fs.existsSync(p))
}

async function ensureLibreOffice() {
  if (findSoffice()) return

  const platform = process.platform
  let installCmd = null

  if (platform === 'darwin') {
    // Try Homebrew
    const hasBrew = fs.existsSync('/opt/homebrew/bin/brew') || fs.existsSync('/usr/local/bin/brew')
    if (hasBrew) {
      sendLoading('Installing LibreOffice (this may take a few minutes)…')
      try {
        execSync('brew install --cask libreoffice', { stdio: 'inherit', timeout: 300000 })
        return
      } catch (_) {}
    }
  } else if (platform === 'linux') {
    // Try apt, then snap
    try {
      execSync('which apt-get', { stdio: 'ignore' })
      sendLoading('Installing LibreOffice (this may take a few minutes)…')
      execSync('apt-get install -y libreoffice', { stdio: 'inherit', timeout: 300000 })
      return
    } catch (_) {}
    try {
      execSync('which snap', { stdio: 'ignore' })
      sendLoading('Installing LibreOffice via snap…')
      execSync('snap install libreoffice', { stdio: 'inherit', timeout: 300000 })
      return
    } catch (_) {}
  } else if (platform === 'win32') {
    try {
      execSync('winget install TheDocumentFoundation.LibreOffice --accept-source-agreements --accept-package-agreements', { stdio: 'inherit', timeout: 300000 })
      return
    } catch (_) {}
  }

  // Auto-install failed — show a dialog
  const { response } = await dialog.showMessageBox({
    type: 'info',
    title: 'LibreOffice Required',
    message: 'Install LibreOffice to open Word, Excel, and PowerPoint files in Binder.',
    detail: 'Download it free from libreoffice.org, then restart Binder.',
    buttons: ['Download LibreOffice', 'Skip for Now'],
    defaultId: 0,
    cancelId: 1,
  })
  if (response === 0) {
    shell.openExternal('https://www.libreoffice.org/download/download/')
  }
}

// ── Poll until server is up ───────────────────────────────────────────────────

function waitForServer() {
  return new Promise((resolve) => {
    const check = () => {
      const req = http.get(`http://localhost:${DJANGO_PORT}/`, (res) => {
        resolve()
      })
      req.on('error', () => setTimeout(check, 500))
      req.end()
    }
    check()
  })
}

// ── Create window ─────────────────────────────────────────────────────────────

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    title: "Binder",
    icon: path.join(__dirname, 'icon.icns'),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
    },
  })

  mainWindow.loadFile(path.join(__dirname, 'loading.html'))
  mainWindow.once('ready-to-show', () => mainWindow.show())

  mainWindow.on('closed', () => { mainWindow = null })
}

// ── Tray ──────────────────────────────────────────────────────────────────────

function createTray() {
  const iconPath = path.join(__dirname, 'icons', 'tray.png')
  const img = fs.existsSync(iconPath)
    ? nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 })
    : nativeImage.createEmpty()

  tray = new Tray(img)
  tray.setToolTip("Binder")
  updateTrayMenu()
}

function updateTrayMenu() {
  const menu = Menu.buildFromTemplate([
    { label: 'Open Paperless', click: () => {
        if (mainWindow) mainWindow.show()
        else createWindow().then(loadApp)
      }
    },
    { label: 'Open Consume Folder', click: () => shell.openPath(consumeDir) },
    { type: 'separator' },
    { label: 'Quit', click: () => { app.quit() } },
  ])
  tray.setContextMenu(menu)
}

// ── Load app into window ──────────────────────────────────────────────────────

async function loadApp() {
  if (!mainWindow) return
  mainWindow.loadURL(`http://localhost:${DJANGO_PORT}`)
}

// ── Boot sequence ─────────────────────────────────────────────────────────────

async function boot() {
  try {
    ensureDirs()
    createWindow()

    await ensureLibreOffice()

    sendLoading('Starting Redis…')
    await startRedis()

    sendLoading('Running database migrations…')
    await runManage(['migrate', '--no-input'])

    sendLoading('Starting document server…')
    await startDjango()
    startCelery()

    sendLoading('Waiting for server…')
    await waitForServer()

    serverReady = true
    await loadApp()
  } catch (err) {
    console.error('Boot failed:', err)
    dialog.showErrorBox('Paperless failed to start', err.message)
    app.quit()
  }
}

function sendLoading(msg) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.executeJavaScript(
      `document.getElementById('status') && (document.getElementById('status').textContent = ${JSON.stringify(msg)})`
    ).catch(() => {})
  }
}

// ── Cleanup ───────────────────────────────────────────────────────────────────

function killAll() {
  for (const proc of [celeryProc, djangoProc, redisProc]) {
    if (proc && !proc.killed) {
      try { process.kill(-proc.pid, 'SIGTERM') } catch (_) {}
      try { proc.kill('SIGTERM') } catch (_) {}
    }
  }
}

// ── App events ────────────────────────────────────────────────────────────────

app.whenReady().then(() => {
  // Set Dock icon and name on macOS
  if (process.platform === 'darwin') {
    const dockIcon = nativeImage.createFromPath(path.join(__dirname, 'icon.icns'))
    if (!dockIcon.isEmpty()) app.dock.setIcon(dockIcon)
  }

  createTray()
  boot()

  app.on('activate', () => {
    if (!mainWindow) createWindow()
    if (serverReady) loadApp()
  })
})

app.on('window-all-closed', (e) => {
  e.preventDefault()
})

app.on('before-quit', killAll)
app.on('will-quit', killAll)
