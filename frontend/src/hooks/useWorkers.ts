import { useState, useEffect, useCallback, useRef } from 'react';
import { fetchWorkers as fetchWorkersApi } from '../lib/worker';
import { Worker } from '../types';

export function useWorkers(sessionKey: string | null) {
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const lastSessionKeyRef = useRef<string | null>(null);
  const isMountedRef = useRef(true);
  const sessionKeyRef = useRef(sessionKey);

  // Keep sessionKey ref up to date
  useEffect(() => {
    sessionKeyRef.current = sessionKey;
  }, [sessionKey]);

  const fetchWorkers = useCallback(async (key: string) => {
    setLoading(true);
    setError(null);

    try {
      const workersArray = await fetchWorkersApi(key);

      if (!isMountedRef.current) return;

      setWorkers(workersArray);
    } catch (err) {
      if (!isMountedRef.current) return;

      const errorMessage = err instanceof Error ? err.message : 'Failed to load workers';
      setError(errorMessage);
      setWorkers([]);
      console.error('[useWorkers] Error fetching workers:', err);
    } finally {
      if (isMountedRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;

    // Only fetch if we have a sessionKey and it's different from the last one
    if (sessionKey && sessionKey !== lastSessionKeyRef.current) {
      lastSessionKeyRef.current = sessionKey;
      fetchWorkers(sessionKey);
    } else if (!sessionKey) {
      setLoading(false);
      setError(null);
      setWorkers([]);
    }

    return () => {
      isMountedRef.current = false;
    };
  }, [sessionKey, fetchWorkers]);

  // Manual refetch function
  const refetch = useCallback(() => {
    if (sessionKeyRef.current) {
      fetchWorkers(sessionKeyRef.current);
    }
  }, [fetchWorkers]);

  return { workers, loading, error, refetch };
}
