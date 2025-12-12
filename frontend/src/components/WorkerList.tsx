import { useMemo } from 'react';
import { WorkerCard } from './WorkerCard';
import { useWorkers } from '../hooks/useWorkers';
import { useBootSequence } from '../hooks/useBootSequence';
import { useWorkerSocket } from '../legacy/useWorkerSocket';
import { Worker } from '../types';

function LoadingSkeleton() {
  return (
    <div className="space-y-2">
      {[1, 2].map((i) => (
        <div key={i} className="rounded-lg border border-slate-800 bg-slate-900/60 px-4 py-3 shadow-sm animate-pulse">
          <div className="flex items-center justify-between">
            <div className="flex-1">
              <div className="h-3 w-16 bg-slate-700 rounded mb-2" />
              <div className="h-5 w-32 bg-slate-700 rounded" />
            </div>
            <div className="h-2 w-2 rounded-full bg-slate-700" />
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <div className="rounded border border-slate-800 px-3 py-2">
              <div className="h-3 w-12 bg-slate-700 rounded mb-1" />
              <div className="h-4 w-16 bg-slate-700 rounded" />
            </div>
            <div className="rounded border border-slate-800 px-3 py-2">
              <div className="h-3 w-20 bg-slate-700 rounded mb-1" />
              <div className="h-4 w-20 bg-slate-700 rounded" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

interface WorkerListProps {
  selectedWorker: Worker | null;
  onSelectWorker: (worker: Worker) => void;
}

export function WorkerList({ selectedWorker, onSelectWorker }: WorkerListProps) {
  const { sessionKey, isComplete, ws } = useBootSequence();
  // Only fetch workers when boot is complete and we have a sessionKey
  const { workers: httpWorkers, loading, error } = useWorkers(isComplete && sessionKey ? sessionKey : null);
  // Get real-time updates from WebSocket
  const { workers: wsWorkers } = useWorkerSocket(ws);

  // Merge HTTP workers (initial load) with WebSocket updates
  const workers = useMemo(() => {
    if (!httpWorkers || httpWorkers.length === 0) {
      return wsWorkers;
    }

    // Start with HTTP workers as base
    const merged = [...httpWorkers];

    // Apply WebSocket updates
    wsWorkers.forEach((wsWorker) => {
      const existingIndex = merged.findIndex((w) => w.id === wsWorker.id);
      if (existingIndex >= 0) {
        // Update existing worker
        merged[existingIndex] = { ...merged[existingIndex], ...wsWorker };
      } else {
        // Add new worker from WebSocket
        merged.push(wsWorker);
      }
    });

    return merged;
  }, [httpWorkers, wsWorkers]);
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-white">Workers</h2>
      </div>
      {loading && <LoadingSkeleton />}
      {error && (
        <div className="rounded-lg border border-slate-800 bg-slate-900/60 px-4 py-3">
          <p className="text-sm text-rose-400">Error: {error}</p>
        </div>
      )}
      {!loading && !error && (
        <div className="space-y-2">
          {!Array.isArray(workers) || workers.length === 0 ? (
            <div className="rounded-lg border border-slate-800 bg-slate-900/60 px-4 py-3">
              <p className="text-sm text-slate-400">No workers available</p>
            </div>
          ) : (
            workers.map((worker) => (
              <WorkerCard
                key={worker.id}
                worker={worker}
                isSelected={selectedWorker?.id === worker.id}
                onClick={(w) => {
                  if (w.status !== 'offline') {
                    onSelectWorker(w);
                  }
                }}
              />
            ))
          )}
        </div>
      )}
    </div>
  );
}
