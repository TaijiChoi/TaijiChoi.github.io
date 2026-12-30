/* 트립로그 — 입력 시트와 설정 */
(function (root) {
  'use strict';
  var TL = (root.TL = root.TL || {});
  var Core = TL.Core, Store = TL.Store, UI = TL.UI;
  var D = (TL.Dialogs = {});
  var A = (TL.Actions = TL.Actions || {});

  var dlg = { kind: '', trip: null, id: null, members: [], sharedWith: [], private: false, payerId: '', dayKey: '', meId: '' };
  var cal = { open: false, month: '', start: '', end: '' };
  var mem = { trip: null, editing: '' };

  function open(html, title) { UI.open(html, { title: title }); }
  function tripOf() { return D.trip; }
  /** v37: 저장·이동·삭제가 실패했을 때 보일 이유 (시트는 닫지 않는다) */
  function denyText(code) {
    if (code === 'login') return '로그인이 필요해요';
    if (code === 'owner' || code === 'notowner') return '방장만 바꿀 수 있어요';
    if (code === 'notmember') return '이 여행의 일행이 아니에요';
    if (code === 'denied') return '권한이 없어요';
    return '잠시 뒤 다시 시도해 주세요';
  }

  /* ======================================================== 여행 만들기 */
  function memberChipsHtml() {
    return dlg.members.map(function (m) {
      return UI.memberChip(m, { me: m.id === dlg.meId, remove: 'del-member-chip' });
    }).join('');
  }
  function memberEditorHtml() {
    return '<div class="members-pick" id="member-list">' + memberChipsHtml() + '</div>' +
      '<div class="inline-add"><input class="input" id="member-new" placeholder="일행 이름 (예: 아내)" maxlength="12" autocomplete="off" enterkeyhint="done">' +
      '<button type="button" class="btn btn-soft" style="width:auto;height:44px;padding:0 14px;flex:none" data-action="add-member-chip">' + UI.icon('plus', 16) + '추가</button></div>' +
      '<div class="ct-suggest hide" id="member-suggest"></div>' +
      '<div class="hintline" id="member-mail-hint"></div>' +
      '<div class="hintline">이름을 넣고 <b>추가</b>(또는 Enter)를 누르면 색 배지로 붙어요. 배지의 × 를 누르면 빠져요. ' +
        '지난 여행에서 함께한 일행은 <b>한 글자만 쳐도</b> 후보가 떠요(내 기기에만 저장).</div>';
  }
  function refreshMemberList() {
    var el = document.getElementById('member-list');
    if (el) el.innerHTML = memberChipsHtml();
  }
  function rangeInputsHtml() {
    return '<input type="hidden" id="f_start" value="' + UI.esc(cal.start) + '">' +
      '<input type="hidden" id="f_end" value="' + UI.esc(cal.end || cal.start) + '">';
  }
  function renderRangeField() {
    var box = document.getElementById('range-field');
    if (!box) return;
    box.outerHTML = UI.rangeFieldHtml({ start: cal.start, end: cal.end, open: cal.open, month: cal.month });
    var s = document.getElementById('f_start'), e = document.getElementById('f_end');
    if (s) s.value = cal.start || '';
    if (e) e.value = cal.end || cal.start || '';
  }

  D.newTrip = function () {
    var today = Core.todayISO();
    var nick = Store.settings().nickname;
    var start = Core.addDays(today, 7), end = Core.addDays(today, 9);
    dlg = { kind: 'new-trip', members: [{ id: Core.uid('m'), name: nick || '나' }], id: null, memberEmails: {} };
    dlg.meId = dlg.members[0].id;
    D.trip = null;
    cal = { open: false, month: Core.monthKeyOf(start), start: start, end: end };
    var html = '';
    html += '<div class="form-row"><label class="fl">여행 이름</label>' +
      '<input class="input" id="f_name" placeholder="예: 오사카 3박 4일" maxlength="40" autocomplete="off"></div>';
    html += '<div class="form-row"><label class="fl">여행지</label>' +
      '<input class="input" id="f_dest" placeholder="예: 오사카 · 교토" maxlength="40" autocomplete="off"></div>';
    html += '<div class="form-row"><label class="fl">기간</label>' +
      UI.rangeFieldHtml({ start: start, end: end, open: false, month: cal.month }) + rangeInputsHtml() + '</div>';
    html += '<div class="form-row"><label class="fl">기본 통화</label>' +
      '<select class="input" id="f_cur">' + Core.CURRENCIES.map(function (c) {
        return '<option value="' + c.code + '"' + (c.code === 'KRW' ? ' selected' : '') + '>' + c.code + ' · ' + c.name + '</option>';
      }).join('') + '</select></div>';
    html += '<div class="form-row"><label class="fl">일행</label>' + memberEditorHtml() + '</div>';
    html += '<div class="sheet-foot"><button class="btn btn-ghost" data-action="close-modal">취소</button>' +
      '<button class="btn btn-primary" data-action="save-new-trip">만들기</button></div>';
    open(html, '새 여행 만들기');
  };

  A['save-new-trip'] = function () {
    if (!UI.requireLogin('로그인하면 여행을 만들 수 있어요')) return;
    var name = UI.val('f_name').trim();
    if (!name) { UI.toast('여행 이름을 입력해 주세요'); return; }
    var chk = Core.checkRange(cal.start, cal.end || cal.start);
    if (!chk.ok) { UI.toast(chk.error); cal.open = true; renderRangeField(); return; }
    var members = (dlg.members.length ? dlg.members : [{ id: Core.uid('m'), name: Store.settings().nickname || '나' }]).map(function (m) {
      var o = { id: m.id, name: m.name };
      var mail = (dlg.memberEmails || {})[m.name] || m.email;
      if (mail) o.email = String(mail).trim().toLowerCase();
      if (m.uid) o.uid = m.uid;
      return o;
    });
    var trip = Store.createTrip({
      name: name,
      destination: UI.val('f_dest').trim(),
      startDate: chk.start,
      endDate: chk.end,
      baseCurrency: UI.val('f_cur') || 'KRW',
      members: members
    });
    if (!trip) { UI.toast('여행을 만들지 못했어요 · 로그인을 확인해 주세요', 3000); return; }
    Store.setMeMember(trip.id, members.some(function (m) { return m.id === dlg.meId; }) ? dlg.meId : members[0].id);
    if (!Store.settings().nickname) Store.setNickname(members[0].name);
    UI.close();
    TL.App.openTrip(trip.id, 'schedule');
    UI.toast('여행을 만들었어요 · ' + Core.stayLabel(chk.start, chk.end));
  };

  /* ======================================================== 여행 정보 수정 */
  D.editTrip = function (trip) {
    dlg = { kind: 'edit-trip', members: (trip.members || []).slice(), id: trip.id, trip: trip, memberEmails: {} };
    (trip.members || []).forEach(function (m) { if (m && m.email) dlg.memberEmails[m.name] = m.email; });
    dlg.meId = Store.meId(trip, (trip.members[0] || {}).id);
    D.trip = trip;
    cal = { open: false, month: Core.monthKeyOf(trip.startDate), start: trip.startDate, end: trip.endDate || trip.startDate };
    var html = '';
    html += '<div class="form-row"><label class="fl">여행 이름</label>' +
      '<input class="input" id="f_name" value="' + UI.esc(trip.name) + '" maxlength="40" autocomplete="off"></div>';
    html += '<div class="form-row"><label class="fl">여행지</label>' +
      '<input class="input" id="f_dest" value="' + UI.esc(trip.destination || '') + '" maxlength="40" autocomplete="off"></div>';
    html += '<div class="form-row"><label class="fl">기간</label>' +
      UI.rangeFieldHtml({ start: cal.start, end: cal.end, open: false, month: cal.month }) + rangeInputsHtml() + '</div>';
    /* v37: 일행 목록은 방장만 고친다 — 방장이 아니면 이름만 보여 주고 안내한다 */
    var canManageHere = Core.canManageMembers(trip, Store.currentUser());
    html += '<div class="form-row"><label class="fl">일행</label>' +
      (canManageHere ? memberEditorHtml()
        : '<div class="members-pick">' + (trip.members || []).map(function (m) { return UI.memberChip(m, { me: m.id === dlg.meId }); }).join('') + '</div>' +
          '<div class="hintline">일행 추가·삭제는 방장만 할 수 있어요.</div>') + '</div>';
    html += '<div class="sheet-foot"><button class="btn btn-danger" data-action="delete-trip" style="flex:.7">삭제</button>' +
      '<button class="btn btn-primary" data-action="save-edit-trip">저장</button></div>';
    open(html, '여행 정보 수정');
  };

  A['save-edit-trip'] = function () {
    if (!UI.requireLogin('로그인하면 여행 정보를 고칠 수 있어요')) return;
    var trip = tripOf() || TL.App.currentTrip();
    if (!trip) { UI.toast('여행 정보를 찾을 수 없어요'); return; }
    var name = UI.val('f_name').trim() || trip.name;
    var chk = Core.checkRange(cal.start || trip.startDate, cal.end || trip.endDate || trip.startDate);
    if (!chk.ok) { UI.toast(chk.error); cal.open = true; renderRangeField(); return; }
    /* v37: 일행 목록(members)은 방장만 바꾼다. 방장이 아니면 이름·기간만 고친다 */
    var canManage = Core.canManageMembers(trip, Store.currentUser());
    var members = canManage ? (dlg.members.length ? dlg.members : trip.members).map(function (m) {
      var o = { id: m.id, name: m.name };
      var mail = (dlg.memberEmails || {})[m.name] || m.email;
      if (mail) o.email = String(mail).trim().toLowerCase();
      if (m.uid) o.uid = m.uid;
      return o;
    }) : null;
    // 폼에서 빠진 일행은 지출·준비물 참조까지 정리한다
    if (canManage) {
      (trip.members || []).forEach(function (m) {
        if (!members.some(function (x) { return x.id === m.id; })) Store.removeMember(trip.id, m.id);
      });
    }
    var patch = {
      name: name,
      destination: UI.val('f_dest').trim(),
      startDate: chk.start,
      endDate: chk.end
    };
    if (canManage) patch.members = members;
    var savedTrip = Store.updateTrip(trip.id, patch);
    if (!savedTrip) {
      UI.toast('여행 정보를 저장하지 못했어요 · ' + denyText(Store.takeError()), 3200);
      return;
    }
    var moved = Store.fitDaysToTrip(trip.id);
    if (members && members.some(function (m) { return m.id === dlg.meId; })) Store.setMeMember(trip.id, dlg.meId);
    UI.close();
    UI.toast(moved ? '저장했어요 · 사라진 날의 ' + moved + '개 항목을 마지막 날로 옮겼어요' : '저장했어요', moved ? 3200 : 2200);
  };

  /* ======================================================== 여행 삭제
     방장이 공유 방을 지우면 되돌릴 수 없다 — 확인 단계에서 분명히 알리고,
     확인을 눌렀을 때만 서버의 방까지 폭파한다. */
  var danger = { trip: null, mode: '' };

  /** 이 여행의 방장인가 (예전 방은 계정이 연결된 일행이나 만든 사람으로 본다)
      v23: Core.canDestroyRoom과 같은 기준을 쓴다 — 예전 방(HMHLXW 같은)도 방장이면 '완전히 삭제'할 수 있다 */
  function isRoomOwner(trip) {
    if (!trip) return false;
    try { return Core.canDestroyRoom(trip, Store.currentUser()); } catch (e) { return false; }
  }

  A['delete-trip'] = function () {
    var trip = tripOf() || TL.App.currentTrip();
    if (!trip) return;
    var shared = !!trip.remoteCode;
    danger.trip = trip;
    danger.mode = shared ? (isRoomOwner(trip) ? 'destroy' : 'leave') : 'local';
    var html = '';
    if (danger.mode === 'destroy') {
      html += '<div class="danger-box">' +
        '<div class="danger-head">' + UI.icon('close', 18) + '<b>' + UI.esc(trip.name) + ' 방을 삭제할까요?</b></div>' +
        '<p class="danger-lead">삭제하면 방이 완전히 사라지며 복구할 수 없어요. 일행들의 초대 링크도 더 이상 사용할 수 없게 됩니다.</p>' +
        '<ul class="danger-list">' +
          '<li>이 방의 일정·지출·준비물·예약이 모두 사라져요</li>' +
          '<li>일행 화면에서도 이 여행이 사라져요</li>' +
          '<li>초대코드 ' + UI.esc(String(trip.remoteCode)) + ' 로는 다시 들어올 수 없어요</li>' +
        '</ul></div>';
      html += '<div class="sheet-foot"><button class="btn btn-ghost" data-action="close-modal">취소</button>' +
        '<button class="btn btn-danger" data-action="delete-trip-confirm">완전히 삭제</button></div>';
    } else if (danger.mode === 'leave') {
      html += '<div class="danger-box">' +
        '<div class="danger-head">' + UI.icon('close', 18) + '<b>' + UI.esc(trip.name) + ' 여행을 목록에서 뺄까요?</b></div>' +
        '<p class="danger-lead">내 여행 목록에서 빠지고, 같은 계정으로 로그인한 다른 기기에서도 목록에서 사라져요. 방장과 일행들의 방·데이터는 그대로 남아요.</p>' +
        '<p class="hintline">초대 링크(' + UI.esc(String(trip.remoteCode)) + ')로 다시 들어올 수는 있어요.</p></div>';
      html += '<div class="sheet-foot"><button class="btn btn-ghost" data-action="close-modal">취소</button>' +
        '<button class="btn btn-danger" data-action="delete-trip-confirm">목록에서 빼기</button></div>';
    } else {
      html += '<div class="danger-box">' +
        '<div class="danger-head">' + UI.icon('close', 18) + '<b>' + UI.esc(trip.name) + ' 여행을 삭제할까요?</b></div>' +
        '<p class="danger-lead">이 기기에만 있는 여행이에요. 삭제하면 되돌릴 수 없어요.</p></div>';
      html += '<div class="sheet-foot"><button class="btn btn-ghost" data-action="close-modal">취소</button>' +
        '<button class="btn btn-danger" data-action="delete-trip-confirm">삭제</button></div>';
    }
    open(html, danger.mode === 'destroy' ? '방 삭제' : '여행 삭제');
  };

  A['delete-trip-confirm'] = function () {
    var ref = danger.trip;
    var mode = danger.mode || 'local';
    var trip = ref ? Store.trip(ref.id) : null;
    if (!trip) { danger = { trip: null, mode: '' }; UI.close(); return; }
    if (mode !== 'destroy') {
      /* v37: 지우지 못했으면 시트를 닫지 않는다 (닫으면 지워진 것처럼 보인다) */
      var okLocal = Store.removeTrip(trip.id);
      if (!okLocal) { UI.toast('여행을 삭제하지 못했어요 · ' + denyText(Store.takeError()), 3200); return; }
      danger = { trip: null, mode: '' };
      UI.close();
      TL.App.goHome();
      UI.toast(mode === 'leave' ? '목록에서 뺐어요 · 다른 기기 목록에서도 빠져요' : '삭제했어요');
      return;
    }
    /* 방 폭파는 서버 응답을 확인한 뒤에 시트를 닫는다 — 실패하면 확인 시트를 그대로 둔다 */
    UI.toast('방을 삭제하는 중…', 4000);
    Store.destroyTrip(trip.id).then(function () {
      danger = { trip: null, mode: '' };
      UI.close();
      TL.App.goHome();
      UI.toast('방을 완전히 삭제했어요 · 초대 링크도 더 이상 쓸 수 없어요', 4000);
    }, function (e) {
      if (e && e.code === 'need-login') { UI.requireLogin('로그인하면 여행을 삭제할 수 있어요'); return; }
      UI.toast('방을 삭제하지 못했어요 · 네트워크를 확인하고 다시 시도해 주세요', 4200);
    });
  };

  A['add-member-chip'] = function () {
    var el = document.getElementById('member-new');
    var v = el ? el.value.trim() : '';
    if (!v) { if (el) el.focus(); UI.toast('일행 이름을 입력해 주세요'); return; }
    if (v.length > 12) { UI.toast('이름은 12자까지 쓸 수 있어요'); return; }
    if (dlg.members.some(function (m) { return m.name === v; })) { UI.toast('이미 있는 이름이에요'); if (el) el.select(); return; }
    var m = { id: Core.uid('m'), name: v };
    var mail = (dlg.memberEmails || {})[v];
    if (mail) m.email = mail;                                   // v28: 자동완성으로 고른 일행의 이메일
    dlg.members.push(m);
    if (Store.rememberContact) Store.rememberContact(v, mail || '');
    if (!dlg.meId) dlg.meId = m.id;
    if (el) { el.value = ''; el.focus(); }
    D.showContactSuggest('member-new', '');
    refreshMemberList();
  };
  A['del-member-chip'] = function (el) {
    var id = el.getAttribute('data-id');
    if (dlg.members.length <= 1) { UI.toast('최소 한 명은 필요해요'); return; }
    dlg.members = dlg.members.filter(function (m) { return m.id !== id; });
    if (dlg.meId === id) dlg.meId = dlg.members[0].id;
    refreshMemberList();
  };

  /* ================================ v28: 지난 일행 한 글자 자동완성 (이 기기에만)
     이름 입력창에 한 글자만 쳐도 지난 여행에서 함께한 일행이 후보로 뜨고, 고르면 이메일도 함께 채워진다.
     저장은 Store가 localStorage('triplog.contacts.v1')에만 한다 — 방 문서·계정으로 나가지 않는다. */
  var CT_BOXES = { 'member-new': 'member-suggest', 'mem-new': 'mem-suggest' };
  D.contactSuggestHtml = function (target, query) {
    var list = Store.contactSuggest ? Store.contactSuggest(query, 5) : [];
    if (!list.length) return '';
    return '<div class="ct-head">지난 일행</div>' + list.map(function (c) {
      return '<button type="button" class="ct-row" data-action="ct-pick" data-target="' + UI.esc(target) + '"' +
        ' data-name="' + UI.esc(c.name) + '" data-email="' + UI.esc(c.email || '') + '">' +
        UI.avatar(c.name, 'sm') +
        '<span class="ct-tx"><b>' + UI.esc(c.name) + '</b>' +
        (c.email ? '<small>' + UI.esc(c.email) + '</small>' : '<small>이메일 없음</small>') + '</span>' +
        (c.count > 1 ? '<span class="ct-n">' + c.count + '회</span>' : '') + '</button>';
    }).join('');
  };
  /** 입력창 아래 후보 목록을 그린다 (빈 검색어면 감춘다). 후보 수를 돌려준다 */
  D.showContactSuggest = function (target, query) {
    var box = document.getElementById(CT_BOXES[target] || 'member-suggest');
    if (!box) return 0;
    var q = query == null ? '' : String(query);
    var n = (Store.contactSuggest ? Store.contactSuggest(q, 5) : []).length;
    var html = n ? D.contactSuggestHtml(target, q) : '';
    box.innerHTML = html;
    if (box.classList && box.classList.toggle) box.classList.toggle('hide', !html);
    return n;
  };
  A['ct-pick'] = function (el) {
    var target = el.getAttribute('data-target') || 'member-new';
    var name = el.getAttribute('data-name') || '';
    var email = el.getAttribute('data-email') || '';
    var nameEl = document.getElementById(target);
    if (nameEl) { nameEl.value = name; if (nameEl.focus) nameEl.focus(); }
    if (target === 'member-new') {
      if (!dlg.memberEmails) dlg.memberEmails = {};
      if (email) dlg.memberEmails[name] = email;
      var hint = document.getElementById('member-mail-hint');
      if (hint) hint.textContent = email
        ? '✓ ' + name + ' · ' + email + ' 을 기억하고 있어요. 추가를 누르면 이메일도 함께 저장돼요.'
        : '✓ ' + name + ' (저장된 이메일 없음) — 추가를 누르면 이름만 저장돼요.';
    } else {
      var mailEl = document.getElementById('mem-email');
      if (mailEl) mailEl.value = email;
    }
    D.showContactSuggest(target, '');
    UI.toast(email ? name + ' · ' + email : name + ' 선택', 1800);
  };
  /** 자동완성 후보를 지운다 (입력창을 벗어나거나 추가했을 때) */
  D.hideContactSuggest = function (target) {
    var box = document.getElementById(CT_BOXES[target] || 'member-suggest');
    if (!box) return;
    box.innerHTML = '';
    if (box.classList && box.classList.add) box.classList.add('hide');
  };

  /* ------------------------------------------------- 달력(기간 선택) */
  A['cal-toggle'] = function () {
    cal.open = !cal.open;
    if (cal.open) cal.month = Core.monthKeyOf(cal.start || Core.todayISO());
    renderRangeField();
  };
  A['cal-prev'] = function () { cal.month = Core.shiftMonth(cal.month, -1); renderRangeField(); };
  A['cal-next'] = function () { cal.month = Core.shiftMonth(cal.month, 1); renderRangeField(); };
  A['cal-pick'] = function (el) {
    var d = el.getAttribute('data-date');
    if (!Core.isISODate(d)) return;
    if (!cal.start || (cal.start && cal.end)) {
      cal.start = d;
      cal.end = '';
    } else if (d < cal.start) {
      cal.end = cal.start;
      cal.start = d;
    } else {
      cal.end = d;
    }
    cal.month = Core.monthKeyOf(d);
    if (cal.end) cal.open = false;
    renderRangeField();
  };
  A['cal-preset'] = function (el) {
    var n = Number(el.getAttribute('data-nights')) || 0;
    var base = Core.isISODate(cal.start) ? cal.start : Core.todayISO();
    var end = Core.addDays(base, n);
    cal.start = base;
    cal.end = end;
    cal.open = false;
    cal.month = Core.monthKeyOf(base);
    renderRangeField();
    UI.toast('기간을 ' + Core.stayLabel(base, end) + '로 정했어요');
  };

  /* ========================================================== 일행 관리 */
  function memRows(trip) {
    var me = Store.meId(trip, null);
    var canManage = Core.canManageMembers(trip, TL.Auth && TL.Auth.currentUser ? TL.Auth.currentUser() : null);
    var inviteReady = !!Store.inviteCodeOf(trip);
    return (trip.members || []).map(function (m) {
      var st = Store.memberStats(trip, m.id);
      var sub = (st.paidCount ? '결제 ' + st.paidCount + '건 · ' + Core.won(st.paidSum) : '결제 없음') +
        (st.checkCount ? ' · 준비물 ' + st.checkCount + '개' : '');
      if (m.email) sub = m.email + ' · ' + sub;
      if (mem.editing === m.id) {
        return '<div class="mrow editing" data-id="' + UI.esc(m.id) + '">' + UI.avatar(m.name, 'lg') +
          '<input class="input" id="mem-edit-input" value="' + UI.esc(m.name) + '" maxlength="12" autocomplete="off">' +
          '<button class="icon-btn sm" data-action="mem-save" data-id="' + UI.esc(m.id) + '" aria-label="이름 저장">' + UI.icon('check') + '</button>' +
          '<button class="icon-btn sm" data-action="mem-cancel" aria-label="취소">' + UI.icon('close') + '</button>' +
        '</div>';
      }
      return '<div class="mrow" data-id="' + UI.esc(m.id) + '">' +
        '<button type="button" class="mem-main" data-action="mem-set-me" data-id="' + UI.esc(m.id) + '" aria-label="' + UI.esc(m.name) + ' 내 이름으로 지정">' +
          UI.avatar(m.name, 'lg') +
          '<span class="tx"><b>' + UI.esc(m.name) + (m.id === me ? ' <span class="me-tag">나</span>' : '') +
            (m.uid && m.id !== me ? ' <span class="linked-tag">계정 연결</span>' : '') + '</b><small>' + UI.esc(sub) + '</small></span>' +
        '</button>' +
        (canManage
          ? '<button class="icon-btn sm" data-action="mem-edit" data-id="' + UI.esc(m.id) + '" aria-label="' + UI.esc(m.name) + ' 이름 수정">' + UI.icon('edit', 16) + '</button>' +
            '<button class="icon-btn sm danger" data-action="mem-del" data-id="' + UI.esc(m.id) + '" aria-label="' + UI.esc(m.name) + ' 삭제">' + UI.icon('trash', 16) + '</button>'
          : '') +
      '</div>' +
      /* v35: 이메일이 있는 일행은 메일 앱으로 바로 초대 (정적 앱이라 서버 발송 대신 mailto:) */
      (m.email ? '<div class="mem-mail-row">' +
        '<button type="button" class="btn btn-ghost xs" data-action="invite-mail" data-id="' + UI.esc(m.id) + '">' +
          UI.icon('share', 13) + '초대 메일</button>' +
        '<button type="button" class="btn btn-ghost xs" data-action="copy-invite" data-id="' + UI.esc(m.id) + '">' +
          UI.icon('copy', 13) + '문구 복사</button>' +
        (inviteReady ? '' : '<span class="tiny muted">실시간 공유를 켜면 링크가 들어가요</span>') +
      '</div>' : '');
    }).join('');
  }
  function refreshMemRows() {
    var el = document.getElementById('mem-rows');
    if (el && mem.trip) el.innerHTML = memRows(mem.trip);
    UI.refresh();
  }
  function isMemberOwner(trip) {
    return Core.canManageMembers(trip, TL.Auth && TL.Auth.currentUser ? TL.Auth.currentUser() : null);
  }
  D.members = function (trip) {
    if (!trip) return;
    mem = { trip: trip, editing: '' };
    var canManage = isMemberOwner(trip);
    var html = '<div class="note">이름을 누르면 <b>내 이름</b>으로 지정되고, 로그인한 계정(이메일)도 그 일행에 연결돼요. 내가 결제자 기본값이 되고 정산에 ‘나’로 쓰여요.</div>' +
      '<div class="mem-rows" id="mem-rows">' + memRows(trip) + '</div>';
    if (canManage) {
      html += '<div class="inline-add" style="margin-top:12px"><input class="input" id="mem-new" placeholder="일행 이름 (예: 아내)" maxlength="12" autocomplete="off" enterkeyhint="done">' +
        '<button type="button" class="btn btn-soft" style="width:auto;height:44px;padding:0 14px;flex:none" data-action="mem-add">' + UI.icon('plus', 16) + '추가</button></div>' +
        '<div class="ct-suggest hide" id="mem-suggest"></div>' +
        '<div class="inline-add" style="margin-top:8px"><input class="input" id="mem-email" type="email" inputmode="email" placeholder="이메일 (선택) · 그 사람 계정과 연결" autocomplete="off"></div>' +
        '<div class="hintline">이메일을 넣으면 그 사람이 이 계정으로 로그인했을 때 자동으로 이 일행으로 연결돼요.</div>' +
        '<div class="hintline">지난 여행에서 함께한 일행은 이름을 <b>한 글자만</b> 쳐도 후보가 떠요(내 기기에만 저장).</div>' +
        '<div class="hintline">실시간 공유 중이면 이름 변경과 추가가 일행 모두에게 보여요.</div>';
    } else {
      html += '<div class="lock-note">' + UI.icon('lock', 16) + '<span><b>방장만 일행을 추가·수정·삭제할 수 있어요.</b><br>' +
        '내 이름은 위 목록에서 눌러 지정할 수 있어요.</span></div>';
    }
    html += '<div class="sheet-foot"><button class="btn btn-primary" data-action="close-modal">완료</button></div>';
    open(html, '일행 관리');
  };
  A['mem-add'] = function () {
    var trip = mem.trip;
    var el = document.getElementById('mem-new');
    var mailEl = document.getElementById('mem-email');
    var v = el ? el.value.trim() : '';
    var email = mailEl ? mailEl.value.trim() : '';
    if (!trip) return;
    if (!UI.requireLogin('로그인하면 일행을 추가할 수 있어요')) return;
    if (!isMemberOwner(trip)) { UI.toast('방장만 일행을 추가·수정·삭제할 수 있어요', 2800); return; }
    if (!v) { if (el) el.focus(); UI.toast('일행 이름을 입력해 주세요'); return; }
    if (v.length > 12) { UI.toast('이름은 12자까지 쓸 수 있어요'); return; }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { if (mailEl) mailEl.focus(); UI.toast('이메일 주소를 확인해 주세요'); return; }
    var m = Store.addMember(trip.id, v, email);
    if (!m) { UI.toast('일행을 추가하지 못했어요 · 이름을 확인해 주세요'); return; }
    if (el) { el.value = ''; el.focus(); }
    if (mailEl) mailEl.value = '';
    D.showContactSuggest('mem-new', '');
    refreshMemRows();
    UI.toast(m.name + (m.email ? ' · ' + m.email + ' 연결' : '') + ' 추가했어요', 2600);
  };
  A['mem-set-me'] = function (el) {
    var trip = mem.trip;
    var id = el.getAttribute('data-id');
    if (!trip) return;
    var m = Store.claimMe(trip.id, id);   // v28: '나' 지정 + 내 계정(uid·이메일) 연결
    if (!m) {
      var deny = Store.takeError();
      UI.toast(deny === 'taken' ? '이 일행은 다른 계정에 연결돼 있어요 · 새 일행으로 추가해 주세요' : '내 이름으로 지정하지 못했어요', 3000);
      return;
    }
    Store.setNickname(m.name);
    UI.toast(m.name + ' 님으로 설정했어요' + (Store.signedIn() ? ' · 내 계정을 연결했어요' : ''), 2600);
    refreshMemRows();
  };
  A['mem-edit'] = function (el) {
    mem.editing = el.getAttribute('data-id');
    refreshMemRows();
    var input = document.getElementById('mem-edit-input');
    if (input) { input.focus(); input.select(); }
  };
  A['mem-cancel'] = function () { mem.editing = ''; refreshMemRows(); };
  A['mem-save'] = function (el) {
    var trip = mem.trip;
    var id = el.getAttribute('data-id');
    var input = document.getElementById('mem-edit-input');
    if (!trip || !id) return;
    var r = Store.renameMember(trip.id, id, input ? input.value : '');
    if (!r.ok) { UI.toast(r.error); if (input) input.focus(); return; }
    mem.editing = '';
    refreshMemRows();
    UI.toast('이름을 바꿨어요');
  };
  A['mem-del'] = function (el) {
    var trip = mem.trip;
    var id = el.getAttribute('data-id');
    if (!trip) return;
    var m = (trip.members || []).filter(function (x) { return x.id === id; })[0];
    if (!m) return;
    var st = Store.memberStats(trip, id);
    var msg = '“' + m.name + '” 님을 일행에서 뺄까요?';
    if (st.paidCount) msg += '\n결제한 지출 ' + st.paidCount + '건은 다른 일행에게로 옮겨요.';
    if (!confirm(msg)) return;
    var r = Store.removeMember(trip.id, id);
    if (!r.ok) { UI.toast(r.error); return; }
    refreshMemRows();
    UI.toast('일행에서 뺐어요');
  };

  /** 이 일행에게 보낼 초대 문구 (초대 링크는 실시간 공유 중일 때만 들어간다) */
  function mailFor(trip, member) {
    var url = Store.inviteCodeOf(trip) ? shareUrl(trip) : '';
    return Core.inviteMail(trip, url, member && member.email, member && member.name);
  }
  /** v35: 메일 앱을 열어 초대 링크·문구를 채운다 (정적 앱 — 서버 발송 없이 사용자가 보낸다) */
  A['invite-mail'] = function (el) {
    var trip = TL.App.currentTrip();
    if (!trip) return;
    var id = el.getAttribute('data-id');
    var m = (trip.members || []).filter(function (x) { return x.id === id; })[0];
    if (!m || !m.email) { UI.toast('이메일이 없는 일행이에요 · 일행 관리에서 이메일을 넣어 주세요', 3200); return; }
    if (!Store.inviteCodeOf(trip)) { UI.toast('실시간 공유를 켜면 초대 링크를 메일로 보낼 수 있어요', 3400); return; }
    var mail = mailFor(trip, m);
    try {
      var a = document.createElement('a');
      a.href = mail.mailto;
      a.rel = 'noopener';
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { if (a.parentNode) a.parentNode.removeChild(a); }, 0);
    } catch (e) { try { root.location.href = mail.mailto; } catch (e2) {} }
    UI.toast('메일 앱을 열었어요 · 보내기 전에 내용을 확인해 주세요', 3200);
  };
  /** v35: 같은 초대 문구를 복사한다 (메일 앱이 없을 때 붙여넣기용) */
  A['copy-invite'] = function (el) {
    var trip = TL.App.currentTrip();
    if (!trip) return;
    var id = el.getAttribute('data-id');
    var m = (trip.members || []).filter(function (x) { return x.id === id; })[0];
    if (!m) return;
    if (!Store.inviteCodeOf(trip)) { UI.toast('실시간 공유를 켜면 초대 링크가 들어간 문구를 복사할 수 있어요', 3400); return; }
    UI.copy(mailFor(trip, m).body);
  };

  /* ====================================================== 나는 누구인가요 */
  D.whoAmI = function (trip) {
    if (!trip) return;
    mem = { trip: trip, editing: '' };
    var ms = trip.members || [];
    var nick = Store.settings().nickname;
    var html = '<div class="note">일행 목록에서 나를 골라 주세요. 결제자와 정산이 내 기준으로 계산돼요.</div>';
    if (ms.length) {
      html += '<div class="who-list" id="who-list">' + ms.map(function (m) {
        return '<button type="button" class="mpick" data-action="who-pick" data-id="' + UI.esc(m.id) + '">' +
          UI.avatar(m.name) + UI.esc(m.name) + '</button>';
      }).join('') + '</div>';
    }
    html += '<div class="form-row mt12"><label class="fl">목록에 없어요 · 새 일행으로 합류</label>' +
      '<div class="inline-add" style="margin-top:0"><input class="input" id="who-new" placeholder="내 이름" maxlength="12" value="' + UI.esc(nick) + '" autocomplete="off">' +
      '<button type="button" class="btn btn-soft" style="width:auto;height:44px;padding:0 14px;flex:none" data-action="who-join">합류</button></div></div>' +
      '<div class="sheet-foot"><button class="btn btn-ghost" data-action="close-modal">나중에</button></div>';
    open(html, '나는 누구인가요?');
  };
  D.maybeWhoAmI = function (trip) {
    if (!trip || !(trip.members || []).length) return false;
    var explicit = (Store.state().meByTrip || {})[trip.id];
    if (explicit && (trip.members || []).some(function (m) { return m.id === explicit; })) return false;
    var nick = Store.settings().nickname;
    if (nick && (trip.members || []).some(function (m) { return m.name === nick; })) return false;
    D.whoAmI(trip);
    return true;
  };
  A['who-pick'] = function (el) {
    var trip = mem.trip;
    var id = el.getAttribute('data-id');
    if (!trip) return;
    var m = Store.claimMe(trip.id, id);   // v28: 이 일행에 내 계정(uid·이메일)도 연결
    if (!m) {
      var deny = Store.takeError();
      UI.toast(deny === 'taken' ? '이 일행은 다른 계정에 연결돼 있어요 · 새 일행으로 추가해 주세요' : '설정하지 못했어요', 3000);
      return;
    }
    if (!Store.settings().nickname) Store.setNickname(m.name);
    UI.toast(m.name + ' 님으로 설정했어요');
    UI.close();
  };
  A['who-join'] = function () {
    var trip = mem.trip;
    var el = document.getElementById('who-new');
    var v = el ? el.value.trim() : '';
    if (!trip) return;
    if (!UI.requireLogin('로그인해야 여행에 참여할 수 있어요')) return;
    if (!v) { if (el) el.focus(); UI.toast('이름을 입력해 주세요'); return; }
    var m = Store.joinAsMember(trip.id, { name: v });
    if (!m) { UI.toast('이름을 다시 확인해 주세요'); return; }
    Store.setMeMember(trip.id, m.id);
    Store.setNickname(m.name);
    UI.close();
    UI.toast(v + ' 님으로 합류했어요');
  };
  /** 초대 링크로 들어온 로그인 사용자: 이메일·이름으로 나를 찾거나 선택 시트를 띄운다 */
  D.joinSelf = function (trip, name) { return D.afterJoin(trip, { name: name }); };
  /**
   * v28: 초대 링크로 들어온 직후 — 내가 누구인지 정하고 계정을 연결한다.
   *  · 이메일·uid로 이미 연결된 일행 → 그 사람
   *  · 같은 이름의 일행(아직 계정 미연결) → 그 사람 (기기 별명이 일행 이름과 같아도 놓치지 않는다)
   *  · 그 외 → 확인 질문/선택 시트 (기존 일행 중 본인 / 새 일행으로 추가) → 정하지 못하면 null
   */
  D.afterJoin = function (trip, opts) {
    if (!trip || !Store.signedIn()) return null;
    var acct = Store.currentUser();
    var name = String((opts && opts.name) || Store.settings().nickname || '').trim() || Core.accountLabel(acct);
    var plan = Core.joinPlan(trip, acct, { name: name });
    if (plan.action === 'linked' || plan.action === 'link-name') {
      var m = Store.claimMe(trip.id, plan.memberId);
      if (m) {
        if (!Store.settings().nickname) Store.setNickname(m.name);
        if (plan.action === 'link-name') UI.toast('기존 일행 ‘' + m.name + '’ 님으로 연결했어요 · 정산도 한 사람으로 모여요', 3000);
        return m;
      }
    }
    D.joinChoice(trip, plan, { name: name });
    return null;
  };
  /** 고른 일행에 내 계정을 연결하고 여행 화면으로 */
  function finishJoin(trip, member, msg) {
    if (!trip) return;
    UI.close();
    UI.toast(msg || (member ? member.name + ' 님으로 연결했어요' : '참여했어요'), 2800);
    if (TL.App && TL.App.openTrip) TL.App.openTrip(trip.id, 'schedule');
  }
  /** 선택 시트: 기존 일행 중 본인 / 새 일행으로 추가 (중복 등록을 막는다) */
  D.joinChoice = function (trip, plan, opts) {
    if (!trip) return;
    mem = { trip: trip, editing: '' };
    dlg = { kind: 'join', trip: trip, id: null };
    D.trip = trip;
    plan = plan || Core.joinPlan(trip, Store.currentUser(), { name: (opts && opts.name) || Store.settings().nickname });
    var ms = trip.members || [];
    var acct = Store.currentUser();
    var myName = String((opts && opts.name) || Store.settings().nickname || Core.accountLabel(acct)).trim();
    var html = '<div class="note">초대받은 여행이에요. <b>일행 중에 내가 누구인지</b> 골라 주세요. ' +
      '고른 일행에 내 계정이 연결되면 정산이 한 사람으로 모이고, 이 여행이 내 목록에도 나타나요.</div>';
    if (plan.sameName) html += '<div class="hintline">같은 이름의 일행이 있어요 — 본인이면 아래에서 눌러 주세요.</div>';
    if (ms.length) {
      html += '<div class="mem-rows" id="join-list">' + ms.map(function (m) {
        return '<div class="mrow" data-id="' + UI.esc(m.id) + '">' +
          '<button type="button" class="mem-main" data-action="join-pick" data-id="' + UI.esc(m.id) + '">' +
            UI.avatar(m.name, 'lg') +
            '<span class="tx"><b>' + UI.esc(m.name) + (m.id === plan.sameName ? ' <span class="me-tag">같은 이름</span>' : '') + '</b>' +
              '<small>' + UI.esc(Core.memberSubLabel(m, acct)) + '</small></span>' +
          '</button></div>';
      }).join('') + '</div>';
    }
    html += '<div class="form-row mt12"><label class="fl">목록에 없어요 · 새 일행으로 추가</label>' +
      '<div class="inline-add" style="margin-top:0"><input class="input" id="join-new-name" placeholder="내 이름" maxlength="12" value="' + UI.esc(myName) + '" autocomplete="off">' +
      '<button type="button" class="btn btn-soft" style="width:auto;height:44px;padding:0 14px;flex:none" data-action="join-new">추가</button></div>' +
      '<div class="hintline">이미 목록에 있는데 새로 추가하면 정산이 두 사람으로 갈라져요. 내가 이미 있으면 위에서 골라 주세요.</div></div>' +
      '<div class="sheet-foot"><button class="btn btn-ghost" data-action="join-later">나중에</button></div>';
    open(html, '나는 누구인가요?');
  };
  A['join-pick'] = function (el) {
    var trip = (dlg && dlg.kind === 'join' && dlg.trip) || mem.trip;
    var id = el.getAttribute('data-id');
    if (!trip || !id) return;
    if (!UI.requireLogin('로그인해야 여행에 참여할 수 있어요')) return;
    var m = Store.claimMe(trip.id, id);
    if (!m) {
      var deny = Store.takeError();
      UI.toast(deny === 'taken' ? '이 일행은 다른 계정에 연결돼 있어요 · 새 일행으로 추가해 주세요' : '연결하지 못했어요', 3000);
      return;
    }
    Store.setNickname(m.name);
    finishJoin(trip, m, m.name + ' 님으로 연결했어요 · 정산도 한 사람으로 모여요');
  };
  A['join-new'] = function () {
    var trip = (dlg && dlg.kind === 'join' && dlg.trip) || mem.trip;
    var el = document.getElementById('join-new-name');
    var v = el ? String(el.value || '').trim() : '';
    if (!trip) return;
    if (!UI.requireLogin('로그인해야 여행에 참여할 수 있어요')) return;
    if (!v) { if (el) el.focus(); UI.toast('내 이름을 입력해 주세요'); return; }
    var m = Store.joinAsMember(trip.id, { name: v });
    if (!m) { UI.toast('합류하지 못했어요 · 로그인을 확인해 주세요', 3000); return; }
    Store.setMeMember(trip.id, m.id);
    Store.linkMe(trip.id, m.id);
    Store.setNickname(m.name);
    if (Store.rememberContact) Store.rememberContact(m.name, '');
    finishJoin(trip, m, v + ' 님으로 합류했어요');
  };
  A['join-later'] = function () {
    var trip = (dlg && dlg.kind === 'join' && dlg.trip) || mem.trip;
    UI.close();
    if (trip && TL.App && TL.App.goHome) TL.App.goHome();
    UI.toast('일행 중 나를 고르면 이 여행이 내 목록에 보여요 · 초대 링크로 다시 열 수 있어요', 3600);
  };

  /* ============================================================== 일정 */
  function P() { return TL.Places || {}; }

  /* ---- 카테고리: 폼 맨 위 라디오형 칩 (v25) ---- */
  D.catPickHtml = function (selected) {
    var cur = selected || 'sight';
    return '<div class="cat-pick" id="cat-pick" role="radiogroup" aria-label="카테고리">' +
      Core.SCHED_CATS.map(function (c) {
        var on = c.key === cur;
        return '<button type="button" class="cat-chip' + (on ? ' active' : '') + '" role="radio" aria-checked="' + (on ? 'true' : 'false') + '" ' +
          'data-action="pick-sched-cat" data-cat="' + c.key + '" style="--cc:' + Core.catColor(c.key) + '">' +
          '<span class="cc-ic">' + UI.icon(c.icon, 17) + '</span><span class="cc-tx">' + c.label + '</span></button>';
      }).join('') + '</div>' +
      '<input type="hidden" id="f_cat" value="' + UI.esc(cur) + '">';
  };
  D.syncCatPick = function () {
    var v = UI.val('f_cat') || 'sight';
    UI.$$('#cat-pick .cat-chip').forEach(function (b) {
      var on = b.getAttribute('data-cat') === v;
      b.classList.toggle('active', on);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
    });
  };
  A['pick-sched-cat'] = function (el) {
    var key = el.getAttribute('data-cat') || 'sight';
    var input = document.getElementById('f_cat');
    if (input) input.value = key;
    if (dlg && dlg.kind === 'schedule') dlg.catAuto = false;   // v44: 직접 고른 카테고리는 장소 선택이 덮지 않는다
    D.syncCatPick();
  };

  /* ---- 시간: 시계 버튼 → 오전/오후 · 시 · 분 휠 피커 (v25) ----
     f_time(hidden text)이 값의 본체이고, 버튼 요약(tp-val)·휠·미리보기는 거기에 맞춰 그린다. */
  var TP_ITEM = 40;                                   // 휠 한 칸 높이(px) — CSS .tp-wi 와 같다
  var tps = { open: false, backup: '', auto: false, hintBackup: '' };
  function tpPad(m) { return (m < 10 ? '0' : '') + m; }
  function tpWheel(col) { return document.getElementById('w-' + col); }
  function tpIdx(wheel) {
    var n = wheel && wheel.children ? wheel.children.length : 0;
    if (!n) return 0;
    var i = Math.round((wheel.scrollTop || 0) / TP_ITEM);
    return i < 0 ? 0 : (i > n - 1 ? n - 1 : i);
  }
  function tpScrollTo(wheel, idx) {
    if (!wheel) return;
    var top = Math.max(0, idx) * TP_ITEM;
    try { wheel.scrollTop = top; } catch (e) { /* 스텁/미지원 */ }
  }
  function tpHour12(hour) { return hour % 12 === 0 ? 12 : hour % 12; }
  /** 시간 팝오버(휠) HTML — 등록/수정 시트 안에 숨은 채로 들어간다 */
  D.timePopHtml = function (value, opts) {
    opts = opts || {};
    var p = Core.timeParts(value);
    var has = p.hour != null;
    var h12 = has ? tpHour12(p.hour) : 9;
    var ap = has && p.hour >= 12 ? 'pm' : 'am';
    var mi = has ? p.minute : 0;
    var hours = '', mins = '';
    for (var h = 1; h <= 12; h++) {
      hours += '<button type="button" class="tp-wi' + (h === h12 ? ' on' : '') + '" data-action="time-h" data-h="' + h + '">' + h + '</button>';
    }
    for (var m = 0; m < 60; m++) {
      mins += '<button type="button" class="tp-wi' + (m === mi ? ' on' : '') + '" data-action="time-m" data-m="' + m + '">' + tpPad(m) + '</button>';
    }
    return '<div class="tp-pop hide" id="tp-pop">' +
      '<div class="tp-pop-bg" data-action="time-cancel"></div>' +
      '<div class="tp-card" role="dialog" aria-modal="true" aria-label="시간 고르기">' +
        '<div class="tp-head"><b>시간</b>' +
          '<button type="button" class="btn xs btn-ghost" data-action="time-clear">미정</button></div>' +
        '<div class="tp-ampm" id="tp-ampm">' +
          '<button type="button" class="tp-ap' + (ap === 'am' ? ' active' : '') + '" data-action="time-ampm" data-v="am">오전</button>' +
          '<button type="button" class="tp-ap' + (ap === 'pm' ? ' active' : '') + '" data-action="time-ampm" data-v="pm">오후</button>' +
        '</div>' +
        '<div class="tp-wheels">' +
          '<span class="tp-band" aria-hidden="true"></span>' +
          '<div class="tp-wheel" id="w-hour" role="listbox" aria-label="시">' + hours + '</div>' +
          '<span class="tp-colon">:</span>' +
          '<div class="tp-wheel" id="w-min" role="listbox" aria-label="분">' + mins + '</div>' +
        '</div>' +
        '<div class="tp-preview"><span id="tp-preview">' + UI.esc(Core.timeLabel(value)) + '</span>' +
          (opts.auto ? '<span class="tp-auto" data-auto="1">앞 일정 +1시간</span>' : '') + '</div>' +
        '<div class="tp-direct"><span>직접 입력</span>' +
          '<input class="input tp-input" type="text" inputmode="numeric" id="f_time" maxlength="5" ' +
          'placeholder="09:30" value="' + UI.esc(value || '') + '" aria-label="시간 직접 입력">' +
        '</div>' +
        '<div class="tp-foot">' +
          '<button type="button" class="btn btn-ghost" data-action="time-cancel">취소</button>' +
          '<button type="button" class="btn btn-primary" data-action="time-done">확인</button>' +
        '</div>' +
      '</div></div>';
  };
  /** 시간 입력 줄: 시계 버튼(요약) + 숨은 휠 피커 */
  D.timePickHtml = function (value, opts) {
    opts = opts || {};
    var auto = !!opts.auto;
    return '<div class="time-pick' + (auto ? ' is-auto' : '') + '" id="time-pick">' +
      '<button type="button" class="tp-open" id="tp-open" data-action="time-open" aria-haspopup="dialog" aria-expanded="false">' +
        '<span class="tp-clock">' + UI.icon('clock', 21) + '</span>' +
        '<span class="tp-text"><span class="tp-val" id="tp-val">' + UI.esc(Core.timeLabel(value)) + '</span>' +
          (auto ? '<span class="tp-auto" id="tp-auto">앞 일정 +1시간</span>' : '') + '</span>' +
        '<span class="tp-caret">' + UI.icon('down', 15) + '</span>' +
      '</button>' +
      '<div class="hintline" id="tp-hint">' + (auto
        ? '이 날 마지막 일정 다음 시간으로 맞춰 뒀어요. 시계를 눌러 바꿀 수 있어요.'
        : '시계를 눌러 오전·오후와 시·분을 고르세요.') + '</div>' +
      D.timePopHtml(value, { auto: auto }) +
      '</div>';
  };
  /** 시계 버튼·휠·요약을 현재 f_time 값에 맞춰 갱신 */
  D.syncTimePick = function () {
    var val = UI.val('f_time');
    var p = Core.timeParts(val);
    var has = p.hour != null;
    var label = Core.timeLabel(val);
    var sum = document.getElementById('tp-val');
    if (sum) sum.textContent = label;
    var pv = document.getElementById('tp-preview');
    if (pv) pv.textContent = label;
    var h12 = has ? tpHour12(p.hour) : 9;
    var ap = has && p.hour >= 12 ? 'pm' : 'am';
    var mi = has ? p.minute : 0;
    UI.$$('#tp-ampm .tp-ap').forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-v') === ap); });
    UI.$$('#w-hour .tp-wi').forEach(function (b) { b.classList.toggle('on', Number(b.getAttribute('data-h')) === h12); });
    UI.$$('#w-min .tp-wi').forEach(function (b) { b.classList.toggle('on', Number(b.getAttribute('data-m')) === mi); });
  };
  function setTimeValue(t) {
    var el = document.getElementById('f_time');
    if (el) el.value = t;
    D.syncTimePick();
  }
  /** 직접 고르면 '자동' 배지를 내린다 */
  D.markTimeManual = function () {
    if (dlg && dlg.kind === 'schedule') dlg.timeAuto = false;
    UI.$$('.tp-auto').forEach(function (b) { b.classList.add('hide'); });
    var badge = document.getElementById('tp-auto');
    if (badge) badge.classList.add('hide');
    var hint = document.getElementById('tp-hint');
    if (hint) hint.textContent = '시계를 눌러 오전·오후와 시·분을 고르세요.';
  };
  function tpCenter(value) {
    var p = Core.timeParts(value);
    var h12 = p.hour != null ? tpHour12(p.hour) : 9;
    var mi = p.hour != null ? p.minute : 0;
    tpScrollTo(tpWheel('hour'), h12 - 1);
    tpScrollTo(tpWheel('min'), mi);
  }
  /** 휠을 굴려 멈춘 자리의 값으로 f_time을 바꾼다 */
  function tpOnScroll() {
    if (!tps.open) return;
    var wh = tpWheel('hour'), wm = tpWheel('min');
    if (!wh || !wm || !wh.children || !wh.children.length) return;
    var p = Core.timeParts(UI.val('f_time'));
    var h12 = tpIdx(wh) + 1;
    var mi = tpIdx(wm);
    var ap = p.hour != null && p.hour >= 12 ? 'pm' : 'am';
    var t = Core.makeTime((h12 % 12) + (ap === 'pm' ? 12 : 0), mi);
    if (!t || t === UI.val('f_time')) return;
    var el = document.getElementById('f_time');
    if (el) el.value = t;
    D.markTimeManual();
    D.syncTimePick();
  }
  function tpBind() {
    ['hour', 'min'].forEach(function (col) {
      var w = tpWheel(col);
      if (!w || !w.addEventListener || w._tpBound) return;
      w._tpBound = 1;
      var timer = null;
      w.addEventListener('scroll', function () {
        clearTimeout(timer);
        timer = setTimeout(tpOnScroll, 90);
      }, { passive: true });
    });
  }
  function tpSet(hour, minute) {
    setTimeValue(Core.makeTime(hour, minute));
    D.markTimeManual();
    if (tps.open) tpCenter(Core.makeTime(hour, minute));
  }
  A['time-open'] = function () {
    var pop = document.getElementById('tp-pop');
    if (!pop) return;
    var cur = UI.val('f_time');
    tps.open = true;
    tps.backup = cur;
    tps.auto = !!(dlg && dlg.timeAuto);
    var hint = document.getElementById('tp-hint');
    tps.hintBackup = hint ? hint.textContent : '';
    pop.classList.remove('hide');
    var btn = document.getElementById('tp-open');
    if (btn) btn.setAttribute('aria-expanded', 'true');
    D.syncTimePick();
    tpCenter(cur);
    setTimeout(function () { if (tps.open) tpCenter(UI.val('f_time')); }, 40);
    tpBind();
  };
  function tpClose(keep) {
    var pop = document.getElementById('tp-pop');
    if (pop) pop.classList.add('hide');
    var btn = document.getElementById('tp-open');
    if (btn) btn.setAttribute('aria-expanded', 'false');
    tps.open = false;
    if (keep) return;
    setTimeValue(tps.backup);
    if (dlg && dlg.kind === 'schedule') dlg.timeAuto = tps.auto;
    var badge = document.getElementById('tp-auto');
    if (badge) badge.classList.toggle('hide', !tps.auto);
    UI.$$('.tp-auto').forEach(function (b) { b.classList.toggle('hide', !tps.auto); });
    var hint = document.getElementById('tp-hint');
    if (hint && tps.hintBackup) hint.textContent = tps.hintBackup;
  }
  A['time-done'] = function () { tpClose(true); };
  A['time-cancel'] = function () { tpClose(false); };
  A['time-clear'] = function () { setTimeValue(''); D.markTimeManual(); };
  A['time-ampm'] = function (el) {
    var p = Core.timeParts(UI.val('f_time'));
    var h12 = p.hour != null ? tpHour12(p.hour) : 9;
    var pm = el.getAttribute('data-v') === 'pm';
    tpSet((h12 % 12) + (pm ? 12 : 0), p.hour != null ? p.minute : 0);
  };
  A['time-h'] = function (el) {
    var h12 = Number(el.getAttribute('data-h')) || 12;
    var p = Core.timeParts(UI.val('f_time'));
    var pm = p.hour != null && p.hour >= 12;
    tpSet((h12 % 12) + (pm ? 12 : 0), p.hour != null ? p.minute : 0);
  };
  A['time-m'] = function (el) {
    var p = Core.timeParts(UI.val('f_time'));
    tpSet(p.hour != null ? p.hour : 9, Number(el.getAttribute('data-m')) || 0);
  };   // 분만 골랐으면 오전 9시부터

  function srcLabel(src) {
    return src === 'osm' ? 'OSM' : src === 'kakao' ? '카카오' : src === 'map' ? '지도' : src === 'coord' ? '좌표' : '직접';
  }
  function pickedHtml(p) {
    if (!p) return '';
    var geo = Core.hasGeo(p) ? Core.coordLabel(p.lat, p.lng) : '';
    var sub = [p.address || '', geo].filter(Boolean).join(' · ');
    return '<span class="pp-dot">' + UI.icon('pin', 14) + '</span>' +
      '<span class="pp-tx"><b>' + UI.esc(p.name || (geo ? '지도에서 고른 위치' : '')) + '</b>' +
      (sub ? '<small>' + UI.esc(sub) + '</small>' : '') + '</span>' +
      '<span class="pp-src">' + srcLabel(p.source) + '</span>' +
      '<button type="button" class="icon-btn sm" data-action="pl-clear" aria-label="장소 선택 해제">' + UI.icon('close', 15) + '</button>';
  }

  /** 지도에서 위치 찍기 · 지도 링크/좌표 붙여넣기 (v22) */
  function coordBoxHtml(p) {
    var has = p && Core.hasGeo(p);
    var src = (dlg && dlg.pinSource) || 'google';
    return '<div class="coord-box">' +
      '<div class="pl-head"><span class="fl">지도에서 위치</span><span class="pl-modes">' +
        Core.mapSourceKeys.map(function (k) {
          return '<button type="button" class="pl-mode' + (src === k ? ' active' : '') + '" data-action="pin-src" data-src="' + k + '">' +
            Core.mapSource(k).label + '</button>';
        }).join('') +
      '</span></div>' +
      '<div class="inline-add" style="margin-top:0">' +
        '<input class="input" id="f_coord" placeholder="지도 공유 링크 또는 좌표 (예: -8.65,115.13)" autocomplete="off" enterkeyhint="done">' +
        '<button type="button" class="btn btn-soft" style="width:auto;height:44px;padding:0 14px;flex:none" data-action="use-coord">적용</button>' +
      '</div>' +
      '<div class="coord-line"><span id="coord-status">' +
        (has ? '📍 ' + UI.esc(Core.coordLabel(p.lat, p.lng)) : '아직 위치를 고르지 않았어요') + '</span>' +
        '<button type="button" class="btn xs btn-ghost" data-action="find-loc"' + (has ? ' hidden' : '') + '>이름으로 찾기</button>' +
        '<button type="button" class="btn xs btn-ghost" data-action="pin-toggle" aria-expanded="' + (dlg && dlg.pinOpen ? 'true' : 'false') + '">' +
          (dlg && dlg.pinOpen ? '지도 접기' : '📍 지도에서 위치 찍기') + '</button></div>' +
      '<div class="pin-map' + (dlg && dlg.pinOpen ? '' : ' hide') + '" id="pin-map"></div>' +
      '<div class="hintline">지도를 눌러 핀을 놓으면 위·경도가 채워져요. 장소를 검색하지 않고 이름만 적었다면 <b>이름으로 찾기</b>를 눌러 보세요. ' +
        '구글·카카오·네이버 지도 공유 링크를 붙여넣어도 되고, 이름 검색이 안 되는 해외에서 편해요.</div>' +
    '</div>';
  }

  /* ============================================== v44: 내 위치 기반 근처 검색
     일정 시트의 장소 검색에서 '내 위치 근처'를 켜면 현재 좌표를 잡아
     카카오 Places(위치·반경·거리순)로 주변을 찾는다. 카카오가 없으면 OSM 폴백. */
  var NEAR_FALLBACK = [
    { key: 'food', code: 'FD6', label: '맛집' },
    { key: 'cafe', code: 'CE7', label: '카페' },
    { key: 'sight', code: 'AT4', label: '관광' },
    { key: 'stay', code: 'AD5', label: '숙소' },
    { key: 'shop', code: 'CS2', label: '편의점' }
  ];
  function nearCats() {
    var c = P().NEAR_CATS;
    return (c && c.length) ? c : NEAR_FALLBACK;
  }
  function nearCatByCode(code) {
    var list = nearCats();
    for (var i = 0; i < list.length; i++) if (list[i].code === code) return list[i];
    return null;
  }
  function nearOf() {
    if (!dlg || dlg.kind !== 'schedule') return null;
    if (!dlg.nearby) dlg.nearby = { on: false, chip: 'FD6', lat: null, lng: null, at: 0, radius: 0, busy: false, note: '' };
    return dlg.nearby;
  }
  /** 지금 근처 검색 상태 — 테스트·디버그용 */
  D.nearState = function () {
    var nb = nearOf();
    return nb ? { on: !!nb.on, chip: nb.chip, lat: nb.lat, lng: nb.lng, note: nb.note || '', busy: !!nb.busy } : null;
  };
  function nearStatusText() {
    var nb = nearOf();
    if (!nb) return '';
    if (nb.busy) return '내 위치를 확인하는 중…';
    if (nb.note) return nb.note;
    if (nb.on && nb.lat != null && isFinite(Number(nb.lat))) {
      var cat = nearCatByCode(nb.chip);
      var rad = Number(nb.radius) > 0 ? Number(nb.radius) : (Number(P().NEAR_RADIUS) || 2000);
      var dist = P().fmtDist ? P().fmtDist(rad / 1000) : '';
      return '📍 내 위치 주변' + (cat ? ' · ' + cat.label : '') + (dist ? ' · 반경 ' + dist : '');
    }
    return '';
  }
  function refreshNearUi() {
    var nb = nearOf();
    if (!nb) return;
    var txt = nearStatusText();
    var st = document.getElementById('pl-near-status');
    if (st) {
      st.textContent = txt;
      st.classList.toggle('hide', !txt);
      st.classList.toggle('err', !nb.busy && !!nb.note);
    }
    var btn = document.querySelector ? document.querySelector('[data-action="pl-near"]') : null;
    if (btn) {
      btn.classList.toggle('on', !!nb.on);
      btn.setAttribute('aria-pressed', nb.on ? 'true' : 'false');
    }
    var chips = document.querySelectorAll ? document.querySelectorAll('[data-action="pl-near-cat"]') : [];
    Array.prototype.forEach.call(chips || [], function (b) {
      var on = !!nb.on && b.getAttribute('data-code') === nb.chip;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  function setNearBox(html) {
    var box = document.getElementById('pl-results');
    if (box) box.innerHTML = html;
  }
  function nearLoading(msg) {
    setNearBox('<div class="pl-loading">' + UI.esc(msg || '내 위치 주변을 찾는 중…') + '</div>');
  }
  function nearFail(msg) {
    var note = msg || '위치를 가져오지 못했어요';
    setNearBox('<div class="hintline near-err">' + UI.esc(note) + '</div>');
    UI.toast(note, 3400);
  }
  /** 위치 확인(2분 안에 잡은 좌표는 재사용) → {lat,lng} 또는 null(실패: nb.note에 안내) */
  function nearPosition() {
    var nb = nearOf();
    if (!nb) return Promise.resolve(null);
    if (nb.lat != null && nb.lng != null && isFinite(Number(nb.lat)) && isFinite(Number(nb.lng)) && (Date.now() - (nb.at || 0) < 120000)) {
      return Promise.resolve({ lat: Number(nb.lat), lng: Number(nb.lng) });
    }
    nb.busy = true; nb.note = '';
    refreshNearUi();
    var getPos = (typeof P().currentPosition === 'function')
      ? P().currentPosition({ enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 })
      : Promise.reject(new Error('이 브라우저에서는 위치를 쓸 수 없어요'));
    return getPos.then(function (pos) {
      nb.busy = false;
      if (!pos || !isFinite(Number(pos.lat)) || !isFinite(Number(pos.lng))) {
        nb.note = '위치를 가져오지 못했어요 · 잠시 뒤 다시 눌러 주세요.';
        refreshNearUi();
        return null;
      }
      nb.lat = Number(pos.lat); nb.lng = Number(pos.lng); nb.at = Date.now(); nb.note = '';
      refreshNearUi();
      return { lat: nb.lat, lng: nb.lng };
    }, function (err) {
      nb.busy = false;
      nb.note = (err && err.message) || (P().geoErrorText ? P().geoErrorText(err) : '위치를 가져오지 못했어요');
      refreshNearUi();
      return null;
    });
  }
  /** 근처 검색 실행. opts.forceCategory=true면 검색어가 있어도 고른 칩(카테고리)으로 찾는다 */
  function runNearSearch(opts) {
    opts = opts || {};
    var nb = nearOf();
    if (!nb) return Promise.resolve(null);
    if (!TL.Places || typeof P().searchNearby !== 'function') {
      nearFail('주변 검색을 쓸 수 없어요 · 이름을 직접 입력해 주세요');
      return Promise.resolve(null);
    }
    var qEl = document.getElementById('pl_q');
    var q = (!opts.forceCategory && qEl) ? String(qEl.value || '').trim() : '';
    var fresh = nb.lat != null && nb.lng != null && isFinite(Number(nb.lat)) && (Date.now() - (nb.at || 0) < 120000);
    nearLoading(!fresh ? '내 위치를 확인하는 중…' : (q ? '내 위치 주변에서 “' + q + '” 찾는 중…' : '내 위치 주변을 찾는 중…'));
    return nearPosition().then(function (pos) {
      if (!pos) { nearFail(nb.note); return null; }
      nearLoading(q ? '내 위치 주변에서 “' + q + '” 찾는 중…' : '내 위치 주변을 찾는 중…');
      var rad = Number(nb.radius) > 0 ? Number(nb.radius) : (Number(P().NEAR_RADIUS) || 2000);
      return Promise.resolve(P().searchNearby({ lat: pos.lat, lng: pos.lng, query: q, code: nb.chip, radius: rad })).then(function (out) {
        out = out || { results: [], source: '', note: '주변에서 찾지 못했어요' };
        var results = out.results || [];
        var cat = nearCatByCode(nb.chip);
        var what = q ? '“' + q + '”' : (cat ? cat.label : '주변');
        var dist = P().fmtDist ? P().fmtDist(rad / 1000) : '';
        var head = '<div class="near-head">📍 내 위치 주변 ' + UI.esc(what) + ' · ' +
          (results.length ? results.length + '곳' : '결과 없음') + (dist ? ' · 반경 ' + UI.esc(dist) : '') +
          (out.source === 'osm' ? ' · OSM' : '') + '</div>';
        D.renderPlaceResults(out, head);
        if (!results.length && out.note) UI.toast(out.note, 3200);
        return out;
      }, function (e) {
        nearFail((e && e.message) || '주변 검색에 실패했어요');
        return null;
      });
    });
  }
  A['pl-near'] = function () {
    if (!dlg || dlg.kind !== 'schedule') return;
    if (!TL.Places) { UI.toast('장소 검색을 쓸 수 없어요'); return; }
    var nb = nearOf();
    nb.on = !nb.on;
    if (!nb.on) {                              // 끄면 원래 검색(이름으로)으로 돌아간다
      nb.note = ''; nb.busy = false;
      refreshNearUi();
      setNearBox('');
      UI.toast('내 위치 근처 검색을 껐어요', 1800);
      return;
    }
    refreshNearUi();
    runNearSearch();
  };
  A['pl-near-cat'] = function (el) {
    if (!dlg || dlg.kind !== 'schedule') return;
    if (!TL.Places) { UI.toast('장소 검색을 쓸 수 없어요'); return; }
    var nb = nearOf();
    var code = el && el.getAttribute ? el.getAttribute('data-code') : '';
    if (code) nb.chip = code;
    nb.on = true;
    refreshNearUi();
    runNearSearch({ forceCategory: true });
  };

  function placeBoxHtml(p) {
    var mode = P().mode || 'auto';
    var modes = [['auto', '자동'], ['kakao', '카카오'], ['osm', '해외 OSM']];
    var nb = nearOf() || { on: false, chip: 'FD6' };
    var st = nearStatusText();
    return '<div class="place-box">' +
      '<div class="pl-head"><span class="fl">장소 검색</span><span class="pl-modes">' +
        modes.map(function (m) {
          return '<button type="button" class="pl-mode' + (mode === m[0] ? ' active' : '') + '" data-action="pl-mode" data-mode="' + m[0] + '">' + m[1] + '</button>';
        }).join('') +
      '</span></div>' +
      '<div class="inline-add" style="margin-top:0">' +
        '<input class="input" id="pl_q" placeholder="예: 강남역 · 도톤보리 · Namba" autocomplete="off" enterkeyhint="search">' +
        '<button type="button" class="btn btn-soft" style="width:auto;height:44px;padding:0 14px;flex:none" data-action="pl-search">검색</button>' +
      '</div>' +
      '<div class="near-row">' +
        '<button type="button" class="near-btn' + (nb.on ? ' on' : '') + '" data-action="pl-near" aria-pressed="' + (nb.on ? 'true' : 'false') + '">' +
          UI.icon('pin', 14) + '<span>내 위치 근처</span></button>' +
        '<div class="near-chips" role="group" aria-label="주변에서 찾을 분류">' +
          nearCats().map(function (c) {
            var on = !!nb.on && nb.chip === c.code;
            return '<button type="button" class="near-chip' + (on ? ' on' : '') + '" data-action="pl-near-cat" data-code="' + c.code + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + UI.esc(c.label) + '</button>';
          }).join('') +
        '</div>' +
      '</div>' +
      '<div id="pl-near-status" class="near-status' + (st ? '' : ' hide') + '">' + UI.esc(st) + '</div>' +
      '<div id="pl-results" class="pl-results"></div>' +
      '<div id="pl-picked" class="pl-picked' + (p ? '' : ' hide') + '">' + pickedHtml(p) + '</div>' +
      '<div class="hintline">국내는 카카오, 해외는 OpenStreetMap. <b>내 위치 근처</b>를 누르면 지금 있는 곳 주변을 거리순으로 찾아요. 검색이 안 되면 직접 입력해도 돼요.</div>' +
    '</div>';
  }

  /* ---- v26: 장소 → 일정 이름 자동 채움 ----
     이름칸이 비었거나 앞서 자동으로 채운 값일 때만 바꾼다. 사용자가 직접 고친 이름은 그대로 둔다. */
  D.autoTitle = function (name) {
    if (!dlg || dlg.kind !== 'schedule' || !name) return '';
    var el = document.getElementById('f_title');
    if (!el) return '';
    var cur = String(el.value || '').trim();
    if (cur && cur !== dlg.titleAuto) return cur;
    el.value = String(name);
    dlg.titleAuto = String(name);
    var hint = document.getElementById('title-hint');
    if (hint) hint.textContent = '장소에서 자동으로 채웠어요 · 다르게 부르고 싶을 때만 고쳐 주세요.';
    return dlg.titleAuto;
  };
  /** 장소 검색창에 친 글자를 이름칸으로 옮긴다 (검색 결과를 고르지 않고 그냥 입력해도 되게) */
  D.mirrorPlaceTitle = function (text) {
    if (!dlg || dlg.kind !== 'schedule') return '';
    var q = String(text == null ? UI.val('pl_q') : text).trim();
    if (!q) return '';
    return D.autoTitle(q);
  };

  D.renderPlaceResults = function (out, headHtml) {
    var box = document.getElementById('pl-results');
    if (!box) return;
    if (!out) { box.innerHTML = ''; return; }
    var head = headHtml || '';
    if (!out.results || !out.results.length) {
      box.innerHTML = head + '<div class="hintline">' + UI.esc(out.note || '결과가 없어요') + '</div>';
      return;
    }
    dlg.results = out.results;
    var render = P().resultHtml || function (r, dup) {
      return '<span class="pl-main"><b>' + UI.esc(r.name) + '</b><small>' + UI.esc(r.address) + '</small></span>' +
        (dup && P().dupBadgeHtml ? P().dupBadgeHtml(dup) : '');
    };
    /* v46: 이미 이 여행 일정에 있는 장소면 '이미 추가됨 · Day N' 배지를 붙인다 (수정 중인 일정 자신은 빼고) */
    var dupTrip = dlg && dlg.trip;
    var dupEx = (dlg && dlg.id) || '';
    var dupOf = function (r) {
      return (dupTrip && P().findInSchedules) ? P().findInSchedules(dupTrip, r, { excludeId: dupEx }) : null;
    };
    box.innerHTML = head + (out.note ? '<div class="hintline">' + UI.esc(out.note) + '</div>' : '') +
      out.results.map(function (r, i) {
        var dup = dupOf(r);
        return '<button type="button" class="pl-row' + (dup ? ' is-dup' : '') + '" data-action="pl-pick" data-idx="' + i + '">' + render(r, dup) + '</button>';
      }).join('');
  };

  D.schedule = function (trip, id, dayKey) {
    var item = null;
    ((trip.data && trip.data.schedules) || []).forEach(function (s) { if (s.id === id) item = s; });
    if (id && !item) { UI.toast('일정을 찾을 수 없어요'); return; }
    dlg = {
      kind: 'schedule', id: id || null, trip: trip, results: null, item: item,
      pinSource: Core.mapSource((dlg && dlg.pinSource) || 'google').key, pinOpen: false,
      catAuto: !item,                                   // v44: 새 일정이면 장소 카테고리를 칩에 자동 반영
      nearby: { on: false, chip: 'FD6', lat: null, lng: null, at: 0, radius: 0, busy: false, note: '' },
      picked: item && (Core.hasGeo(item) || item.placeName || item.address)
        ? {
          name: item.placeName || item.place || item.title || '', address: item.address || '',
          lat: item.lat, lng: item.lng, url: item.placeUrl || '', source: item.source || ''
        }
        : null
    };
    D.trip = trip;
    var day = item ? item.dayKey : (dayKey || TL.App.view.day || 'd1');
    /* 새 일정: 이 날 마지막 일정 + 1시간 (없으면 09:00). 수정: 저장된 시간 그대로 */
    var autoTime = item ? '' : Core.nextScheduleTime(trip.data && trip.data.schedules, day);
    if (item) dlg.timeAuto = false; else dlg.timeAuto = true;
    dlg.titleAuto = '';                               // v26: 장소에서 자동으로 채운 이름 (사용자가 고치면 비운다)
    var html = '';
    html += '<div class="form-row"><label class="fl">카테고리</label>' + D.catPickHtml(item ? item.category : 'sight') + '</div>';
    /* v26: 장소가 먼저 — 장소를 고르면 일정 이름이 그 이름으로 자동으로 채워진다 */
    html += placeBoxHtml(dlg.picked);
    html += '<div class="form-row"><label class="fl">일정 이름</label>' +
      '<input class="input" id="f_title" placeholder="예: 도톤보리 산책" maxlength="60" value="' + UI.esc(item ? item.title : '') + '">' +
      '<div class="hintline" id="title-hint">장소를 고르면 자동으로 채워져요. 다르게 부르고 싶을 때만 고쳐 주세요.</div></div>';
    html += '<div class="form-row"><label class="fl">날짜</label><select class="input" id="f_day">' +
      Core.dayList(trip).map(function (d) {
        return '<option value="' + d.key + '"' + (d.key === day ? ' selected' : '') + '>' + d.label +
          (d.date ? ' · ' + Core.isoLabel(d.date) : ' (출발 전)') + '</option>';
      }).join('') + '</select></div>';
    html += '<div class="form-row"><label class="fl">시간 <span style="font-weight:500">(선택)</span></label>' +
      D.timePickHtml(item ? (item.time || '') : autoTime, { auto: !item }) + '</div>';
    /* v33: 시간 박스 — 소요 시간을 넣으면 끝나는 시각과 다음 일정까지 이동이 빠듯한지 계산한다 */
    var durVal = item && Number(item.duration) > 0 ? Number(item.duration) : '';
    html += '<div class="form-row"><label class="fl">소요 시간 <span style="font-weight:500">(선택)</span></label>' +
      '<div class="inline-add" style="margin-top:0">' +
        '<input class="input" id="f_dur" type="number" min="0" max="1440" step="15" inputmode="numeric" placeholder="분 단위" value="' + durVal + '">' +
        '<span class="tiny muted" style="flex:none;align-self:center">분</span>' +
      '</div>' +
      '<div class="chips-tiny" style="margin-top:8px">' + [30, 60, 90, 120].map(function (m) {
        return '<button type="button" class="chip' + (Number(durVal) === m ? ' active' : '') + '" data-action="dur-preset" data-min="' + m + '">' + m + '분</button>';
      }).join('') + '<button type="button" class="chip" data-action="dur-preset" data-min="0">없음</button></div>' +
      '<div class="hintline">소요 시간을 넣으면 끝나는 시각을 보여 주고, 다음 일정까지 이동·여유 시간이 모자라면 알려 드려요.</div></div>';
    html += coordBoxHtml(dlg.picked);
    html += '<div class="form-row"><label class="fl">지도에 검색할 장소명 <span style="font-weight:500">(선택)</span></label>' +
      '<input class="input" id="f_place" placeholder="비우면 일정 이름으로 검색해요" maxlength="60" value="' + UI.esc(item ? (item.place || '') : '') + '"></div>' +
      '<div class="form-row"><label class="fl">영업시간 / 휴무 <span style="font-weight:500">(선택)</span></label>' +
      '<input class="input" id="f_hours" placeholder="예: 10:00~21:00, 매주 월요일 휴무" maxlength="80" value="' + UI.esc(item ? (item.hours || '') : '') + '">' +
      '<div class="hintline" id="hours-hint">' + D.hoursHintHtml(item ? (item.hours || '') : '', item ? (item.time || '') : autoTime, day) + '</div></div>';
    html += '<div class="form-row"><label class="fl">메모</label>' +
      '<textarea class="input" id="f_memo" placeholder="예약 시간, 팁, 챙길 것" maxlength="300">' + UI.esc(item ? (item.memo || '') : '') + '</textarea></div>';
    /* v33: 일정마다 플랜B(대체 장소) 하나 — 비워 두면 저장하지 않는다 */
    var pbNow = item && Core.planBHas(item.planB) ? item.planB : null;
    html += '<div class="form-row planb-box"><label class="fl">플랜B <span style="font-weight:500">(선택 · 대체 장소)</span></label>' +
      '<input class="input" id="f_pb_name" placeholder="예: 비 오면 실내 박물관" maxlength="60" value="' + UI.esc(pbNow ? Core.planBName(pbNow) : '') + '">' +
      '<input class="input mt8" id="f_pb_addr" placeholder="주소 (선택)" maxlength="120" value="' + UI.esc(pbNow ? (pbNow.address || '') : '') + '">' +
      '<input class="input mt8" id="f_pb_coord" placeholder="좌표 (선택) · 예: 37.5665, 126.9780" maxlength="120" value="' + UI.esc(pbNow && Core.hasGeo(pbNow) ? Number(pbNow.lat) + ', ' + Number(pbNow.lng) : '') + '">' +
      '<div class="hintline">이 일정 카드의 <b>플랜B</b> 버튼으로 장소를 검색해 넣고 한 번에 바꿀 수 있어요.</div></div>';
    if (item) {
      html += '<div class="form-row"><label class="fl">다른 날로</label>' +
        '<div class="inline-add" style="margin-top:0">' +
          '<select class="input" id="f_to_day">' + Core.dayList(trip).filter(function (d) { return d.key !== item.dayKey; }).map(function (d) {
            return '<option value="' + d.key + '">' + d.label + (d.date ? ' · ' + Core.isoLabel(d.date) : ' (출발 전)') + '</option>';
          }).join('') + '</select>' +
          '<button type="button" class="btn btn-soft" style="width:auto;height:44px;padding:0 12px;flex:none" data-action="sched-move-day">이동</button>' +
          '<button type="button" class="btn btn-ghost" style="width:auto;height:44px;padding:0 12px;flex:none" data-action="sched-copy-day">복사</button>' +
        '</div>' +
        '<div class="hintline">이동하면 이 날에서 빠지고, 복사하면 원본이 남아요.</div>' +
      '</div>';
    }
    html += '<div class="sheet-foot">' +
      (item ? '<button class="btn btn-danger" data-action="del-schedule" data-id="' + UI.esc(item.id) + '">삭제</button>' : '') +
      '<button class="btn btn-primary" data-action="save-schedule">' + (item ? '저장' : '추가') + '</button></div>';
    open(html, item ? '일정 수정' : '일정 추가');
  };
  /** 날짜를 바꾸면 그 날 기준으로 기본 시간을 다시 고른다 (직접 고른 뒤에는 그대로 둔다) */
  D.autoTimeForDay = function () {
    if (!dlg || dlg.kind !== 'schedule' || dlg.id || !dlg.timeAuto) return;
    var tag = dlg.trip && dlg.trip.data && dlg.trip.data.schedules;
    setTimeValue(Core.nextScheduleTime(tag, UI.val('f_day')));
    var badge = document.getElementById('tp-auto');
    if (badge) badge.classList.remove('hide');
    D.refreshHoursHint();
  };
  /** v35: 영업시간 칸 아래 도움말 — 적은 값과 지금 일정 날짜·시각을 바로 견준다 */
  D.hoursHintHtml = function (text, time, dayKey) {
    var p = Core.parseOpenHours(text);
    if (!p.raw) return '적어 두면 그 날 요일·시각이 휴무나 영업시간 밖일 때 일정 카드에 미리 알려 드려요.';
    var iso = '';
    try { iso = Core.dayInfo(dlg && dlg.trip, dayKey || (dlg && dlg.item && dlg.item.dayKey) || 'prep').date; } catch (e) {}
    var st = Core.hoursStatus(text, iso, time);
    var bits = ['<b>' + UI.esc(Core.hoursLabel(p)) + '</b>'];
    if (st.warn) bits.push('<span style="color:#C0392B;font-weight:700">· ' + UI.esc(st.detail) + '</span>');
    else if (st.state === 'notice') bits.push('<span style="color:#A9701A;font-weight:650">· ' + UI.esc(st.detail) + '</span>');
    else if (st.state === 'ok') bits.push(time ? '· 일정 시각이 영업시간 안이에요' : '· 시간을 정하면 영업시간과 견줘 드려요');
    return bits.join(' ');
  };
  /** 영업시간·날짜·시각 칸이 바뀌면 도움말만 다시 그린다 */
  D.refreshHoursHint = function () {
    if (!dlg || dlg.kind !== 'schedule') return;
    var el = document.getElementById('hours-hint');
    if (!el) return;
    el.innerHTML = D.hoursHintHtml(UI.val('f_hours'), UI.val('f_time'), UI.val('f_day') || 'prep');
  };

  A['pl-mode'] = function (el) {
    var m = el.getAttribute('data-mode');
    if (!TL.Places) return;
    TL.Places.mode = m;
    UI.$$('.pl-mode').forEach(function (b) { b.classList.toggle('active', b === el); });
  };
  A['pl-search'] = function () {
    var qEl = document.getElementById('pl_q');
    var q = qEl ? qEl.value.trim() : '';
    var box = document.getElementById('pl-results');
    if (!TL.Places) { UI.toast('장소 검색을 쓸 수 없어요'); return; }
    var nb = nearOf();
    if (nb && nb.on) {                      // v44: 내 위치 근처가 켜져 있으면 주변 우선(검색어 있으면 키워드, 없으면 카테고리)
      runNearSearch();
      return;
    }
    if (!q) { if (qEl) qEl.focus(); UI.toast('장소 이름을 입력해 주세요'); return; }
    if (box) box.innerHTML = '<div class="pl-loading">검색 중…</div>';
    TL.Places.search(q).then(function (out) {
      D.renderPlaceResults(out);
      if (!out.results.length && out.note) UI.toast(out.note, 3000);
    }).catch(function (e) {
      D.renderPlaceResults({ results: [], note: (e && e.message) || '검색에 실패했어요' });
    });
  };
  A['pl-pick'] = function (el) {
    var i = Number(el.getAttribute('data-idx'));
    var r = (dlg.results || [])[i];
    if (!r) return;
    dlg.picked = { name: r.name, address: r.address, lat: r.lat, lng: r.lng, url: r.url, source: r.source, category: r.category || '' };
    var chip = document.getElementById('pl-picked');
    if (chip) { chip.innerHTML = pickedHtml(dlg.picked); chip.classList.remove('hide'); }
    /* v26: 이름칸이 비었거나 자동 값이면 고른 장소명으로 (직접 고친 이름은 유지) */
    D.autoTitle(r.name);
    var placeEl = document.getElementById('f_place');
    if (placeEl) placeEl.value = r.name;
    /* v44: 주변 검색 결과의 카테고리(맛집·카페·숙소·관광…)를 일정 카테고리 칩에도 맞춘다 (직접 고른 적 없을 때만) */
    var ck = P().schedCatOf ? P().schedCatOf(r) : '';
    if (ck && dlg.kind === 'schedule' && dlg.catAuto !== false) {
      var catEl = document.getElementById('f_cat');
      if (catEl) catEl.value = ck;
      if (D.syncCatPick) D.syncCatPick();
    }
    UI.$$('.pl-row').forEach(function (b) { b.classList.remove('active'); });
    el.classList.add('active');
    setFindLocVisible(!(dlg.picked && Core.hasGeo(dlg.picked)));
    UI.toast(r.name + ' 선택');
  };
  A['pl-clear'] = function () {
    dlg.picked = null;
    var chip = document.getElementById('pl-picked');
    if (chip) { chip.innerHTML = ''; chip.classList.add('hide'); }
    var st = document.getElementById('coord-status');
    if (st) st.textContent = '아직 위치를 고르지 않았어요';
    setFindLocVisible(true);
  };
  /** v36: 좌표 유무에 따라 '이름으로 찾기' 버튼을 보이거나 숨긴다 */
  function setFindLocVisible(on) {
    var b = document.querySelector('[data-action="find-loc"]');
    if (b) { if (on) b.removeAttribute('hidden'); else b.setAttribute('hidden', 'hidden'); }
  }

  /* ------------------------------------------ v22: 지도에서 위치 찍기 */
  function applyCoord(lat, lng, opts) {
    opts = opts || {};
    if (!dlg || dlg.kind !== 'schedule') return false;
    var a = Number(lat), b = Number(lng);
    if (!Core.validLatLng(a, b)) return false;
    var name = (dlg.picked && dlg.picked.name) || opts.name || '';
    if (!dlg.picked || !Core.hasGeo(dlg.picked)) {
      dlg.picked = { name: name, address: '', lat: a, lng: b, url: '', source: 'map' };
    } else {
      dlg.picked.lat = a;
      dlg.picked.lng = b;
      dlg.picked.source = 'map';
    }
    var st = document.getElementById('coord-status');
    if (st) st.textContent = '📍 ' + Core.coordLabel(a, b);
    setFindLocVisible(false);
    var chip = document.getElementById('pl-picked');
    if (chip) { chip.innerHTML = pickedHtml(dlg.picked); chip.classList.remove('hide'); }
    var placeEl = document.getElementById('f_place');
    if (placeEl && !placeEl.value.trim()) placeEl.value = dlg.picked.name || '';
    // 역지오코딩: 이름·주소를 채워 준다 (실패해도 좌표는 남는다)
    if (TL.Places && TL.Places.reverse) {
      TL.Places.reverse(a, b).then(function (r) {
        if (!r || !dlg || dlg.kind !== 'schedule' || !dlg.picked) return;
        if (Math.abs(Number(dlg.picked.lat) - a) > 1e-6 || Math.abs(Number(dlg.picked.lng) - b) > 1e-6) return;
        if (!dlg.picked.name) dlg.picked.name = r.name || '';
        if (!dlg.picked.address) dlg.picked.address = r.address || '';
        var chip2 = document.getElementById('pl-picked');
        if (chip2) { chip2.innerHTML = pickedHtml(dlg.picked); chip2.classList.remove('hide'); }
        if (r.name) D.autoTitle(r.name);
        var placeEl2 = document.getElementById('f_place');
        if (placeEl2 && !placeEl2.value.trim() && r.name) placeEl2.value = r.name;
      }).catch(function () {});
    }
    return true;
  }
  /** QA·단위 테스트용: 지도를 누른 것과 같은 경로 */
  D.testPickAt = function (lat, lng) { return applyCoord(lat, lng); };

  function paintPicker() {
    var box = document.getElementById('pin-map');
    if (!box || !dlg || !dlg.pinOpen) return;
    if (!TL.RouteMap || !TL.RouteMap.pickMap) {
      box.innerHTML = '<div class="pin-note">지도를 쓸 수 없어요. 위 칸에 좌표를 붙여넣어 주세요.</div>';
      return;
    }
    var p = dlg.picked;
    box.innerHTML = '';
    TL.RouteMap.pickMap(box, {
      source: dlg.pinSource || 'google',
      lat: p && Core.hasGeo(p) ? p.lat : null,
      lng: p && Core.hasGeo(p) ? p.lng : null,
      onPick: function (lat, lng) {
        applyCoord(lat, lng);
        UI.toast('위치를 잡았어요 · ' + Core.coordLabel(lat, lng), 1800);
      }
    }).catch(function (e) {
      if (!box) return;
      box.innerHTML = '<div class="pin-note">' + UI.esc((e && e.message) || '지도를 여지 못했어요') +
        '<br>위 칸에 좌표를 붙여넣어도 돼요.</div>';
    });
  }

  A['pin-toggle'] = function (el) {
    if (!dlg || dlg.kind !== 'schedule') return;
    var box = document.getElementById('pin-map');
    dlg.pinOpen = !dlg.pinOpen;
    if (el) {
      el.setAttribute('aria-expanded', dlg.pinOpen ? 'true' : 'false');
      el.textContent = dlg.pinOpen ? '지도 접기' : '📍 지도에서 위치 찍기';
    }
    if (!box) return;
    if (!dlg.pinOpen) {
      box.classList.add('hide');
      if (TL.RouteMap && TL.RouteMap.closePicker) TL.RouteMap.closePicker();
      return;
    }
    box.classList.remove('hide');
    paintPicker();
  };
  /** v36: 다른 시트(위치 지정 → 일정 수정)에서 지도 고르기를 바로 이어 갈 때 */
  D.paintPickerNow = function () {
    if (!dlg || dlg.kind !== 'schedule' || !dlg.pinOpen) return false;
    paintPicker();
    return true;
  };
  A['pin-src'] = function (el) {
    if (!dlg || dlg.kind !== 'schedule') return;
    dlg.pinSource = Core.mapSource(el.getAttribute('data-src')).key;
    UI.$$('[data-action="pin-src"]').forEach(function (b) { b.classList.toggle('active', b === el); });
    if (dlg.pinOpen) {
      if (TL.RouteMap && TL.RouteMap.closePicker) TL.RouteMap.closePicker();
      paintPicker();
    }
  };
  A['use-coord'] = function () {
    if (!dlg || dlg.kind !== 'schedule') return;
    var raw = UI.val('f_coord');
    var c = Core.parseCoords(raw);
    if (!c) {
      UI.toast('좌표를 찾지 못했어요 · 예: -8.65,115.13 또는 구글지도 링크', 3000);
      return;
    }
    applyCoord(c.lat, c.lng, { source: c.source });
    if (dlg.pinOpen && TL.RouteMap && TL.RouteMap.recenterPick) TL.RouteMap.recenterPick(c.lat, c.lng);
    UI.toast('위치를 잡았어요 · ' + Core.coordLabel(c.lat, c.lng), 2200);
  };

  /* ============================= v36: 좌표 없는 일정에 위치 지정 (#9 · #13)
     장소를 검색하지 않고 이름만 적은 일정은 좌표가 없어 지도·경로에서 빠졌다.
     일정 카드·동선 지도의 '위치 지정'으로 이름을 검색하거나 좌표/지도 링크를 붙여넣어 바로 채운다. */
  var loc = { trip: null, id: '', results: null };
  /** 좌표 없는 일정의 이름으로 검색해 위치를 정하는 시트 */
  D.locate = function (trip, id) {
    var item = null;
    ((trip && trip.data && trip.data.schedules) || []).forEach(function (s) { if (s.id === id) item = s; });
    if (!trip || !item) { UI.toast('일정을 찾을 수 없어요'); return; }
    loc = { trip: trip, id: id, results: null };
    var q = String(item.placeName || item.place || item.title || '').trim();
    var html = '';
    html += '<div class="note"><b>' + UI.esc(item.title || q) + '</b> 일정에는 좌표가 없어 지도·동선에서 빠져 있어요. ' +
      '이름으로 찾거나 지도 링크·좌표를 붙여넣어 위치를 정해 주세요.</div>';
    html += '<div class="form-row"><label class="fl">장소 이름으로 찾기</label>' +
      '<div class="inline-add" style="margin-top:0">' +
        '<input class="input" id="loc_q" value="' + UI.esc(q) + '" placeholder="예: 광장시장 육회" autocomplete="off" enterkeyhint="search">' +
        '<button type="button" class="btn btn-soft" style="width:auto;height:44px;padding:0 14px;flex:none" data-action="loc-search">검색</button>' +
      '</div>' +
      '<div id="loc-results" class="pl-results"></div></div>';
    html += '<div class="form-row"><label class="fl">지도 링크·좌표 붙여넣기 <span style="font-weight:500">(선택)</span></label>' +
      '<div class="inline-add" style="margin-top:0">' +
        '<input class="input" id="loc_coord" placeholder="예: 37.5665,126.9780 또는 구글지도 링크" autocomplete="off" enterkeyhint="done">' +
        '<button type="button" class="btn btn-ghost" style="width:auto;height:44px;padding:0 12px;flex:none" data-action="loc-coord">적용</button>' +
      '</div></div>';
    html += '<div class="hintline">검색 결과를 고르면 지도·경로에 바로 들어가고, 카드에도 위치가 표시돼요. ' +
      '정확한 자리는 일정 수정 › <b>지도에서 위치 찍기</b>로 잠을 수 있어요.</div>';
    html += '<div class="sheet-foot"><button class="btn btn-ghost" data-action="close-modal">닫기</button>' +
      '<button class="btn btn-ghost" data-action="loc-edit">일정 수정으로</button></div>';
    open(html, '위치 지정');
  };
  /** 일정 카드·지도 패널의 '위치 지정' 버튼 */
  A['locate-sched'] = function (el) {
    var trip = TL.App.currentTrip();
    if (!trip || !el) return;
    if (!UI.requireLogin('로그인하면 일정 위치를 지정할 수 있어요')) return;
    D.locate(trip, el.getAttribute('data-id'));
  };
  /** 위치 저장 — 좌표·이름·주소를 일정에 바로 반영한다 */
  D.applyLocated = function (lat, lng, info) {
    if (!loc.trip || !loc.id) return false;
    var a = Number(lat), b = Number(lng);
    if (!Core.validLatLng(a, b)) { UI.toast('좌표가 올바르지 않아요'); return false; }
    info = info || {};
    var patch = { lat: a, lng: b, source: info.source || 'map' };
    if (info.name) { patch.placeName = String(info.name).slice(0, 60); patch.place = String(info.name).slice(0, 60); }
    if (info.address != null) patch.address = String(info.address).slice(0, 120);
    if (info.url) patch.placeUrl = String(info.url).slice(0, 300);
    var saved = Store.update(loc.trip.id, 'schedules', loc.id, patch);
    if (!saved) { UI.denyToast(Store.takeError() || 'login'); return false; }
    UI.close();
    UI.toast('위치를 지정했어요 · 지도와 동선에 함께 표시돼요', 2400);
    if (TL.App && TL.App.render) TL.App.render();
    return true;
  };
  A['loc-search'] = function () {
    var q = String(UI.val('loc_q') || '').trim();
    var box = document.getElementById('loc-results');
    if (!q) { UI.toast('장소 이름을 입력해 주세요'); return; }
    if (!TL.Places) { UI.toast('장소 검색을 쓸 수 없어요'); return; }
    if (box) box.innerHTML = '<div class="pl-loading">검색 중…</div>';
    TL.Places.search(q).then(function (out) {
      loc.results = (out && out.results) || [];
      if (!box) return;
      if (!loc.results.length) {
        box.innerHTML = '<div class="hintline">' + UI.esc((out && out.note) || '결과가 없어요 · 아래에 좌표를 붙여넣어 주세요') + '</div>';
        return;
      }
      box.innerHTML = (out.note ? '<div class="hintline">' + UI.esc(out.note) + '</div>' : '') +
        loc.results.map(function (r, i) {
          /* v46: 이미 이 여행 일정에 있는 장소면 중복 배지를 붙인다 (위치를 지정하려는 일정 자신은 빼고) */
          var dup = (TL.Places && TL.Places.findInSchedules && loc.trip)
            ? TL.Places.findInSchedules(loc.trip, r, { excludeId: loc.id || '' }) : null;
          var row = (TL.Places && TL.Places.resultHtml)
            ? TL.Places.resultHtml(r, dup)
            : '<span class="pl-main"><b>' + UI.esc(r.name) + '</b><small>' + UI.esc(r.address || '') + '</small></span>' +
              '<span class="pl-src ' + (r.source === 'kakao' ? 'k' : 'o') + '">' + (r.source === 'kakao' ? '카카오' : 'OSM') + '</span>';
          return '<button type="button" class="pl-row' + (dup ? ' is-dup' : '') + '" data-action="loc-pick" data-idx="' + i + '">' + row + '</button>';
        }).join('');
    }, function (e) {
      if (box) box.innerHTML = '<div class="hintline">' + UI.esc((e && e.message) || '검색에 실패했어요') + '</div>';
    });
  };
  A['loc-pick'] = function (el) {
    var i = Number(el.getAttribute('data-idx'));
    var r = (loc.results || [])[i];
    if (!r) return;
    D.applyLocated(r.lat, r.lng, { name: r.name, address: r.address, url: r.url, source: r.source || 'osm' });
  };
  A['loc-coord'] = function () {
    var c = Core.parseCoords(UI.val('loc_coord'));
    if (!c) { UI.toast('좌표를 찾지 못했어요 · 예: 37.5665,126.9780 또는 지도 공유 링크', 3200); return; }
    D.applyLocated(c.lat, c.lng, { source: c.source || 'coord' });
  };
  /** 위치 지정 시트 → 일정 수정 시트(지도에서 핀 찍기)로 넘어간다 */
  A['loc-edit'] = function () {
    var trip = loc.trip, id = loc.id;
    if (!trip || !id) return;
    D.schedule(trip, id);
    if (dlg && dlg.kind === 'schedule') {
      dlg.pinOpen = true;
      var box = document.getElementById('pin-map');
      if (box) box.classList.remove('hide');
      if (TL.Dialogs && TL.Dialogs.paintPickerNow) TL.Dialogs.paintPickerNow();
    }
  };
  /** 일정 시트에서 이름으로 위치 찾기 — 검색 결과를 고르면 좌표가 채워진다 */
  A['find-loc'] = function () {
    if (!dlg || dlg.kind !== 'schedule') return;
    var q = String(UI.val('f_title') || UI.val('f_place') || UI.val('pl_q') || '').trim();
    if (!q) { UI.toast('일정 이름을 먼저 입력해 주세요'); return; }
    if (!TL.Places) { UI.toast('장소 검색을 쓸 수 없어요'); return; }
    var plq = document.getElementById('pl_q');
    if (plq) plq.value = q;
    var box = document.getElementById('pl-results');
    if (box) box.innerHTML = '<div class="pl-loading">이름으로 찾는 중…</div>';
    TL.Places.search(q).then(function (out) {
      D.renderPlaceResults(out);
      if (out && out.results && out.results.length) UI.toast('결과에서 장소를 골라 주세요', 2400);
      else UI.toast((out && out.note) || '찾지 못했어요 · 지도에서 위치를 찍어 주세요', 3400);
    }, function (e) {
      D.renderPlaceResults({ results: [], note: (e && e.message) || '검색에 실패했어요' });
    });
  };

  A['save-schedule'] = function () {
    var trip = tripOf() || TL.App.currentTrip();
    if (!trip) { UI.toast('여행 정보를 찾을 수 없어요'); return; }
    var title = UI.val('f_title').trim();
    if (!title && dlg.picked) title = dlg.picked.name;
    if (!title) { UI.toast('장소나 일정 이름을 입력해 주세요'); return; }
    var manualPlace = UI.val('f_place').trim();
    var p = dlg.picked;
    var payload = {
      dayKey: UI.val('f_day') || 'prep',
      time: Core.normTime(UI.val('f_time')),
      title: title,
      category: UI.val('f_cat') || 'etc',
      place: p ? p.name : manualPlace,
      placeName: p ? p.name : '',
      address: p ? (p.address || '') : '',
      placeUrl: p ? (p.url || '') : '',
      lat: p ? Number(p.lat) : null,
      lng: p ? Number(p.lng) : null,
      source: p ? (p.source || '') : '',
      memo: UI.val('f_memo').trim(),
      hours: String(UI.val('f_hours') || '').trim().slice(0, 80),
      duration: Math.max(0, Math.min(1440, Math.round(Number(UI.val('f_dur')) || 0))),
      planB: planBOfForm(dlg && dlg.item ? dlg.item.planB : null)
    };
    TL.App.view.day = payload.dayKey;
    var saved = dlg.id ? Store.update(trip.id, 'schedules', dlg.id, payload) : Store.add(trip.id, 'schedules', payload);
    if (!saved) {
      /* v37: 저장에 실패하면 시트를 닫지 않는다 — 입력한 내용을 잃지 않게 */
      var deny = Store.takeError();
      if (deny === 'login') { UI.requireLogin('로그인하면 일정을 저장할 수 있어요'); return; }
      UI.toast('일정을 저장하지 못했어요 · ' + denyText(deny), 3200);
      return;
    }
    var pairs = Core.overlapPairs(Core.sortedSchedules(trip.data, payload.dayKey))
      .filter(function (x) { return saved && (x.aId === saved.id || x.bId === saved.id); });
    UI.close();
    if (pairs.length) {
      UI.toast((dlg.id ? '수정했어요' : '일정을 추가했어요') + ' · 시간이 겹치는 일정이 ' + pairs.length + '개 있어요', 3400);
    } else {
      UI.toast(dlg.id ? '수정했어요' : '일정을 추가했어요');
    }
  };

  /* 다른 날로 이동/복사 */
  A['sched-move-day'] = function () {
    var trip = tripOf() || TL.App.currentTrip();
    var to = UI.val('f_to_day');
    if (!trip || !dlg.id || !to) return;
    TL.App.view.day = to;
    var moved = Store.moveScheduleToDay(trip.id, dlg.id, to);
    if (!moved) { UI.toast('일정을 옮기지 못했어요 · ' + denyText(Store.takeError()), 3200); return; }
    UI.close();
    UI.toast(Core.dayLabel(trip, to) + '로 옮겼어요');
  };
  A['sched-copy-day'] = function () {
    var trip = tripOf() || TL.App.currentTrip();
    var to = UI.val('f_to_day');
    if (!trip || !dlg.id || !to) return;
    TL.App.view.day = to;
    var copy = Store.copySchedule(trip.id, dlg.id, to);
    if (!copy) { UI.toast('복사하지 못했어요 · ' + denyText(Store.takeError()), 3200); return; }
    UI.close();
    UI.toast(Core.dayLabel(trip, to) + '에 복사했어요');
  };

  /** 카드의 복사 버튼 → 날짜 고르기 시트 */
  D.dayPicker = function (trip, id, mode) {
    var item = null;
    ((trip.data && trip.data.schedules) || []).forEach(function (s) { if (s.id === id) item = s; });
    if (!item) return;
    dlg = { kind: 'day-pick', id: id, trip: trip };
    D.trip = trip;
    var html = '<div class="note">“' + UI.esc(item.title) + '” 일정을 어느 날로 ' + (mode === 'move' ? '옮길까요?' : '복사할까요?') + '</div>' +
      '<div class="day-pick-list">' + Core.dayList(trip).filter(function (d) { return d.key !== item.dayKey; }).map(function (d) {
        return '<button class="day-pick" data-action="quick-day" data-day="' + d.key + '" data-mode="' + (mode || 'copy') + '">' +
          '<b>' + d.label + '</b><small>' + (d.date ? Core.isoLabel(d.date) : '출발 전') + '</small>' +
          UI.icon('swap', 16) + '</button>';
      }).join('') + '</div>' +
      '<div class="sheet-foot"><button class="btn btn-ghost" data-action="close-modal">닫기</button></div>';
    open(html, mode === 'move' ? '다른 날로 이동' : '다른 날로 복사');
  };
  A['copy-schedule'] = function (el) {
    var trip = TL.App.currentTrip();
    if (trip) D.dayPicker(trip, el.getAttribute('data-id'), 'copy');
  };
  A['move-schedule-day'] = function (el) {
    var trip = TL.App.currentTrip();
    if (trip) D.dayPicker(trip, el.getAttribute('data-id'), 'move');
  };
  A['quick-day'] = function (el) {
    var trip = dlg.trip || TL.App.currentTrip();
    var day = el.getAttribute('data-day');
    var mode = el.getAttribute('data-mode');
    if (!trip || !dlg.id || !day) return;
    TL.App.view.day = day;
    var ok = (mode === 'move')
      ? Store.moveScheduleToDay(trip.id, dlg.id, day)
      : Store.copySchedule(trip.id, dlg.id, day);
    if (!ok) { UI.toast((mode === 'move' ? '옮기지' : '복사하지') + ' 못했어요 · ' + denyText(Store.takeError()), 3200); return; }
    UI.toast(mode === 'move' ? Core.dayLabel(trip, day) + '로 옮겼어요' : Core.dayLabel(trip, day) + '에 복사했어요');
    UI.close();
  };

  A['del-schedule'] = function (el) {
    var trip = tripOf() || TL.App.currentTrip();
    var id = el.getAttribute('data-id') || dlg.id;
    if (!trip || !id) return;
    if (!confirm('이 일정을 삭제할까요?')) return;
    var gone = Store.remove(trip.id, 'schedules', id);
    if (!gone) { UI.toast('일정을 삭제하지 못했어요 · ' + denyText(Store.takeError()), 3200); return; }
    UI.close();
    UI.toast('삭제했어요');
  };

  /** v24: 그 날 일정을 시간순으로 (시간 없는 일정은 뒤로) — 드래그 순서는 누를 때만 바뀐다 */
  A['sort-day'] = function (el) {
    var trip = TL.App.currentTrip() || tripOf();   // 일정 화면의 여행이 기준 (다른 시트의 여행이 남아 있어도)
    if (!trip) return;
    if (!Store.canWrite()) { UI.denyToast('login'); return; }
    var day = el.getAttribute('data-day') || TL.App.view.day || 'd1';
    var before = Core.sortedSchedules(trip.data, day).map(function (s) { return s.id; }).join(',');
    var n = Store.sortDayByTime(trip.id, day);
    if (!n) { UI.toast('정렬할 일정이 없어요'); return; }
    var after = Core.sortedSchedules(trip.data, day).map(function (s) { return s.id; }).join(',');
    UI.toast(before === after ? '이미 시간순으로 정렬되어 있어요' : n + '개 일정을 시간순으로 정렬했어요');
  };

  /* v33: 일정 시트의 플랜B 입력값 → 저장할 플랜B (이름·좌표가 모두 없으면 null) */
  function planBOfForm(prev) {
    var name = UI.val('f_pb_name').trim();
    var addr = UI.val('f_pb_addr').trim();
    var coord = Core.parseCoords(UI.val('f_pb_coord'));
    var old = prev && typeof prev === 'object' ? prev : null;
    if (!name && !coord) return null;
    var lat = coord && Core.validLatLng(coord.lat, coord.lng) ? Number(coord.lat) : (old && Core.hasGeo(old) ? Number(old.lat) : null);
    var lng = coord && Core.validLatLng(coord.lat, coord.lng) ? Number(coord.lng) : (old && Core.hasGeo(old) ? Number(old.lng) : null);
    return {
      title: name, place: name, placeName: name,
      address: addr, placeUrl: old ? (old.placeUrl || '') : '',
      lat: lat, lng: lng,
      source: coord ? (coord.source || 'map') : (old ? (old.source || '') : '')
    };
  }

  /* v33: 소요 시간 빠른 선택 */
  A['dur-preset'] = function (el) {
    var m = Number(el.getAttribute('data-min'));
    var input = document.getElementById('f_dur');
    if (!input) return;
    input.value = m > 0 ? String(m) : '';
    UI.$$('[data-action="dur-preset"]').forEach(function (b) {
      b.classList.toggle('active', Number(b.getAttribute('data-min')) === (m > 0 ? m : 0));
    });
  };

  /** v33: 일정 카드의 플랜B — 장소를 검색해 대체 장소를 정하고, 한 번에 맞바꾼다 */
  D.planB = function (trip, id) {
    var item = null;
    ((trip.data && trip.data.schedules) || []).forEach(function (s) { if (s.id === id) item = s; });
    if (!item) { UI.toast('일정을 찾을 수 없어요'); return; }
    var pb = Core.planBHas(item.planB) ? item.planB : null;
    dlg = { kind: 'planb', id: id, trip: trip, results: null, picked: pb && Core.hasGeo(pb) ? { name: Core.planBName(pb), address: pb.address || '', lat: pb.lat, lng: pb.lng, url: pb.placeUrl || '', source: pb.source || '' } : null };
    D.trip = trip;
    var html = '';
    html += '<div class="note">지금 일정은 <b>' + UI.esc(item.title) + '</b> (' + UI.esc(item.time || '시간 미정') + ')예요.<br>' +
      '대체 장소를 정해 두면 카드에서 버튼 한 번으로 메인 장소와 맞바꿀 수 있어요.</div>';
    html += '<div class="form-row mt12"><label class="fl">대체 장소 검색</label>' +
      '<div class="inline-add" style="margin-top:0">' +
        '<input class="input" id="pb_q" placeholder="예: 우메다 공중정원" maxlength="60" autocomplete="off">' +
        '<button class="btn btn-soft" style="width:auto;height:44px;padding:0 14px;flex:none" data-action="pb-search">검색</button>' +
      '</div><div id="pb-results" class="pl-results"></div></div>';
    html += '<div class="form-row"><label class="fl">이름</label>' +
      '<input class="input" id="f_pb_name" placeholder="대체 장소 이름" maxlength="60" value="' + UI.esc(pb ? Core.planBName(pb) : '') + '"></div>';
    html += '<div class="form-row"><label class="fl">주소</label>' +
      '<input class="input" id="f_pb_addr" placeholder="주소 (선택)" maxlength="120" value="' + UI.esc(pb ? (pb.address || '') : '') + '"></div>';
    html += '<div class="form-row"><label class="fl">좌표 <span style="font-weight:500">(선택)</span></label>' +
      '<input class="input" id="f_pb_coord" placeholder="예: 34.7055, 135.4903" maxlength="120" value="' + UI.esc(pb && Core.hasGeo(pb) ? Number(pb.lat) + ', ' + Number(pb.lng) : '') + '"></div>';
    html += '<div class="sheet-foot">' +
      '<button class="btn btn-ghost" data-action="close-modal">닫기</button>' +
      (pb ? '<button class="btn btn-soft" data-action="pb-swap-now">지금 바로 교체</button>' : '') +
      '<button class="btn btn-primary" data-action="pb-save">플랜B 저장</button></div>';
    open(html, '플랜B · 대체 장소');
  };

  A['plan-b'] = function (el) {
    var trip = TL.App.currentTrip();
    if (!trip) return;
    if (!UI.requireLogin('로그인하면 플랜B를 정할 수 있어요')) return;
    D.planB(trip, el.getAttribute('data-id'));
  };
  A['pb-search'] = function () {
    var q = UI.val('pb_q').trim();
    var box = document.getElementById('pb-results');
    if (!q) { UI.toast('장소 이름을 입력해 주세요'); return; }
    if (!TL.Places) { UI.toast('장소 검색을 쓸 수 없어요'); return; }
    if (box) box.innerHTML = '<div class="pl-loading">검색 중…</div>';
    TL.Places.search(q).then(function (out) {
      if (!box) return;
      if (!out.results.length) { box.innerHTML = '<div class="hintline">' + UI.esc(out.note || '결과가 없어요') + '</div>'; return; }
      dlg.results = out.results;
      box.innerHTML = (out.note ? '<div class="hintline">' + UI.esc(out.note) + '</div>' : '') +
        out.results.map(function (r, i) {
          /* v46: 이미 이 여행 일정에 있는 장소면 중복 배지를 붙인다 (플랜B를 바꾸려는 일정 자신은 빼고) */
          var dup = (TL.Places && TL.Places.findInSchedules && dlg.trip)
            ? TL.Places.findInSchedules(dlg.trip, r, { excludeId: dlg.id || '' }) : null;
          var row = (TL.Places && TL.Places.resultHtml)
            ? TL.Places.resultHtml(r, dup)
            : '<span class="pl-main"><b>' + UI.esc(r.name) + '</b><small>' + UI.esc(r.address) + '</small></span>';
          return '<button type="button" class="pl-row' + (dup ? ' is-dup' : '') + '" data-action="pb-pick" data-idx="' + i + '">' + row + '</button>';
        }).join('');
    }).catch(function (e) {
      if (box) box.innerHTML = '<div class="hintline">' + UI.esc((e && e.message) || '검색에 실패했어요') + '</div>';
    });
  };
  A['pb-pick'] = function (el) {
    var r = (dlg.results || [])[Number(el.getAttribute('data-idx'))];
    if (!r) return;
    dlg.picked = { name: r.name, address: r.address, lat: r.lat, lng: r.lng, url: r.url, source: r.source };
    var n = document.getElementById('f_pb_name'); if (n) n.value = r.name || '';
    var a = document.getElementById('f_pb_addr'); if (a) a.value = r.address || '';
    var c = document.getElementById('f_pb_coord'); if (c && Core.hasGeo(r)) c.value = Number(r.lat) + ', ' + Number(r.lng);
    UI.$$('.pl-row').forEach(function (b) { b.classList.remove('active'); });
    el.classList.add('active');
    UI.toast(r.name + ' 선택');
  };
  /** 플랜B 시트의 입력값 → 저장할 객체 (이름·좌표가 모두 없으면 null) */
  function pbFromSheet() {
    var name = UI.val('f_pb_name').trim();
    var coord = Core.parseCoords(UI.val('f_pb_coord'));
    var okCoord = coord && Core.validLatLng(coord.lat, coord.lng);
    var lat = okCoord ? Number(coord.lat) : (dlg && dlg.picked ? Number(dlg.picked.lat) : null);
    var lng = okCoord ? Number(coord.lng) : (dlg && dlg.picked ? Number(dlg.picked.lng) : null);
    if (!Core.validLatLng(lat, lng)) { lat = null; lng = null; }
    var nm = name || (dlg && dlg.picked && dlg.picked.name) || '';
    if (!nm && lat == null) return null;
    return {
      title: nm, place: nm, placeName: nm,
      address: UI.val('f_pb_addr').trim() || ((dlg && dlg.picked && dlg.picked.address) || ''),
      placeUrl: (dlg && dlg.picked && dlg.picked.url) || '',
      lat: lat, lng: lng,
      source: okCoord ? (coord.source || 'map') : ((dlg && dlg.picked && dlg.picked.source) || '')
    };
  }
  A['pb-save'] = function () {
    var trip = tripOf() || TL.App.currentTrip();
    if (!trip || !dlg || !dlg.id) return;
    var planB = pbFromSheet();
    if (!planB) { UI.toast('대체 장소 이름이나 좌표를 넣어 주세요'); return; }
    var savedB = Store.update(trip.id, 'schedules', dlg.id, { planB: planB });
    if (!savedB) { UI.toast('플랜B를 저장하지 못했어요 · ' + denyText(Store.takeError()), 3200); return; }
    UI.close();
    UI.toast('플랜B를 저장했어요 · 카드에서 교체할 수 있어요');
  };
  /** v33: 저장된 플랜B로 지금 바로 맞바꾸기 */
  A['pb-swap-now'] = function () {
    var trip = tripOf() || TL.App.currentTrip();
    if (!trip || !dlg || !dlg.id) return;
    var planB = pbFromSheet();
    if (planB) Store.update(trip.id, 'schedules', dlg.id, { planB: planB });
    var saved = Store.swapPlanB(trip.id, dlg.id);
    UI.close();
    UI.toast(saved ? '플랜B로 바꿨어요 · 이전 장소는 플랜B에 두었어요' : '바꿀 플랜B가 없어요', 2600);
  };

  /* ============================================================== 지출 */
  var rateFetch = { loading: false, error: '' };

  function rateStatusText() {
    var c = Store.rateCache();
    if (!c.fetchedAt) return '';
    return new Date(c.fetchedAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
  }

  function setRateStatus(txt) {
    var el = document.getElementById('rate-status');
    if (el) el.textContent = txt;
  }

  /** 고른 통화의 환율을 자동으로 채운다 (캐시 12시간, 없으면 API 호출) */
  function applyAutoRate(cur, force) {
    var rateEl = document.getElementById('f_rate');
    if (cur === 'KRW') { setRateStatus('원화로 기록돼요'); return; }
    var cached = force ? 0 : Store.cachedAutoRate(cur);
    if (cached && rateEl) {
      rateEl.value = cached;
      setRateStatus('자동 환율 · ' + rateStatusText() + ' 기준');
      updateExpensePreview();
      return;
    }
    if (!rateEl) return;
    rateEl.value = Store.tripRate(tripOf(), cur);
    fetchRates(cur);
  }

  /** 고른 통화의 최신 환율을 받아 입력칸에 채운다 (v22: 30분 캐시 · Store가 한 번만 호출) */
  function fetchRates(cur) {
    var target = cur || UI.val('f_currency') || 'KRW';
    if (target === 'KRW') return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) { setRateStatus('오프라인 · 기본 환율을 써요'); return; }
    if (rateFetch.loading) return;
    rateFetch.loading = true;
    setRateStatus('자동 환율 불러오는 중…');
    Store.fetchRates()
      .then(function (rates) {
        rateFetch.loading = false;
        var rateEl = document.getElementById('f_rate');
        var curNow = UI.val('f_currency') || 'KRW';
        if (!rates[target] && !rates[curNow]) throw new Error('환율을 읽지 못했어요');
        if (rateEl && curNow !== 'KRW' && rates[curNow] && !(dlg && dlg.rateManual)) {
          rateEl.value = rates[curNow];
          setRateStatus('자동 환율 · ' + rateStatusText() + ' 기준');
          updateExpensePreview();
        }
      })
      .catch(function (e) {
        rateFetch.loading = false;
        rateFetch.error = (e && e.message) || '실패';
        setRateStatus('자동 환율 실패 · 기본 환율을 써요');
      });
  }

  D.expense = function (trip, id, prefill) {
    var item = null;
    ((trip.data && trip.data.expenses) || []).forEach(function (e) { if (e.id === id) item = e; });
    if (id && !item) { UI.toast('지출을 찾을 수 없어요'); return; }
    prefill = prefill || {};
    var members = trip.members || [];
    var me = Store.meId(trip, members[0] && members[0].id);
    var dayKeys = Core.dayList(trip).map(function (d) { return d.key; });
    /* v48: 새 지출의 기본 날짜는 오늘 — 로컬 타임존의 오늘(Core.todayISO)을 이 여행의 Day로 옮긴다.
       · 일정 카드에서 연 경우(prefill.dayKey)는 그 일정의 날짜·이름으로 미리 채운다 (v27)
       · 오늘이 여행 기간 안이면 그 Day, 출발 전이면 사전준비(prep), 끝난 뒤면 마지막 Day (Core.dayKeyOfDate)
       · 기존 지출 수정(item)은 저장된 원래 날짜(dayKey)를 그대로 둔다 */
    var wantDay = item ? item.dayKey
      : (prefill.dayKey || Core.dayKeyOfDate(trip, Core.todayISO()));
    if (dayKeys.indexOf(wantDay) < 0) wantDay = dayKeys[dayKeys.length - 1] || 'prep';
    /* v49: 일정에서 연 경우 — 내용은 비워 두고(비워 두면 저장할 때 장소명으로 채운다), 위치 정보는 메모에 미리 넣는다
       · 기존 지출 수정(item)은 저장된 내용·메모·결제수단을 그대로 둔다 */
    var fromSched = !item && !!(prefill.fromSchedule && prefill.place);
    var methodVal = item ? Core.payMethod(item.method).key : '';
    /* v50: 일정 카드에서 연 지출은 그 일정 id 를 schedId 로 붙여 둔다 (일정 카드 지출 배지의 연결 키)
       · 기존 지출을 고칠 때는 저장된 연결을 그대로 둔다 — 배지에서 연 옛 지출(이름으로 맞춘 것)은 이때 schedId 를 붙인다 */
    var schedIdVal = item ? (item.schedId || prefill.schedId || '') : (prefill.schedId || '');
    dlg = {
      kind: 'expense', id: id || null, trip: trip,
      sharedWith: item ? (item.sharedWith || []).slice() : members.map(function (m) { return m.id; }),
      payerId: item ? (item.payerId || me) : me,
      private: item ? !!item.private : false,
      chargedOn: !!(item && Number(item.chargedKRW) > 0),
      rateManual: false,
      dayKey: wantDay,
      method: methodVal,
      schedId: schedIdVal,
      fromSched: fromSched,
      placeFallback: fromSched ? prefill.place : '',
      itemTitle: item ? (item.title || '') : ''
    };
    D.trip = trip;
    var cur = item ? item.currency : (trip.baseCurrency || 'KRW');
    var rate = item ? (item.rate || Store.tripRate(trip, cur)) : Store.tripRate(trip, cur);
    var html = '';
    html += '<div class="form-row"><label class="fl">날짜</label><select class="input" id="f_day">' +
      Core.dayList(trip).map(function (d) {
        return '<option value="' + d.key + '"' + (d.key === dlg.dayKey ? ' selected' : '') + '>' + d.label +
          (d.date ? ' · ' + Core.isoLabel(d.date) : ' (출발 전)') + '</option>';
      }).join('') + '</select></div>';

    html += '<div class="form-row"><label class="fl">금액</label>' +
      '<div class="money-in"><input class="input" id="f_amount" inputmode="decimal" placeholder="0" value="' +
        (item ? item.amount : '') + '"><span class="cur" id="f_cur_label">' + Core.curInfo(cur).symbol + '</span></div>' +
      '<div class="input-row mt8">' +
        '<select class="input" id="f_currency" style="flex:1.1">' + Core.CURRENCIES.map(function (c) {
          return '<option value="' + c.code + '"' + (c.code === cur ? ' selected' : '') + '>' + c.code + ' ' + c.symbol + '</option>';
        }).join('') + '</select>' +
        '<div style="flex:1.4" id="rate-wrap"><input class="input" id="f_rate" inputmode="decimal" placeholder="환율" value="' +
          (cur === 'KRW' ? '' : rate) + '"' + (cur === 'KRW' ? ' disabled' : '') + '></div>' +
      '</div>' +
      '<div class="rate-line"><span class="tiny muted" id="rate-status">' + (cur === 'KRW' ? '원화로 기록돼요' : '1 ' + cur + ' = ' + rate + '원') + '</span>' +
        '<button type="button" class="btn xs btn-ghost" data-action="refresh-rate">' + (TL.UI.icon ? '자동 환율' : '환율') + '</button></div>' +
      '<div class="hintline" id="f_preview">' + (cur === 'KRW' ? '원화로 기록돼요' : '1 ' + cur + ' = ' + rate + '원 · 환율은 직접 고칠 수 있어요') + '</div>' +
    '</div>';

    html += '<div class="form-row"><label class="fl">카테고리</label><div class="opt-chips" id="cat-chips">' +
      Core.EXP_CATS.map(function (c) {
        return '<button class="opt' + ((item ? item.category : 'food') === c.key ? ' active' : '') + '" data-action="pick-exp-cat" data-cat="' + c.key + '">' +
          UI.icon(c.icon, 15) + c.label + '</button>';
      }).join('') + '</div></div>';

    html += '<div class="form-row"><label class="fl" for="f_title">내용</label>' +
      '<div class="input-x-wrap">' +
        '<input class="input" id="f_title" autocomplete="off" maxlength="50" placeholder="' +
          UI.esc(fromSched ? '무엇을 샀는지 입력 (비워 두면 ‘' + prefill.place + '’)' : '무엇을 샀는지 입력 (예: 점심 식사, 기념품)') +
          '" value="' + UI.esc(item ? item.title : (fromSched ? '' : (prefill.title || ''))) + '">' +
        /* v49: 한 번 누르면 내용을 싹 지우고 다시 입력할 수 있는 × 버튼 (비어 있으면 숨김) */
        '<button type="button" class="input-x" id="f_title_clear" data-action="clear-exp-title" aria-label="내용 지우기"' +
          ((item ? item.title : (fromSched ? '' : (prefill.title || ''))) ? '' : ' hidden') + '>' + UI.icon('close', 14) + '</button>' +
      '</div>' +
      (fromSched
        ? '<div class="hintline">일정에서 열었어요 · 내용을 비워 두면 ‘' + UI.esc(prefill.place) + '’로 저장하고, 위치는 메모에 넣어 뒀어요.</div>'
        : (prefill.title && !item ? '<div class="hintline">일정에서 열어 제목·날짜를 채웠어요. 금액만 넣으면 돼요.</div>' : '')) + '</div>';

    /* v49: 결제수단 — 카드 / 상품권 / 계좌이체 / 기타. 고른 칩을 다시 누르면 해제(미지정) */
    html += '<div class="form-row"><label class="fl">결제수단 <span style="font-weight:500">(선택)</span></label>' +
      '<div class="opt-chips" id="method-chips">' +
      Core.PAY_METHODS.filter(function (m) { return !!m.key; }).map(function (m) {
        return '<button type="button" class="opt' + (dlg.method === m.key ? ' active' : '') + '" data-action="pick-pay-method" data-method="' + m.key + '">' + UI.esc(m.label) + '</button>';
      }).join('') + '</div></div>';

    html += '<div class="form-row"><label class="fl">결제한 사람</label><div class="members-pick" id="payer-pick">' +
      members.map(function (m) {
        return '<button class="mpick' + (m.id === dlg.payerId ? ' active' : '') + '" data-action="pick-payer" data-id="' + UI.esc(m.id) + '">' +
          UI.avatar(m.name) + UI.esc(m.name) + (m.id === me ? '<span class="me-tag">나</span>' : '') + '</button>';
      }).join('') + '</div></div>';

    html += '<div class="form-row"><label class="fl row between" style="display:flex">' +
      '<span>함께 쓴 사람</span>' +
      '<span class="row gap6"><button class="btn xs btn-ghost" data-action="shared-all">전체</button>' +
      '<button class="btn xs btn-ghost" data-action="shared-none">해제</button></span></label>' +
      '<div class="members-pick" id="shared-pick">' +
      members.map(function (m) {
        return '<button class="mpick' + (dlg.sharedWith.indexOf(m.id) >= 0 ? ' active' : '') + '" data-action="pick-shared" data-id="' + UI.esc(m.id) + '">' +
          UI.avatar(m.name) + UI.esc(m.name) + '<span class="ck">' + UI.icon('check', 11) + '</span></button>';
      }).join('') + '</div>' +
      '<div class="hintline">선택한 사람에게 1/N로 나눠요. 아무도 없으면 전원에게 나눠요.</div></div>';

    html += '<div class="card flat" style="border:1px solid var(--line);padding:2px 13px;margin-bottom:12px">' +
      '<div class="switch-row"><span class="tx"><b>나만 보기</b><span>정산에서 빼고 내 지출로만 기록</span></span>' +
      '<button class="switch' + (dlg.private ? ' on' : '') + '" data-action="toggle-private" aria-label="나만 보기"></button></div></div>';

    html += '<div class="card flat' + (cur === 'KRW' ? ' hide' : '') + '" id="charged-block" style="border:1px solid var(--line);padding:2px 13px;margin-bottom:12px">' +
      '<div class="switch-row"><span class="tx"><b>카드 실청구액으로 덮어쓰기</b><span>실제 청구된 원화 금액으로 합계·정산을 계산해요</span></span>' +
      '<button class="switch' + (dlg.chargedOn ? ' on' : '') + '" data-action="toggle-charged" aria-label="카드 실청구액 사용"></button></div>' +
      '<div id="charged-wrap" class="charged-wrap' + (dlg.chargedOn ? '' : ' hide') + '">' +
        '<div class="money-in"><input class="input" id="f_charged" inputmode="numeric" placeholder="예: 36500" value="' +
          (item && item.chargedKRW ? item.chargedKRW : '') + '"><span class="cur">원</span></div>' +
        '<div class="hintline">외화 금액·통화는 그대로 남고, 합계와 정산만 실청구액 기준이 돼요.</div>' +
      '</div></div>';

    html += '<div class="form-row"><label class="fl">메모 <span style="font-weight:500">(선택)</span></label>' +
      '<input class="input" id="f_memo" placeholder="예: 3명 세트" maxlength="100" value="' +
        UI.esc(item ? (item.memo || '') : (prefill.memo || '')) + '">' +
      (fromSched && prefill.memo ? '<div class="hintline">일정의 위치 정보를 메모에 미리 넣었어요 · 필요 없으면 지워도 돼요.</div>' : '') + '</div>';

    html += '<div class="sheet-foot">' +
      (item ? '<button class="btn btn-danger" data-action="del-expense" data-id="' + UI.esc(item.id) + '">삭제</button>' : '') +
      '<button class="btn btn-primary" data-action="save-expense">' + (item ? '저장' : '추가') + '</button></div>';
    open(html, item ? '지출 수정' : '지출 추가');
    updateExpensePreview();
    if (!item && cur !== 'KRW') applyAutoRate(cur, false);
  };

  function updateExpensePreview() {
    var amountEl = document.getElementById('f_amount');
    var curEl = document.getElementById('f_currency');
    var rateEl = document.getElementById('f_rate');
    var prev = document.getElementById('f_preview');
    var lab = document.getElementById('f_cur_label');
    var rw = document.getElementById('rate-wrap');
    var chargedBlock = document.getElementById('charged-block');
    if (!amountEl || !curEl) return;
    var cur = curEl.value;
    if (lab) lab.textContent = Core.curInfo(cur).symbol;
    if (rw) rw.style.opacity = cur === 'KRW' ? '.45' : '1';
    if (rateEl) rateEl.disabled = cur === 'KRW';
    if (chargedBlock) chargedBlock.classList.toggle('hide', cur === 'KRW');
    var amt = Core.num(amountEl.value, 0);
    if (!prev) return;
    if (cur === 'KRW') { prev.textContent = '원화로 기록돼요'; return; }
    var rate = Core.num(rateEl && rateEl.value, 0) || Store.tripRate(tripOf(), cur);
    var charged = dlg.chargedOn ? Core.num((document.getElementById('f_charged') || {}).value, 0) : 0;
    if (charged > 0) {
      prev.innerHTML = '1 ' + cur + ' = ' + Core.fmt(rate, 2) + '원 · 추정 <s>' + Core.won(Core.toKRW(amt, cur, null, rate)) + '</s> → <b>실청구 ' + Core.won(charged) + '</b>으로 정산';
    } else {
      prev.innerHTML = '1 ' + cur + ' = ' + Core.fmt(rate, 2) + '원 · 환산 <b>' + Core.won(Core.toKRW(amt, cur, null, rate)) + '</b>';
    }
  }
  D.updateExpensePreview = updateExpensePreview;
  D.autoRate = applyAutoRate;

  D.markRateManual = function () { if (dlg) dlg.rateManual = true; };
  D.resetRateManual = function () { if (dlg) dlg.rateManual = false; };
  A['refresh-rate'] = function () {
    if (dlg) dlg.rateManual = false;
    fetchRates(UI.val('f_currency'));
  };
  A['toggle-charged'] = function (el) {
    dlg.chargedOn = !dlg.chargedOn;
    el.classList.toggle('on', dlg.chargedOn);
    var w = document.getElementById('charged-wrap');
    if (w) w.classList.toggle('hide', !dlg.chargedOn);
    if (dlg.chargedOn) {
      var i = document.getElementById('f_charged');
      if (i) setTimeout(function () { i.focus(); }, 40);
    }
    updateExpensePreview();
  };
  A['pick-exp-cat'] = function (el) {
    UI.$$('#cat-chips .opt').forEach(function (b) { b.classList.remove('active'); });
    el.classList.add('active');
  };
  A['pick-payer'] = function (el) {
    dlg.payerId = el.getAttribute('data-id');
    UI.$$('#payer-pick .mpick').forEach(function (b) { b.classList.remove('active'); });
    el.classList.add('active');
  };
  A['pick-shared'] = function (el) {
    var id = el.getAttribute('data-id');
    if (dlg.sharedWith.indexOf(id) >= 0) {
      dlg.sharedWith = dlg.sharedWith.filter(function (x) { return x !== id; });
      el.classList.remove('active');
    } else {
      dlg.sharedWith.push(id);
      el.classList.add('active');
    }
  };
  A['shared-all'] = function () {
    var trip = tripOf();
    dlg.sharedWith = (trip.members || []).map(function (m) { return m.id; });
    UI.$$('#shared-pick .mpick').forEach(function (b) { b.classList.add('active'); });
  };
  A['shared-none'] = function () {
    dlg.sharedWith = [];
    UI.$$('#shared-pick .mpick').forEach(function (b) { b.classList.remove('active'); });
  };
  A['toggle-private'] = function (el) {
    dlg.private = !dlg.private;
    el.classList.toggle('on', dlg.private);
  };

  /* v49: 결제수단 칩 — 한 번 더 누르면 해제(미지정) */
  A['pick-pay-method'] = function (el) {
    if (!dlg || dlg.kind !== 'expense') return;
    var m = el && el.getAttribute ? (el.getAttribute('data-method') || '') : '';
    if (m && !Core.payMethod(m).key) m = '';
    if (m && dlg.method === m) m = '';
    dlg.method = m;
    UI.$$('#method-chips .opt').forEach(function (b) {
      b.classList.toggle('active', (b.getAttribute('data-method') || '') === m);
    });
  };

  /** v49: 내용 입력칸의 × — 한 번에 지우고 바로 다시 입력할 수 있게 포커스를 input에 둔다 */
  A['clear-exp-title'] = function () {
    var inp = document.getElementById('f_title');
    if (inp) {
      inp.value = '';
      try { if (inp.focus) inp.focus(); } catch (e) {}
    }
    D.syncTitleClear();
  };
  /** v49: 내용이 비어 있으면 × 버튼을 숨긴다 (지출 시트에서만) */
  D.syncTitleClear = function () {
    if (!dlg || dlg.kind !== 'expense') return;
    var inp = document.getElementById('f_title');
    var btn = document.getElementById('f_title_clear');
    if (!btn) return;
    btn.hidden = !(inp && String(inp.value || '').length);
  };

  A['save-expense'] = function () {
    if (!UI.requireLogin('로그인하면 지출을 기록할 수 있어요')) return;
    var trip = tripOf() || TL.App.currentTrip();
    if (!trip) { UI.toast('여행 정보를 찾을 수 없어요'); return; }
    var amount = Core.num(UI.val('f_amount'), 0);
    if (!(amount > 0)) { UI.toast('금액을 입력해 주세요'); return; }
    var currency = UI.val('f_currency') || 'KRW';
    var rate = currency === 'KRW' ? 1 : (Core.num(UI.val('f_rate'), 0) || Store.tripRate(trip, currency));
    var catEl = UI.$('#cat-chips .opt.active');
    var category = catEl ? catEl.getAttribute('data-cat') : 'etc';
    /* v49: 내용이 비어 있으면 — 일정에서 연 새 지출은 장소명, 기존 지출 수정은 원래 내용, 그밖에는 카테고리 이름 */
    var typedTitle = UI.val('f_title').trim();
    var title = typedTitle || dlg.placeFallback || dlg.itemTitle || Core.expCat(category).label;
    var members = trip.members || [];
    var shared = dlg.sharedWith.filter(function (id) { return members.some(function (m) { return m.id === id; }); });
    if (!dlg.private && !shared.length) shared = members.map(function (m) { return m.id; });
    var charged = 0;
    if (dlg.chargedOn && currency !== 'KRW') charged = Math.round(Core.num(UI.val('f_charged'), 0));
    var payload = {
      dayKey: UI.val('f_day') || 'prep',
      amount: amount,
      currency: currency,
      rate: rate,
      chargedKRW: charged > 0 ? charged : 0,
      category: category,
      title: title,
      payerId: dlg.payerId || (members[0] && members[0].id) || '',
      sharedWith: shared,
      private: !!dlg.private,
      method: dlg.method || '',
      schedId: dlg.schedId || '',
      memo: UI.val('f_memo').trim()
    };
    var out = dlg.id ? Store.update(trip.id, 'expenses', dlg.id, payload) : Store.add(trip.id, 'expenses', payload);
    if (!out) {
      /* v37: 저장에 실패하면 시트를 닫지 않고 이유를 알린다 (금액·메모를 다시 쓰지 않게) */
      var deny = Store.takeError();
      if (deny === 'login') { UI.requireLogin('로그인하면 지출을 기록할 수 있어요'); return; }
      UI.toast('지출을 저장하지 못했어요 · ' + denyText(deny), 3200);
      return;
    }
    UI.close();
    if (charged > 0) UI.toast((dlg.id ? '수정했어요' : '지출을 기록했어요') + ' · 실청구 ' + Core.won(charged) + ' 기준', 2800);
    else UI.toast(dlg.id ? '수정했어요' : '지출을 기록했어요');
  };

  /** v37: 지출 수정 시트의 삭제 버튼 — 핸들러가 없어 눌러도 아무 일이 없었다 */
  A['del-expense'] = function (el) {
    if (!UI.requireLogin('로그인하면 지출을 삭제할 수 있어요')) return;
    var trip = tripOf() || TL.App.currentTrip();
    var id = (el && el.getAttribute && el.getAttribute('data-id')) || (dlg && dlg.id);
    if (!trip || !id) return;
    var item = null;
    ((trip.data && trip.data.expenses) || []).forEach(function (e) { if (e.id === id) item = e; });
    if (!confirm((item && item.title ? '“' + item.title + '” ' : '이 ') + '지출을 삭제할까요?')) return;
    var gone = Store.remove(trip.id, 'expenses', id);
    if (!gone) { UI.toast('지출을 삭제하지 못했어요 · ' + denyText(Store.takeError()), 3200); return; }
    UI.close();
    UI.toast('지출을 삭제했어요');
  };

  /* ======================================= v22: 가계부 실시간 환율 · 정산 복사 */
  var ratesUI = { busy: false };

  function fxSummary(trip) {
    var list = ((trip.data && trip.data.expenses) || []).filter(function (e) {
      return e.currency && e.currency !== 'KRW' && !(Number(e.chargedKRW) > 0);
    });
    var before = 0, after = 0;
    list.forEach(function (e) {
      before += Core.expenseKRW(e, trip);
      after += Core.toKRW(e.amount, e.currency, trip.rates, Store.tripRate(trip, e.currency));
    });
    return { count: list.length, before: before, after: after };
  }

  /** '🔄 실시간 환율 새로고침' — 이 여행의 기본 환율을 최신값으로 바꾼다 */
  A['refresh-rates'] = function () {
    var trip = TL.App.currentTrip();
    if (!trip) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      UI.toast('오프라인이라 환율을 새로고침할 수 없어요 · 연결되면 다시 눌러 주세요', 3200);
      return;
    }
    if (ratesUI.busy) { UI.toast('환율을 불러오는 중이에요'); return; }
    ratesUI.busy = true;
    var btn = document.getElementById('rate-refresh');
    if (btn) { btn.disabled = true; btn.textContent = '환율 불러오는 중…'; }
    Store.fetchRates().then(function (rates) {
      ratesUI.busy = false;
      var saved = Store.applyRates(trip.id, rates);
      TL.App.render();
      if (saved && saved.count) {
        UI.toast('최신 환율로 바꿨어요 · ' + Core.stampLabel(Store.rateCache().fetchedAt) + ' · 기존 지출은 그대로예요', 3200);
      } else if (saved) {
        UI.toast('환율을 받았어요 · 이 여행은 아직 외화 지출이 없어요', 2800);
      } else {
        UI.toast('환율은 받았지만 이 여행에 저장하지 못했어요', 3000);
      }
    }).catch(function (e) {
      ratesUI.busy = false;
      TL.App.render();
      UI.toast('환율 새로고침 실패 · ' + ((e && e.message) || '잠시 뒤 다시 시도해 주세요'), 3400);
    });
  };

  /** 기존 외화 지출에 최신 환율을 일괄 적용하기 전에 무엇이 바뀌는지 보여 준다 */
  A['apply-rates-expenses'] = function () {
    var trip = TL.App.currentTrip();
    if (!trip) return;
    var sum = fxSummary(trip);
    if (!sum.count) { UI.toast('최신 환율을 적용할 외화 지출이 없어요 · 카드 실청구액이 있는 지출은 그대로 둬요'); return; }
    dlg = { kind: 'rates-apply', trip: trip, id: null };
    D.trip = trip;
    var diff = sum.after - sum.before;
    var diffTxt = diff === 0 ? '차이 없음' : (diff > 0 ? '+' : '-') + Core.fmt(Math.abs(diff)) + '원';
    var html = '<div class="note">이 여행의 기본 환율을 <b>이미 기록한 외화 지출 ' + sum.count + '건</b>에도 적용할까요?<br>' +
      '각 지출에 저장된 환율(입력 당시 값)을 지금 환율로 바꾸고, 원화 합계·정산이 다시 계산돼요.</div>' +
      '<div class="card flat" style="border:1px solid var(--line);padding:2px 14px">' +
        '<div class="kv"><span class="k">적용 전 합계</span><span class="v">' + Core.won(sum.before) + '</span></div>' +
        '<div class="kv"><span class="k">적용 후 합계</span><span class="v">' + Core.won(sum.after) + '</span></div>' +
        '<div class="kv"><span class="k">차이</span><span class="v">' + diffTxt + '</span></div>' +
      '</div>' +
      '<div class="hintline">카드 실청구액이 있는 지출은 실제 청구 금액이라 건드리지 않아요. 나중에 되돌리려면 각 지출의 환율을 직접 고쳐 주세요.</div>' +
      '<div class="sheet-foot"><button class="btn btn-ghost" data-action="close-modal">취소</button>' +
      '<button class="btn btn-primary" data-action="apply-rates-confirm">' + sum.count + '건에 적용</button></div>';
    open(html, '기존 지출에 최신 환율 적용');
  };
  A['apply-rates-confirm'] = function () {
    var trip = (dlg && dlg.trip) || TL.App.currentTrip();
    if (!trip) { UI.close(); return; }
    var r = Store.applyRatesToExpenses(trip.id);
    UI.close();
    if (!r) { UI.toast('적용하지 못했어요 · 잠시 뒤 다시 시도해 주세요'); return; }
    UI.toast(r.count ? r.count + '건의 환율을 최신값으로 바꿨어요' : '바꿀 지출이 없었어요');
  };

  /** 정산 결과를 카톡에 붙여넣을 수 있게 복사한다 (실패하면 직접 복사할 수 있게 보여 준다) */
  D.settleTextSheet = function (text) {
    var html = '<div class="note">자동 복사가 막혀 있어요. 아래 내용을 길게 눌러 전체 선택한 뒤 복사해 카톡에 붙여넣어 주세요.</div>' +
      '<textarea class="input" id="settle-text" readonly style="min-height:190px;font-size:13px;line-height:1.6">' + UI.esc(text) + '</textarea>' +
      '<div class="sheet-foot"><button class="btn btn-primary" data-action="close-modal">닫기</button></div>';
    open(html, '정산 복사');
    var ta = document.getElementById('settle-text');
    if (ta) { try { ta.focus(); ta.select(); } catch (e) {} }
  };
  A['copy-settle'] = function () {
    var trip = TL.App.currentTrip();
    if (!trip) return;
    var text = Core.settleText(trip, trip.data);
    UI.copyAsync(text).then(function (ok) {
      if (ok) UI.toast('정산 내역을 복사했어요 · 카톡에 붙여넣으세요', 2400);
      else D.settleTextSheet(text);
    });
  };

  /* ==================================== v27: 일정 카드 → 이 일정 지출 적기 */
  A['exp-from-sched'] = function (el) {
    var trip = TL.App.currentTrip();
    if (!trip) return;
    var id = el && el.getAttribute ? el.getAttribute('data-id') : '';
    var it = ((trip.data && trip.data.schedules) || []).filter(function (s) { return s.id === id; })[0];
    if (!it) { UI.toast('일정을 찾을 수 없어요'); return; }
    if (!UI.requireLogin('로그인하면 지출을 기록할 수 있어요')) return;
    /* v49: 장소명은 메모(위치 정보)로 보내고 내용은 비워 둔다 — 비워 두고 저장하면 내용에 장소명이 들어간다 */
    var place = String(it.placeName || it.place || it.title || '').trim();
    var addr = String(it.address || '').trim();
    var parts = [];
    [place, addr].forEach(function (x) { if (x && parts.indexOf(x) < 0) parts.push(x); });
    D.expense(trip, null, { dayKey: it.dayKey, fromSchedule: true, place: place, memo: parts.join(' · ').slice(0, 100), schedId: it.id });
  };

  /* ================================== v50: 일정 카드 지출 배지 → 그 일정의 지출 보기
     · 1건이면 그 지출 수정 시트를 바로 연다 (옛 지출은 저장할 때 schedId 를 붙여 명시 연결로 바꾼다)
     · 2건 이상이면 가계부 탭으로 가서 그 Day 지출만 보고 지출 내역으로 스크롤한다 */
  A['sched-exp'] = function (el) {
    var trip = TL.App.currentTrip();
    if (!trip) return;
    var id = el && el.getAttribute ? el.getAttribute('data-id') : '';
    var it = ((trip.data && trip.data.schedules) || []).filter(function (s) { return s.id === id; })[0];
    if (!it) { UI.toast('일정을 찾을 수 없어요'); return; }
    var linked = (Core.linkedExpensesBySchedule(trip)[id] || []);
    if (!linked.length) { UI.toast('이 일정에 연결된 지출이 없어요', 1800); return; }
    if (linked.length === 1) {
      if (!UI.requireLogin('로그인하면 지출을 고칠 수 있어요')) return;
      D.expense(trip, linked[0].id, { schedId: it.id });
      return;
    }
    /* 2건 이상: 그 날 지출 필터로 가계부 탭 이동 */
    var schedDay = it.dayKey || 'prep';
    var day = linked.some(function (e) { return (e.dayKey || 'prep') === schedDay; }) ? schedDay : (linked[0].dayKey || 'prep');
    var view = TL.App && TL.App.view;
    if (view) {
      view.mDay = day;
      view.mCat = 'all';
      view.mPayer = 'all';
      view.mKw = '';
    }
    if (TL.App.setTab) TL.App.setTab('money');
    else {
      if (view) view.tab = 'money';
      if (TL.App.render) TL.App.render();
    }
    if (TL.Screens && TL.Screens.scrollToExpenses) TL.Screens.scrollToExpenses();
    UI.toast(Core.dayLabel(trip, day) + ' 지출 내역으로 이동했어요', 2000);
  };

  /* ============================ v27: 전체 일정 한눈에 보기 · 인쇄/PDF 저장 */
  D.overviewHtml = function (trip) {
    if (!trip) return '';
    var days = Core.dayList(trip);
    var out = '<div class="ov-head">' +
      '<h3>' + UI.esc(trip.name) + '</h3>' +
      '<div class="ov-sub">' + UI.esc(Core.rangeLabel(trip.startDate, trip.endDate)) + ' · ' +
        Core.tripDayCount(trip) + '일 · ' + (trip.members || []).length + '명</div>' +
    '</div>';
    var count = 0;
    days.forEach(function (d) {
      var items = Core.sortedSchedules(trip.data, d.key);
      if (!items.length) return;
      count += items.length;
      out += '<div class="ov-day"><div class="ov-day-h"><b>' + UI.esc(d.label) + '</b>' +
        '<span>' + UI.esc(d.date ? Core.isoLabel(d.date) : '출발 전') + ' · ' + items.length + '개</span></div>' +
        items.map(function (it) {
          var cat = Core.schedCat(it.category);
          var sub = [cat.label, it.placeName || it.place || '', it.address || ''].filter(Boolean).join(' · ');
          return '<div class="ov-row' + (it.id ? '" data-id="' + UI.esc(it.id) : '') + '">' +
            '<span class="ov-t">' + (it.time ? UI.esc(it.time) : '미정') + '</span>' +
            '<span class="ov-x"><b>' + UI.esc(it.title) + '</b>' +
              (sub ? '<small>' + UI.esc(sub) + '</small>' : '') +
              (it.memo ? '<i>' + UI.esc(it.memo) + '</i>' : '') +
            '</span></div>';
        }).join('') + '</div>';
    });
    if (!count) out += '<div class="empty-settle">아직 등록한 일정이 없어요.</div>';
    var resv = (trip.data && trip.data.reservations) || [];
    if (resv.length) {
      out += '<div class="ov-day"><div class="ov-day-h"><b>예약</b><span>' + resv.length + '건</span></div>' +
        resv.map(function (r) {
          return '<div class="ov-row"><span class="ov-t">예약</span>' +
            '<span class="ov-x"><b>' + UI.esc(r.title || '예약 메모') + '</b>' +
              '<small>' + UI.esc(String(r.createdAt || '').slice(0, 10)) + (r.count ? ' · 초안 ' + r.count + '개' : '') + '</small>' +
            '</span></div>';
        }).join('') + '</div>';
    }
    if (resv.length || count) {
      out += '<div class="ov-foot">트립로그 · ' + UI.esc(Core.isoLabel(Core.todayISO())) + ' 기준</div>';
    }
    return out;
  };
  D.overview = function (trip) {
    if (!trip) return;
    dlg = { kind: 'overview', trip: trip };
    D.trip = trip;
    var html = '<div class="ov-wrap">' + D.overviewHtml(trip) + '</div>' +
      '<div class="sheet-foot">' +
        '<button class="btn btn-ghost" data-action="close-modal">닫기</button>' +
        '<button class="btn btn-primary" data-action="print-overview">🖨 인쇄 / PDF 저장</button>' +
      '</div>';
    open(html, '전체 일정');
  };
  A['trip-overview'] = function () {
    var trip = TL.App.currentTrip();
    if (trip) D.overview(trip);
  };
  /** 인쇄용 영역(#print-area)에 같은 내용을 넣고 인쇄 창을 연다 — PDF 저장은 인쇄 창에서 */
  A['print-overview'] = function () {
    var trip = (dlg && dlg.kind === 'overview' && dlg.trip) || TL.App.currentTrip();
    if (!trip) return;
    var area = document.getElementById('print-area');
    if (!area) {
      area = document.createElement('div');
      area.id = 'print-area';
      document.body.appendChild(area);
    }
    area.innerHTML = D.overviewHtml(trip);
    try { if (root.print) root.print(); } catch (e) {}
  };

  /* ============================================================ 체크리스트 */
  A['add-check'] = function () {
    if (!UI.requireLogin('로그인하면 준비물을 추가할 수 있어요')) return;
    var trip = TL.App.currentTrip();
    if (!trip) return;
    var el = document.getElementById('chk-new');
    var text = el ? el.value.trim() : '';
    if (!text) { if (el) el.focus(); return; }
    var who = UI.val('chk-who');
    var items = trip.data.checklist || [];
    Store.add(trip.id, 'checklist', {
      text: text, done: false, assigneeId: who || '',
      order: items.length
    });
    if (el) el.value = '';
    UI.refresh();
    setTimeout(function () {
      var again = document.getElementById('chk-new');
      if (again) again.focus();
    }, 30);
  };
  A['toggle-check'] = function (el) {
    var trip = TL.App.currentTrip();
    var id = el.getAttribute('data-id');
    var it = (trip.data.checklist || []).filter(function (x) { return x.id === id; })[0];
    if (!it) return;
    Store.update(trip.id, 'checklist', id, { done: !it.done });
  };
  A['del-check'] = function (el) {
    if (!UI.requireLogin('로그인하면 준비물을 삭제할 수 있어요')) return;
    var trip = TL.App.currentTrip();
    var id = el.getAttribute('data-id');
    if (!trip || !id) return;
    var it = (trip.data.checklist || []).filter(function (x) { return x.id === id; })[0];
    if (!confirm((it && it.text ? '“' + it.text + '” ' : '이 ') + '준비물을 삭제할까요?')) return;
    var gone = Store.remove(trip.id, 'checklist', id);
    if (!gone) { UI.toast('준비물을 삭제하지 못했어요 · ' + denyText(Store.takeError()), 3200); return; }
    UI.toast('삭제했어요');
  };

  /* 준비물 수정 시트 */
  D.checkItem = function (trip, id) {
    var item = null;
    ((trip.data && trip.data.checklist) || []).forEach(function (i) { if (i.id === id) item = i; });
    if (!item) return;
    dlg = { kind: 'check', id: id, trip: trip };
    D.trip = trip;
    var members = trip.members || [];
    var html = '<div class="form-row"><label class="fl">준비물</label>' +
      '<input class="input" id="f_text" maxlength="60" value="' + UI.esc(item.text) + '"></div>' +
      '<div class="form-row"><label class="fl">담당자</label><select class="input" id="f_who">' +
      '<option value=""' + (!item.assigneeId ? ' selected' : '') + '>지정 안 함</option>' +
      members.map(function (m) {
        return '<option value="' + UI.esc(m.id) + '"' + (m.id === item.assigneeId ? ' selected' : '') + '>' + UI.esc(m.name) + '</option>';
      }).join('') + '</select></div>' +
      '<div class="sheet-foot">' +
      '<button class="btn btn-danger" data-action="del-check-edit">삭제</button>' +
      '<button class="btn btn-primary" data-action="save-check">저장</button></div>';
    open(html, '준비물 수정');
  };

  A['edit-check'] = function (el) {
    var trip = TL.App.currentTrip();
    if (trip) D.checkItem(trip, el.getAttribute('data-id'));
  };
  A['save-check'] = function () {
    if (!UI.requireLogin('로그인하면 준비물을 고칠 수 있어요')) return;
    var trip = tripOf() || TL.App.currentTrip();
    if (!trip || !dlg.id) return;
    var text = UI.val('f_text').trim();
    if (!text) { UI.toast('준비물을 입력해 주세요'); return; }
    var saved = Store.update(trip.id, 'checklist', dlg.id, { text: text, assigneeId: UI.val('f_who') || '' });
    if (!saved) { UI.toast('준비물을 저장하지 못했어요 · ' + denyText(Store.takeError()), 3200); return; }
    UI.close();
    UI.toast('저장했어요');
  };
  A['del-check-edit'] = function () {
    var trip = tripOf() || TL.App.currentTrip();
    if (!trip || !dlg.id) return;
    if (!confirm('이 준비물을 삭제할까요?')) return;
    var goneEdit = Store.remove(trip.id, 'checklist', dlg.id);
    if (!goneEdit) { UI.toast('준비물을 삭제하지 못했어요 · ' + denyText(Store.takeError()), 3200); return; }
    UI.close();
  };
  /** v33: 국내여행/해외여행 기본 준비물을 한 번에 불러온다 (이미 있는 항목은 중복 추가하지 않는다) */
  A['load-template'] = function (el) {
    var trip = TL.App.currentTrip();
    if (!trip) return;
    var kind = el && el.getAttribute && el.getAttribute('data-kind') === 'domestic' ? 'domestic' : 'abroad';
    var list = (TL.Screens.checkTemplateOf ? TL.Screens.checkTemplateOf(kind) : TL.Screens.DEFAULT_CHECKLIST) || [];
    var have = {};
    (trip.data.checklist || []).forEach(function (i) { have[String(i.text || '').trim().toLowerCase()] = 1; });
    var n = (trip.data.checklist || []).length;
    var added = 0;
    list.forEach(function (text) {
      var k = String(text).trim().toLowerCase();
      if (!k || have[k]) return;
      have[k] = 1;
      Store.add(trip.id, 'checklist', { text: text, done: false, assigneeId: '', order: n + added });
      added++;
    });
    var label = TL.Screens.checkTemplateLabel ? TL.Screens.checkTemplateLabel(kind) : '기본';
    UI.toast(added ? label + ' 준비물 ' + added + '개를 추가했어요' : label + ' 준비물은 이미 다 있어요');
  };
  A['clear-done'] = function () {
    var trip = TL.App.currentTrip();
    if (!trip) return;
    var done = (trip.data.checklist || []).filter(function (i) { return i.done; });
    if (!done.length) { UI.toast('완료한 항목이 없어요'); return; }
    if (!confirm('완료한 ' + done.length + '개 항목을 지울까요?')) return;
    done.forEach(function (i) { Store.remove(trip.id, 'checklist', i.id); });
    UI.toast('정리했어요');
  };

  /* ------------------------------------------------- v33: 목표 예산 시트 */
  D.budget = function (trip) {
    var b = Core.budgetStatus(trip, trip.data);
    dlg = { kind: 'budget', trip: trip };
    D.trip = trip;
    var html = '<div class="note">목표 금액을 넣으면 <b>공동 지출(정산 포함)</b>과 비교해 진행률을 보여 주고, 80%·100%에 닿으면 가계부 위에 알려 드려요. <b>나만 보기(정산제외)</b> 지출은 예산에 넣지 않아요.</div>' +
      '<div class="form-row mt12"><label class="fl">목표 예산 (원)</label>' +
        '<input class="input" id="f_budget" type="number" min="0" step="10000" inputmode="numeric" placeholder="예: 1500000" value="' + (b.budget || '') + '">' +
        '<div class="chips-tiny" style="margin-top:8px">' + [300000, 500000, 1000000, 2000000].map(function (v) {
          return '<button type="button" class="chip" data-action="budget-preset" data-v="' + v + '">' + Core.fmt(v / 10000) + '만원</button>';
        }).join('') + '</div>' +
        '<div class="hintline">지금까지 <b>공동 지출</b>은 ' + Core.won(b.spent) + '이에요.' + (Number(b.personal) > 0 ? ' 나만 보기 ' + Core.won(b.personal) + '은(는) 빼고 세요.' : '') + '</div></div>' +
      '<div class="sheet-foot">' +
        (b.budget ? '<button class="btn btn-ghost" data-action="clear-budget">목표 지우기</button>' : '') +
        '<button class="btn btn-primary" data-action="save-budget">저장</button></div>';
    open(html, '목표 예산');
  };
  A['set-budget'] = function () {
    var trip = TL.App.currentTrip();
    if (!trip) return;
    if (!UI.requireLogin('로그인하면 목표 예산을 정할 수 있어요')) return;
    D.budget(trip);
  };
  A['budget-preset'] = function (el) {
    var v = Number(el.getAttribute('data-v'));
    var input = document.getElementById('f_budget');
    if (input && v > 0) input.value = String(v);
  };
  /* ======================================= v41: 화면 성향 모드 (#15)
     세 질문(10초) → 네 가지 화면 모드. 어느 쪽이든 이 기기에만 저장한다. */
  var modeDlg = { trip: null, ans: {} };
  D.modeOpen = function (trip) {
    var t = trip || TL.App.currentTrip();
    if (!t) return;
    modeDlg.trip = t;
    modeDlg.ans = Core.answersRead(root.localStorage, t.id);
    D.modeRender();
  };
  D.modeRender = function () {
    var t = modeDlg.trip;
    if (!t) return;
    var cur = Core.modeRead(root.localStorage, t.id);
    var html = '<div class="note">세 가지만 고르면 <b>내 화면</b>을 바꿔 드려요. 10초면 끝나고, 언제든 다시 하거나 건너뛰어도 돼요. ' +
        '고른 모드는 <b>이 기기에만</b> 저장되어 일행 화면은 그대로예요.</div>' +
      '<div class="section-title mt12"><h2>성향 질문 3개</h2><span class="hint">' + Core.answersCount(modeDlg.ans) + '/3 고름</span></div>' +
      UI.modeQuestionsHtml(modeDlg.ans) +
      '<div class="mode-or"><span>또는 직접 고르기</span></div>' +
      UI.modeListHtml(cur) +
      '<div class="hintline">지금 화면: <b>' + UI.esc(Core.modeInfo(cur).label) + '</b> · 일행·다른 기기에는 영향이 없어요.</div>' +
      '<button type="button" class="btn btn-ghost mt12" data-action="close-modal" style="width:100%">그대로 두기</button>';
    open(html, '화면 성향');
  };
  /** 답 하나 고르기 — 시트를 다시 그려 고른 표시와 예상 모드를 보여 준다 */
  A['mode-answer'] = function (el) {
    var q = String(el.getAttribute('data-q') || '');
    var v = String(el.getAttribute('data-v') || '');
    if (!q || (v !== 'A' && v !== 'B')) return;
    var next = Core.answersClean(modeDlg.ans);
    next[q] = v;
    modeDlg.ans = next;
    D.modeRender();
  };
  /** 세 답으로 모드 정하기 */
  A['mode-answers-apply'] = function () {
    var t = TL.App.currentTrip() || modeDlg.trip;
    if (!t) return;
    if (Core.answersCount(modeDlg.ans) < Core.STYLE_QUESTIONS.length) {
      UI.toast('세 질문에 하나씩 골라 주세요', 2200);
      return;
    }
    var key = Core.modeFromAnswers(modeDlg.ans);
    Core.answersWrite(root.localStorage, t.id, modeDlg.ans);
    Core.modeWrite(root.localStorage, t.id, key);
    UI.close();
    if (TL.App && TL.App.render) TL.App.render();
    UI.toast('화면을 \'' + Core.modeInfo(key).label + '\'으로 바꿨어요 · 언제든 다시 바꿀 수 있어요', 2800);
  };
  /** 네 모드 중 하나를 바로 고르기 (즉시 전환) */
  A['mode-set'] = function (el) {
    var t = TL.App.currentTrip() || modeDlg.trip;
    if (!t) return;
    var key = Core.modeKeyOf(el.getAttribute('data-mode'));
    Core.modeWrite(root.localStorage, t.id, key);
    UI.close();
    if (TL.App && TL.App.render) TL.App.render();
    UI.toast(key === 'balance'
      ? '화면을 기본으로 되돌렸어요'
      : '화면을 \'' + Core.modeInfo(key).label + '\'으로 바꿨어요 · 이 기기에만 저장돼요', 2800);
  };
  A['open-mode'] = function () { D.modeOpen(TL.App.currentTrip()); };

  A['save-budget'] = function () {
    var trip = tripOf() || TL.App.currentTrip();
    if (!trip) return;
    var v = Math.max(0, Math.round(Number(String(UI.val('f_budget')).replace(/[^\d]/g, '')) || 0));
    var savedBudget = Store.updateTrip(trip.id, { budgetKRW: v });
    if (!savedBudget) { UI.toast('목표 예산을 저장하지 못했어요 · ' + denyText(Store.takeError()), 3200); return; }
    UI.close();
    UI.toast(v ? '목표 예산을 ' + Core.won(v) + '으로 정했어요' : '목표 예산을 지웠어요');
  };
  A['clear-budget'] = function () {
    var trip = tripOf() || TL.App.currentTrip();
    if (!trip) return;
    var cleared = Store.updateTrip(trip.id, { budgetKRW: 0 });
    if (!cleared) { UI.toast('목표 예산을 지우지 못했어요 · ' + denyText(Store.takeError()), 3200); return; }
    UI.close();
    UI.toast('목표 예산을 지웠어요');
  };

  /* ============================================================== 계정 */
  function authMsg(text, kind) {
    var el = document.getElementById('auth-msg');
    if (!el) { if (text && kind === 'err') UI.toast(text, 3200); return; }
    el.textContent = text || '';
    el.className = 'auth-msg' + (kind ? ' ' + kind : '');
  }
  function validEmail(v) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v || '').trim()); }
  function afterSignIn() {
    UI.close();
    if (TL.App && TL.App.render) TL.App.render();
    var name = TL.Auth.displayName();
    UI.toast(name + '님, 로그인했어요 · 여행 목록을 맞추는 중', 2800);
    setTimeout(function () {
      var st = TL.Account ? TL.Account.status() : null;
      if (st && st.localOnly > 0) D.merge();
    }, 1200);
  }

  D.account = function () {
    var signed = !!(TL.Auth && TL.Auth.signedIn());
    var cfg = Store.firebaseConfig();
    var st = TL.Account ? TL.Account.status() : { docCount: 0, localOnly: 0, remoteCount: 0, error: '', syncing: false };
    var html = '';
    if (signed) {
      var name = TL.Auth.displayName();
      var email = TL.Auth.email();
      html += '<div class="acct-card">' + UI.avatar(name, 'lg') +
        '<div class="acct-id"><b>' + UI.esc(name) + '</b><small>' + UI.esc(email || '이메일 없음') + '</small>' +
        (st.syncing ? '<small class="sync-line">동기화 중…</small>' : '<small class="sync-line ok">계정과 연결됨</small>') + '</div></div>';
      html += '<div class="card flat mt12" style="border:1px solid var(--line);padding:2px 14px">' +
        '<div class="kv"><span class="k">계정에 저장된 여행</span><span class="v">' + st.docCount + '개</span></div>' +
        '<div class="kv"><span class="k">이 기기 여행</span><span class="v">' + Store.trips().length + '개' +
          (st.remoteCount ? ' · 공유 ' + st.remoteCount + '개' : '') + '</span></div>' +
        '</div>';
      if (st.error) html += '<div class="auth-msg err">동기화 문제: ' + UI.esc(st.error) + '</div>';
      html += '<div class="btn-row mt12"><button class="btn btn-ghost" data-action="auth-sync">' + UI.icon('swap', 17) +
        (st.syncing ? '동기화 중…' : '지금 동기화') + '</button></div>';
      if (st.localOnly > 0) {
        html += '<div class="note mt12">이 기기에만 있는 여행이 <b>' + st.localOnly + '개</b> 있어요. 계정에 연결하면 다른 기기에서도 열 수 있어요.</div>' +
          '<button class="btn btn-mint mt8" data-action="acct-merge" style="width:100%">' + UI.icon('upload', 17) + '이 기기 여행 계정에 연결</button>';
      }
      html += '<div class="hintline">로그인 상태에서 만든 여행은 다른 기기에서도 열 수 있도록 자동으로 공유 방(초대 코드)이 만들어져 계정에 저장됩니다.</div>';
      html += '<div class="hintline">로그인한 계정 이름은 결제자·정산의 ‘나’ 기본값으로도 쓰여요.</div>';
      html += '<div class="sheet-foot"><button class="btn btn-ghost" data-action="close-modal">닫기</button>' +
        '<button class="btn btn-ghost" data-action="auth-signout">로그아웃</button></div>';
    } else {
      html += '<div class="note">로그인하면 <b>내 여행 목록이 계정에 저장</b>되고, 여행 만들기·참여·일정·지출·준비물 등록을 할 수 있어요. ' +
        '내가 방장이거나 일행으로 등록된 여행만 목록에 보여요.</div>';
      /* v34: 카카오톡·인스타 같은 앱 내장 브라우저는 Google 로그인을 막는다 — 미리 안내하고 앱 주소를 복사하게 한다 */
      var inapp = (TL.Auth && TL.Auth.inAppBrowser) ? TL.Auth.inAppBrowser() : null;
      if (inapp && cfg) {
        var hereUrl = location.origin + location.pathname;
        var chromeUrl = (TL.Auth && TL.Auth.chromeIntentUrl) ? TL.Auth.chromeIntentUrl(hereUrl) : '';
        html += '<div class="note mt12 warn-note"><b>' + UI.esc(inapp.label) + ' 안에서 열렸어요</b><br>' +
          'Google 로그인은 앱 안의 브라우저에서 막혀요. 오른쪽 위 메뉴(⋮·⋯)의 <b>다른 브라우저로 열기</b>로 Chrome·Safari에서 열어 주세요.</div>' +
          '<div class="btn-row"><button class="btn btn-ghost sm" data-action="copy-app-link">' + UI.icon('copy', 16) + '앱 주소 복사</button>' +
          (chromeUrl ? '<a class="btn btn-soft sm" href="' + UI.esc(chromeUrl) + '" style="text-decoration:none">Chrome으로 열기</a>' : '') + '</div>' +
          '<div class="hintline">복사한 주소를 브라우저 주소창에 붙여 넣으면 같은 화면이 열리고, 거기서 로그인하면 돼요.</div>';
      }
      if (!cfg) {
        html += '<div class="note mt12 warn-note">로그인을 쓰려면 먼저 <b>Firebase 연결</b>이 필요해요. 설정은 1분이면 끝나요.</div>' +
          '<div class="btn-row mt12"><button class="btn btn-primary" data-action="open-settings">Firebase 설정 열기</button></div>' +
          '<div class="hintline">Firebase를 연결하고 Authentication에서 Google·이메일 로그인을 켜면 바로 로그인할 수 있어요.</div>';
      } else {
        html += '<button class="btn provider google mt12" data-action="auth-google">' + UI.icon('google', 18) + 'Google로 계속하기</button>';
        html += '<button class="btn btn-link sm" data-action="auth-google-redirect">현재 창에서 Google 로그인 (팝업이 안 열릴 때)</button>';
        html += '<div class="hintline">팝업 창이 빈 화면으로 닫히거나 보안 프로그램이 막는 PC에서는 위 <b>현재 창에서 Google 로그인</b>을 누르세요. 화면이 잠시 이동했다가 돌아오면서 로그인돼요.</div>';
        html += '<div class="or-line"><span>또는 이메일</span></div>';
        html += '<div class="form-row"><label class="fl">이메일</label>' +
          '<input class="input" id="auth_email" type="email" inputmode="email" autocomplete="email" placeholder="you@example.com"></div>';
        html += '<div class="form-row"><label class="fl">비밀번호</label>' +
          '<input class="input" id="auth_pw" type="password" autocomplete="current-password" placeholder="6자 이상"></div>';
        var lastErr = TL.Auth && TL.Auth.lastError ? TL.Auth.lastError() : null;
        html += '<div class="auth-msg' + (lastErr ? ' err' : '') + '" id="auth-msg">' + (lastErr ? UI.esc(lastErr.message) : '') + '</div>';
        html += '<div class="btn-row"><button class="btn btn-ghost" data-action="auth-email">로그인</button>' +
          '<button class="btn btn-primary" data-action="auth-signup">회원가입</button></div>';
        html += '<button class="btn btn-link sm" data-action="auth-reset">비밀번호를 잊었어요</button>';
        html += '<div class="hintline">Firebase 콘솔 › Authentication에서 <b>Google</b>·<b>이메일/비밀번호</b>를 켜고, ' +
          '<b>승인된 도메인</b>에 이 사이트 주소(<b>taijichoi.github.io</b>)가 있어야 로그인돼요.</div>';
        html += '<div class="sheet-foot"><button class="btn btn-ghost" data-action="close-modal">나중에</button></div>';
      }
    }
    open(html, '계정');
  };

  /** 이 기기에만 있는 여행을 계정에 연결할지 묻는 시트 */
  D.merge = function () {
    if (!TL.Account || !TL.Account.signedIn()) return;
    var plan = TL.Account.plan();
    var trips = plan.localOnly.map(function (id) { return Store.trip(id); }).filter(Boolean);
    if (!trips.length) return;
    var html = '<div class="note">이 기기에만 있던 여행 <b>' + trips.length + '개</b>를 계정에 연결할까요? ' +
      '연결하면 다른 기기에서 같은 계정으로 로그인했을 때도 열려요.</div>';
    html += '<div class="merge-list">' + trips.map(function (t) {
      return '<div class="mrow">' + UI.avatar(t.name, 'sm') + '<span class="grow"><b>' + UI.esc(t.name) + '</b>' +
        '<small>' + UI.esc(t.destination || '여행지 없음') + ' · ' + UI.esc(Core.rangeLabel(t.startDate, t.endDate)) + '</small></span></div>';
    }).join('') + '</div>';
    html += '<div class="hintline">로그인 계정에 연결하면 그 여행은 초대 코드로 공유할 수 있는 상태가 돼요.</div>';
    html += '<div class="sheet-foot"><button class="btn btn-ghost" data-action="close-modal">나중에</button>' +
      '<button class="btn btn-primary" data-action="acct-merge">계정에 연결</button></div>';
    open(html, '내 여행 계정에 연결');
  };

  A['open-account'] = function () { D.account(); };
  A['copy-app-link'] = function () {
    UI.copy(location.origin + location.pathname);
    UI.toast('앱 주소를 복사했어요 · Chrome·Safari 주소창에 붙여 넣어 주세요', 3600);
  };
  A['auth-google'] = function () {
    if (!Store.firebaseConfig()) { D.account(); UI.toast('먼저 Firebase를 연결해 주세요', 2600); return; }
    if (!TL.Auth) return;
    authMsg('Google 로그인 창을 여는 중…');
    TL.Auth.signInGoogle().then(function (res) {
      if (res && res.method === 'redirect') { UI.toast('로그인 화면으로 이동해요…', 2400); return; }
      afterSignIn();
    }).catch(function (e) {
      authMsg(TL.Auth.errorText(e), 'err');
    });
  };
  /** 팝업이 막히는 PC를 위한 현재 창 로그인 (signInWithRedirect) */
  A['auth-google-redirect'] = function () {
    if (!Store.firebaseConfig()) { D.account(); UI.toast('먼저 Firebase를 연결해 주세요', 2600); return; }
    if (!TL.Auth) return;
    authMsg('로그인 화면으로 이동하는 중…');
    TL.Auth.signInGoogleRedirect().then(function () {
      UI.toast('Google 로그인 화면으로 이동해요…', 2600);
    }).catch(function (e) {
      authMsg(TL.Auth.errorText(e), 'err');
    });
  };
  A['auth-email'] = function () {
    var email = (UI.val('auth_email') || '').trim();
    var pw = UI.val('auth_pw') || '';
    if (!validEmail(email)) { authMsg('이메일 주소를 확인해 주세요.', 'err'); return; }
    if (!pw) { authMsg('비밀번호를 입력해 주세요.', 'err'); return; }
    authMsg('로그인하는 중…');
    TL.Auth.signInEmail(email, pw).then(afterSignIn).catch(function (e) {
      authMsg(TL.Auth.errorText(e), 'err');
    });
  };
  A['auth-signup'] = function () {
    var email = (UI.val('auth_email') || '').trim();
    var pw = UI.val('auth_pw') || '';
    if (!validEmail(email)) { authMsg('이메일 주소를 확인해 주세요.', 'err'); return; }
    if (String(pw).length < 6) { authMsg('비밀번호는 6자 이상이어야 해요.', 'err'); return; }
    authMsg('계정을 만드는 중…');
    TL.Auth.signUpEmail(email, pw, Core.localPart(email)).then(afterSignIn).catch(function (e) {
      authMsg(TL.Auth.errorText(e), 'err');
    });
  };
  A['auth-reset'] = function () {
    var email = (UI.val('auth_email') || '').trim();
    if (!validEmail(email)) { authMsg('재설정 메일을 받을 이메일을 먼저 입력해 주세요.', 'err'); return; }
    authMsg('재설정 메일을 보내는 중…');
    TL.Auth.resetPassword(email).then(function () {
      authMsg('비밀번호 재설정 메일을 보냈어요. 메일함을 확인해 주세요.', 'ok');
    }).catch(function (e) { authMsg(TL.Auth.errorText(e), 'err'); });
  };
  A['auth-signout'] = function () {
    TL.Auth.signOut().then(function () {
      if (TL.Account) TL.Account.stop();
      UI.close();
      if (TL.App && TL.App.render) TL.App.render();
      UI.toast('로그아웃했어요 · 다시 로그인하면 내 여행이 보여요', 2800);
    }).catch(function (e) { authMsg(TL.Auth.errorText(e), 'err'); });
  };
  A['auth-sync'] = function () {
    if (!TL.Account || !TL.Account.signedIn()) return;
    UI.toast('동기화하는 중…', 1600);
    TL.Account.sync().then(function (r) {
      D.account();
      UI.toast('동기화했어요 · 올림 ' + (r.registered || 0) + ' · 가져옴 ' + (r.pulled || 0), 3000);
    }).catch(function (e) { UI.toast('동기화 실패: ' + (e.message || e), 3200); });
  };
  A['acct-merge'] = function () {
    if (!TL.Account || !TL.Account.signedIn()) return;
    var n = TL.Account.plan().localOnly.length;
    if (!confirm('이 기기의 여행 ' + n + '개를 계정에 연결할까요?\n연결하면 다른 기기에서도 열 수 있어요.')) return;
    UI.toast('계정에 연결하는 중…', 2000);
    TL.Account.mergeLocal().then(function (r) {
      D.account();
      UI.toast(r.merged ? r.merged + '개 여행을 계정에 연결했어요' : '연결할 여행이 없어요', 3000);
    }).catch(function (e) { UI.toast('연결 실패: ' + (e.message || e), 3200); });
  };

  /* ================================================================ 공유 */
  function b64url(str) { return Core.b64urlEncode(str); }
  function shareUrl(trip) {
    var base = location.origin + location.pathname.replace(/[^/]*$/, '');
    var code = Store.inviteCodeOf(trip);            // v28: 지금 유효한 초대 코드 (재발급되면 바뀔다)
    var q = '?trip=' + encodeURIComponent(code);
    // 내 Firebase로 바꾼 경우에만 설정을 링크에 담는다 (기본 프로젝트는 앱에 들어 있어 필요 없음)
    var cfg = Store.customFirebase();
    if (cfg) q += '&cfg=' + b64url(JSON.stringify(cfg));
    return base + q;
  }
  D.shareUrl = shareUrl;

  D.share = function (trip) {
    var html = '';
    if (trip.remoteCode) {
      var url = shareUrl(trip);
      var invite = Store.inviteCodeOf(trip);
      var owner = false;
      try { owner = Core.canManageMembers(trip, TL.Auth && TL.Auth.currentUser ? TL.Auth.currentUser() : null); } catch (e) {}
      html += '<div class="note" style="text-align:center;background:linear-gradient(160deg,#EAF2FF,#E4FAF6);border:0">' +
        '<div class="tiny" style="font-weight:700;color:#2A74DB">초대 코드</div>' +
        '<div class="invite-code">' + UI.esc(invite) + '</div>' +
        '<div class="badge-line" style="justify-content:center"><span class="dot-live"></span>일행과 실시간으로 함께 쓰는 중</div>' +
      '</div>';
      html += '<div class="form-row mt12"><label class="fl">초대 링크</label>' +
        '<div class="share-link" id="share-link">' + UI.esc(url) + '</div></div>';
      html += '<div class="btn-row"><button class="btn btn-ghost" data-action="copy-code" data-code="' + UI.esc(invite) + '">' +
        UI.icon('copy', 18) + '코드 복사</button>' +
        '<button class="btn btn-primary" data-action="share-link">' + UI.icon('share', 18) + '링크 보내기</button></div>';
      html += '<div class="note mt12">링크를 받은 일행은 앱을 설치하지 않아도 브라우저에서 바로 열 수 있어요. ' +
        '필요한 설정이 앱에 들어 있어서 일행은 아무것도 설정하지 않아도 됩니다.</div>';
      html += '<div class="hintline">' + UI.esc(UI.LOGIN_SHARE_RULE) + '</div>';
      html += '<div class="kv mt12"><span class="k">참여 중인 일행</span><span class="v">' +
        (trip.members || []).map(function (m) { return UI.esc(m.name); }).join(' · ') + '</span></div>';
      /* v35: 이메일이 적힌 일행은 메일 앱으로 바로 초대할 수 있다 */
      var mailMembers = (trip.members || []).filter(function (m) { return !!m.email; });
      if (mailMembers.length) {
        html += '<div class="form-row mt12"><label class="fl">이메일로 초대</label>' +
          mailMembers.map(function (m) {
            return '<button type="button" class="btn btn-ghost sm" style="width:100%;margin-bottom:6px" data-action="invite-mail" data-id="' + UI.esc(m.id) + '">' +
              UI.icon('share', 15) + UI.esc(m.name + ' · ' + m.email) + '</button>';
          }).join('') +
          '<div class="hintline">메일 앱이 열리고 초대 링크와 문구가 채워져요 · 보내기 전에 내용를 확인해 주세요.</div></div>';
      }
      html += '<div class="btn-row mt12"><button class="btn btn-ghost" data-action="manage-members">' +
        UI.icon('users', 18) + '일행 관리</button></div>';
      if (owner) {
        html += '<div class="btn-row mt12"><button class="btn btn-ghost" data-action="reissue-code">' +
          UI.icon('swap', 18) + '초대 코드 재발급</button></div>' +
          '<div class="hintline">재발급하면 <b>지금 코드·링크로는 더 이상 들어올 수 없어요</b>. 이미 함께 쓰는 일행은 그대로 이어 쓰고, 새 사람에게는 새 링크를 보내면 돼요.</div>';
      }
      html += '<div class="sheet-foot"><button class="btn btn-ghost" data-action="close-modal">닫기</button></div>';
    } else {
      var cfgOk = !!Store.firebaseConfig();
      html += '<div class="note">지금은 <b>이 기기에만 저장</b>되는 상태예요. 일행과 실시간으로 함께 쓰려면 ' +
        '실시간 공유를 켜면 됩니다. Firebase는 이미 연결되어 있어 따로 설정할 것이 없어요.</div>';
      html += '<div class="hintline">' + UI.esc(UI.LOGIN_SHARE_RULE) + '</div>';
      html += '<div class="card flat mt12" style="border:1px solid var(--line);padding:2px 14px">' +
        '<div class="kv"><span class="k">현재 모드</span><span class="v">로컬 저장</span></div>' +
        '<div class="kv"><span class="k">Firebase</span><span class="v">' +
          (cfgOk ? (Store.isDefaultFirebase() ? '기본 프로젝트 연결됨' : '내 설정 연결됨') : '없음') + '</span></div>' +
      '</div>';
      html += '<div class="btn-row mt12"><button class="btn btn-ghost" data-action="manage-members">' +
        UI.icon('users', 18) + '일행 관리</button></div>';
      html += '<div class="sheet-foot">' +
        '<button class="btn btn-ghost" data-action="open-settings">설정 열기</button>' +
        (cfgOk
          ? '<button class="btn btn-mint" data-action="make-remote">실시간 공유 켜기</button>'
          : '<button class="btn btn-mint" data-action="fb-guide">Firebase 연결하기</button>') +
      '</div>';
    }
    UI.open(html, '일행과 공유');
  };

  A['copy-code'] = function (el) { UI.copy(el.getAttribute('data-code')); };
  /** v28: 방장이 초대 코드를 새로 발급 — 이전 링크는 닫힌다 */
  A['reissue-code'] = function () {
    var trip = TL.App.currentTrip();
    if (!trip || !trip.remoteCode) return;
    if (!Store.signedIn()) { UI.requireLogin('로그인하면 초대 코드를 재발급할 수 있어요'); return; }
    if (!confirm('초대 코드를 새로 발급할까요?\n지금 코드·링크로는 더 이상 들어올 수 없어요. (이미 함께 쓰는 일행은 그대로예요)')) return;
    UI.toast('새 초대 코드를 만드는 중…', 3000);
    Store.reissueInviteCode(trip.id).then(function (res) {
      var t = Store.trip(trip.id) || trip;
      D.share(t);
      UI.toast('새 초대 코드 ' + res.code + ' 발급 · 이전 링크는 닫혔어요', 3800);
    }, function (e) {
      if (e && e.code === 'need-login') { UI.requireLogin('로그인하면 초대 코드를 재발급할 수 있어요'); return; }
      if (e && e.code === 'notowner') { UI.toast('방장만 초대 코드를 재발급할 수 있어요', 3000); return; }
      if (e && e.code === 'nolink') { UI.toast('아직 공유 방이 없어요 · 실시간 공유를 먼저 켜 주세요', 3200); return; }
      UI.toast('재발급하지 못했어요 · ' + ((e && e.message) || '네트워크를 확인해 주세요'), 3400);
    });
  };
  A['share-link'] = function () {
    var trip = TL.App.currentTrip();
    if (!trip) return;
    var url = shareUrl(trip);
    UI.shareText(trip.name + ' 초대', trip.name + ' 같이 쓰자!\n' + url);
  };
  A['make-remote'] = function () {
    var trip = TL.App.currentTrip();
    if (!trip) return;
    if (!UI.requireLogin('로그인하면 일행과 실시간으로 함께 쓸 수 있어요')) return;
    UI.toast('공유 방을 만드는 중…');
    Store.connect(trip.id, { create: true }).then(function () {
      var t = Store.trip(trip.id);
      UI.close();
      D.share(t);
      UI.toast('실시간 공유를 켰어요');
    }).catch(function (e) {
      if (e && e.code === 'need-login') { UI.requireLogin('로그인하면 일행과 실시간으로 함께 쓸 수 있어요'); return; }
      UI.toast('연결 실패: ' + ((e && e.message) || e), 3400);
      if (!UI.modalOpen()) D.share(trip);
    });
  };
  A['fb-guide'] = function () {
    var trip = TL.App.currentTrip();
    D.settings(trip);
  };

  /* ================================================================ 참여 */
  D.join = function () {
    var nick = Store.settings().nickname;
    var html = '';
    html += '<div class="note">일행에게 받은 <b>6자리 초대 코드</b>나 초대 링크를 입력하세요. ' +
      '링크로 열었다면 자동으로 채워집니다.</div>';
    html += '<div class="form-row mt12"><label class="fl">초대 코드</label>' +
      '<input class="input" id="f_code" placeholder="예: 7KD2QM" maxlength="10" autocapitalize="characters" ' +
      'style="text-transform:uppercase;letter-spacing:4px;font-weight:800;text-align:center;font-size:20px"></div>';
    html += '<div class="form-row"><label class="fl">내 이름 (일행에게 보일 이름)</label>' +
      '<input class="input" id="f_nick" placeholder="예: 재원" maxlength="12" value="' + UI.esc(nick) + '"></div>';
    html += '<div class="sheet-foot"><button class="btn btn-ghost" data-action="close-modal">취소</button>' +
      '<button class="btn btn-primary" data-action="do-join">참여하기</button></div>';
    open(html, '초대 코드로 참여');
  };

  A['do-join'] = function () {
    if (!UI.requireLogin('로그인하면 초대 코드로 참여할 수 있어요')) return;
    var code = (UI.val('f_code') || '').trim().toUpperCase();
    var nick = (UI.val('f_nick') || '').trim();
    if (!code) { UI.toast('초대 코드를 입력해 주세요'); return; }
    if (!Store.firebaseConfig()) {
      UI.toast('설정에서 Firebase 정보를 먼저 입력해 주세요');
      D.settings(null);
      return;
    }
    UI.toast('여행을 불러오는 중…');
    Store.joinByCode(code, nick).then(function (trip) {
      UI.close();
      var t = Store.trip(trip.id);
      // v28: 내가 누구인지 정한다 — 확실하면 바로 연결, 아니면 기존 일행 중 선택 시트
      var m = D.afterJoin(t, { name: nick });
      if (m) {
        TL.App.openTrip(trip.id, 'schedule');
        UI.toast('참여했어요 · ' + m.name);
      } else {
        TL.App.goHome();   // 선택 시트가 떠 있다
      }
    }).catch(function (e) {
      var needLogin = e && e.code === 'need-login';
      if (e && (e.code === 'notfound' || e.code === 'revoked' || e.code === 'denied')) {
        UI.close();
        UI.toast(e.code === 'notfound' ? Store.GONE_MESSAGE : Store.REVOKED_MESSAGE, 4000);
        return;
      }
      /* v37: 실패하면 입력한 초대 코드·이름이 남아 있는 시트를 그대로 둔다 */
      UI.toast(needLogin ? '로그인한 뒤 다시 참여해 주세요' : '참여 실패: ' + ((e && e.message) || e), 4000);
      if (!UI.modalOpen()) D.join();
    });
  };

  /* ============================================================== 설정 */
  /** v36: 설정 화면의 연결 상태 문구 — 로그인한 상태라면 '지금 실제 동기화 상태'를 그대로 쓴다 */
  D.fbStatusText = function (trip) {
    var signed = !!(TL.Auth && TL.Auth.signedIn && TL.Auth.signedIn());
    if (!signed) return '연결 테스트 전';
    var st = Store.syncState ? Store.syncState() : { online: true };
    if (st && st.online === false) return '로그인됨 · 오프라인';
    var r = Store.syncReport ? Store.syncReport(trip || TL.App.currentTrip()) : null;
    if (!r) return '로그인됨 · 정상';
    if (r.state === 'live') return '로그인됨 · 정상 (실시간 연결됨)';
    if (r.state === 'pending' || r.state === 'connecting') return '로그인됨 · 연결 확인 중';
    if (r.state === 'failed' || r.state === 'denied') return '로그인됨 · 연결 확인 필요';
    return '로그인됨 · 정상';
  };
  D.settings = function (trip) {
    trip = trip || TL.App.currentTrip();
    var s = Store.settings();
    var cfg = s.firebase;
    var custom = !!s.firebaseCustom;
    var signed = !!(TL.Auth && TL.Auth.signedIn());
    var html = '';
    html += '<div class="form-row"><label class="fl">내 이름 (닉네임)</label>' +
      '<input class="input" id="f_nick" value="' + UI.esc(s.nickname) + '" placeholder="예: 재원" maxlength="12">' +
      '<div class="hintline">결제자를 고를 때 기본값으로 쓰여요.</div>' +
      '<button class="btn btn-ghost sm mt8" data-action="save-nick" style="width:100%">닉네임 저장</button></div>';

    html += '<div class="section-title" style="margin-top:20px"><h2>계정 로그인</h2>' +
      '<span class="pill ' + (signed ? 'mint' : 'gray') + '">' + (signed ? UI.esc(TL.Auth.displayName()) + '님' : '게스트') + '</span></div>';
    html += '<div class="note">Google 또는 이메일로 로그인하면 <b>내 여행 목록이 계정에 저장</b>돼 다른 기기에서도 그대로 열려요. ' +
      UI.esc(UI.LOGIN_RULE) + '</div>';
    if (signed) {
      /* v36: 로그인한 상태에서는 'Firebase에서 로그인 켜기' 안내를 숨기고, 지금 계정과 동기화 상태를 그대로 보여 준다 */
      var meNow = (TL.Auth.currentUser && TL.Auth.currentUser()) || {};
      html += '<div class="card flat mt8" style="border:1px solid var(--line);padding:2px 14px">' +
        '<div class="kv"><span class="k">로그인 계정</span><span class="v" style="max-width:64%;overflow-wrap:anywhere;text-align:right">' +
          UI.esc(meNow.email || meNow.displayName || '로그인됨') + '</span></div>' +
        '<div class="kv"><span class="k">연결 상태</span><span class="v" id="fb-status">' + UI.esc(D.fbStatusText()) + '</span></div>' +
      '</div>';
    }
    html += '<div class="btn-row mt8"><button class="btn btn-ghost sm" data-action="open-account">' +
      UI.icon(signed ? 'users' : 'google', 17) + (signed ? '계정 관리 · 로그아웃' : '로그인 · 계정') + '</button></div>';
    if (!signed) {
      /* 로그인 전에만 보여 주는 안내 — 로그인이 끝난 사람에게 '켜기'를 다시 보여 줄 이유가 없다 */
      html += '<details class="mt12"><summary class="tiny muted" style="cursor:pointer">Firebase에서 로그인 켜기 (Google · 이메일)</summary>' +
        '<div class="note mt8"><b>Authentication 설정 (한 번만)</b><ol>' +
        '<li>Firebase 콘솔 → 왼쪽 <b>Build › Authentication</b> → <b>시작하기</b></li>' +
        '<li><b>Sign-in method</b> 탭 → <b>Google</b> → <b>사용 설정</b> → 프로젝트 지원 이메일 고르고 <b>저장</b></li>' +
        '<li>같은 화면 <b>Email/Password</b> → <b>사용 설정</b> → <b>저장</b></li>' +
        '<li><b>Settings</b> 탭 → <b>승인된 도메인</b>에 <b>taijichoi.github.io</b> 추가(기본 <b>localhost</b>는 그대로)</li>' +
        '<li>Firestore <b>규칙</b>에 아래 로그인 규칙을 넣고 <b>게시</b> (계정별 여행 목록 저장용)</li>' +
        '</ol></div></details>';
    }

    html += '<div class="section-title" style="margin-top:20px"><h2>일행과 실시간 공유</h2>' +
      '<span class="pill ' + (cfg ? 'mint' : 'gray') + '">' + (cfg ? (custom ? '내 설정' : '기본 연결') : '미설정') + '</span></div>';
    html += '<div class="note">여행 데이터는 <b>무료 Firebase Firestore</b>에 저장되어 일행과 실시간으로 함께 쓸 수 있어요. ' +
      (custom
        ? '지금은 <b>내 Firebase 프로젝트</b>에 연결되어 있어요.'
        : '지금은 기본 프로젝트 <b>' + UI.esc((cfg && cfg.projectId) || '') + '</b>이(가) 앱에 들어 있어서, 따로 설정하지 않아도 바로 로그인·실시간 공유를 쓸 수 있어요.') +
      '</div>';

    if (cfg) {
      html += '<div class="card flat mt8" style="border:1px solid var(--line);padding:2px 14px">' +
        '<div class="kv"><span class="k">프로젝트</span><span class="v">' + UI.esc(cfg.projectId || '-') + '</span></div>' +
        '<div class="kv"><span class="k">연결 방식</span><span class="v">' + (custom ? '내 설정' : '기본 내장') + '</span></div>' +
        '<div class="kv"><span class="k">App ID</span><span class="v" style="max-width:62%;overflow-wrap:anywhere;text-align:right">' + UI.esc(cfg.appId || '(없음)') + '</span></div>' +
        '<div class="kv"><span class="k">상태</span><span class="v" id="fb-status">' + UI.esc(D.fbStatusText()) + '</span></div>' +
      '</div>' +
      '<div class="btn-row mt8">' +
        '<button class="btn btn-ghost sm" data-action="test-fb" style="flex:1">연결 테스트</button>' +
        (custom ? '<button class="btn btn-ghost sm" data-action="reset-fb" style="flex:1">기본값으로 되돌리기</button>' : '') +
      '</div>' +
      (custom ? '' : '<div class="hintline">기본 프로젝트는 트립로그 사용자가 함께 쓰는 공유 저장소예요. 내 Firebase로 바꾸면 내 데이터만 따로 관리할 수 있어요.</div>') +
      '<details class="mt12"><summary class="tiny muted" style="cursor:pointer">' + (custom ? '설정 다시 입력하기 / 내 프로젝트 안내' : '내 Firebase 프로젝트로 바꾸기') + '</summary>' +
        '<div class="form-row mt8"><label class="fl">firebaseConfig</label>' +
        '<textarea class="input" id="f_fb" style="min-height:150px;font-family:ui-monospace,Menlo,monospace;font-size:12.5px">' + UI.esc(JSON.stringify(cfg, null, 2)) + '</textarea>' +
        '<div class="hintline">지금 쓰는 설정이 채워져 있어요. Firebase 콘솔 › 프로젝트 설정 › 내 앱 › 웹의 firebaseConfig로 바꾸면 내 프로젝트로 연결됩니다.</div>' +
        '<button class="btn btn-mint mt8" data-action="save-fb">저장하고 연결 테스트</button></div>' +
        '<div class="note mt8"><b>내 프로젝트를 쓸 때 (한 번만)</b><ol>' +
        '<li><a href="https://console.firebase.google.com" target="_blank" rel="noopener">console.firebase.google.com</a> → <b>프로젝트 추가</b> (애널리틱스는 꺼도 됨)</li>' +
        '<li><b>Build › Firestore Database</b> → <b>데이터베이스 만들기</b> → 위치 <b>asia-northeast3(서울)</b> → 프로덕션 모드</li>' +
        '<li><b>Build › Authentication</b> → 시작하기 → <b>Google</b>·<b>Email/Password</b> 사용 설정, <b>Settings › 승인된 도메인</b>에 <b>taijichoi.github.io</b> 추가 (로그인)</li>' +
        '<li>Firestore <b>규칙</b> 탭에 아래 규칙을 붙여넣고 <b>게시</b> (공유 + 로그인 계정)</li>' +
        '<li>복사한 설정을 위 칸에 붙여넣고 <b>저장하고 연결 테스트</b></li>' +
        '</ol></div>' +
        '<div class="code-box light" id="rules">' + UI.esc(D.RULES) + '</div>' +
        '<div class="note mt8"><b>v38 규칙</b>을 게시하면 <b>로그인한 방장·일행만</b> 여행 정보·일정·지출을 읽고 쓸 수 있어요. ' +
        '로그인하지 않은 요청과 여행 목록 조회(스캔)는 모두 막힙니다. 일행이 남의 계정을 명단에 끼워 넣는 요청도 거절합니다.</div>' +
        '<button class="btn btn-ghost sm mt8" data-action="copy-rules" style="width:100%">규칙 복사</button></details>';
    }

    html += '<div class="section-title" style="margin-top:22px"><h2>환율 (참고값)</h2></div>' +
      '<div class="note" style="margin-bottom:8px">지출을 입력할 때 통화별로 직접 고칠 수 있어요. 여기 값은 새 지출의 기본값입니다.</div>';
    html += '<div class="card flat" style="border:1px solid var(--line);padding:6px 14px">' +
      Core.QUICK_RATES.map(function (code) {
        var v = (s.defaultRates[code] || Core.DEFAULT_RATES[code]);
        return '<div class="kv"><span class="k">1 ' + code + ' ' + Core.curInfo(code).symbol + '</span>' +
          '<span class="v" style="max-width:45%"><input class="input" id="rate_' + code + '" inputmode="decimal" value="' + v + '" style="height:38px;text-align:right"></span></div>';
      }).join('') + '</div>' +
      '<button class="btn btn-ghost sm mt8" data-action="save-rates" style="width:100%">환율 저장</button>';

    html += '<div class="section-title" style="margin-top:22px"><h2>데이터</h2></div>' +
      '<div class="btn-row"><button class="btn btn-ghost sm" data-action="export-json">' + UI.icon('download', 17) + 'JSON 백업</button>' +
      '<label class="btn btn-ghost sm" for="json-file">' + UI.icon('upload', 17) + 'JSON 복원</label></div>' +
      '<input type="file" id="json-file" accept="application/json,.json" class="sr-file">' +
      '<div class="hintline">백업 파일은 이 기기 여행 전부를 담아요. 다른 폰에서 복원하면 그대로 이어서 쓸 수 있어요.</div>' +
      '<button class="btn btn-danger sm mt8" data-action="reset-all" style="width:100%">모든 데이터 지우기</button>';

    html += '<div class="sheet-foot"><button class="btn btn-primary" data-action="close-modal">닫기</button></div>';
    open(html, '설정');

    var fileEl = document.getElementById('json-file');
    if (fileEl) fileEl.addEventListener('change', D.importFile);
  };

  /* v32: Firestore 보안 규칙 — 비로그인 접근을 모두 막고, 그 방의 방장·일행(과 초대받은 계정)만 연다.
     설정 화면의 '규칙 복사'와 Firebase 콘솔에 붙여넣는 값이 같다.
     v38: 일행이 '내 자리'를 추가할 때 남의 계정 uid를 끼워 넣지 못하게 막는다(§26). */
  D.RULES = [
    "rules_version = '2';",
    "service cloud.firestore {",
    "  match /databases/{database}/documents {",
    "",
    "    // ---------- 공통 ----------",
    "    function authed() { return request.auth != null; }",
    "    function uidNow() { return request.auth.uid; }",
    "    function isMe(u) { return authed() && uidNow() == u; }",
    "",
    "    // ---------- 방 문서(trips/{code}) 접근 명단 ----------",
    "    function roomOwner(d) {",
    "      return authed() && ('ownerUid' in d) && (d.ownerUid is string) && d.ownerUid == uidNow();",
    "    }",
    "    function roomMember(d) {",
    "      return authed() && (",
    "        roomOwner(d) ||",
    "        (('memberUids' in d) && (d.memberUids is list) && (uidNow() in d.memberUids))",
    "      );",
    "    }",
    "    function pendingMail(d) {",
    "      return authed()",
    "        && ('pendingEmails' in d) && (d.pendingEmails is list)",
    "        && (request.auth.token.email is string)",
    "        && (request.auth.token.email.lower() in d.pendingEmails);",
    "    }",
    "    // 초대 링크의 코드가 곧 방 문서 코드인 방 (v28 이후 만든 방)",
    "    function ownInviteCode(d, code) {",
    "      return ('inviteCode' in d) && (d.inviteCode is string) && d.inviteCode == code;",
    "    }",
    "    // 초대 코드를 새로 발급한 방: 그 초대 코드로 들어왔다는 표시(claims)가 있는가",
    "    function claimedInvite(d) {",
    "      return ('inviteCode' in d) && (d.inviteCode is string)",
    "        && exists(/databases/$(database)/documents/triplog_meta/$(d.inviteCode)/claims/$(uidNow()));",
    "    }",
    "    // v28 이전에 만든 방: 초대 코드 = 방 문서 코드 (방장이 한 번 열면 새 형식으로 고쳐진다)",
    "    function legacyRoom(d) {",
    "      return authed() && !('inviteCode' in d) && !('memberUids' in d);",
    "    }",
    "    // 방장 기록이 없는 v24 이전 방은 방장 이메일로도 방장을 확인한다",
    "    function legacyOwner(d) {",
    "      return authed() && (",
    "        roomOwner(d)",
    "        || (('ownerEmail' in d) && (d.ownerEmail is string) && (request.auth.token.email is string)",
    "          && d.ownerEmail == request.auth.token.email.lower())",
    "      );",
    "    }",
    "    // 방 정보(이름·일행·환율)를 읽을 수 있는가 — 일행과 초대받은 로그인 사용자만",
    "    function canReadRoom(d, code) {",
    "      return authed() && (",
    "        roomMember(d) || pendingMail(d) || ownInviteCode(d, code) || claimedInvite(d) || legacyRoom(d)",
    "      );",
    "    }",
    "    // 일정·지출·준비물·예약은 그 방의 일행만",
    "    function canUseItems(code) {",
    "      return authed()",
    "        && exists(/databases/$(database)/documents/trips/$(code))",
    "        && roomMember(get(/databases/$(database)/documents/trips/$(code)).data);",
    "    }",
    "    // 첫 참여: 이미 있는 명단에 내 uid 하나만 더하는 쓰기",
    "    function selfJoin(before, after) {",
    "      return authed()",
    "        && ('memberUids' in after) && (after.memberUids is list) && (uidNow() in after.memberUids)",
    "        && after.diff(before).affectedKeys().hasOnly(['memberUids'])",
    "        && (",
    "          !('memberUids' in before) || !(before.memberUids is list)",
    "          || (!(uidNow() in before.memberUids) && after.memberUids.size() == before.memberUids.size() + 1)",
    "        );",
    "    }",
    "",
    "    // v37: 방장 기록·일행 명단·초대 코드는 방장만 바꾼다",
    "    function ownerKeys(before, after) {",
    "      return after.diff(before).affectedKeys().hasAny([",
    "        'ownerUid', 'ownerEmail', 'members', 'memberUids', 'pendingEmails', 'memberLinks', 'inviteCode'",
    "      ]);",
    "    }",
    "    // v38: 일행이 새로 붙이는 마지막 항목이 '내 계정'인가 — 남의 uid를 끼워 넣지 못하게 한다",
    "    //      (방장이 여행 정보를 저장할 때 이 uid가 접근 명단(memberUids)에 실린다)",
    "    function lastMemberIsMe(d) {",
    "      return (d.members is list) && d.members.size() > 0",
    "        && (d.members[d.members.size() - 1] is map)",
    "        && ('uid' in d.members[d.members.size() - 1])",
    "        && (d.members[d.members.size() - 1].uid is string)",
    "        && d.members[d.members.size() - 1].uid == uidNow();",
    "    }",
    "    // 일행이 자기 자리를 새로 하나 더하는 쓰기 — 기존 일행은 그대로 두고 '내 자리' 한 명만 늘린다",
    "    function appendMember(before, after) {",
    "      return authed()",
    "        && roomMember(before)",
    "        && after.diff(before).affectedKeys().hasOnly(['members', 'updatedAt'])",
    "        && ('members' in before) && (before.members is list)",
    "        && ('members' in after) && (after.members is list)",
    "        && after.members.size() == before.members.size() + 1",
    "        && after.members.size() <= 20                           // v38: 일행 상한(20명)",
    "        && after.members.hasAll(before.members)",
    "        && lastMemberIsMe(after)                                // v38: 늘어난 항목은 내 계정이고",
    "        && after.members.hasOnly(before.members.concat([after.members[after.members.size() - 1]]))  // 기존 항목 + 내 자리 하나뿐",
    "    }",
    "    // 일행이 자기 계정 → 일행 id 연결(memberLinks)만 남기는 쓰기 — 내 키 하나만 바꿀 수 있다",
    "    function selfLink(before, after) {",
    "      return authed()",
    "        && roomMember(before)",
    "        && after.diff(before).affectedKeys().hasOnly(['memberLinks'])",
    "        && (",
    "          (!('memberLinks' in before) && (after.memberLinks is map) && after.memberLinks.size() == 1",
    "            && (uidNow() in after.memberLinks))",
    "          || (('memberLinks' in before) && (before.memberLinks is map) && (after.memberLinks is map)",
    "            && after.memberLinks.diff(before.memberLinks).affectedKeys().hasOnly([uidNow()]))",
    "        );",
    "    }",
    "    // 방장의 쓰기 — 방장 계정(ownerUid)은 넘길 수 없다",
    "    function ownerWrite(before, after) {",
    "      return roomOwner(before) && !after.diff(before).affectedKeys().hasAny(['ownerUid']);",
    "    }",
    "    // 방장 기록이 없는 예전 방에 방장을 한 번만 적는 쓰기 (이미 방장이 있으면 해당 없음)",
    "    function claimLegacy(before, after) {",
    "      return authed()",
    "        && !('ownerUid' in before)",
    "        && ('ownerUid' in after) && (after.ownerUid is string) && after.ownerUid == uidNow()",
    "        && (legacyOwner(before) || legacyRoom(before))",
    "        && after.diff(before).affectedKeys().hasOnly(['ownerUid', 'ownerEmail', 'memberUids', 'pendingEmails', 'updatedAt']);",
    "    }",
    "",
    "    // ---------- 초대 코드 별칭·폭파 기록 ----------",
    "    function roomOwnerIs(code) {",
    "      return exists(/databases/$(database)/documents/trips/$(code))",
    "        && ('ownerUid' in get(/databases/$(database)/documents/trips/$(code)).data)",
    "        && get(/databases/$(database)/documents/trips/$(code)).data.ownerUid == uidNow();",
    "    }",
    "    // 초대 코드 별칭(triplog_meta/<초대코드>)은 그 방의 방장만 만들고 지운다",
    "    function aliasOwner(code) {",
    "      return exists(/databases/$(database)/documents/triplog_meta/$(code))",
    "        && roomOwnerIs(get(/databases/$(database)/documents/triplog_meta/$(code)).data.room);",
    "    }",
    "    function metaOwner(d) {",
    "      return authed() && (",
    "        (('room' in d) && (d.room is string) && roomOwnerIs(d.room)) ||",
    "        (('code' in d) && (d.code is string) && roomOwnerIs(d.code))",
    "      );",
    "    }",
    "",
    "    // ---------- 방 ----------",
    "    match /trips/{code} {",
    "      allow list: if false;                        // 전체 여행 목록 조회 금지",
    "      allow get: if canReadRoom(resource.data, code);",
    "      allow create: if authed()",
    "        && request.resource.data.ownerUid == uidNow()",
    "        && (request.resource.data.memberUids is list)",
    "        && (uidNow() in request.resource.data.memberUids);",
    "      allow update: if authed() && (",
    "        ownerWrite(resource.data, request.resource.data)                          // 방장: 이름·일행·초대 코드",
    "        || (roomMember(resource.data)",
    "          && !ownerKeys(resource.data, request.resource.data))                     // 일행: 이름·환율·예산 등 나머지",
    "        || selfJoin(resource.data, request.resource.data)                          // 첫 참여: 명단에 내 uid 하나",
    "        || appendMember(resource.data, request.resource.data)                      // 내 자리 한 명 추가",
    "        || selfLink(resource.data, request.resource.data)                          // 내 계정 → 일행 연결",
    "        || claimLegacy(resource.data, request.resource.data)                       // 예전 방: 방장 기록 한 번만",
    "      );",
    "      allow delete: if authed() && legacyOwner(resource.data);      // 방 폭파는 방장만",
    "",
    "      match /{document=**} {",
    "        allow read, write: if canUseItems(code);",
    "      }",
    "    }",
    "",
    "    // ---------- 초대 코드 별칭(triplog_meta/<초대코드>) · 폭파 기록(gone-<코드>) ----------",
    "    match /triplog_meta/{doc} {",
    "      allow list: if false;",
    "      allow get: if authed();                      // 코드 매핑 정보만 들어 있다",
    "      allow create, update: if metaOwner(request.resource.data);",
    "      allow delete: if metaOwner(resource.data);",
    "",
    "      // '이 초대 코드로 들어왔다' 표시 — 그 코드의 초대가 살아 있을 때만 만들 수 있다",
    "      match /claims/{claimUid} {",
    "        allow list: if false;",
    "        allow get: if isMe(claimUid);",
    "        allow create, update: if isMe(claimUid)",
    "          && request.resource.data.uid == uidNow()",
    "          && exists(/databases/$(database)/documents/triplog_meta/$(doc));",
    "        allow delete: if isMe(claimUid) || aliasOwner(doc);",
    "      }",
    "    }",
    "",
    "    // ---------- 로그인 계정 (본인만) ----------",
    "    match /users/{userId} {",
    "      allow list: if false;",
    "      allow get, create, update, delete: if isMe(userId);",
    "      match /trips/{code} {",
    "        allow get, list, create, update, delete: if isMe(userId);",
    "      }",
    "    }",
    "  }",
    "}"
  ].join('\n');

  A['save-nick'] = function () {
    var v = UI.val('f_nick').trim();
    Store.setNickname(v);
    UI.toast(v ? '닉네임을 저장했어요' : '닉네임을 비웠어요');
  };
  A['copy-rules'] = function () { UI.copy(D.RULES); };
  A['save-fb'] = function () {
    var raw = (UI.val('f_fb') || '').trim();
    if (!raw) { UI.toast('firebaseConfig를 붙여넣어 주세요'); return; }
    var cfg = null;
    try {
      // "const firebaseConfig = {...};" 형태에서 객체만 뽑아낸다
      var m = raw.match(/\{[\s\S]*\}/);
      cfg = JSON.parse(m ? m[0] : raw);
    } catch (e) {
      UI.toast('JSON 형식이 아니에요. { } 안의 내용을 그대로 붙여넣어 주세요');
      return;
    }
    if (!cfg || !cfg.projectId) { UI.toast('projectId가 없어요. 설정 전체를 붙여넣어 주세요'); return; }
    if (!cfg.apiKey) { UI.toast('apiKey가 없어요. 설정 전체를 붙여넣어 주세요'); return; }
    UI.toast('연결을 확인하는 중…');
    Store.testFirebase(cfg).then(function () {
      Store.setFirebase(Store.isDefaultConfig(cfg) ? null : cfg);
      if (TL.Auth) { TL.Auth.reset(); TL.Auth.init(); }
      D.settings(TL.App.currentTrip());
      UI.toast(Store.isDefaultFirebase() ? '기본 프로젝트로 연결됐어요' : '내 Firebase 프로젝트로 연결됐어요', 3000);
    }).catch(function (e) {
      Store.setFirebase(Store.isDefaultConfig(cfg) ? null : cfg);
      if (TL.Auth) { TL.Auth.reset(); TL.Auth.init(); }
      UI.toast('저장은 했지만 테스트 실패: ' + (e.code || e.message || e), 3600);
      D.settings(TL.App.currentTrip());
    });
  };
  A['test-fb'] = function () {
    var cfg = Store.firebaseConfig();
    if (!cfg) return;
    var st = document.getElementById('fb-status');
    if (st) st.textContent = '확인 중…';
    Store.testFirebase(cfg).then(function (r) {
      var denied = !!(r && r.denied);
      if (st) st.textContent = denied ? '정상 ✅ (로그인한 사람만 접속)' : '정상 ✅';
      UI.toast(denied ? 'Firebase 연결 정상 · 로그인한 사람만 열 수 있게 규칙이 막고 있어요' : 'Firebase 연결 정상');
    }).catch(function (e) {
      if (st) st.textContent = '실패: ' + (e.code || e.message || e);
      UI.toast('연결 실패 — 규칙/DB 생성을 확인해 주세요');
    });
  };
  A['reset-fb'] = function () {
    if (!Store.isDefaultFirebase() && !confirm('내 Firebase 설정을 지우고 기본 프로젝트로 되돌릴까요? 여행 데이터는 그대로예요.')) return;
    if (TL.Account) TL.Account.stop();
    Store.setFirebase(null);
    Store.disconnect();
    if (TL.Auth) { TL.Auth.reset(); TL.Auth.init(); }
    D.settings(TL.App.currentTrip());
    UI.toast('기본 프로젝트로 되돌렸어요');
  };
  A['remove-fb'] = A['reset-fb'];
  A['save-rates'] = function () {
    ['JPY', 'USD', 'EUR', 'THB', 'VND'].forEach(function (code) {
      var v = Core.num(UI.val('rate_' + code), 0);
      if (v > 0) Store.setDefaultRate(code, v);
    });
    UI.toast('환율을 저장했어요');
  };
  A['export-json'] = function () {
    UI.download('triplog-backup-' + Core.todayISO() + '.json', Store.exportJSON(), 'application/json;charset=utf-8');
  };
  A['import-json'] = function () {
    var el = document.getElementById('json-file');
    if (el) el.click();
  };
  D.importFile = function (ev) {
    var file = ev.target.files && ev.target.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var n = Store.importJSON(String(reader.result));
        UI.close();
        UI.toast(n + '개 여행을 복원했어요');
        TL.App.goHome();
      } catch (e) {
        UI.toast('복원 실패: ' + (e.message || e));
      }
    };
    reader.readAsText(file, 'utf-8');
  };
  A['reset-all'] = function () {
    if (!confirm('이 기기의 여행·지출·설정을 모두 지울까요? 되돌릴 수 없습니다.')) return;
    if (!confirm('정말 지울까요? 백업(JSON)을 먼저 받아두는 걸 권해요.')) return;
    Store.clearAll();
    UI.close();
    TL.App.goHome();
    UI.toast('모두 지웠어요');
  };

  /* ================================================================ CSV */
  A['export-csv'] = function () {
    var trip = TL.App.currentTrip();
    if (!trip) return;
    var csv = Core.csv(trip, trip.data);
    var safe = (trip.name || 'trip').replace(/[\\/:*?"<>|]/g, '');
    UI.download('가계부_' + safe + '_' + Core.todayISO() + '.csv', csv, 'text/csv;charset=utf-8');
    UI.toast('CSV로 내보냈어요');
  };
})(typeof window !== 'undefined' ? window : globalThis);
