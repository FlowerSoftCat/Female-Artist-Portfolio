/**
 * admin.js — 管理员模式：登录、CRUD、设置、导入导出、本地图片管理
 * 进入管理员模式后，可在网页上对作者、作品及站点配置进行增删改查，
 * 图片通过 FileStore (HTTP API) 存储在服务器 assets/images/ 目录下，按 作者名/作品名 分文件夹管理。
 */
(function (global) {
  "use strict";

  const { Storage, Toast, App, FileStore } = global;
  let ctx = {}; // { rerender, navigate, escapeHtml }
  let currentEdit = null; // { type, entity, creatorId? }

  /* ---------- 初始化 ---------- */
  function init(appCtx) {
    ctx = appCtx;
    const btn = document.getElementById("adminToggleBtn");
    btn.addEventListener("click", toggle);

    // 弹窗关闭（设置面板关闭时自动保存配置）
    document.querySelectorAll(".modal").forEach((m) => {
      m.querySelectorAll("[data-close]").forEach((el) =>
        el.addEventListener("click", () => {
          if (m.id === "settingsModal" && Storage.isAdmin()) {
            autoSaveSettingsOnClose();
          }
          m.hidden = true;
        })
      );
    });

    // 登录
    document.getElementById("loginSubmit").addEventListener("click", doLogin);
    document.getElementById("loginPassword").addEventListener("keydown", (e) => {
      if (e.key === "Enter") doLogin();
    });

    // 编辑保存 / 删除
    document.getElementById("editSave").addEventListener("click", saveEdit);
    document.getElementById("editDelete").addEventListener("click", deleteEdit);

    // 编辑表单按 Enter 触发保存（排除文本输入框，允许 file/color/checkbox 等）
    var editForm = document.getElementById("editForm");
    if (editForm) {
      editForm.addEventListener("keydown", function(e) {
        // 仅拦截文本类输入框中的回车，file/color/select 等按回车 = 保存
        var isTextInput = e.target.matches("textarea, input[type='text'], input[type='number'], input[type='url'], input[type='email'], input[type='password'], input[type='search'], input[type='tel']");
        if (e.key === "Enter" && !isTextInput) {
          e.preventDefault();
          saveEdit();
        }
      });
    }

    // 设置
    document.getElementById("settingsExport").addEventListener("click", exportData);
    document.getElementById("settingsImport").addEventListener("click", importData);

    // 确认弹窗
    document.getElementById("confirmOk").addEventListener("click", () => {
      document.getElementById("confirmModal").hidden = true;
      if (confirmCb) { confirmCb(); confirmCb = null; }
    });

    // 恢复会话
    if (Storage.isAdmin()) enterAdminMode(false);
  }

  /* ---------- 登录 / 登出切换 ---------- */
  function toggle() {
    if (Storage.isAdmin()) {
      openSettings();
    } else {
      openLogin();
    }
  }

  function openLogin() {
    const cfg = Storage.getConfig();
    document.getElementById("loginHint").textContent = cfg.admin.hint || "请输入管理员密码";
    document.getElementById("loginPassword").value = "";
    document.getElementById("loginModal").hidden = false;
    setTimeout(() => document.getElementById("loginPassword").focus(), 50);
  }

  async function doLogin() {
    const pwd = document.getElementById("loginPassword").value;
    const ok = await Storage.verifyPassword(pwd);
    if (ok) {
      Storage.setAdmin(true);
      document.getElementById("loginModal").hidden = true;
      enterAdminMode(true);
    } else {
      Toast.show("密码错误，请重试 ❌");
      const inp = document.getElementById("loginPassword");
      inp.value = "";
      inp.focus();
    }
  }

  function enterAdminMode(announce) {
    document.body.classList.add("admin-mode");
    document.getElementById("adminToggleBtn").classList.add("active");
    if (!document.querySelector(".admin-banner")) {
      const banner = document.createElement("div");
      banner.className = "admin-banner";
      banner.innerHTML = `
        <span class="admin-banner-text">🛡️ 管理员模式 · 可直接增删改查所有内容</span>
        <span class="admin-banner-actions">
          <button class="admin-banner-btn" id="adminSettingsLink" title="站点设置">⚙️ 设置</button>
          <button class="admin-banner-btn admin-banner-logout" id="adminLogoutLink" title="退出管理员">🚪 退出</button>
        </span>`;
      document.body.insertBefore(banner, document.body.firstChild);
      document.getElementById("adminSettingsLink").addEventListener("click", openSettings);
      document.getElementById("adminLogoutLink").addEventListener("click", logout);
    }
    ctx.rerender();
    if (announce) Toast.show("欢迎回来，管理员 ✨");
  }

  function logout() {
    // 退出前保存配置到服务器
    Storage.saveConfig(Storage.getConfig());
    Storage.setAdmin(false);
    document.body.classList.remove("admin-mode");
    document.getElementById("adminToggleBtn").classList.remove("active");
    const banner = document.querySelector(".admin-banner");
    if (banner) banner.remove();
    ctx.rerender();
    Toast.show("已退出管理员模式 · 配置已保存");
  }

  /* ---------- 编辑器：打开 ---------- */
  function openEditor(type, payload, defaultCategory) {
    if (!Storage.isAdmin()) { openLogin(); return; }
    currentEdit = parsePayload(type, payload, defaultCategory);
    document.getElementById("editModalTitle").textContent = currentEdit.isNew
      ? (type === "creator" ? "添加演员" : "添加作品")
      : (type === "creator" ? "编辑演员" : "编辑作品");
    document.getElementById("editDelete").hidden = currentEdit.isNew;
    document.getElementById("editForm").innerHTML = "";
    document.getElementById("editForm").appendChild(
      type === "creator" ? buildCreatorForm(currentEdit.entity) : buildWorkForm(currentEdit.entity)
    );
    document.getElementById("editModal").hidden = false;
  }

  function parsePayload(type, payload, defaultCategory) {
    if (type === "creator") {
      if (payload) return { type, isNew: false, entity: deepClone(payload) };
      var c = blankCreator();
      if (defaultCategory) c.category = defaultCategory;
      return { type, isNew: true, entity: c };
    } else {
      if (payload && payload.work) {
        return { type, isNew: false, entity: deepClone(payload.work), creatorId: payload.creator.id };
      }
      if (payload && payload.creatorId) {
        return { type, isNew: true, entity: blankWork(), creatorId: payload.creatorId };
      }
      return { type, isNew: true, entity: blankWork(), creatorId: null };
    }
  }

  function blankCreator() {
    return {
      id: Storage.genId("c"), name: "", alias: "", category: "",
      platform: "", description: "", tags: [], coverColors: ["#ff6b35", "#ffb347"],
      previewImages: [], works: [], birthday: "", height: "", measurements: "", workCount: "", fansLocal: "", fansGlobal: ""
    };
  }
  function blankWork() {
    return {
    id: Storage.genId("w"), title: "", description: "", date: todayStr(),
    tags: [], coverColors: ["#667eea", "#764ba2"], images: [], coverImage: "", isGif: false
    };
  }
  function todayStr() { return new Date().toISOString().slice(0, 10); }
  function deepClone(o) { return JSON.parse(JSON.stringify(o)); }

  /* ---------- 表单：作者 ---------- */
  function buildCreatorForm(c) {
    const wrap = document.createDocumentFragment();
    wrap.appendChild(field("text", "name", "名称", c.name, true));
    wrap.appendChild(row2(
      field("text", "alias", "别名", c.alias),
      sectionField("category", "所属板块", c.category)
    ));
    wrap.appendChild(field("text", "platform", "活跃平台", c.platform, false, "如 B站 / 微博 / Twitter / OnlyFans"));
    wrap.appendChild(field("textarea", "description", "简介", c.description));
    wrap.appendChild(tagField("tags", "标签", c.tags));
    wrap.appendChild(birthdayField(c.birthday));
    wrap.appendChild(field("text", "height", "身高 (cm)", c.height));
    wrap.appendChild(measurementsField(c.measurements));
    wrap.appendChild(row2(
      field("text", "fansLocal", "粉丝 (万)", c.fansLocal),
      field("text", "fansGlobal", "全球粉丝 (万)", c.fansGlobal)
    ));
    wrap.appendChild(field("text", "workCount", "作品数量", c.workCount));
    wrap.appendChild(colorField("coverColors", "封面渐变色", c.coverColors, "无图片时用渐变作为封面预览"));
    // 存储路径：板块/作者名（三级目录）
    var path = FileStore.getCreatorDirPath(c.category, c.name || c.id);
    wrap.appendChild(imagePickerField("previewImages", "预览图（本地图片，可多张，可不选）", c.previewImages, path, "点击「选择图片」从本地选取，可重命名后保存"));
    return wrap;
  }

  /* ---------- 表单：作品 ---------- */
  function buildWorkForm(w) {
    const wrap = document.createDocumentFragment();
    const creators = Storage.getData().creators;
    const creator = creators.find((c) => c.id === currentEdit.creatorId);
    // 作者选择：已知 creatorId 时只读显示当前演员，否则才显示下拉框
    const sel = document.createElement("div");
    sel.className = "form-field";
    if (currentEdit.creatorId) {
      // 只读模式：显示当前演员名 + hidden input
      sel.innerHTML = `<label>所属作者</label><div class="creator-readonly">${ctx.escapeHtml(creator ? creator.name : "(未知)")}</div>`;
      const hidden = document.createElement("input");
      hidden.type = "hidden";
      hidden.id = "f_creatorId";
      hidden.value = currentEdit.creatorId;
      sel.appendChild(hidden);
    } else {
      // 选择模式：从"所有作品"页进入的新建
      sel.innerHTML = `<label>所属作者 <span class="req">*</span></label>`;
      const select = document.createElement("select");
      select.id = "f_creatorId";
      select.required = true;
      select.innerHTML = creators.map((c) =>
        `<option value="${c.id}" ${c.id === currentEdit.creatorId ? "selected" : ""}>${ctx.escapeHtml(c.name)}</option>`
      ).join("");
      sel.appendChild(select);
    }
    wrap.appendChild(sel);

    wrap.appendChild(field("text", "title", "作品标题", w.title, true));
    wrap.appendChild(row2(
      field("date", "date", "日期", w.date),
      checkboxField("isGif", "标记为 GIF 动图", w.isGif)
    ));
    // 默认使用所属作者的板块
    wrap.appendChild(sectionField("section", "所属板块", w.section || (creator ? creator.category : "")));
    wrap.appendChild(field("textarea", "description", "作品描述", w.description));
    wrap.appendChild(tagField("tags", "标签", w.tags));
    wrap.appendChild(colorField("coverColors", "封面渐变色", w.coverColors, "无图片时用渐变作为封面预览"));
    // 存储路径：板块/作者名/作品名（三级目录）
    var creatorName = creator ? creator.name : "";
    var creatorCat = creator ? creator.category : "";
    var path = FileStore.getWorkDirPath(creatorCat, creatorName, w.title || w.id);
    // 封面图片使用独立的子文件夹
    var coverPath = path + "/cover";
    // w.coverImage 为字符串或数组，统一转为数组供 picker 使用
    const coverVals = w.coverImage ? (Array.isArray(w.coverImage) ? w.coverImage : [w.coverImage]) : [];
    wrap.appendChild(imagePickerField("coverImage", "封面图片（单张）", coverVals, coverPath, "选择作品封面图片，可单独上传"));
    // 作品详情图片选择（多张）
    wrap.appendChild(imagePickerField("images", "作品图片（本地图片，可多张）", w.images, path, "点击「选择图片」从本地选取，可重命名后保存到作品文件夹"));
    return wrap;
  }

  /* ---------- 表单字段构造器 ---------- */
  function field(type, name, label, value, required, hint) {
    const div = document.createElement("div");
    div.className = "form-field";
    const val = value == null ? "" : ctx.escapeHtml(String(value));
    div.innerHTML = `<label>${label}${required ? ' <span class="req">*</span>' : ""}</label>`;
    if (type === "textarea") {
      div.innerHTML += `<textarea data-field="${name}">${ctx.escapeHtml(value || "")}</textarea>`;
    } else {
      div.innerHTML += `<input type="${type}" data-field="${name}" value="${val}" />`;
    }
    if (hint) div.innerHTML += `<span class="hint">${hint}</span>`;
    return div;
  }

  /* 板块选择器：下拉 + 自定义输入 */
  function sectionField(name, label, currentVal) {
    const div = document.createElement("div");
    div.className = "form-field";
    div.dataset.field = name;
    div.innerHTML = `<label>${label}</label>`;

    // 下拉列表（含自定义 nav 视图）
    const cfg = Storage.getConfig();
    const sections = (cfg.nav && cfg.nav.views || [])
      .filter((v) => v.type === "custom")
      .map((v) => v.label);
    const hasSections = sections.length > 0;

    const selectWrap = document.createElement("div");
    selectWrap.className = "section-select-wrap";

    const select = document.createElement("select");
    select.id = "f_sectionSelect";
    select.innerHTML = `<option value="">— 不选，归为「全部演员」—</option>`
      + sections.map((s) => `<option value="${ctx.escapeHtml(s)}" ${s === currentVal ? "selected" : ""}>${ctx.escapeHtml(s)}</option>`).join("");
    selectWrap.appendChild(select);

    // 自定义输入（新增板块）
    const customWrap = document.createElement("div");
    customWrap.className = "section-custom-wrap";
    const customInput = document.createElement("input");
    customInput.type = "text";
    customInput.id = "f_sectionCustom";
    customInput.placeholder = "或输入新板块名称（回车添加至导航）";
    customInput.value = (!hasSections || sections.indexOf(currentVal) < 0) && currentVal ? currentVal : "";
    customWrap.appendChild(customInput);

    selectWrap.appendChild(customWrap);

    // 选择下拉 → 清空自定义输入
    select.addEventListener("change", () => {
      if (select.value) customInput.value = "";
    });
    // 自定义输入 → 清空下拉
    customInput.addEventListener("input", () => {
      if (customInput.value) select.value = "";
    });

    div.appendChild(selectWrap);

    const hint = (cfg.nav && cfg.nav.sectionHint) || "选择所属板块（不选则默认归为「全部演员」）";
    const hintEl = document.createElement("span");
    hintEl.className = "hint";
    hintEl.textContent = hint;
    div.appendChild(hintEl);

    // 覆盖 data-field 读取逻辑：优先取自定义输入，其次下拉
    div._getValue = function () {
      return customInput.value.trim() || select.value || "";
    };

    return div;
  }

  function row2(...fields) {
    const div = document.createElement("div");
    div.className = "form-row-2";
    fields.forEach((f) => div.appendChild(f));
    return div;
  }
  function checkboxField(name, label, checked) {
    const div = document.createElement("div");
    div.className = "form-field";
    div.innerHTML = `<label>${label}</label>
      <label style="flex-direction:row;align-items:center;gap:8px;font-weight:400;cursor:pointer">
        <input type="checkbox" data-field="${name}" ${checked ? "checked" : ""} style="width:18px;height:18px" /> 是
      </label>`;
    return div;
  }
  /* 出生日期字段：粘贴 + 选择双模式 */
  function birthdayField(currentVal) {
    const div = document.createElement("div");
    div.className = "form-field birthday-field";
    div.dataset.field = "birthday";

    const safeVal = currentVal ? ctx.escapeHtml(String(currentVal)) : "";
    div.innerHTML =
      `<label>出生日期</label>` +
      `<div class="birthday-row">` +
        `<input type="text" id="f_birthdayText" placeholder="粘贴：1990年1月1日 / 1990-01-01 / 1990/1/1 / 19900101" autocomplete="off" />` +
        `<input type="date" id="f_birthdayDate" />` +
      `</div>` +
      `<span class="hint">支持粘贴或选择；粘贴时自动识别多种格式</span>`;

    const textInput = div.querySelector("#f_birthdayText");
    const dateInput = div.querySelector("#f_birthdayDate");

    if (safeVal) {
      dateInput.value = safeVal;
      textInput.value = safeVal;
    }

    // 粘贴 / 输入文本 → 解析并同步到 date
    textInput.addEventListener("input", function () {
      const parsed = parseBirthday(textInput.value);
      if (parsed) {
        dateInput.value = parsed;
        textInput.classList.remove("parse-fail");
        textInput.classList.add("parse-ok");
      } else if (textInput.value.trim() === "") {
        dateInput.value = "";
        textInput.classList.remove("parse-fail", "parse-ok");
      } else {
        textInput.classList.add("parse-fail");
        textInput.classList.remove("parse-ok");
      }
    });
    textInput.addEventListener("blur", function () {
      // 失焦时若解析成功，回填标准化格式到文本框
      if (dateInput.value) {
        textInput.value = dateInput.value;
        textInput.classList.remove("parse-fail", "parse-ok");
      }
    });

    // 选择日期 → 反向同步到文本框
    dateInput.addEventListener("change", function () {
      textInput.value = dateInput.value;
      textInput.classList.remove("parse-fail", "parse-ok");
    });

    div._getValue = function () {
      return dateInput.value || "";
    };
    return div;
  }

  /* 三围输入：带实时解析预览 */
  function measurementsField(currentVal) {
    var div = document.createElement("div");
    div.className = "form-field measurements-field";
    div.dataset.field = "measurements";

    var safeVal = currentVal ? ctx.escapeHtml(String(currentVal)) : "";
    div.innerHTML =
      '<label>三围 (胸-腰-臀)</label>' +
      '<div class="measurements-row">' +
        '<input type="text" id="f_measurementsText" placeholder="B82(D) W56 H84 或 82-56-84 或 胸围82 腰围56 臀围84" autocomplete="off" value="' + safeVal + '" />' +
      '</div>' +
      '<div class="measurements-preview" id="f_measurementsPreview"></div>' +
      '<span class="hint">支持任意格式粘贴，自动识别胸/腰/臀围及罩杯</span>';

    var textInput = div.querySelector("#f_measurementsText");
    var preview = div.querySelector("#f_measurementsPreview");

    function updatePreview() {
      var parsed = parseMeasurements(textInput.value);
      if (parsed && (parsed.bust || parsed.waist || parsed.hips)) {
        preview.innerHTML =
          '<div class="mp-item"><span class="mp-label">胸围</span><span class="mp-val">' + (parsed.bust || "-") + (parsed.cup ? " <em>(" + parsed.cup + ")</em>" : "") + ' cm</span></div>' +
          '<div class="mp-item"><span class="mp-label">腰围</span><span class="mp-val">' + (parsed.waist || "-") + ' cm</span></div>' +
          '<div class="mp-item"><span class="mp-label">臀围</span><span class="mp-val">' + (parsed.hips || "-") + ' cm</span></div>';
        preview.className = "measurements-preview parse-ok";
      } else if (textInput.value.trim() === "") {
        preview.innerHTML = "";
        preview.className = "measurements-preview";
      } else {
        preview.innerHTML = '<span class="mp-hint">未能识别，请使用 B82 W56 H84 或 82-56-84 等格式</span>';
        preview.className = "measurements-preview parse-fail";
      }
    }

    textInput.addEventListener("input", updatePreview);
    updatePreview();

    // 失焦时标准化文本
    textInput.addEventListener("blur", function () {
      var parsed = parseMeasurements(textInput.value);
      if (parsed) {
        var fmt = formatMeasurements(parsed);
        if (fmt) textInput.value = fmt;
        updatePreview();
      }
    });

    div._getValue = function () {
      var parsed = parseMeasurements(textInput.value);
      return parsed ? formatMeasurements(parsed) : textInput.value.trim();
    };

    return div;
  }

  /* 出生日期解析：支持多种格式自动识别 */
  function parseBirthday(str) {
    if (!str) return null;
    // 全角数字转半角（全角 ０-９ = 0xFF10-0xFF19，差值 0xFEE0）
    let s = String(str).replace(/[\uFF10-\uFF19]/g, function (ch) {
      return String.fromCharCode(ch.charCodeAt(0) - 0xFEE0);
    });
    s = s.trim();
    if (!s) return null;

    // 1) 中文格式：YYYY年M月D日 / YYYY年MM月DD日（日可省）
    let m = s.match(/^(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日?$/);
    if (m) return validDate(m[1], m[2], m[3]);

    // 1b) 中文格式无日：YYYY年M月 → 不支持（date input 必须含日）
    if (/^\d{4}\s*年\s*\d{1,2}\s*月\s*$/.test(s)) return null;

    // 2) 统一分隔符：斜杠 / 点号 / 空格 → 短横线
    s = s.replace(/[\/.．\s]+/g, "-");

    // 3) 8 位纯数字：YYYYMMDD
    if (/^\d{8}$/.test(s)) {
      return validDate(s.slice(0, 4), s.slice(4, 6), s.slice(6, 8));
    }

    // 4) YYYY-M-D 或 YYYY-MM-DD
    m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (m) return validDate(m[1], m[2], m[3]);

    // 5) YY-M-D（2 位年份，按 20xx 处理）
    m = s.match(/^(\d{2})-(\d{1,2})-(\d{1,2})$/);
    if (m) return validDate("20" + m[1], m[2], m[3]);

    return null;
  }

  function validDate(y, mo, d) {
    const yi = parseInt(y, 10);
    const mi = parseInt(mo, 10);
    const di = parseInt(d, 10);
    if (!yi || mi < 1 || mi > 12 || di < 1 || di > 31) return null;
    // 实际日历校验（防止 2 月 30 日等非法日期）
    const dt = new Date(yi, mi - 1, di);
    if (dt.getFullYear() !== yi || dt.getMonth() !== mi - 1 || dt.getDate() !== di) return null;
    return yi + "-" + String(mi).padStart(2, "0") + "-" + String(di).padStart(2, "0");
  }

  /* 三围解析：支持任意格式 → B/W/H 提取 + 罩杯 */
  /* 根据胸围数值自动推断罩杯 */
  function getCupFromBust(bust) {
    var b = parseInt(bust, 10);
    if (!b || b < 65) return "";
    if (b <= 74) return "A";
    if (b <= 77) return "B";
    if (b <= 81) return "C";
    if (b <= 85) return "D";
    if (b <= 89) return "E";
    if (b <= 93) return "F";
    return "G"; // ≥94
  }

  function parseMeasurements(str) {
    if (!str) return null;
    var s = String(str).trim();
    if (!s) return null;

    var bust = null, cup = null, waist = null, hips = null;

    // 1) 按 B/W/H 或中文标签匹配（大小写不敏感，支持冒号分隔）
    var bMatch = s.match(/(?:[bB](?:ust)?\s*:?\s*|胸围?\s*:?)\s*(\d{2,3})\s*(?:[\(（]\s*([a-zA-Z]{1,2})\s*[\)）])?/);
    var wMatch = s.match(/(?:[wW](?:aist)?\s*:?\s*|腰围?\s*:?)\s*(\d{2,3})/);
    var hMatch = s.match(/(?:[hH](?:ips?)?\s*:?\s*|臀围?\s*:?)\s*(\d{2,3})/);

    if (bMatch) { bust = bMatch[1]; if (bMatch[2]) cup = bMatch[2].toUpperCase(); }
    if (wMatch) waist = wMatch[1];
    if (hMatch) hips = hMatch[1];

    // 2) B/W/H 未命中 → 纯数字 + 分隔符模式
    if (!bust && !waist && !hips) {
      var cleaned = s
        .replace(/(?:[bB](?:ust)?|胸)围?\s*/g, "")
        .replace(/(?:[wW](?:aist)?|腰)围?\s*/g, "")
        .replace(/(?:[hH](?:ips?)?|臀)围?\s*/g, "")
        .replace(/cm/gi, "")
        .trim();

      // 提取罩杯（整体或各部分）
      var cupMatch = cleaned.match(/[\(（]\s*([a-zA-Z]{1,2})\s*[\)）]/);
      if (cupMatch) {
        cup = cupMatch[1].toUpperCase();
        cleaned = cleaned.replace(cupMatch[0], "");
      }

      // 按常见分隔符拆分（含 . x * | 等），提取 2-3 位有效数字
      var parts = cleaned.split(/[\s\-,\/.xX*|、，]+/).filter(Boolean);
      var nums = [];
      for (var i = 0; i < parts.length; i++) {
        // 每部分先检查是否带罩杯：82(D)
        var cpMatch = parts[i].match(/^(\d{2,3})\s*[\(（]\s*([a-zA-Z]{1,2})\s*[\)）]$/);
        if (cpMatch && !cup) {
          nums.push(cpMatch[1]);
          cup = cpMatch[2].toUpperCase();
          continue;
        }
        var m = parts[i].match(/^(\d{2,3})$/);
        if (m) nums.push(m[1]);
      }
      if (nums.length >= 3) {
        bust = nums[0];
        waist = nums[1];
        hips = nums[2];
      }
    }

    if (!bust && !waist && !hips) return null;

    // 用户未指定罩杯时，根据胸围数值自动推断
    if (bust && !cup) cup = getCupFromBust(bust);

    return {
      bust: bust || "",
      cup: cup || "",
      waist: waist || "",
      hips: hips || ""
    };
  }

  function formatMeasurements(parsed) {
    if (!parsed) return "";
    var parts = [];
    if (parsed.bust) parts.push("B" + parsed.bust + (parsed.cup ? "(" + parsed.cup + ")" : ""));
    if (parsed.waist) parts.push("W" + parsed.waist);
    if (parsed.hips) parts.push("H" + parsed.hips);
    return parts.join(" ");
  }

  function tagField(name, label, tags) {
    const div = document.createElement("div");
    div.className = "form-field";
    div.innerHTML = `<label>${label}</label>`;
    const wrap = document.createElement("div");
    wrap.className = "tag-input-wrap";
    wrap.dataset.field = name;
    const input = document.createElement("input");
    input.type = "text";
    input.placeholder = "输入后回车添加";
    const chipWrap = document.createElement("span");
    function renderChips() {
      chipWrap.innerHTML = "";
      tags.forEach((t, i) => {
        const chip = document.createElement("span");
        chip.className = "tag-chip";
        chip.innerHTML = `${ctx.escapeHtml(t)} <span class="tag-x" data-i="${i}">×</span>`;
        chip.querySelector(".tag-x").addEventListener("click", () => { tags.splice(i, 1); renderChips(); });
        chipWrap.appendChild(chip);
      });
    }
      // 改进标签输入：Enter 或逗号时支持空格分隔的多标签输入
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === ",") {
          e.preventDefault();
          const raw = input.value.trim();
          if (raw) {
            // 按任意空白字符分割，生成多个标签
            const parts = raw.split(/\s+/);
            parts.forEach((p) => {
              if (p && !tags.includes(p)) {
                tags.push(p);
              }
            });
            renderChips();
          }
          input.value = "";
        } else if (e.key === "Backspace" && !input.value && tags.length) {
          tags.pop(); renderChips();
        }
      });
    wrap.appendChild(chipWrap);
    wrap.appendChild(input);
    div.appendChild(wrap);
    wrap._getTags = () => tags.slice();
    renderChips();
    return div;
  }
  function colorField(name, label, colors, hint) {
    const div = document.createElement("div");
    div.className = "form-field";
    div.innerHTML = `<label>${label}</label>${hint ? `<span class="hint">${hint}</span>` : ""}`;
    const list = document.createElement("div");
    list.className = "color-list";
    list.dataset.field = name;
    function render() {
      list.innerHTML = "";
      colors.forEach((c, i) => {
        const sw = document.createElement("div");
        sw.className = "color-swatch";
        sw.style.background = c;
        sw.innerHTML = `<input type="color" value="${c}" /><span class="swatch-remove">×</span>`;
        sw.querySelector("input").addEventListener("input", (e) => { colors[i] = e.target.value; sw.style.background = e.target.value; });
        sw.querySelector(".swatch-remove").addEventListener("click", () => { colors.splice(i, 1); render(); });
        list.appendChild(sw);
      });
      const add = document.createElement("button");
      add.type = "button";
      add.className = "color-add";
      add.textContent = "+";
      add.addEventListener("click", () => { colors.push("#888888"); render(); });
      list.appendChild(add);
    }
    div.appendChild(list);
    list._getColors = () => colors.slice();
    render();
    return div;
  }

  /* ---------- 图片选择器（本地文件 + 重命名） ---------- */
  function imagePickerField(name, label, urls, entityPath, hint) {
    const div = document.createElement("div");
    div.className = "form-field";
    div.innerHTML = `<label>${label}</label>${hint ? `<span class="hint">${hint}</span>` : ""}`;

    const list = document.createElement("div");
    list.className = "image-picker-list";
    list.dataset.field = name;

    // 当前存储路径（可以是多级：作者名/作品名）
    var currentPath = entityPath;
    let previewSelectMode = 'multiple'; // 选择模式：multiple 或 single

    // items: { name, blob, previewUrl, isLocal, url? }
    const items = [];
    let loaded = false;

    // 从 MIME 类型推断扩展名
    function inferExtensionFromType(type) {
      var map = {
        "image/jpeg": ".jpg",
        "image/jpg": ".jpg",
        "image/png": ".png",
        "image/gif": ".gif",
        "image/webp": ".webp",
        "image/svg+xml": ".svg",
        "image/bmp": ".bmp",
        "image/avif": ".avif"
      };
      return map[type] || "";
    }

    // 将完整文件名拆分为 stem（不含扩展名）+ ext（扩展名含点）
    // 同时清理重复后缀，并从 blob/MIME 推断缺失的后缀
    function splitName(fullName, blobOrType) {
      var ext = FileStore.getExtension(fullName);
      var stem = ext ? fullName.slice(0, fullName.length - ext.length) : fullName;
      // 如果文件没有后缀，尝试从 MIME 类型推断
      if (!ext && blobOrType) {
        var type = typeof blobOrType === "string" ? blobOrType : (blobOrType.type || "");
        ext = inferExtensionFromType(type);
      }
      // 清理重复后缀：如果 stem 以 ext 结尾，说明之前保存时重复添加了
      if (ext && stem.endsWith(ext)) {
        stem = stem.slice(0, stem.length - ext.length);
      }
      return { stem: stem, ext: ext };
    }

    // 按文件名排序（自然排序，支持数字序号）
    function sortItems() {
      items.sort((a, b) => {
        const na = ((a.stem || "") + (a.ext || "")).toLowerCase();
        const nb = ((b.stem || "") + (b.ext || "")).toLowerCase();
        if (!na && !nb) return 0;
        if (!na) return 1;  // 在线URL排最后
        if (!nb) return -1;
        return na.localeCompare(nb, undefined, { numeric: true, sensitivity: "base" });
      });
    }

    // 异步加载已有图片
    async function loadExisting() {
      if (!urls || !urls.length) { loaded = true; render(); return; }
      for (const url of urls) {
        if (!url) continue;
        // 兼容 idb:// 和 /assets/images/ 两种本地 URL
        if (FileStore && (url.startsWith("idb://") || url.startsWith("/assets/images/"))) {
          const key = FileStore.extractKey(url);
          const fileName = FileStore.extractFileName(url) || "image";
          try {
            const blob = await FileStore.getImage(key);
            if (blob) {
              const previewUrl = URL.createObjectURL(blob);
              var parts = splitName(fileName, blob);
              items.push({ name: fileName, stem: parts.stem, ext: parts.ext, blob, previewUrl, isLocal: true });
            } else {
              // 服务器上找不到，直接用 URL 预览
              var parts = splitName(fileName);
              items.push({ name: fileName, stem: parts.stem, ext: parts.ext, blob: null, previewUrl: FileStore.resolveImageUrl(url), isLocal: true });
            }
          } catch (e) {
            console.warn("Failed to load image:", key, e);
            var parts = splitName(fileName);
            items.push({ name: fileName, stem: parts.stem, ext: parts.ext, blob: null, previewUrl: FileStore.resolveImageUrl(url), isLocal: true });
          }
        } else {
          // 在线 URL，保留原样
          items.push({ name: "", stem: "", ext: "", blob: null, previewUrl: url, isLocal: false, url: url });
        }
      }
      loaded = true;
      sortItems();
      render();
    }

    function render() {
      list.innerHTML = "";

      if (!loaded) {
        list.innerHTML = '<div class="image-picker-loading">⏳ 加载图片中…</div>';
        return;
      }

      items.forEach((item, i) => {
        const row = document.createElement("div");
        // 选框用于批量选择（单选或多选模式）
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.className = "preview-checkbox";
        cb.dataset.index = i;
        row.appendChild(cb);
        row.className = "image-picker-item";

        // 预览缩略图
        const preview = document.createElement("div");
        preview.className = "image-picker-preview";
        if (item.previewUrl) {
          const img = document.createElement("img");
          img.src = item.previewUrl;
          preview.appendChild(img);
        }

        // 文件名输入（只显示 stem，后缀自动保留）
        const nameWrap = document.createElement("div");
        nameWrap.className = "image-picker-name-wrap";

        const nameInput = document.createElement("input");
        nameInput.type = "text";
        nameInput.className = "image-picker-name";
        nameInput.value = item.stem || "";
        nameInput.placeholder = item.isLocal ? "文件名（可修改）" : "在线图片地址";
        if (!item.isLocal) nameInput.disabled = true;
        nameInput.addEventListener("input", (e) => {
          var val = e.target.value;
          // 如果用户输入了后缀，自动分离并更新 ext
          var ext = FileStore.getExtension(val);
          if (ext) {
            item.stem = val.slice(0, val.length - ext.length);
            item.ext = ext;
          } else {
            item.stem = val;
            // 保留原有 ext（不丢失）
          }
          item.name = item.stem + (item.ext || "");
        });

        // 扩展名提示（不可编辑，自动保留）
        if (item.isLocal && item.ext) {
          const extHint = document.createElement("span");
          extHint.className = "image-picker-ext";
          extHint.textContent = item.ext;
          nameWrap.appendChild(nameInput);
          nameWrap.appendChild(extHint);
        } else {
          nameWrap.appendChild(nameInput);
        }

        // 移除按钮
        const removeBtn = document.createElement("button");
        removeBtn.type = "button";
        removeBtn.className = "image-picker-remove";
        removeBtn.textContent = "×";
        removeBtn.title = "移除";
removeBtn.addEventListener("click", async () => {
      // 若图片已在服务器（isLocal 为 true），尝试删除对应的服务器文件
      if (item.isLocal) {
        try {
          const fileName = (item.stem || "") + (item.ext || "");
          await FileStore.deleteImage(currentPath + "/" + fileName);
          Toast.show(`已删除 ${item.name}`);
        } catch (e) {
          console.warn("Delete image failed:", e);
          // 即使删除失败，也继续移除 UI 项目，后续保存时会再次尝试删除
          Toast.show(`删除失败 ${item.name}`);
        }
      }
      if (item.previewUrl && item.previewUrl.startsWith("blob:")) {
        URL.revokeObjectURL(item.previewUrl);
      }
      items.splice(i, 1);
      render();
    });

        row.appendChild(preview);
        row.appendChild(nameWrap);
        row.appendChild(removeBtn);
        list.appendChild(row);
      });

      // 选择图片按钮
      const addBtn = document.createElement("button");
      addBtn.type = "button";
      addBtn.className = "image-picker-add";
      addBtn.innerHTML = "📁 选择图片";
      addBtn.addEventListener("click", async () => {
        if (!FileStore) { Toast.show("图片存储模块未加载 ❌"); return; }
        const files = await FileStore.pickImages();
        if (!files || !files.length) return;
        const existingNames = items.map((it) => it.name).filter(Boolean);
        files.forEach((file) => {
          const fullName = FileStore.uniqueName(file.name, existingNames);
          existingNames.push(fullName);
          var parts = splitName(fullName, file.type);
          const previewUrl = URL.createObjectURL(file);
          items.push({ name: fullName, stem: parts.stem, ext: parts.ext, blob: file, previewUrl, isLocal: true });
        });
        sortItems();
        render();
        Toast.show("已添加 " + files.length + " 张图片，可重命名后保存");
      });
      list.appendChild(addBtn);
        // 删除选中按钮
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn btn-ghost';
        delBtn.textContent = '删除选中';
        delBtn.addEventListener('click', () => {
          const checked = Array.from(list.querySelectorAll('.preview-checkbox:checked'));
          if (!checked.length) return;
          // 删除对应索引的项（倒序以防止索引错位）
          const indices = checked.map(cb => parseInt(cb.dataset.index, 10)).sort((a,b)=>b-a);
          indices.forEach(idx => { items.splice(idx,1); });
          render();
        });
        list.appendChild(delBtn);
        // 全选/取消全选按钮
        const selectAllBtn = document.createElement('button');
        selectAllBtn.type = 'button';
        selectAllBtn.className = 'btn btn-ghost';
        selectAllBtn.textContent = '全选/取消全选';
        selectAllBtn.addEventListener('click', () => {
          const checkboxes = list.querySelectorAll('.preview-checkbox');
          const anyUnchecked = Array.from(checkboxes).some(cb => !cb.checked);
          checkboxes.forEach(cb => { cb.checked = anyUnchecked; });
        });
        list.appendChild(selectAllBtn);
        // 处理单选行为（若为单选模式，仅允许一个被选中）
        list.addEventListener('change', (e) => {
          if (e.target && e.target.matches('.preview-checkbox') && previewSelectMode === 'single' && e.target.checked) {
            const cbs = list.querySelectorAll('.preview-checkbox');
            cbs.forEach(cb => { if (cb !== e.target) cb.checked = false; });
          }
        });
    }

    // 同步获取 URL 列表（用于 readForm）— 按文件名排序
    list._getUrls = function () {
      const sorted = items.slice().sort((a, b) => {
        const na = ((a.stem || "") + (a.ext || "")).toLowerCase();
        const nb = ((b.stem || "") + (b.ext || "")).toLowerCase();
        if (!na && !nb) return 0;
        if (!na) return 1;
        if (!nb) return -1;
        return na.localeCompare(nb, undefined, { numeric: true, sensitivity: "base" });
      });
      return sorted.map((it) => {
        if (it.isLocal) {
          var fullName = (it.stem || "image") + (it.ext || "");
          var cleanName = FileStore.sanitizeFileName(fullName);
          return FileStore.makeUrl(currentPath, cleanName);
        }
        return it.url || "";
      }).filter(Boolean);
    };

    // 获取待存储的图片项（用于 saveEdit）— 按文件名排序
    list._getItems = function () {
      return items
        .filter((it) => it.isLocal && it.blob)
        .sort((a, b) => {
          const na = ((a.stem || "") + (a.ext || "")).toLowerCase();
          const nb = ((b.stem || "") + (b.ext || "")).toLowerCase();
          return na.localeCompare(nb, undefined, { numeric: true, sensitivity: "base" });
        })
        .map((it) => ({
          name: FileStore.sanitizeFileName((it.stem || "image") + (it.ext || "")),
          blob: it.blob
        }));
    };

    // 是否有本地图片
    list._hasLocalImages = function () {
      return items.some((it) => it.isLocal);
    };

    // 更新存储路径（保存时根据实际名称计算路径后调用）
    list._setPath = function (newPath) {
      currentPath = newPath;
    };

    // 获取当前路径
    list._getPath = function () {
      return currentPath;
    };

    div.appendChild(list);
    loadExisting();
    return div;
  }

  /* ---------- 表单：读取值 ---------- */
  function readForm(container) {
    const out = {};
    container.querySelectorAll("[data-field]").forEach((el) => {
      const name = el.dataset.field;
      if (el._getValue) out[name] = el._getValue();
      else if (el.classList.contains("tag-input-wrap")) out[name] = el._getTags();
      else if (el.classList.contains("color-list")) out[name] = el._getColors();
      else if (el.classList.contains("url-list")) out[name] = el._getUrls();
      else if (el.classList.contains("image-picker-list")) out[name] = el._getUrls();
      else if (el.type === "checkbox") out[name] = el.checked;
      else out[name] = el.value.trim();
    });
    return out;
  }

  /* ---------- 同步板块到导航视图 ---------- */
  function syncSectionToNav(sectionName) {
    if (!sectionName) return;
    const cfg = Storage.getConfig();
    cfg.nav = cfg.nav || {};
    cfg.nav.views = cfg.nav.views || [];
    if (!cfg.nav.views.some((v) => v.label === sectionName)) {
      cfg.nav.views.push({ id: "section_" + Date.now().toString(36), label: sectionName, type: "custom" });
      Storage.saveConfig(cfg);
      // 立即通知 app.js 刷新导航
      if (global.App) global.App.applyConfig();
    }
  }

  /* ---------- 表单验证 ---------- */
  function validateForm(formEl, checks) {
    let valid = true;
    let firstError = null;
    checks.forEach((c) => {
      const el = formEl.querySelector(c.selector);
      if (!el) return;
      const val = (el._getValue ? el._getValue() : el.value || "").trim();
      if (c.required && !val) {
        valid = false;
        // 标记红色边框
        const target = el.classList.contains("form-field") ? el :
          (el.classList.contains("section-select-wrap") ? el.closest(".form-field") : el);
        if (target) {
          target.classList.add("form-error");
          setTimeout(() => target.classList.remove("form-error"), 3000);
        }
        if (!firstError) firstError = c.message;
      }
    });
    if (firstError) Toast.show(firstError);
    return valid;
  }

  /* ---------- 保存 ---------- */
  async function saveEdit() {
    const formEl = document.getElementById("editForm");
    const rawVals = readForm(formEl);
    // Clean numeric fields: remove units like "cm", "万", and trim whitespace
    const cleanNumber = (v) => {
      if (typeof v !== "string") return v;
      // Keep digits and decimal point, discard other characters
      const cleaned = v.replace(/[^\d.]/g, "");
      return cleaned === "" ? "" : cleaned;
    };
    const vals = Object.assign({}, rawVals, {
      height: cleanNumber(rawVals.height),
      fansLocal: cleanNumber(rawVals.fansLocal),
      fansGlobal: cleanNumber(rawVals.fansGlobal),
      workCount: cleanNumber(rawVals.workCount),
      measurements: rawVals.measurements ? (function() {
        var p = parseMeasurements(rawVals.measurements);
        return p ? formatMeasurements(p) : rawVals.measurements;
      })() : ""
    });
    const data = Storage.getData();

    if (currentEdit.type === "creator") {
      // 必填项验证
      if (!vals.name) {
        const nameEl = formEl.querySelector('[data-field="name"]');
        if (nameEl) { nameEl.classList.add("form-error"); setTimeout(() => nameEl.classList.remove("form-error"), 3000); }
        Toast.show("请填写作者名称 ❗");
        return;
      }

      // 计算存储路径：作者名
      var newPath = FileStore.getCreatorDirPath(vals.category, vals.name);
      var pickerEl = formEl.querySelector('[data-field="previewImages"]');
      var oldPath = pickerEl ? pickerEl._getPath() : newPath;

      // 名称变更时移动文件夹（含所有作品子文件夹）
      if (!currentEdit.isNew && oldPath !== newPath) {
        await FileStore.moveEntityImages(oldPath, newPath);
        // 更新该作者下所有作品的图片 URL
        var oldCreator = data.creators.find((c) => c.id === currentEdit.entity.id);
        if (oldCreator) {
          var oldPrefix = "/assets/images/" + oldPath + "/";
          var newPrefix = "/assets/images/" + newPath + "/";
          (oldCreator.works || []).forEach(function (w) {
            w.images = (w.images || []).map(function (url) {
              if (url && url.startsWith(oldPrefix)) {
                return url.replace(oldPrefix, newPrefix);
              }
              return url;
            });
          });
        }
      }

      // 更新选择器路径并存储图片
      if (pickerEl) pickerEl._setPath(newPath);
      await storeImagesFromForm(formEl, "previewImages", newPath);
      if (pickerEl) {
        const previewUrls = pickerEl._getUrls();
        vals.previewImages = previewUrls;
        // 自动生成封面渐变色（取第一张预览图的主色）
        if (previewUrls && previewUrls.length && (!vals.coverColors || !vals.coverColors.length || vals.coverColors[0] === "#ff6b35")) {
          try {
            const colors = await computeDominantColors(previewUrls[0]);
            if (colors && colors.length) vals.coverColors = colors;
          } catch (e) {
            console.warn("自动颜色提取失败:", e);
          }
        }
      }

      if (currentEdit.isNew) {
        const c = Object.assign(blankCreator(), vals);
        data.creators.push(c);
        // 同步新板块到导航
        syncSectionToNav(vals.category);
      } else {
        const idx = data.creators.findIndex((c) => c.id === currentEdit.entity.id);
        if (idx < 0) return;
        data.creators[idx] = Object.assign({}, data.creators[idx], vals);
        syncSectionToNav(vals.category);
      }
      Storage.saveData(data);
      document.getElementById("editModal").hidden = true;
      Toast.show(currentEdit.isNew ? "作者已添加 ✅" : "已保存 ✅");
      ctx.rerender();
    } else {
      // work — 必填项验证
      if (!vals.title) {
        const titleEl = formEl.querySelector('[data-field="title"]');
        if (titleEl) { titleEl.classList.add("form-error"); setTimeout(() => titleEl.classList.remove("form-error"), 3000); }
        Toast.show("请填写作品标题 ❗");
        return;
      }
      let creatorId = document.getElementById("f_creatorId").value;
      if (!creatorId) {
        const sel = document.getElementById("f_creatorId");
        if (sel) { sel.classList.add("form-error"); setTimeout(() => sel.classList.remove("form-error"), 3000); }
        Toast.show("请选择所属作者 ❗");
        return;
      }

      // 计算存储路径：板块/作者名/作品名（三级目录）
      var creator = data.creators.find((c) => c.id === creatorId);
      var creatorName = creator ? creator.name : "";
      var creatorCat = creator ? creator.category : "";
      var workPath = FileStore.getWorkDirPath(creatorCat, creatorName, vals.title);
      var coverPath = workPath + "/cover";

      var workPickerEl = formEl.querySelector('[data-field="images"]');
      var coverPickerEl = formEl.querySelector('[data-field="coverImage"]');
      var oldWorkPath = workPickerEl ? workPickerEl._getPath() : workPath;

      // 路径变更时移动文件夹
      if (!currentEdit.isNew && oldWorkPath !== workPath) {
        await FileStore.moveEntityImages(oldWorkPath, workPath);
      }

      // 更新选择器路径并存储图片（封面与详情）
      if (workPickerEl) workPickerEl._setPath(workPath);
      if (coverPickerEl) coverPickerEl._setPath(coverPath);
      try {
        await storeImagesFromForm(formEl, "images", workPath);
        await storeImagesFromForm(formEl, "coverImage", coverPath);
      } catch (e) {
        console.warn("Failed to store images:", e);
      }
      if (workPickerEl) vals.images = workPickerEl._getUrls();
      if (coverPickerEl) {
        const coverUrls = coverPickerEl._getUrls();
        if (coverUrls && coverUrls.length) {
          // 用户已选择封面图片
          vals.coverImage = coverUrls[0];
        } else {
          // 未选择封面，保持空字符串
          vals.coverImage = "";
        }
      }

      // 自动生成封面渐变色（取第一张作品图的主色）
      if (vals.images && vals.images.length && (!vals.coverColors || !vals.coverColors.length || vals.coverColors[0] === "#667eea")) {
        try {
          const colors = await computeDominantColors(vals.images[0]);
          if (colors && colors.length) vals.coverColors = colors;
        } catch (e) {
          console.warn("自动颜色提取失败:", e);
        }
      }

      if (currentEdit.isNew) {
        const w = Object.assign(blankWork(), vals);
        if (!creator) return;
        creator.works = creator.works || [];
        creator.works.push(w);
        Storage.saveData(data);
        document.getElementById("editModal").hidden = true;
        Toast.show("作品已添加 ✅");
        syncSectionToNav(vals.section || "");
        ctx.rerender();
      } else {
        const oldCreatorId = currentEdit.creatorId;
        const oldCreator = data.creators.find((c) => c.id === oldCreatorId);
        const widx = oldCreator.works.findIndex((w) => w.id === currentEdit.entity.id);
        const updated = Object.assign({}, oldCreator.works[widx], vals);
        if (creatorId === oldCreatorId) {
          oldCreator.works[widx] = updated;
        } else {
          oldCreator.works.splice(widx, 1);
          const newCreator = data.creators.find((c) => c.id === creatorId);
          newCreator.works = newCreator.works || [];
          newCreator.works.push(updated);
        }
        Storage.saveData(data);
        document.getElementById("editModal").hidden = true;
        Toast.show("已保存 ✅");
        syncSectionToNav(vals.section || "");
        ctx.rerender();
      }
    }
  }

  /* ---------- 将表单中的图片存储到服务器 ---------- */
  async function storeImagesFromForm(formEl, fieldName, entityPath) {
    var pickerEl = formEl.querySelector('[data-field="' + fieldName + '"]');
    if (!pickerEl || !pickerEl._getItems) return;

    // 获取表单中应保留的所有文件名
    var allUrls = pickerEl._getUrls();
    var keepFileNames = allUrls.map(function (url) {
      return FileStore.extractFileName(url);
    }).filter(Boolean);

    // 上传新图片（有 blob 的）
    var items = pickerEl._getItems();
    if (items.length > 0) {
      await FileStore.storeImages(entityPath, items);
    }

    // 仅在处理“images”字段时删除未保留的旧文件，避免误删封面对应的其它图片
    if (fieldName !== "coverImage") {
      // 获取服务器上现有的文件列表
      var existingKeys = [];
      try {
        existingKeys = await FileStore.listEntityImages(entityPath);
      } catch (e) {
        console.warn("List entity images failed:", e);
      }
      var existingFileNames = existingKeys.map(function (key) {
        var idx = key.lastIndexOf("/");
        return idx >= 0 ? key.slice(idx + 1) : key;
      });

      // 删除不在保留列表中的文件
      for (var i = 0; i < existingFileNames.length; i++) {
        if (keepFileNames.indexOf(existingFileNames[i]) < 0) {
          try {
            await FileStore.deleteImage(entityPath + "/" + existingFileNames[i]);
          } catch (e) {
            console.warn("Delete image failed:", existingFileNames[i], e);
          }
        }
      }
    }
  }

  /* ---------- 删除 ---------- */

  // 计算图片主色（返回两种颜色用于渐变）
  async function computeDominantColors(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = "Anonymous";
      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0);
        try {
          const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
          let r = 0, g = 0, b = 0, count = 0;
          for (let i = 0; i < data.length; i += 4) {
            r += data[i];
            g += data[i + 1];
            b += data[i + 2];
            count++;
          }
          r = Math.round(r / count);
          g = Math.round(g / count);
          b = Math.round(b / count);
          const toHex = (c) => c.toString(16).padStart(2, "0");
          const base = `#${toHex(r)}${toHex(g)}${toHex(b)}`;
          const lighten = (c, amt) => Math.min(255, Math.round(c + (255 - c) * amt));
          const lR = lighten(r, 0.3);
          const lG = lighten(g, 0.3);
          const lB = lighten(b, 0.3);
          const light = `#${toHex(lR)}${toHex(lG)}${toHex(lB)}`;
          resolve([base, light]);
        } catch (e) {
          reject(e);
        }
      };
      img.onerror = (e) => reject(e);
      img.src = url;
    });
  }
  function deleteEdit() {
    if (!currentEdit || currentEdit.isNew) return;
    const label = currentEdit.type === "creator" ? "作者及其所有作品" : "该作品";
    confirmDialog("确认删除", "删除后无法恢复，确定要删除" + label + "吗？", async () => {
      const data = Storage.getData();
      if (currentEdit.type === "creator") {
        // 删除作者文件夹（含所有作品子文件夹，按板块/作者名路径）
        var authorPath = FileStore.getCreatorDirPath(currentEdit.entity.category, currentEdit.entity.name);
        await FileStore.deleteEntityImages(authorPath);
        // 兼容旧数据：尝试按旧路径删除
        await FileStore.deleteEntityImages(FileStore.sanitizeFileName(currentEdit.entity.name));
        await FileStore.deleteEntityImages(currentEdit.entity.id);
        data.creators = data.creators.filter((c) => c.id !== currentEdit.entity.id);
        Storage.saveData(data);
        document.getElementById("editModal").hidden = true;
        Toast.show("已删除 🗑️");
        ctx.rerender();
        ctx.navigate("#/");
      } else {
        // 删除作品文件夹（按板块/作者名/作品名路径）
        var creator = data.creators.find((c) => c.id === currentEdit.creatorId);
        var creatorName = creator ? creator.name : "";
        var creatorCat = creator ? creator.category : "";
        var workPath = FileStore.getWorkDirPath(creatorCat, creatorName, currentEdit.entity.title);
        await FileStore.deleteEntityImages(workPath);
        // 兼容旧数据：尝试按旧路径/ID 删除
        await FileStore.deleteEntityImages(FileStore.sanitizeFileName(creatorName) + "/" + FileStore.sanitizeFileName(currentEdit.entity.title));
        await FileStore.deleteEntityImages(currentEdit.entity.id);
        if (creator) {
          creator.works = creator.works.filter((w) => w.id !== currentEdit.entity.id);
        }
        Storage.saveData(data);
        document.getElementById("editModal").hidden = true;
        Toast.show("已删除 🗑️");
        ctx.rerender();
        ctx.navigate("#/creator/" + currentEdit.creatorId);
      }
    });
  }

  /* ---------- 设置面板 ---------- */
  function openSettings() {
    if (!Storage.isAdmin()) { openLogin(); return; }
    const cfg = Storage.getConfig();
    const data = Storage.getData();
    const body = document.getElementById("settingsBody");
    const workCount = data.creators.reduce((s, c) => s + (c.works || []).length, 0);

    body.innerHTML = `
      <div class="settings-section">
        <h3>📊 数据概览</h3>
        <div class="settings-row"><span class="label">作者数量</span><span class="value">${data.creators.length}</span></div>
        <div class="settings-row"><span class="label">作品数量</span><span class="value">${workCount}</span></div>
      </div>
      <div class="settings-section">
        <h3>🎨 站点信息</h3>
        <div class="settings-row">
          <span class="label">🔒 解锁标题编辑</span>
          <label class="toggle-switch">
            <input type="checkbox" id="set-titleUnlock" />
            <span class="toggle-slider"></span>
          </label>
        </div>
        <div class="settings-row" id="set-titleRow"><span class="label">站点标题</span>
          <input type="text" id="set-title" value="${ctx.escapeHtml(cfg.site.title)}" disabled style="flex:1;max-width:260px;padding:6px 10px;border:1.5px solid var(--border);border-radius:6px;text-align:right;opacity:0.5" /></div>
        <div class="settings-row" id="set-subtitleRow"><span class="label">副标题</span>
          <input type="text" id="set-subtitle" value="${ctx.escapeHtml(cfg.site.subtitle)}" disabled style="flex:1;max-width:260px;padding:6px 10px;border:1.5px solid var(--border);border-radius:6px;text-align:right;opacity:0.5" /></div>
        <div class="settings-row" id="set-logoRow"><span class="label">Logo（Emoji）</span>
          <input type="text" id="set-logo" value="${ctx.escapeHtml(cfg.site.logo)}" disabled style="flex:1;max-width:260px;padding:6px 10px;border:1.5px solid var(--border);border-radius:6px;text-align:right;opacity:0.5" /></div>
        <div class="settings-row"><span class="label">站点描述</span></div>
        <textarea id="set-desc" style="width:100%;min-height:60px;padding:8px;border:1.5px solid var(--border);border-radius:6px;margin-top:4px" >${ctx.escapeHtml(cfg.site.description)}</textarea>
        <div class="settings-row" style="flex-direction:column;align-items:flex-start;gap:4px">
          <span class="label">板块选择提示语</span>
          <input type="text" id="set-sectionHint" value="${ctx.escapeHtml((cfg.nav && cfg.nav.sectionHint) || '选择所属板块（不选则默认归为「全部演员」）')}" style="width:100%;padding:8px;border:1.5px solid var(--border);border-radius:6px" />
        </div>
      </div>
      <div class="settings-section">
        <h3>🌈 外观</h3>
        <div class="settings-row"><span class="label">主色</span><input type="color" id="set-primary" value="${cfg.appearance.primaryColor}" style="width:48px;height:32px;border:none;background:none;cursor:pointer" /></div>
        <div class="settings-row"><span class="label">强调色</span><input type="color" id="set-accent" value="${cfg.appearance.accentColor}" style="width:48px;height:32px;border:none;background:none;cursor:pointer" /></div>
        <div class="settings-row"><span class="label">卡片圆角</span><input type="number" id="set-radius" value="${cfg.appearance.cardRadius}" min="0" max="40" style="width:70px;padding:4px;border:1.5px solid var(--border);border-radius:6px" /> px</div>
        <div class="settings-row"><span class="label">轮播间隔</span><input type="number" id="set-carousel" value="${cfg.appearance.carouselInterval}" min="1000" step="500" style="width:90px;padding:4px;border:1.5px solid var(--border);border-radius:6px" /> ms</div>
        <div class="settings-row"><span class="label">🔗 在新标签页打开链接</span>
          <label class="toggle-switch">
            <input type="checkbox" id="set-openInNewTab" />
            <span class="toggle-slider"></span>
          </label>
        </div>
      </div>
      <div class="settings-section">
        <h3>🔐 安全</h3>
        <div class="settings-row"><span class="label">修改管理员密码</span></div>
        <div style="display:flex;gap:8px;margin-top:6px">
          <input type="password" id="set-newpwd" placeholder="新密码" style="flex:1;padding:8px;border:1.5px solid var(--border);border-radius:6px" />
          <button class="btn btn-primary" id="set-changepwd">修改</button>
        </div>
      </div>
      <div class="settings-section">
        <h3>💾 数据管理</h3>
        <div class="settings-actions">
          <button class="btn btn-ghost" id="set-savefile">保存到文件</button>
          <button class="btn btn-ghost" id="set-loadfile">从文件加载</button>
          <button class="btn btn-ghost" id="set-reset">恢复默认数据</button>
          <button class="btn btn-ghost" id="set-logout">退出管理员</button>
        </div>
      </div>
      <div class="settings-actions" style="justify-content:flex-end">
        <button class="btn btn-primary" id="set-save">保存站点设置</button>
      </div>`;

    // 站点标题解锁开关
    const titleUnlock = document.getElementById("set-titleUnlock");
    titleUnlock.addEventListener("change", () => {
      const unlocked = titleUnlock.checked;
      ["set-title", "set-subtitle", "set-logo"].forEach((id) => {
        const el = document.getElementById(id);
        el.disabled = !unlocked;
        el.style.opacity = unlocked ? "1" : "0.5";
      });
      Toast.show(unlocked ? "站点标题已解锁，可编辑" : "站点标题已锁定");
    });
    // 设置新标签页打开链接的开关状态（默认打开）
    const openInNewTabCb = document.getElementById("set-openInNewTab");
    const cfgTmp = Storage.getConfig();
    if (openInNewTabCb) {
      // 若未设置则默认 true（新标签页）
      const openNew = cfgTmp.appearance && cfgTmp.appearance.openInNewTab !== false;
      openInNewTabCb.checked = openNew;
    }

document.getElementById("set-save").addEventListener("click", saveSettings);
      document.getElementById("set-changepwd").addEventListener("click", changePassword);
      document.getElementById("set-savefile").addEventListener("click", saveToFile);
      document.getElementById("set-loadfile").addEventListener("click", loadFromFile);
      document.getElementById("set-reset").addEventListener("click", () => {
        confirmDialog("恢复默认", "将清除你的所有自定义内容，恢复到初始示例数据，确定吗？", async () => {
          Storage.resetData();
          Storage.resetConfig();
          if (FileStore) await FileStore.clearAll();
          ctx.rerender();
          document.getElementById("settingsModal").hidden = true;
          Toast.show("已恢复默认数据");
        });
      });
      document.getElementById("set-logout").addEventListener("click", () => {
        document.getElementById("settingsModal").hidden = true;
        logout();
      });

      document.getElementById("settingsModal").hidden = false;
  }

  function saveSettings() {
    const cfg = Storage.getConfig();
    cfg.site.title = val("set-title") || cfg.site.title;
    cfg.site.subtitle = val("set-subtitle") || cfg.site.subtitle;
    cfg.site.logo = val("set-logo") || cfg.site.logo;
    cfg.site.description = document.getElementById("set-desc").value;
    cfg.appearance.primaryColor = val("set-primary");
    cfg.appearance.accentColor = val("set-accent");
    cfg.appearance.cardRadius = parseInt(val("set-radius")) || 16;
    cfg.appearance.carouselInterval = parseInt(val("set-carousel")) || 4000;
    // 保存是否在新标签页打开链接的设置
    cfg.appearance.openInNewTab = document.getElementById("set-openInNewTab").checked;
    cfg.nav = cfg.nav || {};
    cfg.nav.sectionHint = val("set-sectionHint") || cfg.nav.sectionHint;
    Storage.saveConfig(cfg);
    ctx.rerender();
    Toast.show("设置已保存 ✅");
  }

  /* 关闭设置面板时自动保存（不刷页面，仅持久化到存储） */
  function autoSaveSettingsOnClose() {
    var cfg = Storage.getConfig();
    var changed = false;
    var titleEl = document.getElementById("set-title");
    var subEl = document.getElementById("set-subtitle");
    var logoEl = document.getElementById("set-logo");
    var descEl = document.getElementById("set-desc");
    var primaryEl = document.getElementById("set-primary");
    var accentEl = document.getElementById("set-accent");
    var radiusEl = document.getElementById("set-radius");
    var carouselEl = document.getElementById("set-carousel");
    var hintEl = document.getElementById("set-sectionHint");

    if (titleEl && !titleEl.disabled && val("set-title") !== cfg.site.title) { cfg.site.title = val("set-title"); changed = true; }
    if (subEl && !subEl.disabled && val("set-subtitle") !== cfg.site.subtitle) { cfg.site.subtitle = val("set-subtitle"); changed = true; }
    if (logoEl && !logoEl.disabled && val("set-logo") !== cfg.site.logo) { cfg.site.logo = val("set-logo"); changed = true; }
    if (descEl && descEl.value !== cfg.site.description) { cfg.site.description = descEl.value; changed = true; }
    if (primaryEl && val("set-primary") !== cfg.appearance.primaryColor) { cfg.appearance.primaryColor = val("set-primary"); changed = true; }
    if (accentEl && val("set-accent") !== cfg.appearance.accentColor) { cfg.appearance.accentColor = val("set-accent"); changed = true; }
    if (radiusEl) { var rv = parseInt(val("set-radius")) || 16; if (rv !== cfg.appearance.cardRadius) { cfg.appearance.cardRadius = rv; changed = true; } }
    if (carouselEl) { var cv = parseInt(val("set-carousel")) || 4000; if (cv !== cfg.appearance.carouselInterval) { cfg.appearance.carouselInterval = cv; changed = true; } }
    // 自动保存新标签页打开链接的开关
    var openInNewTabEl = document.getElementById("set-openInNewTab");
    if (openInNewTabEl) {
      var openNewVal = openInNewTabEl.checked;
      var curVal = cfg.appearance && cfg.appearance.openInNewTab !== false;
      if (openNewVal !== curVal) { cfg.appearance = cfg.appearance || {}; cfg.appearance.openInNewTab = openNewVal; changed = true; }
    }
    cfg.nav = cfg.nav || {};
    if (hintEl && val("set-sectionHint") !== cfg.nav.sectionHint) { cfg.nav.sectionHint = val("set-sectionHint"); changed = true; }

    if (changed) {
      Storage.saveConfig(cfg);
      ctx.rerender();
      Toast.show("设置已自动保存 ✅");
    }
  }
  function val(id) { const el = document.getElementById(id); return el ? el.value.trim() : ""; }

  async function changePassword() {
    const np = document.getElementById("set-newpwd").value;
    if (!np || np.length < 3) { Toast.show("密码至少 3 位"); return; }
    await Storage.setPassword(np);
    // 同步哈希到服务器 config/config.json，保持 API 认证一致
    try {
      var token = Storage.getConfig().admin.passwordHash;
      await fetch("/api/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json", "X-Admin-Token": token },
        body: JSON.stringify({ passwordHash: token })
      });
    } catch (e) { console.warn("Config sync to server failed:", e); }
    document.getElementById("set-newpwd").value = "";
    Toast.show("密码已修改 ✅");
  }

  /* ---------- 保存到文件 / 从文件加载 ---------- */
  async function saveToFile() {
    Toast.show("正在准备数据（含图片）…", 3000);
    let imagesData = {};
    if (FileStore) {
      try {
        imagesData = await FileStore.exportAllImages();
      } catch (e) {
        console.warn("Export images failed:", e);
      }
    }
    const payload = {
      exportedAt: new Date().toISOString(),
      config: Storage.getConfig(),
      data: Storage.getData(),
      images: imagesData
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "yg-backup-" + new Date().toISOString().slice(0, 10) + ".json";
    a.click();
    URL.revokeObjectURL(url);
    Toast.show("数据已保存到文件 💾（建议保存到项目 data/ 目录）");
  }

  function loadFromFile() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "application/json,.json";
    input.addEventListener("change", (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const payload = JSON.parse(reader.result);
          confirmDialog("从文件加载", "加载将覆盖当前所有内容和图片，确定吗？", async () => {
            Storage.importAll(payload);
            if (payload.images && FileStore) {
              await FileStore.clearAll();
              await FileStore.importImages(payload.images);
            }
            ctx.rerender();
            document.getElementById("settingsModal").hidden = true;
            Toast.show("数据已从文件加载 ✅");
          });
        } catch (err) {
          Toast.show("文件格式错误 ❌");
        }
      };
      reader.readAsText(file);
    });
    input.click();
  }

  /* ---------- 导入导出 ---------- */
  async function exportData() {
    Toast.show("正在准备数据（含图片）…", 3000);
    let imagesData = {};
    if (FileStore) {
      try {
        imagesData = await FileStore.exportAllImages();
      } catch (e) {
        console.warn("Export images failed:", e);
      }
    }
    const payload = {
      exportedAt: new Date().toISOString(),
      config: Storage.getConfig(),
      data: Storage.getData(),
      images: imagesData
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "yg-backup-" + new Date().toISOString().slice(0, 10) + ".json";
    a.click();
    URL.revokeObjectURL(url);
    Toast.show("数据已导出 💾");
  }
  function importData() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "application/json,.json";
    input.addEventListener("change", (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const payload = JSON.parse(reader.result);
          confirmDialog("导入数据", "导入将覆盖当前所有内容和图片，确定吗？", async () => {
            Storage.importAll(payload);
            if (payload.images && FileStore) {
              await FileStore.clearAll();
              await FileStore.importImages(payload.images);
            }
            ctx.rerender();
            document.getElementById("settingsModal").hidden = true;
            Toast.show("数据已导入 ✅");
          });
        } catch (err) {
          Toast.show("文件格式错误 ❌");
        }
      };
      reader.readAsText(file);
    });
    input.click();
  }

  /* ---------- 确认弹窗 ---------- */
  let confirmCb = null;
  function confirmDialog(title, desc, cb) {
    document.getElementById("confirmTitle").textContent = title;
    document.getElementById("confirmDesc").textContent = desc;
    confirmCb = cb;
    document.getElementById("confirmModal").hidden = false;
  }

  global.Admin = { init, openEditor, toggle, openSettings };
})(window);
