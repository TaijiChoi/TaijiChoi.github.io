/* 트립로그 — 예약 보관함
   예약 확인서 텍스트를 붙여넣으면 일정 초안을 만들고, 원본은 여행에 저장한다.
   v33: 확정번호·취소 마감일·이용일을 붙이고, 예약 현황(D-day)을 한 화면에 보여 준다. */
(function (root) {
  'use strict';
  var TL = (root.TL = root.TL || {});
  var Core = TL.Core, Store = TL.Store, UI = TL.UI;
  var R = (TL.Reserve = {});
  var A = (TL.Actions = TL.Actions || {});
  var st = {
    trip: null, text: '', parsed: null, checked: {}, view: 'form',
    edit: null, confirmNo: '', cancelBy: '', useDate: '', kind: ''
  };

  var EXAMPLE = '[항공] 대한항공 KE721\n2026년 12월 5일 09:20 인천국제공항 → 간사이국제공항 11:10\n예약번호: ABC123\n\n' +
    '[숙소] 난바 스테이 호텔\n체크인 2026-12-05 15:00\n체크아웃 2026-12-08 11:00\n예약번호 NMB-7788\n무료 취소 2026-12-03 18:00까지';

  R.kindLabel = function (kind) {
    return kind === 'flight' ? '항공' : kind === 'stay' ? '숙소' : kind === 'car' ? '렌터카' : kind === 'etc' ? '기타' : '예약';
  };
  R.kindPill = function (kind) {
    return kind === 'flight' ? 'blue' : kind === 'stay' ? 'mint' : kind === 'car' ? 'amber' : 'gray';
  };

  /** 입력한 날짜 글자(2026-12-03, 12.3, 12월 3일) → ISO. 알아보지 못하면 '' */
  function toISO(v, year) {
    var s = String(v == null ? '' : v).trim();
    if (Core.isISODate(s)) return s;
    var ds = Core.datesIn(s, year);
    return ds.length ? ds[0].iso : '';
  }
  function yearOf(trip) {
    return trip && Core.isISODate(trip.startDate) ? Number(String(trip.startDate).slice(0, 4)) : new Date().getFullYear();
  }

  R.previewHtml = function () {
    var drafts = (st.parsed && st.parsed.drafts) || [];
    if (!drafts.length) {
      return '<div class="note warn mt12">예약 내용을 알아보지 못했어요. 날짜·시간과 편명이나 호텔명이 들어 있는지 확인해 주세요.</div>';
    }
    var days = Core.dayList(st.trip);
    return '<div class="res-preview"><div class="section-title" style="margin-top:16px"><h2>일정 초안 ' + drafts.length + '개</h2>' +
      '<span class="hint">체크해서 추가</span></div>' +
      drafts.map(function (x, i) {
        var on = st.checked[x.key] !== false;
        return '<div class="res-row' + (on ? ' on' : '') + '" data-key="' + x.key + '">' +
          '<button type="button" class="box" data-action="res-toggle" data-key="' + x.key + '" aria-label="이 초안 선택">' + UI.icon('check', 14) + '</button>' +
          '<div class="res-body">' +
            '<input class="input res-title" id="res_t_' + i + '" value="' + UI.esc(x.title) + '" maxlength="60">' +
            '<div class="res-meta">' +
              '<span class="res-kind">' + R.kindLabel(x.kind) + '</span>' +
              '<select class="input res-day" id="res_d_' + i + '">' + days.map(function (day) {
                return '<option value="' + day.key + '"' + (day.key === x.dayKey ? ' selected' : '') + '>' + day.label + '</option>';
              }).join('') + '</select>' +
              '<input class="input res-time" id="res_tm_' + i + '" value="' + UI.esc(x.time || '') + '" placeholder="시간" maxlength="5" inputmode="numeric" aria-label="시간">' +
            '</div>' +
            (x.memo ? '<div class="hintline">' + UI.esc(x.memo) + '</div>' : '') +
          '</div></div>';
      }).join('') + '</div>';
  };

  /** 예약 한 건의 확정번호·이용일·취소 마감일 입력 줄 */
  R.fieldsHtml = function (trip) {
    var year = yearOf(trip);
    return '<div class="res-fields">' +
      '<div class="form-row"><label class="fl">확정번호</label>' +
        '<input class="input" id="res_confirm" maxlength="24" placeholder="예: ABC123" value="' + UI.esc(st.confirmNo) + '"></div>' +
      '<div class="row" style="gap:8px">' +
        '<div class="form-row" style="flex:1"><label class="fl">이용일</label>' +
          '<input class="input" id="res_use" maxlength="12" inputmode="numeric" placeholder="2026-12-05" value="' + UI.esc(st.useDate) + '"></div>' +
        '<div class="form-row" style="flex:1"><label class="fl">취소 마감일</label>' +
          '<input class="input" id="res_cancel" maxlength="12" inputmode="numeric" placeholder="2026-12-03" value="' + UI.esc(st.cancelBy) + '"></div>' +
      '</div>' +
      '<div class="hintline">날짜는 2026-12-03, 12.3, 12월 3일 모두 괜찮아요. 취소 마감일을 넣으면 D-day와 함께 한눈에 보여 드려요.</div>' +
      '</div>';
  };

  R.savedHtml = function (trip) {
    var list = (trip.data.reservations || []).slice().sort(function (a, b) {
      return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
    });
    if (!list.length) return '';
    return '<div class="section-title" style="margin-top:18px"><h2>저장된 예약</h2><span class="hint">' + list.length + '건</span></div>' +
      '<div class="card flat" style="border:1px solid var(--line);padding:2px 12px">' +
      list.map(function (r) {
        return '<div class="res-saved">' +
          '<div class="rs-main"><b>' + UI.esc(r.title || '예약 메모') + '</b>' +
            '<small>' + UI.esc(Core.isoFullLabel(String(r.createdAt || '').slice(0, 10)) || '') +
            (r.confirmNo ? ' · ' + UI.esc(r.confirmNo) : '') +
            (r.count ? ' · 초안 ' + r.count + '개' : '') + '</small></div>' +
          '<button class="btn xs btn-ghost" data-action="res-open" data-id="' + UI.esc(r.id) + '">불러오기</button>' +
          '<button class="icon-btn sm danger" data-action="res-del" data-id="' + UI.esc(r.id) + '" aria-label="예약 삭제">' + UI.icon('trash', 16) + '</button>' +
        '</div>';
      }).join('') + '</div>';
  };

  /* --------------------------------------------------- v33: 예약 현황 한 화면 */
  R.dashHtml = function (trip) {
    var groups = Core.bookingGroups(trip);
    var urgent = groups.filter(function (g) { return g.cancel && g.cancel.days <= 3; }).length;
    var html = '<div class="note">항공·숙소·식당 예약을 <b>확정번호·취소 마감일·D-day</b>와 함께 모아 봐요. 취소 마감이 가까운 예약이 위로 올라와요.</div>';
    html += '<div class="row between mt12" style="align-items:center">' +
      '<span class="tiny muted">예약 ' + groups.length + '건' +
        (urgent ? ' · <b style="color:#C2410C">취소 마감 임박 ' + urgent + '건</b>' : '') + '</span>' +
      '<button class="btn xs btn-soft" data-action="res-form">' + UI.icon('plus', 14) + '예약 추가</button></div>';
    if (!groups.length) {
      html += '<div class="empty" style="margin-top:10px"><div class="emo">🧾</div>' +
        '<h3>아직 저장된 예약이 없어요</h3>' +
        '<p>항공권·숙소 확인 메일을 붙여넣으면 일정 초안과 함께 예약 현황이 만들어져요.</p>' +
        '<div class="btn-row"><button class="btn btn-soft" data-action="res-form">' + UI.icon('receipt') + '예약 확인서 붙여넣기</button></div></div>';
      return html;
    }
    html += '<div class="bk-list">' + groups.map(function (g) {
      var tone = g.cancel ? g.cancel.tone : 'gray';
      var items = g.items.map(function (x) {
        return '<div class="bk-item">' +
          '<span class="bk-kind sm ' + R.kindPill(x.kind) + '">' + R.kindLabel(x.kind) + '</span>' +
          '<span class="bk-it">' + UI.esc(x.title) + '</span>' +
          (x.ref ? '<span class="bk-ref">' + UI.esc(x.ref) + '</span>' : '') +
          (x.dateISO ? '<span class="bk-d">' + UI.esc(Core.isoLabel(x.dateISO)) + (x.dday ? ' · ' + UI.esc(x.dday) : '') + '</span>' : '') +
        '</div>';
      }).join('');
      return '<div class="bk-card ' + tone + '">' +
        '<div class="bk-top">' +
          '<span class="bk-kind ' + R.kindPill(g.kind) + '">' + R.kindLabel(g.kind) + '</span>' +
          '<b>' + UI.esc(g.title) + '</b>' +
          (g.useDday ? '<span class="pill ' + (g.useDday === 'D-DAY' ? 'amber' : 'gray') + '">' + UI.esc(g.useDday) + '</span>' : '') +
        '</div>' +
        '<div class="bk-meta">' +
          '<span>확정번호 <b>' + UI.esc(g.confirmNo || '미정') + '</b></span>' +
          '<span>이용일 <b>' + UI.esc(g.useDate ? Core.isoLabel(g.useDate) : '미정') + '</b></span>' +
        '</div>' +
        (g.cancel
          ? '<div class="bk-cancel ' + g.cancel.tone + '">' + UI.icon('bell', 12) + UI.esc(g.cancel.label) +
            ' · ' + UI.esc(Core.isoLabel(g.cancelBy)) + '</div>'
          : '<div class="bk-cancel gray">' + UI.icon('bell', 12) + '취소 마감일을 넣으면 D-day로 알려 드려요</div>') +
        (items ? '<div class="bk-items">' + items + '</div>' : '') +
        '<div class="bk-foot">' +
          '<button class="btn xs btn-ghost" data-action="res-edit" data-id="' + UI.esc(g.id) + '">확정번호·마감일 수정</button>' +
          '<button class="btn xs btn-ghost" data-action="res-open" data-id="' + UI.esc(g.id) + '">일정 다시 읽기</button>' +
        '</div>' +
      '</div>';
    }).join('') + '</div>';
    return html;
  };
  R.openDash = function (trip) {
    if (!trip) return;
    st.trip = trip;
    st.view = 'dash';
    UI.open(R.dashHtml(trip), { title: '예약 현황' });
  };

  /* ------------------------------------------------------------- 붙여넣기 폼 */
  R.open = function (trip) {
    if (!trip) return;
    st.trip = trip;
    st.view = 'form';
    var year = yearOf(trip);
    var html = '';
    html += '<div class="note">항공권·숙소·렌터카 예약 확인 메일을 통째로 붙여넣으면 날짜·시간·편명·호텔명을 읽어 <b>일정 초안</b>을 만들어요. 초안은 고쳐서 한 번에 추가할 수 있고, 원본은 예약 보관함에 남습니다.</div>';
    html += '<div class="form-row mt12"><label class="fl">예약 확인서 붙여넣기</label>' +
      '<textarea class="input res-text" id="res-text" placeholder="예) 대한항공 KE721&#10;2026년 12월 5일 09:20 인천 → 11:10 간사이&#10;예약번호 ABC123&#10;무료 취소 2026-12-03 18:00까지" style="min-height:118px">' +
      UI.esc(st.text) + '</textarea>' +
      '<div class="row between mt8"><button class="btn xs btn-ghost" data-action="res-example" type="button">예시 채우기</button>' +
      '<button class="btn btn-soft" style="width:auto;height:42px;padding:0 16px;flex:none" data-action="res-parse">' + UI.icon('sparkle', 16) + '분석</button></div></div>';
    html += R.fieldsHtml(trip);
    if (st.parsed) html += R.previewHtml();
    html += R.savedHtml(trip);
    html += '<div class="sheet-foot">' +
      '<button class="btn btn-ghost" data-action="res-dash">예약 현황</button>' +
      (st.edit ? '<button class="btn btn-soft" data-action="res-save">예약 정보 저장</button>' : '') +
      (st.parsed && st.parsed.drafts.length ? '<button class="btn btn-primary" data-action="res-add">' + UI.icon('plus', 18) + '일정에 추가</button>' : '') +
      '</div>';
    UI.open(html, { title: st.edit ? '예약 수정' : '예약 보관함' });
    var ta = document.getElementById('res-text');
    if (ta) ta.addEventListener('input', function () { st.text = ta.value; });
    // 자동으로 채워 둔 마감일 안내
    if (!st.cancelBy) {
      var auto = Core.cancelByIn(st.text, year);
      var el = document.getElementById('res_cancel');
      if (auto && el && !el.value) el.value = auto;
    }
  };

  function readFields() {
    st.confirmNo = UI.val('res_confirm').trim().slice(0, 24);
    st.useDate = toISO(UI.val('res_use'), yearOf(st.trip));
    st.cancelBy = toISO(UI.val('res_cancel'), yearOf(st.trip));
    return st;
  }
  function itemRows(payloads, drafts) {
    return drafts.filter(function (x) { return st.checked[x.key] !== false; }).map(function (x) {
      return {
        title: String(x.title || '').slice(0, 60),
        kind: x.kind || 'etc',
        dateISO: Core.isISODate(x.dateISO) ? x.dateISO : '',
        ref: String(x.ref || '').slice(0, 24)
      };
    }).slice(0, 40);
  }

  A['open-reserve'] = function () {
    var trip = TL.App.currentTrip();
    if (!trip) return;
    st.parsed = null;
    st.edit = null;
    st.confirmNo = '';
    st.cancelBy = '';
    st.useDate = '';
    R.open(trip);
  };
  /** v33: 예약 현황 한 화면 */
  A['open-reserve-dash'] = function () {
    var trip = TL.App.currentTrip();
    if (trip) R.openDash(trip);
  };
  A['res-dash'] = function () {
    var trip = st.trip || TL.App.currentTrip();
    if (trip) R.openDash(trip);
  };
  A['res-form'] = function () {
    var trip = st.trip || TL.App.currentTrip();
    if (!trip) return;
    st.parsed = null;
    st.edit = null;
    st.confirmNo = '';
    st.cancelBy = '';
    st.useDate = '';
    R.open(trip);
  };
  A['res-example'] = function () {
    st.text = EXAMPLE;
    st.parsed = null;
    st.edit = null;
    R.open(st.trip);
  };
  A['res-parse'] = function () {
    var el = document.getElementById('res-text');
    var txt = el ? el.value : st.text;
    st.text = txt;
    if (!String(txt || '').trim()) { UI.toast('예약 확인서를 붙여넣어 주세요'); return; }
    readFields();
    var out = Core.parseReservations(txt, st.trip);
    st.parsed = out;
    st.checked = {};
    out.drafts.forEach(function (d) { st.checked[d.key] = true; });
    // 확정번호·마감일·이용일을 비워 두었으면 원문에서 읽어 채운다 (초안 중 처음 값)
    if (!st.confirmNo) {
      var firstRef = '';
      out.drafts.forEach(function (d) { if (!firstRef && d.ref) firstRef = d.ref; });
      st.confirmNo = firstRef || Core.confirmNoIn(txt);
    }
    if (!st.cancelBy) st.cancelBy = Core.cancelByIn(txt, yearOf(st.trip));
    if (!st.useDate) {
      out.drafts.forEach(function (d) { if (!st.useDate && Core.isISODate(d.dateISO)) st.useDate = d.dateISO; });
    }
    R.open(st.trip);
    if (!out.drafts.length) UI.toast('예약 내용을 알아보지 못했어요. 날짜와 편명·호텔명을 확인해 주세요', 3200);
    else UI.toast(out.drafts.length + '개의 일정 초안을 만들었어요 (Day에 나눠 담았어요)');
  };
  A['res-toggle'] = function (el) {
    var key = el.getAttribute('data-key');
    var on = !(st.checked[key] !== false);
    st.checked[key] = on;
    el.classList.toggle('on', on);
    var row = el.closest('.res-row');
    if (row) row.classList.toggle('on', on);
  };
  A['res-add'] = function () {
    var trip = st.trip || TL.App.currentTrip();
    var drafts = (st.parsed && st.parsed.drafts) || [];
    if (!trip || !drafts.length) return;
    readFields();
    var payloads = [];
    var firstDay = '';
    drafts.forEach(function (x, i) {
      if (st.checked[x.key] === false) return;
      var tEl = document.getElementById('res_t_' + i);
      var dEl = document.getElementById('res_d_' + i);
      var tmEl = document.getElementById('res_tm_' + i);
      var title = (tEl && tEl.value ? tEl.value : x.title || '').trim();
      if (!title) return;
      var day = (dEl && dEl.value) || x.dayKey;
      var time = Core.normTime(tmEl && tmEl.value ? tmEl.value : x.time);
      if (!firstDay) firstDay = day;
      payloads.push({
        dayKey: day, time: time, title: title.slice(0, 60), category: x.category || 'etc',
        place: x.place || '', placeName: x.placeName || x.place || '', address: x.address || '',
        memo: x.memo || '', source: ''
      });
    });
    if (!payloads.length) { UI.toast('추가할 초안을 하나 이상 체크해 주세요'); return; }
    /* v37: 같은 날·같은 이름·같은 시간 일정이 이미 있으면 또 넣지 않는다 (버튼을 두 번 눌러도 중복 없음) */
    var have = {};
    ((trip.data && trip.data.schedules) || []).forEach(function (sc) {
      if (!sc) return;
      have[String(sc.dayKey || '') + '|' + String(sc.title || '').trim() + '|' + Core.normTime(sc.time || '')] = 1;
    });
    var skipped = 0;
    payloads = payloads.filter(function (x) {
      var k = String(x.dayKey || '') + '|' + String(x.title || '').trim() + '|' + Core.normTime(x.time || '');
      if (have[k]) { skipped++; return false; }
      have[k] = 1;   // 이번에 넣는 초안끼리도 중복되지 않게
      return true;
    });
    if (!payloads.length) {
      st.parsed = null;
      UI.close();
      UI.toast('이미 같은 일정이 있어요 · 새로 추가하지 않았어요', 3400);
      return;
    }
    if (TL.App && TL.App.view) TL.App.view.day = firstDay;
    var addedRes = Store.addSchedulesBulk(trip.id, payloads);
    if (!addedRes.length) {
      UI.toast('일정을 추가하지 못했어요 · ' + ((Store.takeError() === 'login') ? '로그인이 필요해요' : '잠시 뒤 다시 시도해 주세요'), 3400);
      return;
    }
    var text = st.text || '';
    var rows = itemRows(payloads, drafts);
    var kind = (rows[0] && rows[0].kind) || 'etc';
    var fields = {
      title: payloads[0].title,
      text: String(text).slice(0, 4000),
      count: payloads.length,
      kind: kind,
      confirmNo: st.confirmNo,
      cancelBy: st.cancelBy,
      useDate: st.useDate || (rows[0] && rows[0].dateISO) || '',
      items: rows
    };
    if (st.edit) {
      Store.update(trip.id, 'reservations', st.edit, fields);
    } else if (String(text).trim()) {
      var exists = (trip.data.reservations || []).some(function (r) { return r.text === text; });
      if (!exists) Store.add(trip.id, 'reservations', fields);
    }
    var wasEdit = !!st.edit;
    st.parsed = null;
    st.text = '';
    st.edit = null;
    st.confirmNo = '';
    st.cancelBy = '';
    st.useDate = '';
    UI.close();
    UI.toast((wasEdit ? payloads.length + '개 일정을 다시 추가하고 예약 정보도 고쳤어요' : payloads.length + '개 일정을 추가했어요')
      + (skipped ? ' (이미 있는 ' + skipped + '개는 건너뛰었어요)' : '') + ' · ' + Core.dayLabel(trip, firstDay), skipped ? 3800 : 2200);
  };
  /** v33: 저장된 예약의 확정번호·마감일·이용일만 고쳐 저장 */
  A['res-save'] = function () {
    var trip = st.trip || TL.App.currentTrip();
    if (!trip || !st.edit) return;
    readFields();
    Store.update(trip.id, 'reservations', st.edit, {
      confirmNo: st.confirmNo,
      cancelBy: st.cancelBy,
      useDate: st.useDate
    });
    UI.close();
    UI.toast('예약 정보를 저장했어요');
  };
  A['res-open'] = function (el) {
    var trip = st.trip || TL.App.currentTrip();
    var id = el.getAttribute('data-id');
    var rec = null;
    ((trip && trip.data.reservations) || []).forEach(function (r) { if (r.id === id) rec = r; });
    if (!rec) return;
    st.text = rec.text;
    st.edit = rec.id;
    st.confirmNo = rec.confirmNo || '';
    st.cancelBy = Core.isISODate(rec.cancelBy) ? rec.cancelBy : '';
    st.useDate = Core.isISODate(rec.useDate) ? rec.useDate : '';
    var out = Core.parseReservations(st.text, trip);
    st.parsed = out;
    st.checked = {};
    out.drafts.forEach(function (d) { st.checked[d.key] = true; });
    R.open(trip);
    UI.toast('저장된 예약을 다시 읽었어요 · 초안 ' + out.drafts.length + '개');
  };
  /** v33: 예약 현황에서 확정번호·마감일만 고치는 시트 */
  A['res-edit'] = function (el) {
    var trip = st.trip || TL.App.currentTrip();
    var id = el.getAttribute('data-id');
    var rec = null;
    ((trip && trip.data.reservations) || []).forEach(function (r) { if (r.id === id) rec = r; });
    if (!trip || !rec) return;
    st.trip = trip;
    st.edit = rec.id;
    st.confirmNo = rec.confirmNo || '';
    st.cancelBy = Core.isISODate(rec.cancelBy) ? rec.cancelBy : '';
    st.useDate = Core.isISODate(rec.useDate) ? rec.useDate : '';
    var html = '<div class="note">' + UI.esc(rec.title || '예약') + '의 확정번호와 날짜를 고쳐요.</div>' +
      R.fieldsHtml(trip) +
      '<div class="sheet-foot">' +
        '<button class="btn btn-ghost" data-action="res-dash">예약 현황</button>' +
        '<button class="btn btn-primary" data-action="res-save">저장</button></div>';
    UI.open(html, { title: '예약 정보 수정' });
  };
  A['res-del'] = function (el) {
    var trip = st.trip || TL.App.currentTrip();
    if (!trip) return;
    if (!confirm('이 예약 메모를 보관함에서 지울까요?\n(이미 추가한 일정은 그대로 남아요)')) return;
    var id = el.getAttribute('data-id');
    Store.remove(trip.id, 'reservations', id);
    if (st.edit === id) { st.edit = null; st.parsed = null; st.text = ''; }
    if (UI.modalOpen()) { if (st.view === 'dash') R.openDash(trip); else R.open(trip); }
    UI.toast('예약 메모를 지웠어요');
  };
})(typeof window !== 'undefined' ? window : globalThis);
