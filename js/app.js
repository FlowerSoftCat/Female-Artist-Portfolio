/**
 * app.js — 主应用：路由、视图渲染、导航栏行为、回到顶部
 */
(function (global) {
  "use strict";

  const { Storage, Toast, Carousel, Lightbox, Search } = global;
  let config = Storage.getConfig();
  let data = Storage.getData();
  let currentView = "creators"; // 导航高亮

  /* ---------- 配置应用 ---------- */
  function applyConfig() {
    config = Storage.getConfig();
    document.getElementById("navTitle").textContent = config.site.title;
    document.getElementById("navSubtitle").textContent = config.site.subtitle;
    document.getElementById("navLogo").textContent = config.site.logo;
    document.title = `${config.site.title} · ${config.site.subtitle}`;
    const a = config.appearance || {};
    if (a.primaryColor) document.documentElement.style.setProperty("--primary", a.primaryColor);
    if (a.accentColor) document.documentElement.style.setProperty("--accent", a.accentColor);
    if (a.cardRadius) document.documentElement.style.setProperty("--radius", a.cardRadius + "px");
    Carousel.setInterval(a.carouselInterval || 4000);
    renderNavViews();
    renderNavSections();
  }

  /* ---------- 动态渲染导航视图（仅内置按钮） ---------- */
  function renderNavViews() {
    const container = document.getElementById("navViews");
    if (!container) return;
    const allViews = (config.nav && config.nav.views) || [];
    // 只渲染内置视图到导航栏
    const builtinViews = allViews.filter((v) => v.type === "builtin" || v.id === "creators" || v.id === "works" || v.id === "tags");
    const isAdmin = Storage.isAdmin();
    container.innerHTML = "";
    container.className = "nav-views" + (isAdmin ? " nav-views-admin" : "");

    builtinViews.forEach((v) => {
      const btn = document.createElement("button");
      btn.className = "nav-view-btn";
      btn.dataset.view = v.id;
      btn.dataset.label = v.label;
      if (v.id === currentView) btn.classList.add("active");

      const labelSpan = document.createElement("span");
      labelSpan.className = "nav-view-label";
      labelSpan.textContent = v.label;
      btn.appendChild(labelSpan);
      container.appendChild(btn);
    });
  }

  /* ---------- 拖拽排序板块（管理员模式）所需状态 ---------- */
  var draggedSectionViewId = null;

  /* ---------- 动态渲染自定义板块栏（导航栏下方独立行） ---------- */
  function renderNavSections() {
    const container = document.getElementById("navSections");
    if (!container) return;
    const allViews = (config.nav && config.nav.views) || [];
    // 只渲染自定义板块
    const customViews = allViews.filter((v) => v.type === "custom" && v.id !== "creators" && v.id !== "works" && v.id !== "tags");
    const isAdmin = Storage.isAdmin();

    if (!customViews.length && !isAdmin) {
      container.hidden = true;
      container.innerHTML = "";
      return;
    }

    container.hidden = false;
    container.innerHTML = "";

    customViews.forEach((v) => {
      const btn = document.createElement("button");
      btn.className = "nav-section-btn";
      btn.dataset.view = v.id;
      btn.dataset.label = v.label;
      if (v.id === currentView) btn.classList.add("active");

      const labelSpan = document.createElement("span");
      labelSpan.className = "nav-view-label";
      labelSpan.textContent = v.label;
      btn.appendChild(labelSpan);

      // 管理员模式下添加编辑/删除按钮 + 拖拽排序
      if (isAdmin) {
        btn.draggable = true;
        btn.classList.add("nav-section-sortable");

        const actions = document.createElement("span");
        actions.className = "nav-view-actions";

        const editBtn = document.createElement("span");
        editBtn.className = "nav-view-edit";
        editBtn.innerHTML = "✏️";
        editBtn.title = "重命名";
        editBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          e.preventDefault();
          renameNavView(v.id);
        });
        actions.appendChild(editBtn);

        const delBtn = document.createElement("span");
        delBtn.className = "nav-view-del";
        delBtn.innerHTML = "×";
        delBtn.title = "删除";
        delBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          e.preventDefault();
          deleteNavView(v.id);
        });
        actions.appendChild(delBtn);
        btn.appendChild(actions);

        // === 拖拽排序事件 ===
        btn.addEventListener("dragstart", function(e) {
          // 从编辑/删除按钮起始时不触发拖拽
          if (e.target.closest && e.target.closest(".nav-view-actions")) {
            e.preventDefault();
            return;
          }
          draggedSectionViewId = v.id;
          e.dataTransfer.effectAllowed = "move";
          try { e.dataTransfer.setData("text/plain", v.id); } catch (_) {}
          var btnRef = btn;
          setTimeout(function () { btnRef.classList.add("dragging"); }, 0);
        });

        btn.addEventListener("dragover", function(e) {
          if (!draggedSectionViewId || draggedSectionViewId === v.id) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
          // 清除其他按钮的落点高亮
          var siblings = container.querySelectorAll(".nav-section-btn");
          for (var si = 0; si < siblings.length; si++) {
            if (siblings[si] !== btn) siblings[si].classList.remove("drag-over-left", "drag-over-right");
          }
          var pos = getSectionDropPosition(e, btn);
          btn.classList.remove("drag-over-left", "drag-over-right");
          btn.classList.add("drag-over-" + pos);
        });

        btn.addEventListener("dragleave", function() {
          btn.classList.remove("drag-over-left", "drag-over-right");
        });

        btn.addEventListener("drop", function(e) {
          e.preventDefault();
          if (!draggedSectionViewId || draggedSectionViewId === v.id) return;
          var pos = getSectionDropPosition(e, btn);
          reorderNavViews(draggedSectionViewId, v.id, pos);
        });

        btn.addEventListener("dragend", function() {
          btn.classList.remove("dragging");
          draggedSectionViewId = null;
          var siblings = container.querySelectorAll(".nav-section-btn");
          for (var si = 0; si < siblings.length; si++) {
            siblings[si].classList.remove("drag-over-left", "drag-over-right");
          }
        });
      }

      container.appendChild(btn);
    });

    // 管理员模式下添加 "+" 按钮
    if (isAdmin) {
      const addBtn = document.createElement("button");
      addBtn.className = "nav-view-add";
      addBtn.innerHTML = "＋";
      addBtn.title = "新增板块";
      addBtn.addEventListener("click", addNavView);
      container.appendChild(addBtn);
    }
  }

  /* 获取板块拖拽落点位置（left=插到目标前，right=插到目标后） */
  function getSectionDropPosition(e, target) {
    var rect = target.getBoundingClientRect();
    var midX = rect.left + rect.width / 2;
    return e.clientX < midX ? "left" : "right";
  }

  /* 重新排序 nav.views 中的自定义板块并持久化 */
  function reorderNavViews(fromId, toId, position) {
    var cfg = Storage.getConfig();
    cfg.nav = cfg.nav || {};
    cfg.nav.views = cfg.nav.views || [];
    var views = cfg.nav.views;
    var fromIdx = -1, toIdx = -1;
    for (var i = 0; i < views.length; i++) {
      if (views[i].id === fromId) fromIdx = i;
      if (views[i].id === toId) toIdx = i;
    }
    if (fromIdx < 0 || toIdx < 0) return;
    var fromView = views.splice(fromIdx, 1)[0];
    if (fromIdx < toIdx) toIdx--;
    if (position === "right") toIdx++;
    views.splice(toIdx, 0, fromView);
    Storage.saveConfig(cfg);
    config = cfg;
    renderNavViews();
    renderNavSections();
    // 当前在首页时重新渲染以更新分组顺序
    if (currentView === "creators") {
      renderHome();
    }
    Toast.show("板块顺序已更新 ✅");
  }

  /* ---------- 管理员：新增/重命名/删除导航视图 ---------- */
  function addNavView() {
    const name = prompt("请输入新板块名称：");
    if (!name || !name.trim()) return;
    const label = name.trim();
    const cfg = Storage.getConfig();
    cfg.nav = cfg.nav || {};
    cfg.nav.views = cfg.nav.views || [];
    // 避免重名
    if (cfg.nav.views.some((v) => v.label === label)) {
      Toast.show("该板块名称已存在");
      return;
    }
    const id = "section_" + Date.now().toString(36);
    cfg.nav.views.push({ id, label, type: "custom" });
    Storage.saveConfig(cfg);
    config = cfg;
    renderNavViews();
    renderNavSections();
    Toast.show("板块「" + label + "」已添加 ✅");
  }

  function renameNavView(viewId) {
    const cfg = Storage.getConfig();
    const view = (cfg.nav.views || []).find((v) => v.id === viewId);
    if (!view) return;
    const name = prompt("请输入新名称：", view.label);
    if (!name || !name.trim() || name.trim() === view.label) return;
    const newLabel = name.trim();
    // 避免重名
    if ((cfg.nav.views || []).some((v) => v.id !== viewId && v.label === newLabel)) {
      Toast.show("该名称已存在");
      return;
    }
    const oldLabel = view.label;
    view.label = newLabel;
    Storage.saveConfig(cfg);
    config = cfg;
    // 同步更新数据中该分类的创作者
    const data = Storage.getData();
    data.creators.forEach((c) => { if (c.category === oldLabel) c.category = newLabel; });
    Storage.saveData(data);
    refreshData();
    renderNavViews();
    renderNavSections();
    Toast.show("已重命名为「" + newLabel + "」✅");
  }

  function deleteNavView(viewId) {
    const cfg = Storage.getConfig();
    const view = (cfg.nav.views || []).find((v) => v.id === viewId);
    if (!view) return;
    if (!confirm("确认删除板块「" + view.label + "」？该板块下的内容不会删除，会归为「全部演员」。")) return;
    cfg.nav.views = (cfg.nav.views || []).filter((v) => v.id !== viewId);
    Storage.saveConfig(cfg);
    config = cfg;
    // 该分类的创作者 category 清空
    const data = Storage.getData();
    data.creators.forEach((c) => { if (c.category === view.label) c.category = ""; });
    Storage.saveData(data);
    refreshData();
    renderNavViews();
    renderNavSections();
    if (currentView === viewId) navigate("#/");
    Toast.show("板块已删除");
  }

  function refreshData() {
    data = Storage.getData();
  }

  /* ---------- 工具：查找 ---------- */
  function findCreator(id) { return data.creators.find((c) => c.id === id); }
  function findWork(creatorId, workId) {
    const c = findCreator(creatorId);
    if (!c) return null;
    return { creator: c, work: (c.works || []).find((w) => w.id === workId) };
  }

