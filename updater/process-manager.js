'use strict';

const { join, resolve } = require('node:path');
const { OWNER_ONLY_FILE } = require('./config');

function createProcessManager({ config, run, fs, environment }) {
  const commandEnvironment = Object.fromEntries(Object.entries(environment).filter(([name]) => name !== 'UPDATER_GITHUB_TOKEN'));
  const inventory = async directory => {
    const { stdout } = await run(config.pm2, ['jlist'], { env: commandEnvironment });
    const workers = JSON.parse(stdout).filter(worker => worker.name === config.appName);
    if (workers.length !== config.workers || workers.some(worker =>
      worker.pm2_env.exec_mode !== 'cluster_mode' || worker.pm2_env.status !== 'online' ||
      !Number.isSafeInteger(worker.pid) || worker.pid <= 0 ||
      directory && resolve(worker.pm2_env.pm_cwd) !== resolve(directory))) {
      throw new Error('PM2 application must have the configured online cluster workers at the expected release directory.');
    }
    return workers;
  };
  const reload = async target => {
    const ecosystem = join(config.stateDirectory, 'deployment.config.cjs');
    const definition = { apps: [{
      name: config.appName, cwd: target.directory, script: join(target.directory, 'public-server.js'),
      interpreter: config.node, node_args: ['--env-file=' + config.appEnvFile],
      exec_mode: 'cluster', instances: config.workers, wait_ready: true,
      listen_timeout: config.readyTimeoutMs, kill_timeout: config.shutdownTimeoutMs, watch: false,
      env: { NODE_ENV: 'production', SOURCE_URL: target.sourceUrl, OSULAYOUT_REVISION: target.revision },
    }] };
    await fs.writeFile(ecosystem, 'module.exports = ' + JSON.stringify(definition, null, 2) + ';' + String.fromCharCode(10), { mode: OWNER_ONLY_FILE });
    const result = await run(config.pm2, ['reload', ecosystem, '--only', config.appName, '--update-env'], { env: commandEnvironment });
    const output = result.stdout + String.fromCharCode(10) + result.stderr;
    if (/fallback|falling back|timed?[ ]*out|timeout|restartProcessId/i.test(output)) {
      throw new Error('PM2 reported a timeout or restart during reload: ' + output);
    }
    return output;
  };
  const install = directory => run(config.npm, ['ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund'], {
    cwd: directory, env: commandEnvironment,
  });
  const save = () => run(config.pm2, ['save'], { env: commandEnvironment });
  return Object.freeze({ inventory, reload, install, save });
}

module.exports = { createProcessManager };
