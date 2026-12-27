/* 트립로그 — 하루 동선 지도 (Leaflet + 구글지도/OpenStreetMap 타일)
   일정에 좌표가 있으면 번호 핀과 순서선을 그리고, 구간 거리·길찾기는 화면 HTML이 담당한다.
   지도 라이브러리나 타일이 없어도(오프라인) 구간 목록과 길찾기 버튼은 그대로 쓸 수 있다.
   v17: 지도 종류(구글지도 ↔ OSM)를 골라 그린다. 구글 타일이 하나도 안 뜨면 OSM으로 자동 전환한다. */
(function (root) {
  'use strict';
  var TL = (root.TL = root.TL || {});
  var Core = TL.Core;
  var M = (TL.RouteMap = {});

  var CSS_URL = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
  var JS_URL = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
  var loaded = null;
  var map = null;
  var mapEl = null;
  var paintedAt = 0;
  /* v47(피클3): 지도 UX — 내 위치 · 전체 다시 맞추기 · Day 강조 · 핀 미니 카드 */
  var myLoc = null;        // '내 위치 보기'로 받은 좌표 {lat,lng,accuracy,at} (같은 세션에서 지도를 다시 그려도 유지)
  var myMarker = null;
  var myCircle = null;
  var selMarker = null;    // 미니 카드를 띄운 핀 (눌림 표시용)
  var lastBox = null;      // 마지막으로 맞춘 지도 범위 좌표 목록 (전체 일정 다시 맞추기)
  var miniFor = null;      // 미니 카드에 띄운 일정 id 목록

  M.ensure = function () {
    if (loaded) return loaded;
    loaded = new Promise(function (resolve, reject) {
      if (root.L && root.L.map) { resolve(root.L); return; }
      var css = document.createElement('link');
      css.rel = 'stylesheet';
      css.href = CSS_URL;
      document.head.appendChild(css);
      var s = document.createElement('script');
      s.src = JS_URL;
      s.async = true;
      s.onload = function () {
        if (root.L && root.L.map) resolve(root.L);
        else { loaded = null; reject(new Error('지도 라이브러리를 시작하지 못했어요')); }
      };
      s.onerror = function () {
        loaded = null;
        reject(new Error('지도 라이브러리를 불러오지 못했어요 (오프라인일 수 있어요)'));
      };
      document.head.appendChild(s);
    });
    return loaded;
  };

  M.hide = function () {
    if (map) { try { map.remove(); } catch (e) {} }
    map = null;
    mapEl = null;
    myMarker = null;
    myCircle = null;
    selMarker = null;
    lastBox = null;
    miniFor = null;
  };

  /** 구글 타일이 안 떠서 OSM으로 넘길 때 앱에 알린다 (앱이 다시 그린다) */
  function fallbackToOsm(reason) {
    if (!(TL.App && TL.App.setMapSource)) return;
    try {
      TL.App.setMapSource('osm', { fallback: true, message: reason });
    } catch (e) {}
  }

  /* ------------------------------------- v47(피클3): 내 위치 마커 */
  /** 지금 지도 위에 내 위치 마커·정확도 원을 그린다 (지도가 없으면 false) */
  function paintMyLocation() {
    if (!map || !myLoc) return false;
    var L = root.L;
    if (!L) return false;
    try {
      if (!myMarker) {
        var icon = L.divIcon({
          className: 'rt-icon me',
          html: '<span class="rt-me" aria-label="내 위치"><i></i></span>',
          iconSize: [24, 24], iconAnchor: [12, 12]
        });
        myMarker = L.marker([myLoc.lat, myLoc.lng], { icon: icon, zIndexOffset: 1200, interactive: false, keyboard: false }).addTo(map);
      } else {
        myMarker.setLatLng([myLoc.lat, myLoc.lng]);
      }
      if (myLoc.accuracy > 0 && myLoc.accuracy < 5000) {
        if (!myCircle) {
          myCircle = L.circle([myLoc.lat, myLoc.lng], {
            radius: myLoc.accuracy, color: '#2F7BEE', weight: 1, fillColor: '#2F7BEE', fillOpacity: .12, interactive: false
          }).addTo(map);
        } else {
          myCircle.setLatLng([myLoc.lat, myLoc.lng]);
          myCircle.setRadius(myLoc.accuracy);
        }
      }
      return true;
    } catch (e) { return false; }
  }

  /* ------------------------------------- v47(피클3): 핀 클릭 하단 미니 카드 */
  function setSelMarker(marker) {
    if (selMarker && selMarker !== marker) {
      try { var pe = selMarker.getElement(); if (pe) pe.classList.remove('sel-on'); } catch (e) {}
    }
    selMarker = marker || null;
    if (!marker) return;
    try { var me = marker.getElement(); if (me) me.classList.add('sel-on'); } catch (e) {}
  }

  /** 같은 자리 핀 그룹을 하단 미니 카드(#route-mini)에 띄운다. 각 줄을 누르면 기존 일정 수정 시트(edit-schedule)로 간다 */
  function openMini(g, trip, day, nOf) {
    var box = document.getElementById('route-mini');
    if (!box) return;
    var UIx = TL.UI || {};
    var icon = UIx.icon || function () { return ''; };
    var list = (g && g.items) || [];
    if (!list.length) return;
    var rows = list.map(function (it) {
      var tb = Core.timeBoxOf ? Core.timeBoxOf(it) : null;
      var timeTxt = it.time ? (it.time + (tb && tb.hasLen ? '~' + Core.minLabel(tb.end) : '')) : '시간 미정';
      var meta = [timeTxt, Core.dayLabel(trip, it.dayKey || day), Core.schedCat(it.category).label].filter(Boolean).join(' · ');
      var place = it.placeName || it.place || '';
      var sub = [place && place !== it.title ? place : '', it.address || ''].filter(Boolean).join(' · ');
      return '<button type="button" class="mm-item" data-action="edit-schedule" data-id="' + Core.esc(it.id) + '">' +
        '<span class="mm-n" style="background:' + Core.catColor(it.category) + '">' + nOf(it) + '</span>' +
        '<span class="mm-tx"><b>' + Core.esc(it.title || place || '이름 없는 일정') + '</b>' +
          '<small class="mm-meta">' + Core.esc(meta) + '</small>' +
          (sub ? '<small class="mm-place">' + Core.esc(sub) + '</small>' : '') +
        '</span>' +
        '<span class="mm-edit">' + icon('edit', 13) + '수정</span>' +
      '</button>';
    }).join('');
    var first = list[0];
    box.setAttribute('data-day', first.dayKey || day);
    box.setAttribute('data-ids', list.map(function (it) { return it.id; }).join(','));
    box.innerHTML = '<div class="mm-head">' +
        '<b>' + (list.length > 1 ? '같은 자리 일정 ' + list.length + '개' : '핀 ' + nOf(first)) + '</b>' +
        '<span class="mm-day">' + Core.esc(Core.dayLabel(trip, first.dayKey || day)) + '</span>' +
        '<button type="button" class="mm-close" data-action="map-mini-close" aria-label="핀 정보 닫기">' + icon('close', 14) + '</button>' +
      '</div>' +
      '<div class="mm-list">' + rows + '</div>';
    box.hidden = false;
    box.classList.add('open');
    miniFor = list.map(function (it) { return it.id; });
    try { if (box.scrollIntoView) box.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) {}
  }

  /** 하단 미니 카드를 닫고 핀 눌림 표시를 지운다 */
  function closeMini() {
    var box = document.getElementById('route-mini');
    if (box) {
      box.hidden = true;
      box.innerHTML = '';
      box.classList.remove('open');
      box.removeAttribute('data-ids');
    }
    miniFor = null;
    setSelMarker(null);
  }
  M.closeMini = closeMini;

  /** 렌더 뒤에 호출: #route-map이 있으면 그 날의 좌표 일정을 그린다 (source = 'google' | 'osm')
      route: v23 OSRM 도로 경로 결과(있으면 실제 도로 폴리라인, 없으면 직선 점선)
      v47(피클3): 선택한 날 핀·경로를 강조하고 다른 날은 옅게 / 핀 클릭 시 하단 미니 카드 */
  M.paint = function (trip, day, source, route) {
    var el = document.getElementById('route-map');
    if (!trip || !el) { M.hide(); return; }
    var allItems = Core.sortedSchedules(trip.data, day);
    // v31: 핀 번호는 아래 일정 카드의 순번(1-based). 좌표 없는 일정도 번호를 차지한다.
    var nums = {};
    allItems.forEach(function (it, i) { nums[it.id] = i + 1; });
    function nOf(it) {
      var n = nums[it.id];
      return n || (allItems.indexOf(it) + 1);
    }
    var items = allItems.filter(Core.hasGeo);
    if (!items.length) { M.hide(); return; }
    // Day별 동선 강조: 다른 날 일정도 옅은 동선·작은 점으로 배경에 깐다 (선택한 날과 비교되도록)
    var otherDays = [];
    (Core.dayList ? Core.dayList(trip) : []).forEach(function (d) {
      if (d.key === day) return;
      var oi = Core.sortedSchedules(trip.data, d.key).filter(Core.hasGeo);
      if (oi.length) otherDays.push({ key: d.key, items: oi });
    });
    var otherSig = otherDays.map(function (od) {
      return od.key + ':' + od.items.map(function (it) { return it.id; }).join(',');
    }).join('|');

    var src = Core.mapSource(source);
    var routeSig = (route && route.ok && route.path ? 'road:' + route.path.length + '@' + Math.round(route.km * 100) : 'direct');
    if (map && mapEl === el && el.getAttribute('data-src') === src.key && el.getAttribute('data-route') === routeSig &&
        el.getAttribute('data-day') === String(day) && el.getAttribute('data-other') === otherSig) {
      try { map.invalidateSize(); } catch (e) {}
      paintMyLocation();
      return;
    }
    M.hide();
    var myPaint = ++paintedAt;
    el.setAttribute('data-src', src.key);
    el.setAttribute('data-route', routeSig);
    el.setAttribute('data-day', String(day));
    el.setAttribute('data-other', otherSig);
    M.ensure().then(function (L) {
      if (myPaint !== paintedAt) return;
      if (document.getElementById('route-map') !== el) return;
      if (navigator.onLine === false) throw new Error('오프라인이라 지도 타일을 불러올 수 없어요');
      var m = L.map(el, { scrollWheelZoom: false, zoomControl: true, attributionControl: true });
      map = m;
      mapEl = el;
      m.on('click', function () { closeMini(); });
      var layer = L.tileLayer(src.url, {
        maxZoom: src.maxZoom,
        subdomains: src.subdomains,
        attribution: src.attribution,
        crossOrigin: true
      }).addTo(m);

      // 구글 타일이 하나도 안 뜨면(차단·오류) OSM으로 넘어간다
      // 단, 이미 다른 지도로 다시 그려졌거나 사라진 지도의 늦은 오류는 무시한다
      var tiles = 0, stopped = false;
      function alive() {
        return !stopped && myPaint === paintedAt && map === m && document.getElementById('route-map') === el;
      }
      function toOsm() {
        if (stopped) return;
        stopped = true;
        try { m.remove(); } catch (e) {}
        if (map === m) { map = null; mapEl = null; }
        fallbackToOsm('구글지도 타일을 불러오지 못해 OSM으로 바꿨어요');
      }
      layer.on('tileload', function () { if (alive()) tiles++; });
      layer.on('tileerror', function () {
        if (!alive()) { stopped = true; return; }
        if (src.key === 'google' && !tiles) toOsm();
      });
      if (src.key === 'google') {
        setTimeout(function () {
          if (stopped || !alive() || tiles > 0) return;
          toOsm();
        }, 6000);
      }

      var pts = [];

      // Day별 동선 강조 ①: 다른 날 일정은 옅은 점선과 작은 점으로 배경에 (선택한 날보다 흐리게)
      otherDays.forEach(function (od) {
        var opts = od.items.map(function (it) { return [Number(it.lat), Number(it.lng)]; });
        if (opts.length > 1) {
          var orst = (TL.Route && TL.Route.state) ? TL.Route.state(od.items) : null;
          var opath = (orst && orst.status === 'ok' && orst.route && orst.route.path && orst.route.path.length > 1) ? orst.route.path : null;
          L.polyline(opath || opts, { color: '#7E8DA6', weight: 2, opacity: .3, dashArray: '3 7', interactive: false, className: 'rt-line-oth' }).addTo(m);
        }
        opts.forEach(function (p) {
          var dot = L.divIcon({
            className: 'rt-other',
            html: '<span title="' + Core.esc(Core.dayLabel(trip, od.key)) + '"></span>',
            iconSize: [10, 10], iconAnchor: [5, 5]
          });
          L.marker(p, { icon: dot, interactive: false, keyboard: false, zIndexOffset: -100 }).addTo(m);
        });
      });

      // Day별 동선 강조 ②: 선택한 날 핀 — 크게, 카테고리 색 그대로, 누르면 하단 미니 카드
      // v31: 같은 자리(약 10m 이내) 좌표는 핀 하나에 `1·4`처럼 번호를 합쳐 보여 준다.
      //      출발지와 귀가 장소가 같을 때 뒤 핀이 앞 핀에 가려 보이지 않던 문제를 막는다.
      Core.pinGroups(items).forEach(function (g) {
        var first = g.items[0];
        var groupNums = g.items.map(nOf);
        var label = groupNums.join('·');
        var multi = g.items.length > 1;
        var color = Core.catColor(first.category);
        var w = multi ? Math.max(36, 22 + 8 * label.length) : 32;
        var icon = L.divIcon({
          className: 'rt-icon',
          html: '<span class="rt-pin sel' + (multi ? ' multi' : '') + '" style="background:' + color + '" data-cat="' + Core.esc(Core.schedCat(first.category).key) + '">' + label + '</span>',
          iconSize: [w, 32],
          iconAnchor: [w / 2, 16]
        });
        var marker = L.marker([Number(first.lat), Number(first.lng)], {
          icon: icon,
          zIndexOffset: 500,
          title: g.items.map(function (it) { return nOf(it) + '. ' + (it.title || ''); }).join(' / ')
        }).addTo(m);
        marker.on('click', function () {
          setSelMarker(marker);
          openMini(g, trip, day, nOf);
        });
        g.items.forEach(function (it) { pts.push([Number(it.lat), Number(it.lng)]); });
      });

      // Day별 동선 강조 ③: 선택한 날 경로 — 흰 테두리를 깔아 다른 날 선과 분리하고 굵게
      var roadPath = (route && route.ok && route.path && route.path.length > 1) ? route.path : null;
      if (roadPath) {
        // 실제 자동차 도로 경로 (OSRM) — 진한 실선 + 직선 참고선은 옅은 점선
        L.polyline(pts, { color: '#9AA6B8', weight: 2, opacity: .35, dashArray: '4 7', interactive: false }).addTo(m);
        L.polyline(roadPath, { color: '#FFFFFF', weight: 10, opacity: .9, lineJoin: 'round', interactive: false }).addTo(m);
        L.polyline(roadPath, { color: '#1B6EF3', weight: 5.5, opacity: .95, lineJoin: 'round', className: 'rt-line-sel' }).addTo(m);
      } else if (pts.length > 1) {
        L.polyline(pts, { color: '#FFFFFF', weight: 9, opacity: .9, lineJoin: 'round', interactive: false }).addTo(m);
        L.polyline(pts, { color: '#2F7BEE', weight: 4.5, opacity: .95, dashArray: '8 7', className: 'rt-line-sel' }).addTo(m);
      }

      // 내 위치 마커는 일정 핀보다 위에 — 이전에 '내 위치 보기'로 받아 둔 좌표가 있으면 다시 붙인다
      paintMyLocation();

      var fitBox = roadPath ? pts.concat(roadPath) : pts;
      lastBox = fitBox;
      var fit = function () {
        try {
          if (fitBox.length === 1) m.setView(fitBox[0], 15);
          else m.fitBounds(L.latLngBounds(fitBox).pad(0.22), { maxZoom: 15 });
        } catch (e) {}
      };
      fit();
      setTimeout(function () { try { m.invalidateSize(); fit(); } catch (e) {} }, 80);
      el.classList.add('ready');
      var note = el.parentNode && el.parentNode.querySelector('.map-offline');
      if (note) note.style.display = 'none';
    }).catch(function (e) {
      var box = document.getElementById('route-map');
      if (box) box.classList.add('failed');
      var note = box && box.parentNode && box.parentNode.querySelector('.map-offline');
      if (note) {
        note.style.display = '';
        note.textContent = (e && e.message) || '지도를 불러오지 못했어요';
      }
    });
  };

  M.online = function () {
    if (!map) return;
    var note = document.querySelector('.map-offline');
    if (note) { note.style.display = 'none'; }
  };

  /* ------------------------------------- v47(피클3): 전체 일정 다시 맞추기 */
  /** 지금 그려 둔 그 날의 핀·경로 전체가 보이게 지도 범위를 다시 맞춘다 */
  M.fitAll = function () {
    if (!map || !lastBox || !lastBox.length || !root.L) return false;
    try {
      if (lastBox.length === 1) map.setView(lastBox[0], 15, { animate: true });
      else map.fitBounds(root.L.latLngBounds(lastBox).pad(0.22), { maxZoom: 15, animate: true });
      return true;
    } catch (e) { return false; }
  };

  /* ------------------------------------- v47(피클3): 내 위치 보기 (v44 Places.currentPosition 재활용) */
  /** 받아 둔 좌표를 지도에 표시하고 그 곳으로 이동한다. 지도가 아직 없으면 좌표만 기억해 두고 false */
  M.setMyLocation = function (pos, opts) {
    var lat = Number(pos && pos.lat), lng = Number(pos && pos.lng);
    if (!pos || pos.lat === null || pos.lng === null || pos.lat === '' || pos.lng === '' || !isFinite(lat) || !isFinite(lng) ||
        Math.abs(lat) > 90 || Math.abs(lng) > 180) return false;
    myLoc = { lat: lat, lng: lng, accuracy: Number(pos && pos.accuracy) || 0, at: Date.now() };
    if (!map) return false;
    if (!paintMyLocation()) return false;
    if (!opts || opts.focus !== false) {
      try { map.setView([lat, lng], Math.max(map.getZoom() || 13, 15), { animate: true }); } catch (e) {}
    }
    return true;
  };
  M.hasMyLocation = function () { return !!myLoc; };

  /** QA·테스트용: 지금 지도의 상태 요약 */
  M.state = function () {
    if (!map) return { ready: false };
    return {
      ready: true,
      day: mapEl ? (mapEl.getAttribute('data-day') || '') : '',
      box: lastBox ? lastBox.length : 0,
      myLocation: myLoc ? { lat: myLoc.lat, lng: myLoc.lng } : null,
      mini: miniFor ? miniFor.slice() : []
    };
  };

  /* ============================== v23: OSRM 실제 자동차 도로 경로 (조회·캐시)
     화면(일정 탭)이 좌표 일정 목록으로 상태를 읽고(state), 없으면 load()로 한 번 부른다.
     · 같은 좌표 동선은 10분 캐시 → 다시 그려도 재요청하지 않는다
     · 동시에 여러 번 불러도 fetch는 하나로 합친다(busy)
     · 실패는 60초만 기억해 다음에 다시 시도한다(해상 구간·오프라인은 폴백 표시) */
  var R = (TL.Route = {});
  R.TTL = 10 * 60 * 1000;
  R.FAIL_TTL = 60 * 1000;
  R.TIMEOUT = 8000;
  var routeCache = {};      // key → { at, route }
  var routeBusy = {};       // key → Promise
  var routeSubs = [];
  var fetchImpl = null;     // 테스트용 대체 fetch

  /** 동선이 바뀌었을 때(도로 경로 도착·실패) 앱이 화면을 다시 그릴 수 있게 알린다 */
  R.onChange = function (cb) {
    routeSubs.push(cb);
    return function () { routeSubs = routeSubs.filter(function (f) { return f !== cb; }); };
  };
  function emit(ev) {
    routeSubs.slice().forEach(function (cb) { try { cb(ev); } catch (e) {} });
  }

  /** 좌표 일정들로 만든 캐시 열쇠 (좌표가 같으면 여행·날짜가 달라도 같은 경로) */
  R.key = function (items) {
    var pts = (items || []).filter(Core.hasGeo).map(Core.osrmCoord).filter(Boolean);
    return pts.length < 2 ? '' : pts.join('|');
  };
  R.cached = function (key) {
    var c = key && routeCache[key];
    if (!c) return null;
    var ttl = c.route && c.route.ok ? R.TTL : R.FAIL_TTL;
    if (Date.now() - c.at > ttl) return null;
    return c.route;
  };
  /** 화면이 읽는 상태: none(2곳 미만) / idle(아직 안 부름) / loading / ok / fail */
  R.state = function (items) {
    var key = R.key(items);
    if (!key) return { status: 'none', route: null, key: '' };
    var hit = R.cached(key);
    if (hit) return { status: hit.ok ? 'ok' : 'fail', route: hit, key: key };
    if (routeBusy[key]) return { status: 'loading', route: null, key: key };
    return { status: 'idle', route: null, key: key };
  };
  /** 테스트용 fetch 대체 (실제 네트워크 없이 응답을 흔들지 않고 검사) */
  R.testSetFetcher = function (fn) { fetchImpl = fn || null; };
  R.clear = function () { routeCache = {}; };

  function fetchRoute(url) {
    var ctrl = (typeof AbortController !== 'undefined' && AbortController) ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) { try { ctrl.abort(); } catch (e) {} } }, R.TIMEOUT);
    var call = fetchImpl || (root.fetch ? function (u, o) { return root.fetch(u, o); } : null);
    if (!call) return Promise.reject(new Error('네트워크를 쓸 수 없어요'));
    return Promise.resolve(call(url, ctrl ? { signal: ctrl.signal } : {})).then(function (res) {
      clearTimeout(timer);
      if (!res) throw new Error('응답이 없어요');
      if (res.ok === false) throw new Error('HTTP ' + res.status);
      return typeof res.json === 'function' ? res.json() : res;
    }, function (e) {
      clearTimeout(timer);
      throw e;
    });
  }

  /** 한 번에 10곳씩 나눠 부르고, 구간·폴리라인을 이어 붙인다 */
  function fetchChunks(pts) {
    var chunks = [];
    var step = Core.OSRM_MAX_POINTS;
    for (var i = 0; i < pts.length - 1; i += step - 1) {
      chunks.push(pts.slice(i, Math.min(i + step, pts.length)));
      if (i + step >= pts.length) break;
    }
    return chunks.reduce(function (chain, part) {
      return chain.then(function (acc) {
        var url = Core.osrmUrl(part);
        return fetchRoute(url).then(function (json) {
          var one = Core.parseOsrm(json, part.length - 1);
          if (!one.ok) throw new Error(one.reason || '경로를 찾지 못했어요');
          if (!acc) return one;
          acc.legs = acc.legs.concat(one.legs);
          one.path.forEach(function (p, idx) { if (idx === 0 && acc.path.length) return; acc.path.push(p); });
          acc.km = Math.round((acc.km + one.km) * 100) / 100;
          acc.min = acc.min + one.min;
          return acc;
        });
      });
    }, Promise.resolve(null));
  }

  /** 도로 경로를 불러온다(캐시·중복 요청 합치기). 결과 { status, route, changed } */
  R.load = function (items) {
    var pts = (items || []).filter(Core.hasGeo);
    if (pts.length < 2) return Promise.resolve({ status: 'none', changed: false });
    if (typeof navigator !== 'undefined' && navigator && navigator.onLine === false) {
      return Promise.resolve({ status: 'fail', reason: 'offline', changed: false });
    }
    var key = R.key(pts);
    var hit = R.cached(key);
    if (hit) return Promise.resolve({ status: hit.ok ? 'ok' : 'fail', route: hit, changed: false });
    if (routeBusy[key]) return routeBusy[key];
    routeBusy[key] = fetchChunks(pts).then(function (route) {
      delete routeBusy[key];
      routeCache[key] = { at: Date.now(), route: route };
      emit({ key: key, status: 'ok', route: route });
      return { status: 'ok', route: route, changed: true };
    }, function (e) {
      var fail = { ok: false, reason: (e && e.message) || 'network', km: 0, min: 0, legs: [], path: [] };
      delete routeBusy[key];
      routeCache[key] = { at: Date.now(), route: fail };
      emit({ key: key, status: 'fail', route: fail });
      return { status: 'fail', route: fail, changed: true };
    });
    return routeBusy[key];
  };

  /* --------------------------------- v22: 일정 시트의 위치 찍기 미니 지도 */
  var picker = null;

  M.closePicker = function () {
    if (picker && picker.map) { try { picker.map.remove(); } catch (e) {} }
    picker = null;
  };
  /** 지금 찍힌 위치·지도 종류 (QA 확인용) */
  M.pickerInfo = function () {
    if (!picker || !picker.map) return { open: false };
    return { open: true, source: picker.source, lat: picker.lat, lng: picker.lng };
  };
  /** 고른 좌표로 지도를 옮기고 핀을 놓는다 (붙여넣기 좌표 반영) */
  M.recenterPick = function (lat, lng) {
    if (!picker || !picker.map) return;
    try {
      picker.map.setView([Number(lat), Number(lng)], 15);
      if (picker.drop) picker.drop(Number(lat), Number(lng), true);
    } catch (e) {}
  };

  /**
   * 작은 지도를 el에 띄우고, 누르거나 핀을 끌면 onPick(lat,lng)을 부른다.
   * 타일·라이브러리가 없으면 reject — 화면은 좌표 붙여넣기로 계속 쓸 수 있다.
   */
  M.pickMap = function (el, opts) {
    opts = opts || {};
    if (!el) return Promise.reject(new Error('지도를 넣을 자리가 없어요'));
    if (typeof navigator !== 'undefined' && navigator && navigator.onLine === false) {
      return Promise.reject(new Error('오프라인이라 지도를 불러올 수 없어요'));
    }
    M.closePicker();
    var src = Core.mapSource(opts.source);
    var my = { el: el, source: src.key, lat: null, lng: null };
    picker = my;
    var hasCenter = Core.validLatLng(opts.lat, opts.lng);
    return M.ensure().then(function (L) {
      if (picker !== my) throw new Error('지도를 닫았어요');
      var m = L.map(el, { zoomControl: true, attributionControl: true, scrollWheelZoom: false });
      my.map = m;
      var tiles = 0;
      var layer = L.tileLayer(src.url, {
        maxZoom: src.maxZoom, subdomains: src.subdomains, attribution: src.attribution, crossOrigin: true
      }).addTo(m);
      layer.on('tileload', function () { tiles++; });
      layer.on('tileerror', function () {
        // 구글 타일이 막혔을 때: OSM으로 한 번만 바꿔 본다
        if (picker !== my || src.key !== 'google' || tiles > 0 || my.swapped) return;
        my.swapped = true;
        try { m.removeLayer(layer); } catch (e) {}
        var osm = Core.mapSource('osm');
        my.source = 'osm';
        L.tileLayer(osm.url, { maxZoom: osm.maxZoom, attribution: osm.attribution, crossOrigin: true }).addTo(m);
        var note = el.parentNode && el.parentNode.querySelector('.pin-note');
        if (note) note.textContent = '구글지도 타일을 불러오지 못해 OSM으로 바꿨어요';
      });
      m.setView(hasCenter ? [Number(opts.lat), Number(opts.lng)] : [8, 108], hasCenter ? 14 : 3);
      my.lat = hasCenter ? Number(opts.lat) : null;
      my.lng = hasCenter ? Number(opts.lng) : null;

      function drop(lat, lng, silent) {
        var a = Number(lat), b = Number(lng);
        if (!Core.validLatLng(a, b)) return;
        if (!my.marker) {
          var icon = L.divIcon({ className: 'pin-icon', html: '<span>📍</span>', iconSize: [30, 30], iconAnchor: [15, 28] });
          my.marker = L.marker([a, b], { icon: icon, draggable: true }).addTo(m);
          my.marker.on('dragend', function () {
            var p = my.marker.getLatLng();
            drop(p.lat, p.lng);
          });
        } else {
          my.marker.setLatLng([a, b]);
        }
        my.lat = a; my.lng = b;
        if (!silent && opts.onPick) opts.onPick(a, b);
      }
      my.drop = drop;
      if (hasCenter) drop(my.lat, my.lng, true);
      m.on('click', function (e) { drop(e.latlng.lat, e.latlng.lng); });
      el.classList.add('ready');
      setTimeout(function () { try { if (picker === my) m.invalidateSize(); } catch (e) {} }, 60);
      return my;
    }).catch(function (e) {
      if (picker === my) picker = null;
      throw e;
    });
  };

  // 어떤 시트든 닫힐 때 미니 지도를 정리한다 (Leaflet 핸들·타일이 남지 않게)
  if (TL.UI && TL.UI.close && !TL.UI.__pinCloseWrapped) {
    var closeModal = TL.UI.close;
    TL.UI.close = function () {
      M.closePicker();
      return closeModal.apply(this, arguments);
    };
    TL.UI.__pinCloseWrapped = true;
  }
})(typeof window !== 'undefined' ? window : globalThis);
