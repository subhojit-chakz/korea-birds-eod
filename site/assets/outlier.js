const fmt = new Intl.NumberFormat("en");
const pctFmt = new Intl.NumberFormat("en", { maximumFractionDigits: 0 });
const speciesInput = document.getElementById("speciesInput");
const speciesOptions = document.getElementById("speciesOptions");
const provinceSelect = document.getElementById("provinceSelect");
const latInput = document.getElementById("latInput");
const lngInput = document.getElementById("lngInput");
const monthSelect = document.getElementById("monthSelect");
const scoreBtn = document.getElementById("scoreBtn");
const locationStatus = document.getElementById("locationStatus");
let model;
let species = [];
let coordinateMatch = null;

const KOREA_LIMITS = {
  minLat: 33.0,
  maxLat: 38.75,
  minLng: 124.0,
  maxLng: 131.25,
  maxHotspotKm: 90,
};

function setText(id, value) {
  document.getElementById(id).textContent = value;
}

function monthWindow(month) {
  return [((month + 10) % 12) + 1, month, (month % 12) + 1];
}

function cellKey(province, month) {
  return `${province}|${month}`;
}

function speciesLabel(row) {
  return `${row.label} - ${row.scientific}`;
}

function findSpecies() {
  const value = speciesInput.value.trim().toLowerCase();
  return species.find((row) => {
    return (
      value === speciesLabel(row).toLowerCase() ||
      value === row.label.toLowerCase() ||
      value === row.scientific.toLowerCase() ||
      value === row.key.toLowerCase()
    );
  });
}

function supportProbability(count, target) {
  return 1 - Math.exp(-count / target);
}

function toRadians(value) {
  return value * Math.PI / 180;
}

