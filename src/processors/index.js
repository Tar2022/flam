const fs = require('fs');
const path = require('path');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const defaultProcessors = {
  log: async (payload) => {
    if (payload && payload.message) {
      console.log(`[log] ${payload.message}`);
    } else {
      console.log('[log] job payload:', payload);
    }
  },
  sleep: async (payload = {}) => {
    const duration = Number(payload.ms || payload.duration || 1000);
    await sleep(duration);
  },
  '*': async () => {
    // No-op fallback when no specific processor is found.
  },
};

function resolveUserProcessorPath(cwd) {
  const candidate = path.resolve(cwd, 'queuectl.processors.js');
  return fs.existsSync(candidate) ? candidate : null;
}

function loadUserProcessors(cwd) {
  const processorPath = resolveUserProcessorPath(cwd || process.cwd());
  if (!processorPath) {
    return {};
  }

  // eslint-disable-next-line import/no-dynamic-require, global-require
  const userModule = require(processorPath);
  if (typeof userModule !== 'object' || userModule === null) {
    throw new Error(`Custom processors at ${processorPath} must export an object.`);
  }
  return userModule;
}

function loadProcessors(options = {}) {
  const cwd = options.cwd || process.cwd();
  const userProcessors = loadUserProcessors(cwd);
  return {
    ...defaultProcessors,
    ...userProcessors,
  };
}

module.exports = {
  defaultProcessors,
  loadProcessors,
};


