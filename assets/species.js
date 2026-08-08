const params = new URLSearchParams(location.search);
const speciesKey = params.get("key");
const fmt = new Intl.NumberFormat("en");
const dark = matchMedia("(prefers-color-scheme: dark)").matches;
let payload;
let map;
let layerGroup;

function cssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function setText(id, value) {
  document.getElementById(id).textContent = value;
}

function colorFor(value, max) {
  const t = max ? value / max : 0;
  if (t > 0.65) return "#8c2621";
  if (t > 0.35) return "#d85d31";
  if (t > 0.12) return "#ef9d3a";
  return "#f9d76e";
}

function filteredGrid() {
  const from = Number(document.getElementById("fromYear").value);
  const to = Number(document.getElementById("toYear").value);
  return payload.grid.filter((item) => item.year >= from && item.year <= to);
}

function filteredMonthly() {
  const from = Number(document.getElementById("fromYear").value);
  const to = Number(document.getElementById("toYear").value);
  const counts = Array(12).fill(0);
  for (const item of payload.grid) {
    if (item.year >= from && item.year <= to) counts[item.month - 1] += item.count;
  }
  return counts;
}

function refreshMap() {
  const rows = filteredGrid();
  layerGroup.clearLayers();
  const max = Math.max(1, ...rows.map((item) => item.count));
  const bounds = [];
  for (const item of rows) {
    const radius = Math.max(4, Math.min(18, 3 + Math.sqrt(item.count)));
    const marker = L.circleMarker([item.lat, item.lng], {
      radius,
      stroke:false,
      fillColor:colorFor(item.count, max),
      fillOpacity:0.72,
    });
    marker.bindTooltip(`${fmt.format(item.count)} records · ${item.year}-${String(item.month).padStart(2, "0")}`);
    marker.addTo(layerGroup);
    bounds.push([item.lat, item.lng]);
  }
  if (bounds.length) map.fitBounds(bounds, { padding:[28, 28], maxZoom:8 });
}

function drawMonthly() {
  const svg = document.getElementById("monthlyChart");
  const tip = document.getElementById("tip");
  const raw = filteredMonthly();
  const total = raw.reduce((a, b) => a + b, 0) || 1;
  const pct = raw.map((v) => v / total * 100);
  const max = Math.max(1, ...pct);
  const W = 340, H = 170, mL = 32, mR = 8, mT = 10, mB = 22;
  const iw = W - mL - mR, ih = H - mT - mB, bw = iw / 12;
  const yv = (v) => mT + ih * (1 - v / max);
  let html = "";
  for (const v of [0, max]) {
    const y = yv(v);
    html += `<line x1="${mL}" y1="${y}" x2="${W - mR}" y2="${y}" stroke="${cssVar("--grid")}" />`;
    html += `<text x="${mL - 5}" y="${y + 3}" text-anchor="end" font-size="9" fill="${cssVar("--muted")}">${v.toFixed(0)}%</text>`;
  }
  pct.forEach((v, i) => {
    const x = mL + i * bw + 1.5;
    const y = yv(v);
    const h = mT + ih - y;
    if (v > 0) {
      html += `<rect x="${x}" y="${y}" width="${bw - 3}" height="${h}" rx="3" fill="${cssVar("--series")}" data-month="${i + 1}" data-pct="${v.toFixed(1)}" data-count="${raw[i]}"></rect>`;
    }
    html += `<text x="${mL + i * bw + bw / 2}" y="${H - 6}" text-anchor="middle" font-size="9" fill="${cssVar("--muted")}">${i + 1}</text>`;
  });
  svg.innerHTML = html;
  svg.querySelectorAll("rect").forEach((rect) => {
    rect.addEventListener("mousemove", (event) => {
      const box = svg.parentElement.getBoundingClientRect();
      tip.style.left = `${event.clientX - box.left}px`;
      tip.style.top = `${event.clientY - box.top}px`;
      tip.textContent = `${rect.dataset.month}: ${rect.dataset.pct}% (${fmt.format(rect.dataset.count)} records)`;
      tip.style.opacity = 1;
    });
    rect.addEventListener("mouseleave", () => { tip.style.opacity = 0; });
  });
}

