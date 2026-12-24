import { ReleaseAsset, PlatformSpec } from '../types/docs';

export const PRODUCT_NAME = 'CodeBook';
export const VERSION_NUMBER = '2.0.0';
export const CURRENT_VERSION = `v${VERSION_NUMBER}`;
export const RELEASE_DATE = 'December 2026';
export const GITHUB_REPO_URL = 'https://github.com/Bhavesh12y/CODEBOOK';
/** CodeBook was called CppBook up to v1.0.0; its releases stay in the old repository. */
export const LEGACY_REPO_URL = 'https://github.com/Bhavesh12y/cppbook';
export const LATEST_RELEASE_URL = `${GITHUB_REPO_URL}/releases/tag/${CURRENT_VERSION}`;

const DOWNLOAD_BASE = `${GITHUB_REPO_URL}/releases/download/${CURRENT_VERSION}`;

export const WINDOWS_FILE = `CodeBook-Setup-${VERSION_NUMBER}.exe`;
export const MAC_ARM_FILE = `CodeBook-${VERSION_NUMBER}-arm64.dmg`;
export const MAC_INTEL_FILE = `CodeBook-${VERSION_NUMBER}.dmg`;
export const LINUX_FILE = `CodeBook-${VERSION_NUMBER}.AppImage`;

export const DOWNLOAD_ASSETS: ReleaseAsset[] = [
  {
    platform: 'windows',
    platformName: 'Windows 64-bit',
    arch: 'x64',
    filename: WINDOWS_FILE,
    size: '135.8 MB',
    fileType: 'NSIS Installer (.exe)',
    downloadUrl: `${DOWNLOAD_BASE}/${WINDOWS_FILE}`,
    checksum: 'ecae605c984fdbda5c7359d6f09c7fc7a5a14a2d01afde0dbca6c896819d5670',
    isRecommendedFor: ['win32'],
    icon: 'windows',
  },
  {
    platform: 'macos',
    platformName: 'macOS Apple Silicon',
    arch: 'arm64 (M1/M2/M3/M4)',
    filename: MAC_ARM_FILE,
    size: '154.5 MB',
    fileType: 'Apple Disk Image (.dmg)',
    downloadUrl: `${DOWNLOAD_BASE}/${MAC_ARM_FILE}`,
    checksum: '4d110242bb129d1936aeb8b80b04885e4fae91e0a7c7468cb3bcc49fa6200a20',
    isRecommendedFor: ['darwin'],
    icon: 'apple',
  },
  {
    platform: 'macos',
    platformName: 'macOS Intel',
    arch: 'x64 (Intel Core)',
    filename: MAC_INTEL_FILE,
    size: '160.7 MB',
    fileType: 'Apple Disk Image (.dmg)',
    downloadUrl: `${DOWNLOAD_BASE}/${MAC_INTEL_FILE}`,
    checksum: '4a9bab7f866f276697da13b79a6f9d79817d901151b23e8e60b8e2414a37ec0e',
    icon: 'apple',
  },
  {
    platform: 'linux',
    platformName: 'Linux AppImage',
    arch: 'x64',
    filename: LINUX_FILE,
    size: '187.8 MB',
    fileType: 'Universal Linux AppImage',
    downloadUrl: `${DOWNLOAD_BASE}/${LINUX_FILE}`,
    checksum: 'a1825273ee7c86bddfd7c390117158bce5a904f73b71df88c095a68b527efb2a',
    isRecommendedFor: ['linux'],
    icon: 'linux',
  },
];