// Find a work by its global ID across all creators
function findWorkById(workId) {
    for (const c of data.creators) {
        const w = (c.works || []).find((wk) => wk.id === workId);
        if (w) return { creator: c, work: w };
    }
    return null;
}

  /* ---------- 首页多轮播区域（收藏及作品）---------- */
  // 主轮播实例（用于收藏演员的居中大轮播）
  let homeFavInstance = null;

  function isFavorite(id) {
    const cfg = Storage.getConfig();
    const favs = (cfg.appearance && cfg.appearance.favoriteCreators) || [];
    return favs.indexOf(id) >= 0;
  }

  function toggleFavorite(id) {
    const cfg = Storage.getConfig(); // 取最新配置（含服务器同步的收藏）
    cfg.appearance = cfg.appearance || {};
    const favs = cfg.appearance.favoriteCreators || [];
    const idx = favs.indexOf(id);
    if (idx >= 0) favs.splice(idx, 1);
    else favs.push(id);
    cfg.appearance.favoriteCreators = favs;
    Storage.saveConfig(cfg); // 同步 localStorage + 服务器
  }

  // 将作品 ID 添加到首页侧轮播（优先填空槽，满槽时替换最后一个位置）
  function addWorkToSideCarousel(workId) {
    const cfg = Storage.getConfig();
    cfg.appearance = cfg.appearance || {};
    const mode = cfg.appearance.sideCarouselMode || "multiple";
    if (mode === "single") {
        cfg.appearance.sideCarouselWorks = [workId];
        Storage.saveConfig(cfg);
        return;
    }
    let arr = (cfg.appearance.sideCarouselWorks || []).slice(0, 4); // 最多4个
    // 若已存在则先移除（保证不重复）
    const idx = arr.indexOf(workId);
    if (idx >= 0) arr.splice(idx, 1);
    // 查找第一个空槽（null/undefined）
    const emptyIdx = arr.findIndex(function(v) { return !v; });
    if (emptyIdx >= 0 && arr.length < 4) {
      // 有空槽且有空间 → 填入空槽
      arr[emptyIdx] = workId;
    } else if (arr.length < 4) {
      // 无空槽但数组未满 → 追加到末尾
      arr.push(workId);
    } else {
      // 数组已满4个 → 替换最后一个位置，其他不变
      arr[3] = workId;
    }
    cfg.appearance.sideCarouselWorks = arr;
    Storage.saveConfig(cfg);
  }

// Helper to check if a work is already in side carousel
function isWorkInSideCarousel(workId) {
    const cfg = Storage.getConfig();
    const arr = (cfg.appearance && cfg.appearance.sideCarouselWorks) || [];
    return arr.includes(workId);
}

// Toggle work inclusion in side carousel (add or remove)
function toggleWorkInSideCarousel(workId) {
    const cfg = Storage.getConfig();
    cfg.appearance = cfg.appearance || {};
    let arr = (cfg.appearance.sideCarouselWorks || []).slice(0, 4);
    const idx = arr.indexOf(workId);
    if (idx >= 0) {
        // 已存在则移除（置为 null 保留槽位结构）
        arr.splice(idx, 1);
    } else {
        const mode = cfg.appearance.sideCarouselMode || "multiple";
        if (mode === "single") {
            arr = [workId];
        } else {
            // 查找第一个空槽
            const emptyIdx = arr.findIndex(function(v) { return !v; });
            if (emptyIdx >= 0 && arr.length < 4) {
              arr[emptyIdx] = workId;
            } else if (arr.length < 4) {
              arr.push(workId);
            } else {
              // 满4个：替换最后一个，其他不变
              arr[3] = workId;
            }
        }
    }
    cfg.appearance.sideCarouselWorks = arr;
    Storage.saveConfig(cfg);
}

  // 渲染/刷新首页的所有轮播（中间收藏轮播 + 四个作品轮播）
