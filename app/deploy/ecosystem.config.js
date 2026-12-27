// PM2 runs the web API and queue worker. Inference has its own systemd cgroup.
const fs = require("fs");
const path = require("path");

const parseEnv = () => {
  const env = {};
  const envPaths = [
    path.resolve(__dirname, "backend/.env"),
    path.resolve(__dirname, ".env")
  ];

  for (const envPath of envPaths) {
    if (fs.existsSync(envPath)) {
      try {
        const content = fs.readFileSync(envPath, "utf8");
        content.split(/\r?\n/).forEach((line) => {
          const trimmed = line.trim();
          if (trimmed && !trimmed.startsWith("#")) {
            const idx = trimmed.indexOf("=");
            if (idx !== -1) {
              const key = trimmed.substring(0, idx).trim();
              let val = trimmed.substring(idx + 1).trim();
              if (
                (val.startsWith('"') && val.endsWith('"')) ||
                (val.startsWith("'") && val.endsWith("'"))
              ) {
                val = val.substring(1, val.length - 1);
              }
              env[key] = val;
            }
          }
        });
        break;
      } catch (err) {
        console.error(`解析环境配置文件 ${envPath} 失败:`, err.message);
      }
    }
  }
  return env;
};

const loadedEnv = parseEnv();
const baseDir = __dirname;

module.exports = {
  apps: [
    {
      name: "ymstory-backend",
      script: "server.js",
      cwd: path.join(baseDir, "backend"),
      instances: 1,
      exec_mode: "fork",
      watch: false,
      max_memory_restart: "512M",
      env: {
        NODE_ENV: "production",
        PORT: "8088",
        ...loadedEnv
      },
      error_file: path.join(baseDir, "logs/backend-err.log"),
      out_file: path.join(baseDir, "logs/backend-out.log"),
      log_date_format: "YYYY-MM-DD HH:mm:ss",
      merge_logs: true
    },
    {
      name: "ymstory-worker",
      script: "worker.js",
      cwd: path.join(baseDir, "backend"),
      instances: 1,
      exec_mode: "fork",
      watch: false,
      max_memory_restart: "512M",
      kill_timeout: 190000,
      env: {
        NODE_ENV: "production",
        ...loadedEnv
      },
      error_file: path.join(baseDir, "logs/worker-err.log"),
      out_file: path.join(baseDir, "logs/worker-out.log"),
      log_date_format: "YYYY-MM-DD HH:mm:ss",
      merge_logs: true
    }
  ]
};
