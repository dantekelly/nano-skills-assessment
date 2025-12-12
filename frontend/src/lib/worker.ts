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
  // Add typing delay to simulate inference speed
  const TYPING_DELAY_MS = 10;
  let lastTokenTime = 0;
  const TIMEOUT_MS = 10000; // 10 second timeout
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const response = await fetch(`${API_URL}/api/workers/${workerId}/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sessionKey}`
      },
      body: JSON.stringify({ prompt }),
      signal: controller.signal
    });

    // Handle rate limiting (429) and other HTTP errors
    if (response.status === 429) {
      const retryAfter = response.headers.get('Retry-After');
      throw new Error(`Rate limit exceeded${retryAfter ? `. Retry after ${retryAfter} seconds` : ''}`);
    }

    if (response.status === 401 || response.status === 403) {
      throw new Error('Authentication failed. Please refresh the page.');
    }

    if (response.status >= 500) {
      throw new Error(`Server error (${response.status}). Please try again later.`);
    }

    if (!response.ok) {
      const errorText = await response.text().catch(() => 'Unknown error');
      throw new Error(`Request failed: ${response.status} ${errorText}`);
    }

    if (!response.body) {
      throw new Error('Response body is null');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let receivedDone = false;
    let lastTokenTime = Date.now();
    let accumulatedContent = '';
    const TOKEN_TIMEOUT_MS = 30000; // 30 seconds without tokens = timeout

    try {
      while (true) {
        const { done, value } = await reader.read();

        if (done) {
          // Stream ended - check if we got a completion event
          if (!receivedDone) {
            // Try to process any remaining buffer
            if (buffer.trim()) {
              const remainingEvents = buffer.split('\n\n');
              for (const event of remainingEvents) {
                if (event.trim() && !event.startsWith(':')) {
                  const lines = event.split('\n');
                  for (const line of lines) {
                    if (line.startsWith('data: ')) {
                      const jsonStr = line.slice(6);
                      try {
                        const data: StreamEvent = JSON.parse(jsonStr);
                        if ('token' in data && data.token === '[DONE]') {
                          const complete = data as StreamComplete;
                          receivedDone = true;
                          return { usage: complete.usage };
                        }
                      } catch {
                        // Ignore parse errors in final buffer
                      }
                    }
                  }
                }
              }
            }

            // If we got content but no [DONE], warn but don't fail completely
            if (accumulatedContent.length > 0) {
              console.warn('[streamWorkerChat] Stream ended without [DONE] event, but content was received');
              // Return a default usage estimate based on content length
              // This is a fallback - ideally the server should send [DONE]
              return {
                usage: {
                  promptTokens: 0,
                  completionTokens: Math.ceil(accumulatedContent.length / 4), // Rough estimate
                  totalTokens: Math.ceil(accumulatedContent.length / 4)
                }
              };
            }

            // No content received at all
            throw new Error('Stream ended unexpectedly. The response may be incomplete.');
          }
          break;
        }

        // Update last token time
        lastTokenTime = Date.now();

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

              // Skip empty data lines
              if (!jsonStr.trim()) {
                continue;
              }

              try {
                const data: StreamEvent = JSON.parse(jsonStr);

                // Handle different event types
                if ('error' in data) {
                  const error = data as StreamError;
                  // Handle specific error codes
                  if (error.code === 'RATE_LIMIT') {
                    throw new Error(`Rate limit exceeded: ${error.error}`);
                  } else if (error.code === 'TIMEOUT') {
                    throw new Error(`Request timeout: ${error.error}`);
                  } else if (error.code === 'INSUFFICIENT_TOKENS') {
                    throw new Error(`Insufficient tokens: ${error.error}`);
                  } else {
                    throw new Error(`${error.error} (${error.code})`);
                  }
                }

                if ('token' in data && data.token === '[DONE]') {
                  const complete = data as StreamComplete;
                  receivedDone = true;
                  return { usage: complete.usage };
                }

                // Token event - validate structure
                if ('token' in data && typeof data.token === 'string') {
                  const token = data as StreamToken;
                  accumulatedContent += token.token;

                  // Add typing delay to simulate human typing at double speed
                  const now = Date.now();
                  const timeSinceLastToken = now - lastTokenTime;
                  if (timeSinceLastToken < TYPING_DELAY_MS) {
                    await new Promise((resolve) => setTimeout(resolve, TYPING_DELAY_MS - timeSinceLastToken));
                  }
                  lastTokenTime = Date.now();

                  onToken(token.token);
                } else {
                  console.warn('[streamWorkerChat] Invalid token event structure:', data);
                }
              } catch (parseError) {
                // Handle malformed JSON gracefully
                if (parseError instanceof SyntaxError) {
                  // Try to extract token value even from malformed JSON
                  // This handles cases where content contains JSON-like strings
                  const tokenMatch = jsonStr.match(/"token"\s*:\s*"([^"]*(?:\\.[^"]*)*)"/);
                  if (tokenMatch && tokenMatch[1]) {
                    // Found a token value, use it directly
                    const extractedToken = tokenMatch[1].replace(/\\"/g, '"').replace(/\\n/g, '\n');
                    if (extractedToken !== '[DONE]') {
                      accumulatedContent += extractedToken;

                      // Add typing delay to simulate inference speed
                      const now = Date.now();
                      const timeSinceLastToken = now - lastTokenTime;
                      if (timeSinceLastToken < TYPING_DELAY_MS) {
                        await new Promise((resolve) => setTimeout(resolve, TYPING_DELAY_MS - timeSinceLastToken));
                      }
                      lastTokenTime = Date.now();

                      onToken(extractedToken);
                      continue;
                    }
                  }

                  // If we can't extract a token, log and skip
                  console.warn(
                    '[streamWorkerChat] Skipping malformed JSON (could not extract token):',
                    jsonStr.substring(0, 100)
                  );
                  continue;
                }
                // Re-throw other errors (like our custom error events)
                throw parseError;
              }
            }
          }
        }

        // Check for token timeout (no tokens received for a while)
        if (Date.now() - lastTokenTime > TOKEN_TIMEOUT_MS) {
          throw new Error('Stream timeout: No tokens received for 30 seconds');
        }
      }

      // Should not reach here if stream completed properly
      throw new Error('Stream ended unexpectedly');
    } finally {
      reader.releaseLock();
    }
  } catch (error) {
    // Handle AbortError (timeout)
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('Request timeout: The request took too long to complete');
    }
    // Re-throw other errors
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}
