"use strict";
// All prices are rough planning estimates in INR. Users can edit every value.
const CATEGORIES = {
  budget: { label: "Budget", local: 300, activity: 200,
    stay: [["Dormitory bed", 500, 1], ["Guest house room", 900, 2], ["Budget hotel room", 1400, 2]],
    food: [["Street food and dhaba", 300], ["Local restaurants", 500]] },
  medium: { label: "Medium", local: 800, activity: 600,
    stay: [["3-star hotel room", 2800, 2], ["Homestay", 2200, 2], ["Boutique hotel room", 4000, 2]],
    food: [["Local restaurants", 700], ["Mid-range dining", 1200]] },
  luxury: { label: "Luxury", local: 2500, activity: 2000,
    stay: [["5-star hotel room", 9000, 2], ["Resort room", 12000, 2], ["Heritage property room", 15000, 2]],
    food: [["Fine dining", 3000], ["Hotel dining", 4500]] }
};
// Train classes are listed in every category.
const TRAINS = [
  { name: "Train (2S Second Sitting)", rate: 0.4, speed: 55, comfort: 3, perVehicle: 0 },
  { name: "Train (SL Sleeper)", rate: 0.6, speed: 55, comfort: 4, perVehicle: 0 },
  { name: "Train (CC AC Chair Car)", rate: 1.5, speed: 65, comfort: 6, perVehicle: 0 },
  { name: "Train (3E AC 3 Economy)", rate: 1.4, speed: 60, comfort: 5.5, perVehicle: 0 },
  { name: "Train (3A AC 3 Tier)", rate: 1.6, speed: 60, comfort: 6, perVehicle: 0 },
  { name: "Train (2A AC 2 Tier)", rate: 2.3, speed: 60, comfort: 7, perVehicle: 0 },
  { name: "Train (1A AC First Class)", rate: 4, speed: 60, comfort: 8, perVehicle: 0 },
  { name: "Train (EC Executive Chair Car)", rate: 3, speed: 65, comfort: 8, perVehicle: 0 }
];
// rate: Rs per km; perVehicle: seats per vehicle (0 = priced per person)
const TRANSPORT = {
  budget: [
    { name: "Bus (non-AC / AC seater)", rate: 1.5, speed: 40, comfort: 3, perVehicle: 0 },
    { name: "Own bike (fuel)", rate: 2.5, speed: 40, comfort: 2, perVehicle: 2 }],
  medium: [
    { name: "AC sleeper bus", rate: 2.5, speed: 45, comfort: 5, perVehicle: 0 },
    { name: "Own car (fuel and toll)", rate: 9, speed: 50, comfort: 7, perVehicle: 4 },
    { name: "Cab (sedan)", rate: 15, speed: 50, comfort: 7, perVehicle: 4 },
    { name: "Flight (economy)", rate: 6, speed: 350, comfort: 7, perVehicle: 0, min: 3500 }],
  luxury: [
    { name: "Premium SUV with driver", rate: 24, speed: 50, comfort: 9, perVehicle: 6 },
    { name: "Flight (flexible economy)", rate: 9, speed: 350, comfort: 8, perVehicle: 0, min: 6000 },
    { name: "Flight (business)", rate: 20, speed: 350, comfort: 10, perVehicle: 0, min: 12000 }]
};
const $ = id => document.getElementById(id);
const rs = n => "Rs " + Math.round(n).toLocaleString("en-IN");
const num = id => Math.max(0, Number($(id).value) || 0);
const state = { category: "budget", stops: [], km: 0, transport: null, stay: 0, food: 0, edited: {}, routeId: 0 };

const map = L.map("map").setView([22.5, 80], 4);
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: "&copy; OpenStreetMap contributors" }).addTo(map);
const layer = L.layerGroup().addTo(map);

