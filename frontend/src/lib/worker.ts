import { useApi } from '../hooks/useApi';
import { Worker, StreamEvent, StreamToken, StreamComplete, StreamError } from '../types';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001';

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

/**
 * Stream chat response from a worker using Server-Sent Events (SSE).
 * 
 * @param sessionKey - Authentication session key
 * @param workerId - ID of the worker to chat with
 * @param prompt - User's prompt/message
 * @param onToken - Callback called for each token received
 * @returns Promise that resolves with usage stats on completion, or rejects on error
 */
export async function streamWorkerChat(
  sessionKey: string,
  workerId: string,
  prompt: string,
  onToken: (token: string) => void
): Promise<{ usage: StreamComplete['usage'] }> {
  const response = await fetch(`${API_URL}/api/workers/${workerId}/chat`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${sessionKey}`
    },
    body: JSON.stringify({ prompt })
  });

  if (!response.ok) {
    throw new Error(`Request failed: ${response.status}`);
  }

  if (!response.body) {
    throw new Error('Response body is null');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let receivedDone = false;

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) {
        // Stream ended - check if we got a completion event
        if (!receivedDone) {
          // Stream ended without [DONE] - likely a timeout
          throw new Error('Stream ended without completion (timeout)');
        }
        break;
      }

      // Decode chunk and add to buffer
      buffer += decoder.decode(value, { stream: true });

      // Process complete SSE events (separated by \n\n)
      const events = buffer.split('\n\n');
      // Keep the last incomplete event in buffer
      buffer = events.pop() || '';

      for (const event of events) {
        // Skip empty events and connection messages
        if (!event.trim() || event.startsWith(':')) {
          continue;
        }

        // Extract data line (format: "data: {...}")
        const lines = event.split('\n');
        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const jsonStr = line.slice(6); // Remove "data: " prefix

            try {
              const data: StreamEvent = JSON.parse(jsonStr);

              // Handle different event types
              if ('error' in data) {
                const error = data as StreamError;
                throw new Error(`${error.error} (${error.code})`);
              }

              if (data.token === '[DONE]') {
                const complete = data as StreamComplete;
                receivedDone = true;
                return { usage: complete.usage };
              }

              // Token event
              const token = data as StreamToken;
              onToken(token.token);
            } catch (parseError) {
              // Handle malformed JSON gracefully - skip this event
              if (parseError instanceof SyntaxError) {
                console.warn('[streamWorkerChat] Skipping malformed JSON:', jsonStr);
                continue;
              }
              // Re-throw other errors (like our custom error events)
              throw parseError;
            }
          }
        }
      }
    }

    // Should not reach here if stream completed properly
    throw new Error('Stream ended unexpectedly');
  } finally {
    reader.releaseLock();
  }
}
