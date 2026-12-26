/* 트립로그 — 장소 검색
   국내: 카카오 로컬 API (JavaScript SDK, services)
   해외: OpenStreetMap Nominatim
   SDK·네트워크가 없어도 앱은 그대로 동작하고, 직접 입력으로 넘어갈 수 있다. */
(function (root) {
  'use strict';
  var TL = (root.TL = root.TL || {});
  var Places = (TL.Places = {});

  var KAKAO_KEY = 'b40fae15940e6687fafa6056aae19ea1';
  var SDK_URL = 'https://dapi.kakao.com/v2/maps/sdk.js?appkey=' + KAKAO_KEY + '&libraries=services&autoload=false';
  var NOMINATIM = 'https://nominatim.openstreetmap.org/search';
  var sdkPromise = null;
  var osmCache = {};
  var lastOsmAt = 0;

  Places.mode = 'auto';           // auto | kakao | osm
  Places.lastSource = '';

  /* --------------------------------------------------------- kakao sdk */
  Places.kakaoReady = function () {
    if (sdkPromise) return sdkPromise;
    sdkPromise = new Promise(function (resolve, reject) {
      if (root.kakao && root.kakao.maps && root.kakao.maps.services) {
        try { root.kakao.maps.load(function () { resolve(true); }); } catch (e) { resolve(true); }
        return;
      }
      var s = document.createElement('script');
      s.src = SDK_URL;
      s.async = true;
      s.onload = function () {
        try { root.kakao.maps.load(function () { resolve(true); }); }
        catch (e) { sdkPromise = null; reject(new Error('카카오맵을 시작하지 못했어요')); }
      };
      s.onerror = function () {
        sdkPromise = null;
        reject(new Error('카카오맵 SDK를 불러오지 못했어요 (오프라인이거나 차단됨)'));
      };
      document.head.appendChild(s);
    });
    return sdkPromise;
  };

  function kakaoSearch(query) {
    return Places.kakaoReady().then(function () {
      return new Promise(function (resolve, reject) {
        var timer = setTimeout(function () { reject(new Error('카카오 검색 응답이 없어요')); }, 8000);
        try {
          var ps = new root.kakao.maps.services.Places();
          ps.keywordSearch(query, function (data, status) {
            clearTimeout(timer);
            if (status === root.kakao.maps.services.Status.OK) {
              resolve((data || []).slice(0, 8).map(function (d) {
                return {
                  name: d.place_name || '',
                  address: d.road_address_name || d.address_name || '',
                  lat: Number(d.y), lng: Number(d.x),
                  url: d.place_url || '', source: 'kakao',
                  phone: d.phone || '', category: d.category_name || '',
                  groupCode: d.category_group_code || ''
                };
              }).filter(function (r) { return isFinite(r.lat) && isFinite(r.lng); }));
            } else if (status === root.kakao.maps.services.Status.ZERO_RESULT) {
              resolve([]);
            } else {
              reject(new Error('카카오 검색 오류 (' + status + ')'));
            }
          });
        } catch (e) {
          clearTimeout(timer);
          reject(e);
        }
      });
    });
  }

  /* ---------------------------------------------------------- nominatim */
  function osmSearch(query) {
    var key = String(query || '').trim().toLowerCase();
    if (osmCache[key]) return Promise.resolve(osmCache[key]);
    var wait = Math.max(0, 1100 - (Date.now() - lastOsmAt));
    return new Promise(function (r) { setTimeout(r, wait); }).then(function () {
      lastOsmAt = Date.now();
      var url = NOMINATIM + '?format=jsonv2&addressdetails=1&limit=8&accept-language=ko,en&q=' + encodeURIComponent(query);
      var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 9000) : null;
      return fetch(url, {
        headers: { 'Accept': 'application/json' },
        signal: ctrl ? ctrl.signal : undefined
      }).then(function (res) {
        if (timer) clearTimeout(timer);
        if (!res.ok) throw new Error('해외 검색 응답 오류 (' + res.status + ')');
        return res.json();
      }).then(function (arr) {
        var out = (arr || []).slice(0, 8).map(function (r) {
          return {
            name: r.name || String(r.display_name || '').split(',')[0] || '',
            address: r.display_name || '',
            lat: Number(r.lat), lng: Number(r.lon),
            url: 'https://www.openstreetmap.org/' + (r.osm_type || 'node') + '/' + (r.osm_id || ''),
            source: 'osm',
            category: r.type || ''
          };
        }).filter(function (r) { return isFinite(r.lat) && isFinite(r.lng); });
        osmCache[key] = out;
        return out;
      }).catch(function (e) {
        if (timer) clearTimeout(timer);
        throw e;
      });
    });
  }

  /**
   * 장소 검색. mode: auto(카카오 → 결과 없으면 해외) | kakao | osm
   * 반환: {results:[], source:'kakao'|'osm'|'', note:''}
   */
  Places.search = function (query, mode) {
    var q = String(query || '').trim();
    if (!q) return Promise.resolve({ results: [], source: '', note: '검색어를 입력해 주세요' });
    if (navigator.onLine === false) {
      return Promise.resolve({ results: [], source: '', note: '오프라인이라 장소를 검색할 수 없어요. 이름과 주소를 직접 입력해 주세요.' });
    }
    var m = mode || Places.mode || 'auto';
    if (m === 'osm') {
      return osmSearch(q).then(function (rs) {
        Places.lastSource = 'osm';
        return { results: rs, source: 'osm', note: rs.length ? '' : '해외 지도에서 찾지 못했어요' };
      }).catch(function (e) {
        return { results: [], source: '', note: e.message || '해외 검색에 실패했어요' };
      });
    }
    if (m === 'kakao') {
      return kakaoSearch(q).then(function (rs) {
        Places.lastSource = 'kakao';
        return { results: rs, source: 'kakao', note: rs.length ? '' : '카카오에서 찾지 못했어요. 해외 탭을 눌러 보세요.' };
      }).catch(function (e) {
        return { results: [], source: '', note: e.message || '카카오 검색에 실패했어요' };
      });
    }
    // auto: 카카오 먼저, 없거나 실패하면 해외
    return kakaoSearch(q).then(function (rs) {
      if (rs.length) {
        Places.lastSource = 'kakao';
        return { results: rs, source: 'kakao', note: '' };
      }
      return osmSearch(q).then(function (os) {
        Places.lastSource = 'osm';
        return { results: os, source: 'osm', note: os.length ? '카카오에 없어 해외 지도(OSM)에서 찾았어요' : '두 지도 모두에서 찾지 못했어요' };
      }).catch(function () {
        return { results: [], source: '', note: '카카오에 없고 해외 지도도 응답이 없어요' };
      });
    }).catch(function (e) {
      return osmSearch(q).then(function (os) {
        Places.lastSource = 'osm';
        return { results: os, source: 'osm', note: (e.message || '카카오 검색 실패') + ' · 해외 지도 결과예요' };
      }).catch(function () {
        return { results: [], source: '', note: e.message || '검색에 실패했어요' };
      });
    });
  };

  /* ============================================= v44: 내 위치 근처 검색
     · currentPosition: 지금 위치 좌표(정밀 → 실패 시 한 번 더 어림 위치)
     · searchNearby: 카카오 location·radius·DISTANCE 정렬(키워드/카테고리) → OSM 폴백
     · 거리 표시(320m·1.2km)와 카테고리→일정 카테고리 변환은 순수 함수로 뺀다 */
  var NEAR_RADIUS = 2000;                 // 기본 반경 2km (카카오 최대 20000m)
  var OVERPASS = 'https://overpass-api.de/api/interpreter';
  Places.NEAR_RADIUS = NEAR_RADIUS;
  /* 카테고리 빠른 칩 — 카카오 categorySearch 코드와 OSM 태그·검색어를 함께 둔다 */
  Places.NEAR_CATS = [
    { key: 'food', code: 'FD6', label: '맛집', osm: 'restaurant', tag: '["amenity"~"^(restaurant|fast_food|food_court)$"]' },
    { key: 'cafe', code: 'CE7', label: '카페', osm: 'cafe', tag: '["amenity"="cafe"]' },
    { key: 'sight', code: 'AT4', label: '관광', osm: 'attraction', tag: '["tourism"~"^(attraction|museum|viewpoint|theme_park|zoo|artwork)$"]' },
    { key: 'stay', code: 'AD5', label: '숙소', osm: 'hotel', tag: '["tourism"~"^(hotel|guest_house|hostel|motel|apartment)$"]' },
    { key: 'shop', code: 'CS2', label: '편의점', osm: 'convenience store', tag: '["shop"="convenience"]' }
  ];
  Places.nearCat = function (codeOrKey) {
    var raw = String(codeOrKey == null ? '' : codeOrKey).trim();
    var up = raw.toUpperCase();
    for (var i = 0; i < Places.NEAR_CATS.length; i++) {
      var c = Places.NEAR_CATS[i];
      if (c.code === up || c.key === raw) return c;
    }
    return null;
  };

  /** 거리 표시: 320m · 1.2km · 12km */
  Places.fmtDist = function (km) {
    if (km == null || km === '' || typeof km === 'boolean') return '';
    var v = Number(km);
    if (!isFinite(v) || v < 0) return '';
    var m = Math.round(v * 1000);
    if (m < 1000) return m + 'm';
    if (v < 9.95) return (Math.round(v * 10) / 10).toFixed(1) + 'km';
    return Math.round(v) + 'km';
  };

  /** 두 좌표의 직선거리(km) — 하버사인 (지구 반지름 6371km). 좌표가 틀리면 null */
  Places.haversineKm = function (aLat, aLng, bLat, bLng) {
    var raw = [aLat, aLng, bLat, bLng];
    for (var j = 0; j < raw.length; j++) {
      if (raw[j] === null || raw[j] === undefined || raw[j] === '' || typeof raw[j] === 'boolean') return null;
    }
    var a = raw.map(Number);
    for (var i = 0; i < 4; i++) if (!isFinite(a[i])) return null;
    if (Math.abs(a[0]) > 90 || Math.abs(a[2]) > 90 || Math.abs(a[1]) > 180 || Math.abs(a[3]) > 180) return null;
    var rad = Math.PI / 180;
    var dLat = (a[2] - a[0]) * rad, dLng = (a[3] - a[1]) * rad;
    var s = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(a[0] * rad) * Math.cos(a[2] * rad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 6371 * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(Math.max(0, 1 - s)));
  };

  /** 결과 목록에 origin과의 거리(distKm)를 붙이고 가까운 순으로. 좌표 없는 항목은 뒤로. 원본은 건드리지 않는다 */
  Places.sortByDistance = function (list, origin) {
    var rows = (list || []).map(function (r) {
      var c = {};
      for (var k in r) if (Object.prototype.hasOwnProperty.call(r, k)) c[k] = r[k];
      return c;
    });
    var o = origin || {};
    var hasO = o.lat !== null && o.lng !== null && o.lat !== '' && o.lng !== '' &&
      isFinite(Number(o.lat)) && isFinite(Number(o.lng));
    rows.forEach(function (r) {
      if (hasO) {
        var km = Places.haversineKm(o.lat, o.lng, r.lat, r.lng);
        r.distKm = (km != null && isFinite(km)) ? km : null;
      } else {
        r.distKm = (r.distKm != null && isFinite(Number(r.distKm))) ? Number(r.distKm) : null;
      }
    });
    rows.sort(function (a, b) {
      if (a.distKm == null && b.distKm == null) return 0;
      if (a.distKm == null) return 1;
      if (b.distKm == null) return -1;
      return a.distKm - b.distKm;
    });
    return rows;
  };

  /** 위치 오류(GeolocationPositionError 코드 또는 문자열)를 이해하기 쉬운 한국어로 */
  Places.geoErrorText = function (err) {
    var code = (err && typeof err === 'object') ? err.code : err;
    var s = String(code == null ? '' : code).toLowerCase();
    if (s === 'unsupported') return '이 브라우저에서는 위치를 쓸 수 없어요 · HTTPS로 열린 페이지에서만 현재 위치를 읽을 수 있어요.';
    if (s === 'insecure') return 'HTTPS로 연결된 페이지에서만 위치를 읽을 수 있어요. 주소가 https://로 시작하는지 확인해 주세요.';
    if (s === 'offline') return '오프라인이라 현재 위치를 찾기 어려워요. 인터넷에 연결된 뒤 다시 눌러 주세요.';
    if (code === 1 || s === '1' || s === 'denied' || s === 'permission_denied') return '위치 권한이 꺼져 있어요 · 브라우저 주소창의 자물쇠(사이트 설정)에서 위치 접근을 허용한 뒤 다시 눌러 주세요.';
    if (code === 2 || s === '2' || s === 'unavailable' || s === 'position_unavailable') return '지금 위치를 찾을 수 없어요 · 실내이거나 위치 서비스(GPS)가 꺼져 있으면 잡히지 않을 수 있어요.';
    if (code === 3 || s === '3' || s === 'timeout') return '위치를 찾는 데 시간이 너무 오래 걸려요 · 잠시 뒤 다시 눌러 주세요.';
    return '위치를 가져오지 못했어요 · 잠시 뒤 다시 눌러 주세요.';
  };

  /** 현재 위치 좌표 → Promise<{lat,lng,accuracy}>
      정밀(enableHighAccuracy:true)로 먼저, 실패(타임아웃·위치 불가)하면 정밀도를 낮춰 한 번 더. 권한 거부(1)는 바로 알린다. */
  Places.currentPosition = function (opts) {
    opts = opts || {};
    var geo = (typeof navigator !== 'undefined' && navigator) ? navigator.geolocation : null;
    var hasSetT = typeof setTimeout === 'function';
    var hasClrT = typeof clearTimeout === 'function';
    function fail(code) {
      var e = new Error(Places.geoErrorText(code));
      e.code = code;
      return e;
    }
    if (!geo || typeof geo.getCurrentPosition !== 'function') return Promise.reject(fail('unsupported'));
    if (root.isSecureContext === false) return Promise.reject(fail('insecure'));
    var timeout = Number(opts.timeout) > 0 ? Number(opts.timeout) : 10000;
    var maxAge = (opts.maximumAge == null) ? 60000 : Number(opts.maximumAge);
    function attempt(high) {
      return new Promise(function (resolve, reject) {
        var done = false, timer = 0;
        function finish(fn, v) { if (done) return; done = true; if (timer && hasClrT) clearTimeout(timer); fn(v); }
        if (hasSetT) timer = setTimeout(function () { finish(reject, fail(3)); }, timeout + 1500);
        try {
          geo.getCurrentPosition(function (pos) {
            var c = pos && pos.coords;
            if (!c || !isFinite(Number(c.latitude)) || !isFinite(Number(c.longitude))) { finish(reject, fail(2)); return; }
            finish(resolve, { lat: Number(c.latitude), lng: Number(c.longitude), accuracy: Number(c.accuracy) || 0 });
          }, function (err) {
            var n = (err && err.code != null) ? Number(err.code) : 2;
            finish(reject, fail(isFinite(n) ? n : 2));
          }, { enableHighAccuracy: !!high, timeout: timeout, maximumAge: isFinite(maxAge) ? maxAge : 60000 });
        } catch (e) { finish(reject, fail('unsupported')); }
      });
    }
    return attempt(true).catch(function (e) {
      if (Number(e && e.code) === 1) throw e;            // 권한 거부는 정밀도를 낮춰도 소용없다
      return attempt(false);
    });
  };

  /** 근처 검색 요청 모양: 검색어가 있으면 키워드, 없으면 카테고리(기본 맛집) */
  Places.nearbyPlan = function (opt) {
    opt = opt || {};
    var q = String(opt.query == null ? '' : opt.query).trim();
    var radius = Math.round(Number(opt.radius));
    if (!isFinite(radius) || radius <= 0) radius = NEAR_RADIUS;
    radius = Math.max(100, Math.min(20000, radius));
    if (q) return { kind: 'keyword', query: q, code: '', radius: radius };
    var cat = Places.nearCat(opt.code) || Places.NEAR_CATS[0];
    return { kind: 'category', query: '', code: cat.code, radius: radius };
  };

  /** 카카오 SDK 인자: keywordSearch(검색어, cb, {location, radius, sort}) 또는 categorySearch(코드, cb, {...}) */
  Places.kakaoNearReq = function (opt, mkLoc, sortDistance) {
    var plan = Places.nearbyPlan(opt);
    var o = { location: mkLoc(Number(opt.lat), Number(opt.lng)), radius: plan.radius, sort: sortDistance };
    if (plan.kind === 'keyword') return { kind: 'keyword', method: 'keywordSearch', arg: plan.query, opts: o };
    return { kind: 'category', method: 'categorySearch', arg: plan.code, opts: o };
  };

  function kakaoNearby(opt) {
    return Places.kakaoReady().then(function () {
      return new Promise(function (resolve, reject) {
        var hasSetT = typeof setTimeout === 'function';
        var hasClrT = typeof clearTimeout === 'function';
        var timer = hasSetT ? setTimeout(function () { reject(new Error('카카오 주변 검색 응답이 없어요')); }, 8000) : 0;
        try {
          var svc = root.kakao.maps.services;
          var ps = new svc.Places();
          var req = Places.kakaoNearReq(opt, function (la, ln) { return new root.kakao.maps.LatLng(la, ln); }, svc.SortBy.DISTANCE);
          ps[req.method](req.arg, function (data, status) {
            if (timer && hasClrT) clearTimeout(timer);
            if (status === svc.Status.OK) {
              resolve((data || []).map(function (d) {
                return {
                  name: d.place_name || '',
                  address: d.road_address_name || d.address_name || '',
                  lat: Number(d.y), lng: Number(d.x),
                  url: d.place_url || '', source: 'kakao',
                  phone: d.phone || '', category: d.category_name || '',
                  groupCode: d.category_group_code || ''
                };
              }).filter(function (r) { return isFinite(r.lat) && isFinite(r.lng); }));
            } else if (status === svc.Status.ZERO_RESULT) resolve([]);
            else reject(new Error('카카오 주변 검색 오류 (' + status + ')'));
          }, req.opts);
        } catch (e) {
          if (timer && hasClrT) clearTimeout(timer);
          reject(e);
        }
      });
    });
  }

  /** Nominatim 주변 상자(viewbox): left,top,right,bottom */
  Places.nominatimViewbox = function (lat, lng, radius) {
    var la = Number(lat), ln = Number(lng);
    var r = Number(radius) > 0 ? Number(radius) : NEAR_RADIUS;
    var dLat = r / 111320;
    var cos = Math.max(0.01, Math.cos(la * Math.PI / 180));
    var dLng = r / (111320 * cos);
    function f(v) { return (Math.round(v * 1e6) / 1e6).toFixed(6); }
    return [f(ln - dLng), f(la + dLat), f(ln + dLng), f(la - dLat)].join(',');
  };

  /** Overpass QL — 검색어가 있으면 이름으로, 없으면 카테고리 태그로 반경 안을 찾는다 */
  Places.overpassQuery = function (opt) {
    opt = opt || {};
    var la = Number(opt.lat), ln = Number(opt.lng);
    var plan = Places.nearbyPlan(opt);
    var cat = Places.nearCat(plan.code) || Places.NEAR_CATS[0];
    var tag;
    if (plan.kind === 'keyword') {
      var esc = plan.query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/"/g, '\\"');
      tag = '["name"~"' + esc + '",i]';
    } else {
      tag = cat.tag;
    }
    var around = '(around:' + plan.radius + ',' + la.toFixed(6) + ',' + ln.toFixed(6) + ')';
    return '[out:json][timeout:10];(node' + tag + around + ';way' + tag + around + ';);out center 30;';
  };

  function overpassRows(json) {
    var seen = {}, out = [];
    ((json && json.elements) || []).forEach(function (e) {
      var t = e.tags || {};
      var la = e.lat != null ? e.lat : (e.center && e.center.lat);
      var ln = e.lon != null ? e.lon : (e.center && e.center.lon);
      var name = t.name || t['name:ko'] || t['name:en'] || '';
      var a = Number(la), b = Number(ln);
      if (!name || !isFinite(a) || !isFinite(b)) return;
      var key = name + '|' + a.toFixed(4) + ',' + b.toFixed(4);
      if (seen[key]) return;
      seen[key] = 1;
      var street = t['addr:street'] ? (t['addr:street'] + (t['addr:housenumber'] ? ' ' + t['addr:housenumber'] : '')) : '';
      var addr = t['addr:full'] || [t['addr:city'], t['addr:district'], street].filter(Boolean).join(' ');
      out.push({
        name: name, address: addr || '', lat: a, lng: b,
        url: 'https://www.openstreetmap.org/' + (e.type || 'node') + '/' + (e.id || ''),
        source: 'osm',
        category: t.amenity || t.tourism || t.shop || ''
      });
    });
    return out;
  }

  function fetchJson(url, opts, ms) {
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var hasSetT = typeof setTimeout === 'function';
    var hasClrT = typeof clearTimeout === 'function';
    var timer = (ctrl && hasSetT) ? setTimeout(function () { ctrl.abort(); }, ms || 10000) : 0;
    var o = {};
    for (var k in (opts || {})) if (Object.prototype.hasOwnProperty.call(opts, k)) o[k] = opts[k];
    o.headers = o.headers || { 'Accept': 'application/json' };
    if (ctrl) o.signal = ctrl.signal;
    return fetch(url, o).then(function (res) {
      if (timer && hasClrT) clearTimeout(timer);
      if (!res.ok) throw new Error('해외 지도 응답 오류 (' + res.status + ')');
      return res.json();
    }, function (e) {
      if (timer && hasClrT) clearTimeout(timer);
      throw e || new Error('해외 지도 응답 없음');
    });
  }

  /** OSM 폴백 ① Overpass — 카테고리 태그(또는 이름)로 반경 안 장소 */
  function overpassNearby(opt) {
    var body = 'data=' + encodeURIComponent(Places.overpassQuery(opt));
    return fetchJson(OVERPASS, {
      method: 'POST',
      headers: { 'Accept': 'application/json', 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      body: body
    }, 12000).then(function (j) {
      var rows = overpassRows(j);
      if (!rows.length && j && j.remark) throw new Error('해외 지도 주변 검색 응답 오류');
      return Places.sortByDistance(rows, opt).slice(0, 12);
    });
  }

  /** OSM 폴백 ② Nominatim — 주변 상자(viewbox, bounded) 안에서 검색어·카테고리 낱말로 */
  function nominatimNearby(opt) {
    var cat = Places.nearCat(opt.code);
    var term = String(opt.query || '').trim() || (cat && cat.osm) || 'restaurant';
    var radius = Places.nearbyPlan(opt).radius;
    function go() {
      lastOsmAt = Date.now();
      var url = NOMINATIM + '?format=jsonv2&addressdetails=1&limit=20&accept-language=ko,en&bounded=1&viewbox=' +
        Places.nominatimViewbox(opt.lat, opt.lng, radius) + '&q=' + encodeURIComponent(term);
      return fetchJson(url, {}, 9000);
    }
    var wait = Math.max(0, 1100 - (Date.now() - lastOsmAt));
    var p = (wait > 0 && typeof setTimeout === 'function')
      ? new Promise(function (r) { setTimeout(r, wait); }).then(go)
      : go();
    return p.then(function (arr) {
      var rows = (arr || []).map(function (r) {
        return {
          name: r.name || String(r.display_name || '').split(',')[0] || '',
          address: r.display_name || '',
          lat: Number(r.lat), lng: Number(r.lon),
          url: 'https://www.openstreetmap.org/' + (r.osm_type || 'node') + '/' + (r.osm_id || ''),
          source: 'osm', category: r.type || ''
        };
      }).filter(function (r) { return isFinite(r.lat) && isFinite(r.lng); });
      return Places.sortByDistance(rows, opt).slice(0, 12);
    });
  }

  function nearbyOsm(opt) {
    var q = String(opt.query || '').trim();
    if (q) return nominatimNearby(opt);
    return overpassNearby(opt).catch(function () { return nominatimNearby(opt); });
  }

  /**
   * 내 위치 주변 검색. opt: {lat, lng, query, code, radius, mode}
   * 반환: {results:[{.., distKm}], source:'kakao'|'osm'|'', note:''}
   * mode auto: 카카오 우선, 결과 없음·실패 시 OSM 폴백 / kakao / osm
   */
  Places.searchNearby = function (opt) {
    opt = opt || {};
    var lat = Number(opt.lat), lng = Number(opt.lng);
    if (opt.lat === null || opt.lng === null || opt.lat === '' || opt.lng === '' || !isFinite(lat) || !isFinite(lng) ||
        Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      return Promise.resolve({ results: [], source: '', note: '현재 위치를 먼저 확인해 주세요' });
    }
    if (typeof navigator !== 'undefined' && navigator && navigator.onLine === false) {
      return Promise.resolve({ results: [], source: '', note: '오프라인이라 주변 장소를 검색할 수 없어요. 이름과 주소를 직접 입력해 주세요.' });
    }
    var base = { lat: lat, lng: lng, query: String(opt.query || '').trim(), code: opt.code, radius: opt.radius };
    var m = opt.mode || Places.mode || 'auto';
    function osmOut(prefix) {
      return nearbyOsm(base).then(function (rs) {
        Places.lastSource = 'osm';
        return {
          results: rs, source: 'osm',
          note: rs.length ? (prefix || '해외 지도(OSM) 주변 결과예요') : '주변에서 찾지 못했어요 · 검색어를 바꾸거나 이름을 직접 입력해 주세요'
        };
      }).catch(function (e) {
        return { results: [], source: '', note: (e && e.message) || '주변 검색에 실패했어요' };
      });
    }
    if (m === 'osm') return osmOut('');
    if (m === 'kakao') {
      return kakaoNearby(base).then(function (rs) {
        var sorted = Places.sortByDistance(rs, base);
        Places.lastSource = 'kakao';
        return { results: sorted, source: 'kakao', note: sorted.length ? '' : '근처에서 찾지 못했어요 · 다른 카테고리나 검색어로 찾아보세요' };
      }).catch(function (e) {
        return { results: [], source: '', note: (e && e.message) || '카카오 주변 검색에 실패했어요' };
      });
    }
    return kakaoNearby(base).then(function (rs) {
      if (rs.length) {
        var sorted = Places.sortByDistance(rs, base);
        Places.lastSource = 'kakao';
        return { results: sorted, source: 'kakao', note: '' };
      }
      return osmOut('카카오에 없어 해외 지도(OSM)로 찾았어요');
    }).catch(function (e) {
      return osmOut(((e && e.message) || '카카오 검색 실패') + ' · 해외 지도(OSM) 결과예요');
    });
  };

  /* v45 #30: OSM 원문 type(restaurant·neighbourhood 등) → 짧은 한국어 라벨 */
  var OSM_CAT_LABEL = {
    restaurant: '음식점', fast_food: '패스트푸드', food_court: '푸드코트', cafe: '카페', coffee: '카페',
    bar: '술집', pub: '술집', biergarten: '술집', bakery: '빵집',
    hotel: '호텔', hostel: '호스텔', guest_house: '게스트하우스', motel: '모텔', apartment: '숙소', resort: '리조트',
    convenience: '편의점', supermarket: '슈퍼마켓', department_store: '백화점', mall: '쇼핑몰',
    attraction: '관광명소', museum: '박물관', viewpoint: '전망대', theme_park: '테마파크', zoo: '동물원',
    artwork: '작품', gallery: '미술관', park: '공원', garden: '정원', memorial: '기념관', castle: '성',
    temple: '사찰', church: '교회', place_of_worship: '예배당', historic: '유적', monument: '기념물',
    station: '역', railway: '철도역', subway: '지하철역', bus_station: '버스터미널', airport: '공항',
    pharmacy: '약국', hospital: '병원', clinic: '의원', bank: '은행', atm: 'ATM', post_office: '우체국',
    neighbourhood: '동네', city: '도시', town: '타운', village: '마을', suburb: '지구', quarter: '지역',
    city_district: '구', municipality: '시', county: '군', state: '주', region: '지역', country: '국가',
    residential: '주거지', commercial: '상업지구', pedestrian: '보행거리', locality: '지역', tourist: '관광지'
  };
  var OSM_RAW_CAT = /^[a-z][a-z0-9_]*$/;
  /** 카카오 카테고리 이름('음식점 > 한식 > 국밥')의 마지막 낱말 — OSM 원문 type은 한국어 라벨로, 모르는 영문 원문 type은 주소 앞에 붙이지 않는다('') */
  Places.catShort = function (category) {
    var raw = String(category || '').trim();
    if (!raw) return '';
    var parts = raw.split('>').map(function (s) { return s.trim(); }).filter(Boolean);
    if (!parts.length) return '';
    var one = parts[parts.length - 1];
    if (parts.length > 1) return one;                 // 카카오: 마지막 낱말 그대로
    var key = one.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(OSM_CAT_LABEL, key)) return OSM_CAT_LABEL[key];
    if (OSM_RAW_CAT.test(one)) return '';             // 모르는 OSM 원문 영문 type은 숨김
    return one;
  };

  /** 장소 결과 → 일정 카테고리 키(sight/food/cafe/stay/transport/shop/etc). 알 수 없으면 '' */
  var GROUP_SCHED_CAT = { FD6: 'food', CE7: 'cafe', AD5: 'stay', AT4: 'sight', CT1: 'sight', CS2: 'shop', MT1: 'shop' };
  Places.schedCatOf = function (r) {
    if (!r) return '';
    var g = String(r.groupCode || r.category_group_code || '').toUpperCase();
    if (GROUP_SCHED_CAT[g]) return GROUP_SCHED_CAT[g];
    var c = String(r.category || '');
    if (/카페|커피|cafe|coffee/i.test(c)) return 'cafe';
    if (/음식점|식당|맛집|분식|한식|중식|일식|양식|국밥|고기|restaurant|fast_food|food_court/i.test(c)) return 'food';
    if (/숙박|호텔|모텔|게스트|hotel|guest_house|hostel|motel/i.test(c)) return 'stay';
    if (/관광|명소|문화|박물관|미술관|테마|tourism|museum|attraction|viewpoint/i.test(c)) return 'sight';
    if (/쇼핑|편의점|마트|백화점|convenience|supermarket/i.test(c)) return 'shop';
    if (/지하철|버스|기차|공항역|교통/.test(c)) return 'transport';
    return '';
  };

  /* ------------------------------------------------------- 역지오코딩 (v22) */
  var NOMINATIM_REVERSE = 'https://nominatim.openstreetmap.org/reverse';
  var revCache = {};
  /** 좌표 → {name, address}. 실패하면 reject (호출한 쪽이 무시해도 된다) */
  Places.reverse = function (lat, lng) {
    var a = Number(lat), b = Number(lng);
    if (!isFinite(a) || !isFinite(b) || Math.abs(a) > 90 || Math.abs(b) > 180) {
      return Promise.reject(new Error('좌표가 올바르지 않아요'));
    }
    var key = a.toFixed(5) + ',' + b.toFixed(5);
    if (revCache[key]) return Promise.resolve(revCache[key]);
    if (typeof navigator !== 'undefined' && navigator && navigator.onLine === false) {
      return Promise.reject(new Error('오프라인이라 주소를 찾을 수 없어요'));
    }
    var wait = Math.max(0, 1100 - (Date.now() - lastOsmAt));
    return new Promise(function (r) { setTimeout(r, wait); }).then(function () {
      lastOsmAt = Date.now();
      var url = NOMINATIM_REVERSE + '?format=jsonv2&zoom=16&accept-language=ko,en&lat=' + a + '&lon=' + b;
      var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 9000) : null;
      return fetch(url, { headers: { 'Accept': 'application/json' }, signal: ctrl ? ctrl.signal : undefined })
        .then(function (res) {
          if (timer) clearTimeout(timer);
          if (!res.ok) throw new Error('주소 검색 응답 오류 (' + res.status + ')');
          return res.json();
        }, function (e) {
          if (timer) clearTimeout(timer);
          throw e || new Error('주소를 찾지 못했어요');
        })
        .then(function (j) {
          if (!j || j.error) throw new Error('주소를 찾지 못했어요');
          var ad = j.address || {};
          var name = j.name || ad.tourism || ad.road || ad.suburb || ad.city || ad.town || ad.village || '';
          var out = { name: name || '', address: j.display_name || '' };
          revCache[key] = out;
          return out;
        });
    });
  };

  /* ============================================ v46: 이미 추가된 장소 중복 배지
     · 일정 시트의 장소 검색 결과가 이 여행 일정에 이미 들어 있는 곳인지 본다.
     · 같은 곳 판별은 이미 앱이 쓰는 규칙을 따른다 — 장소 URL의 id(카카오 place id · OSM node/way id),
       좌표 열쇠(Core.geoKey, 소수 4자리 ≈ 10m)와 30m 이내, 공백·기호를 뺀 소문자 이름. */
  Places.PLACE_NEAR_KM = 0.03;

  /** 이름 비교용 정규화: 소문자 · 전각/반각 통일 · 공백과 괄호·기호 제거 */
  Places.normPlaceName = function (name) {
    var s = String(name == null ? '' : name).toLowerCase();
    try { if (s.normalize) s = s.normalize('NFKC'); } catch (e) {}
    return s.replace(/[\s\u00a0]+/g, '').replace(/[()[\]{}（）【】·・.,'"`~!?\-_/\\:;]/g, '');
  };

  /** 장소 id 열쇠 — placeId가 있으면 그것, 없으면 장소 URL에서 뽑는다 (카카오 place id · OSM node/way/relation · 구글 cid) */
  Places.placeKeyOf = function (x) {
    if (!x) return '';
    if (x.placeId != null && String(x.placeId).trim()) return 'id:' + String(x.placeId).trim().toLowerCase();
    var raw = String(x.placeUrl || x.url || '').trim().toLowerCase();
    if (!raw) return '';
    var m = raw.match(/place\.map\.kakao\.com\/(\d+)/);
    if (m) return 'kakao:' + m[1];
    m = raw.match(/openstreetmap\.org\/(node|way|relation)\/(\d+)/);
    if (m) return 'osm:' + m[1] + '/' + m[2];
    m = raw.match(/[?&]cid=(\d+)/);
    if (m) return 'google:' + m[1];
    return 'url:' + raw.replace(/^https?:\/\//, '').replace(/\/+$/, '');
  };

  function placeNameOf(x) {
    if (!x) return '';
    if (x.placeName) return String(x.placeName);
    if (x.place) return String(x.place);
    if (x.name != null) return String(x.name);
    return String(x.title || '');
  }

  /** 두 장소가 같은 곳인지 — 맞으면 'id' | 'url' | 'geo' | 'name', 아니면 '' */
  Places.samePlace = function (a, b) {
    if (!a || !b) return '';
    var ka = Places.placeKeyOf(a), kb = Places.placeKeyOf(b);
    if (ka && kb && ka === kb) return ka.indexOf('url:') === 0 ? 'url' : 'id';
    var ga = (TL.Core && TL.Core.geoKey) ? TL.Core.geoKey(a) : '';
    var gb = (TL.Core && TL.Core.geoKey) ? TL.Core.geoKey(b) : '';
    if (ga && gb) {
      if (ga === gb) return 'geo';
      var km = Places.haversineKm(a.lat, a.lng, b.lat, b.lng);
      if (km != null && km <= Places.PLACE_NEAR_KM) return 'geo';
    }
    var na = Places.normPlaceName(placeNameOf(a));
    var nb = Places.normPlaceName(placeNameOf(b));
    if (na.length >= 2 && na === nb) return 'name';
    return '';
  };

  /**
   * 검색 결과 r이 여행 일정에 이미 들어 있는지 찾는다.
   * opts.excludeId: 지금 수정 중인 일정 id — 자기 자신은 '이미 추가됨'으로 보지 않는다.
   * 반환: null 또는 { by, items:[일정], dayKeys:[], days:[라벨], text:'이미 추가됨 · Day 1' }
   */
  Places.findInSchedules = function (trip, r, opts) {
    if (!trip || !r) return null;
    var list = (trip.data && trip.data.schedules) || [];
    var ex = (opts && opts.excludeId != null) ? String(opts.excludeId) : '';
    var hits = [], by = '';
    for (var i = 0; i < list.length; i++) {
      var sc = list[i];
      if (!sc || (ex && String(sc.id) === ex)) continue;
      var how = Places.samePlace(r, sc);
      if (!how) continue;
      hits.push(sc);
      if (!by) by = how;
    }
    if (!hits.length) return null;
    var dayKeys = [];
    hits.forEach(function (sc) {
      var k = String(sc.dayKey || 'prep');
      if (dayKeys.indexOf(k) < 0) dayKeys.push(k);
    });
    var order = (TL.Core && TL.Core.dayList) ? TL.Core.dayList(trip).map(function (d) { return d.key; }) : [];
    dayKeys.sort(function (a, b) {
      var ia = order.indexOf(a), ib = order.indexOf(b);
      if (ia < 0) ia = order.length;
      if (ib < 0) ib = order.length;
      return ia - ib;
    });
    var days = dayKeys.map(function (k) {
      return (TL.Core && TL.Core.dayLabel) ? TL.Core.dayLabel(trip, k) : ('Day ' + k);
    });
    var dayText = days.length <= 2 ? days.join(', ') : (days[0] + ' 외 ' + (days.length - 1) + '일');
    return {
      by: by, items: hits, dayKeys: dayKeys, days: days,
      text: '이미 추가됨' + (dayText ? ' · ' + dayText : '')
    };
  };

  /** 중복 배지 HTML — dup는 findInSchedules() 결과. 이름·라벨은 모두 이스케이프한다 */
  Places.dupBadgeHtml = function (dup) {
    if (!dup) return '';
    var esc = TL.Core.esc;
    var title = '이미 일정에 추가된 장소예요' + (dup.days && dup.days.length ? ' · ' + dup.days.join(', ') : '');
    return '<span class="pl-dup" title="' + esc(title) + '">' + esc(dup.text || '이미 추가됨') + '</span>';
  };

  Places.resultHtml = function (r, dup) {
    var dist = (r.distKm != null && isFinite(Number(r.distKm))) ? Places.fmtDist(r.distKm) : '';
    var cat = Places.catShort(r.category);
    var sub = [cat, r.address || ''].filter(Boolean).join(' · ');
    return '<div class="pl-main">' +
      '<span class="pl-name-row">' +
        '<span class="pl-name">' + TL.Core.esc(r.name || '(이름 없음)') + '</span>' +
        (dup ? Places.dupBadgeHtml(dup) : '') +
      '</span>' +
      '<span class="pl-addr">' + TL.Core.esc(sub) + '</span>' +
      '</div>' +
      (dist ? '<span class="pl-dist">' + TL.Core.esc(dist) + '</span>' : '') +
      '<span class="pl-src ' + (r.source === 'kakao' ? 'k' : 'o') + '">' + (r.source === 'kakao' ? '카카오' : 'OSM') + '</span>';
  };
})(typeof window !== 'undefined' ? window : globalThis);
