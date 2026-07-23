/**
 * lightbox.js — 全屏图片灯箱
 * 支持：键盘左右切换、ESC 关闭、点击背景关闭、序号显示、GIF 角标
 */
(function (global) {
  "use strict";

  let items = [];
  let index = 0;
  let box, content, counter;

  function init() {
    box = document.getElementById("lightbox");
    content = document.getElementById("lightboxContent");
    counter = document.getElementById("lightboxCounter");

    document.getElementById("lightboxClose").addEventListener("click", close);
    document.getElementById("lightboxPrev").addEventListener("click", (e) => { e.stopPropagation(); go(-1); });
    document.getElementById("lightboxNext").addEventListener("click", (e) => { e.stopPropagation(); go(1); });
    box.addEventListener("click", (e) => { if (e.target === box || e.target.classList.contains("lightbox-content")) close(); });

    document.addEventListener("keydown", (e) => {
      if (box.hidden) return;
      if (e.key === "Escape") close();
      else if (e.key === "ArrowLeft") go(-1);
      else if (e.key === "ArrowRight") go(1);
    });
  }

  function render() {
    var it = items[index];
    var inner = "";
    if (it.url) {
      // 兼容旧 idb:// URL
      var imgSrc = it.url;
      if (it.url.startsWith("idb://") && global.FileStore) {
        imgSrc = global.FileStore.resolveImageUrl(it.url);
      }
      inner = '<img src="' + imgSrc + '" alt="" />';
      if (it.isGif) inner += '<span class="lightbox-gif-flag">GIF</span>';
    } else {
      // 渐变占位
      var colors = (it.colors && it.colors.length) ? it.colors : ["#888", "#aaa"];
      var grad = colors.length > 1
        ? "linear-gradient(135deg, " + colors.join(", ") + ")"
        : colors[0];
      inner = '<div class="gradient-cover" style="background:' + grad + ';width:70vw;height:70vh;"></div>';
      if (it.isGif) inner += '<span class="lightbox-gif-flag">GIF</span>';
    }
    content.innerHTML = inner;
    counter.textContent = (index + 1) + " / " + items.length;
  }

  function open(list, start) {
    items = list.slice();
    index = Math.max(0, Math.min(start || 0, items.length - 1));
    box.hidden = false;
    document.body.style.overflow = "hidden";
    render();
  }

  function go(dir) {
    index = (index + dir + items.length) % items.length;
    render();
  }

  function close() {
    if (box.hidden) return;
    box.classList.add("closing");
    setTimeout(() => {
      box.hidden = true;
      box.classList.remove("closing");
      document.body.style.overflow = "";
    }, 280);
  }

  global.Lightbox = { init, open, close };
})(window);
