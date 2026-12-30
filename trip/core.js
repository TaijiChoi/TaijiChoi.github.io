/* 트립로그 — 순수 로직 (DOM 없음)
   dates · currency · totals · N/1 settlement · CSV
   브라우저와 테스트 러너 양쪽에서 쓸 수 있도록 전역 네임스페이스에 붙인다. */
(function (root) {
  'use strict';
  var TL = (root.TL = root.TL || {});
  var Core = (TL.Core = {});

  /* ---------------------------------------------------------------- ids */
  var seq = 0;
  Core.uid = function (prefix) {
    seq = (seq + 1) % 100000;
    return (prefix || 'id') + '_' + Date.now().toString(36) + seq.toString(36) + Math.random().toString(36).slice(2, 6);
  };

  Core.num = function (v, def) {
    var n = Number(String(v == null ? '' : v).replace(/[,\s₩원]/g, ''));
    return isFinite(n) ? n : (def == null ? 0 : def);
  };
  Core.clamp = function (n, lo, hi) { return Math.min(hi, Math.max(lo, n)); };

  /* ------------------------------------------------------------ format */
  function group(s) { return s.replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  Core.fmt = function (n, dec) {
    var v = Number(n);
    if (!isFinite(v)) v = 0;
    dec = dec || 0;
    var fixed = dec > 0 ? v.toFixed(dec) : String(Math.round(v));
    var sign = '';
    if (fixed.charAt(0) === '-') { sign = '-'; fixed = fixed.slice(1); }
    var parts = fixed.split('.');
    return sign + group(parts[0]) + (parts[1] ? '.' + parts[1] : '');
  };
  Core.won = function (krw) { return Core.fmt(krw) + '원'; };
  Core.pct = function (a, b) { return b > 0 ? Math.round((a / b) * 100) : 0; };

  /* ---------------------------------------------------------- currency */
  // rate = 1단위당 원화. 참고용 기본값이며 사용자가 직접 고칠 수 있다.
  Core.CURRENCIES = [
    { code: 'KRW', symbol: '₩', name: '대한민국 원', dec: 0, rate: 1 },
    { code: 'JPY', symbol: '¥', name: '일본 엔', dec: 0, rate: 9.4 },
    { code: 'USD', symbol: '$', name: '미국 달러', dec: 2, rate: 1375 },
    { code: 'EUR', symbol: '€', name: '유로', dec: 2, rate: 1490 },
    { code: 'VND', symbol: '₫', name: '베트남 동', dec: 0, rate: 0.054 },
    { code: 'THB', symbol: '฿', name: '태국 바트', dec: 2, rate: 38.5 },
    { code: 'IDR', symbol: 'Rp', name: '인도네시아 루피아', dec: 0, rate: 0.088 },
    { code: 'TWD', symbol: 'NT$', name: '대만 달러', dec: 0, rate: 42 },
    { code: 'CNY', symbol: '¥', name: '중국 위안', dec: 2, rate: 190 },
    { code: 'HKD', symbol: 'HK$', name: '홍콩 달러', dec: 2, rate: 176 },
    { code: 'SGD', symbol: 'S$', name: '싱가포르 달러', dec: 2, rate: 1020 },
    { code: 'PHP', symbol: '₱', name: '필리핀 페소', dec: 0, rate: 24 },
    { code: 'MYR', symbol: 'RM', name: '말레이시아 링깃', dec: 2, rate: 310 },
    { code: 'AUD', symbol: 'A$', name: '호주 달러', dec: 2, rate: 900 },
    { code: 'GBP', symbol: '£', name: '영국 파운드', dec: 2, rate: 1745 }
  ];
  Core.DEFAULT_RATES = (function () {
    var o = {};
    Core.CURRENCIES.forEach(function (c) { o[c.code] = c.rate; });
    return o;
  })();
  /** 여행 설정에 빠른 환율로 보여 줄 통화 (v22: 인도네시아 루피아 포함) */
  Core.QUICK_RATES = ['JPY', 'USD', 'EUR', 'THB', 'VND', 'IDR'];
  Core.curInfo = function (code) {
    for (var i = 0; i < Core.CURRENCIES.length; i++) if (Core.CURRENCIES[i].code === code) return Core.CURRENCIES[i];
    return { code: code || 'KRW', symbol: code || '₩', name: code || '원', dec: 0, rate: 1 };
  };
  Core.rateOf = function (rates, code) {
    if (!code || code === 'KRW') return 1;
    var r = rates && Number(rates[code]);
    if (isFinite(r) && r > 0) return r;
    var d = Core.DEFAULT_RATES[code];
    return isFinite(d) && d > 0 ? d : 1;
  };
  Core.toKRW = function (amount, code, rates, customRate) {
    var amt = Core.num(amount, 0);
    if (!code || code === 'KRW') return Math.round(amt);
    var r = isFinite(Number(customRate)) && Number(customRate) > 0 ? Number(customRate) : Core.rateOf(rates, code);
    return Math.round(amt * r);
  };
  Core.amtLabel = function (amount, code) {
    var c = Core.curInfo(code);
    return c.symbol + Core.fmt(amount, c.dec);
  };

  /* ------------------------------------------------------------- dates */
  var WD = ['일', '월', '화', '수', '목', '금', '토'];
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  Core.pad = pad;
  Core.iso = function (d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  Core.todayISO = function () { return Core.iso(new Date()); };

  /** 'YYYY-MM-DD' → Date. 달력에 없는 날짜(2026-02-30)는 다음 달로 굴리지 않고 null */
  Core.parse = function (isoStr) {
    if (!isoStr) return null;
    var m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(String(isoStr).trim());
    if (!m) return null;
    var y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    if (!(mo >= 1 && mo <= 12) || !(d >= 1 && d <= 31)) return null;
    var dt = new Date(y, mo - 1, d);
    // 2월 30일처럼 없는 날짜는 Date가 다음 달로 넘겨 버린다 — 되돌아온 값이 같을 때만 인정한다
    if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
    return dt;
  };
  /** 'YYYY-MM-DD' 형식이면서 달력에 실제로 있는 날짜인가 */
  Core.isRealISODate = function (isoStr) {
    return !!Core.parse(isoStr);
  };
  Core.addDays = function (isoStr, n) {
    var d = Core.parse(isoStr) || new Date();
    d.setDate(d.getDate() + Number(n || 0));
    return Core.iso(d);
  };
  Core.diffDays = function (aISO, bISO) {
    var a = Core.parse(aISO), b = Core.parse(bISO);
    if (!a || !b) return 0;
    return Math.round((b - a) / 86400000);
  };
  Core.isoLabel = function (isoStr) {
    var d = Core.parse(isoStr);
    if (!d) return '';
    return (d.getMonth() + 1) + '.' + d.getDate() + ' (' + WD[d.getDay()] + ')';
  };
  Core.isoFullLabel = function (isoStr) {
    var d = Core.parse(isoStr);
    if (!d) return '';
    return d.getFullYear() + '.' + pad(d.getMonth() + 1) + '.' + pad(d.getDate()) + ' (' + WD[d.getDay()] + ')';
  };
  Core.rangeLabel = function (start, end) {
    if (!start) return '';
    if (!end || end === start) return Core.isoLabel(start);
    var a = Core.parse(start), b = Core.parse(end);
    var sameYear = a && b && a.getFullYear() === b.getFullYear();
    return (sameYear ? '' : (a ? a.getFullYear() + '.' : '')) + Core.isoLabel(start) + ' ~ ' + Core.isoLabel(end);
  };
  Core.nights = function (start, end) {
    var n = Core.diffDays(start, end);
    return Math.max(0, n);
  };
  /** 시간 문자열 → { hour: 0~23 | null, minute: 0~59 } (비었거나 못 읽으면 hour=null) */
  Core.timeParts = function (v) {
    var t = Core.normTime(v);
    var m = /^(\d{2}):(\d{2})$/.exec(String(t || ''));
    if (!m) return { hour: null, minute: 0 };
    var h = Number(m[1]), mi = Number(m[2]);
    if (!(h >= 0 && h <= 23) || !(mi >= 0 && mi <= 59)) return { hour: null, minute: 0 };
    return { hour: h, minute: mi };
  };
  /** 시·분 → 'HH:MM'. 분을 못 읽으면 :00, 시가 없으면 '' */
  Core.makeTime = function (hour, minute) {
    var h = Number(hour);
    if (hour === '' || hour == null || !isFinite(h) || h < 0 || h > 23) return '';
    var mi = Number(minute);
    if (minute === '' || minute == null || !isFinite(mi) || mi < 0 || mi > 59) mi = 0;
    return (h < 10 ? '0' : '') + Math.round(h) + ':' + (mi < 10 ? '0' : '') + Math.round(mi);
  };
  /** 시간 칩에 보일 이름: 0~11시는 오전, 12~23시는 오후 */
  Core.hourLabel = function (hour) {
    var h = Number(hour);
    if (!isFinite(h) || h < 0 || h > 23) return '';
    if (h < 12) return '오전 ' + (h === 0 ? 12 : h);
    return '오후 ' + (h === 12 ? 12 : h - 12);
  };
  /** 시간 표시 문구: '오후 2시 30분' / '시간 미정' */
  Core.timeLabel = function (v) {
    var p = Core.timeParts(v);
    return p.hour == null ? '시간 미정' : Core.hourLabel(p.hour) + '시 ' + p.minute + '분';
  };
  /** 그 날 마지막 일정 + 1시간을 기본 시간으로 (일정이 없으면 09:00, 23:30을 넘지 않는다) */
  Core.nextScheduleTime = function (schedules, dayKey) {
    var latest = -1;
    (schedules || []).forEach(function (s) {
      if (!s || (dayKey && s.dayKey !== dayKey)) return;
      var p = Core.timeParts(s.time);
      if (p.hour == null) return;
      var mins = p.hour * 60 + p.minute;
      if (mins > latest) latest = mins;
    });
    var base = latest >= 0 ? latest + 60 : 9 * 60;
    var cap = 23 * 60 + 30;
    if (base > cap) base = cap;
    return Core.makeTime(Math.floor(base / 60), base % 60);
  };
  /** '930' → '09:30', '14:5' → '14:05', 빈 값은 '' */
  Core.normTime = function (v) {
    var s = String(v == null ? '' : v).trim();
    if (!s) return '';
    var h, m;
    if (/^\d{1,2}:\d{1,2}$/.test(s)) {
      var p = s.split(':');
      h = Number(p[0]); m = Number(p[1]);
    } else {
      var d = s.replace(/[^\d]/g, '');
      if (d.length === 1 || d.length === 2) { h = Number(d); m = 0; }
      else if (d.length === 3) { h = Number(d.slice(0, 1)); m = Number(d.slice(1)); }
      else if (d.length === 4) { h = Number(d.slice(0, 2)); m = Number(d.slice(2)); }
      else return s;
    }
    if (!(h >= 0 && h <= 23) || !(m >= 0 && m <= 59)) return s;
    return pad(h) + ':' + pad(m);
  };

  Core.dday = function (trip) {
    if (!trip || !trip.startDate) return '';
    var today = Core.todayISO();
    var toStart = Core.diffDays(today, trip.startDate);
    var toEnd = Core.diffDays(today, trip.endDate || trip.startDate);
    if (toStart > 0) return 'D-' + toStart;
    if (toStart === 0) return 'D-DAY';
    if (toEnd >= 0) return '여행 중';
    return '다녀옴';
  };
  Core.tripDayCount = function (trip) {
    if (!trip || !trip.startDate) return 1;
    var n = Core.diffDays(trip.startDate, trip.endDate || trip.startDate) + 1;
    return Core.clamp(n, 1, 60);
  };
  /** [{key:'prep',label:'사전준비'}, {key:'d1',label:'Day 1',date:'2026-12-05'}, ...] */
  Core.dayList = function (trip) {
    var out = [{ key: 'prep', label: '사전준비', date: null }];
    var n = Core.tripDayCount(trip);
    for (var i = 1; i <= n; i++) {
      out.push({ key: 'd' + i, label: 'Day ' + i, date: Core.addDays(trip.startDate, i - 1) });
    }
    return out;
  };
  Core.dayInfo = function (trip, key) {
    var list = Core.dayList(trip);
    for (var i = 0; i < list.length; i++) if (list[i].key === key) return list[i];
    return list[0];
  };
  Core.dayLabel = function (trip, key) { return Core.dayInfo(trip, key).label; };
  Core.daySubLabel = function (trip, key) {
    var d = Core.dayInfo(trip, key);
    return d.date ? Core.isoLabel(d.date) : '출발 전';
  };
  Core.dayIndex = function (trip, key) {
    var list = Core.dayList(trip);
    for (var i = 0; i < list.length; i++) if (list[i].key === key) return i;
    return 0;
  };
  Core.dayKeyOfDate = function (trip, isoStr) {
    if (!trip || !trip.startDate || !isoStr) return 'prep';
    var n = Core.diffDays(trip.startDate, isoStr);
    if (n < 0) return 'prep';
    return 'd' + (Core.clamp(n, 0, Core.tripDayCount(trip) - 1) + 1);
  };

  /* ---------------------------------------------------------- calendar */
  /** 실제로 존재하는 'YYYY-MM-DD'인지 (2026-02-30 같은 값 거르기) */
  Core.isISODate = function (s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s == null ? '' : s))) return false;
    var d = Core.parse(s);
    return !!d && Core.iso(d) === String(s);
  };
  Core.monthKeyOf = function (isoStr) {
    var d = Core.parse(isoStr) || new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1);
  };
  Core.monthLabel = function (monthKey) {
    var p = String(monthKey || '').split('-');
    if (p.length < 2) return '';
    return Number(p[0]) + '년 ' + Number(p[1]) + '월';
  };
  Core.shiftMonth = function (monthKey, n) {
    var p = String(monthKey || '').split('-');
    var y = Number(p[0]) || 2000, m = Number(p[1]) || 1;
    var d = new Date(y, m - 1 + Number(n || 0), 1);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1);
  };
  Core.daysInMonth = function (monthKey) {
    var p = String(monthKey || '').split('-');
    var y = Number(p[0]), m = Number(p[1]);
    if (!y || !m) return 31;
    return new Date(y, m, 0).getDate();
  };
  /** 한 달 달력: 앞뒤 달을 채운 6주 × 7일 = 42칸 */
  Core.monthGrid = function (monthKey) {
    var p = String(monthKey || '').split('-');
    var y = Number(p[0]) || 2000, m = Number(p[1]) || 1;
    if (m < 1 || m > 12) {
      y = y + Math.floor((m - 1) / 12);
      m = ((m - 1) % 12 + 12) % 12 + 1;
    }
    var offset = new Date(y, m - 1, 1).getDay();
    var first = new Date(y, m - 1, 1 - offset);
    var today = Core.todayISO();
    var out = [];
    for (var i = 0; i < 42; i++) {
      var d = new Date(first.getFullYear(), first.getMonth(), first.getDate() + i);
      out.push({ iso: Core.iso(d), day: d.getDate(), wd: d.getDay(), out: d.getMonth() !== m - 1, today: Core.iso(d) === today });
    }
    return out;
  };
  Core.monthWeeks = function (monthKey) {
    var g = Core.monthGrid(monthKey), weeks = [];
    for (var i = 0; i < g.length; i += 7) weeks.push(g.slice(i, i + 7));
    return weeks;
  };
  /** 두 날짜를 순서대로 정리 (시작일 > 종료일 방지) */
  Core.rangeOrder = function (a, b) {
    if (!a && !b) return { start: '', end: '' };
    if (!a) return { start: b, end: b };
    if (!b) return { start: a, end: a };
    return a <= b ? { start: a, end: b } : { start: b, end: a };
  };
  Core.isoMD = function (isoStr) {
    var d = Core.parse(isoStr);
    if (!d) return '';
    return (d.getMonth() + 1) + '.' + d.getDate();
  };
  Core.isoMDwd = function (isoStr) {
    var d = Core.parse(isoStr);
    if (!d) return '';
    return (d.getMonth() + 1) + '.' + d.getDate() + ' (' + WD[d.getDay()] + ')';
  };
  Core.stayLabel = function (start, end) {
    if (!Core.isISODate(start)) return '';
    var n = Math.max(0, Core.diffDays(start, Core.isISODate(end) ? end : start));
    return n === 0 ? '당일치기' : n + '박 ' + (n + 1) + '일';
  };
  /** 달력 요약용: '12.5 (토) ~ 12.8 (화) · 3박 4일' */
  Core.rangeSummary = function (start, end) {
    if (!Core.isISODate(start)) return '';
    var e = Core.isISODate(end) ? end : start;
    var a = Core.isoMDwd(start);
    return (e === start ? a : a + ' ~ ' + Core.isoMDwd(e)) + ' · ' + Core.stayLabel(start, e);
  };
  /** 여행 기간 상한(60일) 검사: {ok, days, error} */
  Core.checkRange = function (start, end) {
    if (!Core.isISODate(start) || !Core.isISODate(end)) return { ok: false, days: 0, error: '날짜를 다시 골라 주세요' };
    var r = Core.rangeOrder(start, end);
    var days = Core.diffDays(r.start, r.end) + 1;
    if (days > 60) return { ok: false, days: days, error: '여행 기간은 60일까지 정할 수 있어요' };
    return { ok: true, days: days, start: r.start, end: r.end, error: '' };
  };

  /* --------------------------------------------------------- categories */
  Core.SCHED_CATS = [
    { key: 'sight', label: '관광', icon: 'camera' },
    { key: 'food', label: '식당', icon: 'food' },
    { key: 'cafe', label: '카페', icon: 'cup' },
    { key: 'stay', label: '숙소', icon: 'bed' },
    { key: 'transport', label: '교통', icon: 'transport' },
    { key: 'shop', label: '쇼핑', icon: 'bag' },
    { key: 'etc', label: '기타', icon: 'pin' }
  ];
  Core.EXP_CATS = [
    { key: 'food', label: '식비', icon: 'food', color: '#368FFF' },
    { key: 'stay', label: '숙박', icon: 'bed', color: '#00C7AE' },
    { key: 'transport', label: '교통', icon: 'transport', color: '#7C5CFF' },
    { key: 'shop', label: '쇼핑', icon: 'bag', color: '#FF8A3D' },
    { key: 'ticket', label: '관광·입장', icon: 'camera', color: '#FF5C8A' },
    { key: 'cafe', label: '카페', icon: 'cup', color: '#F5A623' },
    { key: 'etc', label: '기타', icon: 'pin', color: '#8A94A6' }
  ];
  Core.schedCat = function (key) {
    for (var i = 0; i < Core.SCHED_CATS.length; i++) if (Core.SCHED_CATS[i].key === key) return Core.SCHED_CATS[i];
    return Core.SCHED_CATS[Core.SCHED_CATS.length - 1];
  };
  Core.expCat = function (key) {
    for (var i = 0; i < Core.EXP_CATS.length; i++) if (Core.EXP_CATS[i].key === key) return Core.EXP_CATS[i];
    return Core.EXP_CATS[Core.EXP_CATS.length - 1];
  };
  /* v49: 결제수단 — 카드 / 상품권 / 계좌이체 / 기타. 빈 값('')은 미지정(예전 지출은 그대로 미지정) */
  Core.PAY_METHODS = [
    { key: '', label: '미지정' },
    { key: 'card', label: '카드' },
    { key: 'voucher', label: '상품권' },
    { key: 'transfer', label: '계좌이체' },
    { key: 'etc', label: '기타' }
  ];
  Core.payMethod = function (key) {
    var k = String(key == null ? '' : key);
    for (var i = 0; i < Core.PAY_METHODS.length; i++) if (Core.PAY_METHODS[i].key === k) return Core.PAY_METHODS[i];
    return Core.PAY_METHODS[0];
  };
  /** 결제수단 라벨 — 미지정·모르는 값이면 '' (목록 배지·CSV에서 표시를 생략한다) */
  Core.payMethodLabel = function (key) {
    var m = Core.payMethod(key);
    return m.key ? m.label : '';
  };

  /* ------------------------------------------------------------- lists */
  function byOrder(a, b) {
    var oa = isFinite(a.order) ? a.order : 0, ob = isFinite(b.order) ? b.order : 0;
    if (oa !== ob) return oa - ob;
    return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
  }
  Core.sortedSchedules = function (data, dayKey) {
    var list = (data && data.schedules) || [];
    list = list.filter(function (s) { return !dayKey || dayKey === 'all' || s.dayKey === dayKey; });
    return list.slice().sort(function (a, b) {
      var oa = isFinite(a.order) ? a.order : 0, ob = isFinite(b.order) ? b.order : 0;
      if (oa !== ob) return oa - ob;
      return String(a.time || '').localeCompare(String(b.time || ''));
    });
  };
  /** 하루 일정을 시간순으로: 시간 있는 일정을 빠른 시간부터, 시간 없는 일정은 뒤로
      · 같은 시간이면 지금 순서를 그대로 둔다(안정 정렬)
      · 드래그로 정한 순서는 사용자가 이 함수를 부를 때만 바뀐다 */
  Core.sortByTime = function (list) {
    var timed = [], untimed = [];
    (list || []).forEach(function (s, i) {
      if (!s) return;
      var t = Core.normTime(s.time);
      if (/^\d{2}:\d{2}$/.test(t)) timed.push({ s: s, t: t, i: i });
      else untimed.push({ s: s, i: i });
    });
    timed.sort(function (a, b) {
      if (a.t !== b.t) return a.t < b.t ? -1 : 1;
      return a.i - b.i;
    });
    return timed.map(function (x) { return x.s; }).concat(untimed.map(function (x) { return x.s; }));
  };
  /**
   * 새 일정이 그 날 목록에서 들어갈 자리 (v28)
   *  · 시간이 있으면: 같은 시간 뒤, 더 늦은 시간 앞
   *  · 시간이 없으면: 맨 뒤 (시간 없는 일정은 뒤로 모인다)
   * list는 그 날의 기존 일정(정렬된 순서)
   */
  Core.insertIndexByTime = function (list, item) {
    var rows = list || [];
    var t = Core.normTime(item && item.time);
    if (!/^\d{2}:\d{2}$/.test(t)) return rows.length;
    for (var i = 0; i < rows.length; i++) {
      var st = Core.normTime(rows[i] && rows[i].time);
      if (!/^\d{2}:\d{2}$/.test(st)) return i;   // 시간 없는 일정은 뒤로 → 그 앞에 넣는다
      if (st > t) return i;
    }
    return rows.length;
  };
  /** dayKey 순서대로 정렬한 일정 (전체) */
  Core.orderSchedules = function (trip, list) {
    var dayIdx = {};
    Core.dayList(trip).forEach(function (d, i) { dayIdx[d.key] = i; });
    return list.slice().sort(function (a, b) {
      var da = dayIdx[a.dayKey] == null ? 0 : dayIdx[a.dayKey];
      var db = dayIdx[b.dayKey] == null ? 0 : dayIdx[b.dayKey];
      if (da !== db) return da - db;
      var oa = isFinite(a.order) ? a.order : 0, ob = isFinite(b.order) ? b.order : 0;
      if (oa !== ob) return oa - ob;
      return String(a.time || '').localeCompare(String(b.time || ''));
    });
  };
  Core.orderExpenses = function (trip, list) {
    var dayIdx = {};
    Core.dayList(trip).forEach(function (d, i) { dayIdx[d.key] = i; });
    return list.slice().sort(function (a, b) {
      var da = dayIdx[a.dayKey] == null ? 0 : dayIdx[a.dayKey];
      var db = dayIdx[b.dayKey] == null ? 0 : dayIdx[b.dayKey];
      if (da !== db) return da - db;
      return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
    });
  };

  /* ------------------------------------------------------------ totals */
  Core.expenseKRW = function (e, trip) {
    // 카드 실청구액이 있으면 그 금액이 정산·합계의 기준이다 (원래 외화 금액은 그대로 남는다)
    var charged = Number(e && e.chargedKRW);
    if (isFinite(charged) && charged > 0) return Math.round(charged);
    var rate = e.rate;
    var r = isFinite(Number(rate)) && Number(rate) > 0 ? Number(rate) : Core.rateOf(trip && trip.rates, e.currency);
    return Core.toKRW(e.amount, e.currency, trip && trip.rates, r);
  };
  /* ===================================================== v50: 일정 ↔ 지출 연결
     · 지출.schedId 가 일정 id 를 가리키면 그 일정의 지출이다 (일정 카드 '지출 적기'로 만들 때 저장)
     · v50 이전에 일정 카드에서 만든 옛 지출은 schedId 가 없다 — 그때 미리 채우던 제목/메모 규칙
       (제목 = 장소명·일정 이름, v49 메모 = '장소명 · 주소')과 같은 날 일정이 '하나만' 맞을 때만 붙인다
     · 일정이 지워진 고아 지출(schedId 가 살아 있는 일정이 아닌 것)은 어느 카드에도 붙이지 않는다 */
  Core.schedExpenseNames = function (s) {
    var out = [];
    if (!s) return out;
    [s.placeName, s.place, s.title].forEach(function (x) {
      var name = String(x == null ? '' : x).trim();
      if (name && out.indexOf(name) < 0) out.push(name);
    });
    return out;
  };
  /** 명시 연결(schedId)이 없는 옛 지출이 이 일정에서 '지출 적기'로 만들어졌는지 */
  Core.legacyExpenseOfSchedule = function (e, s) {
    if (!e || !s || e.schedId) return false;
    if (String(e.dayKey || 'prep') !== String(s.dayKey || 'prep')) return false;
    var title = String(e.title == null ? '' : e.title).trim();
    var memo = String(e.memo == null ? '' : e.memo).trim();
    if (!title && !memo) return false;
    var names = Core.schedExpenseNames(s);
    for (var i = 0; i < names.length; i++) {
      var nm = names[i];
      if (title && title === nm) return true;
      if (memo && memo === nm) return true;
      /* v49 '지출 적기' 메모 = '장소명 · 주소' (100자에서 잘릴 수 있어 앞부분으로 본다) */
      if (memo && memo.indexOf(nm + ' · ') === 0) return true;
    }
    return false;
  };
  /** 일정 id → 그 일정에 연결된 지출 목록 (일정이 사라진 고아 지출은 빠진다) */
  Core.linkedExpensesBySchedule = function (trip) {
    var data = (trip && trip.data) || {};
    var schedules = (data.schedules || []).filter(function (s) { return s && s.id; });
    var expenses = (data.expenses || []).filter(function (e) { return e && typeof e === 'object'; });
    var alive = {};
    schedules.forEach(function (s) { alive[s.id] = 1; });
    var map = {};
    var legacy = [];
    expenses.forEach(function (e) {
      if (e.schedId) {
        var sid = String(e.schedId);
        if (alive[sid]) (map[sid] = map[sid] || []).push(e);
        return;   // 일정이 지워진 고아 지출은 카드에 붙이지 않는다
      }
      legacy.push(e);
    });
    legacy.forEach(function (e) {
      var cands = schedules.filter(function (s) { return Core.legacyExpenseOfSchedule(e, s); });
      if (cands.length === 1) {                 // 같은 이름 일정이 둘이면 어느 쪽인지 모르므로 붙이지 않는다
        var sid = cands[0].id;
        (map[sid] = map[sid] || []).push(e);
      }
    });
    return map;
  };
  /** 일정 카드 지출 배지 문구 — 0건이면 '' (배지 생략)
     · 1건: ₩18,000 · 카드  (결제수단 미지정이면 ₩18,000)
     · 2건 이상: ₩42,000 (2건)  (원화 환산 합계 — Core.expenseKRW 재사용) */
  Core.schedExpenseBadgeText = function (trip, list) {
    var n = (list || []).length;
    if (!n) return '';
    var sum = 0;
    (list || []).forEach(function (e) { sum += Core.expenseKRW(e, trip); });
    sum = Math.round(sum);
    var amt = '₩' + Core.fmt(sum);
    if (n === 1) {
      var pm = Core.payMethodLabel(list[0].method);
      return amt + (pm ? ' · ' + pm : '');
    }
    return amt + ' (' + n + '건)';
  };
  Core.totals = function (trip, data) {
    var list = (data && data.expenses) || [];
    var out = { total: 0, shared: 0, personal: 0, byDay: {}, byCat: {}, count: list.length };
    list.forEach(function (e) {
      var krw = Core.expenseKRW(e, trip);
      out.total += krw;
      if (e.private) out.personal += krw; else out.shared += krw;
      out.byDay[e.dayKey || 'prep'] = (out.byDay[e.dayKey || 'prep'] || 0) + krw;
      var cat = e.category || 'etc';
      out.byCat[cat] = (out.byCat[cat] || 0) + krw;
    });
    return out;
  };

  /* -------------------------------------------------------- settlement */
  /**
   * N/1 정산.
   * - 각 지출: 결제자가 전액 부담 후, '함께 쓴 사람'에게 균등 분배.
   * - private(나만 보기) 지출은 정산에서 제외.
   * - 최소 이체 횟수(그리디) 결과 반환.
   */
  Core.settle = function (trip, data) {
    var members = (trip && trip.members) || [];
    var ids = members.map(function (m) { return m.id; });
    var paid = {}, owed = {};
    members.forEach(function (m) { paid[m.id] = 0; owed[m.id] = 0; });

    var list = (data && data.expenses) || [];
    var excluded = 0;
    var unassigned = 0, unassignedCount = 0;   // v37: 결제자를 알 수 없는 지출
    list.forEach(function (e) {
      if (e.private) { excluded += Core.expenseKRW(e, trip); return; }
      var krw = Core.expenseKRW(e, trip);
      var payer = e.payerId;
      /* v37: 결제자를 알 수 없는 지출을 첫 일행에게 몰래 넘기지 않는다 —
         엉뚱한 사람의 잔액이 틀어지고 이체까지 잘못 계산된다. 정산에서 빼고 화면에 알린다. */
      if (!payer || ids.indexOf(payer) < 0) { unassigned += krw; unassignedCount++; return; }
      var shared = (e.sharedWith && e.sharedWith.length ? e.sharedWith : ids).filter(function (id) {
        return ids.indexOf(id) >= 0;
      });
      if (!shared.length) shared = ids.slice();
      if (!shared.length) { unassigned += krw; unassignedCount++; return; }
      paid[payer] = (paid[payer] || 0) + krw;
      /* v24: 1원 단위로 정확히 나눈다 — 내림 몫 + 나머지를 앞사람부터 1원씩.
         소수로 더한 뒤 각자 반올림하면 3명 이상에서 합계가 1~2원 어긋났다
         (sum(balance) ≠ 0, 화면 잔액 합계 ≠ 이체 합계). */
      var each = Math.floor(krw / shared.length);
      var rest = krw - each * shared.length;
      shared.forEach(function (id, i) {
        owed[id] = (owed[id] || 0) + each + (i < rest ? 1 : 0);
      });
    });

    var rows = members.map(function (m) {
      var p = Math.round(paid[m.id] || 0);
      var o = Math.round(owed[m.id] || 0);
      return { id: m.id, name: m.name, paid: p, owed: o, balance: p - o };
    });
    // 마지막 안전장치: 어떤 경우에도 잔액 합계는 0 (차이가 나면 가장 큰 잔액에서 보정)
    var drift = rows.reduce(function (sum, r) { return sum + r.balance; }, 0);
    if (drift !== 0 && rows.length) {
      var top = rows[0];
      rows.forEach(function (r) { if (Math.abs(r.balance) > Math.abs(top.balance)) top = r; });
      top.balance -= drift;
    }

    var debtors = rows.filter(function (r) { return r.balance < 0; })
      .map(function (r) { return { id: r.id, name: r.name, amount: -r.balance }; })
      .sort(function (a, b) { return b.amount - a.amount; });
    var creditors = rows.filter(function (r) { return r.balance > 0; })
      .map(function (r) { return { id: r.id, name: r.name, amount: r.balance }; })
      .sort(function (a, b) { return b.amount - a.amount; });

    var transfers = [];
    var i = 0, j = 0, guard = 0;
    while (i < debtors.length && j < creditors.length && guard++ < 500) {
      var amt = Math.min(debtors[i].amount, creditors[j].amount);
      var rounded = Math.round(amt);
      if (rounded >= 1) {
        transfers.push({ fromId: debtors[i].id, fromName: debtors[i].name, toId: creditors[j].id, toName: creditors[j].name, amount: rounded });
      }
      debtors[i].amount -= amt;
      creditors[j].amount -= amt;
      if (debtors[i].amount < 0.5) i++;
      if (creditors[j].amount < 0.5) j++;
    }

    return {
      rows: rows,
      transfers: transfers,
      excluded: excluded,
      unassigned: unassigned,
      unassignedCount: unassignedCount,
      hint: transfers.length === 0 ? (rows.length > 1 ? '정산할 금액이 없어요' : '일행을 추가하면 정산이 계산돼요') : transfers.length + '건의 이체로 정산 완료'
    };
  };

  /* --------------------------------------------------------------- CSV */
  /**
   * CSV 한 칸 (v33: 수식 인젝션 방어).
   * `=`, `+`, `-`, `@`, 탭, CR로 시작하는 값은 엑셀이 수식/명령으로 실행할 수 있다.
   * 앞에 작은따옴표(')를 붙이면 엑셀이 그 칸을 글자로만 읽는다.
   * (그 뒤 쉼표·따옴표·줄바꿈이 있으면 CSV 규칙대로 다시 감싼다)
   */
  Core.csvCell = function (v) {
    var s = v == null ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    if (/[",\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  };
  Core.csv = function (trip, data) {
    var members = (trip && trip.members) || [];
    var nameOf = function (id) {
      for (var i = 0; i < members.length; i++) if (members[i].id === id) return members[i].name;
      return '';
    };
    /* v49: 결제수단(카드·상품권·계좌이체·기타, 미지정은 빈칸) 컬럼을 카테고리 뒤에 더한다 */
    var head = ['구분', '날짜', '내용', '카테고리', '결제수단', '금액', '통화', '환율(원)', '원화금액', '결제한사람', '함께쓴사람', '나만보기', '메모', '카드실청구액'];
    var rows = [head.join(',')];
    var list = Core.orderExpenses(trip, (data && data.expenses) || []);
    list.forEach(function (e) {
      var day = Core.dayInfo(trip, e.dayKey || 'prep');
      var krw = Core.expenseKRW(e, trip);
      var rate = e.currency === 'KRW' || !e.currency ? 1 : (isFinite(Number(e.rate)) && Number(e.rate) > 0 ? Number(e.rate) : Core.rateOf(trip && trip.rates, e.currency));
      var shared = (e.sharedWith && e.sharedWith.length ? e.sharedWith : members.map(function (m) { return m.id; }))
        .map(nameOf).filter(Boolean).join(' · ');
      rows.push([
        day.label,
        day.date || '',
        e.title || '',
        Core.expCat(e.category).label,
        Core.payMethodLabel(e.method),
        Number(e.amount) || 0,
        e.currency || 'KRW',
        rate,
        krw,
        nameOf(e.payerId),
        shared,
        e.private ? 'Y' : '',
        e.memo || '',
        isFinite(Number(e.chargedKRW)) && Number(e.chargedKRW) > 0 ? Math.round(Number(e.chargedKRW)) : ''
      ].map(Core.csvCell).join(','));
    });
    var t = Core.totals(trip, data);
    rows.push('');
    rows.push(['합계', '', '', '', '', '', '', '', t.total, '', '', '', '', ''].map(Core.csvCell).join(','));
    rows.push(['정산제외(나만보기)', '', '', '', '', '', '', '', t.personal, '', '', '', '', ''].map(Core.csvCell).join(','));
    return '\ufeff' + rows.join('\r\n') + '\r\n';
  };

  /* -------------------------------------------------------------- geo */
  Core.hasGeo = function (it) {
    if (!it) return false;
    var la = Number(it.lat), ln = Number(it.lng);
    if (!isFinite(la) || !isFinite(ln)) return false;
    if (Math.abs(la) > 90 || Math.abs(ln) > 180) return false;
    return !(la === 0 && ln === 0);
  };
  /** 두 좌표의 직선거리(km) — 하버사인 */
  Core.distanceKm = function (a, b) {
    if (!Core.hasGeo(a) || !Core.hasGeo(b)) return 0;
    var rad = Math.PI / 180;
    var dLat = (Number(b.lat) - Number(a.lat)) * rad;
    var dLng = (Number(b.lng) - Number(a.lng)) * rad;
    var la1 = Number(a.lat) * rad, la2 = Number(b.lat) * rad;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
  };
  /** 같은 자리로 보는 좌표 열쇠 (소수 4자리 ≈ 10m). 지도에서 핀을 합칠 때 쓴다 (v31) */
  Core.geoKey = function (it) {
    if (!Core.hasGeo(it)) return '';
    return Number(it.lat).toFixed(4) + ',' + Number(it.lng).toFixed(4);
  };
  /** 좌표가 같은 자리(약 10m 이내)인 일정끼리 묶는다 — 핀 하나에 `1·4`처럼 번호를 합쳐 보여 준다 (v31) */
  Core.pinGroups = function (items) {
    var groups = [], byKey = {};
    (items || []).forEach(function (it) {
      if (!it || !Core.hasGeo(it)) return;
      var key = Core.geoKey(it);
      var g = byKey[key];
      if (!g) { g = byKey[key] = { key: key, lat: Number(it.lat), lng: Number(it.lng), items: [] }; groups.push(g); }
      g.items.push(it);
    });
    return groups;
  };
  /** 직선거리 기준 도보 시간(분). 도심 평균 4.5km/h */
  Core.walkMin = function (km) { return km > 0 ? Math.max(1, Math.round((km / 4.5) * 60)) : 0; };
  /** 직선거리 기준 차량 시간(분). 도심 평균 22km/h + 승하차 3분 */
  Core.carMin = function (km) { return km > 0 ? Math.max(2, Math.round((km / 22) * 60) + 3) : 0; };
  Core.durLabel = function (min) {
    var m = Math.round(Number(min) || 0);
    if (m <= 0) return '-';
    if (m < 60) return m + '분';
    return Math.floor(m / 60) + '시간' + (m % 60 ? ' ' + (m % 60) + '분' : '');
  };
  Core.kmLabel = function (km) {
    var k = Number(km) || 0;
    if (k < 1) return Math.round(k * 1000) + 'm';
    return (k < 10 ? k.toFixed(1) : String(Math.round(k))) + 'km';
  };
  /** 순서대로 놓인 일정들의 구간별 거리·예상 시간. 좌표가 없는 일정은 건너뛴다. */
  Core.segments = function (items) {
    var geo = (items || []).filter(Core.hasGeo);
    var out = [];
    for (var i = 1; i < geo.length; i++) {
      var km = Core.distanceKm(geo[i - 1], geo[i]);
      out.push({
        fromId: geo[i - 1].id, toId: geo[i].id,
        fromTitle: geo[i - 1].title || '', toTitle: geo[i].title || '',
        from: geo[i - 1], to: geo[i],
        km: km, walkMin: Core.walkMin(km), carMin: Core.carMin(km)
      });
    }
    return out;
  };
  /** 구간 길찾기 링크 (카카오맵 = 자동차, 구글맵 = 도보·대중교통) */
  Core.directionsLinks = function (a, b) {
    if (!Core.hasGeo(a) || !Core.hasGeo(b)) return null;
    var an = encodeURIComponent(String(a.placeName || a.place || a.title || '출발').slice(0, 40));
    var bn = encodeURIComponent(String(b.placeName || b.place || b.title || '도착').slice(0, 40));
    var ala = Number(a.lat), aln = Number(a.lng), bla = Number(b.lat), bln = Number(b.lng);
    return {
      kakao: 'https://map.kakao.com/link/from/' + an + ',' + ala + ',' + aln + '/to/' + bn + ',' + bla + ',' + bln,
      google: 'https://www.google.com/maps/dir/?api=1&origin=' + ala + ',' + aln + '&destination=' + bla + ',' + bln + '&travelmode=walking',
      googleCar: 'https://www.google.com/maps/dir/?api=1&origin=' + ala + ',' + aln + '&destination=' + bla + ',' + bln + '&travelmode=driving'
    };
  };

  /* ------------------------------------------- v23: 실제 자동차 도로 경로 (OSRM)
     직선거리 대신 공개 라우팅 API(OSRM)의 자동차 경로·거리·시간을 쓴다.
     · 요청: 한 번에 경유지 10곳(구간 9개)까지, 넘으면 나눠 부른다
     · 실패(오프라인·해상 구간·응답 없음)하면 부르는 쪽이 직선 추정으로 폴백한다 */
  Core.OSRM_BASE = 'https://router.project-osrm.org/route/v1/driving/';
  Core.OSRM_MAX_POINTS = 10;
  Core.OSRM_TIMEOUT = 8000;
  /** 좌표 하나를 OSRM 표기(lng,lat)로 — 소수 6자리면 10cm 수준 */
  Core.osrmCoord = function (p) {
    if (!Core.hasGeo(p)) return '';
    var la = Math.round(Number(p.lat) * 1e6) / 1e6;
    var ln = Math.round(Number(p.lng) * 1e6) / 1e6;
    return ln + ',' + la;
  };
  /** 좌표 일정들 → OSRM 경로 요청 URL (2곳 미만이면 '') */
  Core.osrmUrl = function (items) {
    var pts = (items || []).filter(Core.hasGeo).map(Core.osrmCoord).filter(Boolean);
    if (pts.length < 2) return '';
    return Core.OSRM_BASE + pts.join(';') +
      '?overview=full&geometries=geojson&steps=false&alternatives=false&annotations=false';
  };
  /** 폴리라인 좌표가 너무 많으면 화면에 그릴 수 있게 솎아 낸다(처음·끝은 남긴다) */
  Core.thinPath = function (path, max) {
    var list = (path || []).filter(function (p) { return Array.isArray(p) && p.length >= 2; });
    var limit = Number(max) || 400;
    if (list.length <= limit) return list;
    var step = list.length / limit;
    var out = [];
    for (var i = 0; i < limit; i++) out.push(list[Math.round(i * step)]);
    if (out[out.length - 1] !== list[list.length - 1]) out.push(list[list.length - 1]);
    return out;
  };
  /** OSRM 응답 → { ok, reason, km, min, legs:[{km,min}], path:[[lat,lng],...] }
      · legCount를 주면 구간 수가 맞는지도 본다(다르면 legs에 담되 ok는 유지) */
  Core.parseOsrm = function (json, legCount) {
    var out = { ok: false, reason: '', km: 0, min: 0, legs: [], path: [], legCount: 0 };
    if (!json || typeof json !== 'object') { out.reason = 'no-data'; return out; }
    if (json.code && json.code !== 'Ok') { out.reason = String(json.code); return out; }
    var route = (json.routes && json.routes[0]) || null;
    var dist = Number(route && route.distance), dur = Number(route && route.duration);
    if (!route || !isFinite(dist) || !isFinite(dur) || !(dist > 0)) { out.reason = 'no-route'; return out; }
    out.legs = (route.legs || []).map(function (l) {
      var d = Number(l && l.distance), t = Number(l && l.duration);
      if (!isFinite(d) || d < 0) d = 0;
      if (!isFinite(t) || t < 0) t = 0;
      return { km: Math.round(d / 10) / 100, min: t > 0 ? Math.max(1, Math.round(t / 60)) : 0 };
    });
    out.legCount = out.legs.length;
    var g = route.geometry;   // GeoJSON: coordinates = [[lng,lat],...]
    if (g && Array.isArray(g.coordinates)) {
      out.path = Core.thinPath(g.coordinates.map(function (c) {
        if (!Array.isArray(c) || c.length < 2) return null;
        var lng = Number(c[0]), lat = Number(c[1]);
        if (!isFinite(lat) || !isFinite(lng)) return null;
        return [lat, lng];
      }).filter(Boolean), 400);
    }
    out.ok = true;
    out.km = Math.round(dist / 10) / 100;
    out.min = dur > 0 ? Math.max(1, Math.round(dur / 60)) : 0;
    if (typeof legCount === 'number' && legCount > 0 && out.legs.length && out.legs.length !== legCount) {
      out.reason = 'leg-mismatch';
    }
    return out;
  };
  /** 구간들을 도로 경로 결과로 채운다. 도로 구간이 없는 곳은 직선 추정을 그대로 남긴다. */
  Core.routeSegments = function (items, route) {
    var base = Core.segments(items);
    if (!route || !route.ok) return base;
    return base.map(function (s, i) {
      var leg = route.legs && route.legs[i];
      if (!leg || !(leg.km > 0)) return s;
      return {
        fromId: s.fromId, toId: s.toId, fromTitle: s.fromTitle, toTitle: s.toTitle,
        from: s.from, to: s.to,
        km: leg.km, min: leg.min, road: true,
        straightKm: s.km, walkMin: s.walkMin, carMin: s.carMin
      };
    });
  };
  /* ------------------------------------------- v42(#29): 카드 사이 인접 구간 이동
     · 하루 동선 지도를 접어 둔 상태에서도 일정 카드 사이에 이동 시간·거리를 보여 주려고
       카드 순서 그대로 '바로 다음 일정'까지의 한 구간 값을 만든다
     · 도로 경로(OSRM) 결과가 있으면 그 구간 값(road), 없으면 직선 추정(straight)을 쓴다
     · 좌표가 하나라도 없으면 null — 그 안내는 카드의 '위치 미지정' 배지가 맡는다 */
  Core.segMapOf = function (items, route) {
    var map = {};
    Core.routeSegments(items, route).forEach(function (s) { map[String(s.fromId) + '>' + String(s.toId)] = s; });
    return map;
  };
  Core.pairTravel = function (a, b, segMap) {
    if (!Core.hasGeo(a) || !Core.hasGeo(b)) return null;
    var seg = segMap && segMap[String(a.id) + '>' + String(b.id)];
    var km = seg ? Number(seg.km) || 0 : Core.distanceKm(a, b);
    var road = !!(seg && seg.road);
    var min = road ? (Number(seg.min) || 0) : (seg && isFinite(Number(seg.carMin)) ? Number(seg.carMin) : Core.carMin(km));
    return {
      road: road, km: km, min: min,
      samePlace: !(km > 0),
      straightKm: road ? (Number(seg.straightKm) || 0) : km,
      walkMin: seg && isFinite(Number(seg.walkMin)) ? Number(seg.walkMin) : Core.walkMin(km),
      carMin: seg && isFinite(Number(seg.carMin)) ? Number(seg.carMin) : Core.carMin(km)
    };
  };

  /** 동선 요약: { segs, km, min, roadCount, straightCount, allRoad, anyRoad } */
  Core.routeSummary = function (items, route) {
    var segs = Core.routeSegments(items, route);
    var out = { segs: segs, km: 0, min: 0, roadCount: 0, straightCount: 0, allRoad: false, anyRoad: false };
    segs.forEach(function (s) {
      if (s.road) { out.roadCount++; out.km += s.km; out.min += s.min; }
      else { out.straightCount++; out.km += s.km; out.min += s.carMin; }
    });
    out.anyRoad = out.roadCount > 0;
    out.allRoad = segs.length > 0 && out.straightCount === 0;
    out.km = Math.round(out.km * 100) / 100;
    return out;
  };

  /* ---------------------------------------- v23: 카테고리별 핀 색
     지도 번호 핀과 타임라인 배지가 같은 색을 쓴다(한눈에 같은 카테고리로 읽히게).
     숫자 1,2,3은 흰 글씨 + 흰 테두리라 어두운 배경에서도 읽힌다. */
  Core.CAT_COLORS = {
    sight: '#2F6BFF',      // 관광 — 파랑
    food: '#F2680C',       // 식당 — 주황
    cafe: '#8A5A2B',       // 카페 — 브라운
    stay: '#6B4EFF',       // 숙소 — 보라
    transport: '#0E8F87',  // 교통·이동 — 청록
    shop: '#F63F7D',       // 쇼핑 — 분홍
    etc: '#5B6B8C'         // 기타 — 남색/회색
  };
  Core.catColor = function (key) {
    var k = String(key == null ? '' : key);
    return Object.prototype.hasOwnProperty.call(Core.CAT_COLORS, k) ? Core.CAT_COLORS[k] : Core.CAT_COLORS.etc;
  };
  /** 동선에 나온 카테고리만 색 범례 순서대로: [{key,label,color,count}] */
  Core.catLegend = function (items) {
    var seen = {};
    (items || []).forEach(function (it) {
      var k = Core.schedCat(it && it.category).key;
      seen[k] = (seen[k] || 0) + 1;
    });
    return Core.SCHED_CATS.filter(function (c) { return seen[c.key]; }).map(function (c) {
      return { key: c.key, label: c.label, color: Core.catColor(c.key), count: seen[c.key] };
    });
  };

  /* ------------------------------------------------- 지도 타일 소스 (v17) */
  /** 동선 지도에 쓸 타일 소스. 알 수 없는 값은 구글지도로 본다. */
  Core.MAP_SOURCES = {
    google: {
      key: 'google', label: '구글지도', note: 'Google 지도',
      url: 'https://mt{s}.google.com/vt/lyrs=m&hl=ko&x={x}&y={y}&z={z}',
      subdomains: ['0', '1', '2', '3'], maxZoom: 19, attribution: '&copy; Google'
    },
    osm: {
      key: 'osm', label: 'OSM', note: 'OpenStreetMap',
      url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      subdomains: [], maxZoom: 19, attribution: '&copy; OpenStreetMap'
    }
  };
  Core.mapSourceKeys = ['google', 'osm'];
  Core.mapSource = function (key) {
    var k = String(key == null ? '' : key).toLowerCase();
    return Object.prototype.hasOwnProperty.call(Core.MAP_SOURCES, k) ? Core.MAP_SOURCES[k] : Core.MAP_SOURCES.google;
  };
  /** 타일 URL 템플릿에 값을 채운 실제 주소 (디버그·테스트용) */
  Core.tileUrl = function (key, z, x, y, s) {
    var src = Core.mapSource(key);
    return src.url.replace('{s}', String(s == null ? 0 : s)).replace('{z}', String(z))
      .replace('{x}', String(x)).replace('{y}', String(y));
  };
  /** 좌표 있는 일정을 순서대로 이은 구글 지도 길찾기 URL (1곳이면 장소 검색) */
  Core.routeMapUrl = function (items) {
    var pts = (items || []).filter(Core.hasGeo).map(function (it) {
      return Number(it.lat) + ',' + Number(it.lng);
    });
    if (!pts.length) return '';
    if (pts.length === 1) return 'https://www.google.com/maps/search/?api=1&query=' + pts[0];
    var MAX = 10;                       // 구글 지도는 출발·도착 포함 10곳까지 한 번에
    if (pts.length > MAX) pts = pts.slice(0, MAX);
    var url = 'https://www.google.com/maps/dir/?api=1&origin=' + pts[0] +
      '&destination=' + pts[pts.length - 1];
    var mid = pts.slice(1, -1);
    if (mid.length) url += '&waypoints=' + mid.join('%7C');
    return url;
  };
  Core.routeMapLabel = function (count) {
    return Number(count) > 1 ? '구글지도로 전체 동선 보기' : '구글지도에서 장소 보기';
  };

  /* --------------------------------------------------------- overlap */
  Core.timeMin = function (t) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(String(t == null ? '' : t).trim());
    if (!m) return null;
    var h = Number(m[1]), mi = Number(m[2]);
    if (h > 23 || mi > 59) return null;
    return h * 60 + mi;
  };
  Core.minLabel = function (min) {
    var m = ((Math.round(Number(min) || 0) % 1440) + 1440) % 1440;
    return pad(Math.floor(m / 60)) + ':' + pad(m % 60);
  };
  /**
   * 같은 날 일정 중 시간이 겹치는 쌍 (v31).
   * · 길이를 아는 일정(`duration` 분 또는 `endTime`)만 그 구간으로 비교한다.
   * · 길이를 모르는 일정(종료 시간 없음)은 **시작 시각이 같을 때만** 겹침으로 본다.
   *   예전에는 모든 일정이 기본 60분을 차지한다고 봐서 `12:00 출발 → 12:40 픽업 → 13:00 식당`처럼
   *   정상적으로 이어지는 이동 일정에도 "시간이 겹쳐요"가 떴다.
   * · 시간이 비어 있는 일정은 비교에서 뺀다.
   * durMin: 예전 호출과의 호환용 인자 — 더 이상 기본 길이로 쓰지 않는다.
   */
  Core.overlapPairs = function (items, durMin) {
    var timed = (items || []).map(function (it) {
      var st = Core.timeMin(it.time);
      if (st == null) return null;
      var len = 0;
      var end = Core.timeMin(it.endTime);
      if (end != null && end > st) len = end - st;
      else if (Number(it.duration) > 0) len = Math.round(Number(it.duration));
      return { it: it, start: st, end: st + len, len: len };
    }).filter(Boolean).sort(function (a, b) { return a.start - b.start; });
    var out = [];
    for (var i = 0; i < timed.length; i++) {
      for (var j = i + 1; j < timed.length; j++) {
        var a = timed[i], b = timed[j];
        if (b.start > a.end) break;          // 시간순이라 뒤 일정도 모두 겹치지 않는다
        var over;
        if (b.start === a.start) over = Math.max(0, Math.min(a.end, b.end) - a.start);   // 같은 시각이면 길이 0이어도 겹침
        else if (b.start < a.end) over = Math.min(a.end, b.end) - b.start;
        else continue;                        // 길이 0인 일정 뒤로 떨어진 일정 — 겹치지 않는다
        out.push({
          aId: a.it.id, bId: b.it.id,
          aTitle: a.it.title || '', bTitle: b.it.title || '',
          aTime: a.it.time, bTime: b.it.time,
          overlapMin: over
        });
      }
    }
    return out;
  };
  /** 겹침에 걸린 일정 id 집합 */
  Core.overlapIds = function (items, durMin) {
    var ids = {};
    Core.overlapPairs(items, durMin).forEach(function (p) { ids[p.aId] = 1; ids[p.bId] = 1; });
    return ids;
  };

  /* ---------------------------------------------------------- rates */
  /**
   * 1단위당 원화 환율 반올림 (v22).
   * - 1원 이상(JPY·USD 등): 소수 2자리 — 기존 표시·테스트와 같다.
   * - 1원 미만(VND·IDR 등): 소수 4자리까지 남긴다. 작은 값이 0으로 뭉개지면
   *   Rp 1,250,000 같은 큰 현지 금액이 0원이 되므로, 0이 되면 유효숫자로 살린다.
   */
  Core.roundRate = function (per) {
    var v = Number(per);
    if (!(v > 0) || !isFinite(v)) return 0;
    if (v >= 1) return Math.round(v * 100) / 100;
    var four = Math.round(v * 10000) / 10000;
    if (four > 0) return four;
    var digits = Math.min(12, Math.ceil(-Math.log(v) / Math.LN10) + 3);
    var p = Math.pow(10, digits);
    return Math.round(v * p) / p;
  };
  /** open.er-api.com/v6/latest/KRW 응답 → {JPY: 9.43, USD: 1375, IDR: 0.086, ...} (1단위당 원화) */
  Core.ratesFromERAPI = function (payload) {
    if (!payload || payload.result === 'error') return null;
    var r = payload.rates;
    if (!r || typeof r !== 'object') return null;
    var out = {};
    Object.keys(r).forEach(function (code) {
      if (!/^[A-Z]{3}$/.test(code) || code === 'KRW') return;
      var v = Number(r[code]);
      if (!(v > 0)) return;
      var per = 1 / v;
      if (!(per > 0) || !isFinite(per)) return;
      var rounded = Core.roundRate(per);
      if (rounded > 0) out[code] = rounded;
    });
    return out;
  };

  /** 환율 캐시 시각 표시: 같은 날이면 '10:30 기준', 다른 날이면 '11.23 10:30 기준' */
  Core.stampLabel = function (ts, now) {
    var t = Number(ts);
    if (!isFinite(t) || t <= 0) return '';
    var d = new Date(t);
    var n = new Date(now == null ? Date.now() : Number(now));
    var hm = pad(d.getHours()) + ':' + pad(d.getMinutes());
    var same = d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
    return (same ? hm : pad(d.getMonth() + 1) + '.' + pad(d.getDate()) + ' ' + hm) + ' 기준';
  };

  /** 좌표 표시: '37.5665, 126.978' (끝의 0은 지운다) */
  Core.coordLabel = function (lat, lng) {
    var a = Number(lat), b = Number(lng);
    if (!isFinite(a) || !isFinite(b)) return '';
    function f(v) {
      var s = v.toFixed(5);
      if (s.indexOf('.') >= 0) s = s.replace(/0+$/, '').replace(/\.$/, '');
      return s;
    }
    return f(a) + ', ' + f(b);
  };

  var NUM_RE = '(-?\\d{1,3}(?:\\.\\d+)?)';
  /** 위경도가 실제 좌표 범위인지 (0,0은 '없음'으로 본다) */
  Core.validLatLng = function (lat, lng) {
    var a = Number(lat), b = Number(lng);
    if (!isFinite(a) || !isFinite(b)) return false;
    if (Math.abs(a) > 90 || Math.abs(b) > 180) return false;
    if (a === 0 && b === 0) return false;
    return true;
  };
  function coordOut(lat, lng, src) {
    var a = Number(lat), b = Number(lng);
    if (!Core.validLatLng(a, b)) return null;
    return { lat: a, lng: b, source: src || 'coord' };
  }

  /**
   * 지도 공유 링크·좌표 문자열 → {lat, lng, source} (v22)
   *  - 구글: `@-8.65,115.13,15z`, `?q=-8.65,115.13`, `!3d-8.65!4d115.13`
   *  - 카카오: `map.kakao.com/link/to/이름,37.5,127.0`, `?lat=..&lng=..`
   *  - 네이버: `?c=127.0,37.5,14z`(경도,위도 순), `elng=..&elat=..`
   *  - OSM: `#map=15/-8.65/115.13`, 일반 `lat,lng` · `lat=..&lng=..`
   * 못 찾으면 null.
   */
  Core.parseCoords = function (text) {
    var s = String(text == null ? '' : text).trim();
    if (!s) return null;
    var m, out;
    // 1) 구글 지도 data= 의 !3d/!4d (장소 정확 좌표)
    m = new RegExp('!3d' + NUM_RE + '!4d' + NUM_RE).exec(s);
    if (m && (out = coordOut(m[1], m[2], 'google'))) return out;
    // 2) 구글 @lat,lng,zoom
    m = new RegExp('@' + NUM_RE + '\\s*,\\s*' + NUM_RE).exec(s);
    if (m && (out = coordOut(m[1], m[2], 'google'))) return out;
    // 3) OSM #map=zoom/lat/lng
    m = new RegExp('#map=\\d+(?:\\.\\d+)?\\/' + NUM_RE + '\\/' + NUM_RE).exec(s);
    if (m && (out = coordOut(m[1], m[2], 'osm'))) return out;
    // 4) 카카오 링크 /link/(map|to|from)/이름,lat,lng
    m = new RegExp('\\/link\\/(?:map|to|from)\\/[^,]*,' + NUM_RE + '\\s*,\\s*' + NUM_RE).exec(s);
    if (m && (out = coordOut(m[1], m[2], 'kakao'))) return out;
    // 5) lat=..&lng=.. / latitude=..&longitude=.. / elat=..&elng=.. / mlat / mlng
    var labeled = [
      ['lat', 'lng', 'naver'], ['latitude', 'longitude', 'coord'],
      ['elat', 'elng', 'naver'], ['mlat', 'mlng', 'naver'],
      ['y', 'x', 'kakao']
    ];
    for (var i = 0; i < labeled.length; i++) {
      var reA = new RegExp('(?:^|[?&#/])' + labeled[i][0] + '=' + NUM_RE), reB = new RegExp('(?:^|[?&#/])' + labeled[i][1] + '=' + NUM_RE);
      var ma = reA.exec(s), mb = reB.exec(s);
      if (ma && mb && (out = coordOut(ma[1], mb[1], labeled[i][2]))) return out;
    }
    // 6) 네이버 c=경도,위도,줌 (c=37.5,127.0 처럼 위도가 먼저 오는 경우도 있어 둘 다 본다)
    m = new RegExp('(?:^|[?&#])c=' + NUM_RE + '\\s*,\\s*' + NUM_RE).exec(s);
    if (m) {
      out = coordOut(m[1], m[2], 'naver');
      if (out) return out;
      out = coordOut(m[2], m[1], 'naver');
      if (out) return out;
    }
    // 7) ?q= 또는 query= 안의 좌표
    m = new RegExp('(?:[?&](?:q|query|destination)=)' + NUM_RE + '\\s*,\\s*' + NUM_RE).exec(s);
    if (m && (out = coordOut(m[1], m[2], 'google'))) return out;
    // 8) 그냥 좌표 'lat,lng' / 'lat lng' (링크에 섞여 있어도 첫 쌍)
    m = new RegExp('(?:^|[^\\d.-])' + NUM_RE + '\\s*[, ]\\s*' + NUM_RE + '(?:[^\\d.]|$)').exec(s);
    if (m && (out = coordOut(m[1], m[2], 'coord'))) return out;
    return null;
  };

  /** 현지 통화별 합계 (원화 환산 포함). 외화 지출이 없으면 groups: [] */
  Core.currencyTotals = function (trip, data) {
    var by = {}, order = [];
    ((data && data.expenses) || []).forEach(function (e) {
      var code = e.currency && e.currency !== 'KRW' ? e.currency : '';
      if (!code) return;
      if (!by[code]) { by[code] = { code: code, symbol: Core.curInfo(code).symbol, amount: 0, krw: 0, count: 0 }; order.push(code); }
      by[code].amount += Core.num(e.amount, 0);
      by[code].krw += Core.expenseKRW(e, trip);
      by[code].count++;
    });
    var groups = order.map(function (k) { return by[k]; }).sort(function (a, b) { return b.krw - a.krw; });
    var krw = 0;
    groups.forEach(function (g) { krw += g.krw; });
    return { groups: groups, krw: krw, count: groups.length };
  };

  /** 카톡에 붙여넣을 정산 텍스트 (v22) */
  Core.settleText = function (trip, data) {
    var set = Core.settle(trip, data);
    var t = Core.totals(trip, data);
    var members = (trip && trip.members) || [];
    /* v27: 카톡에 그대로 붙여넣을 수 있게 여행명 · 총 정산액 · 1인 평균 · 송금 내역
       v28: 1인 평균을 가계부 화면과 같은 '정산 대상' 기준으로 맞춘다
            (화면의 1인 평균 = 정산 대상 / 인원, '나만 보기'는 빼고 센다) */
    var shared = Math.max(0, t.total - t.personal);
    var avg = members.length ? Math.round(shared / members.length) : 0;
    var lines = [];
    lines.push('[' + ((trip && trip.name) || '여행') + '] 정산 내역');
    lines.push('총지출 ' + Core.won(shared) + ' · ' + members.length + '명 · 1인 평균 ' + Core.won(avg));
    if (t.personal > 0) lines.push('(나만 보기 ' + Core.won(t.personal) + ' 제외)');
    if (set.unassignedCount > 0) lines.push('(결제자를 알 수 없는 ' + set.unassignedCount + '건 ' + Core.won(set.unassigned) + '은 정산에서 뺐어요)');
    if (set.transfers && set.transfers.length) {
      lines.push('');
      lines.push('보낼 돈');
      set.transfers.forEach(function (tr) {
        lines.push('· ' + tr.fromName + ' → ' + tr.toName + ' : ' + Core.won(tr.amount));
      });
    } else {
      lines.push('');
      lines.push('✅ ' + (set.hint || '보낼 돈이 없어요'));
    }
    return lines.join('\n');
  };

  /* ---------------------------------------------------- reservations */
  var MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
  var AIRPORTS = {
    '인천국제공항': '인천', '김포국제공항': '김포', '김해국제공항': '김해', '제주국제공항': '제주', '대구국제공항': '대구',
    '간사이국제공항': '간사이', '간사이공항': '간사이', '이타미공항': '오사카 이타미', '나리타국제공항': '나리타', '하네다공항': '하네다',
    '후쿠오카공항': '후쿠오카', '신치토세공항': '삿포로', '나하공항': '오키나와', '타오위안국제공항': '타이베이',
    '수완나품국제공항': '방콕', '치앙마이공항': '치앙마이', '창이국제공항': '싱가포르', '푸둥국제공항': '상하이',
    '홍콩국제공항': '홍콩', '다낭국제공항': '다낭', '떤선녓국제공항': '호찌민', '노이바이국제공항': '하노이',
    '니노이아키노공항': '마닐라', '파리 샤를드골': '파리', '히스로공항': '런던', '프랑크푸르트공항': '프랑크푸르트',
    '존에프케네디공항': '뉴욕 JFK', '로스앤젤레스공항': 'LA', '샌프란시스코공항': '샌프란시스코',
    '시애틀터코마공항': '시애틀', '호놀룰루공항': '호놀룰루', '괌국제공항': '괌', '사이판공항': '사이판',
    '시드니공항': '시드니', '두바이국제공항': '두바이', '인천공항': '인천', '김포공항': '김포',
    'ICN': '인천', 'GMP': '김포', 'PUS': '김해', 'CJU': '제주', 'TAE': '대구', 'KIX': '간사이', 'ITM': '오사카 이타미',
    'NRT': '나리타', 'HND': '하네다', 'FUK': '후쿠오카', 'CTS': '삿포로', 'OKA': '오키나와', 'TPE': '타이베이',
    'BKK': '방콕', 'CNX': '치앙마이', 'SIN': '싱가포르', 'PVG': '상하이', 'SHA': '상하이', 'PEK': '베이징',
    'HKG': '홍콩', 'DAD': '다낭', 'SGN': '호찌민', 'HAN': '하노이', 'MNL': '마닐라', 'CDG': '파리', 'LHR': '런던',
    'FRA': '프랑크푸르트', 'JFK': '뉴욕 JFK', 'LAX': 'LA', 'SFO': '샌프란시스코', 'SEA': '시애틀',
    'HNL': '호놀룰루', 'GUM': '괌', 'SPN': '사이판', 'SYD': '시드니', 'DXB': '두바이'
  };
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function isoOf(y, m, d) {
    if (!y || !m || !d) return '';
    if (m < 1 || m > 12 || d < 1 || d > 31) return '';
    var dt = new Date(y, m - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return '';
    return y + '-' + pad2(m) + '-' + pad2(d);
  }
  function nearest(list, idx, maxDist) {
    var best = null, bd = 1e9;
    (list || []).forEach(function (x) {
      var d = Math.abs(x.index - idx);
      if (d < bd) { bd = d; best = x; }
    });
    if (best && maxDist && bd > maxDist) return null;
    return best;
  }
  /** idx가 있는 줄의 [시작, 끝] 위치. 체크인/아웃처럼 같은 줄에 붙은 값만 고를 때 쓴다. */
  function lineRange(text, idx) {
    var s = String(text || '');
    var a = s.lastIndexOf('\n', Math.max(0, idx - 1)) + 1;
    var b = s.indexOf('\n', idx);
    if (b < 0) b = s.length;
    return [a, b];
  }
  function onSameLine(list, text, idx) {
    var r = lineRange(text, idx);
    var hit = (list || []).filter(function (x) { return x.index >= r[0] && x.index < r[1]; });
    return hit.length ? hit[0] : null;
  }
  /** 글 안의 날짜를 모두 찾는다: 2026-12-05, 2026.12.05, 2026년 12월 5일, 12/5, Dec 5, 2026, 5 Dec 2026 */
  Core.datesIn = function (text, fallbackYear) {
    var s = String(text || '');
    var y0 = Number(fallbackYear) || new Date().getFullYear();
    var found = [];
    var used = [];
    function push(iso, index) {
      if (!iso) return;
      for (var i = 0; i < used.length; i++) {
        if (index >= used[i][0] && index <= used[i][1]) return;
      }
      used.push([index, index + 10]);
      found.push({ iso: iso, index: index });
    }
    var m;
    var re1 = /(\d{4})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})\s*일?/g;
    while ((m = re1.exec(s))) push(isoOf(Number(m[1]), Number(m[2]), Number(m[3])), m.index);
    var re2 = /(?:^|[^\d])(\d{1,2})\s*[.\/]\s*(\d{1,2})(?:[^\d]|$)/g;
    while ((m = re2.exec(s))) push(isoOf(y0, Number(m[1]), Number(m[2])), m.index);
    var re3 = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:\s*,?\s*(\d{4}))?/gi;
    while ((m = re3.exec(s))) {
      var mo = MONTHS[m[1].toLowerCase().slice(0, 4)] || MONTHS[m[1].toLowerCase().slice(0, 3)];
      push(isoOf(m[3] ? Number(m[3]) : y0, mo, Number(m[2])), m.index);
    }
    var re4 = /\b(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?(?:,?\s*(\d{4}))?/gi;
    while ((m = re4.exec(s))) {
      var mo4 = MONTHS[m[2].toLowerCase().slice(0, 4)] || MONTHS[m[2].toLowerCase().slice(0, 3)];
      push(isoOf(m[3] ? Number(m[3]) : y0, mo4, Number(m[1])), m.index);
    }
    found.sort(function (a, b) { return a.index - b.index; });
    return found;
  };
  /** 글 안의 시각을 모두 찾는다: 09:20, 9시 20분, 15시, 3:00 PM */
  Core.timesIn = function (text) {
    var s = String(text || '');
    var found = [];
    var used = [];
    function push(min, index, len) {
      if (min == null || min < 0 || min > 1439) return;
      for (var i = 0; i < used.length; i++) if (index < used[i][1] && index + len > used[i][0]) return;
      used.push([index, index + len]);
      found.push({ min: min, index: index, label: pad2(Math.floor(min / 60)) + ':' + pad2(min % 60) });
    }
    var m;
    var re1 = /(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)/gi;
    while ((m = re1.exec(s))) {
      var h1 = Number(m[1]) % 12, mi1 = Number(m[2] || 0);
      if (/p/i.test(m[3])) h1 += 12;
      push(h1 * 60 + mi1, m.index, m[0].length);
    }
    var re2 = /(\d{1,2})\s*[:시]\s*(\d{1,2})?\s*분?/g;
    while ((m = re2.exec(s))) {
      var h2 = Number(m[1]), mi2 = Number(m[2] == null ? 0 : m[2]);
      if (h2 <= 23 && mi2 <= 59) push(h2 * 60 + mi2, m.index, m[0].length);
    }
    found.sort(function (a, b) { return a.index - b.index; });
    return found;
  };
  function flightNoIn(s) {
    var m = /(?:^|[\s(\[|,·])([A-Z]{2}\s?\d{3,4}|[A-Z]\d\s?\d{3,4}|\d[A-Z]\s?\d{3,4})(?=$|[\s)\].,·-])/.exec(String(s || ''));
    return m ? m[1].replace(/\s+/g, '') : '';
  }
  function refIn(s) {
    var text = String(s || '');
    var BAD = /^(confirmation|booking|reservation|number|code|hotel|flight|air|e-?ticket|pnr|no)$/i;
    var strong = /(?:예약\s*(?:번호|코드)|확인\s*(?:번호|코드)|booking\s*(?:no\.?|number|reference|ref)|confirmation\s*(?:no\.?|number|code)|reservation\s*(?:no\.?|number)|pnr|참조\s*번호|e-?ticket)\s*(?:[:：#]|번호)?\s*([A-Z0-9][A-Z0-9-]{3,16})/i.exec(text);
    if (strong && !BAD.test(strong[1])) return strong[1];
    var weak = /(?:booking|confirmation|reservation)\s*(?:id|ref(?:erence)?|no\.?|number|code)?\s*[:#]\s*([A-Z0-9][A-Z0-9-]{3,16})/i.exec(text);
    if (weak && !BAD.test(weak[1])) return weak[1];
    return '';
  }
  function airportsIn(s) {
    var text = String(s || '');
    var hits = [];
    Object.keys(AIRPORTS).sort(function (a, b) { return b.length - a.length; }).forEach(function (k) {
      var re = new RegExp('(^|[^가-힣A-Za-z])' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?=$|[^가-힣A-Za-z])', 'g');
      var m;
      while ((m = re.exec(text))) {
        var start = m.index + m[1].length;
        var clash = false;
        for (var i = 0; i < hits.length; i++) {
          if (start < hits[i].end && start + k.length > hits[i].start) { clash = true; break; }
        }
        if (!clash) hits.push({ start: start, end: start + k.length, short: AIRPORTS[k] });
      }
    });
    hits.sort(function (a, b) { return a.start - b.start; });
    var out = [];
    hits.forEach(function (h) { if (!out.some(function (o) { return o.short === h.short; })) out.push(h); });
    return out;
  }
  function cleanLabel(line) {
    return String(line || '')
      .replace(/^\s*[\[【][^\]】]*[\]】]\s*/, '')
      .replace(/^\s*[(\(■●•\-*]+\s*/, '')
      .replace(/\s*[\)]\s*$/, '')
      .replace(/^\s*(숙소명|호텔명|숙소|호텔|hotel|name)\s*[:：]\s*/i, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }
  /** 예약 확인서 글을 여러 건으로 나눈다 (빈 줄, 또는 한 줄에 한 건씩 적힌 형태) */
  function splitResBlocks(src) {
    var paras = String(src || '').split(/\n\s*\n+/).map(function (p) { return p.trim(); }).filter(Boolean);
    var out = [];
    paras.forEach(function (p) {
      var lines = p.split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
      var dated = lines.filter(function (l) { return Core.datesIn(l).length > 0; }).length;
      if (lines.length > 2 && dated >= 2) {
        var cur = [];
        lines.forEach(function (l) {
          var starts = Core.datesIn(l).length > 0 || flightNoIn(l) || /^\s*[\[【■]/.test(l);
          if (starts && cur.length && (Core.datesIn(cur[0]).length > 0 || flightNoIn(cur[0]))) {
            out.push(cur.join('\n'));
            cur = [];
          }
          cur.push(l);
        });
        if (cur.length) out.push(cur.join('\n'));
      } else {
        out.push(p);
      }
    });
    return out;
  }
  /**
   * 예약 확인서 텍스트 → 일정 초안 목록.
   * 항공(편명·공항·출도착), 숙소(체크인/아웃), 렌터카(픽업)를 알아보고,
   * 알아보지 못해도 날짜가 있으면 기타 일정으로 한 건 만든다.
   */
  Core.parseReservations = function (text, trip) {
    var src = String(text || '').replace(/\r\n?/g, '\n').trim();
    var out = { source: src, blocks: 0, drafts: [] };
    if (!src) return out;
    var year = trip && Core.isISODate(trip.startDate) ? Number(String(trip.startDate).slice(0, 4)) : new Date().getFullYear();
    var blocks = splitResBlocks(src);
    out.blocks = blocks.length;
    var DAY = function (iso) {
      if (!Core.isISODate(iso)) return 'prep';
      if (!trip || !trip.startDate) return 'prep';
      return Core.dayKeyOfDate(trip, iso);
    };
    var STAY = /(호텔|숙소|료칸|리조트|게스트하우스|호스텔|hotel|hostel|ryokan|resort|inn\b|airbnb|에어비앤비)/i;
    var CIN = /(체크\s*인|check\s*-?\s*in|입실)/i;
    var COUT = /(체크\s*아웃|check\s*-?\s*out|퇴실)/i;
    var CAR = /(렌터카|렌트카|렌트\s*카|rent\s*a?\s*car|rental\s*car|car\s*rental|픽업|pick\s*-?\s*up)/i;
    var FLIGHTY = /(항공|비행기|flight|airline|탑승|boarding)/i;

    blocks.forEach(function (block) {
      var dates = Core.datesIn(block, year);
      var times = Core.timesIn(block);
      var fl = flightNoIn(block);
      var air = airportsIn(block);
      var ref = refIn(block);
      var firstDate = dates[0] ? dates[0].iso : '';
      var stay = STAY.test(block);
      var car = !stay && CAR.test(block);
      var flight = !stay && !car && (!!fl || air.length >= 2 || (FLIGHTY.test(block) && air.length >= 1));

      if (flight) {
        var dep = times[0] ? times[0].label : '';
        var arr = times[1] ? times[1].label : '';
        var fromShort = air[0] ? air[0].short : '';
        var toShort = air[1] ? air[1].short : '';
        var title = (fl ? fl + ' ' : '항공 ') + (fromShort && toShort ? fromShort + ' → ' + toShort : (fromShort || toShort || '항공편'));
        var memo = [];
        if (dep) memo.push('출발 ' + dep);
        if (arr) memo.push('도착 ' + arr);
        if (ref) memo.push('예약번호 ' + ref);
        out.drafts.push({
          kind: 'flight', title: title.slice(0, 60), category: 'transport',
          time: dep, dayKey: DAY(firstDate), dateISO: firstDate,
          place: fromShort ? fromShort + '공항' : '', address: '', memo: memo.join(' · '), ref: ref
        });
        return;
      }
      if (stay && (CIN.test(block) || COUT.test(block))) {
        var hotelLine = '';
        block.split('\n').forEach(function (l) {
          if (hotelLine) return;
          if (!STAY.test(l)) return;
          var c = cleanLabel(l);
          if (c && !/^(체크\s*인|체크\s*아웃|check)/i.test(c)) hotelLine = c;
        });
        if (!hotelLine) {
          var hm = /(호텔|숙소|hotel|ryokan|resort|inn)\s*[:：]?\s*([^\n]{2,40})/i.exec(block.replace(/\n/g, ' '));
          hotelLine = hm ? cleanLabel(hm[0]) : '숙소';
        }
        hotelLine = hotelLine.replace(/\s*(체크\s*인|체크\s*아웃|check\s*-?\s*(in|out)).*$/i, '').slice(0, 40);
        var ci = CIN.exec(block);
        var co = COUT.exec(block);
        var ciDate = ci ? (onSameLine(dates, block, ci.index) || nearest(dates, ci.index, 60)) : dates[0];
        var coDate = co ? (onSameLine(dates, block, co.index) || nearest(dates, co.index, 60)) : (dates[1] || null);
        var ciTime = ci ? (onSameLine(times, block, ci.index) || nearest(times, ci.index, 12)) : (times[0] || null);
        var coTime = co ? (onSameLine(times, block, co.index) || nearest(times, co.index, 12)) : (times[1] || null);
        var mk = function (label, iso, tm) {
          out.drafts.push({
            kind: 'stay', title: (label + ' · ' + hotelLine).slice(0, 60), category: 'stay',
            time: tm ? tm.label : '', dayKey: DAY(iso), dateISO: iso || '',
            place: hotelLine, address: '', memo: ref ? '예약번호 ' + ref : '', ref: ref
          });
        };
        if (ci || ciDate) mk('숙소 체크인', ciDate ? ciDate.iso : '', ciTime);
        if (co || coDate) mk('숙소 체크아웃', coDate ? coDate.iso : '', coTime);
        if (!ci && !co && firstDate) mk('숙소', firstDate, times[0] || null);
        return;
      }
      if (car) {
        var carLine = '';
        block.split('\n').forEach(function (l) {
          if (carLine) return;
          if (!CAR.test(l)) return;
          var c = cleanLabel(l).replace(/^\s*(렌터카|렌트카|렌트|rental\s*car|rent\s*a?\s*car|car\s*rental)\s*[:：]?\s*/i, '').trim();
          if (c && !/^(픽업|pick\s*-?\s*up|예약|확인)$/i.test(c)) carLine = c;
        });
        var carPlace = air.length ? air[0].short + '공항' : carLine;
        var carTitle = '렌터카 픽업' + (carPlace ? ' · ' + carPlace : '');
        out.drafts.push({
          kind: 'car', title: carTitle.slice(0, 60), category: 'transport',
          time: times[0] ? times[0].label : '', dayKey: DAY(firstDate), dateISO: firstDate,
          place: carPlace, address: '', memo: ref ? '예약번호 ' + ref : '', ref: ref
        });
        return;
      }
      // 알아보지 못한 예약: 날짜가 있으면 기타 일정 한 건
      if (firstDate) {
        var line = '';
        block.split('\n').some(function (l) {
          var c = cleanLabel(l);
          if (!c || Core.datesIn(c).length || Core.timesIn(c).length === c.length) return false;
          line = c; return true;
        });
        if (!line) line = cleanLabel(block.split('\n')[0]) || '예약';
        /* v33: '무료 취소 2026-12-03까지' 같은 취소 규정 줄은 일정이 아니다 — 초안으로 만들지 않는다 */
        if (/^(무료\s*취소|취소\s*(?:기한|마감|불가|수수료|정책)|free\s*cancel)/i.test(line)) return;
        out.drafts.push({
          kind: 'etc', title: line.slice(0, 60), category: 'etc',
          time: times[0] ? times[0].label : '', dayKey: DAY(firstDate), dateISO: firstDate,
          place: '', address: '', memo: ref ? '예약번호 ' + ref : '', ref: ref
        });
      }
    });

    var seen = {};
    out.drafts = out.drafts.filter(function (d) {
      var k = d.title + '|' + d.dayKey + '|' + d.time;
      if (seen[k]) return false;
      seen[k] = 1;
      return true;
    });
    out.drafts.forEach(function (d, i) { d.key = 'rd' + i; });
    return out;
  };

  /* ======================================================= v33 helpers */

  /* ------------------------------------------------ 시간 박스 · 이동 시간 */
  /**
   * 일정 하나의 '시간 박스'. 시작·끝·길이(분).
   * · endTime이 시작보다 뒤면 그 구간을 쓴다
   * · 없으면 duration(분)을 쓴다
   * · 둘 다 없으면 길이 0 (시작 시각만 아는 일정)
   * · 시작 시각이 없으면 null (비교 대상이 아니다)
   */
  Core.timeBoxOf = function (it) {
    if (!it) return null;
    var start = Core.timeMin(it.time);
    if (start == null) return null;
    var end = Core.timeMin(it.endTime);
    var len = 0;
    if (end != null && end > start) len = end - start;
    else if (Number(it.duration) > 0) len = Math.min(1440, Math.round(Number(it.duration)));
    return { start: start, end: start + len, len: len, hasLen: len > 0 };
  };
  /** 고를 수 있는 여유 시간(분). 0 = 여유 없음 */
  Core.BUFFERS = [0, 15, 30];
  /** 여행의 여유 버퍼(분). 저장값이 없으면 15분 */
  Core.bufferOf = function (trip) {
    if (!trip || trip.bufferMin === undefined || trip.bufferMin === null || trip.bufferMin === '') return 15;
    var n = Number(trip.bufferMin);
    if (!isFinite(n) || n < 0) return 15;
    return Core.BUFFERS.indexOf(n) >= 0 ? n : 15;
  };
  /**
   * 시간이 있는 일정을 시작 시각 순으로 세우고, 이어지는 두 일정 사이의 이동·여유를 계산한다.
   * 반환: [{aId,bId,aTitle,bTitle,aTime,bTime,aEnd,aEndLabel,aHasLen,travelMin,km,road,
   *         bufferMin,needMin,needLabel,slackMin,tight}]
   * · need = 이전 일정 끝 + 이동 시간 + 여유
   * · slack = 다음 일정 시작 − need  (음수면 부족)
   * · tight = 부족하되, 이미 겹치는 구간(끝이 다음 시작보다 늦음)은 겹침 경고가 맡으므로 뺀다
   *   그리고 이동 시간이나 일정 길이 중 하나는 알아야 판단한다(시각만 있는 일정끼리는 경고하지 않음)
   */
  Core.travelGaps = function (items, route, bufferMin) {
    var buffer = Number(bufferMin);
    if (!isFinite(buffer) || buffer < 0) buffer = 0;
    var timed = [];
    (items || []).forEach(function (it, i) {
      var box = Core.timeBoxOf(it);
      if (!box) return;
      timed.push({ it: it, idx: i, start: box.start, end: box.end, len: box.len });
    });
    timed.sort(function (a, b) { return (a.start - b.start) || (a.idx - b.idx); });
    var segMap = {};
    Core.routeSegments(items, route).forEach(function (s) { segMap[String(s.fromId) + '>' + String(s.toId)] = s; });
    var out = [];
    for (var i = 0; i + 1 < timed.length; i++) {
      var a = timed[i], b = timed[i + 1];
      var seg = segMap[String(a.it.id) + '>' + String(b.it.id)];
      var travel = 0, km = 0, road = false;
      if (seg) { travel = Math.round(seg.road ? seg.min : seg.carMin); km = seg.km; road = !!seg.road; }
      else if (Core.hasGeo(a.it) && Core.hasGeo(b.it)) { km = Core.distanceKm(a.it, b.it); travel = Core.carMin(km); }
      var need = a.end + travel + buffer;
      var slack = b.start - need;
      out.push({
        aId: a.it.id, bId: b.it.id,
        aTitle: a.it.title || '', bTitle: b.it.title || '',
        aTime: a.it.time || '', bTime: b.it.time || '',
        aEnd: a.end, aEndLabel: Core.minLabel(a.end), aHasLen: a.len > 0,
        travelMin: travel, km: km, road: road, bufferMin: buffer,
        needMin: need, needLabel: Core.minLabel(need), slackMin: slack,
        tight: slack < 0 && a.end < b.start && (travel > 0 || a.len > 0)
      });
    }
    return out;
  };
  /** 빠듯한(이동+여유가 모자란) 구간만 */
  Core.tightSegments = function (items, route, bufferMin) {
    return Core.travelGaps(items, route, bufferMin).filter(function (g) { return g.tight; });
  };
  /** 카드에 붙일 '이 일정에서 나와 다음 일정까지' 정보 (aId → gap) */
  Core.travelMap = function (items, route, bufferMin) {
    var map = {};
    Core.travelGaps(items, route, bufferMin).forEach(function (g) { map[g.aId] = g; });
    return map;
  };

  /* ------------------------------------------- v41: 화면 성향 모드 (#15)
     MBTI 16유형 대신 3문항으로 4가지 화면 모드를 고른다.
     고른 값은 이 기기의 localStorage에만 둔다 — 여행 문서(trips/{code})에 쓰지 않으므로
     Firestore 규칙(D.RULES)을 바꿀 필요도, 일행 화면을 바꿀 위험도 없다. */
  Core.MODES = [
    { key: 'balance', label: '기본', emoji: '🧭',
      desc: '지금까지 쓰던 화면 그대로예요.',
      detail: '일정 · 가계부 · 체크리스트를 한 가지 균형으로 보여 줘요.' },
    { key: 'planner', label: '꼼꼼 계획형', emoji: '⏱️',
      desc: '시간 · 이동 · 여유 경고를 위에 모아 보여 줘요.',
      detail: '시간 박스·이동시간·여유 경고, 예약 D-day, 예산 진행률과 준비물을 화면 위쪽에 모아요.' },
    { key: 'free', label: '여유 즉흥형', emoji: '🌊',
      desc: '빡빡한 경고는 접고, 장소 · 메모 · 플랜B만 가볍게.',
      detail: '빠듯한 이동·시간 경고는 접어 두고 핵심 장소, 동선 지도, 메모, 플랜B를 가볍게 보여 줘요.' },
    { key: 'budget', label: '알뜰 정산형', emoji: '💰',
      desc: '목표 예산 · 1인 정산 · 지출을 앞에 세워요.',
      detail: '목표 예산 진행률과 1인당 정산, 지출·준비물 요약을 화면 위쪽에 세워요.' }
  ];
  Core.MODE_KEYS = Core.MODES.map(function (m) { return m.key; });
  /** 모드 정보 — 모르는 값이면 기본(균형) */
  Core.modeInfo = function (key) {
    var k = String(key == null ? '' : key);
    for (var i = 0; i < Core.MODES.length; i++) if (Core.MODES[i].key === k) return Core.MODES[i];
    return Core.MODES[0];
  };
  /** 모드 키 정규화 — 모르는 값은 'balance' */
  Core.modeKeyOf = function (key) { return Core.modeInfo(key).key; };

  /* 성향 질문 3개 (10초 컷) — 각 질문의 A/B 하나씩 고른다 */
  Core.STYLE_QUESTIONS = [
    { id: 'q1', title: '일정 스타일', a: '시간·동선 딱딱 맞추기', b: '큰 틀만 정하고 여유롭게' },
    { id: 'q2', title: '대안·밀도', a: '플랜B까지 꼼꼼히', b: '핵심 장소만 가볍게' },
    { id: 'q3', title: '예산·준비물', a: '예산·준비물 꼼꼼 체크', b: '현장 지출·메모만 간단히' }
  ];
  /** 답변에서 A/B만 남긴다 (그 밖의 값은 버린다) */
  Core.answersClean = function (ans) {
    var out = {};
    Core.STYLE_QUESTIONS.forEach(function (q) {
      var v = ans && ans[q.id];
      if (v === 'A' || v === 'B') out[q.id] = v;
    });
    return out;
  };
  Core.answersCount = function (ans) {
    var c = Core.answersClean(ans);
    return Object.keys(c).length;
  };
  /**
   * 3문항 답변 → 화면 모드.
   *  · 시간·대안이 모두 꼼꼼(A·A) → 꼼꼼 계획형
   *  · 시간·대안이 모두 여유(B·B) → 예산을 꼼꼼히 봤으면 알뜰 정산형, 아니면 여유 즉흥형
   *  · 섞여 있으면 예산·준비물을 꼼꼼히 봤을 때만 알뜰 정산형, 아니면 기본(균형)
   *  · 답이 모자라면 기본(균형)
   */
  Core.modeFromAnswers = function (ans) {
    var c = Core.answersClean(ans);
    if (Core.answersCount(c) < Core.STYLE_QUESTIONS.length) return 'balance';
    var strict = c.q1 === 'A', detail = c.q2 === 'A', money = c.q3 === 'A';
    var planner = (strict ? 1 : 0) + (detail ? 1 : 0);
    var free = (strict ? 0 : 1) + (detail ? 0 : 1);
    if (planner >= 2) return 'planner';
    if (free >= 2) return money ? 'budget' : 'free';
    return money ? 'budget' : 'balance';
  };

  /* --- 기기에 저장 (여행마다 따로 · 로그인 없이도 동작) --- */
  Core.modeKeyName = function (tripId) { return 'triplog.mode.' + String(tripId == null ? '' : tripId); };
  Core.answersKeyName = function (tripId) { return 'triplog.style.' + String(tripId == null ? '' : tripId); };
  /** 저장된 모드 읽기 — 없거나 저장소가 막혀 있으면 기본(균형) */
  Core.modeRead = function (ls, tripId) {
    var raw = null;
    try { raw = (ls && ls.getItem) ? ls.getItem(Core.modeKeyName(tripId)) : null; } catch (e) { raw = null; }
    return raw ? Core.modeKeyOf(raw) : 'balance';
  };
  /** 모드 저장 — 저장에 실패해도 이번 화면은 고른 모드로 쓴다(반환값은 적용된 키) */
  Core.modeWrite = function (ls, tripId, key) {
    var k = Core.modeKeyOf(key);
    try { if (ls && ls.setItem) ls.setItem(Core.modeKeyName(tripId), k); } catch (e) {}
    return k;
  };
  /** 저장된 답변 읽기 — 깨진 값은 빈 답변으로 본다 */
  Core.answersRead = function (ls, tripId) {
    var raw = null;
    try { raw = (ls && ls.getItem) ? ls.getItem(Core.answersKeyName(tripId)) : null; } catch (e) { raw = null; }
    if (!raw) return {};
    try { return Core.answersClean(JSON.parse(raw)); } catch (e) { return {}; }
  };
  /** 답변 저장 (A/B만) */
  Core.answersWrite = function (ls, tripId, ans) {
    var clean = Core.answersClean(ans);
    try { if (ls && ls.setItem) ls.setItem(Core.answersKeyName(tripId), JSON.stringify(clean)); } catch (e) {}
    return clean;
  };

  /**
   * 한 날의 요약 숫자 — 성향별 화면 위쪽 카드가 쓴다.
   * (일정 수·첫/마지막 시각·이동 합계·빠듯한 구간·준비물·예약·예산)
   */
  Core.dayPlanSummary = function (trip, day, route) {
    var data = (trip && trip.data) || {};
    var items = Core.sortedSchedules(data, day);
    var buffer = Core.bufferOf(trip);
    var gaps = Core.travelGaps(items, route || null, buffer);
    var travel = 0, tight = 0;
    gaps.forEach(function (g) {
      travel += Math.max(0, Number(g.travelMin) || 0);
      if (g.tight) tight++;
    });
    var firstMin = null, lastMin = null, first = '';
    var geo = 0, notes = 0, planB = 0;
    items.forEach(function (it) {
      var m = Core.timeMin(it.time);
      if (m != null) {
        if (firstMin == null || m < firstMin) { firstMin = m; first = String(it.time || ''); }
        var box = Core.timeBoxOf(it);
        var end = box ? box.end : m;
        if (lastMin == null || end > lastMin) lastMin = end;
      }
      if (Core.hasGeo(it)) geo++;
      if (String(it.memo || '').trim()) notes++;
      if (Core.planBHas(it.planB)) planB++;
    });
    var undone = 0, done = 0;
    (data.checklist || []).forEach(function (c) { if (c && c.done) done++; else undone++; });
    var resCount = (data.reservations || []).length;
    var next = resCount ? Core.nextDeadline(trip) : null;
    return {
      items: items.length, geo: geo, notes: notes, planB: planB,
      firstTime: first, lastLabel: lastMin == null ? '' : Core.minLabel(lastMin),
      travelMin: travel, bufferMin: buffer, tight: tight, gaps: gaps.length,
      checklist: { total: undone + done, done: done, undone: undone },
      reservations: {
        count: resCount,
        nextLabel: next ? String(next.label || '') : '',
        nextTitle: next ? String((next.group && next.group.title) || '') : '',
        nextTone: next ? String(next.tone || '') : ''
      },
      budget: Core.budgetStatus(trip, data)
    };
  };

  /* ------------------------------------------------------- 플랜B (대체 장소) */
  Core.PLANB_FIELDS = ['title', 'place', 'placeName', 'address', 'placeUrl', 'lat', 'lng', 'source'];
  /** 일정의 지금 장소 정보를 플랜B와 같은 모양으로 뽑는다 */
  Core.planBFields = function (it) {
    it = it || {};
    var geo = Core.hasGeo(it);
    return {
      title: String(it.title || '').slice(0, 60),
      place: String(it.place || '').slice(0, 60),
      placeName: String(it.placeName || it.place || '').slice(0, 60),
      address: String(it.address || '').slice(0, 120),
      placeUrl: String(it.placeUrl || '').slice(0, 300),
      lat: geo ? Number(it.lat) : null,
      lng: geo ? Number(it.lng) : null,
      source: it.source || ''
    };
  };
  /** 플랜B가 실제로 저장돼 있는가 (이름이나 좌표가 하나라도 있으면) */
  Core.planBHas = function (b) {
    if (!b || typeof b !== 'object') return false;
    return !!(String(b.title || '').trim() || String(b.placeName || b.place || '').trim() || Core.hasGeo(b));
  };
  /** 플랜B 이름 (없으면 '') */
  Core.planBName = function (b) {
    if (!Core.planBHas(b)) return '';
    return String(b.title || b.placeName || b.place || '').trim();
  };
  /**
   * 원클릭 교체: 지금 장소/이름과 플랜B를 맞바꾼 순수 계산.
   * 반환 { main: 다음 메인 필드, planB: 이전 메인이 들어갈 플랜B }. 플랜B가 없으면 null.
   */
  Core.planBSwap = function (it) {
    if (!it) return null;
    var b = it.planB;
    if (!Core.planBHas(b)) return null;
    var geo = Core.hasGeo(b);
    var name = String(b.placeName || b.place || b.title || '').slice(0, 60);
    var main = {
      title: String(b.title || name).slice(0, 60),
      place: String(b.place || name).slice(0, 60),
      placeName: name,
      address: String(b.address || '').slice(0, 120),
      placeUrl: String(b.placeUrl || '').slice(0, 300),
      lat: geo ? Number(b.lat) : null,
      lng: geo ? Number(b.lng) : null,
      source: b.source || ''
    };
    return { main: main, planB: Core.planBFields(it) };
  };

  /* ------------------------------------------------------------ 목표 예산 */
  /** 여행 목표 예산(원). 없으면 0 */
  Core.budgetOf = function (trip) {
    var n = Number(trip && trip.budgetKRW);
    return isFinite(n) && n > 0 ? Math.round(n) : 0;
  };
  /**
   * 예산 진행률. state: 'none'(목표 없음) · 'ok' · 'warn'(80% 이상) · 'over'(초과)
   * v34: spent는 **공동 지출(정산 포함)** 만 센다 — '나만 보기(정산제외)' 개인 지출은
   *       함께 나누는 목표 예산에서 빼야 진행률이 실제 부담과 맞는다.
   *       personal·total은 화면에서 "나만 보기 N원은 빼고 셉니다"를 보여 주려고 함께 돌려준다.
   */
  Core.budgetStatus = function (trip, data) {
    var budget = Core.budgetOf(trip);
    var t = Core.totals(trip, data || (trip && trip.data));
    var spent = t.shared;
    var rest = { personal: t.personal, total: t.total };
    if (!budget) {
      return { budget: 0, spent: spent, pct: 0, remaining: 0, over: 0, state: 'none',
        personal: rest.personal, total: rest.total };
    }
    var pct = Math.round((spent / budget) * 100);
    var state = spent > budget ? 'over' : (pct >= 80 ? 'warn' : 'ok');
    return {
      budget: budget, spent: spent, pct: pct,
      remaining: budget - spent, over: Math.max(0, spent - budget), state: state,
      personal: rest.personal, total: rest.total
    };
  };
  /** v34: 예산 카드 아래에 붙는 '공동 지출 기준' 설명 한 줄 */
  Core.budgetScopeText = function (b) {
    var me = Number(b && b.personal) || 0;
    if (me > 0) return '공동 지출(정산 포함) 기준이에요 · 나만 보기 ' + Core.won(me) + '은(는) 빼고 셉니다.';
    return '공동 지출(정산 포함) 기준이에요 · 나만 보기 지출은 예산에 넣지 않아요.';
  };

  /* ------------------------------------------------ D-day · 취소 마감일 */
  /** 날짜 하나의 D-day 글자: D-3 / D-DAY / D+2 / '' */
  Core.ddayOf = function (iso, todayISO) {
    if (!Core.isISODate(iso)) return '';
    var d = Core.diffDays(todayISO || Core.todayISO(), iso);
    if (d > 0) return 'D-' + d;
    if (d === 0) return 'D-DAY';
    return 'D+' + (-d);
  };
  /**
   * 취소 마감일 상태. 지났으면 tone 'red', 오늘이면 'red', 3일 이내 'amber', 그 뒤 'gray'.
   * 날짜가 없으면 null.
   */
  Core.cancelStatus = function (cancelBy, todayISO) {
    if (!Core.isISODate(cancelBy)) return null;
    var d = Core.diffDays(todayISO || Core.todayISO(), cancelBy);
    if (d < 0) return { days: d, tone: 'red', label: '취소 마감 지남' };
    if (d === 0) return { days: 0, tone: 'red', label: '오늘 취소 마감' };
    if (d <= 3) return { days: d, tone: 'amber', label: '취소 마감 D-' + d };
    return { days: d, tone: 'gray', label: '취소 마감 D-' + d };
  };
  /** 글 안의 '확정번호' (parseReservations와 같은 규칙) */
  Core.confirmNoIn = function (text) { return refIn(text) || ''; };
  /**
   * 글에서 취소 마감일을 찾는다.
   * '취소 기한', '취소 마감일', '무료 취소', 'free cancellation'이 있는 줄에서 가장 가까운 날짜를 쓴다.
   */
  Core.cancelByIn = function (text, fallbackYear) {
    var lines = String(text || '').split('\n');
    var re = /(취소\s*(?:기한|마감일?|가능\s*기한|수수료)|무료\s*취소|free\s*cancel[a-z]*)/i;
    for (var i = 0; i < lines.length; i++) {
      var m = re.exec(lines[i]);
      if (!m) continue;
      var ds = Core.datesIn(lines[i], fallbackYear);
      if (!ds.length) continue;
      var best = ds[0];
      for (var j = 1; j < ds.length; j++) {
        if (Math.abs(ds[j].index - m.index) < Math.abs(best.index - m.index)) best = ds[j];
      }
      return best.iso;
    }
    return '';
  };
  /**
   * 예약 보관함을 한눈에 보는 묶음 (v33).
   * 저장된 예약마다 항공·숙소 등 초안(items)과 확정번호·이용일·취소 마감일을 모으고,
   * 가까운 날짜(취소 마감 → 이용일) 순으로 세운다. 날짜가 없는 예약은 뒤로.
   */
  Core.bookingGroups = function (trip, todayISO) {
    var today = todayISO || Core.todayISO();
    var list = ((trip && trip.data && trip.data.reservations) || []).map(function (r) {
      var items = Array.isArray(r && r.items) ? r.items.filter(Boolean).map(function (x) {
        return {
          title: String(x.title || '').slice(0, 60),
          kind: String(x.kind || '').slice(0, 12),
          dateISO: Core.isISODate(x.dateISO) ? x.dateISO : '',
          ref: String(x.ref || '').slice(0, 24),
          dday: Core.ddayOf(Core.isISODate(x.dateISO) ? x.dateISO : '', today)
        };
      }) : [];
      var useDate = Core.isISODate(r && r.useDate) ? r.useDate : (items[0] && items[0].dateISO) || '';
      var cancelBy = Core.isISODate(r && r.cancelBy) ? r.cancelBy : '';
      var confirmNo = String((r && r.confirmNo) || (items[0] && items[0].ref) || '').slice(0, 24);
      var useIn = useDate ? Core.diffDays(today, useDate) : null;
      var cancelIn = cancelBy ? Core.diffDays(today, cancelBy) : null;
      var key = 100000;
      if (cancelIn != null && cancelIn >= 0) key = Math.min(key, cancelIn * 2);
      if (useIn != null && useIn >= 0) key = Math.min(key, useIn * 2 + 1);
      return {
        id: String((r && r.id) || ''), rec: r || {},
        title: String((r && r.title) || '예약 메모').slice(0, 60),
        kind: String((r && r.kind) || (items[0] && items[0].kind) || 'etc'),
        confirmNo: confirmNo, useDate: useDate, cancelBy: cancelBy,
        useDday: Core.ddayOf(useDate, today), cancel: Core.cancelStatus(cancelBy, today),
        items: items, sortKey: key
      };
    });
    list.sort(function (a, b) { return (a.sortKey - b.sortKey) || String(b.rec.createdAt || '').localeCompare(String(a.rec.createdAt || '')); });
    return list;
  };
  /** 한눈에 보기 줄에 필요한 가장 가까운 마감 (없으면 null) */
  Core.nextDeadline = function (trip, todayISO) {
    var groups = Core.bookingGroups(trip, todayISO);
    for (var i = 0; i < groups.length; i++) {
      if (groups[i].cancel) return { group: groups[i], label: groups[i].cancel.label, tone: groups[i].cancel.tone };
    }
    for (var j = 0; j < groups.length; j++) {
      if (groups[j].useDday) return { group: groups[j], label: groups[j].useDday, tone: 'gray' };
    }
    return null;
  };

  /* ------------------------------------------------------------ misc */
  Core.inviteCode = function () {
    var abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 헷갈리는 0/O/1/I 제외
    var s = '';
    for (var i = 0; i < 6; i++) s += abc.charAt(Math.floor(Math.random() * abc.length));
    return s;
  };
  Core.b64urlEncode = function (str) {
    if (typeof TextEncoder === 'undefined' || typeof btoa === 'undefined') {
      return encodeURIComponent(str);
    }
    var bytes = new TextEncoder().encode(String(str));
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };
  Core.b64urlDecode = function (str) {
    var s = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    var bin = atob(s);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  };
  /* ------------------------------------------------------------ 계정 */
  /** 이메일에서 @ 앞부분 (displayName이 없을 때 쓸 이름) */
  Core.localPart = function (email) {
    var s = String(email == null ? '' : email).trim();
    var at = s.indexOf('@');
    return (at > 0 ? s.slice(0, at) : s).trim();
  };
  /** 로그인 계정에서 화면에 보일 이름: displayName → 이메일 앞부분 → '나' (12자 제한) */
  Core.accountLabel = function (user) {
    var name = String((user && user.displayName) || '').trim();
    if (!name && user && user.email) name = Core.localPart(user.email);
    name = name.trim().slice(0, 12);
    return name || '나';
  };
  /** 여행에서 이 계정의 역할: 만든 사람이면 owner, 아니면 member */
  Core.tripRole = function (trip, uid) {
    if (!trip || !uid) return 'member';
    return trip.ownerUid === uid ? 'owner' : 'member';
  };
  /** 계정 정보에서 uid·이메일을 꺼낸다 (문자열 uid도 받는다) */
  function whoOf(user) {
    if (!user) return { uid: '', email: '' };
    if (typeof user === 'string') return { uid: user, email: '' };
    return {
      uid: String(user.uid || ''),
      email: String(user.email || '').trim().toLowerCase()
    };
  }
  Core.whoOf = whoOf;
  /* ------------------------------------------- v32: 저장소 접근 명단
     방 문서(trips/{code})에 함께 실어 보내는 명단. Firestore 규칙이 이 값만 보고 읽기·쓰기를 허용한다.
     · memberUids    — 방장 + 계정(uid)이 연결된 일행. 규칙: request.auth.uid in memberUids
     · pendingEmails — 아직 계정이 연결되지 않았지만 방장이 이메일을 적어 둔 일행 (그 이메일로 로그인하면 들어올 수 있다)
     값은 짧고 중복 없이 만든다 (규칙은 배열을 그대로 본다). */
  Core.MAX_MEMBER_UIDS = 100;
  /* v38: 접근 명단(memberUids)에 실을 수 있는 uid 모양인가.
     Firebase 계정 uid는 영문·숫자·-·_ 로 된 1~128자다. 규칙 밖에서 넣은 값(객체·공백이 섞인 문자·이메일 등)이
     명단 자리를 차지하거나 엉뚱한 값과 비교되지 않게 모양을 한 번 더 본다. */
  Core.isUidShape = function (v) {
    if (typeof v !== 'string') return false;
    var s = v.trim();
    return s.length >= 1 && s.length <= 128 && /^[A-Za-z0-9_-]+$/.test(s);
  };
  Core.memberUidsOf = function (trip) {
    var out = [], seen = {};
    function push(v) {
      if (!Core.isUidShape(v)) return;
      var s = v.trim();
      if (seen[s] || out.length >= Core.MAX_MEMBER_UIDS) return;
      seen[s] = 1;
      out.push(s);
    }
    if (!trip) return out;
    push(trip.ownerUid);
    var ms = trip.members || [];
    for (var i = 0; i < ms.length; i++) if (ms[i] && ms[i].uid) push(ms[i].uid);
    /* v37: 초대받아 들어온 일행은 방 문서(members)를 직접 고칠 수 없다(방장만).
       대신 자기 uid → 일행 id 연결(memberLinks)을 자기 키로만 쓸 수 있고,
       그 연결이 지금 일행 목록에 남아 있을 때만 명단에 포함한다. */
    var links = (trip.memberLinks && typeof trip.memberLinks === 'object') ? trip.memberLinks : null;
    if (links) {
      Object.keys(links).forEach(function (u) {
        var mid = String(links[u] == null ? '' : links[u]);
        if (!mid) return;
        for (var j = 0; j < ms.length; j++) { if (ms[j] && String(ms[j].id) === mid) { push(u); return; } }
      });
    }
    /* v37 이전에 서버 문서(memberUids)에만 남아 있던 uid는 다시 싣지 않는다 —
       방장이 뺀 일행의 계정이 다른 기기의 옛 캐시로 되살아나지 않게 한다 */
    return out;
  };
  /** 일행 계정 연결 표 (uid → 일행 id) — 방장이 아닌 일행도 자기 키만 쓸 수 있다 */
  Core.memberLinksOf = function (trip) {
    var out = {};
    var ms = (trip && trip.members) || [];
    ms.forEach(function (m) {
      if (!m || !m.uid) return;
      var u = String(m.uid).trim();
      if (u) out[u] = String(m.id);
    });
    // 아직 members에 uid가 실리지 않은 연결도 지우지 않는다 (내 키가 아니면 서버가 거절) —
    // 다만 지금 일행 목록에 없는 id를 가리키는 연결은 버린다
    var links = (trip && trip.memberLinks && typeof trip.memberLinks === 'object') ? trip.memberLinks : null;
    if (links) {
      Object.keys(links).forEach(function (u) {
        if (out[u]) return;
        var mid = String(links[u] == null ? '' : links[u]);
        if (mid && ms.some(function (m) { return m && String(m.id) === mid; })) out[u] = mid;
      });
    }
    return out;
  };
  /** 방장이 이메일만 적어 둔 일행 (계정 미연결). 규칙의 pendingEmails와 같은 값 */
  Core.pendingEmailsOf = function (trip) {
    var out = [], seen = {};
    var ms = (trip && trip.members) || [];
    for (var i = 0; i < ms.length; i++) {
      var m = ms[i];
      if (!m || m.uid) continue;                 // 이미 계정이 연결된 일행은 명단(memberUids)으로 들어간다
      var mail = String(m.email == null ? '' : m.email).trim().toLowerCase();
      if (!mail || seen[mail]) continue;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) continue;
      seen[mail] = 1;
      out.push(mail);
      if (out.length >= Core.MAX_MEMBER_UIDS) break;
    }
    return out;
  };
  /** v32: 규칙과 같은 기준으로 이 방의 방장이거나 일행 명단(memberUids)에 있는가 — 실제 저장소 접근 권한 */
  Core.isRuleMember = function (trip, user) {
    var me = whoOf(user);
    if (!me.uid || !trip) return false;
    if (trip.ownerUid && String(trip.ownerUid) === me.uid) return true;
    var ids = Array.isArray(trip.memberUids) ? trip.memberUids : [];
    for (var i = 0; i < ids.length; i++) if (String(ids[i]) === me.uid) return true;
    return false;
  };
  /**
   * 이 방 문서(meta)의 방장·일행에 내 계정이 들어 있는가 (v28)
   *  · 초대 코드를 새로 발급해도 **이미 함께 쓰는 사람**은 예전 코드로도 계속 들어올 수 있게 하는 기준
   */
  Core.amInRoom = function (meta, user) {
    if (!meta) return false;
    var me = whoOf(user);
    if (!me.uid && !me.email) return false;
    if (me.uid && String(meta.ownerUid || '') === me.uid) return true;
    var ms = meta.members || [];
    for (var i = 0; i < ms.length; i++) if (Core.memberMatches(ms[i], me)) return true;
    return false;
  };
  /** 일행 한 명이 이 계정인가 (uid 우선, 없으면 이메일로 연결) */
  Core.memberMatches = function (member, user) {
    if (!member || !user) return false;
    var me = whoOf(user);
    if (me.uid && member.uid && String(member.uid) === me.uid) return true;
    if (me.email && member.email && String(member.email).trim().toLowerCase() === me.email) return true;
    return false;
  };
  /** 일행 한 명이 '다른 사람 계정'에 이미 연결돼 있는가 (내 계정은 빼고) */
  Core.memberTakenByOther = function (member, user) {
    if (!member) return false;
    var me = whoOf(user);
    if (me.uid && member.uid && String(member.uid) !== me.uid) return true;
    if (me.email && member.email && String(member.email).trim().toLowerCase() !== me.email) return true;
    return false;
  };
  /**
   * 초대받아 들어온 사람이 이 방의 어느 일행인지 정하는 계획 (v28)
   *  · linked   — 내 계정(uid·이메일)이 이미 연결된 일행이 있다 → 그 사람
   *  · link-name — 같은 이름의 일행이 아직 계정과 연결돼 있지 않다 → 그 사람 (기기 별명과 이름이 같아도 놓치지 않는다)
   *  · add      — 일행이 하나도 없다 → 새로 등록
   *  · choose   — 누구인지 확실하지 않다 → 화면에서 기존 일행 중 본인을 고르거나 새 일행으로 추가
   *  · memberId — 바로 연결해도 되는 일행 id (linked·link-name일 때만 있다)
   */
  Core.joinPlan = function (trip, user, opts) {
    opts = opts || {};
    var me = whoOf(user);
    var ms = (trip && trip.members) || [];
    var name = String(opts.name == null ? '' : opts.name).trim();
    var out = { action: 'choose', memberId: '', sameName: '', unclaimed: [], candidates: [], name: name, total: ms.length };
    var linked = null;
    ms.forEach(function (m) { if (!linked && Core.memberMatches(m, me)) linked = m; });
    out.candidates = ms.map(function (m) {
      return {
        id: m.id, name: m.name, email: String(m.email || ''),
        mine: Core.memberMatches(m, me),
        taken: Core.memberTakenByOther(m, me)
      };
    });
    if (linked) { out.action = 'linked'; out.memberId = linked.id; return out; }
    out.unclaimed = ms.filter(function (m) { return !m.uid && !m.email; }).map(function (m) { return m.id; });
    var same = '';
    if (name) {
      ms.forEach(function (m) {
        if (same || String(m.name) !== name) return;
        if (Core.memberTakenByOther(m, me)) return;   // 같은 이름이지만 다른 사람 계정이 붙은 일행은 건너뛴다
        same = m.id;
      });
    }
    out.sameName = same;
    if (same) { out.action = 'link-name'; out.memberId = same; return out; }
    if (!ms.length) { out.action = 'add'; return out; }
    return out;
  };
  /** 일행을 화면에 보여 줄 때 쓰는 짧은 설명: 이메일 · 계정 연결 상태 */
  Core.memberSubLabel = function (member, user) {
    if (!member) return '';
    var bits = [];
    if (member.email) bits.push(String(member.email));
    if (Core.memberTakenByOther(member, user)) bits.push('다른 계정 연결');
    else if (member.uid || member.email) bits.push('계정 연결');
    else bits.push('계정 미연결');
    return bits.join(' · ');
  };

  /* ------------------------------------------------ v28: 지난 일행 자동완성
     이름 + 이메일을 본인 기기에만 저장해 두고, 한 글자만 쳐도 후보를 보여 준다.
     (다른 기기·공용 DB로는 나가지 않는다 — store.js가 localStorage에만 쓴다) */
  Core.contactMatch = function (contacts, query, limit) {
    var q = String(query == null ? '' : query).trim().toLowerCase();
    if (!q) return [];
    var out = [];
    (contacts || []).forEach(function (c) {
      if (!c || !c.name) return;
      var n = String(c.name).toLowerCase();
      var e = String(c.email || '').toLowerCase();
      var rank = n.indexOf(q) === 0 ? 0 : (e.indexOf(q) === 0 ? 1 : (n.indexOf(q) > 0 ? 2 : -1));
      if (rank < 0) return;
      out.push({
        name: String(c.name), email: String(c.email || ''),
        lastAt: String(c.lastAt || ''), count: Number(c.count) || 1, rank: rank
      });
    });
    out.sort(function (a, b) {
      if (a.rank !== b.rank) return a.rank - b.rank;
      if (a.lastAt !== b.lastAt) return a.lastAt < b.lastAt ? 1 : -1;
      if (a.count !== b.count) return b.count - a.count;
      return a.name.length - b.name.length;
    });
    var n = Number(limit);
    return out.slice(0, n > 0 ? n : 5).map(function (c) {
      return { name: c.name, email: c.email, lastAt: c.lastAt, count: c.count };
    });
  };
  /** 이 여행이 이 계정의 것인가: 방장이거나 일행에 등록(uid·이메일)된 경우만 true
      · 예시 여행은 누구나 볼 수 있는 체험용이라 true
      · 로그인하지 않은 게스트에게는 개인 여행을 보여주지 않는다 */
  Core.canViewTrip = function (trip, user) {
    if (!trip) return false;
    if (trip.sample) return true;
    var me = whoOf(user);
    if (!me.uid && !me.email) return false;
    if (me.uid && String(trip.ownerUid || '') === me.uid) return true;
    var ms = trip.members || [];
    for (var i = 0; i < ms.length; i++) {
      if (Core.memberMatches(ms[i], me)) return true;
    }
    return false;
  };
  /** 일행 추가·수정·삭제는 방장(ownerUid)만 */
  Core.canManageMembers = function (trip, user) {
    if (!trip) return false;
    var me = whoOf(user);
    if (!me.uid) return false;
    return String(trip.ownerUid || '') === me.uid;
  };
  /** 이 방을 완전히 폭파할 수 있는가 (방장만)
      · ownerUid가 있으면 그 계정만
      · v20 이전 방(ownerUid 없음)은 계정이 연결된 일행이 있으면 그 사람을 방장으로 본다
      · 방장·계정 기록이 아예 없는 예전 방은 만든 사람으로 보고 허용한다 */
  Core.canDestroyRoom = function (trip, user) {
    if (!trip || trip.sample) return false;
    var me = whoOf(user);
    if (!me.uid && !me.email) return false;
    if (trip.ownerUid) return !!me.uid && String(trip.ownerUid) === me.uid;
    var linked = (trip.members || []).filter(function (m) { return m && (m.uid || m.email); });
    if (linked.length) return linked.some(function (m) { return Core.memberMatches(m, me); });
    return true;
  };
  /** 이름·만든 시각·일행이 하나도 없는 껍데기 방 문서인가
      (폭파된 방에 남은 기기가 늦게 쓴 병합 쓰기가 되살린 문서를 걸러 낸다) */
  Core.isOrphanRoom = function (m) {
    if (!m || typeof m !== 'object') return true;
    if (m.deleted === true) return true;
    if (m.name || m.destination) return false;
    if (m.createdAt) return false;
    if (Array.isArray(m.members) && m.members.length) return false;
    return true;
  };
  /** 일행 한 명을 고칠 수 있는가: 방장은 모두, 그 외에는 자기 자신만 */
  Core.canEditMember = function (trip, member, user) {
    if (!trip || !member) return false;
    if (Core.canManageMembers(trip, user)) return true;
    return Core.memberMatches(member, user);
  };
  /** 기기 여행 목록과 계정 여행 목록을 맞출 계획
      pull: 계정에는 있는데 이 기기에 없는 초대코드(가져올 것)
      register: 이 기기 원격 여행 중 계정에 없는 코드(올릴 것)
      localOnly: 초대코드가 없어 계정에 올릴 수 없는 여행 id(로컬 전용) */
  Core.accountPlan = function (localTrips, accountTrips) {
    function codeOf(v) { return String(v == null ? '' : v).trim().toUpperCase(); }
    var valid = /^[A-Z0-9]{4,10}$/;
    var localCodes = [];
    var localOnly = [];
    (localTrips || []).forEach(function (t) {
      if (!t) return;
      var c = codeOf(t.remoteCode || t.inviteCode);
      if (valid.test(c)) { if (localCodes.indexOf(c) < 0) localCodes.push(c); }
      else if (t.sample) return;              // 예시 여행은 계정에 올리지 않는다
      else if (t.id) localOnly.push(t.id);
    });
    var accountCodes = [];
    (accountTrips || []).forEach(function (a) {
      if (!a) return;
      var c = codeOf(a.remoteCode || a.code || a.id);
      if (!valid.test(c)) return;
      if (a.local) return;                    // 계정에만 적힌 로컬 여행은 다른 기기에서 못 연다
      if (accountCodes.indexOf(c) < 0) accountCodes.push(c);
    });
    return {
      pull: accountCodes.filter(function (c) { return localCodes.indexOf(c) < 0; }),
      register: localCodes.filter(function (c) { return accountCodes.indexOf(c) < 0; }),
      localOnly: localOnly,
      synced: localCodes.filter(function (c) { return accountCodes.indexOf(c) >= 0; }).length,
      remoteCount: localCodes.length
    };
  };
  Core.esc = function (s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  };
  Core.mapLinks = function (place) {
    var q = encodeURIComponent(place || '');
    return {
      kakao: 'https://map.kakao.com/link/search/' + q,
      google: 'https://www.google.com/maps/search/?api=1&query=' + q
    };
  };
  /** 일정 하나의 지도 링크: 좌표가 있으면 정확한 위치로, 없으면 이름 검색으로 */
  Core.placeLinks = function (it) {
    var name = String((it && (it.placeName || it.place || it.title)) || '').trim();
    var base = Core.mapLinks(name);
    if (!Core.hasGeo(it)) return { kakao: base.kakao, google: base.google, place: (it && it.placeUrl) || '' };
    return {
      kakao: 'https://map.kakao.com/link/map/' + encodeURIComponent(name || '위치') + ',' + Number(it.lat) + ',' + Number(it.lng),
      google: 'https://www.google.com/maps/search/?api=1&query=' + Number(it.lat) + ',' + Number(it.lng),
      place: (it && it.placeUrl) || ''
    };
  };
  /* ==========================================================================
     v35 — 여행자 필수 정보
       1) 날씨·일출/일몰 (Open-Meteo 응답 해석 — 네트워크는 weather.js가 맡는다)
       2) 일정의 영업시간/휴무 해석과 경고
       3) 여행 보조 정보(시차·전압·긴급연락처·로밍)
       4) 출발 전날(D-1)·당일(D-DAY) 안내
       5) 이메일 초대 문구(mailto:)
     ========================================================================== */

  /* --------------------------------------------------- v35: 날씨(WMO 코드) */
  Core.WMO_CODES = {
    0: ['맑음', '☀️'], 1: ['대체로 맑음', '🌤️'], 2: ['구름 조금', '⛅'], 3: ['흐림', '☁️'],
    45: ['안개', '🌫️'], 48: ['서리 안개', '🌫️'],
    51: ['약한 이슬비', '🌦️'], 53: ['이슬비', '🌦️'], 55: ['굵은 이슬비', '🌦️'],
    56: ['얼음 이슬비', '🌧️'], 57: ['얼은 이슬비', '🌧️'],
    61: ['약한 비', '🌦️'], 63: ['비', '🌧️'], 65: ['강한 비', '🌧️'],
    66: ['얼음 비', '🌧️'], 67: ['얼은 비', '🌧️'],
    71: ['약한 눈', '🌨️'], 73: ['눈', '❄️'], 75: ['폭설', '❄️'], 77: ['싸락눈', '🌨️'],
    80: ['약한 소나기', '🌦️'], 81: ['소나기', '🌧️'], 82: ['강한 소나기', '⛈️'],
    85: ['눈 소나기', '🌨️'], 86: ['강한 눈 소나기', '🌨️'],
    95: ['천둥번개', '⛈️'], 96: ['천둥번개·우박', '⛈️'], 99: ['천둥번개·우박', '⛈️']
  };
  /** WMO 날씨 코드 → {code, label, emoji}. 모르는 코드는 조용한 기본값 */
  Core.weatherOfCode = function (code) {
    var c = Core.WMO_CODES[Number(code)];
    return c ? { code: Number(code), label: c[0], emoji: c[1] } : { code: Number(code), label: '', emoji: '🌡️' };
  };
  /** Open-Meteo 예보 범위(일) — 오늘부터 16일 */
  Core.FORECAST_DAYS = 16;
  /** 위경도 캐시 열쇠 — 소수 2자리(약 1km)로 묶어 같은 동네는 한 번만 받는다 */
  Core.weatherKey = function (lat, lng) {
    var a = Math.round(Number(lat) * 100) / 100, b = Math.round(Number(lng) * 100) / 100;
    return a.toFixed(2) + ',' + b.toFixed(2);
  };
  /** Open-Meteo 응답 → {tz, days:{'YYYY-MM-DD':{date,code,label,emoji,tmin,tmax,pop,sunrise,sunset}}} */
  Core.parseWeather = function (json) {
    var out = { tz: '', days: {} };
    var d = json && json.daily;
    if (!d || !Array.isArray(d.time)) return out;
    out.tz = String(json.timezone || '');
    function num(list, i) {
      if (!Array.isArray(list) || list[i] == null || list[i] === '') return null;
      var n = Number(list[i]);
      return isFinite(n) ? n : null;
    }
    for (var i = 0; i < d.time.length; i++) {
      var iso = String(d.time[i] || '').slice(0, 10);
      if (!Core.isISODate(iso)) continue;
      var w = Core.weatherOfCode(num(d.weather_code, i));
      out.days[iso] = {
        date: iso,
        code: w.code, label: w.label, emoji: w.emoji,
        tmin: num(d.temperature_2m_min, i),
        tmax: num(d.temperature_2m_max, i),
        pop: num(d.precipitation_probability_max, i),
        sunrise: String((d.sunrise && d.sunrise[i]) || ''),
        sunset: String((d.sunset && d.sunset[i]) || '')
      };
    }
    return out;
  };
  /** 이 날짜가 예보 범위 안인가 — 어제(지난 날 확인용)부터 16일 뒤까지 */
  Core.forecastRange = function (dateISO, todayISO) {
    if (!Core.isISODate(dateISO)) return false;
    var today = Core.isISODate(todayISO) ? todayISO : Core.todayISO();
    var d = Core.diffDays(today, dateISO);
    return d >= -1 && d <= Core.FORECAST_DAYS;
  };
  /** 그 날 일정 화면의 날씨를 조회할 대상: {date, lat, lng, from} — 없으면 null
      · 그 날 좌표가 있는 첫 일정 → 여행에 저장된 좌표 순으로 고른다 */
  Core.weatherTarget = function (trip, dayKey) {
    if (!trip || !dayKey || dayKey === 'prep') return null;
    var date = Core.dayInfo(trip, dayKey).date;
    if (!Core.isISODate(date)) return null;
    var items = Core.sortedSchedules(trip.data, dayKey);
    for (var i = 0; i < items.length; i++) {
      if (Core.hasGeo(items[i])) {
        return { date: date, lat: Number(items[i].lat), lng: Number(items[i].lng), from: 'schedule', title: String(items[i].title || '') };
      }
    }
    if (Core.validLatLng(trip.lat, trip.lng)) {
      return { date: date, lat: Number(trip.lat), lng: Number(trip.lng), from: 'trip', title: '' };
    }
    return null;
  };
  /** '2026-12-08T07:32' → '07:32' (실패하면 '') */
  Core.clockOf = function (value) {
    var m = /(\d{1,2}):(\d{2})/.exec(String(value == null ? '' : value));
    if (!m) return '';
    var h = Number(m[1]), mi = Number(m[2]);
    if (h > 23 || mi > 59) return '';
    return pad(h) + ':' + pad(mi);
  };
  /** '최저 -2° · 최고 6°' */
  Core.tempLine = function (day) {
    if (!day) return '';
    var lo = day.tmin == null ? null : Math.round(day.tmin);
    var hi = day.tmax == null ? null : Math.round(day.tmax);
    if (lo == null && hi == null) return '';
    if (lo == null) return '최고 ' + hi + '°';
    if (hi == null) return '최저 ' + lo + '°';
    return '최저 ' + lo + '° · 최고 ' + hi + '°';
  };
  /** '일출 07:32 · 일몰 17:12' */
  Core.sunLine = function (day) {
    if (!day) return '';
    var a = Core.clockOf(day.sunrise), b = Core.clockOf(day.sunset);
    if (!a && !b) return '';
    return (a ? '일출 ' + a : '') + (a && b ? ' · ' : '') + (b ? '일몰 ' + b : '');
  };

  /* ------------------------------------------------ v35: 영업시간·휴무 */
  Core.WD_KO = ['일', '월', '화', '수', '목', '금', '토'];
  /**
   * 일정의 '영업시간/휴무' 글 해석.
   *  '10:00~21:00' · '10:00-21:00 매주 월요일 휴무' · '매주 화요일 정기휴무' · '24시간' · '연중무휴'
   * → {raw, allDay, open, close, closedDays:[0~6], closedUnknown}
   */
  Core.parseOpenHours = function (text) {
    var raw = String(text == null ? '' : text).trim().slice(0, 80);
    var out = { raw: raw, allDay: false, open: '', close: '', closedDays: [], closedUnknown: false };
    if (!raw) return out;
    var flat = raw.replace(/\s+/g, ' ');
    if (/(24\s*시간|24\s*h(?![a-z])|상시\s*영업|always\s*open)/i.test(flat)) out.allDay = true;
    var m = /(\d{1,2})(?::(\d{2}))?\s*시?\s*[~\-–—∼]\s*(\d{1,2})(?::(\d{2}))?\s*시?/.exec(flat);
    if (m) {
      var oh = Number(m[1]), om = Number(m[2] || 0), ch = Number(m[3]), cm = Number(m[4] || 0);
      if (oh <= 24 && ch <= 24 && om < 60 && cm < 60 && !(oh === ch && om === cm)) {
        out.open = pad(oh % 24) + ':' + pad(om);
        out.close = pad(ch % 24) + ':' + pad(cm);
      }
    }
    var closed = [];
    var segs = flat.split(/[,·、\/\n]|\s{2,}/);
    segs.forEach(function (seg) {
      if (!/(휴무|휴관|휴점|휴일|쉬는\s*날|정기\s*휴|\boff\b)/i.test(seg)) return;
      if (/연중\s*무휴/.test(seg)) return;
      var head = seg.split(/(?:휴무|휴관|휴점|휴일|쉬는\s*날|정기\s*휴|\boff\b)/i)[0] || '';
      head = head.replace(/공휴일|국경일|명절|연휴|요일|매주|정기|휴일/g, ' ');
      var days = [];
      if (/주말/.test(head)) { days.push(0, 6); }
      if (/평일/.test(head) === false) {
        var re = /[일월화수목금토]/g, mm;
        while ((mm = re.exec(head))) {
          var d = Core.WD_KO.indexOf(mm[0]);
          if (d >= 0 && days.indexOf(d) < 0) days.push(d);
        }
      }
      if (days.length) closed = closed.concat(days);
      else out.closedUnknown = true;
    });
    out.closedDays = closed.filter(function (d, i) { return closed.indexOf(d) === i; }).sort();
    return out;
  };
  /** 영업시간 요약: '10:00~21:00 · 월 휴무' / '24시간' / '휴무일 있음' (없으면 '') */
  Core.hoursLabel = function (parsed) {
    if (!parsed || !parsed.raw) return '';
    var bits = [];
    if (parsed.open && parsed.close) bits.push(parsed.open + '~' + parsed.close);
    else if (parsed.allDay) bits.push('24시간');
    if (parsed.closedDays && parsed.closedDays.length) {
      bits.push(parsed.closedDays.map(function (d) { return Core.WD_KO[d]; }).join('·') + ' 휴무');
    } else if (parsed.closedUnknown) bits.push('휴무일 있음');
    return bits.join(' · ');
  };
  /**
   * 일정 날짜·시각과 영업시간을 견준 결과.
   * state: 'none'(적지 않음) 'ok' 'closed'(그 요일 휴무) 'before' 'after'(영업시간 밖) 'notice'(휴무일만 적힘)
   */
  Core.hoursStatus = function (text, dateISO, time) {
    var p = Core.parseOpenHours(text);
    var label = Core.hoursLabel(p);
    if (!p.raw) return { state: 'none', parsed: p, label: '', warn: false };
    var out = { state: 'ok', parsed: p, label: label, warn: false, detail: '' };
    if (p.closedDays.length && Core.isISODate(dateISO)) {
      var wd = Core.parse(dateISO).getDay();
      if (p.closedDays.indexOf(wd) >= 0) {
        out.state = 'closed';
        out.warn = true;
        out.detail = Core.WD_KO[wd] + '요일 휴무예요';
        return out;
      }
    }
    var t = Core.timeMin(time);
    if (t != null && p.open && p.close) {
      var o = Core.timeMin(p.open), c = Core.timeMin(p.close);
      if (c <= o) c += 1440;                     // 자정을 넘겨 닫는 곳
      var t2 = t;
      if (c > 1440 && t2 < o) t2 += 1440;
      if (t2 < o) {
        return { state: 'before', parsed: p, label: label, warn: true, detail: '영업 시작 ' + p.open + ' 전이에요' };
      }
      if (t2 > c) {
        return { state: 'after', parsed: p, label: label, warn: true, detail: '영업 종료 ' + p.close + ' 이후예요' };
      }
    }
    if (!p.open && p.closedUnknown) { out.state = 'notice'; out.detail = '휴무일이 있는 곳이에요 · 방문 전에 확인해 주세요'; }
    return out;
  };

  /* ------------------------------------------- v35: 해외/여행 보조 정보 */
  /* 자주 가는 여행지 요약. 전압·플러그·긴급번호는 나라 단위 대표값이고,
     앱은 이 값을 '참고'로 보여 주며 출국 전 공식 안내를 확인하도록 안내한다. */
  Core.TRAVEL_PLACES = [
    { re: /(일본|도쿄|오사카|교토|후쿠오카|삿포로|오키나와|나고야|요코하마|니세코|오카야마|히로시마|japan|tokyo|osaka|kyoto|fukuoka)/i,
      name: '일본', tz: 9, volt: '100V', plug: 'A형(납작 두 짝)', police: '110', ambulance: '119' },
    { re: /(베트남|다낭|하노이|호치민|푸꾸옥|나트랑|vietnam|danang|hanoi)/i,
      name: '베트남', tz: 7, volt: '220V', plug: 'A·C형', police: '113', ambulance: '115' },
    { re: /(태국|방콕|치앙마이|푸켓|파타야|thailand|bangkok|phuket)/i,
      name: '태국', tz: 7, volt: '220V', plug: 'A·B·C형', police: '191', ambulance: '1669' },
    { re: /(대만|타이베이|타이페이|가오슝|taiwan|taipei)/i,
      name: '대만', tz: 8, volt: '110V', plug: 'A형(납작 두 짝)', police: '110', ambulance: '119' },
    { re: /(중국|상하이|베이징|칭다오|선전|광저우|china|shanghai|beijing)/i,
      name: '중국', tz: 8, volt: '220V', plug: 'A·I형', police: '110', ambulance: '120' },
    { re: /(홍콩|마카오|hong ?kong|macau)/i,
      name: '홍콩', tz: 8, volt: '220V', plug: 'G형(영국식)', police: '999', ambulance: '999' },
    { re: /(싱가포르|singapore)/i,
      name: '싱가포르', tz: 8, volt: '230V', plug: 'G형(영국식)', police: '999', ambulance: '995' },
    { re: /(말레이시아|코타키나발루|쿠알라룸푸르|malaysia|kotakinabalu)/i,
      name: '말레이시아', tz: 8, volt: '240V', plug: 'G형(영국식)', police: '999', ambulance: '999' },
    { re: /(인도네시아|발리|자카르타|bali|indonesia|jakarta)/i,
      name: '인도네시아', tz: 8, volt: '230V', plug: 'C·F형(둥근 두 짝)', police: '110', ambulance: '118' },
    { re: /(필리핀|세부|보라카이|마닐라|philippines|cebu|manila)/i,
      name: '필리핀', tz: 8, volt: '220V', plug: 'A·B형', police: '117', ambulance: '911' },
    { re: /(미국|뉴욕|로스앤젤레스|샌프란시스코|라스베가스|시애틀|usa|united states|new york|los angeles)/i,
      name: '미국', tz: -5, volt: '120V', plug: 'A·B형', police: '911', ambulance: '911', tzNote: '서부는 3시간 더 느림' },
    { re: /(괌|사이판|guam|saipan)/i,
      name: '괌·사이판', tz: 10, volt: '110V', plug: 'A·B형', police: '911', ambulance: '911' },
    { re: /(호주|시드니|멜버른|브리즈번|australia|sydney|melbourne)/i,
      name: '호주', tz: 10, volt: '230V', plug: 'I형(비스듬한 세 짝)', police: '000', ambulance: '000' },
    { re: /(프랑스|파리|영국|런던|독일|베를린|이탈리아|로마|스페인|바르셀로나|체코|프라하|오스트리아|스위스|네덜란드|유럽|europe|paris|london|rome)/i,
      name: '유럽', tz: 1, volt: '230V', plug: 'C·F형(둥근 두 짝)', police: '112', ambulance: '112', tzNote: '서머타임에 1시간 차이' }
  ];
  /** 여행지 이름·좌표로 보조 정보를 만든다 */
  Core.travelInfo = function (trip) {
    var dest = String((trip && trip.destination) || '').trim();
    var hit = null;
    for (var i = 0; i < Core.TRAVEL_PLACES.length; i++) {
      if (dest && Core.TRAVEL_PLACES[i].re.test(dest)) { hit = Core.TRAVEL_PLACES[i]; break; }
    }
    var tz = null, tzSrc = '';
    if (hit && isFinite(hit.tz)) { tz = hit.tz; tzSrc = '여행지 기준'; }
    if (tz == null) {
      var lat = trip && trip.lat, lng = trip && trip.lng;
      if (!Core.validLatLng(lat, lng)) {
        var items = (trip && trip.data && trip.data.schedules) || [];
        for (var j = 0; j < items.length; j++) {
          if (Core.hasGeo(items[j])) { lat = items[j].lat; lng = items[j].lng; break; }
        }
      }
      if (Core.validLatLng(lat, lng)) {
        tz = Core.clamp(Math.round(Number(lng) / 15), -12, 14);
        tzSrc = '경도로 계산한 어림값';
      }
    }
    var tzText = '시차를 알려면 여행지나 일정에 장소를 넣어 주세요.';
    var tzDiff = null;
    if (tz != null) {
      tzDiff = tz - 9;                                  // 한국은 UTC+9
      if (tzDiff === 0) tzText = '한국과 시차가 없어요.';
      else tzText = '한국보다 ' + Math.abs(tzDiff) + '시간 ' + (tzDiff > 0 ? '빠름' : '느림') +
        (hit && hit.tzNote ? ' (' + hit.tzNote + ')' : '') + (tzSrc === '경도로 계산한 어림값' ? ' · 경도로 계산한 어림값' : '');
    }
    var emergency = [];
    if (hit && hit.police) emergency.push({ label: '현지 경찰', tel: hit.police, note: '긴급' });
    if (hit && hit.ambulance) emergency.push({ label: '구급·소방', tel: hit.ambulance, note: '긴급' });
    emergency.push({ label: '영사콜센터', tel: '+82-2-3210-0404', note: '24시간 · 해외에서 무료(유료 가능)' });
    return {
      place: hit ? hit.name : '',
      destination: dest,
      tz: tz, tzText: tzText, tzDiff: tzDiff,
      volt: hit ? hit.volt : '', plug: hit ? hit.plug : '',
      voltText: hit
        ? hit.volt + ' · ' + hit.plug + ' 플러그'
        : '나라별로 달라요 · 110V 국가는 변압기, 220~240V는 그대로 써요',
      emergency: emergency,
      roaming: [
        '로밍·eSIM·현지 유심 중 무엇으로 쓸지 정했나요?',
        '데이터 요금제(하루 사용량)와 요금 상한을 확인했나요?',
        '국제전화·문자 요금, 숙소 Wi-Fi를 확인했나요?'
      ],
      safeUrl: 'https://www.0404.go.kr'
    };
  };

  /* ------------------------------------------- v35: 출발 전날(D-1) 안내 */
  /** 여행 시작 하루 전·당일이면 출발 전 최종 확인 배너를 띄운다 (닫기는 화면이 기억) */
  Core.departureBanner = function (trip, data, todayISO) {
    var today = Core.isISODate(todayISO) ? todayISO : Core.todayISO();
    if (!trip || !Core.isISODate(trip.startDate)) return { show: false };
    var left = Core.diffDays(today, trip.startDate);
    if (left !== 1 && left !== 0) return { show: false };
    var d = data || (trip.data || {});
    var list = d.checklist || [];
    var undone = list.filter(function (c) { return !c.done; }).length;
    var reservations = (d.reservations || []).length;
    return {
      show: true,
      kind: left === 1 ? 'd1' : 'dday',
      left: left,
      undone: undone,
      done: list.length - undone,
      total: list.length,
      reservations: reservations,
      title: left === 1 ? '내일 출발이에요' : '오늘이 출발일이에요',
      sub: undone
        ? '준비물 ' + undone + '개가 아직 남았어요 · 예약 확인서를 마지막으로 확인해 보세요.'
        : (list.length ? '준비물은 모두 챙겼어요 · 예약 확인서만 마지막으로 확인해 보세요.'
          : '준비물 목록을 한 번 훑어보고 예약 확인서를 마지막으로 확인해 보세요.')
    };
  };

  /* --------------------------------------------- v35: 이메일 초대 문구 */
  /** 일행에게 보낼 초대 메일 문구와 mailto: 링크 (정적 앱이라 메일 앱을 연다) */
  Core.inviteMail = function (trip, url, email, memberName) {
    var to = String(email || '').trim();
    var name = String(memberName || '').trim();
    var tripName = String((trip && trip.name) || '이번 여행').trim();
    var code = String((trip && (trip.inviteCode || trip.remoteCode)) || '').toUpperCase();
    var link = String(url || '').trim();
    var subject = '[트립로그] ' + tripName + ' 함께 쓰기 초대';
    var lines = [];
    lines.push((name ? name + '님, ' : '') + tripName + ' 여행 일정·가계부를 같이 쓰자고 초대드려요.');
    lines.push('');
    if (link) lines.push(link);
    if (code) lines.push('초대 코드: ' + code);
    lines.push('');
    lines.push('링크를 열고 Google 또는 이메일로 로그인하면 바로 참여돼요.');
    var body = lines.join('\n');
    return {
      to: to,
      subject: subject,
      body: body,
      code: code,
      mailto: 'mailto:' + to + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body)
    };
  };

  /** 하루 안에서 order를 0..n-1로 정리한 목록을 돌려준다 (변경된 항목만 포함) */
  Core.normalize = function (list) {
    return list.slice().sort(function (a, b) {
      var oa = isFinite(a.order) ? a.order : 0, ob = isFinite(b.order) ? b.order : 0;
      return oa - ob;
    }).map(function (item, i) { return { item: item, order: i }; });
  };
})(typeof window !== 'undefined' ? window : globalThis);
