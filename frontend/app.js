const STORAGE_API_KEY = "rak_api_base_url";
const STORAGE_HISTORY_KEY = "rak_download_history";

// The live site is connected to its backend through the same-origin /api
// proxy (see _worker.js), so the default base is empty. The settings modal
// can still override it for testing a different backend in this browser.
const DEFAULT_API_BASE = "";

let apiBase = localStorage.getItem(STORAGE_API_KEY) || DEFAULT_API_BASE;
let selectedQuality = "1080p";
let bulkQueue = [];
let channelVideos = [];
let lastAnalyzedUrl = "";
let lastAnalyzedData = null;

const $ = (id) => document.getElementById(id);

function showToast(msg, duration = 3500) {
  const toast = $("toast");
  toast.textContent = msg;
  toast.classList.remove("hidden");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => toast.classList.add("hidden"), duration);
}

function getApiUrl(path) {
  const base = apiBase.trim().replace(/\/+$/, "");
  return `${base}${path}`;
}

async function fetchJson(path, options = {}) {
  let res;
  try {
    res = await fetch(getApiUrl(path), options);
  } catch (_) {
    throw new Error("Server se rabta nahi ho saka. Thodi dair baad dobara koshish karein.");
  }
  const contentType = res.headers.get("content-type") || "";
  let data = null;
  if (contentType.includes("application/json")) {
    try {
      data = await res.json();
    } catch (_) {
      data = null;
    }
  }
  if (!res.ok) {
    const detail = data && (data.detail || data.message);
    throw new Error(detail || `Server error (${res.status}). Thodi dair baad dobara koshish karein.`);
  }
  if (!data) {
    throw new Error("Server se sahi jawab nahi mila. Backend service check karein.");
  }
  return data;
}

async function verifyAnalyzable(url) {
  return fetchJson("/api/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      url,
      quality: selectedQuality,
      remove_watermark: $("watermarkToggle").checked,
    }),
  });
}

function detectPlatform(url) {
  const low = url.toLowerCase();
  if (low.includes("tiktok.com")) return "TikTok";
  if (low.includes("youtube.com") || low.includes("youtu.be")) return "YouTube";
  if (low.includes("instagram.com")) return "Instagram";
  if (low.includes("facebook.com") || low.includes("fb.watch")) return "Facebook";
  if (low.includes("snapchat.com")) return "Snapchat";
  return "Video";
}

function platformIcon(platform) {
  const map = { TikTok: "🎵", YouTube: "▶️", Instagram: "📸", Facebook: "📘", Snapchat: "👻" };
  return map[platform] || "🎬";
}

function triggerFileDownload(url, quality, removeWatermark, prefix = "") {
  const params = new URLSearchParams({
    url,
    quality,
    remove_watermark: String(removeWatermark),
    prefix,
  });
  const dlUrl = getApiUrl(`/api/download?${params.toString()}`);
  const a = document.createElement("a");
  a.href = dlUrl;
  a.target = "_blank";
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function addHistory(item) {
  const list = JSON.parse(localStorage.getItem(STORAGE_HISTORY_KEY) || "[]");
  list.unshift({ ...item, timestamp: new Date().toLocaleString() });
  localStorage.setItem(STORAGE_HISTORY_KEY, JSON.stringify(list.slice(0, 60)));
  renderHistory();
}

function renderHistory() {
  const list = JSON.parse(localStorage.getItem(STORAGE_HISTORY_KEY) || "[]");
  const container = $("historyList");
  if (!list.length) {
    container.innerHTML = '<p class="empty-msg">No downloads yet.</p>';
    return;
  }
  container.innerHTML = list
    .map(
      (item, i) => `
    <div class="queue-item">
      <div class="queue-left">
        <div class="queue-icon">${platformIcon(item.platform)}</div>
        <div class="queue-meta">
          <div class="queue-name">${escapeHtml(item.title || item.url)}</div>
          <div class="queue-sub">${escapeHtml(item.platform)} • ${escapeHtml(item.quality)} • ${escapeHtml(item.timestamp)}</div>
        </div>
      </div>
      <div class="queue-right">
        <button class="btn-dl-sm" onclick="redownloadHistory(${i})">Download</button>
      </div>
    </div>`
    )
    .join("");
}

window.redownloadHistory = async (index) => {
  const list = JSON.parse(localStorage.getItem(STORAGE_HISTORY_KEY) || "[]");
  const item = list[index];
  if (!item) return;
  try {
    showToast("Link check ho raha hai...");
    await verifyAnalyzable(item.url);
    triggerFileDownload(item.url, item.quality || selectedQuality, $("watermarkToggle").checked);
    showToast("Download shuru ho gaya hai");
  } catch (err) {
    showToast(err.message, 5000);
  }
};

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Health Check — ONLINE only when the real backend answers with JSON.
async function checkHealth() {
  const pill = $("statusPill");
  const text = $("statusText");
  try {
    const data = await fetchJson("/api/health");
    if (data.status === "online" || data.status === "ok") {
      pill.classList.remove("offline");
      text.textContent = "ONLINE";
      return true;
    }
  } catch (_) {}
  pill.classList.add("offline");
  text.textContent = "OFFLINE";
  return false;
}

// Tabs
document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
    btn.classList.add("active");
    $(`tab-${btn.dataset.tab}`).classList.add("active");
  });
});

