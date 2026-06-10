// === Kashmaster Web App v2 ===

const UPGRADE_META = {
  tap_power:    { icon: "💪", name: "Сила тапа",       desc: "+1 монета за тап", group: "tap" },
  golden_touch: { icon: "✨", name: "Золотое касание", desc: "+3 монеты за тап",  group: "tap" },
  lucky_tap:    { icon: "🍀", name: "Удачный тап",     desc: "Шанс x2 монет",     group: "tap" },
  energy_cap:   { icon: "🔋", name: "Ёмкость энергии",  desc: "+500 к макс. энергии", group: "energy" },
  turbo_energy: { icon: "🔥", name: "Турбо-энергия",   desc: "+2000 к макс. энергии", group: "energy" },
  energy_regen: { icon: "⚡", name: "Регенерация",      desc: "+1 энергия/сек",    group: "energy" },
  auto_mine:    { icon: "🤖", name: "Авто-майнинг",    desc: "+1 монета/сек",     group: "mine" },
  coin_magnet:  { icon: "🧲", name: "Монетный магнит",  desc: "+5 монет/сек",       group: "mine" },
};

const UPGRADE_BASE_COST = {
  tap_power: 50, golden_touch: 8000, lucky_tap: 1000,
  energy_cap: 100, turbo_energy: 5000, energy_regen: 200,
  auto_mine: 500, coin_magnet: 2000,
};

const UPGRADE_COST_MULT = {
  tap_power: 1.5, golden_touch: 3.0, lucky_tap: 2.5,
  energy_cap: 1.6, turbo_energy: 2.8, energy_regen: 1.7,
  auto_mine: 2.0, coin_magnet: 2.2,
};

const UPGRADE_MAX_LEVEL = {
  tap_power: 100, golden_touch: 10, lucky_tap: 20,
  energy_cap: 50, turbo_energy: 15, energy_regen: 50,
  auto_mine: 30, coin_magnet: 25,
};

const UPGRADE_GROUPS = [
  { key: "tap", title: "👆 Тап", keys: ["tap_power", "golden_touch", "lucky_tap"] },
  { key: "energy", title: "⚡ Энергия", keys: ["energy_cap", "turbo_energy", "energy_regen"] },
  { key: "mine", title: "⛏️ Майнинг", keys: ["auto_mine", "coin_magnet"] },
];

// State
let state = {
  coins: 0, totalCoins: 0, tapPower: 1, effectiveTapPower: 1,
  energy: 1000, maxEnergy: 1000, energyRegen: 1, autoMine: 0,
  level: 1, levelName: "🥉 Новичок", levelProgress: 0,
  upgrades: {}, dailyAvailable: true, dailyStreak: 0, luckyChance: 0,
};

let telegramId = 0;
let username = "";

// === Particle System ===
class ParticleSystem {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.particles = [];
    this.resize();
    window.addEventListener("resize", () => this.resize());
    this.init();
    this.animate();
  }

  resize() {
    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;
  }

  init() {
    const count = Math.min(50, Math.floor(this.canvas.width * this.canvas.height / 15000));
    this.particles = [];
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: Math.random() * this.canvas.width,
        y: Math.random() * this.canvas.height,
        size: Math.random() * 2 + 0.5,
        speedX: (Math.random() - 0.5) * 0.3,
        speedY: (Math.random() - 0.5) * 0.3,
        opacity: Math.random() * 0.5 + 0.1,
        color: Math.random() > 0.7 ? "247, 147, 26" : "138, 92, 246",
      });
    }
  }

  animate() {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    for (const p of this.particles) {
      p.x += p.speedX;
      p.y += p.speedY;
      if (p.x < 0) p.x = this.canvas.width;
      if (p.x > this.canvas.width) p.x = 0;
      if (p.y < 0) p.y = this.canvas.height;
      if (p.y > this.canvas.height) p.y = 0;
      this.ctx.beginPath();
      this.ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      this.ctx.fillStyle = `rgba(${p.color}, ${p.opacity})`;
      this.ctx.fill();
    }
    requestAnimationFrame(() => this.animate());
  }
}

