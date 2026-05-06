import { Capacitor } from '@capacitor/core';

export function isNative(): boolean {
  return Capacitor.isNativePlatform();
}

export function isAndroid(): boolean {
  return Capacitor.getPlatform() === 'android';
}

export function isIOS(): boolean {
  return Capacitor.getPlatform() === 'ios';
}

export function isElectron(): boolean {
  return !isNative() && !isMobile() && typeof window !== 'undefined' && !!(window as any).electron;
}

export function isMobile(): boolean {
  if (isNative()) return true;
  return window.innerWidth < 768;
}

export function getPlatform(): 'android' | 'ios' | 'electron' | 'web' {
  if (isAndroid()) return 'android';
  if (isIOS()) return 'ios';
  if (isElectron()) return 'electron';
  return 'web';
}
