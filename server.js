const path = require("path");
const fs = require("fs");
const express = require("express");

const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, "data");
const STATE_FILE = path.join(DATA_DIR, "state.json");

const JOB = {
  name: "Flange Bracket – OP20 Finish Machining",
  part: "Flange Bracket FB-1142",
  quantity: 50,
  material: "Aluminium 6061-T6",
  drawingRevision: "Rev C",
  program: {
    number: "O2041",
    revision: "Rev 4",
  },
  fixture: "Modular vise kit 125 mm + X– stop pin",
  workOffset: "G54",
};

const STAGES = [
  {
    id: "machine",
    title: "Machine Checks",
    instruction: "Start-up checklist – confirm each item before loading tools.",
    items: [
      { id: "power", label: "Power / control available", detail: "Machine control on, coolant pump ready" },
      { id: "estop", label: "E-stop released", detail: "Emergency stop button pulled out / reset" },
      { id: "door", label: "Guard / door closed", detail: "Front guard closed and interlock engaged" },
      { id: "alarm", label: "No active alarm", detail: "Alarm panel clear, no latched faults" },
      { id: "lube", label: "Lubrication / coolant ready", detail: "Lube level OK, coolant level OK" },
      { id: "reference", label: "Reference return complete", detail: "X / Y / Z homed, G54 zero verified" },
    ],
  },
  {
    id: "tools",
    title: "Required Tools",
    instruction: "Insert each tool into the spindle / magazine and confirm. Program " + JOB.program.number + " " + JOB.program.revision + ".",
    items: [
      { id: "t1", label: "T01 – φ20 4-flute end mill", detail: "Face milling – magazine pocket 01, length verified" },
      { id: "t2", label: "T02 – φ10 carbide end mill", detail: "Pocket finishing – magazine pocket 02" },
      { id: "t3", label: "T03 – φ6.8 HSS drill", detail: "Drill 2× holes – magazine pocket 03" },
      { id: "t4", label: "T04 – M8×1.25 tap", detail: "Tap 2× holes – magazine pocket 04" },
    ],
  },
  {
    id: "work",
    title: "Workpiece Setup",
    instruction: "Arrange and clamp the workpiece as shown. Material " + JOB.material + ", drawing " + JOB.drawingRevision + ".",
    items: [
      { id: "fixture", label: "Mount fixture", detail: "Modular vise kit on table, T-bolts tightened to 60 N·m" },
      { id: "orientation", label: "Workpiece orientation", detail: "Blank 100×60×40 mm – datum edge to fixed jaw, X– stop pin" },
      { id: "clamp", label: "Clamping instruction", detail: "Clamp part, torque to 40 N·m, run-out < 0.02 mm" },
      { id: "offset", label: "Work offset G54", detail: "Set G54 from datum edges, verify against drawing FB-1142 Rev C" },
    ],
  },
  {
    id: "ready",
    title: "Ready Review",
    instruction: "All machine, tooling and workpiece checks are complete. The machine is READY.",
    items: [],
  },
  {
    id: "operation",
    title: "Operation",
    instruction: "Run program " + JOB.program.number + " " + JOB.program.revision + " – part " + JOB.part + ", qty " + JOB.quantity + ".",
    items: [],
  },
];

function defaultState() {
  return {
    poweredOn: false,
    stageIndex: 0,
    status: "READY",
    confirmed: {},
    log: [],
  };
}

function ensureStorage() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(STATE_FILE)) persist(defaultState());
}

function load() {
  ensureStorage();
  try {
    const raw = fs.readFileSync(STATE_FILE, "utf8");
    const parsed = JSON.parse(raw);
    const base = defaultState();
    return { ...base, ...parsed };
  } catch (e) {
    return defaultState();
  }
}

function persist(state) {
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
}

function stageItems(stage) {
  return (STAGES[stage] && STAGES[stage].items) || [];
}

function fullyConfirmed(state, stageIndex) {
  const items = stageItems(stageIndex);
  if (items.length === 0) return true;
  const conf = state.confirmed[STAGES[stageIndex].id] || {};
  return items.every((it) => conf[it.id] === true);
}

