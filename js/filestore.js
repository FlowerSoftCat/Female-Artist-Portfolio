/**
 * filestore.js — 本地图片存储层（HTTP 文件服务器版）
 * 
 * 图片通过 server.js 提供的 API 存储在项目 assets/images/ 目录下。
 * 按多级路径组织：assets/images/{作者名}/{作品名}/{fileName}
 * 
 * API:
 *   PUT    /api/images/:path/:file  — 上传图片（path 可多级：作者名/作品名）
 *   DELETE /api/images/:path         — 删除文件夹或文件
 *   GET    /api/images/:path         — 列出文件名
 *   POST   /api/images/move          — 移动/重命名文件夹
 */
(function (global) {
  "use strict";

  var API_BASE = "/api/images/";
  // 使用可配置的媒体基础 URL，默认回退到本地 assets 路径
  var URL_PREFIX = (function(){
    try {
      var cfg = Storage.getConfig();
      return cfg.mediaBaseUrl || "/assets/images/";
    } catch(e) {
      return "/assets/images/";
    }
  })();

  /* ---------- 获取 API 认证 token ---------- */
  function getAdminToken() {
    // 优先从 localStorage 读取当前配置（管理员可能已修改密码）
    try {
      var stored = localStorage.getItem("yg_config");
      if (stored) {
        var cfg = JSON.parse(stored);
        if (cfg.admin && cfg.admin.passwordHash) return cfg.admin.passwordHash;
      }
    } catch (e) {}
    // 回退到默认配置
    var defaults = window.YG_DEFAULTS;
    return (defaults && defaults.config && defaults.config.admin && defaults.config.admin.passwordHash) || null;
  }

  /* ---------- 带认证的请求头 ---------- */
  function authHeaders(extra) {
    var headers = extra || {};
    var token = getAdminToken();
    if (token) headers["X-Admin-Token"] = token;
    return headers;
  }

  /* ---------- 初始化（无需 IndexedDB） ---------- */
  function init() {
    return Promise.resolve();
  }

  /* ---------- 存储单张图片 ---------- */
  async function storeImage(entityPath, fileName, blob) {
    var url = API_BASE + entityPath + "/" + fileName;
    var res = await fetch(url, { method: "PUT", body: blob, headers: authHeaders() });
    if (!res.ok) throw new Error("Upload failed: " + fileName);
    return entityPath + "/" + fileName;
  }

  /* ---------- 批量存储图片 ---------- */
  async function storeImages(entityPath, items) {
    // items: [{ name, blob }]
    var keys = [];
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      await storeImage(entityPath, item.name, item.blob);
      keys.push(entityPath + "/" + item.name);
    }
    return keys;
  }

  /* ---------- 获取图片 Blob（从服务器下载） ---------- */
  async function getImage(key) {
    var url = URL_PREFIX + key;
    var res = await fetch(url);
    if (!res.ok) return null;
    return await res.blob();
  }

  /* ---------- 删除单张图片 ---------- */
async function deleteImage(key) {
  // key = entityPath/fileName (path can be multi-level)
  var url = API_BASE + key;
  var res = await fetch(url, { method: "DELETE", headers: authHeaders() });
  if (!res.ok) {
    // Try to extract error details
    var errText = await res.text();
    throw new Error("Delete failed: " + res.status + " " + errText);
  }
}

  /* ---------- 删除某实体（作品/作者）的所有图片 ---------- */
  async function deleteEntityImages(entityPath) {
    var url = API_BASE + entityPath;
    try {
      await fetch(url, { method: "DELETE", headers: authHeaders() });
    } catch (e) {
      console.warn("Delete entity images failed:", e);
    }
  }

  /* ---------- 移动/重命名实体图片文件夹 ---------- */
  async function moveEntityImages(oldPath, newPath) {
    if (oldPath === newPath) return;
    try {
      var res = await fetch(API_BASE + "move", {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ from: oldPath, to: newPath })
      });
      if (!res.ok) console.warn("Move failed:", oldPath, "->", newPath);
    } catch (e) {
      console.warn("Move entity images failed:", e);
    }
  }

  /* ---------- 列出某实体的所有图片文件名 ---------- */
  async function listEntityImages(entityPath) {
    var url = API_BASE + entityPath;
    try {
      var res = await fetch(url);
      if (!res.ok) return [];
      var data = await res.json();
      return (data.files || []).map(function (f) {
        return entityPath + "/" + f;
      });
    } catch (e) {
      return [];
    }
  }

  /* ---------- URL 解析 ---------- */
  function resolveImageUrl(url) {
    if (!url || typeof url !== "string") return url;
    // 兼容旧 idb:// URL，转换为 /assets/images/ 路径
    if (url.startsWith("idb://")) {
      var key = url.slice(6);
      return URL_PREFIX + key;
    }
    return url;
  }

  /* ---------- 批量 URL 解析 ---------- */
  function resolveImageUrls(urls) {
    if (!urls || !urls.length) return [];
    return urls.map(function (u) { return resolveImageUrl(u); });
  }

  /* ---------- 分类/作者/作品 三级目录路径 ---------- */
  function getCreatorDirPath(category, name) {
    var cat = category ? sanitizeFileName(category) : "未分类";
    var author = name ? sanitizeFileName(name) : "unknown";
    return cat + "/" + author;
  }

  function getWorkDirPath(category, creatorName, workTitle) {
    var creatorDir = getCreatorDirPath(category, creatorName);
    var work = workTitle ? sanitizeFileName(workTitle) : "unknown";
    return creatorDir + "/" + work;
  }

  /* ---------- 文件名清理 ---------- */
  function sanitizeFileName(name) {
    var cleaned = name.replace(/[\\/:*?"<>|]/g, "_").trim();
    if (!cleaned) cleaned = "unnamed";
    return cleaned;
  }

  /* ---------- 获取文件扩展名 ---------- */
  function getExtension(name) {
    var idx = name.lastIndexOf(".");
    if (idx < 0 || idx === name.length - 1) return "";
    return name.slice(idx).toLowerCase();
  }

  /* ---------- 生成唯一文件名（防重名） ---------- */
  function uniqueName(baseName, existingNames) {
    var ext = getExtension(baseName);
    var stem = ext ? baseName.slice(0, -ext.length) : baseName;
    if (existingNames.indexOf(baseName) < 0) return baseName;
    for (var i = 2; i < 1000; i++) {
      var candidate = stem + "_" + i + ext;
      if (existingNames.indexOf(candidate) < 0) return candidate;
    }
    return stem + "_" + Date.now() + ext;
  }

  /* ---------- 打开文件选择器 ---------- */
  function pickImages() {
    return new Promise(function (resolve) {
      var input = document.createElement("input");
      input.type = "file";
      input.accept = "image/*";
      input.multiple = true;
      input.addEventListener("change", function (e) {
        var files = Array.from(e.target.files || []);
        resolve(files);
      });
      input.click();
    });
  }

  /* ---------- 构建 URL ---------- */
  function makeUrl(entityPath, fileName) {
    return URL_PREFIX + entityPath + "/" + fileName;
  }

  /* ---------- 从 URL 提取 key ---------- */
  function extractKey(url) {
    if (!url) return null;
    // 兼容旧 idb:// 和新 /assets/images/ 格式
    if (url.startsWith("idb://")) return url.slice(6);
    if (url.startsWith(URL_PREFIX)) return url.slice(URL_PREFIX.length);
    return null;
  }

  /* ---------- 从 URL 提取文件名 ---------- */
  function extractFileName(url) {
    var key = extractKey(url);
    if (!key) return null;
    var idx = key.lastIndexOf("/");
    return idx >= 0 ? key.slice(idx + 1) : key;
  }

  /* ---------- 导出所有图片（用于备份） ---------- */
  async function exportAllImages() {
    // 直接从 localStorage 数据中提取所有图片 URL，fetch 后转 base64
    return exportFromStorage();
  }

  // 从 localStorage 数据中提取所有图片 URL，fetch 后转 base64
  async function exportFromStorage() {
    var result = {};
    try {
      var raw = localStorage.getItem("yg_data");
      if (!raw) return result;
      var data = JSON.parse(raw);

      // 收集所有图片 URL
      var urls = [];
      (data.creators || []).forEach(function (c) {
        (c.previewImages || []).forEach(function (u) {
          if (u && u.startsWith(URL_PREFIX)) urls.push(u);
        });
        (c.works || []).forEach(function (w) {
          (w.images || []).forEach(function (u) {
            if (u && u.startsWith(URL_PREFIX)) urls.push(u);
          });
        });
      });

      // 逐个 fetch 并转 base64
      for (var i = 0; i < urls.length; i++) {
        var url = urls[i];
        var key = url.slice(URL_PREFIX.length);
        try {
          var res = await fetch(url);
          if (!res.ok) continue;
          var blob = await res.blob();
          var base64 = await blobToDataURL(blob);
          result[key] = { type: blob.type, base64: base64 };
        } catch (e) {
          console.warn("Export failed for:", key, e);
        }
      }
    } catch (e) {
      console.warn("Export from storage failed:", e);
    }
    return result;
  }

  /* ---------- 导入图片（从备份） ---------- */
  async function importImages(imagesData) {
    if (!imagesData) return;
    var keys = Object.keys(imagesData);
    for (var i = 0; i < keys.length; i++) {
      var key = keys[i];
      var item = imagesData[key];
      var idx = key.indexOf("/");
      if (idx < 0) continue;
      var entityId = key.slice(0, idx);
      var fileName = key.slice(idx + 1);
      var blob = dataURLtoBlob(item.base64, item.type);
      if (blob) {
        try {
          await storeImage(entityId, fileName, blob);
        } catch (e) {
          console.warn("Import failed for:", key, e);
        }
      }
    }
  }

  /* ---------- Blob → data URL ---------- */
  function blobToDataURL(blob) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = function () { reject(reader.error); };
      reader.readAsDataURL(blob);
    });
  }

  /* ---------- data URL → Blob ---------- */
  function dataURLtoBlob(dataURL, type) {
    try {
      var arr = dataURL.split(",");
      var mime = arr[0].match(/:(.*?);/)[1] || type;
      var bstr = atob(arr[1]);
      var u8 = new Uint8Array(bstr.length);
      for (var i = 0; i < bstr.length; i++) u8[i] = bstr.charCodeAt(i);
      return new Blob([u8], { type: mime });
    } catch (e) {
      return null;
    }
  }

  /* ---------- 清空所有图片 ---------- */
  async function clearAll() {
    // 遍历 localStorage 中的数据，按作者名删除文件夹
    try {
      var raw = localStorage.getItem("yg_data");
      if (!raw) return;
      var data = JSON.parse(raw);
      for (var i = 0; i < (data.creators || []).length; i++) {
        var c = data.creators[i];
        // 按作者名删除（含所有作品子文件夹）
        var authorPath = sanitizeFileName(c.name || "");
        if (authorPath) await deleteEntityImages(authorPath);
        // 兼容旧数据：按 ID 删除
        await deleteEntityImages(c.id);
        // 兼容旧数据：按作品 ID 删除
        for (var j = 0; j < (c.works || []).length; j++) {
          await deleteEntityImages(c.works[j].id);
        }
      }
    } catch (e) {
      console.warn("Clear all failed:", e);
    }
  }

  /* ---------- 清除缓存（兼容接口） ---------- */
  function clearCache() {}

  global.FileStore = {
    init: init,
    storeImage: storeImage,
    storeImages: storeImages,
    getImage: getImage,
    deleteImage: deleteImage,
    deleteEntityImages: deleteEntityImages,
    moveEntityImages: moveEntityImages,
    listEntityImages: listEntityImages,
    resolveImageUrl: resolveImageUrl,
    resolveImageUrls: resolveImageUrls,
    sanitizeFileName: sanitizeFileName,
    getExtension: getExtension,
    uniqueName: uniqueName,
    pickImages: pickImages,
    makeUrl: makeUrl,
    extractKey: extractKey,
    extractFileName: extractFileName,
    getCreatorDirPath: getCreatorDirPath,
    getWorkDirPath: getWorkDirPath,
    exportAllImages: exportAllImages,
    importImages: importImages,
    clearAll: clearAll,
    clearCache: clearCache
  };
})(window);
