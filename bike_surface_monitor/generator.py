#!/usr/bin/env python3
# -*- coding: utf-8 -*-

"""
Bike Surface Monitor – generator danych JSON.

Odczytuje foldery z plikami GPS.csv i ZDARZENIA.csv,
a następnie tworzy:
    data/rides.json
    data/ride_<nazwa>.json

Nie wykrywa dziur. Korzysta z gotowych zdarzeń zapisanych w CSV.
Nie wymaga pandas ani dodatkowych bibliotek.
"""

from __future__ import annotations

import csv
import json
import re
from datetime import datetime
from pathlib import Path
from urllib.parse import urlparse, parse_qs


ROOT = Path(__file__).resolve().parent
SOURCE_DIR = ROOT / "source_data"
OUTPUT_DIR = ROOT / "data"
VIDEO_LINKS_FILE = ROOT / "video_links.json"


def read_csv(path: Path) -> list[dict]:
    """Odczytuje CSV z separatorem wykrytym przez csv.Sniffer."""
    if not path.exists():
        raise FileNotFoundError(f"Nie znaleziono pliku: {path}")

    with path.open("r", encoding="utf-8-sig", newline="") as file:
        sample = file.read(4096)
        file.seek(0)

        try:
            dialect = csv.Sniffer().sniff(sample, delimiters=",;\t")
        except csv.Error:
            dialect = csv.excel

        reader = csv.DictReader(file, dialect=dialect)
        if not reader.fieldnames:
            raise ValueError(f"Plik nie ma nagłówka: {path}")

        return [
            {str(key).strip(): (value.strip() if isinstance(value, str) else value)
             for key, value in row.items()}
            for row in reader
        ]


def parse_number(value):
    """Konwertuje wartość CSV na float; puste lub błędne wartości zwraca jako None."""
    if value is None:
        return None

    text = str(value).strip()
    if not text:
        return None

    # Obsługa polskiego zapisu dziesiętnego.
    text = text.replace(",", ".")

    try:
        number = float(text)
    except ValueError:
        return None

    return number if number == number and abs(number) != float("inf") else None


def valid_coordinates(lat, lon) -> bool:
    return (
        lat is not None and lon is not None
        and -90 <= lat <= 90
        and -180 <= lon <= 180
        and lat != 0 and lon != 0
    )


def safe_slug(name: str) -> str:
    """Tworzy bezpieczną nazwę pliku JSON."""
    slug = name.lower().strip()
    slug = re.sub(r"[^a-z0-9_-]+", "_", slug)
    slug = re.sub(r"_+", "_", slug).strip("_")
    return slug or "przejazd"


def load_video_links() -> dict:
    """
    Odczytuje mapowanie:
    {
      "nazwa_pliku.mp4": "https://youtu.be/ID_FILMU"
    }
    """
    if not VIDEO_LINKS_FILE.exists():
        return {}

    with VIDEO_LINKS_FILE.open("r", encoding="utf-8") as file:
        data = json.load(file)

    if not isinstance(data, dict):
        raise ValueError("video_links.json musi zawierać obiekt JSON.")

    return data


def extract_youtube_id(value):
    """Akceptuje pełny URL YouTube, youtu.be albo samo ID filmu."""
    if not value:
        return None

    text = str(value).strip()
    if not text:
        return None

    if "://" not in text and re.fullmatch(r"[A-Za-z0-9_-]{11}", text):
        return text

    try:
        parsed = urlparse(text)
        host = parsed.netloc.lower().replace("www.", "")
        video_id = None

        if host == "youtu.be":
            video_id = parsed.path.strip("/").split("/")[0]
        elif host in {"youtube.com", "m.youtube.com", "youtube-nocookie.com"}:
            if parsed.path == "/watch":
                video_id = parse_qs(parsed.query).get("v", [None])[0]
            else:
                parts = [part for part in parsed.path.split("/") if part]
                if len(parts) >= 2 and parts[0] in {"embed", "shorts", "live"}:
                    video_id = parts[1]

        if video_id and re.fullmatch(r"[A-Za-z0-9_-]{11}", video_id):
            return video_id
    except Exception:
        pass

    return None


