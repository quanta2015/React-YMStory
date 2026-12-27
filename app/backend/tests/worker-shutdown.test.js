"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawnSync } = require("node:child_process");

test("shutdown drains the job and closes MySQL even with a referenced supervisor handle", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ymstory-stop-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.copyFileSync(path.join(__dirname, "../worker.js"), path.join(root, "worker.js"));
  for (const [file, code] of Object.entries({
    "node_modules/dotenv/index.js": "exports.config=()=>{};",
    "config/db.js": 'exports.closePool=async()=>{console.log("pool closed")};',
    "services/scoringClient.js": "exports.isScoringReady=async()=>true;",
    "services/scoringWorkerService.js": `
      exports.recoverStaleScoringRows=async()=>0;
      exports.processNextPendingSubmission=async()=>{
        setInterval(()=>{},10000);
        process.kill(process.pid,"SIGINT");
        await new Promise(resolve=>setTimeout(resolve,100));
        console.log("job finished");
        return {processed:false};
      };
    `
  })) {
    fs.mkdirSync(path.dirname(path.join(root,file)), {recursive:true});
    fs.writeFileSync(path.join(root,file),code);
  }
  const child = spawnSync(process.execPath, ["worker.js"], {
    cwd: root, encoding: "utf8", timeout: 3500, killSignal: "SIGKILL"
  });
  assert.match(child.stdout, /Received SIGINT[\s\S]*job finished[\s\S]*pool closed[\s\S]*Daemon stopped cleanly/);
  assert.ifError(child.error);
  assert.equal(child.status, 0);
});
