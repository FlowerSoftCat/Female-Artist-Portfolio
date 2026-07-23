/**
 * carousel.js — 卡片图片轮播
 * 每张卡片支持多图自动轮播（4秒），悬停显示箭头与圆点，可手动切换。
 */
(function (global) {
  "use strict";

  const instances = []; // 保存所有轮播实例以便统一管理
  let intervalMs = 4000;

  function setInterval(ms) { intervalMs = ms || 4000; }

  /** 为指定容器创建轮播 */
  function create(container, images, opts) {
    opts = opts || {};
    if (!images || images.length === 0) return null;

    const track = document.createElement("div");
    track.className = "carousel-track";

    const slides = images.map((img, i) => {
      const slide = document.createElement("div");
      slide.className = "carousel-slide" + (i === 0 ? " active" : "");
      slide.appendChild(makeCover(img, opts.colors, opts.label));
      track.appendChild(slide);
      return slide;
    });

    const carousel = document.createElement("div");
    carousel.className = "carousel";
    carousel.appendChild(track);

    // 箭头
    let arrowsHTML = "";
    if (images.length > 1) {
      arrowsHTML = `
        <button class="carousel-arrow prev" aria-label="上一张">‹</button>
        <button class="carousel-arrow next" aria-label="下一张">›</button>
        <div class="carousel-dots">
          ${images.map((_, i) => `<span class="carousel-dot${i === 0 ? " active" : ""}" data-i="${i}"></span>`).join("")}
        </div>`;
    }
    carousel.insertAdjacentHTML("beforeend", arrowsHTML);
    container.appendChild(carousel);

    if (images.length <= 1) return { destroy() {} };

    let current = 0;
    let timer = null;

    function go(i) {
      current = (i + images.length) % images.length;
      slides.forEach((s, idx) => s.classList.toggle("active", idx === current));
      carousel.querySelectorAll(".carousel-dot").forEach((d, idx) =>
        d.classList.toggle("active", idx === current)
      );
    }
    function next() { go(current + 1); }
    function prev() { go(current - 1); }
    function start() { stop(); timer = window.setInterval(next, intervalMs); }
    function stop() { if (timer) { clearInterval(timer); timer = null; } }

    // 悬停暂停
    container.addEventListener("mouseenter", stop);
    container.addEventListener("mouseleave", start);

    // 手动控制
    const prevBtn = carousel.querySelector(".carousel-arrow.prev");
    const nextBtn = carousel.querySelector(".carousel-arrow.next");
    if (prevBtn) prevBtn.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); prev(); });
    if (nextBtn) nextBtn.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); next(); });
    carousel.querySelectorAll(".carousel-dot").forEach((d) => {
      d.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); go(+d.dataset.i); });
    });

    start();
    const inst = { start, stop, destroy: stop };
    instances.push(inst);
    return inst;
  }

  /** 生成单张封面（图片 URL 或渐变占位） */
  function makeCover(img, colors, label) {
    var cover = document.createElement("div");
    cover.className = "gradient-cover";

    // 设置渐变背景（作为无图时的占位）
    var cs = (colors && colors.length) ? colors : ["#bbb", "#ddd"];
    cover.style.background = cs.length > 1
      ? "linear-gradient(135deg, " + cs.join(", ") + ")"
      : cs[0];

    var hasImage = img && typeof img === "string" && img.trim();

    if (hasImage) {
      // 兼容旧 idb:// URL，转换为 /assets/images/ 路径
      var imgSrc = img;
      if (img.startsWith("idb://") && global.FileStore) {
        imgSrc = global.FileStore.resolveImageUrl(img);
      }
      var im = document.createElement("img");
      im.src = imgSrc;
      im.alt = label || "";
      im.loading = "lazy";
      im.addEventListener("error", function () {
        // 图片加载失败时显示文字标签
        im.style.display = "none";
        cover.classList.add("no-image");
        // 延迟添加标签以防图片加载失败
        if (label && !cover.querySelector(".gradient-cover-label")) {
          var lbl = document.createElement("span");
          lbl.className = "gradient-cover-label";
          lbl.textContent = label;
          cover.appendChild(lbl);
        }
      });
      cover.appendChild(im);
    } else {
      // 无图片时显示渐变 + 居中标签
      cover.classList.add("no-image");
      if (label) {
        var labelEl = document.createElement("span");
        labelEl.className = "gradient-cover-label";
        labelEl.textContent = label;
        cover.appendChild(labelEl);
      }
    }

    return cover;
  }

  /** 停止全部轮播（切换路由时调用） */
  function destroyAll() {
    instances.forEach((i) => i && i.destroy && i.destroy());
    instances.length = 0;
  }

  global.Carousel = { create, destroyAll, setInterval, makeCover };
})(window);