// === Init ===
function init() {
  // Particles
  const canvas = document.getElementById("particleCanvas");
  if (canvas) new ParticleSystem(canvas);

  // Get Telegram user
  try {
    if (window.Telegram && window.Telegram.WebApp) {
      const tg = window.Telegram.WebApp;
      tg.ready();
      tg.expand();
      tg.setHeaderColor("#0a0a1a");

      const user = tg.initDataUnsafe?.user;
      if (user) {
        telegramId = user.id;
        username = user.username || user.first_name || "";
      } else {
        const startParam = tg.initDataUnsafe?.start_param;
        if (startParam) telegramId = parseInt(startParam, 10);
      }
    }
  } catch (e) {
    console.warn("Telegram WebApp not available");
  }

  if (!telegramId) {
    telegramId = 123456789;
    username = "demo";
  }

  loadState();
  bindEvents();
  startEnergyRegen();
  startAutoMine();
  startStateSync();
}

// === API ===
async function apiGet(url) {
  const resp = await fetch(`${url}?telegram_id=${telegramId}&username=${encodeURIComponent(username)}`);
  return resp.json();
}

async function apiPost(url, body = {}) {
  const resp = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ telegram_id: telegramId, username, ...body }),
  });
  return resp.json();
}

async function loadState() {
  try {
    state = await apiGet("/api/state");
    renderState();
  } catch (e) {
    console.error("Failed to load state:", e);
  }
}

// === Tap Logic ===
function handleTap(e) {
  e.preventDefault();
  const rect = document.getElementById("tapArea").getBoundingClientRect();
  const clientX = e.clientX || e.touches?.[0]?.clientX || rect.left + rect.width / 2;
  const clientY = e.clientY || e.touches?.[0]?.clientY || rect.top + rect.height / 2;
  const x = clientX - rect.left;
  const y = clientY - rect.top;

  if (state.energy >= state.tapPower) {
    const isCrit = Math.random() * 100 < state.luckyChance;
    const earned = isCrit ? state.effectiveTapPower * 2 : state.effectiveTapPower;

    createFloatingNumber(x, y, earned, isCrit);
    animateHamster(isCrit);

    state.coins += earned;
    state.totalCoins += earned;
    state.energy -= state.tapPower;
    renderState();
    debounceTap();
  }
}

let tapCount = 0;
let tapTimer = null;

function debounceTap() {
  tapCount++;
  if (tapTimer) clearTimeout(tapTimer);
  tapTimer = setTimeout(async () => {
    tapCount = 0;
    try {
      const result = await apiPost("/api/tap");
      state.coins = result.coins;
      state.energy = result.energyLeft;
      state.totalCoins = result.totalCoins;
      state.level = result.level;
      state.levelProgress = result.levelProgress || state.levelProgress;
      renderState();
    } catch (e) {
      console.error("Tap sync failed:", e);
    }
  }, 200);
}

// === Upgrade Logic ===
async function buyUpgrade(key) {
  try {
    const result = await apiPost("/api/upgrade", { upgrade_key: key });
    if (result.success) {
      state.coins = result.coins;
      state.upgrades[key] = result.newLevel;
      recalcStats();
      renderState();
      renderUpgrades();
      showToast(`⬆️ ${UPGRADE_META[key].name} → Ур. ${result.newLevel}`);
    } else if (result.message) {
      showToast(`❌ ${result.message}`);
    }
  } catch (e) {
    console.error("Upgrade failed:", e);
  }
}

function recalcStats() {
  const u = state.upgrades;
  state.tapPower = 1 + (u.tap_power || 0) + (u.golden_touch || 0) * 3;
  state.effectiveTapPower = state.tapPower;
  state.maxEnergy = 1000 + (u.energy_cap || 0) * 500 + (u.turbo_energy || 0) * 2000;
  state.energyRegen = 1 + (u.energy_regen || 0);
  state.autoMine = (u.auto_mine || 0) + (u.coin_magnet || 0) * 5;
  state.luckyChance = (u.lucky_tap || 0) * 5;
}

