import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

export function createPickComposer({
  supabaseUrl,
  supabasePublishableKey,
  containerEl,
  onLocked,
}) {
  const supabase = createClient(supabaseUrl, supabasePublishableKey);
  let events = [];
  let selectedEvent = null;

  containerEl.innerHTML = `
    <section class="ts-composer">
      <div class="ts-row">
        <label>League
          <select id="ts-league">
            <option value="">All leagues</option>
            <option value="PL">PL (EPL)</option>
            <option value="PD">PD (La Liga)</option>
            <option value="SA">SA (Serie A)</option>
            <option value="BL1">BL1 (Bundesliga)</option>
            <option value="FL1">FL1 (Ligue 1)</option>
          </select>
        </label>
        <label>Fixture
          <select id="ts-event"></select>
        </label>
      </div>

      <div class="ts-row">
        <label>Market
          <select id="ts-market">
            <option value="h2h">1X2 / Match Winner (h2h)</option>
            <option value="totals">Goals Over/Under (totals)</option>
          </select>
        </label>
        <label>Selection
          <select id="ts-selection"></select>
        </label>
      </div>

      <div class="ts-row">
        <label>Odds (decimal)
          <input id="ts-odds" type="number" step="0.01" min="1.01" placeholder="e.g. 2.10" />
        </label>
        <label>Units
          <input id="ts-units" type="number" step="0.5" min="0.5" value="1" />
        </label>
      </div>

      <div class="ts-row">
        <label>Access Tier
          <select id="ts-tier">
            <option value="free">Free</option>
            <option value="credits">Paid (Credits)</option>
          </select>
        </label>
        <label>Price (credits)
          <input id="ts-price" type="number" min="0" step="1" value="0" />
        </label>
      </div>

      <label>Analysis
        <textarea id="ts-analysis" rows="3" placeholder="Why this angle?"></textarea>
      </label>

      <button id="ts-lock-btn" type="button">Lock Pick</button>
      <p id="ts-status" role="status"></p>
    </section>
  `;

  const $ = (id) => containerEl.querySelector(id);
  const leagueEl = $("#ts-league");
  const eventEl = $("#ts-event");
  const marketEl = $("#ts-market");
  const selectionEl = $("#ts-selection");
  const oddsEl = $("#ts-odds");
  const unitsEl = $("#ts-units");
  const tierEl = $("#ts-tier");
  const priceEl = $("#ts-price");
  const analysisEl = $("#ts-analysis");
  const lockBtn = $("#ts-lock-btn");
  const statusEl = $("#ts-status");

  async function sha256Hex(text) {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  function renderSelections() {
    const marketKey = marketEl.value;
    const marketData = selectedEvent?.markets_json?.[marketKey];
    selectionEl.innerHTML = "";

    if (Array.isArray(marketData) && marketData.length) {
      for (const o of marketData) {
        const opt = document.createElement("option");
        opt.value = JSON.stringify({ name: o.name, point: o.point ?? null, price: o.price ?? null });
        opt.textContent = o.point != null ? `${o.name} (${o.point}) @ ${o.price}` : `${o.name} @ ${o.price}`;
        selectionEl.appendChild(opt);
      }
    } else {
      const fallback =
        marketKey === "totals"
          ? ["Over 2.5", "Under 2.5"]
          : [selectedEvent?.home_team || "Home", "Draw", selectedEvent?.away_team || "Away"];
      for (const name of fallback) {
        const opt = document.createElement("option");
        opt.value = JSON.stringify({ name, point: null, price: null });
        opt.textContent = name;
        selectionEl.appendChild(opt);
      }
    }
    syncOddsFromSelection();
  }

  function syncOddsFromSelection() {
    try {
      const parsed = JSON.parse(selectionEl.value || "{}");
      if (parsed.price) oddsEl.value = parsed.price;
    } catch (_) {}
  }

  async function loadEvents() {
    statusEl.textContent = "Loading fixtures...";
    let q = supabase
      .from("events")
      .select("id,sport,league,league_code,home_team,away_team,kickoff_at,status,markets_json")
      .in("status", ["SCHEDULED", "LIVE"])
      .order("kickoff_at", { ascending: true })
      .limit(100);

    if (leagueEl.value) q = q.eq("league_code", leagueEl.value);

    const { data, error } = await q;
    if (error) {
      statusEl.textContent = `Failed to load events: ${error.message}`;
      return;
    }

    events = data || [];
    eventEl.innerHTML = "";
    for (const ev of events) {
      const opt = document.createElement("option");
      opt.value = String(ev.id);
      const dt = new Date(ev.kickoff_at).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
      opt.textContent = `[${ev.league_code || ev.league}] ${ev.home_team} vs ${ev.away_team} (${dt})`;
      eventEl.appendChild(opt);
    }

    selectedEvent = events[0] || null;
    renderSelections();
    statusEl.textContent = events.length ? `${events.length} fixtures ready.` : "No scheduled/live fixtures found.";
  }

  async function handleLock() {
    if (!selectedEvent) return;
    const { data: { user }, error: authErr } = await supabase.auth.getUser();
    if (authErr || !user) {
      statusEl.textContent = "Please sign in first to lock a pick.";
      return;
    }

    const odds = Number(oddsEl.value);
    if (!Number.isFinite(odds) || odds <= 1) {
      statusEl.textContent = "Enter valid decimal odds greater than 1.00.";
      return;
    }

    const marketKey = marketEl.value;
    const parsedSel = JSON.parse(selectionEl.value || '{"name":"Selection"}');
    const selectionLabel = parsedSel.point != null ? `${parsedSel.name} (${parsedSel.point})` : parsedSel.name;
    const lockedAt = new Date().toISOString();
const rawName = String(parsedSel?.name || "").trim();
const lowerName = rawName.toLowerCase();
const homeName = String(selectedEvent.home_team || "").trim().toLowerCase();
const awayName = String(selectedEvent.away_team || "").trim().toLowerCase();

let selectionValue = selectionLabel;
if (marketKey === "h2h") {
  if (lowerName === "home" || (homeName && lowerName === homeName)) {
    selectionValue = "Home";
  } else if (lowerName === "away" || (awayName && lowerName === awayName)) {
    selectionValue = "Away";
  } else if (lowerName === "draw" || lowerName.startsWith("draw")) {
    selectionValue = "Draw";
  }
} else if (marketKey === "totals") {
  if (lowerName.startsWith("over")) {
    selectionValue = parsedSel?.point != null ? `Over ${parsedSel.point}` : "Over 2.5";
  } else if (lowerName.startsWith("under")) {
    selectionValue = parsedSel?.point != null ? `Under ${parsedSel.point}` : "Under 2.5";
  }
}

    const hashInput = JSON.stringify({
      seller_id: user.id,
      event_id: selectedEvent.id,
      market_key: marketKey,
      selection_key: selectionLabel,
      odds,
      locked_at: lockedAt,
    });
    const sha256Hash = await sha256Hex(hashInput);

    lockBtn.disabled = true;
    statusEl.textContent = "Locking pick...";

    const row = {
      seller_id: user.id,
      event_id: selectedEvent.id,
      market: marketKey === "totals" ? "Totals" : "1X2",
      market_key: marketKey,
      selection: selectionValue,
      selection_key: selectionLabel.toLowerCase().replace(/\s+/g, "_"),
      odds,
      reference_odds: odds,
      units: Number(unitsEl.value) || 1,
      access_tier: tierEl.value,
      price_credits: tierEl.value === "credits" ? Number(priceEl.value) || 0 : 0,
      analysis: analysisEl.value.trim(),
      guaranteed_refund: false,
      staked_own_money: false,
      locked_at: lockedAt,
      sha256_hash: sha256Hash,
      status: "pending",
    };

    const { data, error } = await supabase.from("picks").insert(row).select().single();
    lockBtn.disabled = false;

    if (error) {
      statusEl.textContent = `Lock failed: ${error.message}`;
      return;
    }

    statusEl.textContent = `Locked pick #${data.id} (${data.selection} @ ${data.odds}).`;
    onLocked?.(data);
  }

  leagueEl.addEventListener("change", loadEvents);
  eventEl.addEventListener("change", () => {
    selectedEvent = events.find((e) => String(e.id) === eventEl.value) || null;
    renderSelections();
  });
  marketEl.addEventListener("change", renderSelections);
  selectionEl.addEventListener("change", syncOddsFromSelection);
  lockBtn.addEventListener("click", handleLock);

  loadEvents();
}
