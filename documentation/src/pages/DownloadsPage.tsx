import React, { useState } from 'react';
import {
  Download,
  Monitor,
  Apple,
  Terminal,
  Copy,
  Check,
  Cpu,
  ArrowRight,
} from 'lucide-react';
import {
  CURRENT_VERSION,
  DOWNLOAD_ASSETS,
  LATEST_RELEASE_URL,
  RELEASE_DATE,
  detectUserPlatform,
} from '../data/downloadsData';
import { MacOSInstallInstructions } from '../components/ui/MacOSInstallInstructions';
import { WindowsInstallInstructions } from '../components/ui/WindowsInstallInstructions';

interface DownloadsPageProps {
  onNavigateRoute: (route: string) => void;
}

export const DownloadsPage: React.FC<DownloadsPageProps> = ({ onNavigateRoute }) => {
  const userPlatform = detectUserPlatform();
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

  const handleCopyChecksum = (text: string, index: number) => {
    navigator.clipboard.writeText(text);
    setCopiedIndex(index);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  const recommendedAsset =
    DOWNLOAD_ASSETS.find((asset) => asset.platform === userPlatform) ?? DOWNLOAD_ASSETS[0];
  const rec = {
    name: `CodeBook for ${recommendedAsset.platformName}`,
    filename: recommendedAsset.filename,
    type: recommendedAsset.fileType,
    arch: recommendedAsset.arch,
    size: recommendedAsset.size,
    downloadUrl: recommendedAsset.downloadUrl,
    icon:
      recommendedAsset.platform === 'macos' ? (
        <Apple className="w-7 h-7 text-slate-700 dark:text-slate-200" />
      ) : recommendedAsset.platform === 'linux' ? (
        <Terminal className="w-7 h-7 text-amber-500 dark:text-amber-400" />
      ) : (
        <Monitor className="w-7 h-7 text-blue-500 dark:text-blue-400" />
      ),
    platform: recommendedAsset.platform,
  };


  return (
    <div className="min-h-screen relative">
      <div className="mx-auto max-w-[1400px] px-6 lg:px-12 py-16 space-y-12">
        {/* Header */}
        <div className="space-y-4 max-w-3xl">
          <h1 className="text-4xl sm:text-5xl font-black text-slate-950 dark:text-white tracking-tight leading-tight">
            Download CodeBook
          </h1>
          <p className="text-base sm:text-lg text-slate-700 dark:text-slate-300 leading-relaxed max-w-2xl font-medium">
            Version {CURRENT_VERSION} &middot; {RELEASE_DATE}. Desktop installers for Windows, macOS and Linux, with the backend, the Learn lessons and the offline documentation pack bundled. Formerly CppBook.
          </p>
        </div>

        {/* Recommended OS Hero Card */}
        <div className="doc-card rounded-3xl p-8 sm:p-10 space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-8">
            <div className="flex items-start sm:items-center gap-6">
              <div className="p-4 rounded-2xl bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 shrink-0">
                {rec.icon}
              </div>
              <div className="space-y-2">
                <div className="flex items-center gap-2.5">
                  <span className="text-xs font-mono font-bold uppercase tracking-wider text-slate-900 dark:text-white px-2.5 py-0.5 rounded-full bg-slate-200 dark:bg-white/10 border border-slate-300 dark:border-white/15">
                    Detected System
                  </span>
                  <span className="text-xs font-mono text-slate-500 dark:text-slate-400">{rec.size}</span>
                </div>
                <h2 className="text-2xl sm:text-3xl font-black text-slate-950 dark:text-white tracking-tight">
                  {rec.name}
                </h2>
                <p className="text-sm text-slate-700 dark:text-slate-300 max-w-xl leading-relaxed">
                  Notebooks for C, C++, Java and Python, Learn with Alpha, offline official docs, and automatic updates.
                </p>
                <div className="flex flex-wrap items-center gap-4 text-xs font-mono text-slate-600 dark:text-slate-400 pt-1">
                  <span>File: <strong className="text-slate-950 dark:text-slate-200">{rec.filename}</strong></span>
                  <span>&bull;</span>
                  <span>Format: <strong className="text-slate-950 dark:text-slate-200">{rec.type}</strong></span>
                  <span>&bull;</span>
                  <span>Arch: <strong className="text-slate-950 dark:text-slate-200">{rec.arch}</strong></span>
                </div>
              </div>
            </div>

            <div className="shrink-0 flex flex-col items-start lg:items-end gap-2">
              <a
                href={rec.downloadUrl}
                className="flex items-center justify-center gap-3 px-8 py-3.5 rounded-2xl bg-slate-950 dark:bg-white text-white dark:text-slate-950 font-bold text-base hover:bg-slate-800 dark:hover:bg-slate-100 transition-all shadow-md active:scale-95 cursor-pointer"
              >
                <Download className="w-5 h-5" />
                <span>Download {rec.filename}</span>
              </a>
              <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                Free &middot; No account &middot; Works offline
              </span>
            </div>
          </div>
        </div>

        {/* Dynamic Platform-Specific Instructions based strictly on Detected OS */}
        <div className="space-y-4">
          {rec.platform === 'macos' && <MacOSInstallInstructions />}
          {rec.platform === 'windows' && <WindowsInstallInstructions />}
        </div>

        {/* All Platform Installers Grid */}
        <div className="space-y-6">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-4">
            <div>
              <h3 className="text-2xl font-bold text-slate-950 dark:text-white tracking-tight">All Platform Installers</h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">Download specific architectures or portable bundles for other operating systems.</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateRoute('/releases')}
              className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-300 hover:underline flex items-center gap-1 font-mono cursor-pointer"
            >
              <span>Release Archive</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {DOWNLOAD_ASSETS.map((asset, idx) => (
              <div
                key={idx}
                className="doc-card rounded-2xl p-7 flex flex-col justify-between space-y-6"
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3.5">
                      <div className="p-3 rounded-xl bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-950 dark:text-white">
                        {asset.platform === 'windows' ? (
                          <Monitor className="w-5 h-5 text-blue-500 dark:text-blue-400" />
                        ) : asset.platform === 'macos' ? (
                          <Apple className="w-5 h-5 text-slate-700 dark:text-slate-200" />
                        ) : (
                          <Terminal className="w-5 h-5 text-amber-500 dark:text-amber-400" />
                        )}
                      </div>
                      <div>
                        <h4 className="font-bold text-slate-950 dark:text-white text-lg">{asset.platformName}</h4>
                        <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">{asset.arch}</span>
                      </div>
                    </div>
                    <span className="text-xs font-mono text-slate-900 dark:text-white px-3 py-1 rounded-full bg-slate-100 dark:bg-white/10 border border-slate-200 dark:border-white/15 font-bold">
                      {asset.size}
                    </span>
                  </div>

                  <div className="space-y-2 text-xs font-mono bg-slate-50 dark:bg-[#090b10] p-4 rounded-xl border border-slate-200 dark:border-white/5 leading-relaxed">
                    <div className="flex justify-between">
                      <span className="text-slate-500 dark:text-slate-400 font-medium">Binary File:</span>
                      <span className="text-slate-950 dark:text-slate-100 font-bold truncate max-w-[240px]">{asset.filename}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500 dark:text-slate-400 font-medium">Package Format:</span>
                      <span className="text-slate-800 dark:text-slate-300">{asset.fileType}</span>
                    </div>
                    {asset.checksum ? (
                    <div className="flex justify-between items-center pt-2 border-t border-slate-200 dark:border-white/5">
                      <span className="text-slate-500 dark:text-slate-400 font-medium" title={asset.checksum}>SHA-256: {asset.checksum.slice(0, 12)}&hellip;</span>
                      <button
                        type="button"
                        onClick={() => handleCopyChecksum(asset.checksum || '', idx)}
                        className="text-slate-900 dark:text-slate-300 hover:underline flex items-center gap-1.5 font-bold text-[11px] transition-colors cursor-pointer"
                      >
                        {copiedIndex === idx ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            <span className="text-emerald-600 dark:text-emerald-400">Copied!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy SHA-256</span>
                          </>
                        )}
                      </button>
                    </div>
                    ) : null}
                  </div>
                </div>

                <a
                  href={asset.downloadUrl}
                  className="w-full flex items-center justify-center gap-2.5 py-3 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-slate-100 border border-slate-900 dark:border-white/10 font-bold text-xs sm:text-sm transition-colors shadow-sm cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Download {asset.filename}</span>
                </a>
              </div>
            ))}
          </div>
        </div>

        {/* Toolchain Requirements Grid */}
        <div className="doc-card rounded-3xl p-8 sm:p-10 space-y-6">
          <div className="space-y-2">
            <h3 className="text-xl font-bold text-slate-950 dark:text-white flex items-center gap-2.5">
              <Cpu className="w-5 h-5 text-slate-700 dark:text-slate-300" />
              Toolchains for your languages
            </h3>
            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed max-w-3xl font-medium">
              CodeBook runs code with the compilers and interpreters on your computer. Install the ones for the languages you use; when one is missing, the notebook shows these steps and a Re-check button.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-xs sm:text-sm pt-2">
            {[
              {
                os: 'Windows',
                rows: [
                  ['C / C++', 'MSYS2, then in its UCRT64 terminal:', 'pacman -S --needed mingw-w64-ucrt-x86_64-gcc'],
                  ['Java', 'A JDK 17 or newer:', 'winget install -e --id EclipseAdoptium.Temurin.21.JDK'],
                  ['Python', 'Python 3:', 'winget install -e --id Python.Python.3.12'],
                ],
              },
              {
                os: 'macOS',
                rows: [
                  ['C / C++', 'Apple Clang:', 'xcode-select --install'],
                  ['Java', 'A JDK (Homebrew):', 'brew install --cask temurin'],
                  ['Python', 'Python 3 (Homebrew):', 'brew install python'],
                ],
              },
              {
                os: 'Linux (Ubuntu / Debian)',
                rows: [
                  ['C / C++', 'GCC:', 'sudo apt install build-essential'],
                  ['Java', 'A JDK:', 'sudo apt install openjdk-21-jdk'],
                  ['Python', 'Python 3:', 'sudo apt install python3 python3-pip'],
                ],
              },
            ].map((group) => (
              <div key={group.os} className="p-5 rounded-2xl bg-slate-50 dark:bg-[#090b10] border border-slate-200 dark:border-white/5 space-y-3">
                <div className="font-bold text-slate-950 dark:text-white text-base">{group.os}</div>
                {group.rows.map(([lang, label, cmd]) => (
                  <div key={lang} className="space-y-1">
                    <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                      <strong className="text-slate-900 dark:text-slate-200">{lang}</strong> &middot; {label}
                    </p>
                    <code className="block p-2 rounded bg-slate-900 text-slate-100 text-[11px] font-mono break-all">{cmd}</code>
                  </div>
                ))}
              </div>
            ))}
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            For charts and tables in Python, run <code>%pip install pandas matplotlib</code> once in a Python cell.
          </p>
        </div>

        {/* Old name */}
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="font-bold text-slate-950 dark:text-white">Looking for CppBook?</div>
            <p className="text-sm text-slate-700 dark:text-slate-300">
              CppBook is now CodeBook. The last CppBook installers (1.0.0) are kept in the release history.
            </p>
          </div>
          <div className="flex gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigateRoute('/releases')}
              className="px-4 py-2 rounded-xl border border-slate-300 dark:border-white/15 text-xs font-mono font-bold text-slate-900 dark:text-slate-200 hover:bg-slate-100/60 dark:hover:bg-white/5 transition-colors cursor-pointer"
            >
              Release history
            </button>
            <a
              href={LATEST_RELEASE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2 rounded-xl border border-slate-300 dark:border-white/15 text-xs font-mono font-bold text-slate-900 dark:text-slate-200 hover:bg-slate-100/60 dark:hover:bg-white/5 transition-colors"
            >
              {CURRENT_VERSION} on GitHub
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
