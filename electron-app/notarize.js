const { notarize } = require('@electron/notarize')
const path = require('path')

exports.default = async function notarizing(context) {
  const { electronPlatformName, appOutDir } = context
  if (electronPlatformName !== 'darwin') return

  const identity = context.packager.config.mac?.identity
  if (!identity) {
    console.log('Skipping notarization — no signing identity configured.')
    return
  }

  const appName = context.packager.appInfo.productFilename
  const appPath = path.join(appOutDir, `${appName}.app`)

  console.log(`Notarizing ${appPath}...`)

  await notarize({
    appPath,
    keychainProfile: 'binder-notarize',
  })

  console.log('Notarization complete.')
}
