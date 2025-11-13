const { getDeadLetterJobs, resetDeadJob } = require('../queue');

module.exports = function registerDlqCommand(program) {
  const dlq = program.command('dlq').description('Dead letter queue utilities');

  dlq
    .command('list')
    .description('List jobs in the dead letter queue')
    .option('-l, --limit <value>', 'Limit number of jobs to display', parseInt, 20)
    .action((options) => {
      const jobs = getDeadLetterJobs(options.limit);
      if (!jobs.length) {
        console.log('Dead letter queue is empty.');
        return;
      }
      jobs.forEach((job) => {
        console.log(
          [
            `#${job.id}`,
            job.type,
            `attempts=${job.attempts}`,
            `max=${job.max_attempts}`,
            `lastError=${job.last_error || 'n/a'}`,
          ].join(' | ')
        );
      });
    });

  dlq
    .command('retry')
    .description('Move a dead letter job back to the pending queue')
    .argument('<jobId>', 'Job identifier')
    .option('--max-attempts <value>', 'Override max attempts for the job', parseInt)
    .action((jobId, options) => {
      const job = resetDeadJob(Number(jobId), {
        maxAttempts: options.maxAttempts,
      });
      console.log(`Job ${jobId} moved back to pending queue.`);
      if (options.maxAttempts) {
        console.log(`Max attempts overridden to ${options.maxAttempts}.`);
      }
      if (job) {
        console.log(JSON.stringify(job, null, 2));
      }
    });
};


