import React from 'react';
import { Pause, Play } from 'lucide-react';

interface HeaderProps {
  isPlaying: boolean;
  canPlay: boolean;
  onTogglePlay: () => void;
  onOpenBenchmark: () => void;
  onOpenTheory: () => void;
  onExportMap: () => void;
  onResetMap: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  isPlaying,
  canPlay,
  onTogglePlay,
  onOpenBenchmark,
  onOpenTheory,
  onExportMap,
  onResetMap,
}) => {
  return (
    <header className="w-full bg-white border-b border-slate-200 px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
      {/* Zone 1: Brand wordmark (single text element) */}
      <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
        MotoPlan
      </span>

      {/* Zone 2: Clean single-line navigation links */}
      <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
        <button
          type="button"
          onClick={onOpenBenchmark}
          className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 rounded"
        >
          Confronta Algoritmi
        </button>
        <button
          type="button"
          onClick={onOpenTheory}
          className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 rounded"
        >
          Guida Teorica
        </button>
        <button
          type="button"
          onClick={onExportMap}
          className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 rounded"
        >
          Esporta Mappa
        </button>
        <button
          type="button"
          onClick={onResetMap}
          className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 rounded"
        >
          Ripristina Mappa
        </button>
      </nav>

      {/* Zone 3: Single primary action */}
      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={onTogglePlay}
          disabled={!canPlay}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 focus-visible:ring-offset-2"
        >
          {isPlaying ? (
            <>
              <Pause className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Pausa</span>
            </>
          ) : (
            <>
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Avvia Simulazione</span>
            </>
          )}
        </button>
      </div>
    </header>
  );
};
