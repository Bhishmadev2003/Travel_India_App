"use strict";
// All prices are rough planning estimates in INR. Users can edit stay and food prices.
const TIERS = ["budget", "medium", "luxury"];
const CATEGORIES = {
  budget: { label: "Budget", local: 300, activity: 200 },
  medium: { label: "Medium", local: 800, activity: 600 },
  luxury: { label: "Luxury", local: 2500, activity: 2000 }
};
// id, group, name, Rs per km, km/h, comfort, seats per vehicle (0 = per person), minimum fare, recommended tiers
const MODES = [
  ["2s", "Train", "2S Second Sitting", 0.4, 55, 3, 0, 60, "budget"],
  ["sl", "Train", "SL Sleeper", 0.6, 55, 4, 0, 150, "budget"],
  ["3e", "Train", "3E AC 3 Economy", 1.4, 60, 5.5, 0, 500, "budget medium"],
  ["3a", "Train", "3A AC 3 Tier", 1.6, 60, 6, 0, 550, "budget medium"],
  ["cc", "Train", "CC AC Chair Car", 1.5, 65, 6, 0, 300, "budget medium"],
  ["2a", "Train", "2A AC 2 Tier", 2.3, 60, 7, 0, 750, "medium"],
  ["1a", "Train", "1A AC First Class", 4, 60, 8.5, 0, 1200, "luxury"],
  ["ec", "Train", "EC Executive Chair Car", 3, 65, 8, 0, 700, "medium luxury"],
  ["bus", "Bus", "Non-AC bus", 1.2, 38, 2.5, 0, 30, "budget"],
  ["acbus", "Bus", "AC seater bus", 2, 42, 4.5, 0, 150, "budget medium"],
  ["slbus", "Bus", "AC sleeper bus", 2.5, 45, 5.5, 0, 400, "medium"],
  ["auto", "Road", "Auto rickshaw", 18, 25, 3, 3, 50, "budget medium"],
  ["bike", "Road", "Own bike (fuel)", 2.5, 40, 2, 2, 0, "budget"],
  ["car", "Road", "Own car (fuel and toll)", 9, 50, 7, 4, 0, "medium"],
  ["cab", "Road", "Cab (sedan)", 15, 50, 7.5, 4, 300, "medium"],
  ["suv", "Road", "Premium SUV with driver", 24, 50, 9, 6, 1500, "luxury"],
  ["tempo", "Road", "Tempo traveller", 28, 45, 6, 12, 2500, "medium"],
  ["eco", "Flight", "Economy", 6, 600, 7, 0, 3500, "medium"],
  ["pre", "Flight", "Premium economy", 10, 600, 8.5, 0, 6000, "luxury"],
  ["biz", "Flight", "Business", 20, 600, 10, 0, 12000, "luxury"]
].map(m => ({ id: m[0], group: m[1], name: m[2], rate: m[3], speed: m[4], comfort: m[5], seats: m[6], min: m[7], tiers: m[8] }));
// id, name, price, people per room, recommended tier
const STAYS = [
  ["dorm", "Dormitory bed", 500, 1, "budget"], ["dharam", "Dharamshala / lodge", 700, 2, "budget"],
  ["guest", "Guest house room", 900, 2, "budget"], ["bhotel", "Budget hotel room", 1400, 2, "budget"],
  ["home", "Homestay", 2200, 2, "medium"], ["three", "3-star hotel room", 2800, 2, "medium"],
  ["bout", "Boutique hotel room", 4000, 2, "medium"], ["four", "4-star hotel room", 5500, 2, "medium"],
  ["five", "5-star hotel room", 9000, 2, "luxury"], ["resort", "Resort room", 12000, 2, "luxury"],
  ["herit", "Heritage property room", 15000, 2, "luxury"]
].map(s => ({ id: s[0], name: s[1], price: s[2], sleeps: s[3], tier: s[4] }));
// id, name, price per person per day, recommended tier
const FOODS = [
  ["street", "Street food", 300, "budget"], ["dhaba", "Dhaba and thali", 450, "budget"],
  ["localf", "Local restaurants", 700, "medium"], ["cafe", "Cafes and casual dining", 1000, "medium"],
  ["mid", "Mid-range dining", 1300, "medium"], ["hotel", "Hotel dining", 2800, "luxury"],
  ["fine", "Fine dining", 4000, "luxury"]
].map(f => ({ id: f[0], name: f[1], price: f[2], tier: f[3] }));
const STAY_TYPES = { hotel: "Hotels", resort: "Resorts", guest_house: "Guest houses", hostel: "Hostels", motel: "Motels",
  apartment: "Apartments", chalet: "Cottages", camp_site: "Camp sites" };
