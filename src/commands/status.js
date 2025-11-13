const { getQueueStats } = require('../queue');

module.exports = function registerStatusCommand(program) {
  program
    .command('status')
    .description('Show queue statistics and job counts')
    .action(() => {
      const stats = getQueueStats();
      if (!stats.total) {
        console.log('Queue is currently empty.');
        return;
      }
      Object.keys(stats).forEach((key) => {
        console.log(`${key}: ${stats[key]}`);
      });
    });
};


