const fs = require('fs');
const path = require('path');
const os = require('os');

const CONFIG_BASENAME = 'config.json';
const CONFIG_DIRNAME = '.queuectl';

const DEFAULT_CONFIG = {
  dbPath: path.join(os.homedir(), CONFIG_DIRNAME, 'queuectl.sqlite'),
  retryLimit: 5,
  backoffBase: 2,
  pollIntervalMs: 1000,
  heartbeatIntervalMs: 5000,
  lockTimeoutMs: 60000,
};

let cachedConfig = null;

function getConfigDir() {
  const dir = path.join(os.homedir(), CONFIG_DIRNAME);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function getConfigPath() {
  return path.join(getConfigDir(), CONFIG_BASENAME);
}

function readConfigFile() {
  const configPath = getConfigPath();
  if (!fs.existsSync(configPath)) {
    return {};
  }

  try {
    const contents = fs.readFileSync(configPath, 'utf8');
    return JSON.parse(contents);
  } catch (error) {
    throw new Error(`Unable to parse config file at ${configPath}: ${error.message}`);
  }
}

function writeConfigFile(config) {
  const configPath = getConfigPath();
  const data = JSON.stringify(config, null, 2);
  fs.writeFileSync(configPath, data, 'utf8');
}

function loadConfig() {
  if (!cachedConfig) {
    const fileConfig = readConfigFile();
    cachedConfig = { ...DEFAULT_CONFIG, ...fileConfig };
  }
  return cachedConfig;
}

function saveConfig(config) {
  cachedConfig = { ...DEFAULT_CONFIG, ...config };
  writeConfigFile(cachedConfig);
}

function setConfigValue(key, value) {
  if (!Object.prototype.hasOwnProperty.call(DEFAULT_CONFIG, key)) {
    throw new Error(`Unknown configuration key "${key}". Valid keys: ${Object.keys(DEFAULT_CONFIG).join(', ')}`);
  }
  const config = { ...loadConfig(), [key]: value };
  saveConfig(config);
  return config;
}

function resetConfigCache() {
  cachedConfig = null;
}

module.exports = {
  CONFIG_BASENAME,
  DEFAULT_CONFIG,
  getConfigDir,
  getConfigPath,
  loadConfig,
  saveConfig,
  setConfigValue,
  resetConfigCache,
};