const FOOD_TYPES = { restaurant: "Restaurants", cafe: "Cafes", fast_food: "Fast food", food_court: "Food courts", ice_cream: "Ice cream" };
const SUGGEST = {
  stay: { budget: ["hostel", "guest_house", "hotel"], medium: ["hotel", "guest_house", "apartment"], luxury: ["resort", "hotel"] },
  food: { budget: ["fast_food", "food_court", "restaurant"], medium: ["restaurant", "cafe"], luxury: ["restaurant", "cafe"] }
};
// Legs shorter than this (road km) are local sightseeing hops: only road modes are suggested.
const LOCAL_KM = 40;

const $ = id => document.getElementById(id);
const rs = n => "Rs " + Math.round(n).toLocaleString("en-IN");
const num = id => Math.max(0, Number($(id).value) || 0);
const people = () => Math.max(1, Math.floor(num("people")));
const days = () => Math.max(1, Math.floor(num("days")));
const state = { category: "budget", base: [], stops: [], legs: [], modes: {}, stay: null, food: null, prices: {},
  filter: { stay: "suggested", food: "suggested" }, places: [], picked: { stay: null, food: [] }, routeId: 0, placesId: 0, placesFor: "",
  visits: [], sights: [], sightsFor: "", trains: {} };

const map = L.map("map").setView([22.5, 80], 4);
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: "&copy; OpenStreetMap contributors" }).addTo(map);
const layer = L.layerGroup().addTo(map);

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
}
function link(url, text) {
  return '<a target="_blank" rel="noopener" href="' + escapeHtml(url) + '">' + escapeHtml(text) + "</a>";
}
async function getJson(url, options) {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error((data && data.error) || "Request failed (" + res.status + ")");
  return data;
}
async function busy(button, task) {
  button.disabled = true;
  try { await task(); } catch (e) { alert(e.message); }
  button.disabled = false;
}
const wait = ms => new Promise(done => setTimeout(done, ms));
let lastGeocode = 0;
async function geocode(place) {
  // Nominatim allows 1 request per second.
  const gap = Date.now() - lastGeocode;
  if (gap < 1100) await wait(1100 - gap);
  lastGeocode = Date.now();
  const list = await getJson("https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=in&q=" + encodeURIComponent(place));
  if (!list.length) throw new Error("Place not found: " + place);
  return { name: place, lat: +list[0].lat, lng: +list[0].lon };
}
// The trip destination ("To"). Hotels, food and sights are searched around it.
function destination() {
  return state.stops.find(s => s.dest) || state.stops[state.stops.length - 1];
}
const pointKey = p => p.lat.toFixed(3) + "," + p.lng.toFixed(3);