function drawYearly() {
  const svg = document.getElementById("yearlyChart");
  const rows = payload.yearly;
  const W = 340, H = 120, mL = 34, mR = 8, mT = 8, mB = 18;
  const max = Math.max(1, ...rows.map((row) => row.count));
  const bw = (W - mL - mR) / Math.max(1, rows.length);
  let html = "";
  rows.forEach((row, i) => {
    const h = (H - mT - mB) * row.count / max;
    const x = mL + i * bw;
    const y = H - mB - h;
    html += `<rect x="${x}" y="${y}" width="${Math.max(1, bw - 1)}" height="${h}" fill="${cssVar("--accent")}"></rect>`;
  });
  html += `<text x="${mL}" y="${H - 4}" font-size="9" fill="${cssVar("--muted")}">${rows[0]?.year || ""}</text>`;
  html += `<text x="${W - mR}" y="${H - 4}" text-anchor="end" font-size="9" fill="${cssVar("--muted")}">${rows[rows.length - 1]?.year || ""}</text>`;
  svg.innerHTML = html;
}

function syncYears() {
  const from = document.getElementById("fromYear");
  const to = document.getElementById("toYear");
  let a = Number(from.value);
  let b = Number(to.value);
  if (a > b) {
    if (document.activeElement === from) b = a;
    else a = b;
    from.value = a;
    to.value = b;
  }
  setText("fromOut", a);
  setText("toOut", b);
  refreshMap();
  drawMonthly();
}

function initControls(summary) {
  const from = document.getElementById("fromYear");
  const to = document.getElementById("toYear");
  const min = Number(summary.firstYear || 2000);
  const max = Number(summary.lastYear || 2024);
  for (const input of [from, to]) {
    input.min = min;
    input.max = max;
  }
  from.value = min;
  to.value = max;
  from.addEventListener("input", syncYears);
  to.addEventListener("input", syncYears);
  setText("fromOut", min);
  setText("toOut", max);
}

function initMap() {
  map = L.map("map", { minZoom:5 }).setView([36.5, 127.8], 7);
  const base = dark
    ? "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
    : "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png";
  L.tileLayer(base, {
    subdomains:"abcd",
    maxZoom:19,
    attribution:"&copy; OpenStreetMap &copy; CARTO",
  }).addTo(map);
  layerGroup = L.layerGroup().addTo(map);
}

async function init() {
  if (!speciesKey) {
    document.body.innerHTML = "<p style='padding:24px'>Missing species key.</p>";
    return;
  }
  payload = await fetch(`data/species/${speciesKey}.json`).then((res) => res.json());
  const s = payload.summary;
  document.title = `${s.commonName || s.species} · South Korea eBird EOD`;
  setText("commonName", s.commonName || s.species);
  setText("commonName", s.displayCommonName || s.commonName || s.species);
  setText("scientificName", s.displayScientificName || s.scientificName);
  setText("description", s.description);
  setText("totalObs", fmt.format(s.totalObservations || 0));
  setText("dateRange", s.hasEodData === "yes" ? `${s.firstObservationDate} to ${s.lastObservationDate}` : "No EOD data");
  setText("provinces", fmt.format(s.distinctProvinces || 0));
  const message = document.getElementById("dataMessage");
  if (s.hasEodData !== "yes") {
    message.hidden = false;
    message.textContent = "eBird EOD observation data is not available for this checklist species in the current South Korea subset.";
  }
  const detailRows = [
    ["Korean name", s.checklistKoreanName],
    ["Checklist category", s.checklistCategory],
    ["Order", s.displayOrder || s.order],
    ["Family", s.displayFamily || s.family],
    ["Subspecies observed", s.checklistSubspeciesCount],
    ["Subspecies", s.checklistSubspeciesObserved],
    ["GCS 2026", s.checklistGCS2026],
    ["NCS 2022", s.checklistNCS2022],
    ["Breeding status", s.checklistBreedingStatus],
    ["Abundance code", s.checklistAbundanceCode],
  ].filter(([, value]) => value !== undefined && value !== null && String(value) !== "");
  document.getElementById("checklistDetails").innerHTML = detailRows
    .map(([label, value]) => `<div><b>${label}</b><span>${value}</span></div>`)
    .join("");
  const link = document.getElementById("ebirdLink");
  if (s.ebirdUrl) link.href = s.ebirdUrl;
  else link.removeAttribute("href");
  initControls(s);
  initMap();
  refreshMap();
  drawMonthly();
  drawYearly();
}

init();
