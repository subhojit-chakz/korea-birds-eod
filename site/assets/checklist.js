const fmt = new Intl.NumberFormat("en");
const listEl = document.getElementById("speciesList");
const searchEl = document.getElementById("search");
const vizEl = document.getElementById("vizFilter");
const orderEl = document.getElementById("orderFilter");
const visibleEl = document.getElementById("visibleCount");
let species = [];

function text(row) {
  return [
    row.displayCommonName,
    row.commonName,
    row.checklistKoreanName,
    row.species,
    row.displayScientificName,
    row.scientificName,
    row.displayOrder,
    row.displayFamily,
    row.description,
  ].join(" ").toLowerCase();
}

function renderOptions() {
  const orders = [...new Set(species.map((row) => row.displayOrder || row.order).filter(Boolean))].sort();
  for (const order of orders) {
    const option = document.createElement("option");
    option.value = order;
    option.textContent = order;
    orderEl.appendChild(option);
  }
}

function renderStats() {
  document.getElementById("speciesCount").textContent = fmt.format(species.length);
  document.getElementById("vizCount").textContent = fmt.format(
    species.filter((row) => row.hasEnoughDataForVisualization === "yes").length
  );
  document.getElementById("obsCount").textContent = fmt.format(
    species.reduce((sum, row) => sum + Number(row.totalObservations || 0), 0)
  );
}

function speciesLink(row) {
  return `<a href="${row.speciesPage}">${row.commonName || row.species}</a>`;
}

function renderList() {
  const q = searchEl.value.trim().toLowerCase();
  const viz = vizEl.value;
  const order = orderEl.value;
  const filtered = species.filter((row) => {
    if (q && !text(row).includes(q)) return false;
    if (viz !== "all" && row.hasEnoughDataForVisualization !== viz) return false;
    if (order !== "all" && (row.displayOrder || row.order) !== order) return false;
    return true;
  });

  visibleEl.textContent = `${fmt.format(filtered.length)} shown`;
  listEl.innerHTML = filtered.map((row) => {
    const badge = row.hasEodData === "yes" && row.hasEnoughDataForVisualization === "yes"
      ? '<span class="badge good">Map available</span>'
      : row.hasEodData === "yes"
      ? '<span class="badge">EOD data</span>'
      : '<span class="badge">No EOD data</span>';
    const meta = [
      row.checklistKoreanName ? `Korean: ${row.checklistKoreanName}` : "",
      row.checklistSubspeciesCount ? `Subspecies: ${row.checklistSubspeciesCount}` : "",
      row.checklistGCS2026 ? `GCS: ${row.checklistGCS2026}` : "",
      row.checklistNCS2022 ? `NCS: ${row.checklistNCS2022}` : "",
      row.checklistBreedingStatus ? `Breeding: ${row.checklistBreedingStatus}` : "",
      row.checklistAbundanceCode ? `Abundance: ${row.checklistAbundanceCode}` : "",
    ].filter(Boolean).join(" · ");
    return `
      <article class="species-row">
        <div class="species-title">
          ${speciesLink(row)}
          <em>${row.displayScientificName || row.species}</em>
        </div>
        <div>
          <p class="species-desc">${row.description}</p>
          <p class="species-meta">${meta}</p>
        </div>
        <div>${badge}</div>
        <div class="count-cell">
          <b>${fmt.format(row.totalObservations || 0)}</b>
          ${row.hasEodData === "yes" ? "records" : "no EOD data"}
        </div>
      </article>
    `;
  }).join("");
}

async function init() {
  species = await fetch("data/species.json").then((res) => res.json());
  renderOptions();
  renderStats();
  renderList();
}

searchEl.addEventListener("input", renderList);
vizEl.addEventListener("change", renderList);
orderEl.addEventListener("change", renderList);
init();
