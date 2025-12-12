import { Router } from 'express';
import { workerService } from '../legacy/WorkerService';

const MOCK_SERVER_URL = process.env.MOCK_SERVER_URL || 'http://localhost:8080';

const router = Router();

router.get('/', async (req, res) => {
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json'
    };
    
    // Forward Authorization header if present
    if (req.headers.authorization) {
      headers['Authorization'] = req.headers.authorization;
    }
    
    const response = await fetch(`${MOCK_SERVER_URL}/v1/workers`, {
      headers
    });
    const data = await response.json();
    res.status(response.status).json(data);
  } catch (error) {
    console.error('[workers] list error', error);
    res.status(500).json({ error: 'Failed to load workers' });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const worker = await workerService.getWorker(req.params.id);
    if (!worker) {
      return res.status(404).json({ error: 'Worker not found' });
    }
    res.json(worker);
  } catch (error) {
    console.error('[workers] get error', error);
    res.status(500).json({ error: 'Failed to load worker' });
  }
});

router.post('/:id/deduct-tokens', async (req, res) => {
  const { amount } = req.body;
  if (typeof amount !== 'number') {
    return res.status(400).json({ error: 'amount is required' });
  }

  try {
    const result = await workerService.deductTokens(req.params.id, amount);
    // Return format expected by frontend: { tokenBudget: number }
    res.json({ tokenBudget: result.newBudget });
  } catch (error) {
    console.error('[workers] deduct error', error);
    console.error('[workers] deduct error details:', {
      workerId: req.params.id,
      amount,
      errorMessage: error instanceof Error ? error.message : String(error),
      errorStack: error instanceof Error ? error.stack : undefined
    });
    if (error instanceof Error && error.message.includes('not found')) {
      res.status(404).json({ error: error.message });
    } else {
      // Return more detailed error in development
      const errorMessage = error instanceof Error ? error.message : 'Failed to deduct tokens';
      res.status(500).json({ 
        error: 'Failed to deduct tokens',
        details: process.env.NODE_ENV !== 'production' ? errorMessage : undefined
      });
    }
  }
});

router.post('/:id/reset-budget', async (req, res) => {
  const amount = typeof req.body?.amount === 'number' ? req.body.amount : 10000;
  try {
    await workerService.resetBudget(req.params.id, amount);
    res.json({ ok: true, amount });
  } catch (error) {
    console.error('[workers] reset error', error);
    res.status(500).json({ error: 'Failed to reset budget' });
  }
});

router.post('/:id/chat', async (req, res) => {
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json'
    };

    // Forward Authorization header if present
    if (req.headers.authorization) {
      headers['Authorization'] = req.headers.authorization;
    }

    const response = await fetch(`${MOCK_SERVER_URL}/v1/worker/${req.params.id}/chat`, {
      method: 'POST',
      headers,
      body: JSON.stringify(req.body || {})
    });

    if (!response.ok) {
      const errorText = await response.text();
      return res.status(response.status).send(errorText);
    }

    // Forward SSE headers from mock server
    if (response.headers.get('content-type')) {
      res.setHeader('Content-Type', response.headers.get('content-type') || 'text/event-stream');
    }
    if (response.headers.get('cache-control')) {
      res.setHeader('Cache-Control', response.headers.get('cache-control') || 'no-cache');
    }
    if (response.headers.get('connection')) {
      res.setHeader('Connection', response.headers.get('connection') || 'keep-alive');
    }

    // Stream the response body instead of buffering
    if (response.body) {
      // @ts-ignore - Node.js ReadableStream compatibility
      const reader = response.body.getReader();
      const decoder = new TextDecoder();

      // Handle client disconnect
      req.on('close', () => {
        reader.cancel().catch(() => {
          // Ignore cancel errors
        });
      });

      const pump = async () => {
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) {
              res.end();
              break;
            }
            // Write chunk to Express response
            if (!res.closed) {
              res.write(decoder.decode(value, { stream: true }));
            } else {
              // Client disconnected
              reader.cancel();
              break;
            }
          }
        } catch (error) {
          console.error('[workers] chat stream error', error);
          if (!res.headersSent) {
            res.status(500).json({ error: 'Stream error' });
          } else if (!res.closed) {
            res.end();
          }
        }
      };

      // Don't await - let it stream in the background
      pump().catch((error) => {
        console.error('[workers] chat pump error', error);
        if (!res.closed && !res.headersSent) {
          res.status(500).json({ error: 'Stream error' });
        }
      });
    } else {
      // Fallback if body is not available
      const text = await response.text();
      res.status(response.status).send(text);
    }
  } catch (error) {
    console.error('[workers] chat proxy error', error);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Failed to proxy chat request' });
    } else {
      res.end();
    }
  }
});

export default router;

