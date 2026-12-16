/* 트립로그 — 체크리스트 탭 */
(function (root) {
  'use strict';
  var TL = (root.TL = root.TL || {});
  var Core = TL.Core, Store = TL.Store, UI = TL.UI;
  var S = (TL.Screens = TL.Screens || {});
  var A = (TL.Actions = TL.Actions || {});

  /* v33: 출발 전 체크리스트 템플릿 — 국내여행 / 해외여행을 한 번에 불러온다 */
  S.CHECK_TEMPLATES = {
    domestic: [
      '신분증 · 운전면허증',
      '숙소 · 교통 예약 확인',
      '숙소 체크인 시간 확인',
      '휴대폰 충전기',
      '보조배터리',
      '세면도구 · 속옷',
      '상비약 (소화제 · 밴드)',
      '접이식 우산',
      '편한 신발',
      '현금 · 카드',
      '차량 주유 · 충전 확인'
    ],
    abroad: [
      '여권 유효기간 6개월 이상 확인',
      '여권 사본 · 사진',
      '항공권 · 숙소 예약 확인서 저장',
      '여행자보험 가입',
      'eSIM / 유심 준비',
      '해외 결제 카드 · 현금 환전',
      '충전기 · 보조배터리',
      '멀티 어댑터',
      '상비약 (소화제 · 밴드)',
      '세면도구 · 선크림',
      '접이식 우산',
      '입국 서류 · 비자 확인'
    ]
  };
  /* 예전 이름은 그대로 둔다 (해외여행 기본 목록) */
  S.DEFAULT_CHECKLIST = S.CHECK_TEMPLATES.abroad;
  S.checkTemplateOf = function (kind) {
    return S.CHECK_TEMPLATES[kind === 'domestic' ? 'domestic' : 'abroad'];
  };
  S.checkTemplateLabel = function (kind) {
    return kind === 'domestic' ? '국내여행' : '해외여행';
  };

  S.check = function (trip, view) {
    var items = ((trip.data && trip.data.checklist) || []).slice().sort(function (a, b) {
      var oa = isFinite(a.order) ? a.order : 0, ob = isFinite(b.order) ? b.order : 0;
      return oa - ob;
    });
    var done = items.filter(function (i) { return i.done; }).length;
    var pct = items.length ? Math.round((done / items.length) * 100) : 0;
    var members = trip.members || [];

    var html = '<div class="body">';
    /* v40: 알뜰 정산형(#15) — 지출·준비물 요약을 먼저 */
    var mode = Core.modeKeyOf((view && view.mode) || UI.modeOf(trip));
    if (mode === 'budget') html += S.checkMoneyBrief(trip);
    html += '<div class="card pad">' +
      '<div class="row between" style="margin-bottom:9px">' +
        '<span style="font-size:14px;font-weight:750">준비물 <span class="muted" style="font-weight:600">' + done + '/' + items.length + '</span></span>' +
        '<span class="pill ' + (items.length && done === items.length ? 'mint' : 'blue') + '">' + pct + '%</span>' +
      '</div>' +
      '<div class="progress"><div class="fill" style="width:' + pct + '%"></div></div>' +
      (items.length ? '' : '<div class="hintline">국내·해외 기본 준비물 목록을 불러와서 하나씩 체크해 보세요.</div>') +
    '</div>';

    html += S.travelInfoCard(trip);

    if (!items.length) {
      html += '<div class="empty" style="margin-top:14px">' +
        '<div class="emo">🎒</div><h3>준비물을 챙겨볼까요</h3>' +
        '<p>여행 종류에 맞는 기본 목록을 한 번에 불러오거나, 아래에 직접 적어서 하나씩 체크해 보세요.</p>' +
        '<div class="btn-row">' +
          '<button class="btn btn-mint" data-action="load-template" data-kind="domestic">' + UI.icon('sparkle') + '국내여행 준비물</button>' +
        '</div>' +
        '<div class="btn-row">' +
          '<button class="btn btn-soft" data-action="load-template" data-kind="abroad">' + UI.icon('globe') + '해외여행 준비물</button>' +
        '</div>' +
      '</div>';
    } else {
      html += '<div class="card pad mt12" style="padding:2px 15px">' + items.map(function (it) {
        var who = Store.memberName(trip, it.assigneeId);
        return '<div class="chk' + (it.done ? ' done' : '') + '">' +
          '<button class="box" data-action="toggle-check" data-id="' + UI.esc(it.id) + '" aria-label="체크">' + UI.icon('check', 14) + '</button>' +
          '<button class="chk-main" data-action="edit-check" data-id="' + UI.esc(it.id) + '" aria-label="' + UI.esc(it.text) + ' 수정">' +
            '<span class="tx">' + UI.esc(it.text) + '</span>' +
            (who ? '<span class="who">' + UI.avatar(who, 'xs') + '</span>' : '<span class="who tiny muted">담당</span>') +
          '</button>' +
          '<button class="icon-btn sm" data-action="del-check" data-id="' + UI.esc(it.id) + '" aria-label="삭제">' + UI.icon('trash', 16) + '</button>' +
        '</div>';
      }).join('') + '</div>';
    }

    // 항목이 없을 때도 직접 추가할 수 있게 입력줄은 늘 보여준다
    html += '<div class="card pad mt12">' +
      '<div class="tiny" style="font-weight:750;margin-bottom:8px">항목 추가</div>' +
      '<div class="inline-add" style="margin-top:0">' +
        '<input class="input" id="chk-new" placeholder="예: 돼지코 어댑터" maxlength="60" autocomplete="off">' +
        (members.length ? '<select class="input" id="chk-who" style="width:96px;flex:none">' +
          '<option value="">담당</option>' +
          members.map(function (m) { return '<option value="' + UI.esc(m.id) + '">' + UI.esc(m.name) + '</option>'; }).join('') +
          '</select>' : '') +
        '<button class="btn btn-soft" style="width:auto;height:44px;padding:0 14px;flex:none" data-action="add-check">추가</button>' +
      '</div>' +
    '</div>';

    if (items.length) {
      html += '<div class="tiny" style="font-weight:750;margin:14px 2px 6px">기본 목록 불러오기</div>' +
        '<div class="row" style="gap:8px">' +
          '<button class="btn btn-ghost sm" style="flex:1" data-action="load-template" data-kind="domestic">' + UI.icon('sparkle', 16) + '국내여행</button>' +
          '<button class="btn btn-ghost sm" style="flex:1" data-action="load-template" data-kind="abroad">' + UI.icon('globe', 16) + '해외여행</button>' +
        '</div>' +
        '<div class="row" style="gap:8px;margin-top:8px">' +
          '<button class="btn btn-ghost sm" style="flex:1" data-action="clear-done">' + UI.icon('trash', 16) + '완료 항목 지우기</button>' +
        '</div>';
    }
    html += '</div>';
    return html;
  };
  /* ----------------------------------- v40: 화면 성향(#15) 알뜰 정산형 요약 */
  S.checkMoneyBrief = function (trip) {
    var t = Core.totals(trip, trip.data);
    var b = Core.budgetStatus(trip, trip.data);
    var n = (trip.members || []).length;
    var avg = n ? Math.round(t.shared / n) : 0;
    var tone = b.state === 'over' ? 'red' : b.state === 'warn' ? 'amber' : 'ok';
    return '<div class="mode-brief budget lite" data-mode="budget">' +
      '<div class="mb-head"><span class="mb-e" aria-hidden="true">💰</span><b>알뜰 정산형</b>' +
        '<span class="hint">지출 요약</span></div>' +
      '<div class="mb-line big">' +
        '<span><b>' + Core.won(t.total) + '</b> 총 지출</span>' +
        (n ? '<span>1인 평균 <b>' + Core.won(avg) + '</b></span>' : '') +
        (b.budget ? '<span class="bud-pill ' + tone + '">목표 ' + b.pct + '%</span>' : '') +
      '</div>' +
      '<div class="mb-links">' +
        '<button type="button" class="btn xs btn-soft" data-action="tab" data-tab="money">가계부 열기</button>' +
        (b.budget ? '' : '<button type="button" class="btn xs btn-ghost" data-action="set-budget">목표 예산 정하기</button>') +
      '</div>' +
    '</div>';
  };

  /* --------------------------- v35: 여행 보조 정보 (시차·전압·긴급연락처·로밍) */
  /** 여행지 기준 시차·전압·로밍 체크·주요 긴급연락처 + 내 메모 (체크리스트 탭 상단) */
  S.travelInfoCard = function (trip) {
    if (!trip) return '';
    var info = Core.travelInfo(trip);
    var notes = String(trip.travelNotes || '');
    function row(k, v, cls) {
      return '<div class="tv-row' + (cls ? ' ' + cls : '') + '"><span class="k">' + UI.esc(k) + '</span>' +
        '<span class="v">' + UI.esc(v) + '</span></div>';
    }
    var html = '<div class="card pad mt12 tv-card">' +
      '<div class="tv-head">' + UI.icon('globe', 16) +
        '<b>여행 보조 정보</b>' +
        '<span class="pill gray">' + UI.esc(info.destination || info.place || '여행지') + '</span>' +
      '</div>' +
      '<div class="tv-rows">' +
        row('시차', info.tzText) +
        row('전압·플러그', info.voltText) +
      '</div>' +
      '<div class="tv-sub">' + UI.icon('bell', 13) + '로밍 체크</div>' +
      '<ul class="tv-list">' + info.roaming.map(function (t) {
        return '<li>' + UI.esc(t) + '</li>';
      }).join('') + '</ul>' +
      '<div class="tv-sub">' + UI.icon('users', 13) + '긴급연락처</div>' +
      '<div class="tv-tels">' + info.emergency.map(function (e) {
        return '<a class="tv-tel" href="tel:' + UI.esc(String(e.tel).replace(/[^0-9+]/g, '')) + '">' +
          '<span class="k">' + UI.esc(e.label) + '</span><b>' + UI.esc(e.tel) + '</b>' +
          (e.note ? '<small>' + UI.esc(e.note) + '</small>' : '') + '</a>';
      }).join('') + '</div>' +
      '<div class="hintline">나라별 대표값을 참고로 보여 줘요 · 출국 전 외교부 해외안전여행(<a href="' + UI.esc(info.safeUrl) + '" target="_blank" rel="noopener">0404.go.kr</a>)에서 한 번 더 확인해 주세요.</div>' +
      '<div class="tiny" style="font-weight:750;margin:14px 0 6px">내 여행 메모</div>' +
      '<textarea class="input" id="tv-notes" maxlength="300" placeholder="예: 숙소 조식 7시, 유심은 공항 1층에서">' + UI.esc(notes) + '</textarea>' +
      '<button class="btn btn-ghost sm mt8" data-action="save-travel-notes" style="width:100%">메모 저장</button>' +
    '</div>';
    return html;
  };
  /** 여행 메모 저장 (여행 문서에 저장돼 다른 기기와도 이어져요) */
  A['save-travel-notes'] = function () {
    var trip = TL.App.currentTrip();
    if (!trip) return;
    if (!UI.requireLogin('로그인하면 메모를 저장할 수 있어요')) return;
    var v = String(UI.val('tv-notes') || '').trim().slice(0, 300);
    Store.updateTrip(trip.id, { travelNotes: v });
    UI.toast(v ? '여행 메모를 저장했어요' : '여행 메모를 비웠어요');
  };
})(typeof window !== 'undefined' ? window : globalThis);
