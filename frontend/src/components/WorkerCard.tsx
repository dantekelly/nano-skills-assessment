import { useRef, useEffect, useState } from 'react';
import { Worker } from '../types';

interface WorkerCardProps {
  worker: Worker;
}

const statusColor: Record<Worker['status'], string> = {
  idle: 'bg-emerald-500/70',
  busy: 'bg-amber-500/70',
  offline: 'bg-slate-500/70',
  error: 'bg-rose-500/70'
};

export function WorkerCard({ worker }: WorkerCardProps) {
  const prevStatusRef = useRef<Worker['status'] | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);

  useEffect(() => {
    // Check if status changed
    if (prevStatusRef.current !== null && prevStatusRef.current !== worker.status) {
      setIsUpdating(true);
      // Reset the update indicator after animation completes
      const timer = setTimeout(() => {
        setIsUpdating(false);
      }, 2500);
      return () => clearTimeout(timer);
    }
    prevStatusRef.current = worker.status;
  }, [worker.status]);

  return (
    <article
      className={`rounded-lg border px-4 py-3 shadow-sm transition-all duration-300 ${
        isUpdating ? 'border-amber-400/50 bg-slate-900/80 ring-2 ring-amber-400/20' : 'border-slate-800 bg-slate-900/60'
      }`}
    >
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm text-slate-400">#{worker.id.slice(9)}</p>
          <h3 className="text-lg font-semibold text-white">{worker.name}</h3>
        </div>
        <span
          className={`h-2 w-2 rounded-full transition-all duration-300 ${isUpdating ? 'animate-pulse scale-150' : ''} ${
            statusColor[worker.status]
          }`}
          aria-hidden
        />
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-2 text-xs text-slate-300">
        <div className="rounded border border-slate-800 px-3 py-2">
          <dt className="text-slate-400">Status</dt>
          <dd
            className={`font-semibold text-white capitalize transition-colors duration-300 ${
              isUpdating ? 'text-amber-400' : ''
            }`}
          >
            {worker.status}
          </dd>
        </div>
        <div className="rounded border border-slate-800 px-3 py-2">
          <dt className="text-slate-400">Token Budget</dt>
          <dd className="font-semibold text-white">{worker.tokenBudget.toLocaleString()}</dd>
        </div>
      </dl>
    </article>
  );
}
