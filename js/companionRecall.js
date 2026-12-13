/**
 * DeepStudy Active Recall Quizzes, Vision Diagnostic & History Management
 */

window.filterTopicMatrix = function (filter) {
  state.selectedTopicFilter = filter;
  if (typeof renderKnowledgeMatrix === 'function') renderKnowledgeMatrix();
};

window.startTopicRecallQuiz = function (topicName) {
  window.generateRecallQuizForRecentTopics([topicName]);
};

window.generateRecallQuizForRecentTopics = async function (specificTopics = null) {
  const quizCard = document.getElementById('companionQuizCard');
  const titleText = document.getElementById('quizTitleText');
  const statusBadge = document.getElementById('quizStatusBadge');
  const container = document.getElementById('quizQuestionsContainer');
  const btnSubmit = document.getElementById('btnSubmitRecallAnswers');
  if (!quizCard || !container) return;

  quizCard.classList.remove('hidden');
  let topics = specificTopics;
  if (!topics || topics.length === 0) {
    const curTopics = state.studyCompanion.currentSession?.topics || [];
    const allTopics = Object.values(state.studyCompanion.topics || {}).map((t) => t.name);
    topics = curTopics.length > 0 ? curTopics : allTopics.slice(-3);
  }
  if (!topics || topics.length === 0) {
    const activeCourse = getActiveCourse();
    topics = [activeCourse?.title || 'Core Principles & Definitions', 'Practical Applications', 'Common Pitfalls'];
  }

  if (titleText) titleText.textContent = `Active Recall: ${topics.slice(0, 3).join(', ')}`;
  if (statusBadge) statusBadge.textContent = 'Generating with qwen3.5:0.8b...';
  if (btnSubmit) btnSubmit.disabled = true;
  container.innerHTML = '<div class="p-6 text-center text-xs text-slate-300 space-y-2"><div class="w-6 h-6 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin mx-auto"></div><p>Generating 3 targeted active recall questions...</p></div>';

  try {
    const quizData = await OllamaVisionService.generateRecallQuestions(topics);
    state.studyCompanion.activeRecall.currentQuiz = {
      id: 'quiz_' + Date.now(),
      title: quizData.title || `Verification: ${topics.join(', ')}`,
      questions: quizData.questions || [],
      startedAt: Date.now(),
    };
    if (statusBadge) statusBadge.textContent = `${quizData.questions.length} Questions`;
    if (btnSubmit) btnSubmit.disabled = false;

    container.innerHTML = quizData.questions.map((q, idx) => `
      <div class="p-4 rounded-xl bg-slate-900/80 border border-slate-800 space-y-2.5">
        <div class="flex items-center justify-between"><span class="px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-500/20 text-indigo-300 font-mono">Q${idx + 1}</span><span class="text-[11px] font-mono text-cyan-400">${escapeHtml(q.topic || 'Concept')}</span></div>
        <p class="text-xs sm:text-sm font-semibold text-white">${escapeHtml(q.question)}</p>
        <textarea data-qid="${escapeHtml(q.id)}" rows="2" placeholder="Explain in your own words..." class="recall-answer-input w-full bg-slate-950 border border-slate-700/80 rounded-xl p-3 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"></textarea>
      </div>
    `).join('');
  } catch (err) {
    container.innerHTML = `<div class="p-4 rounded-xl bg-rose-950/40 border border-rose-500/30 text-xs text-rose-300"><strong>Could not generate quiz:</strong> ${escapeHtml(err.message)}</div>`;
    if (statusBadge) statusBadge.textContent = 'Error';
  }
};

