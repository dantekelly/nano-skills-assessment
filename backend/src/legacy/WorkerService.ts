import { pool } from '../db/client';

/**
 * Normalizes worker ID from shortened format (a1b2c3d4-0001) to full UUID format.
 * Mock server uses shortened IDs, but database requires full UUIDs.
 */
function normalizeWorkerId(workerId: string): string {
  // If already a full UUID (36 chars with dashes), return as-is
  if (workerId.length === 36 && workerId.match(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)) {
    return workerId;
  }

  // Handle shortened format: a1b2c3d4-0001 -> a1b2c3d4-0000-0000-0000-000000000001
  const match = workerId.match(/^([0-9a-f]{8})-([0-9a-f]{4})$/i);
  if (match) {
    const [, prefix, suffix] = match;
    // Extract the last 4 digits and pad to 12 digits
    const paddedSuffix = suffix.padStart(12, '0');
    return `${prefix}-0000-0000-0000-${paddedSuffix}`;
  }

  // If it doesn't match expected format, return as-is (will fail with proper error)
  return workerId;
}

export class WorkerService {
  /**
   * Deduct tokens from a worker's budget.
   * Uses atomic UPDATE to prevent race conditions with concurrent requests.
   * Workers must already exist in the database.
   */
  async deductTokens(
    workerId: string,
    amount: number
  ): Promise<{
    previousBudget: number;
    newBudget: number;
  }> {
    // Normalize worker ID from shortened format to full UUID
    const normalizedId = normalizeWorkerId(workerId);

    // Update existing worker - workers must already exist
    const result = await pool.query(
      `UPDATE workers 
       SET token_budget = token_budget - $1 
       WHERE id = $2 
       RETURNING token_budget`,
      [amount, normalizedId]
    );

    if (result.rows.length === 0) {
      throw new Error(`Worker not found: ${workerId}`);
    }

    const newBudget = result.rows[0].token_budget;
    const previousBudget = newBudget + amount; // Calculate previous from new value

    return { previousBudget, newBudget };
  }

  async getWorker(workerId: string) {
    const normalizedId = normalizeWorkerId(workerId);
    const result = await pool.query('SELECT * FROM workers WHERE id = $1', [normalizedId]);
    return result.rows[0] || null;
  }

  async resetBudget(workerId: string, amount: number = 10000) {
    const normalizedId = normalizeWorkerId(workerId);
    await pool.query('UPDATE workers SET token_budget = $1 WHERE id = $2', [amount, normalizedId]);
  }
}

export const workerService = new WorkerService();
