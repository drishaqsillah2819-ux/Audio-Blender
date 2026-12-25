import { AudioWaveform, Undo2 } from 'lucide-react';
import type { StepId } from '../types';

interface StepperHeaderProps {
  currentStep: StepId;
  onStepChange: (step: StepId) => void;
  hasAnyAudio: boolean;
  canUndo: boolean;
  onUndo: () => void;
}

const STEPS: { id: StepId; num: number; label: string; shortLabel: string }[] = [
  { id: 'upload', num: 1, label: 'Upload', shortLabel: 'Upload' },
  { id: 'edit', num: 2, label: 'Edit', shortLabel: 'Edit' },
  { id: 'blend', num: 3, label: 'Blend and Download', shortLabel: 'Blend' },
];

export function StepperHeader({
  currentStep,
  onStepChange,
  hasAnyAudio,
  canUndo,
  onUndo,
}: StepperHeaderProps) {
  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => onStepChange('upload')}
          className="flex items-center gap-2.5 text-slate-900 font-display font-bold text-lg tracking-tight whitespace-nowrap shrink-0 min-h-[44px]"
        >
          <AudioWaveform className="w-5 h-5 text-teal-700 shrink-0" aria-hidden="true" />
          <span>Audio Blender</span>
        </button>

        <nav aria-label="Steps" className="hidden md:flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
          {STEPS.map((step) => {
            const active = currentStep === step.id;
            const disabled = step.id !== 'upload' && !hasAnyAudio;
            return (
              <button
                key={step.id}
                type="button"
                disabled={disabled}
                aria-current={active ? 'step' : undefined}
                onClick={() => onStepChange(step.id)}
                className={`px-4 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 min-h-[40px] flex items-center gap-2 ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs'
                    : disabled
                    ? 'text-slate-400 cursor-not-allowed'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span className={`font-mono text-xs tabular-nums ${active ? 'text-teal-700 font-semibold' : ''}`}>
                  {step.num}.
                </span>
                <span>{step.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            aria-label="Undo last edit"
            className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[44px] text-sm font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
          >
            <Undo2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Undo</span>
          </button>
        </div>
      </div>

      {/* Mobile step bar */}
      <nav
        aria-label="Steps mobile"
        className="md:hidden grid grid-cols-3 border-t border-slate-200 bg-slate-50"
      >
        {STEPS.map((step) => {
          const active = currentStep === step.id;
          const disabled = step.id !== 'upload' && !hasAnyAudio;
          return (
            <button
              key={step.id}
              type="button"
              disabled={disabled}
              aria-current={active ? 'step' : undefined}
              onClick={() => onStepChange(step.id)}
              className={`min-h-[44px] px-2 py-2 text-xs font-medium flex items-center justify-center gap-1 border-b-2 transition-colors whitespace-nowrap ${
                active
                  ? 'border-teal-700 text-teal-800 bg-white'
                  : disabled
                  ? 'border-transparent text-slate-400 cursor-not-allowed'
                  : 'border-transparent text-slate-600'
              }`}
            >
              <span className="font-mono tabular-nums">{step.num}.</span>
              <span>{step.shortLabel}</span>
            </button>
          );
        })}
      </nav>
    </header>
  );
}
