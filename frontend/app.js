const STORAGE_API_KEY = "rak_api_base_url";
const STORAGE_HISTORY_KEY = "rak_download_history";

let apiBase = localStorage.getItem(STORAGE_API_KEY) || "";
let selectedQuality = "1080p";
let bulkQueue = [];
let channelVideos = [];
let lastAnalyzedUrl = "";

const $ = (id) => document.getElementById(id);

function showToast(msg, duration = 3000) {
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

window.redownloadHistory = (index) => {
  const list = JSON.parse(localStorage.getItem(STORAGE_HISTORY_KEY) || "[]");
  const item = list[index];
  if (item) {
    triggerFileDownload(item.url, item.quality || selectedQuality, $("watermarkToggle").checked);
    showToast("Starting download...");
  }
};

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Health Check
async function checkHealth() {
  const pill = $("statusPill");
  const text = $("statusText");
  try {
    const res = await fetch(getApiUrl("/api/health"));
    if (res.ok) {
      pill.classList.remove("offline");
      text.textContent = "ONLINE";
      return;
    }
  } catch (_) {}
  pill.classList.add("offline");
  text.textContent = "OFFLINE";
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
});

// Single Analyze
$("analyzeBtn").addEventListener("click", async () => {
  const url = $("singleUrlInput").value.trim();
  if (!url) return showToast("Please paste a video link first");

  $("analyzeBtn").disabled = true;
  $("analyzeBtn").textContent = "ANALYZING...";
  try {
    const res = await fetch(getApiUrl("/api/analyze"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url,
        quality: selectedQuality,
        remove_watermark: $("watermarkToggle").checked,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "Analyze failed");

    lastAnalyzedUrl = url;
    $("previewThumb").src = data.thumbnail || "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='120' height='80'><rect width='100%' height='100%' fill='%2312161B'/></svg>";
    $("previewPlatformBadge").textContent = data.platform;
    $("previewTitle").textContent = data.title;
    $("previewPlatform").textContent = data.platform;
    $("previewDuration").textContent = data.duration;
    $("previewQuality").textContent = data.quality;
    $("singlePreviewCard").classList.remove("hidden");
    showToast("Video analyzed!");
  } catch (err) {
    showToast(err.message);
  } finally {
    $("analyzeBtn").disabled = false;
    $("analyzeBtn").textContent = "ANALYZE";
  }
});

// Single Download
function handleSingleDownload() {
  const url = $("singleUrlInput").value.trim() || lastAnalyzedUrl;
  if (!url) return showToast("Please paste a video link first");

  const rmWm = $("watermarkToggle").checked;
  triggerFileDownload(url, selectedQuality, rmWm);
  addHistory({
    url,
    title: $("previewTitle").textContent !== "Video Title" ? $("previewTitle").textContent : url,
    platform: detectPlatform(url),
    quality: selectedQuality.toUpperCase(),
  });
  showToast("Preparing download...");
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
          <div class="queue-sub">${escapeHtml(item.platform)} • ${escapeHtml(selectedQuality.toUpperCase())}</div>
        </div>
      </div>
      <div class="queue-right">
        <span class="badge-status ${item.status.toLowerCase()}">${item.status}</span>
        <button class="btn-dl-sm" onclick="downloadBulkItem(${idx})">Download</button>
      </div>
    </div>`
    )
    .join("");

  const doneCount = bulkQueue.filter((i) => i.status === "COMPLETED").length;
  if (doneCount === bulkQueue.length && bulkQueue.length > 0) {
    $("bulkCompleteText").textContent = `Bulk queue complete! ${doneCount} of ${bulkQueue.length} downloaded`;
    $("bulkCompleteBanner").classList.remove("hidden");
  } else {
    $("bulkCompleteBanner").classList.add("hidden");
  }
}

window.downloadBulkItem = (idx) => {
  const item = bulkQueue[idx];
  if (!item) return;
  item.status = "COMPLETED";
  triggerFileDownload(item.url, selectedQuality, $("watermarkToggle").checked);
  addHistory({ url: item.url, title: item.name, platform: item.platform, quality: selectedQuality.toUpperCase() });
  renderBulkQueue();
};

$("queueAllBtn").addEventListener("click", () => {
  const lines = $("bulkUrlsInput")
    .value.split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.startsWith("http"));
  if (!lines.length) return showToast("Paste at least one valid URL");

  bulkQueue = lines.map((url, idx) => {
    const platform = detectPlatform(url);
    return { url, platform, name: `${platform}_Video_${idx + 1}.mp4`, status: "QUEUED" };
  });
  renderBulkQueue();
  showToast(`Added ${bulkQueue.length} videos to queue`);
});

$("downloadAllBtn").addEventListener("click", async () => {
  if (!bulkQueue.length) return showToast("Queue is empty");
  for (let i = 0; i < bulkQueue.length; i++) {
    bulkQueue[i].status = "DOWNLOADING";
    renderBulkQueue();
    triggerFileDownload(bulkQueue[i].url, selectedQuality, $("watermarkToggle").checked);
    await new Promise((r) => setTimeout(r, 1100));
    bulkQueue[i].status = "COMPLETED";
    addHistory({
      url: bulkQueue[i].url,
      title: bulkQueue[i].name,
      platform: bulkQueue[i].platform,
      quality: selectedQuality.toUpperCase(),
    });
    renderBulkQueue();
  }
  showToast("Bulk queue complete!");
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
  $("channelFoundText").textContent = `Found ${channelVideos.length} real videos!`;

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

window.downloadChannelSingle = (idx) => {
  const v = channelVideos[idx];
  if (!v) return;
  const prefix = $("channelPrefixInput").value.trim();
  triggerFileDownload(v.url, selectedQuality, $("watermarkToggle").checked, prefix);
  addHistory({ url: v.url, title: v.title, platform: v.platform, quality: selectedQuality.toUpperCase() });
  showToast(`Downloading: ${v.title.slice(0, 28)}...`);
};

$("scanChannelBtn").addEventListener("click", async () => {
  const url = $("channelUrlInput").value.trim();
  if (!url) return showToast("Enter a channel or profile URL");

  $("scanChannelBtn").disabled = true;
  $("scanChannelBtn").textContent = "SCANNING ALL VIDEOS...";
  try {
    const res = await fetch(getApiUrl("/api/channel-scan"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url, prefix: $("channelPrefixInput").value.trim(), limit: 200 }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "Scan failed");

    channelVideos = (data.videos || []).map((v) => ({ ...v, selected: true }));
    renderChannelGrid();
    showToast(`Found ${channelVideos.length} videos!`);
  } catch (err) {
    showToast(err.message);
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
  showToast(`Starting download of ${selected.length} videos...`);
  for (const v of selected) {
    triggerFileDownload(v.url, selectedQuality, $("watermarkToggle").checked, prefix);
    addHistory({ url: v.url, title: v.title, platform: v.platform, quality: selectedQuality.toUpperCase() });
    await new Promise((r) => setTimeout(r, 1100));
  }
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
$("saveApiBtn").addEventListener("click", () => {
  apiBase = $("apiBaseInput").value.trim();
  localStorage.setItem(STORAGE_API_KEY, apiBase);
  $("apiModal").classList.add("hidden");
  checkHealth();
  showToast("Backend URL saved");
});

// Register PWA Service Worker
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}

renderHistory();
checkHealth();
