const { loadConfig, setConfigValue, getConfigPath, DEFAULT_CONFIG, saveConfig } = require('../config');

module.exports = function registerConfigCommand(program) {
  const configCmd = program.command('config').description('View and update queue configuration');

  configCmd
    .command('show')
    .description('Display the merged configuration')
    .action(() => {
      const config = loadConfig();
      console.log(JSON.stringify(config, null, 2));
    });

  configCmd
    .command('path')
    .description('Display the path to the configuration file')
    .action(() => {
      console.log(getConfigPath());
    });

  configCmd
    .command('reset')
    .description('Reset configuration back to defaults')
    .action(() => {
      saveConfig(DEFAULT_CONFIG);
      console.log('Configuration reset to defaults.');
    });

  configCmd
    .command('set')
    .description('Set a configuration key to a new value')
    .argument('<key>', 'Configuration key')
    .argument('<value>', 'Configuration value')
    .action((key, value) => {
      let parsedValue = value;
      if (value === 'true' || value === 'false') {
        parsedValue = value === 'true';
      } else if (!Number.isNaN(Number(value))) {
        parsedValue = Number(value);
      }
      const config = setConfigValue(key, parsedValue);
      console.log(`Updated ${key}.`);
      console.log(JSON.stringify(config, null, 2));
    });
};


