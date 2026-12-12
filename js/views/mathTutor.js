import {
  getState,
  getTodayRecord,
  createInitialSeed,
  recordMathSessionResult,
  updateMathStudyNotes,
  updateWeaknessMastery
} from '../storage.js';
import {
  MATH_STAGES,
  BUG_DEFINITIONS,
  STAGE_WORKBOOK_SCOPES,
  getStageInfo,
  getRecommendedSchedule,
  renderMathHtml,
  renderTextWithMath,
  generateProblem,
  generatePracticeSet,
  gradeAnswer
} from '../services/mathEngine.js';
import {
  hasGeminiApiKey,
  prepareImageForGemini,
  reviewNotebookPhoto,
  getCachedAiProblems,
  generateAndCacheProblemBatch
} from '../services/geminiService.js';

const QUICK_SYMBOLS = [
  { label: 'x =', value: 'x = ' },
  { label: 'y =', value: 'y = ' },
  { label: '−', value: '-' },
  { label: '/', value: '/' },
  { label: 'π', value: 'π' },
  { label: 'cm²', value: 'cm²' },
  { label: 'cm³', value: 'cm³' }
];

const AUDIT_CHECK_ITEMS = [
  {
    id: 'audit_align',
    label: '「＝」を縦に揃え、1行1操作で途中式をノートに残した'
  },
  {
    id: 'audit_paren_reduce',
    label: '× と - が並ぶ箇所にカッコをつけ、約分も最後まで確認した'
  },
  {
    id: 'audit_finish_unit',
    label: '最後の x = ○・y = ax + b・単位（人 / cm² / cm³ 等）まで書き切った'
  },
  {
    id: 'audit_diagram',
    label: '図形・グラフ・回転体ではノートに見取り図・座標を描いて確認した'
  }
];

const PHOTO_CHECKLIST_LABELS = [
  { key: 'verticalAlignOk', label: '＝縦揃え・1行1操作' },
  { key: 'signAndParenOk', label: '符号・×(-)のカッコ' },
  { key: 'reductionOk', label: '約分・通分処理' },
  { key: 'finalFormAndUnitOk', label: '最終形(x=・単位)書き切り' },
  { key: 'diagramDrawnOk', label: '図形・グラフ・回転体作図' }
];

function createEmptyDraft(problem) {
  const decompLen = Array.isArray(problem?.decompositionPrompts)
    ? problem.decompositionPrompts.length
    : 0;
  return {
    rawAnswer: '',
    workMemo: '',
    checkedItemIds: [],
    decompositionAnswers: Array.from({ length: decompLen }, () => '')
  };
}

function hasMultiplyMinusWithoutParen(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) return false;
  const normalized = rawText
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[Ａ-Ｚａ-ｚ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[＊]/g, '*')
    .replace(/[✕✖]/g, '×')
    .replace(/[−ー－–—]/g, '-')
    .replace(/（/g, '(')
    .replace(/）/g, ')')
    .replace(/　/g, ' ');
  return /(?:×|\*)\s*-\s*[0-9a-zA-Z(]/.test(normalized);
}

