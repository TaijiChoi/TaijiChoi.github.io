/* 트립로그 — 여행 상세 공통 헤더 + 일정 탭 */
(function (root) {
  'use strict';
  var TL = (root.TL = root.TL || {});
  var Core = TL.Core, Store = TL.Store, UI = TL.UI;
  var S = (TL.Screens = TL.Screens || {});
  var A = (TL.Actions = TL.Actions || {});

  /* 여행 상세 상단 (커버 + 요약) */
  S.tripHeader = function (trip) {
    var t = Core.totals(trip, trip.data);
    var days = Core.tripDayCount(trip);
    var dday = Core.dday(trip);
    var remote = Store.isRemote(trip);
    var html = '';
    html += '<header class="topbar">' +
      '<button class="icon-btn" data-action="go-home" aria-label="뒤로">' + UI.icon('back') + '</button>' +
      '<h1>' + UI.esc(trip.name) + '<span class="sub">' + UI.esc(S.syncLabel(trip)) + '</span></h1>' +
      '<button class="icon-btn" data-action="open-share" aria-label="공유">' + UI.icon('share') + '</button>' +
      '<button class="icon-btn" data-action="edit-trip" aria-label="여행 정보 수정">' + UI.icon('edit') + '</button>' +
      '</header>';

    html += '<div class="trip-head"><div class="cover" style="background:' + UI.thumbBg(trip.destination || trip.name) + '">' +
      '<div class="cover-txt">' +
        '<h2>' + UI.esc(trip.destination || trip.name) + '</h2>' +
        '<div class="m">' + UI.esc(Core.rangeLabel(trip.startDate, trip.endDate)) + ' · ' + days + '일</div>' +
      '</div>' +
    '</div>';
    html += '<div class="trip-summary">' +
      '<span class="item"><span class="dday">' + UI.esc(dday) + '</span></span>' +
      '<span class="item">' + UI.icon('users', 15) + (trip.members || []).length + '명</span>' +
      '<span class="item">' + UI.icon('wallet', 15) + (t.total ? Core.won(t.total) : '지출 없음') + '</span>' +
      '<span class="item" style="margin-left:auto">' + UI.avatarsHtml(trip.members, 4) + '</span>' +
    '</div>' +
    UI.peopleBarHtml(trip) + '</div>' +
    UI.modeBarHtml(trip) +
    S.syncBar(trip) +
    S.departBanner(trip);
    return html;
  };

  /* ------------------------------------------- v35: 출발 전날(D-1) 안내 */
  /** 이 여행·오늘 하루는 닫았는가 (기기에만 저장) */
  S.departDismissed = function (trip) {
    try {
      return root.localStorage &&
        root.localStorage.getItem('triplog.depart.' + trip.id + '.' + Core.todayISO()) === '1';
    } catch (e) { return false; }
  };
  /** 여행 시작 하루 전·당일 상단 배너 — 체크리스트 미완료 수와 예약 확인으로 바로 간다 */
  S.departBanner = function (trip) {
    var b = Core.departureBanner(trip);
    if (!b.show || S.departDismissed(trip)) return '';
    return '<div class="dep-banner ' + b.kind + '" role="status" data-kind="' + b.kind + '">' +
      '<span class="dep-ic" aria-hidden="true">' + (b.kind === 'd1' ? '🧳' : '✈️') + '</span>' +
      '<span class="dep-tx"><b>' + UI.esc(b.title) +
        (b.undone ? ' · 준비물 ' + b.undone + '개 남음' : '') + '</b>' +
        '<small>' + UI.esc(b.sub) + '</small></span>' +
      '<span class="dep-btns">' +
        '<button type="button" class="btn xs btn-soft" data-action="tab" data-tab="check">체크리스트</button>' +
        (b.reservations
          ? '<button type="button" class="btn xs btn-ghost" data-action="open-reserve-dash">예약 ' + b.reservations + '건</button>'
          : '') +
        '<button type="button" class="icon-btn sm" data-action="dismiss-depart" aria-label="오늘은 이 안내 닫기">' + UI.icon('close', 14) + '</button>' +
      '</span>' +
    '</div>';
  };
  /** 오늘 하루만 이 안내를 닫는다 (내일이면 다시 뜬다) */
  A['dismiss-depart'] = function () {
    var trip = TL.App.currentTrip();
    if (!trip) return;
    try { root.localStorage.setItem('triplog.depart.' + trip.id + '.' + Core.todayISO(), '1'); } catch (e) {}
    TL.App.render();
    UI.toast('오늘은 이 안내를 다시 띄우지 않아요', 1800);
  };

  /** 상단 부제: 오프라인·동기화 상태 (v36: Store.syncReport의 판단을 그대로 쓴다) */
  S.syncLabel = function (trip) {
    var r = Store.syncReport ? Store.syncReport(trip) : null;
    if (!Store.isRemote(trip)) {
      return (r ? r.state === 'offline' : !Store.syncState().online) ? '오프라인 · 기기에 저장됨' : '이 기기에 저장 중';
    }
    if (!r) return '연결 중…';
    if (r.state === 'live') return '일행과 실시간 공유 중';
    if (r.state === 'login') return '로그인하면 일행과 동기화돼요';
    if (r.state === 'offline') return '오프라인 · 기기에 저장하고 나중에 동기화';
    if (r.state === 'pending') return '서버 확인 대기';
    if (r.state === 'failed' || r.state === 'denied') return '동기화 확인 필요';
    return '연결 중…';
  };

  /* ------------------------------------- v36: 동기화 안내 줄 + '다시 시도'
     v35까지는 서버 저장이 늦어져도 화면에 '오프라인 캐시 · 동기화 대기'만 남고
     원인도, 다시 시도할 길도 없었다. 이제 실제 원인을 한 문장으로 보여 주고 바로 다시 붙여 본다. */
  S.syncBar = function (trip) {
    if (!Store.syncReport) return '';
    var r = Store.syncReport(trip);
    if (!Store.isRemote(trip)) return '';
    if (r.state === 'live') return '';
    if (r.state === 'login') return '';                                    // 로그아웃 상태는 조용히
    if (r.state === 'connecting' && !r.cause) return '';                 // 방금 시작 — 잠깐 기다린다
    if (r.state === 'local') return '';
    var tone = r.state === 'denied' ? 'deny' : r.state === 'offline' ? 'off' : 'wait';
    var icon = r.state === 'denied' ? 'lock' : r.state === 'offline' ? 'globe' : 'clock';
    var pend = r.pending ? '<span class="sb-pend">기기에 저장된 변경 ' + r.pending + '건</span>' : '';
    return '<div class="sync-bar ' + tone + '" role="status" data-state="' + UI.esc(r.state) + '"' +
      ' data-cause="' + UI.esc(r.cause || '') + '">' +
      '<span class="sb-ic">' + UI.icon(icon, 15) + '</span>' +
      '<span class="sb-tx"><b>' + UI.esc(r.label) + '</b>' +
        (r.detail ? '<small>' + UI.esc(r.detail) + '</small>' : '') + pend + '</span>' +
      (r.state === 'offline' ? '' : '<button type="button" class="btn xs btn-ghost" data-action="sync-retry">다시 시도</button>') +
    '</div>';
  };
  /** '다시 시도' — 로그인 토큰을 다시 맞추고 같은 방에 바로 붙어 본다 */
  A['sync-retry'] = function () {
    var trip = TL.App.currentTrip();
    if (!trip) return;
    if (!Store.signedIn()) { UI.requireLogin('로그인하면 서버와 다시 연결할 수 있어요'); return; }
    if (!Store.retrySync) { UI.toast('이 화면에서는 지원하지 않아요'); return; }
    UI.toast('서버에 다시 연결하는 중…', 1600);
    Store.retrySync(trip.id).then(function (res) {
      var r = (res && res.report) || Store.syncReport(trip);
      if (r.state === 'live') UI.toast('다시 연결됐어요 · 일행과 실시간으로 함께 써요', 2400);
      else if (r.state === 'denied') UI.toast(Store.DENIED_MESSAGE, 4200);
      else if (r.state === 'offline') UI.toast('아직 오프라인이에요 · 연결되면 자동으로 다시 시도해요', 3000);
      /* v51: 아직 확인 중인 것을 실패로 안내하지 않는다 (서버가 늦게 답하면 곧 저절로 live가 된다) */
      else if (r.state === 'connecting') UI.toast('서버에 다시 연결했어요 · 아직 확인 중이에요 · 조금 뒤 저절로 확인돼요', 3200);
      else UI.toast('아직 서버 확인이 안 돼요 · ' + (r.detail || '잠시 뒤 다시 시도해 주세요'), 4000);
    }, function (e) {
      var code = (e && e.code) || '';
      if (code === 'need-login') { UI.requireLogin('로그인하면 서버와 다시 연결할 수 있어요'); return; }
      UI.toast('다시 시도하지 못했어요 · ' + ((e && e.message) || e), 3600);
    });
  };

  /* 날짜 칩 */
  S.dayChips = function (trip, active, action) {
    var list = Core.dayList(trip);
    return '<div class="chips">' + list.map(function (d) {
      var mmdd = d.date ? (Core.parse(d.date).getMonth() + 1) + '/' + Core.parse(d.date).getDate() : '';
      return '<button class="chip' + (active === d.key ? ' active' : '') + '" data-action="' + action + '" data-day="' + d.key + '">' +
        d.label + (mmdd ? '<span class="d">' + mmdd + '</span>' : '') + '</button>';
    }).join('') + '</div>';
  };

  /* ------------------------------------------------------ 예약 보관함 줄 */
  S.reserveBar = function (trip) {
    var n = ((trip.data && trip.data.reservations) || []).length;
    return '<button class="res-bar" data-action="open-reserve">' +
      '<span class="rb-ic">' + UI.icon('receipt', 18) + '</span>' +
      '<span class="rb-tx"><b>예약 보관함</b><small>예약 확인서를 붙여넣으면 일정 초안을 만들어요</small></span>' +
      '<span class="pill ' + (n ? 'gray' : 'blue') + '">' + (n ? n + '건' : '열기') + '</span>' +
    '</button>';
  };

  /** v33: 저장된 예약이 있으면 한눈에 보는 줄을 하나 더 — 가장 가까운 취소 마감/이용일을 앞에 보여 준다 */
  S.reserveDashBar = function (trip) {
    var n = ((trip.data && trip.data.reservations) || []).length;
    if (!n) return '';
    var next = Core.nextDeadline(trip);
    var sub = next ? UI.esc(next.group.title) + ' · ' + UI.esc(next.label) : '확정번호·취소 마감일·D-day를 한 화면에';
    return '<button class="res-bar dash" data-action="open-reserve-dash">' +
      '<span class="rb-ic">' + UI.icon('bell', 18) + '</span>' +
      '<span class="rb-tx"><b>예약 현황</b><small>' + sub + '</small></span>' +
      '<span class="pill ' + (next ? (next.tone === 'red' ? 'red' : next.tone === 'amber' ? 'amber' : 'mint') : 'gray') + '">' +
        UI.esc(next ? next.label : n + '건') + '</span>' +
    '</button>';
  };

  /* --------------------------------------------------------- v27 전체 일정 */
  S.overviewBar = function (trip) {
    var n = ((trip.data && trip.data.schedules) || []).length;
    return '<button type="button" class="res-bar ov-bar" data-action="trip-overview">' +
      '<span class="rb-ic">' + UI.icon('calendar', 18) + '</span>' +
      '<span class="rb-tx"><b>전체 일정 보기</b><small>Day별 일정과 예약을 한 번에 · 인쇄/PDF 저장</small></span>' +
      '<span class="pill ' + (n ? 'mint' : 'blue') + '">' + (n ? n + '개' : '열기') + '</span>' +
    '</button>';
  };

  /* ------------------------------------- v35: 날씨·일출/일몰 카드 */
  /**
   * 그 날 날씨 카드 (Open-Meteo · weather.js).
   * 좌표가 없거나 예보 범위 밖·아직 못 받았으면 조용한 안내 한 줄만 남기고 화면은 그대로 둔다.
   */
  S.weatherCard = function (trip, day, todayISO) {
    if (!TL.Weather || !TL.Weather.state) return '';
    var st = TL.Weather.state(trip, day, todayISO);
    if (st.status === 'nogeo') {
      return '<div class="wx-card quiet" data-state="nogeo">' +
        '<span class="wx-ic" aria-hidden="true">🌤️</span>' +
        '<span class="wx-tx"><b>날씨 · 출몰 시각</b>' +
        '<small>일정에 장소를 넣으면 이 날 날씨와 일출·일몰을 보여 드려요</small></span></div>';
    }
    if (st.status === 'range') {
      return '<div class="wx-card quiet" data-state="range">' +
        '<span class="wx-ic" aria-hidden="true">🗓️</span>' +
        '<span class="wx-tx"><b>' + UI.esc(Core.isoMDwd(st.target.date)) + ' 날씨</b>' +
        '<small>예보는 16일 전부터 볼 수 있어요 · 가까워지면 자동으로 채워집니다</small></span></div>';
    }
    if (!st.day) {
      var offline = false;
      try { offline = root.navigator && root.navigator.onLine === false; } catch (e) {}
      return '<div class="wx-card quiet" data-state="none">' +
        '<span class="wx-ic" aria-hidden="true">' + (offline ? '📴' : '⏳') + '</span>' +
        '<span class="wx-tx"><b>' + UI.esc(Core.isoMDwd(st.target.date)) + ' 날씨</b>' +
        '<small>' + (offline ? '오프라인이라 날씨를 못 받았어요 · 연결되면 자동으로 채워집니다'
          : '이 날 날씨를 아직 받지 못했어요 · 연결되면 자동으로 채워집니다') + '</small></span></div>';
    }
    var d = st.day;
    var bits = [];
    if (d.pop != null) bits.push('강수 ' + Math.round(d.pop) + '%');
    var sun = Core.sunLine(d);
    if (sun) bits.push(sun);
    var temp = Core.tempLine(d);
    return '<div class="wx-card' + (st.status === 'stale' ? ' stale' : '') + '" data-date="' + UI.esc(st.target.date) + '">' +
      '<span class="wx-ic" aria-hidden="true">' + UI.esc(d.emoji || '🌡️') + '</span>' +
      '<span class="wx-tx"><b>' + UI.esc((d.label || '날씨') + (temp ? ' · ' + temp : '')) + '</b>' +
        '<small>' + UI.esc(bits.join(' · ')) + '</small></span>' +
      '<span class="wx-day">' + UI.esc(Core.isoMDwd(st.target.date)) + '</span>' +
    '</div>';
  };

  /* --------------------------------------------------------- 동선 지도 */
  /** 동선 지도에 지금 쓰는 타일 소스: 화면 상태 → 기기에 저장한 값 → 구글지도 */
  S.mapSourceOf = function (view) {
    if (view && view.mapSource) return Core.mapSource(view.mapSource);
    try {
      var saved = root.localStorage && root.localStorage.getItem('triplog.mapSource');
      if (saved) return Core.mapSource(saved);
    } catch (e) {}
    return Core.mapSource('google');
  };

  /** 그 날 도로 경로 상태 (map.js의 TL.Route). 없으면 'none' */
  S.routeStateOf = function (items) {
    var R = TL.Route;
    if (!R || !R.state) return { status: 'none', route: null };
    try { return R.state(items) || { status: 'none', route: null }; } catch (e) { return { status: 'none', route: null }; }
  };

  /** 도로 경로 / 직선 폴백을 화면에서 분명히 구분하는 배지 */
  S.routeBadgeOf = function (rs, sum) {
    if (sum.anyRoad) {
      return { cls: 'road', label: '도로 경로 기준',
        note: sum.straightCount ? '일부 구간은 도로 경로가 없어 직선으로 추정했어요' : 'OSRM 자동차 경로 · 실제 도로 거리와 예상 시간' };
    }
    if (rs.status === 'loading' || rs.status === 'idle') {
      return { cls: 'loading', label: '도로 경로 확인 중…', note: '잠시 뒤 실제 도로 거리와 시간으로 바뀌어요' };
    }
    if (rs.status === 'fail') {
      return { cls: 'straight', label: '직선 추정(폴백)', note: '도로 경로를 받지 못해 직선거리로 계산했어요 · 오프라인·배편 구간은 도로 경로가 없어요' };
    }
    return { cls: 'straight', label: '직선 추정(폴백)', note: '도로 경로 정보가 없어 직선거리로 계산했어요' };
  };

  S.routePanel = function (trip, day, items, view) {
    // v31: 지도 핀·동선 칩 번호 = 아래 일정 카드의 순번(1-based). 좌표 없는 일정도 번호를 차지한다.
    var numbered = (items || []).map(function (it, i) { return { it: it, n: i + 1 }; });
    var geoN = numbered.filter(function (x) { return Core.hasGeo(x.it); });
    var geo = geoN.map(function (x) { return x.it; });
    var missing = numbered.length - geo.length;
    var numById = {};
    numbered.forEach(function (x) { numById[x.it.id] = x.n; });
    /* v36: 좌표가 없어 지도·경로에서 빠진 일정 — 카드처럼 여기서도 바로 '위치 지정'으로 이어진다 (#9·#13) */
    var nogeo = numbered.filter(function (x) { return !Core.hasGeo(x.it); });
    var nogeoHtml = '';
    if (nogeo.length) {
      nogeoHtml = '<div class="nogeo-box" data-nogeo="' + nogeo.length + '">' +
        '<div class="ng-head">' + UI.icon('pin', 13) + '<b>위치 미지정 ' + nogeo.length + '건</b>' +
          '<small>위치를 지정하면 지도·동선에 함께 나와요</small></div>' +
        nogeo.map(function (x) {
          return '<div class="ng-row"><span class="ng-n">' + x.n + '</span>' +
            '<span class="ng-t">' + UI.esc(x.it.title || '이름 없는 일정') + '</span>' +
            '<button type="button" class="btn xs btn-ghost" data-action="locate-sched" data-id="' + UI.esc(x.it.id) + '">위치 지정</button></div>';
        }).join('') +
      '</div>';
    }
    if (!geo.length) {
      return '<div class="route-card empty-map"><div class="route-head static">' +
        '<span class="rh-ic">' + UI.icon('map', 18) + '</span>' +
        '<span class="rb-tx"><b>하루 동선 지도</b><small>' + (nogeo.length
          ? '좌표가 있는 일정이 아직 없어요 · 위치를 지정하면 지도와 경로가 나와요'
          : '장소를 검색해 일정을 넣으면 지도에 순서대로 표시돼요') + '</small></span>' +
        '</div>' + nogeoHtml + '</div>';
    }
    var open = view.mapOpen;
    if (open == null) open = geo.length >= 2;
    var rs = S.routeStateOf(items);
    var sum = Core.routeSummary(items, rs.route);
    var badge = S.routeBadgeOf(rs, sum);
    var headNote = geo.length + '곳';
    if (sum.segs.length) {
      headNote += ' · 구간 ' + sum.segs.length + '개 · ' + (sum.anyRoad ? '도로 ' : '직선 ') + Core.kmLabel(sum.km);
      if (sum.anyRoad) headNote += ' · 약 ' + Core.durLabel(sum.min);
    } else {
      headNote += ' · 핀만 표시';
    }
    if (missing) headNote += ' · 위치 미지정 ' + missing + '건 제외';
    var html = '<div class="route-card">';
    html += '<button class="route-head" data-action="toggle-map" aria-expanded="' + (open ? 'true' : 'false') + '">' +
      '<span class="rh-ic">' + UI.icon('map', 18) + '</span>' +
      '<span class="rb-tx"><b>하루 동선 지도</b><small>' + headNote + '</small></span>' +
      (sum.segs.length ? '<span class="rt-badge ' + badge.cls + ' head">' + badge.label + '</span>' : '') +
      '<span class="chev' + (open ? ' open' : '') + '">' + UI.icon('down', 16) + '</span>' +
    '</button>';
    var src = S.mapSourceOf(view);
    var routeUrl = Core.routeMapUrl(geo);
    if (open) {
      /* v47(피클3): Day별 동선 강조 — 다른 날에도 좌표 일정이 있으면 옅게 함께 보여 준다 */
      var otherGeoDays = Core.dayList(trip).filter(function (d) {
        return d.key !== day && Core.sortedSchedules(trip.data, d.key).some(Core.hasGeo);
      });
      var myLocOn = !!(TL.RouteMap && TL.RouteMap.hasMyLocation && TL.RouteMap.hasMyLocation());
      html += '<div class="map-wrap"><div class="map-src" role="group" aria-label="지도 종류">' +
        Core.mapSourceKeys.map(function (k) {
          var o = Core.mapSource(k);
          var on = o.key === src.key;
          return '<button type="button" class="ms-btn' + (on ? ' active' : '') + '" data-action="map-source" data-src="' + o.key + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + o.label + '</button>';
        }).join('') +
        '<span class="ms-hint">지도 종류</span></div>' +
        /* v47(피클3): 지도 도구 — 내 위치 보기(v44 Places.currentPosition) · 전체 일정 다시 맞추기(fitBounds) */
        '<div class="map-tools" role="group" aria-label="지도 도구">' +
          '<button type="button" class="map-tool" id="map-my-loc" data-action="map-my-location" aria-pressed="' + (myLocOn ? 'true' : 'false') + '">' +
            UI.icon('pin', 14) + '<span class="mt-label">내 위치 보기</span></button>' +
          '<button type="button" class="map-tool" id="map-fit" data-action="map-fit">' +
            UI.icon('map', 14) + '<span class="mt-label">전체 일정 다시 맞추기</span></button>' +
        '</div>' +
        '<div class="map-tool-msg" id="map-tool-msg" role="status" hidden></div>' +
        '<div id="route-map" class="route-map" role="img" aria-label="' + UI.esc(Core.dayLabel(trip, day)) + ' 동선 지도">' +
        '<div class="map-offline" style="display:none">지도를 불러오지 못했어요</div></div>' +
        /* v47(피클3): 핀 클릭 시 하단 미니 카드 (map.js가 채운다 · 수정은 기존 edit-schedule→Dialogs.schedule) */
        '<div id="route-mini" class="map-mini" data-day="' + UI.esc(day) + '" hidden></div>' +
        (otherGeoDays.length
          ? '<div class="map-day-key"><span class="k sel"><i></i>' + UI.esc(Core.dayLabel(trip, day)) + ' 동선 강조</span>' +
            '<span class="k oth"><i></i>다른 날 ' + otherGeoDays.length + '일은 옅게</span></div>'
          : '') +
        '<div class="map-note">' + (src.key === 'google'
          ? 'Google 지도 · 타일이 안 보이면 OSM으로 바꿔 보세요 · 오프라인에서는 지도 그림 없이 아래 구간 정보만 보여요'
          : 'OpenStreetMap · 오프라인에서는 지도 그림 없이 아래 구간 정보만 보여요') + '</div></div>';
      // v23: 도로 경로 기준 / 직선 추정(폴백)을 분명히
      html += '<div class="route-src ' + badge.cls + '"><span class="rt-badge ' + badge.cls + '">' + badge.label + '</span>' +
        '<span class="rs-note">' + UI.esc(badge.note) + '</span></div>';
      // v23: 카테고리 색 범례 (핀 색 = 일정 종류)
      var legend = Core.catLegend(geo);
      if (legend.length) {
        html += '<div class="cat-legend" aria-label="카테고리 색 범례">' + legend.map(function (c) {
          return '<span class="cl-item" data-cat="' + c.key + '"><i style="background:' + c.color + '"></i>' + UI.esc(c.label) + '</span>';
        }).join('') + '</div>';
      }
      html += '<div class="route-pins">' + geoN.map(function (x) {
        var it = x.it;
        var tip = x.n + '. ' + (it.title || '') + (it.time ? ' · ' + it.time : '') + ' · ' + Core.schedCat(it.category).label;
        return '<span class="rp" title="' + UI.esc(tip) + '"><b style="background:' + Core.catColor(it.category) + '">' + x.n + '</b>' + UI.esc(it.title) + '</span>';
      }).join('') + '</div>';
      // v31: 같은 자리 좌표는 지도에서 핀 하나에 번호를 합쳐 보여 준다
      var merged = Core.pinGroups(geo).filter(function (g) { return g.items.length > 1; });
      if (merged.length) {
        html += '<div class="hintline pin-merge-note">같은 자리 일정은 지도 핀 하나에 ' +
          UI.esc(merged[0].items.map(function (it) { return numById[it.id]; }).join('·')) + '처럼 함께 표시해요</div>';
      }
      if (routeUrl) {
        html += '<a class="btn btn-soft map-all" href="' + UI.esc(routeUrl) + '" target="_blank" rel="noopener"' +
          (geo.length > 1 ? ' title="' + UI.esc(geo.slice(0, 10).map(function (it) { return it.title; }).join(' → ')) + '"' : '') + '>' +
          UI.icon('map', 17) + Core.routeMapLabel(geo.length) + '</a>';
      }
      if (sum.segs.length) {
        html += '<div class="seg-list">' + sum.segs.map(function (s, i) {
          return S.segRow(s, i, numById[s.fromId], numById[s.toId]);
        }).join('') + '</div>';
      } else {
        html += '<div class="hintline" style="padding:0 12px 10px">좌표가 있는 일정이 2곳 이상이면 구간 거리와 길찾기가 나와요.</div>';
      }
    }
    html += nogeoHtml;
    html += '</div>';
    return html;
  };

  S.segRow = function (seg, i, fromN, toN) {
    var links = Core.directionsLinks(seg.from, seg.to);
    var detail = seg.road
      ? '<span class="seg-tag road">도로</span> ' + Core.kmLabel(seg.km) + ' · 차 약 ' + Core.durLabel(seg.min) +
        ' <span class="seg-alt">직선 ' + Core.kmLabel(seg.straightKm) + '</span>'
      : '<span class="seg-tag straight">직선 추정</span> ' + Core.kmLabel(seg.km) + ' · 도보 약 ' + Core.durLabel(seg.walkMin) +
        ' · 차 약 ' + Core.durLabel(seg.carMin);
    return '<div class="seg-row' + (seg.road ? ' road' : '') + '">' +
      // v31: 구간 번호도 일정 카드 순번을 그대로 쓴다 (좌표 없는 일정은 건너뛰므로 1→3처럼 보일 수 있다)
      '<span class="seg-n">' + (fromN || (i + 1)) + '→' + (toN || (i + 2)) + '</span>' +
      '<span class="seg-mid"><b>' + UI.esc(seg.fromTitle) + ' → ' + UI.esc(seg.toTitle) + '</b>' +
        '<small>' + detail + '</small></span>' +
      (links ? '<span class="seg-links">' +
        '<a class="tl-map kakao" href="' + links.kakao + '" target="_blank" rel="noopener">카카오 길찾기</a>' +
        '<a class="tl-map google" href="' + links.google + '" target="_blank" rel="noopener">구글 도보</a>' +
      '</span>' : '') +
    '</div>';
  };

  /* ------------------------------------------------------------- 일정 탭 */
  /* ----------------------------------- v41: 화면 성향(#15) 상단 요약 */
  S.briefCell = function (k, v, sub, cls) {
    return '<div class="mb-cell' + (cls ? ' ' + cls : '') + '">' +
      '<span class="k">' + UI.esc(k) + '</span>' +
      '<b>' + UI.esc(v) + '</b>' +
      (sub ? '<small>' + UI.esc(sub) + '</small>' : '') + '</div>';
  };
  /** 꼼꼼 계획형: 시간·이동·여유 경고·예약 D-day·예산·준비물을 위에 모은다 */
  S.plannerBrief = function (trip, s, info) {
    var b = s.budget || {};
    var budgetV = b.budget ? b.pct + '%' : '미정';
    var budgetSub = b.budget
      ? (b.state === 'over' ? '목표보다 ' + Core.won(b.over) + ' 초과' : '남은 ' + Core.won(Math.max(0, b.remaining)))
      : '목표 예산 정하기';
    var resV = s.reservations.count ? s.reservations.count + '건' : '없음';
    var resSub = s.reservations.nextLabel
      ? (s.reservations.nextTitle ? s.reservations.nextTitle + ' · ' : '') + s.reservations.nextLabel
      : '예약 확인서를 모아 둬요';
    var resCls = s.reservations.nextTone === 'red' ? 'warn' : s.reservations.nextTone === 'amber' ? 'amber' : '';
    var tight = info && info.tight != null ? info.tight : s.tight;
    var span = s.firstTime ? s.firstTime + (s.lastLabel ? ' ~ ' + s.lastLabel : '') : '시간 미정';
    return '<div class="mode-brief planner" data-mode="planner">' +
      '<div class="mb-head"><span class="mb-e" aria-hidden="true">⏱️</span><b>꼼꼼 계획형</b>' +
        '<span class="hint">오늘 계획 점검</span></div>' +
      '<div class="mb-grid">' +
        S.briefCell('오늘 일정', s.items + '개', span) +
        S.briefCell('이동 합계', s.travelMin ? '약 ' + Core.durLabel(s.travelMin) : '이동 없음',
          s.bufferMin ? '여유 ' + s.bufferMin + '분 포함' : '여유 없이 계산') +
        S.briefCell('빠듯한 구간', tight + '곳', tight ? '아래 빨간 카드에서 확인' : '여유가 충분해요', tight ? 'warn' : 'ok') +
        S.briefCell('예약 D-day', resV, resSub, resCls) +
        S.briefCell('준비물', s.checklist.undone ? s.checklist.undone + '개 남음' : '다 챙겼어요',
          s.checklist.total ? s.checklist.done + '/' + s.checklist.total + ' 완료' : '체크리스트가 비어 있어요') +
        S.briefCell('예산', budgetV, budgetSub, b.state === 'over' ? 'warn' : b.state === 'warn' ? 'amber' : '') +
      '</div>' +
      '<div class="mb-links">' +
        '<button type="button" class="btn xs btn-soft" data-action="tab" data-tab="check">준비물</button>' +
        '<button type="button" class="btn xs btn-soft" data-action="tab" data-tab="money">예산·지출</button>' +
        (s.reservations.count ? '<button type="button" class="btn xs btn-ghost" data-action="open-reserve-dash">예약 현황</button>' : '') +
      '</div>' +
    '</div>';
  };
  /** 여유 즉흥형: 핵심 장소·메모·플랜B·동선만 가볍게 */
  S.freeBrief = function (trip, s, info) {
    var items = (info && info.items) || [];
    var picks = items.filter(function (it) { return String(it.title || '').trim(); }).slice(0, 6);
    var chips = picks.map(function (it) {
      return '<span class="mb-chip">' + (it.time ? '<b>' + UI.esc(it.time) + '</b>' : '') +
        UI.esc(it.title) + (Core.planBHas(it.planB) ? ' ' + UI.icon('swap', 11) : '') + '</span>';
    }).join('');
    var hidden = ((info && info.tight) || 0) + ((info && info.overlaps) || 0);
    return '<div class="mode-brief free" data-mode="free">' +
      '<div class="mb-head"><span class="mb-e" aria-hidden="true">🌊</span><b>여유 즉흥형</b>' +
        '<span class="hint">핵심만 가볍게</span></div>' +
      (chips ? '<div class="mb-chips">' + chips + '</div>'
        : '<div class="hintline">오늘은 아직 정한 곳이 없어요. 가고 싶은 곳만 가볍게 담아 보세요.</div>') +
      '<div class="mb-line">' +
        (s.geo ? '<span>' + UI.icon('pin', 12) + '지도 ' + s.geo + '곳</span>' : '') +
        (s.notes ? '<span>' + UI.icon('edit', 12) + '메모 ' + s.notes + '개</span>' : '') +
        (s.planB ? '<span>' + UI.icon('swap', 12) + '플랜B ' + s.planB + '개</span>' : '') +
      '</div>' +
      (hidden ? '<div class="mb-soft">' + UI.icon('check', 12) + '빡빡한 경고 ' + hidden + '건은 접어 두었어요</div>' : '') +
    '</div>';
  };
  /** 알뜰 정산형: 일정 위에는 돈 요약 한 줄만 (자세한 건 가계부에서) */
  S.budgetLine = function (trip, s) {
    var b = s.budget || {};
    var n = (trip.members || []).length;
    var avg = n ? Math.round((b.spent || 0) / n) : 0;
    var tone = b.state === 'over' ? 'red' : b.state === 'warn' ? 'amber' : 'ok';
    return '<div class="mode-brief budget lite" data-mode="budget">' +
      '<div class="mb-head"><span class="mb-e" aria-hidden="true">💰</span><b>알뜰 정산형</b>' +
        '<span class="hint">돈은 가계부에서</span></div>' +
      '<div class="mb-line big">' +
        '<span><b>' + Core.won(b.total || 0) + '</b> 총 지출</span>' +
        (n ? '<span>1인 평균 <b>' + Core.won(avg) + '</b></span>' : '') +
        (b.budget ? '<span class="bud-pill ' + tone + '">목표 ' + b.pct + '%</span>' : '') +
      '</div>' +
      '<div class="mb-links"><button type="button" class="btn xs btn-soft" data-action="tab" data-tab="money">가계부 열기</button></div>' +
    '</div>';
  };
  S.modeBrief = function (trip, day, info) {
    info = info || {};
    var mode = Core.modeKeyOf(info.mode);
    if (mode === 'balance') return '';
    var s = Core.dayPlanSummary(trip, day, info.route || null);
    if (mode === 'planner') return S.plannerBrief(trip, s, info);
    if (mode === 'free') return S.freeBrief(trip, s, info);
    return S.budgetLine(trip, s);
  };

  S.schedule = function (trip, view) {
    view = view || {};
    var day = view.day || S.defaultDay(trip);
    /* v41: 화면 성향(#15) — 고른 모드에 따라 위쪽 요약과 경고 표시가 달라진다 */
    var mode = Core.modeKeyOf(view.mode || UI.modeOf(trip));
    var light = mode === 'free';
    var items = Core.sortedSchedules(trip.data, day);
    var pairs = Core.overlapPairs(items);
    var overIds = {};
    pairs.forEach(function (p) { overIds[p.aId] = 1; overIds[p.bId] = 1; });
    /* v33: 일정 사이 이동 시간 + 여유(15/30분) — 끝나는 시각 + 이동 + 여유 > 다음 시작이면 빠듯함 */
    var buffer = Core.bufferOf(trip);
    var route = S.routeStateOf(items).route;   // v42: 도로 경로 결과는 한 번만 읽어 카드 사이 커넥터와 함께 쓴다
    var gaps = Core.travelGaps(items, route, buffer);
    var segMap = Core.segMapOf(items, route);
    var gapBy = {};
    gaps.forEach(function (g) { gapBy[g.aId] = g; });
    var tights = gaps.filter(function (g) { return g.tight; });
    var tightBy = {};
    tights.forEach(function (g) { tightBy[g.bId] = g; });
    var html = '';
    html += '<div class="body">';
    html += S.modeBrief(trip, day, { mode: mode, items: items, tight: tights.length, overlaps: pairs.length, route: route });
    html += S.reserveBar(trip);
    html += S.reserveDashBar(trip);
    html += S.overviewBar(trip);
    html += S.dayChips(trip, day, 'pick-day');
    if (day !== 'prep') html += S.weatherCard(trip, day);
    if (!light) html += S.bufferRow(trip, buffer);
    html += '<div class="row between" id="day-head" style="margin:14px 2px 6px">' +
      '<span class="tiny muted">' + Core.daySubLabel(trip, day) + '</span>' +
      '<span class="row" style="gap:10px">' +
        (items.length > 1
          ? '<button type="button" class="chip sort-chip" data-action="sort-day" data-day="' + UI.esc(day) + '" title="이 날 일정을 시간순으로 정렬 (시간 없는 일정은 뒤로)">' +
            UI.icon('clock', 13) + '시간순 정렬</button>'
          : '') +
        '<span class="tiny muted">' + items.length + '개 일정</span>' +
      '</span>' +
    '</div>';

    if (day !== 'prep') html += S.routePanel(trip, day, items, view);

    if (pairs.length && !light) {
      html += '<div class="warn-bar">' + UI.icon('clock', 16) +
        '<span><b>시간이 겹치는 일정 ' + pairs.length + '쌍</b> — ' +
        pairs.map(function (p) { return p.aTime + ' ' + p.aTitle + ' / ' + p.bTime + ' ' + p.bTitle; }).join(', ') +
        '<br><small>저장은 그대로 되었어요. 시간을 조정해 보세요.</small></span></div>';
    }

    /* v35: 영업시간·휴무와 일정 날짜/시각이 어긋난 일정 */
    var dayISO = Core.dayInfo(trip, day).date;
    var hoursIssues = [];
    items.forEach(function (it) {
      if (!it.hours) return;
      var hs = Core.hoursStatus(it.hours, dayISO, it.time);
      if (hs.warn) hoursIssues.push({ it: it, detail: hs.detail, label: hs.label });
    });
    if (hoursIssues.length && !light) {
      html += '<div class="warn-bar hours">' + UI.icon('bell', 16) +
        '<span><b>영업시간·휴무를 확인할 일정 ' + hoursIssues.length + '개</b><br>' +
        hoursIssues.map(function (x) {
          return '<small>' + UI.esc((x.it.time ? x.it.time + ' ' : '') + x.it.title) + ' — ' + UI.esc(x.detail) + '</small>';
        }).join('<br>') +
        '<br><small>방문 시간을 옮기거나 다른 날로 보내 보세요. 저장은 그대로 되었어요.</small></span></div>';
    }

    if (tights.length && !light) {
      html += '<div class="warn-bar tight">' + UI.icon('clock', 16) +
        '<span><b>이동 시간이 빠듯한 구간 ' + tights.length + '곳</b><br>' +
        tights.map(function (g) {
          return UI.esc(g.aTime + ' ' + g.aTitle) + ' → ' + UI.esc(g.bTime + ' ' + g.bTitle) +
            ' <small>이동 ' + Core.durLabel(g.travelMin) + ' + 여유 ' + g.bufferMin + '분 = ' +
            Core.durLabel(g.travelMin + g.bufferMin) + ' 필요한데 ' +
            Core.durLabel(g.slackMin * -1) + ' 부족</small>';
        }).join('<br>') +
        '<br><small>일정을 조금 늦추거나 여유 시간을 줄여 보세요. 저장은 그대로 되었어요.</small></span></div>';
    }

    /* v41: 여유 즉흥형 — 빡빡한 경고는 접고 안내 한 줄만 남긴다 */
    if (light) {
      var hidden = tights.length + pairs.length + hoursIssues.length;
      if (hidden) {
        html += '<div class="mode-soft-note">' + UI.icon('check', 15) +
          '<span><b>빡빡한 경고 ' + hidden + '건은 접어 두었어요</b><br>' +
            '<small>지금은 장소·메모·플랜B 중심으로 가볍게 보고 있어요.</small></span>' +
          '<button type="button" class="btn xs btn-ghost" data-action="mode-set" data-mode="planner">꼼꼼히 보기</button></div>';
      }
    }

    if (!items.length) {
      html += '<div class="empty" style="margin-top:6px">' +
        '<div class="emo">🗺️</div>' +
        '<h3>' + Core.dayLabel(trip, day) + ' 일정이 비어 있어요</h3>' +
        '<p>' + (day === 'prep' ? '항공권·숙소 같은 준비 항목을 적어두면 좋아요.' : '가고 싶은 곳을 검색해서 순서대로 추가해 보세요.') + '</p>' +
        '<div class="btn-row"><button class="btn btn-soft" data-action="add-schedule" data-day="' + day + '">' +
          UI.icon('plus') + '일정 추가</button></div>' +
      '</div>';
    } else {
      /* v42(#29): 카드 사이에 바로 다음 일정까지의 이동 시간·거리를 한 줄 커넥터로 넣는다
         (지도를 접어 둔 상태에서도 일정 간 시간 여유를 가늠할 수 있게) */
      /* v50: 일정 id → 연결된 지출 목록 (배지·탭 동작이 같은 계산을 쓴다) */
      var expBySched = Core.linkedExpensesBySchedule(trip);
      html += '<div class="tl mode-' + mode + '" id="tl-list" data-day="' + UI.esc(day) + '">' + items.map(function (it, i) {
        var next = items[i + 1] || null;
        var travel = next ? Core.pairTravel(it, next, segMap) : null;
        var pairGap = (next && gapBy[it.id] && gapBy[it.id].bId === next.id) ? gapBy[it.id] : null;
        var conn = next ? S.tlConn(it, next, travel, light ? null : pairGap) : '';
        return S.scheduleItem(trip, it, i + 1, items.length, !!overIds[it.id], gapBy[it.id] || null, light ? null : (tightBy[it.id] || null), conn, expBySched[it.id] || null);
      }).join('') + '</div>';
      html += '<button class="btn btn-ghost" data-action="add-schedule" data-day="' + day + '" style="margin-top:6px">' +
        UI.icon('plus') + '일정 추가</button>';
    }
    /* v47(피클3): 이전/다음 Day 단축 이동 — 기존 pick-day 액션을 그대로 재사용한다 */
    html += S.dayStep(trip, day);
    html += '</div>';
    return html;
  };

  /** v33: 일정 사이 여유 시간 칩 줄 (0/15/30분, 여행에 저장) */
  S.bufferRow = function (trip, active) {
    var cur = active == null ? Core.bufferOf(trip) : active;
    return '<div class="buffer-row">' +
      '<span class="tiny muted">일정 사이 여유</span>' +
      '<span class="chips-tiny">' + Core.BUFFERS.map(function (m) {
        var on = cur === m;
        return '<button type="button" class="chip' + (on ? ' active' : '') + '" data-action="set-buffer" data-min="' + m + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
          (m ? m + '분' : '없음') + '</button>';
      }).join('') + '</span>' +
    '</div>';
  };
  /** 여유 시간 바꾸기 — 여행에 저장해 두고(다른 기기와도 공유) 바로 다시 그린다 */
  A['set-buffer'] = function (el) {
    var trip = TL.App.currentTrip();
    if (!trip) return;
    var n = Number(el.getAttribute('data-min'));
    if (!isFinite(n) || n < 0) n = 0;
    Store.updateTrip(trip.id, { bufferMin: n });
    UI.toast(n ? '일정 사이 여유를 ' + n + '분으로 두었어요' : '일정 사이 여유를 두지 않았어요', 1800);
  };

  /** v42(#29): 일정 카드 사이 한 줄 이동 커넥터 — 지도를 펼치지 않아도 구간 시간·거리가 보인다
      · 도로 경로(OSRM) 구간이면 '도로', 아니면 직선 추정임을 함께 적는다
      · 좌표가 없어 계산할 수 없으면 아무것도 그리지 않는다 (카드의 '위치 미지정' 배지가 안내)
      · pairGap(시간 여유 계산)이 있고 빠듯하면 색으로도 알린다 */
  S.tlConn = function (a, b, travel, pairGap) {
    if (!travel) return '';
    var tight = !!(pairGap && pairGap.tight);
    var nose = travel.samePlace;
    var icon = travel.road ? 'transport' : 'swap';
    var body = nose
      ? '<b>같은 자리</b><span class="tc-km">이동 거리 없음</span>'
      : '<b>이동 약 ' + Core.durLabel(travel.min) + '</b>' +
        '<span class="tc-km">' + (travel.road ? '도로 ' : '직선 ') + Core.kmLabel(travel.km) + '</span>' +
        (!travel.road ? '<span class="tc-tag">추정</span>' : '');
    return '<div class="tl-conn' + (tight ? ' tight' : '') + (travel.road ? ' road' : '') + '"' +
      ' data-from="' + UI.esc(a.id) + '" data-to="' + UI.esc(b.id) + '"' +
      ' title="' + UI.esc((a.time ? a.time + ' ' : '') + (a.title || '') + ' → ' + (b.time ? b.time + ' ' : '') + (b.title || '')) + '">' +
      UI.icon(icon, 12) + body +
      (tight ? '<span class="tc-tag tight">' + Core.durLabel(-(pairGap.slackMin || 0)) + ' 부족</span>' : '') +
    '</div>';
  };

  S.scheduleItem = function (trip, it, n, total, overlap, gap, tightGap, conn, expList) {
    var cat = Core.schedCat(it.category);
    var links = Core.placeLinks(it);
    var hasPlace = !!(it.place || it.title || it.placeName);
    /* v50: 이 일정에 연결된 지출이 1건 이상일 때만 제목 아래 메타 줄에 지출 합계 배지 — 0건이면 생략 */
    var expText = (Core.schedExpenseBadgeText ? Core.schedExpenseBadgeText(trip, expList) : '');
    var expBadge = expText
      ? '<button type="button" class="tl-exp-badge" data-action="sched-exp" data-id="' + UI.esc(it.id) + '"' +
          ' aria-label="' + UI.esc(it.title) + ' 연결 지출 ' + UI.esc(expText) + ' · 눌러서 보기">' +
          UI.icon('wallet', 12) + '<span class="tlb-tx">' + UI.esc(expText) + '</span>' +
          '<span class="tlb-go" aria-hidden="true">' + UI.icon('back', 12) + '</span></button>'
      : '';
    var box = Core.timeBoxOf(it);
    var time = it.time
      ? '<span class="tl-time">' + UI.esc(it.time) + (box && box.hasLen ? '<span class="tl-span">~' + Core.minLabel(box.end) + '</span>' : '') + '</span>'
      : '<span class="tl-time none">시간 미정</span>';
    var geo = Core.hasGeo(it);
    /* v36: 장소·이름은 있는데 좌표가 없어 지도·경로에 빠지는 일정 (#9·#13) */
    var noGeo = !geo && !!String(it.place || it.title || it.placeName || '').trim();
    var planB = Core.planBHas(it.planB) ? it.planB : null;
    /* v35: 영업시간·휴무 — 적어 둔 일정만 확인한다 */
    var hs = it.hours ? Core.hoursStatus(it.hours, Core.dayInfo(trip, it.dayKey || 'prep').date, it.time) : { state: 'none' };
    return '<div class="tl-item cat-' + cat.key + (overlap ? ' overlap' : '') + (tightGap ? ' tight' : '') + '" data-id="' + UI.esc(it.id) + '">' +
      '<div class="tl-badge">' + n + '</div>' +
      '<div class="tl-card">' +
        '<div class="tl-top">' +
          time +
          '<span class="tl-title">' + UI.esc(it.title) + '</span>' +
          (geo ? '<span class="tl-geo" title="지도에 표시됨">' + UI.icon('pin', 12) + '</span>' : '') +
          '<span class="tl-cat">' + UI.icon(cat.icon, 12) + UI.esc(cat.label) + '</span>' +
        '</div>' +
        expBadge +
        (it.address ? '<div class="tl-addr">' + UI.esc(it.address) + '</div>' : '') +
        (noGeo ? '<div class="tl-nogeo"><span>' + UI.icon('pin', 12) + '위치 미지정 · 지도·경로에 표시되지 않아요</span>' +
          '<button type="button" class="btn xs btn-ghost" data-action="locate-sched" data-id="' + UI.esc(it.id) + '">위치 지정</button></div>' : '') +
        (it.memo ? '<div class="tl-memo">' + UI.esc(it.memo) + '</div>' : '') +
        (planB ? '<div class="tl-planb">' + UI.icon('swap', 12) + '<span>플랜B · ' + UI.esc(Core.planBName(planB)) + '</span></div>' : '') +
        (hs.state !== 'none' && hs.label ? '<div class="tl-hours">' + UI.icon('clock', 12) + '영업 ' + UI.esc(hs.label) + '</div>' : '') +
        (hs.warn ? '<div class="tl-warn hours">' + UI.icon('bell', 12) + UI.esc(hs.detail) + '</div>' : '') +
        (hs.state === 'notice' ? '<div class="tl-hours notice">' + UI.icon('bell', 12) + UI.esc(hs.detail) + '</div>' : '') +
        (overlap ? '<div class="tl-warn">' + UI.icon('clock', 12) + '시간이 겹쳐요</div>' : '') +
        (tightGap ? '<div class="tl-warn tight">' + UI.icon('clock', 12) + '앞 일정에서 이동 ' + Core.durLabel(tightGap.travelMin) + ' + 여유를 넣으면 ' + Core.durLabel(-tightGap.slackMin) + ' 모자라요</div>' : '') +
        '<div class="tl-foot">' +
          '<button type="button" class="drag-handle" data-drag="handle" data-id="' + UI.esc(it.id) + '" aria-label="' + UI.esc(it.title) + ' 순서 바꾸기">' + UI.icon('grip', 15) + '</button>' +
          (hasPlace ?
            '<a class="tl-map kakao" href="' + links.kakao + '" target="_blank" rel="noopener">' + UI.icon('pin', 13) + '카카오맵</a>' +
            '<a class="tl-map google" href="' + links.google + '" target="_blank" rel="noopener">' + UI.icon('map', 13) + '구글맵</a>' +
            (links.place ? '<a class="tl-map place" href="' + UI.esc(links.place) + '" target="_blank" rel="noopener">장소 정보</a>' : '')
            : '') +
          '<button type="button" class="tl-map plan' + (planB ? ' on' : '') + '" data-action="plan-b" data-id="' + UI.esc(it.id) + '" aria-label="' + UI.esc(it.title) + ' 플랜B">' + UI.icon('swap', 13) + (planB ? '플랜B 교체' : '플랜B') + '</button>' +
          '<button type="button" class="tl-map exp" data-action="exp-from-sched" data-id="' + UI.esc(it.id) + '" aria-label="' + UI.esc(it.title) + ' 이 일정에 지출 적기">' + UI.icon('wallet', 13) + '지출 적기</button>' +
          /* v47(피클3): 아이콘 밀집 완화 — 순서·복사·수정은 한 묶음, 삭제는 간격·구분선·연한 빨강으로 시각 분리(터치 36px 이상) */
          '<span class="tl-tools">' +
            '<span class="tl-actions" role="group" aria-label="순서·복사·수정">' +
              '<button type="button" class="icon-btn" data-action="move-schedule" data-id="' + UI.esc(it.id) + '" data-dir="-1" ' +
                (n === 1 ? 'disabled' : '') + ' aria-label="위로" title="위로">' + UI.icon('up', 16) + '</button>' +
              '<button type="button" class="icon-btn" data-action="move-schedule" data-id="' + UI.esc(it.id) + '" data-dir="1" ' +
                (n === total ? 'disabled' : '') + ' aria-label="아래로" title="아래로">' + UI.icon('down', 16) + '</button>' +
              '<button type="button" class="icon-btn" data-action="copy-schedule" data-id="' + UI.esc(it.id) + '" aria-label="다른 날로 복사" title="다른 날로 복사">' + UI.icon('copy', 16) + '</button>' +
              '<button type="button" class="icon-btn" data-action="edit-schedule" data-id="' + UI.esc(it.id) + '" aria-label="수정" title="수정">' + UI.icon('edit', 16) + '</button>' +
            '</span>' +
            '<span class="tl-sep" aria-hidden="true"></span>' +
            '<button type="button" class="icon-btn tl-del danger" data-action="del-schedule" data-id="' + UI.esc(it.id) + '" aria-label="삭제" title="삭제">' + UI.icon('trash', 17) + '</button>' +
          '</span>' +
        '</div>' +
      '</div>' +
      (conn || '') +
    '</div>';
  };

  /* ========================================= v47(피클3): 일정 카드·지도 UX
     · 이전/다음 Day 단축 버튼은 기존 pick-day 액션을 그대로 재사용한다 (app.js 수정 없음)
     · 지도 도구(내 위치·전체 맞추기·미니 카드 닫기)는 TL.Actions에 등록해 app.js 디스패치를 탄다 */
  /** 이전·다음 Day 단축 이동 대상. d1..dN 순서이고 첫 Day의 이전·마지막 Day의 다음은 없다.
      (사전준비(prep)에서는 이전 없음 · 다음 Day 1) */
  S.dayStepTargets = function (trip, day) {
    var list = Core.dayList(trip).filter(function (d) { return d.key !== 'prep'; });
    var idx = -1;
    for (var i = 0; i < list.length; i++) if (list[i].key === day) idx = i;
    var prev = idx > 0 ? list[idx - 1] : null;
    var next = idx < 0 ? (list[0] || null) : (idx < list.length - 1 ? list[idx + 1] : null);
    return { prev: prev, next: next, index: idx, total: list.length };
  };
  /** 카드 목록 아래에 놓는 이전/다음 Day 단축 버튼 — 첫 Day·마지막 Day에서는 비활성 */
  S.dayStep = function (trip, day) {
    var st = S.dayStepTargets(trip, day);
    if (!st.total) return '';
    function btn(dir, target, fallback) {
      var label = target ? target.label : fallback;
      var mmdd = target && target.date ? (Core.parse(target.date).getMonth() + 1) + '/' + Core.parse(target.date).getDate() : '';
      var arrow = UI.icon('back', 15);
      var attrs = target
        ? ' data-action="pick-day" data-day="' + UI.esc(target.key) + '" data-day-jump="1" aria-label="' + UI.esc((dir === 'prev' ? '이전 ' : '다음 ') + target.label + '로 이동') + '"'
        : ' disabled aria-disabled="true" aria-label="' + (dir === 'prev' ? '이전 Day 없음' : '다음 Day 없음') + '"';
      return '<button type="button" class="day-step-btn ' + dir + '"' + attrs + '>' +
        (dir === 'prev' ? arrow : '') +
        '<span class="ds-tx">' + UI.esc(label) + (mmdd ? '<small>' + mmdd + '</small>' : '') + '</span>' +
        (dir === 'next' ? arrow : '') +
      '</button>';
    }
    var cur = st.index >= 0 ? Core.dayLabel(trip, day) + ' · ' + (st.index + 1) + '/' + st.total : '사전준비';
    return '<nav class="day-step" aria-label="이전·다음 Day로 이동" data-day="' + UI.esc(day) + '">' +
      btn('prev', st.prev, '이전 Day') +
      '<span class="day-step-pos">' + UI.esc(cur) + '</span>' +
      btn('next', st.next, '다음 Day') +
    '</nav>';
  };
  /** 단축 버튼(pick-day)으로 날짜를 옮긴 직후: 새 날짜 머리로 스크롤하고 이동을 알린다 */
  S.scrollToDayHead = function () {
    var raf = root.requestAnimationFrame || function (fn) { setTimeout(fn, 0); };
    setTimeout(function () {
      raf(function () {
        try {
          var head = root.document && root.document.getElementById('day-head');
          if (!head || !root.scrollTo) return;
          var y = head.getBoundingClientRect().top + (root.pageYOffset || root.scrollY || 0) - 64;
          root.scrollTo(0, Math.max(0, y));
        } catch (e) {}
      });
    }, 0);
  };
  if (root.document && root.document.addEventListener) {
    root.document.addEventListener('click', function (ev) {
      var t = ev.target;
      var el = t && t.closest ? t.closest('[data-action="pick-day"][data-day-jump="1"]') : null;
      if (!el) return;
      var trip = TL.App && TL.App.currentTrip ? TL.App.currentTrip() : null;
      var day = el.getAttribute('data-day');
      if (trip && day) UI.toast(Core.dayLabel(trip, day) + '로 이동했어요', 1400);
      S.scrollToDayHead();
    });
  }

  /** 지도 '내 위치 보기' — v44 Places.currentPosition을 그대로 불러 지도에 표시한다 */
  A['map-my-location'] = function (el) {
    var P = TL.Places, RM = TL.RouteMap;
    if (!P || !P.currentPosition || !RM || !RM.setMyLocation) {
      UI.toast('이 화면에서는 현재 위치를 쓸 수 없어요', 2400);
      return;
    }
    if (el && el.getAttribute('data-busy') === '1') return;
    var msgEl = document.getElementById('map-tool-msg');
    function say(text, isErr) {
      UI.toast(text, isErr ? 4200 : 2000);
      if (msgEl) {
        msgEl.hidden = false;
        msgEl.className = 'map-tool-msg' + (isErr ? ' err' : '');
        msgEl.textContent = text;
      }
    }
    var label = el && el.querySelector ? el.querySelector('.mt-label') : null;
    if (el) { el.setAttribute('data-busy', '1'); el.disabled = true; el.classList.add('busy'); }
    if (label) label.textContent = '위치 찾는 중…';
    function done() {
      if (el) {
        el.removeAttribute('data-busy');
        el.disabled = false;
        el.classList.remove('busy');
      }
      if (label) label.textContent = '내 위치 보기';
    }
    var go;
    try { go = P.currentPosition({ timeout: 8000 }); } catch (e) { go = null; }
    if (!go || typeof go.then !== 'function') {
      done();
      say(P.geoErrorText ? P.geoErrorText('unsupported') : '위치를 가져오지 못했어요 · 잠시 뒤 다시 눌러 주세요', true);
      return;
    }
    go.then(function (pos) {
      done();
      var ok = RM.setMyLocation(pos, { focus: true });
      if (ok) {
        if (el) el.setAttribute('aria-pressed', 'true');
        say('현재 위치를 지도에 표시했어요', false);
      } else {
        say('지도가 아직 준비되지 않았어요 · 잠시 뒤 다시 눌러 주세요', true);
      }
    }, function (e) {
      done();
      var text = (e && e.message) || (P.geoErrorText ? P.geoErrorText(e) : '') || '위치를 가져오지 못했어요 · 잠시 뒤 다시 눌러 주세요';
      say(text, true);
    });
  };

  /** 지도 '전체 일정 다시 맞추기' — 지금 그린 그 날 핀 전체가 보이게 fitBounds */
  A['map-fit'] = function () {
    var RM = TL.RouteMap;
    var ok = (RM && RM.fitAll) ? RM.fitAll() : false;
    if (!ok) { UI.toast('지도가 아직 준비되지 않았어요 · 잠시 뒤 다시 눌러 주세요', 2400); return; }
    UI.toast('전체 일정이 한눈에 보이게 맞췄어요', 1600);
  };

  /** 핀 미니 카드 닫기 */
  A['map-mini-close'] = function () {
    if (TL.RouteMap && TL.RouteMap.closeMini) TL.RouteMap.closeMini();
  };

  S.defaultDay = function (trip) {
    var key = Core.dayKeyOfDate(trip, Core.todayISO());
    if (key !== 'prep') return key;
    var prep = Core.sortedSchedules(trip.data, 'prep');
    return prep.length ? 'prep' : 'd1';
  };
})(typeof window !== 'undefined' ? window : globalThis);
