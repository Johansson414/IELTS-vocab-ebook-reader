// 原创开源演示词库（10 词 / 2 章）
// 全部例句、释义、搭配与助记均为本项目原创编写，不含任何受版权保护的出版物内容。
// 若需加载你自己的词库，请运行 scripts/import_csv.py 生成 app/data/book_data.js（会被 .gitignore 忽略）。
window.DEMO_BOOK_DATA = {
  title: "雅思词汇电子书（演示版）",
  author: "Open Source Demo",
  totalPages: 4,
  totalWords: 10,
  chapters: [
    { id: 1, title: "自然与环境", startPage: 1, endPage: 2, wordCount: 6 },
    { id: 2, title: "社会与规则", startPage: 3, endPage: 4, wordCount: 4 }
  ],
  pages: [
    {
      page: 1,
      type: "opener",
      chapter: 1,
      chapterTitle: "自然与环境",
      quote_en: "Nature does not hurry, yet everything is accomplished.",
      quote_cn: "自然从不匆忙，却成就万物。",
      preview_words: [
        { word: "atmosphere", pos_cn: "n. 大气层；氛围" },
        { word: "climate", pos_cn: "n. 气候；风气" },
        { word: "horizon", pos_cn: "n. 地平线；眼界" }
      ],
      left: [],
      right: []
    },
    {
      page: 2,
      type: "vocab",
      chapter: 1,
      chapterTitle: "自然与环境",
      left: [
        {
          id: "atmosphere_p2",
          word: "atmosphere",
          page: 2,
          chapter: 1,
          ipa: "/ˈætməsfɪə/",
          pos_cn: "n. 大气层；气氛，氛围",
          examples: [
            {
              en: "Clean cities depend on keeping harmful particles out of the upper atmosphere.",
              cn: "清洁的城市依赖减少进入高层大气的有害颗粒物。"
            }
          ],
          collocations: ["warm atmosphere 温馨的氛围", "earth's atmosphere 地球大气层"],
          memory_notes: ["词根提示：atmo（气体、水汽）+ sphere（球体）。"],
          etymology: [],
          word_family: [],
          confusables: [],
          synonyms: [
            { word: "climate", pos: "n.", cn: "气候；风气", page: 2, wordId: "climate_p2" }
          ]
        },
        {
          id: "climate_p2",
          word: "climate",
          page: 2,
          chapter: 1,
          ipa: "/ˈklaɪmət/",
          pos_cn: "n. 气候；社会风气",
          examples: [
            {
              en: "Coastal farms are highly sensitive to subtle shifts in the regional climate.",
              cn: "沿海农场对区域气候的细微变化非常敏感。"
            }
          ],
          collocations: ["climate policy 气候政策", "mild climate 温和气候"],
          memory_notes: ["可用于自然天气，也常引申为商业或舆论风气。"],
          etymology: [],
          word_family: [],
          confusables: [],
          synonyms: [
            { word: "atmosphere", pos: "n.", cn: "大气层；气氛", page: 2, wordId: "atmosphere_p2" }
          ]
        },
        {
          id: "disaster_p2",
          word: "disaster",
          page: 2,
          chapter: 1,
          ipa: "/dɪˈzɑːstə/",
          pos_cn: "n. 灾难，灾害",
          examples: [
            {
              en: "Early warning networks save countless lives before a natural disaster strikes.",
              cn: "预警网络能在自然灾害发生前挽救无数生命。"
            }
          ],
          collocations: ["disaster relief 救灾援助", "natural disaster 自然灾害"],
          memory_notes: ["对比记忆：可与 catastrophe 互换增强写作词汇多样性。"],
          etymology: [],
          word_family: [],
          confusables: [],
          synonyms: [
            { word: "catastrophe", pos: "n.", cn: "特大灾难", page: 2, wordId: "catastrophe_p2" }
          ]
        }
      ],
      right: [
        {
          id: "horizon_p2",
          word: "horizon",
          page: 2,
          chapter: 1,
          ipa: "/həˈraɪzn/",
          pos_cn: "n. 地平线；眼界，视野",
          examples: [
            {
              en: "Studying abroad opens a wider horizon for young graduates entering global teams.",
              cn: "海外求学能为加入国际团队的年轻毕业生拓宽视野。"
            }
          ],
          collocations: ["on the horizon 即将发生", "broaden one's horizon 拓宽眼界"],
          memory_notes: ["复数 horizons 常表达知识面或人生眼界。"],
          etymology: [],
          word_family: [],
          confusables: [
            { word: "altitude", pos: "n.", cn: "海拔，高度", page: 2, wordId: "altitude_p2" }
          ],
          synonyms: []
        },
        {
          id: "altitude_p2",
          word: "altitude",
          page: 2,
          chapter: 1,
          ipa: "/ˈæltɪtjuːd/",
          pos_cn: "n. 海拔，高度",
          examples: [
            {
              en: "Mountain cyclists train at high altitude to boost their lung efficiency.",
              cn: "山地自行车手会在高海拔地区训练以提升心肺效率。"
            }
          ],
          collocations: ["high altitude 高海拔", "cruising altitude 巡航高度"],
          memory_notes: ["词根提示：alt（高）+ itude（名词后缀）。"],
          etymology: [],
          word_family: [],
          confusables: [
            { word: "horizon", pos: "n.", cn: "地平线；眼界", page: 2, wordId: "horizon_p2" }
          ],
          synonyms: []
        },
        {
          id: "catastrophe_p2",
          word: "catastrophe",
          page: 2,
          chapter: 1,
          ipa: "/kəˈtæstrəfi/",
          pos_cn: "n. 特大灾难，浩劫",
          examples: [
            {
              en: "Deforestation along steep valleys can trigger an ecological catastrophe.",
              cn: "陡峭山谷沿线的乱砍滥伐可能引发一场生态灾难。"
            }
          ],
          collocations: ["environmental catastrophe 环境灾难"],
          memory_notes: ["语气比 disaster 更强烈，适合学术写作讨论严重后果。"],
          etymology: [],
          word_family: [],
          confusables: [],
          synonyms: [
            { word: "disaster", pos: "n.", cn: "灾难，灾害", page: 2, wordId: "disaster_p2" }
          ]
        }
      ]
    },
    {
      page: 3,
      type: "opener",
      chapter: 2,
      chapterTitle: "社会与规则",
      quote_en: "Good rules create space for fairness rather than limiting creativity.",
      quote_cn: "好的规则不是限制创造力，而是为公平留出空间。",
      preview_words: [
        { word: "regulate", pos_cn: "v. 管制；调节" },
        { word: "regulation", pos_cn: "n. 法规；管理" },
        { word: "rule", pos_cn: "n. 规则；v. 支配" }
      ],
      left: [],
      right: []
    },
    {
      page: 4,
      type: "vocab",
      chapter: 2,
      chapterTitle: "社会与规则",
      left: [
        {
          id: "regulate_p4",
          word: "regulate",
          page: 4,
          chapter: 2,
          ipa: "/ˈreɡjuleɪt/",
          pos_cn: "v. 管制，规范；调节",
          examples: [
            {
              en: "Smart thermostats automatically regulate indoor temperatures throughout the day.",
              cn: "智能温控器会在全天自动调节室内温度。"
            }
          ],
          collocations: ["regulate traffic 疏导交通", "regulate markets 规范市场"],
          memory_notes: ["点击下方 P004 ↗ 可快速跳转到名词 regulation 与近义词 adjust。"],
          etymology: [],
          word_family: [
            { word: "regulation", pos: "n.", cn: "规则，法规", page: 4, wordId: "regulation_p4" }
          ],
          confusables: [],
          synonyms: [
            { word: "rule", pos: "n./v.", cn: "规则；支配", page: 4, wordId: "rule_p4" },
            { word: "adjust", pos: "v.", cn: "调整，适应", page: 4, wordId: "adjust_p4" }
          ]
        },
        {
          id: "regulation_p4",
          word: "regulation",
          page: 4,
          chapter: 2,
          ipa: "/ˌreɡjuˈleɪʃn/",
          pos_cn: "n. 法规，规章；监管",
          examples: [
            {
              en: "Every laboratory follows strict safety regulations when handling chemicals.",
              cn: "每个实验室在处理化学品时都会遵守严格的安全法规。"
            }
          ],
          collocations: ["safety regulation 安全法规", "financial regulation 金融监管"],
          memory_notes: ["动词 regulate + 后缀 -ion 构成名词。"],
          etymology: [],
          word_family: [
            { word: "regulate", pos: "v.", cn: "管制，规范；调节", page: 4, wordId: "regulate_p4" }
          ],
          confusables: [],
          synonyms: [
            { word: "rule", pos: "n./v.", cn: "规则；支配", page: 4, wordId: "rule_p4" }
          ]
        }
      ],
      right: [
        {
          id: "rule_p4",
          word: "rule",
          page: 4,
          chapter: 2,
          ipa: "/ruːl/",
          pos_cn: "n. 规则，条例；v. 裁定，支配",
          examples: [
            {
              en: "Clear scoring rules help every candidate understand what examiners expect.",
              cn: "清晰的评分规则能帮助每位考生了解考官的要求。"
            }
          ],
          collocations: ["as a rule 通常", "break a rule 违反规则"],
          memory_notes: ["作动词时还可表达“裁定、支配”。"],
          etymology: [],
          word_family: [],
          confusables: [],
          synonyms: [
            { word: "regulation", pos: "n.", cn: "法规，规章", page: 4, wordId: "regulation_p4" },
            { word: "regulate", pos: "v.", cn: "管制，规范", page: 4, wordId: "regulate_p4" }
          ]
        },
        {
          id: "adjust_p4",
          word: "adjust",
          page: 4,
          chapter: 2,
          ipa: "/əˈdʒʌst/",
          pos_cn: "v. 调整，调节；适应",
          examples: [
            {
              en: "New students usually take two weeks to adjust to an independent study routine.",
              cn: "新生通常需要两周时间来适应自主学习节奏。"
            }
          ],
          collocations: ["adjust to 适应", "adjust the focus 调节焦距"],
          memory_notes: ["常与介词 to 搭配表示“适应新环境”。"],
          etymology: [],
          word_family: [],
          confusables: [],
          synonyms: [
            { word: "regulate", pos: "v.", cn: "管制，调节", page: 4, wordId: "regulate_p4" }
          ]
        }
      ]
    }
  ]
};
