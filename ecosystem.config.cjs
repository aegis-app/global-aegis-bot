// pm2 process definition for the production server.
module.exports = {
  apps: [
    {
      name: "global-aegis-bot",
      script: "dist/src/index.js",
      cwd: __dirname,
      node_args: "--env-file=.env",
      autorestart: true,
      max_memory_restart: "300M",
    },
  ],
};