function formatTimerMMSS(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const mm = String(Math.floor(safe / 60)).padStart(2, '0');
  const ss = String(safe % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function adaptAiProblemForTutor(rawProb, fallbackStage = 1) {
  if (!rawProb || typeof rawProb !== 'object') return null;
  const originStage = Math.min(
    5,
    Math.max(1, Number(rawProb.originStage ?? rawProb.stage ?? fallbackStage) || 1)
  );
  const targetBugs = Array.isArray(rawProb.targetBugs)
    ? rawProb.targetBugs
    : Array.isArray(rawProb.targetBugIds)
      ? rawProb.targetBugIds
      : Array.isArray(rawProb.bugIds)
        ? rawProb.bugIds
        : [];

  const rawInputCfg =
    rawProb.inputConfig && typeof rawProb.inputConfig === 'object'
      ? rawProb.inputConfig
      : {};

  const inputHint = String(
    rawInputCfg.inputHint ||
      rawInputCfg.helperText ||
      rawInputCfg.hint ||
      '途中式をノートに1行ずつ書き、最終形まで正確に書き切ってください。'
  );

  const needsDiagram =
    typeof rawProb.requiresNotebookDiagram === 'boolean'
      ? rawProb.requiresNotebookDiagram
      : rawProb.kind === 'pi_volume' || rawProb.kind === 'linear_expr' || originStage >= 4;

  const defaultDiagramHint =
    rawProb.kind === 'pi_volume'
      ? '立体の見取り図や回転体の断面・底面の半径・高さをノートに描いてから体積を求めよう。'
      : originStage === 4 || rawProb.kind === 'linear_expr'
        ? '座標軸と直線の概形・通る点の座標をノートにフリーハンドで描いて符号を確認しよう。'
        : '条件となる図形・角度・長さをノートに大きく描いて整理してから計算しよう。';

  return {
    ...rawProb,
    source: rawProb.source || 'gemini',
    stage: originStage,
    originStage,
    patternId: String(rawProb.patternId || rawProb.id || `ai_pat_${originStage}`),
    targetBugs,
    requiresNotebookDiagram: needsDiagram,
    diagramInstruction: String(rawProb.diagramInstruction || defaultDiagramHint),
    inputConfig: {
      ...rawInputCfg,
      placeholder: String(rawInputCfg.placeholder || '解答を入力'),
      inputHint
    }
  };
}

function detectWeaknessPenaltyDelta() {
  try {
    const seed = createInitialSeed();
    const list = Array.isArray(seed?.math?.weaknesses) ? seed.math.weaknesses : [];
    const maxSeedVal = list.reduce((acc, w) => Math.max(acc, Number(w?.mastery) || 0), 0);
    if (maxSeedVal > 0 && maxSeedVal <= 5) {
      return 1;
    }
  } catch {
    // 標準0〜100%スケールへフォールバック
  }
  return 10;
}

/**
 * 中2数学・厳格適応型学習ビュー（Phase 4-B: AIキャッシュ演習＆ノート写真AI添削統合版）
 * @param {HTMLElement} container
 * @param {object} ctx
 */
export function renderMathTutorView(container, ctx) {
  const { navigateTo, showToast, escapeHtml, getLocalDateString, refreshHeader } = ctx;

  let isDisposed = false;
  let listenerController = null;
  let photoSessionToken = 0;
  let aiBatchReqId = 0;

  let viewMode = 'hub'; // 'hub' | '5min' | '25min' | 'promotion'

  // ハブ画面でのAIバッチ生成ローディング・エラー状態
  let isGeneratingAiBatch = false;
  let aiBatchErrorMsg = '';

  // 各スロットごとのノート写真プレビュー・AI添削結果状態
  // key: 'five_min' | 'tf_step1' | 'tf_ai3_0'..'tf_ai3_2' | 'tf_step3_retry' | 'promo_0'..'promo_2' | 'audit_step3'
  const photoSlotStates = new Map();

  // 5分モード（および昇格テスト不合格後の弱点単元リトライ）状態
  let fiveMinSession = null;

  // 25分モード（Step 1 -> Step 2 -> Step 3 -> Summary）状態
  let twentyFiveSession = null;
  let workbookTimerIntervalId = null;

  // Stage昇格テスト（Intro -> Testing Q1..Q3 -> Result）状態
  let promotionSession = null;

  function detachListeners() {
    if (listenerController) {
      listenerController.abort();
      listenerController = null;
    }
  }

  function resetAllPhotoSlots() {
    photoSessionToken += 1;
    photoSlotStates.clear();
  }

  function resetSinglePhotoSlot(slotKey) {
    const slot = photoSlotStates.get(slotKey);
    if (slot) {
      slot.reqSeq += 1;
    }
    photoSlotStates.delete(slotKey);
  }

  function getOrCreatePhotoSlotState(slotKey) {
    if (!photoSlotStates.has(slotKey)) {
      photoSlotStates.set(slotKey, {
        reqSeq: 0,
        isPreparing: false,
        preparedImage: null,
        isReviewing: false,
        reviewResult: null,
        errorMessage: '',
        bugsApplied: false
      });
    }
    return photoSlotStates.get(slotKey);
  }

  function stopWorkbookTimer() {
    if (workbookTimerIntervalId !== null) {
      window.clearInterval(workbookTimerIntervalId);
      workbookTimerIntervalId = null;
    }
    if (twentyFiveSession) {
      twentyFiveSession.timerRunning = false;
    }
  }

  function startWorkbookTimer() {
    if (isDisposed || !twentyFiveSession) return;
    if (workbookTimerIntervalId !== null) return;

    if (twentyFiveSession.timerRemainingSec <= 0) {
      twentyFiveSession.timerRemainingSec = 900;
    }
    twentyFiveSession.timerRunning = true;
    updateWorkbookTimerDom();

    workbookTimerIntervalId = window.setInterval(() => {
      if (isDisposed || !twentyFiveSession || viewMode !== '25min' || twentyFiveSession.step !== 2) {
        stopWorkbookTimer();
        return;
      }
      twentyFiveSession.timerRemainingSec = Math.max(0, twentyFiveSession.timerRemainingSec - 1);
      updateWorkbookTimerDom();

      if (twentyFiveSession.timerRemainingSec <= 0) {
        stopWorkbookTimer();
        updateWorkbookTimerDom();
        showToast('15分タイマーが完了しました！丸つけをして結果を入力しましょう。', 'success');
      }
    }, 1000);
  }

  function updateWorkbookTimerDom() {
    if (isDisposed || !twentyFiveSession) return;
    const displayEl = container.querySelector('#workbook-timer-display');
    const toggleBtn = container.querySelector('[data-action="wb-timer-toggle"]');
    const statusBadge = container.querySelector('#workbook-timer-badge');

    if (displayEl) {
      displayEl.textContent = formatTimerMMSS(twentyFiveSession.timerRemainingSec);
    }
    if (toggleBtn) {
      toggleBtn.textContent = twentyFiveSession.timerRunning ? '一時停止' : 'タイマースタート';
      toggleBtn.className = twentyFiveSession.timerRunning
        ? 'min-h-[44px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-extrabold transition-colors cursor-pointer'
        : 'min-h-[44px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold transition-colors cursor-pointer';
    }
    if (statusBadge) {
      if (twentyFiveSession.timerRemainingSec === 0) {
        statusBadge.textContent = '15分完了';
        statusBadge.className = 'px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800';
      } else if (twentyFiveSession.timerRunning) {
        statusBadge.textContent = '計測中';
        statusBadge.className = 'px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-100 text-indigo-800';
      } else {
        statusBadge.textContent = '待機中';
        statusBadge.className = 'px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-200 text-slate-700';
      }
    }
  }

  // ============================================================
  // AIキャッシュ優先・ローカル即時フォールバック問題選択ヘルパー
  // ============================================================

  function pickProblemWithAiCache({
    stage,
    weaknesses,
    excludePatternIds = [],
    focusBugIds = [],
    preferAiCache = true
  }) {
    const excludeSet = new Set(Array.isArray(excludePatternIds) ? excludePatternIds : []);

    if (preferAiCache) {
      const cached = getCachedAiProblems(stage);
      if (cached && Array.isArray(cached.items) && cached.items.length > 0) {
        const adaptedList = cached.items
          .map((item) => adaptAiProblemForTutor(item, stage))
          .filter(Boolean);

        const unusedList = adaptedList.filter((p) => !excludeSet.has(p.patternId));

        if (unusedList.length > 0) {
          if (Array.isArray(focusBugIds) && focusBugIds.length > 0) {
            const matched = unusedList.find((p) =>
              p.targetBugs.some((b) => focusBugIds.includes(b))
            );
            if (matched) return matched;
          }
          return unusedList[0];
        }
      }
    }

    return generateProblem({
      stage,
      weaknesses,
      excludePatternIds
    });
  }

  function buildAiPriorityPracticeSet({
    stage,
    count = 3,
    weaknesses = [],
    excludePatternIds = []
  }) {
    const selected = [];
    const usedIds = new Set(Array.isArray(excludePatternIds) ? excludePatternIds : []);

    const cached = getCachedAiProblems(stage);
    if (cached && Array.isArray(cached.items) && cached.items.length > 0) {
      for (const rawItem of cached.items) {
        if (selected.length >= count) break;
        const adapted = adaptAiProblemForTutor(rawItem, stage);
        if (!adapted) continue;
        if (usedIds.has(adapted.patternId) || usedIds.has(adapted.id)) continue;
        usedIds.add(adapted.patternId);
        usedIds.add(adapted.id);
        selected.push(adapted);
      }
    }

    if (selected.length < count) {
      const localPool = generatePracticeSet({
        stage,
        count: count + 3,
        weaknesses,
        isPromotionTest: false
      });

      for (const localProb of localPool) {
        if (selected.length >= count) break;
        if (!localProb) continue;
        if (usedIds.has(localProb.patternId) || usedIds.has(localProb.id)) continue;
        usedIds.add(localProb.patternId);
        usedIds.add(localProb.id);
        selected.push(localProb);
      }

      while (selected.length < count) {
        const extra = generateProblem({
          stage,
          weaknesses,
          excludePatternIds: Array.from(usedIds)
        });
        usedIds.add(extra.patternId);
        usedIds.add(extra.id);
        selected.push(extra);
      }
    }

    return selected.slice(0, count);
  }

  // ============================================================
  // 各モード初期化・遷移ヘルパー
  // ============================================================

  function goHub() {
    stopWorkbookTimer();
    resetAllPhotoSlots();
    viewMode = 'hub';
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function startFiveMinMode(options = {}) {
    stopWorkbookTimer();
    resetAllPhotoSlots();

    const state = getState();
    const targetStage = options.targetOriginStage || state.math.currentStage;
    const prioritizedWeaknesses = options.focusBugIds?.length
      ? state.math.weaknesses.map((w) =>
          options.focusBugIds.includes(w.id) ? { ...w, mastery: 0 } : w
        )
      : state.math.weaknesses;

    const prevUsed = Array.isArray(options.excludePatternIds) ? options.excludePatternIds : [];
    const problem = pickProblemWithAiCache({
      stage: targetStage,
      weaknesses: prioritizedWeaknesses,
      excludePatternIds: prevUsed,
      focusBugIds: options.focusBugIds || [],
      preferAiCache: true
    });

    fiveMinSession = {
      sessionStage: state.math.currentStage,
      practiceOriginStage: targetStage,
      isTargetedRetry: Boolean(options.isTargetedRetry),
      focusBugIds: options.focusBugIds || [],
      problem,
      draft: createEmptyDraft(problem),
      result: null,
      savedResult: null,
      usedPatternIds: prevUsed.length >= 6 ? [problem.patternId] : [...prevUsed, problem.patternId]
    };

    viewMode = '5min';
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function startTwentyFiveMinMode() {
    stopWorkbookTimer();
    resetAllPhotoSlots();

    const state = getState();
    const currentStage = state.math.currentStage;
    const step1Problem = pickProblemWithAiCache({
      stage: currentStage,
      weaknesses: state.math.weaknesses,
      preferAiCache: true
    });

    twentyFiveSession = {
      sessionStage: currentStage,
      step: 1, // 1 | 2 | 3 | 4
      // Step 1
      step1Problem,
      step1Draft: createEmptyDraft(step1Problem),
      step1Result: null,
      step1UsedPatterns: [step1Problem.patternId],
      // Step 2
      step2SubMode: 'workbook', // 'workbook' | 'ai3'
      timerRemainingSec: 900,
      timerRunning: false,
      workbookSolved: 5,
      workbookMistakes: 0,
      aiProblems: null,
      aiDrafts: [],
      aiResults: [null, null, null],
      aiIndex: 0,
      // Step 3 (Branch A: Mistake Analysis & Retry / Branch B: Spot Audit)
      selectedMissedBugIds: [],
      mistakeNote: '',
      appendToWeaknessMemo: false,
      retryProblem: null,
      retryDraft: null,
      retryResult: null,
      auditCheckedIds: [],
      auditMemo: '',
      // Step 4 (Summary)
      savedSessionRes: null,
      finalIsPerfect: false,
      finalSummaryStats: null
    };

    viewMode = '25min';
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function startPromotionMode() {
    stopWorkbookTimer();
    resetAllPhotoSlots();

    const state = getState();
    const currentStage = state.math.currentStage;

    promotionSession = {
      testedStage: currentStage,
      phase: 'intro', // 'intro' | 'testing' | 'result'
      problems: [],
      drafts: [],
      currentIndex: 0,
      results: [],
      passed: false,
      cleanPassCount: 0,
      correctCount: 0,
      savedRes: null
    };

    viewMode = 'promotion';
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ============================================================
  // 共通コンポーネント描画：ノート写真AI添削＆抜き打ち監査ウィジェット
  // ============================================================

  function renderPhotoReviewWidgetHtml({ slotKey, contextType = 'result' }) {
    const slotAttr = contextType === 'audit' ? 'audit' : 'result';
    const apiKeyReady = hasGeminiApiKey();

    if (!apiKeyReady) {
      return `
        <div
          data-phase4-photo-slot="${slotAttr}"
          class="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5"
        >
          <div class="flex items-start gap-2.5">
            <span class="w-8 h-8 rounded-lg bg-violet-100 text-violet-700 flex items-center justify-center shrink-0 text-sm" aria-hidden="true">
              📷
            </span>
            <div class="space-y-0.5 min-w-0">
              <p class="text-xs font-extrabold text-slate-800">
                ${
                  contextType === 'audit'
                    ? 'ノート写真AI抜き打ち監査（任意・APIキー未設定）'
                    : 'ノート写真のAI 1行ずつ厳格添削（任意・APIキー未設定）'
                }
              </p>
              <p class="text-[11px] text-slate-600 leading-relaxed">
                設定画面でGemini APIキーを登録すると、手書きノートの途中式・符号・作図をAIが1行ずつ添削できます（未設定のままでも現在の採点・自己チェックで完全に学習を進められます）。
              </p>
            </div>
          </div>
          <button
            type="button"
            data-action="goto-settings"
            class="min-h-[44px] px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-xs font-bold text-indigo-700 transition-colors cursor-pointer"
          >
            設定画面でAPIキーを登録する →
          </button>
        </div>
      `;
    }

    const slotState = getOrCreatePhotoSlotState(slotKey);
    const camInputId = `photo-cam-${slotKey}`;
    const galInputId = `photo-gal-${slotKey}`;
    const prepImg = slotState.preparedImage;
    const safeDataUrl =
      prepImg &&
      typeof prepImg.dataUrl === 'string' &&
      prepImg.dataUrl.startsWith('data:image/jpeg;base64,')
        ? prepImg.dataUrl
        : '';

    const kbSize = prepImg ? Math.max(1, Math.round((Number(prepImg.byteLength) || 0) / 1024)) : 0;

    let reviewBodyHtml = '';
    if (slotState.reviewResult?.review) {
      const { review, modelUsed, usedFallback } = slotState.reviewResult;
      const verdictStyles = {
        pass: {
          badge: 'bg-emerald-100 text-emerald-900 border-emerald-300',
          box: 'border-emerald-300 bg-emerald-50/20',
          label: 'AI判定：答案クリア'
        },
        needs_polish: {
          badge: 'bg-amber-100 text-amber-900 border-amber-300',
          box: 'border-amber-300 bg-amber-50/20',
          label: 'AI判定：記述・形式に改善点あり'
        },
        error_found: {
          badge: 'bg-rose-100 text-rose-900 border-rose-300',
          box: 'border-rose-300 bg-rose-50/20',
          label: 'AI判定：途中式・計算ミスあり'
        },
        unreadable: {
          badge: 'bg-slate-200 text-slate-800 border-slate-300',
          box: 'border-slate-300 bg-slate-50',
          label: 'AI判定：文字判読困難（再撮影推奨）'
        }
      };

      const vStyle = verdictStyles[review.verdict] || verdictStyles.needs_polish;

      const auditPillsHtml = PHOTO_CHECKLIST_LABELS.map(({ key, label }) => {
        const ok = Boolean(review.checklistAudit?.[key]);
        return `
          <div class="px-2.5 py-1.5 rounded-lg border text-[11px] font-bold flex items-center justify-between gap-1.5 ${
            ok
              ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
              : 'bg-amber-50 text-amber-900 border-amber-200'
          }">
            <span class="truncate">${escapeHtml(label)}</span>
            <span class="shrink-0 font-extrabold">${ok ? '◯' : '要改善'}</span>
          </div>
        `;
      }).join('');

      const lineChecksHtml =
        Array.isArray(review.lineChecks) && review.lineChecks.length > 0
          ? `
            <div class="space-y-1.5">
              <p class="text-[11px] font-extrabold text-slate-800">1行ずつ途中式検算ログ</p>
              <div class="space-y-1.5">
                ${review.lineChecks
                  .map((lc) => {
                    const isLineOk = Boolean(lc.isOk);
                    return `
                      <div class="p-2.5 rounded-xl border ${
                        isLineOk
                          ? 'bg-white border-slate-200'
                          : 'bg-rose-50/60 border-rose-200'
                      } space-y-1">
                        <div class="flex items-center justify-between gap-2">
                          <span class="px-2 py-0.5 rounded text-[10px] font-extrabold ${
                            isLineOk
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-rose-100 text-rose-800'
                          }">
                            ${escapeHtml(lc.lineNumber)}行目 ${isLineOk ? 'OK ✓' : '要確認 !'}
                          </span>
                          <span class="text-xs font-mono text-slate-800 break-all">
                            ${
                              lc.transcribed
                                ? renderTextWithMath(lc.transcribed)
                                : '<span class="text-slate-400">（記述なし）</span>'
                            }
                          </span>
                        </div>
                        <p class="text-xs text-slate-700 leading-relaxed">
                          ${renderTextWithMath(lc.comment)}
                        </p>
                      </div>
                    `;
                  })
                  .join('')}
              </div>
            </div>
          `
          : '';

      const improvementsHtml =
        Array.isArray(review.improvementLines) && review.improvementLines.length > 0
          ? `
            <div class="p-3 rounded-xl bg-white border border-slate-200 space-y-1">
              <p class="text-[11px] font-extrabold text-slate-700">改善アクション（最大3点）</p>
              <ul class="list-disc pl-4 space-y-1 text-xs text-slate-800 leading-relaxed">
                ${review.improvementLines
                  .map((line) => `<li>${renderTextWithMath(line)}</li>`)
                  .join('')}
              </ul>
            </div>
          `
          : '';

      const detectedBugs = Array.isArray(review.detectedBugIds) ? review.detectedBugIds : [];
      const detectedBugSectionHtml =
        detectedBugs.length > 0
          ? `
            <div class="p-3 rounded-xl bg-rose-50/80 border border-rose-200 space-y-2">
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="text-[11px] font-extrabold text-rose-800">ノートから検出された弱点バグ:</span>
                ${renderBugBadgesHtml(detectedBugs)}
              </div>
              <button
                type="button"
                data-action="apply-photo-bugs"
                data-slot-key="${escapeHtml(slotKey)}"
                ${slotState.bugsApplied ? 'disabled' : ''}
                class="w-full sm:w-auto min-h-[44px] px-4 py-2 rounded-xl text-xs font-extrabold transition-colors ${
                  slotState.bugsApplied
                    ? 'bg-slate-200 text-slate-600 cursor-not-allowed'
                    : 'bg-rose-600 hover:bg-rose-700 text-white cursor-pointer'
                }"
              >
                ${
                  slotState.bugsApplied
                    ? '弱点記録へ反映済み ✓'
                    : '検出バグを弱点記録に反映する'
                }
              </button>
            </div>
          `
          : '';

      reviewBodyHtml = `
        <div class="p-3.5 rounded-xl border-2 ${vStyle.box} space-y-3 text-left">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="px-2.5 py-1 rounded-full border text-xs font-extrabold ${vStyle.badge}">
                ${escapeHtml(vStyle.label)}
              </span>
              <span class="text-xs font-bold text-slate-800">
                ${escapeHtml(review.summaryBadge)}
              </span>
            </div>
            <span class="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-mono font-semibold text-slate-600">
              ${escapeHtml(modelUsed)}${usedFallback ? ' (fallback)' : ''}
            </span>
          </div>

          <!-- できた点・成長点（事実ベース1文） -->
          <div class="p-3 rounded-xl bg-emerald-50 border border-emerald-200 space-y-0.5">
            <p class="text-[11px] font-extrabold text-emerald-800">できた点・成長ポイント</p>
            <p class="text-xs font-semibold text-emerald-950 leading-relaxed">
              ${renderTextWithMath(review.goodPoint)}
            </p>
          </div>

          <!-- 答案作成力 5観点チェック監査 -->
          <div class="space-y-1.5">
            <p class="text-[11px] font-extrabold text-slate-800">答案作成力 5観点監査</p>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              ${auditPillsHtml}
            </div>
          </div>

          ${lineChecksHtml}
          ${improvementsHtml}
          ${detectedBugSectionHtml}
        </div>
      `;
    }

    return `
      <div
        data-phase4-photo-slot="${slotAttr}"
        class="p-3.5 rounded-xl bg-violet-50/40 border border-violet-200 space-y-3 text-left"
      >
        <div class="flex items-start justify-between gap-2">
          <div class="space-y-0.5">
            <div class="flex items-center gap-1.5">
              <span class="px-2 py-0.5 rounded bg-violet-600 text-white text-[10px] font-extrabold">AI写真添削</span>
              <h5 class="text-xs font-extrabold text-slate-900">
                ${
                  contextType === 'audit'
                    ? '手元ワークのノート写真をAI抜き打ち監査'
                    : '手書きノートの途中式・作図を1行ずつAI添削'
                }
              </h5>
            </div>
            <p class="text-[11px] text-slate-600">
              長辺1280px以下に自動軽量化してから送信します（＝の縦揃え・符号・カッコ・約分・作図を厳格判定）。
            </p>
          </div>
        </div>

        <!-- 非表示ファイル入力（カメラ撮影 / ライブラリ選択） -->
        <input
          id="${escapeHtml(camInputId)}"
          type="file"
          accept="image/*"
          capture="environment"
          data-photo-file-input="camera"
          data-slot-key="${escapeHtml(slotKey)}"
          class="hidden"
        >
        <input
          id="${escapeHtml(galInputId)}"
          type="file"
          accept="image/*"
          data-photo-file-input="gallery"
          data-slot-key="${escapeHtml(slotKey)}"
          class="hidden"
        >

        ${
          slotState.isPreparing
            ? `
              <div class="p-3 rounded-xl bg-white border border-violet-200 text-xs font-bold text-violet-800 text-center">
                ノート画像を最適化・圧縮しています...
              </div>
            `
            : !prepImg
              ? `
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <label
                    for="${escapeHtml(camInputId)}"
                    class="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <span>📷 カメラで撮影</span>
                  </label>
                  <label
                    for="${escapeHtml(galInputId)}"
                    class="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <span>🖼 写真を選択</span>
                  </label>
                </div>
              `
              : `
                <div class="p-3 rounded-xl bg-white border border-slate-200 space-y-3">
                  <div class="flex items-center gap-3">
                    ${
                      safeDataUrl
                        ? `<img
                            src="${escapeHtml(safeDataUrl)}"
                            alt="ノート写真プレビュー"
                            class="w-20 h-20 object-cover rounded-lg border border-slate-200 shrink-0 bg-slate-100"
                          >`
                        : ''
                    }
                    <div class="min-w-0 flex-1 space-y-1">
                      <p class="text-xs font-extrabold text-slate-800">軽量化プレビュー完了</p>
                      <p class="text-[11px] text-slate-500 font-mono">
                        ${escapeHtml(prepImg.width)}×${escapeHtml(prepImg.height)}px ／ 約 ${escapeHtml(kbSize)} KB (JPEG)
                      </p>
                      <button
                        type="button"
                        data-action="reset-photo-slot"
                        data-slot-key="${escapeHtml(slotKey)}"
                        ${slotState.isReviewing ? 'disabled' : ''}
                        class="min-h-[44px] px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-50"
                      >
                        撮り直す・別の写真にする
                      </button>
                    </div>
                  </div>

                  ${
                    !slotState.reviewResult
                      ? `
                        <button
                          type="button"
                          data-action="run-photo-review"
                          data-slot-key="${escapeHtml(slotKey)}"
                          data-context-type="${escapeHtml(contextType)}"
                          ${slotState.isReviewing ? 'disabled' : ''}
                          class="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-extrabold transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                        >
                          ${
                            slotState.isReviewing
                              ? 'AIコーチが1行ずつ途中式・作図を検算中...'
                              : contextType === 'audit'
                                ? 'AIでノート抜き打ち監査を実行する'
                                : 'AIで1行ずつ厳格添削を実行する'
                          }
                        </button>
                      `
                      : ''
                  }
                </div>
              `
        }

        ${
          slotState.errorMessage
            ? `
              <div class="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-1">
                <p class="font-extrabold">AI写真添削エラー（ローカル学習はそのまま継続可能です）</p>
                <p>${escapeHtml(slotState.errorMessage)}</p>
              </div>
            `
            : ''
        }

        ${reviewBodyHtml}
      </div>
    `;
  }

  // ============================================================
  // 共通コンポーネント描画：問題フォーム＆採点結果ブロック
  // ============================================================

  function renderBugBadgesHtml(bugIds = []) {
    if (!Array.isArray(bugIds) || bugIds.length === 0) return '';
    return bugIds
      .map((id) => {
        const def = BUG_DEFINITIONS[id];
        const name = def ? def.shortName : id;
        return `<span class="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">${escapeHtml(name)}</span>`;
      })
      .join('');
  }

  /**
   * 共通・問題解答フォームHTMLを生成する（採点前はネタバレ要素を一切DOM出力しない）
   */
  function renderProblemFormHtml({
    formKey,
    problem,
    draft,
    isSubmitted = false,
    allowChangePattern = false,
    submitButtonLabel = '厳格採点する',
    showSubmitButton = true
  }) {
    const bugBadges = renderBugBadgesHtml(problem.targetBugs);
    const isAiGenerated = problem.source === 'gemini';
    const displayStage = problem.originStage ?? problem.stage ?? 1;
    const inputHintText =
      problem.inputConfig?.inputHint ||
      problem.inputConfig?.helperText ||
      problem.inputConfig?.hint ||
      '最終形まで正確に書き切ってください。';
    const placeholderText = problem.inputConfig?.placeholder || '解答を入力';

    const promptBodyHtml = renderTextWithMath(problem.promptText);
    const mainFormulaHtml = problem.promptLatex
      ? `
        <div class="my-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200/90 overflow-x-auto text-center">
          <div class="text-base sm:text-lg text-slate-900 inline-block min-w-0">
            ${renderMathHtml(problem.promptLatex, true)}
          </div>
        </div>
      `
      : '';

    const diagramBoxHtml = problem.requiresNotebookDiagram
      ? `
        <div class="my-3 p-3.5 rounded-xl bg-amber-50 border border-amber-300/90 space-y-1.5">
          <div class="flex items-center gap-1.5 text-xs font-extrabold text-amber-900">
            <svg class="w-4 h-4 text-amber-600 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 20h9"></path>
              <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
            </svg>
            <span>ノートに図を描いてから解こう</span>
          </div>
          <p class="text-xs text-amber-950 leading-relaxed">
            ${renderTextWithMath(problem.diagramInstruction || '')}
          </p>
        </div>
      `
      : '';

    const decompositionHtml = Array.isArray(problem.decompositionPrompts)
      ? `
        <div class="p-3.5 rounded-xl bg-indigo-50/60 border border-indigo-200/80 space-y-3">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-extrabold text-indigo-950">立式前の日本語分解ステップ（必須）</span>
            <span class="text-[11px] font-semibold text-indigo-700">立式フリーズ防止</span>
          </div>
          ${problem.decompositionPrompts
            .map((dp, idx) => {
              const val = draft.decompositionAnswers[idx] || '';
              return `
                <div>
                  <label for="decomp-${escapeHtml(formKey)}-${idx}" class="block text-xs font-bold text-slate-800 mb-1">
                    ${escapeHtml(dp.label)}
                  </label>
                  <input
                    id="decomp-${escapeHtml(formKey)}-${idx}"
                    type="text"
                    data-form-key="${escapeHtml(formKey)}"
                    data-decomp-idx="${idx}"
                    ${isSubmitted ? 'disabled' : ''}
                    value="${escapeHtml(val)}"
                    placeholder="${escapeHtml(dp.placeholder)}"
                    class="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-100 disabled:text-slate-600"
                  >
                </div>
              `;
            })
            .join('')}
        </div>
      `
      : '';

    const quickSymbolsHtml = !isSubmitted
      ? `
        <div class="pt-1.5">
          <span class="block text-[11px] font-semibold text-slate-500 mb-1">記号クイック入力（タップで挿入）</span>
          <div class="flex flex-wrap gap-1.5">
            ${QUICK_SYMBOLS.map(
              (sym) => `
                <button
                  type="button"
                  data-quick-insert="${escapeHtml(sym.value)}"
                  data-target-form="${escapeHtml(formKey)}"
                  class="min-h-[44px] min-w-[46px] px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-indigo-50 active:bg-indigo-100 text-slate-800 hover:text-indigo-800 border border-slate-200/90 text-sm font-mono font-bold transition-colors cursor-pointer"
                >
                  ${escapeHtml(sym.label)}
                </button>
              `
            ).join('')}
          </div>
        </div>
      `
      : '';

    const checklistHtml = Array.isArray(problem.checklistItems)
      ? `
        <div class="space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-xs font-extrabold text-slate-800">途中式・答案の自己チェック（クリーン合格に必須）</span>
          </div>
          <div class="space-y-1.5">
            ${problem.checklistItems
              .map((item) => {
                const isChecked = draft.checkedItemIds.includes(item.id);
                return `
                  <label
                    class="min-h-[46px] px-3 py-2 rounded-xl border flex items-center gap-3 transition-colors ${
                      isSubmitted
                        ? isChecked
                          ? 'bg-emerald-50/50 border-emerald-200 text-slate-800'
                          : 'bg-slate-50 border-slate-200 text-slate-500'
                        : isChecked
                          ? 'bg-indigo-50/70 border-indigo-300 text-slate-900 cursor-pointer'
                          : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-800 cursor-pointer'
                    }"
                  >
                    <input
                      type="checkbox"
                      data-form-key="${escapeHtml(formKey)}"
                      data-check-id="${escapeHtml(item.id)}"
                      ${isChecked ? 'checked' : ''}
                      ${isSubmitted ? 'disabled' : ''}
                      class="w-5 h-5 rounded accent-indigo-600 shrink-0"
                    >
                    <span class="text-xs font-semibold leading-snug">${escapeHtml(item.label || item.text || '')}</span>
                  </label>
                `;
              })
              .join('')}
          </div>
        </div>
      `
      : '';

    return `
      <div class="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs space-y-4" data-problem-card="${escapeHtml(formKey)}">
        <!-- 問題ヘッダー -->
        <div class="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
          <div class="space-y-1 min-w-0">
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="px-2 py-0.5 rounded-md text-[11px] font-extrabold bg-slate-800 text-white">
                Stage ${escapeHtml(displayStage)} 単元
              </span>
              ${
                isAiGenerated
                  ? '<span class="px-2 py-0.5 rounded-md text-[11px] font-extrabold bg-violet-100 text-violet-800 border border-violet-300">✨ AI特化</span>'
                  : ''
              }
              ${bugBadges}
            </div>
            <h3 class="text-sm sm:text-base font-extrabold text-slate-900 leading-snug">
              ${escapeHtml(problem.title)}
            </h3>
          </div>

          ${
            allowChangePattern && !isSubmitted
              ? `
                <button
                  type="button"
                  data-action="swap-problem"
                  data-form-key="${escapeHtml(formKey)}"
                  class="shrink-0 min-h-[44px] px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <polyline points="23 4 23 10 17 10"></polyline>
                    <polyline points="1 20 1 14 7 14"></polyline>
                    <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path>
                  </svg>
                  <span>別パターンに変更</span>
                </button>
              `
              : ''
          }
        </div>

        <!-- 問題本文・数式 -->
        <div class="text-sm text-slate-800 leading-relaxed">
          ${promptBodyHtml}
        </div>
        ${mainFormulaHtml}
        ${diagramBoxHtml}

        <!-- Stage 2 日本語分解 -->
        ${decompositionHtml}

        <!-- 最終解答入力欄 -->
        <div class="space-y-1.5">
          <label for="ans-input-${escapeHtml(formKey)}" class="block text-xs font-extrabold text-slate-800">
            最終解答欄
          </label>
          <p class="text-[11px] text-indigo-700 font-semibold">
            ${escapeHtml(inputHintText)}
          </p>
          <input
            id="ans-input-${escapeHtml(formKey)}"
            type="text"
            autocomplete="off"
            autocapitalize="off"
            spellcheck="false"
            data-form-key="${escapeHtml(formKey)}"
            data-problem-answer="true"
            ${isSubmitted ? 'disabled' : ''}
            value="${escapeHtml(draft.rawAnswer)}"
            placeholder="${escapeHtml(placeholderText)}"
            class="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl border-2 border-slate-300 bg-white text-base font-mono font-bold text-slate-900 placeholder:text-slate-400 placeholder:font-sans placeholder:font-normal focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 disabled:bg-slate-100 disabled:text-slate-700"
          >
          ${quickSymbolsHtml}
        </div>

        <!-- 途中式メモ（任意・答案作法チェック対象） -->
        <div class="space-y-1">
          <label for="work-memo-${escapeHtml(formKey)}" class="block text-xs font-bold text-slate-700">
            途中式メモ（任意：× と - のカッコ漏れ等を自動チェック）
          </label>
          <textarea
            id="work-memo-${escapeHtml(formKey)}"
            rows="2"
            data-form-key="${escapeHtml(formKey)}"
            data-problem-memo="true"
            ${isSubmitted ? 'disabled' : ''}
            placeholder="例: x = (-4) × (-3/2) = 6"
            class="w-full p-3 rounded-xl border border-slate-300 bg-white text-sm font-mono text-slate-800 placeholder:text-slate-400 placeholder:font-sans focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-100 disabled:text-slate-600"
          >${escapeHtml(draft.workMemo)}</textarea>
        </div>

        <!-- 途中式・答案自己チェックリスト -->
        ${checklistHtml}

        <!-- 採点ボタン -->
        ${
          showSubmitButton && !isSubmitted
            ? `
              <button
                type="button"
                data-action="submit-problem"
                data-form-key="${escapeHtml(formKey)}"
                class="w-full min-h-[50px] px-4 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white text-sm font-extrabold flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
              >
                <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
                  <polyline points="22 4 12 14.01 9 11.01"></polyline>
                </svg>
                <span>${escapeHtml(submitButtonLabel)}</span>
              </button>
            `
            : ''
        }
      </div>
    `;
  }

  /**
   * 共通・厳格採点結果＆模範途中式ブロックHTMLを生成する（採点後のみ呼び出す）
   */
  function renderGradingResultHtml(problem, result, questionLabel = '', slotKey = 'five_min') {
    const statusMap = {
      perfect: {
        badgeBg: 'bg-emerald-100 text-emerald-900 border-emerald-300',
        cardBorder: 'border-emerald-300 bg-emerald-50/30',
        title: 'クリーン合格（完全正解）',
        icon: `<svg class="w-5 h-5 text-emerald-600 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"></path></svg>`
      },
      needs_polish: {
        badgeBg: 'bg-amber-100 text-amber-900 border-amber-300',
        cardBorder: 'border-amber-300 bg-amber-50/30',
        title: '答えは正解（答案作法・チェックに改善点あり）',
        icon: `<svg class="w-5 h-5 text-amber-600 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>`
      },
      wrong: {
        badgeBg: 'bg-rose-100 text-rose-900 border-rose-300',
        cardBorder: 'border-rose-300 bg-rose-50/20',
        title: '不正解（書き切り・符号・約分・計算を確認）',
        icon: `<svg class="w-5 h-5 text-rose-600 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>`
      }
    };

    const st = statusMap[result.status] || statusMap.wrong;
    const detectedBugsHtml =
      Array.isArray(result.detectedBugIds) && result.detectedBugIds.length > 0
        ? `
          <div class="flex flex-wrap items-center gap-1.5 pt-1">
            <span class="text-[11px] font-bold text-rose-700">検出された要注意バグ:</span>
            ${result.detectedBugIds
              .map((bId) => {
                const def = BUG_DEFINITIONS[bId];
                return `<span class="px-2 py-0.5 rounded-md text-[11px] font-bold bg-rose-100 text-rose-800 border border-rose-200">${escapeHtml(def ? def.shortName : bId)}</span>`;
              })
              .join('')}
          </div>
        `
        : '';

    const expectedMathHtml = result.expectedLatex
      ? renderMathHtml(result.expectedLatex, false)
      : `<span class="font-mono font-bold">${escapeHtml(result.expectedDisplay)}</span>`;

    const stepsHtml = Array.isArray(problem.solutionSteps)
      ? problem.solutionSteps
          .map((step, idx) => {
            if (typeof step === 'string') {
              return `
                <div class="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                  <div class="flex items-start gap-2">
                    <span class="w-5 h-5 rounded-full bg-indigo-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                      ${idx + 1}
                    </span>
                    <div class="text-xs font-semibold text-slate-800 leading-relaxed overflow-x-auto min-w-0">
                      ${renderTextWithMath(step)}
                    </div>
                  </div>
                </div>
              `;
            }

            return `
              <div class="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5">
                <div class="flex items-start gap-2">
                  <span class="w-5 h-5 rounded-full bg-indigo-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                    ${idx + 1}
                  </span>
                  <p class="text-xs font-semibold text-slate-700 leading-relaxed">
                    ${renderTextWithMath(step?.note || '')}
                  </p>
                </div>
                ${
                  step?.latex
                    ? `<div class="overflow-x-auto pl-7">
                        <div class="text-sm text-slate-900 inline-block">
                          ${renderMathHtml(step.latex, true)}
                        </div>
                      </div>`
                    : ''
                }
              </div>
            `;
          })
          .join('')
      : '';

    return `
      <div class="bg-white rounded-2xl border-2 ${st.cardBorder} p-4 shadow-xs space-y-4">
        <!-- 判定ステータス＆正解表示 -->
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs font-extrabold ${st.badgeBg}">
            ${st.icon}
            <span>${questionLabel ? `${escapeHtml(questionLabel)}：` : ''}${st.title}</span>
          </div>
          <div class="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-800">
            正解：<span class="text-sm text-indigo-900 ml-1">${expectedMathHtml}</span>
          </div>
        </div>

        ${detectedBugsHtml}

        <!-- できた点・成長点 -->
        <div class="p-3.5 rounded-xl bg-emerald-50/90 border border-emerald-200 space-y-1">
          <p class="text-[11px] font-extrabold text-emerald-800">できた点・成長ポイント</p>
          <p class="text-xs font-semibold text-emerald-950 leading-relaxed">
            ${escapeHtml(result.goodPoint)}
          </p>
        </div>

        <!-- 改善点・次の一手（最大3行） -->
        <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200/90 space-y-1.5">
          <p class="text-[11px] font-extrabold text-slate-700">改善点・次の一手</p>
          <ul class="list-disc pl-4 space-y-1 text-xs text-slate-800 leading-relaxed">
            ${result.improvementLines
              .map((line) => `<li class="font-medium">${escapeHtml(line)}</li>`)
              .join('')}
          </ul>
        </div>

        <!-- 模範途中式ステップ（1行ずつ縦揃え） -->
        <div class="space-y-2 pt-1">
          <h4 class="text-xs font-extrabold text-slate-900">模範の途中式ステップ（ノートの行と照合しよう）</h4>
          <div class="space-y-2">
            ${stepsHtml}
          </div>
        </div>

        <!-- Phase 4 ノート写真AI添削ウィジェット -->
        ${renderPhotoReviewWidgetHtml({ slotKey, contextType: 'result' })}
      </div>
    `;
  }

  // ============================================================
  // 1. 学習ハブ画面（viewMode === 'hub'）
  // ============================================================

  function renderHubHtml() {
    const state = getState();
    const todayRecord = getTodayRecord(state);
    const schedule = getRecommendedSchedule(new Date());
    const currentStage = state.math.currentStage;
    const stageInfo = getStageInfo(currentStage);
    const clearedSet = new Set(state.math.clearedStages || []);
    const cleanStreak = Math.min(3, Math.max(0, Number(state.math.stageCleanStreak) || 0));
    const cleanStreakPct = Math.round((cleanStreak / 3) * 100);
    const suggestPromo =
      Boolean(state.math.shouldSuggestPromotion) ||
      (state.math.stageCleanStreak >= 3 && currentStage < 5);

    const is5MinRec = schedule.recommendedMode === '5min';
    const is25MinRec = schedule.recommendedMode === '25min';

    const apiKeyReady = hasGeminiApiKey();
    const cachedAi = getCachedAiProblems(currentStage);
    const cachedCount = cachedAi?.items?.length || 0;

    const stageStepperHtml = MATH_STAGES.map((stg) => {
      const isCleared = clearedSet.has(stg.stage);
      const isCurrent = stg.stage === currentStage;

      const boxCls = isCurrent
        ? 'bg-indigo-600 text-white border-indigo-600 ring-2 ring-indigo-200 font-extrabold'
        : isCleared
          ? 'bg-emerald-50 text-emerald-800 border-emerald-300 font-bold'
          : 'bg-slate-100 text-slate-400 border-slate-200 font-semibold';

      return `
        <div class="flex flex-col items-center gap-1">
          <div class="w-full py-2 px-1 rounded-xl border text-center text-xs ${boxCls}">
            ${isCleared && !isCurrent ? '✓ ' : ''}S${escapeHtml(stg.stage)}
          </div>
          <span class="text-[10px] text-center leading-tight ${isCurrent ? 'text-indigo-700 font-bold' : 'text-slate-500'} line-clamp-1">
            ${escapeHtml(stg.shortTitle.slice(0, 6))}
          </span>
        </div>
      `;
    }).join('');

    const clearedTagsHtml =
      Array.isArray(state.math.clearedItems) && state.math.clearedItems.length > 0
        ? `
          <div class="pt-3 border-t border-slate-100">
            <p class="text-[11px] font-bold text-emerald-700 mb-1.5">定着クリア済みスキル</p>
            <div class="flex flex-wrap gap-1.5">
              ${state.math.clearedItems
                .map(
                  (item) =>
                    `<span class="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-semibold">✓ ${escapeHtml(item)}</span>`
                )
                .join('')}
            </div>
          </div>
        `
        : '';

    const promoBannerHtml = suggestPromo
      ? `
        <div class="p-3.5 rounded-xl bg-amber-50 border-2 border-amber-400 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div class="space-y-0.5">
            <span class="inline-block px-2 py-0.5 rounded-md bg-amber-500 text-slate-950 text-[10px] font-extrabold">
              昇格チャンス到来
            </span>
            <p class="text-xs sm:text-sm font-extrabold text-slate-900">
              3回連続ミスなし達成！Stage ${escapeHtml(currentStage)} 昇格テストに挑戦しよう
            </p>
          </div>
          <button
            type="button"
            data-action="start-promotion"
            class="min-h-[44px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-extrabold shrink-0 transition-colors cursor-pointer"
          >
            昇格テストへ進む
          </button>
        </div>
      `
      : '';

    const aiSpecialCardHtml = apiKeyReady
      ? `
        <section class="bg-white rounded-2xl border border-violet-200 p-4 shadow-xs space-y-3">
          <div class="flex flex-wrap items-start justify-between gap-2">
            <div class="space-y-0.5">
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="px-2 py-0.5 rounded-md text-[11px] font-extrabold bg-violet-600 text-white">
                  Gemini 省エネ連携
                </span>
                ${
                  cachedCount > 0
                    ? `<span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                        AIキャッシュ優先で5分/25分演習（残り ${escapeHtml(cachedCount)} 問保存中）
                      </span>`
                    : `<span class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                        現在StageのAIキャッシュ: 0問（ローカル問題で即時開始可）
                      </span>`
                }
              </div>
              <h2 class="text-sm font-extrabold text-slate-900 mt-1">
                Stage ${escapeHtml(currentStage)} 弱点特化AI問題セット＆ノート写真添削
              </h2>
              <p class="text-xs text-slate-600 leading-relaxed">
                1回の通信で弱点バグに直結する4問を一括生成し7日間キャッシュします。採点後のノート写真1行ずつ添削・抜き打ち監査も利用可能です。
              </p>
            </div>
          </div>

          ${
            aiBatchErrorMsg
              ? `<div class="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
                  ${escapeHtml(aiBatchErrorMsg)}
                </div>`
              : ''
          }

          <div class="flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              data-action="generate-ai-batch"
              ${isGeneratingAiBatch ? 'disabled' : ''}
              class="min-h-[44px] px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-60 disabled:cursor-not-allowed text-white text-xs font-extrabold transition-colors cursor-pointer"
            >
              ${
                isGeneratingAiBatch
                  ? 'AI特化4問を生成しています...'
                  : '✨ AI特化4問を生成（キャッシュ更新）'
              }
            </button>
            ${
              cachedCount > 0
                ? `<button
                    type="button"
                    data-action="start-5min"
                    class="min-h-[44px] px-4 py-2.5 rounded-xl bg-violet-50 hover:bg-violet-100 text-violet-900 border border-violet-300 text-xs font-extrabold transition-colors cursor-pointer"
                  >
                    AIキャッシュ優先で5分演習を開始 →
                  </button>`
                : ''
            }
          </div>
        </section>
      `
      : `
        <section class="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs space-y-3">
          <div class="flex items-start gap-2.5">
            <span class="w-8 h-8 rounded-xl bg-violet-100 text-violet-700 flex items-center justify-center shrink-0 font-bold text-sm" aria-hidden="true">
              AI
            </span>
            <div class="space-y-1 min-w-0">
              <h2 class="text-sm font-extrabold text-slate-900">AI特化演習・ノート写真添削</h2>
              <p class="text-xs text-slate-600 leading-relaxed">
                設定画面でGemini APIキーを登録するとAI特化問題＆写真添削が使えます（現在はローカルエンジンで完全動作中）。
              </p>
            </div>
          </div>
          <button
            type="button"
            data-action="goto-settings"
            class="min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 text-xs font-bold text-slate-800 transition-colors cursor-pointer"
          >
            設定画面を開く
          </button>
        </section>
      `;

    const weaknessesListHtml =
      Array.isArray(state.math.weaknesses) && state.math.weaknesses.length > 0
        ? state.math.weaknesses
            .map((w) => {
              const barColor =
                w.mastery >= 80
                  ? 'bg-emerald-500'
                  : w.mastery >= 55
                    ? 'bg-indigo-600'
                    : 'bg-amber-500';
              const statusBadge =
                w.mastery >= 80
                  ? '<span class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">定着</span>'
                  : w.mastery >= 55
                    ? '<span class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">改善中</span>'
                    : '<span class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">重点対策</span>';

              return `
                <div class="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5">
                  <div class="flex items-start justify-between gap-2">
                    <div class="min-w-0 space-y-0.5">
                      <div class="flex flex-wrap items-center gap-1.5">
                        <span class="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-200 text-slate-700">Stage ${escapeHtml(w.stage || 1)}</span>
                        ${statusBadge}
                      </div>
                      <p class="text-xs font-bold text-slate-900 break-words">${escapeHtml(w.topic)}</p>
                    </div>
                    <span class="text-xs font-extrabold text-slate-800 shrink-0">${escapeHtml(w.mastery)}%</span>
                  </div>
                  ${
                    w.description
                      ? `<p class="text-[11px] text-slate-500 leading-snug">${escapeHtml(w.description)}</p>`
                      : ''
                  }
                  <div class="w-full h-2 bg-slate-200/80 rounded-full overflow-hidden">
                    <div class="h-full ${barColor} rounded-full transition-all duration-300" style="width: ${escapeHtml(w.mastery)}%"></div>
                  </div>
                </div>
              `;
            })
            .join('')
        : '<p class="text-xs text-slate-500 p-3 rounded-xl bg-slate-50 border border-slate-200">登録された弱点項目はありません（設定画面から追加できます）。</p>';

    const recentMistakes = Array.isArray(state.math.mistakeLogs)
      ? state.math.mistakeLogs.slice(0, 3)
      : [];

    const recentMistakesHtml =
      recentMistakes.length > 0
        ? `
          <details class="pt-2 border-t border-slate-100 group">
            <summary class="min-h-[44px] flex items-center justify-between text-xs font-bold text-slate-700 cursor-pointer list-none">
              <span>直近のミス・注意点ログ（最新${escapeHtml(recentMistakes.length)}件）</span>
              <span class="text-indigo-600 text-[11px] group-open:rotate-180 transition-transform">▼</span>
            </summary>
            <div class="space-y-2 pt-2">
              ${recentMistakes
                .map(
                  (log) => `
                    <div class="p-2.5 rounded-xl bg-rose-50/50 border border-rose-200/70 text-xs space-y-1">
                      <div class="flex items-center justify-between text-[11px] text-slate-500">
                        <span>${escapeHtml(log.date)}（Stage ${escapeHtml(log.stage)}・${escapeHtml(log.mode)}）</span>
                        <div class="flex gap-1">${renderBugBadgesHtml(log.missedBugIds)}</div>
                      </div>
                      ${
                        log.note
                          ? `<p class="text-xs text-slate-800 font-medium break-words">${escapeHtml(log.note)}</p>`
                          : ''
                      }
                    </div>
                  `
                )
                .join('')}
            </div>
          </details>
        `
        : '';

    return `
      <!-- A. スケジュール自動推奨バナー -->
      <section class="bg-indigo-950 text-white rounded-2xl p-4 shadow-sm space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-1.5">
            <span class="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${schedule.isBoostPeriod ? 'bg-amber-400 text-slate-950' : 'bg-indigo-500 text-white'}">
              ${escapeHtml(schedule.periodLabel)}
            </span>
            <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-white/15 text-indigo-100">
              ${escapeHtml(schedule.badgeText)}
            </span>
          </div>
          <div class="flex items-center gap-2 text-xs font-bold">
            <span class="px-2.5 py-1 rounded-lg bg-white/10 text-emerald-300">
              ${escapeHtml(state.streak.currentDays)}日連続
            </span>
            <span class="px-2.5 py-1 rounded-lg bg-white/10 text-white">
              本日 ${escapeHtml(todayRecord.mathSolved)}問
            </span>
          </div>
        </div>

        <p class="text-xs text-indigo-100 leading-relaxed">
          ${escapeHtml(schedule.reason)}
        </p>

        <div class="flex items-center justify-between gap-2 pt-1 border-t border-white/15 text-[11px] text-indigo-200">
          <span>推奨：<strong class="text-white">${is25MinRec ? '25分標準モード' : '5分クイックモード'}</strong></span>
          <span>※忙しい日は5分モード1問で連続日数を維持できます</span>
        </div>
      </section>

      <!-- B. 現在Stage進捗＆昇格テスト提案カード -->
      <section class="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs space-y-4">
        <div class="flex items-start justify-between gap-2">
          <div>
            <span class="inline-block px-2.5 py-0.5 rounded-md text-[11px] font-extrabold bg-indigo-100 text-indigo-800 mb-1">
              現在進行中カリキュラム
            </span>
            <h2 class="text-base font-extrabold text-slate-900">${escapeHtml(stageInfo.title)}</h2>
            <p class="text-xs text-slate-600 mt-0.5 leading-relaxed">${escapeHtml(stageInfo.goal)}</p>
          </div>
        </div>

        <!-- 5段階ステップインジケータ -->
        <div class="grid grid-cols-5 gap-1.5">
          ${stageStepperHtml}
        </div>

        <!-- Stage内連続ミスなし回数プログレス -->
        <div class="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5">
          <div class="flex items-center justify-between text-xs">
            <span class="font-bold text-slate-700">Stage内 連続クリーン合格</span>
            <span class="font-extrabold text-indigo-700">${escapeHtml(state.math.stageCleanStreak)} / 3 回連続</span>
          </div>
          <div class="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
            <div class="h-full bg-indigo-600 rounded-full transition-all duration-300" style="width: ${escapeHtml(cleanStreakPct)}%"></div>
          </div>
          <p class="text-[11px] text-slate-500">
            3回連続ミスなし達成で昇格テストを自動提案（前Stageの昇格テスト合格まで次Stageへは進みません）
          </p>
        </div>

        ${promoBannerHtml}
        ${clearedTagsHtml}
      </section>

      <!-- B2. AI特化演習＆キャッシュ管理カード -->
      ${aiSpecialCardHtml}

      <!-- C. 3モード選択カード -->
      <section class="space-y-3" aria-label="学習モード選択">
        <div class="flex items-center justify-between px-0.5">
          <h2 class="text-sm font-extrabold text-slate-900">学習モードを選択</h2>
          <span class="text-[11px] text-slate-500">昇格テスト3/3正解で次Stage解放</span>
        </div>

        <!-- ① 5分モード -->
        <div class="bg-white rounded-2xl border ${is5MinRec ? 'border-2 border-indigo-500 ring-1 ring-indigo-100' : 'border-slate-200/90'} p-4 shadow-xs space-y-3">
          <div class="flex items-start justify-between gap-2">
            <div class="space-y-0.5">
              <div class="flex flex-wrap items-center gap-2">
                <h3 class="text-base font-extrabold text-slate-900">① 5分モード（急所1問）</h3>
                ${
                  is5MinRec
                    ? '<span class="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-indigo-600 text-white">今日のおすすめ</span>'
                    : ''
                }
                ${
                  cachedCount > 0
                    ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-violet-100 text-violet-800 border border-violet-200">✨ AIキャッシュ優先</span>'
                    : ''
                }
              </div>
              <p class="text-xs text-slate-600">スマホとメモ1枚で重点バグを直撃する1問を厳格採点（塾がある日・忙しい日の習慣維持に最適）</p>
            </div>
          </div>
          <button
            type="button"
            data-action="start-5min"
            class="w-full min-h-[46px] px-4 py-2.5 rounded-xl ${is5MinRec ? 'bg-indigo-600 hover:bg-indigo-700 text-white' : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200'} text-sm font-extrabold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <span>5分モードを開始する（1問）</span>
          </button>
        </div>

        <!-- ② 25分モード -->
        <div class="bg-white rounded-2xl border ${is25MinRec ? 'border-2 border-indigo-500 ring-1 ring-indigo-100' : 'border-slate-200/90'} p-4 shadow-xs space-y-3">
          <div class="flex items-start justify-between gap-2">
            <div class="space-y-1 min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <h3 class="text-base font-extrabold text-slate-900">② 25分モード（AI＋手元問題集）</h3>
                ${
                  is25MinRec
                    ? '<span class="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-indigo-600 text-white">今日のおすすめ</span>'
                    : ''
                }
              </div>
              <p class="text-xs text-slate-600">前半5分ウォームアップ → 中盤15分手元ワーク（AI3問切替可） → 後半5分ミス分析または抜き打ち監査</p>
            </div>
          </div>

          <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs">
            <span class="block text-[10px] font-bold text-slate-500">現在の手元ワーク対象範囲</span>
            <span class="font-bold text-slate-800 break-words">${escapeHtml(state.math.nextWorkbookScope)}</span>
          </div>

          <button
            type="button"
            data-action="start-25min"
            class="w-full min-h-[48px] px-4 py-2.5 rounded-xl ${is25MinRec ? 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs' : 'bg-slate-800 hover:bg-slate-900 text-white'} text-sm font-extrabold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <span>25分 3ステップ演習を開始する</span>
          </button>
        </div>

        <!-- ③ Stage昇格テスト -->
        <div class="bg-white rounded-2xl border ${suggestPromo ? 'border-2 border-amber-400 bg-amber-50/20' : 'border-slate-200/90'} p-4 shadow-xs space-y-3">
          <div class="space-y-1">
            <div class="flex flex-wrap items-center gap-2">
              <h3 class="text-base font-extrabold text-slate-900">③ Stage ${escapeHtml(currentStage)} 昇格テスト（卒業判定3問）</h3>
              ${
                suggestPromo
                  ? '<span class="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-amber-500 text-slate-950">挑戦推奨</span>'
                  : ''
              }
            </div>
            <p class="text-xs text-slate-600">ヒントなし3問一括採点。途中式チェック・単位・式形式を含め <strong>3/3 完全正解</strong> のみ次Stageへ昇格します。</p>
          </div>
          <button
            type="button"
            data-action="start-promotion"
            class="w-full min-h-[46px] px-4 py-2.5 rounded-xl ${suggestPromo ? 'bg-amber-500 hover:bg-amber-600 text-slate-950' : 'bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300'} text-sm font-extrabold transition-colors cursor-pointer"
          >
            Stage ${escapeHtml(currentStage)} 昇格テストに挑戦する
          </button>
        </div>
      </section>

      <!-- D. 最新の弱点メモ＆重点5大バグ進捗 -->
      <section class="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs space-y-4">
        <div class="space-y-1.5">
          <h2 class="text-sm font-extrabold text-slate-900">最新の弱点メモ・指導指針</h2>
          <div class="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 text-xs text-slate-800 leading-relaxed break-words">
            ${escapeHtml(state.math.weaknessMemo || '弱点メモはまだ登録されていません。')}
          </div>
        </div>

        <div class="space-y-2.5">
          <div class="flex items-center justify-between">
            <h3 class="text-xs font-extrabold text-slate-800">重点5大バグ克服ステータス</h3>
            <span class="text-[11px] text-slate-500">クリーン合格で+8% / ミス検出で-6%</span>
          </div>
          ${weaknessesListHtml}
        </div>

        ${recentMistakesHtml}
      </section>
    `;
  }

  // ============================================================
  // 2. モード①：5分モード画面（viewMode === '5min'）
  // ============================================================

  function renderFiveMinHtml() {
    if (!fiveMinSession) return '';
    const { problem, draft, result, savedResult, isTargetedRetry, practiceOriginStage } = fiveMinSession;
    const isSubmitted = Boolean(result);

    const promoBannerHtml =
      savedResult?.shouldSuggestPromotion
        ? `
          <div class="bg-amber-50 border-2 border-amber-400 rounded-2xl p-4 space-y-3">
            <div class="space-y-1">
              <span class="inline-block px-2.5 py-0.5 rounded-full bg-amber-500 text-slate-950 text-[11px] font-extrabold">
                3回連続ミスなし達成！
              </span>
              <h3 class="text-sm font-extrabold text-slate-900">
                3回連続ミスなしクリア達成！次回はStage昇格テストを受けよう
              </h3>
            </div>
            <button
              type="button"
              data-action="start-promotion"
              class="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-extrabold transition-colors cursor-pointer"
            >
              今すぐ昇格テストへ進む
            </button>
          </div>
        `
        : '';

    return `
      <!-- 上部ナビバー -->
      <div class="flex items-center justify-between gap-2">
        <button
          type="button"
          data-action="go-hub"
          class="min-h-[44px] px-3 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-xs font-bold text-slate-700 flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <line x1="19" y1="12" x2="5" y2="12"></line>
            <polyline points="12 19 5 12 12 5"></polyline>
          </svg>
          <span>学習ハブへ戻る</span>
        </button>
        <span class="px-3 py-1.5 rounded-full text-xs font-extrabold bg-indigo-100 text-indigo-800">
          ${isTargetedRetry ? `弱点単元リトライ（Stage ${escapeHtml(practiceOriginStage)}）` : '5分クイック演習（急所1問）'}
        </span>
      </div>

      ${renderProblemFormHtml({
        formKey: 'five_min',
        problem,
        draft,
        isSubmitted,
        allowChangePattern: true,
        submitButtonLabel: '採点する'
      })}

      ${isSubmitted ? renderGradingResultHtml(problem, result, '', 'five_min') : ''}
      ${promoBannerHtml}

      ${
        isSubmitted
          ? `
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                data-action="five-min-next"
                class="min-h-[48px] px-4 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-extrabold transition-colors cursor-pointer"
              >
                もう1問挑戦する
              </button>
              <button
                type="button"
                data-action="go-hub"
                class="min-h-[48px] px-4 py-3 rounded-xl bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 text-sm font-bold transition-colors cursor-pointer"
              >
                学習ハブへ戻る
              </button>
            </div>
          `
          : ''
      }
    `;
  }

  // ============================================================
  // 3. モード②：25分モード画面（viewMode === '25min'）
  // ============================================================

  function hasAnyMistakeIn25Min() {
    if (!twentyFiveSession) return false;
    const step1Imperfect = !twentyFiveSession.step1Result?.isCleanPass;
    if (twentyFiveSession.step2SubMode === 'workbook') {
      return step1Imperfect || Number(twentyFiveSession.workbookMistakes) > 0;
    }
    const aiAnyImperfect = (twentyFiveSession.aiResults || []).some((r) => !r || !r.isCleanPass);
    return step1Imperfect || aiAnyImperfect;
  }

  function render25MinStepProgressHtml(currentStep) {
    const steps = [
      { num: 1, label: 'Step 1', sub: '前半5分' },
      { num: 2, label: 'Step 2', sub: '中盤15分' },
      { num: 3, label: 'Step 3', sub: '後半5分' },
      { num: 4, label: '完了', sub: '記録保存' }
    ];

    return `
      <div class="bg-white rounded-2xl border border-slate-200/90 p-3 shadow-xs">
        <div class="grid grid-cols-4 gap-1.5">
          ${steps
            .map((s) => {
              const isCurrent = s.num === currentStep;
              const isDone = s.num < currentStep;
              const cls = isCurrent
                ? 'bg-indigo-600 text-white border-indigo-600 font-extrabold'
                : isDone
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-300 font-bold'
                  : 'bg-slate-50 text-slate-400 border-slate-200 font-semibold';
              return `
                <div class="py-2 px-1.5 rounded-xl border text-center ${cls}">
                  <span class="block text-[11px] leading-tight">${isDone ? '✓ ' : ''}${escapeHtml(s.label)}</span>
                  <span class="block text-[10px] opacity-85 leading-tight mt-0.5">${escapeHtml(s.sub)}</span>
                </div>
              `;
            })
            .join('')}
        </div>
      </div>
    `;
  }

  function renderTwentyFiveMinHtml() {
    if (!twentyFiveSession) return '';
    const state = getState();
    const s = twentyFiveSession;
    const stageInfo = getStageInfo(s.sessionStage);

    const topNavHtml = `
      <div class="flex items-center justify-between gap-2">
        <button
          type="button"
          data-action="confirm-abort-25min"
          class="min-h-[44px] px-3 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-xs font-bold text-slate-700 flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <line x1="19" y1="12" x2="5" y2="12"></line>
            <polyline points="12 19 5 12 12 5"></polyline>
          </svg>
          <span>ハブへ戻る</span>
        </button>
        <span class="px-3 py-1.5 rounded-full text-xs font-extrabold bg-indigo-100 text-indigo-800">
          25分標準演習（Stage ${escapeHtml(s.sessionStage)}）
        </span>
      </div>
      ${render25MinStepProgressHtml(s.step)}
    `;

    // --- Step 1: 前半5分 ウォームアップ1問 ---
    if (s.step === 1) {
      const submitted = Boolean(s.step1Result);
      return `
        ${topNavHtml}
        <div class="bg-indigo-50/70 border border-indigo-200 rounded-2xl px-4 py-3">
          <p class="text-xs font-extrabold text-indigo-950">Step 1（前半5分）：ウォームアップ急所1問</p>
          <p class="text-xs text-slate-600 mt-0.5">まずは頭と手のフォームを整える1問です。途中式と最後の書き切りまで丁寧に行いましょう。</p>
        </div>

        ${renderProblemFormHtml({
          formKey: 'tf_step1',
          problem: s.step1Problem,
          draft: s.step1Draft,
          isSubmitted: submitted,
          allowChangePattern: true,
          submitButtonLabel: 'Step 1 を採点する'
        })}

        ${submitted ? renderGradingResultHtml(s.step1Problem, s.step1Result, 'Step 1', 'tf_step1') : ''}

        ${
          submitted
            ? `
              <button
                type="button"
                data-action="tf-goto-step2"
                class="w-full min-h-[50px] px-4 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-extrabold flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
              >
                <span>Step 2（中盤15分・手元問題集）へ進む</span>
                <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <line x1="5" y1="12" x2="19" y2="12"></line>
                  <polyline points="12 5 19 12 12 19"></polyline>
                </svg>
              </button>
            `
            : ''
        }
      `;
    }

    // --- Step 2: 中盤15分 手元問題集連動 ＆ AI3問切替 ---
    if (s.step === 2) {
      if (s.step2SubMode === 'workbook') {
        const scopeText = state.math.nextWorkbookScope || STAGE_WORKBOOK_SCOPES[s.sessionStage];
        return `
          ${topNavHtml}
          <section class="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs space-y-4">
            <div class="flex items-start justify-between gap-2">
              <div>
                <span class="inline-block px-2.5 py-0.5 rounded-md text-[11px] font-extrabold bg-indigo-100 text-indigo-800 mb-1">
                  Step 2（中盤15分）：手元問題集モード
                </span>
                <h3 class="text-base font-extrabold text-slate-900">手元テキスト・ワーク演習</h3>
              </div>
              <span id="workbook-timer-badge" class="px-2.5 py-0.5 rounded-full text-[11px] font-bold ${s.timerRunning ? 'bg-indigo-100 text-indigo-800' : 'bg-slate-200 text-slate-700'}">
                ${s.timerRunning ? '計測中' : '待機中'}
              </span>
            </div>

            <!-- 対象範囲とStage目標 -->
            <div class="p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-200 space-y-1.5">
              <p class="text-[11px] font-bold text-indigo-700">今回の対象範囲</p>
              <p class="text-sm font-extrabold text-slate-900 break-words">${escapeHtml(scopeText)}</p>
              <p class="text-xs text-slate-600 pt-1 border-t border-indigo-200/60">
                目標：${escapeHtml(stageInfo.goal)}
              </p>
            </div>

            <!-- 15分カウントダウンタイマー -->
            <div class="p-4 rounded-2xl bg-slate-900 text-white flex flex-col sm:flex-row items-center justify-between gap-3">
              <div class="text-center sm:text-left">
                <span class="block text-[11px] text-slate-300 font-semibold">集中15分タイマー</span>
                <span id="workbook-timer-display" class="text-3xl font-mono font-extrabold tracking-tight">
                  ${escapeHtml(formatTimerMMSS(s.timerRemainingSec))}
                </span>
              </div>
              <div class="flex items-center gap-2">
                <button
                  type="button"
                  data-action="wb-timer-toggle"
                  class="${
                    s.timerRunning
                      ? 'min-h-[44px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-extrabold transition-colors cursor-pointer'
                      : 'min-h-[44px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold transition-colors cursor-pointer'
                  }"
                >
                  ${s.timerRunning ? '一時停止' : 'タイマースタート'}
                </button>
                <button
                  type="button"
                  data-action="wb-timer-reset"
                  class="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-700 hover:bg-slate-600 text-slate-100 text-xs font-bold transition-colors cursor-pointer"
                >
                  リセット
                </button>
              </div>
            </div>

            <!-- ノート指示 -->
            <div class="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-950 leading-relaxed">
              ノートに途中式・図・グラフ書き込みを残して解き、丸つけまで終わらせたら下の結果を入力しよう。
            </div>

            <!-- 結果入力フォーム -->
            <div class="grid grid-cols-2 gap-3 pt-1">
              <div>
                <label for="input-wb-solved" class="block text-xs font-extrabold text-slate-800 mb-1">
                  解いた問題数（1問以上）
                </label>
                <input
                  id="input-wb-solved"
                  type="number"
                  min="1"
                  max="100"
                  value="${escapeHtml(s.workbookSolved)}"
                  class="w-full min-h-[46px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-base font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
              </div>
              <div>
                <label for="input-wb-mistakes" class="block text-xs font-extrabold text-slate-800 mb-1">
                  間違えた問題数（0以上）
                </label>
                <input
                  id="input-wb-mistakes"
                  type="number"
                  min="0"
                  max="100"
                  value="${escapeHtml(s.workbookMistakes)}"
                  class="w-full min-h-[46px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-base font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
              </div>
            </div>

            <button
              type="button"
              data-action="wb-goto-step3"
              class="w-full min-h-[50px] px-4 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-extrabold flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
            >
              <span>Step 3（振り返り・監査）へ進む</span>
              <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <line x1="5" y1="12" x2="19" y2="12"></line>
                <polyline points="12 5 19 12 12 19"></polyline>
              </svg>
            </button>

            <!-- AI標準〜応用3問への切替ボタン -->
            <div class="pt-3 border-t border-slate-100">
              <button
                type="button"
                data-action="switch-to-ai3"
                class="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
              >
                手元テキストに該当単元がない → 標準〜応用3問（AIキャッシュ優先）へ切替
              </button>
            </div>
          </section>
        `;
      }

      // Step 2: AI標準〜応用3問モード
      const qIdx = s.aiIndex;
      const aiProb = s.aiProblems[qIdx];
      const aiDraft = s.aiDrafts[qIdx];
      const aiRes = s.aiResults[qIdx];
      const aiSubmitted = Boolean(aiRes);
      const allThreeDone = s.aiResults.every((r) => Boolean(r));
      const aiFormKey = `tf_ai3_${qIdx}`;

      return `
        ${topNavHtml}
        <div class="bg-white rounded-2xl border border-slate-200/90 p-3.5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <span class="text-xs font-extrabold text-indigo-900">Step 2：標準〜応用3問モード（第 ${escapeHtml(qIdx + 1)} / 3 問）</span>
            <div class="flex items-center gap-1.5 mt-1">
              ${[0, 1, 2]
                .map((i) => {
                  const r = s.aiResults[i];
                  const pillCls =
                    i === qIdx
                      ? 'bg-indigo-600 text-white'
                      : r?.isCleanPass
                        ? 'bg-emerald-100 text-emerald-800'
                        : r
                          ? 'bg-rose-100 text-rose-800'
                          : 'bg-slate-100 text-slate-500';
                  return `<button type="button" data-ai3-jump="${i}" class="min-h-[44px] min-w-[52px] px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${pillCls}">Q${i + 1}${r ? (r.isCleanPass ? ' ✓' : ' !') : ''}</button>`;
                })
                .join('')}
            </div>
          </div>
          <button
            type="button"
            data-action="switch-to-workbook"
            class="min-h-[44px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
          >
            手元問題集モードへ戻す
          </button>
        </div>

        ${renderProblemFormHtml({
          formKey: aiFormKey,
          problem: aiProb,
          draft: aiDraft,
          isSubmitted: aiSubmitted,
          allowChangePattern: false,
          submitButtonLabel: `Q${qIdx + 1} を採点する`
        })}

        ${aiSubmitted ? renderGradingResultHtml(aiProb, aiRes, `Q${qIdx + 1}`, aiFormKey) : ''}

        ${
          aiSubmitted
            ? allThreeDone
              ? `
                <button
                  type="button"
                  data-action="ai3-goto-step3"
                  class="w-full min-h-[50px] px-4 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-extrabold transition-colors cursor-pointer"
                >
                  3問完了！Step 3（振り返り・監査）へ進む
                </button>
              `
              : `
                <button
                  type="button"
                  data-action="ai3-next-unsolved"
                  class="w-full min-h-[50px] px-4 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-extrabold transition-colors cursor-pointer"
                >
                  次の問題へ進む
                </button>
              `
            : ''
        }
      `;
    }

    // --- Step 3: 後半5分 結果に応じた厳格分岐 ---
    if (s.step === 3) {
      const hasMistakes = hasAnyMistakeIn25Min();

      if (hasMistakes) {
        // 分岐A：間違い・不備あり → ミス分析＆類題リトライ
        const bugOptionsHtml = state.math.weaknesses
          .map((w) => {
            const checked = s.selectedMissedBugIds.includes(w.id);
            return `
              <label class="min-h-[46px] px-3 py-2 rounded-xl border flex items-center gap-3 cursor-pointer ${checked ? 'bg-rose-50/70 border-rose-300 text-slate-900' : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-800'}">
                <input
                  type="checkbox"
                  data-step3-bug="${escapeHtml(w.id)}"
                  ${checked ? 'checked' : ''}
                  class="w-5 h-5 rounded accent-rose-600 shrink-0"
                >
                <span class="text-xs font-bold leading-snug">${escapeHtml(w.topic)}</span>
              </label>
            `;
          })
          .join('');

        const retrySectionHtml = s.retryProblem
          ? `
            <div class="space-y-3 pt-3 border-t border-slate-200">
              <div class="flex items-center justify-between">
                <h4 class="text-xs font-extrabold text-indigo-900">定着確認：弱点ターゲット類題リトライ</h4>
              </div>
              ${renderProblemFormHtml({
                formKey: 'tf_step3_retry',
                problem: s.retryProblem,
                draft: s.retryDraft,
                isSubmitted: Boolean(s.retryResult),
                allowChangePattern: true,
                submitButtonLabel: '類題リトライを採点する'
              })}
              ${
                s.retryResult
                  ? renderGradingResultHtml(
                      s.retryProblem,
                      s.retryResult,
                      '類題リトライ',
                      'tf_step3_retry'
                    )
                  : ''
              }
            </div>
          `
          : `
            <div class="pt-2">
              <button
                type="button"
                data-action="spawn-step3-retry"
                class="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-xs font-extrabold transition-colors cursor-pointer"
              >
                同じ弱点の類題1問を解いて定着確認（推奨）
              </button>
            </div>
          `;

        return `
          ${topNavHtml}
          <section class="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs space-y-4">
            <div>
              <span class="inline-block px-2.5 py-0.5 rounded-md text-[11px] font-extrabold bg-rose-100 text-rose-800 mb-1">
                Step 3（後半5分）：ミス原因の特定＆リトライ
              </span>
              <h3 class="text-base font-extrabold text-slate-900">ミスの行と原因バグを記録しよう</h3>
              <p class="text-xs text-slate-600 mt-0.5">原因を言語化しておくと、次回の出題と復習で同じ失点を防げます。</p>
            </div>

            <div class="space-y-2">
              <span class="block text-xs font-extrabold text-slate-800">今回のミス・不備に関係したバグ（複数選択可）</span>
              <div class="space-y-1.5">
                ${bugOptionsHtml}
              </div>
            </div>

            <div class="space-y-2">
              <label for="step3-mistake-note" class="block text-xs font-extrabold text-slate-800">
                何行目でどのミスが起きたか（原因メモ）
              </label>
              <textarea
                id="step3-mistake-note"
                rows="3"
                placeholder="例: 2行目で分母6を掛けたとき、分子の引き算 -(2x - 3) の -3 を +3 に変え忘れた"
                class="w-full p-3 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >${escapeHtml(s.mistakeNote)}</textarea>

              <label class="min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 flex items-center gap-3 cursor-pointer">
                <input
                  id="step3-append-memo"
                  type="checkbox"
                  ${s.appendToWeaknessMemo ? 'checked' : ''}
                  class="w-5 h-5 rounded accent-indigo-600 shrink-0"
                >
                <span class="text-xs font-semibold text-slate-700">このメモを弱点メモ（ハブ画面の指導メモ）にも追記する</span>
              </label>
            </div>

            ${retrySectionHtml}

            <button
              type="button"
              data-action="finish-25min-session"
              class="w-full min-h-[50px] px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-extrabold shadow-xs transition-colors cursor-pointer"
            >
              記録して25分モードを完了する
            </button>
          </section>
        `;
      }

      // 分岐B：全問正解報告時（ミス0件）→ 抜き打ち監査パネル必須
      const allAuditChecked = AUDIT_CHECK_ITEMS.every((item) =>
        s.auditCheckedIds.includes(item.id)
      );
      const hasMultMinusWarn = hasMultiplyMinusWithoutParen(s.auditMemo);

      return `
        ${topNavHtml}
        <section class="bg-white rounded-2xl border-2 border-indigo-300 p-4 shadow-xs space-y-4">
          <div>
            <span class="inline-block px-2.5 py-0.5 rounded-md text-[11px] font-extrabold bg-emerald-100 text-emerald-800 mb-1">
              全問正解・ミス0件報告
            </span>
            <h3 class="text-base font-extrabold text-slate-900">
              抜き打ち監査：一番難しかった1問の途中式を確認しよう
            </h3>
            <p class="text-xs text-slate-600 mt-0.5">
              「答えがたまたま合っただけ」を防ぎ、本番で満点を取るための最終監査チェックです（全4項目の確認で完了できます）。
            </p>
          </div>

          <div class="space-y-2">
            ${AUDIT_CHECK_ITEMS.map((item) => {
              const checked = s.auditCheckedIds.includes(item.id);
              return `
                <label class="min-h-[48px] px-3.5 py-2.5 rounded-xl border flex items-center gap-3 cursor-pointer transition-colors ${checked ? 'bg-emerald-50/80 border-emerald-300 text-slate-900' : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-800'}">
                  <input
                    type="checkbox"
                    data-audit-check="${escapeHtml(item.id)}"
                    ${checked ? 'checked' : ''}
                    class="w-5 h-5 rounded accent-emerald-600 shrink-0"
                  >
                  <span class="text-xs font-bold leading-snug">${escapeHtml(item.label)}</span>
                </label>
              `;
            }).join('')}
          </div>

          <div class="space-y-1.5">
            <label for="input-audit-memo" class="block text-xs font-extrabold text-slate-800">
              一番難しかった1問の途中式または気づきメモ（任意・答案作法スキャン付き）
            </label>
            <textarea
              id="input-audit-memo"
              rows="3"
              placeholder="例: 3(x - 2) - 2(2x - 5) = 6 → 3x - 6 - 4x + 10 = 6 → -x = 2 → x = -2"
              class="w-full p-3 rounded-xl border border-slate-300 bg-white text-sm font-mono text-slate-800 placeholder:text-slate-400 placeholder:font-sans focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >${escapeHtml(s.auditMemo)}</textarea>
            <div
              id="audit-memo-warning"
              class="${hasMultMinusWarn ? '' : 'hidden'} p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-xs font-bold text-amber-900"
            >
              ⚠ 式の中に「×」と「-」がカッコなしで並んでいます。× (-3) のようにカッコをつけて修正しましょう。
            </div>
          </div>

          <!-- Phase 4 ノート写真AI抜き打ち監査スロット -->
          ${renderPhotoReviewWidgetHtml({ slotKey: 'audit_step3', contextType: 'audit' })}

          <button
            type="button"
            id="btn-complete-audit"
            data-action="complete-audit-and-save"
            ${allAuditChecked ? '' : 'disabled'}
            class="w-full min-h-[50px] px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-extrabold shadow-xs transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            抜き打ち監査を完了してセッションを保存
          </button>
        </section>
      `;
    }

    // --- Step 4: 25分モード完了サマリー ---
    const saved = s.savedSessionRes;
    const stats = s.finalSummaryStats || { totalSolved: 1, goodSummary: '', nextAction: '' };
    const latestState = saved?.state || state;

    return `
      ${render25MinStepProgressHtml(4)}
      <section class="bg-white rounded-2xl border-2 ${s.finalIsPerfect ? 'border-emerald-400 bg-emerald-50/20' : 'border-indigo-300'} p-5 shadow-xs space-y-4">
        <div class="flex items-start justify-between gap-3">
          <div>
            <span class="inline-block px-2.5 py-0.5 rounded-full text-xs font-extrabold ${s.finalIsPerfect ? 'bg-emerald-600 text-white' : 'bg-indigo-600 text-white'} mb-1.5">
              ${s.finalIsPerfect ? '25分クリーン完走！' : '25分演習記録完了'}
            </span>
            <h3 class="text-lg font-extrabold text-slate-900">今日の25分セッション成果</h3>
            <p class="text-xs text-slate-600 mt-0.5">
              連続記録：<strong class="text-indigo-700">${escapeHtml(latestState.streak.currentDays)}日連続</strong> ／ 今回の合計演習：<strong class="text-slate-900">${escapeHtml(stats.totalSolved)}問</strong>
            </p>
          </div>
        </div>

        <div class="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 space-y-1">
          <p class="text-[11px] font-extrabold text-emerald-800">今日できた点・成長点</p>
          <p class="text-xs font-semibold text-emerald-950 leading-relaxed">${escapeHtml(stats.goodSummary)}</p>
        </div>

        <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
          <p class="text-[11px] font-extrabold text-slate-700">次回への引き継ぎポイント</p>
          <p class="text-xs font-medium text-slate-800 leading-relaxed">${escapeHtml(stats.nextAction)}</p>
        </div>

        ${
          saved?.shouldSuggestPromotion
            ? `
              <div class="p-4 rounded-xl bg-amber-50 border-2 border-amber-400 space-y-2.5">
                <p class="text-xs sm:text-sm font-extrabold text-slate-900">
                  🎉 3回連続ミスなし達成！次回はStage昇格テストを受けよう！
                </p>
                <button
                  type="button"
                  data-action="start-promotion"
                  class="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-extrabold transition-colors cursor-pointer"
                >
                  今すぐStage昇格テストに挑戦する
                </button>
              </div>
            `
            : ''
        }

        <button
          type="button"
          data-action="go-hub"
          class="w-full min-h-[48px] px-4 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-extrabold transition-colors cursor-pointer"
        >
          学習ハブへ戻る
        </button>
      </section>
    `;
  }

  // ============================================================
  // 4. モード③：Stage昇格テスト画面（viewMode === 'promotion'）
  // ============================================================

  function renderPromotionHtml() {
    if (!promotionSession) return '';
    const p = promotionSession;
    const stageInfo = getStageInfo(p.testedStage);

    // --- 開始前確認画面 ---
    if (p.phase === 'intro') {
      return `
        <div class="flex items-center justify-between gap-2">
          <button
            type="button"
            data-action="go-hub"
            class="min-h-[44px] px-3 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-xs font-bold text-slate-700 flex items-center gap-1.5 cursor-pointer"
          >
            <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <line x1="19" y1="12" x2="5" y2="12"></line>
              <polyline points="12 19 5 12 12 5"></polyline>
            </svg>
            <span>学習ハブへ戻る</span>
          </button>
          <span class="px-3 py-1.5 rounded-full text-xs font-extrabold bg-amber-100 text-amber-900">
            卒業判定テスト
          </span>
        </div>

        <section class="bg-white rounded-2xl border-2 border-amber-400 p-5 shadow-xs space-y-4">
          <div class="space-y-1">
            <span class="inline-block px-2.5 py-0.5 rounded-md bg-slate-900 text-white text-[11px] font-extrabold">
              Stage ${escapeHtml(p.testedStage)} 昇格テスト
            </span>
            <h2 class="text-lg font-extrabold text-slate-900">${escapeHtml(stageInfo.title)}</h2>
            <p class="text-xs text-slate-600 leading-relaxed">${escapeHtml(stageInfo.goal)}</p>
          </div>

          <div class="p-4 rounded-xl bg-amber-50/90 border border-amber-200 space-y-2 text-xs text-slate-800">
            <p class="font-extrabold text-amber-950">厳格ルール確認（必読）</p>
            <ul class="list-disc pl-4 space-y-1.5 font-medium leading-relaxed">
              <li><strong>全3問・ヒントなし・全問解答するまで解説非表示</strong>です。</li>
              <li>途中式自己チェック・符号整理・最後の <code class="font-mono font-bold">x = ○</code>／単位の書き切りを含め、<strong>3問すべて完全正解（3/3 クリーン合格）</strong>のみStageクリア＆次Stageへ昇格します。</li>
              <li>手元にノートと筆記用具を用意し、見直しまで終えてから採点ボタンを押してください。</li>
            </ul>
          </div>

          <button
            type="button"
            data-action="begin-promotion-questions"
            class="w-full min-h-[50px] px-4 py-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-sm font-extrabold shadow-xs transition-colors cursor-pointer"
          >
            昇格テストを開始する（3問）
          </button>
        </section>
      `;
    }

    // --- テスト解答画面（Q1 -> Q2 -> Q3：途中ネタバレなし） ---
    if (p.phase === 'testing') {
      const idx = p.currentIndex;
      const prob = p.problems[idx];
      const draft = p.drafts[idx];

      return `
        <div class="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-xs space-y-2.5">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-extrabold text-slate-900">
              Stage ${escapeHtml(p.testedStage)} 昇格テスト：第 ${escapeHtml(idx + 1)} / 3 問
            </span>
            <button
              type="button"
              data-action="confirm-abort-promo"
              class="min-h-[44px] px-3 py-2 rounded-lg text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              中断する
            </button>
          </div>
          <div class="grid grid-cols-3 gap-1.5">
            ${[0, 1, 2]
              .map((qIdx) => {
                const d = p.drafts[qIdx];
                const hasAns = Boolean(d?.rawAnswer?.trim());
                const cls =
                  qIdx === idx
                    ? 'bg-indigo-600 text-white border-indigo-600 font-extrabold'
                    : hasAns
                      ? 'bg-indigo-50 text-indigo-800 border-indigo-200 font-bold'
                      : 'bg-slate-50 text-slate-500 border-slate-200 font-semibold';
                return `
                  <button
                    type="button"
                    data-promo-jump="${qIdx}"
                    class="min-h-[44px] py-1.5 px-2 rounded-xl border text-xs transition-colors cursor-pointer ${cls}"
                  >
                    第${qIdx + 1}問 ${hasAns ? '（入力済）' : ''}
                  </button>
                `;
              })
              .join('')}
          </div>
        </div>

        ${renderProblemFormHtml({
          formKey: `promo_${idx}`,
          problem: prob,
          draft,
          isSubmitted: false,
          allowChangePattern: false,
          showSubmitButton: false
        })}

        <div class="flex flex-col sm:flex-row gap-2.5">
          ${
            idx > 0
              ? `
                <button
                  type="button"
                  data-action="promo-prev"
                  class="min-h-[48px] px-4 py-3 rounded-xl bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 text-xs font-bold sm:w-44 shrink-0 transition-colors cursor-pointer"
                >
                  ← 前の問題を見直す
                </button>
              `
              : ''
          }
          ${
            idx < 2
              ? `
                <button
                  type="button"
                  data-action="promo-next"
                  class="flex-1 min-h-[50px] px-4 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-extrabold transition-colors cursor-pointer"
                >
                  次の問題へ進む（正誤は3問終了後に一括発表）
                </button>
              `
              : `
                <button
                  type="button"
                  data-action="promo-grade-all"
                  class="flex-1 min-h-[50px] px-4 py-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-sm font-extrabold shadow-xs transition-colors cursor-pointer"
                >
                  3問すべてを厳格採点する
                </button>
              `
          }
        </div>
      `;
    }

    // --- 一括採点・合否発表画面 ---
    const latestState = p.savedRes?.state || getState();
    const newStageInfo = getStageInfo(latestState.math.currentStage);

    const failureReasonsHtml = !p.passed
      ? p.results
          .map((res, idx) => {
            if (res.isCleanPass) return '';
            const reasonText = res.improvementLines[0] || '答案形式または計算結果を見直してください。';
            return `<li class="text-xs font-semibold text-rose-900"><strong>第${idx + 1}問：</strong>${escapeHtml(reasonText)}</li>`;
          })
          .filter(Boolean)
          .join('')
      : '';

    const bannerCardHtml = p.passed
      ? `
        <section class="bg-emerald-50 border-2 border-emerald-500 rounded-2xl p-5 shadow-xs space-y-3">
          <span class="inline-block px-3 py-1 rounded-full bg-emerald-600 text-white text-xs font-extrabold">
            3 / 3 完全正解・昇格テスト合格！
          </span>
          <h2 class="text-lg font-extrabold text-slate-900">
            ${
              p.testedStage === 5
                ? '春休み総仕上げ（Stage 5）完全制覇！おめでとうございます！'
                : `Stage ${escapeHtml(p.testedStage)} クリア！次は「${escapeHtml(newStageInfo.title)}」へ進みます！`
            }
          </h2>
          <p class="text-xs text-slate-700 leading-relaxed">
            途中式チェックから単位・文字式の書き切りまで1つの妥協もなく3問連続で完答できました。この精度が本番での大きな武器になります。
          </p>
          <button
            type="button"
            data-action="go-hub"
            class="w-full min-h-[48px] px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-extrabold transition-colors cursor-pointer"
          >
            新しいStageの学習ハブへ進む
          </button>
        </section>
      `
      : `
        <section class="bg-rose-50/70 border-2 border-rose-300 rounded-2xl p-5 shadow-xs space-y-4">
          <div class="space-y-1">
            <span class="inline-block px-3 py-1 rounded-full bg-rose-600 text-white text-xs font-extrabold">
              クリーン合格 ${escapeHtml(p.cleanPassCount)} / 3 問（昇格基準 3/3 未達）
            </span>
            <h2 class="text-base sm:text-lg font-extrabold text-slate-900">
              あと一歩！下の模範途中式で原因を確認して再挑戦しよう
            </h2>
            <p class="text-xs text-slate-600">
              昇格テストは 3/3 完全正解のみ合格となります。以下の不備ポイントを解消してから再挑戦しましょう。
            </p>
          </div>

          <ul class="list-disc pl-4 space-y-1.5 bg-white/90 p-3.5 rounded-xl border border-rose-200">
            ${failureReasonsHtml}
          </ul>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              data-action="promo-retry-weak-unit"
              class="min-h-[48px] px-4 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold transition-colors cursor-pointer"
            >
              不合格だった単元の類題で再練習する
            </button>
            <button
              type="button"
              data-action="start-promotion"
              class="min-h-[48px] px-4 py-3 rounded-xl bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 text-xs font-extrabold transition-colors cursor-pointer"
            >
              もう一度昇格テストに挑戦する
            </button>
          </div>
        </section>
      `;

    const allReviewsHtml = p.problems
      .map(
        (prob, idx) => `
          <div class="space-y-2">
            <h3 class="text-xs font-extrabold text-slate-700 px-1">
              第 ${idx + 1} 問の振り返り（あなたの入力：<span class="font-mono text-slate-900">${escapeHtml(p.drafts[idx].rawAnswer || '未入力')}</span>）
            </h3>
            ${renderGradingResultHtml(prob, p.results[idx], `第${idx + 1}問`, `promo_${idx}`)}
          </div>
        `
      )
      .join('');

    return `
      ${bannerCardHtml}
      <div class="space-y-4">
        ${allReviewsHtml}
      </div>
      <div class="pt-2">
        <button
          type="button"
          data-action="go-hub"
          class="w-full min-h-[48px] px-4 py-3 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-sm font-bold transition-colors cursor-pointer"
        >
          学習ハブへ戻る
        </button>
      </div>
    `;
  }

  // ============================================================
  // フォームドラフト取得・採点実行・AI写真添削ロジック
  // ============================================================

  function getProblemAndDraftByFormKey(formKey) {
    if (formKey === 'five_min' && fiveMinSession) {
      return { problem: fiveMinSession.problem, draft: fiveMinSession.draft };
    }
    if (formKey === 'tf_step1' && twentyFiveSession) {
      return { problem: twentyFiveSession.step1Problem, draft: twentyFiveSession.step1Draft };
    }
    if (formKey === 'tf_step3_retry' && twentyFiveSession?.retryProblem) {
      return { problem: twentyFiveSession.retryProblem, draft: twentyFiveSession.retryDraft };
    }
    if (formKey?.startsWith('tf_ai3_') && twentyFiveSession?.aiProblems) {
      const idx = Number(formKey.replace('tf_ai3_', ''));
      if (Number.isInteger(idx) && twentyFiveSession.aiProblems[idx]) {
        return {
          problem: twentyFiveSession.aiProblems[idx],
          draft: twentyFiveSession.aiDrafts[idx]
        };
      }
    }
    if (formKey?.startsWith('promo_') && promotionSession?.problems) {
      const idx = Number(formKey.replace('promo_', ''));
      if (Number.isInteger(idx) && promotionSession.problems[idx]) {
        return {
          problem: promotionSession.problems[idx],
          draft: promotionSession.drafts[idx]
        };
      }
    }
    return null;
  }

  function handleSubmitProblem(formKey) {
    const target = getProblemAndDraftByFormKey(formKey);
    if (!target) return;
    const { problem, draft } = target;
    const res = gradeAnswer(problem, draft);

    // 5分モード採点＆即時1回保存
    if (formKey === 'five_min' && fiveMinSession && !fiveMinSession.result) {
      fiveMinSession.result = res;
      const saveRes = recordMathSessionResult({
        mode: '5min',
        stage: fiveMinSession.sessionStage,
        isPerfect: res.isCleanPass,
        solvedCount: 1,
        correctCount: res.isCorrect ? 1 : 0,
        testedBugIds: problem.targetBugs,
        missedBugIds: res.detectedBugIds,
        mistakeNote: res.isCleanPass ? '' : res.improvementLines[0] || '',
        summaryText: `5分モード：${problem.title}（${res.isCleanPass ? 'クリーン合格' : res.isCorrect ? '要改善' : '不正解'}）`
      });
      fiveMinSession.savedResult = saveRes;
      refreshHeader();

      if (saveRes.newlyCompletedToday) {
        showToast(
          `本日の学習達成！連続記録が ${saveRes.currentDays} 日連続に更新されました！`,
          'success'
        );
      } else if (res.isCleanPass) {
        showToast('クリーン合格！素晴らしい答案です！', 'success');
      }
      render();
      return;
    }

    // 25分モード Step 1 採点（セッションに保持）
    if (formKey === 'tf_step1' && twentyFiveSession && !twentyFiveSession.step1Result) {
      twentyFiveSession.step1Result = res;
      render();
      return;
    }

    // 25分モード Step 2 AI 3問採点
    if (formKey.startsWith('tf_ai3_') && twentyFiveSession) {
      const idx = Number(formKey.replace('tf_ai3_', ''));
      if (Number.isInteger(idx) && !twentyFiveSession.aiResults[idx]) {
        twentyFiveSession.aiResults[idx] = res;
        render();
      }
      return;
    }

    // 25分モード Step 3 類題リトライ採点
    if (formKey === 'tf_step3_retry' && twentyFiveSession && !twentyFiveSession.retryResult) {
      twentyFiveSession.retryResult = res;
      if (res.isCleanPass) {
        showToast('類題リトライでクリーン合格達成！弱点をしっかり修正できました！', 'success');
      }
      render();
    }
  }

  function handleSwapProblem(formKey) {
    const state = getState();
    if (formKey === 'five_min' && fiveMinSession && !fiveMinSession.result) {
      resetSinglePhotoSlot('five_min');
      const nextProb = pickProblemWithAiCache({
        stage: fiveMinSession.practiceOriginStage,
        weaknesses: state.math.weaknesses,
        excludePatternIds: fiveMinSession.usedPatternIds,
        focusBugIds: fiveMinSession.focusBugIds,
        preferAiCache: true
      });
      fiveMinSession.problem = nextProb;
      fiveMinSession.draft = createEmptyDraft(nextProb);
      fiveMinSession.usedPatternIds =
        fiveMinSession.usedPatternIds.length >= 6
          ? [nextProb.patternId]
          : [...fiveMinSession.usedPatternIds, nextProb.patternId];
      render();
      return;
    }

    if (formKey === 'tf_step1' && twentyFiveSession && !twentyFiveSession.step1Result) {
      resetSinglePhotoSlot('tf_step1');
      const nextProb = pickProblemWithAiCache({
        stage: twentyFiveSession.sessionStage,
        weaknesses: state.math.weaknesses,
        excludePatternIds: twentyFiveSession.step1UsedPatterns,
        preferAiCache: true
      });
      twentyFiveSession.step1Problem = nextProb;
      twentyFiveSession.step1Draft = createEmptyDraft(nextProb);
      twentyFiveSession.step1UsedPatterns =
        twentyFiveSession.step1UsedPatterns.length >= 6
          ? [nextProb.patternId]
          : [...twentyFiveSession.step1UsedPatterns, nextProb.patternId];
      render();
      return;
    }

    if (formKey === 'tf_step3_retry' && twentyFiveSession && !twentyFiveSession.retryResult) {
      resetSinglePhotoSlot('tf_step3_retry');
      const nextProb = pickProblemWithAiCache({
        stage: twentyFiveSession.sessionStage,
        weaknesses: state.math.weaknesses,
        excludePatternIds: [
          twentyFiveSession.step1Problem.patternId,
          twentyFiveSession.retryProblem.patternId
        ],
        focusBugIds: twentyFiveSession.selectedMissedBugIds,
        preferAiCache: true
      });
      twentyFiveSession.retryProblem = nextProb;
      twentyFiveSession.retryDraft = createEmptyDraft(nextProb);
      render();
    }
  }

  async function handleGenerateAiBatchClick() {
    if (isGeneratingAiBatch) return;
    const state = getState();
    const currentStage = state.math.currentStage;
    const reqId = ++aiBatchReqId;

    isGeneratingAiBatch = true;
    aiBatchErrorMsg = '';
    render();

    try {
      const res = await generateAndCacheProblemBatch({
        stage: currentStage,
        weaknesses: state.math.weaknesses,
        weaknessMemo: state.math.weaknessMemo || '',
        count: 4,
        forceRefresh: true
      });

      if (isDisposed || reqId !== aiBatchReqId) return;

      if (res.ok) {
        aiBatchErrorMsg = '';
        showToast(
          `Stage ${currentStage} 専用のAI特化問題（${res.problems.length}問）をキャッシュしました！`,
          'success'
        );
      } else {
        aiBatchErrorMsg =
          res.errorMessage ||
          'AI問題の生成に失敗しました。通信環境やAPIキーを確認してください（ローカル問題で学習は継続できます）。';
        showToast('AI問題の生成に失敗しました。ローカル問題エンジンで学習可能です。', 'error');
      }
    } catch {
      if (isDisposed || reqId !== aiBatchReqId) return;
      aiBatchErrorMsg =
        'AI問題生成中に予期しないエラーが発生しました。ローカル問題で引き続き学習できます。';
      showToast('AI問題の生成に失敗しました。', 'error');
    } finally {
      if (!isDisposed && reqId === aiBatchReqId) {
        isGeneratingAiBatch = false;
        if (viewMode === 'hub') {
          render();
        }
      }
    }
  }

  async function handlePhotoFileSelected(slotKey, file) {
    if (!file || !slotKey) return;
    const slotState = getOrCreatePhotoSlotState(slotKey);
    const sessionToken = photoSessionToken;
    const reqSeq = ++slotState.reqSeq;

    slotState.isPreparing = true;
    slotState.preparedImage = null;
    slotState.reviewResult = null;
    slotState.errorMessage = '';
    slotState.bugsApplied = false;
    render();

    try {
      const prep = await prepareImageForGemini(file, {
        maxEdge: 1280,
        quality: 0.82
      });

      if (
        isDisposed ||
        sessionToken !== photoSessionToken ||
        photoSlotStates.get(slotKey) !== slotState ||
        slotState.reqSeq !== reqSeq
      ) {
        return;
      }

      slotState.isPreparing = false;
      if (prep.ok) {
        slotState.preparedImage = prep;
        slotState.errorMessage = '';
      } else {
        slotState.preparedImage = null;
        slotState.errorMessage =
          prep.errorMessage || '画像を読み込めませんでした。別の写真をお試しください。';
        showToast(slotState.errorMessage, 'error');
      }
      render();
    } catch {
      if (
        isDisposed ||
        sessionToken !== photoSessionToken ||
        photoSlotStates.get(slotKey) !== slotState ||
        slotState.reqSeq !== reqSeq
      ) {
        return;
      }
      slotState.isPreparing = false;
      slotState.errorMessage = '画像の最適化処理に失敗しました。別の写真でお試しください。';
      render();
    }
  }

  async function handleRunPhotoReview(slotKey, contextType) {
    const slotState = photoSlotStates.get(slotKey);
    if (!slotState || !slotState.preparedImage || slotState.isReviewing) return;

    const state = getState();
    let problem = null;
    let userAnswer = '';
    let stage = state.math.currentStage;
    let noteText = '';

    if (contextType === 'audit') {
      stage = twentyFiveSession?.sessionStage || state.math.currentStage;
      const scope =
        state.math.nextWorkbookScope || STAGE_WORKBOOK_SCOPES[stage] || `Stage ${stage} 範囲`;
      userAnswer = `手元問題集 ${twentyFiveSession?.workbookSolved || 1}問 全問正解（ミス0件）報告`;
      noteText = `対象ワーク範囲: ${scope} / 途中式・気づきメモ: ${
        twentyFiveSession?.auditMemo?.trim() || 'なし'
      }`;
    } else {
      const target = getProblemAndDraftByFormKey(slotKey);
      problem = target?.problem || null;
      stage = problem?.originStage || problem?.stage || state.math.currentStage;
      userAnswer = target?.draft?.rawAnswer || '';
      noteText = target?.draft?.workMemo || '';
    }

    const sessionToken = photoSessionToken;
    const reqSeq = ++slotState.reqSeq;
    slotState.isReviewing = true;
    slotState.errorMessage = '';
    render();

    try {
      const res = await reviewNotebookPhoto({
        preparedImage: slotState.preparedImage,
        contextType,
        problem,
        userAnswer,
        stage,
        noteText
      });

      if (
        isDisposed ||
        sessionToken !== photoSessionToken ||
        photoSlotStates.get(slotKey) !== slotState ||
        slotState.reqSeq !== reqSeq
      ) {
        return;
      }

      slotState.isReviewing = false;
      if (res.ok && res.review) {
        slotState.reviewResult = {
          review: res.review,
          modelUsed: res.modelUsed,
          usedFallback: Boolean(res.usedFallback)
        };
        slotState.bugsApplied = false;
        showToast('AIノート添削が完了しました。1行ずつ確認しましょう。', 'success');
      } else {
        slotState.errorMessage =
          res.errorMessage ||
          'AI添削リクエストに失敗しました。時間をおいて再試行するか、そのまま次の学習へ進めます。';
        showToast('AI写真添削に失敗しました（ローカル学習は継続可能です）。', 'error');
      }
      render();
    } catch {
      if (
        isDisposed ||
        sessionToken !== photoSessionToken ||
        photoSlotStates.get(slotKey) !== slotState ||
        slotState.reqSeq !== reqSeq
      ) {
        return;
      }
      slotState.isReviewing = false;
      slotState.errorMessage =
        'AI添削中に予期しないエラーが発生しました。そのまま学習を継続できます。';
      render();
    }
  }

  function handleApplyPhotoDetectedBugs(slotKey) {
    const slotState = photoSlotStates.get(slotKey);
    const detectedBugIds = slotState?.reviewResult?.review?.detectedBugIds;
    if (!slotState || slotState.bugsApplied || !Array.isArray(detectedBugIds) || detectedBugIds.length === 0) {
      return;
    }

    const delta = detectWeaknessPenaltyDelta();
    const state = getState();
    const rawWeaknesses = state?.math?.weaknesses;

    detectedBugIds.forEach((bugId) => {
      let currentMastery = 50;
      if (Array.isArray(rawWeaknesses)) {
        const found = rawWeaknesses.find((w) => w?.id === bugId);
        if (found && Number.isFinite(Number(found.mastery))) {
          currentMastery = Number(found.mastery);
        }
      } else if (rawWeaknesses && typeof rawWeaknesses === 'object') {
        const entry = rawWeaknesses[bugId];
        const val = typeof entry === 'object' ? entry?.mastery : entry;
        if (Number.isFinite(Number(val))) {
          currentMastery = Number(val);
        }
      }

      const nextMastery = Math.max(0, currentMastery - delta);
      updateWeaknessMastery(bugId, nextMastery);

      // オブジェクト引数形式の実装にも安全に対応
      const verifyList = getState()?.math?.weaknesses;
      if (Array.isArray(verifyList)) {
        const updated = verifyList.find((w) => w?.id === bugId);
        if (updated && Number(updated.mastery) !== nextMastery) {
          updateWeaknessMastery({ id: bugId, topicId: bugId, mastery: nextMastery });
        }
      }
    });

    if (twentyFiveSession && twentyFiveSession.step === 3) {
      const merged = new Set([
        ...(twentyFiveSession.selectedMissedBugIds || []),
        ...detectedBugIds
      ]);
      twentyFiveSession.selectedMissedBugIds = Array.from(merged);
    }

    slotState.bugsApplied = true;
    showToast('検出バグを弱点習熟度に反映しました。次回優先的に出題されます。', 'info');
    render();
  }

  function prepareStep3Defaults() {
    if (!twentyFiveSession) return;
    const detected = new Set();
    if (twentyFiveSession.step1Result?.detectedBugIds) {
      twentyFiveSession.step1Result.detectedBugIds.forEach((id) => detected.add(id));
    }
    if (twentyFiveSession.step2SubMode === 'ai3') {
      (twentyFiveSession.aiResults || []).forEach((r) => {
        if (r?.detectedBugIds) {
          r.detectedBugIds.forEach((id) => detected.add(id));
        }
      });
    }
    if (detected.size === 0 && Number(twentyFiveSession.workbookMistakes) > 0) {
      const stgDef = getStageInfo(twentyFiveSession.sessionStage);
      if (stgDef.targetBugs[0]) {
        detected.add(stgDef.targetBugs[0]);
      }
    }
    twentyFiveSession.selectedMissedBugIds = Array.from(detected);
  }

  function finalize25MinSession({ auditCompleted = false } = {}) {
    if (!twentyFiveSession || twentyFiveSession.savedSessionRes) return;
    stopWorkbookTimer();
    resetAllPhotoSlots();

    const s = twentyFiveSession;
    const state = getState();

    const testedSet = new Set(s.step1Problem.targetBugs || []);
    const missedSet = new Set(s.selectedMissedBugIds || []);
    if (s.step1Result?.detectedBugIds) {
      s.step1Result.detectedBugIds.forEach((id) => missedSet.add(id));
    }

    let appSolved = 1;
    let appCorrect = s.step1Result?.isCorrect ? 1 : 0;
    let wbSolved = 0;
    let wbMistakes = 0;
    let isPerfect = false;

    if (s.step2SubMode === 'workbook') {
      wbSolved = Math.max(1, Math.round(Number(s.workbookSolved) || 1));
      wbMistakes = Math.max(0, Math.round(Number(s.workbookMistakes) || 0));
      const stgInfo = getStageInfo(s.sessionStage);
      stgInfo.targetBugs.forEach((id) => testedSet.add(id));
      isPerfect = Boolean(s.step1Result?.isCleanPass) && wbMistakes === 0 && auditCompleted === true;
    } else {
      appSolved += 3;
      (s.aiProblems || []).forEach((p, idx) => {
        (p.targetBugs || []).forEach((id) => testedSet.add(id));
        const r = s.aiResults[idx];
        if (r?.isCorrect) appCorrect += 1;
        if (r?.detectedBugIds) {
          r.detectedBugIds.forEach((id) => missedSet.add(id));
        }
      });
      const allAiClean = (s.aiResults || []).every((r) => Boolean(r?.isCleanPass));
      isPerfect = Boolean(s.step1Result?.isCleanPass) && allAiClean;
    }

    if (s.retryProblem && s.retryResult) {
      appSolved += 1;
      if (s.retryResult.isCorrect) appCorrect += 1;
      (s.retryProblem.targetBugs || []).forEach((id) => testedSet.add(id));
    }

    const totalSolved = appSolved + wbSolved;
    const noteToSave = s.mistakeNote?.trim() || '';

    const saveRes = recordMathSessionResult({
      mode: '25min',
      stage: s.sessionStage,
      isPerfect,
      solvedCount: appSolved,
      correctCount: appCorrect,
      testedBugIds: Array.from(testedSet),
      missedBugIds: isPerfect ? [] : Array.from(missedSet),
      mistakeNote: isPerfect ? '' : noteToSave,
      workbookSolved: wbSolved,
      workbookMistakes: wbMistakes,
      auditCompleted: Boolean(auditCompleted),
      summaryText: `25分モード（${s.step2SubMode === 'workbook' ? `手元ワーク${wbSolved}問` : '演習3問'}・${isPerfect ? '完全クリーン' : '弱点補強'}）`
    });

    if (s.appendToWeaknessMemo && noteToSave) {
      const todayStr = getLocalDateString(new Date());
      const prevMemo = state.math.weaknessMemo || '';
      const combined = prevMemo
        ? `${prevMemo} ／ [${todayStr}] ${noteToSave}`
        : `[${todayStr}] ${noteToSave}`;
      const updatedState = updateMathStudyNotes({ weaknessMemo: combined });
      saveRes.state = updatedState;
    }

    s.savedSessionRes = saveRes;
    s.finalIsPerfect = isPerfect;
    s.finalSummaryStats = {
      totalSolved,
      goodSummary: isPerfect
        ? `ウォームアップから本演習（計${totalSolved}問）、最後の抜き打ち監査まで1つの妥協もなく完走できています。`
        : s.retryResult?.isCleanPass
          ? `合計${totalSolved}問に取り組み、ミス原因の特定だけでなく類題リトライで即座にクリーン合格まで修正できています。`
          : `合計${totalSolved}問を最後まで解き切り、どこでつまずいたかを自分の言葉で記録できています。`,
      nextAction: isPerfect
        ? 'この「＝の縦揃え・符号確認・最後の書き切り」のペースを維持して3回連続クリーン合格を目指しましょう。'
        : noteToSave
          ? `次回の意識ポイント：「${noteToSave}」を開始前に10秒確認してから解き始めましょう。`
          : '次回も途中式の1行1操作と、最後の単位・x = ○ の指差し確認を徹底しましょう。'
    };

    s.step = 4;
    refreshHeader();

    if (saveRes.newlyCompletedToday) {
      showToast(
        `本日の学習達成！連続記録が ${saveRes.currentDays} 日連続に更新されました！`,
        'success'
      );
    } else {
      showToast('25分セッションの学習記録を保存しました！', 'success');
    }

    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function gradeAllPromotionProblems() {
    if (!promotionSession || promotionSession.phase !== 'testing') return;
    const p = promotionSession;

    const hasBlank = p.drafts.some((d) => !d.rawAnswer || !d.rawAnswer.trim());
    if (hasBlank) {
      const ok = window.confirm(
        'まだ最終解答欄が未入力の問題があります。このまま3問すべてを採点してもよろしいですか？'
      );
      if (!ok) return;
    }

    resetAllPhotoSlots();

    const results = p.problems.map((prob, idx) => gradeAnswer(prob, p.drafts[idx]));
    const cleanPassCount = results.filter((r) => r.isCleanPass).length;
    const correctCount = results.filter((r) => r.isCorrect).length;
    const passed = cleanPassCount === 3;

    const testedSet = new Set();
    const missedSet = new Set();
    let firstMissNote = '';

    p.problems.forEach((prob, idx) => {
      (prob.targetBugs || []).forEach((id) => testedSet.add(id));
      const r = results[idx];
      if (!r.isCleanPass) {
        (r.detectedBugIds || []).forEach((id) => missedSet.add(id));
        if (!firstMissNote && r.improvementLines?.[0]) {
          firstMissNote = `昇格テスト第${idx + 1}問: ${r.improvementLines[0]}`;
        }
      }
    });

    const saveRes = recordMathSessionResult({
      mode: 'promotion',
      stage: p.testedStage,
      isPerfect: passed,
      passedPromotion: passed,
      solvedCount: 3,
      correctCount,
      testedBugIds: Array.from(testedSet),
      missedBugIds: passed ? [] : Array.from(missedSet),
      mistakeNote: passed ? '' : firstMissNote,
      summaryText: `Stage ${p.testedStage} 昇格テスト（クリーン合格 ${cleanPassCount}/3問・${passed ? '合格' : '再挑戦'}）`
    });

    p.results = results;
    p.cleanPassCount = cleanPassCount;
    p.correctCount = correctCount;
    p.passed = passed;
    p.savedRes = saveRes;
    p.phase = 'result';

    refreshHeader();
    if (passed) {
      showToast(`Stage ${p.testedStage} 昇格テスト合格おめでとうございます！`, 'success');
    } else if (saveRes.newlyCompletedToday) {
      showToast(
        `本日の学習達成（${saveRes.currentDays}日連続）！復習して再挑戦しましょう。`,
        'info'
      );
    }

    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ============================================================
  // DOM描画＆イベント結線
  // ============================================================

  function bindProblemFormEvents(signal) {
    // 最終解答欄のリアルタイム同期
    container.querySelectorAll('[data-problem-answer="true"]').forEach((inputEl) => {
      inputEl.addEventListener(
        'input',
        () => {
          const key = inputEl.getAttribute('data-form-key');
          const target = getProblemAndDraftByFormKey(key);
          if (target) {
            target.draft.rawAnswer = inputEl.value;
          }
        },
        { signal }
      );
      inputEl.addEventListener(
        'keydown',
        (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            const key = inputEl.getAttribute('data-form-key');
            if (key && !key.startsWith('promo_')) {
              handleSubmitProblem(key);
            }
          }
        },
        { signal }
      );
    });

    // 途中式メモのリアルタイム同期
    container.querySelectorAll('[data-problem-memo="true"]').forEach((memoEl) => {
      memoEl.addEventListener(
        'input',
        () => {
          const key = memoEl.getAttribute('data-form-key');
          const target = getProblemAndDraftByFormKey(key);
          if (target) {
            target.draft.workMemo = memoEl.value;
          }
        },
        { signal }
      );
    });

    // Stage 2 日本語分解入力のリアルタイム同期
    container.querySelectorAll('[data-decomp-idx]').forEach((decompEl) => {
      decompEl.addEventListener(
        'input',
        () => {
          const key = decompEl.getAttribute('data-form-key');
          const idx = Number(decompEl.getAttribute('data-decomp-idx'));
          const target = getProblemAndDraftByFormKey(key);
          if (target && Number.isInteger(idx)) {
            target.draft.decompositionAnswers[idx] = decompEl.value;
          }
        },
        { signal }
      );
    });

    // 自己チェックリストのリアルタイム同期（見た目も即時更新）
    container.querySelectorAll('[data-check-id]').forEach((chkEl) => {
      chkEl.addEventListener(
        'change',
        () => {
          const key = chkEl.getAttribute('data-form-key');
          const checkId = chkEl.getAttribute('data-check-id');
          const target = getProblemAndDraftByFormKey(key);
          if (!target || !checkId) return;

          const set = new Set(target.draft.checkedItemIds);
          if (chkEl.checked) {
            set.add(checkId);
          } else {
            set.delete(checkId);
          }
          target.draft.checkedItemIds = Array.from(set);

          const labelParent = chkEl.closest('label');
          if (labelParent) {
            labelParent.className = chkEl.checked
              ? 'min-h-[46px] px-3 py-2 rounded-xl border flex items-center gap-3 transition-colors bg-indigo-50/70 border-indigo-300 text-slate-900 cursor-pointer'
              : 'min-h-[46px] px-3 py-2 rounded-xl border flex items-center gap-3 transition-colors bg-white border-slate-200 hover:bg-slate-50 text-slate-800 cursor-pointer';
          }
        },
        { signal }
      );
    });

    // 記号クイック挿入ボタン
    container.querySelectorAll('[data-quick-insert]').forEach((btn) => {
      btn.addEventListener(
        'click',
        () => {
          const insertStr = btn.getAttribute('data-quick-insert') || '';
          const formKey = btn.getAttribute('data-target-form');
          const inputEl = container.querySelector(`#ans-input-${CSS.escape(formKey)}`);
          const target = getProblemAndDraftByFormKey(formKey);
          if (!inputEl || !target) return;

          const start =
            typeof inputEl.selectionStart === 'number'
              ? inputEl.selectionStart
              : inputEl.value.length;
          const end =
            typeof inputEl.selectionEnd === 'number'
              ? inputEl.selectionEnd
              : inputEl.value.length;

          const nextVal =
            inputEl.value.slice(0, start) + insertStr + inputEl.value.slice(end);
          inputEl.value = nextVal;
          target.draft.rawAnswer = nextVal;

          inputEl.focus();
          const nextCursor = start + insertStr.length;
          try {
            inputEl.setSelectionRange(nextCursor, nextCursor);
          } catch {
            // 選択範囲例外を安全に無視
          }
        },
        { signal }
      );
    });

    // 別パターン変更ボタン
    container.querySelectorAll('[data-action="swap-problem"]').forEach((btn) => {
      btn.addEventListener(
        'click',
        () => {
          const key = btn.getAttribute('data-form-key');
          if (key) handleSwapProblem(key);
        },
        { signal }
      );
    });

    // 採点ボタン
    container.querySelectorAll('[data-action="submit-problem"]').forEach((btn) => {
      btn.addEventListener(
        'click',
        () => {
          const key = btn.getAttribute('data-form-key');
          if (key) handleSubmitProblem(key);
        },
        { signal }
      );
    });
  }

  function bindPhotoWidgetEvents(signal) {
    // 設定画面への誘導ボタン
    container.querySelectorAll('[data-action="goto-settings"]').forEach((btn) => {
      btn.addEventListener(
        'click',
        () => {
          stopWorkbookTimer();
          if (typeof navigateTo === 'function') {
            navigateTo('settings');
          }
        },
        { signal }
      );
    });

    // 写真ファイル選択（カメラ / ギャラリー）
    container.querySelectorAll('[data-photo-file-input]').forEach((fileInput) => {
      fileInput.addEventListener(
        'change',
        () => {
          const file = fileInput.files?.[0];
          const slotKey = fileInput.getAttribute('data-slot-key');
          fileInput.value = '';
          if (file && slotKey) {
            handlePhotoFileSelected(slotKey, file);
          }
        },
        { signal }
      );
    });

    // 写真リセット・撮り直しボタン
    container.querySelectorAll('[data-action="reset-photo-slot"]').forEach((btn) => {
      btn.addEventListener(
        'click',
        () => {
          const slotKey = btn.getAttribute('data-slot-key');
          if (slotKey) {
            resetSinglePhotoSlot(slotKey);
            render();
          }
        },
        { signal }
      );
    });

    // AI添削・抜き打ち監査実行ボタン
    container.querySelectorAll('[data-action="run-photo-review"]').forEach((btn) => {
      btn.addEventListener(
        'click',
        () => {
          const slotKey = btn.getAttribute('data-slot-key');
          const contextType = btn.getAttribute('data-context-type') || 'result';
          if (slotKey) {
            handleRunPhotoReview(slotKey, contextType);
          }
        },
        { signal }
      );
    });

    // 検出バグの弱点反映ボタン
    container.querySelectorAll('[data-action="apply-photo-bugs"]').forEach((btn) => {
      btn.addEventListener(
        'click',
        () => {
          const slotKey = btn.getAttribute('data-slot-key');
          if (slotKey) {
            handleApplyPhotoDetectedBugs(slotKey);
          }
        },
        { signal }
      );
    });
  }

  function bindModeEvents(signal) {
    // 共通：ハブへ戻る・各モード開始
    container.querySelectorAll('[data-action="go-hub"]').forEach((btn) => {
      btn.addEventListener('click', goHub, { signal });
    });

    container.querySelectorAll('[data-action="start-5min"]').forEach((btn) => {
      btn.addEventListener('click', () => startFiveMinMode(), { signal });
    });

    const start25Btn = container.querySelector('[data-action="start-25min"]');
    if (start25Btn) {
      start25Btn.addEventListener('click', () => startTwentyFiveMinMode(), { signal });
    }

    container.querySelectorAll('[data-action="start-promotion"]').forEach((btn) => {
      btn.addEventListener('click', () => startPromotionMode(), { signal });
    });

    // ハブ画面：AI特化4問生成（キャッシュ更新）
    const genAiBtn = container.querySelector('[data-action="generate-ai-batch"]');
    if (genAiBtn) {
      genAiBtn.addEventListener('click', handleGenerateAiBatchClick, { signal });
    }

    // 5分モード：もう1問挑戦する
    const fiveNextBtn = container.querySelector('[data-action="five-min-next"]');
    if (fiveNextBtn && fiveMinSession) {
      fiveNextBtn.addEventListener(
        'click',
        () => {
          startFiveMinMode({
            targetOriginStage: fiveMinSession.practiceOriginStage,
            isTargetedRetry: fiveMinSession.isTargetedRetry,
            focusBugIds: fiveMinSession.focusBugIds,
            excludePatternIds: fiveMinSession.usedPatternIds
          });
        },
        { signal }
      );
    }

    // 25分モード：中断確認
    const abort25Btn = container.querySelector('[data-action="confirm-abort-25min"]');
    if (abort25Btn) {
      abort25Btn.addEventListener(
        'click',
        () => {
          if (twentyFiveSession && twentyFiveSession.step < 4) {
            const ok = window.confirm('進行中の25分セッションを中断してハブ画面へ戻りますか？');
            if (!ok) return;
          }
          goHub();
        },
        { signal }
      );
    }

    // 25分モード：Step 1 -> Step 2
    const gotoStep2Btn = container.querySelector('[data-action="tf-goto-step2"]');
    if (gotoStep2Btn && twentyFiveSession) {
      gotoStep2Btn.addEventListener(
        'click',
        () => {
          resetSinglePhotoSlot('tf_step1');
          twentyFiveSession.step = 2;
          render();
          window.scrollTo({ top: 0, behavior: 'smooth' });
        },
        { signal }
      );
    }

    // 25分モード Step 2：タイマー操作＆入力＆切替
    const wbTimerToggle = container.querySelector('[data-action="wb-timer-toggle"]');
    if (wbTimerToggle && twentyFiveSession) {
      wbTimerToggle.addEventListener(
        'click',
        () => {
          if (twentyFiveSession.timerRunning) {
            stopWorkbookTimer();
            updateWorkbookTimerDom();
          } else {
            startWorkbookTimer();
          }
        },
        { signal }
      );
    }

    const wbTimerReset = container.querySelector('[data-action="wb-timer-reset"]');
    if (wbTimerReset && twentyFiveSession) {
      wbTimerReset.addEventListener(
        'click',
        () => {
          stopWorkbookTimer();
          twentyFiveSession.timerRemainingSec = 900;
          updateWorkbookTimerDom();
        },
        { signal }
      );
    }

    const wbSolvedInput = container.querySelector('#input-wb-solved');
    if (wbSolvedInput && twentyFiveSession) {
      wbSolvedInput.addEventListener(
        'input',
        () => {
          twentyFiveSession.workbookSolved = wbSolvedInput.value;
        },
        { signal }
      );
    }

    const wbMistakesInput = container.querySelector('#input-wb-mistakes');
    if (wbMistakesInput && twentyFiveSession) {
      wbMistakesInput.addEventListener(
        'input',
        () => {
          twentyFiveSession.workbookMistakes = wbMistakesInput.value;
        },
        { signal }
      );
    }

    const wbGotoStep3Btn = container.querySelector('[data-action="wb-goto-step3"]');
    if (wbGotoStep3Btn && twentyFiveSession) {
      wbGotoStep3Btn.addEventListener(
        'click',
        () => {
          const solvedRaw = String(twentyFiveSession.workbookSolved ?? '').trim();
          const mistakesRaw = String(twentyFiveSession.workbookMistakes ?? '').trim();
          if (solvedRaw === '' || mistakesRaw === '') {
            showToast('解いた問題数と間違えた問題数を両方入力してください。', 'error');
            return;
          }

          const solvedNum = Number(solvedRaw);
          const mistakesNum = Number(mistakesRaw);

          if (!Number.isInteger(solvedNum) || solvedNum < 1) {
            showToast('解いた問題数は 1 以上の整数で入力してください。', 'error');
            return;
          }
          if (!Number.isInteger(mistakesNum) || mistakesNum < 0 || mistakesNum > solvedNum) {
            showToast('間違えた問題数は 0 以上、かつ解いた問題数以下で入力してください。', 'error');
            return;
          }

          stopWorkbookTimer();
          resetSinglePhotoSlot('audit_step3');
          twentyFiveSession.workbookSolved = solvedNum;
          twentyFiveSession.workbookMistakes = mistakesNum;
          prepareStep3Defaults();
          twentyFiveSession.step = 3;
          render();
          window.scrollTo({ top: 0, behavior: 'smooth' });
        },
        { signal }
      );
    }

    const switchToAi3Btn = container.querySelector('[data-action="switch-to-ai3"]');
    if (switchToAi3Btn && twentyFiveSession) {
      switchToAi3Btn.addEventListener(
        'click',
        () => {
          stopWorkbookTimer();
          if (!twentyFiveSession.aiProblems) {
            const state = getState();
            const set = buildAiPriorityPracticeSet({
              stage: twentyFiveSession.sessionStage,
              count: 3,
              weaknesses: state.math.weaknesses,
              excludePatternIds: [
                twentyFiveSession.step1Problem?.patternId,
                twentyFiveSession.step1Problem?.id
              ].filter(Boolean)
            });
            twentyFiveSession.aiProblems = set;
            twentyFiveSession.aiDrafts = set.map((prob) => createEmptyDraft(prob));
            twentyFiveSession.aiResults = [null, null, null];
            twentyFiveSession.aiIndex = 0;
          }
          twentyFiveSession.step2SubMode = 'ai3';
          render();
        },
        { signal }
      );
    }

    const switchToWbBtn = container.querySelector('[data-action="switch-to-workbook"]');
    if (switchToWbBtn && twentyFiveSession) {
      switchToWbBtn.addEventListener(
        'click',
        () => {
          twentyFiveSession.step2SubMode = 'workbook';
          render();
        },
        { signal }
      );
    }

    container.querySelectorAll('[data-ai3-jump]').forEach((btn) => {
      btn.addEventListener(
        'click',
        () => {
          const idx = Number(btn.getAttribute('data-ai3-jump'));
          if (twentyFiveSession && Number.isInteger(idx) && idx >= 0 && idx < 3) {
            twentyFiveSession.aiIndex = idx;
            render();
          }
        },
        { signal }
      );
    });

    const ai3NextBtn = container.querySelector('[data-action="ai3-next-unsolved"]');
    if (ai3NextBtn && twentyFiveSession) {
      ai3NextBtn.addEventListener(
        'click',
        () => {
          const nextIdx = twentyFiveSession.aiResults.findIndex((r) => !r);
          if (nextIdx !== -1) {
            twentyFiveSession.aiIndex = nextIdx;
            render();
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
        },
        { signal }
      );
    }

    const ai3GotoStep3Btn = container.querySelector('[data-action="ai3-goto-step3"]');
    if (ai3GotoStep3Btn && twentyFiveSession) {
      ai3GotoStep3Btn.addEventListener(
        'click',
        () => {
          resetAllPhotoSlots();
          prepareStep3Defaults();
          twentyFiveSession.step = 3;
          render();
          window.scrollTo({ top: 0, behavior: 'smooth' });
        },
        { signal }
      );
    }

    // 25分モード Step 3（分岐A：ミス分析＆類題リトライ）
    container.querySelectorAll('[data-step3-bug]').forEach((chk) => {
      chk.addEventListener(
        'change',
        () => {
          if (!twentyFiveSession) return;
          const bId = chk.getAttribute('data-step3-bug');
          const set = new Set(twentyFiveSession.selectedMissedBugIds);
          if (chk.checked) {
            set.add(bId);
          } else {
            set.delete(bId);
          }
          twentyFiveSession.selectedMissedBugIds = Array.from(set);

          const labelEl = chk.closest('label');
          if (labelEl) {
            labelEl.className = chk.checked
              ? 'min-h-[46px] px-3 py-2 rounded-xl border flex items-center gap-3 cursor-pointer bg-rose-50/70 border-rose-300 text-slate-900'
              : 'min-h-[46px] px-3 py-2 rounded-xl border flex items-center gap-3 cursor-pointer bg-white border-slate-200 hover:bg-slate-50 text-slate-800';
          }
        },
        { signal }
      );
    });

    const mistakeNoteEl = container.querySelector('#step3-mistake-note');
    if (mistakeNoteEl && twentyFiveSession) {
      mistakeNoteEl.addEventListener(
        'input',
        () => {
          twentyFiveSession.mistakeNote = mistakeNoteEl.value;
        },
        { signal }
      );
    }

    const appendMemoChk = container.querySelector('#step3-append-memo');
    if (appendMemoChk && twentyFiveSession) {
      appendMemoChk.addEventListener(
        'change',
        () => {
          twentyFiveSession.appendToWeaknessMemo = appendMemoChk.checked;
        },
        { signal }
      );
    }

    const spawnRetryBtn = container.querySelector('[data-action="spawn-step3-retry"]');
    if (spawnRetryBtn && twentyFiveSession) {
      spawnRetryBtn.addEventListener(
        'click',
        () => {
          resetSinglePhotoSlot('tf_step3_retry');
          const state = getState();
          const focusBugs = twentyFiveSession.selectedMissedBugIds;
          const boostedWeaknesses = state.math.weaknesses.map((w) =>
            focusBugs.includes(w.id) ? { ...w, mastery: 0 } : w
          );
          const retryProb = pickProblemWithAiCache({
            stage: twentyFiveSession.sessionStage,
            weaknesses: boostedWeaknesses,
            excludePatternIds: [twentyFiveSession.step1Problem.patternId],
            focusBugIds: focusBugs,
            preferAiCache: true
          });
          twentyFiveSession.retryProblem = retryProb;
          twentyFiveSession.retryDraft = createEmptyDraft(retryProb);
          twentyFiveSession.retryResult = null;
          render();
        },
        { signal }
      );
    }

    const finish25Btn = container.querySelector('[data-action="finish-25min-session"]');
    if (finish25Btn) {
      finish25Btn.addEventListener(
        'click',
        () => {
          finalize25MinSession({ auditCompleted: false });
        },
        { signal }
      );
    }

    // 25分モード Step 3（分岐B：抜き打ち監査）
    container.querySelectorAll('[data-audit-check]').forEach((chk) => {
      chk.addEventListener(
        'change',
        () => {
          if (!twentyFiveSession) return;
          const id = chk.getAttribute('data-audit-check');
          const set = new Set(twentyFiveSession.auditCheckedIds);
          if (chk.checked) {
            set.add(id);
          } else {
            set.delete(id);
          }
          twentyFiveSession.auditCheckedIds = Array.from(set);

          const labelEl = chk.closest('label');
          if (labelEl) {
            labelEl.className = chk.checked
              ? 'min-h-[48px] px-3.5 py-2.5 rounded-xl border flex items-center gap-3 cursor-pointer transition-colors bg-emerald-50/80 border-emerald-300 text-slate-900'
              : 'min-h-[48px] px-3.5 py-2.5 rounded-xl border flex items-center gap-3 cursor-pointer transition-colors bg-white border-slate-200 hover:bg-slate-50 text-slate-800';
          }

          const allDone = AUDIT_CHECK_ITEMS.every((item) =>
            twentyFiveSession.auditCheckedIds.includes(item.id)
          );
          const completeBtn = container.querySelector('#btn-complete-audit');
          if (completeBtn) {
            completeBtn.disabled = !allDone;
          }
        },
        { signal }
      );
    });

    const auditMemoEl = container.querySelector('#input-audit-memo');
    if (auditMemoEl && twentyFiveSession) {
      auditMemoEl.addEventListener(
        'input',
        () => {
          twentyFiveSession.auditMemo = auditMemoEl.value;
          const warnBox = container.querySelector('#audit-memo-warning');
          if (warnBox) {
            if (hasMultiplyMinusWithoutParen(auditMemoEl.value)) {
              warnBox.classList.remove('hidden');
            } else {
              warnBox.classList.add('hidden');
            }
          }
        },
        { signal }
      );
    }

    const completeAuditBtn = container.querySelector('[data-action="complete-audit-and-save"]');
    if (completeAuditBtn && twentyFiveSession) {
      completeAuditBtn.addEventListener(
        'click',
        () => {
          const allDone = AUDIT_CHECK_ITEMS.every((item) =>
            twentyFiveSession.auditCheckedIds.includes(item.id)
          );
          if (!allDone) {
            showToast('4つの抜き打ち監査チェックをすべて確認してください。', 'warning');
            return;
          }
          if (hasMultiplyMinusWithoutParen(twentyFiveSession.auditMemo)) {
            showToast(
              '途中式メモに「×」と「-」のカッコ漏れがあります。× (-3) のようにカッコをつけてから完了してください。',
              'warning'
            );
            return;
          }
          finalize25MinSession({ auditCompleted: true });
        },
        { signal }
      );
    }

    // Stage昇格テスト（安定性のためローカル問題エンジンを使用）
    const beginPromoBtn = container.querySelector('[data-action="begin-promotion-questions"]');
    if (beginPromoBtn && promotionSession) {
      beginPromoBtn.addEventListener(
        'click',
        () => {
          const state = getState();
          const set = generatePracticeSet({
            stage: promotionSession.testedStage,
            count: 3,
            weaknesses: state.math.weaknesses,
            isPromotionTest: true
          });
          promotionSession.problems = set;
          promotionSession.drafts = set.map((prob) => createEmptyDraft(prob));
          promotionSession.currentIndex = 0;
          promotionSession.phase = 'testing';
          render();
          window.scrollTo({ top: 0, behavior: 'smooth' });
        },
        { signal }
      );
    }

    const abortPromoBtn = container.querySelector('[data-action="confirm-abort-promo"]');
    if (abortPromoBtn) {
      abortPromoBtn.addEventListener(
        'click',
        () => {
          const ok = window.confirm('昇格テストを中断して学習ハブへ戻りますか？');
          if (ok) goHub();
        },
        { signal }
      );
    }

    container.querySelectorAll('[data-promo-jump]').forEach((btn) => {
      btn.addEventListener(
        'click',
        () => {
          const qIdx = Number(btn.getAttribute('data-promo-jump'));
          if (promotionSession && Number.isInteger(qIdx) && qIdx >= 0 && qIdx < 3) {
            promotionSession.currentIndex = qIdx;
            render();
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
        },
        { signal }
      );
    });

    const promoPrevBtn = container.querySelector('[data-action="promo-prev"]');
    if (promoPrevBtn && promotionSession) {
      promoPrevBtn.addEventListener(
        'click',
        () => {
          if (promotionSession.currentIndex > 0) {
            promotionSession.currentIndex -= 1;
            render();
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
        },
        { signal }
      );
    }

    const promoNextBtn = container.querySelector('[data-action="promo-next"]');
    if (promoNextBtn && promotionSession) {
      promoNextBtn.addEventListener(
        'click',
        () => {
          if (promotionSession.currentIndex < 2) {
            promotionSession.currentIndex += 1;
            render();
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
        },
        { signal }
      );
    }

    const promoGradeAllBtn = container.querySelector('[data-action="promo-grade-all"]');
    if (promoGradeAllBtn) {
      promoGradeAllBtn.addEventListener('click', gradeAllPromotionProblems, { signal });
    }

    const promoRetryWeakBtn = container.querySelector('[data-action="promo-retry-weak-unit"]');
    if (promoRetryWeakBtn && promotionSession) {
      promoRetryWeakBtn.addEventListener(
        'click',
        () => {
          const failedIdx = promotionSession.results.findIndex((r) => !r.isCleanPass);
          const failedProb =
            failedIdx !== -1 ? promotionSession.problems[failedIdx] : promotionSession.problems[0];
          const failedRes =
            failedIdx !== -1 ? promotionSession.results[failedIdx] : null;
          const focusBugs =
            failedRes?.detectedBugIds?.length > 0
              ? failedRes.detectedBugIds
              : failedProb.targetBugs;

          startFiveMinMode({
            targetOriginStage: failedProb.originStage,
            isTargetedRetry: true,
            focusBugIds: focusBugs,
            excludePatternIds: [failedProb.patternId]
          });
        },
        { signal }
      );
    }
  }

  function render() {
    if (isDisposed || !container) return;
    detachListeners();
    listenerController = new AbortController();
    const { signal } = listenerController;

    let bodyHtml = '';
    if (viewMode === '5min') {
      bodyHtml = renderFiveMinHtml();
    } else if (viewMode === '25min') {
      bodyHtml = renderTwentyFiveMinHtml();
    } else if (viewMode === 'promotion') {
      bodyHtml = renderPromotionHtml();
    } else {
      bodyHtml = renderHubHtml();
    }

    container.innerHTML = `<div class="space-y-4 view-enter">${bodyHtml}</div>`;

    bindProblemFormEvents(signal);
    bindPhotoWidgetEvents(signal);
    bindModeEvents(signal);
  }

  render();

  // 画面アンマウント時のライフサイクル完全クリーンアップ
  return () => {
    isDisposed = true;
    photoSessionToken += 1;
    aiBatchReqId += 1;
    stopWorkbookTimer();
    detachListeners();
    photoSlotStates.clear();
  };
}