// ---------- Route ----------
async function drawRoute() {
  const id = ++state.routeId;
  const stops = state.stops.slice();
  layer.clearLayers();
  stops.forEach((p, i) => L.circleMarker(p, { radius: 8, color: p.visit ? "#f59e0b" : "#1677e5", fillOpacity: .9 })
    .bindTooltip((i + 1) + ". " + escapeHtml(p.name)).addTo(layer));
  const end = destination();
  const endKey = end ? pointKey(end) : "";
  if (endKey !== state.placesFor) resetPlaces();
  state.legs = [];
  renderStops();
  renderAll();
  if (stops.length < 2) { $("routeInfo").textContent = "Add at least two stops."; return; }
  $("routeInfo").textContent = "Finding route...";
  let line = stops.map(p => [p.lat, p.lng]), road = null;
  try {
    const coords = stops.map(p => p.lng + "," + p.lat).join(";");
    const data = await getJson("https://router.project-osrm.org/route/v1/driving/" + coords + "?overview=full&geometries=geojson");
    road = data.routes[0];
    line = road.geometry.coordinates.map(c => [c[1], c[0]]);
  } catch (e) { road = null; }
  if (id !== state.routeId) return;
  state.legs = stops.slice(1).map((to, i) => {
    const from = stops[i];
    const air = map.distance(from, to) / 1000;
    const km = road && road.legs[i] ? road.legs[i].distance / 1000 : air * 1.25;
    return { from, to, air, road: km, local: !!(from.visit || to.visit) || km < LOCAL_KM };
  });
  const path = L.polyline(line, { color: "#1677e5", weight: 5 }).addTo(layer);
  map.fitBounds(path.getBounds(), { padding: [25, 25] });
  const total = state.legs.reduce((a, l) => a + l.road, 0);
  $("routeInfo").textContent = (road ? "Road distance: " : "Routing unavailable. Approximate distance: ") + Math.round(total) + " km (one way, including sightseeing)";
  renderAll();
}
function renderStops() {
  $("stops").innerHTML = "";
  state.stops.forEach((p, i) => {
    const li = document.createElement("li");
    li.innerHTML = '<span class="dot ' + (p.visit ? "v" : "") + '"></span><span class="sname">' + escapeHtml(p.name) + "</span>";
    [["Up", -1], ["Down", 1], ["Remove", 0]].forEach(([text, move]) => {
      const j = i + move;
      if (move && (j < 0 || j >= state.stops.length)) return;
      const b = document.createElement("button");
      b.textContent = text;
      b.onclick = () => {
        if (move) [state.stops[i], state.stops[j]] = [state.stops[j], state.stops[i]];
        else {
          const gone = state.stops.splice(i, 1)[0];
          if (gone.visit) state.visits = state.visits.filter(v => v.id !== gone.id);
        }
        state.modes = {};
        drawRoute();
      };
      li.appendChild(b);
    });
    $("stops").appendChild(li);
  });
  const n = state.visits.length;
  $("visitNote").innerHTML = n ? n + " place(s) to visit are on this route. Edit them in <b>Places to Visit</b>." : "";
}
function legOptions(leg) {
  const list = MODES.map(m => {
    const km = m.group === "Flight" ? leg.air : leg.road;
    const units = m.seats ? Math.ceil(people() / m.seats) : people();
    const cost = Math.max(m.rate * km, m.min) * units;
    const hours = km / m.speed + (m.group === "Flight" ? 3.5 : 0);
    // Flights are not suggested for short legs. Local hops get road modes only.
    let suggested = m.tiers.includes(state.category) && !(m.group === "Flight" && leg.air < 300);
    if (leg.local) suggested = m.group === "Road" && m.id !== "suv" ? m.tiers.includes(state.category) || m.id === "auto" : false;
    else if (m.id === "auto") suggested = false;
    return { ...m, km, cost, hours, suggested };
  });
  const low = Math.min(...list.map(m => m.cost)) || 1;
  const fast = Math.min(...list.map(m => m.hours)) || 1;
  list.forEach(m => m.score = num("pCost") * low / (m.cost || 1) + num("pTime") * fast / (m.hours || 1) + num("pComfort") * m.comfort / 10);
  return list.sort((a, b) => b.suggested - a.suggested || b.score - a.score);
}
function chosenMode(leg, i) {
  const list = legOptions(leg);
  return list.find(m => m.id === state.modes[i]) || list[0];
}
const duration = h => { const m = Math.round(h * 60); return Math.floor(m / 60) + " h " + (m % 60) + " min"; };
function legSteps(leg, m) {
  const a = leg.from.name, b = leg.to.name;
  if (m.group === "Train") return ["Go to a railway station near " + a, "Board a train with " + m.name + " class (see the real trains below)", "Get down at the station nearest to " + b, "Take an auto or cab to your stay"];
  if (m.group === "Bus") return ["Reach the bus stand or boarding point in " + a, "Board the " + m.name.toLowerCase() + " towards " + b, "Get down at " + b + " and take local transport"];
  if (m.group === "Flight") return ["Reach the airport nearest to " + a + " about 2 hours early", "Fly " + m.name.toLowerCase() + " class to the airport nearest to " + b + " (confirm that a flight exists)", "Take a cab or bus from the airport to " + b];
  if (leg.local) return ["Take " + m.name.toLowerCase() + " from " + a, "Go about " + Math.round(m.km) + " km to " + b];
  return ["Start from " + a, "Drive about " + Math.round(m.km) + " km by " + m.name, "Take a break every 2 to 3 hours", "Reach " + b];
}
function mapPoint(p) {
  return encodeURIComponent(p.visit || p.name.startsWith("Stop ") ? p.lat + "," + p.lng : p.name);
}
function legLinks(leg, m) {
  const maps = "https://www.google.com/maps/dir/?api=1&origin=" + mapPoint(leg.from) + "&destination=" + mapPoint(leg.to) +
    "&travelmode=" + (m.group === "Train" || m.group === "Bus" ? "transit" : "driving");
  const out = [link(maps, "Directions on Google Maps")];
  if (m.group === "Train") out.push(link("https://www.irctc.co.in/", "Book on IRCTC"));
  if (m.group === "Bus") out.push(link("https://www.redbus.in/", "Check buses on redBus"));
  if (m.group === "Flight") out.push(link("https://www.google.com/travel/flights", "Check flights"));
  return out.join("");
}
function renderLegs() {
  $("legs").innerHTML = "";
  state.legs.forEach((leg, i) => {
    const list = legOptions(leg);
    const m = chosenMode(leg, i);
    const option = o => '<option value="' + o.id + '"' + (o.id === m.id ? " selected" : "") + ">" +
      escapeHtml(o.group + " - " + o.name + " | " + rs(o.cost) + " | " + duration(o.hours)) + "</option>";
    const box = document.createElement("section");
    box.className = "card leg" + (leg.local ? " local" : "");
    box.innerHTML = '<div class="leg-head"><span class="leg-no">' + (i + 1) + "</span><h3>" + escapeHtml(leg.from.name) + " &rarr; " + escapeHtml(leg.to.name) +
      "</h3>" + (leg.local ? '<span class="badge amber">Sightseeing</span>' : "") + "</div>" +
      "<label>Choose transport<select>" +
      '<optgroup label="Suggested for ' + CATEGORIES[state.category].label + '">' + list.filter(o => o.suggested).map(option).join("") + "</optgroup>" +
      '<optgroup label="All other options">' + list.filter(o => !o.suggested).map(option).join("") + "</optgroup></select></label>" +
      '<div class="stats"><div><b>' + Math.round(m.km) + " km</b><small>" + (m.group === "Flight" ? "air distance" : "road distance") + "</small></div><div><b>" +
      duration(m.hours) + "</b><small>approx. time</small></div><div><b>" + rs(m.cost) + "</b><small>one way, " + people() + " people</small></div></div>" +
      '<ol class="steps">' + legSteps(leg, m).map(s => "<li>" + escapeHtml(s) + "</li>").join("") + "</ol>" +
      '<div class="links">' + legLinks(leg, m) + "</div>" +
      (m.group === "Train" ? '<div class="trains" data-leg="' + i + '"></div>' : "");
    box.querySelector("select").onchange = e => { state.modes[i] = e.target.value; renderAll(); };
    $("legs").appendChild(box);
    if (m.group === "Train" && typeof renderTrains === "function") renderTrains(box.querySelector(".trains"), leg);
  });
}

