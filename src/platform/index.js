// Platformfüggetlen fájlkezelés: böngésző / Electron (Windows, Arch Linux) / Android (Capacitor)
import { BrowserPlatform } from './browser.js';
import { ElectronPlatform } from './electron.js';
import { AndroidPlatform } from './android.js';
import { isTauri, makeTauriNative } from './tauri.js';
import { Capacitor } from '@capacitor/core';

export function createPlatform() {
  if (isTauri() && !window.cncNative) window.cncNative = makeTauriNative();   // Windows (WebView2)
  if (window.cncNative) return new ElectronPlatform(window.cncNative);
  if (Capacitor.isNativePlatform()) return new AndroidPlatform();
  return new BrowserPlatform();
}

export { bindTauriWindow, isTauri } from './tauri.js';
export { subNames, APP_DIR, sideDir } from './common.js';
