import React, { useState } from 'react';
import {
  Download,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Monitor,
  Apple,
  Terminal,
  ArrowRight,
  Code2,
  GraduationCap,
  Library,
  BarChart3,
  LifeBuoy,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { MonacoPreviewMock } from '../components/ui/MonacoPreviewMock';
import { ExecutionFlowDiagram } from '../components/ui/Diagrams';
import { CURRENT_VERSION, DOWNLOAD_ASSETS, WINDOWS_FILE, detectUserPlatform } from '../data/downloadsData';

interface HomePageProps {
  onNavigate: (route: string) => void;
}

const LANGUAGES = [
  { name: 'C', how: 'gcc or clang' },
  { name: 'C++', how: 'g++ or clang++' },
  { name: 'Java', how: 'JShell from your JDK' },
  { name: 'Python', how: 'Your Python 3' },
];

const FEATURES = [
  {
    icon: Code2,
    title: 'Four languages, one notebook',
    text: 'C, C++, Java and Python, each on its real compiler or interpreter. Variables, functions and classes carry over from cell to cell, and export, import and hints follow the notebook language.',
    link: '/docs/features#feature-languages',
    linkText: 'How each language runs',
  },
  {
    icon: GraduationCap,
    title: 'Learn with Alpha',
    text: '22 topics in 5 modules, from printing output to inheritance, in all four languages. A practice notebook sits next to every lesson, challenges are checked on the real compiler, and Alpha answers questions offline.',
    link: '/docs/learn',
    linkText: 'Tour the Learn segment',
  },
  {
    icon: Library,
    title: 'Official docs, offline',
    text: 'cppreference for C and C++ and docs.python.org for Python ship with the app, searchable without internet. Java reads the Javadoc of the JDK on your computer. Every example has a Try it button.',
    link: '/docs/learn#official-docs',
    linkText: 'About the docs pack',
  },
  {
    icon: BarChart3,
    title: 'Python for data',
    text: 'Read a CSV with pandas, see the DataFrame as a table and the chart from matplotlib right under the cell. Install packages with %pip install, and open or save Jupyter .ipynb notebooks.',
    link: '/docs/user-guide#python-data',
    linkText: 'CSV, pandas and charts',
  },
  {
    icon: LifeBuoy,
    title: 'Help when code fails',
    text: 'A rule-based explainer turns compiler and runtime errors into plain words, often with a one-click fix, without a key or internet. Add your own free Groq or Gemini key for Fix, Explain and chat.',
    link: '/docs/features#feature-error-help',
    linkText: 'Error help and AI',
  },
  {
    icon: RefreshCw,
    title: 'Updates itself',
    text: 'Windows and Linux builds download new versions in the background and install them on restart. macOS shows when a new version is out. No account, no telemetry.',
    link: '/docs/installation#updates',
    linkText: 'How updates work',
  },
];

const SHOWCASE = [
  {
    image: './images/app-learn.png',
    title: 'A lesson on the left, your notebook on the right',
    text: 'Pick a language at the top and the same lesson is told in it. Try it puts the example in the practice notebook and runs it. Alpha walks to what it is talking about and reacts to your runs.',
  },
  {
    image: './images/app-python-data.png',
    title: 'CSV in, table and chart out',
    text: 'pd.read_csv, a groupby and a plot: the DataFrame renders as a table and the matplotlib figure shows under the cell, in every theme.',
  },
  {
    image: './images/app-error-help.png',
    title: 'Errors explained in plain words',
    text: 'The hint card says what went wrong and where. Many hints come with a fix button; Fix with AI and Explain with AI are there when you add a key.',
  },
];

export const HomePage: React.FC<HomePageProps> = ({ onNavigate }) => {
  const [activeFaq, setActiveFaq] = useState<number | null>(null);
  const userPlatform = detectUserPlatform();
  const recommended =
    DOWNLOAD_ASSETS.find((asset) => asset.platform === userPlatform) ?? DOWNLOAD_ASSETS[0];

  const toggleFaq = (index: number) => {
    setActiveFaq(activeFaq === index ? null : index);
  };

  const faqs = [
    {
      q: 'What happened to CppBook?',
      a: 'CppBook is now CodeBook. It began as a C++ notebook; with C, Java and Python added, the old name no longer fit. Version 2.0.0 is the first CodeBook release. It installs as a new app next to CppBook, and your .cppnb notebooks open in it (Open Local, or see Moving from CppBook in Getting Started).',
    },
    {
      q: 'Do I need Python, Node.js or a compiler installed?',
      a: 'Node.js and the app\'s own Python backend are bundled. To run code you need the toolchain of the language you use: GCC or Clang for C/C++, a JDK 17+ for Java, Python 3 for Python notebooks. When one is missing, CodeBook shows the install steps for your system and a Re-check button.',
    },
    {
      q: 'Can I do data analysis with CSV files in Python?',
      a: 'Yes. Run %pip install pandas matplotlib once in a Python cell, then read your file with pd.read_csv("data.csv"). DataFrames show as tables, plt.show() draws the chart under the cell, and the last expression of a cell is displayed automatically. Relative paths are read from the notebooks folder.',
    },
    {
      q: 'Do I need an AI key?',
      a: 'No. Learn, Alpha\'s answers, the offline docs and the error explainer all work without a key or internet. A free Groq or Google Gemini key adds Fix / Explain / Optimize, notebook chat and AI answers in Alpha. Keys stay on your computer, encrypted by the OS, and go only to the provider you choose.',
    },
    {
      q: 'Can I use CodeBook completely offline?',
      a: 'Yes. Code runs on your own machine through your local toolchains, and the documentation pack is bundled. The only network calls are the update check (GitHub Releases) and AI requests you turn on yourself.',
    },
    {
      q: 'Is CodeBook free?',
      a: 'Yes. CodeBook is free and its source code is on GitHub.',
    },
  ];

  return (
    <div className="min-h-screen relative">
      {/* Subtle ambient glow in dark mode */}
      <div className="hidden dark:block absolute top-8 left-1/2 -translate-x-1/2 w-[750px] h-[380px] bg-slate-200/5 rounded-full blur-[150px] pointer-events-none" />

      {/* Hero */}
      <section className="relative mx-auto max-w-[1400px] px-6 lg:px-12 pt-16 sm:pt-24 pb-24 space-y-12">
        <div className="text-center max-w-3xl mx-auto space-y-5">
          <button
            type="button"
            onClick={() => onNavigate('/releases')}
            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-slate-300 dark:border-white/15 bg-white/70 dark:bg-white/5 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:border-slate-400 dark:hover:border-white/30 transition-colors cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>CppBook is now CodeBook &middot; {CURRENT_VERSION}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>

          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-black tracking-tight text-slate-950 dark:text-white leading-[1.1]">
            Write. Run. Learn.
            <br />
            <span className="text-gradient-platinum">C, C++, Java and Python in one notebook.</span>
          </h1>

          <p className="text-base sm:text-lg text-slate-700 dark:text-slate-300 leading-relaxed max-w-2xl mx-auto font-medium">
            CodeBook is a local, Jupyter-like notebook for four languages. Run cells on your own compilers, learn each language side by side with Alpha, and read the official documentation without internet.
          </p>
        </div>

        <div className="max-w-5xl mx-auto">
          <MonacoPreviewMock />
        </div>

        <div className="text-center space-y-4 pt-2">
          <div className="flex flex-wrap items-center justify-center gap-4">
            <button
              type="button"
              onClick={() => onNavigate('/downloads')}
              className="flex items-center gap-2.5 px-8 py-3.5 rounded-xl bg-slate-950 dark:bg-white text-white dark:text-slate-950 font-bold text-base hover:bg-slate-800 dark:hover:bg-slate-100 transition-all shadow-md active:scale-95"
            >
              <Download className="w-5 h-5" />
              <span>Download CodeBook</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('/docs')}
              className="flex items-center gap-2.5 px-8 py-3.5 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#12141c] hover:border-slate-400 dark:hover:border-white/30 text-slate-900 dark:text-white font-bold text-base transition-all shadow-sm"
            >
              <BookOpen className="w-5 h-5 text-slate-600 dark:text-slate-300" />
              <span>Explore Documentation</span>
            </button>
          </div>

          <div className="text-xs text-slate-600 dark:text-slate-400 font-mono">
            Windows (64-bit) &middot; macOS (Apple Silicon / Intel) &middot; Linux AppImage
          </div>
        </div>
      </section>

      {/* Languages strip */}
      <section className="relative mx-auto max-w-[1400px] px-6 lg:px-12 pb-16">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {LANGUAGES.map((lang) => (
            <div key={lang.name} className="doc-card rounded-2xl px-6 py-5 flex items-center justify-between">
              <span className="text-2xl font-black text-slate-950 dark:text-white tracking-tight">{lang.name}</span>
              <span className="text-xs font-mono text-slate-600 dark:text-slate-400 text-right">{lang.how}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Rename notice */}
      <section className="relative mx-auto max-w-[1400px] px-6 lg:px-12 pb-20">
        <div className="rounded-3xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#10131b] p-8 sm:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-3xl">
            <div className="text-xs font-mono font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">New name</div>
            <h2 className="text-2xl sm:text-3xl font-black text-slate-950 dark:text-white tracking-tight">
              CppBook is now CodeBook
            </h2>
            <p className="text-sm sm:text-base text-slate-700 dark:text-slate-300 leading-relaxed">
              It started as a notebook for C++. Now that it runs C, Java and Python too, and teaches all four, it has a name that fits. Version 2.0.0 is the first CodeBook release; your <code>.cppnb</code> notebooks open in it.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/docs/get-started#moving-from-cppbook')}
            className="shrink-0 flex items-center gap-2 px-6 py-3 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0b0d13] hover:border-slate-400 dark:hover:border-white/30 text-slate-900 dark:text-white font-bold text-sm transition-colors"
          >
            <span>Moving from CppBook</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </section>

      {/* Feature grid */}
      <section className="relative mx-auto max-w-[1400px] px-6 lg:px-12 py-20 border-t border-slate-200 dark:border-white/10">
        <div className="text-center max-w-2xl mx-auto mb-14 space-y-3">
          <h2 className="text-3xl font-black text-slate-950 dark:text-white tracking-tight">
            What&rsquo;s inside
          </h2>
          <p className="text-slate-600 dark:text-slate-400 text-sm sm:text-base">
            For learning a first language, practising DSA, exploring data, or preparing course material.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {FEATURES.map((feature) => {
            const Icon = feature.icon;
            return (
              <div key={feature.title} className="doc-card rounded-2xl p-7 flex flex-col justify-between space-y-6">
                <div className="space-y-3">
                  <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-white/10 flex items-center justify-center text-slate-900 dark:text-white">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="text-lg font-bold text-slate-950 dark:text-white">{feature.title}</h3>
                  <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">{feature.text}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate(feature.link)}
                  className="flex items-center gap-1.5 text-xs font-bold text-slate-950 dark:text-slate-200 hover:underline pt-2"
                >
                  <span>{feature.linkText}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Real screenshots */}
      <section className="relative mx-auto max-w-[1400px] px-6 lg:px-12 py-20 border-t border-slate-200 dark:border-white/10 space-y-16">
        <div className="text-center max-w-2xl mx-auto space-y-3">
          <h2 className="text-3xl font-black text-slate-950 dark:text-white tracking-tight">See it in the app</h2>
          <p className="text-slate-600 dark:text-slate-400 text-sm sm:text-base">Screenshots of CodeBook {CURRENT_VERSION} on Windows.</p>
        </div>
        {SHOWCASE.map((item, index) => (
          <div
            key={item.title}
            className={`grid grid-cols-1 lg:grid-cols-5 gap-8 items-center ${index % 2 === 1 ? 'lg:[&>*:first-child]:order-2' : ''}`}
          >
            <div className="lg:col-span-3 rounded-2xl overflow-hidden border border-slate-200 dark:border-white/10 shadow-[0_20px_60px_rgba(0,0,0,0.15)] dark:shadow-[0_30px_80px_rgba(0,0,0,0.6)] bg-[#0b0d13]">
              <img src={item.image} alt={item.title} loading="lazy" className="w-full h-auto block" />
            </div>
            <div className="lg:col-span-2 space-y-3">
              <h3 className="text-2xl font-black text-slate-950 dark:text-white tracking-tight">{item.title}</h3>
              <p className="text-sm sm:text-base text-slate-700 dark:text-slate-300 leading-relaxed">{item.text}</p>
            </div>
          </div>
        ))}
      </section>

      {/* How code runs */}
      <section className="relative mx-auto max-w-[1400px] px-6 lg:px-12 py-20 border-t border-slate-200 dark:border-white/10">
        <div className="text-center max-w-2xl mx-auto mb-12 space-y-3">
          <h2 className="text-3xl font-black text-slate-950 dark:text-white tracking-tight">
            How code runs
          </h2>
          <p className="text-slate-600 dark:text-slate-400 text-sm sm:text-base">
            Python and Java keep a live session per notebook; C and C++ are compiled and replayed.
          </p>
        </div>

        <ExecutionFlowDiagram />
      </section>

      {/* Quick start */}
      <section className="relative mx-auto max-w-[1400px] px-6 lg:px-12 py-20 border-t border-slate-200 dark:border-white/10">
        <div className="text-center max-w-2xl mx-auto mb-12 space-y-3">
          <h2 className="text-3xl font-black text-slate-950 dark:text-white tracking-tight">
            Getting started in 4 steps
          </h2>
          <p className="text-slate-600 dark:text-slate-400 text-sm sm:text-base">
            From download to your first running cell.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {[
            ['Download', 'Get the installer for Windows, macOS or Linux.'],
            ['Install a toolchain', 'GCC or Clang for C/C++, a JDK for Java, Python 3 for Python. CodeBook tells you if one is missing.'],
            ['Create a notebook', 'Click New Notebook and pick the language, or open Learn to start with a lesson.'],
            ['Run a cell', 'Type code and press Shift+Enter to run it and move to the next cell.'],
          ].map(([title, text], index) => (
            <div key={title} className="doc-card rounded-2xl p-6 space-y-2">
              <div className="text-xs font-mono text-slate-500 dark:text-slate-400 font-bold">STEP {index + 1}</div>
              <h4 className="text-base font-bold text-slate-950 dark:text-white">{title}</h4>
              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">{text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Downloads */}
      <section className="relative mx-auto max-w-[1400px] px-6 lg:px-12 py-20 border-t border-slate-200 dark:border-white/10">
        <div className="rounded-3xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#10131b] p-8 sm:p-12 text-center space-y-8 shadow-sm">
          <div className="max-w-2xl mx-auto space-y-3">
            <h2 className="text-3xl font-black text-slate-950 dark:text-white tracking-tight">
              Download CodeBook {CURRENT_VERSION}
            </h2>
            <p className="text-slate-700 dark:text-slate-300 text-sm sm:text-base">
              Desktop installers for Windows, macOS and Linux, with the backend and the documentation pack bundled.
            </p>
          </div>

          <div className="max-w-xl mx-auto space-y-3">
            <a
              href={recommended.downloadUrl}
              className="w-full flex items-center justify-between p-4 sm:p-5 rounded-2xl bg-slate-950 dark:bg-white text-white dark:text-slate-950 font-bold text-base hover:bg-slate-800 dark:hover:bg-slate-100 transition-all group shadow-md active:scale-95"
            >
              <div className="flex items-center gap-3.5 text-left">
                <div className="p-2 rounded-xl bg-white/10 dark:bg-slate-100 text-white dark:text-slate-950">
                  {recommended.platform === 'macos' ? (
                    <Apple className="w-6 h-6" />
                  ) : recommended.platform === 'linux' ? (
                    <Terminal className="w-6 h-6" />
                  ) : (
                    <Monitor className="w-6 h-6" />
                  )}
                </div>
                <div>
                  <div className="text-base font-bold flex items-center gap-2 text-white dark:text-slate-950">
                    <span>{recommended.platformName}</span>
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/20 dark:bg-slate-200 font-mono font-normal">
                      For this computer
                    </span>
                  </div>
                  <div className="text-xs text-slate-300 dark:text-slate-600 font-normal">
                    {recommended.fileType} &middot; {recommended.filename} &middot; {recommended.size}
                  </div>
                </div>
              </div>
              <Download className="w-5 h-5 text-white dark:text-slate-950" />
            </a>

            <div className="grid grid-cols-3 gap-3">
              {[
                { label: 'Windows', icon: Monitor },
                { label: 'macOS', icon: Apple },
                { label: 'Linux', icon: Terminal },
              ].map(({ label, icon: Icon }) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => onNavigate('/downloads')}
                  className="flex items-center justify-center gap-2 p-3.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0b0d13] hover:border-slate-300 dark:hover:border-white/20 text-slate-900 dark:text-white text-sm font-semibold transition-colors shadow-sm"
                >
                  <Icon className="w-4 h-4" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
            <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              Installers are not code-signed yet: Windows may ask you to choose &ldquo;Run anyway&rdquo; for {WINDOWS_FILE}.
            </p>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="relative mx-auto max-w-4xl px-6 lg:px-8 py-20 border-t border-slate-200 dark:border-white/10">
        <div className="text-center mb-12 space-y-3">
          <h2 className="text-3xl font-black text-slate-950 dark:text-white tracking-tight">
            Frequently Asked Questions
          </h2>
          <p className="text-slate-600 dark:text-slate-400 text-sm sm:text-base">
            The questions people ask first.
          </p>
        </div>

        <div className="space-y-3">
          {faqs.map((faq, idx) => {
            const isOpen = activeFaq === idx;
            return (
              <div key={idx} className="doc-card rounded-2xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => toggleFaq(idx)}
                  className="w-full flex items-center justify-between p-5 text-left font-bold text-slate-950 dark:text-white text-base hover:bg-slate-50 dark:hover:bg-white/5 transition-colors"
                >
                  <span>{faq.q}</span>
                  {isOpen ? (
                    <ChevronUp className="w-4 h-4 text-slate-700 dark:text-slate-300 shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
                  )}
                </button>
                {isOpen && (
                  <div className="p-5 pt-0 text-sm text-slate-700 dark:text-slate-300 leading-relaxed border-t border-slate-100 dark:border-white/5">
                    {faq.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