// ---------- Stay and food types ----------
const selected = (kind, list) => list.find(x => x.id === state[kind]) || list.find(x => x.tier === state.category);
const priceOf = item => item.id in state.prices ? state.prices[item.id] : item.price;
function renderTiles(kind, list, unit) {
  const box = $(kind + "Types");
  box.innerHTML = "";
  const current = selected(kind, list);
  list.filter(x => state.filter[kind] === "all" || x.tier === state.category || x === current).forEach(x => {
    const tile = document.createElement("div");
    tile.className = "tile" + (x === current ? " on" : "");
    tile.innerHTML = "<strong>" + escapeHtml(x.name) + '</strong><span class="badge">' + CATEGORIES[x.tier].label +
      "</span><label>Rs " + unit + '<input type="number" min="0" value="' + priceOf(x) + '"></label>';
    tile.onclick = e => { if (e.target.tagName !== "INPUT") { state[kind] = x.id; renderAll(); } };
    tile.querySelector("input").onchange = e => { state.prices[x.id] = Math.max(0, Number(e.target.value) || 0); renderAll(); };
    box.appendChild(tile);
  });
}
function renderFilters() {
  document.querySelectorAll(".filter").forEach(box => {
    const kind = box.dataset.for;
    box.innerHTML = "";
    [["suggested", "Suggested"], ["all", "Show all"]].forEach(([key, text]) => {
      const b = document.createElement("button");
      b.textContent = text;
      b.className = state.filter[kind] === key ? "on" : "";
      b.onclick = () => { state.filter[kind] = key; renderAll(); };
      box.appendChild(b);
    });
  });
}

