/**
 * defaults.js — 内置默认配置与默认数据（前端唯一数据源）
 * 
 * 此文件是前端的唯一默认数据来源，storage.js 直接引用 window.YG_DEFAULTS。
 * config/config.json 中的 admin.passwordHash 供 server.js 做 API 认证，
 * 两者的 passwordHash 必须保持一致。
 */
window.YG_DEFAULTS = {
  // 配置版本号：每次修改默认值时递增，用于自动失效浏览器旧缓存
  configVersion: 2,
  config: {
    site: {
      title: "⚙️ 未配置站点（默认）",
      subtitle: "请以管理员身份登录后修改站点信息",
      logo: "🌐",
      description: "【默认配置】这是一个全新的个人站点模板。登录后可在设置面板中自定义站点标题、副标题、Logo 和简介。"
    },
    nav: {
      views: [
        { id: "creators", label: "全部演员", type: "builtin" },
        { id: "works", label: "所有作品", type: "builtin" },
        { id: "tags", label: "全部标签", type: "builtin" }
      ],
      sectionHint: "选择所属板块（不选则默认归为「全部演员」）"
    },
    admin: {
      passwordHash: "8c6976e5b5410415bde908bd4dee15dfb167a9c873fc4bb8a81f6f2ab448a918",
      hint: "默认密码：admin（登录后请在设置中修改）"
    },
    appearance: {
      primaryColor: "#ff6b35",
      accentColor: "#ffb347",
      cardRadius: 16,
      carouselInterval: 4000,
      sideCarouselMode: "multiple",
      sideCarouselWorks: []
    },
    storage: { version: 1, dataKey: "yg_data", configKey: "yg_config" }
  },
  // 空数据模板：部署到 Cloudflare / 新站点时页面初始为空。
  // 管理员首次登录后通过编辑功能添加真实作者和作品即可。
  // 旧有真实数据通过 remoteDataUrl（config.json）或 localStorage 加载。
  data: {
    version: 1,
    creators: []
  }
};
