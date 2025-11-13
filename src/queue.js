const { getDb, withTransaction } = require('./db');

function now() {
  return Date.now();
}

function serializePayload(payload) {
  if (payload === null || payload === undefined) {
    return null;
  }
  return JSON.stringify(payload);
}

function deserializePayload(payloadText) {
  if (!payloadText) {
    return null;
  }
  try {
    return JSON.parse(payloadText);
  } catch (error) {
    return { _raw: payloadText, parseError: error.message };
  }
}

function inflateJob(row) {
  if (!row) {
    return null;
  }
  return {
    ...row,
    payload: deserializePayload(row.payload),
  };
}

function enqueueJob(input) {
  const db = getDb();
  const createdAt = now();
  const runAt = input.runAt ? Number(input.runAt) : createdAt;
  const statement = db.prepare(`
    INSERT INTO jobs (type, payload, status, priority, run_at, attempts, max_attempts, created_at, updated_at)
    VALUES (@type, @payload, 'pending', @priority, @runAt, 0, @maxAttempts, @createdAt, @createdAt)
  `);

  const maxAttempts = Number.isFinite(input.maxAttempts)
    ? Math.max(1, Number(input.maxAttempts))
    : undefined;

  const result = statement.run({
    type: input.type,
    payload: serializePayload(input.payload),
    priority: Number.isFinite(input.priority) ? Number(input.priority) : 0,
    runAt,
    maxAttempts: maxAttempts || Number(input.defaultMaxAttempts || 5),
    createdAt,
  });

  return getJobById(result.lastInsertRowid);
}

function getJobById(id) {
  const db = getDb();
  const row = db.prepare('SELECT * FROM jobs WHERE id = ?').get(id);
  return inflateJob(row);
}

function listJobs({ status, limit = 20, includePayload = false } = {}) {
  const db = getDb();
  const params = [];
  let query = `
    SELECT *
    FROM jobs
  `;

  if (status) {
    query += ' WHERE status = ?';
    params.push(status);
  }

  query += `
    ORDER BY priority DESC, run_at ASC, id ASC
    LIMIT ?
  `;
  params.push(limit);

  const rows = db.prepare(query).all(...params);
  return rows.map((row) => {
    const job = inflateJob(row);
    if (!includePayload) {
      delete job.payload;
    }
    return job;
  });
}

function getDeadLetterJobs(limit = 20) {
  return listJobs({ status: 'dead', limit, includePayload: true });
}

function getQueueStats() {
  const db = getDb();
  const counts = db
    .prepare(
      `
      SELECT status, COUNT(1) AS count
      FROM jobs
      GROUP BY status
    `
    )
    .all();
  return counts.reduce(
    (acc, row) => ({
      ...acc,
      [row.status]: row.count,
      total: (acc.total || 0) + row.count,
    }),
    { total: 0 }
  );
}

function claimNextJob(workerId) {
  const db = getDb();
  const selectNext = db.prepare(`
    SELECT *
    FROM jobs
    WHERE status = 'pending'
      AND run_at <= ?
    ORDER BY priority DESC, run_at ASC, id ASC
    LIMIT 1
  `);

  const markProcessing = db.prepare(`
    UPDATE jobs
    SET status = 'processing',
        locked_at = ?,
        locked_by = ?,
        updated_at = ?
    WHERE id = ?
      AND status = 'pending'
  `);

  return withTransaction(() => {
    const candidate = selectNext.get(now());
    if (!candidate) {
      return null;
    }
    const timestamp = now();
    const result = markProcessing.run(timestamp, workerId, timestamp, candidate.id);
    if (!result.changes) {
      return null;
    }
    candidate.status = 'processing';
    candidate.locked_at = timestamp;
    candidate.locked_by = workerId;
    return inflateJob(candidate);
  });
}

function markJobCompleted(jobId) {
  const db = getDb();
  const statement = db.prepare(`
    UPDATE jobs
    SET status = 'completed',
        locked_at = NULL,
        locked_by = NULL,
        updated_at = ?
    WHERE id = ?
  `);
  statement.run(now(), jobId);
}

function markJobAsPending(jobId, nextRunAt, attempts, errorMessage) {
  const db = getDb();
  const statement = db.prepare(`
    UPDATE jobs
    SET status = 'pending',
        run_at = ?,
        attempts = ?,
        last_error = ?,
        locked_at = NULL,
        locked_by = NULL,
        updated_at = ?
    WHERE id = ?
  `);
  statement.run(nextRunAt, attempts, errorMessage || null, now(), jobId);
}

function moveJobToDead(jobId, errorMessage) {
  const db = getDb();
  const statement = db.prepare(`
    UPDATE jobs
    SET status = 'dead',
        last_error = ?,
        locked_at = NULL,
        locked_by = NULL,
        updated_at = ?
    WHERE id = ?
  `);
  statement.run(errorMessage || null, now(), jobId);
}

function resetDeadJob(jobId, overrides = {}) {
  const db = getDb();
  const statement = db.prepare(`
    UPDATE jobs
    SET status = 'pending',
        run_at = ?,
        attempts = 0,
        last_error = NULL,
        updated_at = ?
    WHERE id = ?
      AND status = 'dead'
  `);
  const runAt = overrides.runAt || now();
  const result = statement.run(runAt, now(), jobId);
  if (!result.changes) {
    throw new Error(`Job ${jobId} is not in the dead letter queue.`);
  }
  if (Number.isFinite(overrides.maxAttempts)) {
    db.prepare('UPDATE jobs SET max_attempts = ?, updated_at = ? WHERE id = ?').run(
      overrides.maxAttempts,
      now(),
      jobId
    );
  }
  return getJobById(jobId);
}

module.exports = {
  enqueueJob,
  getJobById,
  listJobs,
  getDeadLetterJobs,
  getQueueStats,
  claimNextJob,
  markJobCompleted,
  markJobAsPending,
  moveJobToDead,
  resetDeadJob,
};