window.submitRecallQuizAnswers = async function () {
  const currentQuiz = state.studyCompanion.activeRecall?.currentQuiz;
  if (!currentQuiz || !currentQuiz.questions) return;

  const answers = [];
  document.querySelectorAll('.recall-answer-input').forEach((ta) => {
    const qid = ta.getAttribute('data-qid');
    const qObj = currentQuiz.questions.find((q) => q.id === qid);
    answers.push({ questionId: qid, topic: qObj?.topic || 'Concept', question: qObj?.question || '', keyPoints: qObj?.keyPoints || [], studentAnswer: ta.value.trim() || 'No answer provided' });
  });

  const btnSubmit = document.getElementById('btnSubmitRecallAnswers');
  const statusBadge = document.getElementById('quizStatusBadge');
  if (btnSubmit) {
    btnSubmit.disabled = true;
    btnSubmit.innerHTML = '<div class="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div><span>Evaluating...</span>';
  }
  if (statusBadge) statusBadge.textContent = 'Evaluating Answers...';

  try {
    const evalResult = await OllamaVisionService.evaluateRecallAnswers(answers);
    const score = Math.round(evalResult.overallScore || 0);
    const container = document.getElementById('quizQuestionsContainer');

    if (container) {
      container.innerHTML = `
        <div class="p-4 rounded-xl ${score >= 70 ? 'bg-emerald-950/40 border border-emerald-500/40' : 'bg-amber-950/40 border border-amber-500/40'} space-y-3">
          <div class="flex items-center justify-between"><span class="text-sm font-bold text-white">Evaluation Result</span><span class="px-3 py-1 rounded-full text-xs font-mono font-extrabold ${score >= 70 ? 'bg-emerald-500 text-slate-950' : 'bg-amber-500 text-slate-950'}">Score: ${score}%</span></div>
          <p class="text-xs text-slate-200">${escapeHtml(evalResult.summaryFeedback || 'Evaluation complete.')}</p>
        </div>
        <div class="space-y-3 pt-2">
          ${(evalResult.evaluations || []).map((ev, idx) => {
            const orig = currentQuiz.questions.find((q) => q.id === ev.questionId) || currentQuiz.questions[idx];
            return `
              <div class="p-3.5 rounded-xl bg-slate-900/80 border border-slate-800 space-y-1.5 text-xs">
                <div class="flex justify-between font-mono"><span class="font-bold text-white">Q${idx + 1}: ${escapeHtml(orig?.question || 'Question')}</span><span class="text-cyan-400 font-bold">${ev.score || 0}%</span></div>
                <div class="text-slate-300"><strong>Feedback:</strong> ${escapeHtml(ev.feedback)}</div>
                ${ev.missingConcepts?.length ? `<div class="text-[11px] text-amber-300"><strong>Missing:</strong> ${escapeHtml(ev.missingConcepts.join(', '))}</div>` : ''}
              </div>
            `;
          }).join('')}
        </div>
      `;
    }

    currentQuiz.questions.forEach((q) => {
      const tKey = (q.topic || '').toLowerCase().trim();
      if (tKey && state.studyCompanion.topics[tKey]) state.studyCompanion.topics[tKey].state = score >= 70 ? 'RECALL_VERIFIED' : 'NEEDS_REVISION';
    });

    if (score >= 70) {
      awardCompanionXp(50, `Active Recall Mastery (${score}% Score)`);
      if (window.confetti && typeof confetti === 'function') confetti({ particleCount: 90, spread: 80, origin: { y: 0.6 } });
    } else {
      awardCompanionXp(15, `Recall Attempt (${score}%)`);
    }

    if (!Array.isArray(state.studyCompanion.activeRecall.history)) state.studyCompanion.activeRecall.history = [];
    state.studyCompanion.activeRecall.history.unshift({ ...currentQuiz, evalResult, score, completedAt: new Date().toISOString() });

    if (btnSubmit) { btnSubmit.innerHTML = '<i data-lucide="check" class="w-4 h-4"></i><span>Quiz Completed</span>'; btnSubmit.disabled = true; }
    if (statusBadge) statusBadge.textContent = `Completed (${score}%)`;
    saveState();
    if (typeof renderKnowledgeMatrix === 'function') renderKnowledgeMatrix();
  } catch (err) {
    showToast('Evaluation error: ' + err.message, 'error');
    if (btnSubmit) { btnSubmit.disabled = false; btnSubmit.innerHTML = '<span>Submit for AI Evaluation</span>'; }
  }
};

let testDiagnosticImageBase64 = null;

