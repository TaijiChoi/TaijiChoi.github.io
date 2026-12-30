/* 트립로그 — 앱 셸: 라우팅, 렌더, 이벤트 */
(function (root) {
  'use strict';
  var TL = (root.TL = root.TL || {});
  var Core = TL.Core, Store = TL.Store, UI = TL.UI, Screens = TL.Screens;
  var App = (TL.App = {});
  var A = TL.Actions;

  App.view = { screen: 'home', tripId: null, tab: 'schedule', day: '', mDay: 'all', mCat: 'all', mPayer: 'all', mKw: '', mapOpen: null, mapSource: 'google' };
  var scrollMap = {};
  var booted = false;

  /* 동선 지도 종류: 기기에 마지막으로 고른 값 (없으면 구글지도) */
  function readMapSource() {
    try {
      var v = root.localStorage && root.localStorage.getItem('triplog.mapSource');
      if (v && TL.Core.MAP_SOURCES[v]) return v;
    } catch (e) {}
    return 'google';
  }

  /** 지도 종류 바꾸기 — 타일이 안 떠서 OSM으로 넘어갈 때도 여기로 온다 */
  App.setMapSource = function (key, opts) {
    var k = TL.Core.mapSource(key).key;
    App.view.mapSource = k;
    try { root.localStorage.setItem('triplog.mapSource', k); } catch (e) {}
    if (App.view.tab === 'schedule') App.view.mapOpen = true;
    render();
    if (opts && opts.message) UI.toast(opts.message, 3200);
    else if (!opts || !opts.silent) UI.toast(k === 'google' ? '구글지도로 바꿨어요' : 'OpenStreetMap으로 바꿨어요', 1600);
  };

  App.currentTrip = function () {
    return App.view.tripId ? Store.trip(App.view.tripId) : null;
  };
  function key() {
    var v = App.view;
    return v.screen === 'home' ? 'home' : 't:' + v.tripId + ':' + v.tab;
  }

  /* ------------------------------------------------------------ routing */
  /* v37: 주소(#/t/<여행>/<탭>)에서 탭은 일정·가계부·체크리스트 셋만 받는다.
     그 밖의 문자열은 알 수 없는 화면을 그리려다 렌더가 멈출 수 있었다. */
  var TABS = ['schedule', 'money', 'check'];
  function normTab(t) { return TABS.indexOf(t) >= 0 ? t : 'schedule'; }
  App.normTab = normTab;
  function parse() {
    var h = (location.hash || '').replace(/^#\/?/, '');
    if (!h) return { screen: 'home' };
    var parts = h.split('/');
    if (parts[0] === 't' && parts[1]) {
      var id = '';
      try { id = decodeURIComponent(parts[1]); } catch (e) { return { screen: 'home' }; }
      if (!id) return { screen: 'home' };
      return { screen: 'trip', tripId: id, tab: normTab(parts[2]) };
    }
    return { screen: 'home' };
  }
  function setHash() {
    var v = App.view;
    var h = v.screen === 'trip' ? '#/t/' + encodeURIComponent(v.tripId) + '/' + v.tab : '#/';
    if (location.hash !== h) {
      try { history.replaceState(null, '', location.pathname + location.search + h); } catch (e) { location.hash = h; }
    }
  }

  App.goHome = function () {
    App.view.screen = 'home';
    App.view.tripId = null;
    setHash();
    render();
    window.scrollTo(0, 0);
  };

  App.openTrip = function (id, tab) {
    var trip = Store.trip(id);
    if (!trip) return;
    // 본인이 방장이거나 일행으로 등록된 여행만 연다 (일행에서 빠졌으면 입장하지 않는다)
    var user = (TL.Auth && TL.Auth.signedIn && TL.Auth.signedIn()) ? TL.Auth.currentUser() : null;
    /* v34: 새로고침 직후에는 로그인 계정이 복원되기 전이다 — 그 짧은 구간에는 화면을 닫지 않고,
       로그인이 끝나면 화면이 다시 그려지면서 판단한다 (URL로 연 여행이 홈으로 튕기지 않게) */
    var pending = !!(TL.Auth && TL.Auth.pending && TL.Auth.pending());
    if (!pending && !TL.Core.canViewTrip(trip, user)) {
      App.view.screen = 'home'; App.view.tripId = null;
      setHash(); render();
      UI.toast(trip.sample ? '로그인하면 예시 여행을 체험할 수 있어요' : '이 여행의 일행이 아니에요 · 초대 링크로 다시 참여해 주세요', 3200);
      return;
    }
    App.view.screen = 'trip';
    App.view.tripId = id;
    App.view.tab = tab || 'schedule';
    App.view.day = '';
    App.view.mDay = 'all';
    App.view.mCat = 'all';
    App.view.mPayer = 'all';
    App.view.mKw = '';
    App.view.mapOpen = null;
    Store.setCurrent(id);
    setHash();
    render();
    window.scrollTo(0, 0);
    if (trip.remoteCode) {
      Store.openRemote(trip.id).catch(function (e) {
        if (e && e.code === 'notfound') { goneHome(trip.id); return; }
        if (e && e.code === 'denied') { UI.toast(Store.DENIED_MESSAGE, 4200); return; }
        UI.toast('실시간 연결 실패: ' + (e.message || e));
      });
    }
    autoRates(trip);
  };

  App.setTab = function (tab) {
    tab = normTab(tab);   // v37: 모르는 탭은 일정으로
    if (tab !== 'schedule') App.view.day = App.view.day;
    App.view.tab = tab;
    setHash();
    render();
    window.scrollTo(0, 0);
    if (tab === 'money') autoRates(App.currentTrip());
  };

  /** v22: 환율이 30분 넘었으면 조용히 최신화를 시도한다 (실패는 알리지 않음) */
  function autoRates(trip) {
    if (!trip || !TL.Store || !TL.Store.autoRefreshRates) return;
    try {
      var p = TL.Store.autoRefreshRates(trip);
      if (p && p.catch) p.catch(function () {});
    } catch (e) {}
  }

  /* ------------------------------------------------------------- render */
  function tabbarHtml(active) {
    var tabs = [
      { key: 'schedule', label: '일정', icon: 'calendar' },
      { key: 'money', label: '가계부', icon: 'wallet' },
      { key: 'check', label: '체크리스트', icon: 'checkCircle' }
    ];
    return tabs.map(function (t) {
      return '<button class="' + (active === t.key ? 'active' : '') + '" data-action="tab" data-tab="' + t.key + '">' +
        UI.icon(t.icon, 22) + '<span>' + t.label + '</span><span class="dot"></span></button>';
    }).join('');
  }

  function fabHtml(tab, trip) {
    if (tab === 'schedule') {
      return '<button class="fab" data-action="add-schedule" data-day="' + UI.esc(App.view.day || Screens.defaultDay(trip)) + '">' +
        UI.icon('plus', 20) + '일정</button>';
    }
    if (tab === 'money') {
      return '<button class="fab mint" data-action="add-expense">' + UI.icon('plus', 20) + '지출</button>';
    }
    return '';
  }

  function render() {
    if (!booted) return;
    try {
      renderScreen();
    } catch (e) {
      /* v37: 화면 한 곳에서 예외가 나도 앱 전체(서비스 워커 등록·이벤트)가 멈추지 않게 */
      try { console.error('[triplog] render', e); } catch (x) {}
      try { showRenderError(e); } catch (x) {}
    }
  }
  /** 그리다 실패했을 때: 흰 화면 대신 이유와 새로고침 길을 보여 준다 */
  function showRenderError(e) {
    var screenEl = document.getElementById('screen');
    if (!screenEl) return;
    var msg = (e && e.message) ? String(e.message) : '';
    screenEl.className = 'screen no-tabs';
    screenEl.innerHTML = '<div class="card pad" style="margin:16px">' +
      '<h2 style="margin:0 0 8px">화면을 그리지 못했어요</h2>' +
      '<p class="hintline">저장된 내용은 그대로예요. 아래 버튼으로 다시 불러와 주세요.</p>' +
      (msg ? '<p class="hintline">' + UI.esc(msg) + '</p>' : '') +
      '<button class="btn btn-primary mt8" id="render-reload">다시 불러오기</button></div>';
    var btn = document.getElementById('render-reload');
    if (btn && btn.addEventListener) btn.addEventListener('click', function () { location.reload(); });
  }

  function renderScreen() {
    var v = App.view;
    var screenEl = document.getElementById('screen');
    var tabEl = document.getElementById('tabbar');
    if (!screenEl) return;
    var trip = v.tripId ? Store.trip(v.tripId) : null;
    if (v.screen === 'trip' && !trip) { v.screen = 'home'; v.tripId = null; }
    if (v.screen === 'trip' && trip) {
      var viewer = (TL.Auth && TL.Auth.signedIn && TL.Auth.signedIn()) ? TL.Auth.currentUser() : null;
      var authPending = !!(TL.Auth && TL.Auth.pending && TL.Auth.pending());
      if (!authPending && !Core.canViewTrip(trip, viewer)) {
        // 방장이 일행에서 뺐거나 로그아웃된 경우 — 목록으로 되돌린다
        v.screen = 'home'; v.tripId = null;
        trip = null;
        UI.toast('이 여행은 볼 수 없어요 · 일행에서 빠졌을 수 있어요', 3200);
      }
    }
    if (v.screen === 'trip' && trip) {
      // 기간이 바뀌어 없어진 Day를 가리키고 있으면 초기화한다
      var dayKeys = Core.dayList(trip).map(function (d) { return d.key; });
      if (v.day && dayKeys.indexOf(v.day) < 0) v.day = '';
      if (v.mDay !== 'all' && dayKeys.indexOf(v.mDay) < 0) v.mDay = 'all';
    }

    var html = '';
    if (v.screen === 'home') {
      screenEl.className = 'screen no-tabs';
      html = UI.renderHome();
      tabEl.hidden = true;
      tabEl.innerHTML = '';
      document.title = '트립로그 — 여행 일정 · 가계부';
    } else {
      /* v41: 화면 성향(#15)을 화면 class로 실어 CSS가 여백·테두리를 조절한다 */
      screenEl.className = 'screen mode-' + Core.modeRead(root.localStorage, trip && trip.id);
      var body = v.tab === 'money' ? Screens.money(trip, v)
        : v.tab === 'check' ? Screens.check(trip, v)
          : Screens.schedule(trip, v);
      html = Screens.tripHeader(trip) + body + fabHtml(v.tab, trip);
      tabEl.hidden = false;
      tabEl.innerHTML = tabbarHtml(v.tab);
      document.title = trip.name + ' — 트립로그';
    }
    screenEl.innerHTML = html;
    var k = key();
    requestAnimationFrame(function () { window.scrollTo(0, scrollMap[k] || 0); });

    // 동선 지도: 지도 패널이 열려 있을 때만 그림을 그린다 (구간 정보는 HTML에 이미 있음)
    if (TL.RouteMap) {
      if (v.screen === 'trip' && trip && v.tab === 'schedule') {
        var dayKey = v.day || Screens.defaultDay(trip);
        var geoItems = Core.sortedSchedules(trip.data, dayKey).filter(Core.hasGeo);
        var rstate = (TL.Route && TL.Route.state) ? TL.Route.state(geoItems) : { status: 'none', route: null };
        requestAnimationFrame(function () { TL.RouteMap.paint(trip, dayKey, v.mapSource, rstate.route); });
        // v23: 실제 도로 경로를 한 번 불러오고, 도착하면 그 날 화면만 다시 그린다
        if (TL.Route && TL.Route.load && Core.segments(geoItems).length) {
          TL.Route.load(geoItems).then(function (res) {
            if (!res || !res.changed) return;
            if (App.view.screen !== 'trip' || App.view.tripId !== trip.id || App.view.tab !== 'schedule') return;
            if ((App.view.day || Screens.defaultDay(trip)) !== dayKey) return;
            render();
          });
        }
      } else {
        TL.RouteMap.hide();
      }
    }

    // v35: 그 날 날씨·일출/일몰 — 캐시가 없거나 2시간 지났으면 뒤에서 한 번 받아 온다
    if (v.screen === 'trip' && trip && v.tab === 'schedule' && TL.Weather && TL.Weather.ensure) {
      var wxDay = v.day || Screens.defaultDay(trip);
      try { TL.Weather.ensure(trip, wxDay).then(function () {}, function () {}); } catch (e) {}
    }

    // 실시간 상태 안내
    if (v.screen === 'trip' && trip && trip.remoteCode) {
      var st = Store.status();
      if (st.error) UI.toast('실시간 오류: ' + st.error, 3200);
    }
  }
  App.render = render;

  /* ------------------------------------------------------------- events */
  /* v49: 시트 바깥 클릭 닫기 판정 — 입력칸 글자를 드래그해 고르다가 바깥에서 손을 떼면
     click의 target이 공통 조상인 오버레이(.modal)가 되어 시트가 닫히던 문제를 막는다.
     pointerdown(또는 mousedown)이 오버레이 '자체'에서 시작된 클릭만 닫는다. */
  function isBackdropEl(t) {
    return !!(t && t.getAttribute && t.getAttribute('data-action') === 'modal-backdrop');
  }
  var backdropDownEl = null;
  function trackBackdropDown(ev) {
    backdropDownEl = (ev && ev.button === 2) ? null : (isBackdropEl(ev && ev.target) ? ev.target : null);
  }
  document.addEventListener('pointerdown', trackBackdropDown, true);
  document.addEventListener('mousedown', trackBackdropDown, true);

  document.addEventListener('click', function (ev) {
    var el = ev.target.closest('[data-action]');
    if (!el) return;
    var act = el.getAttribute('data-action');
    ev.preventDefault();

    /* 라우팅/셸 */
    if (act === 'open-trip') { App.openTrip(el.getAttribute('data-id')); return; }
    if (act === 'go-home') { App.goHome(); return; }
    if (act === 'tab') { App.setTab(el.getAttribute('data-tab')); return; }
    if (act === 'modal-backdrop') {
      /* v49: 오버레이에서 시작해 오버레이에서 끝난 클릭만 닫는다 (안에서 드래그해 밖에서 떼면 유지) */
      var downEl = backdropDownEl;
      backdropDownEl = null;
      if (ev.target === el && downEl === el) UI.close();
      return;
    }
    if (act === 'close-modal') { UI.close(); return; }
    if (act === 'pick-day') {
      var day = el.getAttribute('data-day');
      if (App.view.tab === 'schedule') { App.view.day = day; App.view.mapOpen = null; }
      else App.view.mDay = day;
      render();
      return;
    }
    if (act === 'toggle-map') {
      App.view.mapOpen = el.getAttribute('aria-expanded') !== 'true';
      render();
      return;
    }
    if (act === 'map-source') {
      App.setMapSource(el.getAttribute('data-src'));
      return;
    }
    if (act === 'filter-day') { App.view.mDay = el.getAttribute('data-day'); render(); return; }
    if (act === 'filter-cat') { App.view.mCat = el.getAttribute('data-cat'); render(); return; }
    /* v42(#28): 결제자 칩 · 키워드 지우기 · 필터 초기화 */
    if (act === 'filter-payer') { App.view.mPayer = el.getAttribute('data-payer'); render(); return; }
    if (act === 'filter-kw-clear') {
      App.view.mKw = '';
      render();
      var kwBox = document.getElementById('exp-kw');
      if (kwBox && kwBox.focus) kwBox.focus();
      return;
    }
    if (act === 'filter-reset') {
      App.view.mDay = 'all'; App.view.mCat = 'all'; App.view.mPayer = 'all'; App.view.mKw = '';
      render();
      return;
    }

    /* 여행/일정/지출/체크/설정 */
    var trip = App.currentTrip();
    switch (act) {
      case 'new-trip': if (!UI.requireLogin('로그인하면 여행을 만들 수 있어요')) return; TL.Dialogs.newTrip(); return;
      case 'edit-trip': if (!UI.requireLogin('로그인하면 여행 정보를 고칠 수 있어요')) return; if (trip) TL.Dialogs.editTrip(trip); return;
      case 'manage-members': if (trip) TL.Dialogs.members(trip); return;
      case 'who-am-i': if (trip) TL.Dialogs.whoAmI(trip); return;
      case 'open-share': if (trip) TL.Dialogs.share(trip); return;
      case 'join-trip': if (!UI.requireLogin('로그인하면 초대 코드로 참여할 수 있어요')) return; TL.Dialogs.join(); return;
      case 'open-settings': TL.Dialogs.settings(trip); return;
      case 'add-schedule':
        if (!UI.requireLogin('로그인하면 일정을 추가할 수 있어요')) return;
        TL.Dialogs.schedule(trip, null, el.getAttribute('data-day')); return;
      case 'edit-schedule':
        if (!UI.requireLogin('로그인하면 일정을 고칠 수 있어요')) return;
        TL.Dialogs.schedule(trip, el.getAttribute('data-id')); return;
      case 'move-schedule':
        if (!UI.requireLogin('로그인하면 일정을 옮길 수 있어요')) return;
        Store.moveSchedule(trip.id, el.getAttribute('data-id'), Number(el.getAttribute('data-dir')));
        break;
      case 'sort-day':
        if (!UI.requireLogin('로그인하면 일정을 정렬할 수 있어요')) return;
        break;
      case 'add-expense': if (!UI.requireLogin('로그인하면 지출을 기록할 수 있어요')) return; TL.Dialogs.expense(trip, null); return;
      case 'edit-expense': if (!UI.requireLogin('로그인하면 지출을 고칠 수 있어요')) return; TL.Dialogs.expense(trip, el.getAttribute('data-id')); return;
    }

    var fn = A[act];
    if (fn) {
      try { fn(el, ev); } catch (e) {
        console.error(e);
        UI.toast('문제가 생겼어요: ' + (e.message || e));
      }
    }
    // Store가 권한 때문에 거부했으면 그 이유를 알려 준다 (로그인 유도 포함)
    var deny = Store.takeError();
    if (deny) UI.denyToast(deny);
  });

  /* 입력 중 미리보기 */
  function onFieldChange(ev) {
    var id = ev.target.id;
    /* v42(#28): 지출 키워드 검색 — 화면 전체를 다시 그리지 않고 목록·건수·합계만 바로 바꾼다
       (전체를 다시 그리면 입력 중인 한글 조합과 커서가 끌긴다) */
    if (id === 'exp-kw') {
      App.view.mKw = ev.target.value == null ? '' : String(ev.target.value);
      if (TL.Screens && TL.Screens.moneyRefresh) TL.Screens.moneyRefresh(App.currentTrip(), App.view);
      return;
    }
    if (id === 'f_currency') {
      var cur = ev.target.value;
      var rateEl = document.getElementById('f_rate');
      if (rateEl) rateEl.value = cur === 'KRW' ? '' : (Store.cachedAutoRate(cur) || Store.tripRate(App.currentTrip(), cur));
      if (TL.Dialogs.resetRateManual) TL.Dialogs.resetRateManual();
      TL.Dialogs.updateExpensePreview();
      if (cur !== 'KRW' && TL.Dialogs.autoRate) TL.Dialogs.autoRate(cur);
    } else if (id === 'f_day') {
      if (TL.Dialogs.autoTimeForDay) TL.Dialogs.autoTimeForDay();
      if (TL.Dialogs.refreshHoursHint) TL.Dialogs.refreshHoursHint();
    } else if (id === 'f_hours') {
      if (TL.Dialogs.refreshHoursHint) TL.Dialogs.refreshHoursHint();
    } else if (id === 'pl_q') {
      /* v26: 장소를 치면 일정 이름이 비어 있을 때 그 이름으로 채워 준다 */
      if (TL.Dialogs.mirrorPlaceTitle) TL.Dialogs.mirrorPlaceTitle(ev.target.value);
    } else if (id === 'f_time') {
      if (TL.Dialogs.markTimeManual) TL.Dialogs.markTimeManual();
      if (TL.Dialogs.syncTimePick) TL.Dialogs.syncTimePick();
      if (TL.Dialogs.refreshHoursHint) TL.Dialogs.refreshHoursHint();
    } else if (id === 'f_title') {
      /* v49: 지출 내용 × 버튼은 내용이 있을 때만 보인다 */
      if (TL.Dialogs && TL.Dialogs.syncTitleClear) TL.Dialogs.syncTitleClear();
    } else if (id === 'f_amount' || id === 'f_rate' || id === 'f_charged') {
      if (id === 'f_rate' && TL.Dialogs.markRateManual) TL.Dialogs.markRateManual();
      TL.Dialogs.updateExpensePreview();
    } else if (id === 'member-new' || id === 'mem-new') {
      /* v28: 지난 일행 한 글자 자동완성 (본인 기기에만 저장된 이름·이메일) */
      if (TL.Dialogs.showContactSuggest) TL.Dialogs.showContactSuggest(id, ev.target.value);
    }
  }
  document.addEventListener('input', onFieldChange);
  document.addEventListener('change', onFieldChange);

  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape') {
      if (TL.UI.modalOpen()) { TL.UI.close(); ev.preventDefault(); }
      return;
    }
    if (ev.key !== 'Enter') return;
    var id = ev.target.id;
    if (id === 'member-new') { ev.preventDefault(); if (A['add-member-chip']) A['add-member-chip'](); }
    if (id === 'mem-new') { ev.preventDefault(); if (A['mem-add']) A['mem-add'](); }
    if (id === 'mem-edit-input') { ev.preventDefault(); if (A['mem-save']) A['mem-save'](document.activeElement); }
    if (id === 'who-new') { ev.preventDefault(); if (A['who-join']) A['who-join'](); }
    if (id === 'chk-new') { ev.preventDefault(); if (A['add-check']) A['add-check'](); }
    if (id === 'f_code') { ev.preventDefault(); if (A['do-join']) A['do-join'](); }
    if (id === 'f_name' || id === 'f_dest') { ev.preventDefault(); }
    if (id === 'f_amount') { ev.preventDefault(); }
    if (id === 'pl_q') { ev.preventDefault(); if (A['pl-search']) A['pl-search'](); }
    if (id === 'f_coord') { ev.preventDefault(); if (A['use-coord']) A['use-coord'](); }
    if (id === 'f_charged') { ev.preventDefault(); }
  });

  window.addEventListener('scroll', function () {
    scrollMap[key()] = window.scrollY;
  }, { passive: true });

  window.addEventListener('hashchange', function () {
    var r = parse();
    var prevScreen = App.view.screen, prevTrip = App.view.tripId;
    if (r.screen === 'trip') {
      // v37: 다른 여행으로 옮기면 이전 방의 실시간 연결을 먼저 정리한다
      if (prevScreen !== 'trip' || prevTrip !== r.tripId) Store.closeRemote();
      App.view.screen = 'trip';
      App.view.tripId = r.tripId;
      App.view.tab = r.tab;
      if (prevTrip !== r.tripId) { App.view.day = ''; App.view.mDay = 'all'; App.view.mCat = 'all'; App.view.mPayer = 'all'; App.view.mKw = ''; App.view.mapOpen = null; }
      Store.setCurrent(r.tripId);
      render();
      if (prevTrip !== r.tripId) {
        var t = Store.trip(r.tripId);
        if (t && t.remoteCode) {
          Store.openRemote(t.id).catch(function (e) {
            if (e && e.code === 'notfound') goneHome(t.id);
            else if (e && e.code === 'denied') deniedHome(t.id);
          });
        }
      }
    } else {
      if (prevScreen === 'trip') Store.closeRemote();
      App.view.screen = 'home';
      App.view.tripId = null;
      render();
    }
  });

  /* ---------------------------------------------------- 순서 드래그(포인터) */
  var drag = null;

  function dragCleanup() {
    if (!drag) return;
    if (drag.el) {
      drag.el.classList.remove('dragging');
      drag.el.style.transform = '';
    }
    Array.prototype.forEach.call(document.querySelectorAll('.tl-item.drop-hint'), function (el) {
      el.classList.remove('drop-hint');
    });
    document.body.classList.remove('dragging');
    drag = null;
  }

  document.addEventListener('pointerdown', function (ev) {
    var h = ev.target.closest('[data-drag="handle"]');
    if (!h || ev.button === 2) return;
    var item = h.closest('.tl-item');
    var list = document.getElementById('tl-list');
    if (!item || !list) return;
    var items = Array.prototype.slice.call(list.querySelectorAll('.tl-item'));
    var idx = items.indexOf(item);
    if (idx < 0) return;
    ev.preventDefault();
    drag = {
      el: item, items: items, from: idx, to: idx, startY: ev.clientY, moved: false,
      day: list.getAttribute('data-day'), id: h.getAttribute('data-id'), pointer: ev.pointerId
    };
    item.classList.add('dragging');
    document.body.classList.add('dragging');
    try { h.setPointerCapture(ev.pointerId); } catch (e) {}
  });

  document.addEventListener('pointermove', function (ev) {
    if (!drag) return;
    var dy = ev.clientY - drag.startY;
    if (Math.abs(dy) > 5) drag.moved = true;
    drag.el.style.transform = 'translateY(' + dy + 'px)';
    var y = ev.clientY;
    var to = 0;
    drag.items.forEach(function (el) {
      if (el === drag.el) return;
      var r = el.getBoundingClientRect();
      if (y > r.top + r.height / 2) to++;
    });
    drag.to = to;
    drag.items.forEach(function (el) { if (el !== drag.el) el.classList.remove('drop-hint'); });
    var others = drag.items.filter(function (el) { return el !== drag.el; });
    if (others[to]) others[to].classList.add('drop-hint');
    if (ev.cancelable) ev.preventDefault();
  }, { passive: false });

  document.addEventListener('pointerup', function () {
    if (!drag) return;
    var d = drag;
    var trip = App.currentTrip();
    dragCleanup();
    if (d.moved && trip) Store.reorderSchedule(trip.id, d.day, d.id, d.to);
  });
  document.addEventListener('pointercancel', dragCleanup);

  /* --------------------------------------------------------- 오프라인 */
  window.addEventListener('online', function () {
    Store.setOnline(true);
    UI.toast('다시 연결됐어요 · 저장한 내용을 동기화해요');
    if (TL.RouteMap) TL.RouteMap.online();
    /* v29: 연결이 돌아오면 기기에만 있던 여행·오프라인 수정분을 DB로 올리고 목록을 다시 맞춘다 */
    try {
      var cur = App.currentTrip();
      if (cur && cur.remoteCode) {
        Store.openRemote(cur.id).then(function () { Store.flushWrites(cur.id); }, function () {});
      }
    } catch (e) {}
    try {
      if (TL.Account && TL.Account.signedIn && TL.Account.signedIn()) {
        TL.Account.sync().catch(function () {});
      }
    } catch (e) {}
    render();
  });
  window.addEventListener('offline', function () {
    Store.setOnline(false);
    UI.toast('오프라인 · 기기에 저장하고 나중에 동기화해요', 3000);
    render();
  });

  /* ------------------------------------------------------- 서비스 워커 */
  /* v27: 새 버전이 준비되면 열린 화면 위에 배너를 띄우고, 눌러서 바로 적용한다 */
  var swReg = null, updateShown = false, reloadWanted = false;

  /** 배너 HTML (테스트에서도 같은 문구를 확인한다) */
  App.updateNoticeHtml = function () {
    return UI.updateBannerHtml();
  };
  /** 새 버전 배너를 화면에 띄운다 (한 번만) */
  App.notifyUpdate = function (reg) {
    if (reg) swReg = reg;
    if (updateShown) return false;
    updateShown = true;
    try {
      var el = document.getElementById('upd-banner');
      if (!el) {
        el = document.createElement('div');
        el.id = 'upd-banner';
        el.className = 'upd-banner';
        el.setAttribute('role', 'status');
        el.innerHTML = App.updateNoticeHtml();
        document.body.appendChild(el);
        var go = document.getElementById('upd-go');
        if (go && go.addEventListener) go.addEventListener('click', function () { App.applyUpdate(); });
        var cls = document.getElementById('upd-close');
        if (cls && cls.addEventListener) cls.addEventListener('click', function () {
          if (el.parentNode) el.parentNode.removeChild(el);
        });
      }
    } catch (e) { /* 사생활 보호 모드 등 */ }
    return true;
  };
  /** 기다리는 새 서비스 워커가 있으면 넘겨받고, 없으면 그냥 새로고침 */
  App.applyUpdate = function () {
    reloadWanted = true;
    var w = swReg && swReg.waiting;
    if (w && w.postMessage) {
      try { w.postMessage({ type: 'SKIP_WAITING' }); } catch (e) {}
      setTimeout(function () { location.reload(); }, 1500);
    } else {
      location.reload();
    }
  };

  function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    var https = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
    if (!https) return;
    var autoTest = /[?&]qa=1/.test(location.search);   // 자동 테스트는 새로고침하지 않는다
    var hadController = !!navigator.serviceWorker.controller;
    try {
      // v27: 새 서비스 워커가 화면을 넘겨받아도 바로 새로고침하지 않고 배너로 알린다 (작성 중인 내용 보호)
      navigator.serviceWorker.addEventListener('controllerchange', function () {
        if (reloadWanted) { location.reload(); return; }
        if (hadController && !autoTest) App.notifyUpdate(swReg);
      });
    } catch (e) {}
    try {
      navigator.serviceWorker.register('./sw.js').then(function (reg) {
        swReg = reg;
        if (reg && reg.update) { try { reg.update(); } catch (e) {} }
        if (reg && reg.addEventListener) {
          reg.addEventListener('updatefound', function () {
            var nw = reg.installing;
            if (!nw || !nw.addEventListener) return;
            nw.addEventListener('statechange', function () {
              if (nw.state === 'installed' && navigator.serviceWorker.controller && !autoTest) App.notifyUpdate(reg);
            });
          });
        }
        if (reg && reg.waiting && hadController && !autoTest) App.notifyUpdate(reg);
      }).catch(function (e) {
        console.warn('[triplog] service worker', e);
      });
    } catch (e) { /* 사생활 보호 모드 등 */ }
  }

  /* --------------------------------------------------------------- boot */
  var pendingCode = '';   // 로그인 전에 열린 초대 링크 — 로그인하면 이어서 참여한다

  /** 서버가 '없거나 폭파된 방'을 확인했을 때: 이 기기 목록에서도 지우고 홈으로 돌려보낸다 */
  function goneHome(tripId) {
    if (tripId && Store.trip(tripId)) Store.removeTrip(tripId);
    var cur = Store.currentTrip();
    if (!cur || (App.view.tripId && !Store.trip(App.view.tripId))) App.goHome();
    else render();
    UI.toast(Store.GONE_MESSAGE, 3600);
  }

  /** v32: 규칙이 이 방의 접근을 막았다(일행이 아니거나 다른 계정) — 기기 데이터는 그대로 두고 화면만 돌린다 */
  function deniedHome(tripId) {
    if (App.view.screen === 'trip' && (!tripId || App.view.tripId === tripId)) App.goHome();
    else render();
    UI.toast(Store.DENIED_MESSAGE, 4600);
  }

  function tryJoin(code, opts) {
    if (!Store.firebaseConfig()) {
      render();
      TL.Dialogs.join();
      var e1 = document.getElementById('f_code');
      if (e1) e1.value = code;
      UI.toast('Firebase 설정을 먼저 입력해 주세요', 3000);
      return;
    }
    UI.toast('초대받은 여행을 불러오는 중…');
    Store.joinByCode(code, Store.settings().nickname).then(function (t) {
      pendingCode = '';
      cleanUrl();
      var joined = Store.trip(t.id);
      // v28: 일행 중 내가 누구인지 먼저 정한다 — 이름이 겹친다고 방이 목록에서 사라지지 않게
      var me = TL.Dialogs.afterJoin(joined, { name: Store.settings().nickname });
      if (me) App.openTrip(t.id, 'schedule'); else App.goHome();   // 정하지 못했으면 선택 시트가 떠 있다
      // v23: 예전 방(ownerUid 없음)을 다시 열었을 때 — 서버의 방까지 지우는 길을 알려 준다
      if (joined && joined.remoteCode && !joined.ownerUid && Core.canDestroyRoom(joined, Store.currentUser())) {
        setTimeout(function () {
          UI.toast('이 방은 아직 서버에 남아 있어요 · 여행 정보 › 삭제에서 완전히 삭제할 수 있어요', 4600);
        }, 500);
      }
    }).catch(function (e) {
      if (e && (e.code === 'notfound' || e.code === 'revoked' || e.code === 'denied')) {
        // 폭파된 방·재발급으로 닫힌 예전 코드·권한 없는 계정: 참여시키지 않고 목록으로 튕겨낸다
        pendingCode = '';
        cleanUrl();
        UI.close();
        App.goHome();
        UI.toast(e.code === 'notfound' ? Store.GONE_MESSAGE : Store.REVOKED_MESSAGE, 4200);
        return;
      }
      var needLogin = e && e.code === 'need-login';
      UI.toast(needLogin ? '로그인한 뒤 초대 링크를 다시 열어 주세요' : '참여 실패: ' + (e.message || e), 4000);
      TL.Dialogs.join();
      var el = document.getElementById('f_code');
      if (el) el.value = code;
    });
  }

  function boot() {
    booted = true;
    App.view.mapSource = readMapSource();
    Store.setOnline(navigator.onLine !== false);
    // 계정 로그인: Firebase 설정이 있을 때만 조용히 시작한다
    try {
      if (TL.Auth) {
        /* v34: 리다이렉트 로그인에서 돌아왔는데 결과가 비어 있으면(인앱 브라우저·스토리지 차단)
           조용히 넘기지 않고 이유를 알린다 */
        var initP = TL.Auth.init();
        if (initP && initP.then) {
          initP.then(function () {
            var err = TL.Auth.lastError && TL.Auth.lastError();
            if (err && err.code === 'auth/redirect-empty') UI.toast(err.message, 5200);
          }).catch(function () {});
        }
      }
      if (TL.Account) {
        TL.Account.init();
        TL.Account.onChange(function () { render(); });
      }
      // v28: 지난 여행의 일행 이름·이메일을 이 기기에 모아 둔다 (자동완성용 · 기기 밖으로 나가지 않음)
      if (Store.syncContacts) { try { Store.syncContacts(); } catch (e) {} }
      if (TL.Auth && TL.Auth.onChange) {
        TL.Auth.onChange(function (user) {
          if (!user || !user.uid) return;
          // 로그인 직후: 소유자 없는 내 여행을 이 계정 것으로 정리하고, 대기 중인 초대 링크를 이어서 처리
          try { Store.claimTrips(user.uid); } catch (e) {}
          // v29: 방장 정리가 끝난 뒤 목록을 DB와 한 번 더 맞춘다 (올리기·정리)
          try { if (TL.Account && TL.Account.syncSoon) TL.Account.syncSoon(700); } catch (e) {}
          if (pendingCode) { var c = pendingCode; pendingCode = ''; tryJoin(c); }
          /* v34: 새로고침으로 여행 URL을 열었을 때 로그인 계정이 복원되기 전에 연결을 시도해
             '로그인이 필요해요'로 끊겼을 수 있다 — 로그인되면 그 여행에 다시 붙는다 */
          try {
            var curTrip = App.currentTrip();
            if (curTrip && curTrip.remoteCode && !Store.status().connected) {
              Store.openRemote(curTrip.id).catch(function () {});
            }
          } catch (e) {}
          render();   // v34: 로그인이 끝나면 그동안 미뤄 둔 여행 화면 판단(일행 여부)을 다시 한다
        });
      }
    } catch (e) { console.warn('[triplog] auth', e); }
    var code = Store.bootRemoteFromURL(location.search);
    var initial = parse();

    Store.onChange(function (info) {
      if (info && info.gone) { goneHome(info.tripId); return; }
      if (info && info.denied) { deniedHome(info.tripId); return; }
      if (info && info.error) return; // 오류는 render에서 토스트
      render();
    });

    if (code) {
      // 초대 링크로 들어온 경우 — 참여는 로그인한 사용자만
      if (!Store.signedIn()) {
        pendingCode = code;
        render();
        UI.requireLogin('초대받은 여행에 참여하려면 로그인해 주세요');
        var ce = document.getElementById('f_code');
        if (ce) ce.value = code;
      } else {
        tryJoin(code);
      }
    }

    if (initial.screen === 'trip') {
      App.view.screen = 'trip';
      App.view.tripId = initial.tripId;
      App.view.tab = initial.tab;
    }
    render();
    registerSW();
    if (initial.screen === 'trip') {
      var t = Store.trip(initial.tripId);
      if (t && t.remoteCode) {
        Store.openRemote(t.id).catch(function (e) {
          if (e && e.code === 'notfound') goneHome(t.id);
          else if (e && e.code === 'denied') UI.toast(Store.DENIED_MESSAGE, 4200);
        });
      }
      autoRates(t);
    }
  }

  function cleanUrl() {
    try {
      var u = location.pathname + location.hash;
      history.replaceState(null, '', u);
    } catch (e) {}
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(typeof window !== 'undefined' ? window : globalThis);
