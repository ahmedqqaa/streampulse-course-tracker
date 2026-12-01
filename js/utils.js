/**
 * StreamPulse Core Utilities
 * Formatting, Local Date Handling, Importers, Modals & Toast Notifications
 */

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getLocalDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getTodayDateString() {
  return getLocalDateString(new Date());
}

function formatSeconds(totalSec, forceHours = true) {
  if (isNaN(totalSec) || totalSec === null || totalSec === undefined) return '00:00:00';
  const sec = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const pad = (n) => String(n).padStart(2, '0');

  if (h > 0 || forceHours) {
    return `${pad(h)}:${pad(m)}:${pad(s)}`;
  }
  return `${pad(m)}:${pad(s)}`;
}

function formatDurationHuman(totalSec) {
  if (!totalSec || totalSec <= 0) return '0 min';
  const sec = Math.round(totalSec);
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h} hr${h > 1 ? 's' : ''}`;
  if (m > 0 && s > 0) return `${m}m ${s}s`;
  if (m > 0) return `${m} min${m !== 1 ? 's' : ''}`;
  return `${s}s`;
}

function parseTimestamp(str) {
  if (!str) return 0;
  const cleaned = String(str).trim();

  // 1. Natural language / duration formats: "1h 30m", "2h", "45 mins", "30s"
  const hrMatch = cleaned.match(/\b(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)\b/i);
  const minMatch = cleaned.match(/\b(\d+(?:\.\d+)?)\s*(?:m|min|mins|minute|minutes)\b/i);
  const secMatch = cleaned.match(/\b(\d+(?:\.\d+)?)\s*(?:s|sec|secs|second|seconds)\b/i);

  if (hrMatch || minMatch || secMatch) {
    let total = 0;
    if (hrMatch) total += parseFloat(hrMatch[1]) * 3600;
    if (minMatch) total += parseFloat(minMatch[1]) * 60;
    if (secMatch) total += parseFloat(secMatch[1]);
    return Math.round(total);
  }

  // 2. Trailing "h" like "2.5h"
  if (cleaned.toLowerCase().endsWith('h')) {
    const val = parseFloat(cleaned);
    return isNaN(val) ? 0 : Math.round(val * 3600);
  }

  // 3. Extract timestamp patterns (handles "00:15:30 / 01:45:00", "00.15.30", "15:30 / 45:00")
  if (typeof normalizeAndExtractTimestamps === 'function') {
    const extracted = normalizeAndExtractTimestamps(cleaned);
    if (extracted.length > 0) {
      const best = typeof selectBestCurrentTimestamp === 'function' ? selectBestCurrentTimestamp(extracted) : extracted[0];
      if (best) {
        const parts = best.split(':').map((p) => parseInt(p, 10));
        if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
        if (parts.length === 2) return parts[0] * 60 + parts[1];
      }
    }
  }

  // 4. Standard colon-separated fallback
  const parts = cleaned.replace(/[^0-9:]/g, '').split(':').map((p) => parseInt(p, 10));
  if (!parts.some(isNaN) && parts.length > 0) {
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 1) return parts[0];
  }

  return 0;
}

function parseYouTubeChapters(rawText) {
  if (!rawText) return [];
  const lines = rawText.split('\n');
  const chapters = [];
  const regex = /(?:\[|\b)?(\d{1,2}:\d{2}(?::\d{2})?)(?:\]|\b)?\s*[-:—]?\s*(.+)/;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const match = line.match(regex);
    if (match) {
      const timeStr = match[1];
      const title = match[2].trim().replace(/^[-:—\s]+/, '');
      const sec = parseTimestamp(timeStr);
      chapters.push({
        id: 't_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6),
        title: title || `Chapter ${chapters.length + 1}`,
        timeStr,
        timestampSeconds: sec,
        completed: false,
        completedAt: null,
      });
    }
  }
  chapters.sort((a, b) => a.timestampSeconds - b.timestampSeconds);
  return chapters;
}

/**
 * Parses PDF Table of Contents or General Study outlines.
 * Supports formats like:
 * - "Page 12 - Linear Equations" / "p.45 Regression" / "45: Chapter 3"
 * - "Chapter 1: Foundations (p. 10)"
 * - Plain checklist lines: "Review lecture slides", "- Problem Set 3"
 */
function parseStudyOutline(rawText, mode = 'pdf') {
  if (!rawText) return [];
  const lines = rawText.split('\n').map((l) => l.trim()).filter(Boolean);
  const items = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].replace(/^[-*•]\s*/, '');
    if (!line) continue;

    let pageNumber = 0;
    let title = line;

    if (mode === 'pdf') {
      // Match leading page indicator: "Page 12 - Title", "p. 45 Title", "p45: Title", "12 - Title"
      const leadMatch = line.match(/^(?:page|pg|p\.?)\s*(\d+)\s*[-:—.]?\s*(.+)$/i) ||
                        line.match(/^(\d{1,5})\s*[-:—]\s*(.+)$/);
      // Match trailing page indicator: "Chapter 1 - Intro ... 12" or "(p. 45)"
      const trailMatch = !leadMatch && (
        line.match(/^(.+?)\s*(?:\(|\[)?(?:page|pg|p\.?)\s*(\d+)(?:\)|\])?$/i) ||
        line.match(/^(.+?)\s*\.{2,}\s*(\d{1,5})$/) ||
        line.match(/^(.+?)\s+(\d{1,4})$/)
      );

      if (leadMatch) {
        pageNumber = parseInt(leadMatch[1], 10) || 0;
        title = leadMatch[2].trim();
      } else if (trailMatch) {
        title = trailMatch[1].trim().replace(/[-:—.]+$/, '').trim();
        pageNumber = parseInt(trailMatch[2], 10) || 0;
      } else {
        pageNumber = i === 0 ? 1 : 0;
      }
    }

    items.push({
      id: 't_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6),
      title: title || `Section ${items.length + 1}`,
      pageNumber,
      timestampSeconds: 0,
      completed: false,
      completedAt: null,
    });
  }

  if (mode === 'pdf') {
    items.sort((a, b) => (a.pageNumber || 0) - (b.pageNumber || 0));
  }
  return items;
}

function getApiBaseUrl() {
  return window.location.protocol === 'file:' ? 'http://localhost:3000' : '';
}

function refreshIcons() {
  if (window.lucide && typeof lucide.createIcons === 'function') {
    try {
      lucide.createIcons();
    } catch (e) {}
  }
}

function playGentleChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.08, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.5);
    });
  } catch (e) {}
}

function showToast(message, type = 'info', duration = 3500) {
  let toastContainer = document.getElementById('toastContainer');
  if (!toastContainer) {
    toastContainer = document.createElement('div');
    toastContainer.id = 'toastContainer';
    toastContainer.className = 'fixed bottom-6 right-6 z-50 flex flex-col gap-2 pointer-events-none max-w-sm';
    document.body.appendChild(toastContainer);
  }

  const toast = document.createElement('div');
  toast.className = 'pointer-events-auto flex items-center gap-2.5 px-4 py-3 rounded-2xl glass-panel bg-[#0d1324]/95 border border-slate-700/80 text-white text-xs shadow-2xl transition-all duration-300 transform translate-y-4 opacity-0';

  let iconName = 'info';
  let iconColor = 'text-cyan-400';
  if (type === 'success') {
    iconName = 'check-circle';
    iconColor = 'text-emerald-400';
  } else if (type === 'error') {
    iconName = 'alert-triangle';
    iconColor = 'text-rose-400';
  } else if (type === 'warning') {
    iconName = 'alert-circle';
    iconColor = 'text-amber-400';
  }

  toast.innerHTML = `
    <i data-lucide="${iconName}" class="w-4 h-4 ${iconColor} shrink-0"></i>
    <span class="font-medium leading-relaxed">${escapeHtml(message)}</span>
  `;

  toastContainer.appendChild(toast);
  refreshIcons();

  requestAnimationFrame(() => {
    toast.classList.remove('translate-y-4', 'opacity-0');
    toast.classList.add('translate-y-0', 'opacity-100');
  });

  setTimeout(() => {
    toast.classList.remove('translate-y-0', 'opacity-100');
    toast.classList.add('translate-y-4', 'opacity-0');
    setTimeout(() => toast.remove(), 350);
  }, duration);
}

window.showToast = showToast;

window.openModal = function (modalId) {
  const el = document.getElementById(modalId);
  if (el) {
    el.classList.remove('hidden');
    el.classList.add('flex');
    refreshIcons();
  }
};

window.closeModal = function (modalId) {
  const el = document.getElementById(modalId);
  if (el) {
    el.classList.remove('flex');
    el.classList.add('hidden');
  }
};

window.openLightbox = function (imageUrl) {
  const img = document.getElementById('lightboxImg');
  if (img) img.src = imageUrl;
  window.openModal('modalLightbox');
};