function buildView(state) {
  const stageDef = STAGES[state.stageIndex];
  const conf = state.confirmed[stageDef.id] || {};
  return {
    job: JOB,
    stages: STAGES.map((s) => ({ id: s.id, title: s.title })),
    allStages: STAGES.map((s) => ({
      id: s.id,
      title: s.title,
      items: s.items,
    })),
    stage: {
      index: state.stageIndex,
      id: stageDef.id,
      title: stageDef.title,
      instruction: stageDef.instruction,
      items: stageItems(state.stageIndex).map((it) => ({
        id: it.id,
        label: it.label,
        detail: it.detail,
        confirmed: conf[it.id] === true,
      })),
    },
    totalStages: STAGES.length,
    confirmedCount: stageItems(state.stageIndex).filter((it) => conf[it.id] === true).length,
    allConfirmed: fullyConfirmed(state, state.stageIndex),
    poweredOn: state.poweredOn,
    status: state.status,
    log: state.log.slice(-40),
  };
}

function validateStage(stageOrIndex) {
  if (typeof stageOrIndex === "number") return stageOrIndex;
  const i = STAGES.findIndex((s) => s.id === stageOrIndex);
  return i;
}

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

function handleMutation(req, res, fn) {
  const state = load();
  const result = fn(state);
  persist(state);
  res.json({ ok: true, ...result, state: buildView(state) });
}

app.get("/api/state", (req, res) => {
  res.json(buildView(load()));
});

app.post("/api/poweron", (req, res) => {
  handleMutation(req, res, (state) => {
    state.poweredOn = true;
    state.stageIndex = 0;
    state.status = "READY";
    state.confirmed = {};
    state.log = [{ t: new Date().toISOString(), event: "POWER ON" }];
    return { message: "Machine powered on" };
  });
});

app.post("/api/confirm", (req, res) => {
  const { stage, itemId } = req.body || {};
  const idx = validateStage(stage);
  if (idx < 0 || !STAGES[idx]) return res.status(400).json({ error: "Unknown stage" });
  const items = stageItems(idx);
  const item = items.find((it) => it.id === itemId);
  if (!item) return res.status(400).json({ error: "Unknown item" });
  handleMutation(req, res, (state) => {
    if (!state.poweredOn) return { message: "Machine is off" };
    const key = STAGES[idx].id;
    state.confirmed[key] = state.confirmed[key] || {};
    state.confirmed[key][itemId] = true;
    state.log.push({
      t: new Date().toISOString(),
      event: "CONFIRM " + STAGES[idx].title + " – " + item.label,
    });
    return { message: "Confirmed " + item.label };
  });
});

app.post("/api/next", (req, res) => {
  handleMutation(req, res, (state) => {
    if (!state.poweredOn) return { message: "Machine is off" };
    if (!fullyConfirmed(state, state.stageIndex)) {
      return { message: "Confirm all items first", blocked: true };
    }
    if (state.stageIndex < STAGES.length - 1) {
      state.stageIndex += 1;
      state.log.push({
        t: new Date().toISOString(),
        event: "NEXT → " + STAGES[state.stageIndex].title,
      });
    }
    return { message: "Opened " + STAGES[state.stageIndex].title };
  });
});

app.post("/api/start", (req, res) => {
  handleMutation(req, res, (state) => {
    if (!state.poweredOn) return { message: "Machine is off" };
    if (state.stageIndex !== STAGES.length - 1) {
      return { message: "Complete all stages first", blocked: true };
    }
    if (state.status === "RUNNING") return { message: "Already running" };
    state.status = "RUNNING";
    state.log.push({ t: new Date().toISOString(), event: "START — " + JOB.program.number });
    return { message: "Operation started" };
  });
});

app.post("/api/stop", (req, res) => {
  handleMutation(req, res, (state) => {
    if (!state.poweredOn) return { message: "Machine is off" };
    state.status = "STOPPED";
    state.log.push({ t: new Date().toISOString(), event: "STOP — " + JOB.program.number });
    return { message: "Operation stopped" };
  });
});

app.post("/api/reset", (req, res) => {
  handleMutation(req, res, (state) => {
    const fresh = defaultState();
    Object.assign(state, fresh, { log: [{ t: new Date().toISOString(), event: "RESET" }] });
    return { message: "Reset to power-off" };
  });
});

app.listen(PORT, () => {
  console.log("VMC Operator HMI running at http://localhost:" + PORT);
});