function buildHomeCarousels() {
  const cfg = Storage.getConfig();
  const favs = (cfg.appearance && cfg.appearance.favoriteCreators) || [];
  const sideWorkIds = (cfg.appearance && cfg.appearance.sideCarouselWorks) || [];

  // ==== 中间大轮播（收藏演员） ====
  const mainEl = document.getElementById("homeFavCarouselMain");
  if (mainEl) {
    if (homeFavInstance) { homeFavInstance.destroy(); homeFavInstance = null; }
    mainEl.innerHTML = "";
    const imgs = favs.map((id) => {
      const cr = findCreator(id);
      return cr && cr.previewImages && cr.previewImages[0] ? cr.previewImages[0] : null;
    }).filter(Boolean);
    if (imgs.length) {
      homeFavInstance = Carousel.create(mainEl, imgs, { colors: null, label: "收藏演员" });
      // 点击中间轮播新标签页打开演员详情页
      mainEl.addEventListener('click', (e) => {
        e.preventDefault();
        const activeSlide = mainEl.querySelector('.carousel-slide.active');
        if (!activeSlide) return;
        const slides = Array.from(mainEl.querySelectorAll('.carousel-slide'));
        const idx = slides.indexOf(activeSlide);
        const creatorId = favs[idx];
        if (creatorId) window.open('#/creator/' + creatorId, '_blank');
      });
    } else {
      mainEl.innerHTML = '<div class="home-fav-empty">点击演员卡片右下角的 ★ 选择你喜欢的演员，这里会轮播展示他们的大图</div>';
    }
  }

  // ==== 四个作品轮播（每个展示对应作品封面） ====
  const slots = ["homeFavCarouselLT", "homeFavCarouselLB", "homeFavCarouselRT", "homeFavCarouselRB"];
  slots.forEach((slotId, idx) => {
    const el = document.getElementById(slotId);
    if (!el) return;
    el.innerHTML = "";
    const workId = sideWorkIds[idx]; // 使用独立配置的侧轮播作品 ID
    if (!workId) {
      // 空位时显示提示
      const emptyCover = Carousel.makeCover(null, ["#667eea", "#764ba2"], "点击作品卡片 ★ 添加至首页");
      el.appendChild(emptyCover);
      return;
    }
    const found = findWorkById(workId);
    if (!found) {
      // 作品不存在时的占位
      const emptyCover = Carousel.makeCover(null, ["#ccc", "#eee"], "作品已删除");
      el.appendChild(emptyCover);
      return;
    }
    // 图片优先级：封面图片 → 第一张详情图片 → 渐变占位
    let workImg = null;
    if (found.work.coverImage) {
      workImg = Array.isArray(found.work.coverImage) ? found.work.coverImage[0] : found.work.coverImage;
    }
    if (!workImg && found.work.images && found.work.images.length > 0) {
      workImg = found.work.images[0];
    }
    const colors = found.work.coverColors || found.creator.coverColors || ["#667eea", "#764ba2"];
    const title = found.work.title || "作品";
    if (workImg) {
      Carousel.create(el, [workImg], { colors: colors, label: title });
    } else {
      // 无图片时用渐变背景 + 标题展示，保持卡片风格统一
      const cover = Carousel.makeCover(null, colors, title);
      el.appendChild(cover);
    }
    // 点击侧轮播新标签页打开作品详情页
    el.addEventListener('click', (e) => {
      e.preventDefault();
      if (found) window.open('#/creator/' + found.creator.id + '/work/' + found.work.id, '_blank');
    });
  });
}
  function allWorks() {
    const list = [];
    data.creators.forEach((c) => (c.works || []).forEach((w) => list.push({ work: w, creator: c })));
    return list;
  }

  /* ---------- 三围显示格式化 ---------- */
  function getCupFromBust(bust) {
    var b = parseInt(bust, 10);
    if (!b || b < 65) return "";
    if (b <= 74) return "A";
    if (b <= 77) return "B";
    if (b <= 81) return "C";
    if (b <= 85) return "D";
    if (b <= 89) return "E";
    if (b <= 93) return "F";
    return "G";
  }

  function formatMeasurementsDisplay(raw) {
    if (!raw) return "";
    var s = String(raw).trim();
    // 尝试 B/W/H 或中文标签模式提取
    var bMatch = s.match(/(?:[bB](?:ust)?\s*:?\s*|胸围?\s*:?)\s*(\d{2,3})\s*(?:[\(（]\s*([a-zA-Z]{1,2})\s*[\)）])?/);
    var wMatch = s.match(/(?:[wW](?:aist)?\s*:?\s*|腰围?\s*:?)\s*(\d{2,3})/);
    var hMatch = s.match(/(?:[hH](?:ips?)?\s*:?\s*|臀围?\s*:?)\s*(\d{2,3})/);

    var bust = null, cup = null, waist = null, hips = null;
    if (bMatch) { bust = bMatch[1]; if (bMatch[2]) cup = bMatch[2].toUpperCase(); }
    if (wMatch) waist = wMatch[1];
    if (hMatch) hips = hMatch[1];

    // 若 B/W/H 未命中，尝试纯数字按顺序解析
    if (!bust && !waist && !hips) {
      var cleaned = s
        .replace(/(?:[bB](?:ust)?|胸)围?\s*:?\s*/g, "")
        .replace(/(?:[wW](?:aist)?|腰)围?\s*:?\s*/g, "")
        .replace(/(?:[hH](?:ips?)?|臀)围?\s*:?\s*/g, "")
        .replace(/cm/gi, "")
        .trim();
      var cupMatch = cleaned.match(/[\(（]\s*([a-zA-Z]{1,2})\s*[\)）]/);
      if (cupMatch) { cup = cupMatch[1].toUpperCase(); cleaned = cleaned.replace(cupMatch[0], ""); }
      var parts = cleaned.split(/[\s\-,\/.xX*|、，]+/).filter(Boolean);
      var nums = [];
      for (var i = 0; i < parts.length; i++) {
        var cp = parts[i].match(/^(\d{2,3})\s*[\(（]\s*([a-zA-Z]{1,2})\s*[\)）]$/);
        if (cp && !cup) { nums.push(cp[1]); cup = cp[2].toUpperCase(); continue; }
        var m = parts[i].match(/^(\d{2,3})$/);
        if (m) nums.push(m[1]);
      }
      if (nums.length >= 3) { bust = nums[0]; waist = nums[1]; hips = nums[2]; }
    }

    // 用户未指定罩杯时，根据胸围数值自动推断
    if (bust && !cup) cup = getCupFromBust(bust);

    if (bust || waist || hips) {
      var outParts = [];
      if (bust) outParts.push("胸围 " + bust + (cup ? " (" + cup + ")" : "") + " cm");
      if (waist) outParts.push("腰围 " + waist + " cm");
      if (hips) outParts.push("臀围 " + hips + " cm");
      return outParts.join("  ·  ");
    }
    // 回退：直接显示原值
    return s;
  }

  /* ---------- 星座自动判断 ---------- */
  function getZodiac(birthday) {
    if (!birthday) return "";
    // 支持 YYYY-MM-DD / YYYY/M/D / YYYY年M月D日 等常见格式
    var s = String(birthday).trim();
    // 统一转为数字年月日
    var m = s.match(/(\d{4})[-\/年.]\s*(\d{1,2})[-\/月.]\s*(\d{1,2})\s*日?/);
    if (!m) return "";
    var month = parseInt(m[2], 10);
    var day = parseInt(m[3], 10);
    if (!month || !day || month > 12 || day > 31) return "";

    if ((month === 3 && day >= 21) || (month === 4 && day <= 19)) return "♈ 白羊座";
    if ((month === 4 && day >= 20) || (month === 5 && day <= 20)) return "♉ 金牛座";
    if ((month === 5 && day >= 21) || (month === 6 && day <= 21)) return "♊ 双子座";
    if ((month === 6 && day >= 22) || (month === 7 && day <= 22)) return "♋ 巨蟹座";
    if ((month === 7 && day >= 23) || (month === 8 && day <= 22)) return "♌ 狮子座";
    if ((month === 8 && day >= 23) || (month === 9 && day <= 22)) return "♍ 处女座";
    if ((month === 9 && day >= 23) || (month === 10 && day <= 23)) return "♎ 天秤座";
    if ((month === 10 && day >= 24) || (month === 11 && day <= 22)) return "♏ 天蝎座";
    if ((month === 11 && day >= 23) || (month === 12 && day <= 21)) return "♐ 射手座";
    if ((month === 12 && day >= 22) || (month === 1 && day <= 19)) return "♑ 摩羯座";
    if ((month === 1 && day >= 20) || (month === 2 && day <= 18)) return "♒ 水瓶座";
    if ((month === 2 && day >= 19) || (month === 3 && day <= 20)) return "♓ 双鱼座";
    return "";
  }

  /* ---------- 渐变占位工具 ---------- */
  function gradientStyle(colors) {
    const cs = (colors && colors.length) ? colors : ["#bbb", "#ddd"];
    return cs.length > 1 ? `linear-gradient(135deg, ${cs.join(", ")})` : cs[0];
  }

  /* ---------- 路由 ---------- */
  function route() {
    // 每次路由前强制刷新数据，确保 data 与 Storage 缓存同步
    refreshData();
    Carousel.destroyAll();
    const hash = location.hash.replace(/^#/, "") || "/";
    const parts = hash.split("/").filter(Boolean);

    // 根据路由设置 currentView，仅更新高亮不重建按钮
    if (hash === "/" || parts.length === 0) {
      currentView = "creators";
    } else if (parts[0] === "works") {
      currentView = "works";
    } else if (parts[0] === "tags") {
      currentView = "tags";
    } else if (parts[0] === "section" && parts.length === 2) {
      currentView = decodeURIComponent(parts[1]);
    } else {
      currentView = null;
    }
    setActiveView();

    if (hash === "/" || parts.length === 0) {
      renderHome();
    } else if (parts[0] === "creator" && parts.length === 2) {
      renderCreatorDetail(parts[1]);
    } else if (parts[0] === "creator" && parts.length === 4 && parts[2] === "work") {
      renderWorkDetail(parts[1], parts[3]);
    } else if (parts[0] === "works") {
      renderAllWorks();
    } else if (parts[0] === "tags") {
      renderTagsOverview();
    } else if (parts[0] === "tag" && parts.length === 2) {
      renderTagFilter(decodeURIComponent(parts[1]));
    } else if (parts[0] === "section" && parts.length === 2) {
      renderSectionView(decodeURIComponent(parts[1]));
    } else {
      renderHome();
    }
    window.scrollTo(0, 0);
  }

  function navigate(hash) {
    if (location.hash === hash) route();
    else location.hash = hash;
  }

  /* ---------- 面包屑 ---------- */
  function renderBreadcrumb(trail) {
    const bc = document.getElementById("breadcrumb");
    if (!trail || !trail.length) { bc.style.display = "none"; return; }
    bc.style.display = "flex";
    bc.innerHTML = trail.map((t, i) => {
      if (i === trail.length - 1) return `<span class="breadcrumb-current">${t.label}</span>`;
      return `<a href="${t.href}">${t.label}</a><span class="breadcrumb-sep">/</span>`;
    }).join("");
  }

  /* ---------- 视图：首页（全部演员） ---------- */
  function renderHome() {
    renderBreadcrumb([]);
    var main = document.getElementById("main");
    var empty = document.getElementById("emptyState");

    if (!data.creators.length) {
      main.innerHTML = "";
      empty.hidden = false;
      document.getElementById("emptyHint").textContent = "管理员可以点击下方 + 添加新演员";
      return;
    }
    empty.hidden = true;

    // 收集所有标签
    var allTags = collectAllTags();

    var tagBtnsHtml = '<button class="tag-bar-chip active" data-tag="all">全部标签</button>';
    for (var ti = 0; ti < allTags.length; ti++) {
      tagBtnsHtml += '<button class="tag-bar-chip" data-tag="' + escapeHtml(allTags[ti].name) + '">' +
        escapeHtml(allTags[ti].name) + '<span class="tag-bar-count">' + allTags[ti].count + '</span></button>';
    }

    main.innerHTML =
      '<div class="view-header">' +
        '<div class="admin-add-bar"><button class="btn btn-primary" id="addCreatorBtn">＋ 添加演员</button></div>' +
        '<div class="tag-filter-section">' +
          '<span class="tag-filter-label">🏷️ 标签筛选</span>' +
          '<div class="tag-bar" id="tagBar">' + tagBtnsHtml + '</div>' +
        '</div>' +
      '</div>';

    // 插入首页多轮播布局
    var homeAreaDiv = document.createElement("div");
    homeAreaDiv.className = "home-fav-area";
    homeAreaDiv.innerHTML =
      '<div class="home-fav-column left">' +
        '<div class="home-fav-carousel mini" id="homeFavCarouselLT"></div>' +
        '<div class="home-fav-carousel mini" id="homeFavCarouselLB"></div>' +
      '</div>' +
      '<div class="home-fav-carousel main" id="homeFavCarouselMain"></div>' +
      '<div class="home-fav-column right">' +
        '<div class="home-fav-carousel mini" id="homeFavCarouselRT"></div>' +
        '<div class="home-fav-carousel mini" id="homeFavCarouselRB"></div>' +
      '</div>';
    var viewHeader = main.querySelector(".view-header");
    if (viewHeader) {
      main.insertBefore(homeAreaDiv, viewHeader);
    }

    try { buildHomeCarousels(); console.log("[DIAG] Step A: buildHomeCarousels done, creators=" + data.creators.length); } catch(carErr) { console.error("[DIAG] buildHomeCarouselfs ERROR:", carErr); alert("轮播渲染出错: " + (carErr&&carErr.message?carErr.message:carErr)); }

    // ====== 按 category 分组渲染演员 ======
    try {
    (function() {
      // Step 1: 分组
      var groups = {};
      for (var ci = 0; ci < data.creators.length; ci++) {
        var cr = data.creators[ci];
        var ck = (cr.category && String(cr.category).trim()) ? String(cr.category).trim() : "\u5176\u4ED6";
        if (!groups[ck]) groups[ck] = [];
        groups[ck].push(cr);
      }

      // Step 2: 排序分组键
      var navOrder = [];
      try {
        var cfg = Storage.getConfig();
        if (cfg && cfg.nav && cfg.nav.views) {
          for (var vi = 0; vi < cfg.nav.views.length; vi++) {
            if (cfg.nav.views[vi].type === "custom") navOrder.push(cfg.nav.views[vi].label);
          }
        }
      } catch(e) { /* ignore */ }

      var catKeys = [];
      for (var k in groups) { if (groups.hasOwnProperty(k)) catKeys.push(k); }
      catKeys.sort(function(a, b) {
        var ai = navOrder.indexOf(a), bi = navOrder.indexOf(b);
        if (ai >= 0 && bi >= 0) return ai - bi;
        if (ai >= 0) return -1;
        if (bi >= 0) return 1;
        return a > b ? 1 : -1;
      });

      console.log("[DIAG] Step B: grouped, keys=" + JSON.stringify(catKeys));

      // Step 3: 创建 DOM
      var sectionsContainer = document.createElement("div");
      sectionsContainer.className = "category-sections";

      for (var ki = 0; ki < catKeys.length; ki++) {
        var catName = catKeys[ki];
        var list = groups[catName];
        console.log("[DIAG] Step C" + ki + ": rendering section '" + catName + "' with " + list.length + " creators");

        // safe id: replace non-alphanumeric/CJK chars
        var safeId = "";
        for (var si = 0; si < catName.length; si++) {
          var ch = catName.charAt(si);
          if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || (ch >= '0' && ch <= '9') ||
              (ch >= '\u4e00' && ch <= '\u9fff')) {
            safeId += ch;
          } else {
            safeId += "-";
          }
        }
        safeId = safeId.replace(/-+/g, "-").replace(/^-|-$/g, "") || "uncat";
        var gridId = "grid-" + safeId;

        var sec = document.createElement("div");
        sec.className = "category-section";
        sec.innerHTML =
          '<div class="category-header">' +
            '<span class="category-name">' + escapeHtml(catName) + '</span>' +
            '<span class="category-count">' + list.length + ' \u4EBA</span>' +
          '</div>' +
          '<div class="card-grid" id="' + gridId + '"></div>';
        sectionsContainer.appendChild(sec);
      }

      // 【关键修复】先挂载到 DOM，再渲染卡片（否则 getElementById 找不到元素）
      console.log("[DIAG] Step D: appending sectionsContainer to main (sections=" + catKeys.length + ")");
      main.appendChild(sectionsContainer);

      // 现在所有 grid 都在 DOM 中了，逐个渲染演员卡片
      for (var ri = 0; ri < catKeys.length; ri++) {
        var rName = catKeys[ri];
        var rList = groups[rName];
        var rSafeId = "";
        for (var rsi = 0; rsi < rName.length; rsi++) {
          var rch = rName.charAt(rsi);
          if ((rch >= 'a' && rch <= 'z') || (rch >= 'A' && rch <= 'Z') || (rch >= '0' && rch <= '9') ||
              (rch >= '\u4e00' && rch <= '\u9fff')) { rSafeId += rch; } else { rSafeId += "-"; }
        }
        rSafeId = rSafeId.replace(/-+/g, "-").replace(/^-|-$/g, "") || "uncat";
        console.log("[DIAG] Step E" + ri + ": renderCreatorCards('grid-" + rSafeId + "', " + rList.length + ")");
        renderCreatorCards("grid-" + rSafeId, rList);
      }
      console.log("[DIAG] Step F: all groups rendered");

      // Step 4: 列数切换（统一控制所有网格）
      var allGrids = sectionsContainer.querySelectorAll(".card-grid");
      if (allGrids && allGrids.length > 0) {
        var gCtrl = document.createElement("div");
        gCtrl.className = "grid-controls";
        gCtrl.innerHTML =
          '<label>\u5217\u6570\uFF1A</label><div class="grid-switch">' +
            '<div class="grid-option" data-cols="4"><div class="grid-icon grid-icon-4"><div class="grid-dot"></div><div class="grid-dot"></div><div class="grid-dot"></div><div class="grid-dot"></div></div></div>' +
            '<div class="grid-option" data-cols="5"><div class="grid-icon grid-icon-5"><div class="grid-dot"></div><div class="grid-dot"></div><div class="grid-dot"></div><div class="grid-dot"></div><div class="grid-dot"></div></div></div>' +
            '<div class="grid-option" data-cols="6"><div class="grid-icon grid-icon-6"><div class="grid-dot"></div><div class="grid-dot"></div><div class="grid-dot"></div><div class="grid-dot"></div><div class="grid-dot"></div><div class="grid-dot"></div></div></div>' +
          '</div>';
        // 【关键修复】insertBefore 的 referenceNode 必须是 parent 的直接子节点。
        // .card-grid 嵌套在 .category-section 里，不是 sectionsContainer 的直接子节点，
        // 所以用第一个 .category-section 作为参考点（它是 sectionsContainer 的直接子节点）。
        var firstSection = sectionsContainer.querySelector(".category-section");
        if (firstSection) {
          sectionsContainer.insertBefore(gCtrl, firstSection);
        } else {
          sectionsContainer.appendChild(gCtrl);
        }

        var sw = gCtrl.querySelector(".grid-switch");
        if (sw) {
          var opts = sw.querySelectorAll(".grid-option");
          var doSetCols = function(colsVal) {
            for (var gi = 0; gi < allGrids.length; gi++) {
              var g = allGrids[gi];
              g.classList.remove("grid-4","grid-5","grid-6");
              g.classList.add("grid-" + colsVal);
            }
            for (var oi = 0; oi < opts.length; oi++) {
              opts[oi].classList.toggle("active", opts[oi].dataset.cols === String(colsVal));
            }
          };
          for (var oi2 = 0; oi2 < opts.length; oi2++) {
            (function(o){ o.addEventListener("click", function(){
              var cols = parseInt(o.dataset.cols, 10);
              doSetCols(cols);
              // 持久化列数偏好
              var ccfg = Storage.getConfig();
              ccfg.appearance = ccfg.appearance || {};
              ccfg.appearance.workGridCols = cols;
              Storage.saveConfig(ccfg);
            }); })(opts[oi2]);
          }
          // 优先恢复用户上次选择的列数，无记录时自动根据人数选择
          var savedCols = (config.appearance && config.appearance.workGridCols) || null;
          if (savedCols) {
            doSetCols(savedCols);
          } else {
            var maxCount = 0;
            for (var mi = 0; mi < catKeys.length; mi++) {
              if (groups[catKeys[mi]].length > maxCount) maxCount = groups[catKeys[mi]].length;
            }
            doSetCols(maxCount <= 6 ? 6 : 5);
          }
        }
      }
    })();
    } catch(分组错误) {
      console.error("[DIAG] 分组渲染异常:", 分组错误);
      alert("分组渲染出错: " + (分组错误 && 分组错误.message ? 分组错误.message : 分组错误));
    }

    // 标签筛选绑定
    var tagBarEl = document.getElementById("tagBar");
    if (tagBarEl) {
      tagBarEl.addEventListener("click", function(e) {
        var btn = e.target.closest ? e.target.closest(".tag-bar-chip") : null;
        if (!btn) return;
        var tg = btn.dataset.tag;
        if (tg === "all") { navigate("#/tags"); return; }
        navigate("#/tag/" + encodeURIComponent(tg));
      });
    }

    var addBtn = document.getElementById("addCreatorBtn");
    if (addBtn) addBtn.addEventListener("click", function() { global.Admin.openEditor("creator"); });
  }

  /* ---------- 收集所有标签 ---------- */
  function collectAllTags() {
    const tagMap = {};
    data.creators.forEach((c) => {
      (c.tags || []).forEach((t) => { tagMap[t] = (tagMap[t] || 0) + 1; });
      (c.works || []).forEach((w) => {
        (w.tags || []).forEach((t) => { tagMap[t] = (tagMap[t] || 0) + 1; });
      });
    });
    return Object.entries(tagMap)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);
  }

  /* ---------- 视图：标签总览页 ---------- */
  function renderTagsOverview() {
    renderBreadcrumb([{ label: "全部标签", href: "#/tags" }]);
    const main = document.getElementById("main");
    const empty = document.getElementById("emptyState");
    const tags = collectAllTags();

    if (!tags.length) {
      main.innerHTML = "";
      empty.hidden = false;
      document.getElementById("emptyHint").textContent = "还没有任何标签";
      return;
    }
    empty.hidden = true;

    const tagColors = [
      ["#ff6b35", "#ffb347"], ["#667eea", "#764ba2"], ["#f093fb", "#f5576c"],
      ["#4facfe", "#00f2fe"], ["#43e97b", "#38f9d7"], ["#fa709a", "#fee140"],
      ["#a8edea", "#fed6e3"], ["#ff9a9e", "#fecfef"], ["#30cfd0", "#330867"],
      ["#f6d365", "#fda085"], ["#84fab0", "#8fd3f4"], ["#a18cd1", "#fbc2eb"]
    ];

    main.innerHTML = `
      <div class="view-header">
        <h1 class="view-title">🏷️ 全部标签</h1>
        <p class="view-subtitle">共 ${tags.length} 个标签 · 点击任意标签查看相关作品</p>
      </div>
      <div class="tags-grid" id="tagsGrid"></div>`;

    const grid = document.getElementById("tagsGrid");
    tags.forEach((t, i) => {
      const colors = tagColors[i % tagColors.length];
      const el = document.createElement("a");
      el.className = "tag-module";
      el.href = "#/tag/" + encodeURIComponent(t.name);
      el.style.setProperty("--tag-c1", colors[0]);
      el.style.setProperty("--tag-c2", colors[1]);
      el.style.animationDelay = (i * 0.05) + "s";
      el.innerHTML = `
        <span class="tag-module-name">${escapeHtml(t.name)}</span>
        <span class="tag-module-count">${t.count}</span>`;
      grid.appendChild(el);
    });
  }

  /* ---------- 视图：按标签筛选 ---------- */
  function renderTagFilter(tagName) {
    currentView = null;
    setActiveView(null);
    renderBreadcrumb([{ label: "全部标签", href: "#/tags" }, { label: tagName }]);
    const main = document.getElementById("main");
    const empty = document.getElementById("emptyState");

    // 找出包含该标签的创作者和作品
    const matchedCreators = data.creators.filter((c) => (c.tags || []).includes(tagName));
    const matchedWorks = [];
    allWorks().forEach(({ work, creator }) => {
      if ((work.tags || []).includes(tagName) || (creator.tags || []).includes(tagName)) {
        matchedWorks.push({ work, creator });
      }
    });

    if (!matchedCreators.length && !matchedWorks.length) {
      main.innerHTML = "";
      empty.hidden = false;
      document.getElementById("emptyHint").textContent = "没有找到标签「" + tagName + "」相关内容";
      return;
    }
    empty.hidden = true;

    main.innerHTML = `
      <div class="view-header">
        <h1 class="view-title">🏷️ ${escapeHtml(tagName)}</h1>
        <p class="view-subtitle">${matchedWorks.length} 部作品 · ${matchedCreators.length} 位演员</p>
      </div>
      ${matchedWorks.length ? `
        <h2 class="section-title">相关作品</h2>
        <div class="card-grid card-grid-works" id="tagWorksGrid"></div>
      ` : ""}
      ${matchedCreators.length ? `
        <h2 class="section-title">相关演员</h2>
        <div class="card-grid" id="tagCreatorsGrid"></div>
      ` : ""}`;

    if (matchedWorks.length) {
      const wg = document.getElementById("tagWorksGrid");
      matchedWorks.forEach(({ work, creator }) => wg.appendChild(buildWorkCard(work, creator)));
    }
    if (matchedCreators.length) {
      const cg = document.getElementById("tagCreatorsGrid");
      matchedCreators.forEach((c) => cg.appendChild(buildCreatorCard(c)));
    }
  }

  /* ---------- 视图：自定义板块（按分类筛选） ---------- */
  function renderSectionView(sectionId) {
    const cfg = Storage.getConfig();
    const view = (cfg.nav.views || []).find((v) => v.id === sectionId);
    if (!view) { renderHome(); return; }
    renderBreadcrumb([{ label: view.label }]);
    const main = document.getElementById("main");
    const empty = document.getElementById("emptyState");

    const matched = data.creators.filter((c) => c.category === view.label);

    if (!matched.length) {
      main.innerHTML = "";
      empty.hidden = false;
      document.getElementById("emptyHint").textContent = "板块「" + view.label + "」下还没有演员";
      return;
    }
    empty.hidden = true;

    main.innerHTML = `
      <div class="view-header">
        <h1 class="view-title">${escapeHtml(view.label)}</h1>
        <p class="view-subtitle">共 ${matched.length} 位演员</p>
        <div class="admin-add-bar">
          <button class="btn btn-primary" id="addCreatorBtnSection">＋ 添加演员</button>
        </div>
      </div>
      <div class="card-grid" id="sectionGrid"></div>`;

    renderCreatorCards("sectionGrid", matched);

    const addBtn = document.getElementById("addCreatorBtnSection");
    if (addBtn) addBtn.addEventListener("click", () => global.Admin.openEditor("creator", null, view.label));
  }

  function renderCreatorCards(targetId, creators) {
    const grid = document.getElementById(targetId);
    grid.innerHTML = "";
    creators.forEach((c) => {
      const card = buildCreatorCard(c);
      if (Storage.isAdmin()) {
        card.setAttribute("data-creator-id", c.id);
        card.draggable = true;
      }
      grid.appendChild(card);
    });
    if (Storage.isAdmin()) grid.appendChild(buildAddCard("作者", () => global.Admin.openEditor("creator")));
    // 管理员模式：启用拖拽排序
    if (Storage.isAdmin()) initCreatorSort(grid);
  }

  /* ---------- 演员拖拽排序（管理员模式） ---------- */
  function initCreatorSort(grid) {
    grid.classList.add("sortable");
    let dragSrc = null;   // 被拖动的卡片元素

    grid.addEventListener("dragstart", function (e) {
      const card = e.target.closest(".card[data-creator-id]");
      if (!card || card.classList.contains("add-card")) return;
      // 阻止 <a> 标签的默认链接拖拽行为（不阻止事件本身，只阻止默认）
      e.dataTransfer.setData("text/plain", card.dataset.creatorId);
      // 用透明像素替代浏览器默认的链接文字/URL 拖拽图
      var emptyImg = new Image();
      emptyImg.src = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
      try { e.dataTransfer.setDragImage(emptyImg, 0, 0); } catch(_) {}
      e.dataTransfer.effectAllowed = "move";
      dragSrc = card;
      requestAnimationFrame(function () {
        if (dragSrc) dragSrc.classList.add("dragging");
      });
    });

    grid.addEventListener("dragover", function (e) {
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = "move";
    });

    grid.addEventListener("dragenter", function (e) {
      const card = e.target.closest(".card[data-creator-id]");
      if (!card || !dragSrc || card === dragSrc || card.classList.contains("add-card")) return;
      card.classList.add("drag-over");
    });

    grid.addEventListener("dragleave", function (e) {
      const card = e.target.closest(".card[data-creator-id]");
      if (card) card.classList.remove("drag-over");
    });

    grid.addEventListener("drop", function (e) {
      e.preventDefault();
      const dropCard = e.target.closest(".card[data-creator-id]");
      if (!dropCard || !dragSrc || dropCard === dragSrc || dropCard.classList.contains("add-card")) {
        cleanup(); return;
      }
      const srcId = dragSrc.dataset.creatorId;
      const dstId = dropCard.dataset.creatorId;
      const creators = data.creators;
      const srcIdx = creators.findIndex(function (c) { return c.id === srcId; });
      const dstIdx = creators.findIndex(function (c) { return c.id === dstId; });
      if (srcIdx < 0 || dstIdx < 0) { cleanup(); return; }

      // 跨分组拖拽：同步更新 category 字段
      var moved = creators.splice(srcIdx, 1)[0];
      var srcGrid = dragSrc.closest(".card-grid");
      var dstGrid = dropCard.closest(".card-grid");
      if (srcGrid && dstGrid && srcGrid !== dstGrid) {
        // 从目标网格所在的 section header 读取新板块名
        var dstSection = dstGrid.closest(".category-section");
        if (dstSection) {
          var newCat = dstSection.querySelector(".category-name");
          if (newCat) moved.category = newCat.textContent.trim();
        }
      }
      creators.splice(dstIdx, 0, moved);
      Storage.saveData(data);
      renderHome();
      cleanup();
    });

    grid.addEventListener("dragend", function (e) {
      cleanup();
    });

    function cleanup() {
      if (dragSrc) { dragSrc.classList.remove("dragging"); dragSrc = null; }
      grid.querySelectorAll(".card.drag-over").forEach(function (c) { c.classList.remove("drag-over"); });
    }
  }

  /* ---------- 作品拖拽排序（演员详情页） ---------- */
  function initWorkSort(grid, creatorId) {
    grid.classList.add("sortable");
    let dragSrc = null;

    grid.addEventListener("dragstart", function (e) {
      const card = e.target.closest(".card[data-work-id]");
      if (!card || card.classList.contains("add-card")) return;
      e.dataTransfer.setData("text/plain", card.dataset.workId);
      // 透明拖拽图，避免 <a> 默认链接拖拽
      var emptyImg = new Image();
      emptyImg.src = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
      try { e.dataTransfer.setDragImage(emptyImg, 0, 0); } catch(_) {}
      e.dataTransfer.effectAllowed = "move";
      dragSrc = card;
      requestAnimationFrame(function () {
        if (dragSrc) dragSrc.classList.add("dragging");
      });
    });

    grid.addEventListener("dragover", function (e) {
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = "move";
    });

    grid.addEventListener("dragenter", function (e) {
      const card = e.target.closest(".card[data-work-id]");
      if (!card || !dragSrc || card === dragSrc || card.classList.contains("add-card")) return;
      card.classList.add("drag-over");
    });

    grid.addEventListener("dragleave", function (e) {
      const card = e.target.closest(".card[data-work-id]");
      if (card) card.classList.remove("drag-over");
    });

    grid.addEventListener("drop", function (e) {
      e.preventDefault();
      const dropCard = e.target.closest(".card[data-work-id]");
      if (!dropCard || !dragSrc || dropCard === dragSrc || dropCard.classList.contains("add-card")) {
        cleanup(); return;
      }
      const srcId = dragSrc.dataset.workId;
      const dstId = dropCard.dataset.workId;
      const creator = data.creators.find((c) => c.id === creatorId);
      if (!creator || !creator.works) { cleanup(); return; }
      const works = creator.works;
      const srcIdx = works.findIndex((w) => w.id === srcId);
      const dstIdx = works.findIndex((w) => w.id === dstId);
      if (srcIdx < 0 || dstIdx < 0) { cleanup(); return; }

      // 重新排列 works 数组
      const moved = works.splice(srcIdx, 1)[0];
      works.splice(dstIdx, 0, moved);
      Storage.saveData(data);
      // 重新渲染当前演员详情页（不自动排序模式）
      renderCreatorDetail(creatorId);
      cleanup();
    });

    grid.addEventListener("dragend", function () {
      cleanup();
    });

    function cleanup() {
      if (dragSrc) { dragSrc.classList.remove("dragging"); dragSrc = null; }
      grid.querySelectorAll(".card.drag-over").forEach(function (c) { c.classList.remove("drag-over"); });
    }
  }

  function buildCreatorCard(c) {
    const card = document.createElement("a");
    card.className = "card";
    card.href = "#/creator/" + c.id;

    const media = document.createElement("div");
    media.className = "card-media";
    media.appendChild(makeBadge(c.category));
    if (c.platform) media.appendChild(makePlatformBadge(c.platform));
    if (Storage.isAdmin()) media.appendChild(makeEditBar(() => global.Admin.openEditor("creator", c)));

    // 收藏切换按钮（管理员可挑选首页轮播演员）
    if (Storage.isAdmin()) {
      const favBtn = document.createElement("button");
      favBtn.type = "button";
      favBtn.className = "fav-toggle" + (isFavorite(c.id) ? " active" : "");
      favBtn.setAttribute("aria-label", "收藏演员");
      favBtn.title = isFavorite(c.id) ? "取消收藏" : "设为收藏（显示在首页轮播）";
      favBtn.textContent = "★";
      favBtn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        toggleFavorite(c.id);
        const on = isFavorite(c.id);
        favBtn.classList.toggle("active", on);
        favBtn.title = on ? "取消收藏" : "设为收藏（显示在首页轮播）";
        buildHomeCarousels();
      });
      media.appendChild(favBtn);
    }

    const imgs = (c.previewImages && c.previewImages.length) ? c.previewImages : [null];
    Carousel.create(media, imgs, { colors: c.coverColors, label: c.name });

    const body = document.createElement("div");
    body.className = "card-body";
    body.innerHTML = `
      <div class="card-title">${escapeHtml(c.name)}</div>
      <div class="card-sub">${escapeHtml(c.alias || c.category || "")}${c.platform ? " · " + escapeHtml(c.platform) : ""} · ${(c.works || []).length} 部作品</div>
      ${(c.tags || []).slice(0, 3).map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join("")}`;
    // 管理员模式下卡片点击进入编辑而非跳转（保留跳转，编辑用按钮）
    card.appendChild(media);
    card.appendChild(body);
    return card;
  }

  /* ---------- 视图：所有作品（按演员分组） ---------- */
  function renderAllWorks() {
    renderBreadcrumb([{ label: "所有作品", href: "#/works" }]);
    const main = document.getElementById("main");
    const empty = document.getElementById("emptyState");
    const works = allWorks();

    if (!works.length) {
      main.innerHTML = "";
      empty.hidden = false;
      document.getElementById("emptyHint").textContent = "还没有任何作品";
      return;
    }
    empty.hidden = true;

    // 只展示有作品的演员，按 data.creators 顺序
    const creatorsWithWorks = data.creators.filter((c) => (c.works || []).length > 0);

    main.innerHTML = `
      <div class="view-header">
        <h1 class="view-title">所有作品</h1>
        <p class="view-subtitle">共 ${works.length} 部作品 · ${creatorsWithWorks.length} 位演员</p>
        <div class="admin-add-bar"><button class="btn btn-primary" id="addWorkBtnAll">＋ 添加作品</button></div>
      </div>
      <div class="grid-controls">
        <label>列数：</label>
        <div class="grid-switch">
          <div class="grid-option" data-cols="4" title="4 列">
            <div class="grid-icon grid-icon-4"><span class="grid-dot"></span><span class="grid-dot"></span><span class="grid-dot"></span><span class="grid-dot"></span></div>
          </div>
          <div class="grid-option" data-cols="5" title="5 列">
            <div class="grid-icon grid-icon-5">
              <span class="grid-dot"></span><span class="grid-dot"></span><span class="grid-dot"></span><span class="grid-dot"></span><span class="grid-dot"></span>
            </div>
          </div>
          <div class="grid-option" data-cols="6" title="6 列">
            <div class="grid-icon grid-icon-6">
              <span class="grid-dot"></span><span class="grid-dot"></span><span class="grid-dot"></span><span class="grid-dot"></span><span class="grid-dot"></span><span class="grid-dot"></span>
            </div>
          </div>
        </div>
      </div>
      <div class="category-sections" id="allWorksSections"></div>`;

    const sectionsContainer = document.getElementById("allWorksSections");

    creatorsWithWorks.forEach((c) => {
      const section = document.createElement("div");
      section.className = "category-section";
      section.innerHTML = `
        <div class="category-header">
          <span class="category-name">${escapeHtml(c.name)}</span>
          <span class="category-count">${(c.works || []).length} 部</span>
        </div>
        <div class="card-grid card-grid-works grid-5 works-grid"></div>`;
      sectionsContainer.appendChild(section);

      const grid = section.querySelector(".works-grid");
      // 排序策略：与演员详情页一致——全部有序号才按序号排序，否则保留原顺序
      const rawWorks = c.works || [];
      const allHaveNumPrefix = rawWorks.length > 0 && rawWorks.every((w) => /^\s*\d+/.test((w.title || "").trim()));
      let sortedWorks;
      if (allHaveNumPrefix) {
        sortedWorks = rawWorks.slice().sort((a, b) => {
          const numA = (a.title || "").trim().match(/^(\d+)/);
          const numB = (b.title || "").trim().match(/^(\d+)/);
          if (numA && numB) return parseInt(numA[1], 10) - parseInt(numB[1], 10);
          return 0;
        });
      } else {
        sortedWorks = rawWorks.slice();
      }
      sortedWorks.forEach((w) => grid.appendChild(buildWorkCard(w, c)));
    });

    // 列数切换：应用到所有分组网格
    const grids = document.querySelectorAll(".works-grid");
    const gridSwitch = document.querySelector(".grid-switch");
    if (gridSwitch) {
      const options = gridSwitch.querySelectorAll(".grid-option");
      const setCols = (cols) => {
        grids.forEach((g) => {
          g.classList.remove("grid-4", "grid-5", "grid-6");
          g.classList.add(`grid-${cols}`);
        });
        options.forEach((o) => o.classList.toggle("active", o.dataset.cols === String(cols)));
      };
      options.forEach((o) => o.addEventListener("click", () => setCols(o.dataset.cols)));
      setCols(5);
    }

    const addBtn = document.getElementById("addWorkBtnAll");
    if (addBtn) addBtn.addEventListener("click", () => global.Admin.openEditor("work"));
  }

  function buildWorkCard(work, creator, sortable) {
    const card = document.createElement("a");
    card.className = "card";
    card.href = `#/creator/${creator.id}/work/${work.id}`;
    // 仅在演员详情页且管理员模式下标记作品 ID 用于拖拽排序
    if (sortable && Storage.isAdmin()) {
      card.dataset.workId = work.id;
      card.draggable = true;
    }
    const media = document.createElement("div");
    media.className = "card-media card-media-works";
    media.appendChild(makeBadge(creator.name));
    if (work.isGif) media.appendChild(makeGifBadge());
    if (Storage.isAdmin()) {
        media.appendChild(makeEditBar(() => global.Admin.openEditor("work", { work, creator })));
        // Add button to include this work in the homepage side carousel
        const starBtn = document.createElement("button");
        starBtn.type = "button";
        starBtn.className = "fav-toggle" + (isWorkInSideCarousel(work.id) ? " active" : "");
        starBtn.title = isWorkInSideCarousel(work.id) ? "已加入首页轮播，点击移除" : "添加到首页轮播";
        starBtn.textContent = "★";
        starBtn.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            toggleWorkInSideCarousel(work.id);
            const on = isWorkInSideCarousel(work.id);
            starBtn.classList.toggle("active", on);
            starBtn.title = on ? "已加入首页轮播，点击移除" : "添加到首页轮播";
            buildHomeCarousels();
        });
        media.appendChild(starBtn);
    }

    // 只使用封面图片进行展示；若未设置封面，则不显示任何图片
    const coverImg = work.coverImage ? (Array.isArray(work.coverImage) ? work.coverImage[0] : work.coverImage) : null;
    const imgs = coverImg ? [coverImg] : [];
    Carousel.create(media, imgs, { colors: work.coverColors, label: work.title });

    const body = document.createElement("div");
    body.className = "card-body";
    body.innerHTML = `
      <div class="card-title">${escapeHtml(work.title)}</div>
      <div class="card-sub">${escapeHtml(creator.name)} · ${escapeHtml(work.date || "")}</div>
      ${(work.tags || []).slice(0, 3).map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join("")}`;
    card.appendChild(media);
    card.appendChild(body);
    return card;
  }

  /* ---------- 视图：作者详情 ---------- */
  function renderCreatorDetail(id) {
    setActiveView(null);
    const c = findCreator(id);
    const main = document.getElementById("main");
    const empty = document.getElementById("emptyState");
    if (!c) {
      main.innerHTML = "";
      empty.hidden = false;
      document.getElementById("emptyHint").textContent = "该作者不存在";
      renderBreadcrumb([{ label: "首页", href: "#/" }, { label: "未找到" }]);
      return;
    }
    empty.hidden = true;
    renderBreadcrumb([{ label: "首页", href: "#/" }, { label: c.name, href: "#/creator/" + c.id }]);

    const avatarColors = c.coverColors || ["#bbb", "#ddd"];
    main.innerHTML = `
      <div class="detail-header">
        <div class="detail-avatar" id="creatorDetailAvatar"></div>
        <div class="detail-info">
          <h1>${escapeHtml(c.name)} ${Storage.isAdmin() ? `<button class="admin-mini-btn" id="editCreatorBtn" title="编辑">✏️</button>` : ""}</h1>
          <div class="detail-alias">${escapeHtml(c.alias || "")}${c.alias ? " · " : ""}${escapeHtml(c.category || "")}${c.platform ? " · " + escapeHtml(c.platform) : ""}</div>
          <p class="detail-desc">${escapeHtml(c.description || "")}</p>
          <div class="detail-stats">
            ${c.birthday ? `<div class="stat-item">出生: ${escapeHtml(c.birthday)} · ${getZodiac(c.birthday)}</div>` : ""}
            ${c.height ? `<div class="stat-item">身高: ${escapeHtml(c.height)} cm</div>` : ""}
            ${c.measurements ? `<div class="stat-item">三围: ${escapeHtml(formatMeasurementsDisplay(c.measurements))}</div>` : ""}
            ${c.fansLocal ? `<div class="stat-item">粉丝: ${escapeHtml(c.fansLocal)} 万</div>` : ""}
            ${c.fansGlobal ? `<div class="stat-item">全球粉丝: ${escapeHtml(c.fansGlobal)} 万</div>` : ""}
            ${c.workCount ? `<div class="stat-item">作品数量: ${escapeHtml(c.workCount)}</div>` : ""}
          </div>
          ${c.location ? `<div class="detail-location">${escapeHtml(c.location)}</div>` : ''}
          <div class="detail-tags">${(c.tags || []).map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join("")}</div>
        </div>
      </div>
      <h2 class="section-title">作品集 · ${(c.works || []).length}</h2>
      <div class="grid-controls">
        <label>列数：</label>
        <div class="grid-switch">
          <div class="grid-option" data-cols="4" title="4 列">
            <div class="grid-icon grid-icon-4"><span class="grid-dot"></span><span class="grid-dot"></span><span class="grid-dot"></span><span class="grid-dot"></span></div>
          </div>
          <div class="grid-option" data-cols="5" title="5 列">
            <div class="grid-icon grid-icon-5">
              <span class="grid-dot"></span><span class="grid-dot"></span><span class="grid-dot"></span><span class="grid-dot"></span><span class="grid-dot"></span>
            </div>
          </div>
          <div class="grid-option" data-cols="6" title="6 列">
            <div class="grid-icon grid-icon-6">
              <span class="grid-dot"></span><span class="grid-dot"></span><span class="grid-dot"></span><span class="grid-dot"></span><span class="grid-dot"></span><span class="grid-dot"></span>
            </div>
          </div>
        </div>
      </div>
      <div class="admin-add-bar"><button class="btn btn-primary" id="addWorkBtn">＋ 为该作者添加作品</button></div>
      <div class="card-grid card-grid-works grid-5" id="creatorWorksGrid"></div>`;

    // 设置作者头像：优先显示第一张预览图，无图时用渐变色
    // 作者头像仅使用 creator.previewImages，绝不采用作品封面或其他图片
    var avatarEl = document.getElementById("creatorDetailAvatar");
    if (c.previewImages && c.previewImages.length) {
      // 有预览图则展示（可多张轮播）
      Carousel.create(avatarEl, c.previewImages, { colors: avatarColors, label: c.name });
    } else {
      // 没有预览图时使用渐变占位，绝不回退到作品封面
      avatarEl.style.background = gradientStyle(avatarColors);
    }

  // preview management UI moved to edit screen (admin) // 已在管理员编辑界面实现预览图批量管理，首页详情页不再显示此功能。

    const grid = document.getElementById("creatorWorksGrid");
    const gridSwitch = document.querySelector(".grid-switch");
    if (gridSwitch) {
      const options = gridSwitch.querySelectorAll(".grid-option");
      const setCols = (cols) => {
        grid.classList.remove("grid-4","grid-5","grid-6");
        grid.classList.add(`grid-${cols}`);
        options.forEach(o => o.classList.toggle("active", o.dataset.cols === String(cols)));
      };
      options.forEach(o => {
        o.addEventListener("click", () => {
          var cols = parseInt(o.dataset.cols, 10);
          setCols(cols);
          // 持久化列数偏好
          var ccfg = Storage.getConfig();
          ccfg.appearance = ccfg.appearance || {};
          ccfg.appearance.workGridCols = cols;
          Storage.saveConfig(ccfg);
        });
      });
      // 恢复上次选择的列数，无记录时默认 5 列
      var savedCols = (config.appearance && config.appearance.workGridCols) || 5;
      setCols(savedCols);
    }
    // 排序策略：若所有作品标题都以数字序号开头，按序号自动排序；
    // 否则保留数组原顺序（管理员可手动拖拽调整）
    const rawWorks = c.works || [];
    const allHaveNumPrefix = rawWorks.length > 0 && rawWorks.every((w) => /^\s*\d+/.test((w.title || "").trim()));
    let sortedWorks;
    if (allHaveNumPrefix) {
      sortedWorks = rawWorks.slice().sort((a, b) => {
        const titleA = (a.title || "").trim();
        const titleB = (b.title || "").trim();
        const numA = titleA.match(/^(\d+)/);
        const numB = titleB.match(/^(\d+)/);
        if (numA && numB) return parseInt(numA[1], 10) - parseInt(numB[1], 10);
        if (numA) return -1;
        if (numB) return 1;
        return 0;
      });
    } else {
      sortedWorks = rawWorks.slice();
    }
    sortedWorks.forEach((w) => grid.appendChild(buildWorkCard(w, c, !allHaveNumPrefix)));

    if (Storage.isAdmin()) grid.appendChild(buildAddCard("作品", () => global.Admin.openEditor("work", { creatorId: c.id })));

    // 管理员模式且未按序号自动排序时，启用拖拽手动排序
    if (Storage.isAdmin() && !allHaveNumPrefix) initWorkSort(grid, c.id);

    const editBtn = document.getElementById("editCreatorBtn");
    if (editBtn) editBtn.addEventListener("click", () => global.Admin.openEditor("creator", c));
    const addWorkBtn = document.getElementById("addWorkBtn");
    if (addWorkBtn) addWorkBtn.addEventListener("click", () => global.Admin.openEditor("work", { creatorId: c.id }));

  }

  /* ---------- 视图：作品详情 ---------- */
  function renderWorkDetail(creatorId, workId) {
    setActiveView(null);
    const { creator, work } = findWork(creatorId, workId) || {};
    const main = document.getElementById("main");
    const empty = document.getElementById("emptyState");
    if (!work) {
      main.innerHTML = "";
      empty.hidden = false;
      document.getElementById("emptyHint").textContent = "该作品不存在";
      renderBreadcrumb([{ label: "首页", href: "#/" }, { label: "未找到" }]);
      return;
    }
    empty.hidden = true;
    renderBreadcrumb([
      { label: "首页", href: "#/" },
      { label: creator.name, href: "#/creator/" + creator.id },
      { label: work.title, href: location.hash }
    ]);

    main.innerHTML = `
      <div class="work-detail">
        <div class="work-detail-header">
          <h1>${escapeHtml(work.title)} ${Storage.isAdmin() ? `<button class="admin-mini-btn" id="editWorkBtn" title="编辑">✏️</button>` : ""}<button class="admin-mini-btn" id="openFolderBtn" title="打开资源所在位置">📂</button></h1>
          <div class="detail-alias">${escapeHtml(creator.name)} · ${escapeHtml(work.date || "")} ${work.isGif ? "· GIF" : ""}</div>
        </div>
        <div class="work-cover" id="workCover"></div>
        <div class="work-desc-full">${escapeHtml(work.description || "暂无描述")}</div>
        <div class="detail-tags">${(work.tags || []).map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join("")}</div>
        <div class="grid-controls">
          <label>列数：</label>
          <div class="grid-switch">
            <div class="grid-option" data-cols="1" title="1 列"><div class="grid-icon grid-icon-1"><div class="grid-dot"></div></div></div>
            <div class="grid-option" data-cols="2" title="2 列"><div class="grid-icon grid-icon-2"><div class="grid-dot"></div><div class="grid-dot"></div></div></div>
            <div class="grid-option" data-cols="3" title="3 列"><div class="grid-icon grid-icon-3"><div class="grid-dot"></div><div class="grid-dot"></div><div class="grid-dot"></div></div></div>
          </div>
        </div>
        <div class="work-gallery" id="workGallery"></div>
        <div class="work-meta">
          <span>📅 ${escapeHtml(work.date || "未知")}</span>
          <span>👤 ${escapeHtml(creator.name)}</span>
          ${work.isGif ? '<span>🎞️ 含动图</span>' : ""}
        </div>
      </div>`;

    const workCoverEl = document.getElementById("workCover");
    // 只使用封面图片进行展示；若未设置封面，则不显示封面
    const coverUrl = Array.isArray(work.coverImage) ? work.coverImage[0] : work.coverImage;
    if (coverUrl) {
      workCoverEl.appendChild(Carousel.makeCover(coverUrl, work.coverColors, work.title));
    }
    const gallery = document.getElementById("workGallery");
    const rawImgs = (work.images && work.images.length) ? work.images : [null];
    // 按文件名排序（从 URL 中提取最后一段作为文件名）
    const imgs = rawImgs.map((url) => {
      if (!url) return { url: null, sortKey: "" };
      var fileName = url.split("/").pop().toLowerCase();
      return { url, sortKey: fileName };
    }).sort((a, b) => a.sortKey.localeCompare(b.sortKey, undefined, { numeric: true, sensitivity: "base" }))
      .map((d) => d.url);
    const lbItems = imgs.map((img) => ({ url: img, colors: work.coverColors, isGif: work.isGif }));
    imgs.forEach((img, i) => {
      const thumb = document.createElement("div");
      thumb.className = "gallery-thumb";
      thumb.appendChild(Carousel.makeCover(img, work.coverColors, work.title));
      if (work.isGif) thumb.appendChild(makeGifBadge());
      thumb.addEventListener("click", () => Lightbox.open(lbItems, i));
      gallery.appendChild(thumb);
    });

    // 设置图片画廊列数切换（持久化）
    const galleryEl = document.getElementById("workGallery");
    const gridSwitch = document.querySelector(".grid-switch");
    if (gridSwitch && galleryEl) {
      const options = gridSwitch.querySelectorAll(".grid-option");
      const setCols = (cols) => {
        galleryEl.classList.remove("gallery-cols-1","gallery-cols-2","gallery-cols-3");
        galleryEl.classList.add(`gallery-cols-${cols}`);
        options.forEach(o => o.classList.toggle("active", o.dataset.cols === String(cols)));
        // 持久化列数偏好
        const cfg = Storage.getConfig();
        cfg.appearance = cfg.appearance || {};
        cfg.appearance.workDetailCols = cols;
        Storage.saveConfig(cfg);
      };
      options.forEach(o => o.addEventListener("click", () => setCols(o.dataset.cols)));
      const savedCols = (config.appearance && config.appearance.workDetailCols) || 1;
      setCols(savedCols);
    }
    const editBtn = document.getElementById("editWorkBtn");
    if (editBtn) editBtn.addEventListener("click", () => global.Admin.openEditor("work", { work, creator }));
    // 打开资源所在位置按钮：获取项目根路径并复制到剪贴板
    const openBtn = document.getElementById("openFolderBtn");
    if (openBtn) {
      openBtn.addEventListener('click', async () => {
        const workPath = FileStore.getWorkDirPath(creator.category, creator.name, work.title);
        try {
          // 从服务器获取项目根路径（动态，不硬编码）
          var resp = await fetch("/api/images-root");
          var info = await resp.json();
          var localFolderPath = info.images + "/" + workPath;
          localFolderPath = localFolderPath.replace(/\//g, "\\"); // Windows 反斜杠
          await navigator.clipboard.writeText(localFolderPath);
          Toast.show(`已复制本地路径到剪贴板：${localFolderPath}`);
        } catch (e) {
          // 回退：用已知的相对结构拼接
          var fallbackPath = workPath;
          try { await navigator.clipboard.writeText(fallbackPath); } catch (e2) {}
          Toast.show(`资源路径：${fallbackPath}`);
        }
      });
    }
  }

  /* ---------- 管理员添加卡片占位 ---------- */
  function buildAddCard(label, onClick) {
    const card = document.createElement("button");
    card.className = "admin-add-card";
    card.innerHTML = `<span class="plus">＋</span><span>添加${escapeHtml(label)}</span>`;
    card.addEventListener("click", onClick);
    return card;
  }

  function makeBadge(text) {
    if (!text) return document.createElement("span");
    const b = document.createElement("span");
    b.className = "card-badge";
    b.textContent = text;
    return b;
  }
  function makePlatformBadge(text) {
    const b = document.createElement("span");
    b.className = "card-badge card-badge-platform";
    b.textContent = text;
    return b;
  }
  function makeGifBadge() {
    const b = document.createElement("span");
    b.className = "card-badge gif-badge";
    b.textContent = "GIF";
    return b;
  }
  function makeEditBar(onEdit) {
    const bar = document.createElement("div");
    bar.className = "admin-edit-bar";
    const edit = document.createElement("button");
    edit.className = "admin-mini-btn";
    edit.textContent = "✏️";
    edit.title = "编辑";
    edit.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); onEdit(); });
    bar.appendChild(edit);
    return bar;
  }

  function setActiveView(view) {
    if (view === null) {
      document.querySelectorAll(".nav-view-btn, .nav-section-btn").forEach((b) => b.classList.remove("active"));
      return;
    }
    if (view) currentView = view;
    document.querySelectorAll(".nav-view-btn, .nav-section-btn").forEach((b) =>
      b.classList.toggle("active", b.dataset.view === currentView)
    );
  }

  function escapeHtml(s) {
    if (s == null) return "";
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  /* ---------- 导航栏 & 回到顶部 ---------- */
  function initNavBehavior() {
    const navbar = document.getElementById("navbar");
    const backTop = document.getElementById("backToTop");

    window.addEventListener("scroll", () => {
      navbar.classList.toggle("scrolled", window.scrollY > 8);
      backTop.classList.toggle("show", window.scrollY > 400);
    }, { passive: true });

    backTop.addEventListener("click", () => {
      window.scrollTo({ top: 0, behavior: "smooth" });
      Toast.show("小火煎带你飞回顶部！🚀");
    });

    // 视图按钮 — 直接同步路由，不依赖异步 hashchange
    document.getElementById("navViews").addEventListener("click", (e) => {
      const btn = e.target.closest(".nav-view-btn");
      if (!btn) return;
      const view = btn.dataset.view;
      // 内置视图按 id 判断，不用 type（type 可能在配置存储中丢失）
      if (view === "creators") location.hash = "#/";
      else if (view === "works") location.hash = "#/works";
      else if (view === "tags") location.hash = "#/tags";
      else location.hash = "#/section/" + encodeURIComponent(view);
      route();
    });

    // 自定义板块按钮
    document.getElementById("navSections").addEventListener("click", (e) => {
      const btn = e.target.closest(".nav-section-btn");
      if (!btn) return;
      const view = btn.dataset.view;
      location.hash = "#/section/" + encodeURIComponent(view);
      route();
    });

    // Logo 回首页
    document.querySelector(".nav-logo").addEventListener("click", (e) => {
      e.preventDefault();
      if (Storage.isAdmin() && e.target.closest("#navTitle")) {
        global.Admin.openSettings();
        return;
      }
      navigate("#/");
    });

    // 管理员按钮
    document.getElementById("adminToggleBtn").addEventListener("click", () => global.Admin.toggle());
  }

  /* ---------- 公共重新渲染 ---------- */
  function rerender() {
    refreshData();
    applyConfig();
    route();
  }

  /* ---------- 启动 ---------- */
  async function boot() {
    // 加载数据（服务端优先，自动迁移 localStorage 到服务器）
    if (global.Storage && global.Storage.init) {
      try { await global.Storage.init(); } catch (e) { console.warn("Storage init error:", e); }
    }
    // ★ 关键：init 完成后必须刷新模块级 data 变量
    refreshData();
    // 初始化本地图片存储
    if (global.FileStore) {
      try { await global.FileStore.init(); } catch (e) { console.warn("FileStore init error:", e); }
    }
    applyConfig();
    Lightbox.init();
    Search.init(navigate);
    initNavBehavior();
    // 全局委托：根据设置决定是否在新标签页打开链接（默认新标签页）
    document.addEventListener("click", function (e) {
      var link = e.target.closest('a[href^="#/"]');
      if (!link) return;
      // 面包屑内的链接在当前标签页导航（不新开）
      if (link.closest("#breadcrumb")) return;
      const cfg = Storage.getConfig();
      const openInNewTab = cfg.appearance && cfg.appearance.openInNewTab !== false;
      e.preventDefault();
      if (openInNewTab) {
        window.open(link.getAttribute("href"), "_blank");
      } else {
        // 在当前标签页进行导航
        location.hash = link.getAttribute("href");
        route();
      }
    });
    global.Admin.init({ rerender, navigate, escapeHtml });
    window.addEventListener("hashchange", route);
    route();
  }

  // 暴露
  global.App = { rerender, navigate, refreshData, applyConfig, escapeHtml, findCreator, allWorks };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})(window);
// 【2026-07-20】实现打开链接新标签页切换、Enter 键保存、列数图标恢复与美化、全局链接点击拦截逻辑更新
