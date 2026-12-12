"""Generate static catalog snapshots from the source files in DATA-SOURCES.md."""
import csv
import json
import re
import sys
from collections import defaultdict
from html import unescape
from pathlib import Path

source = Path(sys.argv[1])
dest = Path(__file__).resolve().parents[1] / "app" / "data"

def table(name, *, delimiter=",", skip=0):
    with (source / name).open(encoding="utf-8-sig", newline="") as stream:
        for _ in range(skip):
            next(stream)
        return list(csv.DictReader(stream, delimiter=delimiter))

def plain(text):
    return " ".join(unescape(re.sub(r"<[^>]*>", "", text or "")).split())

def summary(text):
    text = re.sub(r"\s*\{ECO:[^}]*\}", "", text)
    text = plain(re.sub(r"^FUNCTION:\s*", "", text))
    text = re.split(r";\s*FUNCTION:", text, maxsplit=1)[0].strip()
    if len(text) > 550:
        return text[:550].rsplit(" ", 1)[0] + "…"
    return text

def json_file(name):
    return json.loads((dest / name).read_text())

def save(name, value):
    (dest / name).write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")) + "\n")

curated_proteins = {row["accession"]: row for row in json_file("proteins.json")}
genes = defaultdict(set)
proteins = []
for row in table("human.tsv", delimiter="\t"):
    accession = row["Entry"]
    gene = row["Gene Names (primary)"]
    full_name = row["Protein names"].split(" (", 1)[0]
    existing = curated_proteins.get(accession, {})
    key = existing.get("id", accession.lower())
    if gene:
        genes[gene.casefold()].add(key)
    record = {"id": key, "name": gene or full_name, "accession": accession, "aliases": [full_name, *row["Gene Names (synonym)"].split()]}
    function = summary(row["Function [CC]"])
    if function:
        record["description"] = function
    pdb = [item for item in row["PDB"].split(";") if re.fullmatch(r"[0-9][A-Za-z0-9]{3}", item)]
    record["structures"] = [{"id": item, "label": "PDB structure"} for item in pdb[:4]]
    if row["AlphaFoldDB"].split(";")[0] == accession:
        record["structures"].append({"id": "AF_AF" + accession + "F1", "label": "AlphaFold prediction", "url": "https://alphafold.ebi.ac.uk/entry/" + accession})
    if pdb:
        record["structureDirectory"] = "https://www.rcsb.org/uniprot/" + accession
    if existing:
        record["aliases"] = list(dict.fromkeys([*record["aliases"], *existing.get("aliases", [])]))
        structures = {item["id"]: item for item in existing.get("structures", [])}
        for item in record["structures"]:
            structures.setdefault(item["id"], item)
        record["structures"] = list(structures.values())
        record.update({field: value for field, value in existing.items() if field not in {"aliases", "structures"}})
    proteins.append(record)

primary = {(row["Ligand ID"], row["Target ID"]) for row in table("primary.csv", skip=1) if row["Target Species"] == "Human"}
details = table("approved_drug_detailed_interactions.csv", skip=1)
clinical = {row["Ligand ID"]: plain(row["Clinical Use Comment"]) for row in details if row["Clinical Use Comment"]}
curated_drugs = {row["id"]: row for row in json_file("drugs.json")}
curated_ligands = {"6953":"dextromethorphan", "5239":"acetaminophen", "407":"caffeine"}
drugs = {}
for row in table("ligands.csv", skip=1):
    if row["Approved"].casefold() != "yes":
        continue
    ligand = row["Ligand ID"]
    key = curated_ligands.get(ligand, "gtop-" + ligand)
    aliases = [plain(alias) for alias in row["Synonyms"].split("|") if plain(alias)]
    existing = curated_drugs.get(key, {})
    citation = "https://www.guidetopharmacology.org/GRAC/LigandDisplayForward?ligandId=" + ligand
    drug = {"id": key, "name": plain(row["Name"]), "aliases": list(dict.fromkeys([*aliases, *existing.get("aliases", [])])), "description": clinical.get(ligand, ""), "source": citation}
    drug.update({field: value for field, value in existing.items() if field != "aliases"})
    if row["Withdrawn"].casefold() == "yes":
        drug["withdrawn"] = True
    drugs[ligand] = drug

edges = {(edge["drug"], edge["protein"]): edge for edge in json_file("interactions.json")}
for row in details:
    ligand, target = row["Ligand ID"], row["Target ID"]
    matches = genes[row["Target Gene Name"].strip().casefold()]
    if row["Target Species"] != "Human" or len(matches) != 1 or ligand not in drugs or not target or target == "0":
        continue
    drug = drugs[ligand]["id"]
    protein = next(iter(matches))
    is_primary = (ligand, target) in primary
    key = (drug, protein)
    if key in edges and (not is_primary or edges[key]["relationship"] != "Has documented association with"):
        continue
    edges[key] = {"drug": drug, "protein": protein, "relationship": "Has primary target" if is_primary else "Has documented association with", "detail": "Guide to Pharmacology target: " + plain(row["Target"]) + ".", "source": "https://www.guidetopharmacology.org/GRAC/ObjectDisplayForward?objectId=" + target, "sourceLabel": "Guide to Pharmacology"}
assert len({row["id"] for row in proteins}) == len(proteins)
assert len({row["id"] for row in drugs.values()}) == len(drugs)
assert {drug for drug, _ in edges} <= {row["id"] for row in drugs.values()}
assert {protein for _, protein in edges} <= {row["id"] for row in proteins}
save("human-proteins.json", sorted(proteins, key=lambda row: (row["name"].casefold(), row["accession"])))
save("approved-drugs.json", sorted(drugs.values(), key=lambda row: row["name"].casefold()))
save("approved-interactions.json", sorted(edges.values(), key=lambda row: (row["drug"], row["protein"])))
