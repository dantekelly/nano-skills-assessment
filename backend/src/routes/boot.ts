import { Router } from 'express';
import { pool } from '../db/client';

const MOCK_SERVER_URL = process.env.MOCK_SERVER_URL || 'http://localhost:8080';
const router = Router();

router.post('/handshake', async (req, res) => {
  try {
    const response = await fetch(`${MOCK_SERVER_URL}/v1/handshake`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(req.headers['x-nano-token'] ? { 'X-Nano-Token': req.headers['x-nano-token'] as string } : {})
      },
      body: JSON.stringify(req.body || {})
    });
    const data = await response.json();
    res.status(response.status).json(data);
  } catch (error) {
    console.error('[boot] handshake error', error);
    res.status(500).json({ error: 'Handshake failed' });
  }
});

// Query active tenant from database
router.get('/active-tenant', async (_req, res) => {
  try {
    const result = await pool.query("SELECT id FROM tenants WHERE status = 'active'");
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'No active tenant found' });
    }
    res.json({ tenantId: result.rows[0].id });
  } catch (error) {
    console.error('[boot] active-tenant error', error);
    res.status(500).json({ error: 'Failed to query active tenant' });
  }
});

router.post('/verify-tenant', async (req, res) => {
  try {
    const response = await fetch(`${MOCK_SERVER_URL}/v1/verify-tenant`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req.body || {})
    });
    const data = await response.json();
    res.status(response.status).json({ ...data, tenantId: req.body.tenantId });
  } catch (error) {
    console.error('[boot] verify error', error);
    res.status(500).json({ error: 'Tenant verification failed' });
  }
});

router.get('/config', async (req, res) => {
  try {
    const response = await fetch(`${MOCK_SERVER_URL}/v1/config/nano-production.json`, {
      headers: {
        'Content-Type': 'application/json',
        ...(req.headers.authorization ? { authorization: req.headers.authorization } : {})
      }
    });
    const data = await response.json();
    res.status(response.status).json(data);
  } catch (error) {
    console.error('[boot] config error', error);
    res.status(500).json({ error: 'Config fetch failed' });
  }
});

export default router;
