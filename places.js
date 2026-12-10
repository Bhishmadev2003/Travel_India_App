"use strict";
// Places to visit (Wikipedia nearby sights, AI suggestions, manual places) and real train lists. Uses helpers from app.js.
const WIKI = "https://en.wikipedia.org/w/api.php?format=json&origin=*&action=query";
// Skip Wikipedia pages that are not things to see.
const NOT_SIGHT = /school|college|university|institute|constituency|ward|village|census|neighbourhood|neighborhood|locality|railway station|hospital|company|bank|district|municipal|suburb|panchayat|tehsil|block|town in|city in|human settlement|road|bridge over|stadium of|festival|event|film|organisation|organization|newspaper|election/i;

function sightKey(s) { return s.name.toLowerCase().replace(/[^a-z0-9]/g, ""); }
function isVisit(s) { return state.visits.some(v => v.id === s.id); }
function toggleVisit(s) {
  if (isVisit(s)) state.visits = state.visits.filter(v => v.id !== s.id);
  else state.visits.push(s);
  renderVisits();
}

// ---------- Nearby sights from Wikipedia ----------
async function loadSights() {
  const end = destination();
  if (!end) throw new Error("Plan a route first.");
  state.sightsFor = pointKey(end);
  $("sights").innerHTML = '<p class="note">Finding places near ' + escapeHtml(end.name) + "...</p>";
  const url = WIKI + "&generator=geosearch&ggscoord=" + end.lat + "|" + end.lng + "&ggsradius=10000&ggslimit=50" +
    "&prop=pageimages|description|coordinates&piprop=thumbnail&pithumbsize=480";
  const data = await getJson(url);
  const pages = Object.values((data.query && data.query.pages) || {});
  const found = pages.filter(p => p.coordinates && !NOT_SIGHT.test(p.description || "") && !NOT_SIGHT.test(p.title))
    .map(p => ({
      id: "w" + p.pageid, name: p.title, lat: p.coordinates[0].lat, lng: p.coordinates[0].lon,
      img: p.thumbnail ? p.thumbnail.source : "", desc: p.description || "", source: "Wikipedia",
      url: "https://en.wikipedia.org/?curid=" + p.pageid
    }))
    .sort((a, b) => (!!b.img - !!a.img) || map.distance(end, a) - map.distance(end, b))
    .slice(0, 18);
  mergeSights(found);
  if (!found.length) $("sights").innerHTML = '<p class="note">No sights found within 10 km. Try "Suggest with AI" or add your own.</p>';
}
function mergeSights(list) {
  const seen = new Set(state.sights.map(sightKey));
  list.forEach(s => { if (!seen.has(sightKey(s))) { seen.add(sightKey(s)); state.sights.push(s); } });
  renderSights();
}
function autoSights() {
  const end = destination();
  if (end && state.sightsFor !== pointKey(end)) loadSights().catch(err => {
    $("sights").innerHTML = '<p class="note">Could not load sights: ' + escapeHtml(err.message) + "</p>";
  });
}

