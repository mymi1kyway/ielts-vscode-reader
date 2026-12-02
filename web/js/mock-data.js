/* ============================================================
   mock-data.js — file:// 双击打开时的演示数据 + MockApi
   与 backend/api.py 的方法签名保持一致，数据存 localStorage
   ============================================================ */
(function () {
  var KEY = "vocab-mock-v1";

  /* ---------- 演示词库 ---------- */
  var DEMO_WORDS = [
    // ---- 英语 ----
    { word: "research", lang: "en", phonetic: "/rɪˈsɜːtʃ/", def_cn: "n. 研究，调查 v. 研究，探索", def_en: "n. a careful study of a subject; v. to study a subject in detail", examples: ["Recent research suggests that short breaks improve focus."] },
    { word: "environment", lang: "en", phonetic: "/ɪnˈvaɪrənmənt/", def_cn: "n. 环境；周围状况", def_en: "n. the natural world, or the conditions in which you live or work", examples: ["A quiet environment helps me concentrate."] },
    { word: "community", lang: "en", phonetic: "/kəˈmjuːnəti/", def_cn: "n. 社区；群体", def_en: "n. a group of people living in the same place or sharing common interests", examples: ["The community garden project brought neighbors together."] },
    { word: "benefit", lang: "en", phonetic: "/ˈbenɪfɪt/", def_cn: "n. 益处，好处 v. 受益于", def_en: "n. an advantage or good effect", examples: ["Regular exercise has many health benefits."] },
    { word: "focus", lang: "en", phonetic: "/ˈfəʊkəs/", def_cn: "v. 集中（注意力）n. 焦点", def_en: "v. to give attention to something", examples: ["It is hard to focus when the phone is next to you."] },
    { word: "improve", lang: "en", phonetic: "/ɪmˈpruːv/", def_cn: "v. 改善，提高", def_en: "v. to make something better", examples: ["Reading every day improved her vocabulary quickly."] },
    { word: "available", lang: "en", phonetic: "/əˈveɪləbl/", def_cn: "adj. 可获得的；有空的", def_en: "adj. able to be used or easily found", examples: ["The library is available until ten o'clock."] },
    { word: "reduce", lang: "en", phonetic: "/rɪˈdjuːs/", def_cn: "v. 减少，降低", def_en: "v. to make something smaller in amount or size", examples: ["Turning off notifications reduced my stress."] },
    { word: "increase", lang: "en", phonetic: "/ɪnˈkriːs/", def_cn: "v./n. 增加，增长", def_en: "v. to become larger in amount or number", examples: ["She increased her reading speed with daily practice."] },
    { word: "quality", lang: "en", phonetic: "/ˈkwɒləti/", def_cn: "n. 质量；品质 adj. 优质的", def_en: "n. how good or bad something is", examples: ["The quality of your notes matters more than quantity."] },
    { word: "solution", lang: "en", phonetic: "/səˈluːʃn/", def_cn: "n. 解决方案；溶液", def_en: "n. a way of solving a problem", examples: ["Walking is a simple solution for afternoon tiredness."] },
    { word: "measure", lang: "en", phonetic: "/ˈmeʒə(r)/", def_cn: "n. 措施；度量 v. 测量", def_en: "n. an action taken to achieve something; v. to find the size of something", examples: ["One useful measure is to review words before sleep."] },
    { word: "habit", lang: "en", phonetic: "/ˈhæbɪt/", def_cn: "n. 习惯", def_en: "n. something you do often and almost without thinking", examples: ["Reading for twenty minutes became a daily habit."] },
    { word: "regular", lang: "en", phonetic: "/ˈreɡjələ(r)/", def_cn: "adj. 定期的；规律的", def_en: "adj. happening at equal intervals of time", examples: ["Regular review beats last-minute cramming."] },
    { word: "schedule", lang: "en", phonetic: "/ˈʃedjuːl/", def_cn: "n. 日程安排 v. 安排", def_en: "n. a plan of what will happen and when", examples: ["I schedule vocabulary review right after lunch."] },
    { word: "effective", lang: "en", phonetic: "/ɪˈfektɪv/", def_cn: "adj. 有效的", def_en: "adj. producing the result that was wanted", examples: ["Spaced repetition is an effective learning method."] },
    { word: "challenge", lang: "en", phonetic: "/ˈtʃælɪndʒ/", def_cn: "n. 挑战 v. 向…挑战", def_en: "n. a difficult task that tests your ability", examples: ["Remembering spellings is a common challenge."] },
    { word: "opportunity", lang: "en", phonetic: "/ˌɒpəˈtjuːnəti/", def_cn: "n. 机会", def_en: "n. a chance to do something", examples: ["Every article is an opportunity to meet new words."] },
    { word: "significant", lang: "en", phonetic: "/sɪɡˈnɪfɪkənt/", def_cn: "adj. 重要的；显著的", def_en: "adj. large or important enough to be noticed", examples: ["A significant increase in confidence appeared after a month."] },
    { word: "potential", lang: "en", phonetic: "/pəˈtenʃl/", def_cn: "n. 潜力 adj. 潜在的", def_en: "n. the ability to develop in the future", examples: ["The method has great potential for busy people."] },
    { word: "maintain", lang: "en", phonetic: "/meɪnˈteɪn/", def_cn: "v. 保持，维持", def_en: "v. to make something continue in the same state", examples: ["It is hard to maintain a routine without a system."] },
    { word: "balance", lang: "en", phonetic: "/ˈbæləns/", def_cn: "n./v. 平衡", def_en: "n. a state where things are in the right proportions", examples: ["Balance short texts with longer articles."] },
    { word: "memory", lang: "en", phonetic: "/ˈmeməri/", def_cn: "n. 记忆；回忆", def_en: "n. the ability to remember things", examples: ["Sleep helps move words into long-term memory."] },
    { word: "concentrate", lang: "en", phonetic: "/ˈkɒnsntreɪt/", def_cn: "v. 集中（精神），专心", def_en: "v. to give all your attention to something", examples: ["Close the chat window and concentrate for ten minutes."] },
    { word: "productive", lang: "en", phonetic: "/prəˈdʌktɪv/", def_cn: "adj. 高效的，多产的", def_en: "adj. doing a lot of work or achieving a lot", examples: ["My most productive hour is early in the morning."] },
    { word: "routine", lang: "en", phonetic: "/ruːˈtiːn/", def_cn: "n. 常规，日常工作 adj. 常规的", def_en: "n. a fixed way of doing things regularly", examples: ["A morning routine removes decisions."] },
    { word: "progress", lang: "en", phonetic: "/ˈprəʊɡres/", def_cn: "n. 进步 v. 前进", def_en: "n. improvement or development over time", examples: ["Track progress with the notebook execution counts."] },
    { word: "strategy", lang: "en", phonetic: "/ˈstrætədʒi/", def_cn: "n. 策略，战略", def_en: "n. a plan designed to achieve a goal", examples: ["A good strategy is to review on the day you forget."] },
    { word: "vocabulary", lang: "en", phonetic: "/vəˈkæbjələri/", def_cn: "n. 词汇；词汇量", def_en: "n. all the words a person knows or uses", examples: ["Reading is the fastest way to grow vocabulary."] },
    { word: "distraction", lang: "en", phonetic: "/dɪˈstrækʃn/", def_cn: "n. 使人分心的事物", def_en: "n. something that takes your attention away", examples: ["Put the phone in a drawer to remove distractions."] },
    { word: "retain", lang: "en", phonetic: "/rɪˈteɪn/", def_cn: "v. 记住，保持", def_en: "v. to keep something in your memory", examples: ["Writing a sentence helps you retain a new word."] },
    { word: "context", lang: "en", phonetic: "/ˈkɒntekst/", def_cn: "n. 上下文；语境", def_en: "n. the words around a word that explain its meaning", examples: ["Guess the meaning from context first."] },
    { word: "fluent", lang: "en", phonetic: "/ˈfluːənt/", def_cn: "adj. 流利的", def_en: "adj. able to speak or write easily and well", examples: ["Fluent readers recognize words without effort."] },
    { word: "comprehend", lang: "en", phonetic: "/ˌkɒmprɪˈhend/", def_cn: "v. 理解，领会", def_en: "v. to understand something fully", examples: ["Read the whole paragraph to comprehend the idea."] },
    { word: "summarize", lang: "en", phonetic: "/ˈsʌməraɪz/", def_cn: "v. 总结，概括", def_en: "v. to give a short account of the main points", examples: ["Summarize each section in one line."] },
    { word: "acquire", lang: "en", phonetic: "/əˈkwaɪə(r)/", def_cn: "v. 获得，习得", def_en: "v. to get or gain something", examples: ["You acquire language through massive input."] },
    { word: "approach", lang: "en", phonetic: "/əˈprəʊtʃ/", def_cn: "n. 方法 v. 接近", def_en: "n. a way of doing something", examples: ["Try a different approach if progress stalls."] },
    { word: "recommend", lang: "en", phonetic: "/ˌrekəˈmend/", def_cn: "v. 推荐，建议", def_en: "v. to say that something is good and should be chosen", examples: ["I recommend reviewing before the notebook queue fills up."] },
    { word: "sufficient", lang: "en", phonetic: "/səˈfɪʃnt/", def_cn: "adj. 足够的，充分的", def_en: "adj. as much as is needed", examples: ["Ten minutes a day is sufficient if it is daily."] },

    // ---- 韩语 ----
    { word: "가다", lang: "ko", phonetic: "", def_cn: "去，前往", def_en: "to go", examples: ["학교에 가요. (我去学校。)"] },
    { word: "오다", lang: "ko", phonetic: "", def_cn: "来，来到", def_en: "to come", examples: ["친구가 집에 와요. (朋友来家里。)"] },
    { word: "보다", lang: "ko", phonetic: "", def_cn: "看；为了", def_en: "to see, to watch", examples: ["영화를 봤어요. (看了电影。)"] },
    { word: "먹다", lang: "ko", phonetic: "", def_cn: "吃", def_en: "to eat", examples: ["아침을 먹었어요. (吃了早饭。)"] },
    { word: "공부하다", lang: "ko", phonetic: "", def_cn: "学习", def_en: "to study", examples: ["한국어를 공부해요. (学习韩语。)"] },
    { word: "학생", lang: "ko", phonetic: "", def_cn: "学生", def_en: "student", examples: ["저는 대학교 학생이에요. (我是大学生。)"] },
    { word: "학교", lang: "ko", phonetic: "", def_cn: "学校", def_en: "school", examples: ["학교에서 한국어를 배워요. (在学校学韩语。)"] },
    { word: "친구", lang: "ko", phonetic: "", def_cn: "朋友", def_en: "friend", examples: ["친구를 만났어요. (见了朋友。)"] },
    { word: "시간", lang: "ko", phonetic: "", def_cn: "时间", def_en: "time", examples: ["시간이 없어요. (没有时间。)"] },
    { word: "사람", lang: "ko", phonetic: "", def_cn: "人", def_en: "person, people", examples: ["많은 사람이 있어요. (有很多人。)"] },
    { word: "문제", lang: "ko", phonetic: "", def_cn: "问题", def_en: "problem, question", examples: ["이 문제는 어려워요. (这个问题很难。)"] },
    { word: "해결", lang: "ko", phonetic: "", def_cn: "解决", def_en: "solution, resolution", examples: ["문제를 해결했어요. (解决了问题。)"] },
    { word: "환경", lang: "ko", phonetic: "", def_cn: "环境", def_en: "environment", examples: ["환경이 많이 좋아졌어요. (环境变好多了。)"] },
    { word: "발전", lang: "ko", phonetic: "", def_cn: "发展", def_en: "development", examples: ["이 도시는 빠르게 발전하고 있어요. (这座城市发展很快。)"] },
    { word: "문화", lang: "ko", phonetic: "", def_cn: "文化", def_en: "culture", examples: ["한국 문화에 관심이 있어요. (对韩国文化感兴趣。)"] },
    { word: "노력", lang: "ko", phonetic: "", def_cn: "努力", def_en: "effort", examples: ["노력하면 할 수 있어요. (努力就能做到。)"] },
    { word: "결과", lang: "ko", phonetic: "", def_cn: "结果", def_en: "result", examples: ["결과는 아직 몰라요. (还不知道结果。)"] },
    { word: "원인", lang: "ko", phonetic: "", def_cn: "原因", def_en: "cause, reason", examples: ["사고의 원인을 분석했어요. (分析了事故原因。)"] },
    { word: "영향", lang: "ko", phonetic: "", def_cn: "影响", def_en: "influence, effect", examples: ["날씨가 기분에 영향을 줘요. (天气影响心情。)"] },
    { word: "관계", lang: "ko", phonetic: "", def_cn: "关系", def_en: "relationship", examples: ["두 사건은 관계가 없어요. (两件事没有关系。)"] },
    { word: "정보", lang: "ko", phonetic: "", def_cn: "信息", def_en: "information", examples: ["인터넷에서 정보를 찾았어요. (在网上找到了信息。)"] },
    { word: "연구", lang: "ko", phonetic: "", def_cn: "研究", def_en: "research, study", examples: ["연구 결과가 발표됐어요. (研究结果发表了。)"] },
    { word: "필요하다", lang: "ko", phonetic: "", def_cn: "需要", def_en: "to need, to be necessary", examples: ["휴식이 필요해요. (需要休息。)"] },
    { word: "가능하다", lang: "ko", phonetic: "", def_cn: "可能的", def_en: "to be possible", examples: ["내일 만나는 것이 가능해요. (明天见面是可能的。)"] },
    { word: "중요하다", lang: "ko", phonetic: "", def_cn: "重要的", def_en: "to be important", examples: ["꾸준히 하는 것이 중요해요. (坚持很重要。)"] },
    { word: "많다", lang: "ko", phonetic: "", def_cn: "多", def_en: "to be many, much", examples: ["할 일이 많아요. (事情很多。)"] },
    { word: "좋다", lang: "ko", phonetic: "", def_cn: "好；喜欢", def_en: "to be good", examples: ["이 책은 정말 좋아요. (这本书真好。)"] },
    { word: "크다", lang: "ko", phonetic: "", def_cn: "大", def_en: "to be big", examples: ["방이 아주 커요. (房间很大。)"] },
    { word: "작다", lang: "ko", phonetic: "", def_cn: "小", def_en: "to be small", examples: ["글씨가 너무 작아요. (字太小了。)"] },
    { word: "새롭다", lang: "ko", phonetic: "", def_cn: "新的", def_en: "to be new", examples: ["새로운 방법을 찾았어요. (找到了新方法。)"] },
    { word: "조용하다", lang: "ko", phonetic: "", def_cn: "安静", def_en: "to be quiet", examples: ["도서관은 조용해요. (图书馆很安静。)"] },
    { word: "바쁘다", lang: "ko", phonetic: "", def_cn: "忙", def_en: "to be busy", examples: ["요즘 많이 바빠요. (最近很忙。)"] },
    { word: "건강하다", lang: "ko", phonetic: "", def_cn: "健康", def_en: "to be healthy", examples: ["건강한 생활 습관이 필요해요. (需要健康的生活习惯。)"] },
    { word: "익숙하다", lang: "ko", phonetic: "", def_cn: "熟悉", def_en: "to be familiar with", examples: ["이 표현에 익숙해요. (对这个表达很熟悉。)"] },
    { word: "꾸준히", lang: "ko", phonetic: "", def_cn: "坚持地，不断地", def_en: "steadily, consistently", examples: ["꾸준히 복습하면 단어가 늘어요. (坚持复习词汇就会增加。)"] },
    { word: "물론", lang: "ko", phonetic: "", def_cn: "当然", def_en: "of course", examples: ["물론이에요. (当然啦。)"] },
    { word: "아마", lang: "ko", phonetic: "", def_cn: "大概，也许", def_en: "probably, maybe", examples: ["아마 내일 올 거예요. (大概明天会来。)"] },
  ];

  var DEMO_ARTICLES = [
    {
      id: 1, title: "A Small Reading Habit", filename: "reading-habit.md", lang: "en", source: "seed",
      text: "# A Small Reading Habit\n\n" +
        "Most people believe that learning a language requires hours of free time, but research tells a different story. " +
        "A short daily habit can produce a significant increase in vocabulary over a few months.\n\n" +
        "The idea is simple. Read one article a day, mark every word you do not know, and let a system schedule the review for you. " +
        "The system measures how well you remember each word and adjusts the schedule automatically. " +
        "This approach is far more effective than reading for three hours once a week.\n\n" +
        "There are other benefits. A regular routine removes decisions, and fewer decisions means less stress. " +
        "When you concentrate on a single text, distractions disappear and your memory works better.\n\n" +
        "Of course, there are challenges. Some days you will be too busy, and some words will refuse to stay in your head. " +
        "The solution is not to try harder but to trust the schedule. If you forget a word, the system shows it again the same day.\n\n" +
        "You do not need a perfect plan. You need a productive routine that you can maintain for a year. " +
        "Every article is an opportunity to acquire new words in context, and context is how fluent readers learn.",
    },
        {
      id: 3, title: "Sleep and Memory", filename: "sleep-and-memory.md", lang: "en", source: "seed",
      text: "# Sleep and Memory\n\n" +
        "If you study all night and forget everything the next morning, your brain never got the chance to consolidate the new information. " +
        "Sleep is not a break from learning; it is part of the process.\n\n" +
        "During deep sleep, the brain sorts the day and stores what matters. " +
        "Students who slept after a study session could recall far more words than students who stayed awake. " +
        "Attention also drops quickly when rest is short, so the hours you spend awake become less effective.\n\n" +
        "Researchers recommend seven to nine hours for most adults. Compare your own routine with that number and be honest about the result. " +
        "Avoid screens before bed, keep the room dark and cool, and review new words shortly before you sleep.\n\n" +
        "Caffeine has a long effect on sleep quality, so the last coffee should be before mid-afternoon. " +
        "These steps are simple, but together they turn study time into memory.\n\n" +
        "The next time you plan a late-night session, remember this: the time you sleep is the time your brain studies."
    },
    {
      id: 4, title: "Food Waste at Home", filename: "food-waste.md", lang: "en", source: "seed",
      text: "# Food Waste at Home\n\n" +
        "Roughly one third of the food bought by households ends up as waste. " +
        "The cost is not only money: producing food that nobody eats also wastes water, energy and effort.\n\n" +
        "The pattern usually starts at the grocery store. Hungry shoppers give in to impulse and buy more than any household can eat. " +
        "Without a plan, fresh items sit in the drawer until they expire.\n\n" +
        "Three habits can change the outcome. First, make a weekly grocery list and check the fridge inventory before you leave home. " +
        "Second, cook smaller portions; leftovers are fine, but a fridge full of them is a warning sign.\n\n" +
        "Third, label every container with the date, so nothing is forgotten at the back. " +
        "A consumer who follows these steps will compare this month's bin with last month's and see a real difference.\n\n" +
        "Reducing food waste at home is one of the simplest ways to save money and protect the environment at the same time."
    },
    {
      id: 2, title: "자기소개", filename: "intro.md", lang: "ko", source: "seed",
      text: "# 자기소개\n\n" +
        "안녕하세요. 저는 김민수입니다. 스물다섯 살이고, 서울에 살아요. " +
        "저는 대학교 학생이에요. 전공은 컴퓨터공학이지만 한국어 공부를 아주 좋아해요.\n\n" +
        "저는 아침에 일찍 일어나요. 학교에 가기 전에 커피를 마시고 한국어 책을 조금 읽어요. " +
        "수업이 끝나면 도서관에서 친구를 만나서 같이 공부해요. 도서관은 조용해서 공부하기에 좋아요.\n\n" +
        "취미는 사진 찍기입니다. 주말에는 공원에 가서 꽃과 사람들을 찍어요. " +
        "사진을 찍으면 시간이 아주 빨리 가요. 이 취미는 저에게 새로운 시선을 줘요.\n\n" +
        "앞으로 한국어를 더 열심히 공부할 것입니다. 물론 어려운 문제도 많겠지만 " +
        "꾸준히 노력하면 꼭 가능하다고 생각해요.",
    },
  ];

  /* ---------- 存储 ---------- */
  function load() { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } }
  function persist() { localStorage.setItem(KEY, JSON.stringify(ST)); }

  function seedState() {
    return {
      settings: {},
      articles: DEMO_ARTICLES.map(function (a) { return Object.assign({}, a); }),
      words: DEMO_WORDS.map(function (w, i) {
        return { id: i + 1, word: w.word, lang: w.lang, phonetic: w.phonetic || "", def_cn: w.def_cn, def_en: w.def_en, examples: w.examples || [], source: "builtin" };
      }),
      annotations: [],   // {article_id, word_id, surfaces, count}
      highlights: [],    // {id, article_id, para, start, len, color, note}
      comments: [],      // {id, article_id, para, note} 段尾 // 注释
      reviews: {},       // word_id -> {due, interval, ease, reps, lapses, state}
      seq: DEMO_WORDS.length,
    };
  }
  var ST = load() || seedState();
  if (!ST.highlights) ST.highlights = []; // 旧 localStorage 兼容
  if (!ST.comments) ST.comments = [];
  if (!load()) persist();

  /* ---------- 工具 ---------- */
  function uniq(a) { var s = {}, o = []; a.forEach(function (x) { if (x && !s[x]) { s[x] = 1; o.push(x); } }); return o; }
  function iso(d) {
    var p = function (n) { return String(n).padStart(2, "0"); };
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
  }
  var KO_TAILS = ["입니다","이에요","예요","이었","이어요","였다","였어","이야","인가요","셨어요","셨어","으셨","셨","었어요","었어","었다","었","앗","았어요","았어","았다","습니다","하는","한테","해서","서요","하고","하다","할게","하면","해야","잖아","에서","에게","으로","려고","싶다","싶어","도록","으니까","니까","는데","은데","지만","으나","다가","어서","아서","으면","했","햇","함","합","닷","걸","건","줄","를","을","는","은","이","가","도","만","에","와","과","의","나","랑","처럼","같이","보다","부터","까지","이나","야","아","여","고","서","며","요","죠","지","해요","어요","아요","세요","으세요","마세요","대요","래요","면서","던","오","니","냐","라","자","시","한","할","해","하","는다","다"];
  var KO_TAILS_SORTED = KO_TAILS.slice().sort(function (a, b) { return b.length - a.length; });
  var EN_IRREGULAR = { went:"go", gone:"go", goes:"go", came:"come", took:"take", taken:"take", saw:"see", seen:"see", did:"do", done:"do", does:"do", made:"make", got:"get", gotten:"get", gave:"give", given:"give", bought:"buy", brought:"bring", thought:"think", taught:"teach", caught:"catch", found:"find", felt:"feel", kept:"keep", left:"leave", lost:"lose", meant:"mean", met:"meet", paid:"pay", ran:"run", said:"say", sold:"sell", sent:"send", sat:"sit", slept:"sleep", spoke:"speak", spoken:"speak", spent:"spend", stood:"stand", swam:"swim", told:"tell", understood:"understand", woke:"wake", woken:"wake", won:"win", wrote:"write", written:"write", ate:"eat", eaten:"eat", drank:"drink", drunk:"drink", began:"begin", begun:"begin", broke:"break", broken:"break", chose:"choose", chosen:"choose", drew:"draw", drawn:"draw", fell:"fall", fallen:"fall", flew:"fly", flown:"fly", grew:"grow", grown:"grow", knew:"know", known:"know", became:"become", built:"build", held:"hold", heard:"hear", hid:"hide", hidden:"hide", rose:"rise", risen:"rise", sang:"sing", sung:"sing", shook:"shake", shaken:"shake", threw:"throw", thrown:"throw", wore:"wear", worn:"wear", am:"be", is:"be", are:"be", was:"be", were:"be", been:"be", being:"be", arose:"arise", arisen:"arise", awoke:"awake", awoken:"awake", bore:"bear", born:"bear", borne:"bear", bit:"bite", bitten:"bite", blew:"blow", blown:"blow", clung:"cling", crept:"creep", dealt:"deal", dug:"dig", drove:"drive", driven:"drive", fed:"feed", fought:"fight", fled:"flee", forbade:"forbid", forgot:"forget", forgotten:"forget", forgave:"forgive", forgiven:"forgive", froze:"freeze", frozen:"freeze", lain:"lie", lay:"lie", lied:"lie", mistaken:"mistake", sought:"seek", spat:"spit", sped:"speed", spun:"spin", stung:"sting", struck:"strike", tore:"tear", torn:"tear", underwent:"undergo", upheld:"uphold", wove:"weave", wrung:"wring", swelled:"swell", shrank:"shrink", shrunk:"shrink", slew:"slay", slain:"slay", strode:"stride", striven:"strive", trodden:"tread", forwent:"forgo" };
  function enBases(low) {
    var c = [low];
    if (/ies$/.test(low) && low.length > 4) c.push(low.slice(0, -3) + "y");
    if (/ied$/.test(low) && low.length > 4) c.push(low.slice(0, -3) + "y");
    if (/es$/.test(low) && low.length > 3) { c.push(low.slice(0, -2)); c.push(low.slice(0, -1)); }
    if (/s$/.test(low) && !/(ss|us|is)$/.test(low) && low.length > 2) c.push(low.slice(0, -1));
    if (/ing$/.test(low) && low.length >= 5) { var b = low.slice(0, -3); c.push(b, b + "e"); if (b.length >= 2 && b[b.length - 1] === b[b.length - 2]) c.push(b.slice(0, -1)); }
    if (/ed$/.test(low) && low.length > 4) { var b2 = low.slice(0, -2); c.push(b2, b2 + "e"); if (b2.length >= 2 && b2[b2.length - 1] === b2[b2.length - 2]) c.push(b2.slice(0, -1)); c.push(low.slice(0, -1)); }
    if (/en$/.test(low) && low.length > 4) c.push(low.slice(0, -2));
    if (/isation$/.test(low)) c.push(low.slice(0, -7) + "ization");
    if (/ising$/.test(low)) c.push(low.slice(0, -4) + "izing");
    if (/ised$/.test(low)) c.push(low.slice(0, -3) + "ized");
    if (/ise$/.test(low) && low.length > 4) c.push(low.slice(0, -3) + "ize");
    if (/ization$/.test(low)) c.push(low.slice(0, -7) + "isation");
    if (/izing$/.test(low)) c.push(low.slice(0, -4) + "ising");
    if (/ized$/.test(low)) c.push(low.slice(0, -3) + "ised");
    if (/ize$/.test(low) && low.length > 4) c.push(low.slice(0, -3) + "ise");
    if (/ier$/.test(low) && low.length > 4) c.push(low.slice(0, -3) + "y");
    if (/iest$/.test(low) && low.length > 5) c.push(low.slice(0, -4) + "y");
    if (/er$/.test(low) && low.length > 3) c.push(low.slice(0, -2));
    if (/est$/.test(low) && low.length > 4) c.push(low.slice(0, -3));
    if (/ily$/.test(low) && low.length > 4) c.push(low.slice(0, -3) + "y");
    else if (/ly$/.test(low) && low.length > 3) c.push(low.slice(0, -2));
    return uniq(c);
  }
  function enCands(s) {
    s = s.replace(/^['’]+|['’]+$/g, "");
    var low = s.toLowerCase(), bases = enBases(low), c = [s, low].concat(bases);
    if (EN_IRREGULAR[low]) c.push(EN_IRREGULAR[low]);
    bases.forEach(function (b) {
      if (/ful$/.test(b) && b.length > 4) {
        var st = b.slice(0, -3);
        c.push(st);
        if (st.slice(-1) === "i") c.push(st.slice(0, -1) + "y");
      }
    });
    return uniq(c);
  }
  function koStripCandidates(s, depth) {
    var out = [];
    KO_TAILS_SORTED.forEach(function (t) {
      if (s.length - t.length < 1 || s.slice(-t.length) !== t) return;
      var st = s.slice(0, -t.length);
      if (!st) return;
      out.push(st + "하다"); out.push(st + "다"); out.push(st + "이다"); out.push(st);
      if (depth > 1) {
        KO_TAILS_SORTED.forEach(function (t2) {
          if (st.length - t2.length < 1 || st.slice(-t2.length) !== t2) return;
          var st2 = st.slice(0, -t2.length);
          if (st2) { out.push(st2 + "하다"); out.push(st2 + "다"); out.push(st2 + "이다"); out.push(st2); }
        });
      }
    });
    return out;
  }
  function koCands(s, deep) {
    s = s.replace(/^[.,?!…"'‘’()\[\]{}<>:;~]+|[.,?!…"'‘’()\[\]{}<>:;~]+$/g, "");
    var c = [s];
    if (s) {
      c = c.concat(koStripCandidates(s, deep ? 2 : 1));
      if (s.slice(-1) !== "다") c.push(s + "다");
      if (s.slice(-1) !== "하다") c.push(s + "하다");
    }
    return uniq(c);
  }
  function findWord(surface, lang) {
    var groups = [koCands(surface, false), koCands(surface, true)], hit = null;
    if (lang !== "ko") groups = [enCands(surface), []];
    for (var g = 0; g < groups.length && !hit; g++) {
      for (var i = 0; i < groups[g].length; i++) {
        for (var j = 0; j < ST.words.length; j++) {
          if (ST.words[j].lang === lang && ST.words[j].word === groups[g][i]) { hit = ST.words[j]; break; }
        }
        if (hit) break;
      }
    }
    return hit;
  }

  function wordOut(w) {
    return {
      word_id: w.id, word: w.word, lang: w.lang, phonetic: w.phonetic || "",
      def_cn: w.def_cn || "", def_en: w.def_en || "", examples: w.examples || [],
      source: w.source, known: !!(w.def_cn || w.def_en),
    };
  }

  /* ---------- SM-2（与 backend/sched.py 一致） ---------- */
  function gradeCard(st, grade) {
    var ease = st.ease || 2.5, reps = st.reps || 0, interval = st.interval || 0, lapses = st.lapses || 0, state2;
    if (grade === 1) {
      lapses++; reps = 0; interval = 0; ease = Math.max(1.3, +(ease - 0.2).toFixed(2)); state2 = "learning";
    } else if (grade === 2) {
      interval = (reps === 0 || interval === 0) ? 1 : Math.max(1, +(interval * 1.2).toFixed(1));
      reps++; state2 = reps < 2 ? "learning" : "review";
    } else {
      if (reps === 0 || interval === 0) interval = 1;
      else if (reps === 1) interval = 6;
      else interval = +(interval * ease).toFixed(1);
      reps++;
      if (interval >= 10) ease = Math.min(2.8, +(ease + 0.05).toFixed(2));
      state2 = "review";
    }
    // 与后端 sched.py 保持一致：间隔上限 10 年，避免 Date 越界
    interval = Math.min(interval, 3650);
    var d = new Date(); d.setDate(d.getDate() + interval);
    return { due: iso(d), interval: interval, ease: ease, reps: reps, lapses: lapses, state: state2, last_grade: grade, last_review: iso(new Date()) };
  }

  /* ---------- MockApi ---------- */
  var MockApi = {
    get_settings: function () {
      var def = { lang: "en", theme: "dark+", last_mode: "reading", last_article_id: null, review_limit: 20, hover_delay: 320, frameless: true, debug: false };
      for (var k in ST.settings) def[k] = ST.settings[k];
      return def;
    },
    set_setting: function (key, value) { ST.settings[key] = value; persist(); return { ok: true }; },
    get_bootstrap: function () {
      var s = MockApi.get_settings();
      return { settings: s, articles: MockApi.list_articles(), stats: MockApi.get_stats(s.lang) };
    },
    list_articles: function () {
      return ST.articles.map(function (a) {
        var n = ST.annotations.filter(function (x) { return x.article_id === a.id; }).length;
        return { id: a.id, title: a.title, filename: a.filename, lang: a.lang, source: a.source, annotated: n };
      });
    },
    get_article: function (id) {
      var a = ST.articles.filter(function (x) { return x.id === id; })[0];
      return a ? { id: a.id, title: a.title, filename: a.filename, lang: a.lang, text: a.text } : null;
    },
    get_awl_surfaces: function (articleId) {
      /* 与 backend/api.py 对齐：返回文本中命中的学术词 surface */
      var a = ST.articles.filter(function (x) { return x.id === articleId; })[0];
      if (!a || a.lang !== "en") return { surfaces: [] };
      var AWL = { research: 1, environment: 1, community: 1, benefit: 1, focus: 1, available: 1, significant: 1, potential: 1, maintain: 1, strategy: 1, solution: 1, measure: 1, effective: 1, regular: 1, increase: 1, reduce: 1, quality: 1, challenge: 1, opportunity: 1, progress: 1, vocabulary: 1, memory: 1, habit: 1, routine: 1, improve: 1 };
      var out = {}, re = /[A-Za-z][A-Za-z'-]+/g, m;
      while ((m = re.exec(a.text)) !== null) {
        var low = m[0].toLowerCase();
        if (AWL[low] || AWL[low.replace(/(ies)$/, "y").replace(/(s|es|ed|ing)$/, "")]) out[m[0]] = 1;
      }
      return { surfaces: Object.keys(out).sort() };
    },
    get_highlights: function (articleId) {
      return (ST.highlights || []).filter(function (h) { return h.article_id === articleId; })
        .slice().sort(function (x, y) { return x.para - y.para || x.start - y.start; })
        .map(function (h) { return { id: h.id, para: h.para, start: h.start, len: h.len, color: h.color, note: h.note || "" }; });
    },
    add_highlight: function (articleId, para, start, ln, color, note) {
      para = parseInt(para, 10); start = parseInt(start, 10); ln = parseInt(ln, 10);
      if (isNaN(ln) || ln <= 0 || isNaN(start) || start < 0 || isNaN(para) || para < 0)
        return { ok: false, error: "bad-args" };
      color = ["yellow", "blue", "green"].indexOf(color) >= 0 ? color : "yellow";
      var ov = (ST.highlights || []).some(function (h) {
        return h.article_id === articleId && h.para === para && h.start < start + ln && h.start + h.len > start;
      });
      if (ov) return { ok: false, error: "overlap" };
      ST.seq += 1;
      ST.highlights = ST.highlights || [];
      ST.highlights.push({ id: ST.seq, article_id: articleId, para: para, start: start, len: ln, color: color, note: (note || "").trim() });
      persist();
      return { ok: true, id: ST.seq };
    },
    update_highlight: function (hid, color, note) {
      var h = (ST.highlights || []).filter(function (x) { return x.id === hid; })[0];
      if (!h) return { ok: false, error: "not-found" };
      if (color != null) {
        if (["yellow", "blue", "green"].indexOf(color) < 0) return { ok: false, error: "bad-color" };
        h.color = color;
      }
      if (note != null) h.note = String(note).trim();
      persist();
      return { ok: true };
    },
    delete_highlight: function (hid) {
      ST.highlights = (ST.highlights || []).filter(function (x) { return x.id !== hid; });
      persist();
      return { ok: true };
    },
    get_comments: function (articleId) {
      return (ST.comments || []).filter(function (c) { return c.article_id === articleId; })
        .slice().sort(function (x, y) { return x.para - y.para || x.id - y.id; })
        .map(function (c) { return { id: c.id, para: c.para, note: c.note || "" }; });
    },
    add_comment: function (articleId, para, note) {
      para = parseInt(para, 10);
      if (isNaN(para) || para < 0) return { ok: false, error: "bad-args" };
      ST.seq += 1;
      ST.comments = ST.comments || [];
      ST.comments.push({ id: ST.seq, article_id: articleId, para: para, note: (note || "").trim() });
      persist();
      return { ok: true, id: ST.seq };
    },
    update_comment: function (cid, note) {
      var c = (ST.comments || []).filter(function (x) { return x.id === cid; })[0];
      if (!c) return { ok: false, error: "not-found" };
      c.note = (note || "").trim();
      persist();
      return { ok: true };
    },
    delete_comment: function (cid) {
      ST.comments = (ST.comments || []).filter(function (x) { return x.id !== cid; });
      persist();
      return { ok: true };
    },
    ai_status: function () {
      return { ok: true, models: ["mock-qwen2.5:3b"], error: null };
    },
    ai_explain_start: function (text) {
      ST._aiJob = { t0: Date.now(), text: (text || "").slice(0, 40) };
      return { job_id: "mock1", done: false, text: "", error: null };
    },
    ai_explain_poll: function () {
      var j = ST._aiJob || { t0: Date.now(), text: "" };
      var full = "AI_DEMO\n- 释义：演示模式下返回的模拟解释（Ollama 未接入时显示此内容）\n" +
        "- 语法：本句为主谓结构，无从句\n" +
        "- 例句：This is a demo explanation for \"" + (j.text || "").slice(0, 30) + "\".";
      var n = Math.min(full.length, Math.floor((Date.now() - j.t0) / 12)); // 每 12ms 一字
      return { done: n >= full.length, text: full.slice(0, n), error: null };
    },
    get_annotations: function (articleId) {
      /* 与 backend/api.py 对齐：额外带 state（SM-2）和 awl（学术词标记） */
      var AWL = { research: 1, environment: 1, community: 1, benefit: 1, focus: 1, available: 1, significant: 1, potential: 1, maintain: 1, strategy: 1, solution: 1, measure: 1, effective: 1, regular: 1, increase: 1, reduce: 1, quality: 1, challenge: 1, opportunity: 1, progress: 1 };
      return ST.annotations.filter(function (a) { return a.article_id === articleId; }).map(function (a) {
        var w = ST.words.filter(function (x) { return x.id === a.word_id; })[0];
        var o = wordOut(w); o.surfaces = a.surfaces; o.count = a.count;
        o.state = (ST.reviews[w.id] && ST.reviews[w.id].state) || "new";
        o.awl = !!AWL[w.word.toLowerCase()];
        return o;
      });
    },
    lookup: function (surface, lang) {
      var w = findWord((surface || "").trim(), lang);
      if (!w) return { found: false };
      var o = wordOut(w);
      o.annotated = ST.annotations.filter(function (a) { return a.word_id === w.id; }).length;
      return { found: true, word: o };
    },
    annotate: function (articleId, surface, lang, count) {
      surface = (surface || "").trim();
      if (!articleId || !surface) return { ok: false, error: "empty" };
      var w = findWord(surface, lang);
      if (!w) {
        ST.seq += 1;
        w = { id: ST.seq, word: surface, lang: lang, phonetic: "", def_cn: "", def_en: "", examples: [], source: "manual" };
        ST.words.push(w);
      }
      if (!ST.reviews[w.id]) ST.reviews[w.id] = { due: null, interval: 0, ease: 2.5, reps: 0, lapses: 0, state: "new" };
      var ann = ST.annotations.filter(function (a) { return a.article_id === articleId && a.word_id === w.id; })[0];
      if (!ann) {
        ann = { article_id: articleId, word_id: w.id, surfaces: [], count: 0 };
        ST.annotations.push(ann);
      }
      if (ann.surfaces.indexOf(surface) < 0) ann.surfaces.push(surface);
      ann.count = Math.max(parseInt(count, 10) || 1, 1);
      persist();
      return { ok: true, word: wordOut(w), surfaces: ann.surfaces, count: ann.count };
    },
    unannotate: function (articleId, wordId) {
      ST.annotations = ST.annotations.filter(function (a) { return !(a.article_id === articleId && a.word_id === wordId); });
      var left = ST.annotations.filter(function (a) { return a.word_id === wordId; }).length;
      if (left === 0 && ST.reviews[wordId] && ST.reviews[wordId].state === "new") delete ST.reviews[wordId];
      persist();
      return { ok: true };
    },
    save_definition: function (wordId, phonetic, defCn, defEn, examples) {
      var w = ST.words.filter(function (x) { return x.id === wordId; })[0];
      if (!w) return { ok: false, error: "not found" };
      w.phonetic = phonetic || ""; w.def_cn = defCn || ""; w.def_en = defEn || "";
      w.examples = examples || []; w.source = "manual";
      persist();
      return { ok: true, word: wordOut(w) };
    },
    get_due_cards: function (lang, limit) {
      limit = Math.max(1, Math.min(parseInt(limit, 10) || 20, 200));
      var t = iso(new Date());
      var cards = [];
      for (var id in ST.reviews) {
        var r = ST.reviews[id];
        var w = ST.words.filter(function (x) { return x.id === +id; })[0];
        if (!w || w.lang !== lang) continue;
        if (r.due !== null && r.due > t) continue;
        var o = wordOut(w);
        o.due = r.due; o.reps = r.reps; o.interval = r.interval; o.ease = r.ease; o.state = r.state;
        cards.push(o);
      }
      cards.sort(function (a, b) {
        if ((a.due === null) !== (b.due === null)) return a.due === null ? -1 : 1;
        if (a.due !== b.due) return a.due < b.due ? -1 : 1;
        return a.word_id - b.word_id;
      });
      return { cards: cards.slice(0, limit), remaining: Math.max(0, cards.length - limit) };
    },
    grade_card: function (wordId, grade, lang, limit) {
      var r = ST.reviews[wordId];
      if (r) ST.reviews[wordId] = gradeCard(r, parseInt(grade, 10));
      persist();
      return MockApi.get_due_cards(lang, limit);
    },
    get_stats: function (lang) {
      var st = { new: 0, learning: 0, review: 0 }, words = 0;
      ST.words.forEach(function (w) { if (w.lang === lang) words++; });
      for (var id in ST.reviews) {
        var w = ST.words.filter(function (x) { return x.id === +id; })[0];
        if (w && w.lang === lang) st[ST.reviews[id].state] = (st[ST.reviews[id].state] || 0) + 1;
      }
      var due = MockApi.get_due_cards(lang, 1000).cards.length;
      var ann = ST.annotations.filter(function (a) {
        var w = ST.words.filter(function (x) { return x.id === a.word_id; })[0];
        return w && w.lang === lang;
      }).length;
      return { due_today: due, new: st.new, learning: st.learning, review: st.review, annotated: ann, dict_words: words };
    },
    import_article: function (lang) {
      // 浏览器环境没有原生文件对话框：返回特定错误码，前端改用 <input type=file>
      return { ok: false, error: "no-native-dialog" };
    },
    import_text: function (filename, text, lang) {
      lang = lang || MockApi.get_settings().lang;
      var name = String(filename || "imported.md").split(/[\\/]/).pop() || "imported.md";
      ST.articles.push({
        id: ST.articles.length + 1, title: name.replace(/\.[^.]+$/, ""), filename: name,
        lang: lang, source: "import", text: text || "",
      });
      persist();
      return { ok: true, article: ST.articles[ST.articles.length - 1] };
    },
    import_path: function (path, lang) {
      // mock 模式无法读磁盘，提示改用文件选择
      return { ok: false, error: "no-native-dialog" };
    },
    window_action: function () { return { ok: true, maximized: false }; },
    get_window_state: function () { return { maximized: false }; },
  };

  window.MockApi = MockApi;
})();
