/**
 * DeepStudy MemeFocus Canvas Generator, Clips Library & Gallery Renderers
 */

const MEME_ROAST_TEMPLATES = [
  { top: 'ME: JUST 1 MINUTE BREAK', bottom: 'STUDY TRACKER: BRO IT HAS BEEN 20 MINUTES' },
  { top: 'THE COURSE PROGRESS BAR', bottom: 'WATCHING YOU OPEN ANOTHER TAB AGAIN' },
  { top: 'POV: YOU PROMISED TO LOCK IN', bottom: 'BUT CHOSE SCROLLING OVER KNOWLEDGE' },
  { top: 'YOUR BRAIN CELLS RIGHT NOW:', bottom: '"PLEASE JUST READ ONE MORE PAGE"' },
  { top: 'LOCK IN SOLDIER', bottom: 'THAT EXAM / PROJECT IS NOT FINISHING ITSELF' },
  { top: 'WAIT A SECOND...', bottom: 'THIS DOES NOT LOOK LIKE STUDYING' },
];

Object.assign(MemeFocusEngine, {
  pickRoastCaptions(ctx) {
    if (ctx.customTop || ctx.customBottom) {
      return {
        top: (ctx.customTop || 'WHEN YOU ARE NOT STUDYING').toUpperCase(),
        bottom: (ctx.customBottom || 'LOCK IN RIGHT NOW').toUpperCase(),
      };
    }

    const activeCourse = getActiveCourse();
    const meta = activeCourse ? getCourseMeta(activeCourse) : null;
    const courseLabel = (ctx.subject || activeCourse?.title || 'YOUR STUDY').slice(0, 32).toUpperCase();

    if (ctx.topic && ctx.topic !== 'Active Session' && ctx.topic !== 'Ready' && ctx.topic !== 'Unverified') {
      return {
        top: `CAUGHT DOING "${ctx.topic.slice(0, 34).toUpperCase()}"`,
        bottom: `${courseLabel} IS WAITING AT ${meta ? meta.percent : 0}%`,
      };
    }

    if (activeCourse?.type === COURSE_TYPES.PDF) {
      return {
        top: `${Math.max(0, activeCourse.totalPages - (activeCourse.currentPage || 0))} PAGES LEFT IN PDF`,
        bottom: 'AND YOU STOPPED STUDYING?! LOCK IN!',
      };
    }

    const tpl = MEME_ROAST_TEMPLATES[Math.floor(Math.random() * MEME_ROAST_TEMPLATES.length)];
    return { top: tpl.top, bottom: tpl.bottom };
  },

  buildAndRenderMeme(ctx, replaceLatest = false) {
    const { top, bottom } = this.pickRoastCaptions(ctx);
    const dataUrl = this.drawMemeCanvas(top, bottom, ctx);
    const item = {
      id: 'meme_' + Date.now(),
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      topText: top,
      bottomText: bottom,
      source: ctx.source || 'MemeFocus',
      reason: ctx.reason || '',
      dataUrl,
    };

    if (replaceLatest && this.memeGallery.length > 0) this.memeGallery[0] = item;
    else {
      this.memeGallery.unshift(item);
      if (this.memeGallery.length > 18) this.memeGallery.pop();
    }
    this.renderMemeGallery();
    return item;
  },

  drawMemeCanvas(topText, bottomText, ctx = {}) {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 420;
    const g = canvas.getContext('2d');

    const grad = g.createLinearGradient(0, 0, 640, 420);
    grad.addColorStop(0, '#1e1b4b');
    grad.addColorStop(0.5, '#4c0519');
    grad.addColorStop(1, '#090d16');
    g.fillStyle = grad;
    g.fillRect(0, 0, 640, 420);

    const rad = g.createRadialGradient(320, 210, 20, 320, 210, 260);
    rad.addColorStop(0, 'rgba(244, 63, 94, 0.35)');
    rad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    g.fillStyle = rad;
    g.fillRect(0, 0, 640, 420);

    g.textAlign = 'center';
    g.font = '88px sans-serif';
    g.fillText('🚨🤡📚', 320, 232);

    g.font = 'bold 16px JetBrains Mono, monospace';
    g.fillStyle = '#fda4af';
    g.fillText((ctx.reason || 'DETECTED NOT STUDYING').slice(0, 56).toUpperCase(), 320, 278);

    const drawImpactText = (text, startY, fromBottom = false) => {
      g.font = '900 32px Impact, Arial Black, sans-serif';
      g.lineWidth = 7;
      g.strokeStyle = '#000000';
      g.fillStyle = '#ffffff';
      g.textAlign = 'center';

      const lines = [];
      let line = '';
      for (const w of String(text || '').split(' ')) {
        const test = line ? `${line} ${w}` : w;
        if (g.measureText(test).width > 580 && line) { lines.push(line); line = w; }
        else line = test;
      }
      if (line) lines.push(line);

      const lineH = 38;
      lines.forEach((ln, idx) => {
        const y = fromBottom ? startY - (lines.length - 1 - idx) * lineH : startY + idx * lineH;
        g.strokeText(ln, 320, y);
        g.fillText(ln, 320, y);
      });
    };

    drawImpactText(topText, 52, false);
    drawImpactText(bottomText, 388, true);
    return canvas.toDataURL('image/png');
  },

  async fetchAiRoastCaption(ctx) {
    try {
      const payload = {
        model: 'qwen3.5:0.8b',
        think: false,
        stream: false,
        format: { type: 'object', properties: { top: { type: 'string' }, bottom: { type: 'string' } }, required: ['top', 'bottom'] },
        options: { temperature: 0.7, num_ctx: 1024, num_predict: 80 },
        messages: [
          { role: 'system', content: 'Write short, funny Impact-style meme captions roasting a student caught procrastinating on their screen instead of studying. Return JSON {"top":"...","bottom":"..."} max 7 words each.' },
          { role: 'user', content: `Student should be studying "${ctx.subject}" but got caught with: "${ctx.topic || ctx.reason}". Make a funny meme caption.` },
        ],
      };
      const raw = await postOllamaChat(payload);
      const parsed = safeParseOllamaJSON(raw?.message?.content || raw?.response || '', null);
      if (parsed?.top && parsed?.bottom) {
        return { top: String(parsed.top).toUpperCase(), bottom: String(parsed.bottom).toUpperCase() };
      }
    } catch (e) {}
    return null;
  },

  renderClipsLibrary() {
    const container = document.getElementById('memeClipsLibraryGrid');
    if (!container) return;
    const disabled = new Set(this.getConfig().disabledClipIds || []);
    const all = [...this.customClips, ...this.clips];

    if (all.length === 0) {
      container.innerHTML = '<div class="text-xs text-slate-500 col-span-full py-4 text-center">No clips loaded yet.</div>';
      return;
    }

    container.innerHTML = all.map((c) => {
      const enabled = !disabled.has(c.id);
      return `
        <div class="p-3 rounded-xl bg-slate-900/80 border ${enabled ? 'border-indigo-500/40' : 'border-slate-800 opacity-60'} space-y-2.5">
          <div class="relative h-28 rounded-lg overflow-hidden bg-black border border-slate-800 flex items-center justify-center">
            ${c.kind === 'video'
              ? `<video src="${escapeHtml(c.url)}" muted loop playsinline onmouseover="this.play().catch(()=>{})" onmouseout="this.pause()" class="w-full h-full object-cover"></video>`
              : c.kind === 'image'
              ? `<img src="${escapeHtml(c.url)}" class="w-full h-full object-cover" />`
              : '<i data-lucide="volume-2" class="w-8 h-8 text-cyan-400"></i>'
            }
            <span class="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/75 text-[10px] font-mono text-slate-200 uppercase">${escapeHtml(c.kind)}</span>
          </div>
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-bold text-white truncate">${escapeHtml(c.name)}</span>
            <div class="flex items-center gap-1.5 shrink-0">
              <button type="button" onclick="MemeFocusEngine.toggleClipEnabled('${escapeHtml(c.id)}')" class="px-2 py-0.5 rounded text-[10px] font-bold ${enabled ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'bg-slate-800 text-slate-400'}">
                ${enabled ? 'Active' : 'Muted'}
              </button>
              ${c.isCustom ? `<button type="button" onclick="MemeFocusEngine.removeCustomClip('${escapeHtml(c.id)}')" class="p-1 text-slate-500 hover:text-rose-400"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>` : ''}
            </div>
          </div>
        </div>
      `;
    }).join('');
    refreshIcons();
  },

  renderMemeGallery() {
    const grid = document.getElementById('memeFocusGalleryGrid');
    const countEl = document.getElementById('memeGalleryCount');
    if (countEl) countEl.textContent = `${this.memeGallery.length} generated`;
    if (!grid) return;

    if (this.memeGallery.length === 0) {
      grid.innerHTML = '<div class="col-span-full text-xs text-slate-500 italic py-6 text-center">No distraction memes generated this session yet — stay locked in or click "Make Meme Now"!</div>';
      return;
    }

    grid.innerHTML = this.memeGallery.map((m) => `
      <div class="p-2.5 rounded-xl bg-slate-900/80 border border-slate-800 space-y-2">
        <img src="${m.dataUrl}" onclick="window.openLightbox('${m.dataUrl}')" class="w-full rounded-lg cursor-pointer hover:opacity-90 transition border border-slate-700" />
        <div class="flex items-center justify-between text-[10px] text-slate-400 font-mono">
          <span>${escapeHtml(m.timestamp)} • ${escapeHtml(m.source)}</span>
          <a href="${m.dataUrl}" download="memefocus-${m.id}.png" class="text-cyan-400 hover:underline font-bold">Download PNG</a>
        </div>
      </div>
    `).join('');
  },
});

window.testMemeFocus = function (chaos = false) {
  MemeFocusEngine.triggerDistraction({
    source: 'MemeFocus Screen Preview',
    reason: chaos ? 'Chaos Mode Drill — LOCK IN NOW!' : 'Caught not studying on screen (Preview)',
    forceChaos: chaos,
  }, true);
};

window.generateCustomMemeFromUI = function () {
  const top = document.getElementById('memeMakerTopInput')?.value.trim() || '';
  const bottom = document.getElementById('memeMakerBottomInput')?.value.trim() || '';
  const meme = MemeFocusEngine.buildAndRenderMeme({
    source: 'Custom Meme Maker',
    reason: 'Manual Lock-In Reminder',
    customTop: top,
    customBottom: bottom,
  });
  const preview = document.getElementById('memeMakerPreviewImg');
  if (preview) {
    preview.src = meme.dataUrl;
    preview.classList.remove('hidden');
  }
  showToast('Meme generated & added to Hall of Shame!', 'success');
};
