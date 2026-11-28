const STORAGE_KEY = "cuedesk-queue";

const seed = [
  { id: "meet", text: "Can we meet Friday about the launch?", from: "Product" },
  { id: "status", text: "Where is the harbor site update?", from: "Operations" },
  { id: "login", text: "Please reset my studio login", from: "Design" },
  { id: "invoice", text: "Send the March invoice", from: "Finance" },
  { id: "refund", text: "I want a refund for the annual plan", from: "Support" },
  { id: "task", text: "Remind me to review the booth layout", from: "Events" }
];

const playbooks = [
  { test: /reset|password|login|sign in/, action: "Access reset", outcome: "Reset link queued. No password is stored.", owner: "assistant", minutes: 6 },
  { test: /meet|book|schedule|calendar|friday|monday|standup/, action: "Calendar hold", outcome: "Held the next open slot and drafted the invite.", owner: "assistant", minutes: 8 },
  { test: /status|update|progress|where is/, action: "Status reply", outcome: "Drafted: on track, next update Friday.", owner: "assistant", minutes: 5 },
  { test: /invoice|receipt|bill/, action: "Invoice copy", outcome: "Queued the latest invoice copy.", owner: "assistant", minutes: 4 },
  { test: /task|remind|todo|follow up|review the/, action: "Task created", outcome: "Created a task and assigned it to the desk.", owner: "assistant", minutes: 4 },
  { test: /refund|legal|complaint|angry|sue/, action: "Needs a person", outcome: "Left for a person. Refunds and complaints are not auto-sent.", owner: "person", minutes: 0 }
];

const waitingEl = document.getElementById("waiting");
const handledEl = document.getElementById("handled");
const peopleEl = document.getElementById("people");
const minutesEl = document.getElementById("minutes");
const rowsEl = document.getElementById("rows");
const toast = document.getElementById("toast");
const apiStatus = document.getElementById("api-status");
const runButton = document.getElementById("run");
const form = document.getElementById("composer");
const requestInput = document.getElementById("request");

let filter = "All";
let apiOn = false;
let busy = false;
let freshId = "";
let queue = loadQueue();

function loadQueue() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (Array.isArray(saved) && saved.length) return saved;
  } catch { /* use the seed */ }
  return seed.map((item) => ({ ...item, owner: "waiting", action: "Playbook", outcome: "Waiting for the assistant", minutes: 0, ref: "" }));
}

function save() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(queue));
}

function classify(text) {
  const match = playbooks.find((rule) => rule.test.test(String(text).toLowerCase()));
  if (!match) {
    return { action: "Needs a person", outcome: "No playbook matched. Left in the queue.", owner: "person", minutes: 0 };
  }
  return { action: match.action, outcome: match.outcome, owner: match.owner, minutes: match.minutes };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
}

function render() {
  const waiting = queue.filter((item) => item.owner === "waiting").length;
  const handled = queue.filter((item) => item.owner === "assistant").length;
  const people = queue.filter((item) => item.owner === "person").length;
  const minutes = queue.reduce((sum, item) => sum + (item.owner === "assistant" ? item.minutes : 0), 0);
  waitingEl.textContent = String(waiting);
  handledEl.textContent = String(handled);
  peopleEl.textContent = String(people);
  minutesEl.textContent = String(minutes);
  runButton.disabled = busy || waiting === 0;

  const visible = queue.filter((item) => filter === "All" || item.owner === filter);
  rowsEl.innerHTML = visible.map((item) => `
    <div class="row ${item.id === freshId ? "fresh" : ""}">
      <div>
        <strong>${item.text}</strong>
        <span class="meta">${item.from}</span>
      </div>
      <div>
        <strong>${item.action}</strong>
        <span class="meta">${item.ref || "Local playbook"}</span>
      </div>
      <div class="meta">${item.outcome}</div>
      <span class="badge ${item.owner}">${item.owner === "waiting" ? "Waiting" : item.owner === "assistant" ? "Handled" : "Person"}</span>
    </div>
  `).join("");
}

async function decide(text) {
  if (!apiOn) return { ...classify(text), ref: "" };
  const response = await fetch("/api/runs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text })
  });
  if (!response.ok) return { ...classify(text), ref: "" };
  const body = await response.json();
  return {
    action: body.run.action,
    outcome: body.run.outcome,
    owner: body.run.owner,
    minutes: body.run.minutes,
    ref: body.run.id
  };
}

async function apply(item) {
  const decision = await decide(item.text);
  item.action = decision.action;
  item.outcome = decision.outcome;
  item.owner = decision.owner;
  item.minutes = decision.minutes;
  item.ref = decision.ref;
  freshId = item.id;
  save();
  render();
  const label = decision.owner === "assistant" ? "Handled" : "Left for a person";
  showToast(`${label}: ${decision.action}${decision.ref ? " · " + decision.ref + " · Node API" : ""}`);
}

async function runAssistant() {
  if (busy) return;
  busy = true;
  render();
  const pending = queue.filter((item) => item.owner === "waiting");
  for (const item of pending) {
    await apply(item);
    await sleep(650);
  }
  busy = false;
  render();
}

document.getElementById("filters").addEventListener("click", (event) => {
  const button = event.target.closest("[data-filter]");
  if (!button) return;
  filter = button.dataset.filter;
  document.querySelectorAll(".chip").forEach((chip) => chip.classList.toggle("on", chip === button));
  render();
});

runButton.addEventListener("click", () => {
  runAssistant().catch(() => {
    busy = false;
    render();
  });
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const text = requestInput.value.trim();
  if (!text || busy) return;
  const item = {
    id: "user-" + Date.now().toString().slice(-6),
    text,
    from: "You",
    owner: "waiting",
    action: "Playbook",
    outcome: "Waiting for the assistant",
    minutes: 0,
    ref: ""
  };
  queue.unshift(item);
  requestInput.value = "";
  save();
  render();
  busy = true;
  apply(item).finally(() => {
    busy = false;
    render();
  });
});

fetch("/api/health")
  .then((response) => {
    apiOn = response.ok;
    apiStatus.textContent = apiOn ? "Node API connected" : "API offline · local playbooks";
    apiStatus.classList.toggle("on", apiOn);
  })
  .catch(() => {
    apiStatus.textContent = "API offline · local playbooks";
  });

render();
