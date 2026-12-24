import React from 'react';
import { DocSection } from '../types/docs';
import { CodeBlock } from '../components/ui/CodeBlock';
import { Callout } from '../components/ui/Callout';
import { PlatformTabs } from '../components/ui/PlatformTabs';
import { ArchitectureDiagram, ExecutionFlowDiagram, PersistentStateDiagram } from '../components/ui/Diagrams';
import { MacOSInstallInstructions } from '../components/ui/MacOSInstallInstructions';
import { Check, ArrowRight } from 'lucide-react';
import { GITHUB_REPO_URL, LINUX_FILE, MAC_ARM_FILE, MAC_INTEL_FILE, WINDOWS_FILE } from '../data/downloadsData';

interface DocPageProps {
  section: DocSection;
  onNavigateSection: (id: string) => void;
  onNavigateRoute: (route: string) => void;
}

/* ---------- small building blocks ---------- */

const Section: React.FC<{ id: string; title: string; children: React.ReactNode }> = ({ id, title, children }) => (
  <section id={id} className="space-y-4 scroll-mt-24">
    <h2 className="text-2xl sm:text-3xl font-black text-slate-950 dark:text-white tracking-tight border-b border-slate-200 dark:border-white/10 pb-3">
      {title}
    </h2>
    {children}
  </section>
);

const P: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{children}</p>
);

const List: React.FC<{ items: React.ReactNode[]; ordered?: boolean }> = ({ items, ordered }) => {
  const Tag = ordered ? 'ol' : 'ul';
  return (
    <Tag className={`${ordered ? 'list-decimal' : 'list-disc'} pl-6 space-y-2 text-slate-700 dark:text-slate-300 text-sm sm:text-base`}>
      {items.map((item, index) => (
        <li key={index}>{item}</li>
      ))}
    </Tag>
  );
};

