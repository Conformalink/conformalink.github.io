const query = document.querySelector("#query");
const kind = document.querySelector("#kind");
const category = document.querySelector("#category");
const results = document.querySelector("#results");
const status = document.querySelector("#status");
const more = document.querySelector("#show-more");
const pageSize = 25;
const panel = document.querySelector("#record");

function element(tag, text = "") {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function link(text, href) {
  const node = element("a", text);
  node.href = href;
  return node;
}

const recordHash = ({ type, id }) => "#" + type.toLowerCase() + "/" + id;
const normalize = (text) => text.trim().toLowerCase().replace(/\s+/g, " ");

async function loadData(name) {
  const response = await fetch("./data/" + name + ".json");
  if (!response.ok) throw new Error("Unable to load " + name);
  return response.json();
}

function section(title) {
  const block = element("section");
  block.append(element("h3", title));
  return block;
}

function relationshipList(record, interactions, records) {
  const list = element("ul");
  for (const edge of interactions.filter((edge) => edge[record.type.toLowerCase()] === record.id)) {
    const drug = records.get("#drug/" + edge.drug);
    const protein = records.get("#protein/" + edge.protein);
    const item = element("li");
    const title = element("p");
    title.append(link(drug.name, recordHash(drug)), " · " + edge.relationship.toLowerCase() + " · ", link(protein.name, recordHash(protein)));
    const evidence = element("p", edge.detail + " ");
    evidence.className = "evidence";
    evidence.append(link(edge.sourceLabel, edge.source));
    item.append(title, evidence);
    list.append(item);
  }
  return list;
}

function liverSection(entry) {
  const block = section("Liver injury evidence");
  if (!entry) {
    block.append(element("p", "No LiverTox entry matched in this catalog."));
    return block;
  }
  const score = element("p", "LiverTox " + entry.category);
  score.className = "badge";
  const evidence = element("p", "Chapter updated " + entry.updated + " · ");
  evidence.className = "evidence";
  evidence.append(link("Read the LiverTox chapter", entry.source));
  block.append(score, element("p", entry.description), evidence);
  return block;
}

function structureSection(record, media) {
  const block = section("Structure & motion");
  if (media) {
    const figure = element("figure");
    const image = element("img");
    image.src = "../assets/structures/" + media.image + ".webp";
    image.alt = media.caption;
    image.width = 720;
    image.height = 480;
    const caption = element("figcaption", media.caption + " ");
    caption.append(link("PDB " + media.pdb, "https://www.rcsb.org/structure/" + media.pdb));
    figure.append(image, caption);
    block.append(figure);
  }
  const list = element("ul");
  for (const structure of record.structures) {
    const item = element("li");
    item.append(link(structure.label + " (" + structure.id + ")", structure.url ?? "https://www.rcsb.org/3d-view/" + structure.id));
    list.append(item);
  }
  block.append(list);
  if (record.structureDirectory) block.append(link("Browse all structures mapped by RCSB", record.structureDirectory));
  if (media?.simulation) {
    const motionLink = element("p");
    motionLink.append(link("View a published molecular dynamics simulation on GPCRmd", media.simulation));
    block.append(motionLink);
  }
  if (record.motion) {
    const details = element("details");
    const figure = element("figure");
    const image = element("img");
    image.alt = "An elastic-network illustration of CYP2D6 flexing around a folded shape";
    image.width = 480;
    image.height = 440;
    figure.append(image, element("figcaption", "Simplified spring model of folded CYP2D6. The motion is exaggerated for visibility."));
    details.addEventListener("toggle", () => {
      if (details.open) image.src = "../assets/cyp2d6-flex.gif";
      else image.removeAttribute("src");
    });
    details.append(element("summary", "Play flex animation"), figure);
    block.append(details);
  }
  return block;
}

function showRecord(record, interactions, records, liverTox, media, moveFocus) {
  const heading = element("h2", record?.name ?? "Select a record");
  heading.id = "record-title";
  heading.tabIndex = -1;
  panel.replaceChildren();
  panel.hidden = false;
  if (!record) {
    panel.append(heading, element("p", "Choose a drug or protein from the results to see its evidence."));
    return;
  }
  const label = element("p", record.type === "Protein" ? "Human protein · " + record.accession : "Drug");
  label.className = "secondary";
  const source = record.type === "Protein" ? "https://www.uniprot.org/uniprotkb/" + record.accession + "/entry" : record.source;
  panel.append(label, heading);
  if (record.withdrawn) panel.append(element("p", "Flagged as withdrawn in the Guide to Pharmacology."));
  const description = record.description || (record.type === "Protein" ? "No function summary in this UniProt release." : "No clinical-use summary in this Guide to Pharmacology record.");
  panel.append(element("p", description), link("Reference record", source));
  const relationships = section("Documented interactions");
  const documented = relationshipList(record, interactions, records);
  relationships.append(documented.childElementCount ? documented : element("p", "No human drug–protein relationships are mapped to this record in the local catalog."));
  panel.append(relationships);
  if (record.type === "Drug") panel.append(liverSection(liverTox[record.id]));
  if (record.structures?.length || media[record.accession]) panel.append(structureSection(record, media[record.accession]));
  if (moveFocus) heading.focus();
}

async function start() {
  const [drugs, proteins, interactions, liverTox, media] = await Promise.all(["approved-drugs", "human-proteins", "approved-interactions", "liver-tox", "protein-media"].map(loadData));
  const entries = [...drugs.map((drug) => ({...drug, type:"Drug"})), ...proteins.map((protein) => ({...protein, type:"Protein"}))];
  const searchFields = entries.map((record) => [record.name, record.accession ?? "", ...(record.aliases ?? [])].map(normalize));
  const counts = new Intl.NumberFormat("en");
  document.querySelector("#catalog-scope").textContent = counts.format(proteins.length) + " proteins · " + counts.format(drugs.length) + " drug records";
  let visibleCount = pageSize;
  const records = new Map(entries.map((record) => [recordHash(record), record]));
  for (const score of [...new Set(Object.values(liverTox).map((entry) => entry.category))].sort()) {
    category.add(new Option(score, score));
  }
  function renderResults() {
    const term = normalize(query.value);
    const ranked = [[], [], []];
    for (const [index, record] of entries.entries()) {
      if (kind.value && kind.value !== record.type) continue;
      if (category.value && (record.type !== "Drug" || liverTox[record.id]?.category !== category.value)) continue;
      const fields = searchFields[index];
      if (!term || fields.includes(term)) ranked[0].push(record);
      else if (fields.some((field) => field.startsWith(term))) ranked[1].push(record);
      else if (fields.some((field) => field.includes(term))) ranked[2].push(record);
    }
    const matching = ranked.flat();
    const visible = matching.slice(0, visibleCount);
    results.replaceChildren(...visible.map((record) => {
      const item = element("li");
      const anchor = link(record.name, recordHash(record));
      anchor.className = "result-link";
      anchor.append(element("span", record.type));
      if (window.location.hash === recordHash(record)) anchor.setAttribute("aria-current", "true");
      item.append(anchor);
      return item;
    }));
    more.hidden = visible.length >= matching.length;
    status.textContent = matching.length ? "Showing " + counts.format(visible.length) + " of " + counts.format(matching.length) : "No matches. Try another name or clear the filters.";
  }
  function renderSelection(moveFocus = false) {
    renderResults();
    showRecord(records.get(window.location.hash), interactions, records, liverTox, media, moveFocus);
  }
  const filters = document.querySelector("#filters");
  filters.addEventListener("submit", (event) => {
    event.preventDefault();
    results.querySelector("a")?.click();
  });
  function resetResults() {
    visibleCount = pageSize;
    renderResults();
  }
  query.addEventListener("input", resetResults);
  category.addEventListener("change", () => {
    if (category.value) kind.value = "Drug";
    resetResults();
  });
  kind.addEventListener("change", () => {
    if (kind.value === "Protein") category.value = "";
    resetResults();
  });
  more.addEventListener("click", () => {
    const firstNew = results.childElementCount;
    visibleCount += pageSize;
    renderResults();
    results.children[firstNew]?.querySelector("a")?.focus();
  });
  window.addEventListener("hashchange", () => renderSelection(true));
  document.querySelector(".explorer-grid").addEventListener("click", (event) => {
    if (event.target.closest('a[href^="#"]')?.hash === window.location.hash) {
      document.querySelector("#record-title").focus();
    }
  });
  filters.hidden = false;
  if (!window.location.hash) history.replaceState(null, "", "#drug/dextromethorphan");
  renderSelection();
}

start().catch(() => {
  status.textContent = "The catalog could not be loaded. Reload the page to try again.";
});
