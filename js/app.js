/**
 * 強心法 之 強攻初一上考 by YK CHO — 主程式控制器
 */
(function () {
  const state = {
    view: "home", // home | student_login | guest_login | teacher_gate | student_hub | study_tools | lesson_modes | quiz | quiz_summary | teacher_dash
    user: null,   // { role: 'student'|'guest'|'super_admin'|'teacher', name, email, year, className, classNo }
    hubTab: "lessons", // lessons | leaderboard | honors | history
    lbScope: "all",    // all | blitz60 | lesson | class | growth | exam
    lbLessonId: "chabuduo",
    currentLessonId: null,
    studyTab: "structure", // structure | concept | analysis | vocab
    vocabFlashMode: false,
    flippedCards: new Set(),

    // Quiz session state
    quiz: null,

    // Teacher dashboard state
    teacherTab: "records", // records | leaderboard | honors | students | teachers | settings
    teacherLbScope: "all", // all | blitz60 | lesson | class | growth | exam
    teacherLbLessonId: "chabuduo",
    teacherLbClass: "all",
    teacherHonorsClass: "all",
    teacherHonorsQuery: "",
    selectedRecordIds: new Set(),
    filters: { role: "all", year: "all", className: "all", lessonId: "all", suspicious: "all", query: "" }
  };

  let timerInterval = null;
  let blitzReadTimer = null;
  let blitzStepTimer = null;
  let speechRec = null;
  let isRecording = false;
  let speechLang = "zh-HK";

  const root = document.getElementById("appRoot");
  const topBar = document.getElementById("topBar");
  const userBadge = document.getElementById("userBadge");
  const topSyncBtn = document.getElementById("topSyncBtn");
  const topHomeBtn = document.getElementById("topHomeBtn");
  const topBrandBtn = document.getElementById("topBrandBtn");

  // ---- 護榜規則與異常紀錄分析共用工具（與後端 google_apps_script.gs 同步） ----
  function normModeKey(modeLabel) {
    return String(modeLabel || "")
      .replace(/（逾時交卷）|（三面軍令耗盡）|（護榜無效）|（溫習模式）/g, "")
      .trim();
  }

  function getModeWeight(lessonId, modeLabel) {
    if (lessonId === "cross_exam") return 1.8;
    const ml = String(modeLabel || "");
    if (/短答|長答|創意|語譯短答|綜合|全套|快速/.test(ml)) return 1.5;
    if (/填充|填表|配對|排序/.test(ml)) return 1.3;
    return 1.0;
  }

  function isBlitzRecordValid(r) {
    if (!r || r.lessonId !== "blitz60") return false;
    const answeredCount = Number(r.maxScore || 0) > 0 ? Math.round(Number(r.maxScore) / 10) : 0;
    const correctEst = Math.round((Number(r.percentage || 0) / 100) * answeredCount);
    if (Number(r.percentage || 0) < 70) return false;
    if (!(correctEst >= 3 || Number(r.score || 0) >= 30)) return false;
    if (Number(r.score || 0) > 250) return false;
    if (answeredCount >= 6 && Number(r.durationSec || 0) > 0 && (Number(r.durationSec) / answeredCount) < 1.2) return false;
    return true;
  }

  function enrichAdminRecords(records) {
    const list = (records || []).map(r => Object.assign({}, r));
    const chrono = list.slice().sort((a, b) => String(a.isoTime || a.timestamp || "").localeCompare(String(b.isoTime || b.timestamp || "")));
    const dailySeqMap = {};
    const seqById = {};
    chrono.forEach(r => {
      if (r.role === "student" && r.lessonId !== "blitz60") {
        const dayKey = String(r.isoTime || "").slice(0, 10) || String(r.timestamp || "").slice(0, 10);
        const cn = String(r.className || "").toUpperCase();
        const cno = String(r.classNo || "").replace(/^0+/, "") || "0";
        const k = `${r.year}_${cn}_${cno}|${dayKey}|${r.lessonId}|${normModeKey(r.modeLabel)}`;
        dailySeqMap[k] = (dailySeqMap[k] || 0) + 1;
        seqById[r.id] = dailySeqMap[k];
      }
    });

    return list.map(r => {
      const reasons = [];
      const seq = seqById[r.id] || 0;
      if (r.lessonId === "blitz60") {
        const answeredEst = Number(r.maxScore || 0) > 0 ? Math.round(Number(r.maxScore) / 10) : 0;
        if (Number(r.percentage || 0) < 70) reasons.push("快答準確率低於70%");
        if (answeredEst >= 6 && Number(r.durationSec || 0) > 0 && (Number(r.durationSec) / answeredEst) < 1.2) {
          reasons.push("平均每題低於1.2秒");
        }
        if (Number(r.score || 0) > 250) reasons.push("60秒分數異常偏高(>250分)");
      } else {
        if (Number(r.percentage || 0) < 50) reasons.push("準確率低於50%有效門檻");
        const qEst = Array.isArray(r.details) && r.details.length > 0 ? r.details.length : Math.max(1, Math.round(Number(r.maxScore || 0) / 3));
        if (qEst >= 3 && Number(r.durationSec || 0) > 0 && (Number(r.durationSec) / qEst) < 1.5) {
          reasons.push("疑似盲撳(平均每題<1.5秒)");
        }
        if (seq > 2) {
          reasons.push(`同日同項重複第${seq}次(溫習模式不重複加分)`);
        }
      }
      const computedReason = reasons.join("；");
      return Object.assign({}, r, {
        dailyModeSeq: seq,
        isSuspicious: reasons.length > 0 || !!r.isSuspicious,
        suspiciousReason: computedReason || r.suspiciousReason || ""
      });
    });
  }

  // ---- 工具函式 ----
  function esc(str) {
    return String(str === undefined || str === null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function showToast(msg) {
    const t = document.getElementById("toast");
    t.textContent = msg;
    t.classList.remove("hidden");
    clearTimeout(t._timer);
    t._timer = setTimeout(() => t.classList.add("hidden"), 2800);
  }

  function showModal({ icon = "⚠️", title, bodyHtml, actions }) {
    const overlay = document.getElementById("modalOverlay");
    document.getElementById("modalIcon").textContent = icon;
    document.getElementById("modalTitle").textContent = title;
    document.getElementById("modalBody").innerHTML = bodyHtml;
    const actEl = document.getElementById("modalActions");
    actEl.innerHTML = "";
    actions.forEach(a => {
      const btn = document.createElement("button");
      btn.className = a.className || "btn btn-soft";
      btn.textContent = a.label;
      btn.onclick = () => {
        if (a.close !== false) closeModal();
        if (a.onClick) a.onClick();
      };
      actEl.appendChild(btn);
    });
    overlay.classList.remove("hidden");
  }

  function closeModal() {
    document.getElementById("modalOverlay").classList.add("hidden");
  }

  function stopTimersAndSpeech() {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
    if (blitzReadTimer) {
      clearTimeout(blitzReadTimer);
      blitzReadTimer = null;
    }
    if (blitzStepTimer) {
      clearTimeout(blitzStepTimer);
      blitzStepTimer = null;
    }
    if (speechRec && isRecording) {
      try { speechRec.stop(); } catch (e) {}
      isRecording = false;
    }
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  }

  function getLessonById(id) {
    return window.APP_CONFIG.lessons.find(l => l.id === id) || null;
  }

  function navigate(view) {
    stopTimersAndSpeech();
    state.view = view;
    window.scrollTo({ top: 0, behavior: "smooth" });
    render();
  }

  function confirmExitQuiz(targetAction) {
    showModal({
      icon: "🛑",
      title: "確定要退回前頁嗎？",
      bodyHtml: "<p style='text-align:center;margin:0;'>你正在進行練習／小測，現在退出將不會儲存本次未完成的作答進度。</p>",
      actions: [
        {
          label: "確認退出",
          className: "btn btn-cinnabar",
          onClick: () => {
            state.quiz = null;
            targetAction();
          }
        },
        {
          label: "繼續",
          className: "btn btn-primary"
        }
      ]
    });
  }

  // ---- 頂部導覽列事件 ----
  topHomeBtn.onclick = () => {
    const doLogout = () => {
      window.STORAGE.clearSession();
      state.user = null;
      navigate("home");
    };
    if (state.view === "quiz" && state.quiz && !state.quiz.finished) {
      confirmExitQuiz(doLogout);
    } else {
      doLogout();
    }
  };

  topBrandBtn.onclick = () => {
    if (!state.user) {
      navigate("home");
      return;
    }
    if (state.view === "quiz" && state.quiz && !state.quiz.finished) {
      confirmExitQuiz(() => navigate("student_hub"));
    } else if (state.user.role === "student" || state.user.role === "guest") {
      navigate("student_hub");
    } else {
      navigate("teacher_dash");
    }
  };

  topSyncBtn.onclick = async () => {
    showToast("正在重新整理雲端資料…");
    let res;
    if (state.user && (state.user.role === "super_admin" || state.user.role === "teacher")) {
      res = await window.STORAGE.fetchAdminData();
    } else {
      res = await window.STORAGE.fetchLeaderboards();
    }
    if (res && res.ok) {
      showToast("✅ 已更新最新去識別化排行榜與雲端資料！");
      render();
    } else {
      showToast("同步提示：" + ((res && res.error) || "請稍後再試"));
    }
  };

  function updateTopBar() {
    if (state.view === "home") {
      topBar.classList.add("hidden");
      return;
    }
    topBar.classList.remove("hidden");
    const hasCloud = !!window.STORAGE.getSettings().cloudApiUrl;
    topSyncBtn.classList.toggle("hidden", !hasCloud);

    if (!state.user) {
      userBadge.textContent = "請選擇登入身份";
    } else if (state.user.role === "student") {
      userBadge.textContent = `🎓 ${state.user.className} ${state.user.displayName || state.user.maskedName}`;
    } else if (state.user.role === "guest") {
      userBadge.textContent = "🧭 訪客試玩模式";
    } else if (state.user.role === "super_admin") {
      userBadge.textContent = "👑 超級管理員 YK CHO";
    } else if (state.user.role === "teacher") {
      userBadge.textContent = `👩‍🏫 ${state.user.name}`;
    }
  }

  // =========================================================================
  // 第 1 層：首頁（書法「強」字徽章 + 仿中史雙大主卡「學生／訪客」+ 下方縮小「老師管理後台」）
  // =========================================================================
  function renderHome() {
    root.innerHTML = `
      <div class="home-wrap">
        <section class="home-hero">
          <div class="seal-large-calligraphy"><img src="./icons/crest-qiang-gold.png?v=2" alt="強" /></div>
          <h1 class="home-title">強心法 <span class="accent">之</span> 強攻初一上考</h1>
          <div class="home-author">by YK CHO</div>

          <div class="home-intro">
            <p><strong>🎯 設立目的：</strong>協助香港中一同學以遊戲化方式輕鬆溫習上學期期考五篇指定篇章——《一件小事》、《陳太丘與友期行》、《差不多先生傳》、《岳飛之少年時代》及《背影》，全面掌握字詞解釋、文言句譯、內容分析與寫作手法。</p>
            <p><strong>🧭 使用方法：</strong>先點擊下方「學生登入」或「訪客試玩」進入；同學可先閱覽「文章結構圖、概念圖、內容分析圖、字詞表單」溫習，再挑選不同題型遊戲、挑戰「⚡ 60 秒跨課限時挑戰」或「30 分鐘 100 分跨課綜合小測」，逐題即時批改、累積積分登榜！</p>
          </div>

          <div class="role-grid-two">
            <button class="role-card student-card" id="btnRoleStudent">
              <span class="role-emoji">🎓</span>
              <h2 class="role-name">學生登入</h2>
              <p class="role-desc">選年份、班別與班號（私隱遮罩保護）＋輸入 5 位密碼<br/>解鎖完整題庫・自訂榜單暱稱・儲徽章領榮譽狀</p>
              <span class="role-cta-pill">進入強攻殿堂 ➔</span>
            </button>

            <button class="role-card guest-card" id="btnRoleGuest">
              <span class="role-emoji">🧭</span>
              <h2 class="role-name">訪客試玩</h2>
              <p class="role-desc">免填個人資料・一鍵即時體驗<br/>體驗溫習工具、精選示範題、預覽榮譽狀與徽章（不入榜）</p>
              <span class="role-cta-pill">立即免費體驗 ➔</span>
            </button>
          </div>

          <div class="home-teacher-footer">
            <button id="btnRoleTeacher" class="btn-teacher-subtle">🔐 老師管理後台</button>
          </div>
        </section>
      </div>
    `;

    document.getElementById("btnRoleStudent").onclick = () => navigate("student_login");
    document.getElementById("btnRoleTeacher").onclick = () => navigate("teacher_gate");
    document.getElementById("btnRoleGuest").onclick = () => {
      window.STORAGE.clearSession();
      state.user = {
        role: "guest",
        name: "訪客",
        maskedName: "訪客",
        displayName: "訪客",
        nickname: "",
        anonId: "guest",
        email: "",
        year: "訪客",
        className: "訪客",
        classNo: "-"
      };
      state.hubTab = "lessons";
      window.STORAGE.fetchLeaderboards().then(() => { if (state.view === "student_hub") render(); });
      showToast("歡迎進入訪客試玩模式！已載入精選示範題與完整溫習工具。");
      navigate("student_hub");
    };
  }

  // =========================================================================
  // 🏷️ 學生自訂排行榜暱稱彈窗（全級排行榜只顯示自訂暱稱或遮罩名，全面保障私隱）
  // =========================================================================
  function openNicknameModal(isFirstTime) {
    if (!state.user || state.user.role !== "student") return;
    const curNick = state.user.nickname || "";
    showModal({
      icon: "🏷️",
      title: isFirstTime ? "設定你的排行榜專屬暱稱" : "修改我的排行榜暱稱",
      bodyHtml: `
        <p style="font-size:13.5px;color:var(--ink-muted);margin:0 0 10px;line-height:1.55;">
          為保障同學私隱，公開排行榜<strong>不會顯示全名及電郵</strong>，只顯示你自訂的暱稱（未設定者顯示遮罩名 <strong>${esc(state.user.maskedName)}</strong>）及班別。請輸入文明、易認的暱稱（最多 12 字）：
        </p>
        <input id="nickModalInput" type="text" maxlength="12" class="form-input" placeholder="例如：強心小飛俠 / Eric" value="${esc(curNick)}" />
      `,
      actions: [
        { label: isFirstTime ? "暫時用遮罩名" : "取消", className: "btn btn-soft" },
        {
          label: "儲存暱稱 ✓",
          className: "btn btn-primary",
          close: false,
          onClick: async () => {
            const val = (document.getElementById("nickModalInput").value || "").trim();
            const res = await window.STORAGE.updateNickname(val);
            if (res && res.ok) {
              state.user.nickname = res.nickname || "";
              state.user.displayName = res.displayName || state.user.maskedName;
              closeModal();
              showToast(res.nickname ? `✅ 排行榜暱稱已更新為「${res.nickname}」！` : "已回復使用遮罩名顯示。");
              render();
            } else {
              showToast("❌ 更新失敗：" + ((res && res.error) || "請稍後重試"));
            }
          }
        }
      ]
    });
  }

  // =========================================================================
  // 第 2 層（學生）：後端遮罩查名 + 後端核對 5 位密碼（10 分鐘限頻 10 次）+ 6 小時 Token 載入題庫
  // =========================================================================
  function renderStudentLogin() {
    const meta = window.STORAGE.getPublicMeta();
    const years = meta.years && meta.years.length ? meta.years : ["26-27"];
    const classes = meta.classes && meta.classes.length ? meta.classes : ["1H", "1M", "1S", "1T"];

    root.innerHTML = `
      <div class="card card-narrow">
        <div class="section-header">
          <div>
            <h2 class="page-title">🎓 學生登入</h2>
            <p class="page-subtitle">為保障私隱，查名時只顯示遮罩名；核對 5 位數字密碼後即發放 6 小時安全通行證並載入完整題庫。</p>
          </div>
          <button class="btn btn-soft btn-sm" id="btnBackHome">← 返回首頁</button>
        </div>

        <div class="form-row-3">
          <div class="form-group">
            <label class="form-label" for="stuYear">就讀年份</label>
            <select id="stuYear" class="form-select">
              ${years.map(y => `<option value="${esc(y)}">${esc(y)}</option>`).join("")}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="stuClass">班別</label>
            <select id="stuClass" class="form-select">
              ${classes.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join("")}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="stuNo">班號</label>
            <input id="stuNo" type="number" min="1" max="60" class="form-input" placeholder="例如：1" />
          </div>
        </div>

        <div id="stuPreview" class="student-preview-box">
          <span>👤 請輸入班號以核實你的遮罩姓名</span>
        </div>

        <div id="stuPwdWrap" class="form-group hidden" style="background:#faf8f2;border:1.5px solid var(--border);border-radius:12px;padding:14px;margin-bottom:14px;">
          <label class="form-label" for="stuPwd" style="margin-bottom:6px;">🔐 個人登入密碼（5 位數字）</label>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <div style="position:relative;flex:1;min-width:170px;display:flex;gap:6px;">
              <input id="stuPwd" type="password" inputmode="numeric" maxlength="5" autocomplete="off" class="form-input" placeholder="輸入 5 位數字密碼" style="letter-spacing:0.15em;font-weight:700;" />
              <button type="button" id="btnToggleStuPwd" class="btn btn-soft btn-sm" title="顯示／隱藏密碼" style="flex-shrink:0;">👁️</button>
            </div>
            <div style="flex:1.3;min-width:200px;font-size:12.5px;color:var(--ink-muted);line-height:1.45;">
              💡 <strong>密碼提示：</strong>學校電郵入學年份（如 <code>2026</code>）之後的 <strong>5 個數字</strong><br/>（例如 <code>s202612345@...</code> 密碼為 <code>12345</code>）
            </div>
          </div>
          <div id="stuPwdMsg" style="font-size:13px;font-weight:700;margin-top:8px;min-height:18px;"></div>
        </div>

        <button id="btnStuEnter" class="btn btn-primary btn-block" disabled>安全驗證並載入完整題庫 ➔</button>
      </div>
    `;

    const yearEl = document.getElementById("stuYear");
    const classEl = document.getElementById("stuClass");
    const noEl = document.getElementById("stuNo");
    const previewEl = document.getElementById("stuPreview");
    const pwdWrap = document.getElementById("stuPwdWrap");
    const pwdEl = document.getElementById("stuPwd");
    const pwdMsg = document.getElementById("stuPwdMsg");
    const togglePwdBtn = document.getElementById("btnToggleStuPwd");
    const enterBtn = document.getElementById("btnStuEnter");

    let lookupTimer = null;
    let foundMasked = "";

    function triggerLookup() {
      clearTimeout(lookupTimer);
      const y = yearEl.value;
      const c = classEl.value;
      const n = noEl.value.trim();
      pwdEl.value = "";
      pwdMsg.textContent = "";
      foundMasked = "";
      enterBtn.disabled = true;

      if (!n) {
        previewEl.className = "student-preview-box";
        previewEl.innerHTML = "<span>👤 請輸入班號以核實你的遮罩姓名</span>";
        pwdWrap.classList.add("hidden");
        return;
      }
      previewEl.className = "student-preview-box";
      previewEl.innerHTML = "<span>🔍 正在安全核對名單…</span>";

      lookupTimer = setTimeout(async () => {
        const res = await window.STORAGE.lookupStudent(y, c, n);
        if (res && res.ok) {
          foundMasked = res.maskedName;
          previewEl.className = "student-preview-box found";
          previewEl.innerHTML = `<span>✅ 已找到紀錄（私隱遮罩）：<strong>${esc(res.maskedName)}</strong>（${esc(y)} ${esc(c)} ${esc(n)}號）— 請輸入 5 位密碼</span>`;
          pwdWrap.classList.remove("hidden");
          enterBtn.disabled = pwdEl.value.trim().length < 5;
        } else {
          previewEl.className = "student-preview-box not-found";
          previewEl.innerHTML = `<span>❌ ${esc((res && res.error) || "找不到該學生紀錄，請核對班別與班號。")}</span>`;
          pwdWrap.classList.add("hidden");
        }
      }, 280);
    }

    yearEl.onchange = triggerLookup;
    classEl.onchange = triggerLookup;
    noEl.oninput = triggerLookup;
    noEl.onkeydown = (e) => { if (e.key === "Enter" && foundMasked) pwdEl.focus(); };
    pwdEl.oninput = () => {
      pwdMsg.textContent = "";
      enterBtn.disabled = !foundMasked || pwdEl.value.trim().length < 5;
    };
    togglePwdBtn.onclick = () => {
      const isPwd = pwdEl.type === "password";
      pwdEl.type = isPwd ? "text" : "password";
      togglePwdBtn.textContent = isPwd ? "🙈" : "👁️";
    };
    document.getElementById("btnBackHome").onclick = () => navigate("home");

    async function doLogin() {
      const y = yearEl.value;
      const c = classEl.value;
      const n = noEl.value.trim();
      const pin5 = pwdEl.value.trim();
      if (!foundMasked || pin5.length < 5) return;
      enterBtn.disabled = true;
      enterBtn.textContent = "🔐 正在後端核對密碼並載入題庫…";
      pwdMsg.textContent = "";

      const res = await window.STORAGE.studentLogin(y, c, n, pin5);
      if (res && res.ok) {
        state.user = res.user;
        state.hubTab = "lessons";
        showToast(`🎉 歡迎回來，${res.user.displayName}！完整題庫已安全載入。`);
        navigate("student_hub");
        if (!res.user.nickname) {
          setTimeout(() => openNicknameModal(true), 350);
        }
      } else {
        pwdMsg.style.color = "var(--cinnabar)";
        pwdMsg.textContent = "❌ " + ((res && res.error) || "登入驗證失敗，請重試。");
        enterBtn.disabled = false;
        enterBtn.textContent = "安全驗證並載入完整題庫 ➔";
      }
    }

    enterBtn.onclick = doLogin;
    pwdEl.onkeydown = (e) => { if (e.key === "Enter" && !enterBtn.disabled) doLogin(); };
    setTimeout(() => noEl.focus(), 60);
  }

  function renderGuestLogin() {
    navigate("home");
  }

  // =========================================================================
  // 第 2 層（老師）：超級管理員（後端強制密碼） vs 一般老師（後端電郵核對）
  // =========================================================================
  function renderTeacherGate() {
    root.innerHTML = `
      <div class="card card-narrow" style="max-width:680px;">
        <div class="section-header">
          <div>
            <h2 class="page-title">🔐 老師管理專區</h2>
            <p class="page-subtitle">所有密碼與老師名單均鎖於 Google Apps Script 後端核對（前端零明文）。</p>
          </div>
          <button class="btn btn-soft btn-sm" id="btnBackHome">← 返回首頁</button>
        </div>

        <div class="form-row-2" style="gap:16px;">
          <div class="role-card teacher-card" style="text-align:left;cursor:default;">
            <span class="role-emoji">👑</span>
            <h3 class="role-name">超級管理員</h3>
            <p class="role-desc" style="margin-bottom:10px;">檢視全級成績、標記／刪除異常紀錄、清除不當暱稱、管理學生及一般老師名單。</p>
            <div class="form-group" style="margin-bottom:8px;">
              <input id="adminPinInput" type="password" class="form-input" placeholder="輸入超級管理員密碼" style="padding:8px 10px;font-size:14px;" />
            </div>
            <button id="btnSuperAdmin" class="btn btn-cinnabar btn-sm btn-block">安全驗證進入後台 ➔</button>
          </div>

          <div class="role-card student-card" style="text-align:left;cursor:default;">
            <span class="role-emoji">📋</span>
            <h3 class="role-name">一般老師（Viewer）</h3>
            <p class="role-desc" style="margin-bottom:10px;">經超級管理員登記電郵後，即可檢視全級成績、管理不當暱稱、刪除異常紀錄及新增學生。</p>
            <div class="form-group" style="margin-bottom:8px;">
              <input id="teacherEmailInput" type="email" class="form-input" placeholder="輸入已登記的老師電郵" style="padding:8px 10px;font-size:14px;" />
            </div>
            <button id="btnGeneralTeacher" class="btn btn-primary btn-sm btn-block">一般老師登入 ➔</button>
          </div>
        </div>
      </div>
    `;

    document.getElementById("btnBackHome").onclick = () => navigate("home");

    const doAdminLogin = async () => {
      const pin = document.getElementById("adminPinInput").value.trim();
      if (!pin) return showToast("請輸入超級管理員密碼！");
      const btn = document.getElementById("btnSuperAdmin");
      btn.disabled = true;
      btn.textContent = "🔐 後端核對密碼中…";
      const res = await window.STORAGE.adminLogin(pin);
      if (res && res.ok) {
        state.user = res.user;
        state.teacherTab = "records";
        showToast("✅ 歡迎超級管理員登入！");
        navigate("teacher_dash");
      } else {
        showToast("❌ " + ((res && res.error) || "管理員密碼錯誤！"));
        btn.disabled = false;
        btn.textContent = "安全驗證進入後台 ➔";
      }
    };
    document.getElementById("btnSuperAdmin").onclick = doAdminLogin;
    document.getElementById("adminPinInput").onkeydown = (e) => { if (e.key === "Enter") doAdminLogin(); };

    document.getElementById("btnGeneralTeacher").onclick = async () => {
      const email = document.getElementById("teacherEmailInput").value.trim().toLowerCase();
      if (!email) return showToast("請先輸入你已登記的電郵地址！");
      const btn = document.getElementById("btnGeneralTeacher");
      btn.disabled = true;
      btn.textContent = "🔐 後端核對電郵中…";
      const res = await window.STORAGE.teacherLogin(email);
      if (res && res.ok) {
        state.user = res.user;
        state.teacherTab = "records";
        showToast(`歡迎 ${res.user.name} 進入老師檢視介面！`);
        navigate("teacher_dash");
      } else {
        showToast("❌ " + ((res && res.error) || "此電郵尚未登記！"));
        btn.disabled = false;
        btn.textContent = "一般老師登入 ➔";
      }
    };
  }

  // =========================================================================
  // 第 2 層（學生／訪客大廳）：五課選單 + 30分鐘100分跨課綜合小測 + 榮譽榜 + 個人紀錄
  // =========================================================================
  function renderStudentHub() {
    const isGuest = state.user.role === "guest";
    const myRecords = isGuest ? [] : window.STORAGE.getMyRecords();
    const lbs = window.STORAGE.getLeaderboards() || {};
    const lb = Array.isArray(lbs.all) ? lbs.all : [];
    const myKey = isGuest ? "guest" : (state.user.anonId || `${state.user.year}_${state.user.className}_${state.user.classNo}`);
    const myRankIdx = isGuest ? -1 : lb.findIndex(x => x.anonId === myKey);
    const myXp = myRankIdx >= 0 ? lb[myRankIdx].xp : 0;
    const blitzTodayCount = isGuest ? 0 : window.STORAGE.getBlitzTodayCount();
    const allEquipped = window.STORAGE.getAllEquippedBadges ? window.STORAGE.getAllEquippedBadges() : {};
    const myEquippedId = allEquipped[myKey] || "";
    const myEquippedBadge = myEquippedId && window.HONORS_ENGINE ? window.HONORS_ENGINE.getBadgeById(myEquippedId) : null;
    const honorsData = window.HONORS_ENGINE ? window.HONORS_ENGINE.evaluateHonors(myRecords, myXp) : null;
    const renderWornBadge = (userKey) => {
      const bid = allEquipped[userKey];
      const b = bid && window.HONORS_ENGINE ? window.HONORS_ENGINE.getBadgeById(bid) : null;
      return b ? `<span class="worn-badge-pill">${b.icon} ${esc(b.name)}</span>` : "";
    };

    // 「追趕前一名」個人目標提示
    let chaseBannerHtml = "";
    if (state.user.role === "student") {
      if (myRankIdx > 0) {
        const ahead = lb[myRankIdx - 1];
        const diff = Math.max(1, ahead.xp - myXp + 1);
        chaseBannerHtml = `
          <div class="chase-banner">
            <span>🎯 <strong>下一個目標：</strong>你目前總分排第 <strong>${myRankIdx + 1}</strong> 名，距離上一名只差 <strong>${diff} 積分</strong>！多玩一局或挑戰「60秒限時賽」就能超越！</span>
            <button class="btn btn-sm btn-cinnabar" id="btnChaseBlitz">⚡ 馬上衝分</button>
          </div>
        `;
      } else if (myRankIdx === 0 && lb.length > 0) {
        chaseBannerHtml = `
          <div class="chase-banner">
            <span>👑 <strong>恭喜你暫列總積分殿堂榜首！</strong>不妨挑戰「60秒限時榜」或為 <strong>${esc(state.user.className)}</strong> 班在班際榜搶分，亦可以到「徽章與榮譽狀」下載老師印記榮譽狀！</span>
            <button class="btn btn-sm btn-primary" id="btnChaseHonors">🎖️ 查看榮譽狀</button>
          </div>
        `;
      } else {
        chaseBannerHtml = `
          <div class="chase-banner">
            <span>🚀 <strong>準備好登榜未？</strong>完成任何一場練習或 60 秒限時挑戰，即可上榜並解鎖你的第一枚徽章！</span>
            <button class="btn btn-sm btn-cinnabar" id="btnChaseBlitz">⚡ 60秒試身手</button>
          </div>
        `;
      }
    }

    let tabBody = "";

    if (state.hubTab === "lessons") {
      tabBody = `
        <div class="challenge-banners">
          <div class="blitz-banner">
            <div>
              <h2>⚡ 60 秒跨課限時挑戰（獨立計榜・護榜版）</h2>
              <p>三面軍令（❤️❤️❤️ 錯 3 題即收兵）＋ 0.8 秒讀題保護 ＋ 答錯扣 3 秒鎖 2.5 秒！準確率 ≥ 70% 且答對 ≥ 3 題即入「60 秒限時榜」（獨立排名，不重複灌水入總積分殿堂榜）。</p>
              <div class="exam-pill-row">
                <span class="exam-pill">❤️❤️❤️ 三面軍令</span>
                <span class="exam-pill">🛡️ ≥70% 有效入榜</span>
                <span class="exam-pill">⚡ 專屬 60 秒單次最高榜</span>
              </div>
            </div>
            <button id="btnStartBlitz60" class="btn btn-cinnabar" style="padding:12px 20px;font-size:15px;box-shadow:0 6px 16px rgba(0,0,0,0.25);background:#f59e0b;color:#1f2937;">⚡ 立即開始 60 秒挑戰 ➔</button>
          </div>

          <div class="exam-banner">
            <div>
              <h2>🔥 跨課綜合小測（100 分模擬考）</h2>
              <p>隨機抽題覆蓋全部五篇指定篇章，每次題序與選項皆重新洗牌，全面檢測期考應試實力！</p>
              <div class="exam-pill-row">
                <span class="exam-pill">⏱️ 30 分鐘</span>
                <span class="exam-pill">💯 滿分 100 分</span>
                <span class="exam-pill">🎲 隨機組卷</span>
              </div>
            </div>
            <button id="btnStartCrossExam" class="btn btn-cinnabar" style="padding:12px 20px;font-size:15px;box-shadow:0 6px 16px rgba(0,0,0,0.22);">立即挑戰 100 分小測 ➔</button>
          </div>
        </div>

        <h3 style="margin:0 0 12px;font-family:'Noto Serif TC',serif;color:var(--primary-dark);">📚 選擇指定篇章（先溫習工具，再遊戲闖關）</h3>
        <div class="lessons-grid">
          ${window.APP_CONFIG.lessons.map(lesson => `
            <div class="lesson-card">
              <div>
                <div class="lesson-top">
                  <span class="tag" style="background:${lesson.badgeColor}18;color:${lesson.badgeColor};">${esc(lesson.unit)}・${esc(lesson.type)}</span>
                  <span class="lesson-icon">${lesson.icon}</span>
                </div>
                <h3 class="lesson-title">《${esc(lesson.title)}》</h3>
                <p class="lesson-author">作者：${esc(lesson.author)}</p>
                <p class="lesson-theme">${esc(lesson.theme)}</p>
              </div>
              <div class="lesson-actions">
                <button class="btn btn-outline btn-sm btn-study" data-id="${lesson.id}">📖 溫習工具</button>
                <button class="btn btn-primary btn-sm btn-practice" data-id="${lesson.id}">🎮 開始練習</button>
              </div>
            </div>
          `).join("")}
        </div>
      `;
    } else if (state.hubTab === "leaderboard") {
      const lbMeta = {
        all: { title: "👑 總積分榜（殿堂榜）", sub: "同篇同模式每日計首 2 次有效成績（第 3 次起自動為溫習模式不重複加分）；按題型難度加權（選擇 1×・填充配對 1.3×・短長答 1.5×・模擬考 1.8×），60 秒快答獨立分榜！" },
        blitz60: { title: "⚡ 60 秒跨課限時挑戰榜", sub: "以「單次最高分」獨立排名（須準確率 ≥ 70%、答對 ≥ 3 題且符合護榜上限），不重複計入總積分殿堂榜！" },
        lesson: { title: "📚 單篇專項榮譽榜", sub: "按個別篇章「單次最佳準確率及最高分」排名，每篇都有專屬狀元！" },
        class: { title: "🏫 班際榮譽榜", sub: "以全班平均積分及參與率排名，為自己班級合力搶分！" },
        growth: { title: "🌱 毅力與進步之星榜", sub: "表揚累計溫習天數、多元篇章練習與進步幅度（同篇同模式每日最多計 2 次有效練習），肯紮實努力就上榜！" },
        exam: { title: "🔥 100 分跨課小測榜", sub: "以 100 分期考實戰模擬考之個人最高得分排名。" }
      };
      const curMeta = lbMeta[state.lbScope] || lbMeta.all;

      let lbRowsHtml = "";
      if (state.lbScope === "class") {
        const classList = Array.isArray(lbs.classes) ? lbs.classes : [];
        const maxAvg = classList.length ? Math.max(1, classList[0].avgClassXp) : 1;
        lbRowsHtml = classList.length === 0
          ? `<p style="text-align:center;color:var(--ink-muted);padding:24px 0;">暫時未有班際紀錄，快為你的班級拿下第一分！🏫</p>`
          : classList.map((c, i) => {
              const medal = i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : `#${i + 1}`;
              const isMyClass = state.user.role === "student" && String(state.user.className || "").toUpperCase() === c.className;
              const barW = Math.max(6, Math.round((c.avgClassXp / maxAvg) * 100));
              return `
                <div class="class-rank-card ${isMyClass ? "my-class" : ""}">
                  <div class="class-rank-top">
                    <div style="display:flex;align-items:center;gap:10px;">
                      <span style="font-size:22px;">${medal}</span>
                      <div>
                        <strong style="font-size:18px;color:var(--primary-dark);">${esc(c.className)} 班 ${isMyClass ? "<span class='tag'>我的班</span>" : ""}</strong>
                        <div style="font-size:12.5px;color:var(--ink-muted);">參與人數：${c.activeStudents} / ${c.totalStudents} 人（${c.participationPct}%） ・ 總練習 ${c.totalAttempts} 次</div>
                      </div>
                    </div>
                    <div style="text-align:right;">
                      <div style="font-size:20px;font-weight:900;color:var(--cinnabar);">班均 ${c.avgClassXp} 分</div>
                      <div style="font-size:12px;color:var(--ink-muted);">全班總積分 ${c.totalXp} 分</div>
                    </div>
                  </div>
                  <div class="class-bar-track"><div class="class-bar-fill" style="width:${barW}%;"></div></div>
                  <div style="font-size:12.5px;color:var(--ink-muted);">
                    ${c.topStudent ? `🌟 班內領軍：<strong>${esc(c.topStudent.displayName)}</strong>（${c.topStudent.xp} 分） ・ 參與同學平均準確率 ${c.avgActivePct}%` : "尚未有同學完成練習，快成為首位開分代表！"}
                  </div>
                </div>
              `;
            }).join("");
      } else if (state.lbScope === "blitz60") {
        const list = Array.isArray(lbs.blitz60) ? lbs.blitz60 : [];
        lbRowsHtml = list.length === 0
          ? `<div style="text-align:center;padding:24px 0;"><p style="color:var(--ink-muted);margin-bottom:12px;">暫時未有同學完成 60 秒跨課限時挑戰，成為第一位榜首吧！⚡</p><button class="btn btn-cinnabar btn-sm" id="btnEmptyStartBlitz">⚡ 立即挑戰 60 秒</button></div>`
          : list.slice(0, 30).map((row, i) => {
              const medal = i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : `#${i + 1}`;
              const isMe = !isGuest && row.anonId === myKey;
              return `
                <div class="rank-row" style="${isMe ? "background:var(--amber-light);border-radius:10px;" : ""}">
                  <div class="rank-medal">${medal}</div>
                  <div class="rank-info">
                    <div class="rank-name">${esc(row.displayName)} ${isMe ? "<span class='tag'>我</span>" : ""}${renderWornBadge(row.anonId)}</div>
                    <div class="rank-sub">${esc(row.className)} 班 ・ 最佳準確率 ${row.bestPct}% ・ 有效挑戰 ${row.attempts} 次</div>
                  </div>
                  <div class="rank-xp" style="color:#6d28d9;">⚡ ${row.bestScore} 分</div>
                </div>
              `;
            }).join("");
      } else if (state.lbScope === "lesson") {
        const list = (lbs.lessons && Array.isArray(lbs.lessons[state.lbLessonId])) ? lbs.lessons[state.lbLessonId] : [];
        lbRowsHtml = list.length === 0
          ? `<p style="text-align:center;color:var(--ink-muted);padding:24px 0;">此篇章暫時未有同學上榜，快去練習搶佔單篇狀元寶座！📚</p>`
          : list.slice(0, 30).map((row, i) => {
              const medal = i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : `#${i + 1}`;
              const isMe = !isGuest && row.anonId === myKey;
              return `
                <div class="rank-row" style="${isMe ? "background:var(--amber-light);border-radius:10px;" : ""}">
                  <div class="rank-medal">${medal}</div>
                  <div class="rank-info">
                    <div class="rank-name">${esc(row.displayName)} ${isMe ? "<span class='tag'>我</span>" : ""}${renderWornBadge(row.anonId)}</div>
                    <div class="rank-sub">${esc(row.className)} 班 ・ 最佳得分 ${row.bestScore}/${row.bestMax} ・ 本篇練習 ${row.attempts} 次</div>
                  </div>
                  <div class="rank-xp" style="color:var(--jade);">${row.bestPct}%</div>
                </div>
              `;
            }).join("");
      } else if (state.lbScope === "growth") {
        const list = Array.isArray(lbs.growth) ? lbs.growth : [];
        lbRowsHtml = list.length === 0
          ? `<p style="text-align:center;color:var(--ink-muted);padding:24px 0;">暫時未有紀錄，堅持每日溫習即可登上毅力進步榜！🌱</p>`
          : list.slice(0, 30).map((row, i) => {
              const medal = i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : `#${i + 1}`;
              const isMe = !isGuest && row.anonId === myKey;
              return `
                <div class="rank-row" style="${isMe ? "background:var(--amber-light);border-radius:10px;" : ""}">
                  <div class="rank-medal">${medal}</div>
                  <div class="rank-info">
                    <div class="rank-name">${esc(row.displayName)} ${isMe ? "<span class='tag'>我</span>" : ""}${renderWornBadge(row.anonId)}</div>
                    <div class="rank-sub">${esc(row.className)} 班 ・ 累計打卡 ${row.activeDays} 天 ・ 完成 ${row.attempts} 次 ・ 最大進步 +${row.improvement}%</div>
                  </div>
                  <div class="rank-xp" style="color:#0f766e;">🔥 ${row.effortScore} 毅力值</div>
                </div>
              `;
            }).join("");
      } else {
        const list = state.lbScope === "exam" ? (Array.isArray(lbs.exam) ? lbs.exam : []) : lb;
        lbRowsHtml = list.length === 0
          ? `<p style="text-align:center;color:var(--ink-muted);padding:24px 0;">暫時未有同學上榜，快完成第一場練習搶佔榜首吧！🚀</p>`
          : list.slice(0, 30).map((row, i) => {
              const medal = i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : `#${i + 1}`;
              const isMe = !isGuest && row.anonId === myKey;
              const subText = state.lbScope === "exam"
                ? `${esc(row.className)} 班 ・ 模擬考 ${row.examAttempts || 1} 次${row.bestExamDuration ? ` ・ 最佳用時 ${formatTime(row.bestExamDuration)}` : ""}`
                : `${esc(row.className)} 班 ・ 有效練習 ${row.attempts} 次 ・ 平均準確率 ${row.avgPct}%`;
              return `
                <div class="rank-row" style="${isMe ? "background:var(--amber-light);border-radius:10px;" : ""}">
                  <div class="rank-medal">${medal}</div>
                  <div class="rank-info">
                    <div class="rank-name">${esc(row.displayName)} ${isMe ? "<span class='tag'>我</span>" : ""}${renderWornBadge(row.anonId)}</div>
                    <div class="rank-sub">${subText}</div>
                  </div>
                  <div class="rank-xp">${state.lbScope === "exam" ? `${row.bestExamScore} / 100 分` : `${row.xp} 分`}</div>
                </div>
              `;
            }).join("");
      }

      tabBody = `
        <div class="card">
          <div style="margin-bottom:12px;">
            <h3 class="page-title" style="font-size:20px;margin-bottom:4px;">${curMeta.title}</h3>
            <p class="page-subtitle" style="margin:0;">${curMeta.sub}</p>
          </div>

          <div class="lb-pills">
            <button class="btn btn-sm ${state.lbScope === "all" ? "btn-primary" : "btn-soft"} lb-scope-btn" data-scope="all">👑 總積分殿堂榜</button>
            <button class="btn btn-sm ${state.lbScope === "blitz60" ? "btn-cinnabar" : "btn-soft"} lb-scope-btn" data-scope="blitz60">⚡ 60秒限時榜</button>
            <button class="btn btn-sm ${state.lbScope === "lesson" ? "btn-primary" : "btn-soft"} lb-scope-btn" data-scope="lesson">📚 單篇專項榜</button>
            <button class="btn btn-sm ${state.lbScope === "class" ? "btn-primary" : "btn-soft"} lb-scope-btn" data-scope="class">🏫 班際榮譽榜</button>
            <button class="btn btn-sm ${state.lbScope === "growth" ? "btn-primary" : "btn-soft"} lb-scope-btn" data-scope="growth">🌱 毅力進步榜</button>
            <button class="btn btn-sm ${state.lbScope === "exam" ? "btn-cinnabar" : "btn-soft"} lb-scope-btn" data-scope="exam">🔥 100分模擬考榜</button>
          </div>

          ${state.lbScope === "lesson" ? `
            <div class="lb-sub-pills">
              ${window.APP_CONFIG.lessons.map(l => `
                <button class="btn btn-sm ${state.lbLessonId === l.id ? "btn-cinnabar" : "btn-soft"} lb-lesson-btn" data-lid="${l.id}">${l.icon} 《${esc(l.title)}》</button>
              `).join("")}
            </div>
          ` : ""}

          <div>${lbRowsHtml}</div>
        </div>
      `;
    } else if (state.hubTab === "honors" && honorsData) {
      const isGuestPreview = state.user.role === "guest";
      const savedNick = window.STORAGE.getCertNickname ? window.STORAGE.getCertNickname(myKey) : "";
      const defaultDisplay = savedNick || (state.user.role === "student" ? `${state.user.className} ${state.user.displayName || state.user.maskedName}` : "1S 示範同學");
      const badgeCats = ["實力成就", "毅力態度", "趣味彩蛋"];

      tabBody = `
        <div class="card">
          <div class="section-header" style="margin-bottom:12px;">
            <div>
              <h3 class="page-title" style="font-size:20px;">🎖️ 榮譽狀與成就徽章殿堂</h3>
              <p class="page-subtitle">採用「達標制」——只要肯努力溫習，人人皆可領取附老師專屬手繪印記的 9:16 IG Story 榮譽狀及 1:1 徽章卡！</p>
            </div>
            ${window.TEACHER_SEAL_DATA_URL ? `<img src="${window.TEACHER_SEAL_DATA_URL}" alt="老師印記" class="cert-seal-thumb" title="老師專屬印記：欣賞你 WELL DONE" />` : ""}
          </div>

          ${isGuestPreview ? `
            <div class="hint-panel" style="margin-bottom:14px;">
              👁️ <strong>訪客／老師試看預覽模式：</strong>所有 5 款 9:16 榮譽狀及 12 枚成就徽章均已開放直接預覽與試下載！本校學生登入後，系統會按實際積分與練習紀錄逐一解鎖。
            </div>
          ` : ""}

          <div class="honors-privacy-bar">
            <div style="font-size:13.5px;color:#334155;">
              <strong>🔒 IG 分享名稱設定（保障私隱）：</strong>可自由輸入暱稱、英文名或「班別＋姓氏」，下載圖片時將顯示此名稱。
            </div>
            <div style="display:flex;gap:6px;align-items:center;">
              <input id="certNickInput" type="text" maxlength="20" value="${esc(defaultDisplay)}" placeholder="例如：1S Eric / 陳同學" />
              <button id="btnSaveCertNick" class="btn btn-sm btn-primary">儲存名稱</button>
            </div>
          </div>

          <h4 style="margin:4px 0 10px;font-size:17px;color:var(--primary-dark);">📜 分級榮譽狀（${isGuestPreview ? `全 ${honorsData.certificates.length} 款開放試看預覽` : `已解鎖 ${honorsData.unlockedCertificates.length} / ${honorsData.certificates.length} 張`}｜附老師印記・適合 IG Story 9:16）</h4>
          <div class="cert-grid">
            ${honorsData.certificates.map(c => {
              const canOpen = c.unlocked || isGuestPreview;
              return `
                <div class="cert-card ${canOpen ? "unlocked" : "locked"}">
                  <div>
                    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">
                      <span class="tag" style="background:${canOpen ? "#fef3c7" : "#e5e7eb"};color:${canOpen ? "#92400e" : "#4b5563"};">${esc(c.tier)}</span>
                      <span style="font-size:26px;">${c.icon}</span>
                    </div>
                    <div style="font-size:17px;font-weight:900;color:var(--primary-dark);margin-bottom:4px;">${esc(c.title)}</div>
                    <div style="font-size:12.5px;color:var(--ink-muted);line-height:1.5;">達標條件：${esc(c.requirement)}</div>
                  </div>
                  <div>
                    ${canOpen
                      ? `<button class="btn btn-sm btn-cinnabar btn-open-cert" data-cid="${c.id}" style="width:100%;">${isGuestPreview ? "👁️ 預覽／下載 IG 榮譽狀樣本" : "📥 預覽及下載 IG 榮譽狀"}</button>`
                      : `<button class="btn btn-sm btn-soft" disabled style="width:100%;">🔒 尚未解鎖（繼續加油！）</button>`
                    }
                  </div>
                </div>
              `;
            }).join("")}
          </div>

          <h4 style="margin:12px 0 10px;font-size:17px;color:var(--primary-dark);">🏅 專屬成就徽章（${isGuestPreview ? `全 ${honorsData.badges.length} 枚開放試看預覽` : `已解鎖 ${honorsData.unlockedBadges.length} / ${honorsData.badges.length} 枚`}｜可佩戴於排行榜及下載分享 IG）</h4>
          ${badgeCats.map(cat => `
            <div style="margin-bottom:16px;">
              <div style="font-size:14px;font-weight:800;color:var(--ink-muted);margin-bottom:8px;">── ${cat}類 ──</div>
              <div class="badge-grid">
                ${honorsData.badges.filter(b => b.category === cat).map(b => {
                  const isEquipped = !isGuestPreview && myEquippedId === b.id;
                  const canOpen = b.unlocked || isGuestPreview;
                  return `
                    <div class="badge-card ${canOpen ? "unlocked" : "locked"} ${isEquipped ? "equipped" : ""}">
                      <div>
                        <div class="badge-icon-circle" style="background:${canOpen ? b.color : "#9ca3af"};">${b.icon}</div>
                        <div style="font-size:15.5px;font-weight:800;color:var(--primary-dark);margin-bottom:4px;">${esc(b.name)}</div>
                        <div style="font-size:12px;color:var(--ink-muted);line-height:1.45;">${esc(b.desc)}</div>
                      </div>
                      <div style="display:flex;flex-direction:column;gap:5px;margin-top:6px;">
                        ${canOpen ? `
                          ${!isGuestPreview ? `<button class="btn btn-sm ${isEquipped ? "btn-cinnabar" : "btn-outline"} btn-equip-badge" data-bid="${b.id}">${isEquipped ? "✨ 已佩戴於榜單（取消）" : "🏷️ 佩戴於排行榜"}</button>` : ""}
                          <button class="btn btn-sm btn-soft btn-open-badge" data-bid="${b.id}">${isGuestPreview ? "👁️ 預覽 IG 徽章卡樣本" : "📥 下載 IG 徽章卡"}</button>
                        ` : `<span style="font-size:12px;color:#6b7280;">🔒 待解鎖</span>`}
                      </div>
                    </div>
                  `;
                }).join("")}
              </div>
            </div>
          `).join("")}
        </div>
      `;
    } else {
      tabBody = `
        <div class="card">
          <h3 class="page-title" style="font-size:20px;margin-bottom:12px;">📊 我的過往溫習紀錄（共 ${myRecords.length} 次）</h3>
          ${myRecords.length === 0 ? `<p style="text-align:center;color:var(--ink-muted);padding:24px 0;">你還未有練習紀錄，現在就選一篇課文開始挑戰吧！</p>` : `
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr><th>時間</th><th>篇章／項目</th><th>模式</th><th>得分</th><th>準確率</th><th>用時</th></tr>
                </thead>
                <tbody>
                  ${myRecords.map(r => `
                    <tr>
                      <td>${esc(r.timestamp)}</td>
                      <td><strong>${esc(r.lessonTitle)}</strong></td>
                      <td>${esc(r.modeLabel)}</td>
                      <td><strong>${r.score} / ${r.maxScore}</strong></td>
                      <td>${r.percentage}%</td>
                      <td>${formatTime(r.durationSec || 0)}</td>
                    </tr>
                  `).join("")}
                </tbody>
              </table>
            </div>
          `}
        </div>
      `;
    }

    root.innerHTML = `
      ${isGuest ? `
        <div class="hint-panel" style="margin-bottom:16px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
          <span>🧭 <strong>訪客即時試玩模式</strong>：你可免費體驗全部五篇溫習工具、精選示範題、60 秒限時挑戰，並直接預覽所有榮譽狀及徽章樣本；完整題庫須由本校學生登入後解鎖。</span>
        </div>
      ` : `
        <div class="stats-grid">
          <div class="stat-card">
            <div class="stat-label">榜單顯示名稱 <button id="btnEditNickname" class="btn btn-soft btn-sm" style="padding:1px 7px;font-size:11px;margin-left:4px;">🏷️ 修改暱稱</button></div>
            <div class="stat-value" style="font-size:19px;">${esc(state.user.displayName || state.user.maskedName)}${myEquippedBadge ? `<div style="margin-top:4px;"><span class="worn-badge-pill" style="margin-left:0;">${myEquippedBadge.icon} ${esc(myEquippedBadge.name)}</span></div>` : ""}</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">已解鎖徽章／榮譽狀</div>
            <div class="stat-value" style="color:#b45309;">${honorsData ? honorsData.unlockedBadges.length : 0} <span style="font-size:13px;font-weight:600;">枚</span> / ${honorsData ? honorsData.unlockedCertificates.length : 0} <span style="font-size:13px;font-weight:600;">張</span></div>
          </div>
          <div class="stat-card">
            <div class="stat-label">我的榮譽積分</div>
            <div class="stat-value" style="color:var(--cinnabar);">${myXp}</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">殿堂榜目前名次</div>
            <div class="stat-value" style="color:var(--jade);">${myRankIdx >= 0 ? `第 ${myRankIdx + 1} 名` : "未上榜"}</div>
          </div>
        </div>
        ${chaseBannerHtml}
      `}

      <div class="tabs">
        <button class="tab-btn ${state.hubTab === "lessons" ? "active" : ""}" data-tab="lessons">📖 篇章溫習與挑戰</button>
        <button class="tab-btn ${state.hubTab === "leaderboard" ? "active" : ""}" data-tab="leaderboard">🏆 多元榮譽榜</button>
        <button class="tab-btn ${state.hubTab === "honors" ? "active" : ""}" data-tab="honors">🎖️ 徽章與榮譽狀</button>
        ${!isGuest ? `<button class="tab-btn ${state.hubTab === "history" ? "active" : ""}" data-tab="history">📊 我的成績紀錄</button>` : ""}
      </div>

      ${tabBody}
    `;

    root.querySelectorAll(".tab-btn").forEach(btn => {
      btn.onclick = () => {
        state.hubTab = btn.dataset.tab;
        render();
      };
    });

    const examBtn = document.getElementById("btnStartCrossExam");
    if (examBtn) examBtn.onclick = () => startCrossLessonExam();

    const blitzBtn = document.getElementById("btnStartBlitz60");
    if (blitzBtn) blitzBtn.onclick = () => startBlitz60Challenge();

    const chaseBlitz = document.getElementById("btnChaseBlitz");
    if (chaseBlitz) chaseBlitz.onclick = () => startBlitz60Challenge();

    const emptyBlitz = document.getElementById("btnEmptyStartBlitz");
    if (emptyBlitz) emptyBlitz.onclick = () => startBlitz60Challenge();

    const chaseHonors = document.getElementById("btnChaseHonors");
    if (chaseHonors) chaseHonors.onclick = () => { state.hubTab = "honors"; render(); };

    const editNickBtn = document.getElementById("btnEditNickname");
    if (editNickBtn) editNickBtn.onclick = () => openNicknameModal(false);

    root.querySelectorAll(".btn-study").forEach(btn => {
      btn.onclick = () => {
        state.currentLessonId = btn.dataset.id;
        state.studyTab = "structure";
        state.flippedCards = new Set();
        navigate("study_tools");
      };
    });
    root.querySelectorAll(".btn-practice").forEach(btn => {
      btn.onclick = () => {
        state.currentLessonId = btn.dataset.id;
        navigate("lesson_modes");
      };
    });

    root.querySelectorAll(".lb-scope-btn").forEach(btn => {
      btn.onclick = () => {
        state.lbScope = btn.dataset.scope;
        render();
      };
    });
    root.querySelectorAll(".lb-lesson-btn").forEach(btn => {
      btn.onclick = () => {
        state.lbLessonId = btn.dataset.lid;
        render();
      };
    });

    // 徽章與榮譽狀事件綁定
    const saveNickBtn = document.getElementById("btnSaveCertNick");
    if (saveNickBtn) {
      saveNickBtn.onclick = () => {
        const val = (document.getElementById("certNickInput").value || "").trim();
        window.STORAGE.setCertNickname(myKey, val);
        showToast("✅ 已更新榮譽狀與徽章卡顯示名稱！");
      };
    }

    root.querySelectorAll(".btn-equip-badge").forEach(btn => {
      btn.onclick = () => {
        const bid = btn.dataset.bid;
        const nextId = myEquippedId === bid ? "" : bid;
        window.STORAGE.setEquippedBadge(myKey, nextId);
        showToast(nextId ? "🏷️ 已佩戴徽章於榮譽排行榜！" : "已取消佩戴徽章");
        render();
      };
    });

    const getShareDisplayName = () => {
      const inp = document.getElementById("certNickInput");
      const v = inp ? inp.value.trim() : (window.STORAGE.getCertNickname ? window.STORAGE.getCertNickname(myKey) : "");
      return v || state.user.name || "挑戰者";
    };

    root.querySelectorAll(".btn-open-cert").forEach(btn => {
      btn.onclick = async () => {
        if (!honorsData) return;
        const cert = honorsData.certificates.find(c => c.id === btn.dataset.cid);
        if (!cert) return;
        const displayName = getShareDisplayName();
        const classLabel = state.user.role === "student" ? `${state.user.year} ${state.user.className} 班` : "";
        showModal({
          icon: cert.icon,
          title: `預覽：${cert.title}（9:16 IG Story）`,
          bodyHtml: `
            <canvas id="modalCertCanvas" class="cert-preview-canvas"></canvas>
            <p style="font-size:12.5px;color:var(--ink-muted);margin:0;">提示：點擊下方按鈕即可儲存高清 PNG 圖片（1080×1920），直接上載至 Instagram Story 打卡！</p>
          `,
          actions: [
            { label: "關閉", className: "btn btn-soft", onClick: () => closeModal() },
            {
              label: "📥 下載／分享 IG Story 榮譽狀",
              className: "btn btn-cinnabar",
              onClick: async () => {
                const cv = document.getElementById("modalCertCanvas");
                if (!cv) return;
                const res = await window.HONORS_ENGINE.downloadOrShareCanvas(
                  cv,
                  `強攻初一上考_${cert.title}_${displayName}.png`,
                  `強攻初一上考｜${cert.title}`
                );
                if (res === "downloaded") showToast("📥 榮譽狀已下載！可直接上載至 IG Story！");
                else if (res === "shared") showToast("🎉 已開啟分享選單！");
              }
            }
          ]
        });
        const cv = document.getElementById("modalCertCanvas");
        if (cv) {
          const previewMetrics = isGuest
            ? { xp: 1580, bestPct: 95, bestBlitzScore: 115 }
            : honorsData.metrics;
          await window.HONORS_ENGINE.renderCertificateCanvas(cv, {
            cert,
            displayName,
            classLabel: isGuest ? "26-27 1S 班（試看樣本）" : classLabel,
            metrics: previewMetrics,
            unlockedBadgeCount: isGuest ? 8 : honorsData.unlockedBadges.length,
            dateStr: new Date().toISOString().slice(0, 10)
          });
        }
      };
    });

    root.querySelectorAll(".btn-open-badge").forEach(btn => {
      btn.onclick = async () => {
        if (!honorsData) return;
        const badge = honorsData.badges.find(b => b.id === btn.dataset.bid);
        if (!badge) return;
        const displayName = getShareDisplayName();
        const classLabel = state.user.role === "student" ? `${state.user.year} ${state.user.className} 班` : "";
        showModal({
          icon: badge.icon,
          title: `成就徽章卡：【${badge.name}】`,
          bodyHtml: `
            <canvas id="modalBadgeCanvas" class="badge-preview-canvas"></canvas>
            <p style="font-size:12.5px;color:var(--ink-muted);margin:0;">高清 1:1 徽章卡（1080×1080），適合收藏展示或上載至 Instagram！</p>
          `,
          actions: [
            { label: "關閉", className: "btn btn-soft", onClick: () => closeModal() },
            {
              label: "📥 下載／分享 IG 徽章卡",
              className: "btn btn-cinnabar",
              onClick: async () => {
                const cv = document.getElementById("modalBadgeCanvas");
                if (!cv) return;
                const res = await window.HONORS_ENGINE.downloadOrShareCanvas(
                  cv,
                  `強攻初一上考_徽章_${badge.name}_${displayName}.png`,
                  `強攻初一上考｜解鎖【${badge.name}】徽章`
                );
                if (res === "downloaded") showToast("📥 徽章卡已下載！歡迎分享到 IG！");
                else if (res === "shared") showToast("🎉 已開啟分享選單！");
              }
            }
          ]
        });
        const cv = document.getElementById("modalBadgeCanvas");
        if (cv) {
          await window.HONORS_ENGINE.renderBadgeCardCanvas(cv, {
            badge,
            displayName,
            classLabel: isGuest ? "26-27 1S 班（試看樣本）" : classLabel,
            unlockedCount: isGuest ? 8 : honorsData.unlockedBadges.length
          });
        }
      };
    });
  }

  // =========================================================================
  // 第 3 層（學生溫習工具）：文章結構圖、概念圖、內容分析圖、文言／重點字詞表單
  // =========================================================================
  function renderStudyTools() {
    const lesson = getLessonById(state.currentLessonId);
    const tool = window.STUDY_TOOLS[state.currentLessonId];
    if (!lesson || !tool) return navigate("student_hub");

    let body = "";
    if (state.studyTab === "structure") {
      body = `
        <div class="fb-keypoint" style="margin-bottom:16px;">
          <strong>🎯 全文主旨：</strong>${esc(tool.mainIdea)}
        </div>
        <div class="structure-flow">
          ${tool.structure.map((s, idx) => `
            <div class="structure-node">
              <div class="structure-node-head">
                <strong>${esc(s.part)}（${esc(s.paragraphs)}）</strong>
                <span class="tag">${esc(s.timeTag)}</span>
              </div>
              <p style="margin:4px 0 6px;font-size:14.5px;">${esc(s.summary)}</p>
              <div style="font-size:13px;color:var(--primary);font-weight:700;">✍️ 寫作重點：${esc(s.technique)}</div>
            </div>
            ${idx < tool.structure.length - 1 ? `<div class="structure-arrow">⬇</div>` : ""}
          `).join("")}
        </div>
      `;
    } else if (state.studyTab === "concept") {
      body = `
        <div class="concept-center">${esc(tool.conceptMap.center)}</div>
        <div class="concept-grid">
          ${tool.conceptMap.branches.map(b => `
            <div class="concept-branch" style="border-top-color:${b.color};">
              <h4 style="color:${b.color};">● ${esc(b.title)}</h4>
              <ul>
                ${b.items.map(it => `<li>${esc(it)}</li>`).join("")}
              </ul>
            </div>
          `).join("")}
        </div>
      `;
    } else if (state.studyTab === "analysis") {
      body = tool.analysisCharts.map(chart => `
        <div style="margin-bottom:20px;">
          <h4 style="margin:0 0 10px;color:var(--primary-dark);">📌 ${esc(chart.title)}</h4>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>${chart.headers.map(h => `<th>${esc(h)}</th>`).join("")}</tr>
              </thead>
              <tbody>
                ${chart.rows.map(r => `<tr>${r.map(cell => `<td>${esc(cell)}</td>`).join("")}</tr>`).join("")}
              </tbody>
            </table>
          </div>
        </div>
      `).join("");
    } else {
      body = `
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:14px;">
          <span style="font-size:14px;color:var(--ink-muted);">共 ${tool.vocabList.length} 個核心字詞／古漢語重點</span>
          <button id="btnToggleVocabMode" class="btn btn-outline btn-sm">
            ${state.vocabFlashMode ? "📋 切換回字詞總表" : "🃏 切換為翻卡自測模式"}
          </button>
        </div>
        ${state.vocabFlashMode ? `
          <div class="flashcard-grid">
            ${tool.vocabList.map((v, i) => {
              const flipped = state.flippedCards.has(i);
              return `
                <div class="flashcard ${flipped ? "flipped" : ""}" data-fc="${i}">
                  <div>
                    <span class="tag" style="margin-bottom:6px;">${esc(v.type)}</span>
                    <div class="fc-word">${esc(v.word)}</div>
                  </div>
                  ${flipped ? `
                    <div>
                      <div class="fc-meaning">釋義：${esc(v.meaning)}</div>
                      <div class="fc-example">例：${esc(v.example)}</div>
                    </div>
                  ` : `<div class="fc-hint">👆 點擊翻開查看解釋與例句</div>`}
                </div>
              `;
            }).join("")}
          </div>
        ` : `
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>字詞／知識點</th><th>類別</th><th>重點解釋</th><th>課文／應用例子</th></tr></thead>
              <tbody>
                ${tool.vocabList.map(v => `
                  <tr>
                    <td><strong style="font-family:'Noto Serif TC',serif;font-size:16px;color:var(--primary-dark);">${esc(v.word)}</strong></td>
                    <td><span class="tag">${esc(v.type)}</span></td>
                    <td>${esc(v.meaning)}</td>
                    <td style="color:var(--ink-muted);">${esc(v.example)}</td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>
        `}
      `;
    }

    root.innerHTML = `
      <div class="card">
        <div class="section-header">
          <div>
            <span class="tag">${esc(lesson.unit)} ・ ${esc(lesson.author)}</span>
            <h2 class="page-title" style="margin-top:4px;">${lesson.icon} 《${esc(lesson.title)}》溫習工具箱</h2>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn btn-soft btn-sm" id="btnBackHub">← 返回大廳</button>
            <button class="btn btn-cinnabar btn-sm" id="btnGoPractice">溫習完畢・去闖關 🎮</button>
          </div>
        </div>

        <div class="tabs">
          <button class="tab-btn ${state.studyTab === "structure" ? "active" : ""}" data-stab="structure">🏛️ 文章結構圖</button>
          <button class="tab-btn ${state.studyTab === "concept" ? "active" : ""}" data-stab="concept">🧠 概念圖</button>
          <button class="tab-btn ${state.studyTab === "analysis" ? "active" : ""}" data-stab="analysis">📊 內容分析圖</button>
          <button class="tab-btn ${state.studyTab === "vocab" ? "active" : ""}" data-stab="vocab">📖 文言／重點字詞表單</button>
        </div>

        ${body}
      </div>
    `;

    document.getElementById("btnBackHub").onclick = () => navigate("student_hub");
    document.getElementById("btnGoPractice").onclick = () => navigate("lesson_modes");
    root.querySelectorAll("[data-stab]").forEach(btn => {
      btn.onclick = () => { state.studyTab = btn.dataset.stab; render(); };
    });
    const toggleBtn = document.getElementById("btnToggleVocabMode");
    if (toggleBtn) {
      toggleBtn.onclick = () => { state.vocabFlashMode = !state.vocabFlashMode; render(); };
    }
    root.querySelectorAll("[data-fc]").forEach(card => {
      card.onclick = () => {
        const idx = Number(card.dataset.fc);
        if (state.flippedCards.has(idx)) state.flippedCards.delete(idx);
        else state.flippedCards.add(idx);
        render();
      };
    });
  }

  // =========================================================================
  // 第 3 層（學生練習模式選擇）：詞解、句譯、內容分析或整理、綜合小測驗
  // =========================================================================
  function renderLessonModes() {
    const lesson = getLessonById(state.currentLessonId);
    if (!lesson) return navigate("student_hub");

    const allInLesson = window.GRADING_ENGINE.getAllQuestions().filter(q => q.lessonId === lesson.id);
    const count = (cat, mode) => allInLesson.filter(q =>
      (cat === "all" || q.category === cat) && (mode === "all" || q.mode === mode)
    ).length;

    const btnHtml = (cat, mode, label, style = "btn-outline") => {
      const c = count(cat, mode);
      if (c === 0) return "";
      return `<button class="btn ${style} btn-sm start-mode-btn" data-cat="${cat}" data-mode="${mode}" data-label="${esc(label)}">${esc(label)}（${c}題）</button>`;
    };

    root.innerHTML = `
      <div class="card">
        <div class="section-header">
          <div>
            <span class="tag">${esc(lesson.unit)} ・ ${esc(lesson.author)}</span>
            <h2 class="page-title" style="margin-top:4px;">🎮 《${esc(lesson.title)}》揀選練習內容</h2>
            <p class="page-subtitle">每次進入練習，題目與選擇題選項均會隨機重新編排，保持「陌生感」，絕不流於死背答案！</p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn btn-soft btn-sm" id="btnBackHub">← 返回大廳</button>
            <button class="btn btn-outline btn-sm" id="btnViewStudy">📖 先溫習工具</button>
          </div>
        </div>

        <div class="mode-section-grid">
          <div class="mode-box">
            <h4>🔤 一、詞解練習</h4>
            <div class="mode-btn-list">
              ${btnHtml("vocab", "mc", "選擇模式")}
              ${btnHtml("vocab", "fill", "填充模式")}
              ${btnHtml("vocab", "match", "配對模式")}
              ${btnHtml("vocab", "all", "詞解全練習", "btn-primary")}
            </div>
          </div>

          <div class="mode-box">
            <h4>📜 二、句譯／重點句意</h4>
            <div class="mode-btn-list">
              ${btnHtml("translation", "mc", "選擇模式")}
              ${btnHtml("translation", "fill", "填充模式")}
              ${btnHtml("translation", "short", "語譯短答")}
              ${btnHtml("translation", "all", "句譯全練習", "btn-primary")}
            </div>
          </div>

          <div class="mode-box" style="grid-column:1 / -1;">
            <h4>🧠 三、內容分析或整理</h4>
            <div class="mode-btn-list">
              ${btnHtml("analysis", "mc", "選擇模式（單／多選）")}
              ${btnHtml("analysis", "fill", "填充模式")}
              ${btnHtml("analysis", "table", "填表模式")}
              ${btnHtml("analysis", "match", "配對模式")}
              ${btnHtml("analysis", "order", "排序模式")}
              ${btnHtml("analysis", "short", "短答模式")}
              ${btnHtml("analysis", "long", "長答／創意評鑑")}
              ${btnHtml("analysis", "all", "內容分析全練習", "btn-primary")}
            </div>
          </div>
        </div>

        <div style="margin-top:18px;padding:18px;background:var(--primary-light);border-radius:14px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;">
          <div>
            <strong style="font-size:17px;color:var(--primary-dark);">🏆 四、《${esc(lesson.title)}》綜合小測驗（共 ${allInLesson.length} 題題庫）</strong>
            <div style="font-size:13.5px;color:var(--ink-muted);">隨機混合本課全部題型（詞解＋句譯＋內容分析＋填表／排序＋短長答），優先輪換新題！</div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn btn-cinnabar start-mode-btn" data-cat="all" data-mode="all" data-max="10" data-label="本課快速小測（隨機10題）">⚡ 快速闖關（隨機10題）➔</button>
            <button class="btn btn-outline start-mode-btn" data-cat="all" data-mode="all" data-max="0" data-label="本課全套特訓">🔥 全套特訓（${allInLesson.length}題）</button>
          </div>
        </div>
      </div>
    `;

    document.getElementById("btnBackHub").onclick = () => navigate("student_hub");
    document.getElementById("btnViewStudy").onclick = () => navigate("study_tools");
    root.querySelectorAll(".start-mode-btn").forEach(btn => {
      btn.onclick = () => {
        const maxCount = Number(btn.dataset.max || 0);
        const qs = window.GRADING_ENGINE.getQuestionsForPractice(lesson.id, btn.dataset.cat, btn.dataset.mode, maxCount);
        if (!qs.length) {
          showToast("此模式暫無題目！");
          return;
        }
        startQuizSession({
          lessonId: lesson.id,
          lessonTitle: `《${lesson.title}》`,
          modeLabel: btn.dataset.label,
          category: btn.dataset.cat,
          mode: btn.dataset.mode,
          maxCount,
          questions: qs,
          timeLimitSec: 0 // 計時正數
        });
      };
    });
  }

  // ---- 啟動跨課綜合小測（30分鐘・100分） ----
  function startCrossLessonExam() {
    const qs = window.GRADING_ENGINE.buildCrossLessonExam();
    startQuizSession({
      lessonId: "cross_exam",
      lessonTitle: "跨課綜合小測（五篇全覆蓋）",
      modeLabel: "限時30分鐘・100分模擬考",
      questions: qs,
      timeLimitSec: 30 * 60
    });
  }

  // ---- 啟動 60 秒跨課限時挑戰（單次最高分制） ----
  function startBlitz60Challenge() {
    const qs = window.GRADING_ENGINE.buildBlitz60Questions(50);
    if (!qs || qs.length === 0) {
      showToast("暫無可用的選擇題題庫");
      return;
    }
    startQuizSession({
      lessonId: "blitz60",
      lessonTitle: "60秒跨課限時挑戰",
      modeLabel: "60秒限時單次最高分",
      questions: qs,
      timeLimitSec: 60,
      isBlitz: true
    });
  }

  function startQuizSession({ lessonId, lessonTitle, modeLabel, category = "all", mode = "all", maxCount = 0, questions, timeLimitSec, isBlitz = false }) {
    const totalMax = questions.reduce((sum, q) => sum + q.marks, 0);
    state.quiz = {
      lessonId,
      lessonTitle,
      modeLabel,
      category,
      mode,
      maxCount,
      questions,
      totalMax,
      timeLimitSec,
      isBlitz,
      blitzStreak: 0,
      blitzBestStreak: 0,
      blitzCorrectCount: 0,
      blitzLives: 3,
      blitzMaxLives: 3,
      blitzPenaltySec: 0,
      blitzReadLocked: isBlitz,
      blitzEndedByLives: false,
      blitzFlash: null,
      startedAt: Date.now(),
      elapsedSec: 0,
      currentIndex: 0,
      earnedSoFar: 0,
      gradedSoFarMax: 0,
      currentFeedback: null,
      showHintStep: false,
      showHintContent: false,
      inputMode: "keyboard", // keyboard | voice | handwrite
      draftAnswer: null,
      draftImageData: null,
      matchActiveLeft: null,
      matchPairs: {},
      orderList: null,
      results: [],
      finished: false
    };
    initQuestionDraft();
    navigate("quiz");
    startQuizTimer();
    if (isBlitz) armBlitzReadLock();
  }

  function armBlitzReadLock() {
    if (blitzReadTimer) { clearTimeout(blitzReadTimer); blitzReadTimer = null; }
    const qz = state.quiz;
    if (!qz || !qz.isBlitz || qz.finished) return;
    qz.blitzReadLocked = true;
    blitzReadTimer = setTimeout(() => {
      if (!state.quiz || state.quiz !== qz || qz.finished) return;
      qz.blitzReadLocked = false;
      const hint = document.getElementById("blitzReadHint");
      if (hint && !qz.blitzFlash) hint.textContent = "🟢 可作答・請審題點選";
      root.querySelectorAll(".blitz-opt").forEach(b => {
        if (!qz.blitzFlash) {
          b.disabled = false;
          b.classList.remove("read-lock");
        }
      });
    }, 800);
  }

  function initQuestionDraft() {
    const qz = state.quiz;
    const q = qz.questions[qz.currentIndex];
    qz.currentFeedback = null;
    qz.showHintStep = false;
    qz.showHintContent = false;
    qz.inputMode = "keyboard";
    qz.draftImageData = null;
    qz.matchActiveLeft = null;
    qz.matchPairs = {};
    if (q.mode === "mc") qz.draftAnswer = [];
    else if (q.mode === "fill" || q.mode === "table") qz.draftAnswer = {};
    else if (q.mode === "order") qz.orderList = q.shuffledItems.slice();
    else qz.draftAnswer = "";
  }

  function startQuizTimer() {
    stopTimersAndSpeech();
    timerInterval = setInterval(() => {
      if (!state.quiz || state.quiz.finished) return;
      state.quiz.elapsedSec = Math.floor((Date.now() - state.quiz.startedAt) / 1000);
      const timerEl = document.getElementById("quizTimerDisplay");
      if (timerEl) {
        if (state.quiz.timeLimitSec > 0) {
          const left = state.quiz.timeLimitSec - state.quiz.elapsedSec - (state.quiz.blitzPenaltySec || 0);
          timerEl.textContent = `⏱️ 剩餘 ${formatTime(Math.max(0, left))}`;
          if (left <= 15 || (!state.quiz.isBlitz && left <= 180)) timerEl.classList.add("urgent");
          if (left <= 0) {
            finishQuiz(true);
          }
        } else {
          timerEl.textContent = `⏱️ 用時 ${formatTime(state.quiz.elapsedSec)}`;
        }
      }
    }, 1000);
  }

  // =========================================================================
  // 第 3 層（逐題作答與即時批改介面）
  // =========================================================================
  function renderQuiz() {
    const qz = state.quiz;
    if (!qz) return navigate("student_hub");
    if (qz.isBlitz) return renderBlitzQuiz();
    const q = qz.questions[qz.currentIndex];
    const lessonObj = getLessonById(q.lessonId);
    const pct = Math.round(((qz.currentIndex + (qz.currentFeedback ? 1 : 0)) / qz.questions.length) * 100);
    const modeNames = {
      mc: q.multiSelect ? "多項選擇題（全對給分）" : "單項選擇題",
      fill: "填充題",
      table: "填表整理題",
      match: "配對題",
      order: "排序題",
      short: "短答題",
      long: "長答／創意評鑑題"
    };

    const timerText = qz.timeLimitSec > 0
      ? `⏱️ 剩餘 ${formatTime(qz.timeLimitSec - qz.elapsedSec)}`
      : `⏱️ 用時 ${formatTime(qz.elapsedSec)}`;

    const isTextQuestion = q.mode === "short" || q.mode === "long";
    const isLocked = !!qz.currentFeedback;

    // 建構題目作答區 HTML
    let answerAreaHtml = "";
    if (q.mode === "mc") {
      const letters = ["A", "B", "C", "D", "E", "F"];
      const selected = qz.draftAnswer || [];
      answerAreaHtml = `
        <div class="mc-list">
          ${q.shuffledOptions.map((opt, i) => {
            const isSel = selected.includes(opt);
            let extraCls = "";
            if (isLocked) {
              if (q.answer.includes(opt)) extraCls = "correct";
              else if (isSel) extraCls = "wrong";
            } else if (isSel) {
              extraCls = "selected";
            }
            return `
              <button class="mc-option ${extraCls} ${isLocked ? "disabled" : ""}" data-opt="${esc(opt)}" ${isLocked ? "disabled" : ""}>
                <span class="mc-letter">${letters[i]}</span>
                <span>${esc(opt)}</span>
              </button>
            `;
          }).join("")}
        </div>
      `;
    } else if (q.mode === "fill") {
      let html = esc(q.template);
      q.blanks.forEach((b, idx) => {
        const val = (qz.draftAnswer && qz.draftAnswer[b.id]) || "";
        const inputTag = `<input type="text" class="inline-blank" data-blank="${b.id}" value="${esc(val)}" placeholder="第${idx + 1}空（繁簡皆可）" ${isLocked ? "disabled" : ""} />`;
        html = html.replace(`___${b.id}___`, inputTag);
      });
      answerAreaHtml = `
        <div class="fill-template">${html}</div>
        ${!isLocked ? `<div style="margin-top:8px;font-size:12.5px;color:var(--ink-muted);">💡 支援繁體或簡體中文輸入，亦可使用手機鍵盤語音聽寫功能。</div>` : ""}
      `;
    } else if (q.mode === "table") {
      answerAreaHtml = `
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr>${q.headers.map(h => `<th>${esc(h)}</th>`).join("")}</tr></thead>
            <tbody>
              ${q.rows.map(row => `
                <tr>
                  ${row.map(cell => {
                    if (cell && typeof cell === "object" && cell.blank) {
                      const val = (qz.draftAnswer && qz.draftAnswer[cell.id]) || "";
                      return `<td><input type="text" class="form-input table-blank-input" data-blank="${cell.id}" value="${esc(val)}" placeholder="${esc(cell.placeholder || "填寫答案")}" style="padding:7px 9px;font-size:14px;" ${isLocked ? "disabled" : ""} /></td>`;
                    }
                    return `<td>${esc(cell)}</td>`;
                  }).join("")}
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
        ${!isLocked ? `<div style="margin-top:8px;font-size:12.5px;color:var(--ink-muted);">💡 繁體、簡體中文均可接受。</div>` : ""}
      `;
    } else if (q.mode === "match") {
      const pairNumbers = {};
      let counter = 1;
      Object.keys(qz.matchPairs).forEach(lId => { pairNumbers[lId] = counter++; });

      answerAreaHtml = `
        <p style="font-size:13.5px;color:var(--ink-muted);margin:0 0 10px;">👆 操作方法：先點選左欄一項，再點選右欄對應的配對項目（再點可重新配對）。</p>
        <div class="match-grid">
          <div>
            <div class="match-col-title">甲欄（題項）</div>
            ${q.shuffledLeft.map(item => {
              const isPaired = qz.matchPairs[item.id] !== undefined;
              const isActive = qz.matchActiveLeft === item.id;
              return `
                <button class="match-item ${isActive ? "active-left" : isPaired ? "paired" : ""}" data-mleft="${item.id}" ${isLocked ? "disabled" : ""}>
                  ${isPaired ? `<span class="match-badge">配對 ${pairNumbers[item.id]}</span>` : ""}${esc(item.text)}
                </button>
              `;
            }).join("")}
          </div>
          <div>
            <div class="match-col-title">乙欄（選項）</div>
            ${q.shuffledRight.map(item => {
              const matchedLeftId = Object.keys(qz.matchPairs).find(k => Number(qz.matchPairs[k]) === item.id);
              return `
                <button class="match-item ${matchedLeftId !== undefined ? "paired" : ""}" data-mright="${item.id}" ${isLocked ? "disabled" : ""}>
                  ${matchedLeftId !== undefined ? `<span class="match-badge">配對 ${pairNumbers[matchedLeftId]}</span>` : ""}${esc(item.text)}
                </button>
              `;
            }).join("")}
          </div>
        </div>
      `;
    } else if (q.mode === "order") {
      answerAreaHtml = `
        <p style="font-size:13.5px;color:var(--ink-muted);margin:0 0 10px;">👆 使用「上移 ▲／下移 ▼」按鈕，由第 1 項至最後一項排好正確次序：</p>
        <div class="order-list">
          ${qz.orderList.map((text, idx) => `
            <div class="order-item">
              <span class="order-num">${idx + 1}</span>
              <span class="order-text">${esc(text)}</span>
              ${!isLocked ? `
                <div class="order-controls">
                  <button class="btn btn-soft btn-sm order-up" data-idx="${idx}" ${idx === 0 ? "disabled" : ""}>▲</button>
                  <button class="btn btn-soft btn-sm order-down" data-idx="${idx}" ${idx === qz.orderList.length - 1 ? "disabled" : ""}>▼</button>
                </div>
              ` : ""}
            </div>
          `).join("")}
        </div>
      `;
    } else if (isTextQuestion) {
      answerAreaHtml = `
        ${!isLocked ? `
          <div class="input-mode-bar">
            <button class="input-pill ${qz.inputMode === "keyboard" ? "active" : ""}" data-imode="keyboard">⌨️ 鍵盤輸入（繁／簡）</button>
            <button class="input-pill ${qz.inputMode === "voice" ? "active" : ""}" data-imode="voice">🎤 語音輸入</button>
            <button class="input-pill ${qz.inputMode === "handwrite" ? "active" : ""}" data-imode="handwrite">✍️ 手寫／拍照作答</button>
          </div>

          ${qz.inputMode === "voice" ? `
            <div class="voice-bar ${isRecording ? "voice-recording" : ""}">
              <select id="voiceLangSelect" class="form-select" style="width:auto;padding:6px 10px;font-size:13.5px;">
                <option value="zh-HK" ${speechLang === "zh-HK" ? "selected" : ""}>廣東話（香港）</option>
                <option value="zh-TW" ${speechLang === "zh-TW" ? "selected" : ""}>普通話／國語（繁體）</option>
                <option value="zh-CN" ${speechLang === "zh-CN" ? "selected" : ""}>普通話（簡體）</option>
              </select>
              <button id="btnToggleVoice" class="btn ${isRecording ? "btn-cinnabar" : "btn-primary"} btn-sm">
                ${isRecording ? "⏹️ 停止收音" : "🎙️ 開始語音輸入"}
              </button>
              <span style="font-size:13px;color:var(--ink-muted);">${isRecording ? "正在聆聽，請清晰說出你的答案…" : "說出的文字將自動輸入下方答題方框"}</span>
            </div>
          ` : ""}

          ${qz.inputMode === "handwrite" ? `
            <div class="handwrite-box">
              <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
                <strong style="font-size:13.5px;">✍️ 螢幕手寫板 或 📷 拍攝紙本手寫作答</strong>
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                  <button id="btnClearCanvas" class="btn btn-soft btn-sm">清除筆跡</button>
                  <button id="btnSaveCanvas" class="btn btn-outline btn-sm">將手寫板存為作答圖片</button>
                  <label class="btn btn-primary btn-sm" style="cursor:pointer;margin:0;">
                    📷 拍照／選取手寫相片
                    <input id="photoUploadInput" type="file" accept="image/*" capture="environment" style="display:none;" />
                  </label>
                </div>
              </div>
              <canvas id="hwCanvas" class="hw-canvas"></canvas>
              ${qz.draftImageData ? `
                <div style="margin-top:8px;">
                  <span class="tag" style="background:var(--jade-light);color:var(--jade);">✅ 已附加手寫／拍照影像</span>
                  <br/><img src="${qz.draftImageData}" alt="手寫作答預覽" class="photo-preview" />
                </div>
              ` : ""}
              <div style="font-size:12.5px;color:var(--ink-muted);margin-top:6px;">
                提示：你亦可同時在下方文字框補充關鍵字（或由老師於後台設定 Gemini API 啟用自動手寫辨識批改）。
              </div>
            </div>
          ` : ""}
        ` : ""}

        <textarea id="textAnswerBox" class="form-textarea" rows="${q.mode === "long" ? 5 : 4}" placeholder="請在此輸入你的答案（接受繁體及簡體中文，建議分點作答更清晰）…" ${isLocked ? "disabled" : ""}>${esc(qz.draftAnswer || "")}</textarea>
      `;
    }

    // 即時批改回饋區
    let feedbackHtml = "";
    if (qz.currentFeedback) {
      const fb = qz.currentFeedback;
      const cls = fb.isFull ? "full" : fb.isPartial ? "partial" : "miss";
      const isLast = qz.currentIndex === qz.questions.length - 1;
      feedbackHtml = `
        <div class="feedback-card ${cls}">
          <div class="fb-header">
            <strong style="font-size:17px;">${fb.isFull ? "🎉 批改完成：滿分過關！" : fb.isPartial ? "💪 批改完成：部分得分！" : "🌱 批改完成：再接再厲！"} ${fb.gradedBy === "ai" ? "<span class='tag'>AI 深度評閱</span>" : ""}</strong>
            <span class="fb-score-badge">得分：${fb.earned} / ${fb.maxMarks} 分</span>
          </div>

          <p class="fb-praise">${esc(fb.praise)}</p>

          <div class="fb-compare">
            <div class="fb-box">
              <h5>📝 你的答案</h5>
              <div>${esc(fb.userAnswerText)}</div>
            </div>
            <div class="fb-box">
              <h5>✅ 評分參考</h5>
              <div>${esc(fb.modelAnswer)}</div>
              ${fb.explanation ? `<div style="margin-top:6px;font-size:13px;color:var(--ink-muted);">【解析】${esc(fb.explanation)}</div>` : ""}
            </div>
          </div>

          ${fb.strengths.length ? `
            <div>
              <strong style="font-size:13.5px;color:#166534;">👍 得分重點／值得讚賞之處：</strong>
              <ul class="fb-list good">${fb.strengths.map(s => `<li>${esc(s)}</li>`).join("")}</ul>
            </div>
          ` : ""}

          ${fb.improvements.length ? `
            <div>
              <strong style="font-size:13.5px;color:#9a3412;">🔍 有待改善之處：</strong>
              <ul class="fb-list warn">${fb.improvements.map(s => `<li>${esc(s)}</li>`).join("")}</ul>
            </div>
          ` : ""}

          <div class="fb-keypoint">
            <strong>📌 本題學習重點：</strong>${esc(fb.keyPoint)}
          </div>

          <div style="margin-top:16px;text-align:right;">
            <button id="btnNextQuestion" class="btn btn-primary" style="padding:12px 26px;">
              ${isLast ? "完成最後一題・查看成績總結 🏆" : "下一題 ➔"}
            </button>
          </div>
        </div>
      `;
    }

    root.innerHTML = `
      <div class="quiz-topbar">
        <button id="btnQuizBack" class="btn btn-soft btn-sm">← 退回前頁</button>
        <div class="quiz-meta">
          <span>${esc(qz.lessonTitle)} ・ ${esc(qz.modeLabel)}</span>
          <span class="tag">第 ${qz.currentIndex + 1} / ${qz.questions.length} 題</span>
          <span class="tag" style="background:var(--purple-light);color:var(--purple);">🎲 隨機題序・選項洗牌</span>
          <span id="quizTimerDisplay" class="timer-pill">${timerText}</span>
          <span class="score-pill">累計：${qz.earnedSoFar} / ${qz.totalMax} 分</span>
        </div>
      </div>

      <div class="progress-bar-wrap">
        <div class="progress-bar-fill" style="width:${pct}%"></div>
      </div>

      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            ${lessonObj ? `<span class="tag">${lessonObj.icon} 《${esc(lessonObj.title)}》</span>` : ""}
            <span class="tag" style="background:var(--purple-light);color:var(--purple);">${esc(modeNames[q.mode] || q.mode)}</span>
          </div>
          <span style="font-weight:800;color:var(--cinnabar);">本題滿分：${q.marks} 分</span>
        </div>

        ${q.passage ? `<div class="passage-box">${esc(q.passage)}</div>` : ""}
        <p class="q-prompt">${esc(q.prompt)}</p>

        <!-- 答題方框上方提供「拆題步驟提示 (Hint)」及「作答內容提示」 -->
        <div class="hint-toolbar">
          <button id="btnHintStep" class="btn btn-soft btn-sm">🧩 拆題步驟提示 (Hint) ${qz.showHintStep ? "▲" : "▼"}</button>
          <button id="btnHintContent" class="btn btn-soft btn-sm">💡 作答內容提示 ${qz.showHintContent ? "▲" : "▼"}</button>
        </div>
        ${qz.showHintStep ? `<div class="hint-panel"><strong>🧩 拆題步驟提示：</strong>${esc(q.hintStep)}</div>` : ""}
        ${qz.showHintContent ? `<div class="hint-panel"><strong>💡 作答內容提示：</strong>${esc(q.hintContent)}</div>` : ""}

        ${answerAreaHtml}

        ${!isLocked ? `
          <div style="margin-top:18px;display:flex;justify-content:flex-end;gap:10px;">
            <button id="btnSubmitAnswer" class="btn btn-cinnabar" style="padding:12px 28px;">提交此題並即時批改 ✓</button>
          </div>
        ` : ""}

        ${feedbackHtml}
      </div>
    `;

    // ---- 綁定作答區事件 ----
    document.getElementById("btnQuizBack").onclick = () => {
      confirmExitQuiz(() => {
        if (qz.lessonId === "cross_exam" || qz.lessonId === "blitz60") navigate("student_hub");
        else navigate("lesson_modes");
      });
    };

    document.getElementById("btnHintStep").onclick = () => {
      captureCurrentInputs();
      qz.showHintStep = !qz.showHintStep;
      render();
    };
    document.getElementById("btnHintContent").onclick = () => {
      captureCurrentInputs();
      qz.showHintContent = !qz.showHintContent;
      render();
    };

    if (!isLocked) {
      if (q.mode === "mc") {
        root.querySelectorAll(".mc-option").forEach(btn => {
          btn.onclick = () => {
            const val = btn.dataset.opt;
            if (q.multiSelect) {
              const arr = qz.draftAnswer || [];
              const idx = arr.indexOf(val);
              if (idx >= 0) arr.splice(idx, 1);
              else arr.push(val);
              qz.draftAnswer = arr;
            } else {
              qz.draftAnswer = [val];
            }
            render();
          };
        });
      }

      if (q.mode === "match") {
        root.querySelectorAll("[data-mleft]").forEach(btn => {
          btn.onclick = () => {
            qz.matchActiveLeft = Number(btn.dataset.mleft);
            render();
          };
        });
        root.querySelectorAll("[data-mright]").forEach(btn => {
          btn.onclick = () => {
            if (qz.matchActiveLeft === null) {
              showToast("請先點選甲欄（左邊）的項目！");
              return;
            }
            const rightId = Number(btn.dataset.mright);
            // 移除原本佔用該右項目的舊配對
            Object.keys(qz.matchPairs).forEach(k => {
              if (Number(qz.matchPairs[k]) === rightId) delete qz.matchPairs[k];
            });
            qz.matchPairs[qz.matchActiveLeft] = rightId;
            qz.matchActiveLeft = null;
            render();
          };
        });
      }

      if (q.mode === "order") {
        root.querySelectorAll(".order-up").forEach(btn => {
          btn.onclick = () => {
            const i = Number(btn.dataset.idx);
            if (i > 0) {
              [qz.orderList[i - 1], qz.orderList[i]] = [qz.orderList[i], qz.orderList[i - 1]];
              render();
            }
          };
        });
        root.querySelectorAll(".order-down").forEach(btn => {
          btn.onclick = () => {
            const i = Number(btn.dataset.idx);
            if (i < qz.orderList.length - 1) {
              [qz.orderList[i + 1], qz.orderList[i]] = [qz.orderList[i], qz.orderList[i + 1]];
              render();
            }
          };
        });
      }

      if (isTextQuestion) {
        root.querySelectorAll("[data-imode]").forEach(btn => {
          btn.onclick = () => {
            captureCurrentInputs();
            if (speechRec && isRecording) {
              try { speechRec.stop(); } catch (e) {}
              isRecording = false;
            }
            qz.inputMode = btn.dataset.imode;
            render();
          };
        });

        // 語音輸入（Web Speech API）
        const langSel = document.getElementById("voiceLangSelect");
        if (langSel) langSel.onchange = () => { speechLang = langSel.value; };
        const voiceBtn = document.getElementById("btnToggleVoice");
        if (voiceBtn) {
          voiceBtn.onclick = () => toggleVoiceInput();
        }

        // 手寫畫板與拍照上傳
        if (qz.inputMode === "handwrite") {
          setupHandwritingCanvas();
        }
      }

      const submitBtn = document.getElementById("btnSubmitAnswer");
      if (submitBtn) {
        submitBtn.onclick = () => submitCurrentQuestion();
      }
    } else {
      const nextBtn = document.getElementById("btnNextQuestion");
      if (nextBtn) {
        nextBtn.onclick = () => {
          if (qz.currentIndex < qz.questions.length - 1) {
            qz.currentIndex++;
            initQuestionDraft();
            render();
            window.scrollTo({ top: 0, behavior: "smooth" });
          } else {
            finishQuiz(false);
          }
        };
      }
    }
  }

  function captureCurrentInputs() {
    const qz = state.quiz;
    if (!qz) return;
    const q = qz.questions[qz.currentIndex];
    if (q.mode === "fill" || q.mode === "table") {
      const map = {};
      root.querySelectorAll("[data-blank]").forEach(inp => {
        map[inp.dataset.blank] = inp.value;
      });
      qz.draftAnswer = map;
    } else if (q.mode === "short" || q.mode === "long") {
      const ta = document.getElementById("textAnswerBox");
      if (ta) qz.draftAnswer = ta.value;
    }
  }

  function toggleVoiceInput() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      showToast("此瀏覽器暫不支援語音辨識，建議使用 Chrome、Edge 或 Safari，或使用手機鍵盤麥克風！");
      return;
    }
    captureCurrentInputs();
    if (isRecording && speechRec) {
      speechRec.stop();
      isRecording = false;
      render();
      return;
    }
    speechRec = new SpeechRecognition();
    speechRec.lang = speechLang;
    speechRec.continuous = true;
    speechRec.interimResults = false;
    speechRec.onresult = (event) => {
      let transcript = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) {
          transcript += event.results[i][0].transcript;
        }
      }
      if (transcript) {
        const ta = document.getElementById("textAnswerBox");
        const current = ta ? ta.value : (state.quiz.draftAnswer || "");
        const updated = current ? (current + transcript) : transcript;
        state.quiz.draftAnswer = updated;
        if (ta) ta.value = updated;
        showToast("已輸入語音文字 ✓");
      }
    };
    speechRec.onerror = (e) => {
      isRecording = false;
      showToast("語音輸入未成功（請確認已允許麥克風權限）：" + e.error);
      render();
    };
    speechRec.onend = () => {
      isRecording = false;
      if (state.view === "quiz" && state.quiz && !state.quiz.currentFeedback) {
        captureCurrentInputs();
        render();
      }
    };
    try {
      speechRec.start();
      isRecording = true;
      render();
    } catch (e) {
      showToast("無法啟動麥克風，請檢查瀏覽器權限。");
    }
  }

  function setupHandwritingCanvas() {
    const canvas = document.getElementById("hwCanvas");
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.max(300, Math.floor(rect.width));
    canvas.height = 210;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#1d4e5f";
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    let drawing = false;
    function getPos(e) {
      const r = canvas.getBoundingClientRect();
      const pt = e.touches ? e.touches[0] : e;
      return {
        x: (pt.clientX - r.left) * (canvas.width / r.width),
        y: (pt.clientY - r.top) * (canvas.height / r.height)
      };
    }
    const startDraw = (e) => {
      e.preventDefault();
      drawing = true;
      const p = getPos(e);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
    };
    const moveDraw = (e) => {
      if (!drawing) return;
      e.preventDefault();
      const p = getPos(e);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    };
    const endDraw = () => { drawing = false; };

    canvas.addEventListener("mousedown", startDraw);
    canvas.addEventListener("mousemove", moveDraw);
    window.addEventListener("mouseup", endDraw);
    canvas.addEventListener("touchstart", startDraw, { passive: false });
    canvas.addEventListener("touchmove", moveDraw, { passive: false });
    canvas.addEventListener("touchend", endDraw);

    const clearBtn = document.getElementById("btnClearCanvas");
    if (clearBtn) {
      clearBtn.onclick = () => {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      };
    }
    const saveBtn = document.getElementById("btnSaveCanvas");
    if (saveBtn) {
      saveBtn.onclick = () => {
        captureCurrentInputs();
        state.quiz.draftImageData = canvas.toDataURL("image/jpeg", 0.75);
        showToast("已將手寫板筆跡存為作答圖片 ✓");
        render();
      };
    }
    const photoInput = document.getElementById("photoUploadInput");
    if (photoInput) {
      photoInput.onchange = (ev) => {
        const file = ev.target.files && ev.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          captureCurrentInputs();
          state.quiz.draftImageData = reader.result;
          showToast("已成功上載手寫相片 ✓");
          render();
        };
        reader.readAsDataURL(file);
      };
    }
  }

  async function submitCurrentQuestion() {
    const qz = state.quiz;
    const q = qz.questions[qz.currentIndex];
    captureCurrentInputs();
    if (speechRec && isRecording) {
      try { speechRec.stop(); } catch (e) {}
      isRecording = false;
    }

    let userAnswer;
    if (q.mode === "mc") {
      if (!qz.draftAnswer || qz.draftAnswer.length === 0) {
        showToast("請先點選你的答案！");
        return;
      }
      userAnswer = qz.draftAnswer;
    } else if (q.mode === "fill" || q.mode === "table") {
      userAnswer = qz.draftAnswer || {};
    } else if (q.mode === "match") {
      if (Object.keys(qz.matchPairs).length < q.pairs.length) {
        showToast("請完成全部配對項目後再提交！");
        return;
      }
      userAnswer = qz.matchPairs;
    } else if (q.mode === "order") {
      userAnswer = qz.orderList;
    } else {
      userAnswer = { text: qz.draftAnswer || "", imageData: qz.draftImageData };
      if (!userAnswer.text.trim() && !userAnswer.imageData) {
        showToast("請先輸入答案、語音作答或上載手寫相片！");
        return;
      }
    }

    const submitBtn = document.getElementById("btnSubmitAnswer");
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "老師批改中…";
    }

    const apiKey = window.STORAGE.getSettings().geminiApiKey;
    const fb = await window.GRADING_ENGINE.gradeWithOptionalAI(q, userAnswer, apiKey);

    qz.currentFeedback = fb;
    qz.earnedSoFar += fb.earned;
    qz.gradedSoFarMax += fb.maxMarks;
    qz.results.push({
      id: q.id,
      lessonId: q.lessonId,
      promptShort: q.prompt.slice(0, 32) + (q.prompt.length > 32 ? "…" : ""),
      earned: fb.earned,
      maxMarks: fb.maxMarks,
      userAnswerText: fb.userAnswerText,
      modelAnswer: fb.modelAnswer
    });

    render();
    setTimeout(() => {
      const fbEl = root.querySelector(".feedback-card");
      if (fbEl) fbEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }, 60);
  }

  // ---- 60 秒跨課限時挑戰：護榜防盲撳版（0.8s讀題鎖 + 答錯鎖2.5s扣3s + 三面軍令 + ≥70%且≥3題入榜） ----
  function renderBlitzQuiz() {
    const qz = state.quiz;
    const q = qz.questions[qz.currentIndex];
    if (!q) return finishQuiz(false);
    const lessonObj = getLessonById(q.lessonId);
    const leftSec = Math.max(0, qz.timeLimitSec - qz.elapsedSec - (qz.blitzPenaltySec || 0));
    const letters = ["A", "B", "C", "D", "E", "F"];
    const flash = qz.blitzFlash;
    const locked = !!flash || !!qz.blitzReadLocked;
    const livesHtml = "❤️".repeat(Math.max(0, qz.blitzLives)) + "🖤".repeat(Math.max(0, qz.blitzMaxLives - qz.blitzLives));
    const curPct = qz.results.length > 0 ? Math.round((qz.blitzCorrectCount / qz.results.length) * 100) : 100;

    root.innerHTML = `
      <div class="blitz-hud">
        <div style="display:flex;align-items:center;gap:10px;">
          <button id="btnBlitzExit" class="btn btn-sm" style="background:rgba(255,255,255,0.18);color:#fff;border:none;">← 退出</button>
          <div>
            <div style="font-size:15px;font-weight:900;">⚡ 60 秒跨課限時挑戰（護榜防盲撳版）</div>
            <div style="font-size:12px;opacity:0.9;">已答 ${qz.results.length} 題 ・ 答對 ${qz.blitzCorrectCount} 題（${curPct}%） ・ 錯 3 題即收兵</div>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <span class="blitz-lives-pill" title="三面軍令（錯 3 題即收兵）">${livesHtml}</span>
          <span class="blitz-combo-pill ${qz.blitzStreak >= 3 ? "hot" : ""}">🔥 連對 x${qz.blitzStreak}</span>
          <span class="blitz-combo-pill" style="background:#fff;color:#b83b2a;">得分 ${qz.earnedSoFar}</span>
          <span id="quizTimerDisplay" class="quiz-timer ${leftSec <= 15 ? "urgent" : ""}" style="margin:0;">⏱️ 剩餘 ${formatTime(leftSec)}</span>
        </div>
      </div>

      <div class="card">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;flex-wrap:wrap;">
          <span class="tag">${lessonObj ? `${lessonObj.icon} 《${esc(lessonObj.title)}》` : "跨課挑戰"}</span>
          <span id="blitzReadHint" class="tag" style="background:${flash ? (flash.correct ? "#dcfce7" : "#fee2e2") : (qz.blitzReadLocked ? "#fef3c7" : "#d1fae5")};color:${flash ? (flash.correct ? "#166534" : "#991b1b") : (qz.blitzReadLocked ? "#92400e" : "#065f46")};">
            ${flash ? (flash.correct ? "✅ 準確命中！切換下一題…" : "⏳ 罰時冷卻 2.5 秒・請細閱正解") : (qz.blitzReadLocked ? "👀 讀題保護中 (0.8s)…" : "🟢 可作答・請審題點選")}
          </span>
        </div>

        <h3 class="question-prompt" style="margin-bottom:14px;">第 ${qz.currentIndex + 1} 題：${esc(q.prompt)}</h3>

        <div class="mc-list">
          ${q.shuffledOptions.map((opt, i) => {
            let cls = qz.blitzReadLocked && !flash ? "read-lock" : "";
            if (flash) {
              if (q.answer.includes(opt)) cls = "correct";
              else if (flash.picked === opt) cls = "wrong";
              else cls = "read-lock";
            }
            return `
              <button class="mc-option blitz-opt ${cls} ${locked ? "disabled" : ""}" data-opt="${esc(opt)}" ${locked ? "disabled" : ""}>
                <span class="mc-letter">${letters[i]}</span>
                <span>${esc(opt)}</span>
              </button>
            `;
          }).join("")}
        </div>

        ${flash ? `
          <div style="margin-top:12px;text-align:center;font-size:15px;font-weight:800;color:${flash.correct ? "var(--jade)" : "var(--cinnabar)"};">
            ${flash.correct
              ? `✅ 答對！+${flash.gained} 分${flash.comboBonus > 0 ? `（含連擊獎勵 +${flash.comboBonus}！）` : ""}`
              : (qz.blitzLives <= 0
                  ? `💔 三面軍令耗盡・收兵結算！正確答案：${esc((q.answer || []).join("、"))}`
                  : `❌ 答錯！扣 3 秒並鎖定 2.5 秒・正確答案：${esc((q.answer || []).join("、"))}`)}
          </div>
        ` : ""}
      </div>
    `;

    document.getElementById("btnBlitzExit").onclick = () => {
      confirmExitQuiz(() => navigate("student_hub"));
    };

    if (!flash) {
      root.querySelectorAll(".blitz-opt").forEach(btn => {
        btn.onclick = () => {
          if (qz.finished || qz.blitzFlash || qz.blitzReadLocked) return;
          const picked = btn.dataset.opt;
          const isCorrect = Array.isArray(q.answer) && q.answer.includes(picked);
          let gained = 0;
          let comboBonus = 0;
          if (isCorrect) {
            qz.blitzCorrectCount += 1;
            qz.blitzStreak += 1;
            if (qz.blitzStreak > qz.blitzBestStreak) qz.blitzBestStreak = qz.blitzStreak;
            comboBonus = (qz.blitzStreak % 3 === 0) ? 5 : 0;
            gained = 10 + comboBonus;
            qz.earnedSoFar += gained;
          } else {
            qz.blitzStreak = 0;
            qz.blitzLives = Math.max(0, qz.blitzLives - 1);
            qz.blitzPenaltySec = (qz.blitzPenaltySec || 0) + 3;
          }
          qz.results.push({
            qId: q.id,
            promptShort: q.prompt.length > 36 ? q.prompt.slice(0, 36) + "…" : q.prompt,
            earned: gained,
            maxMarks: 10,
            userAnswerText: picked,
            modelAnswer: (q.answer || []).join("、")
          });
          qz.blitzFlash = { picked, correct: isCorrect, gained, comboBonus };
          render();

          const remainAfter = qz.timeLimitSec - qz.elapsedSec - (qz.blitzPenaltySec || 0);
          if (!isCorrect && (qz.blitzLives <= 0 || remainAfter <= 0)) {
            qz.blitzEndedByLives = qz.blitzLives <= 0;
            blitzStepTimer = setTimeout(() => {
              if (!state.quiz || state.quiz !== qz || qz.finished) return;
              finishQuiz(remainAfter <= 0 && qz.blitzLives > 0);
            }, 1400);
          } else {
            const delayMs = isCorrect ? 420 : 2500;
            blitzStepTimer = setTimeout(() => {
              if (!state.quiz || state.quiz !== qz || qz.finished) return;
              qz.blitzFlash = null;
              if (qz.currentIndex + 1 < qz.questions.length) {
                qz.currentIndex += 1;
                render();
                armBlitzReadLock();
              } else {
                finishQuiz(false);
              }
            }, delayMs);
          }
        };
      });
    }
  }

  async function finishQuiz(timedOut) {
    const qz = state.quiz;
    if (!qz || qz.finished) return;
    stopTimersAndSpeech();
    qz.finished = true;
    const durationSec = Math.min(qz.timeLimitSec || 99999, Math.max(1, Math.floor((Date.now() - qz.startedAt) / 1000)));
    let finalMax = qz.totalMax;
    let pct = qz.totalMax > 0 ? Math.round((qz.earnedSoFar / qz.totalMax) * 100) : 0;
    let invalidAttempt = false;
    let invalidReason = "";

    if (qz.isBlitz) {
      const attempted = qz.results.length;
      finalMax = Math.max(10, attempted * 10);
      pct = attempted > 0 ? Math.round((qz.blitzCorrectCount / attempted) * 100) : 0;
      qz.totalMax = finalMax;
      if (pct < 70 || qz.blitzCorrectCount < 3) {
        invalidAttempt = true;
        invalidReason = `本局準確率 ${pct}%（須 ≥ 70%）或答對 ${qz.blitzCorrectCount} 題（須 ≥ 3 題），未達護榜有效門檻，故 0 戰功且不計入排行榜。`;
      }
    }

    // 計算本次完成前已解鎖的徽章與榮譽狀
    let prevBadgeIds = new Set();
    let prevCertIds = new Set();
    const isStudent = state.user && state.user.role === "student";
    if (isStudent && window.HONORS_ENGINE) {
      const beforeRecs = window.STORAGE.getMyRecords();
      const beforeLb = (window.STORAGE.getLeaderboards() || {}).all || [];
      const myAnon = state.user.anonId;
      const beforeXp = (beforeLb.find(x => x.anonId === myAnon) || {}).xp || 0;
      const beforeH = window.HONORS_ENGINE.evaluateHonors(beforeRecs, beforeXp);
      prevBadgeIds = new Set(beforeH.unlockedBadges.map(b => b.id));
      prevCertIds = new Set(beforeH.unlockedCertificates.map(c => c.id));
    }

    qz.finalDuration = durationSec;
    qz.finalPct = pct;
    qz.timedOut = timedOut;
    qz.invalidAttempt = invalidAttempt;
    qz.invalidReason = invalidReason;
    qz.newlyUnlockedBadges = [];
    qz.newlyUnlockedCerts = [];
    qz.blitzCapReached = false;
    qz.practiceCapReached = false;
    qz.lowQualityAttempt = false;

    if (isStudent && !invalidAttempt) {
      let modeSuffix = qz.blitzEndedByLives ? "（三面軍令耗盡）" : (timedOut && !qz.isBlitz ? "（逾時交卷）" : "");
      if (!qz.isBlitz) {
        const qCount = qz.results.length;
        const tooFast = qCount >= 3 && durationSec > 0 && (durationSec / qCount) < 1.5;
        if (pct < 50 || tooFast) {
          qz.lowQualityAttempt = true;
        } else {
          const todaySameCount = window.STORAGE.getTodayModeCount ? window.STORAGE.getTodayModeCount(qz.lessonId, qz.modeLabel) : 0;
          if (todaySameCount >= 2) {
            qz.practiceCapReached = true;
            modeSuffix += "（溫習模式）";
          }
        }
      }
      await window.STORAGE.addRecord({
        lessonId: qz.lessonId,
        lessonTitle: qz.lessonTitle,
        modeLabel: qz.modeLabel + modeSuffix,
        score: qz.earnedSoFar,
        maxScore: finalMax,
        percentage: pct,
        durationSec,
        details: qz.results
      });
      if (window.HONORS_ENGINE) {
        const afterRecs = window.STORAGE.getMyRecords();
        const afterLb = (window.STORAGE.getLeaderboards() || {}).all || [];
        const myAnon = state.user.anonId;
        const afterXp = (afterLb.find(x => x.anonId === myAnon) || {}).xp || 0;
        const afterH = window.HONORS_ENGINE.evaluateHonors(afterRecs, afterXp);
        qz.newlyUnlockedBadges = afterH.unlockedBadges.filter(b => !prevBadgeIds.has(b.id));
        qz.newlyUnlockedCerts = afterH.unlockedCertificates.filter(c => !prevCertIds.has(c.id));
      }
    }

    navigate("quiz_summary");
  }

  function renderQuizSummary() {
    const qz = state.quiz;
    if (!qz) return navigate("student_hub");
    const pct = qz.finalPct;
    const stars = pct >= 90 ? "⭐⭐⭐⭐⭐" : pct >= 75 ? "⭐⭐⭐⭐" : pct >= 60 ? "⭐⭐⭐" : pct >= 40 ? "⭐⭐" : "⭐";
    const displayWho = (state.user && (state.user.displayName || state.user.maskedName || state.user.name)) || "同學";
    const message = pct >= 90
      ? `太厲害了，${displayWho}！你已經穩操勝券，對這批指定篇章瞭如指掌，期考必定大放異彩！🏆`
      : pct >= 75
        ? `表現非常優秀，${displayWho}！大部分核心評核重點都掌握得很好，針對錯題再溫習一次就更完美了！👏`
        : pct >= 55
          ? `做得好，${displayWho}！你已建立不錯的基礎，建議配合「溫習工具箱」重溫字詞和概念圖，再挑戰一次必定大躍進！💪`
          : `感謝你堅持完成全部題目，${displayWho}！溫習從不怕起步慢，看看下面每題的評分參考，下次一定更進一步！🌱`;

    root.innerHTML = `
      <div class="card" style="text-align:center;">
        <div style="font-size:48px;">${qz.invalidAttempt ? "🛡️" : (pct >= 75 ? "🏆" : "🌟")}</div>
        <h2 class="page-title" style="margin-top:4px;">${qz.blitzEndedByLives ? "三面軍令耗盡・收兵結算" : (qz.timedOut ? "時間到！已自動交卷" : "恭喜完成全部挑戰！")}</h2>
        <p style="color:var(--ink-muted);margin:4px 0 0;">${esc(qz.lessonTitle)} ・ ${esc(qz.modeLabel)}</p>
        ${qz.invalidAttempt ? `<div style="max-width:640px;margin:12px auto 0;padding:12px 14px;border-radius:12px;background:#fee2e2;color:#991b1b;font-size:13.5px;font-weight:700;">🛡️ 護榜提醒：${esc(qz.invalidReason)}</div>` : ""}
        ${qz.lowQualityAttempt ? `<div style="max-width:640px;margin:12px auto 0;padding:12px 14px;border-radius:12px;background:#fee2e2;color:#991b1b;font-size:13.5px;font-weight:700;">🛡️ 護榜提醒：本次準確率低於 50% 或作答過快（平均每題低於 1.5 秒），未達有效練習門檻，不計入總積分與徽章次數。建議先細閱溫習工具箱再挑戰！</div>` : ""}
        ${qz.practiceCapReached ? `<div style="max-width:640px;margin:12px auto 0;padding:12px 14px;border-radius:12px;background:#fef3c7;color:#92400e;font-size:13.5px;font-weight:700;">📖 溫習模式：今日此篇章此模式已計滿首 2 次榜分，本次為自由溫習，不重複加總積分。歡迎繼續鞏固知識，或挑戰其他篇章／填充／問答模式賺取更高加權積分！</div>` : ""}
        ${qz.isBlitz && !qz.invalidAttempt ? `<div style="max-width:640px;margin:12px auto 0;padding:10px 14px;border-radius:12px;background:#ede9fe;color:#5b21b6;font-size:13px;font-weight:700;">⚡ 60 秒跨課限時挑戰專屬計入「⚡ 60 秒限時榜」（以單次最高分排名，不重複灌水入總積分殿堂榜）。</div>` : ""}
        <div class="summary-stars">${stars}</div>

        <div class="stats-grid" style="max-width:640px;margin:16px auto;">
          <div class="stat-card">
            <div class="stat-label">總得分</div>
            <div class="stat-value" style="color:var(--cinnabar);">${qz.earnedSoFar} / ${qz.totalMax}</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">準確率</div>
            <div class="stat-value" style="color:var(--jade);">${pct}%</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">總用時</div>
            <div class="stat-value">${formatTime(qz.finalDuration)}</div>
          </div>
        </div>

        <div class="fb-keypoint" style="max-width:640px;margin:0 auto 20px;text-align:left;">
          <strong>👩‍🏫 老師的鼓勵與讚賞：</strong>${esc(message)}
        </div>

        ${(qz.newlyUnlockedBadges && qz.newlyUnlockedBadges.length > 0) || (qz.newlyUnlockedCerts && qz.newlyUnlockedCerts.length > 0) ? `
          <div style="max-width:640px;margin:0 auto 20px;padding:14px 16px;border-radius:14px;background:#fff8eb;border:1.5px solid #e5b869;text-align:left;">
            <strong style="color:#92400e;">🎉 恭喜！你剛剛解鎖了全新榮譽：</strong>
            <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;">
              ${(qz.newlyUnlockedCerts || []).map(c => `<span class="tag" style="background:#fef3c7;color:#92400e;">${c.icon} ${esc(c.title)}（可下載 IG 榮譽狀）</span>`).join("")}
              ${(qz.newlyUnlockedBadges || []).map(b => `<span class="tag" style="background:#dcfce7;color:#166534;">${b.icon} 徽章【${esc(b.name)}】</span>`).join("")}
            </div>
          </div>
        ` : ""}
        ${state.user && state.user.role === "guest" ? `<p style="font-size:13.5px;color:var(--ink-muted);margin:-10px 0 18px;">🧭 訪客試玩模式：本次成績僅供即時檢視，不會儲存至後台或計入學生龍虎榜。</p>` : ""}

        <div style="display:flex;justify-content:center;gap:10px;flex-wrap:wrap;margin-bottom:22px;">
          <button id="btnRetryQuiz" class="btn btn-cinnabar">🎲 再挑戰一次（全新隨機次序）</button>
          <button id="btnViewBoard" class="btn btn-outline">🏆 查看多元榮譽榜</button>
          ${state.user && state.user.role === "student" ? `<button id="btnViewHonors" class="btn btn-outline">🎖️ 領取榮譽狀／徽章</button>` : ""}
          <button id="btnSummaryHub" class="btn btn-primary">🏠 返回大廳</button>
        </div>

        <div style="text-align:left;">
          <h3 style="font-size:17px;margin:0 0 10px;">📋 逐題成績回顧</h3>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>題號</th><th>題目摘要</th><th>你的答案</th><th>評分參考</th><th>得分</th></tr></thead>
              <tbody>
                ${qz.results.map((r, i) => `
                  <tr>
                    <td>第 ${i + 1} 題</td>
                    <td>${esc(r.promptShort)}</td>
                    <td>${esc(r.userAnswerText)}</td>
                    <td>${esc(r.modelAnswer)}</td>
                    <td><strong style="color:${r.earned >= r.maxMarks ? "var(--jade)" : r.earned > 0 ? "var(--amber)" : "var(--cinnabar)"};">${r.earned}/${r.maxMarks}</strong></td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    document.getElementById("btnSummaryHub").onclick = () => {
      state.hubTab = "lessons";
      navigate("student_hub");
    };
    document.getElementById("btnViewBoard").onclick = () => {
      state.hubTab = "leaderboard";
      if (qz.lessonId === "blitz60") state.lbScope = "blitz60";
      else if (qz.lessonId === "cross_exam") state.lbScope = "exam";
      navigate("student_hub");
    };
    const btnViewHonors = document.getElementById("btnViewHonors");
    if (btnViewHonors) {
      btnViewHonors.onclick = () => {
        state.hubTab = "honors";
        navigate("student_hub");
      };
    }
    document.getElementById("btnRetryQuiz").onclick = () => {
      if (qz.lessonId === "cross_exam") {
        showToast("🎲 已為你重新隨機抽題及洗牌選項！");
        startCrossLessonExam();
      } else if (qz.lessonId === "blitz60") {
        showToast("⚡ 60 秒跨課限時挑戰重新開始！");
        startBlitz60Challenge();
      } else {
        const freshQs = window.GRADING_ENGINE.getQuestionsForPractice(qz.lessonId, qz.category || "all", qz.mode || "all", qz.maxCount || 0);
        if (freshQs.length) {
          showToast("🎲 已為你重新隨機抽題及洗牌選擇題選項！");
          startQuizSession({
            lessonId: qz.lessonId,
            lessonTitle: qz.lessonTitle,
            modeLabel: qz.modeLabel,
            category: qz.category || "all",
            mode: qz.mode || "all",
            maxCount: qz.maxCount || 0,
            questions: freshQs,
            timeLimitSec: qz.timeLimitSec || 0
          });
        } else {
          navigate("lesson_modes");
        }
      }
    };
  }

  // =========================================================================
  // 第 3 層（老師介面：超級管理員全權後台 / 一般老師 Viewer + 新增學生名單）
  // =========================================================================
  function renderTeacherDashboard() {
    const isSuper = state.user && state.user.role === "super_admin";
    const adminData = window.STORAGE.getAdminData();
    const students = adminData.students || [];
    const teachers = adminData.teachers || [];
    const allRecords = enrichAdminRecords(adminData.records || []);
    const settings = window.STORAGE.getSettings();

    // 清理已不存在於雲端紀錄中的勾選 ID
    const validRecIds = new Set(allRecords.map(r => r.id));
    [...state.selectedRecordIds].forEach(id => {
      if (!validRecIds.has(id)) state.selectedRecordIds.delete(id);
    });

    // 套用篩選條件
    const f = state.filters;
    const filteredRecords = allRecords.filter(r => {
      if (f.role !== "all" && r.role !== f.role) return false;
      if (f.year !== "all" && String(r.year) !== f.year) return false;
      if (f.className !== "all" && String(r.className) !== f.className) return false;
      if (f.lessonId !== "all" && r.lessonId !== f.lessonId) return false;
      if (f.suspicious === "flagged" && !r.isSuspicious) return false;
      if (f.query) {
        const q = f.query.toLowerCase();
        const hay = `${r.name} ${r.email} ${r.className} ${r.classNo} ${r.lessonTitle} ${r.modeLabel} ${r.suspiciousReason || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const studentRecsCount = allRecords.filter(r => r.role === "student").length;
    const guestRecsCount = allRecords.filter(r => r.role === "guest").length;
    const avgPct = filteredRecords.length
      ? Math.round(filteredRecords.reduce((s, r) => s + Number(r.percentage || 0), 0) / filteredRecords.length)
      : 0;

    let tabContent = "";

    // ---- 老師／超級管理員實名數據引擎（由後端授權載入之完整學生名單與紀錄即時運算） ----
    function buildTeacherFullStats() {
      const stuMap = {};
      const classTotals = {};
      students.forEach(s => {
        const k = `${s.year}_${String(s.className || "").toUpperCase()}_${String(s.classNo || "").replace(/^0+/, "") || "0"}`;
        stuMap[k] = {
          key: k,
          year: s.year,
          className: String(s.className || "").toUpperCase(),
          classNo: String(s.classNo || "").replace(/^0+/, "") || "0",
          name: s.name,
          nickname: s.nickname || "",
          email: s.email || "",
          records: [],
          xp: 0,
          totalEarned: 0,
          totalMax: 0,
          attempts: 0,
          bestExamScore: 0,
          examAttempts: 0,
          bestExamDuration: 0,
          bestBlitzScore: 0,
          bestBlitzPct: 0,
          blitzAttempts: 0,
          lessonBest: {},
          days: new Set(),
          lessonSet: new Set(),
          pcts: []
        };
        const cn = stuMap[k].className;
        if (cn && cn !== "自訂") classTotals[cn] = (classTotals[cn] || 0) + 1;
      });

      const chrono = allRecords.filter(r => r.role === "student").slice().sort((a, b) => String(a.isoTime || "").localeCompare(String(b.isoTime || "")));
      const dailyModeCount = {};

      chrono.forEach(r => {
        const cn = String(r.className || "").toUpperCase();
        const cno = String(r.classNo || "").replace(/^0+/, "") || "0";
        const k = `${r.year}_${cn}_${cno}`;
        if (!stuMap[k]) {
          stuMap[k] = {
            key: k, year: r.year || "-", className: cn || "-", classNo: cno,
            name: r.name || "-", nickname: "", email: r.email || "",
            records: [], xp: 0, totalEarned: 0, totalMax: 0, attempts: 0,
            bestExamScore: 0, examAttempts: 0, bestExamDuration: 0, bestBlitzScore: 0, bestBlitzPct: 0, blitzAttempts: 0,
            lessonBest: {}, days: new Set(), lessonSet: new Set(), pcts: []
          };
        }
        const st = stuMap[k];
        st.records.push(r);
        const dayKey = String(r.isoTime || "").slice(0, 10) || String(r.timestamp || "").slice(0, 10);

        let isBlitzValid = false;
        let countForXp = false;
        let countForEffort = false;
        const weight = getModeWeight(r.lessonId, r.modeLabel);

        if (r.lessonId === "blitz60") {
          isBlitzValid = isBlitzRecordValid(r);
          // 60 秒跨課限時挑戰獨立計入 60 秒限時榜，不灌水入總積分殿堂榜
          countForXp = false;
          countForEffort = false;
        } else {
          const qEst = Array.isArray(r.details) && r.details.length > 0 ? r.details.length : Math.max(1, Math.round(Number(r.maxScore || 0) / 3));
          const tooFast = qEst >= 3 && Number(r.durationSec || 0) > 0 && (Number(r.durationSec) / qEst) < 1.5;
          const isValidPractice = Number(r.percentage || 0) >= 50 && !tooFast;
          if (isValidPractice) {
            const dmk = `${k}|${dayKey}|${r.lessonId}|${normModeKey(r.modeLabel)}`;
            dailyModeCount[dmk] = (dailyModeCount[dmk] || 0) + 1;
            if (dailyModeCount[dmk] <= 2) {
              countForXp = true;
              countForEffort = true;
            }
          }
        }

        if (countForEffort) {
          st.attempts += 1;
          if (dayKey) st.days.add(dayKey);
          if (r.lessonId) st.lessonSet.add(r.lessonId);
          st.pcts.push(Number(r.percentage || 0));
        }

        if (countForXp) {
          st.totalEarned += Number(r.score || 0);
          st.totalMax += Number(r.maxScore || 0);
          const pctRatio = r.maxScore > 0 ? (Number(r.score || 0) / Number(r.maxScore || 1)) : 0;
          const speedBonus = r.durationSec && r.durationSec < 900 && pctRatio >= 0.7 ? 20 : 0;
          const baseXp = Number(r.score || 0) * 10 + (pctRatio >= 0.9 ? 30 : pctRatio >= 0.75 ? 15 : 0) + speedBonus;
          st.xp += Math.round(baseXp * weight);
        }
        if (r.lessonId === "cross_exam") {
          st.examAttempts += 1;
          const dur = Number(r.durationSec || 0);
          if (Number(r.score || 0) > st.bestExamScore || (Number(r.score || 0) === st.bestExamScore && dur > 0 && (st.bestExamDuration === 0 || dur < st.bestExamDuration))) {
            st.bestExamScore = Number(r.score || 0);
            st.bestExamDuration = dur;
          }
        }
        if (r.lessonId === "blitz60" && isBlitzValid) {
          st.blitzAttempts += 1;
          if (Number(r.score || 0) > st.bestBlitzScore || (Number(r.score || 0) === st.bestBlitzScore && Number(r.percentage || 0) > st.bestBlitzPct)) {
            st.bestBlitzScore = Number(r.score || 0);
            st.bestBlitzPct = Number(r.percentage || 0);
          }
        }
        if (r.lessonId && r.lessonId !== "cross_exam" && r.lessonId !== "blitz60") {
          const pct = r.maxScore > 0 ? Math.round((Number(r.score || 0) / Number(r.maxScore || 1)) * 100) : Number(r.percentage || 0);
          const cur = st.lessonBest[r.lessonId];
          if (!cur) {
            st.lessonBest[r.lessonId] = { bestPct: pct, bestScore: Number(r.score || 0), bestMax: Number(r.maxScore || 0), attempts: countForEffort ? 1 : 0 };
          } else {
            if (countForEffort) cur.attempts += 1;
            if (pct > cur.bestPct || (pct === cur.bestPct && Number(r.score || 0) > cur.bestScore)) {
              cur.bestPct = pct;
              cur.bestScore = Number(r.score || 0);
              cur.bestMax = Number(r.maxScore || 0);
            }
          }
        }
      });

      const list = Object.values(stuMap).map(st => {
        const avgPct = st.totalMax > 0 ? Math.round((st.totalEarned / st.totalMax) * 100) : 0;
        const activeDays = st.days.size;
        const firstPct = st.pcts.length ? st.pcts[0] : 0;
        const bestAfter = st.pcts.length > 1 ? Math.max(...st.pcts.slice(1)) : firstPct;
        const improvement = Math.max(0, bestAfter - firstPct);
        const effortScore = activeDays * 30 + st.attempts * 8 + improvement + st.lessonSet.size * 15;
        const honors = window.HONORS_ENGINE ? window.HONORS_ENGINE.evaluateHonors(st.records, st.xp) : { unlockedBadges: [], unlockedCertificates: [], badges: [], certificates: [], metrics: {} };
        return { ...st, avgPct, activeDays, improvement, effortScore, honors };
      });
      return { list, classTotals };
    }

    if (state.teacherTab === "records") {
      const years = [...new Set(students.map(s => s.year).concat(allRecords.map(r => r.year).filter(Boolean)))];
      const classes = [...new Set(students.map(s => s.className).concat(allRecords.map(r => r.className).filter(Boolean)))];
      const flaggedInFilter = filteredRecords.filter(r => r.isSuspicious);
      const selectedCount = state.selectedRecordIds.size;
      const allFilteredSelected = filteredRecords.length > 0 && filteredRecords.every(r => state.selectedRecordIds.has(r.id));

      tabContent = `
        <div class="card">
          <div class="section-header">
            <div>
              <h3 class="page-title" style="font-size:20px;">📊 學生及訪客表現與使用紀錄</h3>
              <p class="page-subtitle">可按班別、特定學生、篇章或異常刷題狀態篩選，支援勾選批量刪除及一鍵匯出 CSV / TXT。</p>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button id="btnExportCSV" class="btn btn-jade btn-sm">📥 匯出 Google Sheet / CSV</button>
              <button id="btnExportTXT" class="btn btn-outline btn-sm">📄 匯出 TXT 報表</button>
            </div>
          </div>

          <div class="filter-bar">
            <select id="fltRole" class="form-select">
              <option value="all" ${f.role === "all" ? "selected" : ""}>全部身份（學生＋訪客）</option>
              <option value="student" ${f.role === "student" ? "selected" : ""}>只看學生</option>
              <option value="guest" ${f.role === "guest" ? "selected" : ""}>只看訪客</option>
            </select>
            <select id="fltYear" class="form-select">
              <option value="all">全部年份</option>
              ${years.map(y => `<option value="${esc(y)}" ${f.year === y ? "selected" : ""}>${esc(y)}</option>`).join("")}
            </select>
            <select id="fltClass" class="form-select">
              <option value="all">全部班別</option>
              ${classes.map(c => `<option value="${esc(c)}" ${f.className === c ? "selected" : ""}>${esc(c)}</option>`).join("")}
            </select>
            <select id="fltLesson" class="form-select">
              <option value="all">全部篇章／小測</option>
              <option value="cross_exam" ${f.lessonId === "cross_exam" ? "selected" : ""}>跨課綜合小測 (100分)</option>
              <option value="blitz60" ${f.lessonId === "blitz60" ? "selected" : ""}>⚡ 60秒跨課限時挑戰</option>
              ${window.APP_CONFIG.lessons.map(l => `<option value="${l.id}" ${f.lessonId === l.id ? "selected" : ""}>《${esc(l.title)}》</option>`).join("")}
            </select>
            <select id="fltSuspicious" class="form-select">
              <option value="all" ${f.suspicious === "all" ? "selected" : ""}>全部狀態</option>
              <option value="flagged" ${f.suspicious === "flagged" ? "selected" : ""}>⚠️ 只看異常／第3次+重複刷題</option>
            </select>
            <input id="fltQuery" type="text" class="form-input" placeholder="搜尋學生全名／班號／電郵…" value="${esc(f.query)}" />
          </div>

          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin:10px 0 12px;padding:10px 12px;border-radius:10px;background:#f8fafc;border:1px solid #e2e8f0;">
            <div style="font-size:13px;color:var(--ink-muted);">
              篩選共 <strong>${filteredRecords.length}</strong> 筆（含 <strong>${flaggedInFilter.length}</strong> 筆異常／第3次+刷題）｜已勾選 <strong style="color:var(--cinnabar);">${selectedCount}</strong> 筆
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
              <button id="btnSelectFlagged" class="btn btn-soft btn-sm" ${flaggedInFilter.length === 0 ? "disabled" : ""}>🎯 一鍵勾選異常／第3次+刷題 (${flaggedInFilter.length})</button>
              <button id="btnSelectAllFiltered" class="btn btn-soft btn-sm" ${filteredRecords.length === 0 ? "disabled" : ""}>${allFilteredSelected ? "取消全選本頁" : `☑️ 全選篩選結果 (${filteredRecords.length})`}</button>
              ${selectedCount > 0 ? `<button id="btnClearSelection" class="btn btn-soft btn-sm">清除勾選</button>` : ""}
              <button id="btnBatchDelete" class="btn btn-cinnabar btn-sm" ${selectedCount === 0 ? "disabled" : ""}>🗑️ 批量刪除已選 (${selectedCount})</button>
            </div>
          </div>

          ${filteredRecords.length === 0 ? `
            <p style="text-align:center;color:var(--ink-muted);padding:28px 0;">目前篩選條件下未有練習紀錄。當學生或訪客完成練習後，紀錄會即時顯示於此。</p>
          ` : `
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th style="width:36px;text-align:center;"><input type="checkbox" id="chkAllRecords" ${allFilteredSelected ? "checked" : ""} title="全選／取消全選目前篩選結果" /></th>
                    <th>時間</th><th>身份／班別</th><th>全名</th><th>電郵</th><th>項目與模式</th><th>成績</th><th>用時</th><th>詳情</th>
                  </tr>
                </thead>
                <tbody>
                  ${filteredRecords.map(r => {
                    const isChecked = state.selectedRecordIds.has(r.id);
                    return `
                    <tr style="${isChecked ? "background:#fff7ed;" : (r.isSuspicious ? "background:#fef2f2;" : "")}">
                      <td style="text-align:center;"><input type="checkbox" class="rec-select-chk" data-rid="${esc(r.id)}" ${isChecked ? "checked" : ""} /></td>
                      <td style="font-size:12.5px;">${esc(r.timestamp)}</td>
                      <td>${r.role === "student" ? `<span class="tag">${esc(r.year)} ${esc(r.className)}(${esc(r.classNo)})</span>` : `<span class="tag" style="background:var(--amber-light);color:var(--amber);">訪客</span>`}</td>
                      <td><strong>${esc(r.name)}</strong></td>
                      <td style="font-size:12.5px;color:var(--ink-muted);">${esc(r.email || "-")}</td>
                      <td><strong>${esc(r.lessonTitle)}</strong>${r.isSuspicious ? ` <span class="suspicious-tag" title="${esc(r.suspiciousReason || "疑異常")}">⚠️ 疑異常</span>` : ""}<br/><span style="font-size:12px;color:var(--ink-muted);">${esc(r.modeLabel)}${r.isSuspicious && r.suspiciousReason ? ` ・ ${esc(r.suspiciousReason)}` : ""}</span></td>
                      <td><strong>${r.score}/${r.maxScore}</strong> (${r.percentage}%)</td>
                      <td>${formatTime(r.durationSec || 0)}</td>
                      <td style="white-space:nowrap;">
                        <button class="btn btn-soft btn-sm view-rec-btn" data-rid="${esc(r.id)}">查閱</button>
                        <button class="btn btn-danger-soft btn-sm del-rec-btn" data-rid="${esc(r.id)}" title="刪除此筆紀錄">🗑️ 刪除</button>
                      </td>
                    </tr>
                  `;
                  }).join("")}
                </tbody>
              </table>
            </div>
          `}
        </div>
      `;
    } else if (state.teacherTab === "leaderboard") {
      const { list: fullList, classTotals } = buildTeacherFullStats();
      const classes = [...new Set(students.map(s => String(s.className || "").toUpperCase()).filter(Boolean))].sort();
      const clsFilter = state.teacherLbClass || "all";
      const scopedList = clsFilter === "all" ? fullList : fullList.filter(x => x.className === clsFilter);
      const tScope = state.teacherLbScope || "all";
      const lbMeta = {
        all: { title: "👑 總積分殿堂榜（老師實名完整版）", sub: "顯示實名與累積總積分（已套用：同篇同模式每日計首 2 次、題型難度加權、60 秒快答獨立分榜、低於 50%／盲撳不計分）。" },
        blitz60: { title: "⚡ 60 秒跨課限時挑戰榜（老師實名版）", sub: "僅計符合護榜門檻（≥70%、答對 ≥3 題且 ≤250 分）之有效紀錄，獨立排名不計入總積分。" },
        lesson: { title: "📚 單篇專項榮譽榜（老師實名版）", sub: "按個別篇章單次最佳準確率及最高得分排名，方便老師檢視各篇掌握度。" },
        class: { title: "🏫 班際榮譽榜（老師實名領軍版）", sub: "比較各班全班平均積分、參與率及班內領軍學生實名。" },
        growth: { title: "🌱 毅力與進步之星榜（老師實名版）", sub: "按累計打卡日數、有效多元練習（同篇同模式每日最多計 2 次）與進步幅度排名。" },
        exam: { title: "🔥 100 分跨課小測榜（老師實名版）", sub: "顯示 100 分期考實戰模擬考之個人最高得分與實名。" }
      };
      const curMeta = lbMeta[tScope] || lbMeta.all;

      let rowsHtml = "";
      if (tScope === "class") {
        const cMap = {};
        Object.keys(classTotals).forEach(cn => {
          cMap[cn] = { className: cn, totalStudents: classTotals[cn], activeStudents: 0, totalXp: 0, totalAttempts: 0, pctSum: 0, topStudent: null };
        });
        fullList.filter(x => x.attempts > 0).forEach(st => {
          const cn = st.className;
          if (!cn || cn === "-") return;
          if (!cMap[cn]) cMap[cn] = { className: cn, totalStudents: 1, activeStudents: 0, totalXp: 0, totalAttempts: 0, pctSum: 0, topStudent: null };
          const c = cMap[cn];
          c.activeStudents += 1;
          c.totalXp += st.xp;
          c.totalAttempts += st.attempts;
          c.pctSum += st.avgPct;
          if (!c.topStudent || st.xp > c.topStudent.xp) c.topStudent = st;
        });
        const classRank = Object.values(cMap).map(c => ({
          ...c,
          participationPct: c.totalStudents > 0 ? Math.round((c.activeStudents / c.totalStudents) * 100) : 0,
          avgClassXp: c.totalStudents > 0 ? Math.round(c.totalXp / c.totalStudents) : 0,
          avgActivePct: c.activeStudents > 0 ? Math.round(c.pctSum / c.activeStudents) : 0
        })).sort((a, b) => (b.avgClassXp - a.avgClassXp) || (b.totalXp - a.totalXp));
        const maxAvg = classRank.length ? Math.max(1, classRank[0].avgClassXp) : 1;

        rowsHtml = classRank.map((c, i) => {
          const medal = i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : `#${i + 1}`;
          const barW = Math.max(6, Math.round((c.avgClassXp / maxAvg) * 100));
          return `
            <div class="class-rank-card">
              <div class="class-rank-top">
                <div style="display:flex;align-items:center;gap:10px;">
                  <span style="font-size:22px;">${medal}</span>
                  <div>
                    <strong style="font-size:18px;color:var(--primary-dark);">${esc(c.className)} 班</strong>
                    <div style="font-size:12.5px;color:var(--ink-muted);">參與人數：${c.activeStudents} / ${c.totalStudents} 人（${c.participationPct}%） ・ 總練習 ${c.totalAttempts} 次</div>
                  </div>
                </div>
                <div style="text-align:right;">
                  <div style="font-size:20px;font-weight:900;color:var(--cinnabar);">班均 ${c.avgClassXp} 分</div>
                  <div style="font-size:12px;color:var(--ink-muted);">全班總積分 ${c.totalXp} 分</div>
                </div>
              </div>
              <div class="class-bar-track"><div class="class-bar-fill" style="width:${barW}%;"></div></div>
              <div style="font-size:12.5px;color:var(--ink-muted);">
                ${c.topStudent ? `🌟 班內領軍：<strong>${esc(c.topStudent.name)}</strong>（${esc(c.topStudent.className)} ${esc(c.topStudent.classNo)}號${c.topStudent.nickname ? `・暱稱：${esc(c.topStudent.nickname)}` : ""}，${c.topStudent.xp} 分） ・ 參與平均準確率 ${c.avgActivePct}%` : "尚未有同學完成練習"}
              </div>
            </div>
          `;
        }).join("");
      } else {
        let ranked = [];
        if (tScope === "blitz60") {
          ranked = scopedList.filter(x => x.blitzAttempts > 0).sort((a, b) => (b.bestBlitzScore - a.bestBlitzScore) || (b.bestBlitzPct - a.bestBlitzPct));
        } else if (tScope === "lesson") {
          const lid = state.teacherLbLessonId || "chabuduo";
          ranked = scopedList.filter(x => x.lessonBest[lid]).sort((a, b) => (b.lessonBest[lid].bestPct - a.lessonBest[lid].bestPct) || (b.lessonBest[lid].bestScore - a.lessonBest[lid].bestScore));
        } else if (tScope === "growth") {
          ranked = scopedList.filter(x => x.attempts > 0).sort((a, b) => (b.effortScore - a.effortScore) || (b.activeDays - a.activeDays));
        } else if (tScope === "exam") {
          ranked = scopedList.filter(x => x.bestExamScore > 0).sort((a, b) => (b.bestExamScore - a.bestExamScore) || (b.avgPct - a.avgPct));
        } else {
          ranked = scopedList.filter(x => x.attempts > 0).sort((a, b) => (b.xp - a.xp) || (b.avgPct - a.avgPct));
        }

        rowsHtml = ranked.length === 0
          ? `<p style="text-align:center;color:var(--ink-muted);padding:24px 0;">此篩選條件下暫無上榜紀錄。</p>`
          : ranked.slice(0, 60).map((row, i) => {
              const medal = i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : `#${i + 1}`;
              const lid = state.teacherLbLessonId || "chabuduo";
              const subText = tScope === "blitz60"
                ? `${esc(row.year)} ${esc(row.className)} (${esc(row.classNo)}號) ・ 最佳準確率 ${row.bestBlitzPct}% ・ 有效快答 ${row.blitzAttempts} 次`
                : tScope === "lesson"
                  ? `${esc(row.year)} ${esc(row.className)} (${esc(row.classNo)}號) ・ 最佳得分 ${row.lessonBest[lid].bestScore}/${row.lessonBest[lid].bestMax} ・ 本篇練習 ${row.lessonBest[lid].attempts} 次`
                  : tScope === "growth"
                    ? `${esc(row.year)} ${esc(row.className)} (${esc(row.classNo)}號) ・ 累計打卡 ${row.activeDays} 天 ・ 有效練習 ${row.attempts} 次 ・ 最大進步 +${row.improvement}%`
                    : tScope === "exam"
                      ? `${esc(row.year)} ${esc(row.className)} (${esc(row.classNo)}號) ・ 模擬考 ${row.examAttempts || 1} 次${row.bestExamDuration ? ` ・ 最佳用時 ${formatTime(row.bestExamDuration)}` : ""} ・ 全科有效練習 ${row.attempts} 次`
                      : `${esc(row.year)} ${esc(row.className)} (${esc(row.classNo)}號) ・ 有效練習 ${row.attempts} 次 ・ 平均準確率 ${row.avgPct}% ・ 獎狀 ${row.honors.unlockedCertificates.length} 張 / 徽章 ${row.honors.unlockedBadges.length} 枚`;
              const rightVal = tScope === "blitz60"
                ? `<span style="color:#6d28d9;">⚡ ${row.bestBlitzScore} 分</span>`
                : tScope === "lesson"
                  ? `<span style="color:var(--jade);">${row.lessonBest[lid].bestPct}%</span>`
                  : tScope === "growth"
                    ? `<span style="color:#0f766e;">🔥 ${row.effortScore} 毅力值</span>`
                    : tScope === "exam"
                      ? `${row.bestExamScore} / 100 分`
                      : `${row.xp} 分`;
              return `
                <div class="rank-row">
                  <div class="rank-medal">${medal}</div>
                  <div class="rank-info">
                    <div class="rank-name">${esc(row.name)} ${row.nickname ? `<span class="tag" style="font-size:11px;">暱稱：${esc(row.nickname)}</span>` : ""}</div>
                    <div class="rank-sub">${subText}</div>
                  </div>
                  <div class="rank-xp">${rightVal}</div>
                </div>
              `;
            }).join("");
      }

      tabContent = `
        <div class="card">
          <div class="section-header" style="margin-bottom:10px;">
            <div>
              <h3 class="page-title" style="font-size:20px;margin-bottom:4px;">${curMeta.title}</h3>
              <p class="page-subtitle" style="margin:0;">${curMeta.sub}</p>
            </div>
            ${tScope !== "class" ? `
              <select id="tLbClassSelect" class="form-select" style="width:auto;min-width:130px;">
                <option value="all" ${clsFilter === "all" ? "selected" : ""}>全部班別</option>
                ${classes.map(c => `<option value="${esc(c)}" ${clsFilter === c ? "selected" : ""}>${esc(c)} 班</option>`).join("")}
              </select>
            ` : ""}
          </div>

          <div class="lb-pills">
            <button class="btn btn-sm ${tScope === "all" ? "btn-primary" : "btn-soft"} t-lb-scope" data-scope="all">👑 總積分殿堂榜</button>
            <button class="btn btn-sm ${tScope === "blitz60" ? "btn-cinnabar" : "btn-soft"} t-lb-scope" data-scope="blitz60">⚡ 60秒限時榜</button>
            <button class="btn btn-sm ${tScope === "lesson" ? "btn-primary" : "btn-soft"} t-lb-scope" data-scope="lesson">📚 單篇專項榜</button>
            <button class="btn btn-sm ${tScope === "class" ? "btn-primary" : "btn-soft"} t-lb-scope" data-scope="class">🏫 班際榮譽榜</button>
            <button class="btn btn-sm ${tScope === "growth" ? "btn-primary" : "btn-soft"} t-lb-scope" data-scope="growth">🌱 毅力進步榜</button>
            <button class="btn btn-sm ${tScope === "exam" ? "btn-cinnabar" : "btn-soft"} t-lb-scope" data-scope="exam">🔥 100分模擬考榜</button>
          </div>

          ${tScope === "lesson" ? `
            <div class="lb-sub-pills">
              ${window.APP_CONFIG.lessons.map(l => `
                <button class="btn btn-sm ${state.teacherLbLessonId === l.id ? "btn-cinnabar" : "btn-soft"} t-lb-lesson" data-lid="${l.id}">${l.icon} 《${esc(l.title)}》</button>
              `).join("")}
            </div>
          ` : ""}

          <div>${rowsHtml}</div>
        </div>
      `;
    } else if (state.teacherTab === "honors") {
      const { list: fullList } = buildTeacherFullStats();
      const classes = [...new Set(students.map(s => String(s.className || "").toUpperCase()).filter(Boolean))].sort();
      const hCls = state.teacherHonorsClass || "all";
      const hQ = (state.teacherHonorsQuery || "").trim().toLowerCase();
      const filteredHonors = fullList
        .filter(st => {
          if (hCls !== "all" && st.className !== hCls) return false;
          if (hQ && !`${st.name} ${st.nickname} ${st.className} ${st.classNo}`.toLowerCase().includes(hQ)) return false;
          return true;
        })
        .sort((a, b) => (b.honors.unlockedCertificates.length - a.honors.unlockedCertificates.length) || (b.honors.unlockedBadges.length - a.honors.unlockedBadges.length) || (b.xp - a.xp));

      const totalCertAwarded = filteredHonors.reduce((s, x) => s + x.honors.unlockedCertificates.length, 0);
      const totalBadgeAwarded = filteredHonors.reduce((s, x) => s + x.honors.unlockedBadges.length, 0);

      tabContent = `
        <div class="card">
          <div class="section-header">
            <div>
              <h3 class="page-title" style="font-size:20px;">🎖️ 學生徽章與榮譽狀總覽（老師／超級管理員完整實名版）</h3>
              <p class="page-subtitle">查閱每位學生的全名、班別、班號、累積積分、已獲榮譽狀（嘉許獎）及成就徽章，亦可直接預覽或代為下載任何學生的 9:16 榮譽狀！</p>
            </div>
            <button id="btnExportHonorsCSV" class="btn btn-jade btn-sm">📥 匯出學生獎項與徽章總表 (CSV)</button>
          </div>

          <div class="filter-bar" style="margin-bottom:12px;">
            <select id="tHonorsClass" class="form-select">
              <option value="all">全部班別（共 ${fullList.length} 人）</option>
              ${classes.map(c => `<option value="${esc(c)}" ${hCls === c ? "selected" : ""}>${esc(c)} 班</option>`).join("")}
            </select>
            <input id="tHonorsQuery" type="text" class="form-input" placeholder="搜尋學生全名／暱稱／班號…" value="${esc(state.teacherHonorsQuery || "")}" />
            <div style="display:flex;align-items:center;gap:8px;font-size:13px;color:var(--ink-muted);">
              <span>篩選人數：<strong>${filteredHonors.length}</strong> 人</span>
              <span>｜</span>
              <span>已頒榮譽狀：<strong>${totalCertAwarded}</strong> 張</span>
              <span>｜</span>
              <span>已頒徽章：<strong>${totalBadgeAwarded}</strong> 枚</span>
            </div>
          </div>

          <div class="table-wrap" style="max-height:520px;overflow-y:auto;">
            <table class="data-table">
              <thead>
                <tr>
                  <th>班別（班號）</th>
                  <th>學生全名／暱稱</th>
                  <th>總積分</th>
                  <th>已獲榮譽狀（嘉許獎）</th>
                  <th>已獲成就徽章</th>
                  <th>查閱／下載</th>
                </tr>
              </thead>
              <tbody>
                ${filteredHonors.map(st => {
                  const certs = st.honors.unlockedCertificates;
                  const badges = st.honors.unlockedBadges;
                  return `
                    <tr>
                      <td style="white-space:nowrap;"><span class="tag">${esc(st.className)} (${esc(st.classNo)}號)</span></td>
                      <td><strong>${esc(st.name)}</strong>${st.nickname ? `<br/><span style="font-size:11.5px;color:var(--ink-muted);">暱稱：${esc(st.nickname)}</span>` : ""}</td>
                      <td><strong style="color:var(--cinnabar);">${st.xp}</strong></td>
                      <td>
                        ${certs.length === 0
                          ? `<span style="color:var(--ink-muted);font-size:12px;">尚未達標</span>`
                          : certs.map(c => `<span class="tag" style="background:#fef3c7;color:#92400e;margin:2px 3px 2px 0;font-size:11.5px;">${c.icon} ${esc(c.title)}</span>`).join("")}
                      </td>
                      <td>
                        <div style="font-size:12px;font-weight:700;color:var(--primary-dark);margin-bottom:2px;">${badges.length} / ${st.honors.badges.length} 枚</div>
                        <div style="font-size:13px;line-height:1.4;">${badges.length ? badges.map(b => `<span title="${esc(b.name)}：${esc(b.desc)}">${b.icon}</span>`).join(" ") : `<span style="color:var(--ink-muted);font-size:12px;">—</span>`}</div>
                      </td>
                      <td style="white-space:nowrap;">
                        <button class="btn btn-outline btn-sm t-inspect-honors" data-skey="${esc(st.key)}">👁️ 查閱獎狀／徽章</button>
                      </td>
                    </tr>
                  `;
                }).join("")}
              </tbody>
            </table>
          </div>
        </div>
      `;
    } else if (state.teacherTab === "students") {
      tabContent = `
        <div class="card">
          <h3 class="page-title" style="font-size:20px;margin-bottom:6px;">🎓 學生名單管理（現有 ${students.length} 位學生）</h3>
          <p class="page-subtitle" style="margin-bottom:14px;">
            ${isSuper ? "超級管理員可新增、批量匯入或移除學生資料。" : "一般老師（Viewer）可新增學生資料（電郵、姓名、班別等）協助學生登入，不可修改程式內容或刪除現有名單。"}
          </p>

          <div class="form-row-2" style="gap:16px;margin-bottom:18px;">
            <div style="background:#faf8f2;border:1px solid var(--border);border-radius:12px;padding:14px;">
              <h4 style="margin:0 0 10px;">➕ 單筆新增學生</h4>
              <div class="form-row-3" style="margin-bottom:8px;">
                <input id="newStuYear" class="form-input" placeholder="年份 (如 26-27)" value="26-27" />
                <input id="newStuClass" class="form-input" placeholder="班別 (如 1S)" value="1S" />
                <input id="newStuNo" class="form-input" type="number" placeholder="班號" />
              </div>
              <div class="form-row-2" style="margin-bottom:10px;">
                <input id="newStuName" class="form-input" placeholder="學生全名 *" />
                <input id="newStuEmail" class="form-input" type="email" placeholder="學生電郵 *" />
              </div>
              <button id="btnAddSingleStudent" class="btn btn-primary btn-sm">加入學生名單</button>
            </div>

            <div style="background:#faf8f2;border:1px solid var(--border);border-radius:12px;padding:14px;">
              <h4 style="margin:0 0 6px;">📋 批量貼上匯入（支援直接複製 Excel / Google Sheet）</h4>
              <p style="font-size:12.5px;color:var(--ink-muted);margin:0 0 8px;">每行格式：<code>年份 [Tab或逗號] 班別 [Tab或逗號] 班號 [Tab或逗號] 全名 [Tab或逗號] 電郵</code></p>
              <textarea id="bulkStuInput" class="form-textarea" rows="3" placeholder="26-27&#9;1A&#9;1&#9;陳大文&#9;s202600001@school.edu.hk"></textarea>
              <button id="btnBulkImportStudents" class="btn btn-jade btn-sm" style="margin-top:8px;">一鍵批量匯入</button>
            </div>
          </div>

          <div class="table-wrap" style="max-height:420px;overflow-y:auto;">
            <table class="data-table">
              <thead><tr><th>年份</th><th>班別</th><th>班號</th><th>全名</th><th>榜單暱稱</th><th>電郵</th><th>操作</th></tr></thead>
              <tbody>
                ${students.map(s => `
                  <tr>
                    <td>${esc(s.year)}</td>
                    <td>${esc(s.className)}</td>
                    <td>${esc(s.classNo)}</td>
                    <td><strong>${esc(s.name)}</strong></td>
                    <td>${s.nickname ? `<span class="tag">${esc(s.nickname)}</span>` : `<span style="color:var(--ink-muted);font-size:12px;">（未設／遮罩名）</span>`}</td>
                    <td style="font-size:13px;">${esc(s.email)}</td>
                    <td style="white-space:nowrap;">
                      ${s.nickname ? `<button class="btn btn-soft btn-sm clear-nick-btn" data-y="${esc(s.year)}" data-c="${esc(s.className)}" data-n="${esc(s.classNo)}">🧹 清除暱稱</button>` : ""}
                      ${isSuper ? `<button class="btn btn-danger-soft btn-sm del-stu-btn" data-y="${esc(s.year)}" data-c="${esc(s.className)}" data-n="${esc(s.classNo)}">移除</button>` : ""}
                    </td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>
        </div>
      `;
    } else if (state.teacherTab === "teachers" && isSuper) {
      tabContent = `
        <div class="card">
          <h3 class="page-title" style="font-size:20px;margin-bottom:6px;">👩‍🏫 一般老師登記管理（超級管理員專用）</h3>
          <p class="page-subtitle" style="margin-bottom:14px;">在此快捷輸入同科老師的姓名與電郵，登記後該老師只需按「一般老師」並輸入電郵即可進入檢視介面（Viewer 權限，可看紀錄與加學生，不可改程式內容）。</p>

          <div style="background:#faf8f2;border:1px solid var(--border);border-radius:12px;padding:14px;margin-bottom:16px;">
            <div class="form-row-3">
              <input id="newTeacherName" class="form-input" placeholder="老師姓名（如：李老師）" />
              <input id="newTeacherEmail" class="form-input" type="email" placeholder="老師電郵地址" />
              <button id="btnAddTeacher" class="btn btn-primary">➕ 立即登記一般老師</button>
            </div>
          </div>

          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>老師姓名</th><th>已登記電郵</th><th>登記日期</th><th>權限</th><th>操作</th></tr></thead>
              <tbody>
                ${teachers.length === 0 ? `<tr><td colspan="5" style="text-align:center;color:var(--ink-muted);">暫未登記一般老師</td></tr>` : teachers.map(t => `
                  <tr>
                    <td><strong>${esc(t.name)}</strong></td>
                    <td>${esc(t.email)}</td>
                    <td>${esc(t.addedAt || "-")}</td>
                    <td><span class="tag">Viewer + 新增學生</span></td>
                    <td><button class="btn btn-danger-soft btn-sm del-teacher-btn" data-email="${esc(t.email)}">移除</button></td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>
        </div>
      `;
    } else if (state.teacherTab === "settings" && isSuper) {
      tabContent = `
        <div class="card">
          <h3 class="page-title" style="font-size:20px;margin-bottom:6px;">⚙️ 雲端同步與進階設定（超級管理員專用）</h3>
          <p class="page-subtitle" style="margin-bottom:16px;">接駁 Google Sheets 後，全級同學用自己手機作答的成績和排行榜都會即時集中同步到你的 Google Sheet！</p>

          <div class="form-group">
            <label class="form-label">☁️ Google Apps Script 雲端同步網址（請參閱《部署及使用教學指南.md》）</label>
            <input id="cfgCloudUrl" class="form-input" placeholder="https://script.google.com/macros/s/....../exec" value="${esc(settings.cloudApiUrl)}" />
          </div>

          <div class="form-group">
            <label class="form-label">🔐 更改超級管理員密碼（儲存於 Google Apps Script 後端 ScriptProperties，前端零明文）</label>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <input id="cfgPin" type="password" class="form-input" style="flex:1;min-width:200px;" placeholder="如需修改請輸入新密碼（至少 4 位）" />
              <button id="btnChangeAdminPin" class="btn btn-cinnabar btn-sm">更新後端密碼</button>
            </div>
          </div>

          <div class="form-group">
            <label class="form-label">🤖 Gemini API Key（選填：啟用後可為學生手寫拍照進行 AI 文字辨識及深度長答評語）</label>
            <input id="cfgGemini" type="password" class="form-input" placeholder="留空即使用內置免連線評分引擎，完全免費即時批改" value="${esc(settings.geminiApiKey)}" />
          </div>

          <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:16px;">
            <button id="btnSaveSettings" class="btn btn-primary">💾 儲存介面設定</button>
            <button id="btnSyncNow" class="btn btn-jade">🔄 重新整理雲端後台資料（雲端題庫：${adminData.questionCount || 0} 題）</button>
          </div>
        </div>
      `;
    }

    root.innerHTML = `
      <div class="section-header">
        <div>
          <h2 class="page-title">${isSuper ? "👑 超級管理員後台" : `👩‍🏫 一般老師檢視介面（${esc(state.user.name)}）`}</h2>
          <p class="page-subtitle">${isSuper ? "完整管理權限：檢視成績、匯出報表、管理學生及一般老師名單、設定雲端同步" : "Viewer 權限：可檢視全班／個別學生及訪客表現、匯出報表及新增學生名單"}</p>
        </div>
        <button class="btn btn-soft btn-sm" id="btnTeacherLogout">← 返回首頁</button>
      </div>

      <div class="stats-grid">
        <div class="stat-card"><div class="stat-label">已登記學生人數</div><div class="stat-value">${students.length}</div></div>
        <div class="stat-card"><div class="stat-label">學生練習紀錄</div><div class="stat-value" style="color:var(--primary);">${studentRecsCount}</div></div>
        <div class="stat-card"><div class="stat-label">訪客使用紀錄</div><div class="stat-value" style="color:var(--amber);">${guestRecsCount}</div></div>
        <div class="stat-card"><div class="stat-label">篩選平均準確率</div><div class="stat-value" style="color:var(--jade);">${avgPct}%</div></div>
      </div>

      <div class="tabs">
        <button class="tab-btn ${state.teacherTab === "records" ? "active" : ""}" data-ttab="records">📊 成績與紀錄</button>
        <button class="tab-btn ${state.teacherTab === "leaderboard" ? "active" : ""}" data-ttab="leaderboard">🏆 多元榮譽榜（實名）</button>
        <button class="tab-btn ${state.teacherTab === "honors" ? "active" : ""}" data-ttab="honors">🎖️ 學生徽章與榮譽狀</button>
        <button class="tab-btn ${state.teacherTab === "students" ? "active" : ""}" data-ttab="students">🎓 學生名單 (${students.length})</button>
        ${isSuper ? `<button class="tab-btn ${state.teacherTab === "teachers" ? "active" : ""}" data-ttab="teachers">👩‍🏫 一般老師名單 (${teachers.length})</button>` : ""}
        ${isSuper ? `<button class="tab-btn ${state.teacherTab === "settings" ? "active" : ""}" data-ttab="settings">⚙️ 雲端與系統設定</button>` : ""}
      </div>

      ${tabContent}
    `;

    document.getElementById("btnTeacherLogout").onclick = () => {
      window.STORAGE.clearSession();
      state.user = null;
      navigate("home");
    };
    root.querySelectorAll("[data-ttab]").forEach(btn => {
      btn.onclick = () => { state.teacherTab = btn.dataset.ttab; render(); };
    });

    // ---- Tab 1 事件 ----
    if (state.teacherTab === "records") {
      document.getElementById("btnExportCSV").onclick = () => {
        window.STORAGE.exportRecordsCSV(filteredRecords);
        showToast("已匯出 CSV（可直接用 Excel 開啟或匯入 Google Sheets）！");
      };
      document.getElementById("btnExportTXT").onclick = () => {
        window.STORAGE.exportRecordsTXT(filteredRecords);
        showToast("已匯出 TXT 成績報表！");
      };
      document.getElementById("fltRole").onchange = (e) => { state.filters.role = e.target.value; render(); };
      document.getElementById("fltYear").onchange = (e) => { state.filters.year = e.target.value; render(); };
      document.getElementById("fltClass").onchange = (e) => { state.filters.className = e.target.value; render(); };
      document.getElementById("fltLesson").onchange = (e) => { state.filters.lessonId = e.target.value; render(); };
      const fltSusp = document.getElementById("fltSuspicious");
      if (fltSusp) fltSusp.onchange = (e) => { state.filters.suspicious = e.target.value; render(); };
      const qInp = document.getElementById("fltQuery");
      qInp.oninput = (e) => { state.filters.query = e.target.value; render(); };

      const chkAll = document.getElementById("chkAllRecords");
      if (chkAll) {
        chkAll.onchange = (e) => {
          if (e.target.checked) {
            filteredRecords.forEach(r => state.selectedRecordIds.add(r.id));
          } else {
            filteredRecords.forEach(r => state.selectedRecordIds.delete(r.id));
          }
          render();
        };
      }
      root.querySelectorAll(".rec-select-chk").forEach(chk => {
        chk.onchange = (e) => {
          const rid = chk.dataset.rid;
          if (e.target.checked) state.selectedRecordIds.add(rid);
          else state.selectedRecordIds.delete(rid);
          render();
        };
      });

      const btnSelFlagged = document.getElementById("btnSelectFlagged");
      if (btnSelFlagged) {
        btnSelFlagged.onclick = () => {
          let added = 0;
          filteredRecords.forEach(r => {
            if (r.isSuspicious) {
              state.selectedRecordIds.add(r.id);
              added += 1;
            }
          });
          showToast(`🎯 已一鍵勾選 ${added} 筆異常／第 3 次以上重複刷題紀錄！`);
          render();
        };
      }
      const btnSelAllFlt = document.getElementById("btnSelectAllFiltered");
      if (btnSelAllFlt) {
        btnSelAllFlt.onclick = () => {
          const allSelected = filteredRecords.length > 0 && filteredRecords.every(r => state.selectedRecordIds.has(r.id));
          if (allSelected) {
            filteredRecords.forEach(r => state.selectedRecordIds.delete(r.id));
          } else {
            filteredRecords.forEach(r => state.selectedRecordIds.add(r.id));
          }
          render();
        };
      }
      const btnClearSel = document.getElementById("btnClearSelection");
      if (btnClearSel) {
        btnClearSel.onclick = () => {
          state.selectedRecordIds.clear();
          render();
        };
      }
      const btnBatchDel = document.getElementById("btnBatchDelete");
      if (btnBatchDel) {
        btnBatchDel.onclick = () => {
          const ids = [...state.selectedRecordIds];
          if (ids.length === 0) return;
          const selectedObjs = allRecords.filter(r => state.selectedRecordIds.has(r.id));
          const previewLines = selectedObjs.slice(0, 8).map(r =>
            `<li style="margin:3px 0;"><strong>${esc(r.name)}</strong>（${esc(r.className)} ${esc(r.classNo)}號）・${esc(r.lessonTitle)} ${esc(r.modeLabel)}・${r.score}/${r.maxScore}（${esc(r.timestamp)}）</li>`
          ).join("");
          const moreNote = selectedObjs.length > 8 ? `<p style="font-size:12.5px;color:var(--ink-muted);margin:6px 0 0;">……以及其餘 ${selectedObjs.length - 8} 筆紀錄</p>` : "";
          showModal({
            icon: "🗑️",
            title: `確定要批量刪除這 ${ids.length} 筆紀錄？`,
            bodyHtml: `
              <div style="text-align:left;">
                <p style="margin:0 0 8px;">以下紀錄將從 Google Sheet 雲端永久移除，並即時重新計算排行榜與徽章：</p>
                <ul style="margin:0;padding-left:18px;font-size:13px;max-height:220px;overflow-y:auto;">${previewLines}</ul>
                ${moreNote}
              </div>
            `,
            actions: [
              { label: "取消", className: "btn btn-soft" },
              {
                label: `確認批量刪除 (${ids.length} 筆)`,
                className: "btn btn-cinnabar",
                onClick: async () => {
                  showToast(`⏳ 正在批量刪除 ${ids.length} 筆紀錄，請稍候…`);
                  const res = await window.STORAGE.deleteRecordsBatch(ids, (done, total) => {
                    showToast(`⏳ 正在清理紀錄（${done} / ${total}）…`);
                  });
                  state.selectedRecordIds.clear();
                  if (res && res.ok) {
                    showToast(`🗑️ 已成功批量刪除 ${res.deletedCount || ids.length} 筆紀錄並更新排行榜！`);
                  } else {
                    showToast("❌ 批量刪除部分或全部失敗，請重試。");
                  }
                  render();
                }
              }
            ]
          });
        };
      }

      root.querySelectorAll(".view-rec-btn").forEach(btn => {
        btn.onclick = () => {
          const rec = allRecords.find(x => x.id === btn.dataset.rid);
          if (!rec) return;
          const detailsHtml = Array.isArray(rec.details) && rec.details.length
            ? rec.details.map((d, i) => `
                <div style="border-bottom:1px solid #eee;padding:8px 0;font-size:13.5px;">
                  <strong>第 ${i + 1} 題（${d.earned}/${d.maxMarks}分）</strong>：${esc(d.promptShort)}<br/>
                  <span style="color:var(--primary);">答：${esc(d.userAnswerText)}</span><br/>
                  <span style="color:var(--ink-muted);">參：${esc(d.modelAnswer)}</span>
                </div>
              `).join("")
            : "<p>此筆紀錄未附帶逐題明細。</p>";
          showModal({
            icon: "📋",
            title: `${rec.name} — ${rec.lessonTitle}`,
            bodyHtml: `<div style="max-height:360px;overflow-y:auto;">${detailsHtml}</div>`,
            actions: [{ label: "關閉", className: "btn btn-primary" }]
          });
        };
      });
      root.querySelectorAll(".del-rec-btn").forEach(btn => {
        btn.onclick = () => {
          const rid = btn.dataset.rid;
          showModal({
            icon: "🗑️",
            title: "確定要刪除此筆成績紀錄？",
            bodyHtml: "<p>刪除後將從 Google Sheet 雲端永久移除，並即時重新計算排行榜。</p>",
            actions: [
              { label: "取消", className: "btn btn-soft" },
              {
                label: "確認刪除",
                className: "btn btn-cinnabar",
                onClick: async () => {
                  const res = await window.STORAGE.deleteRecord(rid);
                  showToast(res && res.ok ? "🗑️ 已刪除該筆紀錄並更新榜單！" : "❌ 刪除失敗");
                  render();
                }
              }
            ]
          });
        };
      });
    }

    // ---- Tab: 老師實名多元榮譽榜事件 ----
    if (state.teacherTab === "leaderboard") {
      const clsSel = document.getElementById("tLbClassSelect");
      if (clsSel) clsSel.onchange = (e) => { state.teacherLbClass = e.target.value; render(); };
      root.querySelectorAll(".t-lb-scope").forEach(btn => {
        btn.onclick = () => { state.teacherLbScope = btn.dataset.scope; render(); };
      });
      root.querySelectorAll(".t-lb-lesson").forEach(btn => {
        btn.onclick = () => { state.teacherLbLessonId = btn.dataset.lid; render(); };
      });
    }

    // ---- Tab: 老師／超級管理員 學生徽章與榮譽狀總覽事件 ----
    if (state.teacherTab === "honors") {
      const { list: fullList } = buildTeacherFullStats();
      const clsSel = document.getElementById("tHonorsClass");
      if (clsSel) clsSel.onchange = (e) => { state.teacherHonorsClass = e.target.value; render(); };
      const qInp = document.getElementById("tHonorsQuery");
      if (qInp) qInp.oninput = (e) => { state.teacherHonorsQuery = e.target.value; render(); };

      const expBtn = document.getElementById("btnExportHonorsCSV");
      if (expBtn) {
        expBtn.onclick = () => {
          const headers = ["學年", "班別", "班號", "學生全名", "自訂暱稱", "總積分", "練習次數", "平均準確率(%)", "已獲榮譽狀數量", "已獲榮譽狀清單", "已獲徽章數量", "已獲徽章清單"];
          const escCsv = v => { const s = String(v == null ? "" : v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
          const rows = [headers.map(escCsv).join(",")];
          fullList.sort((a, b) => a.className.localeCompare(b.className) || (Number(a.classNo) - Number(b.classNo))).forEach(st => {
            rows.push([
              st.year, st.className, st.classNo, st.name, st.nickname || "",
              st.xp, st.attempts, st.avgPct,
              st.honors.unlockedCertificates.length,
              st.honors.unlockedCertificates.map(c => c.title).join("、"),
              st.honors.unlockedBadges.length,
              st.honors.unlockedBadges.map(b => b.name).join("、")
            ].map(escCsv).join(","));
          });
          const blob = new Blob(["\uFEFF" + rows.join("\r\n")], { type: "text/csv;charset=utf-8;" });
          const a = document.createElement("a");
          a.href = URL.createObjectURL(blob);
          a.download = `強攻初一上考_學生獎項與徽章總表_${new Date().toISOString().slice(0, 10)}.csv`;
          document.body.appendChild(a);
          a.click();
          setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 300);
          showToast("📥 已匯出學生獎項與徽章總表 (CSV)！");
        };
      }

      root.querySelectorAll(".t-inspect-honors").forEach(btn => {
        btn.onclick = () => {
          const st = fullList.find(x => x.key === btn.dataset.skey);
          if (!st) return;
          const certs = st.honors.unlockedCertificates;
          const badges = st.honors.unlockedBadges;
          showModal({
            icon: "🎖️",
            title: `${st.className} (${st.classNo}號) ${st.name} — 榮譽與獎章詳情`,
            bodyHtml: `
              <div style="text-align:left;max-height:420px;overflow-y:auto;">
                <p style="margin:0 0 10px;font-size:13.5px;color:var(--ink-muted);">
                  總積分：<strong>${st.xp}</strong> 分 ｜ 完成 <strong>${st.attempts}</strong> 次 ｜ 平均準確率 <strong>${st.avgPct}%</strong>${st.nickname ? ` ｜ 榜單暱稱：<strong>${esc(st.nickname)}</strong>` : ""}
                </p>
                <h4 style="margin:0 0 8px;font-size:15px;">📜 已獲榮譽狀（${certs.length} / ${st.honors.certificates.length} 張）</h4>
                ${certs.length === 0
                  ? `<p style="font-size:13px;color:var(--ink-muted);">該生暫未解鎖榮譽狀。</p>`
                  : `<div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px;">
                      ${certs.map(c => `<button class="btn btn-sm btn-cinnabar t-dl-stu-cert" data-cid="${c.id}">${c.icon} 預覽／下載「${esc(c.title)}」</button>`).join("")}
                    </div>`}
                <h4 style="margin:0 0 8px;font-size:15px;">🏅 已獲成就徽章（${badges.length} / ${st.honors.badges.length} 枚）</h4>
                ${badges.length === 0
                  ? `<p style="font-size:13px;color:var(--ink-muted);">該生暫未解鎖徽章。</p>`
                  : `<div style="display:flex;flex-wrap:wrap;gap:6px;">
                      ${badges.map(b => `<span class="tag" style="background:#dcfce7;color:#166534;">${b.icon} ${esc(b.name)}</span>`).join("")}
                    </div>`}
              </div>
            `,
            actions: [{ label: "關閉", className: "btn btn-primary" }]
          });

          document.querySelectorAll(".t-dl-stu-cert").forEach(cbtn => {
            cbtn.onclick = async () => {
              const cert = certs.find(c => c.id === cbtn.dataset.cid);
              if (!cert) return;
              showModal({
                icon: cert.icon,
                title: `${st.name} — ${cert.title}（9:16 榮譽狀）`,
                bodyHtml: `<canvas id="modalCertCanvas" class="cert-preview-canvas"></canvas>`,
                actions: [
                  { label: "關閉", className: "btn btn-soft" },
                  {
                    label: "📥 下載高清 PNG 榮譽狀",
                    className: "btn btn-cinnabar",
                    onClick: async () => {
                      const cv = document.getElementById("modalCertCanvas");
                      if (!cv) return;
                      await window.HONORS_ENGINE.downloadOrShareCanvas(
                        cv,
                        `強攻初一上考_${st.className}_${st.classNo}_${st.name}_${cert.title}.png`,
                        `${st.name}｜${cert.title}`
                      );
                      showToast("📥 已下載該生榮譽狀！");
                    }
                  }
                ]
              });
              const cv = document.getElementById("modalCertCanvas");
              if (cv) {
                await window.HONORS_ENGINE.renderCertificateCanvas(cv, {
                  cert,
                  displayName: st.name,
                  classLabel: `${st.year} ${st.className} 班（${st.classNo}號）`,
                  metrics: st.honors.metrics,
                  unlockedBadgeCount: badges.length,
                  dateStr: new Date().toISOString().slice(0, 10)
                });
              }
            };
          });
        };
      });
    }

    // ---- Tab 2 事件 ----
    if (state.teacherTab === "students") {
      document.getElementById("btnAddSingleStudent").onclick = async () => {
        const year = document.getElementById("newStuYear").value.trim() || "26-27";
        const className = document.getElementById("newStuClass").value.trim().toUpperCase() || "1S";
        const classNo = document.getElementById("newStuNo").value.trim();
        const name = document.getElementById("newStuName").value.trim();
        const email = document.getElementById("newStuEmail").value.trim().toLowerCase();
        if (!name || !classNo) {
          showToast("請填寫班號及學生全名！");
          return;
        }
        const res = await window.STORAGE.addOrUpdateStudent({ year, className, classNo, name, email });
        showToast(res && res.ok ? `✅ 已加入學生：${className} (${classNo}) ${name}！` : "❌ 新增失敗");
        render();
      };
      document.getElementById("btnBulkImportStudents").onclick = async () => {
        const raw = document.getElementById("bulkStuInput").value;
        const res = await window.STORAGE.importStudentsFromText(raw);
        if (res && res.ok && res.count > 0) {
          showToast(`✅ 成功批量匯入 ${res.count} 位學生至雲端！`);
          render();
        } else {
          showToast("未能識別資料格式，請確認每行包含「年份、班別、班號、全名、電郵」。");
        }
      };
      root.querySelectorAll(".clear-nick-btn").forEach(btn => {
        btn.onclick = async () => {
          const res = await window.STORAGE.clearNickname(btn.dataset.y, btn.dataset.c, btn.dataset.n);
          showToast(res && res.ok ? "🧹 已清除該學生不當暱稱，並回復遮罩名顯示！" : "❌ 清除失敗");
          render();
        };
      });
      root.querySelectorAll(".del-stu-btn").forEach(btn => {
        btn.onclick = async () => {
          const res = await window.STORAGE.deleteStudent(btn.dataset.y, btn.dataset.c, btn.dataset.n);
          showToast(res && res.ok ? "已移除該名學生。" : "❌ 移除失敗");
          render();
        };
      });
    }

    // ---- Tab 3 事件 ----
    if (state.teacherTab === "teachers" && isSuper) {
      document.getElementById("btnAddTeacher").onclick = async () => {
        const name = document.getElementById("newTeacherName").value.trim();
        const email = document.getElementById("newTeacherEmail").value.trim().toLowerCase();
        if (!name || !email || !email.includes("@")) {
          showToast("請輸入正確的老師姓名和電郵地址！");
          return;
        }
        const res = await window.STORAGE.addTeacher(name, email);
        showToast(res && res.ok ? `✅ 已成功登記一般老師：${name}！` : "❌ 登記失敗");
        render();
      };
      root.querySelectorAll(".del-teacher-btn").forEach(btn => {
        btn.onclick = async () => {
          const res = await window.STORAGE.deleteTeacher(btn.dataset.email);
          showToast(res && res.ok ? "已移除一般老師權限。" : "❌ 移除失敗");
          render();
        };
      });
    }

    // ---- Tab 4 事件 ----
    if (state.teacherTab === "settings" && isSuper) {
      document.getElementById("btnSaveSettings").onclick = () => {
        window.STORAGE.saveSettings({
          cloudApiUrl: document.getElementById("cfgCloudUrl").value.trim(),
          geminiApiKey: document.getElementById("cfgGemini").value.trim()
        });
        showToast("✅ 介面設定已儲存！");
        render();
      };
      document.getElementById("btnChangeAdminPin").onclick = async () => {
        const newPin = document.getElementById("cfgPin").value.trim();
        if (newPin.length < 4) return showToast("新密碼至少須 4 位字元！");
        const res = await window.STORAGE.changeAdminPin(newPin);
        if (res && res.ok) {
          document.getElementById("cfgPin").value = "";
          showToast("✅ 超級管理員密碼已安全更新至 Google Apps Script 後端！");
        } else {
          showToast("❌ 更新失敗：" + ((res && res.error) || "請重試"));
        }
      };
      document.getElementById("btnSyncNow").onclick = async () => {
        showToast("正在重新載入 Google Sheets 雲端後台資料…");
        const res = await window.STORAGE.fetchAdminData();
        if (res && res.ok) {
          showToast(`✅ 同步成功！學生 ${res.students.length} 人、紀錄 ${res.records.length} 筆、題庫 ${res.questionCount} 題`);
          render();
        } else {
          showToast("❌ 同步失敗：" + ((res && res.error) || "請重試"));
        }
      };
    }
  }

  // ---- 主渲染分派 ----
  function render() {
    updateTopBar();
    switch (state.view) {
      case "home": renderHome(); break;
      case "student_login": renderStudentLogin(); break;
      case "guest_login": renderGuestLogin(); break;
      case "teacher_gate": renderTeacherGate(); break;
      case "student_hub": renderStudentHub(); break;
      case "study_tools": renderStudyTools(); break;
      case "lesson_modes": renderLessonModes(); break;
      case "quiz": renderQuiz(); break;
      case "quiz_summary": renderQuizSummary(); break;
      case "teacher_dash": renderTeacherDashboard(); break;
      default: renderHome();
    }
  }

  // 啟動時背景靜默拉取公開年份／班別及去識別化排行榜（零 PII）
  if (window.STORAGE.getSettings().cloudApiUrl) {
    window.STORAGE.fetchPublicMeta();
    window.STORAGE.fetchLeaderboards().then(res => {
      if (res && res.ok && state.view !== "quiz") render();
    });
  }

  render();
})();
