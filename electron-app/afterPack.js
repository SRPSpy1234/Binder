/**
 * afterPack hook — signs every native binary inside the bundled Python venv
 * and redis-server before electron-builder seals the outer app bundle.
 *
 * Notarization requires ALL Mach-O binaries to be individually signed with
 * hardened runtime. electron-builder handles the Electron framework and the
 * top-level app binary, but deeply nested .so/.dylib files inside extraResources
 * must be signed here, before the bundle is sealed.
 */

const { execSync } = require('child_process')
const path = require('path')
const fs = require('fs')

const CONCURRENCY = 8
const SIGN_TIMEOUT_MS = 30000

const SIGN_FLAGS = [
  '--force',
  '--timestamp',
  '--options', 'runtime',
  '--verbose',
]

function isMachO(filePath) {
  try {
    const buf = Buffer.alloc(4)
    const fd = fs.openSync(filePath, 'r')
    fs.readSync(fd, buf, 0, 4, 0)
    fs.closeSync(fd)
    const magic = buf.readUInt32BE(0)
    // Mach-O magic numbers
    return (
      magic === 0xcafebabe ||
      magic === 0xfeedface ||
      magic === 0xcefaedfe ||
      magic === 0xfeedfacf ||
      magic === 0xcffaedfe ||
      magic === 0xbebafeca
    )
  } catch {
    return false
  }
}

function findSignables(dir) {
  const results = []
  function walk(d) {
    let entries
    try { entries = fs.readdirSync(d, { withFileTypes: true }) } catch { return }
    for (const e of entries) {
      const full = path.join(d, e.name)
      if (e.isSymbolicLink()) continue // symlinks cannot be signed
      if (e.isDirectory()) { walk(full); continue }
      if (!e.isFile()) continue
      const ext = path.extname(e.name)
      if (ext === '.so' || ext === '.dylib' || ext === '' || ext === '.cpython') {
        if (isMachO(full)) results.push(full)
      }
    }
  }
  walk(dir)
  return results
}

function fixAbsoluteSymlinks(dir) {
  function walk(d) {
    let entries
    try { entries = fs.readdirSync(d, { withFileTypes: true }) } catch { return }
    for (const e of entries) {
      const full = path.join(d, e.name)
      if (e.isSymbolicLink()) {
        const target = fs.readlinkSync(full)
        if (path.isAbsolute(target)) {
          console.log(`  [afterPack] Fixing absolute symlink: ${e.name} -> ${target}`)
          if (fs.existsSync(target)) {
            fs.unlinkSync(full)
            fs.copyFileSync(target, full)
          } else {
            console.warn(`  [afterPack] Removing broken symlink (target missing): ${full}`)
            fs.unlinkSync(full)
          }
        }
      } else if (e.isDirectory()) {
        walk(full)
      }
    }
  }
  walk(dir)
}

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'darwin') return

  const identity = context.packager.config.mac.identity
  const appContents = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`, 'Contents')

  const venvDir = path.join(appContents, 'Resources', 'venv')
  console.log('\n[afterPack] Fixing absolute symlinks in venv…')
  fixAbsoluteSymlinks(venvDir)

  const targets = [
    path.join(appContents, 'Resources', 'venv'),
    path.join(appContents, 'Resources', 'bin'),
  ]

  async function signBatch(binaries, label) {
    console.log(`\n[afterPack] Signing ${binaries.length} native binaries in ${label}…`)
    let signed = 0

    async function signOne(bin) {
      try {
        execSync(
          `codesign ${SIGN_FLAGS.join(' ')} --sign "${identity}" --entitlements "${path.join(__dirname, 'entitlements.mac.plist')}" "${bin}"`,
          { stdio: 'pipe', timeout: SIGN_TIMEOUT_MS }
        )
        signed++
      } catch (err) {
        console.warn(`  [warn] Could not sign ${path.relative(appContents, bin)}: ${err.stderr?.toString().trim() || err.message}`)
      }
    }

    // Sign in parallel batches of CONCURRENCY
    for (let i = 0; i < binaries.length; i += CONCURRENCY) {
      await Promise.all(binaries.slice(i, i + CONCURRENCY).map(signOne))
    }

    return signed
  }

  let total = 0
  for (const dir of targets) {
    if (!fs.existsSync(dir)) continue
    const binaries = findSignables(dir)
    total += await signBatch(binaries, path.basename(dir))
  }

  console.log(`\n[afterPack] Signed ${total} native binaries. Ready for outer app bundle signing.\n`)
}