function distanceKm(aLat, aLng, bLat, bLng) {
  const R = 6371;
  const dLat = toRadians(bLat - aLat);
  const dLng = toRadians(bLng - aLng);
  const lat1 = toRadians(aLat);
  const lat2 = toRadians(bLat);
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function selectedCoordinates(province) {
  const lat = Number(latInput.value);
  const lng = Number(lngInput.value);
  if (Number.isFinite(lat) && Number.isFinite(lng)) return { lat, lng, source: "coordinates" };
  const center = model.provinceCenters[province];
  if (center) return { lat: center[0], lng: center[1], source: "province center" };
  return null;
}

function locationWindowCount(location, months) {
  if (!location) return 0;
  return months.reduce((sum, item) => sum + (location.m[item - 1] || 0), 0);
}

function nearestLocation(locations, coords, months, seasonalOnly) {
  if (!coords || !locations || !locations.length) return null;
  let best = null;
  for (const loc of locations) {
    const seasonCount = locationWindowCount(loc, months);
    if (seasonalOnly && !seasonCount) continue;
    const distance = distanceKm(coords.lat, coords.lng, loc.lat, loc.lng);
    if (!best || distance < best.distance) {
      best = { ...loc, distance, seasonCount };
    }
  }
  return best;
}

function rawCoordinates() {
  const hasLat = latInput.value.trim() !== "";
  const hasLng = lngInput.value.trim() !== "";
  if (!hasLat && !hasLng) return { status: "empty" };
  if (!hasLat || !hasLng) return { status: "partial" };

  const lat = Number(latInput.value);
  const lng = Number(lngInput.value);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return { status: "invalid" };
  return { status: "ok", lat, lng };
}

function updateCoordinateMatch() {
  const coords = rawCoordinates();
  coordinateMatch = null;
  locationStatus.className = "location-status";

  if (coords.status === "empty") {
    locationStatus.textContent = "";
    return true;
  }
  if (coords.status === "partial") {
    locationStatus.textContent = "Enter both latitude and longitude, or leave both blank to use the selected location.";
    locationStatus.classList.add("error");
    return false;
  }
  if (coords.status === "invalid") {
    locationStatus.textContent = "Latitude and longitude must be valid numbers.";
    locationStatus.classList.add("error");
    return false;
  }
  if (
    coords.lat < KOREA_LIMITS.minLat ||
    coords.lat > KOREA_LIMITS.maxLat ||
    coords.lng < KOREA_LIMITS.minLng ||
    coords.lng > KOREA_LIMITS.maxLng
  ) {
    locationStatus.textContent = "These coordinates are outside the Korea extent covered by this EOD model.";
    locationStatus.classList.add("error");
    return false;
  }

  const nearestHotspot = nearestLocation(model.hotspots, coords, [1], false);
  if (!nearestHotspot || nearestHotspot.distance > KOREA_LIMITS.maxHotspotKm) {
    locationStatus.textContent = "These coordinates are outside the Korea area covered by the available EOD hotspots.";
    locationStatus.classList.add("error");
    return false;
  }

  coordinateMatch = { ...coords, hotspot: nearestHotspot, province: nearestHotspot.p };
  provinceSelect.value = nearestHotspot.p;
  locationStatus.textContent = `Coordinates matched to ${nearestHotspot.p} near ${nearestHotspot.n} (${Math.round(nearestHotspot.distance)} km away).`;
  return true;
}

function calculate(row, province, month) {
  const months = monthWindow(month);
  const total = row.total || 0;
  const seasonCount = months.reduce((sum, item) => sum + (row.months[item - 1] || 0), 0);
  const placeCount = row.provinces[province] || 0;
  const cellCount = months.reduce((sum, item) => sum + (row.cells[cellKey(province, item)] || 0), 0);
  const coords = selectedCoordinates(province);
  const nearestSeasonal = nearestLocation(row.locations, coords, months, true);
  const nearestSpecies = nearestSeasonal || nearestLocation(row.locations, coords, months, false);
  const nearestHotspot = nearestLocation(model.hotspots, coords, months, true) ||
    nearestLocation(model.hotspots, coords, months, false);
  const fallbackCount = cellCount ? 0 : locationWindowCount(nearestSpecies, months);
  const fallbackDistance = nearestSpecies ? nearestSpecies.distance : null;

  if (!row.hasEodData || total === 0) {
    return {
      normal: 0.02,
      total,
      seasonCount,
      placeCount,
      cellCount,
      fallbackCount,
      fallbackDistance,
      nearestSpecies,
      nearestHotspot,
      confidence: "no-data",
    };
  }

  const seasonShare = (seasonCount + 1) / (total + 12);
  const placeShare = (placeCount + 1) / (total + model.provinces.length);
  const distanceWeight = fallbackDistance === null ? 0 : Math.exp(-fallbackDistance / 85);
  const nearbyEvidenceCount = cellCount || fallbackCount * distanceWeight;
  const cellEvidence = supportProbability(nearbyEvidenceCount, 2.5);
  const seasonEvidence = supportProbability(seasonCount, 8);
  const placeEvidence = supportProbability(placeCount, 8);
  const fallbackEvidence = supportProbability(fallbackCount, 3) * distanceWeight;
  const broadSupport = 0.55 * seasonEvidence + 0.35 * placeEvidence + 0.10 * cellEvidence;
  const specificity = 0.45 * cellEvidence + 0.20 * fallbackEvidence + 0.20 * Math.sqrt(seasonShare) + 0.15 * Math.sqrt(placeShare);
  const evidencePenalty = total < 10 ? 0.72 : total < 30 ? 0.85 : 1;
  const normal = Math.max(0.01, Math.min(0.99, (0.62 * broadSupport + 0.38 * specificity) * evidencePenalty));
  const confidence = total < 10 ? "low" : total < 30 ? "moderate" : "high";
  return {
    normal,
    total,
    seasonCount,
    placeCount,
    cellCount,
    fallbackCount,
    fallbackDistance,
    nearestSpecies,
    nearestHotspot,
    confidence,
  };
}

function renderScore() {
  const coordinatesOk = updateCoordinateMatch();
  if (!coordinatesOk) {
    setText("normalPct", "--");
    setText("outlierPct", "--");
    setText("cellCount", "0");
    setText("seasonCount", "0");
    setText("placeCount", "0");
    setText("totalCount", "0");
    setText("nearestDistance", "--");
    setText("resultText", "Correct the latitude and longitude before calculating an outlier estimate.");
    document.getElementById("meterFill").style.width = "0%";
    document.getElementById("verdict").textContent = "Location error";
    document.getElementById("verdict").className = "badge";
    return;
  }

  const row = findSpecies();
  if (!row) {
    setText("normalPct", "--");
    setText("outlierPct", "--");
    setText("resultText", "Select a species from the suggestions so the model can match it to an EOD taxon.");
    document.getElementById("meterFill").style.width = "0%";
    document.getElementById("verdict").textContent = "Species not matched";
    return;
  }

  const province = coordinateMatch ? coordinateMatch.province : provinceSelect.value;
  const month = Number(monthSelect.value);
  const score = calculate(row, province, month);
  const normalPct = Math.round(score.normal * 100);
  const outlierPct = 100 - normalPct;
  const verdict = normalPct >= 70 ? "Likely normal" : normalPct >= 40 ? "Borderline" : "Likely outlier";
  const windowLabel = monthWindow(month).map((item) => monthSelect.options[item - 1].textContent).join(", ");

  setText("normalPct", `${pctFmt.format(normalPct)}%`);
  setText("outlierPct", `${pctFmt.format(outlierPct)}%`);
  setText("cellCount", fmt.format(score.cellCount));
  setText("seasonCount", fmt.format(score.seasonCount));
  setText("placeCount", fmt.format(score.placeCount));
  setText("totalCount", fmt.format(score.total));
  setText("nearestDistance", score.fallbackDistance === null ? "--" : `${Math.round(score.fallbackDistance)} km`);
  document.getElementById("meterFill").style.width = `${normalPct}%`;
  document.getElementById("verdict").textContent = verdict;
  document.getElementById("verdict").className = normalPct >= 70 ? "badge good" : "badge";

  const confidenceText = score.confidence === "no-data"
    ? "No EOD records are available for this checklist species in the current Korea subset."
    : `Confidence is ${score.confidence}, based on ${fmt.format(score.total)} species records.`;
  const fallbackText = score.cellCount
    ? "Direct province-season evidence was available."
    : score.nearestSpecies
    ? `No direct province-season records were found, so nearest species evidence was used from ${score.nearestSpecies.n} (${Math.round(score.nearestSpecies.distance)} km away, ${fmt.format(score.fallbackCount)} records in the month window).`
    : score.nearestHotspot
    ? `No species location fallback was available; nearest EOD hotspot context is ${score.nearestHotspot.n} (${Math.round(score.nearestHotspot.distance)} km away).`
    : "No spatial fallback was available.";
  setText(
    "resultText",
    `${row.label} in ${province} around ${windowLabel}: ${verdict.toLowerCase()}. ${fallbackText} ${confidenceText}`
  );
}

async function init() {
  model = await fetch("data/outlier_model.json").then((res) => res.json());
  species = model.species.filter((row) => row.hasEodData);
  speciesOptions.innerHTML = species
    .map((row) => `<option value="${speciesLabel(row)}"></option>`)
    .join("");
  provinceSelect.innerHTML = model.provinces
    .map((province) => `<option value="${province}">${province}</option>`)
    .join("");
  const defaultSpecies = species.find((row) => row.label === "Black-naped Oriole") || species[0];
  if (defaultSpecies) speciesInput.value = speciesLabel(defaultSpecies);
  renderScore();
}

speciesInput.addEventListener("change", renderScore);
provinceSelect.addEventListener("change", renderScore);
latInput.addEventListener("input", renderScore);
lngInput.addEventListener("input", renderScore);
monthSelect.addEventListener("change", renderScore);
scoreBtn.addEventListener("click", renderScore);
init();
