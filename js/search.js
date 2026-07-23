/**
 * search.js — 全局搜索
 * 输入联想、候选列表（作者+作品混合）、匹配高亮、键盘导航、自动关闭。
 */
(function (global) {
  "use strict";

  let input, dropdown, clearBtn;
  let results = [];
  let activeIndex = -1;
  let onNavigate = null; // 路由跳转回调

  function init(navigateCb) {
    input = document.getElementById("searchInput");
    dropdown = document.getElementById("searchDropdown");
    clearBtn = document.getElementById("searchClear");
    onNavigate = navigateCb;

    input.addEventListener("input", onInput);
    input.addEventListener("focus", onInput);
    input.addEventListener("keydown", onKeydown);

    clearBtn.addEventListener("click", () => {
      input.value = "";
      clearBtn.classList.remove("show");
      close();
      input.focus();
    });

    // 点击外部关闭
    document.addEventListener("click", (e) => {
      if (!e.target.closest("#navSearch")) close();
    });
  }

  function onInput() {
    const q = input.value.trim();
    clearBtn.classList.toggle("show", q.length > 0);
    if (!q) { close(); return; }

    const data = global.Storage.getData();
    results = [];
    const ql = q.toLowerCase();

    data.creators.forEach((c) => {
      if (matchText(c.name, q) || matchText(c.alias, q) ||
          (c.tags || []).some((t) => matchText(t, q)) ||
          matchText(c.category, q)) {
        results.push({ type: "creator", id: c.id, title: c.name, sub: c.category, entity: c });
      }
      (c.works || []).forEach((w) => {
        if (matchText(w.title, q) || matchText(w.description, q) ||
            (w.tags || []).some((t) => matchText(t, q))) {
          results.push({ type: "work", id: w.id, creatorId: c.id, title: w.title, sub: c.name, entity: w });
        }
      });
    });

    results = results.slice(0, 12);
    activeIndex = results.length ? 0 : -1;
    render(q);
  }

  function matchText(text, q) {
    if (!text) return false;
    return text.toLowerCase().includes(q.toLowerCase());
  }

  function highlight(text, q) {
    if (!text) return "";
    const idx = text.toLowerCase().indexOf(q.toLowerCase());
    if (idx < 0) return escapeHtml(text);
    return escapeHtml(text.slice(0, idx)) +
      "<mark>" + escapeHtml(text.slice(idx, idx + q.length)) + "</mark>" +
      escapeHtml(text.slice(idx + q.length));
  }
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function render(q) {
    if (!results.length) {
      dropdown.innerHTML = `<div class="search-empty">未找到「${escapeHtml(q)}」相关内容</div>`;
      dropdown.hidden = false;
      return;
    }
    dropdown.innerHTML = results.map((r, i) => `
      <div class="search-item ${i === activeIndex ? "active" : ""}" data-i="${i}">
        <span class="search-item-type ${r.type}">${r.type === "creator" ? "作者" : "作品"}</span>
        <span class="search-item-main">${highlight(r.title, q)}</span>
        <span class="search-item-sub">${escapeHtml(r.sub || "")}</span>
      </div>`).join("");
    dropdown.hidden = false;

    dropdown.querySelectorAll(".search-item").forEach((el) => {
      el.addEventListener("mouseenter", () => {
        activeIndex = +el.dataset.i;
        updateActive();
      });
      el.addEventListener("click", () => {
        activeIndex = +el.dataset.i;
        confirmSelection();
      });
    });
  }

  function updateActive() {
    dropdown.querySelectorAll(".search-item").forEach((el, i) =>
      el.classList.toggle("active", i === activeIndex)
    );
  }

  function onKeydown(e) {
    if (dropdown.hidden || !results.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); activeIndex = (activeIndex + 1) % results.length; updateActive(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); activeIndex = (activeIndex - 1 + results.length) % results.length; updateActive(); }
    else if (e.key === "Enter") { e.preventDefault(); confirmSelection(); }
    else if (e.key === "Escape") { close(); }
  }

  function confirmSelection() {
    if (activeIndex < 0 || !results[activeIndex]) return;
    const r = results[activeIndex];
    input.value = "";
    clearBtn.classList.remove("show");
    close();
    if (r.type === "creator") window.open("#/creator/" + r.id, "_blank");
    else window.open("#/creator/" + r.creatorId + "/work/" + r.id, "_blank");
  }

  function close() {
    dropdown.hidden = true;
    activeIndex = -1;
  }

  global.Search = { init, close };
})(window);
