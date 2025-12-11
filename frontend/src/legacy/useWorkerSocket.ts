import { useState, useEffect } from 'react';
import { Worker } from '../types';

export function useWorkerSocket(ws: WebSocket | null) {
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [connected, setConnected] = useState(false);

  // Mental Note: The old code never closed WS connections/listeners and would add new WS on updates.
  useEffect(() => {
    if (!ws) {
      setConnected(false);
      setWorkers([]);
      return;
    }

    // Only set up if WebSocket is ready and we haven't already set it up
    if (ws.readyState === WebSocket.OPEN) {
      setConnected(true);
    }

    const handleOpen = () => {
      console.log('[useWorkerSocket] Connected');
      setConnected(true);
    };

    const handleMessage = (event: MessageEvent) => {
      try {
        const data = JSON.parse(event.data);
        if (data.type === 'worker:status') {
          console.log('[useWorkerSocket] Received update:', data.payload.id);
          const updatePayload = data.payload;

          setWorkers((prev) => {
            const existing = prev.findIndex((w) => w.id === updatePayload.id);
            if (existing >= 0) {
              const previousWorker = prev[existing];
              const updated = [...prev];
              updated[existing] = { ...previousWorker, ...updatePayload };

              return updated;
            }

            return [...prev, updatePayload];
          });
        }
      } catch (error) {
        console.error('[useWorkerSocket] Error parsing message:', error);
      }
    };

    const handleError = (error: Event) => {
      console.error('[useWorkerSocket] Error:', error);
    };

    const handleClose = () => {
      console.log('[useWorkerSocket] Disconnected');
      setConnected(false);
    };

    // Set up event listeners
    ws.addEventListener('open', handleOpen);
    ws.addEventListener('message', handleMessage);
    ws.addEventListener('error', handleError);
    ws.addEventListener('close', handleClose);

    // Cleanup function - remove event listeners
    // Note: We don't close the WebSocket here because we don't own it
    return () => {
      ws.removeEventListener('open', handleOpen);
      ws.removeEventListener('message', handleMessage);
      ws.removeEventListener('error', handleError);
      ws.removeEventListener('close', handleClose);
    };
  }, [ws]);

  return { workers, connected };
}