// Quality Pills
document.querySelectorAll(".q-pill").forEach((pill) => {
  pill.addEventListener("click", () => {
    document.querySelectorAll(".q-pill").forEach((p) => p.classList.remove("active"));
    pill.classList.add("active");
    selectedQuality = pill.dataset.quality;
  });
});

// Single Video Input clear
$("singleUrlInput").addEventListener("input", (e) => {
  $("clearSingleBtn").classList.toggle("hidden", !e.target.value.trim());
});
$("clearSingleBtn").addEventListener("click", () => {
  $("singleUrlInput").value = "";
  $("clearSingleBtn").classList.add("hidden");
  $("singlePreviewCard").classList.add("hidden");
  lastAnalyzedUrl = "";
  lastAnalyzedData = null;
});

// Single Analyze
$("analyzeBtn").addEventListener("click", async () => {
  const url = $("singleUrlInput").value.trim();
  if (!url) return showToast("Please paste a video link first");

  $("analyzeBtn").disabled = true;
  $("analyzeBtn").textContent = "ANALYZING...";
  try {
    const data = await verifyAnalyzable(url);

    lastAnalyzedUrl = url;
    lastAnalyzedData = data;
    $("previewThumb").src = data.thumbnail || "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='120' height='80'><rect width='100%' height='100%' fill='%2312161B'/></svg>";
    $("previewPlatformBadge").textContent = data.platform;
    $("previewTitle").textContent = data.title;
    $("previewPlatform").textContent = data.platform;
    $("previewDuration").textContent = data.duration;
    $("previewQuality").textContent = data.quality;
    $("singlePreviewCard").classList.remove("hidden");
    showToast("Video analyzed!");
  } catch (err) {
    showToast(err.message, 5000);
  } finally {
    $("analyzeBtn").disabled = false;
    $("analyzeBtn").textContent = "ANALYZE";
  }
});

// Single Download — verify the link with the backend first, then download.
async function handleSingleDownload() {
  const url = $("singleUrlInput").value.trim() || lastAnalyzedUrl;
  if (!url) return showToast("Please paste a video link first");

  const btn = $("downloadSingleBtn");
  btn.disabled = true;
  btn.textContent = "CHECKING...";
  try {
    let data = lastAnalyzedUrl === url ? lastAnalyzedData : null;
    if (!data) data = await verifyAnalyzable(url);
    lastAnalyzedUrl = url;
    lastAnalyzedData = data;

    triggerFileDownload(url, selectedQuality, $("watermarkToggle").checked);
    addHistory({
      url,
      title: data.title || url,
      platform: data.platform || detectPlatform(url),
      quality: selectedQuality.toUpperCase(),
    });
    showToast("Download shuru ho gaya hai");
  } catch (err) {
    showToast(err.message, 5000);
  } finally {
    btn.disabled = false;
    btn.textContent = "DOWNLOAD";
  }
}

$("downloadSingleBtn").addEventListener("click", handleSingleDownload);
$("saveAnalyzedBtn").addEventListener("click", handleSingleDownload);

