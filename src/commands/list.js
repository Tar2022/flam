const { listJobs } = require('../queue');

module.exports = function registerListCommand(program) {
  program
    .command('list')
    .description('List jobs in the queue')
    .option('-s, --status <value>', 'Filter by status (pending, processing, completed, dead)', 'pending')
    .option('-l, --limit <value>', 'Limit number of jobs to display', parseInt, 20)
    .option('--with-payload', 'Include payload column', false)
    .action((options) => {
      const jobs = listJobs({
        status: options.status === 'all' ? undefined : options.status,
        limit: options.limit,
        includePayload: options.withPayload,
      });

      if (!jobs.length) {
        console.log('No jobs found for the given filters.');
        return;
      }

      jobs.forEach((job) => {
        const parts = [
          `#${job.id}`,
          job.type,
          `status=${job.status}`,
          `attempts=${job.attempts}`,
          `max=${job.max_attempts}`,
          `runAt=${new Date(job.run_at).toISOString()}`,
          `priority=${job.priority}`,
        ];
        if (options.withPayload && job.payload) {
          parts.push(`payload=${JSON.stringify(job.payload)}`);
        }
        if (job.last_error) {
          parts.push(`lastError=${job.last_error}`);
        }
        console.log(parts.join(' | '));
      });
    });
};


