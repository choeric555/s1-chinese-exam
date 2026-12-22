/**
 * 強心法 之 強攻初一上考 — 智能批改、繁簡通吃、隨機抽題與100分跨課組卷引擎
 */
window.GRADING_ENGINE = (function () {
  // 簡體轉繁體核心對照表（涵蓋五篇課文、評分參考及日常中學生常用字）
  const S2T_MAP = {
    "万":"萬","与":"與","专":"專","业":"業","丛":"叢","东":"東","丝":"絲","丢":"丟","两":"兩","严":"嚴",
    "丧":"喪","个":"個","临":"臨","为":"為","丽":"麗","举":"舉","么":"麼","义":"義","乌":"烏","乐":"樂",
    "习":"習","乡":"鄉","书":"書","买":"買","乱":"亂","争":"爭","亏":"虧","云":"雲","亚":"亞","产":"產",
    "亲":"親","亿":"億","仅":"僅","从":"從","仑":"侖","仓":"倉","仪":"儀","们":"們","价":"價","众":"眾",
    "优":"優","伙":"夥","会":"會","伟":"偉","传":"傳","伤":"傷","伦":"倫","伪":"偽","体":"體","余":"餘",
    "佣":"傭","侠":"俠","侣":"侶","侥":"僥","侦":"偵","侧":"側","侨":"僑","俩":"倆","俭":"儉","债":"債",
    "倾":"傾","偿":"償","储":"儲","儿":"兒","兑":"兌","党":"黨","兰":"蘭","关":"關","兴":"興","养":"養",
    "兽":"獸","内":"內","冈":"岡","册":"冊","写":"寫","军":"軍","农":"農","冲":"衝","决":"決","况":"況",
    "凉":"涼","减":"減","凑":"湊","凛":"凜","几":"幾","凤":"鳳","凭":"憑","凯":"凱","击":"擊","凿":"鑿",
    "划":"劃","刘":"劉","则":"則","刚":"剛","创":"創","删":"刪","别":"別","利":"利","刮":"刮","制":"制",
    "剂":"劑","剑":"劍","剧":"劇","劝":"勸","办":"辦","务":"務","动":"動","励":"勵","劲":"勁","劳":"勞",
    "势":"勢","勋":"勳","匀":"勻","区":"區","医":"醫","华":"華","协":"協","单":"單","卖":"賣","卢":"盧",
    "卫":"衛","却":"卻","厂":"廠","厅":"廳","历":"歷","厉":"厲","压":"壓","厌":"厭","厕":"廁","厢":"廂",
    "厦":"廈","厨":"廚","县":"縣","参":"參","双":"雙","发":"發","变":"變","叙":"敍","叠":"疊","只":"只",
    "台":"台","叶":"葉","号":"號","叹":"歎","叽":"嘰","吓":"嚇","吕":"呂","吗":"嗎","吨":"噸","听":"聽",
    "启":"啟","吴":"吳","呐":"吶","员":"員","呗":"唄","呜":"嗚","咏":"詠","咙":"嚨","咸":"鹹","哀":"哀",
    "哑":"啞","响":"響","唤":"喚","喷":"噴","嘱":"囑","嚣":"囂","团":"團","园":"園","困":"困","围":"圍",
    "图":"圖","圆":"圓","圣":"聖","场":"場","坏":"壞","块":"塊","坚":"堅","坛":"壇","坝":"壩","坠":"墜",
    "垫":"墊","垦":"墾","垒":"壘","堕":"墮","墙":"牆","壮":"壯","声":"聲","壳":"殼","壶":"壺","处":"處",
    "备":"備","复":"復","够":"夠","头":"頭","夸":"誇","夹":"夾","夺":"奪","奋":"奮","奖":"獎","奥":"奧",
    "妆":"妝","妇":"婦","妈":"媽","娄":"婁","娇":"嬌","娱":"娛","婴":"嬰","孙":"孫","学":"學","宁":"寧",
    "宝":"寶","实":"實","宠":"寵","审":"審","宪":"憲","宫":"宮","宽":"寬","宾":"賓","寝":"寢","对":"對",
    "寻":"尋","导":"導","寿":"壽","将":"將","尔":"爾","尘":"塵","尝":"嘗","尧":"堯","尸":"屍","尽":"盡",
    "层":"層","屉":"屜","届":"屆","属":"屬","屡":"屢","屿":"嶼","岁":"歲","岂":"豈","岗":"崗","岛":"島",
    "岭":"嶺","岳":"岳","峡":"峽","峰":"峰","崇":"崇","川":"川","帅":"帥","师":"師","帐":"帳","帘":"簾",
    "帜":"幟","带":"帶","帧":"幀","帮":"幫","币":"幣","干":"幹","并":"並","广":"廣","庄":"莊","庆":"慶",
    "庐":"廬","库":"庫","应":"應","庙":"廟","庞":"龐","废":"廢","开":"開","异":"異","弃":"棄","张":"張",
    "弥":"彌","弯":"彎","弹":"彈","强":"強","归":"歸","当":"當","录":"錄","彦":"彥","彻":"徹","径":"徑",
    "忆":"憶","忧":"憂","快":"快","怀":"懷","态":"態","怂":"慫","怄":"慪","怅":"悵","怆":"愴","怜":"憐",
    "总":"總","怼":"懟","恋":"戀","恳":"懇","恶":"惡","恸":"慟","恼":"惱","悬":"懸","惊":"驚","惧":"懼",
    "惨":"慘","惩":"懲","惫":"憊","惭":"慚","惯":"慣","愤":"憤","愿":"願","慑":"懾","懒":"懶","戏":"戲",
    "战":"戰","户":"戶","扑":"撲","托":"託","执":"執","扩":"擴","扫":"掃","扬":"揚","扰":"擾","抚":"撫",
    "抛":"拋","抠":"摳","抢":"搶","护":"護","报":"報","担":"擔","拟":"擬","拥":"擁","拦":"攔","拧":"擰",
    "拨":"撥","择":"擇","挂":"掛","挚":"摯","挛":"攣","挤":"擠","挥":"揮","捞":"撈","损":"損","捡":"撿",
    "换":"換","据":"據","捷":"捷","掸":"撣","掷":"擲","搀":"攙","搁":"擱","搂":"摟","搅":"攪","搏":"搏",
    "携":"攜","摄":"攝","摆":"擺","摇":"搖","摊":"攤","撑":"撐","撵":"攆","攒":"攢","敌":"敵","敛":"斂",
    "数":"數","斋":"齋","斩":"斬","断":"斷","无":"無","旧":"舊","时":"時","旷":"曠","昼":"晝","显":"顯",
    "晋":"晉","晒":"曬","晓":"曉","晕":"暈","暂":"暫","暖":"暖","书":"書","会":"會","月":"月","术":"術",
    "机":"機","杀":"殺","杂":"雜","权":"權","条":"條","来":"來","杨":"楊","杰":"傑","极":"極","构":"構",
    "枢":"樞","枣":"棗","枪":"槍","枫":"楓","柜":"櫃","柠":"檸","查":"查","标":"標","栈":"棧","栋":"棟",
    "栏":"欄","树":"樹","栖":"棲","样":"樣","档":"檔","桥":"橋","桨":"槳","桩":"樁","梦":"夢","检":"檢",
    "棉":"棉","棋":"棋","棍":"棍","棒":"棒","楼":"樓","概":"概","榄":"欖","榜":"榜","荣":"榮","欢":"歡",
    "欧":"歐","岁":"歲","残":"殘","殴":"毆","毁":"毀","毕":"畢","毙":"斃","毡":"氈","气":"氣","氢":"氫",
    "汉":"漢","汗":"汗","江":"江","池":"池","汤":"湯","汪":"汪","汹":"洶","汽":"汽","汾":"汾","没":"沒",
    "沟":"溝","沥":"瀝","沧":"滄","沪":"滬","泞":"濘","泪":"淚","泽":"澤","洁":"潔","洒":"灑","洼":"窪",
    "浅":"淺","浆":"漿","浇":"澆","浊":"濁","测":"測","济":"濟","浑":"渾","浓":"濃","涂":"塗","涌":"湧",
    "涛":"濤","涝":"澇","涟":"漣","消":"消","涉":"涉","涩":"澀","润":"潤","涨":"漲","涩":"澀","淀":"澱",
    "渊":"淵","渐":"漸","渔":"漁","渗":"滲","温":"溫","游":"游","溃":"潰","溅":"濺","湿":"濕","满":"滿",
    "滤":"濾","滥":"濫","滨":"濱","滩":"灘","滚":"滾","滞":"滯","漂":"漂","漆":"漆","漏":"漏","演":"演",
    "漫":"漫","潜":"潛","澎":"澎","澳":"澳","激":"激","濒":"瀕","灭":"滅","灯":"燈","灵":"靈","灶":"竈",
    "灾":"災","灿":"燦","炉":"爐","炎":"炎","点":"點","炼":"煉","炽":"熾","烂":"爛","烃":"烴","烛":"燭",
    "烟":"煙","烦":"煩","烧":"燒","热":"熱","焕":"煥","焖":"燜","煮":"煮","爱":"愛","爷":"爺","牵":"牽",
    "牺":"犧","犹":"猶","状":"狀","狈":"狽","独":"獨","狭":"狹","狮":"獅","狱":"獄","猎":"獵","猪":"豬",
    "猫":"貓","献":"獻","玄":"玄","玛":"瑪","环":"環","现":"現","玲":"玲","珊":"珊","珍":"珍","班":"班",
    "球":"球","理":"理","琐":"瑣","琼":"瓊","电":"電","画":"畫","畅":"暢","畴":"疇","疗":"療","疟":"瘧",
    "疯":"瘋","症":"症","痒":"癢","痛":"痛","痴":"痴","瘫":"癱","瘪":"癟","皑":"皚","皱":"皺","盏":"盞",
    "盐":"鹽","监":"監","盖":"蓋","盗":"盜","盘":"盤","盛":"盛","盟":"盟","尽":"盡","众":"眾","睁":"睜",
    "瞒":"瞞","瞩":"矚","矫":"矯","矿":"礦","码":"碼","砖":"磚","砚":"硯","砾":"礫","础":"礎","硕":"碩",
    "确":"確","碍":"礙","碎":"碎","碑":"碑","碗":"碗","碟":"碟","碧":"碧","碰":"碰","礼":"禮","社":"社",
    "祖":"祖","祝":"祝","神":"神","祥":"祥","票":"票","祸":"禍","禄":"祿","禅":"禪","离":"離","秃":"禿",
    "种":"種","积":"積","称":"稱","移":"移","秽":"穢","税":"稅","稳":"穩","穷":"窮","窃":"竊","窍":"竅",
    "窑":"窯","窜":"竄","窝":"窩","窥":"窺","窦":"竇","竞":"競","笔":"筆","笋":"筍","笑":"笑","第":"第",
    "笼":"籠","筑":"築","策":"策","筛":"篩","筹":"籌","签":"簽","简":"簡","算":"算","管":"管","箭":"箭",
    "箱":"箱","节":"節","范":"範","篓":"簍","篮":"籃","篱":"籬","类":"類","粉":"粉","粮":"糧","粹":"粹",
    "精":"精","糊":"糊","糖":"糖","系":"系","纠":"糾","红":"紅","纤":"纖","约":"約","级":"級","纪":"紀",
    "纬":"緯","纯":"純","纲":"綱","纳":"納","纵":"縱","纷":"紛","纸":"紙","纹":"紋","纺":"紡","纽":"紐",
    "线":"線","练":"練","组":"組","绅":"紳","细":"細","织":"織","终":"終","绊":"絆","经":"經","结":"結",
    "绕":"繞","绘":"繪","给":"給","络":"絡","绝":"絕","绞":"絞","统":"統","继":"繼","绩":"績","绪":"緒",
    "续":"續","绳":"繩","维":"維","绵":"綿","综":"綜","绿":"綠","缀":"綴","缅":"緬","缓":"緩","编":"編",
    "缘":"緣","缚":"縛","缝":"縫","缩":"縮","缴":"繳","网":"網","罗":"羅","罚":"罰","罢":"罷","罪":"罪",
    "置":"置","署":"署","义":"義","习":"習","翘":"翹","翻":"翻","老":"老","考":"考","者":"者","而":"而",
    "耸":"聳","耻":"恥","耽":"耽","联":"聯","聘":"聘","聚":"聚","聪":"聰","肃":"肅","肠":"腸","肤":"膚",
    "肥":"肥","肩":"肩","肯":"肯","育":"育","胁":"脅","胆":"膽","背":"背","胜":"勝","胡":"胡","脉":"脈",
    "胶":"膠","胸":"胸","能":"能","脂":"脂","脆":"脆","脏":"臟","脑":"腦","脚":"腳","脱":"脫","脸":"臉",
    "腊":"臘","腐":"腐","腕":"腕","腰":"腰","腾":"騰","腿":"腿","膀":"膀","臂":"臂","舆":"輿","舍":"舍",
    "舒":"舒","舞":"舞","舰":"艦","舱":"艙","艰":"艱","色":"色","艳":"豔","艺":"藝","节":"節","芦":"蘆",
    "苇":"葦","苍":"蒼","苏":"蘇","苹":"蘋","范":"範","茎":"莖","茧":"繭","荐":"薦","草":"草","荒":"荒",
    "荣":"榮","药":"藥","荷":"荷","获":"獲","莹":"瑩","莲":"蓮","莱":"萊","荫":"蔭","荡":"蕩","营":"營",
    "萧":"蕭","萨":"薩","落":"落","著":"著","葛":"葛","葡":"葡","董":"董","葬":"葬","葱":"蔥","蒋":"蔣",
    "蒙":"蒙","蓝":"藍","蔡":"蔡","蔬":"蔬","蔽":"蔽","薄":"薄","薪":"薪","藏":"藏","虑":"慮","虽":"雖",
    "虾":"蝦","蚀":"蝕","蚁":"蟻","蚂":"螞","蚕":"蠶","蛮":"蠻","蛰":"蟄","蜡":"蠟","蝇":"蠅","蝉":"蟬",
    "蟹":"蟹","补":"補","表":"表","衬":"襯","衰":"衰","袄":"襖","袋":"袋","袍":"袍","袖":"袖","袜":"襪",
    "袭":"襲","装":"裝","裤":"褲","裙":"裙","裤":"褲","褴":"襤","褛":"褸","见":"見","观":"觀","规":"規",
    "觅":"覓","视":"視","览":"覽","觉":"覺","触":"觸","誉":"譽","计":"計","订":"訂","认":"認","讨":"討",
    "让":"讓","训":"訓","议":"議","讯":"訊","记":"記","讲":"講","讳":"諱","讶":"訝","许":"許","讹":"訛",
    "论":"論","讽":"諷","设":"設","访":"訪","证":"證","评":"評","识":"識","诉":"訴","词":"詞","译":"譯",
    "试":"試","诗":"詩","诚":"誠","话":"話","诞":"誕","询":"詢","详":"詳","语":"語","误":"誤","说":"說",
    "诵":"誦","请":"請","诸":"諸","诺":"諾","读":"讀","课":"課","谁":"誰","调":"調","谅":"諒","谈":"談",
    "谊":"誼","谋":"謀","谐":"諧","谓":"謂","谜":"謎","谢":"謝","谣":"謠","谤":"謗","谦":"謙","谨":"謹",
    "谱":"譜","谴":"譴","谷":"谷","豆":"豆","丰":"豐","竖":"豎","象":"象","豪":"豪","貌":"貌","贝":"貝",
    "贞":"貞","负":"負","贡":"貢","财":"財","责":"責","贤":"賢","败":"敗","账":"帳","货":"貨","质":"質",
    "贩":"販","贪":"貪","贫":"貧","贬":"貶","购":"購","贯":"貫","贱":"賤","贴":"貼","贵":"貴","贷":"貸",
    "贸":"貿","费":"費","贺":"賀","贼":"賊","贾":"賈","贿":"賄","资":"資","赋":"賦","赌":"賭","赏":"賞",
    "赐":"賜","赔":"賠","赖":"賴","赚":"賺","赛":"賽","赞":"讚","赠":"贈","赢":"贏","赶":"趕","赵":"趙",
    "趋":"趨","足":"足","跃":"躍","跌":"跌","跑":"跑","距":"距","跟":"跟","跨":"跨","路":"路","跳":"跳",
    "践":"踐","踏":"踏","踪":"蹤","蹒":"蹣","蹦":"蹦","躇":"躇","躯":"軀","车":"車","轨":"軌","转":"轉",
    "轮":"輪","软":"軟","轰":"轟","轻":"輕","载":"載","较":"較","辅":"輔","辆":"輛","辈":"輩","辉":"輝",
    "辑":"輯","输":"輸","辞":"辭","辩":"辯","边":"邊","辽":"遼","达":"達","迁":"遷","过":"過","迈":"邁",
    "迎":"迎","运":"運","近":"近","返":"返","还":"還","这":"這","进":"進","远":"遠","违":"違","连":"連",
    "迟":"遲","迫":"迫","述":"述","迷":"迷","迹":"跡","追":"追","退":"退","送":"送","逃":"逃","逆":"逆",
    "选":"選","逊":"遜","递":"遞","途":"途","通":"通","逝":"逝","速":"速","造":"造","逢":"逢","逻":"邏",
    "遗":"遺","遥":"遙","遭":"遭","遮":"遮","遵":"遵","避":"避","邀":"邀","邓":"鄧","郑":"鄭","邻":"鄰",
    "郁":"郁","郊":"郊","郎":"郎","部":"部","郭":"郭","邮":"郵","都":"都","乡":"鄉","酿":"釀","释":"釋",
    "里":"裏","重":"重","野":"野","量":"量","金":"金","针":"針","钉":"釘","钟":"鐘","钢":"鋼","钦":"欽",
    "钧":"鈞","钱":"錢","钻":"鑽","铁":"鐵","铃":"鈴","铅":"鉛","铜":"銅","铭":"銘","银":"銀","铺":"鋪",
    "链":"鏈","销":"銷","锁":"鎖","锅":"鍋","锋":"鋒","错":"錯","锡":"錫","锦":"錦","键":"鍵","镇":"鎮",
    "镜":"鏡","长":"長","门":"門","闪":"閃","闭":"閉","问":"問","闯":"闖","闲":"閒","间":"間","闷":"悶",
    "闹":"鬧","闻":"聞","阅":"閱","阔":"闊","队":"隊","阳":"陽","阴":"陰","阵":"陣","阶":"階","阻":"阻",
    "阿":"阿","际":"際","陆":"陸","陈":"陳","降":"降","限":"限","陕":"陝","院":"院","除":"除","险":"險",
    "陪":"陪","陵":"陵","陶":"陶","陷":"陷","隆":"隆","随":"隨","隐":"隱","隔":"隔","难":"難","雄":"雄",
    "雅":"雅","集":"集","雏":"雛","雕":"雕","雨":"雨","雪":"雪","雷":"雷","雾":"霧","需":"需","震":"震",
    "霜":"霜","霞":"霞","露":"露","霸":"霸","青":"青","静":"靜","非":"非","面":"面","革":"革","靴":"靴",
    "靶":"靶","鞋":"鞋","韧":"韌","韩":"韓","音":"音","韵":"韻","页":"頁","顶":"頂","顷":"頃","项":"項",
    "顺":"順","须":"須","顽":"頑","顾":"顧","顿":"頓","颁":"頒","颂":"頌","预":"預","领":"領","颇":"頗",
    "颈":"頸","颊":"頰","频":"頻","颗":"顆","题":"題","颜":"顏","额":"額","颠":"顛","类":"類","风":"風",
    "飘":"飄","飞":"飛","食":"食","饥":"飢","饭":"飯","饮":"飲","饰":"飾","饱":"飽","饲":"飼","饶":"饒",
    "饼":"餅","馆":"館","马":"馬","驭":"馭","驼":"駝","驾":"駕","骂":"罵","骄":"驕","验":"驗","骑":"騎",
    "骗":"騙","骚":"騷","骤":"驟","骨":"骨","高":"高","鬓":"鬢","斗":"鬥","闹":"鬧","鬼":"鬼","魂":"魂",
    "魄":"魄","魔":"魔","鱼":"魚","鲁":"魯","鲜":"鮮","鸟":"鳥","鸡":"雞","鸣":"鳴","鸦":"鴉","鸭":"鴨",
    "鸿":"鴻","鹅":"鵝","鹏":"鵬","鹤":"鶴","鹰":"鷹","麦":"麥","黄":"黃","默":"默","点":"點","齐":"齊",
    "齿":"齒","龄":"齡","龙":"龍","龟":"龜","叙":"敍","里":"裏","账":"帳","托":"託","台":"台","着":"着","著":"着","澹":"澹","淡":"澹","为":"為","于":"於","后":"後","复":"復","准":"準","历":"歷","范":"範","面":"麵",
    "踌":"躊","诧":"詫","驻":"駐","凄":"淒","拣":"揀","诊":"診","瓮":"甕","诣":"詣","蜡":"蠟","烛":"燭","洒":"灑","泪":"淚","惨":"慘","赋":"賦","闲":"閒","迂":"迂","蹒":"蹣","嘱":"囑","铺":"鋪","懒":"懶","讽":"諷","严":"嚴","谨":"謹","悬":"懸","应":"應","响":"響","叹":"歎","丧":"喪","贫":"貧","穷":"窮","诵":"誦","习":"習","鹏":"鵬","举":"舉","汤":"湯","阴":"陰","决":"決","赠":"贈","殉":"殉","义":"義","许":"許","报":"報","国":"國","顺":"順","铁":"鐵","辆":"輛","铜":"銅","伤":"傷","妇":"婦","装":"裝","势":"勢","讨":"討","误":"誤","惭":"慚","愧":"愧","恸":"慟","龄":"齡","誉":"譽","圆":"圓","礼":"禮","责":"責","骂":"罵","顾":"顧","戏":"戲","怒":"怒","辞":"辭","辩":"辯","驳":"駁","鄙":"鄙","视":"視","优":"優","异":"異","聪":"聰","敏":"敏","领":"領","悟":"悟","劳":"勞","勤":"勤","奋":"奮","尽":"盡","职":"職","诚":"誠","恳":"懇","贴":"貼","妥":"妥","遗":"遺","失":"失","节":"節","省":"省","险":"險","惊":"驚","讶":"訝","异":"異","压":"壓","威":"威","榨":"榨","藏":"藏","渺":"渺","伟":"偉","焕":"煥","启":"啟","悟":"悟","唤":"喚","醒":"醒","陋":"陋","弊":"弊","病":"病","祸":"禍","危":"危","害":"害","稳":"穩","重":"重","沉":"沉","厚":"厚","寡":"寡","气":"氣","书":"書","兵":"兵","战":"戰","军":"軍","历":"歷","史":"史","经":"經","典":"典","尊":"尊","师":"師","道":"道","亲":"親","爱":"愛","怀":"懷","抱":"抱","负":"負","远":"遠","志":"志","愿":"願","献":"獻","牺":"犧","牲":"牲",
    "舍":"捨","鹅":"鵝","访":"訪","仅":"僅","抚":"撫","称":"稱","赞":"讚","弃":"棄","备":"備","带":"帶","练":"練","动":"動","鸟":"鳥","满":"滿","达":"達","开":"開","实":"實","传":"傳","记":"記","岁":"歲","离":"離","弃":"棄","说":"說","话":"話","头":"頭","回":"回","玩":"玩","耍":"耍","等":"等","待":"待","愤":"憤","信":"信","用":"用","貌":"貌","拉":"拉","手":"手","亲":"親","父":"父","母":"母","冲":"衝","涛":"濤","乘":"乘","流":"流","漂":"漂","免":"免","死":"死"
  };

  // 異體字與標點統一標準化（讓繁體、簡體、異體字如 敍/敘、裏/裡、着/著、為/爲、台/臺、帳/賬、託/托 皆能準確配對！）
  const VARIANT_MAP = {
    "敘": "敍", "裡": "裏", "著": "着", "爲": "為", "臺": "台",
    "賬": "帳", "託": "託", "托": "託", "麽": "麼", "眾": "眾",
    "衆": "眾", "羣": "群", "温": "溫", "衞": "衛", "説": "說",
    "閱": "閱", "犠": "犧", "啓": "啟", "歎": "歎", "嘆": "歎",
    "澹": "淡", "淡": "淡", "才": "才", "纔": "才",
    "做": "做", "作": "作", "既": "既", "旣": "既", "牀": "床",
    "沉": "沉", "沈": "沉", "効": "效", "恥": "恥", "耻": "恥",
    "線": "線", "綫": "線", "腳": "腳", "脚": "腳", "卻": "卻", "却": "卻",
    "真": "真", "眞": "真", "值": "值", "値": "值", "直": "直",
    "黃": "黃", "黄": "黃", "黑": "黑", "黒": "黑", "青": "青", "靑": "青"
  };

  function normalizeText(str) {
    if (!str) return "";
    let out = "";
    for (let ch of String(str).trim()) {
      let c = S2T_MAP[ch] || ch;
      c = VARIANT_MAP[c] || c;
      out += c;
    }
    return out
      .replace(/[\s　]+/g, "")
      .replace(/[，。！？、；：「」『』（）()《》〈〉,.!?;:"'\-—…\/／]/g, "")
      .toLowerCase();
  }

  // 加密級隨機數（確保手機及各瀏覽器每次真正隨機，不出現偽隨機重複）
  function secureRandom() {
    try {
      if (typeof window !== "undefined" && window.crypto && window.crypto.getRandomValues) {
        const buf = new Uint32Array(1);
        window.crypto.getRandomValues(buf);
        return buf[0] / 4294967296;
      }
    } catch (e) {}
    return Math.random();
  }

  // Fisher-Yates 洗牌演算法
  function shuffle(array) {
    const arr = array.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(secureRandom() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  // 記錄上一次題序與選項次序（防連續兩次開局出現相同順序或相同正確選項位置）
  const HISTORY_KEY = "qxf_shuffle_history_v1";
  function readShuffleHistory() {
    try {
      return JSON.parse(localStorage.getItem(HISTORY_KEY) || "{}");
    } catch (e) {
      return {};
    }
  }
  function saveShuffleHistory(hist) {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(hist));
    } catch (e) {}
  }

  // 保證洗牌結果與上一次不同（特別針對 2~5 題小型練習及 4 個選擇題選項，徹底杜絕「次序相同」）
  function shuffleDifferent(array, prevSignature, keyFn, forbidFirstKey) {
    if (array.length <= 1) return array.slice();
    const getKey = keyFn || (x => String(x));
    let best = shuffle(array);

    for (let attempt = 0; attempt < 30; attempt++) {
      const cand = shuffle(array);
      const sig = cand.map(getKey).join("||");
      const firstKey = getKey(cand[0]);
      const diffFromPrev = !prevSignature || sig !== prevSignature;
      const diffFirst = !forbidFirstKey || firstKey !== forbidFirstKey;
      if (diffFromPrev && diffFirst) {
        return cand;
      }
      if (diffFromPrev) best = cand;
    }

    // 保底防重：若仍與上次相同（例如只有 2 項），強制輪轉一位確保必然不同
    if (best.map(getKey).join("||") === prevSignature || (forbidFirstKey && getKey(best[0]) === forbidFirstKey)) {
      best = best.slice(1).concat(best[0]);
    }
    return best;
  }

  // 取得題庫（登入後優先使用記憶體中從後端驗證載入之完整題庫；訪客僅使用精選示範題）
  function getAllQuestions() {
    if (Array.isArray(window.RUNTIME_QUESTION_BANK) && window.RUNTIME_QUESTION_BANK.length > 0) {
      return window.RUNTIME_QUESTION_BANK;
    }
    return Array.isArray(window.DEMO_QUESTION_BANK) ? window.DEMO_QUESTION_BANK : [];
  }

  // 為單題產生「強制防重隨機化實例」（確保每次選擇題選項順序與正確答案字母位置均隨機變化）
  function instantiateQuestion(q, histObj) {
    const copy = JSON.parse(JSON.stringify(q));
    const hist = histObj || readShuffleHistory();
    const optHistKey = "opt_" + copy.id;
    const prevOptInfo = hist[optHistKey] || null;

    if (copy.mode === "mc" && Array.isArray(copy.options)) {
      const correctSet = new Set(copy.answer || []);
      let chosen = shuffle(copy.options);

      for (let attempt = 0; attempt < 35; attempt++) {
        const cand = shuffle(copy.options);
        const sig = cand.join("||");
        const correctIdxSig = cand
          .map((opt, idx) => (correctSet.has(opt) ? idx : -1))
          .filter(idx => idx >= 0)
          .join(",");

        const diffOrder = !prevOptInfo || sig !== prevOptInfo.sig;
        const diffCorrectPos = !prevOptInfo || correctIdxSig !== prevOptInfo.correctIdxSig;
        if (diffOrder && diffCorrectPos) {
          chosen = cand;
          break;
        }
        if (diffOrder) chosen = cand;
      }

      // 雙重保底：如果單選題正確答案位置與上次完全相同，隨機與另一個非正確選項對調
      const newCorrectPos = chosen
        .map((opt, idx) => (correctSet.has(opt) ? idx : -1))
        .filter(idx => idx >= 0)
        .join(",");
      if (prevOptInfo && newCorrectPos === prevOptInfo.correctIdxSig && chosen.length >= 2) {
        const curIdx = chosen.findIndex(opt => correctSet.has(opt));
        const otherIndices = chosen.map((_, i) => i).filter(i => i !== curIdx);
        if (curIdx >= 0 && otherIndices.length > 0) {
          const swapIdx = otherIndices[Math.floor(secureRandom() * otherIndices.length)];
          [chosen[curIdx], chosen[swapIdx]] = [chosen[swapIdx], chosen[curIdx]];
        }
      }

      copy.shuffledOptions = chosen;
      hist[optHistKey] = {
        sig: chosen.join("||"),
        correctIdxSig: chosen
          .map((opt, idx) => (correctSet.has(opt) ? idx : -1))
          .filter(idx => idx >= 0)
          .join(",")
      };
    }

    if (copy.mode === "match" && Array.isArray(copy.pairs)) {
      const leftItems = copy.pairs.map((p, idx) => ({ id: idx, text: p.left }));
      const rightItems = copy.pairs.map((p, idx) => ({ id: idx, text: p.right }));
      copy.shuffledLeft = shuffleDifferent(leftItems, prevOptInfo && prevOptInfo.leftSig, x => String(x.id), null);
      let sRight = shuffleDifferent(rightItems, prevOptInfo && prevOptInfo.rightSig, x => String(x.id), null);
      // 避免左右欄剛好完全一對一平排
      if (sRight.length > 1 && sRight.every((r, i) => r.id === copy.shuffledLeft[i].id)) {
        sRight = sRight.slice(1).concat(sRight[0]);
      }
      copy.shuffledRight = sRight;
      hist[optHistKey] = {
        leftSig: copy.shuffledLeft.map(x => x.id).join("||"),
        rightSig: copy.shuffledRight.map(x => x.id).join("||")
      };
    }

    if (copy.mode === "order" && Array.isArray(copy.items)) {
      const correctSig = copy.items.join("||");
      let shuffled = shuffleDifferent(copy.items, prevOptInfo && prevOptInfo.sig, x => x, null);
      if (shuffled.length > 1 && shuffled.join("||") === correctSig) {
        shuffled = shuffled.slice(1).concat(shuffled[0]);
      }
      copy.shuffledItems = shuffled;
      hist[optHistKey] = { sig: shuffled.join("||") };
    }

    if (!histObj) saveShuffleHistory(hist);
    return copy;
  }

  // 按課文、分類、模式抽取並「強制防重」洗牌題目與選項（可選 maxCount 作快速隨機抽題）
  function getQuestionsForPractice(lessonId, category, mode, maxCount = 0) {
    let pool = getAllQuestions().filter(q => q.lessonId === lessonId);
    if (category && category !== "all") {
      pool = pool.filter(q => q.category === category);
    }
    if (mode && mode !== "all") {
      pool = pool.filter(q => q.mode === mode);
    }
    const hist = readShuffleHistory();
    const poolKey = `pool_${lessonId}_${category || "all"}_${mode || "all"}_${maxCount || 0}`;
    const prevPool = hist[poolKey] || {};
    const prevIds = new Set(prevPool.ids || []);

    let ordered;
    if (maxCount > 0 && pool.length > maxCount) {
      // 快速隨機闖關：優先抽上次未做過的新題，確保反覆練習題題有新鮮感！
      const unseen = shuffle(pool.filter(q => !prevIds.has(q.id)));
      const seen = shuffle(pool.filter(q => prevIds.has(q.id)));
      const picked = unseen.concat(seen).slice(0, maxCount);
      ordered = shuffleDifferent(picked, prevPool.sig, q => q.id, prevPool.firstId);
    } else {
      ordered = shuffleDifferent(pool, prevPool.sig, q => q.id, prevPool.firstId);
    }

    hist[poolKey] = {
      sig: ordered.map(q => q.id).join("||"),
      firstId: ordered.length ? ordered[0].id : null,
      ids: ordered.map(q => q.id)
    };
    const result = ordered.map(q => instantiateQuestion(q, hist));
    saveShuffleHistory(hist);
    return result;
  }

  // 建立「跨課綜合小測」（嚴格總分 = 100 分，優先輪換上次未考過的題目並強制防重洗牌）
  function buildCrossLessonExam() {
    const all = getAllQuestions();
    const lessons = ["xiaoshi", "chentaiqiu", "chabuduo", "yuefei", "beiying"];
    const targetMarks = 100;
    const hist = readShuffleHistory();
    const prevExam = hist.cross_exam || {};
    const prevIdSet = new Set(prevExam.ids || []);

    // 讓各課題庫先按「上次未考過優先（內部各自洗牌）」排列，大幅提升每次跨課小測的新鮮感
    function freshPoolFor(list) {
      const unseen = shuffle(list.filter(q => !prevIdSet.has(q.id)));
      const seen = shuffle(list.filter(q => prevIdSet.has(q.id)));
      return unseen.concat(seen);
    }

    // 嘗試最多 50 次隨機抽題組合，精準湊成 100 分並涵蓋全部五篇
    for (let attempt = 0; attempt < 50; attempt++) {
      let picked = [];
      let usedIds = new Set();
      let currentMarks = 0;

      // 第1步：每課先隨機抽約 17 分（確保五篇均衡涵蓋，且優先抽新題）
      for (const lid of shuffle(lessons)) {
        const lessonPool = freshPoolFor(all.filter(q => q.lessonId === lid));
        let lessonMarks = 0;
        for (const q of lessonPool) {
          if (lessonMarks >= 17) break;
          if (currentMarks + q.marks <= targetMarks - 6) {
            picked.push(q);
            usedIds.add(q.id);
            currentMarks += q.marks;
            lessonMarks += q.marks;
          }
        }
      }

      // 第2步：從剩餘題庫補齊至剛好 100 分
      const remaining = freshPoolFor(all.filter(q => !usedIds.has(q.id)));
      for (const q of remaining) {
        const needed = targetMarks - currentMarks;
        if (needed === 0) break;
        if (q.marks <= needed) {
          picked.push(q);
          usedIds.add(q.id);
          currentMarks += q.marks;
        }
      }

      if (currentMarks === targetMarks) {
        const ordered = shuffleDifferent(picked, prevExam.sig, q => q.id, prevExam.firstId);
        hist.cross_exam = {
          sig: ordered.map(q => q.id).join("||"),
          firstId: ordered[0].id,
          ids: ordered.map(q => q.id)
        };
        const result = ordered.map(q => instantiateQuestion(q, hist));
        saveShuffleHistory(hist);
        return result;
      }
    }

    const fallback = shuffleDifferent(shuffle(all).slice(0, 28), prevExam.sig, q => q.id, prevExam.firstId);
    hist.cross_exam = {
      sig: fallback.map(q => q.id).join("||"),
      firstId: fallback.length ? fallback[0].id : null,
      ids: fallback.map(q => q.id)
    };
    const result = fallback.map(q => instantiateQuestion(q, hist));
    saveShuffleHistory(hist);
    return result;
  }

  // 溫馨香港老師風格讚賞與鼓勵語
  const PRAISE_FULL = [
    "太出色了！你完全掌握了這題的評核重點，思路清晰準確！🌟",
    "滿分過關！你對篇章內容理解透徹，繼續保持這份專注與幹勁！🎉",
    "答得非常精準！看得出你有認真溫習，老師為你感到驕傲！👏",
    "滿分！無論是審題還是表達都非常到位，期考一定難不倒你！💯"
  ];
  const PRAISE_PARTIAL = [
    "做得不錯，已經掌握了一部分核心重點！再細看評分參考補全遺漏之處，下次就能取滿分！💪",
    "方向正確，很有潛質！留意以下「有待改善之處」，把答題寫得更完整吧！✨"
  ];
  const PRAISE_TRY = [
    "別灰心！每一次訂正都是考試拿高分的寶貴經驗，快看看下面的評分參考和學習重點吧！🌱",
    "沒關係，這正正是我們溫習的意義——現在弄清楚了，期考就不會再失分！加油！💡"
  ];

  function pickRandom(list) {
    return list[Math.floor(Math.random() * list.length)];
  }

  // 核對單個填充或表格空位是否答對（繁簡通用、支援同義答案與高度包含比對）
  function checkBlankMatch(userVal, acceptedList) {
    const normUser = normalizeText(userVal);
    if (!normUser) return false;
    for (const acc of acceptedList) {
      const normAcc = normalizeText(acc);
      if (!normAcc) continue;
      if (normUser === normAcc) return true;
      // 允許學生多寫了少量輔助字（例如題幹已有「覺得他」，學生多填了「覺得他多事」）
      if (normAcc.length >= 2 && normUser.includes(normAcc) && normUser.length <= normAcc.length + 5) {
        return true;
      }
      // 允許長參考答案的核心涵蓋
      if (normAcc.length >= 6 && normUser.length >= 4 && normAcc.includes(normUser)) {
        return true;
      }
    }
    return false;
  }

  // 本地智能即時批改引擎
  function gradeQuestionLocal(q, userAnswer) {
    let earned = 0;
    const maxMarks = q.marks;
    let strengths = [];
    let improvements = [];
    let userAnswerText = "";
    let detailRows = [];

    if (q.mode === "mc") {
      const selected = Array.isArray(userAnswer) ? userAnswer : (userAnswer ? [userAnswer] : []);
      userAnswerText = selected.length ? selected.join("；") : "（未作答）";
      const correctSet = new Set(q.answer);
      const selectedSet = new Set(selected);
      const exactMatch = correctSet.size === selectedSet.size && [...correctSet].every(x => selectedSet.has(x));

      if (exactMatch) {
        earned = maxMarks;
        strengths.push("準確選出全部正確選項，審題細心！");
      } else {
        earned = 0;
        if (q.multiSelect) {
          const hit = selected.filter(x => correctSet.has(x));
          if (hit.length > 0) {
            strengths.push(`已選中部分正確答案：${hit.join("、")}。`);
          }
          improvements.push("此題為多選題（全對才給分），請留意漏選或誤選了干擾選項。");
        } else {
          improvements.push("所選選項與原文重點不符，建議細閱解析並重溫相關段落。");
        }
      }
    } else if (q.mode === "fill") {
      const ansMap = userAnswer || {};
      const totalBlanks = q.blanks.length;
      let correctCount = 0;
      const parts = [];
      q.blanks.forEach((b, idx) => {
        const val = (ansMap[b.id] || "").trim();
        parts.push(`(${idx + 1}) ${val || "未填"}`);
        const ok = checkBlankMatch(val, b.accepted);
        detailRows.push({
          label: `第 ${idx + 1} 空`,
          user: val || "（未填）",
          expected: b.display,
          ok
        });
        if (ok) {
          correctCount++;
          strengths.push(`第 ${idx + 1} 空「${val}」準確無誤！`);
        } else {
          improvements.push(`第 ${idx + 1} 空應填「${b.display}」（繁簡皆可）。`);
        }
      });
      userAnswerText = parts.join("；");
      earned = Math.round((correctCount / totalBlanks) * maxMarks);
    } else if (q.mode === "table") {
      const ansMap = userAnswer || {};
      const blankCells = [];
      q.rows.forEach(row => {
        row.forEach(cell => {
          if (cell && typeof cell === "object" && cell.blank) blankCells.push(cell);
        });
      });
      let correctCount = 0;
      const parts = [];
      blankCells.forEach((cell, idx) => {
        const val = (ansMap[cell.id] || "").trim();
        parts.push(`(${idx + 1}) ${val || "未填"}`);
        const ok = checkBlankMatch(val, cell.accepted);
        detailRows.push({
          label: `表格空位 ${idx + 1}`,
          user: val || "（未填）",
          expected: cell.display,
          ok
        });
        if (ok) {
          correctCount++;
          strengths.push(`表格空位 ${idx + 1}「${val}」填寫正確！`);
        } else {
          improvements.push(`表格空位 ${idx + 1} 參考答案為「${cell.display}」。`);
        }
      });
      userAnswerText = parts.join("；");
      earned = Math.round((correctCount / Math.max(1, blankCells.length)) * maxMarks);
    } else if (q.mode === "match") {
      const pairsSelected = userAnswer || {}; // { leftIdx: rightIdx }
      const total = q.pairs.length;
      let correctCount = 0;
      const parts = [];
      q.pairs.forEach((p, idx) => {
        const chosenRightIdx = pairsSelected[idx];
        const chosenText = chosenRightIdx !== undefined && q.pairs[chosenRightIdx] ? q.pairs[chosenRightIdx].right : "（未配對）";
        const ok = Number(chosenRightIdx) === idx;
        parts.push(`${p.left} ➔ ${chosenText}`);
        detailRows.push({ label: p.left, user: chosenText, expected: p.right, ok });
        if (ok) {
          correctCount++;
          strengths.push(`成功配對「${p.left}」！`);
        } else {
          improvements.push(`「${p.left}」應配對「${p.right}」。`);
        }
      });
      userAnswerText = parts.join("；");
      earned = Math.round((correctCount / total) * maxMarks);
    } else if (q.mode === "order") {
      const userOrder = Array.isArray(userAnswer) ? userAnswer : [];
      userAnswerText = userOrder.map((t, i) => `${i + 1}. ${t}`).join(" ➔ ");
      const exactAll = userOrder.length === q.items.length && userOrder.every((v, i) => v === q.items[i]);
      let matchPos = 0;
      q.items.forEach((item, i) => {
        const ok = userOrder[i] === item;
        if (ok) matchPos++;
        detailRows.push({ label: `次序 ${i + 1}`, user: userOrder[i] || "—", expected: item, ok });
      });
      if (exactAll) {
        earned = maxMarks;
        strengths.push("全部情節／層次排列完全正確，脈絡非常清晰！");
      } else {
        // 課本排序題多要求全對，為鼓勵練習，答對一半以上可獲部分分或按比例，這裏按準確位置比例計算（未全對扣減）
        earned = Math.floor((matchPos / q.items.length) * maxMarks);
        if (matchPos > 0) strengths.push(`有 ${matchPos} 項位置排列正確。`);
        improvements.push("請細看正確次序，特別留意課文採用順敍還是倒敍，以及情節推進先後。");
      }
    } else if (q.mode === "short" || q.mode === "long") {
      const rawText = (typeof userAnswer === "string" ? userAnswer : (userAnswer && userAnswer.text) || "").trim();
      const hasImage = !!(userAnswer && userAnswer.imageData);
      userAnswerText = rawText || (hasImage ? "（已上載手寫／拍照作答影像）" : "（未作答）");
      const normAns = normalizeText(rawText);

      if (!normAns && hasImage) {
        earned = 0;
        improvements.push("系統已收妥你的手寫拍照影像！因未接駁 AI 文字辨識或未鍵入文字，請按下方評分參考自行核對得分重點，或使用語音／鍵盤補充文字以便系統自動計分。");
      } else if (!normAns) {
        earned = 0;
        improvements.push("你尚未輸入答案。可嘗試按上方「拆題步驟提示」和「作答內容提示」逐步組織句子！");
      } else if (Array.isArray(q.rubricPoints) && q.rubricPoints.length > 0) {
        q.rubricPoints.forEach((rp, idx) => {
          let groupsHit = 0;
          rp.keywords.forEach(group => {
            const hit = group.some(kw => normAns.includes(normalizeText(kw)));
            if (hit) groupsHit++;
          });
          const needed = rp.minGroups || 1;
          const passed = groupsHit >= needed;
          detailRows.push({
            label: `評分點 ${idx + 1}（${rp.marks}分）`,
            user: passed ? "已涵蓋重點 ✓" : "尚未明確提及",
            expected: rp.label,
            ok: passed
          });
          if (passed) {
            earned += rp.marks;
            strengths.push(`成功命中得分點（+${rp.marks}分）：${rp.label}`);
          } else {
            improvements.push(`漏了關鍵得分點（${rp.marks}分）：${rp.label}`);
          }
        });
        if (earned > maxMarks) earned = maxMarks;
        // 額外讚賞表達長度與結構
        if (earned === maxMarks && rawText.length >= 25) {
          strengths.push("文句完整通順，論述有條理，達到中一期考優異水平！");
        }
      }
    }

    const isFull = earned >= maxMarks && maxMarks > 0;
    const isPartial = earned > 0 && earned < maxMarks;
    const praise = isFull ? pickRandom(PRAISE_FULL) : (isPartial ? pickRandom(PRAISE_PARTIAL) : pickRandom(PRAISE_TRY));

    return {
      earned,
      maxMarks,
      isFull,
      isPartial,
      praise,
      strengths,
      improvements,
      keyPoint: q.keyPoint,
      modelAnswer: q.modelAnswer,
      explanation: q.explanation || "",
      userAnswerText,
      detailRows,
      gradedBy: "local"
    };
  }

  // 可選：若超級管理員在後台填寫了 Gemini API Key，對短答／長答或手寫拍照啟動 AI 深度批改與 OCR
  async function gradeWithOptionalAI(q, userAnswer, geminiApiKey) {
    const localResult = gradeQuestionLocal(q, userAnswer);
    if (!geminiApiKey || (q.mode !== "short" && q.mode !== "long")) {
      return localResult;
    }

    const rawText = (typeof userAnswer === "string" ? userAnswer : (userAnswer && userAnswer.text) || "").trim();
    const imageData = (userAnswer && userAnswer.imageData) || null;
    if (!rawText && !imageData) return localResult;

    try {
      const promptText = `你是一位資深香港中學中國語文科教師，正在批改中一學生的期考溫習題。繁體與簡體中文均可接受。
題目（滿分 ${q.marks} 分）：${q.prompt}
評分參考：${q.modelAnswer}
學生文字答案：${rawText || "（見附圖手寫答案，請先辨識圖片中的手寫文字再批改）"}

請嚴格按評分參考給分，並只回傳 JSON（不要加 markdown 標記）：
{
  "transcribedText": "如附有圖片請寫出辨識到的手寫文字，否則重複學生文字答案",
  "earned": 0到${q.marks}之間的整數,
  "praise": "一句溫暖具鼓勵性的香港老師評語",
  "strengths": ["值得讚賞或得分重點1", "得分重點2"],
  "improvements": ["有待改善或扣分原因1"]
}`;

      const parts = [{ text: promptText }];
      if (imageData && imageData.startsWith("data:image/")) {
        const [meta, b64] = imageData.split(",");
        const mimeMatch = meta.match(/data:(image\/[^;]+);/);
        parts.push({
          inline_data: {
            mime_type: mimeMatch ? mimeMatch[1] : "image/jpeg",
            data: b64
          }
        });
      }

      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(geminiApiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ contents: [{ parts }] })
        }
      );

      if (!resp.ok) return localResult;
      const data = await resp.json();
      const textOut = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
      const jsonMatch = textOut.match(/\{[\s\S]*\}/);
      if (!jsonMatch) return localResult;
      const parsed = JSON.parse(jsonMatch[0]);

      const aiEarned = Math.max(0, Math.min(q.marks, Math.round(Number(parsed.earned) || 0)));
      return {
        ...localResult,
        earned: aiEarned,
        isFull: aiEarned >= q.marks,
        isPartial: aiEarned > 0 && aiEarned < q.marks,
        praise: parsed.praise || localResult.praise,
        strengths: Array.isArray(parsed.strengths) && parsed.strengths.length ? parsed.strengths : localResult.strengths,
        improvements: Array.isArray(parsed.improvements) ? parsed.improvements : localResult.improvements,
        userAnswerText: parsed.transcribedText || localResult.userAnswerText,
        gradedBy: "ai"
      };
    } catch (err) {
      return localResult;
    }
  }

  // ---- 60 秒跨課限時挑戰組卷（從五篇指定篇章隨機抽出單項選擇題，快節奏搶分） ----
  function buildBlitz60Questions(maxCount = 50) {
    const allMc = getAllQuestions().filter(q => q.mode === "mc" && !q.multiSelect && Array.isArray(q.options) && q.options.length >= 2);
    const byLesson = {};
    allMc.forEach(q => {
      if (!byLesson[q.lessonId]) byLesson[q.lessonId] = [];
      byLesson[q.lessonId].push(q);
    });
    Object.keys(byLesson).forEach(k => { byLesson[k] = shuffle(byLesson[k]); });
    const lessonKeys = shuffle(Object.keys(byLesson));
    const picked = [];
    let round = 0;
    while (picked.length < maxCount) {
      let addedAny = false;
      for (const lk of lessonKeys) {
        if (round < byLesson[lk].length && picked.length < maxCount) {
          picked.push(instantiateQuestion(byLesson[lk][round]));
          addedAny = true;
        }
      }
      if (!addedAny) break;
      round++;
    }
    return shuffle(picked);
  }

  return {
    normalizeText,
    shuffle,
    getAllQuestions,
    instantiateQuestion,
    getQuestionsForPractice,
    buildCrossLessonExam,
    buildBlitz60Questions,
    gradeQuestionLocal,
    gradeWithOptionalAI
  };
})();
