const $ = (sel) => document.querySelector(sel);
const api = (path, opts) =>
  fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, ...opts })
    .then((r) => r.json());

let state = null;

function fmtStatus(s) {
  return s === "RUNNING" ? "RUNNING" : s === "STOPPED" ? "STOPPED" : "READY";
}

async function boot() {
  await loadState();
}

async function loadState() {
  const res = await fetch("/api/state");
  state = await res.json();
  render();
}

/* ---------------- rendering ---------------- */
function render() {
  if (!state) return;
  renderHeader();
  renderSteps();
  if (!state.poweredOn) {
    showView("view-boot");
    renderBoot();
  } else {
    showView("view-stage");
    renderStage();
  }
}

function showView(id) {
  document.querySelectorAll(".view").forEach((v) => v.classList.add("hidden"));
  $("#" + id).classList.remove("hidden");
}

function renderHeader() {
  const pow = $("#powerLed");
  pow.classList.toggle("on", state.poweredOn);
  pow.querySelector(".ledtext").textContent = state.poweredOn ? "POWER ON" : "POWER OFF";

  const led = $("#statusLed");
  led.className = "led " + (state.status === "RUNNING" ? "running" : state.status === "STOPPED" ? "stopped" : "ready");
  let label = fmtStatus(state.status);
  if (!state.poweredOn) label = "POWER OFF";
  led.querySelector(".ledtext").textContent = label;

  $("#jobName").textContent = state.job.name;
}

function renderSteps() {
  const ol = $("#steps");
  ol.innerHTML = "";
  const cur = state.poweredOn ? state.stage.index : -1;
  state.stages.forEach((s, i) => {
    const li = document.createElement("li");
    li.textContent = s.title;
    if (i < cur) li.classList.add("done");
    if (i === cur) li.classList.add("active");
    ol.appendChild(li);
  });
  $("#barFill").style.width = state.poweredOn ? (((cur + 1) / state.totalStages) * 100) + "%" : "0%";
}

function renderBoot() {
  $("#btnPower").onclick = async () => {
    await api("/api/poweron");
    await loadState();
  };
}

function renderStage() {
  const st = state.stage;
  $("#stageTag").textContent = "Stage " + (st.index + 1) + " / " + state.totalStages;
  $("#stageTitle").textContent = st.title;
  $("#stageCount").textContent = st.confirmedCount + " / " + st.items.length + " confirmed";
  $("#stageInstruction").textContent = st.instruction;
  $("#jobName").textContent = state.job.name;

  renderChips(st.id);
  renderItemArea(st);
  renderReadyArea(st);
  renderOpArea(st);

  const nextBtn = $("#btnNext");
  const isLast = st.index === state.totalStages - 1;
  nextBtn.classList.toggle("hidden", isLast);
  nextBtn.disabled = !st.allConfirmed;
  nextBtn.onclick = async () => {
    await api("/api/next");
    await loadState();
  };
}

function renderChips(stageId) {
  const box = $("#jobChips");
  box.innerHTML = "";
  if (stageId === "tools") {
    addChip("Program", state.job.program.number + " · " + state.job.program.revision);
    addChip("Rev", state.job.drawingRevision);
  } else if (stageId === "work") {
    addChip("Material", state.job.material);
    addChip("Drawing", state.job.drawingRevision);
    addChip("Fixture", state.job.fixture);
    addChip("Offset", state.job.workOffset);
  } else if (stageId === "operation") {
    addChip("Program", state.job.program.number + " · " + state.job.program.revision);
    addChip("Part", state.job.part);
    addChip("Qty", state.job.quantity + " pcs");
    addChip("Material", state.job.material);
  }

  function addChip(k, v) {
    const s = document.createElement("span");
    s.innerHTML = k + ": <b>" + v + "</b>";
    box.appendChild(s);
  }
}