// Bulk Queue
function renderBulkQueue() {
  $("queueCountLabel").textContent = `QUEUE (${bulkQueue.length})`;
  const container = $("bulkQueueList");
  if (!bulkQueue.length) {
    container.innerHTML = '<p class="empty-msg">Queue is empty. Paste links above and tap QUEUE ALL VIDEOS.</p>';
    $("bulkCompleteBanner").classList.add("hidden");
    return;
  }

  container.innerHTML = bulkQueue
    .map(
      (item, idx) => `
    <div class="queue-item">
      <div class="queue-left">
        <div class="queue-icon">${platformIcon(item.platform)}</div>
        <div class="queue-meta">
          <div class="queue-name">${escapeHtml(item.name)}</div>
          <div class="queue-sub">${escapeHtml(item.platform)} • ${escapeHtml(selectedQuality.toUpperCase())}${item.error ? ` • ${escapeHtml(item.error)}` : ""}</div>
        </div>
      </div>
      <div class="queue-right">
        <span class="badge-status ${item.status.toLowerCase()}">${item.status}</span>
        <button class="btn-dl-sm" onclick="downloadBulkItem(${idx})">Download</button>
      </div>
    </div>`
    )
    .join("");

  const startedCount = bulkQueue.filter((i) => i.status === "STARTED").length;
  const failedCount = bulkQueue.filter((i) => i.status === "FAILED").length;
  const settled = bulkQueue.every((i) => i.status === "STARTED" || i.status === "FAILED");
  if (settled && bulkQueue.length > 0) {
    $("bulkCompleteText").textContent = `Bulk queue: ${startedCount} downloads started, ${failedCount} failed`;
    $("bulkCompleteBanner").classList.remove("hidden");
  } else {
    $("bulkCompleteBanner").classList.add("hidden");
  }
}

async function startVerifiedDownload(item) {
  item.status = "CHECKING";
  item.error = "";
  renderBulkQueue();
  const data = await verifyAnalyzable(item.url);
  item.name = data.title || item.name;
  item.platform = data.platform || item.platform;
  triggerFileDownload(item.url, selectedQuality, $("watermarkToggle").checked);
  item.status = "STARTED";
  addHistory({ url: item.url, title: item.name, platform: item.platform, quality: selectedQuality.toUpperCase() });
  renderBulkQueue();
}

window.downloadBulkItem = async (idx) => {
  const item = bulkQueue[idx];
  if (!item) return;
  try {
    await startVerifiedDownload(item);
    showToast("Download shuru ho gaya hai");
  } catch (err) {
    item.status = "FAILED";
    item.error = err.message;
    renderBulkQueue();
    showToast(err.message, 5000);
  }
};

$("queueAllBtn").addEventListener("click", () => {
  const lines = $("bulkUrlsInput")
    .value.split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.startsWith("http"));
  if (!lines.length) return showToast("Paste at least one valid URL");

  bulkQueue = lines.map((url, idx) => {
    const platform = detectPlatform(url);
    return { url, platform, name: `${platform}_Video_${idx + 1}.mp4`, status: "QUEUED", error: "" };
  });
  renderBulkQueue();
  showToast(`Added ${bulkQueue.length} videos to queue`);
});

$("downloadAllBtn").addEventListener("click", async () => {
  if (!bulkQueue.length) return showToast("Queue is empty");
  const btn = $("downloadAllBtn");
  btn.disabled = true;
  let started = 0;
  let failed = 0;
  for (const item of bulkQueue) {
    try {
      await startVerifiedDownload(item);
      started += 1;
    } catch (err) {
      item.status = "FAILED";
      item.error = err.message;
      failed += 1;
      renderBulkQueue();
    }
    await new Promise((r) => setTimeout(r, 600));
  }
  btn.disabled = false;
  showToast(`Bulk queue: ${started} downloads started, ${failed} failed`, 5000);
});

$("clearQueueBtn").addEventListener("click", () => {
  bulkQueue = [];
  renderBulkQueue();
});

// Channel Scan
function renderChannelGrid() {
  const grid = $("channelGrid");
  if (!channelVideos.length) {
    grid.innerHTML = "";
    $("channelResultsHeader").classList.add("hidden");
    $("channelFooterBar").classList.add("hidden");
    return;
  }
  $("channelResultsHeader").classList.remove("hidden");
  $("channelFooterBar").classList.remove("hidden");
  $("channelFoundText").textContent = `Found ${channelVideos.length} videos`;

  grid.innerHTML = channelVideos
    .map(
      (v, idx) => `
    <div class="channel-card">
      <div class="channel-thumb-wrap">
        <img src="${escapeHtml(v.thumbnail || "")}" alt="" loading="lazy" />
        <input class="chan-check" type="checkbox" ${v.selected ? "checked" : ""} onchange="toggleChannelSelect(${idx}, this.checked)" />
        <span class="chan-duration">${escapeHtml(v.duration)}</span>
      </div>
      <div class="channel-card-body">
        <div class="channel-card-title">${escapeHtml(v.title)}</div>
        <div class="channel-card-foot">
          <span class="channel-card-meta">${escapeHtml(v.platform)} • ${escapeHtml(v.channel)} • ${escapeHtml(v.filesize)}</span>
          <button class="chan-dl-icon" type="button" onclick="downloadChannelSingle(${idx})" title="Download">⬇</button>
        </div>
      </div>
    </div>`
    )
    .join("");

  updateChannelSelectedCount();
}

