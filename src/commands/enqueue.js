const { enqueueJob } = require('../queue');
const { loadConfig } = require('../config');

function parsePayload(payload) {
  if (!payload) {
    return null;
  }
  try {
    return JSON.parse(payload);
  } catch (error) {
    throw new Error(`Invalid payload JSON: ${error.message}`);
  }
}

function parseRunAt(value) {
  if (!value) {
    return null;
  }
  const timestamp = Number(value);
  if (!Number.isNaN(timestamp)) {
    return timestamp;
  }
  const parsedDate = Date.parse(value);
  if (Number.isNaN(parsedDate)) {
    throw new Error(`Unable to parse run time "${value}". Use ISO string or timestamp.`);
  }
  return parsedDate;
}

module.exports = function registerEnqueueCommand(program) {
  program
    .command('enqueue')
    .description('Enqueue a new job')
    .argument('<type>', 'Job type identifier')
    .option('-p, --payload <json>', 'JSON payload for the job')
    .option('--priority <value>', 'Priority (higher runs first)', parseFloat, 0)
    .option('--max-attempts <value>', 'Maximum retry attempts', parseInt)
    .option('--run-at <value>', 'Schedule time (timestamp or ISO date)')
    .action((type, options) => {
      const config = loadConfig();
      const job = enqueueJob({
        type,
        payload: parsePayload(options.payload),
        priority: options.priority,
        runAt: parseRunAt(options.runAt),
        maxAttempts: options.maxAttempts,
        defaultMaxAttempts: config.retryLimit,
      });

      console.log('Job enqueued:');
      console.log(JSON.stringify(job, null, 2));
    });
};


