import { useState } from 'react';
import { Layout } from './components/Layout';
import { WorkerList } from './components/WorkerList';
import { WorkerChat } from './components/WorkerChat';
import { useBootSequence } from './hooks/useBootSequence';
import { Worker } from './types';

function LockedState({ step, error }: { step: string; error: string | null }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-6 shadow-xl">
      <h2 className="text-xl font-semibold text-white">System Locked</h2>
      <p className="mt-2 text-sm text-slate-300">
        {error ? (
          <span className="text-rose-400">Error: {error}</span>
        ) : (
          <>
            Completing boot sequence... Current step: <span className="font-semibold text-amber-300">{step}</span>
          </>
        )}
      </p>
    </div>
  );
}

function UnlockedState() {
  const [selectedWorker, setSelectedWorker] = useState<Worker | null>(null);

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <section className="lg:col-span-1">
        <WorkerList selectedWorker={selectedWorker} onSelectWorker={setSelectedWorker} />
      </section>
      <section className="lg:col-span-2">
        <WorkerChat selectedWorker={selectedWorker} />
      </section>
    </div>
  );
}

function App() {
  const { step, error, isComplete } = useBootSequence();

  return (
    <Layout>
      <header className="mb-6 flex items-center justify-between">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-emerald-400">Nano Systems</p>
          <h1 className="text-3xl font-bold text-white">Worker Control Panel</h1>
          <p className="text-sm text-slate-400">Build the dashboard, complete the boot, fix the bugs.</p>
        </div>
        <div className="rounded-full border border-slate-800 bg-slate-900 px-4 py-2 text-sm text-slate-200">
          Boot status: <span className="font-semibold text-amber-300">{step}</span>
          {error && <span className="ml-2 text-rose-400">⚠️</span>}
        </div>
      </header>

      {isComplete ? <UnlockedState /> : <LockedState step={step} error={error} />}
    </Layout>
  );
}

export default App;
