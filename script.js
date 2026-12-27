/* =====================================================
   BIKE SURFACE MONITOR
   Mapa GPS + zdarzenia + panel szczegółów + YouTube
===================================================== */

"use strict";

const rideSelect = document.getElementById("ride-select");
const rideSummary = document.getElementById("ride-summary");
const eventsList = document.getElementById("events-list");
const eventsCount = document.getElementById("events-count");
const eventDetails = document.getElementById("event-details");
const selectedEventLabel = document.getElementById("selected-event-label");
const videoContainer = document.getElementById("video-container");
const appMessage = document.getElementById("app-message");
const fitMapButton = document.getElementById("fit-map");

// Mapa Leaflet
const map = L.map("map").setView([52.4, 16.9], 13);

L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
}).addTo(map);

// Jedna grupa na wszystkie elementy danego przejazdu.
// Dzięki temu przy zmianie przejazdu można usunąć wszystko jednym poleceniem.
const rideLayer = L.featureGroup().addTo(map);

let currentRide = null;
let currentEvents = [];
let markerByEventId = new Map();

function showMessage(message = "") {
    appMessage.textContent = message;
}

function clearRideLayers() {
    rideLayer.clearLayers();
    markerByEventId.clear();
}

function setEmptyDetails(message) {
    eventDetails.replaceChildren();

    const placeholder = document.createElement("div");
    placeholder.className = "empty-state";
    placeholder.textContent = message;
    eventDetails.appendChild(placeholder);

    selectedEventLabel.textContent = "Nie wybrano zdarzenia";
    videoContainer.replaceChildren();

    const videoPlaceholder = document.createElement("div");
    videoPlaceholder.className = "video-placeholder";
    videoPlaceholder.textContent = "Nagranie pojawi się po wybraniu zdarzenia.";
    videoContainer.appendChild(videoPlaceholder);
}

// Bezpieczne tworzenie wiersza szczegółów – dane CSV nie są interpretowane jako HTML.
function addDetail(label, value) {
    if (value === null || value === undefined || value === "") {
        return;
    }

    const item = document.createElement("div");
    item.className = "detail-item";

    const labelElement = document.createElement("span");
    labelElement.textContent = label;

    const valueElement = document.createElement("strong");
    valueElement.textContent = String(value);

    item.append(labelElement, valueElement);
    eventDetails.appendChild(item);
}

function formatNumber(value, digits = 6) {
    const number = Number(value);
    return Number.isFinite(number) ? number.toFixed(digits) : "Brak danych";
}

// Pobranie listy przejazdów
async function loadRides() {
    showMessage("");

    try {
        const response = await fetch("data/rides.json");

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        const rides = await response.json();

        rideSelect.replaceChildren();

        const firstOption = document.createElement("option");
        firstOption.value = "";
        firstOption.textContent = "Wybierz przejazd";
        rideSelect.appendChild(firstOption);

        rides.forEach((ride) => {
            const option = document.createElement("option");
            option.value = ride.file;
            option.textContent = ride.name;
            rideSelect.appendChild(option);
        });

        rideSelect.disabled = rides.length === 0;

        if (rides.length === 0) {
            showMessage("Nie znaleziono żadnych przejazdów. Uruchom generator.py.");
        } else {
            // Automatycznie wczytaj pierwszy przejazd.
            rideSelect.value = rides[0].file;
            await loadRide(rides[0].file);
        }
    } catch (error) {
        console.error("Błąd pobierania listy przejazdów:", error);
        rideSelect.disabled = true;
        rideSelect.innerHTML = '<option value="">Nie udało się wczytać przejazdów</option>';
        showMessage("Nie udało się pobrać data/rides.json. Sprawdź, czy uruchamiasz stronę przez serwer HTTP.");
    }
}

// Wczytanie jednego przejazdu
async function loadRide(file) {
    if (!file) return;

    showMessage("Wczytywanie przejazdu...");
    clearRideLayers();
    currentRide = null;
    currentEvents = [];
    eventsList.replaceChildren();
    setEmptyDetails("Wybierz zdarzenie na mapie lub na liście.");

    try {
        const response = await fetch(`data/${encodeURIComponent(file)}`);

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        const ride = await response.json();
        currentRide = ride;
        currentEvents = Array.isArray(ride.defects) ? ride.defects : [];

        drawRoute(ride.route || []);
        drawEvents(currentEvents);
        renderEventsList(currentEvents);

        const locatedEvents = currentEvents.filter(hasValidCoordinates).length;
        rideSummary.textContent =
            `${(ride.route || []).length} punktów GPS · ${currentEvents.length} zdarzeń · ${locatedEvents} ze współrzędnymi`;

        eventsCount.textContent =
            `${currentEvents.length} zdarzeń · ${locatedEvents} na mapie`;

        fitMapButton.disabled = !rideLayer.getLayers().length;

        if (!ride.route || ride.route.length === 0) {
            showMessage("Przejazd nie zawiera prawidłowych punktów GPS.");
        } else {
            showMessage("");
        }

        // Po zmianie przejazdu dopasuj widok do całej trasy.
        fitMapToRide();
    } catch (error) {
        console.error("Błąd wczytywania przejazdu:", error);
        rideSummary.textContent = "Nie udało się wczytać przejazdu.";
        showMessage(`Błąd wczytywania ${file}. Sprawdź plik JSON.`);
    }
}

function isValidCoordinate(lat, lon) {
    const latitude = Number(lat);
    const longitude = Number(lon);

    return Number.isFinite(latitude) &&
        Number.isFinite(longitude) &&
        latitude >= -90 && latitude <= 90 &&
        longitude >= -180 && longitude <= 180 &&
        latitude !== 0 && longitude !== 0;
}