function renderItemArea(st) {
  const box = $("#itemArea");
  box.classList.toggle("hidden", st.id === "ready" || st.id === "operation");

  if (st.items.length === 0) {
    box.innerHTML = "";
    return;
  }

  const stepBar = document.createElement("div");
  stepBar.className = "stage-progress";
  const remaining = st.items.length - st.confirmedCount;
  stepBar.innerHTML =
    '<span>' + (remaining === 0 ? "All items confirmed" : remaining + " item" + (remaining > 1 ? "s" : "") + " remaining") + "</span>" +
    '<span>' + st.title + "</span>";
  box.appendChild(stepBar);

  st.items.forEach((item, idx) => {
    const card = document.createElement("div");
    card.className = "item-card";
    if (item.confirmed) {
      card.classList.add("done");
    } else if (idx === st.confirmedCount) {
      card.classList.add("step");
    }

    const num = document.createElement("div");
    num.className = "item-num";
    num.textContent = item.confirmed
      ? "✓  " + pad(idx + 1)
      : (idx === st.confirmedCount ? "NEXT  " : "") + pad(idx + 1);
    card.appendChild(num);

    const label = document.createElement("div");
    label.className = "item-label";
    label.textContent = item.label;
    card.appendChild(label);

    const detail = document.createElement("div");
    detail.className = "item-detail";
    detail.textContent = item.detail;
    card.appendChild(detail);

    if (!item.confirmed) {
      const btn = document.createElement("button");
      btn.className = "btn confirm";
      btn.textContent = "✓  CONFIRM " + item.label.split("–")[0].trim();
      if (idx === st.confirmedCount) {
        btn.onclick = async () => {
          btn.disabled = true;
          await api("/api/confirm", { body: JSON.stringify({ stage: st.id, itemId: item.id }) });
          await loadState();
        };
      } else {
        btn.disabled = true;
        btn.textContent = "WAITING";
      }
      card.appendChild(btn);
    }
    box.appendChild(card);
  });
}

function pad(n) {
  return n < 10 ? "0" + n : "" + n;
}

function renderReadyArea(st) {
  const box = $("#readyArea");
  const isReady = st.id === "ready";
  box.classList.toggle("hidden", !isReady);
  if (!isReady) return;

  box.innerHTML = "";
  const banner = document.createElement("div");
  banner.className = "ready-banner";
  banner.innerHTML = '<span class="rk">✓</span><div><h3>READY</h3><p>All checks complete – machine ready for operation.</p></div>';
  box.appendChild(banner);

  const groups = [
    { title: "Machine Checks", key: "machine", items: state.allStages[0].items || [] },
    { title: "Required Tools", key: "tools", items: state.allStages[1].items || [] },
    { title: "Workpiece Setup", key: "work", items: state.allStages[2].items || [] },
  ];

  const wrap = document.createElement("div");
  wrap.className = "ready-groups";
  groups.forEach((g) => {
    const gd = document.createElement("div");
    gd.className = "ready-group";
    const h = document.createElement("h4");
    h.textContent = g.title;
    gd.appendChild(h);
    const ul = document.createElement("ul");
    g.items.forEach((it) => {
      const li = document.createElement("li");
      li.textContent = it.label;
      ul.appendChild(li);
    });
    gd.appendChild(ul);
    wrap.appendChild(gd);
  });
  box.appendChild(wrap);
}

function renderOpArea(st) {
  const box = $("#opArea");
  const isOp = st.id === "operation";
  box.classList.toggle("hidden", !isOp);
  if (!isOp) return;

  box.innerHTML = "";
  const op = document.createElement("div");
  op.className = "op-status " + fmtStatus(state.status).toLowerCase();
  const spin = document.createElement("div");
  spin.className = "spindle" + (state.status === "RUNNING" ? "" : " still");
  op.appendChild(spin);
  const txt = document.createElement("span");
  txt.textContent = fmtStatus(state.status);
  op.appendChild(txt);
  box.appendChild(op);

  const actions = document.createElement("div");
  actions.className = "actions";

  const start = document.createElement("button");
  start.className = "btn btn-lg btn-green";
  start.textContent = "▶  START OPERATION";
  start.disabled = state.status === "RUNNING";
  start.onclick = async () => {
    start.disabled = true;
    await api("/api/start");
    await loadState();
  };
  actions.appendChild(start);

  const stop = document.createElement("button");
  stop.className = "btn btn-lg btn-red";
  stop.textContent = "■  STOP";
  stop.disabled = state.status !== "RUNNING";
  stop.onclick = async () => {
    stop.disabled = true;
    await api("/api/stop");
    await loadState();
  };
  actions.appendChild(stop);

  box.appendChild(actions);
}

/* ---------------- status / polling ---------------- */
let pollTimer = null;
function startPolling() {
  clearInterval(pollTimer);
  pollTimer = setInterval(async () => {
    try {
      await loadState();
      $("#footMsg").innerHTML = '<span class="ok">● Connected</span>  <span>State persisted · last sync ' + new Date().toLocaleTimeString() + "</span>";
    } catch (e) {
      $("#footMsg").textContent = "Connection lost – retrying";
    }
  }, 2500);
}

boot().then(startPolling);