function updateChannelSelectedCount() {
  const selected = channelVideos.filter((v) => v.selected).length;
  $("channelSelectedText").textContent = `${selected} of ${channelVideos.length} selected • Ready to download`;
}

window.toggleChannelSelect = (idx, checked) => {
  if (channelVideos[idx]) {
    channelVideos[idx].selected = checked;
    updateChannelSelectedCount();
  }
};

window.downloadChannelSingle = async (idx) => {
  const v = channelVideos[idx];
  if (!v) return;
  const prefix = $("channelPrefixInput").value.trim();
  try {
    showToast("Link check ho raha hai...");
    await verifyAnalyzable(v.url);
    triggerFileDownload(v.url, selectedQuality, $("watermarkToggle").checked, prefix);
    addHistory({ url: v.url, title: v.title, platform: v.platform, quality: selectedQuality.toUpperCase() });
    showToast(`Download shuru: ${v.title.slice(0, 28)}...`);
  } catch (err) {
    showToast(err.message, 5000);
  }
};

$("scanChannelBtn").addEventListener("click", async () => {
  const url = $("channelUrlInput").value.trim();
  if (!url) return showToast("Enter a channel or profile URL");

  $("scanChannelBtn").disabled = true;
  $("scanChannelBtn").textContent = "SCANNING ALL VIDEOS...";
  try {
    const data = await fetchJson("/api/channel-scan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url, prefix: $("channelPrefixInput").value.trim(), limit: 200 }),
    });

    channelVideos = (data.videos || []).map((v) => ({ ...v, selected: true }));
    renderChannelGrid();
    showToast(`Found ${channelVideos.length} videos!`);
  } catch (err) {
    showToast(err.message, 5000);
  } finally {
    $("scanChannelBtn").disabled = false;
    $("scanChannelBtn").textContent = "SCAN ALL CHANNEL VIDEOS";
  }
});

$("selectAllChannelBtn").addEventListener("click", () => {
  channelVideos.forEach((v) => (v.selected = true));
  renderChannelGrid();
});

$("clearChannelBtn").addEventListener("click", () => {
  channelVideos.forEach((v) => (v.selected = false));
  renderChannelGrid();
});

$("downloadSelectedChannelBtn").addEventListener("click", async () => {
  const selected = channelVideos.filter((v) => v.selected);
  if (!selected.length) return showToast("No videos selected");
  const prefix = $("channelPrefixInput").value.trim();
  const btn = $("downloadSelectedChannelBtn");
  btn.disabled = true;
  let started = 0;
  let failed = 0;
  for (const v of selected) {
    try {
      await verifyAnalyzable(v.url);
      triggerFileDownload(v.url, selectedQuality, $("watermarkToggle").checked, prefix);
      addHistory({ url: v.url, title: v.title, platform: v.platform, quality: selectedQuality.toUpperCase() });
      started += 1;
    } catch (_) {
      failed += 1;
    }
    await new Promise((r) => setTimeout(r, 600));
  }
  btn.disabled = false;
  showToast(`${started} downloads started, ${failed} failed`, 5000);
});

// History clear
$("clearHistoryBtn").addEventListener("click", () => {
  localStorage.removeItem(STORAGE_HISTORY_KEY);
  renderHistory();
  showToast("History cleared");
});

// API Settings Modal
$("statusPill").addEventListener("click", () => {
  $("apiBaseInput").value = apiBase;
  $("apiModal").classList.remove("hidden");
});
$("closeApiBtn").addEventListener("click", () => $("apiModal").classList.add("hidden"));
$("saveApiBtn").addEventListener("click", async () => {
  apiBase = $("apiBaseInput").value.trim();
  localStorage.setItem(STORAGE_API_KEY, apiBase);
  $("apiModal").classList.add("hidden");
  const ok = await checkHealth();
  showToast(ok ? "Backend connected" : "Backend se rabta nahi ho saka", 5000);
});

// Register PWA Service Worker
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}

renderHistory();
checkHealth();