function hasValidCoordinates(event) {
    return event &&
        isValidCoordinate(event.lat, event.lon);
}

// Rysowanie trasy GPS
function drawRoute(points) {
    if (!Array.isArray(points) || points.length === 0) return;

    const validPoints = points
        .filter((point) =>
            Array.isArray(point) &&
            point.length >= 2 &&
            isValidCoordinate(point[0], point[1])
        )
        .map((point) => [Number(point[0]), Number(point[1])]);

    if (validPoints.length === 0) return;

    const route = L.polyline(validPoints, {
        color: "#2878d0",
        weight: 4,
        opacity: 0.9,
        lineJoin: "round"
    });

    rideLayer.addLayer(route);

    const start = L.circleMarker(validPoints[0], {
        radius: 7,
        color: "#ffffff",
        weight: 2,
        fillColor: "#16a36a",
        fillOpacity: 1
    }).bindPopup("Początek przejazdu");

    const end = L.circleMarker(validPoints[validPoints.length - 1], {
        radius: 7,
        color: "#ffffff",
        weight: 2,
        fillColor: "#27364d",
        fillOpacity: 1
    }).bindPopup("Koniec przejazdu");

    rideLayer.addLayer(start);
    rideLayer.addLayer(end);
}

// Rysowanie znaczników zdarzeń
function drawEvents(events) {
    events.forEach((event) => {
        if (!hasValidCoordinates(event)) return;

        const marker = L.circleMarker(
            [Number(event.lat), Number(event.lon)],
            {
                radius: 8,
                color: "#ffffff",
                weight: 2,
                fillColor: "#dc4545",
                fillOpacity: 1
            }
        );

        marker.bindTooltip(`Zdarzenie #${event.id}`);
        marker.on("click", () => showEvent(event));

        rideLayer.addLayer(marker);
        markerByEventId.set(String(event.id), marker);
    });
}

// Lista zdarzeń w panelu
function renderEventsList(events) {
    eventsList.replaceChildren();

    if (events.length === 0) {
        const empty = document.createElement("div");
        empty.className = "empty-state";
        empty.textContent = "W tym przejeździe nie zapisano żadnych zdarzeń.";
        eventsList.appendChild(empty);
        return;
    }

    events.forEach((event) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "event-row";
        button.dataset.eventId = String(event.id);

        const number = document.createElement("span");
        number.className = "event-number";
        number.textContent = `#${event.id}`;

        const text = document.createElement("span");
        text.className = "event-row-text";

        const title = document.createElement("strong");
        title.textContent = `Zdarzenie #${event.id}`;

        const time = document.createElement("small");
        time.textContent = event.timestamp || "Brak czasu";

        text.append(title, time);
        button.append(number, text);

        if (!hasValidCoordinates(event)) {
            const noLocation = document.createElement("span");
            noLocation.className = "event-no-location";
            noLocation.textContent = "Brak GPS";
            button.appendChild(noLocation);
        }

        button.addEventListener("click", () => showEvent(event));
        eventsList.appendChild(button);
    });
}

// Wyświetlenie szczegółów wybranego zdarzenia
function showEvent(event) {
    eventDetails.replaceChildren();

    selectedEventLabel.textContent = `Zdarzenie #${event.id}`;

    addDetail("Czas zdarzenia", event.timestamp);
    addDetail("Szerokość geograficzna", event.lat === null ? null : formatNumber(event.lat));
    addDetail("Długość geograficzna", event.lon === null ? null : formatNumber(event.lon));
    addDetail("Przyspieszenie pionowe", event.vertical_acc);
    addDetail("Roll", event.roll);
    addDetail("Pitch", event.pitch);
    addDetail("Plik źródłowy filmu", event.video);

    if (!hasValidCoordinates(event)) {
        const note = document.createElement("div");
        note.className = "empty-state";
        note.textContent = "To zdarzenie nie ma prawidłowych współrzędnych GPS, dlatego nie można umieścić go na mapie.";
        eventDetails.appendChild(note);
    } else {
        map.setView([Number(event.lat), Number(event.lon)], 18);
    }

    // Podświetlenie wybranego wiersza listy
    document.querySelectorAll(".event-row").forEach((row) => {
        row.classList.toggle("active", row.dataset.eventId === String(event.id));
    });

    // Otworzenie filmu przypisanego do zdarzenia
    playVideo(event.youtube_id, event.video);
}

// Osadzenie filmu YouTube
function playVideo(youtubeId, originalFilename) {
    videoContainer.replaceChildren();

    if (!youtubeId) {
        const placeholder = document.createElement("div");
        placeholder.className = "video-placeholder";
        placeholder.textContent = originalFilename
            ? `Brak przypisanego filmu YouTube. Plik źródłowy: ${originalFilename}. Dodaj jego link w pliku video_links.json i ponownie uruchom generator.py.`
            : "Do tego zdarzenia nie przypisano filmu.";
        videoContainer.appendChild(placeholder);
        return;
    }

    const iframe = document.createElement("iframe");
    iframe.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(youtubeId)}`;
    iframe.title = "Nagranie wybranego zdarzenia";
    iframe.loading = "lazy";
    iframe.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";
    iframe.referrerPolicy = "strict-origin-when-cross-origin";
    iframe.allowFullscreen = true;

    videoContainer.appendChild(iframe);
}

// Dopasowanie widoku mapy do wszystkich elementów przejazdu
function fitMapToRide() {
    if (rideLayer.getLayers().length > 0) {
        map.fitBounds(rideLayer.getBounds(), {
            padding: [25, 25],
            maxZoom: 17
        });
    }
}

// Zdarzenia interfejsu
rideSelect.addEventListener("change", () => {
    loadRide(rideSelect.value);
});

fitMapButton.addEventListener("click", fitMapToRide);

// Start
loadRides();