def find_ride_folders() -> list[Path]:
    """Znajduje foldery zawierające oba wymagane pliki CSV."""
    folders = []

    if not SOURCE_DIR.exists():
        SOURCE_DIR.mkdir(parents=True, exist_ok=True)

    for folder in sorted(path for path in SOURCE_DIR.iterdir() if path.is_dir()):
        if (folder / "GPS.csv").exists() and (folder / "ZDARZENIA.csv").exists():
            folders.append(folder)

    # Pozwala również trzymać pojedynczy zestaw CSV bezpośrednio w source_data.
    if (SOURCE_DIR / "GPS.csv").exists() and (SOURCE_DIR / "ZDARZENIA.csv").exists():
        folders.append(SOURCE_DIR)

    return folders


def build_ride(folder: Path, video_links: dict) -> tuple[dict, dict]:
    gps_rows = read_csv(folder / "GPS.csv")
    event_rows = read_csv(folder / "ZDARZENIA.csv")

    # GPS: wymagane kolumny Timestamp, Lat, Lon.
    route_records = []
    for row in gps_rows:
        lat = parse_number(row.get("Lat"))
        lon = parse_number(row.get("Lon"))

        if not valid_coordinates(lat, lon):
            continue

        route_records.append({
            "timestamp": row.get("Timestamp") or None,
            "lat": lat,
            "lon": lon,
            "satellites": parse_number(row.get("Satellites")),
            "altitude": parse_number(row.get("Altitude")),
        })

    # Sortowanie po znaczniku czasu, jeśli timestamp jest poprawny.
    route_records.sort(key=lambda item: item["timestamp"] or "")

    # Frontend Leaflet używa tablic [latitude, longitude].
    route = [[point["lat"], point["lon"]] for point in route_records]

    # Zdarzenia: kolumny zgodne z przesłanym plikiem.
    defects = []
    for index, row in enumerate(event_rows, start=1):
        lat = parse_number(row.get("GPS_Lat"))
        lon = parse_number(row.get("GPS_Lon"))

        if not valid_coordinates(lat, lon):
            lat = None
            lon = None

        video_filename = row.get("Video") or None
        video_value = video_links.get(video_filename) if video_filename else None

        defects.append({
            "id": index,
            "timestamp": row.get("Timestamp") or None,
            "lat": lat,
            "lon": lon,
            "vertical_acc": parse_number(row.get("VerticalAcc")),
            "roll": parse_number(row.get("Roll")),
            "pitch": parse_number(row.get("Pitch")),
            "video": video_filename,
            "youtube_id": extract_youtube_id(video_value),
        })

    folder_name = "przejazd" if folder == SOURCE_DIR else folder.name
    slug = safe_slug(folder_name)
    output_filename = f"ride_{slug}.json"

    # Nazwa prezentowana w selektorze.
    ride_name = folder_name.replace("_", " ")

    ride_data = {
        "name": ride_name,
        "source_folder": folder_name,
        "gps_count": len(route),
        "event_count": len(defects),
        "events_with_coordinates": sum(1 for event in defects if event["lat"] is not None),
        "route": route,
        "defects": defects,
    }

    summary = {
        "name": ride_name,
        "file": output_filename,
        "gps_count": len(route),
        "event_count": len(defects),
    }

    return ride_data, summary


def main():
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    video_links = load_video_links()
    folders = find_ride_folders()

    if not folders:
        raise SystemExit(
            "Nie znaleziono folderów z GPS.csv i ZDARZENIA.csv w source_data."
        )

    rides_summary = []
    generated_files = []

    for folder in folders:
        ride_data, summary = build_ride(folder, video_links)
        output_path = OUTPUT_DIR / summary["file"]

        with output_path.open("w", encoding="utf-8") as file:
            json.dump(ride_data, file, ensure_ascii=False, indent=2)

        rides_summary.append(summary)
        generated_files.append(output_path.name)

        print(
            f"[OK] {summary['name']}: "
            f"{summary['gps_count']} punktów GPS, "
            f"{summary['event_count']} zdarzeń"
        )

    with (OUTPUT_DIR / "rides.json").open("w", encoding="utf-8") as file:
        json.dump(rides_summary, file, ensure_ascii=False, indent=2)

    # Usuń wygenerowane wcześniej mapy JSON, których nie ma już w źródłach.
    keep = set(generated_files)
    for old_file in OUTPUT_DIR.glob("ride_*.json"):
        if old_file.name not in keep:
            old_file.unlink()

    print()
    print(f"Zakończono. Wygenerowano {len(rides_summary)} przejazdów.")
    print(f"Pliki zapisano w: {OUTPUT_DIR}")


if __name__ == "__main__":
    main()
