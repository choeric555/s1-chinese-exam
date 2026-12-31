/**
 * 強心法 之 強攻初一上考 — v3 安全儲存與雲端後端引擎
 * 原則：
 *   1. 啟動時自動清除舊版遺留於 localStorage 之學生名單、老師名單與成績紀錄。
 *   2. Token、完整試題庫、後台全名名單與成績全部僅存於記憶體（RAM），絕不寫入 localStorage。
 *   3. 所有登入驗證（學生 5 位密碼、老師電郵、超級管理員密碼）均於 Apps Script 後端執行。
 *   4. 公開排行榜全面由後端去識別化運算（只顯示自訂暱稱或遮罩名＋班別）。
 */
window.STORAGE = (function () {
  const PREFS_KEY = "qxf_s1_prefs_v3";
  const LEGACY_KEYS = [
    "qxf_s1_students_v1",
    "qxf_s1_teachers_v1",
    "qxf_s1_records_v1",
    "qxf_s1_settings_v1"
  ];

  // ---- 啟動時自動清除舊版敏感 localStorage ----
  (function purgeLegacy() {
    try {
      let migratedApiUrl = "";
      let migratedGemini = "";
      const oldSet = localStorage.getItem("qxf_s1_settings_v1");
      if (oldSet) {
        try {
          const p = JSON.parse(oldSet);
          if (p && p.cloudApiUrl) migratedApiUrl = String(p.cloudApiUrl).trim();
          if (p && p.geminiApiKey) migratedGemini = String(p.geminiApiKey).trim();
        } catch (e) {}
      }
      LEGACY_KEYS.forEach(k => { try { localStorage.removeItem(k); } catch (e) {} });
      if (!localStorage.getItem(PREFS_KEY)) {
        const eq = safeReadRaw("qxf_s1_equipped_badges_v1", {});
        const cn = safeReadRaw("qxf_s1_cert_nicknames_v1", {});
        localStorage.setItem(PREFS_KEY, JSON.stringify({
          cloudApiUrl: migratedApiUrl || (window.APP_CONFIG && window.APP_CONFIG.defaultCloudApiUrl) || "",
          geminiApiKey: migratedGemini || "",
          equippedBadges: eq,
          certNicknames: cn
        }));
      }
    } catch (e) {}
  })();

  function safeReadRaw(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function getPrefs() {
    const def = {
      cloudApiUrl: (window.APP_CONFIG && window.APP_CONFIG.defaultCloudApiUrl) || "",
      geminiApiKey: "",
      equippedBadges: {},
      certNicknames: {}
    };
    const saved = safeReadRaw(PREFS_KEY, {});
    return {
      cloudApiUrl: (saved && saved.cloudApiUrl) || def.cloudApiUrl,
      geminiApiKey: (saved && saved.geminiApiKey) || "",
      equippedBadges: (saved && saved.equippedBadges) || {},
      certNicknames: (saved && saved.certNicknames) || {}
    };
  }

  function savePrefs(patch) {
    const next = Object.assign({}, getPrefs(), patch || {});
    delete next.superAdminPin; // 嚴禁在前端儲存管理員密碼
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(next)); } catch (e) {}
    return next;
  }

  // ---- 記憶體專屬狀態（不落地至 localStorage） ----
  const mem = {
    token: "",
    expiresAt: 0,
    user: null,
    myRecords: [],
    blitzTodayCount: 0,
    fullBankLoaded: false,
    publicMeta: {
      years: (window.APP_CONFIG && window.APP_CONFIG.defaultYears || ["26-27"]).slice(),
      classes: (window.APP_CONFIG && window.APP_CONFIG.defaultClasses || ["1H", "1M", "1S", "1T"]).slice()
    },
    leaderboards: {
      all: [],
      blitz60: [],
      lessons: {},
      classes: [],
      growth: [],
      exam: []
    },
    adminData: {
      students: [],
      teachers: [],
      records: [],
      questionCount: 0
    }
  };

  function getEndpoint() {
    return String(getPrefs().cloudApiUrl || (window.APP_CONFIG && window.APP_CONFIG.defaultCloudApiUrl) || "").trim();
  }

  async function apiGet(action, params) {
    const url = getEndpoint();
    if (!url) return { ok: false, error: "尚未設定雲端後端網址。" };
    try {
      const qs = new URLSearchParams(Object.assign({ action, t: String(Date.now()) }, params || {})).toString();
      const resp = await fetch(`${url}?${qs}`, { method: "GET" });
      if (!resp.ok) throw new Error("HTTP " + resp.status);
      return await resp.json();
    } catch (e) {
      return { ok: false, error: "無法連線至雲端伺服器，請檢查網絡後再試。" };
    }
  }

  async function apiPost(action, payload) {
    const url = getEndpoint();
    if (!url) return { ok: false, error: "尚未設定雲端後端網址。" };
    try {
      const body = { action, payload: payload || {} };
      if (mem.token) body.token = mem.token;
      const resp = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(body)
      });
      if (!resp.ok) throw new Error("HTTP " + resp.status);
      const data = await resp.json();
      if (data && data.authExpired) {
        clearSession();
      }
      return data;
    } catch (e) {
      return { ok: false, error: "無法連線至安全雲端後端，請確認已部署最新版 Apps Script 並檢查網絡。" };
    }
  }

  function clearSession() {
    mem.token = "";
    mem.expiresAt = 0;
    mem.user = null;
    mem.myRecords = [];
    mem.blitzTodayCount = 0;
    mem.fullBankLoaded = false;
    mem.adminData = { students: [], teachers: [], records: [], questionCount: 0 };
    window.RUNTIME_QUESTION_BANK = null;
  }

  function isTokenValid() {
    return Boolean(mem.token && mem.expiresAt && Date.now() < mem.expiresAt);
  }

  // ---- 公開安全端點 ----
  async function fetchPublicMeta() {
    const res = await apiGet("publicMeta");
    if (res && res.ok) {
      if (Array.isArray(res.years) && res.years.length) mem.publicMeta.years = res.years;
      if (Array.isArray(res.classes) && res.classes.length) mem.publicMeta.classes = res.classes;
    }
    return res;
  }

  async function lookupStudent(year, className, classNo) {
    return apiGet("lookupStudent", { year, className, classNo });
  }

  async function fetchLeaderboards() {
    const res = await apiGet("getLeaderboards");
    if (res && res.ok && res.leaderboards) {
      mem.leaderboards = res.leaderboards;
    }
    return res;
  }

  // ---- 登入端點（後端核對密碼 + 發放 6 小時 Token + 載入完整題庫至記憶體） ----
  async function studentLogin(year, className, classNo, pin5) {
    const res = await apiPost("studentLogin", { year, className, classNo, pin5 });
    if (res && res.ok) {
      mem.token = res.token;
      mem.expiresAt = res.expiresAt;
      mem.user = res.user;
      mem.myRecords = Array.isArray(res.myRecords) ? res.myRecords : [];
      mem.blitzTodayCount = Number(res.blitzTodayCount || 0);
      if (res.leaderboards) mem.leaderboards = res.leaderboards;
      if (Array.isArray(res.questions) && res.questions.length > 0) {
        window.RUNTIME_QUESTION_BANK = res.questions;
        mem.fullBankLoaded = true;
      }
    }
    return res;
  }

  async function teacherLogin(email) {
    const res = await apiPost("teacherLogin", { email });
    if (res && res.ok) {
      mem.token = res.token;
      mem.expiresAt = res.expiresAt;
      mem.user = res.user;
      await fetchAdminData();
    }
    return res;
  }

  async function adminLogin(pin) {
    const res = await apiPost("adminLogin", { pin });
    if (res && res.ok) {
      mem.token = res.token;
      mem.expiresAt = res.expiresAt;
      mem.user = res.user;
      await fetchAdminData();
    }
    return res;
  }

  async function updateNickname(nickname) {
    const res = await apiPost("updateNickname", { nickname });
    if (res && res.ok) {
      if (mem.user) {
        mem.user.nickname = res.nickname || "";
        mem.user.displayName = res.displayName || mem.user.maskedName;
      }
      if (res.leaderboards) mem.leaderboards = res.leaderboards;
    }
    return res;
  }

  async function addRecord(record) {
    const entry = {
      id: "rec_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      timestamp: new Date().toLocaleString("zh-HK", { hour12: false }),
      isoTime: new Date().toISOString(),
      ...record
    };
    const res = await apiPost("addRecord", entry);
    if (res && res.ok) {
      if (Array.isArray(res.myRecords)) mem.myRecords = res.myRecords;
      if (res.blitzTodayCount !== undefined) mem.blitzTodayCount = Number(res.blitzTodayCount || 0);
      if (res.leaderboards) mem.leaderboards = res.leaderboards;
    }
    return res;
  }

  // ---- 老師／管理員後台 API ----
  async function fetchAdminData() {
    const res = await apiPost("getAdminData", {});
    if (res && res.ok) {
      mem.adminData = {
        students: Array.isArray(res.students) ? res.students : [],
        teachers: Array.isArray(res.teachers) ? res.teachers : [],
        records: Array.isArray(res.records) ? res.records : [],
        questionCount: Number(res.questionCount || 0)
      };
      if (res.leaderboards) mem.leaderboards = res.leaderboards;
    }
    return res;
  }

  async function clearNickname(year, className, classNo) {
    const res = await apiPost("clearNickname", { year, className, classNo });
    if (res && res.ok) await fetchAdminData();
    return res;
  }

  async function deleteRecord(id) {
    const res = await apiPost("deleteRecord", { id });
    if (res && res.ok) await fetchAdminData();
    return res;
  }

  async function deleteRecordsBatch(ids, onProgress) {
    const cleanIds = Array.from(new Set((ids || []).map(x => String(x || "").trim()).filter(Boolean)));
    if (cleanIds.length === 0) return { ok: false, deletedCount: 0, error: "未選擇任何紀錄" };
    // 先嘗試使用後端一次過批量刪除端點
    const res = await apiPost("deleteRecordsBatch", { ids: cleanIds });
    if (res && res.ok) {
      await fetchAdminData();
      return { ok: true, deletedCount: Number(res.deletedCount || cleanIds.length) };
    }
    // 向下兼容：若 Apps Script 尚未重新部署 deleteRecordsBatch，自動改用單筆 deleteRecord 逐一安全刪除
    let okCount = 0;
    for (let i = 0; i < cleanIds.length; i++) {
      const single = await apiPost("deleteRecord", { id: cleanIds[i] });
      if (single && single.ok) okCount++;
      if (typeof onProgress === "function") onProgress(i + 1, cleanIds.length);
    }
    await fetchAdminData();
    return { ok: okCount > 0, deletedCount: okCount, totalRequested: cleanIds.length };
  }

  function getTodayModeCount(lessonId, modeLabel) {
    const today = new Date().toISOString().slice(0, 10);
    const normMode = String(modeLabel || "").replace(/（逾時交卷）|（三面軍令耗盡）|（護榜無效）|（溫習模式）/g, "").trim();
    return (mem.myRecords || []).filter(r => {
      if (r.lessonId !== lessonId) return false;
      const d = String(r.isoTime || "").slice(0, 10);
      if (d !== today) return false;
      const rm = String(r.modeLabel || "").replace(/（逾時交卷）|（三面軍令耗盡）|（護榜無效）|（溫習模式）/g, "").trim();
      if (rm !== normMode) return false;
      return Number(r.percentage || 0) >= 50;
    }).length;
  }

  async function addOrUpdateStudent(student) {
    const res = await apiPost("addStudent", student);
    if (res && res.ok) await fetchAdminData();
    return res;
  }

  async function importStudentsFromText(rawText) {
    const lines = String(rawText || "").split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const batch = [];
    for (const line of lines) {
      if (line.includes("年份") && line.includes("班別")) continue;
      const cols = line.split(/\t|,|，/).map(c => c.trim()).filter(c => c !== "");
      if (cols.length >= 4) {
        batch.push({
          year: cols[0],
          className: cols[1].toUpperCase(),
          classNo: cols[2].replace(/^0+/, "") || "0",
          name: cols[3],
          email: (cols[4] || "").toLowerCase()
        });
      }
    }
    if (batch.length === 0) return { ok: false, count: 0 };
    const res = await apiPost("bulkStudents", { students: batch });
    if (res && res.ok) await fetchAdminData();
    return { ok: !!(res && res.ok), count: batch.length };
  }

  async function deleteStudent(year, className, classNo) {
    const res = await apiPost("deleteStudent", { year, className, classNo });
    if (res && res.ok) await fetchAdminData();
    return res;
  }

  async function addTeacher(name, email) {
    const res = await apiPost("addTeacher", { name, email });
    if (res && res.ok) await fetchAdminData();
    return res;
  }

  async function deleteTeacher(email) {
    const res = await apiPost("deleteTeacher", { email });
    if (res && res.ok) await fetchAdminData();
    return res;
  }

  async function changeAdminPin(newPin) {
    return apiPost("changeAdminPin", { newPin });
  }

  // ---- 同步匯出（老師後台使用記憶體中之完整紀錄） ----
  function downloadBlob(content, filename, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 300);
  }

  function csvEscape(v) {
    const s = String(v === undefined || v === null ? "" : v);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function exportRecordsCSV(filteredRecords) {
    const recs = filteredRecords || mem.adminData.records || [];
    const headers = ["提交時間", "學年", "班別", "班號", "姓名", "電郵", "篇章／項目", "練習模式", "得分", "滿分", "準確率(%)", "用時(秒)", "異常標記"];
    const rows = [headers.map(csvEscape).join(",")];
    recs.forEach(r => {
      rows.push([
        r.timestamp, r.year || "-", r.className || "-", r.classNo || "-",
        r.name || "", r.email || "", r.lessonTitle || "", r.modeLabel || "",
        r.score, r.maxScore, r.percentage, r.durationSec || 0,
        r.isSuspicious ? ("疑異常:" + (r.suspiciousReason || "")) : ""
      ].map(csvEscape).join(","));
    });
    downloadBlob("\uFEFF" + rows.join("\r\n"), `強攻初一上考_成績紀錄_${new Date().toISOString().slice(0, 10)}.csv`, "text/csv;charset=utf-8;");
  }

  function exportRecordsTXT(filteredRecords) {
    const recs = filteredRecords || mem.adminData.records || [];
    const lines = [
      "========================================================",
      "  強心法 之 強攻初一上考 by YK CHO — 學生成績報表",
      `  匯出時間：${new Date().toLocaleString("zh-HK", { hour12: false })}`,
      `  總紀錄數：${recs.length} 筆`,
      "========================================================",
      ""
    ];
    recs.forEach((r, idx) => {
      lines.push(`${idx + 1}. ${r.timestamp} | ${r.year} ${r.className} (${r.classNo}號) ${r.name} <${r.email || ""}>${r.isSuspicious ? " [⚠️ 疑異常：" + r.suspiciousReason + "]" : ""}`);
      lines.push(`   項目：${r.lessonTitle}｜模式：${r.modeLabel}`);
      lines.push(`   成績：${r.score} / ${r.maxScore} 分（${r.percentage}%）｜用時：${r.durationSec || 0} 秒`);
      lines.push("");
    });
    downloadBlob(lines.join("\r\n"), `強攻初一上考_成績報表_${new Date().toISOString().slice(0, 10)}.txt`, "text/plain;charset=utf-8;");
  }

  return {
    getSettings: () => getPrefs(),
    saveSettings: (p) => savePrefs(p),
    clearSession,
    isTokenValid,
    isFullBankLoaded: () => mem.fullBankLoaded && isTokenValid(),
    getPublicMeta: () => mem.publicMeta,
    getMyRecords: () => mem.myRecords,
    getBlitzTodayCount: () => mem.blitzTodayCount,
    getTodayModeCount,
    getLeaderboards: () => mem.leaderboards,
    getAdminData: () => mem.adminData,
    fetchPublicMeta,
    lookupStudent,
    fetchLeaderboards,
    studentLogin,
    teacherLogin,
    adminLogin,
    updateNickname,
    addRecord,
    fetchAdminData,
    clearNickname,
    deleteRecord,
    deleteRecordsBatch,
    addOrUpdateStudent,
    importStudentsFromText,
    deleteStudent,
    addTeacher,
    deleteTeacher,
    changeAdminPin,
    getAllEquippedBadges: () => getPrefs().equippedBadges || {},
    getEquippedBadge: (k) => (getPrefs().equippedBadges || {})[k] || "",
    setEquippedBadge: (k, bid) => {
      const eq = Object.assign({}, getPrefs().equippedBadges || {});
      if (!bid) delete eq[k]; else eq[k] = bid;
      savePrefs({ equippedBadges: eq });
    },
    getCertNickname: (k) => (getPrefs().certNicknames || {})[k] || "",
    setCertNickname: (k, nick) => {
      const cn = Object.assign({}, getPrefs().certNicknames || {});
      cn[k] = String(nick || "").trim();
      savePrefs({ certNicknames: cn });
    },
    exportRecordsCSV,
    exportRecordsTXT
  };
})();