/** The last CppBook release (v1.0.0), kept for the release history. */
const LEGACY_BASE = `${LEGACY_REPO_URL}/releases/download/v1.0.0`;
export const LEGACY_ASSETS: ReleaseAsset[] = [
  {
    platform: 'windows',
    platformName: 'Windows 64-bit',
    arch: 'x64',
    filename: 'CppBook.Setup.1.0.0.exe',
    size: '125.3 MB',
    fileType: 'NSIS Installer (.exe)',
    downloadUrl: `${LEGACY_BASE}/CppBook.Setup.1.0.0.exe`,
    checksum: '3a0fcb93b2f2984d678f57d9011279e1c109f66613e1e8a0a3b36d10c8f69b32',
    icon: 'windows',
  },
  {
    platform: 'macos',
    platformName: 'macOS Apple Silicon',
    arch: 'arm64',
    filename: 'CppBook-1.0.0-arm64.dmg',
    size: '143.1 MB',
    fileType: 'Apple Disk Image (.dmg)',
    downloadUrl: `${LEGACY_BASE}/CppBook-1.0.0-arm64.dmg`,
    checksum: '7b1f884587bda7b38d1a9180bbc10c2b2bf734ecdf862cb6ea36cd4accc83500',
    icon: 'apple',
  },
  {
    platform: 'macos',
    platformName: 'macOS Intel',
    arch: 'x64',
    filename: 'CppBook-1.0.0.dmg',
    size: '147.8 MB',
    fileType: 'Apple Disk Image (.dmg)',
    downloadUrl: `${LEGACY_BASE}/CppBook-1.0.0.dmg`,
    checksum: '75b476cd7eb097c281374c3d46ae83481053e43cbf9a7124dd4d794ee20f1f8c',
    icon: 'apple',
  },
  {
    platform: 'linux',
    platformName: 'Linux AppImage',
    arch: 'x64',
    filename: 'CppBook-1.0.0.AppImage',
    size: '175.9 MB',
    fileType: 'Universal Linux AppImage',
    downloadUrl: `${LEGACY_BASE}/CppBook-1.0.0.AppImage`,
    checksum: 'e711645a0e5f0a22f3f7432dcd5ab5d32fe08f88afd35916aa289f7c08b8ca31',
    icon: 'linux',
  },
];

export const PLATFORM_SPECS: PlatformSpec[] = [
  {
    os: 'windows',
    name: 'Windows',
    supportedVersions: 'Windows 10, 11 (64-bit)',
    arch: ['x64'],
    compiler: 'MinGW-w64 GCC (MSYS2) or LLVM Clang for C/C++, JDK 17+ for Java, Python 3.10+ for Python',
    packageType: 'NSIS Installer (.exe)',
    installerFile: WINDOWS_FILE,
    installCommand: WINDOWS_FILE,
    downloadUrl: `${DOWNLOAD_BASE}/${WINDOWS_FILE}`,
  },
  {
    os: 'macos',
    name: 'macOS',
    supportedVersions: 'macOS 12 Monterey or newer',
    arch: ['Apple Silicon (ARM64)', 'Intel (x64)'],
    compiler: 'Apple Clang (xcode-select --install), JDK 17+ for Java, Python 3.10+ for Python',
    packageType: 'Apple Disk Image (.dmg)',
    installerFile: `${MAC_ARM_FILE} / ${MAC_INTEL_FILE}`,
    installCommand: 'Open the .dmg and drag CodeBook to Applications',
    downloadUrl: `${DOWNLOAD_BASE}/${MAC_ARM_FILE}`,
  },
  {
    os: 'linux',
    name: 'Linux',
    supportedVersions: 'Ubuntu 20.04+, Debian 11+, Fedora 36+, Arch Linux',
    arch: ['x64'],
    compiler: 'gcc/g++ or clang, a JDK 17+ for Java, python3 for Python (package manager)',
    packageType: 'AppImage',
    installerFile: LINUX_FILE,
    installCommand: `chmod +x ${LINUX_FILE} && ./${LINUX_FILE}`,
    downloadUrl: `${DOWNLOAD_BASE}/${LINUX_FILE}`,
  },
];

export function detectUserPlatform(): 'windows' | 'macos' | 'linux' {
  if (typeof window === 'undefined' || !window.navigator) return 'windows';
  const ua = window.navigator.userAgent.toLowerCase();
  if (ua.includes('mac') || ua.includes('darwin')) return 'macos';
  if (ua.includes('linux') || ua.includes('x11')) return 'linux';
  return 'windows';
}
