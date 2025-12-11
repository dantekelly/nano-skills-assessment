import { useApi } from '../hooks/useApi';
import { Worker } from '../types';

/**
 * Worker API helpers.
 * Follows the same pattern as boot.ts for consistency.
 */
export async function fetchWorkers(sessionKey: string): Promise<Worker[]> {
  const { get } = useApi();
  const data = await get<{ workers: Worker[] } | { error?: string } | Worker[]>('/api/workers', {
    Authorization: `Bearer ${sessionKey}`
  });

  // Handle error responses
  if (data && typeof data === 'object' && 'error' in data) {
    throw new Error(data.error || 'Failed to load workers');
  }

  // Handle wrapped response format: { workers: [...] }
  if (data && typeof data === 'object' && 'workers' in data && Array.isArray(data.workers)) {
    return data.workers;
  }

  // Handle direct array format: [...]
  if (Array.isArray(data)) {
    return data;
  }

  throw new Error('Invalid response format: expected array of workers or { workers: [...] }');
}

export async function getWorker(sessionKey: string, workerId: string): Promise<Worker> {
  const { get } = useApi();
  return get<Worker>(`/api/workers/${workerId}`, {
    Authorization: `Bearer ${sessionKey}`
  });
}

export async function deductTokens(
  sessionKey: string,
  workerId: string,
  amount: number
): Promise<{ tokenBudget: number }> {
  const { post } = useApi();
  return post<{ tokenBudget: number }>(
    `/api/workers/${workerId}/deduct-tokens`,
    { amount },
    {
      Authorization: `Bearer ${sessionKey}`
    }
  );
}

export async function resetBudget(
  sessionKey: string,
  workerId: string,
  amount: number = 10000
): Promise<{ ok: boolean; amount: number }> {
  const { post } = useApi();
  return post<{ ok: boolean; amount: number }>(
    `/api/workers/${workerId}/reset-budget`,
    { amount },
    {
      Authorization: `Bearer ${sessionKey}`
    }
  );
}
