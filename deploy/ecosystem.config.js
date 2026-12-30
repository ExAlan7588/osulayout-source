'use strict';

module.exports = {
  apps: [{
    name: 'osulayout',
    cwd: '/opt/osulayout',
    script: '/opt/osulayout/start',
    interpreter: 'none',
    exec_mode: 'fork',
    instances: 1,
    autorestart: true,
    restart_delay: 500,
    kill_timeout: 50000,
    watch: false,
    vizion: false,
  }],
};
