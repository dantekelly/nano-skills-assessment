import { useState, useEffect, useRef, useCallback } from 'react';
import { startHandshake, verifyTenant, fetchConfig, connectWebsocket } from '../lib/boot';
import { AppConfig } from '../types';

type BootStep = 'handshake' | 'verify' | 'config' | 'websocket' | 'complete';
type BootError = string | null;

interface BootState {
  step: BootStep;
  error: BootError;
}

interface BootData {
  sessionKey: string | null;
  tenantId: string | null;
  config: AppConfig | null;
  ws: WebSocket | null;
}

export function useBootSequence() {
  const [state, setState] = useState<BootState>({ step: 'handshake', error: null });
  const [sessionKey, setSessionKey] = useState<string | null>(null);
  const dataRef = useRef<BootData>({
    sessionKey: null,
    tenantId: null,
    config: null,
    ws: null
  });
  const isBootCompleteRef = useRef(false);
  const currentStepRef = useRef<BootStep>('handshake');

  const updateStep = useCallback((step: BootStep, error: BootError = null) => {
    currentStepRef.current = step;
    setState({ step, error });
  }, []);

  const setupWebSocket = useCallback(
    (ws: WebSocket) => {
      ws.onopen = () => {
        console.log('[WebSocket] Connected');
        updateStep('complete');
        isBootCompleteRef.current = true;
      };

      ws.onerror = () => {
        console.error('[WebSocket] Error');
        updateStep('websocket', 'WebSocket connection failed');
      };

      ws.onclose = (event) => {
        console.log('[WebSocket] Closed', event.code, event.reason);
        if (!isBootCompleteRef.current) {
          updateStep('websocket', 'WebSocket connection closed');
        }
      };

      ws.onmessage = (event) => {
        console.log('[WebSocket] Message:', event.data);
      };
    },
    [updateStep]
  );

  useEffect(() => {
    if (isBootCompleteRef.current) {
      return;
    }

    let isMounted = true;
    const wsRef = dataRef.current;

    async function runBootSequence() {
      try {
        // Step 1: Handshake
        updateStep('handshake');
        const handshakeResult = await startHandshake();
        if (!isMounted) return;
        dataRef.current.sessionKey = handshakeResult.sessionKey;
        setSessionKey(handshakeResult.sessionKey);

        // Step 2: Verify Tenant
        updateStep('verify');
        const verifyResult = await verifyTenant(handshakeResult.sessionKey);
        if (!isMounted) return;
        dataRef.current.tenantId = verifyResult.tenantId;

        // Step 3: Fetch Config
        updateStep('config');
        const config = await fetchConfig(handshakeResult.sessionKey);
        if (!isMounted) return;
        dataRef.current.config = config;

        // Step 4: Connect WebSocket
        updateStep('websocket');
        const ws = await connectWebsocket(config, handshakeResult.sessionKey);
        if (!isMounted) {
          ws.close();
          return;
        }
        dataRef.current.ws = ws;
        setupWebSocket(ws);
      } catch (error) {
        console.error('[Boot] Error:', error);
        if (isMounted) {
          // Use ref to get current step instead of state to avoid dependency issues
          updateStep(currentStepRef.current, error instanceof Error ? error.message : 'Boot sequence failed');
        }
      }
    }

    runBootSequence();

    return () => {
      isMounted = false;
      if (wsRef.ws) {
        wsRef.ws.close();
        wsRef.ws = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Only run once on mount

  return {
    step: state.step,
    error: state.error,
    isComplete: state.step === 'complete',
    sessionKey
  };
}
