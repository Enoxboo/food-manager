import { contextBridge } from 'electron'

// Nothing exposed yet — renderer talks to the local Express API via fetch.
// This file exists as the preload entry point required by Electron.
contextBridge.exposeInMainWorld('fridge', {
  version: '0.1.0'
})
