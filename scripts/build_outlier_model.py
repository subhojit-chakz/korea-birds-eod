import csv
import json
import math
from collections import Counter, defaultdict
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
EOD_DIR = ROOT / "data" / "eod"
SUMMARY_CSV = EOD_DIR / "outputs" / "kr_species_observation_summary.csv"
OBS_PATH = EOD_DIR / "observations" / "0003756-260806074905277.csv"
OUT_PATH = ROOT / "site" / "data" / "outlier_model.json"


def as_int(value, default=0):
    try:
        return int(float(value))
    except (TypeError, ValueError):
        return default


def as_float(value):
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def month_window(month):
    return [((month - 2) % 12) + 1, month, (month % 12) + 1]


def read_species():
    species = {}
    with SUMMARY_CSV.open("r", encoding="utf-8-sig", newline="") as f:
        for row in csv.DictReader(f):
            site_key = row.get("siteSpeciesKey") or row.get("speciesKey")
            species_key = row.get("speciesKey")
            if not site_key:
                continue
            species[site_key] = {
                "key": site_key,
                "speciesKey": species_key,
                "label": row.get("displayCommonName") or row.get("commonName") or row.get("species") or site_key,
                "scientific": row.get("displayScientificName") or row.get("species") or row.get("scientificName") or "",
                "total": as_int(row.get("totalObservations")),
                "first": row.get("firstObservationDate") or "",
                "last": row.get("lastObservationDate") or "",
                "hasEodData": row.get("hasEodData") == "yes",
            }
    return species


def build_model(species):
    by_species_key = {
        row["speciesKey"]: site_key
        for site_key, row in species.items()
        if row.get("speciesKey")
    }
    province_counts = Counter()
    month_counts = Counter()
    province_month_counts = Counter()
    species_month = defaultdict(Counter)
    species_province = defaultdict(Counter)
    species_province_month = defaultdict(Counter)
    species_locations = defaultdict(lambda: defaultdict(lambda: {"count": 0, "months": Counter()}))
    hotspot_locations = defaultdict(lambda: {"count": 0, "months": Counter()})
    province_lat_lng = defaultdict(lambda: [0.0, 0.0, 0])
    total = 0

    with OBS_PATH.open("r", encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f, delimiter="\t")
        for row in reader:
            site_key = by_species_key.get(row.get("speciesKey"))
            if not site_key:
                continue
            province = (row.get("stateProvince") or "Unknown").strip() or "Unknown"
            month = as_int(row.get("month"))
            if not month:
                continue

            total += 1
            province_counts[province] += 1
            month_counts[month] += 1
            province_month_counts[(province, month)] += 1
            species_month[site_key][month] += 1
            species_province[site_key][province] += 1
            species_province_month[site_key][(province, month)] += 1

            lat = as_float(row.get("decimalLatitude"))
            lng = as_float(row.get("decimalLongitude"))
            if lat is None or lng is None:
                continue

            province_lat_lng[province][0] += lat
            province_lat_lng[province][1] += lng
            province_lat_lng[province][2] += 1

            locality = (row.get("locality") or province).strip() or province
            lat_bin = round(lat, 2)
            lng_bin = round(lng, 2)
            loc_key = (province, locality, lat_bin, lng_bin)
            species_locations[site_key][loc_key]["count"] += 1
            species_locations[site_key][loc_key]["months"][month] += 1
            hotspot_locations[loc_key]["count"] += 1
            hotspot_locations[loc_key]["months"][month] += 1

    provinces = sorted(province_counts)
    province_centers = {
        province: [round(values[0] / values[2], 4), round(values[1] / values[2], 4)]
        for province, values in province_lat_lng.items()
        if values[2]
    }

    def compact_locations(counter, limit):
        rows = []
        for (province, locality, lat, lng), value in counter.items():
            rows.append(
                {
                    "p": province,
                    "n": locality[:80],
                    "lat": lat,
                    "lng": lng,
                    "c": value["count"],
                    "m": [value["months"].get(month, 0) for month in range(1, 13)],
                }
            )
        rows.sort(key=lambda item: item["c"], reverse=True)
        return rows[:limit]

    out_species = []
    for site_key, row in sorted(species.items(), key=lambda item: item[1]["label"]):
        months = [species_month[site_key].get(month, 0) for month in range(1, 13)]
        provinces_for_species = {
            province: species_province[site_key][province]
            for province in provinces
            if species_province[site_key][province]
        }
        cells = {
            f"{province}|{month}": count
            for (province, month), count in species_province_month[site_key].items()
        }
        out_species.append(
            {
                **row,
                "months": months,
                "provinces": provinces_for_species,
                "cells": cells,
                "locations": compact_locations(species_locations[site_key], 300),
            }
        )

    province_totals = {province: province_counts[province] for province in provinces}
    month_totals = [month_counts.get(month, 0) for month in range(1, 13)]
    province_month_totals = {
        f"{province}|{month}": province_month_counts[(province, month)]
        for province in provinces
        for month in range(1, 13)
        if province_month_counts[(province, month)]
    }

    return {
        "version": 1,
        "method": {
            "label": "Empirical historical support",
            "description": (
                "Normal probability is a calibrated score from EOD presence records, combining "
                "species evidence in the selected month window, province, and province-month cell. "
                "It is not an absence-corrected eBird Status model."
            ),
            "windowMonths": 3,
            "generatedFrom": str(OBS_PATH.relative_to(ROOT)).replace("\\", "/"),
        },
        "totals": {
            "records": total,
            "provinces": province_totals,
            "months": month_totals,
            "provinceMonths": province_month_totals,
        },
        "provinces": provinces,
        "provinceCenters": province_centers,
        "hotspots": compact_locations(hotspot_locations, 2500),
        "species": out_species,
    }


def main():
    species = read_species()
    model = build_model(species)
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    with OUT_PATH.open("w", encoding="utf-8", newline="\n") as f:
        json.dump(model, f, ensure_ascii=False, separators=(",", ":"))
    size_kb = math.ceil(OUT_PATH.stat().st_size / 1024)
    print(f"Wrote {len(model['species'])} species to {OUT_PATH} ({size_kb} KB)")


if __name__ == "__main__":
    main()