async function getJson(url, options) {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error((data && data.error) || "Request failed (" + res.status + ")");
  return data;
}
async function geocode(place) {
  const list = await getJson("https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=in&q=" + encodeURIComponent(place));
  if (!list.length) throw new Error("Place not found: " + place);
  return { name: place, lat: +list[0].lat, lng: +list[0].lon };
}
function straightKm() {
  return state.stops.slice(1).reduce((sum, p, i) => sum + map.distance(state.stops[i], p) / 1000, 0);
}
async function drawRoute() {
  const id = ++state.routeId;
  layer.clearLayers();
  state.stops.forEach((p, i) => L.circleMarker(p, { radius: 8, color: "#0f6b55", fillOpacity: .9 })
    .bindTooltip((i + 1) + ". " + escapeHtml(p.name)).addTo(layer));
  renderStops();
  state.km = 0;
  let note = "Add at least two stops.";
  if (state.stops.length > 1) {
    let line = state.stops.map(p => [p.lat, p.lng]);
    try {
      const coords = state.stops.map(p => p.lng + "," + p.lat).join(";");
      const data = await getJson("https://router.project-osrm.org/route/v1/driving/" + coords + "?overview=full&geometries=geojson");
      if (id !== state.routeId) return;
      state.km = data.routes[0].distance / 1000;
      line = data.routes[0].geometry.coordinates.map(c => [c[1], c[0]]);
      note = "Road distance: " + Math.round(state.km) + " km (one way)";
    } catch (e) {
      if (id !== state.routeId) return;
      state.km = straightKm() * 1.25;
      note = "Routing unavailable. Approximate distance: " + Math.round(state.km) + " km";
    }
    const path = L.polyline(line, { color: "#e4572e", weight: 4 }).addTo(layer);
    map.fitBounds(path.getBounds(), { padding: [25, 25] });
  }
  $("routeInfo").textContent = note;
  renderOptions();
}
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
}
function renderStops() {
  $("stops").innerHTML = "";
  state.stops.forEach((p, i) => {
    const li = document.createElement("li");
    li.textContent = p.name + " ";
    [["Up", -1], ["Down", 1], ["Remove", 0]].forEach(([text, move]) => {
      const j = i + move;
      if (move && (j < 0 || j >= state.stops.length)) return;
      const b = document.createElement("button");
      b.textContent = text;
      b.onclick = () => {
        if (move) [state.stops[i], state.stops[j]] = [state.stops[j], state.stops[i]];
        else state.stops.splice(i, 1);
        drawRoute();
      };
      li.appendChild(b);
    });
    $("stops").appendChild(li);
  });
}