// ---------- Nearby stay and food places ----------
function resetPlaces() {
  state.placesId++;
  state.places = [];
  state.placesFor = "";
  state.picked = { stay: null, food: [] };
}
const placeType = h => h.tags.leisure === "resort" ? "resort" : h.tags.tourism || h.tags.amenity;
async function loadPlaces() {
  const end = destination();
  if (!end) throw new Error("Plan a route first.");
  const key = pointKey(end);
  resetPlaces();
  const id = state.placesId;
  state.placesFor = key;
  $("stayPlaces").innerHTML = $("foodPlaces").innerHTML = '<p class="note">Searching...</p>';
  try {
    const data = await getJson("api/places?lat=" + end.lat + "&lng=" + end.lng);
    if (id !== state.placesId) return;
    state.places = data.elements;
    renderAll();
  } catch (err) {
    if (id !== state.placesId) return;
    renderPlaces();
    $("stayPlaces").insertAdjacentHTML("afterbegin", '<p class="note">Could not load the list: ' + escapeHtml(err.message) + "</p>");
    $("foodPlaces").insertAdjacentHTML("afterbegin", '<p class="note">Could not load the list: ' + escapeHtml(err.message) + "</p>");
  }
}
// Real photo from the OpenStreetMap tags when there is one, otherwise a sample picture.
function placePhoto(h, kind) {
  const t = h.tags;
  if (t.image && /^https:\/\/(upload\.wikimedia\.org|commons\.wikimedia\.org)\//.test(t.image)) {
    const file = t.image.match(/File:(.+)$/);
    return { src: file ? "https://commons.wikimedia.org/wiki/Special:FilePath/" + file[1] + "?width=480" : t.image, real: true };
  }
  if (t.wikimedia_commons && /^File:/.test(t.wikimedia_commons)) {
    return { src: "https://commons.wikimedia.org/wiki/Special:FilePath/" + encodeURIComponent(t.wikimedia_commons.slice(5)) + "?width=480", real: true };
  }
  const n = [...t.name].reduce((a, c) => a + c.charCodeAt(0), 0) % 3 + 1;
  return { src: "img/" + (kind === "stay" ? "hotel_0" : "food_0") + n + ".png", real: false };
}
function placeCard(h, kind) {
  const t = h.tags, name = t.name;
  const on = kind === "stay" ? state.picked.stay === name : state.picked.food.includes(name);
  const info = [(kind === "stay" ? STAY_TYPES : FOOD_TYPES)[placeType(h)], t.cuisine && t.cuisine.replace(/[_;]/g, " "),
    t.stars && t.stars + " star"].filter(Boolean).join(" | ");
  const photo = placePhoto(h, kind);
  const card = document.createElement("div");
  card.className = "pcard" + (on ? " on" : "");
  card.innerHTML = '<div class="pimg"><img loading="lazy" alt="" src="' + escapeHtml(photo.src) + '">' +
    (photo.real ? "" : '<span class="tag">Sample photo</span>') + "</div>" +
    '<div class="pbody"><b>' + escapeHtml(name) + "</b><small>" + escapeHtml(info || "Place") + "</small>" +
    '<div class="pfoot">' + link("https://www.google.com/maps/search/" + encodeURIComponent(name + " " + $("to").value), kind === "stay" ? "Photos & reviews" : "Menu & photos") +
    '<button class="' + (on ? "on" : "") + '">' + (on ? "Selected" : "Select") + "</button></div></div>";
  card.querySelector("img").onerror = e => { e.target.onerror = null; e.target.src = "img/" + (kind === "stay" ? "hotel_01" : "food_01") + ".png"; };
  card.querySelector("button").onclick = () => {
    if (kind === "stay") state.picked.stay = on ? null : name;
    else state.picked.food = on ? state.picked.food.filter(n => n !== name) : state.picked.food.concat(name);
    renderAll();
  };
  return card;
}
function renderPlaces() {
  ["stay", "food"].forEach(kind => {
    const box = $(kind + "Places");
    const open = [...box.querySelectorAll("details[open]")].map(d => d.dataset.type);
    box.innerHTML = "";
    const types = kind === "stay" ? STAY_TYPES : FOOD_TYPES;
    const mine = state.places.filter(h => placeType(h) in types);
    const wanted = SUGGEST[kind][state.category];
    const top = mine.filter(h => wanted.includes(placeType(h))).sort((a, b) => wanted.indexOf(placeType(a)) - wanted.indexOf(placeType(b))).slice(0, 6);
    if (top.length) {
      box.insertAdjacentHTML("beforeend", "<h3>Suggested for " + CATEGORIES[state.category].label + "</h3>");
      const grid = document.createElement("div");
      grid.className = "grid";
      top.forEach(h => grid.appendChild(placeCard(h, kind)));
      box.appendChild(grid);
    }
    Object.entries(types).forEach(([type, title]) => {
      const found = mine.filter(h => placeType(h) === type);
      if (!found.length) return;
      const d = document.createElement("details");
      d.dataset.type = type;
      d.open = open.includes(type);
      d.innerHTML = "<summary>All " + title.toLowerCase() + " (" + found.length + ")</summary>";
      const grid = document.createElement("div");
      grid.className = "grid";
      found.forEach(h => grid.appendChild(placeCard(h, kind)));
      d.appendChild(grid);
      box.appendChild(d);
    });
    const end = destination();
    if (!end) return;
    const near = end.name.startsWith("Stop ") ? end.lat + "," + end.lng : end.name;
    const words = kind === "stay" ? ["hotels", "resorts", "homestays", "hostels"] : ["restaurants", "pure veg restaurants", "cafes", "street food"];
    box.insertAdjacentHTML("beforeend", '<div class="links">' + words.map(w =>
      link("https://www.google.com/maps/search/" + encodeURIComponent(w + " near " + near), "Google Maps: " + w)).join("") + "</div>");
    if (state.places.length && !mine.length) box.insertAdjacentHTML("afterbegin", '<p class="note">Nothing found in map data.</p>');
  });
}

