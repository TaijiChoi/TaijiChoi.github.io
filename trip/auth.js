/* 트립로그 — 계정 로그인 (Firebase Authentication)
   · Google 로그인: signInWithPopup → (팝업 차단·미지원) signInWithRedirect + getRedirectResult
   · 이메일/비밀번호 로그인·회원가입·비밀번호 재설정
   · v32 저장소 규칙부터 로그인한 계정만 여행을 열 수 있다 (로그인은 필수).
   · v34: 인앱 브라우저(카카오톡·인스타·네이버…) 감지·안내, 리다이렉트 복귀 실패 처리,
          로그인 직후 ID 토큰 반영 대기(Auth.tokenReady)을 갖춘다.
   Firebase 설정이 없으면 아무 것도 불러오지 않는다. */
(function (root) {
  'use strict';
  var TL = (root.TL = root.TL || {});
  var Auth = (TL.Auth = {});

  var FB_VERSION = '10.12.2';
  var BASE = 'https://www.gstatic.com/firebasejs/' + FB_VERSION + '/';

  var auth = null;         // firebase auth 인스턴스
  var fbMod = null;        // firebase-auth 모듈
  var appMod = null;
  var user = null;         // 현재 로그인 사용자 (uid·displayName·email·photoURL·providerId)
  var listeners = [];
  var started = false;
  var loading = null;
  var busy = false;
  var lastError = '';
  var lastCode = '';
  var provider = null;     // 테스트에서 갈아끼우는 인증 공급자
  /* v34: 로그인 직후 Firestore 경합 보정용 상태
     · signInAt: 이 화면에서 실제로 로그인한 시각 (새로고침으로 복원된 세션이면 0)
     · rawUser: getIdToken()을 부를 수 있는 Firebase 사용자 객체
     · tokenAt/tokenPromise: ID 토큰을 마지막으로 받은 시각과 진행 중인 요청 */
  var rawUser = null;
  var signInAt = 0;
  var tokenAt = 0;
  var tokenPromise = null;
  var tokenUid = '';
  var REDIRECT_KEY = 'triplog.redirectPending';
  /* v34: 로그인 상태 확인이 끝났는가 — 새로고침 직후에는 onAuthStateChanged가 오기 전까지
     아무 계정도 없는 것처럼 보인다. 그 사이 '일행이 아니에요'로 여행 화면을 닫지 않게 한다 */
  var settled = false;

  /* ------------------------------------------------------------ 상태 */
  function snapUser(u) {
    if (!u) return null;
    var pid = '';
    try {
      if (u.providerData && u.providerData[0]) pid = u.providerData[0].providerId || '';
    } catch (e) {}
    return {
      uid: String(u.uid || ''),
      displayName: String(u.displayName || ''),
      email: String(u.email || ''),
      photoURL: String(u.photoURL || ''),
      emailVerified: !!u.emailVerified,
      providerId: pid,
      anonymous: !!u.isAnonymous
    };
  }
  Auth.currentUser = function () { return user; };
  Auth.uid = function () { return user ? user.uid : ''; };
  Auth.signedIn = function () { return !!(user && user.uid); };
  Auth.displayName = function () { return user ? TL.Core.accountLabel(user) : ''; };
  Auth.email = function () { return user ? user.email : ''; };
  Auth.busy = function () { return busy; };
  Auth.lastError = function () { return lastError ? { code: lastCode, message: lastError } : null; };
  Auth.onChange = function (cb) {
    listeners.push(cb);
    try { cb(user); } catch (e) { console.error(e); }
    return function () { listeners = listeners.filter(function (f) { return f !== cb; }); };
  };
  function emit() {
    listeners.slice().forEach(function (cb) { try { cb(user); } catch (e) { console.error(e); } });
  }
  function setUser(u, opts) {
    var next = snapUser(u);
    var before = user ? user.uid : '';
    user = next;
    rawUser = u || null;
    var fresh = !!(opts && opts.fresh);
    if (next && next.uid) {
      /* v34: 로그인 직후에는 토큰을 새로 받아 둔다 — Firestore가 그 토큰을 붙이기 전에
         첫 쓰기·구독이 나가면 'Missing or insufficient permissions'가 난다 */
      if (fresh || next.uid !== before) { signInAt = Date.now(); armToken(u, fresh); }
      else if (!tokenPromise) armToken(u, false);
    } else {
      signInAt = 0; tokenAt = 0; tokenPromise = null; tokenUid = '';
    }
    if (!next || next.uid !== before) { lastError = ''; lastCode = ''; }
    if (next && next.uid) {
      try { Auth._persist(next, !!(opts && opts.remember)); } catch (e) {}
    } else {
      try { Auth._persist(null); } catch (e) {}
    }
    emit();
  }
  /** 마지막 로그인 계정을 기기에 남겨 두어 '이 계정으로 계속'을 보여준다 */
  Auth._persist = function (u, remember) {
    try {
      var k = 'triplog.lastAccount';
      if (!u) root.localStorage && root.localStorage.removeItem(k);
      else if (remember) root.localStorage && root.localStorage.setItem(k, JSON.stringify({ uid: u.uid, name: TL.Core.accountLabel(u), email: u.email }));
    } catch (e) {}
  };
  Auth.lastAccount = function () {
    try {
      var raw = root.localStorage && root.localStorage.getItem('triplog.lastAccount');
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  };

  /* ------------------------------------------- v34: 로그인 직후 토큰 준비
     팝업·리다이렉트 로그인이 끝난 직후 Firestore에 인증 토큰이 붙기까지 짧은 경합이 있다.
     그 사이 첫 쓰기·구독이 나가면 규칙이 permission-denied로 막아 방이 '동기화 대기'로 멈춘다.
     · getIdToken()으로 토큰을 실제로 받아 두고, store.js가 그 완료를 기다렸다가 쓰기·구독을 보낸다
     · 응답이 없어도 앱을 멈추지 않는다 (최대 6초 뒤 그냥 진행) */
  function armToken(raw, force) {
    if (!raw || !raw.uid) { tokenPromise = null; return Promise.resolve(false); }
    var uid = String(raw.uid);
    if (tokenUid === uid && tokenPromise && !force) return tokenPromise;
    tokenUid = uid;
    tokenPromise = new Promise(function (resolve) {
      var done = false;
      var timer = null;
      function fin(ok) {
        if (done) return;
        done = true;
        try { if (timer) clearTimeout(timer); } catch (e) {}
        if (ok) tokenAt = Date.now();
        resolve(!!ok);
      }
      try { timer = setTimeout(function () { fin(!!tokenAt); }, 6000); } catch (e) { timer = null; }
      var call = null;
      try { call = raw.getIdToken ? raw.getIdToken(!!force) : null; } catch (e) { call = null; }
      if (!call || typeof call.then !== 'function') { fin(false); return; }
      call.then(function (tok) { fin(!!tok || true); }, function () { fin(false); });
    });
    return tokenPromise;
  }
  Auth.armToken = armToken;
  /** 지금 계정의 ID 토큰이 준비됐는지 — 준비됐으면 즉시, 아니면 받을 때까지 기다린다 */
  Auth.tokenReady = function () {
    if (!Auth.signedIn()) return Promise.resolve(false);
    if (tokenAt && Date.now() - tokenAt < 5000) return Promise.resolve(true);   // 방금 받은 토큰
    if (tokenPromise) return tokenPromise;
    return armToken(rawUser, false);
  };
  /** 이 화면에서 로그인한 지 ms 이내인가 (새로고침 복원 세션이면 false) */
  Auth.justSignedIn = function (ms) {
    if (!signInAt) return false;
    return (Date.now() - signInAt) < (Number(ms) || 15000);
  };
  Auth.signInAt = function () { return signInAt || 0; };
  Auth.tokenAt = function () { return tokenAt || 0; };
  /** 로그인 상태 확인이 아직 끝나지 않았는가 (새로고침 직후의 짧은 구간) */
  Auth.pending = function () { return !!started && !settled; };
  Auth.testSetPending = function (v) { started = true; settled = !v; };

  /* --------------------------------------------- v34: 인앱 브라우저 감지
     카카오톡·인스타그램·네이버·라인 같은 앱의 내장 브라우저는 Google 로그인 팝업을 막고
     리다이렉트 결과(스토리지)도 잃어버린다. 여기서 미리 알아보고 '다른 브라우저로 열기'를 안내한다. */
  var INAPP = [
    { key: 'kakaotalk', label: '카카오톡', re: /KAKAOTALK/i },
    { key: 'instagram', label: '인스타그램', re: /Instagram/i },
    { key: 'facebook', label: '페이스북', re: /FBAN|FBAV|FB_IAB/i },
    { key: 'naver', label: '네이버', re: /NAVER\(inapp|NAVER\(inapp/i },
    { key: 'line', label: '라인', re: /\bLine\//i },
    { key: 'daum', label: '다음', re: /DaumApps|Daum\//i },
    { key: 'band', label: '밴드', re: /BAND\//i }
  ];
  /** 앱 내장 브라우저면 { key, label }을, 일반 브라우저면 null을 돌려준다 */
  Auth.inAppBrowser = function (ua) {
    var s = String(ua == null ? ((root.navigator && root.navigator.userAgent) || '') : ua);
    for (var i = 0; i < INAPP.length; i++) {
      if (INAPP[i].re.test(s)) return { key: INAPP[i].key, label: INAPP[i].label };
    }
    // 안드로이드 WebView 표시(; wv)) · 아이폰 WebView(Safari 토큰 없음)
    if (/;\s*wv\b|;\s*wv\)/i.test(s)) return { key: 'webview', label: '앱 안의 브라우저' };
    if (/iPhone|iPad|iPod/i.test(s) && !/Safari/i.test(s)) return { key: 'ios-webview', label: '앱 안의 브라우저' };
    return null;
  };
  /** 안드로이드면 Chrome으로 여는 intent 주소 (없으면 '') */
  Auth.chromeIntentUrl = function (url, ua) {
    var s = String(ua == null ? ((root.navigator && root.navigator.userAgent) || '') : ua);
    if (!/Android/i.test(s) || !url) return '';
    var body = String(url).replace(/^https?:\/\//, '');
    return 'intent://' + body + '#Intent;scheme=https;package=com.android.chrome;end';
  };

  /* --------------------------------------------------- 오류 → 한국어 */
  var MESSAGES = {
    'auth/popup-blocked': '팝업이 막혀 있어요. 다시 누르면 이동 로그인으로 열게요.',
    'auth/popup-closed-by-user': '로그인 창을 닫았어요.',
    'auth/cancelled-popup-request': '로그인 창을 닫았어요.',
    'auth/operation-not-supported-in-this-environment': '이 브라우저에서는 팝업 로그인이 안 돼요. 이동 로그인으로 다시 시도해 주세요.',
    'auth/operation-not-allowed': 'Firebase 콘솔 › Authentication › Sign-in method에서 이 로그인 방법을 사용 설정해 주세요.',
    'auth/unauthorized-domain': 'Firebase 콘솔 › Authentication › Settings › 승인된 도메인에 지금 주소를 추가해 주세요.',
    'auth/configuration-not-found': 'Firebase 콘솔에서 Authentication을 먼저 시작해 주세요.',
    'auth/invalid-api-key': 'Firebase 설정의 apiKey가 올바르지 않아요. 설정을 다시 확인해 주세요.',
    'auth/invalid-email': '이메일 주소 형식을 확인해 주세요.',
    'auth/missing-password': '비밀번호를 입력해 주세요.',
    'auth/missing-email': '이메일을 입력해 주세요.',
    'auth/weak-password': '비밀번호는 6자 이상이어야 해요.',
    'auth/email-already-in-use': '이미 가입된 이메일이에요. 로그인해 주세요.',
    'auth/wrong-password': '비밀번호가 맞지 않아요.',
    'auth/invalid-credential': '이메일 또는 비밀번호가 맞지 않아요.',
    'auth/invalid-login-credentials': '이메일 또는 비밀번호가 맞지 않아요.',
    'auth/user-not-found': '이 이메일로 가입된 계정이 없어요. 회원가입을 해 주세요.',
    'auth/user-disabled': '이 계정은 사용이 중지됐어요. Firebase 콘솔에서 확인해 주세요.',
    'auth/too-many-requests': '시도가 너무 많아요. 잠시 뒤에 다시 시도해 주세요.',
    'auth/network-request-failed': '네트워크 연결을 확인해 주세요.',
    'auth/web-storage-unsupported': '이 브라우저가 로그인 저장소(쿠키·스토리지)를 막고 있어요. Chrome·Safari에서 열거나, 시크릿 모드를 끄고 다시 시도해 주세요.',
    'auth/inapp-browser': '지금은 앱 안의 브라우저라 Google 로그인이 막혀요 · 오른쪽 위 메뉴의 다른 브라우저로 열기(Chrome·Safari)로 연 뒤 로그인해 주세요.',
    'auth/redirect-empty': '로그인 화면에서 돌아왔지만 로그인 결과를 받지 못했어요. 다시 시도하거나 Chrome·Safari에서 열어 주세요.',
    'auth/account-exists-with-different-credential': '같은 이메일이 다른 로그인 방법으로 가입돼 있어요. 그 방법으로 로그인해 주세요.',
    'auth/internal-error': '로그인 중 문제가 생겼어요. 잠시 뒤에 다시 시도해 주세요.',
    'no-firebase': 'Firebase 설정이 없어 로그인을 쓸 수 없어요. 설정에서 먼저 연결해 주세요.'
  };
  /** 오류 코드를 사용자에게 보여줄 한국어 문장으로 바꾼다 */
  Auth.errorText = function (err) {
    var code = '';
    if (err && typeof err === 'string') code = err;
    else if (err && err.code) code = String(err.code);
    if (MESSAGES[code]) return MESSAGES[code];
    if (/^auth\/api-key-not-valid/.test(code) || code === 'auth/invalid-api-key') {
      return 'Firebase 설정의 apiKey가 올바르지 않아요. 설정을 다시 확인해 주세요.';
    }
    var msg = err && (err.message || err.code) ? (err.message || err.code) : String(err || '로그인하지 못했어요.');
    return '로그인하지 못했어요: ' + msg;
  };
  Auth.REDIRECT_CODES = [
    'auth/popup-blocked',
    'auth/popup-blocked-by-browser',
    'auth/operation-not-supported-in-this-environment'
  ];
  /** 팝업 실패를 이동 로그인으로 넘겨야 하는지 (사용자가 창을 닫은 경우는 넘기지 않는다) */
  Auth.shouldRedirect = function (code) {
    return Auth.REDIRECT_CODES.indexOf(String(code || '')) >= 0;
  };

  /* ------------------------------------------------------- Firebase 로드 */
  function load() {
    if (auth) return Promise.resolve(auth);
    if (loading) return loading;
    var cfg = TL.Store && TL.Store.firebaseConfig && TL.Store.firebaseConfig();
    if (!cfg) return Promise.reject({ code: 'no-firebase' });
    loading = Promise.all([
      import(BASE + 'firebase-app.js'),
      import(BASE + 'firebase-auth.js')
    ]).then(function (mods) {
      appMod = mods[0];
      fbMod = mods[1];
      var app;
      // Firestore와 같은 앱(프로젝트별 이름)을 써서 설정을 바꾸면 새 프로젝트로 붙는다
      var appName = (TL.Store && TL.Store.fbAppName) ? TL.Store.fbAppName() : 'triplog';
      try { app = appMod.getApp(appName); } catch (e) { app = appMod.initializeApp(cfg, appName); }
      try { auth = fbMod.getAuth(app); }
      catch (e) { auth = fbMod.initializeAuth(app, { persistence: fbMod.browserLocalPersistence }); }
      try {
        if (fbMod.setPersistence && fbMod.browserLocalPersistence) {
          fbMod.setPersistence(auth, fbMod.browserLocalPersistence).catch(function () {});
        }
      } catch (e) {}
      fbMod.onAuthStateChanged(auth, function (u) { settled = true; setUser(u, { remember: true }); }, function (e) {
        settled = true;
        lastError = Auth.errorText(e); lastCode = (e && e.code) || '';
        emit();
      });
      return auth;
    }).catch(function (e) {
      loading = null;
      lastError = 'Firebase 로그인 모듈을 불러오지 못했어요. 네트워크를 확인해 주세요.';
      lastCode = (e && e.code) || '';
      emit();
      throw e;
    });
    return loading;
  }
  Auth.load = load;

  /* --------------------------------------------- v34: 이동 로그인 표시
     signInWithRedirect를 시작했다는 표시를 기기에 짧게 남긴다.
     · 돌아왔는데 getRedirectResult가 빈 값이면(인앱 브라우저·서드파티 스토리지 차단)
       조용히 아무 일 없던 것처럼 보이지 않고 이유를 알려 준다 */
  function markRedirect() {
    try {
      root.localStorage && root.localStorage.setItem(REDIRECT_KEY, String(Date.now()));
    } catch (e) {}
  }
  function readRedirect() {
    try {
      var v = Number((root.localStorage && root.localStorage.getItem(REDIRECT_KEY)) || 0);
      if (!v) return 0;
      if (Date.now() - v > 15 * 60 * 1000) { clearRedirect(); return 0; }   // 15분 지난 표시는 버린다
      return v;
    } catch (e) { return 0; }
  }
  function clearRedirect() {
    try { root.localStorage && root.localStorage.removeItem(REDIRECT_KEY); } catch (e) {}
  }
  Auth.markRedirect = markRedirect;
  Auth.redirectPending = function () { return !!readRedirect(); };
  /** 리다이렉트 복귀 처리: 로그인된 사용자가 없는데 나갔던 표시가 있으면 이유를 남긴다 */
  function afterRedirect(hadPending) {
    if (Auth.signedIn() || !hadPending) return false;
    clearRedirect();
    lastError = Auth.errorText('auth/redirect-empty');
    lastCode = 'auth/redirect-empty';
    emit();
    return true;
  }
  Auth.afterRedirect = afterRedirect;

  /* --------------------------------------------------- 실제 인증 공급자 */
  function firebaseProvider() {
    return {
      ready: function () { return load(); },
      google: function () {
        return load().then(function () {
          // v34: 앱 내장 브라우저는 Google 팝업을 열지 못한다 — 시도 전에 안내로 돌려보낸다
          if (Auth.inAppBrowser()) throw { code: 'auth/inapp-browser' };
          var p = new fbMod.GoogleAuthProvider();
          try { p.setCustomParameters({ prompt: 'select_account' }); } catch (e) {}
          return fbMod.signInWithPopup(auth, p).then(function (res) {
            if (res && res.user) setUser(res.user, { remember: true, fresh: true });
            return { method: 'popup', user: snapUser(res && res.user) };
          }).catch(function (e) {
            var code = (e && e.code) || '';
            if (Auth.REDIRECT_CODES.indexOf(code) >= 0) {
              // 팝업이 막힌 환경(모바일·보안 프로그램)은 페이지 이동 로그인으로 넘긴다
              markRedirect();
              return fbMod.signInWithRedirect(auth, p).then(function () {
                return { method: 'redirect', user: null };
              });
            }
            throw e;
          });
        });
      },
      googleRedirect: function () {
        // 팝업이 빈 화면으로 닫히는 PC를 위한 현재 창 로그인
        return load().then(function () {
          if (Auth.inAppBrowser()) throw { code: 'auth/inapp-browser' };
          var p = new fbMod.GoogleAuthProvider();
          try { p.setCustomParameters({ prompt: 'select_account' }); } catch (e) {}
          markRedirect();
          return fbMod.signInWithRedirect(auth, p).then(function () {
            return { method: 'redirect', user: null };
          });
        });
      },
      emailSignIn: function (email, pw) {
        return load().then(function () {
          return fbMod.signInWithEmailAndPassword(auth, email, pw).then(function (res) {
            if (res && res.user) setUser(res.user, { remember: true, fresh: true });
            return snapUser(res && res.user);
          });
        });
      },
      emailSignUp: function (email, pw, name) {
        return load().then(function () {
          return fbMod.createUserWithEmailAndPassword(auth, email, pw).then(function (res) {
            var u = res && res.user;
            if (u && name && fbMod.updateProfile) {
              return fbMod.updateProfile(u, { displayName: name }).catch(function () {}).then(function () {
                setUser(u, { remember: true, fresh: true });
                return snapUser(u);
              });
            }
            setUser(u, { remember: true, fresh: true });
            return snapUser(u);
          });
        });
      },
      resetPassword: function (email) {
        return load().then(function () {
          if (!fbMod.sendPasswordResetEmail) throw { code: 'auth/operation-not-allowed' };
          return fbMod.sendPasswordResetEmail(auth, email).then(function () { return true; });
        });
      },
      signOut: function () {
        if (!auth) { setUser(null); return Promise.resolve(true); }
        return fbMod.signOut(auth).then(function () { setUser(null); return true; });
      },
      redirectResult: function () {
        if (!auth || !fbMod.getRedirectResult) return Promise.resolve(null);
        return fbMod.getRedirectResult(auth).then(function (res) {
          clearRedirect();
          if (res && res.user) { setUser(res.user, { remember: true, fresh: true }); return snapUser(res.user); }
          return null;
        }).catch(function (e) {
          clearRedirect();
          lastError = Auth.errorText(e); lastCode = (e && e.code) || '';
          emit();
          return null;
        });
      }
    };
  }
  function api() { return provider || (provider = firebaseProvider()); }

  /* -------------------------------------------------------------- 공개 */
  /** 앱이 시작할 때 한 번. Firebase 설정이 없으면 아무 것도 하지 않는다. */
  Auth.init = function () {
    if (started) return Promise.resolve(Auth.signedIn());
    started = true;
    var cfg = TL.Store && TL.Store.firebaseConfig && TL.Store.firebaseConfig();
    if (!cfg) { emit(); return Promise.resolve(false); }
    var hadPending = Auth.redirectPending();
    return load().then(function () {
      return api().redirectResult ? api().redirectResult() : null;
    }).then(function () {
      /* v34: 리다이렉트로 나갔다 돌아왔는데 결과가 비어 있으면 이유를 남긴다
         (인앱 브라우저·서드파티 스토리지 차단에서 자주 난다 — 로그인 시트에 그대로 보인다) */
      afterRedirect(hadPending);
      settled = true;
      return Auth.signedIn();
    }).catch(function (e) {
      settled = true;
      lastError = Auth.errorText(e); lastCode = (e && e.code) || '';
      emit();
      return false;
    });
  };
  /** Firebase 설정을 새로 입력했을 때 다시 시도할 수 있게 초기화한다 */
  Auth.reset = function () {
    auth = null; fbMod = null; appMod = null; loading = null; started = false; provider = null;
  };

  Auth.signInGoogle = function () {
    busy = true; lastError = '';
    return Promise.resolve().then(function () { return api().google(); }).then(function (res) {
      busy = false;
      if (res && res.method === 'redirect') return { method: 'redirect', user: user };
      if (!user) return { method: 'popup', user: null };
      return { method: 'popup', user: user };
    }).catch(function (e) {
      busy = false;
      lastError = Auth.errorText(e); lastCode = (e && e.code) || '';
      emit();
      throw e;
    });
  };
  /** 팝업 없이 현재 창에서 Google 로그인 (PC 보안 프로그램·팝업 차단 대응) */
  Auth.signInGoogleRedirect = function () {
    busy = true; lastError = '';
    return Promise.resolve().then(function () {
      if (!api().googleRedirect) throw { code: 'auth/operation-not-supported-in-this-environment' };
      return api().googleRedirect();
    }).then(function (res) {
      busy = false;
      return { method: 'redirect', user: user, redirected: !!(res && res.method === 'redirect') };
    }).catch(function (e) {
      busy = false;
      lastError = Auth.errorText(e); lastCode = (e && e.code) || '';
      emit();
      throw e;
    });
  };
  Auth.signInEmail = function (email, pw) {
    busy = true; lastError = '';
    return Promise.resolve().then(function () { return api().emailSignIn(String(email || '').trim(), String(pw || '')); })
      .then(function (u) { busy = false; return u; })
      .catch(function (e) {
        busy = false;
        lastError = Auth.errorText(e); lastCode = (e && e.code) || '';
        emit();
        throw e;
      });
  };
  Auth.signUpEmail = function (email, pw, name) {
    busy = true; lastError = '';
    return Promise.resolve().then(function () { return api().emailSignUp(String(email || '').trim(), String(pw || ''), name || ''); })
      .then(function (u) { busy = false; return u; })
      .catch(function (e) {
        busy = false;
        lastError = Auth.errorText(e); lastCode = (e && e.code) || '';
        emit();
        throw e;
      });
  };
  Auth.resetPassword = function (email) {
    return Promise.resolve().then(function () { return api().resetPassword(String(email || '').trim()); })
      .catch(function (e) {
        lastError = Auth.errorText(e); lastCode = (e && e.code) || '';
        emit();
        throw e;
      });
  };
  Auth.signOut = function () {
    return Promise.resolve().then(function () { return api().signOut(); }).then(function () {
      setUser(null);
      return true;
    });
  };

  /* ------------------------------------------------------- 테스트 전용 */
  /** 가짜 인증 공급자 (quickjs 테스트·실브라우저 QA에서 실제 Firebase 없이 로그인 흐름을 검사) */
  Auth.setProvider = function (fake) { provider = fake || null; };
  Auth.testSignIn = function (u) { setUser(u || { uid: 'test-uid', displayName: '테스터', email: 'tester@example.com' }, { remember: false }); };
  Auth.testSignOut = function () { setUser(null); };
  Auth.testSetError = function (code) { lastCode = code || ''; lastError = Auth.errorText(code || ''); emit(); };
  Auth.testReset = function () {
    provider = null; auth = null; fbMod = null; appMod = null; loading = null; started = false;
    busy = false; lastError = ''; lastCode = ''; user = null; listeners = [];
    rawUser = null; signInAt = 0; tokenAt = 0; tokenPromise = null; tokenUid = '';
    settled = false;
    clearRedirect();
  };
})(typeof window !== 'undefined' ? window : globalThis);