const price = (key, fallback) => key in state.edited ? state.edited[key] : fallback;
function transportList() {
  const people = Math.max(1, num("people"));
  const items = TRANSPORT[state.category].concat(TRAINS).map(t => {
    const rate = price("t:" + t.name, t.rate);
    const units = t.perVehicle ? Math.ceil(people / t.perVehicle) : people;
    const oneWay = state.km ? Math.max(rate * state.km, t.min || 0) * units : 0;
    const hours = state.km / t.speed + (t.speed > 200 ? 3 : 0);
    return { ...t, rate, oneWay, hours };
  });
  const low = Math.min(...items.map(t => t.oneWay)) || 1;
  const fast = Math.min(...items.map(t => t.hours)) || 1;
  items.forEach(t => t.score = num("pCost") * (t.oneWay ? low / t.oneWay : 1) +
    num("pTime") * (t.hours ? fast / t.hours : 1) + num("pComfort") * t.comfort / 10);
  // Options that suit the category's comfort level come first; all others stay selectable below.
  const minComfort = { budget: 0, medium: 5, luxury: 8 }[state.category];
  const fits = t => t.comfort >= minComfort ? 1 : 0;
  return items.sort((a, b) => fits(b) - fits(a) || b.score - a.score);
}
function optionRow(box, group, checked, title, detail, key, value, onPick) {
  const row = document.createElement("div");
  row.className = "opt";
  row.innerHTML = '<input type="radio" name="' + group + '"' + (checked ? " checked" : "") + '><span>' +
    escapeHtml(title) + "<small>" + escapeHtml(detail) + '</small></span><input type="number" min="0" step="any" value="' + value + '">';
  const [radio, input] = row.querySelectorAll("input");
  radio.onchange = () => { onPick(); renderCost(); };
  input.onchange = () => { state.edited[key] = Math.max(0, Number(input.value) || 0); renderOptions(); };
  box.appendChild(row);
}
function renderOptions() {
  const c = CATEGORIES[state.category];
  const list = transportList();
  $("transport").innerHTML = $("stay").innerHTML = $("food").innerHTML = "";
  list.forEach(t => {
    const picked = state.transport ? state.transport === t.name : t === list[0];
    const detail = state.km ? rs(t.oneWay) + " one way, about " + t.hours.toFixed(1) + " h. Box: Rs per km" : "Box: Rs per km";
    optionRow($("transport"), "transport", picked, t.name, detail, "t:" + t.name, t.rate, () => state.transport = t.name);
  });
  c.stay.forEach((s, i) => optionRow($("stay"), "stay", state.stay === i, s[0], "Per night, sleeps " + s[2],
    "s:" + s[0], price("s:" + s[0], s[1]), () => state.stay = i));
  c.food.forEach((f, i) => optionRow($("food"), "food", state.food === i, f[0], "Per person per day",
    "f:" + state.category + f[0], price("f:" + state.category + f[0], f[1]), () => state.food = i));
  renderCost();
}
function calculate() {
  const c = CATEGORIES[state.category];
  const people = Math.max(1, num("people")), days = Math.max(1, num("days"));
  const list = transportList();
  const t = list.find(x => x.name === state.transport) || list[0];
  const s = c.stay[state.stay], f = c.food[state.food];
  const nights = days - 1, rooms = Math.ceil(people / s[2]);
  const rows = [
    ["Transport: " + t.name, t.oneWay * ($("roundTrip").checked ? 2 : 1)],
    ["Stay: " + s[0] + " x " + rooms + ", " + nights + " night(s)", price("s:" + s[0], s[1]) * rooms * nights],
    ["Food: " + f[0], price("f:" + state.category + f[0], f[1]) * people * days],
    ["Local travel", num("local") * days],
    ["Activities", num("activity") * people * days]];
  const sub = rows.reduce((a, r) => a + r[1], 0);
  rows.push(["Buffer", sub * num("buffer") / 100]);
  const total = sub + rows[rows.length - 1][1];
  return { rows, total, perPerson: total / people, transport: t.name, stay: s[0], food: f[0], people, days };
}
function renderCost() {
  const r = calculate();
  $("cost").innerHTML = r.rows.map(x => "<tr><td>" + escapeHtml(x[0]) + "</td><td>" + rs(x[1]) + "</td></tr>").join("") +
    '<tr class="total"><td>Total</td><td>' + rs(r.total) + "</td></tr><tr><td>Per person</td><td>" + rs(r.perPerson) + "</td></tr>" +
    (state.km ? "" : "<tr><td colspan='2'>Create a route to include transport cost.</td></tr>");
}
function setCategory(key) {
  Object.assign(state, { category: key, transport: null, stay: 0, food: 0 });
  $("local").value = CATEGORIES[key].local;
  $("activity").value = CATEGORIES[key].activity;
  [...$("category").children].forEach(b => b.classList.toggle("on", b.dataset.key === key));
  renderOptions();
}
async function busy(button, task) {
  button.disabled = true;
  try { await task(); } catch (e) { alert(e.message); }
  button.disabled = false;
}
function localPlan() {
  const r = calculate();
  const names = state.stops.map(p => p.name).join(" > ") || $("from").value + " > " + $("to").value;
  const lines = ["Route: " + names, "Travel by: " + r.transport, "Stay: " + r.stay, "Food: " + r.food, ""];
  for (let d = 1; d <= r.days; d++) {
    lines.push("Day " + d + ": " + (d === 1 ? "Travel, check in and explore nearby." :
      d === r.days ? "Light sightseeing, check out and return." : "Main sights in the morning, local market and food in the evening."));
  }
  lines.push("", "Estimated total: " + rs(r.total));
  return lines.join("\n");
}

