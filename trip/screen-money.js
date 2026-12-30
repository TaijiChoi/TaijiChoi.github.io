/* 트립로그 — 가계부 탭 (요약 · 필터 · 내역 · N/1 정산 · CSV) */
(function (root) {
  'use strict';
  var TL = (root.TL = root.TL || {});
  var Core = TL.Core, Store = TL.Store, UI = TL.UI;
  var S = (TL.Screens = TL.Screens || {});
  var A = (TL.Actions = TL.Actions || {});   // v46: 필터 원터치 이동 · 최소 이체 복사 동작

  S.money = function (trip, view) {
    view = view || {};
    var mode = Core.modeKeyOf(view.mode || UI.modeOf(trip));
    var data = trip.data;
    var t = Core.totals(trip, data);
    var days = Core.dayList(trip);
    var f = S.moneyFilterOf(trip, view);
    var dayFilter = f.dayFilter, catFilter = f.catFilter, payerFilter = f.payerFilter;
    var html = '<div class="body">';

    /* ---- v41: 알뜰 정산형(#15) — 돈 요약을 맨 위에 */
    if (mode === 'budget') html += S.moneyBrief(trip);

    /* ---- 요약 카드 */
    var avg = (trip.members || []).length ? Math.round(t.shared / trip.members.length) : 0;
    html += '<div class="sum-card">' +
      '<button class="sum-export" data-action="export-csv">' + UI.icon('download', 14) + 'CSV</button>' +
      '<div class="lab">총 지출 (원화 환산)</div>' +
      '<div class="big">' + Core.fmt(t.total) + '<span class="unit">원</span></div>' +
      '<div class="split">' +
        '<div><div class="k">정산 대상</div><b>' + Core.won(t.shared) + '</b></div>' +
        '<div><div class="k">나만 보기</div><b>' + Core.won(t.personal) + '</b></div>' +
        '<div><div class="k">1인 평균</div><b>' + Core.won(avg) + '</b></div>' +
      '</div>' +
      '<div class="hintline" style="margin-top:8px">1인 평균은 <b>정산 대상</b> 금액을 일행 수로 나눈 값이에요 · 나만 보기는 빠져요. 정산 복사 문구도 같은 기준이에요.</div>' +
    '</div>';

    /* ---- v33: 목표 예산 + 진행률·초과 경고 */
    html += S.budgetCard(trip, Core.budgetStatus(trip, data));

    /* ---- v22: 실시간 환율 (새로고침 + 마지막 갱신 시각) */
    var fc = Store.rateCache();
    var stampAt = Number(fc.fetchedAt) || (trip.ratesUpdatedAt ? Date.parse(trip.ratesUpdatedAt) || 0 : 0);
    var stamp = stampAt ? Core.stampLabel(stampAt) : '아직 갱신 전';
    var codes = Store.tripRateCodes(trip);
    var fx = Core.currencyTotals(trip, data);
    html += '<div class="card pad mt12 rate-card">' +
      '<div class="section-title"><h2>환율</h2><span class="hint" id="rate-stamp">' +
        UI.esc(stamp) + (Store.ratesStale() ? ' · 오래됨' : '') + '</span></div>' +
      (codes.length
        ? '<div class="rate-list">' + codes.map(function (code) {
          var r = Store.tripRate(trip, code);
          return '<div class="rate-line-row"><span class="k">1 ' + UI.esc(code) + ' ' + Core.curInfo(code).symbol + '</span>' +
            '<span class="v">' + Core.fmt(r, r < 1 ? 4 : 2) + '원</span></div>';
        }).join('') + '</div>'
        : '<div class="hintline">이 여행은 외화 지출이 없어 환율을 쓰지 않아요.</div>') +
      '<div class="rate-actions">' +
        '<button class="btn btn-soft sm" id="rate-refresh" data-action="refresh-rates">🔄 실시간 환율 새로고침</button>' +
        (codes.length ? '<button class="btn btn-ghost sm" data-action="apply-rates-expenses">실청구액 없는 외화 지출에도 최신 환율 일괄 적용</button>' : '') +
      '</div>' +
      '<div class="hintline">30분이 지나면 가계부에 들어올 때 조용히 최신 환율로 바뀌어요. 이미 적은 지출의 환율은 그대로 두고, 원할 때만 위 버튼으로 일괄 적용해요.</div>' +
    '</div>';

    /* ---- v22: 현지 통화별 합계 */
    if (fx.groups.length) {
      html += '<div class="card pad mt12 fx-card">' +
        '<div class="section-title"><h2>통화별 합계</h2><span class="hint">원화 환산</span></div>' +
        fx.groups.map(function (g) {
          return '<div class="fx-row">' +
            '<span class="fx-code"><b>' + UI.esc(g.code) + '</b> ' + UI.esc(g.symbol) + '</span>' +
            '<span class="fx-amt">' + Core.fmt(g.amount, Core.curInfo(g.code).dec) + '</span>' +
            '<span class="fx-krw">' + Core.won(g.krw) + '<small>' + g.count + '건</small></span>' +
          '</div>';
        }).join('') +
        '<div class="fx-row total"><span class="fx-code"><b>외화 합계</b></span><span class="fx-amt"></span><span class="fx-krw">' + Core.won(fx.krw) + '</span></div>' +
      '</div>';
    }

    /* ---- 일별 막대 */
    var maxDay = 1;
    days.forEach(function (d) { maxDay = Math.max(maxDay, t.byDay[d.key] || 0); });
    html += '<div class="card pad mt12">' +
      '<div class="section-title"><h2>일별 지출</h2><span class="hint">원화 기준</span></div>' +
      '<div class="mini-bars">' + days.map(function (d) {
        var v = t.byDay[d.key] || 0;
        return '<div class="mini-bar">' +
          '<span class="k">' + d.label + '</span>' +
          '<span class="track"><span class="fill" style="width:' + Math.round((v / maxDay) * 100) + '%;' + (v ? '' : 'opacity:0') + '"></span></span>' +
          '<span class="v">' + (v ? Core.fmt(v) : '-') + '</span>' +
        '</div>';
      }).join('') + '</div>' +
    '</div>';

    /* ---- 카테고리 비율 */
    var cats = Object.keys(t.byCat).map(function (k) { return { key: k, v: t.byCat[k] }; })
      .sort(function (a, b) { return b.v - a.v; });
    html += '<div class="card pad mt12">' +
      '<div class="section-title"><h2>카테고리별</h2><span class="hint">총 ' + Core.fmt(t.total) + '원</span></div>';
    if (!cats.length) {
      html += '<div class="empty-settle">지출을 추가하면 비율이 보여요</div>';
    } else {
      html += '<div class="ratio">' + cats.map(function (c) {
        var info = Core.expCat(c.key);
        var pct = Core.pct(c.v, t.total);
        return '<div class="ratio-row">' +
          '<span class="ratio-ic" style="background:' + info.color + '">' + UI.icon(info.icon, 12) + '</span>' +
          '<span class="ratio-mid"><span class="nm"><span>' + info.label + '</span><span>' + pct + '%</span></span>' +
          '<span class="track"><span class="fill" style="width:' + pct + '%;background:' + info.color + '"></span></span></span>' +
          '<span class="amt">' + Core.fmt(c.v) + '</span>' +
        '</div>';
      }).join('') + '</div>';
    }
    html += '</div>';

    /* ---- 필터 (v42: 날짜 · 카테고리 + 결제자 · 키워드) */
    html += '<div class="section-title mt16 scroll-anchor" id="exp-sec" style="align-items:center">' +
      '<h2>지출 내역</h2>' +
      '<span class="row gap6">' +
        '<span class="tiny muted" id="exp-count">' + f.count + '건</span>' +
      '</span>' +
    '</div>';
    html += '<div class="chips small" style="margin:0 -16px 6px">' +
      ['all'].concat(days.map(function (d) { return d.key; })).map(function (k) {
        var label = k === 'all' ? '전체' : Core.dayLabel(trip, k);
        return '<button class="chip' + (dayFilter === k ? ' active' : '') + '" data-action="filter-day" data-day="' + k + '">' + label + '</button>';
      }).join('') + '</div>';
    html += '<div class="chips small" style="margin:0 -16px 6px">' +
      ['all'].concat(Core.EXP_CATS.map(function (c) { return c.key; })).map(function (k) {
        var label = k === 'all' ? '카테고리 전체' : Core.expCat(k).label;
        return '<button class="chip' + (catFilter === k ? ' active' : '') + '" data-action="filter-cat" data-cat="' + k + '">' + label + '</button>';
      }).join('') + '</div>';
    /* v42: 결제자 침 — 일행마다 하나씩, 결제자를 모르는 지출이 있으면 '결제자 미정'을 더한다 */
    html += '<div class="chips small payer-chips" style="margin:0 -16px 8px">' +
      ['all'].concat(f.payerKeys).map(function (k) {
        var label = k === 'all' ? '결제자 전체' : k === 'none' ? '결제자 미정' : (Store.memberName(trip, k) || '이름 없음');
        return '<button class="chip payer' + (payerFilter === k ? ' active' : '') + '" data-action="filter-payer" data-payer="' + UI.esc(k) + '">' +
          (k === 'none' ? '❓ ' : '') + UI.esc(label) + '</button>';
      }).join('') + '</div>';
    /* v42: 키워드 검색 — 입력 중에는 목록 영역만 다시 그려 커서·한글 조합을 유지한다 */
    html += '<div class="exp-search">' +
      '<span class="es-ic">' + UI.icon('search', 15) + '</span>' +
      '<input id="exp-kw" class="es-input" type="search" value="' + UI.esc(f.kw) + '" placeholder="식당·항목·메모 검색"' +
        ' autocomplete="off" enterkeyhint="search" aria-label="지출 키워드 검색">' +
      '<button type="button" class="es-clear" id="exp-kw-clear" data-action="filter-kw-clear" aria-label="검색어 지우기"' +
        (f.kw ? '' : ' style="display:none"') + '>' + UI.icon('close', 14) + '</button>' +
    '</div>';

    /* v42: 필터된 건수·합계 */
    html += '<div class="exp-sum" id="exp-sum">' + S.moneySummaryHtml(f) + '</div>';

    /* ---- 내역 */
    html += '<div id="exp-list">' + S.moneyListHtml(trip, f) + '</div>';

    /* ---- 정산 */
    var set = Core.settle(trip, data);
    html += '<div class="card pad mt16">' +
      '<div class="section-title"><h2>정산 (N/1)</h2>' +
      '<span class="row gap6"><span class="hint">' + (trip.members || []).length + '명 기준</span>' +
        '<button class="btn xs btn-ghost" data-action="copy-settle">📋 정산 내역 복사</button></span></div>';
    if (!(trip.members || []).length) {
      html += '<div class="empty-settle">일행을 먼저 등록해 주세요.</div>';
    } else {
      html += set.rows.map(function (r) {
        var cls = r.balance > 0.5 ? 'pos' : (r.balance < -0.5 ? 'neg' : 'zero');
        var txt = r.balance > 0.5 ? '+' + Core.fmt(r.balance) : (r.balance < -0.5 ? '-' + Core.fmt(-r.balance) : '0');
        return '<div class="settle-row">' +
          '<span class="nm">' + UI.avatar(r.name) + '<span>' + UI.esc(r.name) + '</span></span>' +
          '<span class="nums">냈음 ' + Core.fmt(r.paid) + '<br>부담 ' + Core.fmt(r.owed) + '</span>' +
          '<span class="bal ' + cls + '">' + txt + '</span>' +
        '</div>';
      }).join('');

      /* v46: 이렇게 보내면 정산 끝 → '최소 이체 요약' (그리디 채무자·채권자 매칭) + 카톡 공유용 원터치 복사 */
      html += S.minTransferHtml(trip, set, null, t);
      if (set.excluded > 0) {
        html += '<div class="hintline" style="margin-top:10px">🔒 나만 보기로 표시한 ' + Core.won(set.excluded) + '은(는) 정산에서 빠졌어요.</div>';
      }
      /* v37: 결제자를 알 수 없는 지출은 정산에서 빼고 이유를 알린다
         v46: 안내 문구를 원터치 버튼으로 — 누르면 결제자 미정 필터를 켜고 지출 내역으로 부드럽게 내려간다 */
      if (set.unassignedCount > 0) {
        html += '<button type="button" class="unassigned-link" data-action="filter-unassigned">' +
          '<span>⚠️ 결제자를 알 수 없는 지출 ' + set.unassignedCount + '건(' + Core.won(set.unassigned) + ')은 정산에서 뺐어요</span>' +
          '<span class="ul-go">눌러서 이 지출만 보기 →</span></button>';
      }
    }
    html += '</div>';

    html += '</div>';
    return html;
  };

  /* ================================================ v46: 최소 이체 요약
     · Core.settle()의 잔액(rows)을 받아 채무자(잔액 -)와 채권자(잔액 +)를 큰 금액부터
       그리디로 맞짝지어 이체 횟수를 줄인다 (Core.settle 의 transfers 와 같은 규칙).
     · 화면 표시와 카톡 공유 문구가 같은 계산을 쓰도록 순수 함수로 둔다. */
  S.minTransfers = function (rows) {
    var debtors = [], creditors = [];
    (rows || []).forEach(function (r) {
      if (!r) return;
      var bal = Math.round(Number(r.balance) || 0);
      if (bal < 0) debtors.push({ id: r.id, name: r.name || '', amount: -bal });
      else if (bal > 0) creditors.push({ id: r.id, name: r.name || '', amount: bal });
    });
    debtors.sort(function (a, b) { return b.amount - a.amount; });
    creditors.sort(function (a, b) { return b.amount - a.amount; });
    var transfers = [], i = 0, j = 0, guard = 0;
    while (i < debtors.length && j < creditors.length && guard++ < 500) {
      var amt = Math.min(debtors[i].amount, creditors[j].amount);
      if (amt >= 1) {
        transfers.push({
          fromId: debtors[i].id, fromName: debtors[i].name,
          toId: creditors[j].id, toName: creditors[j].name,
          amount: Math.round(amt)
        });
      }
      debtors[i].amount -= amt;
      creditors[j].amount -= amt;
      if (debtors[i].amount < 0.5) i++;
      if (creditors[j].amount < 0.5) j++;
    }
    var total = 0;
    transfers.forEach(function (tr) { total += tr.amount; });
    return { transfers: transfers, count: transfers.length, total: total };
  };

  /** v46: 카톡에 그대로 붙여넣을 '최소 이체 요약' 문구 (평문 — HTML 아님) */
  S.shareTransferText = function (trip, data) {
    var set = Core.settle(trip, data);
    var t = Core.totals(trip, data);
    var plan = S.minTransfers(set.rows);
    var members = (trip && trip.members) || [];
    var shared = Math.max(0, t.total - t.personal);
    var avg = members.length ? Math.round(shared / members.length) : 0;
    var lines = [];
    lines.push('[' + ((trip && trip.name) || '여행') + '] 정산 · 최소 이체');
    lines.push('총지출 ' + Core.won(shared) + ' · ' + members.length + '명 · 1인 평균 ' + Core.won(avg));
    if (t.personal > 0) lines.push('(나만 보기 ' + Core.won(t.personal) + ' 제외)');
    if (set.unassignedCount > 0) lines.push('(결제자 미정 ' + set.unassignedCount + '건 ' + Core.won(set.unassigned) + '은 빼고 계산했어요)');
    lines.push('');
    if (plan.count) {
      lines.push('💸 ' + plan.count + '번만 이체하면 정산 끝! (총 ' + Core.won(plan.total) + ')');
      plan.transfers.forEach(function (tr, i) {
        lines.push((i + 1) + '. ' + tr.fromName + ' → ' + tr.toName + ' : ' + Core.won(tr.amount));
      });
    } else {
      lines.push('✅ ' + (set.hint || '정산할 금액이 없어요'));
    }
    return lines.join('\n');
  };

  /** v46: 정산 카드 안의 최소 이체 요약 박스 (이체 목록 + 카톡 공유용 복사 버튼 + 상태 문구) */
  S.minTransferHtml = function (trip, set, plan, t) {
    plan = plan || S.minTransfers((set && set.rows) || []);
    t = t || Core.totals(trip, trip && trip.data);
    var count = plan.count;
    var html = '<div class="min-xfer" id="min-xfer">' +
      '<div class="mx-head"><b>최소 이체 요약</b>' +
        (count
          ? '<span class="mx-count">최소 ' + count + '건 · ' + Core.won(plan.total) + '</span>'
          : '<span class="mx-count ok">이체할 돈 없음</span>') +
      '</div>';
    if (count) {
      html += '<div class="mx-list">' + plan.transfers.map(function (tr, i) {
        return '<div class="mx-row">' +
          '<span class="mx-no">' + (i + 1) + '</span>' +
          '<span class="mx-from">' + UI.esc(tr.fromName) + '</span>' +
          '<span class="arrow">' + UI.icon('swap', 14) + '</span>' +
          '<span class="mx-to">' + UI.esc(tr.toName) + '</span>' +
          '<span class="amt">' + Core.won(tr.amount) + '</span>' +
        '</div>';
      }).join('') + '</div>';
    } else {
      html += '<div class="mx-empty">✅ ' + UI.esc((set && set.hint) || '정산할 금액이 없어요') + '</div>';
    }
    html += '<div class="mx-foot">' +
        '<span class="mx-status" id="mx-status" role="status"></span>' +
        '<button type="button" class="btn xs btn-soft mx-copy" data-action="copy-min-xfer">' +
          UI.icon('share', 13) + '카톡 공유용 복사</button>' +
      '</div>' +
    '</div>';
    return html;
  };

  /* ----------------------------------- v41: 화면 성향(#15) 알뜰 정산형 요약 */
  S.moneyBrief = function (trip) {
    var t = Core.totals(trip, trip.data);
    var b = Core.budgetStatus(trip, trip.data);
    var n = (trip.members || []).length;
    var avg = n ? Math.round(t.shared / n) : 0;
    var tr = (Core.settle(trip, trip.data) || {}).transfers || [];
    var tone = b.state === 'over' ? 'red' : b.state === 'warn' ? 'amber' : 'ok';
    var first = tr[0];
    var barW = Math.max(0, Math.min(100, b.pct));
    return '<div class="mode-brief budget" data-mode="budget">' +
      '<div class="mb-head"><span class="mb-e" aria-hidden="true">💰</span><b>알뜰 정산형 · 돈 요약</b>' +
        '<span class="hint">' + (n ? n + '명 기준' : '일행 없음') + '</span></div>' +
      '<div class="mb-grid">' +
        '<div class="mb-cell"><span class="k">총 지출</span><b>' + Core.won(t.total) + '</b><small>원화 환산</small></div>' +
        '<div class="mb-cell"><span class="k">1인 평균</span><b>' + Core.won(avg) + '</b><small>정산 대상 기준</small></div>' +
        '<div class="mb-cell ' + (b.budget ? tone : '') + '"><span class="k">목표 예산</span><b>' +
          (b.budget ? b.pct + '%' : '미정') + '</b><small>' +
          (b.budget ? (b.state === 'over' ? '목표보다 ' + Core.won(b.over) + ' 초과' : '남은 ' + Core.won(Math.max(0, b.remaining))) : '목표를 정하면 진행률을 봐요') +
          '</small></div>' +
        '<div class="mb-cell"><span class="k">정산 송금</span><b>' + (tr.length ? tr.length + '건' : '없음') + '</b><small>' +
          (first ? UI.esc(first.fromName + ' → ' + first.toName + ' ' + Core.won(first.amount)) : UI.esc('정산이 맞아떨어져요')) +
          '</small></div>' +
      '</div>' +
      (b.budget ? '<div class="progress bud-bar"><div class="fill ' + tone + '" style="width:' + barW + '%"></div></div>' : '') +
      '<div class="mb-links">' +
        '<button type="button" class="btn xs btn-soft" data-action="set-budget">' + (b.budget ? '목표 예산 수정' : '목표 예산 정하기') + '</button>' +
        (n ? '<button type="button" class="btn xs btn-ghost" data-action="copy-settle">정산 내역 복사</button>' : '') +
      '</div>' +
    '</div>';
  };

  /* ------------------------------------------------- v33: 목표 예산 카드 */
  S.budgetCard = function (trip, b) {
    b = b || Core.budgetStatus(trip, trip.data);
    if (!b.budget) {
      return '<div class="card pad mt12 budget-card">' +
        '<div class="section-title"><h2>목표 예산</h2><span class="hint">아직 정하지 않았어요</span></div>' +
        '<div class="hintline">목표 금액을 넣으면 <b>공동 지출</b>이 80%·100%에 닿을 때 바로 알려 드려요.</div>' +
        '<button class="btn btn-soft sm mt8" data-action="set-budget">' + UI.icon('wallet', 15) + '목표 예산 정하기</button>' +
      '</div>';
    }
    var tone = b.state === 'over' ? 'red' : (b.state === 'warn' ? 'amber' : 'ok');
    var barW = Math.max(0, Math.min(100, b.pct));
    var right = b.state === 'over'
      ? '<span class="bud-pill red">목표보다 ' + Core.won(b.over) + ' 초과</span>'
      : b.state === 'warn'
        ? '<span class="bud-pill amber">목표의 ' + b.pct + '% · 남은 ' + Core.won(Math.max(0, b.remaining)) + '</span>'
        : '<span class="bud-pill ok">남은 ' + Core.won(Math.max(0, b.remaining)) + '</span>';
    return '<div class="card pad mt12 budget-card ' + tone + '">' +
      '<div class="section-title"><h2>목표 예산</h2>' +
        '<span class="row gap6"><span class="hint">' + b.pct + '% 사용</span>' +
        '<button class="btn xs btn-ghost" data-action="set-budget">수정</button></span></div>' +
      '<div class="bud-top"><b>' + Core.fmt(b.spent) + '원</b><span class="muted"> / ' + Core.fmt(b.budget) + '원</span>' + right + '</div>' +
      '<div class="bud-scope">공동 지출 기준</div>' +
      '<div class="progress bud-bar"><div class="fill ' + tone + '" style="width:' + barW + '%"></div></div>' +
      (b.state === 'over'
        ? '<div class="hintline red">목표를 ' + Core.won(b.over) + ' 넘었어요. 남은 지출을 줄이거나 목표를 다시 정해 보세요.</div>'
        : b.state === 'warn'
          ? '<div class="hintline amber">목표의 ' + b.pct + '%를 써서 ' + Core.won(Math.max(0, b.remaining)) + ' 남았어요.</div>'
          : '<div class="hintline">목표까지 ' + Core.won(Math.max(0, b.remaining)) + ' 남았어요.</div>') +
      '<div class="hintline">' + UI.esc(Core.budgetScopeText(b)) + '</div>' +
    '</div>';
  };

  /* ------------------------------------ v42(#28): 결제자·키워드 필터
     · 날짜·카테고리에 더해 결제자(일행)별로 보고, 식당·항목·메모를 키워드로 찾는다
     · 좌표나 결제자가 없는 지출도 '결제자 미정'으로 모아 볼 수 있게 남긴다 */
  S.moneyFilterOf = function (trip, view) {
    view = view || {};
    var all = ((trip.data && trip.data.expenses) || []).slice();
    var dayKeys = Core.dayList(trip).map(function (d) { return d.key; });
    var dayFilter = view.mDay || 'all';
    if (dayFilter !== 'all' && dayKeys.indexOf(dayFilter) < 0) dayFilter = 'all';
    var catFilter = view.mCat || 'all';
    if (catFilter !== 'all' && !Core.EXP_CATS.some(function (c) { return c.key === catFilter; })) catFilter = 'all';
    var memberIds = (trip.members || []).map(function (m) { return m.id; });
    var payerFilter = view.mPayer || 'all';
    if (payerFilter !== 'all' && payerFilter !== 'none' && memberIds.indexOf(payerFilter) < 0) payerFilter = 'all';
    /* 결제자를 모르는 지출이 있는지 — 있으면 '결제자 미정' 침을 따로 띄운다 */
    var unassigned = all.filter(function (e) { return !Store.memberName(trip, e.payerId); }).length;
    var payerKeys = memberIds.slice();
    if (unassigned) payerKeys.push('none');
    var kw = String(view.mKw == null ? '' : view.mKw).trim();
    var low = kw.toLowerCase();
    var list = all.filter(function (e) {
      if (dayFilter !== 'all' && e.dayKey !== dayFilter) return false;
      if (catFilter !== 'all' && e.category !== catFilter) return false;
      if (payerFilter === 'none') { if (Store.memberName(trip, e.payerId)) return false; }
      else if (payerFilter !== 'all' && e.payerId !== payerFilter) return false;
      if (low) {
        var hay = [e.title, e.memo, Core.expCat(e.category).label].map(function (x) {
          return String(x == null ? '' : x);
        }).join(' ').toLowerCase();
        if (hay.indexOf(low) < 0) return false;
      }
      return true;
    });
    list = Core.orderExpenses(trip, list);
    var sum = 0;
    list.forEach(function (e) { sum += Core.expenseKRW(e, trip); });
    return {
      list: list, count: list.length, sum: sum, total: all.length, unassigned: unassigned,
      dayFilter: dayFilter, catFilter: catFilter, payerFilter: payerFilter,
      payerKeys: payerKeys, kw: kw,
      filtered: dayFilter !== 'all' || catFilter !== 'all' || payerFilter !== 'all' || !!kw
    };
  };

  /** 필터된 건수·합계 한 줄 */
  S.moneySummaryHtml = function (f) {
    var html = '<b>' + f.count + '건</b><span class="es-sep">·</span>합계 <b>' + Core.won(f.sum) + '</b>';
    if (f.count !== f.total) html += '<span class="es-rest">전체 ' + f.total + '건 중</span>';
    if (f.kw) html += '<span class="es-kw">“' + UI.esc(f.kw) + '”</span>';
    if (f.filtered) {
      html += '<button type="button" class="btn xs btn-ghost es-reset" data-action="filter-reset">필터 지우기</button>';
    }
    return html;
  };

  /** 필터된 지출 목록 (날짜별 묶음) */
  S.moneyListHtml = function (trip, f) {
    if (!f.count) {
      return '<div class="empty"><div class="emo">🧾</div><h3>' + (f.filtered ? '조건에 맞는 지출이 없어요' : '지출이 없어요') + '</h3>' +
        '<p>' + (f.filtered ? '필터나 검색어를 바꾸면 다른 지출이 보여요.' :
          (f.total ? '필터를 바꾸면 다른 지출이 보여요.' : '여행 중 쓴 돈을 기록하면 정산까지 자동으로 계산돼요.')) + '</p>' +
        '<div class="btn-row">' + (f.filtered
          ? '<button class="btn btn-soft" data-action="filter-reset">필터 지우기</button>'
          : '<button class="btn btn-soft" data-action="add-expense">' + UI.icon('plus') + '지출 추가</button>') + '</div></div>';
    }
    var groups = {}, order = [];
    f.list.forEach(function (e) {
      var k = e.dayKey || 'prep';
      if (!groups[k]) { groups[k] = []; order.push(k); }
      groups[k].push(e);
    });
    var html = '<div class="card pad" style="padding:4px 15px">';
    order.forEach(function (k) {
      var sum = groups[k].reduce(function (a, e) { return a + Core.expenseKRW(e, trip); }, 0);
      html += '<div class="day-head" style="margin-top:12px">' +
        '<span>' + Core.dayLabel(trip, k) + '</span>' +
        '<span class="tiny muted">' + Core.daySubLabel(trip, k) + '</span>' +
        '<span class="line"></span><span class="sum">' + Core.fmt(sum) + '원</span></div>';
      html += groups[k].map(function (e) { return S.expRow(trip, e); }).join('');
    });
    return html + '</div>';
  };

  /** 키워드 입력용 — 화면 전체를 다시 그리지 않고 목록·건수·합계만 바꿔 끼운다
      (다시 그리면 입력 중인 한글 조합과 커서가 끊긴다) */
  S.moneyRefresh = function (trip, view) {
    if (!trip) return null;
    var doc = root.document;
    if (!doc) return null;
    var f = S.moneyFilterOf(trip, view);
    var list = doc.getElementById('exp-list');
    var sum = doc.getElementById('exp-sum');
    var cnt = doc.getElementById('exp-count');
    if (list) list.innerHTML = S.moneyListHtml(trip, f);
    if (sum) sum.innerHTML = S.moneySummaryHtml(f);
    if (cnt) cnt.textContent = f.count + '건';
    var clr = doc.getElementById('exp-kw-clear');
    if (clr && clr.style) clr.style.display = f.kw ? '' : 'none';
    return f;
  };

  S.expRow = function (trip, e) {
    var cat = Core.expCat(e.category);
    var krw = Core.expenseKRW(e, trip);
    var foreign = e.currency && e.currency !== 'KRW';
    var charged = Number(e.chargedKRW) > 0;
    var payer = Store.memberName(trip, e.payerId) || '결제자 미정';
    var pm = Core.payMethodLabel(e.method);   /* v49: 카드·상품권·계좌이체·기타 (미지정이면 '') */
    var shared = (e.sharedWith && e.sharedWith.length) ? e.sharedWith.length : (trip.members || []).length;
    var subs = [Core.dayLabel(trip, e.dayKey), payer, e.private ? '나만 보기' : shared + '명 함께'];
    if (charged && foreign) subs.push('추정 ' + Core.won(Core.toKRW(e.amount, e.currency, trip.rates, e.rate)));
    return '<button class="exp-row" data-action="edit-expense" data-id="' + UI.esc(e.id) + '" style="width:100%;background:none;border:0;border-bottom:1px solid #F1F4F9;text-align:left">' +
      '<span class="exp-ic" style="background:' + cat.color + '">' + UI.icon(cat.icon, 19) + '</span>' +
      '<span class="exp-main">' +
        '<span class="exp-title">' + UI.esc(e.title || cat.label) +
          (pm ? '<span class="exp-pm">' + UI.esc(pm) + '</span>' : '') +
          (e.private ? ' 🔒' : '') + '</span>' +
        '<span class="exp-sub">' + UI.esc(subs.filter(Boolean).join(' · ')) + '</span>' +
      '</span>' +
      '<span class="exp-amt">' +
        '<span class="a">' + (foreign ? Core.amtLabel(e.amount, e.currency) : Core.won(e.amount)) + '</span>' +
        (charged ? '<span class="b charge">카드 ' + Core.won(e.chargedKRW) + '</span>' :
          (foreign ? '<span class="b">' + Core.won(krw) + '</span>' : '')) +
      '</span>' +
    '</button>';
  };
  /* ================================================ v46: 원터치 동작
     · filter-unassigned: 정산 카드의 '결제자 미정 N건' → 결제자 미정 필터를 켜고 지출 내역으로 이동
     · copy-min-xfer: 최소 이체 요약을 카톡 공유용으로 복사 (클립보드 실패 시 폴백 → 직접 복사 시트) */
  function scrollToExpenseList() {
    var doc = root.document;
    if (!doc) return;
    var go = function () {
      var target = doc.getElementById('exp-sec') || doc.getElementById('exp-list');
      if (!target || typeof target.scrollIntoView !== 'function') return;
      try { target.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
      catch (e) { target.scrollIntoView(); }
    };
    if (typeof root.requestAnimationFrame === 'function') {
      /* render()가 이전 스크롤 위치를 되돌리는 rAF 뒤에 실행되어야 해서 두 프레임 기다린다 */
      root.requestAnimationFrame(function () { root.requestAnimationFrame(go); });
    } else {
      setTimeout(go, 0);
    }
  }
  /* v50: 일정 카드 지출 배지(2건 이상)에서 가계부 탭으로 넘어올 때 지출 내역으로 스크롤 */
  S.scrollToExpenses = scrollToExpenseList;
  A['filter-unassigned'] = function () {
    var view = TL.App && TL.App.view;
    if (!view) return;
    view.mDay = 'all';
    view.mCat = 'all';
    view.mPayer = 'none';
    view.mKw = '';
    if (TL.App && TL.App.render) TL.App.render();
    scrollToExpenseList();
  };

  function setMinXferStatus(msg, ok) {
    var doc = root.document;
    var el = doc && doc.getElementById ? doc.getElementById('mx-status') : null;
    if (!el) return;
    el.textContent = msg || '';
    el.className = 'mx-status' + (msg ? (ok ? ' ok' : ' err') : '');
  }
  A['copy-min-xfer'] = function () {
    var trip = TL.App && TL.App.currentTrip ? TL.App.currentTrip() : null;
    if (!trip) return;
    var text = S.shareTransferText(trip, trip.data);
    var p;
    try { p = UI.copyAsync(text); } catch (e) { p = Promise.resolve(false); }
    Promise.resolve(p).catch(function () {
      /* navigator.clipboard가 없거나 거절된 경우 — textarea 폴백을 한 번 더 시도 */
      try { return !!(UI.fallbackCopy && UI.fallbackCopy(text)); } catch (e2) { return false; }
    }).then(function (ok) {
      if (ok) {
        setMinXferStatus('복사했어요 · 카톡에 붙여넣으세요 ✓', true);
        UI.toast('최소 이체 요약을 복사했어요 · 카톡에 붙여넣으세요', 2400);
        return;
      }
      setMinXferStatus('자동 복사가 안 돼요 · 아래 시트에서 길게 눌러 복사해 주세요', false);
      if (TL.Dialogs && TL.Dialogs.settleTextSheet) TL.Dialogs.settleTextSheet(text);
      else UI.toast('복사에 실패했어요 · 직접 선택해 복사해 주세요', 3000);
    });
  };
})(typeof window !== 'undefined' ? window : globalThis);
