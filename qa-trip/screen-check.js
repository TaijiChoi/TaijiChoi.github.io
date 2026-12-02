/* 트립로그 — 체크리스트 탭 */
(function (root) {
  'use strict';
  var TL = (root.TL = root.TL || {});
  var Core = TL.Core, Store = TL.Store, UI = TL.UI;
  var S = (TL.Screens = TL.Screens || {});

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
    html += '<div class="card pad">' +
      '<div class="row between" style="margin-bottom:9px">' +
        '<span style="font-size:14px;font-weight:750">준비물 <span class="muted" style="font-weight:600">' + done + '/' + items.length + '</span></span>' +
        '<span class="pill ' + (items.length && done === items.length ? 'mint' : 'blue') + '">' + pct + '%</span>' +
      '</div>' +
      '<div class="progress"><div class="fill" style="width:' + pct + '%"></div></div>' +
      (items.length ? '' : '<div class="hintline">국내·해외 기본 준비물 목록을 불러와서 하나씩 체크해 보세요.</div>') +
    '</div>';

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
})(typeof window !== 'undefined' ? window : globalThis);
