import React, { useState } from 'react';
import { Layers, Terminal, FileCode } from 'lucide-react';

export const ArchitectureDiagram: React.FC = () => {
  const [selectedLayer, setSelectedLayer] = useState<number | null>(null);

  const layers = [
    {
      step: 'Layer 1',
      title: 'Electron Desktop Layer',
      tech: 'Electron main process + sandboxed preload',
      desc: 'Opens the window, starts the bundled backend on a free port with a per-launch token, restarts it if it crashes, stores AI keys with the OS keychain and installs updates.',
    },
    {
      step: 'Layer 2',
      title: 'React Frontend UI',
      tech: 'React 19, TypeScript, Monaco Editor, Tailwind CSS',
      desc: 'The notebook editor, the Learn segment with Alpha, rich output (tables, charts), error hint cards, AI suggestions with diff, settings and autosave.',
    },
    {
      step: 'Layer 3',
      title: 'FastAPI Backend Server',
      tech: 'FastAPI, Pydantic v2, Uvicorn (bundled with PyInstaller)',
      desc: 'REST and WebSocket routes on 127.0.0.1, .cbnb notebooks, a kernel per language, the offline docs pack, the error explainer and AI requests.',
    },
    {
      step: 'Layer 4',
      title: 'Your Toolchains',
      tech: 'GCC / Clang, JDK (JShell), Python 3',
      desc: 'Python and Java run in persistent sessions per notebook; C and C++ programs are compiled and replayed. Timeouts, interrupt and output limits apply to all.',
    },
  ];

  return (
    <div className="doc-card rounded-2xl overflow-hidden">
      {/* Window Titlebar */}
      <div className="flex items-center justify-between px-4 py-2.5 bg-slate-100 dark:bg-[#090d18] border-b border-slate-200 dark:border-white/10">
        <div className="flex items-center gap-2">
          <div className="w-2.5 h-2.5 rounded-full bg-rose-500/80" />
          <div className="w-2.5 h-2.5 rounded-full bg-amber-500/80" />
          <div className="w-2.5 h-2.5 rounded-full bg-emerald-500/80" />
          <span className="ml-2 text-xs font-mono text-slate-700 dark:text-slate-300 font-semibold flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400" />
            Four-Layer Subsystem Architecture
          </span>
        </div>
        <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20 font-semibold">
          100% Localhost
        </span>
      </div>

      <div className="p-6 sm:p-8 space-y-3">
        {layers.map((layer, idx) => (
          <div
            key={idx}
            onClick={() => setSelectedLayer(selectedLayer === idx ? null : idx)}
            className={`p-4 sm:p-5 rounded-xl border transition-colors cursor-pointer ${
              selectedLayer === idx
                ? 'border-slate-900 dark:border-white/30 bg-slate-100 dark:bg-white/10'
                : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#05080f] hover:border-slate-400 dark:hover:border-slate-600'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-1.5">
              <div className="flex items-center gap-3">
                <span className="text-xs font-mono font-bold text-slate-950 dark:text-white px-2 py-0.5 rounded bg-slate-200 dark:bg-white/10 border border-slate-300 dark:border-white/20">
                  {layer.step}
                </span>
                <span className="font-bold text-slate-950 dark:text-white text-sm sm:text-base">
                  {layer.title}
                </span>
              </div>
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400">{layer.tech}</span>
            </div>
            <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed pl-0 sm:pl-10">
              {layer.desc}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
};

export const ExecutionFlowDiagram: React.FC = () => {
  const steps = [
    {
      num: '01',
      title: 'Send the cell',
      sub: 'Frontend',
      desc: 'The cell, its language and (for C/C++) the earlier successful cells go to /api/execute.',
      code: 'POST /api/execute { language, cells }',
    },
    {
      num: '02',
      title: 'Python & Java',
      sub: 'Live session',
      desc: 'The notebook\'s Python worker or JShell session runs only this cell; state stays in memory.',
      code: 'worker.run(cell) -> stdout, display',
    },
    {
      num: '03',
      title: 'C & C++',
      sub: 'Compile-and-replay',
      desc: 'Cells are split into includes, types, functions and statements, joined into one program and compiled (cached).',
      code: 'g++ -std=c++17 -O0 notebook.cpp',
    },
    {
      num: '04',
      title: 'Show the result',
      sub: 'Output',
      desc: 'Output of the target cell only, rich displays, diagnostics mapped to cell and line, and a hint card on errors.',
      code: 'stdout | table | chart | hint',
    },
  ];

  return (
    <div className="doc-card rounded-2xl overflow-hidden">
      {/* Titlebar */}
      <div className="flex items-center justify-between px-4 py-2.5 bg-slate-100 dark:bg-[#090d18] border-b border-slate-200 dark:border-white/10">
        <div className="flex items-center gap-2">
          <div className="w-2.5 h-2.5 rounded-full bg-rose-500/80" />
          <div className="w-2.5 h-2.5 rounded-full bg-amber-500/80" />
          <div className="w-2.5 h-2.5 rounded-full bg-emerald-500/80" />
          <span className="ml-2 text-xs font-mono text-slate-700 dark:text-slate-300 font-semibold flex items-center gap-1.5">
            <Terminal className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400" />
            Execution Pipeline
          </span>
        </div>
        <span className="text-[11px] font-mono text-slate-700 dark:text-slate-300 bg-slate-200 dark:bg-white/10 px-2 py-0.5 rounded border border-slate-300 dark:border-white/20 font-semibold">
          4 languages
        </span>
      </div>

      <div className="p-6 sm:p-8">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {steps.map((step, idx) => (
            <div
              key={idx}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#05080f] p-5 flex flex-col justify-between space-y-3"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-slate-950 dark:text-white font-bold bg-slate-200 dark:bg-white/10 px-2 py-0.5 rounded border border-slate-300 dark:border-white/20">
                    {step.num}
                  </span>
                  <span className="text-slate-500">{step.sub}</span>
                </div>
                <h4 className="font-bold text-slate-950 dark:text-white text-sm">{step.title}</h4>
                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">{step.desc}</p>
              </div>

              <div className="p-2 rounded-lg bg-slate-900 text-[10px] font-mono text-slate-100 border border-slate-800 truncate">
                <code>{step.code}</code>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export const PersistentStateDiagram: React.FC = () => {
  return (
    <div className="doc-card rounded-2xl overflow-hidden">
      {/* Titlebar */}
      <div className="flex items-center justify-between px-4 py-2.5 bg-slate-100 dark:bg-[#090d18] border-b border-slate-200 dark:border-white/10">
        <div className="flex items-center gap-2">
          <div className="w-2.5 h-2.5 rounded-full bg-rose-500/80" />
          <div className="w-2.5 h-2.5 rounded-full bg-amber-500/80" />
          <div className="w-2.5 h-2.5 rounded-full bg-emerald-500/80" />
          <span className="ml-2 text-xs font-mono text-slate-700 dark:text-slate-300 font-semibold flex items-center gap-1.5">
            <FileCode className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400" />
            Code Synthesis &amp; Symbol Isolation
          </span>
        </div>
        <span className="text-[11px] font-mono text-slate-700 dark:text-slate-300 bg-slate-200 dark:bg-white/10 px-2 py-0.5 rounded border border-slate-300 dark:border-white/20 font-semibold">
          Translation Unit Synthesis
        </span>
      </div>

      <div className="p-6 sm:p-8 grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Notebook Cells */}
        <div className="space-y-3">
          <div className="text-xs font-mono uppercase tracking-wider text-slate-900 dark:text-white font-bold">
            Notebook Cells (Editor Window)
          </div>
          
          <div className="space-y-3 text-xs font-mono">
            <div className="p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#05080f] space-y-1">
              <div className="text-slate-900 dark:text-slate-200 font-bold">// Cell [1] Executed</div>
              <div className="text-slate-700 dark:text-slate-300">#include &lt;iostream&gt;</div>
              <div className="text-slate-700 dark:text-slate-300">int total = 100;</div>
            </div>

            <div className="p-4 rounded-xl border border-slate-400 dark:border-white/30 bg-slate-100 dark:bg-[#080d18] space-y-1">
              <div className="text-slate-950 dark:text-white font-bold">// Cell [2] Active Target Cell</div>
              <div className="text-slate-800 dark:text-slate-200 font-semibold">total += 50;</div>
              <div className="text-slate-800 dark:text-slate-200 font-semibold">std::cout &lt;&lt; "Total: " &lt;&lt; total;</div>
            </div>
          </div>
        </div>

        {/* Synthesized main.cpp */}
        <div className="space-y-3">
          <div className="text-xs font-mono uppercase tracking-wider text-slate-900 dark:text-white font-bold">
            Synthesized Translation Unit (main.cpp)
          </div>
          
          <div className="p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#05080f] text-xs font-mono text-slate-700 dark:text-slate-300 space-y-1">
            <div className="text-slate-500">// 1. Deduplicated Header Includes</div>
            <div className="text-slate-800 dark:text-slate-200 font-semibold">#include &lt;iostream&gt;</div>
            <div className="text-slate-500 mt-2">// 2. Global State Declarations</div>
            <div className="text-slate-800 dark:text-slate-200 font-semibold">int total = 100;</div>
            <div className="text-slate-500 mt-2">// 3. Runner Wrapper</div>
            <div className="text-slate-800 dark:text-slate-200 font-semibold">int main() &#123;</div>
            <div className="pl-4 text-slate-800 dark:text-slate-200 font-semibold">total += 50;</div>
            <div className="pl-4 text-slate-800 dark:text-slate-200 font-semibold">std::cout &lt;&lt; "Total: " &lt;&lt; total;</div>
            <div className="pl-4 text-slate-800 dark:text-slate-200 font-semibold">return 0;</div>
            <div className="text-slate-800 dark:text-slate-200 font-semibold">&#125;</div>
          </div>
        </div>
      </div>
    </div>
  );
};