// ---------- Budget ----------
function calculate() {
  const stay = selected("stay", STAYS), food = selected("food", FOODS);
  const p = people(), d = days(), nights = d - 1, rooms = Math.ceil(p / stay.sleeps);
  const times = $("roundTrip").checked ? 2 : 1;
  const legs = state.legs.map((leg, i) => ({ leg, mode: chosenMode(leg, i), times: leg.local ? 1 : times }));
  const rows = legs.map(x => [x.leg.from.name + " to " + x.leg.to.name + ": " + x.mode.group + " " + x.mode.name + (x.times > 1 ? " (round trip)" : ""), x.mode.cost * x.times, "transport"]);
  rows.push(["Stay: " + stay.name + " x " + rooms + ", " + nights + " night(s)", priceOf(stay) * rooms * nights, "stay"],
    ["Food: " + food.name, priceOf(food) * p * d, "food"],
    ["Local travel", num("local") * d, "local"],
    ["Activities", num("activity") * p * d, "activity"]);
  const sub = rows.reduce((a, r) => a + r[1], 0);
  rows.push(["Buffer", sub * num("buffer") / 100, "buffer"]);
  const total = sub * (1 + num("buffer") / 100);
  return { rows, total, perPerson: total / p, legs, stay, food, people: p, days: d };
}
function renderBudget() {
  const r = calculate();
  $("summary").innerHTML = '<p class="note">Hotel: ' + escapeHtml(state.picked.stay || "not selected") + "<br>Eating at: " +
    escapeHtml(state.picked.food.join(", ") || "not selected") + "<br>Places to visit: " +
    escapeHtml(state.visits.map(v => v.name).join(", ") || "none added") + "</p>";
  $("cost").innerHTML = r.rows.map(x => "<tr><td>" + escapeHtml(x[0]) + "</td><td>" + rs(x[1]) + "</td></tr>").join("") +
    "<tr><td><b>Total</b></td><td><b>" + rs(r.total) + "</b></td></tr><tr><td>Per person</td><td>" + rs(r.perPerson) + "</td></tr>";
  $("total").innerHTML = state.legs.length ? "Estimated total <b>" + rs(r.total) + "</b><span>" + rs(r.perPerson) + " per person</span>" : "Plan a route to see your total";
  renderBudgetVisual(r);
}
// Donut chart and category bars.
const BUDGET_PARTS = [
  ["transport", "Transport", "#1677e5"], ["stay", "Stay", "#ef5350"], ["food", "Food", "#f59e0b"],
  ["local", "Local travel", "#8b5cf6"], ["activity", "Activities", "#10b981"], ["buffer", "Buffer", "#94a3b8"]
];
function renderBudgetVisual(r) {
  const sums = BUDGET_PARTS.map(([key, label, color]) => ({ key, label, color, value: r.rows.filter(x => x[2] === key).reduce((a, x) => a + x[1], 0) }));
  const total = sums.reduce((a, s) => a + s.value, 0) || 1;
  const radius = 70, circ = 2 * Math.PI * radius;
  let offset = 0;
  const arcs = sums.filter(s => s.value > 0).map(s => {
    const len = s.value / total * circ;
    const arc = '<circle r="' + radius + '" cx="90" cy="90" fill="none" stroke="' + s.color + '" stroke-width="26" stroke-dasharray="' +
      Math.max(len - 2, 0.1) + " " + (circ - Math.max(len - 2, 0.1)) + '" stroke-dashoffset="' + (-offset) + '" transform="rotate(-90 90 90)"><title>' +
      escapeHtml(s.label + ": " + rs(s.value)) + "</title></circle>";
    offset += len;
    return arc;
  }).join("");
  const top = sums.slice().sort((a, b) => b.value - a.value)[0];
  const bars = sums.map(s => '<div class="bar"><div class="bar-top"><span><i style="background:' + s.color + '"></i>' + s.label +
    "</span><b>" + rs(s.value) + " <small>" + Math.round(s.value / total * 100) + '%</small></b></div><div class="track"><div style="width:' +
    (s.value / total * 100).toFixed(1) + "%;background:" + s.color + '"></div></div></div>').join("");
  $("budgetVisual").innerHTML = '<div class="bv">' +
    '<div class="est"><div class="est-ic"><svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="14" rx="2"/><path d="M3 10h18M16 15h2"/></svg></div>' +
    "<small>Estimated cost</small><b>" + rs(r.total) + "</b><span>&asymp; " + rs(r.perPerson) + " per person</span>" +
    "<em>" + r.people + " people &middot; " + r.days + " day(s) &middot; " + CATEGORIES[state.category].label + "</em></div>" +
    '<div class="bars"><h3 class="h">Breakdown</h3>' + bars + "</div>" +
    '<div class="donut"><svg viewBox="0 0 180 180"><circle r="' + radius + '" cx="90" cy="90" fill="none" stroke="#e8f0fb" stroke-width="26"/>' + arcs +
    '<text x="90" y="88" text-anchor="middle" class="d-big">' + Math.round(top.value / total * 100) + '%</text><text x="90" y="108" text-anchor="middle" class="d-small">' +
    escapeHtml(top.label) + "</text></svg></div></div>";
}
function renderAll() {
  renderFilters();
  renderLegs();
  renderTiles("stay", STAYS, "per night");
  renderTiles("food", FOODS, "per person per day");
  renderPlaces();
  if (typeof renderVisits === "function") renderVisits();
  renderBudget();
}
function setCategory(key) {
  Object.assign(state, { category: key, modes: {}, stay: null, food: null });
  $("local").value = CATEGORIES[key].local;
  $("activity").value = CATEGORIES[key].activity;
  [...$("category").children].forEach(b => b.classList.toggle("on", b.dataset.key === key));
  renderAll();
}

