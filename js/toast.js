/**
 * toast.js — 轻量 Toast 消息提示
 */
(function (global) {
  "use strict";
  const container = () => document.getElementById("toastContainer");

  function show(message, duration) {
    duration = duration || 2000;
    const el = document.createElement("div");
    el.className = "toast";
    el.textContent = message;
    container().appendChild(el);
    setTimeout(() => {
      el.classList.add("leaving");
      el.addEventListener("animationend", () => el.remove());
    }, duration);
  }

  global.Toast = { show };
})(window);
