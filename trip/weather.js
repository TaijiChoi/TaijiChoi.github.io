/* 트립로그 — v35: 날씨·일출/일몰 (Open-Meteo)
   · 무료·키 없음·CORS 허용이라 정적 앱에서 바로 부른다 (https://api.open-meteo.com/v1/forecast)
   · 그 날 일정의 좌표(없으면 여행 좌표)로 날짜별 날씨를 받아 기기(localStorage)에 2시간 캐시한다
   · 오프라인·실패·좌표 없음·예보 범위 밖이면 조용히 비켜서 기존 화면을 깨뜨리지 않는다
   · 화면은 Weather.state()로 지금 있는 자료만 그리고, Weather.ensure()가 뒤에서 받아 한 번 다시 그린다 */
(function (root) {
  'use strict';
  var TL = (root.TL = root.TL || {});
  var Core = TL.Core;
  var W = (TL.Weather = {});

  var KEY = 'triplog.weather.v1';
  var TTL = 2 * 60 * 60 * 1000;          // 2시간이면 다시 받는다
  var KEEP = 3 * 24 * 60 * 60 * 1000;    // 3일 지난 캐시는 버린다
  var RETRY = 10 * 60 * 1000;            // 실패한 좌표는 10분 뒤에 다시 시도한다
  W.TTL = TTL;
  W.API = 'https://api.open-meteo.com/v1/forecast';

  var mem = null;        // { 'lat,lng': {at, tz, days, lat, lng} }
  var inflight = {};     // 같은 좌표를 두 번 부르지 않는다
  var failAt = {};       // 좌표별 마지막 실패 시각

  function now() { return Date.now(); }

  function load() {
    if (mem) return mem;
    mem = {};
    try {
      var raw = root.localStorage && root.localStorage.getItem(KEY);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && typeof o === 'object') mem = o;
      }
    } catch (e) { mem = {}; }
    return mem;
  }

  function save() {
    try {
      if (root.localStorage) root.localStorage.setItem(KEY, JSON.stringify(mem));
    } catch (e) { /* 저장 공간이 없거나 사생활 보호 모드 — 이번 실행 동안만 쓴다 */ }
  }

  /** 오래된 캐시 정리 (3일 초과는 버리고, 24개를 넘으면 오래된 것부터) */
  function prune() {
    load();
    var t = now();
    Object.keys(mem).forEach(function (k) {
      var e = mem[k];
      if (!e || !e.days || !(t - Number(e.at || 0) < KEEP)) delete mem[k];
    });
    var keys = Object.keys(mem);
    if (keys.length > 24) {
      keys.sort(function (a, b) { return Number(mem[a].at || 0) - Number(mem[b].at || 0); });
      keys.slice(0, keys.length - 24).forEach(function (k) { delete mem[k]; });
    }
    save();
  }

  /** 저장된 자료 하나 — {at, age, stale, tz, days} 또는 null */
  W.entry = function (lat, lng, atMs) {
    if (!Core.validLatLng(lat, lng)) return null;
    load();
    var e = mem[Core.weatherKey(lat, lng)];
    if (!e || !e.days) return null;
    var age = (atMs || now()) - Number(e.at || 0);
    return { at: Number(e.at || 0), age: age, stale: age > TTL, tz: e.tz || '', days: e.days };
  };

  /** 그 날짜의 날씨만 (없으면 null) */
  W.forDate = function (lat, lng, dateISO) {
    var e = W.entry(lat, lng);
    if (!e) return null;
    return e.days[dateISO] || null;
  };

  /** Open-Meteo 응답을 저장한다 → 저장한 parsed 또는 null */
  W.put = function (lat, lng, json, atMs) {
    if (!Core.validLatLng(lat, lng)) return null;
    var parsed = Core.parseWeather(json);
    if (!parsed || !Object.keys(parsed.days).length) return null;
    load();
    mem[Core.weatherKey(lat, lng)] = {
      at: atMs || now(),
      tz: parsed.tz || '',
      days: parsed.days,
      lat: Number(lat),
      lng: Number(lng)
    };
    prune();
    save();
    return parsed;
  };

  /** 요청 주소 — 일별 날씨코드·최저/최고·강수확률·일출/일몰, 현지 시간대, 16일 */
  W.url = function (lat, lng) {
    var q = [
      'latitude=' + Number(lat).toFixed(4),
      'longitude=' + Number(lng).toFixed(4),
      'daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset',
      'timezone=auto',
      'forecast_days=' + Core.FORECAST_DAYS,
      'past_days=1'
    ];
    return W.API + '?' + q.join('&');
  };

  /**
   * 화면이 지금 그릴 수 있는 상태.
   * status: 'nogeo'(좌표 없음) 'range'(예보 범위 밖) 'ok' 'stale' 'none'(아직 없음)
   */
  W.state = function (trip, dayKey, todayISO) {
    var tgt = Core.weatherTarget(trip, dayKey);
    if (!tgt) return { status: 'nogeo', target: null };
    if (!Core.forecastRange(tgt.date, todayISO)) return { status: 'range', target: tgt };
    var e = W.entry(tgt.lat, tgt.lng);
    var day = e ? (e.days[tgt.date] || null) : null;
    if (day) return { status: e.stale ? 'stale' : 'ok', target: tgt, day: day, entry: e };
    return { status: 'none', target: tgt };
  };

  /** 캐시가 없거나 2시간 지났으면 한 번 받아 온다 → Promise<'cached'|'fresh'|'skip'|'fail'> */
  W.ensure = function (trip, dayKey, opts) {
    opts = opts || {};
    if (!root.fetch) return Promise.resolve('nofetch');
    /* 자동 테스트(?qa=1)는 실제 날씨 서비스를 부르지 않는다 (화면 검사는 넣어 둔 캐시로 한다) */
    if (!opts.net && /[?&]qa=1/.test(String((root.location && root.location.search) || ''))) return Promise.resolve('qa');
    var tgt = Core.weatherTarget(trip, dayKey);
    if (!tgt) return Promise.resolve('nogeo');
    if (!Core.forecastRange(tgt.date, opts.today)) return Promise.resolve('range');
    if (root.navigator && root.navigator.onLine === false) return Promise.resolve('offline');
    var key = Core.weatherKey(tgt.lat, tgt.lng);
    var e = W.entry(tgt.lat, tgt.lng);
    if (e && !e.stale && e.days[tgt.date]) return Promise.resolve('cached');
    var t = now();
    if (failAt[key] && t - failAt[key] < RETRY) return Promise.resolve('backoff');
    if (inflight[key]) return inflight[key];
    var p = root.fetch(W.url(tgt.lat, tgt.lng), { mode: 'cors', cache: 'no-store' })
      .then(function (res) {
        if (!res || !res.ok) throw new Error('http ' + (res && res.status));
        return res.json();
      })
      .then(function (json) {
        delete inflight[key];
        var parsed = W.put(tgt.lat, tgt.lng, json);
        if (!parsed) { failAt[key] = now(); return 'empty'; }
        delete failAt[key];
        if (!opts.silent) { try { if (TL.UI && TL.UI.refresh) TL.UI.refresh(); } catch (err) {} }
        return 'fresh';
      })
      .catch(function () {
        delete inflight[key];
        failAt[key] = now();
        return 'fail';
      });
    inflight[key] = p;
    return p;
  };

  /** 테스트용: 캐시를 통째로 비운다 */
  W.clear = function () {
    mem = {};
    inflight = {};
    failAt = {};
    save();
  };
})(typeof window !== 'undefined' ? window : globalThis);