// ---------- AI plan ----------
function tripData() {
  const r = calculate();
  const names = types => state.places.filter(h => placeType(h) in types).slice(0, 25).map(h => h.tags.name.slice(0, 60));
  return {
    category: state.category, people: r.people, days: r.days, roundTrip: $("roundTrip").checked,
    route: state.stops.map(p => p.name),
    placesToVisit: state.visits.map(v => v.name.slice(0, 60)),
    legs: r.legs.map(x => ({ from: x.leg.from.name, to: x.leg.to.name, transport: x.mode.group + " " + x.mode.name, km: Math.round(x.mode.km), hours: +x.mode.hours.toFixed(1), estimatedCost: Math.round(x.mode.cost) })),
    stayType: r.stay.name, selectedHotel: state.picked.stay, foodStyle: r.food.name, selectedEateries: state.picked.food.slice(0, 15),
    nearbyStays: names(STAY_TYPES), nearbyEateries: names(FOOD_TYPES),
    estimatedTotal: Math.round(r.total), priorities: { lowCost: num("pCost"), speed: num("pTime"), comfort: num("pComfort") },
    wishes: $("wishes").value.slice(0, 500)
  };
}
function localPlan() {
  const r = calculate();
  const lines = r.legs.map((x, i) => "Leg " + (i + 1) + ": " + x.leg.from.name + " to " + x.leg.to.name + " by " + x.mode.group + " " + x.mode.name + ", about " + duration(x.mode.hours));
  lines.push("Stay: " + (state.picked.stay || r.stay.name), "Food: " + (state.picked.food.join(", ") || r.food.name), "Estimated total: " + rs(r.total));
  return lines.join("\n");
}

