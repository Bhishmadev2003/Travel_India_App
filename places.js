"use strict";
// Places to visit (Wikipedia nearby sights, AI suggestions, manual places) and real train lists. Uses helpers from app.js.
const WIKI = "https://en.wikipedia.org/w/api.php?format=json&origin=*&action=query";
// Skip Wikipedia pages that are not things to see.
const NOT_SIGHT = /school|college|university|institute|constituency|ward|village|census|neighbourhood|neighborhood|locality|railway station|hospital|company|bank|district|municipal|suburb|panchayat|tehsil|block|town in|city in|human settlement|road|bridge over|stadium of/i;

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

// Photo and coordinates for a named place, from Wikipedia search.
async function wikiLookup(query) {
  const url = WIKI + "&generator=search&gsrlimit=1&gsrsearch=" + encodeURIComponent(query) +
    "&prop=pageimages|description|coordinates&piprop=thumbnail&pithumbsize=480";
  const data = await getJson(url).catch(() => null);
  const page = data && data.query && Object.values(data.query.pages)[0];
  if (!page) return null;
  return {
    img: page.thumbnail ? page.thumbnail.source : "", desc: page.description || "",
    lat: page.coordinates ? page.coordinates[0].lat : null, lng: page.coordinates ? page.coordinates[0].lon : null,
    url: "https://en.wikipedia.org/?curid=" + page.pageid
  };
}
// Find a place the user typed or the AI named: Wikipedia first, then OpenStreetMap.
async function resolvePlace(name, near, extra) {
  const end = destination();
  const wiki = await wikiLookup(name + " " + near);
  let point = null;
  // Accept Wikipedia coordinates only if they are within 150 km of the destination.
  if (wiki && wiki.lat != null && (!end || map.distance(end, { lat: wiki.lat, lng: wiki.lng }) < 150000)) point = { lat: wiki.lat, lng: wiki.lng };
  if (!point) {
    const g = await geocode(name + ", " + near).catch(() => geocode(name));
    point = { lat: g.lat, lng: g.lng };
  }
  return Object.assign({
    id: "p" + Date.now() + Math.random().toString(36).slice(2, 6), name, lat: point.lat, lng: point.lng,
    img: wiki ? wiki.img : "", desc: (wiki && wiki.desc) || "", url: wiki ? wiki.url : ""
  }, extra || {});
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
$("addPlace").onclick = e => busy(e.target, async () => {
  const name = $("wantPlace").value.trim();
  if (!name) throw new Error("Type a place name.");
  if (!destination()) throw new Error("Plan a route first.");
  const place = await resolvePlace(name, $("to").value.trim(), { source: "You" });
  state.visits.push(place);
  mergeSights([place]);
  $("wantPlace").value = "";
  renderVisits();
});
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
