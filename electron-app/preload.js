const { contextBridge } = require('electron')

contextBridge.exposeInMainWorld('paperless', {
  version: process.env.npm_package_version || '3.0.0',
})
