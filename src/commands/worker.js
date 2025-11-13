const { loadConfig } = require('../config');
const { WorkerService, listWorkers, requestWorkerStop } = require('../worker');
const { loadProcessors } = require('../processors');

function formatRelativeTime(timestamp) {
  if (!timestamp) {
    return 'n/a';
  }
  const delta = Date.now() - Number(timestamp);
  const seconds = Math.round(delta / 1000);
  if (seconds < 1) return 'just now';
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return `${days}d ago`;
}

module.exports = function registerWorkerCommand(program) {
  const workerCommand = program.command('worker').description('Worker lifecycle commands');

  workerCommand
    .command('start')
    .description('Start a worker process that continuously processes jobs')
    .option('--id <value>', 'Worker identifier')
    .option('--name <value>', 'Human friendly worker name')
    .option('-c, --concurrency <value>', 'Number of concurrent processors', parseInt, 1)
    .action(async (options) => {
      const config = loadConfig();
      const processors = loadProcessors();
      const worker = new WorkerService({
        id: options.id,
        name: options.name,
        concurrency: options.concurrency,
        processors,
        config,
      });

      worker.on('start', ({ workerId, name }) => {
        console.log(`Worker ${name} (${workerId}) started. Press Ctrl+C to stop.`);
      });
      worker.on('job:success', ({ jobId, type }) => {
        console.log(`Job ${jobId} (${type}) completed.`);
      });
      worker.on('job:retry', ({ jobId, attempts, runAt }) => {
        console.log(`Job ${jobId} retry scheduled (attempt #${attempts}) at ${new Date(runAt).toISOString()}`);
      });
      worker.on('job:dead', ({ jobId, attempts, error }) => {
        console.log(`Job ${jobId} moved to dead letter queue after ${attempts} attempts. Error: ${error}`);
      });
      worker.on('error', (error) => {
        console.error('Worker error:', error);
      });
      worker.on('stopped', ({ workerId }) => {
        console.log(`Worker ${workerId} stopped.`);
      });

      const shutdown = async () => {
        console.log('Gracefully shutting down worker...');
        await worker.stop();
      };

      process.on('SIGINT', shutdown);
      process.on('SIGTERM', shutdown);

      await worker.start();
    });

  workerCommand
    .command('stop')
    .description('Request a running worker to stop gracefully')
    .argument('<workerId>', 'Worker identifier')
    .action((workerId) => {
      try {
        requestWorkerStop(workerId);
        console.log(`Stop signal recorded for worker ${workerId}.`);
      } catch (error) {
        console.error(`Failed to request stop: ${error.message}`);
        process.exitCode = 1;
      }
    });

  workerCommand
    .command('list')
    .description('List worker registrations and heartbeats')
    .action(() => {
      const workers = listWorkers();
      if (!workers.length) {
        console.log('No workers registered.');
        return;
      }
      workers.forEach((worker) => {
        console.log(
          [
            worker.id,
            worker.name || 'n/a',
            worker.status,
            `heartbeat: ${formatRelativeTime(worker.lastHeartbeat)}`,
            worker.stopRequested ? 'stop requested' : '',
          ]
            .filter(Boolean)
            .join(' | ')
        );
      });
    });
};


