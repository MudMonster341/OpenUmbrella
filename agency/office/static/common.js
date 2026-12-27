// Shared helpers for the agency pages. No framework, no CDN.
const A = {
  roster: null,
  byType: {},

  esc(s) {
    return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  },
  time(ts) {
    const d = new Date(ts * 1000);
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  },
  ago(ts) {
    if (!ts) return "never";
    const s = Math.max(0, Date.now() / 1000 - ts);
    if (s < 60) return Math.round(s) + "s ago";
    if (s < 3600) return Math.round(s / 60) + "m ago";
    if (s < 86400) return Math.round(s / 3600) + "h ago";
    return Math.round(s / 86400) + "d ago";
  },
  async get(url) {
    const r = await fetch(url, { cache: "no-store" });
    if (!r.ok) throw new Error(url + " -> " + r.status);
    return r.json();
  },
  async loadRoster() {
    this.roster = await this.get("/api/roster");
    for (const a of this.roster.agents) this.byType[a.agent_type ?? "main"] = a;
    return this.roster;
  },
  // The desk an event belongs to. Unknown subagent types still get a readable chip.
  agentOf(type) {
    const key = type ?? "main";
    return this.byType[key] || { id: key, name: key, color: "#94a3b8", role: "not in the roster", agent_type: key };
  },
  chip(type) {
    const a = this.agentOf(type);
    return `<span class="chip" style="--c:${a.color}" title="${this.esc(a.agent_type ?? "main session")}">${this.esc(a.name)}</span>`;
  },
  // Live updates: SSE from /stream, with a dot in the header showing the connection.
  live(after, onEvent) {
    const dot = document.querySelector("#live-dot"), label = document.querySelector("#live-label");
    const es = new EventSource("/stream?after=" + after);
    es.onopen = () => { dot && (dot.className = "dot on"); label && (label.textContent = "live"); };
    es.onerror = () => { dot && (dot.className = "dot off"); label && (label.textContent = "reconnecting"); };
    es.onmessage = m => onEvent(JSON.parse(m.data));
    return es;
  },
  // POST with the page's CSRF token (the server writes it into <meta name="agency-csrf"> per server start).
  async post(url, body) {
    const token = document.querySelector('meta[name="agency-csrf"]')?.content || "";
    const r = await fetch(url, { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json", "X-Agency-CSRF": token }, body: JSON.stringify(body) });
    let j = {};
    try { j = await r.json(); } catch { j = { error: "HTTP " + r.status }; }
    if (!r.ok) throw new Error(j.error || "HTTP " + r.status);
    return j;
  },
  // A small add-task form. agents: the cards that may run headless; fixed: one card (Agent page) or null (Office).
  taskForm(box, agents, fixed, onQueued) {
    if (!agents.length) { box.innerHTML = `<span class="empty">No agent can run headless yet.</span>`; return; }
    const pick = fixed ? `<input type="hidden" name="agent" value="${this.esc(fixed.id)}">`
      : `<select name="agent">${agents.map(a => `<option value="${this.esc(a.id)}">${this.esc(a.name)}</option>`).join("")}</select>`;
    box.innerHTML = `<form class="taskform">${pick}
      <input name="title" maxlength="200" placeholder="Task title, e.g. Licence of repo X" required>
      <textarea name="brief" maxlength="4000" placeholder="Brief (optional): what to find, which page to read. Keep it to one page fetch on Pro."></textarea>
      <div class="row"><select name="model"></select><button class="btn primary" type="submit">Queue task</button><span class="msg"></span></div></form>`;
    const f = box.querySelector("form"), el = f.elements, msg = f.querySelector(".msg"), model = f.querySelector('[name="model"]');
    const ladder = () => {
      const a = fixed || agents.find(x => x.id === el.agent.value);
      model.innerHTML = (a.models || []).filter(m => m !== "freellm").map(m => `<option>${this.esc(m)}</option>`).join("");
    };
    if (!fixed) el.agent.onchange = ladder;
    ladder();
    f.onsubmit = async e => {
      e.preventDefault();
      const btn = f.querySelector("button");
      btn.disabled = true; msg.className = "msg"; msg.textContent = "queueing…";
      try {
        const j = await this.post("/api/tasks", { agent: el.agent.value, title: el.title.value, brief: el.brief.value, model: model.value });
        msg.className = "msg ok"; msg.textContent = `queued ${j.task.task_id} · runner: ${j.runner}`;
        el.title.value = ""; el.brief.value = "";
        onQueued && onQueued(j.task);
      } catch (err) { msg.className = "msg bad"; msg.textContent = err.message; }
      btn.disabled = false;
    };
  },
  // Set innerHTML only when it changed. Lists that refresh on a timer would otherwise replace their links and buttons
  // under the pointer, and a click whose press and release land on different elements is lost.
  setHTML(el, html) {
    if (!el || el.dataset.html === html) return false;
    el.dataset.html = html;
    el.innerHTML = html;
    return true;
  },
  stateChip(s) { return `<span class="state ${this.esc(s)}">${this.esc(s)}</span>`; },
  // The user's rule (2026-11-21): a few options go in a top bar, many go in a sidebar. "A few" is up to FEW.
  // The top bar has 3 pages; the 8 agent pages are many, so they live in the sidebar. ?few=N overrides it for testing.
  FEW: Number(new URLSearchParams(location.search).get("few")) || 6,
  placement(n) { return n <= this.FEW ? "top" : "side"; },
  // The agent sidebar (pages with <nav class="sidenav">). On a phone it folds into a closed "Agents" menu.
  sidebar(activeId) {
    const box = document.querySelector("#sidenav");
    if (!box || !this.roster) return;
    const ag = this.roster.agents;
    box.innerHTML = `<details><summary>Agents (${ag.length})</summary><h2>Agents</h2>${ag.map(a =>
      `<a href="/agent.html?id=${encodeURIComponent(a.id)}" class="${a.id === activeId ? "on" : ""}" style="--c:${a.color}" title="${this.esc(a.role)}">
        <span class="dot"></span><span class="nm"><b>${this.esc(a.name)}</b><small>${this.esc(a.role)}</small></span></a>`).join("")}</details>`;
    const d = box.querySelector("details"), phone = matchMedia("(max-width: 900px)");
    const set = () => { d.open = !phone.matches; };
    set();
    phone.addEventListener("change", set);
  },
  header(active) {
    const links = [["/", "Home"], ["/office.html", "Office"], ["/inbox.html", "Inbox"], ["/run.html", "Run audit"]];
    document.querySelector("header.top").innerHTML = `
      <div class="brand"><b>&#9632;</b> agency</div>
      <nav>${links.map(([h, t]) => `<a href="${h}" class="${t === active ? "on" : ""}">${t}</a>`).join("")}</nav>
      <div class="live"><span id="live-dot" class="dot"></span><span id="live-label">connecting</span></div>`;
  },
};
