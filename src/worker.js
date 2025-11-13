const { EventEmitter } = require('events');
const crypto = require('crypto');
const {
  claimNextJob,
  markJobAsPending,
  markJobCompleted,
  moveJobToDead,
} = require('./queue');
const { getDb } = require('./db');

function now() {
  return Date.now();
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function generateWorkerId() {
  return crypto.randomUUID();
}

function upsertWorkerRecord({ id, name, status }) {
  const db = getDb();
  const statement = db.prepare(`
    INSERT INTO workers (id, name, status, last_heartbeat, stop_requested, created_at, updated_at)
    VALUES (@id, @name, @status, @timestamp, 0, @timestamp, @timestamp)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      status = excluded.status,
      last_heartbeat = excluded.last_heartbeat,
      stop_requested = 0,
      updated_at = excluded.updated_at
  `);
  const timestamp = now();
  statement.run({ id, name, status, timestamp });
}

function updateWorkerHeartbeat(id, status) {
  const db = getDb();
  db.prepare(
    `
    UPDATE workers
    SET last_heartbeat = ?, status = ?, updated_at = ?
    WHERE id = ?
  `
  ).run(now(), status, now(), id);
}

function markWorkerStopped(id) {
  const db = getDb();
  db.prepare(
    `
    UPDATE workers
    SET status = 'stopped', stop_requested = 0, updated_at = ?, last_heartbeat = ?
    WHERE id = ?
  `
  ).run(now(), now(), id);
}

function requestWorkerStop(workerId) {
  const db = getDb();
  const result = db
    .prepare(`
      UPDATE workers
      SET stop_requested = 1, updated_at = ?
      WHERE id = ?
    `)
    .run(now(), workerId);

  if (!result.changes) {
    throw new Error(`Worker ${workerId} not found.`);
  }
}

function clearWorkerRegistration(workerId) {
  const db = getDb();
  db.prepare('DELETE FROM workers WHERE id = ?').run(workerId);
}

function listWorkers() {
  const db = getDb();
  return db
    .prepare(
      `
      SELECT
        id,
        name,
        status,
        last_heartbeat AS lastHeartbeat,
        stop_requested AS stopRequested,
        created_at AS createdAt,
        updated_at AS updatedAt
      FROM workers
      ORDER BY last_heartbeat DESC
    `
    )
    .all();
}

function releaseProcessingJobs(workerId) {
  const db = getDb();
  db.prepare(
    `
    UPDATE jobs
    SET status = 'pending',
        locked_at = NULL,
        locked_by = NULL,
        updated_at = ?
    WHERE locked_by = ?
      AND status = 'processing'
  `
  ).run(now(), workerId);
}

function isStopRequested(workerId) {
  const db = getDb();
  const row = db
    .prepare(
      `
      SELECT stop_requested AS stopRequested
      FROM workers
      WHERE id = ?
    `
    )
    .get(workerId);
  return row ? !!row.stopRequested : false;
}

class WorkerService extends EventEmitter {
  constructor(options) {
    super();
    const { id, name, concurrency = 1, processors, config } = options;
    this.workerId = id || generateWorkerId();
    this.name = name || `worker-${this.workerId.slice(0, 8)}`;
    this.concurrency = Math.max(1, Number(concurrency) || 1);
    this.processors = processors || {};
    this.config = config;
    this.running = false;
    this.loopPromises = [];
    this.heartbeatTimer = null;
    this.stopRequestedBySignal = false;
  }

  async start() {
    if (this.running) {
      return;
    }
    this.running = true;

    upsertWorkerRecord({ id: this.workerId, name: this.name, status: 'starting' });
    this.emit('start', { workerId: this.workerId, name: this.name });

    this.heartbeatTimer = setInterval(() => {
      updateWorkerHeartbeat(this.workerId, 'running');
    }, this.config.heartbeatIntervalMs);
    this.heartbeatTimer.unref?.();

    updateWorkerHeartbeat(this.workerId, 'running');

    for (let index = 0; index < this.concurrency; index += 1) {
      this.loopPromises.push(this.runLoop(index));
    }

    await Promise.all(this.loopPromises);
    this.cleanup();
  }

  async runLoop(slot) {
    const pollInterval = this.config.pollIntervalMs;
    while (this.running) {
      if (this.stopRequestedBySignal || isStopRequested(this.workerId)) {
        this.running = false;
        break;
      }

      let job = null;
      try {
        job = claimNextJob(this.workerId);
      } catch (error) {
        this.emit('error', error);
        await sleep(pollInterval);
        continue;
      }

      if (!job) {
        await sleep(pollInterval);
        continue;
      }

      updateWorkerHeartbeat(this.workerId, `processing:${job.id}`);

      try {
        await this.handleJob(job, slot);
      } catch (error) {
        this.emit('error', error);
      }

      updateWorkerHeartbeat(this.workerId, 'running');
    }
  }

  async handleJob(job, slot) {
    const processor = this.processors[job.type] || this.processors['*'];
    try {
      if (!processor) {
        throw new Error(`No processor registered for job type "${job.type}".`);
      }
      const context = {
        job,
        workerId: this.workerId,
        slot,
        config: this.config,
        logger: this.emit.bind(this, 'log'),
      };
      await Promise.resolve(processor(job.payload, context));
      markJobCompleted(job.id);
      this.emit('job:success', { jobId: job.id, type: job.type });
    } catch (error) {
      await this.handleJobFailure(job, error);
    }
  }

  async handleJobFailure(job, error) {
    const attempts = job.attempts + 1;
    const maxAttempts = job.max_attempts;
    const backoffBase = Number(this.config.backoffBase) || 2;
    const delaySeconds = Math.pow(backoffBase, attempts);
    const delayMs = delaySeconds * 1000;
    const nextRunAt = now() + delayMs;
    const message = error instanceof Error ? error.message : String(error);

    if (attempts >= maxAttempts || attempts >= this.config.retryLimit) {
      moveJobToDead(job.id, message);
      this.emit('job:dead', { jobId: job.id, attempts, type: job.type, error: message });
    } else {
      markJobAsPending(job.id, nextRunAt, attempts, message);
      this.emit('job:retry', {
        jobId: job.id,
        attempts,
        type: job.type,
        runAt: nextRunAt,
        error: message,
      });
    }
  }

  async stop({ immediate = false } = {}) {
    if (!this.running) {
      return;
    }

    this.stopRequestedBySignal = true;
    this.running = false;

    if (immediate) {
      releaseProcessingJobs(this.workerId);
    }
  }

  cleanup() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    releaseProcessingJobs(this.workerId);
    markWorkerStopped(this.workerId);
    this.emit('stopped', { workerId: this.workerId });
  }
}

module.exports = {
  WorkerService,
  generateWorkerId,
  listWorkers,
  requestWorkerStop,
  clearWorkerRegistration,
};