// === Daily Reward ===
async function claimDailyReward() {
  try {
    const result = await apiPost("/api/daily");
    if (result.success) {
      state.coins = result.coins;
      state.dailyStreak = result.streak;
      state.dailyAvailable = false;
      renderState();
      showToast(result.message, true);
      document.getElementById("dailyBtn").classList.add("claimed");
    } else {
      showToast(result.message);
    }
  } catch (e) {
    console.error("Daily claim failed:", e);
  }
}

// === Energy Regen ===
function startEnergyRegen() {
  setInterval(() => {
    if (state.energy < state.maxEnergy) {
      state.energy = Math.min(state.energy + state.energyRegen, state.maxEnergy);
      renderEnergy();
    }
  }, 1000);
}

function startAutoMine() {
  setInterval(() => {
    if (state.autoMine > 0) {
      state.coins += state.autoMine;
      state.totalCoins += state.autoMine;
      renderCoinDisplay();
    }
  }, 1000);
}

function startStateSync() {
  setInterval(() => loadState(), 30000);
}

// === Render ===
function renderState() {
  renderCoinDisplay();
  renderEnergy();
  renderLevel();
  renderUpgrades();
  renderStats();
  renderMine();
  renderDaily();
}

function renderCoinDisplay() {
  document.getElementById("coinCount").textContent = formatNumber(state.coins);
  const profitPerHour = state.autoMine * 3600;
  document.getElementById("profitPerHour").textContent = formatNumber(profitPerHour) + "/час";
}

function renderEnergy() {
  const pct = (state.energy / state.maxEnergy) * 100;
  document.getElementById("energyFill").style.width = pct + "%";
  document.getElementById("energyText").textContent =
    `${Math.floor(state.energy).toLocaleString()} / ${state.maxEnergy.toLocaleString()}`;
}

function renderLevel() {
  document.getElementById("levelBadge").textContent = state.levelName;
  document.getElementById("tapPowerDisplay").textContent = `+${state.effectiveTapPower}`;
  document.getElementById("levelProgressFill").style.width = (state.levelProgress * 100) + "%";
}

function renderDaily() {
  const btn = document.getElementById("dailyBtn");
  if (state.dailyAvailable) {
    btn.classList.remove("claimed");
  } else {
    btn.classList.add("claimed");
  }
}

function renderMine() {
  document.getElementById("mineProfit").textContent = `${state.autoMine}/сек`;
  const magnetLevel = state.upgrades.coin_magnet || 0;
  const magnetProfit = magnetLevel * 5;
  document.getElementById("magnetProfit").textContent = magnetProfit > 0 ? `+${magnetProfit}/сек` : "0/сек";
  const magnetStatus = document.getElementById("magnetStatus");
  if (magnetLevel > 0) {
    magnetStatus.textContent = "🟢 Активен";
    magnetStatus.className = "mine-status";
  } else {
    magnetStatus.textContent = "🔒 Купить";
    magnetStatus.className = "mine-status locked";
  }
}

function renderUpgrades() {
  const container = document.getElementById("upgradesList");
  container.innerHTML = "";

  for (const group of UPGRADE_GROUPS) {
    // Group header
    const header = document.createElement("div");
    header.className = "upgrade-group-header";
    header.textContent = group.title;
    container.appendChild(header);

    for (const key of group.keys) {
      const meta = UPGRADE_META[key];
      if (!meta) continue;

      const level = state.upgrades[key] || 0;
      const maxLevel = UPGRADE_MAX_LEVEL[key];
      const cost = Math.floor(UPGRADE_BASE_COST[key] * Math.pow(UPGRADE_COST_MULT[key], level));
      const canAfford = state.coins >= cost;
      const isMaxed = level >= maxLevel;
      const progressPct = (level / maxLevel) * 100;

      const card = document.createElement("div");
      card.className = `upgrade-card${isMaxed ? " maxed" : canAfford ? "" : " cant-afford"}`;
      card.innerHTML = `
        <div class="upgrade-icon">${meta.icon}</div>
        <div class="upgrade-info">
          <div class="upgrade-name">${meta.name}</div>
          <div class="upgrade-desc">${meta.desc}</div>
          <div class="upgrade-level-bar">
            <div class="upgrade-level-fill" style="width: ${progressPct}%"></div>
          </div>
          <div class="upgrade-level-text">Уровень ${level}/${maxLevel}</div>
        </div>
        <div class="upgrade-action">
          <div class="upgrade-cost ${canAfford ? "" : "cant-afford"}">${isMaxed ? "MAX" : formatNumber(cost)}</div>
          ${isMaxed ? "" : `<button class="upgrade-btn ${canAfford ? "can-buy" : "cant-buy"}">Купить</button>`}
        </div>
      `;

      if (!isMaxed) {
        card.addEventListener("click", () => buyUpgrade(key));
      }

      container.appendChild(card);
    }
  }
}

