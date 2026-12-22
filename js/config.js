/**
 * 強心法 之 強攻初一上考 by YK CHO（v3 安全零洩漏設定檔）
 * 前端零洩漏：不存放任何學生名單、全名、電郵、老師電郵、管理員密碼或完整試題庫。
 */
window.APP_CONFIG = {
  appName: "強心法 之 強攻初一上考",
  shortName: "強攻初一",
  author: "by YK CHO",
  version: "3.0.0",

  // 已接駁 Google Apps Script 安全強化雲端後端
  defaultCloudApiUrl: "https://script.google.com/macros/s/AKfycbwQprVrFIkzk1IrW9EELnp-BSwNi6Kz9Uc0FPJ9cyAVw_i_EjtuOM9VILesEQUwqqgKZA/exec",

  defaultYears: ["26-27"],
  defaultClasses: ["1H", "1M", "1S", "1T"],

  // 五篇指定篇章公開中繼資料（不含任何題目或個人私隱）
  lessons: [
    {
      id: "xiaoshi",
      title: "一件小事",
      author: "魯迅",
      unit: "單元一・講讀",
      type: "白話記敍文",
      theme: "小人物的崇高品格與知識分子的自我反省",
      badgeColor: "#2b6cb0",
      icon: "🛺"
    },
    {
      id: "chentaiqiu",
      title: "陳太丘與友期行",
      author: "劉義慶",
      unit: "單元一・導讀",
      type: "文言記敍文",
      theme: "聰敏明辨是非、重視守信與知禮",
      badgeColor: "#2f855a",
      icon: "📜"
    },
    {
      id: "chabuduo",
      title: "差不多先生傳",
      author: "胡適",
      unit: "單元二・講讀一",
      type: "白話諷刺記人",
      theme: "諷刺國人處事馬虎敷衍的通病",
      badgeColor: "#c05621",
      icon: "🚂"
    },
    {
      id: "yuefei",
      title: "岳飛之少年時代",
      author: "佚名",
      unit: "單元二・講讀二",
      type: "文言人物傳記",
      theme: "勤奮向學、尊師孝親、以身報國",
      badgeColor: "#9b2c2c",
      icon: "🏹"
    },
    {
      id: "beiying",
      title: "背影",
      author: "朱自清",
      unit: "單元三・講讀",
      type: "白話記敍抒情文",
      theme: "父愛深沉、對父親的感激與思念",
      badgeColor: "#6b46c1",
      icon: "🍊"
    }
  ]
};
