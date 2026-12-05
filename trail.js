(() => {
  const storageKey = "gusu-trail-progress-v1";
  const arrivalRadius = 20;
  const maxAccuracy = 20;
  const byId = new Map(places.map(place => [place.id, place]));
  const routeById = new Map(trailRoutes.map(route => [route.id, route]));
  const dialog = $("trail-dialog");
  const content = $("trail-dialog-content");
  const workspace = $("trail-workspace");
  const routeMap = $("trail-map");
  const mapWrap = $("trail-map-wrap");
  const mobileLayout = window.matchMedia("(max-width: 680px)");
  const schematic = $("trail-schematic");
  const locationStatus = $("trail-location");

  function readProgress() {
    try {
      const data = JSON.parse(localStorage.getItem(storageKey));
      return { last: data?.last, trips: data?.trips || {} };
    } catch {
      return { trips: {} };
    }
  }

  const progress = readProgress();
  let route = routeById.get(progress.last?.id);
  let mode = ["field", "preview"].includes(progress.last?.mode) ? progress.last.mode : null;
  let journalMode = "all";
  let task = null;
  let revealed = false;
  let arrivalQuiz = null;
  let discoveryEditor = null;
  let savingDiscovery = false;
  let cameraTask = null;
  let postcardScan = null;
  let postcardArt = null;
  let postcardRecognized = false;
  let watchId = null;
  let watchVersion = 0;
  let fix = null;
  let fixTimer = null;
  let locationMessage = "";
  let mapView = null;
  let mapAttempted = false;
  let mapLoaded = false;
  const mapPins = new Map();
  let mappedPoints = [];
  let mappedWalk = null;
  let drawnPath = null;
  let showRouteOnMap = false;
  let justLit = null;
  let positionPin = null;

  const name = id => byId.get(id).cn;
  const key = (walk, kind) => walk.id + ":" + kind;
  const emptyTrip = () => ({ arrived: {}, cards: {} });
  const trip = (walk = route, kind = mode) => progress.trips[key(walk, kind)] || emptyTrip();
  const nextStop = (walk = route, kind = mode) => walk.ids.find(id => !trip(walk, kind).cards[id]);
  const count = (walk, kind) => walk.ids.filter(id => trip(walk, kind).cards[id]).length;
  const labelFor = kind => kind === "field" ? "现场漫步" : "线上体验";
  const canOpen = id => Boolean(route?.ids.includes(id) && mode && (trip().cards[id] || (id === nextStop() && (mode === "preview" || trip().arrived[id]))));
  const cardRoute = (id, kind) => trailRoutes.find(walk => trip(walk, kind).cards[id]);
  const pinStatus = id => visited.has(id) || cardRoute(id, "field") ? "field" : cardRoute(id, "preview") ? "preview" : "";
  const formatDay = date => new Intl.DateTimeFormat(globalThis.GusuI18n?.locale || "en-GB", { dateStyle: "medium" }).format(new Date(date));

  function writeProgress(last, update) {
    const current = readProgress();
    current.last = last;
    if (update) {
      const id = key(route, mode);
      current.trips[id] ||= emptyTrip();
      update(current.trips[id]);
    }
    try {
      localStorage.setItem(storageKey, JSON.stringify(current));
    } catch {
      return false;
    }
    Object.assign(progress, current);
    return true;
  }

  function renderOptions() {
    $("trail-options").innerHTML = trailRoutes.map(walk => {
      const place = byId.get(walk.cover);
      const status = count(walk, "field");
      const previewCount = count(walk, "preview");
      return `<button type="button" class="trail-route-card" data-route="${walk.id}" aria-pressed="${walk === route}" aria-controls="trail-workspace">
        <span class="trail-route-image"><img src="${place.oldPhoto}" loading="lazy" alt=""><span>${walk.number}</span><small>${place.oldCredit}</small></span>
        <span class="trail-route-body"><span class="trail-route-area">${walk.area}</span><strong>${walk.name}</strong><span>${walk.description}</span>
        <span class="trail-route-meta"><span>${walk.ids.length} 站 · ${walk.duration}</span><span aria-hidden="true">↗</span></span>
        ${status || previewCount ? `<span class="trail-route-progress">${status ? `现场 ${status}/${walk.ids.length}` : ""}${status && previewCount ? " · " : ""}${previewCount ? `线上 ${previewCount}/${walk.ids.length}` : ""}</span>` : ""}</span></button>`;
    }).join("");
  }

  function renderWorkspace(fit = false) {
    $("trails").classList.toggle("trail-route-selected", Boolean(route));
    workspace.classList.toggle("trail-has-session", Boolean(mode));
    if (!route) {
      workspace.hidden = true;
      refreshMap(fit);
      return;
    }
    workspace.hidden = false;
    const done = mode ? count(route, mode) : 0;
    const length = route.ids.length;
    const next = mode ? nextStop() : null;
    $("trail-session-head").innerHTML = `<figure class="adventure-cover"><img src="${byId.get(route.cover).nowPhoto}" alt="${route.name}沿途街景"><figcaption>${route.area}</figcaption><span>主题探索 · ${length} 站</span></figure><div class="adventure-intro"><p class="trail-kicker">路线 ${route.number} / ${mode ? labelFor(mode) : "路线预览"}</p>
      <h3 id="trail-workspace-title" tabindex="-1">${route.name}</h3><p>${route.area} · ${length} 站 · 预计 ${route.duration}（含观察）</p><p class="adventure-description">${route.description}</p><div class="adventure-tags"><span>历史影像</span><span>现场观察</span><span>按站点顺序探索</span></div></div>
      <div class="trail-session-controls">
      <a class="trail-btn trail-mobile-map-link" href="#trail-mobile-map">↑ 返回地图</a>
      <button type="button" class="trail-btn" data-print-route="${route.id}">打印路线明信片</button>
      ${mode ? `<span class="trail-meter"><progress max="${length}" value="${done}" aria-label="路线进度"></progress><b>${done} / ${length} 站</b></span>
      <button type="button" class="trail-btn" data-action="pause">暂停探索</button>`
      : `<button type="button" class="trail-btn trail-primary" data-mode="field">${count(route, "field") || route.ids.some(id => trip(route, "field").arrived[id]) ? "继续现场漫步" : "开始现场漫步"}</button>
      <button type="button" class="trail-btn" data-mode="preview">${count(route, "preview") ? "继续线上体验" : "先在线上体验"}</button>`}</div><div class="adventure-progress"><div><b>${mode ? `已收集 ${done} / ${length} 张记忆卡` : '带着一个问题，走进今天的街巷'}</b><span>${mode ? Math.round(done / length * 100) + '%' : '每站一次发现'}</span></div><progress max="${length}" value="${done}" aria-label="记忆卡收集进度"></progress><p>${mode ? (done === length ? '沿途发现已汇成你的探索记录。' : '完成观察与对照后收集本站记忆卡，点亮下一站。') : '到达现场 → 抬头观察 → 古今对照 → 收集记忆'}</p></div>`;

    $("trail-stops").innerHTML = `<details id="trail-stop-list" ${mobileLayout.matches ? "" : "open"}><summary class="mobile-stop-summary">全部站点 · ${length}<span aria-hidden="true">⌄</span></summary><p class="trail-kicker">${mode ? '我的探索站点' : '沿途会发现什么'}</p><ol class="trail-stops adventure-stops">${route.ids.map((id, index) => {
      const complete = mode && trip().cards[id];
      const active = id === next;
      const place = byId.get(id);
      const state = complete ? "已收集记忆卡" : active ? (canOpen(id) ? "已到站 · 开始观察" : "下一站 · 到站解锁") : mode ? "待探索" : "查看地点";
      return `<li class="${active ? "trail-next" : ""} ${complete ? 'is-complete' : ''}"><button type="button" class="adventure-stop" data-stop-place="${id}" aria-label="${name(id)}，${state}"><img src="${place.nowPhoto}" alt="" loading="lazy"><span class="adventure-stop-shade"></span><span class="adventure-stop-index">${complete ? "✓" : String(index + 1).padStart(2, "0")}</span><span class="adventure-stop-copy"><small>${state}</small><strong>${name(id)}</strong><span>${trailClues[id].type} · ${trailClues[id].title}</span></span><span class="adventure-stop-arrow" aria-hidden="true">↗</span></button></li>`;
    }).join("")}</ol></details>`;
    renderCurrent(next);
    refreshMap(fit);
  }

  function renderCurrent(next) {
    const panel = $("trail-current");
    if (!mode) {
      panel.innerHTML = `<p class="trail-note">出发前可打印明信片，带到现场对照。约 ${arrivalRadius} 米内且定位精度足够时可打开本站任务；定位不准可用现场观察题解锁。站位与通行请以现场为准。</p>`;
    } else if (!next) {
      panel.innerHTML = `<div class="trail-current-box"><p class="trail-kicker">探索完成</p><h4>${mode === "field" ? "你走完了这条路线。" : "你读完了这条路线。"}</h4><p>${route.ids.length} 站 · ${route.ids.length} 张历史卡片</p><button class="trail-btn trail-primary" type="button" data-summary="${route.id}" data-kind="${mode}">查看探索记录 →</button></div>`;
    } else {
      const place = byId.get(next);
      const unlocked = canOpen(next);
      panel.innerHTML = `<div class="trail-current-box"><p class="trail-kicker">${unlocked ? (mode === "field" ? "到站入口已解锁" : "线上 · 等待你的观察") : "下一站 · 到点解锁"}</p>
        <h4>${place.cn}</h4><p class="trail-current-description">${unlocked ? (mode === "field" ? "先看看现场，再打开本站任务。" : trailClues[next].type + " · " + trailClues[next].title) : "到观察点附近后，解锁本站挑战。先抬头寻找旧照的方向，再用一次发现收集记忆卡。请在可安全停留的位置探索。"}</p>
        <p class="mobile-current-hint">${unlocked ? "先看看现场，再打开本站任务。" : "到站后开启定位，解锁观察任务。"}</p>
        <div class="trail-actions">${unlocked ? `<button class="trail-btn trail-primary" type="button" data-clue="${next}">${mode === "field" ? "开始本站观察" : "查看历史线索"}</button>` : `<button class="trail-btn trail-primary" type="button" data-action="locate">${watchId === null ? "开启定位" : "重新定位"}</button>`}
        ${mode === "field" && !unlocked ? '<button type="button" class="trail-btn" data-action="arrival-quiz">我已在现场，定位不准</button>' : ""}
        ${mode === "field" ? '<a class="trail-btn" id="trail-directions" target="_blank" rel="noreferrer">百度地图 ↗</a>' : ""}</div></div>`;
    }
    renderLocation();
  }

  function makeMapPin(place) {
    return createPinElement(place, () => openMapPlace(place));
  }

  function styleMapPin(element, place, walk) {
    const status = pinStatus(place.id);
    const index = walk ? walk.ids.indexOf(place.id) : -1;
    const onRoute = index >= 0;
    const current = onRoute && mode && place.id === nextStop();
    element.classList.toggle("is-visited", Boolean(status));
    element.classList.toggle("is-online", status === "preview");
    element.classList.toggle("is-active", Boolean(current));
    element.classList.toggle("is-just-lit", place.id === justLit);
    element.classList.toggle("is-curated-stop", onRoute);
    element.classList.toggle("trail-context-pin", Boolean(walk && !onRoute));
    element.querySelector(".photo-pin-badge").textContent = status === "preview" ? "阅" : onRoute ? index + 1 : status ? "✦" : "";
    element.setAttribute("aria-label", `${onRoute ? `第 ${index + 1} 站，` : ""}${place.cn}，${status === "field" ? "现场已点亮" : status === "preview" ? "已线上探索" : "待探索"}`);
  }

  function groupPoints(points, project, distance) {
    const groups = [];
    for (const place of points) {
      const pixel = project(place);
      const touching = groups.filter(group => group.some(item =>
        Math.hypot(item.pixel[0] - pixel[0], item.pixel[1] - pixel[1]) < distance));
      const group = [{ place, pixel }];
      for (const near of touching) {
        group.push(...near);
        groups.splice(groups.indexOf(near), 1);
      }
      groups.push(group);
    }
    return groups;
  }

  function makeClusterPin(group) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "trail-cluster-pin";
    button.textContent = group.length;
    button.setAttribute("aria-label", `查看这个区域的 ${group.length} 个点位`);
    button.addEventListener("click", event => {
      event.stopPropagation();
      const stops = group.map(item => item.place);
      if (showRouteOnMap && route) stops.sort((a, b) => route.ids.indexOf(a.id) - route.ids.indexOf(b.id));
      content.innerHTML = `<div class="trail-dialog-head"><div><p class="trail-kicker">姑苏寻影地图</p><h2 id="trail-dialog-title" tabindex="-1">这里有 ${stops.length} 个点位</h2></div>
        <button type="button" class="trail-dialog-close" data-action="close" aria-label="关闭">×</button></div>
        <div class="postcard-choices">${stops.map(place => `<button type="button" class="trail-btn" data-cluster-place="${place.id}">${place.cn}${pinStatus(place.id) ? " · 已点亮" : ""}</button>`).join("")}</div>`;
      showDialog();
    });
    return button;
  }

  function drawSchematic(points, walk) {
    const longitudeScale = Math.cos(points[0].lat * Math.PI / 180);
    const xs = points.map(place => place.lng * longitudeScale);
    const ys = points.map(place => place.lat);
    const x0 = Math.min(...xs), y0 = Math.min(...ys);
    const scale = Math.min(320 / (Math.max(...xs) - x0 || 1), 160 / (Math.max(...ys) - y0 || 1));
    const cx = (400 - (Math.max(...xs) - x0) * scale) / 2;
    const cy = (230 - (Math.max(...ys) - y0) * scale) / 2;
    const coords = points.map((place, index) => [cx + (xs[index] - x0) * scale, 230 - cy - (ys[index] - y0) * scale]);
    const positions = new Map(points.map((place, index) => [place.id, coords[index]]));
    schematic.innerHTML = `<div class="trail-schematic-points"><svg viewBox="0 0 400 230" aria-hidden="true"><defs><pattern id="trail-grid" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" fill="none" stroke="#b3bcb0" opacity=".35"/></pattern></defs>
      <rect width="400" height="230" fill="url(#trail-grid)"/><text x="29" y="34" text-anchor="middle" fill="#284d43" font-size="12">↑ 北</text>
      ${walk ? `<polyline points="${walk.ids.map(id => positions.get(id).join(",")).join(" ")}" fill="none" stroke="#497c6a" stroke-width="3" stroke-dasharray="6 6"/>` : ""}</svg></div><span>站点示意 · 底图加载中或暂不可用</span>`;
    const layer = schematic.querySelector(".trail-schematic-points");
    const displayScale = (layer.clientWidth || 360) / 400;
    const groups = groupPoints(points, place => positions.get(place.id), (mobileLayout.matches ? 48 : 62) / displayScale);
    groups.forEach(group => {
      const { place, pixel } = group[0];
      const pin = group.length > 1 ? makeClusterPin(group) : makeMapPin(place);
      if (group.length === 1) styleMapPin(pin, place, walk);
      const center = group.reduce(([x, y], item) => [x + item.pixel[0], y + item.pixel[1]], [0, 0]);
      pin.style.left = (group.length === 1 ? pixel[0] : center[0] / group.length) / 4 + "%";
      pin.style.top = (group.length === 1 ? pixel[1] : center[1] / group.length) / 2.3 + "%";
      layer.append(pin);
    });
  }

  function refreshMap(fit = false) {
    const walk = showRouteOnMap ? route : null;
    const status = `${places.filter(place => pinStatus(place.id)).length} / ${places.length} 处点亮`;
    $("trail-map-progress").textContent = status;
    $("trail-desktop-map-progress").textContent = status;
    for (const id of ["trail-map-scope", "trail-desktop-map-scope"]) {
      const scope = $(id);
      scope.hidden = !route;
      scope.textContent = walk ? "返回全部点位" : "查看当前路线";
    }
    $("trail-panel-all-points").hidden = !walk;
    $("trail-mobile-continue").textContent = "探索路线";
    const points = walk && mobileLayout.matches ? walk.ids.map(id => byId.get(id)) : places;
    $("trail-map-caption").textContent = mobileLayout.matches ? "双指缩放 · 拖动地图 · 点数字查看站点" : walk ? "虚线表示站点顺序。步行请参考导航。" : "老照片 · 待探索　灯笼 · 已探索　阅 · 线上";
    if (!mapLoaded) drawSchematic(points, walk);
    updateMap(points, walk, fit);
  }

  function updateMap(points, walk, fit) {
    if (!mapAttempted) {
      mapAttempted = true;
      try {
        mapView = new maplibregl.Map({
          container: routeMap, style: "https://tiles.openfreemap.org/styles/positron",
          center: [120.624, 31.31], zoom: 14, maxZoom: 19, cooperativeGestures: false,
          pixelRatio: Math.min(window.devicePixelRatio || 1, mobileLayout.matches ? 1.5 : 2),
          fadeDuration: mobileLayout.matches ? 0 : 150,
          attributionControl: { compact: true }
        });
        mapView.scrollZoom.enable();
        mapView.addControl(new maplibregl.NavigationControl({ showCompass: false }));
        mapView.once("load", () => {
          mapLoaded = true;
          mapView.addSource("trail-path", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
          mapView.addLayer({ id: "trail-path", type: "line", source: "trail-path", paint: {
            "line-color": "#285549", "line-width": 4, "line-dasharray": [1.2, 1.4]
          } });
          schematic.hidden = true;
          mapView.on("moveend", renderMapPins);
          refreshMap(true);
        });
      } catch {
        routeMap.hidden = true;
      }
      return;
    }
    if (!mapLoaded) return;
    mappedPoints = points;
    mappedWalk = walk;
    if (fit) mapView.resize();
    const routeCoordinates = walk?.ids.map(id => {
      const place = byId.get(id);
      return [place.lng, place.lat];
    });
    if (drawnPath !== walk) {
      drawnPath = walk;
      mapView.getSource("trail-path").setData({
        type: "FeatureCollection",
        features: walk ? [{ type: "Feature", geometry: { type: "LineString", coordinates: routeCoordinates } }] : []
      });
    }
    if (fit) {
      const bounds = new maplibregl.LngLatBounds();
      (routeCoordinates || points.map(place => [place.lng, place.lat])).forEach(point => bounds.extend(point));
      const panelOpen = !$("trails").hidden;
      const padding = !mobileLayout.matches && panelOpen
        ? { top: 180, bottom: 130, left: 80, right: $("trails").offsetWidth + 48 }
        : { top: 180, bottom: 140, left: 48, right: 48 };
      mapView.fitBounds(bounds, { padding, maxZoom: 16.5, duration: 0 });
    }
    renderMapPins();
    updatePositionPin();
  }

  function renderMapPins() {
    const groups = groupPoints(mappedPoints, place => {
      const point = mapView.project([place.lng, place.lat]);
      return [point.x, point.y];
    }, mobileLayout.matches ? 52 : 0);
    const shown = new Set();
    for (const group of groups) {
      const { place } = group[0];
      const clustered = group.length > 1;
      const id = clustered ? group.map(item => item.place.id).sort().join(",") : place.id;
      shown.add(id);
      let marker = mapPins.get(id);
      if (!marker) {
        const element = clustered ? makeClusterPin(group) : makeMapPin(place);
        const lng = group.reduce((sum, item) => sum + item.place.lng, 0) / group.length;
        const lat = group.reduce((sum, item) => sum + item.place.lat, 0) / group.length;
        marker = new maplibregl.Marker({ element }).setLngLat([lng, lat]).addTo(mapView);
        mapPins.set(id, marker);
      }
      if (!clustered) styleMapPin(marker.getElement(), place, mappedWalk);
    }
    for (const [id, marker] of mapPins) {
      if (shown.has(id)) continue;
      marker.remove();
      mapPins.delete(id);
    }
  }

  function updatePositionPin() {
    if (!mapLoaded) return;
    if (!fix || !route || !isInsideSuzhou(fix)) {
      positionPin?.remove();
      positionPin = null;
      return;
    }
    if (!positionPin) {
      const element = document.createElement("span");
      element.className = "trail-position-pin";
      element.setAttribute("aria-label", "当前位置");
      positionPin = new maplibregl.Marker({ element }).setLngLat([fix.lng, fix.lat]).addTo(mapView);
    } else {
      positionPin.setLngLat([fix.lng, fix.lat]);
    }
  }

  function baiduTrailUrl(place, origin) {
    const url = new URL(origin ? "https://api.map.baidu.com/direction" : "https://api.map.baidu.com/marker");
    url.searchParams.set("coord_type", "wgs84");
    url.searchParams.set("output", "html");
    url.searchParams.set("src", "webapp.gusu.trails");
    if (origin) {
      url.searchParams.set("mode", "walking");
      url.searchParams.set("region", "苏州");
      url.searchParams.set("origin", `name:当前位置|latlng:${origin.lat},${origin.lng}`);
      url.searchParams.set("destination", `name:${place.cn}|latlng:${place.lat},${place.lng}`);
    } else {
      url.searchParams.set("location", `${place.lat},${place.lng}`);
      url.searchParams.set("title", place.cn);
      url.searchParams.set("content", "姑苏寻影探索点");
    }
    return url.href;
  }

  function renderLocation() {
    let message = locationMessage;
    const id = mode === "field" && nextStop();
    const pending = id && !canOpen(id);
    if (fix && pending) {
      message = `距下一站 ${formatDistance(distanceMeters(fix, byId.get(id)))} · 定位误差约 ${Math.ceil(fix.accuracy)} 米`;
      if (fix.accuracy > maxAccuracy) message += "。请在开阔处稍等。";
    }
    const link = $("trail-directions");
    if (id && link) {
      const origin = pending && fix && isInsideSuzhou(fix) ? fix : null;
      link.href = baiduTrailUrl(byId.get(id), origin);
      link.textContent = origin ? "百度步行导航 ↗" : "百度地图看点位 ↗";
      link.title = origin ? "用当前位置作为起点，在百度地图规划步行路线" : "";
    }
    if (locationStatus.textContent !== message) locationStatus.textContent = message;
  }

  function stopLocation(message = "") {
    watchVersion += 1;
    if (watchId !== null) navigator.geolocation.clearWatch(watchId);
    watchId = null;
    clearTimeout(fixTimer);
    fix = null;
    locationMessage = message;
    updatePositionPin();
    renderLocation();
  }

  function startLocation() {
    if (mode !== "field" || !nextStop() || canOpen(nextStop())) return;
    stopLocation();
    if (!window.isSecureContext || !navigator.geolocation) {
      locationMessage = "当前页面无法定位。请在 HTTPS 页面打开，或先使用线上体验。";
      renderLocation();
      return;
    }
    const version = watchVersion;
    locationMessage = "正在获取位置，请保持页面打开。";
    watchId = navigator.geolocation.watchPosition(position => {
      if (version !== watchVersion || document.hidden) return;
      const id = nextStop();
      const coords = position.coords;
      const latest = { lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy };
      if (![latest.lat, latest.lng, latest.accuracy, position.timestamp].every(Number.isFinite) || Date.now() - position.timestamp > 15000) return;
      fix = latest;
      clearTimeout(fixTimer);
      fixTimer = setTimeout(() => {
        fix = null;
        locationMessage = "正在等待最新位置。";
        updatePositionPin();
        renderLocation();
      }, 15000);
      updatePositionPin();
      if (id && fix.accuracy <= maxAccuracy && distanceMeters(fix, byId.get(id)) <= arrivalRadius) {
        const saved = writeProgress({ id: route.id, mode }, record => { record.arrived[id] = new Date().toISOString(); record.arrivalMethods ||= {}; record.arrivalMethods[id] = "gps"; });
        if (!saved) {
          stopLocation("无法保存到点记录。请检查浏览器存储设置后重试。");
        } else {
          stopLocation("已抵达 " + name(id) + "，可以打开历史线索。");
          window.GusuLog?.record("arrival_unlock", {place:id, action:"gps", mode});
          renderWorkspace();
        }
      }
      renderLocation();
    }, error => {
      if (version !== watchVersion) return;
      stopLocation(error.code === 1 ? "定位权限未开启。可调整浏览器设置后重试，或暂停后选择线上体验。" : "暂时无法获取位置。请在开阔处重新定位。");
      renderCurrent(nextStop());
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 });
    renderCurrent(nextStop());
  }

  function showDialog() {
    if (!dialog.open) dialog.showModal();
    $("trail-dialog-title").focus();
    dialog.scrollTop = 0;
  }

  function openPlaceComparison(place) {
    window.GusuFieldRecord.dispose();
    content.innerHTML = `<div class="trail-dialog-head"><div><p class="trail-kicker">古今对照</p><h2 id="trail-dialog-title" tabindex="-1">${place.cn}</h2></div><button type="button" class="trail-dialog-close" data-action="close" aria-label="关闭">×</button></div>
      <p class="trail-note">拖动中间的分界线，对照同一地点的过去与今天。</p>
      <div class="place-comparison" style="--split:50%"><img src="${place.nowPhoto}" alt="${place.cn}今日重拍"><img class="place-comparison-old" src="${place.oldPhoto}" alt="${place.cn}历史照片"><span class="place-split-line" aria-hidden="true"></span><span class="place-era past">旧影</span><span class="place-era now">今景</span><input type="range" min="0" max="100" value="50" aria-label="调整古今照片分界线" data-place-comparison></div>
      <div class="place-comparison-credits"><span>${place.oldCredit}</span><span>${place.nowCredit}</span></div>
      <div class="trail-actions"><button type="button" class="trail-btn" data-comparison-swap aria-pressed="false">交换左右古今</button><button type="button" class="trail-btn" data-comparison-back="${place.id}">返回地点详情</button></div>`;
    window.GusuLog?.record("comparison_open", {place: place.id});
    showDialog();
  }
  dialog.addEventListener('input', event => {
    if (event.target.matches('[data-place-comparison]')) event.target.parentElement.style.setProperty('--split', event.target.value + '%');
  });

  function openMapPlace(place) {
    const { id } = place;
    if (canOpen(id)) {
      openTask(id);
      return;
    }
    const fieldWalk = cardRoute(id, "field");
    const previewWalk = cardRoute(id, "preview");
    const walks = trailRoutes.filter(walk => walk.ids.includes(id));
    const status = pinStatus(id);
    const photoLocked = mode === "field" && walks.length && !fieldWalk;
    content.innerHTML = `<div class="trail-dialog-head"><div><p class="trail-kicker">${status === "field" ? "现场已点亮" : status === "preview" ? "已线上探索" : "姑苏寻影地图"}</p>
      <h2 id="trail-dialog-title" tabindex="-1">${place.cn}</h2></div><button type="button" class="trail-dialog-close" data-action="close" aria-label="关闭">×</button></div>
      ${window.GusuReader.markup('place-' + id, [place.cn, (trailClues[id] || postcardScenes[id])?.prompt || place.shotTip], {observation:true})}
      ${photoLocked ? `<figure class="adventure-place-preview"><img src="${place.nowPhoto}" alt="${place.cn}今日街景"></figure><p class="adventure-lock">${route?.ids.includes(id) && id === nextStop() ? '到达附近后，解锁本站观察挑战。' : '按照路线完成前面的站点后，开启本站探索。'}</p>` : `<figure class="trail-card-archive"><img src="${place.oldPhoto}" alt="${place.cn}历史照片"><figcaption>${place.oldCredit}</figcaption></figure>`}
      <div class="trail-actions">
        ${fieldWalk ? `<button type="button" class="trail-btn trail-primary" data-card="${id}" data-walk="${fieldWalk.id}" data-kind="field">查看现场卡片</button>` : ""}
        ${previewWalk ? `<button type="button" class="trail-btn" data-card="${id}" data-walk="${previewWalk.id}" data-kind="preview">查看线上卡片</button>` : ""}
        ${walks.map(walk => `<button type="button" class="trail-btn" data-map-route="${walk.id}">${walk === route ? "继续当前路线" : walk.name} →</button>`).join("")}
        ${photoLocked ? "" : `<button type="button" class="trail-btn" data-action="postcard-gallery" data-scan-place="${id}">扫描明信片</button>`}
        ${photoLocked ? "" : `<button type="button" class="trail-btn" data-archive-place="${id}">古今照片对照</button>`}
      </div>`;
    showDialog();
  }

  function openArrivalQuiz() {
    const id = nextStop();
    if (mode !== "field" || !id || canOpen(id)) return;
    stopLocation("定位已暂停，可通过现场观察解锁。");
    arrivalQuiz = {id, routeId:route.id, attempts:0};
    const observation = trailObservations[id], clue = trailClues[id];
    content.innerHTML = `<div class="trail-dialog-head"><div><p class="trail-kicker">定位恢复 · 现场观察</p><h2 id="trail-dialog-title" tabindex="-1">${name(id)}</h2></div><button type="button" class="trail-dialog-close" data-action="close" aria-label="关闭">×</button></div><p>${clue.prompt}</p><h3>${observation.question}</h3><div class="postcard-choices">${observation.choices.map((choice,i) => `<button type="button" class="trail-btn" data-arrival-answer="${i}">${choice}</button>`).join("")}</div><p id="arrival-answer-status" role="status" aria-live="polite"></p><div class="trail-actions"><button type="button" class="trail-btn" data-action="arrival-unavailable">现场看不清，先看古今对照</button></div><p class="trail-note">答对可继续 AR；此入口记录为观察题解锁，不是 GPS 到场验证。</p>`;
    showDialog();
  }

  function openTask(id) {
    if (!canOpen(id)) return;
    window.GusuReader?.stop();
    task = { route, mode, id };
    const saved = trip().cards[id];
    if (saved) {
      openCard(route, mode, id);
      return;
    }
    window.GusuFieldRecord.dispose();
    discoveryEditor = null;
    revealed = false;
    const place = byId.get(id);
    const clue = trailClues[id];
    const observation = trailObservations[id];
    const field = mode === "field";
    const [x, y, width, height] = clue.region;
    content.innerHTML = `<div class="trail-dialog-head"><div><p class="trail-kicker">${labelFor(mode)} · 第 ${route.ids.indexOf(id) + 1} 站 · ${clue.type}</p>
      <h2 id="trail-dialog-title" tabindex="-1">${field ? "看看今天的" + place.cn : clue.title}</h2><p>${place.cn}</p></div><button type="button" class="trail-dialog-close" data-action="close" aria-label="关闭">×</button></div>
      <p class="trail-task-prompt">${field ? "先停在安全的位置，带着下面的问题看看现场。完成观察后，打开古今对照，留下你的发现。" : clue.prompt}</p>
      ${window.GusuReader.markup('observe-' + id, ['先停在安全位置，听完提示后可以暂时不看屏幕。', place.cn, clue.prompt, observation.question, '给自己一点时间看看周围，准备好后再回到页面回答。'], {observation:true})}
      ${field ? `<ol class="adventure-task-steps" aria-label="本站探索步骤"><li class="is-current">01 现场观察</li><li>02 古今对照</li><li>03 收集记忆</li></ol>
      <section id="postcard-quiz" class="postcard-task-panel adventure-question">
        <p class="trail-kicker">抬头找找 · 本站挑战</p><p>${clue.prompt}</p><h3>${observation.question}</h3>
        <div class="postcard-choices">${observation.choices.map((choice, index) => `<button type="button" class="trail-btn" data-observation="${index}">${choice}</button>`).join("")}</div>
        <p class="trail-note" id="postcard-quiz-status" role="status"></p>
      </section><div class="postcard-field-actions">
        <button type="button" class="trail-btn" data-action="scan-postcard">用明信片探索 AR <small>可选体验</small></button>
        <button type="button" class="trail-btn" data-action="paper-observed">现场看不清，直接看古今对照 <small>继续观察与记录</small></button>
        <button type="button" class="trail-btn" data-action="show-observation">回到观察题 <small>带着问题看现场</small></button>
      </div>${postcardScannerMarkup(clue, true)}` : ""}
      <div class="trail-comparison" id="trail-comparison" ${field ? "hidden" : ""}><figure><div class="trail-marked-photo"><img ${field ? "data-src" : "src"}="${place.oldPhoto}" alt="${place.cn}历史照片">
        <button type="button" class="trail-region" data-action="reveal" aria-label="查看照片里的线索" aria-controls="trail-reveal" aria-expanded="false" style="--x:${x}%;--y:${y}%;--w:${width}%;--h:${height}%"><span aria-hidden="true">+</span></button>
        </div><figcaption>${place.oldCredit}</figcaption></figure>
        <figure id="trail-modern"><img ${field ? "data-src" : "src"}="${place.nowPhoto}" alt="${place.cn}现代重拍"><figcaption>${place.nowCredit}</figcaption></figure></div>
      ${field ? "" : `<p class="trail-note trail-photo-hint">找到细节了吗？点照片里的标记看看。</p><div class="trail-actions"><button type="button" class="trail-btn" data-action="reveal">揭示照片线索</button>
        <button type="button" class="trail-btn" data-action="postcard-gallery" data-scan-place="${id}">扫描明信片</button></div>`}
      <section id="trail-reveal" class="trail-reveal" hidden><p class="trail-kicker">你发现了 / DISCOVERED</p><h3 tabindex="-1">${clue.label}</h3><p>${clue.story}</p>${window.GusuReader.markup("story-" + id, [place.cn, clue.story])}
      ${field ? '<div id="trail-camera-options" class="trail-actions" hidden><button type="button" class="trail-btn" data-action="spatial-ar">空间 AR 放置旧照</button><button type="button" class="trail-btn" data-action="camera">手动叠加</button></div><p id="trail-ar-status" class="trail-note" tabindex="-1" role="status"></p>' : ""}
      ${window.GusuFieldRecord.markup()}
      <div class="trail-actions"><button type="button" class="trail-btn trail-primary" data-action="collect">保存发现卡</button><button type="button" class="trail-btn" data-action="collect-skip">暂不记录，收下卡片</button></div><p id="trail-dialog-status" role="status"></p></section>`;
    discoveryEditor = window.GusuFieldRecord.mount(content.querySelector(".field-record"));
    showDialog();
  }

  function postcardScannerMarkup(clue, field = false) {
    return `<section id="postcard-scanner" class="postcard-task-panel" hidden>
        <div class="postcard-scan-view"><video muted playsinline autoplay></video>
          <div class="postcard-ar-scene" hidden></div>
        </div>
        <p id="postcard-scan-status" class="trail-note" role="status"></p>
        <div id="postcard-ar-note" class="postcard-ar-note" hidden>
          <p class="trail-kicker">纸上姑苏 · 场景插画</p><h3 tabindex="-1">${clue.label}</h3><p>${clue.story}</p>
        </div>
        <div class="postcard-scan-actions">
          <button type="button" class="trail-btn" data-action="stop-postcard-scan">关闭相机</button>
          <button type="button" class="trail-btn" data-action="postcard-clue" aria-expanded="false" aria-controls="postcard-ar-note" hidden>卡面线索</button>
          <button type="button" class="trail-btn" id="postcard-ar-photo-toggle" aria-pressed="false" hidden>今日重拍</button>
          <button type="button" class="trail-btn" id="postcard-ar-replay" hidden>重播展开</button>
          <button type="button" class="trail-btn" id="postcard-ar-feature" aria-pressed="false" hidden>特色互动</button>
          ${field ? '<button type="button" class="trail-btn trail-primary" data-action="open-scanned-story" hidden>查看古今与记录 →</button>' : ""}
        </div>
      </section>`;
  }

  function openPostcardDemo(id, focusPicker = false) {
    const place = byId.get(id);
    if (!place) return;
    const clue = trailClues[id] || postcardScenes[id];
    stopPostcardScan();
    task = null;
    content.innerHTML = `<div class="trail-dialog-head"><div><p class="trail-kicker">扫描明信片</p>
      <h2 id="trail-dialog-title" tabindex="-1">输入编号扫描明信片</h2></div>
      <button type="button" class="trail-dialog-close" data-action="close" aria-label="关闭">×</button></div>
      <label class="postcard-scene-choice" for="postcard-scene-choice">输入明信片编号
        <input id="postcard-scene-choice" type="text" inputmode="numeric" pattern="[0-9]{1,2}" maxlength="2" autocomplete="off" placeholder="例如 06" aria-describedby="postcard-number-status">
      </label>
      <p id="postcard-number-status" class="trail-note" role="status">输入卡片上的数字编号，例如 06（平江路）。</p>
      <p class="trail-task-prompt">输入编号后，打开相机对准明信片正面的旧照。请保持纸卡完整、光线均匀。</p>
      <div class="trail-actions"><button type="button" class="trail-btn trail-primary" data-action="scan-postcard">打开相机扫描</button></div>
      ${postcardScannerMarkup(clue)}`;
    showDialog();
    if (focusPicker) $("postcard-scene-choice").focus();
  }

  function revealTask(showPhotos = true) {
    window.GusuReader?.stop();
    stopPostcardScan();
    revealed = true;
    content.querySelectorAll('.adventure-task-steps li').forEach((step, index) => {
      step.classList.toggle('is-current', index === 1);
      if (index === 0) step.textContent = '✓ 已观察';
    });
    if (showPhotos) {
      const comparison = $("trail-comparison");
      comparison.querySelectorAll("img[data-src]").forEach(image => {
        image.src = image.dataset.src;
        delete image.dataset.src;
      });
      comparison.hidden = false;
      if ($("trail-camera-options")) $("trail-camera-options").hidden = false;
    }
    if ($("postcard-quiz")) $("postcard-quiz").hidden = true;
    $("trail-reveal").hidden = false;
    const marker = content.querySelector(".trail-region");
    marker.setAttribute("aria-expanded", "true");
    marker.querySelector("span").textContent = "✓";
    $("trail-reveal").querySelector("h3").focus();
  }

  function stopPostcardScan() {
    postcardArt?.dispose();
    postcardArt = null;
    postcardScan?.stop();
    postcardScan = null;
    postcardRecognized = false;
    const panel = $("postcard-scanner");
    if (panel) panel.hidden = true;
  }

  function openPostcardScan(demoId, preview = false) {
    const field = task?.mode === "field";
    const place = byId.get(field ? task.id : demoId);
    if (!place) return;
    const panel = $("postcard-scanner");
    const video = panel.querySelector("video");
    const view = video.parentElement;
    if (postcardScan && view.classList.contains("is-preview") === preview) return;
    stopPostcardScan();
    view.classList.toggle("is-preview", preview);
    const art = createPostcardAR(view, place, trailClues[place.id] || postcardScenes[place.id]);
    postcardArt = art;
    const storyButton = panel.querySelector('[data-action="open-scanned-story"]');
    const clueButton = panel.querySelector('.postcard-scan-actions [data-action="postcard-clue"]');
    const photoButton = $("postcard-ar-photo-toggle");
    const replayButton = $("postcard-ar-replay");
    const featureButton = $("postcard-ar-feature");
    featureButton.hidden=true;
    featureButton.setAttribute('aria-pressed','false');
    featureButton.onclick=()=>featureButton.setAttribute('aria-pressed',String(art.toggleDetail()));
    const closeButton = panel.querySelector('[data-action="stop-postcard-scan"]');
    const scanStatus = $("postcard-scan-status");
    if (field) $("postcard-quiz").hidden = true;
    $("postcard-ar-note").hidden = true;
    panel.hidden = false;
    closeButton.textContent = preview ? "关闭预览" : "关闭相机";
    if (storyButton) storyButton.hidden = true;
    clueButton.hidden = photoButton.hidden = replayButton.hidden = true;
    replayButton.onclick = art.replay;
    clueButton.setAttribute("aria-expanded", "false");
    photoButton.setAttribute("aria-pressed", "false");
    photoButton.onclick = () => {
      const show = photoButton.getAttribute("aria-pressed") !== "true";
      photoButton.setAttribute("aria-pressed", String(show));
      art.showPhoto(show);
    };
    let aspect;
    function update({ message, corners, recognized, failed, referenceAspect }) {
      if (failed) postcardScan = null;
      if (referenceAspect) aspect = referenceAspect;
      if (video.videoWidth) view.style.setProperty("--scan-ratio", video.videoWidth / video.videoHeight);
      const visible = art.update(corners, aspect);
      if (recognized && !postcardRecognized) window.GusuLog?.record("ar_recognized", {place: place.id, preview});
      if (failed) window.GusuLog?.record("ar_failed", {place: place.id, preview});
      postcardRecognized ||= Boolean(recognized);
      if (storyButton) storyButton.hidden = !postcardRecognized;
      clueButton.hidden = photoButton.hidden = !postcardRecognized;
      replayButton.hidden = !postcardRecognized || matchMedia("(prefers-reduced-motion: reduce)").matches;
      photoButton.disabled = !visible;
      replayButton.disabled = !visible;
      featureButton.disabled = !visible;
      const status = visible ? (preview ? "动画预览 · 可重播展开，或点亮卡面上的线索。" : "纸上场景已展开。试着轻轻倾斜纸卡，或点亮卡面上的线索。")
        : !failed && postcardRecognized ? "把正面旧照移回画面，继续看纸上场景。" : message;
      if (scanStatus.textContent !== status) scanStatus.textContent = status;
    }
    if (preview) {
      const archive = view.querySelector(".postcard-ar-archive img");
      const render = () => {
        if (!view.clientWidth || !view.clientHeight) return;
        const ratio = archive.naturalWidth / archive.naturalHeight || 1.5;
        const height = Math.min(.62, .69 * view.clientWidth / view.clientHeight / ratio);
        const width = height * ratio * view.clientHeight / view.clientWidth;
        const left = (1 - width) / 2;
        const right = 1 - left;
        const top = .82 - height;
        const corners = [[left + .025, top + .055], [right - .02, top], [right + .01, .81], [left - .025, .855]];
        update({ corners, recognized: true, referenceAspect: ratio });
      };
      const observer = new ResizeObserver(render);
      observer.observe(view);
      archive.addEventListener("load", render);
      postcardScan = { stop() { observer.disconnect(); archive.removeEventListener("load", render); } };
      render();
    } else {
      scanStatus.textContent = "正在开启相机…";
      postcardScan = scanPostcard({ imageUrl: place.oldPhoto, video, field, update });
    }
    panel.scrollIntoView({ block: "nearest" });
  }

  function openCard(walk, kind, id, justCollected = false) {
    window.GusuFieldRecord.dispose();
    task = { route: walk, mode: kind, id };
    const place = byId.get(id);
    const clue = trailClues[id];
    const record = trip(walk, kind).cards[id];
    content.innerHTML = `<div class="trail-dialog-head"><div><p class="trail-kicker">${justCollected ? "新卡片已入册" : "历史卡片"} · ${labelFor(kind)} · ${formatDay(record.date)}</p>
      <h2 id="trail-dialog-title" tabindex="-1">${place.cn}</h2><p>${clue.label}</p></div><button type="button" class="trail-dialog-close" data-action="close" aria-label="关闭">×</button></div>
      <figure class="trail-card-archive"><img src="${place.oldPhoto}" alt="${place.cn}历史照片"><span class="trail-card-seal" aria-hidden="true">${kind === "field" ? "现场寻得" : "线上寻得"}</span><figcaption>${place.oldCredit}</figcaption></figure>
      <p class="trail-card-story">${clue.story}</p>${window.GusuReader.markup("card-" + id, [place.cn, clue.story])}<p id="trail-personal-note" class="trail-personal-note" hidden></p><section id="trail-personal-media" class="field-record" hidden aria-label="我的现场记录"></section>${record.note || record.mediaKey ? '<button type="button" class="trail-text-btn" data-action="delete-discovery">删除我的记录</button>' : ""}<p class="trail-note">${kind === "field" ? (trip(walk, kind).arrivalMethods?.[id] === "observation" ? "现场观察题解锁" : trip(walk, kind).arrivalMethods?.[id] === "gps" ? "GPS 附近到站解锁" : "现场探索记录") : "线上体验记录"} · 个人内容仅存于当前浏览器</p>
      <div class="trail-actions"><button class="trail-btn trail-primary" type="button" data-action="${justCollected ? "continue" : "close"}">${justCollected ? (nextStop(walk, kind) ? "回到路线，前往下一站" : "生成探索纪念卡") : "完成"}</button>
      <button type="button" class="trail-btn" data-archive-place="${id}">回看古今对照</button>
      <button type="button" class="trail-btn" data-action="download-card">保存卡片 ↓</button></div><p id="trail-dialog-status" role="status"></p>`;
    if (record.mediaKey) { $("trail-personal-media").hidden = false; window.GusuFieldRecord.show($("trail-personal-media"), record.mediaKey); }
    if (record.note) {
      $("trail-personal-note").hidden = false;
      $("trail-personal-note").textContent = "我的发现 · " + record.note;
    }
    showDialog();
  }

  function renderJournal() {
    const kinds = ['field', 'preview'];
    const records = trailRoutes.flatMap(walk => kinds.map(kind => ({ walk, kind, done: count(walk, kind), record: trip(walk, kind) })))
      .filter(item => item.done || Object.keys(item.record.arrived).length);
    const recentTime = item => Math.max(0, ...Object.values(item.record.cards).map(card => Date.parse(card.date) || 0));
    const unfinished = records.filter(item => item.done < item.walk.ids.length).sort((a, b) => recentTime(b) - recentTime(a));
    const last = progress.last;
    const savedWalk = routeById.get(last?.id);
    const resume = unfinished.find(item => item.walk.id === last?.id && item.kind === last?.mode) || unfinished[0]
      || (savedWalk && !records.some(item => item.walk === savedWalk && item.done === item.walk.ids.length) ? { walk: savedWalk, kind: null, done: 0 } : null);
    const visitedIds = new Set(records.flatMap(item => Object.keys(item.record.cards)));
    const completed = records.filter(item => item.done === item.walk.ids.length);
    $("trail-footprint-overview").innerHTML = `<div class="footprint-stats"><span><b>${visitedIds.size}</b>探索地点</span><span><b>${completed.length}</b>完成路线</span></div>
      ${resume ? `<section class="footprint-resume"><p class="trail-kicker">${resume.kind ? '接着上次，继续走' : '你选好的下一段旅程'}</p><h3>${resume.walk.name}</h3><p>${resume.done} / ${resume.walk.ids.length} 站${resume.kind ? ' · ' + labelFor(resume.kind) : ' · 尚未出发'}</p>
        <progress max="${resume.walk.ids.length}" value="${resume.done}" aria-label="上次路线完成进度"></progress>
        <p class="footprint-next">${resume.kind ? '下一站 · ' + name(nextStop(resume.walk, resume.kind)) : '选择现场漫步或线上体验，即可开始。'}</p>
        <button type="button" class="trail-btn trail-primary" data-resume-walk="${resume.walk.id}" data-kind="${resume.kind || ''}">${resume.kind ? '继续探索' : '准备出发'}</button></section>` : ''}
      <p class="footprint-help">探索记录会自动保存在当前浏览器。走完一条路线，就能留下一张专属纪念卡。</p>`;
    document.querySelectorAll('[data-journal]').forEach(button => button.setAttribute('aria-pressed', button.dataset.journal === journalMode));
    const entries = records.filter(item => item.done && (journalMode === 'all' || item.kind === journalMode));
    $("trail-journal-list").innerHTML = entries.length ? entries.map(({walk, kind, done}) => `<section class="trail-journal-entry">
      <div class="trail-journal-head"><div><h3>${walk.name}</h3><p>${done} / ${walk.ids.length} 站 · ${labelFor(kind)}</p></div>
      <button type="button" class="trail-btn" data-summary="${walk.id}" data-kind="${kind}">${done === walk.ids.length ? '生成探索纪念卡' : '回看探索记录'}</button></div>
      <div class="trail-mini-cards">${walk.ids.filter(id => trip(walk, kind).cards[id]).map(id => `<button type="button" data-card="${id}" data-walk="${walk.id}" data-kind="${kind}"><img src="${byId.get(id).thumbPhoto}" alt="${name(id)}旧照" loading="lazy"><span>${name(id)}</span><small>${formatDay(trip(walk, kind).cards[id].date)}</small></button>`).join('')}</div></section>`).join('')
      : `<div class="trail-empty"><div><b>${journalMode === 'all' ? '你的姑苏足迹，从第一站开始' : '还没有' + (journalMode === 'field' ? '现场漫步' : '线上探索') + '记录'}</b><p>探索地点后，旧照、今景与发现会自动收在这里，无需另外写手记。</p></div><a class="trail-btn" href="#trails">去选一条路线</a></div>`;
  }

  function openSummary(walk, kind) {
    window.GusuFieldRecord.dispose();
    task = { route: walk, mode: kind };
    const ids = walk.ids.filter(id => trip(walk, kind).cards[id]);
    content.innerHTML = `<div class="trail-dialog-head"><div><p class="trail-kicker">${labelFor(kind)} · ${ids.length === walk.ids.length ? "路线已完成" : "探索进行中"}</p>
      <h2 id="trail-dialog-title" tabindex="-1">${walk.name}</h2><p>已探索 ${ids.length} 处地点，收集 ${ids.length} 张历史卡片。</p></div><button type="button" class="trail-dialog-close" data-action="close" aria-label="关闭">×</button></div>
      <ol class="trail-summary-list">${walk.ids.map((id, index) => `<li><b>${index + 1}</b><span>${name(id)}</span><small>${ids.includes(id) ? trailClues[id].label : "待探索"}</small>
      ${ids.includes(id) ? `<button type="button" class="trail-text-btn" data-card="${id}" data-walk="${walk.id}" data-kind="${kind}">看卡片</button>` : ""}</li>`).join("")}</ol>
      <div class="trail-actions"><button type="button" class="trail-btn trail-primary" data-action="download-summary">保存探索纪念卡</button><button type="button" class="trail-btn" data-action="summary-map">查看路线地图</button></div>
      <p id="trail-dialog-status" role="status"></p>`;
    showDialog();
  }

  async function exportRecord({ route: walk, mode: kind, id }, button) {
    const status = $("trail-dialog-status");
    const ids = id ? [id] : walk.ids.filter(item => trip(walk, kind).cards[item]);
    if (!ids.length) return;
    button.disabled = true;
    status.textContent = "正在生成纪念图…";
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 900;
      canvas.height = id ? (trip(walk, kind).cards[id].note ? 1200 : 970) : 530 + 142 * ids.length;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#f6f0e4";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "#173c33";
      ctx.fillRect(0, 0, 900, 178);
      const print = (str, x, y, size, color = "#173c33", width = 780, localize = true) => {
        ctx.font = `${size}px "Microsoft YaHei", "PingFang SC", sans-serif`;
        ctx.fillStyle = color;
        ctx.fillText(localize ? (window.GusuI18n?.t(str) || str) : str, x, y, width);
      };
      const paragraph = (str, y) => {
        let line = "";
        ctx.font = '24px "Microsoft YaHei", "PingFang SC", sans-serif';
        for (const char of str) {
          if (char === "\n" || ctx.measureText(line + char).width > 770) {
            print(line, 60, y, 24, "#173c33", 780, false);
            y += 35;
            line = "";
          }
          if (char !== "\n") line += char;
        }
        if (line) print(line, 60, y, 24, "#173c33", 780, false);
        return y + 35;
      };
      print("GUSU FOOTPRINTS  /  我的姑苏足迹", 60, 61, 24, "#eed3a5");
      print(id ? name(id) : walk.name, 60, 128, 48, "#fff9ec");
      print(labelFor(kind) + " · " + (id ? formatDay(trip(walk, kind).cards[id].date) : `${ids.length} / ${walk.ids.length} 站`), 60, 222, 26);
      if (!id) {
        const stops = walk.ids.map(stop => byId.get(stop));
        const points = stops.map((place, index) => [110 + index * 680 / Math.max(1, stops.length - 1), 345 + (index % 2) * 30]);
        ctx.fillStyle = '#e5eadf';ctx.fillRect(60, 250, 780, 220);
        ctx.strokeStyle = '#315e4c';ctx.lineWidth = 3;ctx.beginPath();
        points.forEach(([x,y], index) => index ? ctx.lineTo(x,y) : ctx.moveTo(x,y));ctx.stroke();
        points.forEach(([x,y], index) => {
          ctx.fillStyle = ids.includes(walk.ids[index]) ? '#214f42' : '#9daaa0';
          ctx.beginPath();ctx.arc(x,y,15,0,Math.PI*2);ctx.fill();
          ctx.textAlign = 'center';print(String(index+1),x,y+6,16,'#fff');
          print(stops[index].cn,x,420,18,'#214f42',125);ctx.textAlign = 'left';
        });
        print('沿途足迹 · 按探索顺序',80,278,18,'#53675a');
      }
      for (const [index, stop] of ids.entries()) {
        const place = byId.get(stop);
        const image = await loadImage(place.oldPhoto);
        if (id) {
          const ratio = Math.min(780 / image.width, 455 / image.height);
          ctx.drawImage(image, (900 - image.width * ratio) / 2, 244, image.width * ratio, image.height * ratio);
          print(place.oldCredit, 60, 733, 20);
          print(trailClues[id].label, 60, 781, 31);
          const y = paragraph(window.GusuI18n?.t(trailClues[id].story) || trailClues[id].story, 826);
          const note = trip(walk, kind).cards[id].note;
          if (note) paragraph((window.GusuI18n?.t("我的发现 · ") || "我的发现 · ") + note.replace(/\s+/g, " "), y + 11);
        } else {
          const y = 490 + index * 142;
          drawCover(ctx, image, 60, y, 182, 107);
          print(name(stop), 265, y + 27, 30);
          print(trailClues[stop].label, 265, y + 62, 23);
          print(place.oldCredit, 265, y + 95, 18, "#5b6259", 570);
        }
      }
      const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("Canvas export failed");
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `gusu-${kind}-${id || walk.id}.png`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      status.textContent = "纪念图已生成。";
    } catch {
      status.textContent = "暂时无法生成图片，请稍后重试。";
    } finally {
      button.disabled = false;
    }
  }

  function chooseRoute(walk, kind = null) {
    window.GusuReader?.stop();
    stopLocation();
    route = walk;
    mode = kind;
    showRouteOnMap = true;
    workspace.classList.remove("is-expanded");
    const infoButton = workspace.querySelector('[data-action="route-info"]');
    infoButton?.setAttribute("aria-expanded", "false");
    $("trails").hidden = false;
    $("trail-journal").hidden = true;
    const saved = writeProgress({ id: route.id, mode });
    renderOptions();
    renderWorkspace(true);
    if (!saved) locationStatus.textContent = "浏览器存储不可用，本次选择无法在刷新后恢复。";
    if (mobileLayout.matches) $("trails").scrollTop = 0;
    else workspace.scrollIntoView({ block: "start" });
    $("trail-workspace-title").focus({ preventScroll: true });
  }

  function mountMap() {
    $("trail-mobile-map-mount").append(mapWrap);
  }

  function returnFromCamera(openClue = true) {
    if (!cameraTask) return;
    const returnTask = cameraTask;
    cameraTask = null;
    stopCamera();
    setTrailCameraMode(false);
    showPage("home");
    mapView?.resize();
    workspace.scrollIntoView({ block: "start" });
    if (openClue && task === returnTask) {
      if (content.querySelector(".field-record")) discoveryEditor = window.GusuFieldRecord.mount(content.querySelector(".field-record"));
      showDialog();
    }
  }

  async function openSpatialAR() {
    if (task?.mode !== "field" || !canOpen(task.id)) return;
    const currentTask = task;
    const place = byId.get(task.id);
    stopCamera();
    dialog.close();
    const result = await spatialAR.start(place);
    if (task !== currentTask || pages.home.classList.contains("hidden")) return;
    if (content.querySelector(".field-record")) discoveryEditor = window.GusuFieldRecord.mount(content.querySelector(".field-record"));
    showDialog();
    const status = $("trail-ar-status");
    status.textContent = result.message || (result.placed ? "已返回历史线索。点照片上的标记，记录你看到的变化。" : "");
    if (status.textContent) status.focus();
  }

  function perform(action, button) {
    window.GusuLog?.record("trail_action", {action, mode: task?.mode || mode, place: task?.id});
    switch (action) {
      case "choose-another-route": openPanel("trails"); break;
      case "route-info": {
        const expanded = workspace.classList.toggle("is-expanded");
        button.setAttribute("aria-expanded", String(expanded));
        break;
      }
      case "map-scope":
        showRouteOnMap = !showRouteOnMap;
        refreshMap(true);
        break;
      case "current-trail":
        openPanel("trails");
        break;
      case "pause": chooseRoute(route); break;
      case "locate": startLocation(); break;
      case "close": dialog.close(); break;
      case "reveal": revealTask(); break;
      case "postcard-gallery": openPostcardDemo(button.dataset.scanPlace || "pingjiang"); break;
      case "preview-postcard": openPostcardScan(button.dataset.scanPlace, true); break;
      case "scan-postcard": {
        const input = $("postcard-scene-choice");
        if (input) {
          const value = input.value.trim();
          const index = /^\d{1,2}$/.test(value) ? Number(value) - 1 : -1;
          const place = places[index];
          if (!place) {
            input.setAttribute("aria-invalid", "true");
            $("postcard-number-status").textContent = `请输入 01–${String(places.length).padStart(2, "0")} 之间的有效编号。`;
            window.GusuLog?.record("postcard_number_invalid");
            input.focus(); break;
          }
          input.removeAttribute("aria-invalid");
          $("trail-dialog-title").textContent = `扫描${place.cn}明信片`;
          $("postcard-number-status").textContent = `${String(index + 1).padStart(2, "0")} · ${place.cn}`;
          window.GusuLog?.record("postcard_number_confirmed", {place: place.id});
          stopPostcardScan();
          openPostcardScan(place.id);
        } else openPostcardScan(button.dataset.scanPlace);
        break;
      }
      case "stop-postcard-scan": {
        const trigger = $("postcard-scanner").querySelector(".is-preview") ? "preview-postcard" : "scan-postcard";
        stopPostcardScan();
        content.querySelector(`[data-action="${trigger}"]`).focus();
        break;
      }
      case "postcard-clue": {
        if (!postcardRecognized) break;
        const note = $("postcard-ar-note");
        const open = note.hidden;
        note.hidden = !open;
        content.querySelectorAll('[data-action="postcard-clue"]').forEach(marker => marker.setAttribute("aria-expanded", String(open)));
        if (open) note.querySelector("h3").focus();
        break;
      }
      case "open-scanned-story":
        if (postcardRecognized) revealTask();
        break;
      case "paper-observed":
        window.GusuLog?.record("ar_alternative", {place:task?.id, action:"comparison"});
        revealTask(); break;
      case "show-observation":
        stopPostcardScan();
        $("postcard-quiz").hidden = false;
        $("postcard-quiz").querySelector("button").focus();
        break;
      case "spatial-ar": openSpatialAR(); break;
      case "camera":
        cameraTask = task;
        selectPlace(byId.get(task.id), false, false);
        dialog.close();
        startField(trailClues[task.id]);
        break;
      case "arrival-quiz": openArrivalQuiz(); break;
      case "arrival-unavailable":
        arrivalQuiz = null;
        openPlaceComparison(byId.get(nextStop()));
        break;
      case "delete-discovery": {
        const walk = task.route, kind = task.mode, id = task.id;
        const stored = readProgress(), record = stored.trips[key(walk, kind)]?.cards[id];
        if (!record) break;
        button.disabled = true;
        (async () => {
          try {
            const oldKey = record.mediaKey;
            record.note = ""; record.mediaKey = null; record.recordKind = "skipped";
            localStorage.setItem(storageKey, JSON.stringify(stored)); Object.assign(progress, stored);
            if (oldKey) await window.GusuFieldRecord.remove(oldKey);
            openCard(walk, kind, id);
          } catch { button.disabled = false; $("trail-dialog-status").textContent = "删除未完成，请检查浏览器存储后重试。"; }
        })();
        break;
      }
      case "collect":
      case "collect-skip": {
        if (savingDiscovery || !task || !revealed || task.route !== route || task.mode !== mode || task.id !== nextStop() || !canOpen(task.id)) return;
        const currentTask = task, id = task.id, skip = action === "collect-skip";
        const mediaKey = `${route.id}:${mode}:${id}:${Date.now()}`;
        savingDiscovery = true; button.disabled = true;
        (async () => {
          try {
            const discovery = skip ? {note:"", recordKind:"skipped", mediaKey:null} : await discoveryEditor.save(mediaKey);
            if (task !== currentTask || !dialog.open) { if (discovery.mediaKey) await window.GusuFieldRecord.remove(discovery.mediaKey); return; }
            if (!writeProgress({id:route.id, mode}, record => { record.cards[id] ||= {date:new Date().toISOString(), ...discovery}; })) {
              if (discovery.mediaKey) await window.GusuFieldRecord.remove(discovery.mediaKey);
              throw new Error("无法保存发现卡，请检查浏览器存储设置后重试。");
            }
            window.GusuLog?.record("discovery_saved", {place:id, mode, action:discovery.recordKind});
            window.GusuFieldRecord.dispose();
            justLit = id; journalMode = mode; renderOptions(); renderWorkspace(); renderJournal(); openCard(route, mode, id, true);
          } catch (error) { if (task === currentTask && $("trail-dialog-status")) $("trail-dialog-status").textContent = error.message || "媒体未能保存，请重试。"; }
          finally { savingDiscovery = false; button.disabled = false; }
        })();
        break;
      }
      case "continue":
        if (nextStop()) {
          dialog.close();
          workspace.scrollIntoView({ block: "start" });
          $("trail-workspace-title").focus({ preventScroll: true });
        } else openSummary(route, mode);
        break;
      case "summary-map":
        dialog.close();
        chooseRoute(task.route, task.mode);
        $(mobileLayout.matches ? "trail-mobile-map" : "trails").scrollIntoView({ block: "start" });
        break;
      case "download-card":
      case "download-summary":
        exportRecord(task, button);
        break;
    }
  }

  document.querySelector(".trail-site").addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button) return;
    const data = button.dataset;
    if (data.coverEra) {
      const isNow = data.coverEra === "now";
      $("trail-cover-then").hidden = isNow;
      $("trail-cover-now").hidden = !isNow;
      const place = byId.get("guanqian");
      $("trail-cover-credit").textContent = isNow ? place.nowCredit : place.oldCredit;
      document.querySelectorAll("[data-cover-era]").forEach(choice => choice.setAttribute("aria-pressed", choice === button));
    }
    if (data.route) chooseRoute(routeById.get(data.route), route?.id === data.route ? mode : null);
    if (data.mode) {
      chooseRoute(route, data.mode);
      if (data.mode === "field") startLocation();
    }
    if (data.stopPlace) openMapPlace(byId.get(data.stopPlace));
    if (data.clue) openTask(data.clue);
    if (data.printRoute) printTrailPostcards(routeById.get(data.printRoute), id => byId.get(id), button);
    if (data.resumeWalk) {
      const kind = data.kind || null;
      chooseRoute(routeById.get(data.resumeWalk), kind);
      if (kind === 'field') startLocation();
    }
    if (data.summary) openSummary(routeById.get(data.summary), data.kind);
    if (data.card) openCard(routeById.get(data.walk), data.kind, data.card);
    if (data.journal) {
      journalMode = data.journal;
      renderJournal();
    }
    if (data.action) perform(data.action, button);
  });
  dialog.addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.hasAttribute("data-comparison-swap")) {
      const stage = content.querySelector(".place-comparison");
      const reversed = stage.classList.toggle("is-reversed");
      button.setAttribute("aria-pressed", String(reversed));
      stage.querySelector(".past").textContent = reversed ? "今景" : "旧影";
      stage.querySelector(".now").textContent = reversed ? "旧影" : "今景";
      const credits = content.querySelector(".place-comparison-credits");
      credits.append(credits.firstElementChild);
      window.GusuLog?.record("comparison_swap", {reversed});
    }
    if (button.dataset.comparisonBack) openMapPlace(byId.get(button.dataset.comparisonBack));
    if (button.dataset.clusterPlace) openMapPlace(byId.get(button.dataset.clusterPlace));
    if (button.dataset.arrivalAnswer !== undefined && arrivalQuiz && mode === "field" && route?.id === arrivalQuiz.routeId && nextStop() === arrivalQuiz.id) {
      const id = arrivalQuiz.id, correct = Number(button.dataset.arrivalAnswer) === trailObservations[id].answer;
      window.GusuLog?.record("observation_answer", {place:id, correct, choice:Number(button.dataset.arrivalAnswer), action:"arrival_recovery"});
      if (correct) {
        if (!writeProgress({id:route.id, mode}, record => { record.arrived[id] = new Date().toISOString(); record.arrivalMethods ||= {}; record.arrivalMethods[id] = "observation"; })) {
          $("arrival-answer-status").textContent = "无法保存解锁状态，请检查浏览器存储后重试。"; return;
        }
        arrivalQuiz = null;
        window.GusuLog?.record("arrival_unlock", {place:id, mode, action:"observation"});
        renderWorkspace(); openTask(id);
      } else {
        arrivalQuiz.attempts++;
        $("arrival-answer-status").textContent = arrivalQuiz.attempts === 1 ? "再看看这个方向：" + trailClues[id].prompt : "请重点观察“" + trailClues[id].label + "”。如果被遮挡，可以先看古今对照。";
      }
    }
    if (button.dataset.observation !== undefined && task?.mode === "field") {
      window.GusuLog?.record("observation_answer", {place: task.id, correct: Number(button.dataset.observation) === trailObservations[task.id].answer, choice: Number(button.dataset.observation)});
      if (Number(button.dataset.observation) === trailObservations[task.id].answer) revealTask();
      else $("postcard-quiz-status").textContent = "再抬头看看这个细节，然后试一次。";
    }
    if (button.dataset.card) openCard(routeById.get(button.dataset.walk), button.dataset.kind, button.dataset.card);
    if (button.dataset.mapRoute) {
      const walk = routeById.get(button.dataset.mapRoute);
      dialog.close();
      chooseRoute(walk, walk === route ? mode : null);
    }
    if (button.dataset.archivePlace) {
      openPlaceComparison(byId.get(button.dataset.archivePlace));
    }
    if (button.dataset.action) perform(button.dataset.action, button);
  });
  dialog.addEventListener("close", () => { stopPostcardScan(); window.GusuFieldRecord.dispose(); arrivalQuiz = null; });
  dialog.addEventListener("keydown", event => {
    if (event.target.id === "postcard-scene-choice" && event.key === "Enter") {
      event.preventDefault();
      content.querySelector('[data-action="scan-postcard"]').click();
    }
  });
  $("postcard-demo").addEventListener("click", event => {
    $("postcard-preview").close();
    openPostcardDemo(event.currentTarget.dataset.postcardDemo);
  });
  $("trail-camera-back").addEventListener("click", () => returnFromCamera());
  $("trail-camera-finish").addEventListener("click", () => {
    returnFromCamera();
    if ($("trail-reveal")) revealTask();
  });
  document.querySelectorAll("[data-trail-jump], .brand").forEach(link => link.addEventListener("click", () => {
    if (cameraTask) returnFromCamera(false);
    if (pages.home.classList.contains("hidden")) {
      stopCamera();
      showPage("home");
    }
  }));
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopPostcardScan();
    if (document.hidden && watchId !== null) {
      stopLocation("定位已暂停，回到页面后可重新开启。");
      renderCurrent(nextStop());
    }
  });
  window.addEventListener("pagehide", () => stopLocation());
  window.addEventListener("storage", event => {
    if (event.key !== storageKey) return;
    Object.assign(progress, readProgress());
    renderOptions();
    renderWorkspace();
    renderJournal();
  });
  document.addEventListener("gusu:archive-visits", () => refreshMap());
  mobileLayout.addEventListener("change", () => {
    mountMap();
    const stops = $("trail-stop-list");
    if (stops) stops.open = !mobileLayout.matches;
    refreshMap(true);
  });

  const panels = [$("trails"), $("trail-journal")];
  function syncJournalSurface() {
    const open = !$('trail-journal').hidden;
    document.body.classList.toggle('journal-open', open);
    $('trail-mobile-map').inert = open;
    document.querySelector('.site-header').inert = open;
  }
  new MutationObserver(syncJournalSurface).observe($('trail-journal'), { attributes: true, attributeFilter: ['hidden'] });
  function openPanel(id) {
    panels.forEach(panel => { panel.hidden = panel.id !== id; });
    if (id === 'trails') {
      stopLocation();
      route = null;
      mode = null;
      showRouteOnMap = false;
      renderOptions();
      renderWorkspace(true);
    }
    panels.forEach(panel => { panel.hidden = panel.id !== id; });
    if (id === 'trail-journal') renderJournal();
    const panel = $(id);
    if (panel && panels.includes(panel)) {
      panel.scrollTop = 0;
      panel.querySelector('[data-close-panel]').focus({ preventScroll: true });
    }
  }
  document.addEventListener("click", event => {
    const close = event.target.closest('[data-close-panel]');
    const link = event.target.closest('a[href^="#"]');
    if (close || link?.getAttribute('href') === '#top' || link?.getAttribute('href') === '#trail-mobile-map') {
      panels.forEach(panel => { panel.hidden = true; });
      syncJournalSurface();
      $("trail-mobile-continue").focus({ preventScroll: true });
    } else if (link && ['#trails', '#trail-journal'].includes(link.getAttribute('href'))) {
      event.preventDefault();
      openPanel(link.getAttribute('href').slice(1));
    }

  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !dialog.open) panels.forEach(panel => { panel.hidden = true; });
  });

  const searchInput = $("map-search-input");
  const searchResults = $("map-search-results");
  const searchToggle = $('map-search-toggle');
  const searchBody = $('map-search-body');
  function collapseSearch() {
    searchBody.hidden = true;
    searchToggle.setAttribute('aria-expanded', 'false');
  }
  searchToggle.addEventListener('click', () => {
    searchBody.hidden = !searchBody.hidden;
    searchToggle.setAttribute('aria-expanded', String(!searchBody.hidden));
    if (!searchBody.hidden) searchInput.focus();
  });
  function clearSearch() {
    searchInput.value = '';
    searchResults.hidden = true;
    $("map-search-clear").hidden = true;
  }
  searchInput.addEventListener('input', () => {
    const query = searchInput.value.trim().toLocaleLowerCase();
    $("map-search-clear").hidden = !query;
    searchResults.hidden = !query;
    if (!query) return;
    const matches = places.filter(place => [place.cn, place.name, place.description].filter(Boolean).join(' ').toLocaleLowerCase().includes(query));
    searchResults.innerHTML = matches.length ? matches.slice(0, 8).map(place => `<button type="button" data-search-place="${place.id}"><span>${place.cn}</span><small>${pinStatus(place.id) ? '已探索' : '查看地点'}</small></button>`).join('') : '<p>没有找到这个地点，试试“观前街”或“平江”。</p>';
  });
  $("map-search-clear").addEventListener('click', () => { clearSearch(); searchInput.focus(); });
  searchInput.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown') { event.preventDefault(); searchResults.querySelector('button')?.focus(); }
    if (event.key === 'Escape') clearSearch();
    if (event.key === 'Enter') { event.preventDefault(); searchResults.querySelector('button')?.click(); }
  });
  searchResults.addEventListener('click', event => {
    const button = event.target.closest('[data-search-place]');
    if (!button) return;
    const place = byId.get(button.dataset.searchPlace);
    clearSearch();
    collapseSearch();
    mapView?.easeTo({ center: [place.lng, place.lat], zoom: 16, duration: 450 });
    openMapPlace(place);
  });
  document.addEventListener('pointerdown', event => {
    if (!event.target.closest('.map-search')) { searchResults.hidden = true; collapseSearch(); }
  });
  searchInput.addEventListener('focus', () => { if (searchInput.value.trim()) searchResults.hidden = false; });
  mountMap();
  renderOptions();
  renderWorkspace(true);
  renderJournal();
  openPostcardDemo(new URLSearchParams(location.search).get("postcard"));
})();