// Words of a name, without filler words, for matching.
function nameWords(text) {
  return String(text || "").toLowerCase().replace(/\(.*?\)/g, " ").split(/[^a-z0-9]+/)
    .filter(w => w.length > 2 && !["the", "temple", "mandir", "and", "india", "odisha"].includes(w));
}
// True when most words of the wanted name are in the Wikipedia title.
function sameName(wanted, title) {
  const a = nameWords(wanted), b = nameWords(title).join(" ");
  if (!a.length) return String(title).toLowerCase().includes(String(wanted).toLowerCase());
  const hit = a.filter(w => b.includes(w) || b.includes(w.slice(0, -1))).length;
  return hit / a.length >= 0.6;
}
// Photo and coordinates for a named place, from Wikipedia search. Only accepted when the title matches the name.
async function wikiLookup(name, area) {
  const url = WIKI + "&generator=search&gsrlimit=5&gsrsearch=" + encodeURIComponent(name + (area ? " " + area : "")) +
    "&prop=pageimages|description|coordinates&piprop=thumbnail&pithumbsize=480";
  const data = await getJson(url).catch(() => null);
  const pages = data && data.query ? Object.values(data.query.pages).sort((a, b) => a.index - b.index) : [];
  const page = pages.find(p => sameName(name, p.title));
  if (!page) return null;
  return {
    title: page.title, img: page.thumbnail ? page.thumbnail.source : "", desc: page.description || "",
    lat: page.coordinates ? page.coordinates[0].lat : null, lng: page.coordinates ? page.coordinates[0].lon : null,
    url: "https://en.wikipedia.org/?curid=" + page.pageid
  };
}
// Find a place on the map: Wikipedia coordinates first (if near the destination), then OpenStreetMap.
async function resolvePlace(name, near, extra) {
  const end = destination();
  const area = (extra && extra.area) || near;
  const wiki = await wikiLookup(name, area);
  let point = null;
  if (wiki && wiki.lat != null && (!end || map.distance(end, { lat: wiki.lat, lng: wiki.lng }) < 150000)) point = { lat: wiki.lat, lng: wiki.lng };
  if (!point) {
    const g = await geocode(name + ", " + area).catch(() => geocode(name));
    point = { lat: g.lat, lng: g.lng };
  }
  return Object.assign({
    id: "p" + Date.now() + Math.random().toString(36).slice(2, 6), name, lat: point.lat, lng: point.lng,
    img: wiki ? wiki.img : "", desc: (wiki && wiki.desc) || "", url: wiki ? wiki.url : ""
  }, extra || {});
}

// ---------- Search a typed place: AI options, with OpenStreetMap as backup ----------
async function placeOptions(text) {
  const near = $("to").value.trim() || (destination() || {}).name || "";
  try {
    const data = await getJson("api/resolve", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: text, destination: near })
    });
    if (data.matches && data.matches.length) return data.matches.map(m => ({ name: m.name, area: m.area || near, type: m.type || "", about: m.about || "", source: "AI" }));
  } catch (e) { /* AI not available: use OpenStreetMap search */ }
  const gap = Date.now() - lastGeocode;
  if (gap < 1100) await wait(1100 - gap);
  lastGeocode = Date.now();
  const list = await getJson("https://nominatim.openstreetmap.org/search?format=json&limit=5&countrycodes=in&q=" + encodeURIComponent(text + " " + near));
  return list.map(x => {
    const parts = x.display_name.split(",").map(t => t.trim());
    return { name: parts[0], area: parts.slice(1, 3).join(", "), type: (x.type || "").replace(/_/g, " "), about: "", source: "Map",
      lat: +x.lat, lng: +x.lon };
  });
}
function optionCard(o) {
  const card = document.createElement("div");
  card.className = "opt";
  card.innerHTML = '<div class="opt-img"><span>...</span></div><div class="opt-body"><b>' + escapeHtml(o.name) + "</b><small>" +
    escapeHtml([o.type, o.area].filter(Boolean).join(" | ")) + "</small>" + (o.about ? "<small>" + escapeHtml(o.about) + "</small>" : "") +
    '</div><button>Add</button>';
  // Load a matching photo in the background.
  wikiLookup(o.name, o.area).then(w => {
    const box = card.querySelector(".opt-img");
    box.innerHTML = w && w.img ? '<img alt="" src="' + escapeHtml(w.img) + '">' : '<img alt="" src="img/fort_scenery.png">';
    o.wiki = w;
  });
  card.querySelector("button").onclick = e => busy(e.target, () => pickOption(o));
  return card;
}
async function showOptions() {
  const text = $("wantPlace").value.trim();
  if (!text) throw new Error("Type a place name.");
  if (!destination()) throw new Error("Plan a route first.");
  const box = $("placeOptions");
  box.innerHTML = '<p class="note">Searching for "' + escapeHtml(text) + '"...</p>';
  const list = await placeOptions(text);
  box.innerHTML = "";
  if (!list.length) { box.innerHTML = '<p class="note">No place found for "' + escapeHtml(text) + '". Check the spelling or try a nearby landmark.</p>'; return; }
  box.insertAdjacentHTML("beforeend", '<p class="note"><b>Did you mean:</b> pick the right place</p>');
  list.forEach(o => box.appendChild(optionCard(o)));
  const close = document.createElement("button");
  close.className = "opt-close";
  close.textContent = "None of these";
  close.onclick = () => { box.innerHTML = ""; };
  box.appendChild(close);
}
async function pickOption(o) {
  const near = $("to").value.trim();
  let place;
  if (o.lat != null) {
    place = { id: "p" + Date.now(), name: o.name, lat: o.lat, lng: o.lng, img: "", desc: o.type, url: "", source: "You" };
  } else {
    place = await resolvePlace(o.name, near, { source: "You", area: o.area, why: o.about });
  }
  if (!place.desc) place.desc = o.type;
  if (state.visits.some(v => sightKey(v) === sightKey(place))) throw new Error(place.name + " is already in your places.");
  state.visits.push(place);
  mergeSights([place]);
  $("wantPlace").value = "";
  $("placeOptions").innerHTML = "";
  renderVisits();
}

