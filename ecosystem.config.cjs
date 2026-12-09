module.exports = {
  apps: [
    {
      name: 'neyhra-api',
      script: 'server.js',
      cwd: '/root/neyhra-api',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      max_memory_restart: '1G',
      env: {
        NODE_ENV: 'production',
        PORT: 4167,
      },
    },
  ],
};
