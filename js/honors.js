/**
 * 強心法 之 強攻初一上考 — 徽章成就與榮譽狀（IG Story 9:16 / 徽章卡 1:1）渲染引擎
 * 內嵌老師手繪「欣賞你 WELL DONE」印記，支援離線下載與手機原生分享
 */
window.HONORS_ENGINE = (function () {
  const BADGES = [
    // --- 實力成就類 ---
    {
      id: "first_step",
      category: "實力成就",
      icon: "🌱",
      name: "初試啼聲",
      desc: "完成人生第一場練習或小測",
      color: "#2f855a",
      check: (m) => m.attempts >= 1
    },
    {
      id: "classical_master",
      category: "實力成就",
      icon: "📜",
      name: "文言小達人",
      desc: "《岳飛之少年時代》或《陳太丘與友期行》達 85% 以上",
      color: "#9b2c2c",
      check: (m) => m.bestByLesson.yuefei >= 85 || m.bestByLesson.chentaiqiu >= 85
    },
    {
      id: "blitz_archer",
      category: "實力成就",
      icon: "⚡",
      name: "疾風神射手",
      desc: "60 秒跨課限時挑戰單次奪得 80 分或以上",
      color: "#d97706",
      check: (m) => m.bestBlitzScore >= 80
    },
    {
      id: "five_passages",
      category: "實力成就",
      icon: "📚",
      name: "五篇通曉",
      desc: "五篇指定篇章均至少完成一次練習",
      color: "#1d4e5f",
      check: (m) => m.completedLessonsCount >= 5
    },

    // --- 毅力態度類（特別鼓勵能力一般的同學） ---
    {
      id: "burn_firewood",
      category: "毅力態度",
      icon: "🔥",
      name: "拾薪為燭",
      desc: "累計於 3 個不同日子登入完成溫習",
      color: "#c05621",
      check: (m) => m.activeDays >= 3
    },
    {
      id: "diligent_5",
      category: "毅力態度",
      icon: "💪",
      name: "勤學不倦",
      desc: "累計完成 5 次練習或小測",
      color: "#2b6cb0",
      check: (m) => m.attempts >= 5
    },
    {
      id: "tempered_12",
      category: "毅力態度",
      icon: "🛡️",
      name: "百煉成鋼",
      desc: "累計完成 12 次練習或小測",
      color: "#553c9a",
      check: (m) => m.attempts >= 12
    },
    {
      id: "never_give_up",
      category: "毅力態度",
      icon: "🚀",
      name: "屢敗屢戰",
      desc: "同一篇章再次挑戰並較前一次成績進步",
      color: "#0f766e",
      check: (m) => m.hasLessonImprovement
    },

    // --- 趣味彩蛋類 ---
    {
      id: "no_chabuduo",
      category: "趣味彩蛋",
      icon: "🎯",
      name: "拒絕差不多",
      desc: "任何一次練習或小測準確率達 90% 或以上",
      color: "#b83b2a",
      check: (m) => m.bestPct >= 90
    },
    {
      id: "class_pride",
      category: "趣味彩蛋",
      icon: "🏫",
      name: "全班之光",
      desc: "為所屬班別貢獻並突破 300 榮譽積分",
      color: "#2563eb",
      check: (m) => m.xp >= 300
    },
    {
      id: "perfect_score",
      category: "趣味彩蛋",
      icon: "👑",
      name: "滿分狀元",
      desc: "在任何一場練習或小測奪得 100% 滿分",
      color: "#b45309",
      check: (m) => m.bestPct >= 100
    },
    {
      id: "exam_pioneer",
      category: "趣味彩蛋",
      icon: "🏅",
      name: "期考先鋒",
      desc: "完成一次 100 分跨課綜合小測",
      color: "#7c3aed",
      check: (m) => m.examAttempts >= 1
    }
  ];

  const CERTIFICATES = [
    {
      id: "bronze",
      tier: "青銅級",
      icon: "🥉",
      title: "勤學青銅狀",
      subtitle: "千里之行，始於足下",
      requirement: "累積 150 積分 或 完成 2 次練習",
      praise: "踏出勤學第一步，態度認真值得嘉許！繼續加油，下一個目標就在眼前！",
      palette: { bg1: "#4a2c18", bg2: "#7c4a26", accent: "#e6a96b", badgeBg: "#9c6234" },
      check: (m) => m.xp >= 150 || m.attempts >= 2
    },
    {
      id: "silver",
      tier: "白銀級",
      icon: "🥈",
      title: "精進白銀狀",
      subtitle: "溫故知新，日就月將",
      requirement: "累積 500 積分 或 完成 5 次練習",
      praise: "溫習持之以恆，對課文重點漸見掌握，認真態度令人眼前一亮！",
      palette: { bg1: "#243b4a", bg2: "#3b5d73", accent: "#cbd5e1", badgeBg: "#475569" },
      check: (m) => m.xp >= 500 || m.attempts >= 5
    },
    {
      id: "gold",
      tier: "黃金級",
      icon: "🥇",
      title: "卓越黃金狀",
      subtitle: "學海無涯，功不唐捐",
      requirement: "累積 1,200 積分 或 達成 3 篇 80% 以上",
      praise: "表現卓越出眾，無論白話或文言均見真章，實乃班中學習楷模！",
      palette: { bg1: "#5c3b07", bg2: "#9a6700", accent: "#fcd34d", badgeBg: "#b45309" },
      check: (m) => m.xp >= 1200 || m.lessonsAbove80 >= 3
    },
    {
      id: "champion",
      tier: "狀元級",
      icon: "👑",
      title: "強心狀元令",
      subtitle: "文武雙全，獨佔鰲頭",
      requirement: "累積 2,500 積分 或 五篇通曉且 60 秒挑戰達 100 分",
      praise: "博學篤志，貫通五篇精髓，傲視群雄！老師以你為榮，期考定必大放異彩！",
      palette: { bg1: "#5b1212", bg2: "#9b1c1c", accent: "#fde047", badgeBg: "#b91c1c" },
      check: (m) => m.xp >= 2500 || (m.completedLessonsCount >= 5 && m.bestBlitzScore >= 100)
    },
    {
      id: "blitz_star",
      tier: "極速特別狀",
      icon: "⚡",
      title: "60 秒極速達人狀",
      subtitle: "眼明手快，胸有成竹",
      requirement: "完成至少一次「60 秒跨課限時挑戰」",
      praise: "限時 60 秒內靈活應戰、思維敏捷，跨課知識反應飛快，真係好犀利！",
      palette: { bg1: "#1e1b4b", bg2: "#3730a3", accent: "#38bdf8", badgeBg: "#4338ca" },
      check: (m) => m.blitzAttempts >= 1
    }
  ];

  function computeMetrics(myRecords, xp) {
    const lessonIds = (window.APP_CONFIG && window.APP_CONFIG.lessons || []).map(l => l.id);
    const bestByLesson = {};
    const lessonSet = new Set();
    const daysSet = new Set();
    let bestPct = 0;
    let bestBlitzScore = 0;
    let blitzAttempts = 0;
    let examAttempts = 0;
    const lessonHistory = {};

    const sorted = (myRecords || []).slice().sort((a, b) => String(a.isoTime || "").localeCompare(String(b.isoTime || "")));
    const dailyModeCount = {};
    let effectiveAttempts = 0;

    sorted.forEach(r => {
      const pct = Number(r.percentage || 0);
      const score = Number(r.score || 0);
      const dayKey = String(r.isoTime || "").slice(0, 10) || String(r.timestamp || "").slice(0, 10);
      const normMode = String(r.modeLabel || "").replace(/（逾時交卷）|（三面軍令耗盡）|（護榜無效）|（溫習模式）/g, "").trim();

      if (r.lessonId === "blitz60") {
        const answeredCount = r.maxScore > 0 ? Math.round(r.maxScore / 10) : 0;
        const correctEst = Math.round((pct / 100) * answeredCount);
        const isValidBlitz = pct >= 70 && (correctEst >= 3 || score >= 30) && score <= 250;
        if (isValidBlitz) {
          blitzAttempts += 1;
          if (score > bestBlitzScore) bestBlitzScore = score;
          if (dayKey) daysSet.add(dayKey);
        }
        return;
      }

      // 一般練習及 100 分綜合小測：有效門檻 >= 50%，且同日同篇同模式首 2 次計入有效次數（防刷徽章）
      if (pct < 50) return;
      const dmk = `${dayKey}|${r.lessonId}|${normMode}`;
      dailyModeCount[dmk] = (dailyModeCount[dmk] || 0) + 1;
      if (pct > bestPct) bestPct = pct;
      if (dayKey) daysSet.add(dayKey);
      if (dailyModeCount[dmk] <= 2) {
        effectiveAttempts += 1;
      }

      if (r.lessonId === "cross_exam") {
        examAttempts += 1;
      } else if (lessonIds.includes(r.lessonId)) {
        lessonSet.add(r.lessonId);
        if (!bestByLesson[r.lessonId] || pct > bestByLesson[r.lessonId]) {
          bestByLesson[r.lessonId] = pct;
        }
        if (!lessonHistory[r.lessonId]) lessonHistory[r.lessonId] = [];
        lessonHistory[r.lessonId].push(pct);
      }
    });

    let hasLessonImprovement = false;
    Object.values(lessonHistory).forEach(arr => {
      if (arr.length >= 2) {
        const first = arr[0];
        if (arr.slice(1).some(v => v > first)) hasLessonImprovement = true;
      }
    });

    const lessonsAbove80 = Object.values(bestByLesson).filter(v => v >= 80).length;

    return {
      xp: Number(xp || 0),
      attempts: effectiveAttempts,
      bestPct,
      bestBlitzScore,
      blitzAttempts,
      examAttempts,
      activeDays: daysSet.size,
      completedLessonsCount: lessonSet.size,
      lessonsAbove80,
      bestByLesson,
      hasLessonImprovement
    };
  }

  function evaluateHonors(myRecords, xp) {
    const metrics = computeMetrics(myRecords, xp);
    const badges = BADGES.map(b => ({ ...b, unlocked: !!b.check(metrics) }));
    const certificates = CERTIFICATES.map(c => ({ ...c, unlocked: !!c.check(metrics) }));
    return {
      metrics,
      badges,
      unlockedBadges: badges.filter(b => b.unlocked),
      certificates,
      unlockedCertificates: certificates.filter(c => c.unlocked)
    };
  }

  function getBadgeById(id) {
    return BADGES.find(b => b.id === id) || null;
  }

  // ---- 共用 Canvas 輔助 ----
  let _cachedSealImg = null;
  function loadTeacherSealImage() {
    return new Promise((resolve) => {
      if (_cachedSealImg && _cachedSealImg.complete) return resolve(_cachedSealImg);
      if (!window.TEACHER_SEAL_DATA_URL) return resolve(null);
      const img = new Image();
      img.onload = () => {
        _cachedSealImg = img;
        resolve(img);
      };
      img.onerror = () => resolve(null);
      img.src = window.TEACHER_SEAL_DATA_URL;
    });
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawWrappedText(ctx, text, x, y, maxWidth, lineHeight) {
    const chars = String(text || "").split("");
    let line = "";
    let curY = y;
    for (let i = 0; i < chars.length; i++) {
      const testLine = line + chars[i];
      if (ctx.measureText(testLine).width > maxWidth && line.length > 0) {
        ctx.fillText(line, x, curY);
        line = chars[i];
        curY += lineHeight;
      } else {
        line = testLine;
      }
    }
    if (line) {
      ctx.fillText(line, x, curY);
      curY += lineHeight;
    }
    return curY;
  }

  // ---- 渲染 9:16 IG Story 榮譽狀（1080 x 1920） ----
  async function renderCertificateCanvas(canvas, opts) {
    const W = 1080;
    const H = 1920;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    const cert = opts.cert;
    const p = cert.palette;

    // 背景漸層
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, p.bg1);
    grad.addColorStop(0.55, p.bg2);
    grad.addColorStop(1, p.bg1);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // 柔和光暈裝飾
    const glow = ctx.createRadialGradient(W / 2, 520, 40, W / 2, 520, 560);
    glow.addColorStop(0, "rgba(255,255,255,0.16)");
    glow.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    // 典雅雙重金邊框
    ctx.strokeStyle = p.accent;
    ctx.lineWidth = 8;
    roundRectPath(ctx, 48, 56, W - 96, H - 112, 36);
    ctx.stroke();

    ctx.strokeStyle = "rgba(255,255,255,0.35)";
    ctx.lineWidth = 3;
    roundRectPath(ctx, 68, 76, W - 136, H - 152, 26);
    ctx.stroke();

    // 頂部標籤
    ctx.fillStyle = "rgba(255,255,255,0.15)";
    roundRectPath(ctx, 240, 128, 600, 68, 34);
    ctx.fill();
    ctx.fillStyle = p.accent;
    ctx.font = '700 32px "Noto Sans TC", sans-serif';
    ctx.textAlign = "center";
    ctx.fillText("強心法 之 強攻初一上考", W / 2, 174);

    // 主標題：榮譽狀
    ctx.fillStyle = "#ffffff";
    ctx.font = '900 84px "Noto Serif TC", "Noto Sans TC", serif';
    ctx.fillText("榮  譽  狀", W / 2, 298);

    // 徽章大圓
    ctx.fillStyle = "rgba(255,255,255,0.14)";
    ctx.beginPath();
    ctx.arc(W / 2, 435, 92, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = p.accent;
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.font = '90px "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
    ctx.fillText(cert.icon, W / 2, 466);

    // 榮譽等級名稱
    ctx.fillStyle = p.accent;
    ctx.font = '900 66px "Noto Serif TC", "Noto Sans TC", serif';
    ctx.fillText(cert.title, W / 2, 606);

    ctx.fillStyle = "rgba(255,255,255,0.88)";
    ctx.font = '600 32px "Noto Sans TC", sans-serif';
    ctx.fillText(`「${cert.subtitle}」`, W / 2, 660);

    // 宣紙主卡區
    ctx.fillStyle = "#fdfbf6";
    roundRectPath(ctx, 108, 710, W - 216, 1030, 32);
    ctx.fill();
    ctx.strokeStyle = p.accent;
    ctx.lineWidth = 4;
    ctx.stroke();

    // 茲證明 + 學生名稱
    ctx.fillStyle = "#5c6870";
    ctx.font = '600 30px "Noto Sans TC", sans-serif';
    ctx.fillText("茲嘉許", W / 2, 785);

    ctx.fillStyle = "#1d2a32";
    ctx.font = '900 64px "Noto Serif TC", "Noto Sans TC", serif';
    ctx.fillText(opts.displayName || "挑戰者", W / 2, 868);

    if (opts.classLabel) {
      ctx.fillStyle = "#1d4e5f";
      ctx.font = '700 30px "Noto Sans TC", sans-serif';
      ctx.fillText(opts.classLabel, W / 2, 916);
    }

    // 分隔線
    ctx.strokeStyle = "#e2ddd0";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(180, 952);
    ctx.lineTo(W - 180, 952);
    ctx.stroke();

    // 三欄戰績卡
    const m = opts.metrics || {};
    const statItems = cert.id === "blitz_star"
      ? [
          { label: "60秒最高分", val: `${m.bestBlitzScore || 0} 分` },
          { label: "榮譽總積分", val: `${m.xp || 0}` },
          { label: "已獲徽章", val: `${opts.unlockedBadgeCount || 0} 枚` }
        ]
      : [
          { label: "榮譽總積分", val: `${m.xp || 0}` },
          { label: "最高準確率", val: `${m.bestPct || 0}%` },
          { label: "已獲徽章", val: `${opts.unlockedBadgeCount || 0} 枚` }
        ];

    const boxW = 248;
    const gap = 22;
    const startX = (W - (boxW * 3 + gap * 2)) / 2;
    statItems.forEach((st, idx) => {
      const bx = startX + idx * (boxW + gap);
      ctx.fillStyle = "#f4efe4";
      roundRectPath(ctx, bx, 984, boxW, 132, 18);
      ctx.fill();
      ctx.fillStyle = "#6c767d";
      ctx.font = '600 24px "Noto Sans TC", sans-serif';
      ctx.fillText(st.label, bx + boxW / 2, 1028);
      ctx.fillStyle = "#b83b2a";
      ctx.font = '900 42px "Noto Sans TC", sans-serif';
      ctx.fillText(st.val, bx + boxW / 2, 1088);
    });

    // 老師評語
    ctx.fillStyle = "#2b3a42";
    ctx.font = '600 31px "Noto Sans TC", sans-serif';
    ctx.textAlign = "center";
    drawWrappedText(ctx, cert.praise, W / 2, 1185, 760, 48);

    // 老師手繪頭像印記區
    const sealImg = await loadTeacherSealImage();
    const imgSize = 320;
    const imgX = W / 2 - imgSize / 2;
    const imgY = 1325;

    ctx.save();
    ctx.fillStyle = "#ffffff";
    ctx.shadowColor = "rgba(0,0,0,0.12)";
    ctx.shadowBlur = 18;
    roundRectPath(ctx, imgX - 14, imgY - 14, imgSize + 28, imgSize + 28, 28);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = "#e6decb";
    ctx.lineWidth = 3;
    roundRectPath(ctx, imgX - 14, imgY - 14, imgSize + 28, imgSize + 28, 28);
    ctx.stroke();

    if (sealImg) {
      ctx.save();
      roundRectPath(ctx, imgX, imgY, imgSize, imgSize, 20);
      ctx.clip();
      ctx.drawImage(sealImg, imgX, imgY, imgSize, imgSize);
      ctx.restore();
    }

    // 右側傳統朱紅印章
    ctx.save();
    ctx.translate(imgX + imgSize + 36, imgY + imgSize - 56);
    ctx.rotate(-0.14);
    ctx.strokeStyle = "#b83b2a";
    ctx.fillStyle = "rgba(184,59,42,0.08)";
    ctx.lineWidth = 5;
    roundRectPath(ctx, -56, -56, 112, 112, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#b83b2a";
    ctx.font = '900 30px "Noto Serif TC", serif';
    ctx.textAlign = "center";
    ctx.fillText("師批", 0, -10);
    ctx.fillText("認證", 0, 32);
    ctx.restore();

    // 頒發日期與署名
    ctx.fillStyle = "#6c767d";
    ctx.font = '600 26px "Noto Sans TC", sans-serif';
    ctx.textAlign = "center";
    ctx.fillText(`頒發日期：${opts.dateStr || new Date().toISOString().slice(0, 10)}　｜　中文科老師印記`, W / 2, 1706);

    // 底部 IG 標籤
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.font = '700 28px "Noto Sans TC", sans-serif';
    ctx.fillText("#強心法  #強攻初一上考  #中文科榮譽狀", W / 2, 1812);
  }

  // ---- 渲染 1:1 徽章成就卡（1080 x 1080，適合 IG 貼文或頭像展示） ----
  async function renderBadgeCardCanvas(canvas, opts) {
    const W = 1080;
    const H = 1080;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    const b = opts.badge;

    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, "#143844");
    grad.addColorStop(0.6, "#1d4e5f");
    grad.addColorStop(1, "#0f2933");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = "#f5d79b";
    ctx.lineWidth = 8;
    roundRectPath(ctx, 42, 42, W - 84, H - 84, 34);
    ctx.stroke();

    ctx.fillStyle = "#f5d79b";
    ctx.font = '700 30px "Noto Sans TC", sans-serif';
    ctx.textAlign = "center";
    ctx.fillText(`強心法 之 強攻初一上考 ・ ${b.category}徽章`, W / 2, 126);

    // 中央發光徽章圓章
    ctx.fillStyle = b.color || "#c05621";
    ctx.beginPath();
    ctx.arc(W / 2, 340, 140, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#fde68a";
    ctx.lineWidth = 10;
    ctx.stroke();

    ctx.font = '130px "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
    ctx.fillText(b.icon, W / 2, 386);

    ctx.fillStyle = "#ffffff";
    ctx.font = '900 72px "Noto Serif TC", "Noto Sans TC", serif';
    ctx.fillText(`【${b.name}】`, W / 2, 578);

    ctx.fillStyle = "#e2e8f0";
    ctx.font = '600 34px "Noto Sans TC", sans-serif';
    drawWrappedText(ctx, b.desc, W / 2, 646, 820, 48);

    // 底部資訊與老師小印記
    ctx.fillStyle = "#fdfbf6";
    roundRectPath(ctx, 96, 756, W - 192, 220, 26);
    ctx.fill();

    ctx.textAlign = "left";
    ctx.fillStyle = "#1d2a32";
    ctx.font = '900 44px "Noto Serif TC", "Noto Sans TC", serif';
    ctx.fillText(opts.displayName || "挑戰者", 142, 835);

    ctx.fillStyle = "#5c6870";
    ctx.font = '600 28px "Noto Sans TC", sans-serif';
    ctx.fillText(`${opts.classLabel ? opts.classLabel + " ｜ " : ""}已解鎖 ${opts.unlockedCount || 1} / ${BADGES.length} 枚徽章`, 142, 892);
    ctx.fillStyle = "#b83b2a";
    ctx.font = '700 26px "Noto Sans TC", sans-serif';
    ctx.fillText("#強心法 #強攻初一上考", 142, 940);

    const sealImg = await loadTeacherSealImage();
    if (sealImg) {
      const s = 176;
      const sx = W - 96 - s - 22;
      const sy = 778;
      ctx.save();
      roundRectPath(ctx, sx, sy, s, s, 18);
      ctx.clip();
      ctx.drawImage(sealImg, sx, sy, s, s);
      ctx.restore();
    }
  }

  async function downloadOrShareCanvas(canvas, filename, shareTitle) {
    return new Promise((resolve) => {
      canvas.toBlob(async (blob) => {
        if (!blob) return resolve("error");
        // 若手機瀏覽器支援原生分享圖片（可直接分享到 IG Story），優先提供原生分享或降級下載
        const file = new File([blob], filename, { type: "image/png" });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          try {
            await navigator.share({
              title: shareTitle || "強攻初一上考榮譽認證",
              text: "我在「強心法 之 強攻初一上考」奪得新榮譽！",
              files: [file]
            });
            return resolve("shared");
          } catch (err) {
            if (err && err.name === "AbortError") return resolve("cancelled");
          }
        }
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
          URL.revokeObjectURL(url);
          a.remove();
        }, 400);
        resolve("downloaded");
      }, "image/png");
    });
  }

  return {
    BADGES,
    CERTIFICATES,
    evaluateHonors,
    getBadgeById,
    renderCertificateCanvas,
    renderBadgeCardCanvas,
    downloadOrShareCanvas
  };
})();
