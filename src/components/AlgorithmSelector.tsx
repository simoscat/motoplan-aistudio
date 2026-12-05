import React from 'react';
import { ALGORITHMS_META } from '../engine/algorithms';
import { AlgorithmId } from '../types/planning';

interface AlgorithmSelectorProps {
  activeAlgorithm: AlgorithmId;
  onSelect: (id: AlgorithmId) => void;
}

export const AlgorithmSelector: React.FC<AlgorithmSelectorProps> = ({
  activeAlgorithm,
  onSelect,
}) => {
  return (
    <div
      role="tablist"
      aria-label="Selezione algoritmo di motion planning"
      className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg overflow-x-auto"
    >
      {ALGORITHMS_META.map((alg) => {
        const isActive = alg.id === activeAlgorithm;
        return (
          <button
            key={alg.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onSelect(alg.id)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 ${
              isActive
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50/60'
            }`}
          >
            {alg.name}
          </button>
        );
      })}
    </div>
  );
};
