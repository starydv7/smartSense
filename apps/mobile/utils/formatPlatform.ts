import type { PlatformInfo } from '@smartsense/types';

const osNames: Readonly<Record<PlatformInfo['os'], string>> = {
  android: 'Android',
  ios: 'iOS',
  web: 'Web',
  windows: 'Windows',
  macos: 'macOS',
};

/** Human-readable platform label, e.g. "Android · API 35". */
export function formatPlatform(info: PlatformInfo): string {
  const name = osNames[info.os];
  const version = info.os === 'android' ? `API ${info.version}` : info.version;
  return `${name} · ${version}`;
}