// ---------- AI suggestions ----------
async function aiSights() {
  const end = destination();
  if (!end) throw new Error("Plan a route first.");
  const before = $("sights").innerHTML;
  $("sights").insertAdjacentHTML("afterbegin", '<p class="note" id="aiWait">Asking AI for must-see places...</p>');
  try {
    const data = await getJson("api/suggest", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ destination: $("to").value.trim() || end.name, days: days(), category: state.category, wishes: $("wishes").value.slice(0, 300) })
    });
    const list = [];
    for (const p of (data.places || []).slice(0, 8)) {
      try {
        list.push(await resolvePlace(p.name, $("to").value.trim() || end.name, { source: "AI", why: p.why || "", time: p.time || "" }));
        mergeSights([list[list.length - 1]]);
      } catch (e) { /* skip places that cannot be found on the map */ }
    }
    if (!list.length) throw new Error("No places could be found on the map");
  } finally {
    const w = $("aiWait");
    if (w) w.remove();
    if (!state.sights.length) $("sights").innerHTML = before;
  }
}

// ---------- Rendering ----------
function sightCard(s) {
  const end = destination();
  const km = end ? map.distance(end, s) / 1000 : 0;
  const on = isVisit(s);
  const card = document.createElement("div");
  card.className = "pcard" + (on ? " on" : "");
  card.innerHTML = '<div class="pimg"><img loading="lazy" alt="" src="' + escapeHtml(s.img || "img/fort_scenery.png") + '">' +
    (s.img ? "" : '<span class="tag">No photo found</span>') + '<span class="km">' + (km < 1 ? "< 1" : Math.round(km)) + " km</span>" +
    (s.source === "AI" ? '<span class="tag ai">AI pick</span>' : "") + "</div>" +
    '<div class="pbody"><b>' + escapeHtml(s.name) + "</b><small>" + escapeHtml(s.why || s.desc || "Place of interest") + "</small>" +
    (s.time ? '<small class="time">Best time: ' + escapeHtml(s.time) + "</small>" : "") +
    '<div class="pfoot">' + (s.url ? link(s.url, "About") : link("https://www.google.com/maps/search/" + encodeURIComponent(s.name), "Map")) +
    '<button class="' + (on ? "on" : "") + '">' + (on ? "Added &#10003;" : "+ Add to trip") + "</button></div></div>";
  card.querySelector("img").onerror = e => { e.target.onerror = null; e.target.src = "img/fort_scenery.png"; };
  card.querySelector("button").onclick = () => toggleVisit(s);
  return card;
}
function renderSights() {
  const box = $("sights");
  const end = destination();
  $("sightsFor").textContent = end ? end.name : "your destination";
  if (!state.sights.length) return;
  box.innerHTML = "";
  state.sights.forEach(s => box.appendChild(sightCard(s)));
}
function renderVisits() {
  $("visitCount").textContent = state.visits.length;
  const box = $("visitList");
  box.innerHTML = state.visits.length ? "" : '<p class="note">No places added yet. Add from the suggestions below or type your own.</p>';
  state.visits.forEach(v => {
    const chip = document.createElement("span");
    chip.className = "chip";
    chip.innerHTML = (v.img ? '<img alt="" src="' + escapeHtml(v.img) + '">' : "") + escapeHtml(v.name) + '<button title="Remove">&times;</button>';
    chip.querySelector("button").onclick = () => toggleVisit(v);
    box.appendChild(chip);
  });
  if (state.sights.length) renderSights();
}