// ---------- Events ----------
Object.entries(CATEGORIES).forEach(([key, c]) => {
  const b = document.createElement("button");
  b.textContent = c.label;
  b.dataset.key = key;
  b.onclick = () => setCategory(key);
  $("category").appendChild(b);
});
function openTab(name) {
  document.querySelectorAll("#tabs button").forEach(x => x.classList.toggle("on", x.dataset.tab === name));
  document.querySelectorAll(".panel").forEach(p => p.classList.toggle("on", p.id === "tab-" + name));
  if (name === "route") setTimeout(() => map.invalidateSize(), 50);
  if (name === "places" && typeof autoSights === "function") autoSights();
}
document.querySelectorAll("#tabs button").forEach(b => b.onclick = () => openTab(b.dataset.tab));
// Rebuild stops: From, To, then chosen places in the shortest order from the destination.
function rebuildStops() {
  const stops = state.base.slice();
  let here = state.base[state.base.length - 1];
  const left = state.visits.slice();
  while (here && left.length) {
    left.sort((a, b) => map.distance(here, a) - map.distance(here, b));
    here = left.shift();
    stops.push({ ...here, visit: true });
  }
  state.stops = stops;
  state.modes = {};
}
$("suggest").onclick = e => busy(e.target, async () => {
  const from = $("from").value.trim(), to = $("to").value.trim();
  if (!from || !to) throw new Error("Enter both From and To.");
  const a = await geocode(from);
  const b = await geocode(to);
  b.dest = true;
  if (!state.base[1] || pointKey(state.base[1]) !== pointKey(b)) { state.visits = []; state.sights = []; state.sightsFor = ""; }
  state.base = [a, b];
  rebuildStops();
  openTab("route");
  await drawRoute();
  loadPlaces().catch(() => {});
  if (typeof autoSights === "function") autoSights();
});
map.on("click", e => {
  if (!$("manual").checked) return;
  state.stops.push({ name: "Stop " + e.latlng.lat.toFixed(3) + ", " + e.latlng.lng.toFixed(3), lat: e.latlng.lat, lng: e.latlng.lng });
  drawRoute();
});
$("undo").onclick = () => {
  const gone = state.stops.pop();
  if (gone && gone.visit) state.visits = state.visits.filter(v => v.id !== gone.id);
  state.modes = {};
  drawRoute();
};
$("clear").onclick = () => { state.stops = []; state.base = []; state.visits = []; state.modes = {}; drawRoute(); };
document.querySelectorAll(".load").forEach(b => b.onclick = () => busy(b, loadPlaces));
["people", "days", "local", "activity", "buffer", "roundTrip"].forEach(id => $(id).onchange = renderAll);
["pCost", "pTime", "pComfort"].forEach(id => $(id).onchange = () => { state.modes = {}; renderAll(); });
$("ai").onclick = e => busy(e.target, async () => {
  if (!state.legs.length) throw new Error("Plan a route first.");
  $("plan").textContent = "Generating plan...";
  try {
    const data = await getJson("api/plan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(tripData()) });
    $("plan").textContent = data.plan;
  } catch (err) {
    $("plan").textContent = "AI service not available (" + err.message + "). Basic plan:\n\n" + localPlan();
  }
});
// Start after all scripts (places.js, journey.js) have loaded.
document.addEventListener("DOMContentLoaded", () => setCategory("budget"));