window.openVisionTestModal = function () {
  const dropZone = document.getElementById('visionTestDropZone');
  const fileInput = document.getElementById('visionTestFileInput');
  if (dropZone && fileInput) {
    dropZone.onclick = () => fileInput.click();
    fileInput.onchange = (e) => { if (e.target.files?.[0]) handleVisionTestFile(e.target.files[0]); };
    dropZone.ondragover = (e) => { e.preventDefault(); dropZone.classList.add('border-indigo-400'); };
    dropZone.ondragleave = () => dropZone.classList.remove('border-indigo-400');
    dropZone.ondrop = (e) => { e.preventDefault(); dropZone.classList.remove('border-indigo-400'); if (e.dataTransfer.files?.[0]) handleVisionTestFile(e.dataTransfer.files[0]); };
  }
  window.openModal('modalVisionTest');
};

function handleVisionTestFile(file) {
  const reader = new FileReader();
  reader.onload = (e) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const { targetW, targetH } = getDownscaledDimensions(img.width, img.height, 1024);
      canvas.width = targetW;
      canvas.height = targetH;
      canvas.getContext('2d').drawImage(img, 0, 0, targetW, targetH);
      const jpeg = canvas.toDataURL('image/jpeg', 0.75);
      testDiagnosticImageBase64 = jpeg.replace(/^data:image\/jpeg;base64,/, '');
      const previewImg = document.getElementById('visionTestPreviewImg');
      if (previewImg) previewImg.src = jpeg;
      document.getElementById('visionTestPreviewWrapper')?.classList.remove('hidden');
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

window.clearVisionTestImage = function () {
  testDiagnosticImageBase64 = null;
  document.getElementById('visionTestPreviewWrapper')?.classList.add('hidden');
  document.getElementById('visionTestResultCard')?.classList.add('hidden');
};

window.runVisionDiagnosticTest = async function () {
  if (!testDiagnosticImageBase64) return showToast('Please upload or paste an image first.', 'warning');
  const btn = document.getElementById('btnRunVisionTest');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<div class="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div><span>Inferring...</span>';
  }
  const startTime = performance.now();
  try {
    const res = await OllamaVisionService.classifyScreenFrame(testDiagnosticImageBase64);
    const elapsedMs = Math.round(performance.now() - startTime);
    document.getElementById('visionTestResultCard')?.classList.remove('hidden');
    document.getElementById('visionTestLatencyBadge').textContent = `Latency: ${elapsedMs} ms`;
    document.getElementById('visionTestActivityBadge').textContent = res.activity_type.replace(/_/g, ' ');
    document.getElementById('visionTestSubject').textContent = res.subject || 'Unknown';
    document.getElementById('visionTestTopic').textContent = res.topic || 'Unverified';
    document.getElementById('visionTestEngagement').textContent = res.engagement || 'UNKNOWN';
    document.getElementById('visionTestConfidence').textContent = `${Math.round((res.confidence ?? 0.5) * 100)}%`;
    document.getElementById('visionTestEvidence').innerHTML = `<div>${(res.evidence || []).map((e) => `• ${escapeHtml(e)}`).join('<br/>')}</div>`;
  } catch (err) {
    showToast('Vision diagnostic failed: ' + err.message, 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = '<i data-lucide="cpu" class="w-4 h-4"></i><span>Run Vision Classification with qwen3.5:0.8b</span>'; }
    refreshIcons();
  }
};

window.exportStudyCompanionData = function () {
  const blob = new Blob([JSON.stringify({ studyCompanion: state.studyCompanion, version: '4.0', exportedAt: new Date().toISOString() }, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `deepstudy-companion-backup-${getTodayDateString()}.json`;
  a.click();
  URL.revokeObjectURL(url);
};

window.clearStudyCompanionHistory = function () {
  if (!confirm('Clear AI Study Companion session history? Your courses and XP remain preserved.')) return;
  state.studyCompanion.sessions = [];
  state.studyCompanion.currentSession.timeline = [];
  state.studyCompanion.activeRecall.history = [];
  saveState();
  if (typeof renderStudyCompanionHub === 'function') renderStudyCompanionHub();
  showToast('Companion history cleared.', 'info');
};