Object.entries(CATEGORIES).forEach(([key, c]) => {
  const b = document.createElement("button");
  b.textContent = c.label;
  b.dataset.key = key;
  b.onclick = () => setCategory(key);
  $("category").appendChild(b);
});
$("suggest").onclick = e => busy(e.target, async () => {
  const from = $("from").value.trim(), to = $("to").value.trim();
  if (!from || !to) throw new Error("Enter both From and To.");
  const a = await geocode(from);
  await new Promise(done => setTimeout(done, 1100)); // Nominatim allows 1 request per second
  state.stops = [a, await geocode(to)];
  state.transport = null;
  await drawRoute();
});
map.on("click", e => {
  if (!$("manual").checked) return;
  state.stops.push({ name: "Stop " + e.latlng.lat.toFixed(3) + ", " + e.latlng.lng.toFixed(3), lat: e.latlng.lat, lng: e.latlng.lng });
  drawRoute();
});
$("undo").onclick = () => { state.stops.pop(); drawRoute(); };
$("clear").onclick = () => { state.stops = []; drawRoute(); };
["people", "days", "local", "activity", "buffer", "roundTrip"].forEach(id => $(id).onchange = renderOptions);
["pCost", "pTime", "pComfort"].forEach(id => $(id).oninput = () => { state.transport = null; renderOptions(); });
const PLACE_TYPES = {
  Stay: { hotel: "Hotels", resort: "Resorts", guest_house: "Guest houses", hostel: "Hostels", motel: "Motels",
    apartment: "Apartments", chalet: "Cottages", camp_site: "Camp sites" },
  Food: { restaurant: "Restaurants", cafe: "Cafes", fast_food: "Fast food", food_court: "Food courts", ice_cream: "Ice cream" }
};
function link(url, text) {
  return '<a target="_blank" rel="noopener" href="' + url + '">' + escapeHtml(text) + "</a>";
}
function mapsLinks(place) {
  const words = { "Hotels": "hotels", "Resorts": "resorts", "Guest houses": "guest houses", "Hostels": "hostels",
    "Homestays": "homestays", "Restaurants": "restaurants", "Cafes": "cafes", "Street food": "street food" };
  return "<p>Search on Google Maps: " + Object.entries(words).map(([text, w]) =>
    link("https://www.google.com/maps/search/" + encodeURIComponent(w + " near " + place), text)).join(" | ") + "</p>";
}
function renderPlaces(elements) {
  return Object.entries(PLACE_TYPES).map(([section, types]) => {
    const groups = Object.entries(types).map(([type, title]) => {
      const found = elements.filter(h => (h.tags.leisure === "resort" ? "resort" : h.tags.tourism || h.tags.amenity) === type);
      if (!found.length) return "";
      return "<h4>" + title + " (" + found.length + ")</h4><ul>" + found.map(h => "<li>" +
        link("https://www.google.com/maps/search/" + encodeURIComponent(h.tags.name + " " + $("to").value), h.tags.name) +
        (h.tags.cuisine ? " - " + escapeHtml(h.tags.cuisine.replace(/[_;]/g, " ")) : "") + "</li>").join("") + "</ul>";
    }).join("");
    return "<h3>" + section + " nearby</h3>" + (groups || "<p>Nothing found in map data.</p>");
  }).join("");
}
$("findHotels").onclick = e => busy(e.target, async () => {
  const to = $("to").value.trim();
  const end = state.stops[state.stops.length - 1] || await geocode(to);
  const place = end.name.startsWith("Stop ") ? end.lat + "," + end.lng : end.name;
  $("hotels").innerHTML = "<p>Searching...</p>";
  try {
    const data = await getJson("api/places?lat=" + end.lat + "&lng=" + end.lng);
    $("hotels").innerHTML = mapsLinks(place) + renderPlaces(data.elements);
  } catch (err) {
    $("hotels").innerHTML = "<p>Could not load the list (" + escapeHtml(err.message) + "). Try again, or use the links below.</p>" + mapsLinks(place);
  }
});
$("ai").onclick = e => busy(e.target, async () => {
  const r = calculate();
  $("plan").textContent = "Generating plan...";
  const trip = { from: $("from").value, to: $("to").value, stops: state.stops.map(p => p.name), distanceKm: Math.round(state.km),
    category: state.category, people: r.people, days: r.days, transport: r.transport, stay: r.stay, food: r.food,
    estimatedTotal: Math.round(r.total), priorities: { lowCost: num("pCost"), speed: num("pTime"), comfort: num("pComfort") } };
  try {
    const data = await getJson("api/plan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(trip) });
    $("plan").textContent = data.plan;
  } catch (err) {
    $("plan").textContent = "AI service not available (" + err.message + "). Basic plan:\n\n" + localPlan();
  }
});
setCategory("budget");
