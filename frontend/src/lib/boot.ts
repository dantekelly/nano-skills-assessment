import { BootState, AppConfig } from '../types';
import { useApi } from '../hooks/useApi';

/**
 * Boot helpers give candidates a starting point.
 * The implementation is intentionally incomplete.
 */
export async function startHandshake(): Promise<{
  sessionKey: string;
  challenge?: string;
  expiresAt?: string;
}> {
  const { post } = useApi();

  // Generate auth token: base64(YYYY-MM-DD + "nano-init")
  const today = new Date().toISOString().split('T')[0];
  const token = btoa(today + 'nano-init');

  // Call handshake with Authorization header
  const response = await post<{
    sessionKey: string;
    challenge?: string;
    expiresAt?: string;
  }>('/api/boot/handshake', undefined, {
    'X-Nano-Token': token
  });
  return response;
}

export async function verifyTenant(sessionKey: string): Promise<{ tenantId: string }> {
  const { get, post } = useApi();

  // Step 1: Query Postgres for the active tenant
  const { tenantId } = await get<{ tenantId: string }>('/api/boot/active-tenant');

  // Step 2: Verify with mock server
  return post<{ tenantId: string }>('/api/boot/verify-tenant', {
    sessionKey,
    tenantId
  });
}

export async function fetchConfig(sessionKey: string): Promise<AppConfig> {
  const { get } = useApi();
  return get<AppConfig>('/api/boot/config', {
    Authorization: `Bearer ${sessionKey}`
  });
}

export async function connectWebsocket(config: AppConfig, sessionKey: string): Promise<WebSocket> {
  // Generate HMAC-SHA256 signature using webhookSecret
  // Using Web Crypto API for browser environment
  const encoder = new TextEncoder();
  const keyData = encoder.encode(config.webhookSecret);
  const messageData = encoder.encode(sessionKey);

  const cryptoKey = await crypto.subtle.importKey('raw', keyData, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);

  const signature = await crypto.subtle.sign('HMAC', cryptoKey, messageData);
  const signatureArray = new Uint8Array(signature);
  const hexSignature = Array.from(signatureArray)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  // Connect to WebSocket with sessionKey and signature
  const wsUrl = new URL(config.wsEndpoint);
  wsUrl.searchParams.set('sessionKey', sessionKey);
  wsUrl.searchParams.set('token', hexSignature);

  const ws = new WebSocket(wsUrl.toString());
  return ws;
}

export function bootReducer(state: BootState, partial: Partial<BootState>): BootState {
  return { ...state, ...partial };
}
