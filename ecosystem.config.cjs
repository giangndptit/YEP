// pm2 config. On the server, from the repo folder:
//   npm ci && npm run build && pm2 start ecosystem.config.cjs
// PORT / PUBLIC_URL / ADMIN_SECRET / DATA_DIR come from .env (see .env.example).
// Must be .cjs because package.json declares "type": "module".
module.exports = {
  apps: [
    {
      name: 'yep',
      cwd: __dirname,
      script: 'server/src/index.js',
      // Exactly ONE process: all state lives in this process's memory.
      // Never switch to cluster mode or raise instances.
      exec_mode: 'fork',
      instances: 1,
      autorestart: true,
      max_memory_restart: '500M',
      env: { NODE_ENV: 'production' },
    },
  ],
};