const Table: React.FC<{ head: string[]; rows: React.ReactNode[][]; mono?: boolean }> = ({ head, rows, mono }) => (
  <div className="overflow-x-auto my-4">
    <table className="w-full text-left text-xs sm:text-sm border-collapse rounded-2xl overflow-hidden border border-slate-200 dark:border-white/10 shadow-sm">
      <thead>
        <tr className="bg-slate-100 dark:bg-[#141722] border-b border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 font-mono text-xs">
          {head.map((cell) => (
            <th key={cell} className="py-3 px-4 font-bold">{cell}</th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-200 dark:divide-white/5 text-slate-700 dark:text-slate-300 bg-white dark:bg-[#0f1118]">
        {rows.map((row, r) => (
          <tr key={r}>
            {row.map((cell, c) => (
              <td
                key={c}
                className={`py-3 px-4 align-top ${c === 0 ? 'font-semibold text-slate-950 dark:text-white' : ''} ${mono && c === 0 ? 'font-mono' : ''}`}
              >
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

const Card: React.FC<{ id?: string; title: string; children: React.ReactNode }> = ({ id, title, children }) => (
  <div id={id} className="doc-card rounded-2xl p-6 space-y-3 scroll-mt-24">
    <h3 className="text-lg font-bold text-slate-950 dark:text-white">{title}</h3>
    <div className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed space-y-3">{children}</div>
  </div>
);

const Kbd: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <kbd className="px-2 py-0.5 rounded bg-slate-200 dark:bg-white/10 font-mono text-xs border border-slate-300 dark:border-white/10 text-slate-900 dark:text-slate-200 font-semibold whitespace-nowrap">
    {children}
  </kbd>
);

const Wrap: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="space-y-12 text-slate-800 dark:text-slate-200 text-base leading-relaxed">{children}</div>
);

/* ---------- pages ---------- */

export const DocPage: React.FC<DocPageProps> = ({ section, onNavigateSection, onNavigateRoute }) => {
  switch (section.id) {
    case 'overview':
      return (
        <Wrap>
          <Section id="welcome" title="Welcome to CodeBook">
            <P>
              <strong>CodeBook</strong> is an interactive, Jupyter-like notebook for <strong>C, C++, Java and Python</strong>. You write code in cells, run them one at a time, and keep the results next to Markdown notes. Variables, functions and classes defined in one cell are there in the next.
            </P>
            <P>
              It runs entirely on your computer with your own compilers and interpreters. Next to the notebook sits a <strong>Learn</strong> segment that teaches all four languages side by side, guided by a small character called <strong>Alpha</strong>, with the official documentation available offline.
            </P>
            <Callout type="important" title="CppBook is now CodeBook">
              Up to version 1.0.0 this app was called CppBook and ran only C++. Version 2.0.0 is the first release under the new name. See{' '}
              <button type="button" onClick={() => onNavigateRoute('/docs/get-started#moving-from-cppbook')} className="underline font-bold">
                Moving from CppBook
              </button>
              .
            </Callout>
          </Section>

          <Section id="quick-links" title="Quick Navigation">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              {[
                ['get-started', 'Getting Started', 'Install CodeBook and run your first cell in any of the four languages.'],
                ['learn', 'Learn with Alpha', 'Lessons, a practice notebook, challenges and the offline docs.'],
                ['user-guide', 'User Guide', 'Cells, shortcuts, input, Python data analysis, import and export.'],
                ['features', 'Features Deep Dive', 'Kernels, rich output, error help, AI with your own key, formats.'],
              ].map(([id, title, text]) => (
                <div key={id} onClick={() => onNavigateSection(id)} className="doc-card rounded-2xl p-6 cursor-pointer space-y-2">
                  <div className="text-base font-bold text-slate-950 dark:text-white flex items-center justify-between">
                    <span>{title}</span>
                    <ArrowRight className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                  </div>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{text}</p>
                </div>
              ))}
            </div>
          </Section>

          <Section id="how-codebook-works" title="How CodeBook Works">
            <P>
              The desktop app starts a small local server (FastAPI) that only listens on <code>127.0.0.1</code>. Each notebook gets a kernel for its language:
            </P>
            <List
              items={[
                <><strong>Python</strong>: a persistent Python process per notebook, so state lives in memory and nothing is re-run.</>,
                <><strong>Java</strong>: a persistent JShell session (from your JDK), so variables of any type, methods and classes persist.</>,
                <><strong>C and C++</strong>: compile-and-replay. Earlier cells and the current one are combined into one program, compiled with your GCC or Clang, and earlier cells run silently so only the current cell&rsquo;s output is shown.</>,
              ]}
            />
            <ArchitectureDiagram />
          </Section>

          <Section id="key-capabilities" title="Key Capabilities">
            <List
              items={[
                'Notebooks in C, C++, Java and Python with code and Markdown cells, run cell / run all / interrupt / restart.',
                'Rich Python output: pandas tables, matplotlib charts, images, Markdown; %pip install and shell commands.',
                'Learn with Alpha: 22 topics in 5 modules, in all four languages, with a practice notebook and checked challenges.',
                'Official documentation offline: cppreference (C, C++), docs.python.org (Python), Javadoc from your JDK.',
                'Offline error explainer with one-click fixes, plus optional AI (your own free Groq or Gemini key).',
                'Jupyter .ipynb import/export, source export in the notebook language, PDF export.',
                'Installers for Windows, macOS and Linux with automatic updates.',
              ]}
            />
          </Section>
        </Wrap>
      );

    case 'get-started':
      return (
        <Wrap>
          <Section id="system-requirements" title="System Requirements">
            <Table
              head={['Component', 'Needed for', 'Details']}
              rows={[
                ['Operating system', 'Everything', 'Windows 10/11 (64-bit), macOS 12+, Linux x64 (AppImage)'],
                ['C / C++ compiler', 'C and C++ notebooks', 'GCC (gcc / g++) or Clang (clang / clang++) on PATH. On Windows: MinGW-w64 from MSYS2, or LLVM'],
                ['JDK 17+', 'Java notebooks', 'A full JDK (JShell is part of it), not only a JRE'],
                ['Python 3.10+', 'Python notebooks', 'Any Python 3; add packages with %pip install'],
                ['Node.js, the app backend', 'Nothing', 'Bundled with the installer'],
              ]}
            />
            <P>You only need the toolchains for the languages you use. Learn lessons for a language also need its toolchain to run the examples.</P>
          </Section>

          <Section id="installation-steps" title="Installation by Platform">
            <PlatformTabs
              windowsContent={
                <div className="space-y-4 text-sm">
                  <p className="text-slate-950 dark:text-white font-bold">1. Download and run the installer</p>
                  <p className="text-slate-600 dark:text-slate-400">
                    Get <code className="font-semibold text-slate-900 dark:text-slate-200">{WINDOWS_FILE}</code> from the{' '}
                    <button type="button" onClick={() => onNavigateRoute('/downloads')} className="text-slate-900 dark:text-white underline font-bold">Downloads page</button>. The installer is not code-signed yet: if SmartScreen appears, click <strong>More info</strong> then <strong>Run anyway</strong>.
                  </p>
                  <p className="text-slate-950 dark:text-white font-bold pt-2">2. Install the toolchains you need</p>
                  <CodeBlock
                    language="powershell"
                    filename="PowerShell"
                    code={`# C / C++: MSYS2, then GCC from its UCRT64 terminal\nwinget install -e --id MSYS2.MSYS2\npacman -S --needed mingw-w64-ucrt-x86_64-gcc\n# then add C:\\msys64\\ucrt64\\bin to PATH\n\n# Java\nwinget install -e --id EclipseAdoptium.Temurin.21.JDK\n\n# Python\nwinget install -e --id Python.Python.3.12`}
                  />
                </div>
              }
              macContent={
                <div className="space-y-4 text-sm">
                  <p className="text-slate-950 dark:text-white font-bold">1. Download the disk image</p>
                  <p className="text-slate-600 dark:text-slate-400">
                    <strong>Apple Silicon</strong> (M1 to M4): <code>{MAC_ARM_FILE}</code>. <strong>Intel</strong>: <code>{MAC_INTEL_FILE}</code>. Open it and drag CodeBook to Applications.
                  </p>
                  <p className="text-slate-950 dark:text-white font-bold pt-2">2. Allow the unsigned app once</p>
                  <CodeBlock language="bash" filename="Terminal" code={`xattr -cr /Applications/CodeBook.app`} />
                  <p className="text-slate-950 dark:text-white font-bold pt-2">3. Install the toolchains you need</p>
                  <CodeBlock
                    language="bash"
                    filename="Terminal"
                    code={`xcode-select --install          # C / C++ (Apple Clang)\nbrew install --cask temurin     # Java\nbrew install python             # Python`}
                  />
                </div>
              }
              linuxContent={
                <div className="space-y-4 text-sm">
                  <p className="text-slate-950 dark:text-white font-bold">1. Download and start the AppImage</p>
                  <CodeBlock language="bash" filename="Terminal" code={`chmod +x ${LINUX_FILE}\n./${LINUX_FILE}`} />
                  <p className="text-slate-950 dark:text-white font-bold pt-2">2. Install the toolchains you need</p>
                  <CodeBlock
                    language="bash"
                    filename="Terminal"
                    code={`# Ubuntu / Debian\nsudo apt install build-essential openjdk-21-jdk python3 python3-pip\n\n# Fedora\nsudo dnf install gcc-c++ java-21-openjdk-devel python3`}
                  />
                </div>
              }
            />
          </Section>

          <Section id="first-launch" title="First Launch">
            <P>CodeBook starts its local backend in the background and opens the Home screen. A few example notebooks (one per language) are copied into your workspace on the first start.</P>
            <List
              ordered
              items={[
                <>Click <strong>New Notebook</strong> and choose a language, or open an example from the list.</>,
                <>Or click <strong>Learn</strong> to start with a lesson (see <button type="button" onClick={() => onNavigateSection('learn')} className="underline font-semibold">Learn with Alpha</button>).</>,
                <>If the toolchain for the language is missing, the notebook shows install steps for your system and a <strong>Re-check</strong> button.</>,
              ]}
            />
          </Section>

          <Section id="write-first-cell" title="Your First Cell">
            <P>Type in the first cell and press <Kbd>Shift + Enter</Kbd> to run it and move to the next one. Then use the variable from the next cell:</P>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <CodeBlock language="python" filename="Python · cell 1" code={`name = "CodeBook"\nprint("Hello from", name)`} />
              <CodeBlock language="python" filename="Python · cell 2" code={`name.upper()`} />
            </div>
            <div className="grid grid-cols-1 gap-4">
              <CodeBlock language="cpp" filename="C++ · cell 1" code={`#include <iostream>\nusing namespace std;\n\nint total = 0;\nfor (int i = 1; i <= 5; i++) total += i;\ncout << "total = " << total << endl;`} />
              <CodeBlock language="java" filename="Java · cell 1" code={`var nums = new int[]{3, 1, 2};\njava.util.Arrays.sort(nums);\nSystem.out.println(java.util.Arrays.toString(nums));`} />
            </div>
            <P>C and C++ cells can be plain statements or a whole program with <code>int main()</code>; Java cells can be statements or a class with <code>public static void main</code>.</P>
          </Section>

          <Section id="expected-result" title="Expected Result">
            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-50/60 dark:bg-[#03050a] p-5 text-xs font-mono shadow-sm">
              <div className="flex items-center justify-between pb-3 border-b border-emerald-500/20 text-slate-700 dark:text-slate-400">
                <span className="text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5 font-bold text-sm">
                  <Check className="w-4 h-4" /> Success
                </span>
                <span>0.04s</span>
              </div>
              <div className="pt-3 text-slate-900 dark:text-slate-200 space-y-1 text-xs sm:text-sm font-semibold">
                <div>Hello from CodeBook</div>
                <div className="text-slate-500">CODEBOOK   &larr; the value of the last line of a Python cell is shown</div>
              </div>
            </div>
            <P>Errors show the compiler or interpreter message, the cell and line it points to, and a hint card that explains it in plain words.</P>
          </Section>

          <Section id="moving-from-cppbook" title="Moving from CppBook">
            <P>CodeBook 2.0.0 installs as a new app called CodeBook, next to CppBook 1.0.0. CppBook has no updater, so this one install is by hand; from now on CodeBook updates itself.</P>
            <List
              ordered
              items={[
                <>Install CodeBook from the <button type="button" onClick={() => onNavigateRoute('/downloads')} className="underline font-semibold">Downloads page</button>.</>,
                <>Your CppBook notebooks are <code>.cppnb</code> files in CppBook&rsquo;s data folder (table below). In CodeBook use <strong>Open Local</strong> to open them; they become CodeBook notebooks (C++), saved as <code>.cbnb</code>.</>,
                'When everything is over, uninstall CppBook as usual.',
              ]}
            />
            <Table
              head={['System', 'CppBook notebooks folder']}
              rows={[
                ['Windows', <code>%APPDATA%\CppBook\notebooks</code>],
                ['macOS', <code>~/Library/Application Support/CppBook/notebooks</code>],
                ['Linux', <code>~/.config/CppBook/notebooks</code>],
              ]}
            />
            <P>CodeBook keeps its own notebooks in the same place under <code>CodeBook</code> instead of <code>CppBook</code>. AI keys from CppBook are not copied; add them again in Settings (they are now stored encrypted).</P>
          </Section>
        </Wrap>
      );

    case 'installation':
      return (
        <Wrap>
          <Section id="desktop-installer" title="Desktop Installer">
            <P>Each installer contains the app, its Python backend (built with PyInstaller), the example notebooks, the Learn lessons and the offline documentation pack. Nothing else is downloaded at start.</P>
            <Table
              head={['System', 'File', 'Notes']}
              rows={[
                ['Windows 10/11 x64', <code>{WINDOWS_FILE}</code>, 'Per-user install, choose the folder, desktop and Start menu shortcuts'],
                ['macOS Apple Silicon', <code>{MAC_ARM_FILE}</code>, 'Drag to Applications'],
                ['macOS Intel', <code>{MAC_INTEL_FILE}</code>, 'Drag to Applications'],
                ['Linux x64', <code>{LINUX_FILE}</code>, 'chmod +x, then run; needs libfuse2 on some distributions'],
              ]}
            />
          </Section>

          <Section id="windows-setup" title="Windows Toolchains">
            <P>CodeBook looks on PATH, in the Windows registry PATH and in common folders (MSYS2, MinGW, LLVM, JDK installs), so a fresh install is usually found without changing PATH. The repository has a checker script:</P>
            <CodeBlock language="powershell" filename="PowerShell" code={`powershell -ExecutionPolicy Bypass -File tools\\check-toolchain.ps1`} />
          </Section>

          <Section id="macos-setup" title="macOS Toolchains & Gatekeeper">
            <P><code>xcode-select --install</code> gives you Apple Clang for C and C++. A JDK from Homebrew (<code>brew install --cask temurin</code>) is found in <code>/Library/Java/JavaVirtualMachines</code>. The app is not signed yet, so macOS may say it is damaged; this removes the quarantine flag:</P>
            <MacOSInstallInstructions />
          </Section>

          <Section id="linux-setup" title="Linux Toolchains">
            <CodeBlock language="bash" filename="Terminal" code={`# Ubuntu / Debian\nsudo apt install build-essential openjdk-21-jdk python3 python3-pip\n\n# Fedora\nsudo dnf install gcc-c++ java-21-openjdk-devel python3\n\n# Check what CodeBook will find\nbash tools/check-toolchain.sh`} />
          </Section>

          <Section id="compiler-verification" title="Checking Detection">
            <P>The toolbar of a notebook shows the toolchain in use (for example <code>Python 3.12.5</code> or <code>g++ 14.2.0</code>). When something is missing, the notebook shows the install steps and a <strong>Re-check</strong> button, so you do not have to restart the app after installing.</P>
          </Section>

          <Section id="custom-compiler-override" title="Choosing a Specific Toolchain">
            <P>To use a particular compiler, JDK or Python, set these environment variables before starting CodeBook (or in <code>.env</code> when running from source):</P>
            <CodeBlock
              language="bash"
              filename=".env"
              code={`CPP_COMPILER=C:\\msys64\\ucrt64\\bin\\g++.exe\nC_COMPILER=/usr/bin/clang\nJAVA_HOME=/usr/lib/jvm/java-21-openjdk\nPYTHON_PATH=C:\\Users\\me\\venvs\\data\\Scripts\\python.exe\nCPP_STANDARD=c++20\nC_STANDARD=c17\nEXECUTION_TIMEOUT=8            # seconds, C / C++ / Java\nPYTHON_EXECUTION_TIMEOUT=60    # seconds, Python`}
            />
            <P>Per-notebook settings (standard, optimisation, flags) are in the notebook&rsquo;s <button type="button" onClick={() => onNavigateRoute('/docs/user-guide#build-settings')} className="underline font-semibold">build settings</button>.</P>
          </Section>

          <Section id="updates" title="Automatic Updates">
            <List
              items={[
                'Installed apps check GitHub Releases 10 seconds after start and then every 6 hours. Settings → About & updates has a Check for updates button.',
                'Windows and Linux (AppImage) download the update in the background and offer to restart; it installs when the app restarts.',
                'macOS shows that a new version is out and opens the download page (self-install needs a signed app).',
                'Set CODEBOOK_DISABLE_UPDATES=1 to turn the checks off.',
              ]}
            />
            <Callout type="note" title="Coming from CppBook">CppBook 1.0.0 cannot update itself. Install CodeBook 2.0.0 once by hand; later versions arrive automatically.</Callout>
          </Section>
        </Wrap>
      );

    case 'user-guide':
      return (
        <Wrap>
          <Section id="notebooks-overview" title="Notebooks and Languages">
            <P>A notebook has one language: C, C++, Java or Python. It is chosen when you create the notebook and can be changed later from the language badge in the toolbar. Run, export, import, completions and error hints all follow it.</P>
            <P>Notebooks are saved in your workspace as <code>.cbnb</code> files, automatically and atomically (a crash never leaves a half-written file). Autosave can be turned off in Settings.</P>
          </Section>

          <Section id="cells-and-types" title="Working with Cells">
            <List
              items={[
                <><strong>Code cells</strong> run in the notebook language; <strong>Markdown cells</strong> hold notes and headings.</>,
                <>Run one cell, <strong>Run all</strong> (optionally continuing on errors), <strong>Stop</strong> a running cell, or restart the kernel.</>,
                'Each cell shows its status (idle, running, success, error), the time it took, its output and diagnostics.',
                'Click a diagnostic to jump to the line in the editor. Cells can be moved, duplicated and deleted from the cell toolbar.',
              ]}
            />
          </Section>

          <Section id="monaco-editing" title="Keyboard Shortcuts">
            <Table
              head={['Shortcut', 'Action']}
              rows={[
                ['Shift + Enter', 'Run the cell, then select the next one (a new cell is added at the end)'],
                ['Ctrl / Cmd + Enter', 'Run the cell and stay on it'],
                ['Alt + Enter', 'Run the cell, then insert a code cell below'],
                ['Ctrl / Cmd + Shift + P', 'Command palette (also Shift + K or Ctrl + K outside the editor)'],
                ['Ctrl / Cmd + S', 'Save'],
                ['Ctrl / Cmd + Shift + S', 'Save as'],
                ['Shift + N / Shift + M', 'New code / Markdown cell (outside the editor)'],
              ]}
            />
            <P>Every shortcut can be changed in Settings → Shortcuts.</P>
          </Section>

          <Section id="persistent-state-guide" title="State Between Cells">
            <P>What you define in one cell is available in the next, in every language. Python and Java keep a live session, so nothing is re-run. C and C++ are compiled again with the earlier cells; their output is hidden, so you only see the current cell&rsquo;s.</P>
            <PersistentStateDiagram />
            <Callout type="warning" title="Side effects in C and C++">
              Because earlier C/C++ cells really run again, file writes and random numbers repeat. CodeBook warns when an earlier cell looks like it has such effects. Guard them with the <code>CODEBOOK_REPLAYING</code> macro, which is true only while earlier cells are being replayed.
            </Callout>
            <CodeBlock language="cpp" filename="C++" code={`if (!CODEBOOK_REPLAYING) {\n    std::ofstream("log.txt", std::ios::app) << "run\\n";\n}`} />
          </Section>

          <Section id="interactive-terminal-guide" title="Programs That Read Input">
            <P>When a cell reads input (<code>cin</code>, <code>scanf</code>, <code>Scanner</code>, <code>input()</code>), a terminal opens under the cell and you type the input while the program runs. Several statements on one line such as <code>int n; cin &gt;&gt; n;</code> work in C, C++ and Java.</P>
          </Section>

          <Section id="python-data" title="Python: CSV, pandas and Charts">
            <P>Python notebooks use the Python on your computer, so any package works. Install what you need once from a cell:</P>
            <CodeBlock language="python" filename="Python · cell 1" code={`%pip install pandas matplotlib`} />
            <CodeBlock
              language="python"
              filename="Python · cell 2"
              code={`import pandas as pd\n\ndf = pd.read_csv("sales.csv")          # relative to the notebooks folder\ndf["revenue"] = df.units * df.price\ndf                                      # shown as a table`}
            />
            <CodeBlock
              language="python"
              filename="Python · cell 3"
              code={`import matplotlib.pyplot as plt\n\ndf.groupby("month")["revenue"].sum().plot(kind="bar")\nplt.show()                              # the chart appears under the cell`}
            />
            <List
              items={[
                'The last expression of a cell is displayed (end it with ; to hide it). DataFrames render as tables, figures as images.',
                'display(), Markdown, HTML, SVG and images work with or without IPython installed.',
                <>Magics: <code>%pip</code>, <code>!command</code> (shell), <code>%cd</code>, <code>%pwd</code>, <code>%env</code>.</>,
                <>Files are read from and written to the notebooks folder unless you give a full path. Use <code>%cd</code> to change it.</>,
                'Open and save Jupyter notebooks (.ipynb), outputs and charts included.',
              ]}
            />
            <img src="./images/app-python-data.png" alt="A Python notebook with a pandas table and a matplotlib chart" loading="lazy" className="w-full rounded-2xl border border-slate-200 dark:border-white/10" />
          </Section>

          <Section id="build-settings" title="Build Settings">
            <P>C, C++ and Java notebooks have build settings, saved inside the notebook:</P>
            <Table
              head={['Setting', 'Default', 'Example']}
              rows={[
                ['Language standard', 'c++17 (C++), c11 (C)', 'c++20, c17'],
                ['Optimisation', '-O0', '-O2'],
                ['Compiler flags', 'none', '-Wall -Wextra'],
                ['Linker flags', 'none', '-lm'],
                ['JVM flags (Java)', 'none', '-Xmx512m'],
              ]}
            />
          </Section>

          <Section id="import-export" title="Saving, Importing & Exporting">
            <Table
              head={['Action', 'Formats']}
              rows={[
                ['Open / import', '.cbnb, legacy .cppnb, Jupyter .ipynb, and source files (.c, .cpp, .h, .java, .py) as cells'],
                ['Export source', 'One file in the notebook language: .c, .cpp, .java or .py'],
                ['Export notebook', '.cbnb, or .ipynb with image and HTML outputs'],
                ['Export PDF', 'The notebook with its outputs'],
              ]}
            />
          </Section>
        </Wrap>
      );

    case 'learn':
      return (
        <Wrap>
          <Section id="learn-overview" title="The Learn Segment">
            <P>Open <strong>Learn</strong> from the Home screen (or <em>Open Learn</em> in the command palette). The lesson, or the official docs, is on the left; a practice notebook is on the right. Pick C, C++, Java or Python at the top and the same lesson is told in that language. <strong>All 4</strong> on an example shows the four versions side by side.</P>
            <img src="./images/app-learn.png" alt="The Learn segment with a lesson, a practice notebook and Alpha" loading="lazy" className="w-full rounded-2xl border border-slate-200 dark:border-white/10" />
            <P>The English / Hinglish switch at the top sets how Alpha talks to you. Everything in Learn works offline and without an AI key.</P>
          </Section>

          <Section id="learn-modules" title="Modules and Topics">
            <Table
              head={['Module', 'Topics']}
              rows={[
                ['Basics', 'Printing output, variables & types, reading input, if / else, loops, functions, arrays & lists, strings'],
                ['Next steps', 'Operators & maths, while & break, nested loops, recursion'],
                ['Organising data', '2D arrays & grids, searching & sorting, structs & records, maps & dictionaries'],
                ['Memory & errors', 'Pointers & references, dynamic memory, handling errors, files'],
                ['Objects', 'Classes & objects, inheritance'],
              ]}
            />
            <P>Each topic has runnable examples, common mistakes, a challenge and links to the official docs. Where a language has no such feature (C has no classes, maps or exceptions), the lesson shows the C way to do the same job.</P>
          </Section>

          <Section id="practice-notebook" title="Practice Notebook">
            <List
              items={[
                <><strong>Try it</strong> on an example puts it in the practice notebook and runs it.</>,
                'The practice notebook has as many code and Markdown cells as you like; cells share variables like any notebook.',
                'It is kept on your computer per topic and language. Save stores it as a normal notebook (for example "Learn: Loops (Python)"); Open opens it in the full editor.',
              ]}
            />
          </Section>

          <Section id="challenges" title="Challenges and Progress">
            <P><strong>Start challenge</strong> gives a starter cell. <strong>Check</strong> runs your code on the real compiler against hidden tests and shows expected versus actual output; some challenges also check that you used the topic&rsquo;s idea, such as a loop. Hints come one at a time, and the solution is there if you are stuck. Progress and a daily streak are saved per language.</P>
          </Section>

          <Section id="alpha" title="Alpha, Your Guide">
            <P>Alpha is a small animated character that walks to what it is talking about. It introduces each topic, reacts to your runs and checks, points out unbalanced brackets and unclosed quotes while you type, and praises you when you use the lesson&rsquo;s idea.</P>
            <P>Click Alpha to ask questions such as <em>&ldquo;what is a loop?&rdquo;</em>, <em>&ldquo;why the error?&rdquo;</em>, <em>&ldquo;explain my code&rdquo;</em> or <em>&ldquo;give me a hint&rdquo;</em>. An offline brain answers: lesson search, a glossary of 53 terms in English and Hinglish, the error explainer and a code scanner. Questions about the language itself (<em>&ldquo;what is std::map?&rdquo;</em>, <em>&ldquo;Scanner nextInt&rdquo;</em>) are looked up in the official docs.</P>
            <Callout type="tip" title="Your own AI in Alpha">
              Without a key, Alpha&rsquo;s chat has a <strong>Use my AI key</strong> button that opens the 1-minute key setup. With a key, the <strong>AI on / off</strong> switch decides: <em>on</em> sends questions to your AI with the lesson, docs, your code and the last error as context; <em>off</em> answers offline first and asks your AI only when unsure. Hints, solutions and small talk always stay offline.
            </Callout>
          </Section>

          <Section id="official-docs" title="Official Docs, Offline">
            <P>The <strong>Official docs</strong> tab searches and shows real documentation inside the app, without internet. Code examples in it have <strong>Try it</strong>, and links in lessons open there.</P>
            <Table
              head={['Language', 'Source', 'Licence']}
              rows={[
                ['C, C++', 'cppreference.com offline book', 'CC BY-SA 3.0 and GFDL'],
                ['Python', 'docs.python.org (3.13)', 'PSF License'],
                ['Java', 'The Javadoc of the JDK on your computer, read through JShell', 'Nothing is shipped (Oracle\'s docs may not be redistributed)'],
              ]}
            />
          </Section>
        </Wrap>
      );

    case 'features':
      return (
        <div className="space-y-6 text-slate-700 dark:text-slate-300 text-base leading-relaxed">
          <Card id="feature-languages" title="1. Four Language Kernels">
            <Table
              head={['Language', 'Runs with', 'State between cells']}
              rows={[
                ['Python', 'Your Python 3, one worker process per notebook', 'Live in memory; nothing is re-run'],
                ['Java', 'JShell from your JDK (falls back to compile-and-replay)', 'Live session: variables (also var), methods, classes'],
                ['C', 'gcc or clang', 'Compile-and-replay; builds cached by source and flags'],
                ['C++', 'g++ or clang++', 'Compile-and-replay; user main() is supported'],
              ]}
            />
            <p>Interrupt stops a runaway cell without losing the notebook. Timeouts default to 8 s for compiled languages and 60 s for Python.</p>
          </Card>
          <Card id="feature-rich-output" title="2. Rich Output and Magics">
            <p>Python cells show matplotlib figures, images, pandas tables, Markdown and SVG under the cell; the last expression is displayed automatically. <code>%pip install</code>, <code>!shell</code>, <code>%cd</code>, <code>%pwd</code> and <code>%env</code> are supported. HTML output is shown in a sandboxed frame where scripts never run.</p>
          </Card>
          <Card id="feature-error-help" title="3. Offline Error Explainer">
            <p>When a cell fails, a hint card explains the error in plain words: missing semicolon or header, undeclared or misspelled names, missing <code>-lm</code>, segfault, stack overflow, divide by zero, Python <code>NameError</code>, missing modules, indentation, Java <code>cannot find symbol</code> and more. Many hints have a one-click fix. It is rule-based and works without a key or internet in all four languages.</p>
            <img src="./images/app-error-help.png" alt="An error hint card with a one-click fix" loading="lazy" className="w-full rounded-xl border border-slate-200 dark:border-white/10" />
          </Card>
          <Card id="feature-ai" title="4. AI with Your Own Key">
            <p>AI features use your own free <strong>Groq</strong> or <strong>Google Gemini</strong> key. The guided setup opens the provider&rsquo;s key page, recognises which service a pasted key belongs to, tests it and picks a working model. With both keys, CodeBook falls back to the other when one hits its free limit.</p>
            <p><strong>Fix with AI</strong> and <strong>Explain with AI</strong> appear under failing cells; Optimize and Enhance are in the cell toolbar. Suggestions appear under the cell with a line diff and <strong>Apply</strong> / <strong>Undo</strong>; the real output is never overwritten. The notebook chat sees every cell and its errors.</p>
          </Card>
          <Card id="feature-completions" title="5. Editor and Completions">
            <p>Monaco editor with highlighting, bracket matching, folding and minimap. Completions come from the live Python kernel (richer with jedi installed), from JShell for Java, and from clangd for C/C++ when it is installed, falling back to names declared in the notebook.</p>
          </Card>
          <Card id="feature-formats" title="6. File Formats">
            <p>Native <code>.cbnb</code> JSON notebooks (legacy <code>.cppnb</code> still opens), Jupyter <code>.ipynb</code> import and export, source export in the notebook language, and PDF export with outputs.</p>
          </Card>
          <Card id="feature-desktop-app" title="7. Desktop App">
            <p>Electron app with the backend bundled. A random token per launch protects the local backend; AI keys are encrypted with the OS credential store; the backend restarts itself if it crashes and writes logs to the app data folder; updates install automatically on Windows and Linux.</p>
          </Card>
          <Card id="feature-theme-engine" title="8. Themes">
            <p>Dark themes (Midnight, Obsidian, Dracula, One Dark Pro, Tokyo Night, Nord, Graphite, macOS Dark, Matrix) and a light Daylight theme. Tables and charts follow the theme.</p>
          </Card>
        </div>
      );

    case 'architecture':
      return (
        <Wrap>
          <Section id="four-layer-architecture" title="The Four Layers">
            <ArchitectureDiagram />
          </Section>

          <Section id="execution-pipeline" title="How Each Language Runs">
            <ExecutionFlowDiagram />
          </Section>

          <Section id="compile-and-replay" title="Compile-and-Replay (C / C++)">
            <List
              ordered
              items={[
                'The frontend sends the target cell and the earlier cells that ran successfully.',
                'A comment- and string-aware scanner splits them into includes, type definitions, functions, globals and statements.',
                'User main() functions become cell-scoped functions, so a pasted program just works.',
                'One translation unit is written with #line directives, so errors point to the right cell and line.',
                'It is compiled with the notebook\'s build settings; the binary is cached by source and flags.',
                'The program replays earlier cells with output silenced and prints only the target cell\'s output.',
              ]}
            />
            <P>Top-level declarations become globals so later cells see them. When a global depends on something computed at run time (<code>int best = nums[0];</code>), its value is assigned in order inside <code>main()</code>; arrays with a run-time size become locals.</P>
          </Section>

          <Section id="backend-api-table" title="Backend API">
            <P>All routes are under <code>/api</code> on <code>127.0.0.1</code>. Except <code>/api/health</code>, every request must carry the launch token (desktop app) or come from the local frontend (development).</P>
            <Table
              mono
              head={['Route', 'Purpose']}
              rows={[
                ['GET /health', 'Liveness check'],
                ['GET /toolchains', 'Detected compiler, JDK and Python for every language'],
                ['POST /execute, /execute/all', 'Run a cell, or every cell'],
                ['WS /execute/interactive', 'Run a cell that reads input, with live stdin/stdout'],
                ['POST /kernel/interrupt, /kernel/restart', 'Stop a cell, restart a notebook\'s kernel'],
                ['POST /complete', 'Editor completions'],
                ['GET/POST/PUT/DELETE /notebooks', 'List, open, create, save and delete notebooks'],
                ['POST /notebooks/import, GET /notebooks/{id}/export[/ipynb|/cbnb|/pdf]', 'Import and export'],
                ['GET /docs/search, /docs/page, /docs/java', 'Offline documentation'],
                ['POST /explain-error', 'Offline error explainer'],
                ['POST /ai/action, /ai/chat, /ai/test', 'AI features with your key'],
              ]}
            />
          </Section>

          <Section id="electron-ipc" title="Electron Main & Preload">
            <P>The main process picks a free port, generates the launch token, starts the backend with them and watches it (restarting it up to three times). The sandboxed preload exposes a small, frozen <code>window.codebook</code> object to the page: the API address and token, the app version, update checks and status, opening links in the browser, and the encrypted key store. Closing the app stops the whole backend process tree.</P>
          </Section>

          <Section id="file-format-spec" title=".cbnb Notebook Format">
            <CodeBlock
              language="json"
              filename="example.cbnb"
              code={`{\n  "version": 1,\n  "formatVersion": 2,\n  "metadata": {\n    "name": "Sales analysis",\n    "language": "python",\n    "buildOptions": null,\n    "createdAt": "2026-12-24T10:00:00+00:00",\n    "updatedAt": "2026-12-24T10:05:00+00:00"\n  },\n  "cells": [\n    {\n      "id": "cell-1",\n      "type": "code",\n      "source": "import pandas as pd",\n      "outputs": [],\n      "executionCount": 1,\n      "status": "success",\n      "executionTime": 0.42\n    }\n  ]\n}`}
            />
            <P><code>language</code> is <code>c</code>, <code>cpp</code>, <code>java</code> or <code>python</code>; <code>buildOptions</code> holds the build settings. Legacy <code>.cppnb</code> files have the same shape and open as C++ notebooks.</P>
          </Section>
        </Wrap>
      );

    case 'developer-guide':
      return (
        <Wrap>
          <Section id="dev-prerequisites" title="Prerequisites">
            <List items={['Node.js 20+ and npm', 'Python 3.10+', 'The toolchains you want to test (GCC/Clang, a JDK, Python)']} />
          </Section>

          <Section id="repo-structure-dev" title="Repository Structure">
            <CodeBlock
              language="text"
              filename="CODEBOOK/"
              code={`backend/        FastAPI server: kernels (execution/), docs, AI, notebooks, tests\nfrontend/       React + TypeScript + Monaco app (learn/ holds the lessons)\nelectron/       Desktop shell: backend lifecycle, updater, key vault\nexamples/       Example notebooks copied into new workspaces\ndocumentation/  This website\ntools/          Toolchain checks, docs pack builder, Learn content checks`}
            />
          </Section>

          <Section id="dev-environment-setup" title="Development Setup">
            <CodeBlock
              language="bash"
              filename="Terminal"
              code={`git clone ${GITHUB_REPO_URL}.git\ncd CODEBOOK\nnpm install\n\npython -m venv .venv\n.venv/Scripts/python -m pip install -r backend/requirements-dev.txt   # Windows\n# source .venv/bin/activate && pip install -r backend/requirements-dev.txt\n\nnpm run docs:build   # optional: offline docs pack\nnpm run dev          # frontend on :5173, backend on :8000`}
            />
          </Section>

          <Section id="testing-suite" title="Tests">
            <CodeBlock
              language="bash"
              filename="Terminal"
              code={`npm run backend:test    # pytest suite\nnpm run frontend:test   # Vitest\nnpm run typecheck       # TypeScript\nnpm run learn:verify    # runs every lesson example, solution and starter on real kernels\nnpm test                # all of the above + production build`}
            />
          </Section>

          <Section id="electron-packaging" title="Building Installers">
            <CodeBlock
              language="bash"
              filename="Terminal"
              code={`npm run desktop:dist:win     # NSIS installer\nnpm run desktop:dist:mac     # DMG + ZIP\nnpm run desktop:dist:linux   # AppImage`}
            />
            <P>Each script builds the frontend, the docs pack (once) and the PyInstaller backend, then packages to <code>installer-release/</code>.</P>
          </Section>

          <Section id="ci-cd-workflow" title="Publishing a Release">
            <List
              ordered
              items={[
                'Bump "version" in package.json and commit.',
                <>Tag and push it: <code>git tag v2.1.0 &amp;&amp; git push origin v2.1.0</code>.</>,
                'The Windows, macOS (one job each for Apple Silicon and Intel) and Linux workflows build the installers and upload them with the update feeds (latest*.yml) to a draft release.',
                'When all have finished, publish the draft on GitHub. Installed apps only see published releases.',
              ]}
            />
          </Section>

          <Section id="contributing-guidelines" title="Contributing">
            <P>Open an issue on <a href={GITHUB_REPO_URL} target="_blank" rel="noopener noreferrer" className="underline font-semibold">GitHub</a> to discuss bugs or larger changes before a pull request, and run <code>npm test</code> before submitting.</P>
          </Section>
        </Wrap>
      );

    case 'troubleshooting':
      return (
        <div className="space-y-6 text-slate-800 dark:text-slate-200 text-base leading-relaxed">
          <Card id="compiler-not-found" title="Toolchain Not Found">
            <p><strong>Symptom:</strong> the notebook says no compiler, JDK or Python was found.</p>
            <p><strong>Fix:</strong> install it with the steps the notebook shows, then press <strong>Re-check</strong>. If it is installed somewhere unusual, point CodeBook to it with <code>CPP_COMPILER</code>, <code>C_COMPILER</code>, <code>JAVA_HOME</code> or <code>PYTHON_PATH</code> (see <button type="button" onClick={() => onNavigateRoute('/docs/installation#custom-compiler-override')} className="underline font-semibold">Choosing a Specific Toolchain</button>). Java needs a full JDK; a JRE has no JShell.</p>
          </Card>
          <Card id="python-packages" title="Python Package Missing">
            <p><strong>Symptom:</strong> <code>ModuleNotFoundError: No module named &apos;pandas&apos;</code>.</p>
            <p><strong>Fix:</strong> run <code>%pip install pandas</code> in a cell. It installs into the Python the notebook uses (shown in the toolbar). Then run the failing cell again.</p>
          </Card>
          <Card id="windows-issues" title="Windows SmartScreen">
            <p><strong>Symptom:</strong> the browser or Windows warns that the installer is not commonly downloaded.</p>
            <p><strong>Fix:</strong> the installer is not code-signed yet. Keep the download, then in SmartScreen click <strong>More info</strong> and <strong>Run anyway</strong>.</p>
          </Card>
          <Card id="macos-gatekeeper" title='macOS "App Is Damaged"'>
            <p><strong>Symptom:</strong> &ldquo;CodeBook is damaged and can&rsquo;t be opened&rdquo;.</p>
            <MacOSInstallInstructions />
          </Card>
          <Card id="linux-appimage" title="Linux AppImage">
            <p><strong>Symptom:</strong> the AppImage does not start.</p>
            <p><strong>Fix:</strong> make it executable (<code>chmod +x</code>) and install FUSE 2 (<code>sudo apt install libfuse2</code>, or <code>libfuse2t64</code> on Ubuntu 24.04).</p>
          </Card>
          <Card id="runtime-crashes" title="Timeouts, Crashes and Errors">
            <p><strong>Timeout:</strong> a C, C++ or Java cell stops after 8 s and Python after 60 s by default; use <strong>Stop</strong> for an endless loop. <strong>Segfault / stack overflow:</strong> the hint card explains the usual causes (bad index, null pointer, recursion without a base case). <strong>Compile errors:</strong> the diagnostic names the cell and line; click it to jump there.</p>
          </Card>
          <Card id="backend-logs" title="Logs">
            <p>The desktop app writes backend logs to <code>logs/backend.log</code> in its data folder: <code>%APPDATA%\CodeBook</code> on Windows, <code>~/Library/Application Support/CodeBook</code> on macOS, <code>~/.config/CodeBook</code> on Linux. Attach it when you report a problem.</p>
          </Card>
        </div>
      );

    case 'faq':
      return (
        <div className="space-y-5 text-slate-800 dark:text-slate-200 text-base leading-relaxed">
          <Card id="faq-cppbook" title="What happened to CppBook?">
            <p>CppBook is now CodeBook. With C, Java and Python added, the old name no longer fit. 2.0.0 is the first CodeBook release; your <code>.cppnb</code> notebooks open in it (see <button type="button" onClick={() => onNavigateRoute('/docs/get-started#moving-from-cppbook')} className="underline font-semibold">Moving from CppBook</button>).</p>
          </Card>
          <Card id="faq-requirements" title="What do I need installed?">
            <p>Only the toolchains for your languages: GCC or Clang for C/C++, a JDK 17+ for Java, Python 3 for Python. Node.js and the app&rsquo;s backend are bundled.</p>
          </Card>
          <Card id="faq-offline" title="Does it work offline?">
            <p>Yes. Code runs locally and the docs pack is bundled. Only update checks and AI requests (if you add a key) use the network.</p>
          </Card>
          <Card id="faq-data" title="Can I analyse CSV data?">
            <p>Yes, in Python notebooks: <code>%pip install pandas matplotlib</code>, then <code>pd.read_csv(&quot;data.csv&quot;)</code>. Tables and charts render under the cell. See <button type="button" onClick={() => onNavigateRoute('/docs/user-guide#python-data')} className="underline font-semibold">Python: CSV, pandas and Charts</button>.</p>
          </Card>
          <Card id="faq-ai-key" title="Do I need an AI key?">
            <p>No. Learn, Alpha, the docs and the error explainer work without one. A free Groq or Gemini key adds AI fixes, explanations and chat.</p>
          </Card>
          <Card id="faq-libraries" title="Can I use external libraries?">
            <p>Python: any package via <code>%pip install</code>. C/C++: headers your compiler can find; add libraries with linker flags (for example <code>-lm</code>) in build settings. Java: the JDK&rsquo;s standard library.</p>
          </Card>
        </div>
      );

    case 'security':
      return (
        <Wrap>
          <Section id="zero-telemetry" title="No Telemetry">
            <P>CodeBook has no accounts, no analytics and no tracking. Your notebooks stay in your workspace folder.</P>
          </Section>
          <Section id="network-behavior" title="Network Activity">
            <List
              items={[
                'The backend listens on 127.0.0.1 only, so nothing on your network can reach it.',
                'The update check reads GitHub Releases (can be turned off with CODEBOOK_DISABLE_UPDATES=1).',
                'AI requests go from your computer directly to Groq or Google, only when you use an AI feature with your key.',
                'Everything else, including the docs, works offline.',
              ]}
            />
          </Section>
          <Section id="auth-token" title="Protecting the Local Backend">
            <P>The desktop app creates a random token at every launch and the backend rejects any HTTP or WebSocket request without it. A website open in your browser therefore cannot run code through CodeBook. In development the backend only accepts requests from the local frontend&rsquo;s origin.</P>
          </Section>
          <Section id="subprocess-security" title="Running Your Code">
            <P>Your code runs as your user, like running it in a terminal. It is not sandboxed: only run notebooks you trust. Cells have timeouts and can be stopped; output size is capped; closing the app stops all processes it started.</P>
          </Section>
          <Section id="ai-api-keys" title="AI Keys">
            <P>The desktop app encrypts keys with the OS credential store (Windows DPAPI, macOS Keychain, Linux Secret Service) through Electron <code>safeStorage</code>. They are never written to plain settings, never shown in error messages, and sent only to the provider they belong to.</P>
          </Section>
        </Wrap>
      );

    case 'license':
      return (
        <Wrap>
          <Section id="project-license" title="CodeBook License">
            <CodeBlock
              language="text"
              filename="LICENSE"
              code={`MIT License\n\nCopyright (c) 2026 CodeBook Contributors\n\nPermission is hereby granted, free of charge, to any person obtaining a copy\nof this software and associated documentation files (the "Software"), to deal\nin the Software without restriction, including without limitation the rights\nto use, copy, modify, merge, publish, distribute, sublicense, and/or sell\ncopies of the Software, and to permit persons to whom the Software is\nfurnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all\ncopies or substantial portions of the Software.`}
            />
          </Section>
          <Section id="docs-licenses" title="Bundled Documentation">
            <Table
              head={['Content', 'Source', 'Licence']}
              rows={[
                ['C and C++ reference', <a href="https://en.cppreference.com/" target="_blank" rel="noopener noreferrer" className="underline">cppreference.com</a>, <a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noopener noreferrer" className="underline">CC BY-SA 3.0</a>],
                ['Python documentation', <a href="https://docs.python.org/3/" target="_blank" rel="noopener noreferrer" className="underline">docs.python.org</a>, <a href="https://docs.python.org/3/license.html" target="_blank" rel="noopener noreferrer" className="underline">PSF License</a>],
                ['Java', 'Read from your own JDK', 'Not redistributed'],
              ]}
            />
            <P>Only the page layout is changed; every page in the app shows its source and licence.</P>
          </Section>
          <Section id="third-party" title="Third-Party Components">
            <Table
              head={['Part', 'Components']}
              rows={[
                ['Frontend', 'React, Monaco Editor, Tailwind CSS, lucide-react, react-markdown, Vite'],
                ['Backend', 'FastAPI, Uvicorn, Pydantic, python-multipart, ReportLab'],
                ['Desktop', 'Electron, electron-builder, electron-updater, PyInstaller'],
              ]}
            />
          </Section>
        </Wrap>
      );

    default:
      return null;
  }
};