function renderStats() {
  document.getElementById("statCoins").textContent = formatNumber(state.coins);
  document.getElementById("statTotal").textContent = formatNumber(state.totalCoins);
  document.getElementById("statLevel").textContent = `${state.level} — ${state.levelName}`;
  document.getElementById("statTapPower").textContent = state.effectiveTapPower;
  document.getElementById("statMaxEnergy").textContent = state.maxEnergy.toLocaleString();
  document.getElementById("statRegen").textContent = state.energyRegen + "/сек";
  document.getElementById("statAutoMine").textContent = state.autoMine + "/сек";
  document.getElementById("statLucky").textContent = state.luckyChance + "%";
  document.getElementById("statStreak").textContent = state.dailyStreak + " дн.";
}

// === Animations ===
function createFloatingNumber(x, y, amount, isCrit) {
  const container = document.getElementById("floatingNumbers");
  const el = document.createElement("div");
  el.className = `float-number${isCrit ? " crit" : ""}`;
  el.textContent = `+${amount}${isCrit ? " 💥" : ""}`;
  el.style.left = (x - 30) + "px";
  el.style.top = (y - 20) + "px";
  container.appendChild(el);
  setTimeout(() => el.remove(), isCrit ? 1200 : 900);
}

function animateHamster(isCrit) {
  const circle = document.querySelector(".hamster-circle");
  circle.classList.add("pressed");
  setTimeout(() => circle.classList.remove("pressed"), isCrit ? 150 : 100);
}

function showToast(message, isDaily = false) {
  const existing = document.querySelector(".toast");
  if (existing) existing.remove();

  const toast = document.createElement("div");
  toast.className = `toast${isDaily ? " daily-toast" : ""}`;
  toast.textContent = message;
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 2000);
}

// === Navigation ===
function bindEvents() {
  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tab = btn.dataset.tab;
      switchTab(tab);
    });
  });

  const tapArea = document.getElementById("tapArea");
  tapArea.addEventListener("click", handleTap);
  tapArea.addEventListener("touchstart", (e) => {
    e.preventDefault();
    handleTap(e);
  }, { passive: false });
}

function switchTab(tab) {
  document.querySelectorAll(".nav-btn").forEach((b) => b.classList.remove("active"));
  document.querySelector(`[data-tab="${tab}"]`).classList.add("active");

  const tapArea = document.getElementById("tapArea");
  const energySection = document.querySelector(".energy-section");
  const mineTab = document.getElementById("mineTab");
  const upgradesTab = document.getElementById("upgradesTab");
  const statsTab = document.getElementById("statsTab");

  tapArea.style.display = tab === "tap" ? "flex" : "none";
  energySection.style.display = tab === "tap" ? "block" : "none";
  mineTab.style.display = tab === "mine" ? "block" : "none";
  upgradesTab.style.display = tab === "upgrades" ? "block" : "none";
  statsTab.style.display = tab === "stats" ? "block" : "none";

  if (tab === "upgrades") renderUpgrades();
  if (tab === "stats") renderStats();
  if (tab === "mine") renderMine();
}

// === Utils ===
function formatNumber(n) {
  if (n >= 1_000_000_000) return (n / 1_000_000_000).toFixed(1) + "B";
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + "M";
  if (n >= 1_000) return (n / 1_000).toFixed(1) + "K";
  return n.toLocaleString();
}

// === Start ===
document.addEventListener("DOMContentLoaded", init);
