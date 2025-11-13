const { Command } = require('commander');
const packageJson = require('../package.json');
const { ensureDatabase } = require('./db');
const { loadConfig } = require('./config');

const registerEnqueueCommand = require('./commands/enqueue');
const registerWorkerCommand = require('./commands/worker');
const registerStatusCommand = require('./commands/status');
const registerListCommand = require('./commands/list');
const registerDlqCommand = require('./commands/dlq');
const registerConfigCommand = require('./commands/config');

function buildProgram() {
  const program = new Command();

  program
    .name('queuectl')
    .description('CLI to manage a lightweight SQLite-backed job queue.')
    .version(packageJson.version);

  // Ensure database schema exists before any command executes.
  program.hook('preAction', () => {
    const config = loadConfig();
    ensureDatabase(config);
  });

  registerEnqueueCommand(program);
  registerWorkerCommand(program);
  registerStatusCommand(program);
  registerListCommand(program);
  registerDlqCommand(program);
  registerConfigCommand(program);

  return program;
}

function run(argv) {
  const program = buildProgram();
  program.parseAsync(argv).catch((error) => {
    if (error && error.message) {
      console.error(`Error: ${error.message}`);
    } else {
      console.error('An unexpected error occurred.');
    }
    process.exitCode = 1;
  });
}

module.exports = {
  buildProgram,
  run,
};


