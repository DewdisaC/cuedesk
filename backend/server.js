const http = require("http");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const port = process.env.PORT || 4176;
const runs = [];

const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml"
};

const playbooks = [
  { test: /reset|password|login|sign in/, action: "Access reset", outcome: "Reset link queued. No password is stored.", owner: "assistant", minutes: 6 },
  { test: /meet|book|schedule|calendar|friday|monday|standup/, action: "Calendar hold", outcome: "Held the next open slot and drafted the invite.", owner: "assistant", minutes: 8 },
  { test: /status|update|progress|where is/, action: "Status reply", outcome: "Drafted: on track, next update Friday.", owner: "assistant", minutes: 5 },
  { test: /invoice|receipt|bill/, action: "Invoice copy", outcome: "Queued the latest invoice copy.", owner: "assistant", minutes: 4 },
  { test: /task|remind|todo|follow up|review the/, action: "Task created", outcome: "Created a task and assigned it to the desk.", owner: "assistant", minutes: 4 },
  { test: /refund|legal|complaint|angry|sue/, action: "Needs a person", outcome: "Left for a person. Refunds and complaints are not auto-sent.", owner: "person", minutes: 0 }
];

function classify(text) {
  const source = String(text || "");
  const match = playbooks.find((rule) => rule.test.test(source.toLowerCase()));
  if (!match) {
    return {
      action: "Needs a person",
      outcome: "No playbook matched. Left in the queue.",
      owner: "person",
      minutes: 0
    };
  }
  return { action: match.action, outcome: match.outcome, owner: match.owner, minutes: match.minutes };
}

function send(res, status, body, type) {
  res.writeHead(status, {
    "Content-Type": type,
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type"
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? JSON.parse(raw) : {});
      } catch (error) {
        reject(error);
      }
    });
  });
}

const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") return send(res, 204, "", "text/plain");

  const url = new URL(req.url, `http://localhost:${port}`);

  if (req.method === "GET" && url.pathname === "/api/health") {
    return send(res, 200, JSON.stringify({ ok: true, runs: runs.length }), "application/json");
  }

  if (req.method === "GET" && url.pathname === "/api/runs") {
    return send(res, 200, JSON.stringify(runs), "application/json");
  }

  if (req.method === "POST" && url.pathname === "/api/runs") {
    try {
      const body = await readBody(req);
      const text = String(body.text || "").trim().slice(0, 180);
      if (!text) return send(res, 400, JSON.stringify({ error: "A request is required." }), "application/json");
      const decision = classify(text);
      const saved = {
        id: `CD-${Date.now().toString().slice(-6)}`,
        text,
        ...decision,
        storedAt: new Date().toISOString()
      };
      runs.unshift(saved);
      return send(res, 201, JSON.stringify({ ok: true, run: saved }), "application/json");
    } catch {
      return send(res, 400, JSON.stringify({ error: "Invalid JSON." }), "application/json");
    }
  }

  if (req.method !== "GET" && req.method !== "HEAD") {
    return send(res, 405, "Method not allowed", "text/plain");
  }

  let filePath = url.pathname === "/" ? "/index.html" : url.pathname;
  if (filePath.startsWith("/backend") || filePath.startsWith("/node_modules")) {
    return send(res, 404, "Not found", "text/plain");
  }
  const safe = path.normalize(filePath).replace(/^(\.\.[/\\])+/, "");
  const full = path.join(root, safe);
  if (!full.startsWith(root)) return send(res, 403, "Forbidden", "text/plain");

  fs.readFile(full, (error, data) => {
    if (error) return send(res, 404, "Not found", "text/plain");
    send(res, 200, data, types[path.extname(full)] || "application/octet-stream");
  });
});

server.listen(port, () => {
  console.log(`CueDesk listening on http://localhost:${port}`);
});
