'use strict';
(() => {
  const DRAFT_KEY = 'amazonAdsRelaunchDraftV1';
  const STORE_NAME_KEY = 'amazonAdsRelaunchStoreNameV1';
  const OVERRIDES_KEY = 'amazonAdsRelaunchOverrideFieldsV1';
  const $ = id => document.getElementById(id);
  let configDirty = false;
  let pendingOverrideFields = new Set();
  let savedConfig = defaultConfig();

  function defaultConfig() {
    return {
      schema_version: '1.0', updated_at: null,
      global_settings: {
        marketplace: 'US', report_days: 30, duplicate_impression_days: 7,
        execution_interval_days: 7, match_types: ['exact', 'phrase', 'broad'],
        campaign_structure: 'exact_separate_phrase_broad_shared',
        campaign_keyword_limit: null, budgets: {}, bidding_strategy: '',
        bid_coefficients: { exact: 1, phrase: 0.85, broad: 0.70 },
        min_bid: null, max_bid: null, default_bid: null,
        campaign_naming: {
          code: 'SP-KW', prefix: '出单再投放', date_format: 'YYYYMMDD',
          labels: { exact: '精准', phrase: '词组', broad: '广泛', phrase_broad: '词组+广泛' }
        },
        group_naming: { exact: '精准', phrase: '词组', broad: '广泛' }
      },
      global_negative_rules: { negative_keywords: [], negative_product_asins: [] },
      product_profiles: {}, campaign_registry: {}, execution_history: []
    };
  }

  function value(id) { return $(id).value.trim(); }
  function optionalNumber(id) {
    const raw = value(id);
    return raw === '' ? null : Number(raw);
  }
  function lineList(raw) {
    return String(raw || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean);
  }
  function parseNegativeKeywords(raw, label) {
    return lineList(raw).map((line, index) => {
      const parts = line.split('|');
      const keyword = (parts[0] || '').trim();
      const type = (parts[1] || '').trim().toLowerCase();
      if (!keyword || !['exact', 'phrase'].includes(type)) {
        throw new Error(label + '第 ' + (index + 1) + ' 行格式错误，请按“关键词 | exact”或“关键词 | phrase”填写');
      }
      return { keyword, match_type: type.toUpperCase() };
    });
  }
  function uniqueStrings(items) {
    const seen = new Set();
    return items.filter(item => {
      const key = String(item).trim().toLowerCase();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  function checkedMatchTypes() {
    return Array.from(document.querySelectorAll('input[name="matchType"]:checked')).map(node => node.value);
  }
  function setNumber(id, number) {
    $(id).value = number === null || number === undefined ? '' : String(number);
  }
  function renderConfig() {
    const g = savedConfig.global_settings || {};
    $('reportDays').value = g.report_days ?? 30;
    $('duplicateDays').value = g.duplicate_impression_days ?? 7;
    $('executionInterval').value = g.execution_interval_days ?? 7;
    $('campaignLimit').value = g.campaign_keyword_limit ?? '';
    $('campaignStructure').value = g.campaign_structure || 'exact_separate_phrase_broad_shared';
    $('biddingStrategy').value = g.bidding_strategy || '';
    $('exactCoeff').value = g.bid_coefficients?.exact ?? 1;
    $('phraseCoeff').value = g.bid_coefficients?.phrase ?? 0.85;
    $('broadCoeff').value = g.bid_coefficients?.broad ?? 0.70;
    setNumber('minBid', g.min_bid);
    setNumber('maxBid', g.max_bid);
    setNumber('defaultBid', g.default_bid);
    const budgets = g.budgets || {};
    setNumber('budgetExact', budgets.exact);
    setNumber('budgetPhraseBroad', budgets.phrase_broad);
    setNumber('budgetPhrase', budgets.phrase);
    setNumber('budgetBroad', budgets.broad);
    setNumber('budgetAll', budgets.all);
    const naming = g.campaign_naming || {};
    $('campaignCode').value = naming.code || 'SP-KW';
    $('campaignPrefix').value = naming.prefix || '出单再投放';
    const labels = naming.labels || {};
    $('labelExact').value = labels.exact || '精准';
    $('labelPhrase').value = labels.phrase || '词组';
    $('labelBroad').value = labels.broad || '广泛';
    $('labelPhraseBroad').value = labels.phrase_broad || '词组+广泛';
    $('dateFormat').value = naming.date_format || 'YYYYMMDD';
    const groupNaming = g.group_naming || {};
    $('groupNameExact').value = groupNaming.exact || '精准';
    $('groupNamePhrase').value = groupNaming.phrase || '词组';
    $('groupNameBroad').value = groupNaming.broad || '广泛';
    const matchTypes = new Set(g.match_types || ['exact', 'phrase', 'broad']);
    document.querySelectorAll('input[name="matchType"]').forEach(node => { node.checked = matchTypes.has(node.value); });
    const globalNeg = savedConfig.global_negative_rules || {};
    $('globalNegativeKeywords').value = (globalNeg.negative_keywords || []).map(x => x.keyword + ' | ' + String(x.match_type || 'EXACT').toLowerCase()).join('\n');
    $('globalNegativeAsins').value = (globalNeg.negative_product_asins || []).join('\n');
    loadProfileForAsin();
  }

  function loadProfileForAsin() {
    const asin = value('asin').toUpperCase();
    const profile = (savedConfig.product_profiles || {})[asin] || {};
    $('productName').value = profile.product_name || '';
    $('productShortName').value = profile.product_short_name || '';
    const productBudgets = profile.budgets || {};
    setNumber('productBudgetExact', productBudgets.exact);
    setNumber('productBudgetPhraseBroad', productBudgets.phrase_broad);
    setNumber('productBudgetPhrase', productBudgets.phrase);
    setNumber('productBudgetBroad', productBudgets.broad);
    setNumber('productBudgetAll', productBudgets.all);
    $('exactMin').value = profile.match_order_bands?.exact?.min_orders ?? '';
    $('exactMax').value = profile.match_order_bands?.exact?.max_orders ?? '';
    $('phraseMin').value = profile.match_order_bands?.phrase?.min_orders ?? '';
    $('phraseMax').value = profile.match_order_bands?.phrase?.max_orders ?? '';
    $('broadMin').value = profile.match_order_bands?.broad?.min_orders ?? '';
    $('broadMax').value = profile.match_order_bands?.broad?.max_orders ?? '';
    $('profileExcludedCampaigns').value = (profile.excluded_source_campaigns || []).join('\n');
    $('profileNegativeKeywords').value = (profile.negative_keywords || []).map(x => x.keyword + ' | ' + String(x.match_type || 'EXACT').toLowerCase()).join('\n');
    $('profileNegativeAsins').value = (profile.negative_product_asins || []).join('\n');
    $('targetAcos').value = profile.target_acos === null || profile.target_acos === undefined ? '' : String(Number(profile.target_acos) * 100);
  }

  function collectPersistentConfig() {
    const g = {
      marketplace: value('marketplaceDisplay').toUpperCase() || 'US',
      report_days: optionalNumber('reportDays'),
      duplicate_impression_days: optionalNumber('duplicateDays'),
      execution_interval_days: optionalNumber('executionInterval') ?? 7,
      match_types: checkedMatchTypes(),
      campaign_structure: value('campaignStructure'),
      campaign_keyword_limit: optionalNumber('campaignLimit'),
      budgets: {
        exact: optionalNumber('budgetExact'),
        phrase_broad: optionalNumber('budgetPhraseBroad'),
        phrase: optionalNumber('budgetPhrase'),
        broad: optionalNumber('budgetBroad'),
        all: optionalNumber('budgetAll')
      },
      bidding_strategy: value('biddingStrategy'),
      bid_coefficients: {
        exact: Number(value('exactCoeff')),
        phrase: Number(value('phraseCoeff')),
        broad: Number(value('broadCoeff'))
      },
      min_bid: optionalNumber('minBid'),
      max_bid: optionalNumber('maxBid'),
      default_bid: optionalNumber('defaultBid'),
      campaign_naming: {
        code: value('campaignCode') || 'SP-KW',
        prefix: value('campaignPrefix') || '出单再投放',
        date_format: value('dateFormat') || 'YYYYMMDD',
        labels: {
          exact: value('labelExact') || '精准',
          phrase: value('labelPhrase') || '词组',
          broad: value('labelBroad') || '广泛',
          phrase_broad: value('labelPhraseBroad') || '词组+广泛'
        }
      },
      group_naming: {
        exact: value('groupNameExact') || '精准',
        phrase: value('groupNamePhrase') || '词组',
        broad: value('groupNameBroad') || '广泛'
      }
    };
    const profiles = { ...(savedConfig.product_profiles || {}) };
    const asin = value('asin').toUpperCase();
    if (/^[A-Z0-9]{10}$/.test(asin)) {
      profiles[asin] = {
        ...(profiles[asin] || {}),
        product_name: value('productName'),
        product_short_name: value('productShortName'),
        budgets: {
          exact: optionalNumber('productBudgetExact'),
          phrase_broad: optionalNumber('productBudgetPhraseBroad'),
          phrase: optionalNumber('productBudgetPhrase'),
          broad: optionalNumber('productBudgetBroad'),
          all: optionalNumber('productBudgetAll')
        },
        match_order_bands: {
          exact: { min_orders: optionalNumber('exactMin'), max_orders: optionalNumber('exactMax') },
          phrase: { min_orders: optionalNumber('phraseMin'), max_orders: optionalNumber('phraseMax') },
          broad: { min_orders: optionalNumber('broadMin'), max_orders: optionalNumber('broadMax') }
        },
        excluded_source_campaigns: uniqueStrings(lineList(value('profileExcludedCampaigns'))),
        negative_keywords: parseNegativeKeywords(value('profileNegativeKeywords'), 'ASIN 专属否定关键词'),
        negative_product_asins: uniqueStrings(lineList(value('profileNegativeAsins')).map(x => x.toUpperCase())),
        target_acos: optionalNumber('targetAcos') === null ? null : Number(value('targetAcos')) / 100
      };
    }
    return {
      schema_version: '1.0',
      global_settings: g,
      global_negative_rules: {
        negative_keywords: parseNegativeKeywords(value('globalNegativeKeywords'), '全局否定关键词'),
        negative_product_asins: uniqueStrings(lineList(value('globalNegativeAsins')).map(x => x.toUpperCase()))
      },
      product_profiles: profiles
    };
  }

  function campaignBudgetGroups(matches, structure) {
    if (structure === 'one_campaign_multi_groups') return ['all'];
    if (structure === 'separate_campaign_per_match') return matches.slice();
    const groups = [];
    if (matches.includes('exact')) groups.push('exact');
    if (structure === 'exact_separate_phrase_broad_shared') {
      if (matches.includes('phrase') || matches.includes('broad')) groups.push('phrase_broad');
    } else {
      if (matches.includes('phrase')) groups.push('phrase');
      if (matches.includes('broad')) groups.push('broad');
    }
    return groups;
  }

  function validateConfig(config, task) {
    const g = config.global_settings;
    if (!/^[A-Z0-9]{10}$/.test(task.asin)) throw new Error('请输入有效的 10 位 ASIN');
    if (task.marketplace !== 'US') throw new Error('当前 Skill 第一阶段仅支持 US Marketplace');
    if (task.store_name.length > 120) throw new Error('店铺名称不能超过 120 字');
    if (!Number.isInteger(g.report_days) || g.report_days < 1) throw new Error('默认统计周期必须是大于0的整数天数');
    if (!Number.isInteger(g.duplicate_impression_days) || g.duplicate_impression_days < 1) throw new Error('去重窗口必须是大于0的整数天数');
    if (!Number.isInteger(g.campaign_keyword_limit) || g.campaign_keyword_limit < 1) throw new Error('请设置每个 Campaign 的最大关键词数');
    if (!g.match_types.length) throw new Error('至少选择一种匹配方式');
    if (!g.bidding_strategy) throw new Error('请选择 Campaign 竞价策略');
    const c = g.bid_coefficients;
    if (!(c.exact > c.phrase && c.phrase > c.broad && c.broad > 0)) throw new Error('Bid 系数必须满足 Exact > Phrase > Broad，且全部大于0');
    if (g.min_bid !== null && g.max_bid !== null && g.min_bid > g.max_bid) throw new Error('最低 Bid 不能高于最高 Bid');
    if (g.min_bid !== null && g.min_bid <= 0) throw new Error('最低 Bid 必须大于0');
    if (g.max_bid !== null && g.max_bid <= 0) throw new Error('最高 Bid 必须大于0');
    if (g.default_bid !== null && g.default_bid <= 0) throw new Error('默认 Bid 必须大于0');
    const profile = config.product_profiles[task.asin] || {};
    const bands = profile.match_order_bands || {};
    g.match_types.forEach(type => {
      const band = bands[type] || {};
      if (!Number.isInteger(band.min_orders) || band.min_orders < 0) {
        throw new Error(({ exact: '精准', phrase: '词组', broad: '广泛' })[type] + '匹配必须设置最低出单量');
      }
      if (band.max_orders !== null && band.max_orders !== undefined &&
          (!Number.isInteger(band.max_orders) || band.max_orders < band.min_orders)) {
        throw new Error(({ exact: '精准', phrase: '词组', broad: '广泛' })[type] + '最高出单量不能小于最低出单量');
      }
    });
    const budgetKeys = campaignBudgetGroups(g.match_types, g.campaign_structure);
    const productBudgetOverrides = Object.fromEntries(
      Object.entries(profile.budgets || {}).filter(([, amount]) => amount !== null && amount !== undefined)
    );
    const effectiveBudgets = { ...(g.budgets || {}), ...productBudgetOverrides };
    budgetKeys.forEach(key => {
      const amount = effectiveBudgets[key];
      if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) {
        throw new Error('请填写 ' + ({ exact: '精准 Campaign', phrase_broad: '词组+广泛 Campaign', phrase: '词组 Campaign', broad: '广泛 Campaign', all: '共用 Campaign' })[key] + ' 的日预算');
      }
    });
    const negativeAsins = (config.global_negative_rules.negative_product_asins || []).concat(profile.negative_product_asins || []);
    for (const asin of negativeAsins) {
      if (!/^[A-Z0-9]{10}$/.test(asin)) throw new Error('否定商品列表中存在无效 ASIN：' + asin);
    }
    if (task.report_days !== null && (!Number.isInteger(task.report_days) || task.report_days < 1)) {
      throw new Error('本次统计周期必须是大于0的整数天数');
    }
  }

  function makeTask() {
    const storeName = value('storeName');
    if (storeName) localStorage.setItem(STORE_NAME_KEY, storeName);
    else localStorage.removeItem(STORE_NAME_KEY);
    return {
      asin: value('asin').toUpperCase(),
      store_id: '',
      store_name: storeName,
      marketplace: value('marketplaceDisplay').toUpperCase() || 'US',
      report_days: optionalNumber('reportDaysOverride'),
      extra_excluded_campaigns: uniqueStrings(lineList(value('extraExcludedCampaigns'))),
      notes: value('taskNotes')
    };
  }

  function buildUiOverrides(config, task, changedFields) {
    const selected = new Set(changedFields || []);
    if (selected.has('__all__')) {
      return {
        global_settings: JSON.parse(JSON.stringify(config.global_settings)),
        global_negative_rules: JSON.parse(JSON.stringify(config.global_negative_rules)),
        product_profiles: JSON.parse(JSON.stringify(config.product_profiles || {}))
      };
    }
    const result = {};
    const globalPaths = {
      reportDays: ['global_settings', 'report_days'],
      duplicateDays: ['global_settings', 'duplicate_impression_days'],
      executionInterval: ['global_settings', 'execution_interval_days'],
      campaignLimit: ['global_settings', 'campaign_keyword_limit'],
      campaignStructure: ['global_settings', 'campaign_structure'],
      biddingStrategy: ['global_settings', 'bidding_strategy'],
      exactCoeff: ['global_settings', 'bid_coefficients', 'exact'],
      phraseCoeff: ['global_settings', 'bid_coefficients', 'phrase'],
      broadCoeff: ['global_settings', 'bid_coefficients', 'broad'],
      minBid: ['global_settings', 'min_bid'],
      maxBid: ['global_settings', 'max_bid'],
      defaultBid: ['global_settings', 'default_bid'],
      budgetExact: ['global_settings', 'budgets', 'exact'],
      budgetPhraseBroad: ['global_settings', 'budgets', 'phrase_broad'],
      budgetPhrase: ['global_settings', 'budgets', 'phrase'],
      budgetBroad: ['global_settings', 'budgets', 'broad'],
      budgetAll: ['global_settings', 'budgets', 'all'],
      campaignCode: ['global_settings', 'campaign_naming', 'code'],
      campaignPrefix: ['global_settings', 'campaign_naming', 'prefix'],
      dateFormat: ['global_settings', 'campaign_naming', 'date_format'],
      labelExact: ['global_settings', 'campaign_naming', 'labels', 'exact'],
      labelPhrase: ['global_settings', 'campaign_naming', 'labels', 'phrase'],
      labelBroad: ['global_settings', 'campaign_naming', 'labels', 'broad'],
      labelPhraseBroad: ['global_settings', 'campaign_naming', 'labels', 'phrase_broad'],
      groupNameExact: ['global_settings', 'group_naming', 'exact'],
      groupNamePhrase: ['global_settings', 'group_naming', 'phrase'],
      groupNameBroad: ['global_settings', 'group_naming', 'broad'],
      globalNegativeKeywords: ['global_negative_rules', 'negative_keywords'],
      globalNegativeAsins: ['global_negative_rules', 'negative_product_asins']
    };
    const profilePaths = {
      productName: ['product_name'],
      productShortName: ['product_short_name'],
      productBudgetExact: ['budgets', 'exact'],
      productBudgetPhraseBroad: ['budgets', 'phrase_broad'],
      productBudgetPhrase: ['budgets', 'phrase'],
      productBudgetBroad: ['budgets', 'broad'],
      productBudgetAll: ['budgets', 'all'],
      exactMin: ['match_order_bands', 'exact', 'min_orders'],
      exactMax: ['match_order_bands', 'exact', 'max_orders'],
      phraseMin: ['match_order_bands', 'phrase', 'min_orders'],
      phraseMax: ['match_order_bands', 'phrase', 'max_orders'],
      broadMin: ['match_order_bands', 'broad', 'min_orders'],
      broadMax: ['match_order_bands', 'broad', 'max_orders'],
      profileExcludedCampaigns: ['excluded_source_campaigns'],
      profileNegativeKeywords: ['negative_keywords'],
      profileNegativeAsins: ['negative_product_asins'],
      targetAcos: ['target_acos']
    };
    const readPath = (root, path) => path.reduce((value, key) => value == null ? undefined : value[key], root);
    const writePath = (root, path, value) => {
      let cursor = root;
      path.slice(0, -1).forEach(key => {
        if (!cursor[key] || typeof cursor[key] !== 'object') cursor[key] = {};
        cursor = cursor[key];
      });
      cursor[path[path.length - 1]] = value;
    };
    selected.forEach(field => {
      let path = globalPaths[field];
      if (field === 'matchTypes') path = ['global_settings', 'match_types'];
      let profileAsin = '';
      let profileField = '';
      if (field.startsWith('profile:')) {
        const parts = field.split(':');
        profileAsin = String(parts[1] || '').toUpperCase();
        profileField = parts.slice(2).join(':');
        if (profileAsin !== task.asin) return;
        if (profilePaths[profileField]) path = ['product_profiles', profileAsin, ...profilePaths[profileField]];
      } else if (profilePaths[field]) {
        path = ['product_profiles', task.asin, ...profilePaths[field]];
      }
      if (path) writePath(result, path, readPath(config, path));
    });
    return result;
  }

  function makeInstruction(config, task, changedFields) {
    const profile = config.product_profiles[task.asin] || {};
    const uiOverrides = buildUiOverrides(config, task, changedFields);
    const scopedRegistry = Object.fromEntries(
      Object.entries(config.campaign_registry || {}).filter(([key, entry]) => {
        const parts = key.split('|');
        const recordAsin = String(entry?.asin || parts[2] || '').toUpperCase();
        const recordMarketplace = String(entry?.marketplace || parts[1] || '').toUpperCase();
        return recordAsin === task.asin && recordMarketplace === task.marketplace;
      })
    );
    const scopedHistory = (config.execution_history || []).filter(item =>
      item && String(item.asin || '').toUpperCase() === task.asin &&
      String(item.marketplace || '').toUpperCase() === task.marketplace
    );
    const payload = {
      schema_version: config.schema_version,
      config_updated_at: config.updated_at || null,
      config_file_path: '%LOCALAPPDATA%\\AmazonOperationsWorkspace\\context\\ads_relaunch_config.json',
      store: { store_id: '', store_name: task.store_name, marketplace: task.marketplace },
      task: {
        asin: task.asin,
        product_name: profile.product_name || '',
        product_short_name: profile.product_short_name || '',
        report_days: task.report_days || config.global_settings.report_days,
        extra_excluded_campaigns: task.extra_excluded_campaigns,
        notes: task.notes
      },
      global_settings: config.global_settings,
      global_negative_rules: config.global_negative_rules,
      product_profile: profile,
      ui_overrides: uiOverrides,
      ...(Object.keys(scopedRegistry).length ? { campaign_registry: scopedRegistry } : {}),
      ...(scopedHistory.length ? { execution_history: scopedHistory } : {})
    };
    const json = JSON.stringify(payload, null, 2);
    return [
      '请调用我本机已安装的 amazon-ads-search-term-relaunch Skill，先读取数据并生成完整可审核的本次 Amazon SP 关键词出单词二次投放预览。除非我在当前任务中明确回复“确认执行”，否则不得创建、追加、启用、改预算、改竞价或向广告后台写入；得到明确确认后才按下面的配置真实执行。新建 Campaign 必须保持 PAUSED。',
      '',
      '【店铺解析要求】',
      '- 本页面不连接本机 Agent；不得请求本机配对码，也不得调用 localhost / 127.0.0.1 Agent API。',
      '- 本次任务的 store_id 留空。若填写了店铺名称，使用当前 Codex 会话中已连接的领星 MCP 工具查询授权店铺，并按店铺名称 + Marketplace 精确核实真实 store_id。',
      '- 若店铺名称留空，先读取本机已确认的默认店铺记录；若没有，再通过领星 MCP 查询授权店铺。只有唯一一个符合条件的 US 店铺时才可自动选择。',
      '- 若店铺名称不存在、出现多个同名/候选店铺，或无法通过 MCP 核实，不得猜测；列出候选并只在确有歧义时向我确认。',
      '- 核实后将 Scope 固定为 store_id + marketplace + ASIN/SKU；所有广告数据读取、重复检查、Campaign Registry 匹配、创建和执行记录必须使用同一 Scope，严禁跨店铺复用。',
      '',
      '【本次任务范围】',
      '- ASIN：' + task.asin,
      '- 店铺名称：' + (task.store_name || '未填写；由 Codex 读取已确认默认店铺或唯一 US 店铺'),
      '- 店铺 ID：由 Codex 通过领星 MCP 核实，不由页面猜测',
      '- Marketplace：' + task.marketplace,
      '- 统计周期：近 ' + (task.report_days || config.global_settings.report_days) + ' 天',
      '- 临时排除来源广告：' + (task.extra_excluded_campaigns.join('；') || '无'),
      '- 特殊要求：' + (task.notes || '无'),
      '',
      '【配置快照 JSON】',
      '以下 JSON 包含完整页面设置快照和 ui_overrides。若本机配置文件存在，只将 ui_overrides 中明确列出的字段合并到本机配置，其余设置保持本机历史值；若配置文件不存在，再使用完整页面快照初始化。Campaign Registry 与执行历史始终以本机配置文件为权威来源。',
      '----- CONFIG JSON START -----',
      json,
      '----- CONFIG JSON END -----',
      '',
      '【必须遵守】',
      '1. 先完整读取 amazon-ads-search-term-relaunch Skill 及其 references，再按真实领星 MCP 工具 schema 执行；不要猜测工具名或参数。',
      '2. 以领星 Customer Search Term 广告归因订单为出单词来源；先按已核实的 ASIN、SKU、店铺、站点和统计周期过滤，再排除来源 Campaign 并汇总同一搜索词。',
      '3. 产品相关性是硬性条件；按 Exact/Phrase/Broad 各自订单区间分配，区间允许重叠；小样本正常参与，不设置额外最低点击门槛。',
      '4. 重复检查必须扫描该 ASIN 当前全部相关广告，唯一键为关键词文本+匹配方式；只有 Campaign、Ad Group、Keyword 均 ENABLED 且去重窗口内有曝光才跳过。不同匹配方式允许同时投放。',
      '5. 只复用本 Skill 的 campaign_registry 中已登记 Campaign；未满优先追加，按整个 Campaign（所有 Ad Group 合计）计算关键词上限；满额后才创建下一个序号 Campaign。',
      '6. 竞价主要依据实际历史 CPC，参考领星建议竞价；同一词 Exact > Phrase > Broad。遇到缺失或异常竞价按 Skill 规则处理，不得编造。',
      '7. 新建 Campaign PAUSED；Ad Group、Product Ad、Keyword ENABLED。若追加到已手动开启的 Skill Campaign，保持 Campaign 已启用并让新关键词正常启用。',
      '8. 不修改任何非 Skill 创建并登记的原有广告；不添加/修改原广告否定词；不做自动调价、自动暂停或其他后续优化。',
      '9. 完成后把成功创建的 Campaign/Ad Group/Keyword ID、关键词、匹配方式、Bid、预算、状态和执行记录写回本机配置文件；保留用户设置。',
      '10. 先输出完整预览和待确认项并等待当前任务中的明确人工确认；确认后再汇报创建成功/失败、各匹配方式关键词数量、重复跳过原因、Campaign Pool 复用情况及配置持久化结果。只有必要的 ASIN/SKU 或数据口径无法确认时才向我提问。'
    ].join('\n');
  }
  async function persistConfig(config, quiet, markUpdated) {
    const updatedAt = markUpdated
      ? new Date().toISOString()
      : (savedConfig.updated_at || null);
    savedConfig = {
      ...savedConfig,
      schema_version: config.schema_version || '1.0',
      updated_at: updatedAt,
      global_settings: config.global_settings,
      global_negative_rules: config.global_negative_rules,
      product_profiles: config.product_profiles || {}
    };
    localStorage.setItem(DRAFT_KEY, JSON.stringify(savedConfig));
    localStorage.setItem(OVERRIDES_KEY, JSON.stringify(Array.from(pendingOverrideFields)));
    configDirty = false;
    if (!quiet) $('formStatus').textContent =
      '规则已保存到当前浏览器。Codex 指令会携带本次设置；Campaign Registry 和执行记录由 Skill 在本机配置文件中维护。';
  }

  async function runGenerate(copy) {
    if (!$('adsForm').reportValidity()) return;
    try {
      const task = makeTask();
      const config = collectPersistentConfig();
      validateConfig(config, task);
      const profile = config.product_profiles[task.asin] || {};
      if (!profile.product_short_name && !profile.product_name) {
        $('formStatus').textContent = '未填写产品简称，Skill 将尝试从领星/Listing 读取产品名称并生成简称；如无法可靠识别会在创建前提示。';
      }
      const changedFields = Array.from(pendingOverrideFields);
      await persistConfig(config, true, configDirty);
      const instruction = makeInstruction(savedConfig, task, changedFields);
      $('instructionPreview').textContent = instruction;
      $('instructionPreview').hidden = false;
      if (copy) {
        await copyText(instruction);
        $('formStatus').textContent = '页面设置已保存并复制完整 Codex 指令。打开 Codex 粘贴执行即可，无需连接本机 Agent。';
      } else {
        $('formStatus').textContent = '指令已生成，请核对下方完整内容。';
      }
      $('instructionPreview').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } catch (error) { $('formStatus').textContent = error.message; }
  }
  async function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    if (!ok) throw new Error('复制失败，请从下方预览手动复制');
  }

  function exportConfig() {
    try {
      const editable = collectPersistentConfig();
      const config = {
        schema_version: '1.0',
        updated_at: savedConfig.updated_at || null,
        global_settings: editable.global_settings,
        global_negative_rules: editable.global_negative_rules,
        product_profiles: editable.product_profiles
      };
      const blob = new Blob([JSON.stringify(config, null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'amazon-ads-relaunch-settings.json';
      link.click();
      URL.revokeObjectURL(url);
      $('formStatus').textContent = '已导出页面设置备份。Campaign Registry 和执行记录由 Codex 在本机配置文件中维护，不包含在此设置备份中。';
    } catch (error) { $('formStatus').textContent = error.message; }
  }
  async function importConfig(file) {
    const incoming = JSON.parse(await file.text());
    if (!incoming || typeof incoming !== 'object' || !incoming.global_settings) throw new Error('配置文件格式不正确');
    const currentRegistry = savedConfig.campaign_registry || {};
    const currentHistory = savedConfig.execution_history || [];
    savedConfig = {
      ...defaultConfig(),
      ...incoming,
      global_settings: { ...defaultConfig().global_settings, ...(incoming.global_settings || {}) },
      global_negative_rules: incoming.global_negative_rules || defaultConfig().global_negative_rules,
      product_profiles: incoming.product_profiles || {},
      campaign_registry: Object.prototype.hasOwnProperty.call(incoming, 'campaign_registry')
        ? incoming.campaign_registry : currentRegistry,
      execution_history: Object.prototype.hasOwnProperty.call(incoming, 'execution_history')
        ? incoming.execution_history : currentHistory
    };
    pendingOverrideFields = new Set(['__all__']);
    renderConfig();
    await persistConfig(savedConfig, true, true);
    $('formStatus').textContent = '设置备份已导入并保存到当前浏览器；导入的页面设置会在下一次 Codex 指令中作为显式覆盖项。';
  }
  $('storeName').addEventListener('change', () => {
    const name = value('storeName');
    if (name) localStorage.setItem(STORE_NAME_KEY, name);
    else localStorage.removeItem(STORE_NAME_KEY);
  });
  $('asin').addEventListener('change', loadProfileForAsin);
  $('saveConfigBtn').addEventListener('click', async () => {
    try {
      const config = collectPersistentConfig();
      const asin = value('asin').toUpperCase();
      if (asin && !/^[A-Z0-9]{10}$/.test(asin)) throw new Error('ASIN 必须为10位字母数字');
      await persistConfig(config, false, true);
    } catch (error) { $('formStatus').textContent = error.message; }
  });
  $('previewBtn').addEventListener('click', () => runGenerate(false));
  $('adsForm').addEventListener('submit', event => { event.preventDefault(); runGenerate(true); });
  $('exportBtn').addEventListener('click', exportConfig);
  $('importBtn').addEventListener('click', () => $('fileImport').click());
  $('fileImport').addEventListener('change', event => {
    const file = event.target.files && event.target.files[0];
    if (file) importConfig(file).catch(error => { $('formStatus').textContent = error.message; });
    event.target.value = '';
  });

  const profileFieldIds = new Set([
    'productName', 'productShortName', 'productBudgetExact', 'productBudgetPhraseBroad',
    'productBudgetPhrase', 'productBudgetBroad', 'productBudgetAll', 'exactMin', 'exactMax',
    'phraseMin', 'phraseMax', 'broadMin', 'broadMax', 'profileExcludedCampaigns',
    'profileNegativeKeywords', 'profileNegativeAsins', 'targetAcos'
  ]);
  const configFieldIds = [
    'reportDays', 'duplicateDays', 'executionInterval', 'campaignLimit', 'campaignStructure',
    'biddingStrategy', 'exactCoeff', 'phraseCoeff', 'broadCoeff', 'minBid', 'maxBid',
    'defaultBid', 'budgetExact', 'budgetPhraseBroad', 'budgetPhrase', 'budgetBroad',
    'budgetAll', 'campaignCode', 'campaignPrefix', 'labelExact', 'labelPhrase',
    'labelBroad', 'labelPhraseBroad', 'groupNameExact', 'groupNamePhrase', 'groupNameBroad',
    'dateFormat', 'productName', 'productShortName', 'productBudgetExact',
    'productBudgetPhraseBroad', 'productBudgetPhrase', 'productBudgetBroad',
    'productBudgetAll', 'exactMin', 'exactMax', 'phraseMin', 'phraseMax', 'broadMin',
    'broadMax', 'profileExcludedCampaigns', 'profileNegativeKeywords',
    'profileNegativeAsins', 'targetAcos', 'globalNegativeKeywords', 'globalNegativeAsins'
  ];
  configFieldIds.forEach(id => {
    const node = $(id);
    if (!node) return;
    const markField = () => {
      configDirty = true;
      const asin = value('asin').toUpperCase();
      pendingOverrideFields.add(profileFieldIds.has(id) ? 'profile:' + asin + ':' + id : id);
    };
    node.addEventListener('input', markField);
    node.addEventListener('change', markField);
  });
  document.querySelectorAll('input[name="matchType"]').forEach(node => {
    node.addEventListener('change', () => { configDirty = true; pendingOverrideFields.add('matchTypes'); });
  });

  try {
    const draft = localStorage.getItem(DRAFT_KEY);
    if (draft) savedConfig = { ...defaultConfig(), ...JSON.parse(draft) };
    const savedOverrides = localStorage.getItem(OVERRIDES_KEY);
    if (savedOverrides) pendingOverrideFields = new Set(JSON.parse(savedOverrides));
    $('storeName').value = localStorage.getItem(STORE_NAME_KEY) || '';
  } catch (_) { /* ignore malformed local draft */ }
  renderConfig();
})();