$("findSights").onclick = e => busy(e.target, loadSights);
$("aiSights").onclick = e => busy(e.target, aiSights);
$("addPlace").onclick = e => busy(e.target, showOptions);
$("wantPlace").onkeydown = e => { if (e.key === "Enter") $("addPlace").click(); };
$("buildRoute").onclick = e => busy(e.target, async () => {
  if (!state.base.length) throw new Error("Plan a route first.");
  rebuildStops();
  openTab("route");
  await drawRoute();
});

// ---------- Real trains between stations ----------
function trainKey(leg) { return pointKey(leg.from) + ">" + pointKey(leg.to); }
async function loadTrains(leg, codes) {
  const key = trainKey(leg);
  state.trains[key] = { loading: true };
  renderLegs();
  const q = "api/trains?from=" + leg.from.lat + "," + leg.from.lng + "&to=" + leg.to.lat + "," + leg.to.lng +
    (codes ? "&fromCode=" + encodeURIComponent(codes[0]) + "&toCode=" + encodeURIComponent(codes[1]) : "");
  try { state.trains[key] = await getJson(q); }
  catch (err) { state.trains[key] = { error: err.message, fromStations: (state.trains[key] || {}).fromStations }; }
  renderLegs();
}
function stationSelect(list, code) {
  return "<select>" + (list || []).map(s => '<option value="' + escapeHtml(s.code) + '"' + (s.code === code ? " selected" : "") + ">" +
    escapeHtml(s.code + " - " + s.name + " (" + s.km + " km)") + "</option>").join("") + "</select>";
}
function renderTrains(box, leg) {
  const t = state.trains[trainKey(leg)];
  if (!t) {
    box.innerHTML = '<button class="primary soft">Show real trains on this route</button>';
    box.querySelector("button").onclick = () => loadTrains(leg);
    return;
  }
  if (t.loading) { box.innerHTML = '<p class="note">Finding stations and trains...</p>'; return; }
  let html = "";
  if (t.fromStations && t.toStations && t.fromStations.length && t.toStations.length) {
    html += '<div class="st-pick"><label>From station' + stationSelect(t.fromStations, t.from && t.from.code) + "</label>" +
      "<label>To station" + stationSelect(t.toStations, t.to && t.to.code) + '</label><button class="again">Search</button></div>';
  }
  if (t.error) html += '<p class="note">' + escapeHtml(t.error) + "</p>";
  else if (!t.trains || !t.trains.length) html += '<p class="note">' + escapeHtml(t.notice || ("No direct trains found between " +
    (t.from ? t.from.code : "?") + " and " + (t.to ? t.to.code : "?") + ". Try other stations above.")) + "</p>";
  else {
    html += '<p class="note">' + t.trains.length + " train(s) from " + escapeHtml(t.from.name + " (" + t.from.code + ")") + " to " +
      escapeHtml(t.to.name + " (" + t.to.code + ")") + ". Source: " + escapeHtml(t.source) + ".</p><div class=\"tlist\">" +
      t.trains.map(x => '<div class="train"><div class="tn"><b>' + escapeHtml(x.name) + "</b><small>#" + escapeHtml(x.number) +
        (x.days ? " &middot; " + escapeHtml(x.days) : "") + "</small></div>" +
        '<div class="tt"><b>' + escapeHtml(x.depart || "--") + '</b><span>' + escapeHtml(x.duration || "") + "</span><b>" + escapeHtml(x.arrive || "--") + "</b></div>" +
        (x.classes ? '<div class="tc">' + x.classes.map(c => "<i>" + escapeHtml(c) + "</i>").join("") + "</div>" : "") +
        '<div class="tl">' + link("https://www.google.com/search?q=" + encodeURIComponent(x.number + " " + x.name + " train"), "Details") + "</div></div>").join("") +
      "</div>";
  }
  html += '<p class="note">Timings change. Check availability and book on IRCTC.</p>';
  box.innerHTML = html;
  const again = box.querySelector(".again");
  if (again) again.onclick = () => {
    const sel = box.querySelectorAll(".st-pick select");
    loadTrains(leg, [sel[0].value, sel[1].value]);
  };
}
