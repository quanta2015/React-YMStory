"use strict";

require("dotenv").config();
const db = require("./config/db");
const { isScoringReady } = require("./services/scoringClient");
const { recoverStaleScoringRows, processNextPendingSubmission } = require("./services/scoringWorkerService");

const POLL_MS = Math.max(500, Number(process.env.WORKER_POLL_MS || 2000));
let stopping = false;
let timer = null;
let sleepResolve = null;

function sleep(ms) {
  return new Promise((resolve) => {
    sleepResolve = resolve;
    timer = setTimeout(() => {
      timer = null;
      sleepResolve = null;
      resolve();
    }, ms);
  });
}

async function runDaemon() {
  console.log(`[worker] Starting DB-polling scoring daemon (poll=${POLL_MS}ms, SOE=${process.env.SOE_API_URL || "http://127.0.0.1:8765"})`);
  const recovered = await recoverStaleScoringRows();
  if (recovered > 0) {
    console.log(`[worker] Recovered ${recovered} interrupted 'scoring' submission(s) back to 'pending'.`);
  }

  let waiting = false;
  const ready = process.env.NODE_ENV === "production" ? isScoringReady : undefined;
  while (!stopping) {
    try {
      const outcome = await processNextPendingSubmission(undefined, ready);
      if (outcome.waitingForModel && !waiting) {
        console.warn("[worker] Waiting for SOE readiness, submissions remain pending.");
      }
      waiting = Boolean(outcome.waitingForModel);
      if (outcome.processed) {
        console.log(`[worker] Submission #${outcome.submissionId} -> ${outcome.status}${outcome.totalScore !== undefined ? ` (score=${outcome.totalScore})` : ""}${outcome.error ? ` (${outcome.error})` : ""}`);
        continue;
      }
    } catch (err) {
      console.error("[worker] Poll loop error:", err.message || err);
    }
    if (!stopping) {
      await sleep(POLL_MS);
    }
  }

  await db.closePool();
  console.log("[worker] Daemon stopped cleanly.");
}

function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  console.log(`[worker] Received ${signal}, shutting down after current job...`);
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  if (sleepResolve) {
    const wake = sleepResolve;
    sleepResolve = null;
    wake();
  }
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

if (require.main === module) {
  runDaemon().then(() => {
    // The last job has settled and closePool() has completed. A supervisor
    // IPC handle must not keep the drained worker alive during PM2 shutdown.
    setTimeout(() => process.exit(0), 1000).unref();
    if (process.connected) process.disconnect();
  }).catch((err) => {
    console.error("[worker] Fatal error:", err);
    process.exit(1);
  });
}

module.exports = { runDaemon, shutdown };
