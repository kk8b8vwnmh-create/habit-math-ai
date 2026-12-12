import {
  getState,
  createInitialSeed,
  validateAndNormalizeData,
  isUsingMemoryFallback,
  formatLocalDate,
  updateStretchSensitivity,
  updateProgressSettings,
  updateMathStudyNotes,
  addWeaknessTopic,
  updateWeaknessMastery,
  removeWeaknessTopic,
  saveGeminiApiKey,
  exportStateJson,
  importStateJson,
  resetAllData,
} from '../storage.js';
import {
  STAGE_WORKBOOK_SCOPES,
  MATH_STAGES,
  BUG_DEFINITIONS,
  getStageInfo,
} from '../services/mathEngine.js';
import {
  GEMINI_PRIMARY_MODEL,
  GEMINI_FALLBACK_MODEL,
  testGeminiConnection,
  getCachedAiProblems,
  clearCachedAiProblems,
} from '../services/geminiService.js';

const CORE_BUG_IDS = new Set(['b1', 'b2', 'b3', 'b4', 'b5']);

function fallbackEscapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getStageOptions() {
  if (Array.isArray(MATH_STAGES) && MATH_STAGES.length > 0) {
    return MATH_STAGES.map((item, idx) => {
      const num = Number(item?.stage ?? item?.id ?? idx + 1);
      const info = typeof getStageInfo === 'function' ? getStageInfo(num) : item;
      return {
        stage: num,
        title: String(item?.title || info?.title || `Stage ${num}`),
        subtitle: String(
          item?.subtitle ||
            item?.description ||
            info?.subtitle ||
            info?.description ||
            ''
        ),
      };
    });
  }

  return [1, 2, 3, 4, 5].map((num) => {
    const info = typeof getStageInfo === 'function' ? getStageInfo(num) : null;
    return {
      stage: num,
      title: String(info?.title || `Stage ${num}`),
      subtitle: String(info?.subtitle || info?.description || ''),
    };
  });
}

function getWorkbookScopeByStage(stageNum) {
  const safeNum = Math.min(5, Math.max(1, Number(stageNum) || 1));
  if (STAGE_WORKBOOK_SCOPES) {
    if (Array.isArray(STAGE_WORKBOOK_SCOPES)) {
      const matched = STAGE_WORKBOOK_SCOPES.find(
        (entry) =>
          entry &&
          typeof entry === 'object' &&
          Number(entry.stage) === safeNum
      );
      if (matched) {
        return String(matched.scope || matched.label || matched.text || '');
      }
      const byIndex = STAGE_WORKBOOK_SCOPES[safeNum - 1];
      if (typeof byIndex === 'string') return byIndex;
      if (byIndex && typeof byIndex === 'object') {
        return String(byIndex.scope || byIndex.label || byIndex.text || '');
      }
    } else if (typeof STAGE_WORKBOOK_SCOPES === 'object') {
      const direct =
        STAGE_WORKBOOK_SCOPES[safeNum] ??
        STAGE_WORKBOOK_SCOPES[`stage${safeNum}`];
      if (typeof direct === 'string') return direct;
      if (direct && typeof direct === 'object') {
        return String(direct.scope || direct.label || direct.text || '');
      }
    }
  }

  const info = typeof getStageInfo === 'function' ? getStageInfo(safeNum) : null;
  return String(info?.workbookScope || info?.scope || '');
}

function getBugDefinitionMap() {
  const map = new Map();
  if (Array.isArray(BUG_DEFINITIONS)) {
    BUG_DEFINITIONS.forEach((def) => {
      if (def && def.id) {
        map.set(String(def.id), def);
      }
    });
  } else if (BUG_DEFINITIONS && typeof BUG_DEFINITIONS === 'object') {
    Object.entries(BUG_DEFINITIONS).forEach(([key, val]) => {
      const id = String(val?.id || key);
      map.set(id, val && typeof val === 'object' ? val : { id, title: String(val) });
    });
  }
  return map;
}

function detectGoalSecConfig() {
  try {
    const minSample = validateAndNormalizeData({
      profile: { dailyStretchGoalSec: 1 },
    });
    const maxSample = validateAndNormalizeData({
      profile: { dailyStretchGoalSec: 99999 },
    });
    const min = Number(minSample?.profile?.dailyStretchGoalSec);
    const max = Number(maxSample?.profile?.dailyStretchGoalSec);
    if (Number.isFinite(min) && Number.isFinite(max) && max > min) {
      return { min, max, step: 15 };
    }
  } catch {
    // Fallback to standard range
  }
  return { min: 30, max: 180, step: 15 };
}

function detectSensitivityConfig(currentVal) {
  try {
    const seed = createInitialSeed();
    const seedVal = seed?.stretch?.sensitivity;
    if (typeof seedVal === 'string') {
      return { mode: 'preset', defaultVal: seedVal };
    }
    const minSample = validateAndNormalizeData({
      stretch: { sensitivity: -10000 },
    });
    const maxSample = validateAndNormalizeData({
      stretch: { sensitivity: 100000 },
    });
    const min = Number(minSample?.stretch?.sensitivity);
    const max = Number(maxSample?.stretch?.sensitivity);
    if (Number.isFinite(min) && Number.isFinite(max) && max > min) {
      const span = max - min;
      const step = span <= 3 ? 0.1 : span <= 10 ? 1 : 5;
      return { mode: 'range', min, max, step };
    }
  } catch {
    // Fallback below
  }

  if (typeof currentVal === 'string') {
    return { mode: 'preset', defaultVal: currentVal };
  }
  if (typeof currentVal === 'number' && currentVal <= 3) {
    return { mode: 'range', min: 0.5, max: 1.5, step: 0.1 };
  }
  return { mode: 'range', min: 1, max: 100, step: 1 };
}

function detectPhaseGoalBounds() {
  try {
    const minSample = validateAndNormalizeData({
      math: { phaseGoalPoints: 1 },
    });
    const maxSample = validateAndNormalizeData({
      math: { phaseGoalPoints: 99999 },
    });
    const min = Number(minSample?.math?.phaseGoalPoints);
    const max = Number(maxSample?.math?.phaseGoalPoints);
    if (Number.isFinite(min) && Number.isFinite(max) && max > min) {
      return { min, max };
    }
  } catch {
    // Fallback below
  }
  return { min: 3, max: 50 };
}

function detectMasteryBounds(sampleWeaknesses) {
  try {
    const seed = createInitialSeed();
    const seedList = Array.isArray(seed?.math?.weaknesses)
      ? seed.math.weaknesses
      : [];
    if (seedList.length > 0) {
      const targetId = seedList[0]?.id || 'b1';
      const highSample = validateAndNormalizeData({
        math: {
          weaknesses: [{ ...seedList[0], id: targetId, mastery: 9999 }],
        },
      });
      const highItem = Array.isArray(highSample?.math?.weaknesses)
        ? highSample.math.weaknesses.find((w) => w?.id === targetId)
        : highSample?.math?.weaknesses?.[targetId];
      const max = Number(highItem?.mastery);
      if (Number.isFinite(max) && max > 0 && max <= 5) {
        return { min: 0, max, step: 1, suffix: ` / ${max}` };
      }
    }
  } catch {
    // Fallback below
  }

  const maxObserved = Array.isArray(sampleWeaknesses)
    ? sampleWeaknesses.reduce(
        (acc, w) => Math.max(acc, Number(w?.mastery) || 0),
        0
      )
    : 100;
  if (maxObserved > 0 && maxObserved <= 5) {
    return { min: 0, max: 5, step: 1, suffix: ' / 5' };
  }
  return { min: 0, max: 100, step: 5, suffix: '%' };
}

function normalizeWeaknessItems(rawWeaknesses) {
  const bugMap = getBugDefinitionMap();
  const rawList = Array.isArray(rawWeaknesses)
    ? rawWeaknesses
    : rawWeaknesses && typeof rawWeaknesses === 'object'
      ? Object.entries(rawWeaknesses).map(([id, val]) => ({
          id: val?.id || id,
          ...(val && typeof val === 'object'
            ? val
            : { mastery: Number(val) || 0 }),
        }))
      : [];

  return rawList.map((item, idx) => {
    const id = String(item?.id || `custom_${idx}`);
    const bugDef = bugMap.get(id);
    const title = String(
      item?.title ||
        item?.label ||
        item?.topic ||
        item?.name ||
        bugDef?.title ||
        bugDef?.label ||
        bugDef?.name ||
        id
    );
    const description = String(
      item?.description ||
        item?.detail ||
        bugDef?.description ||
        bugDef?.detail ||
        ''
    );
    const mastery = Number.isFinite(Number(item?.mastery))
      ? Number(item.mastery)
      : 50;
    const mistakeCount = Number.isFinite(Number(item?.mistakeCount ?? item?.count))
      ? Number(item?.mistakeCount ?? item?.count)
      : 0;
    const isCore = CORE_BUG_IDS.has(id) || Boolean(item?.isCore || item?.builtIn);

    return {
      id,
      title,
      description,
      mastery,
      mistakeCount,
      isCore,
    };
  });
}

function formatClearedItemsForTextarea(clearedItems) {
  if (Array.isArray(clearedItems)) {
    return clearedItems
      .map((item) => String(item ?? '').trim())
      .filter(Boolean)
      .join('\n');
  }
  return String(clearedItems ?? '');
}

function parseClearedItemsInput(rawText) {
  let expectsArray = true;
  try {
    const seed = createInitialSeed();
    expectsArray = Array.isArray(seed?.math?.clearedItems);
  } catch {
    expectsArray = true;
  }

  if (!expectsArray) {
    return String(rawText || '').trim();
  }

  return String(rawText || '')
    .split(/[\n,、]+/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

function maskApiKeyStatus(savedKey) {
  const trimmed = String(savedKey || '').trim();
  if (!trimmed) {
    return { isSet: false, label: '未設定' };
  }
  if (trimmed.length >= 8) {
    return {
      isSet: true,
      label: `設定済み（末尾4文字: ••••${trimmed.slice(-4)}）`,
    };
  }
  return { isSet: true, label: '設定済み' };
}

export function renderSettingsView(container, ctx = {}) {
  const escapeHtml =
    typeof ctx.escapeHtml === 'function' ? ctx.escapeHtml : fallbackEscapeHtml;
  const showToast =
    typeof ctx.showToast === 'function' ? ctx.showToast : () => {};
  const refreshHeader =
    typeof ctx.refreshHeader === 'function' ? ctx.refreshHeader : () => {};
  const getLocalDateString =
    typeof ctx.getLocalDateString === 'function'
      ? ctx.getLocalDateString
      : (d = new Date()) => formatLocalDate(d);

  let isDisposed = false;
  let listenerController = null;

  let draftApiKey = '';
  let showApiKeyPlain = false;
  let isTestingApi = false;
  let apiTestResult = null;
  let confirmResetOpen = false;

  function detachListeners() {
    if (listenerController) {
      listenerController.abort();
      listenerController = null;
    }
  }

  function render() {
    if (isDisposed || !container) return;
    detachListeners();
    listenerController = new AbortController();
    const { signal } = listenerController;

    const state = getState();
    const memoryFallbackActive =
      typeof isUsingMemoryFallback === 'function' && isUsingMemoryFallback();

    const currentStage = Math.min(
      5,
      Math.max(1, Number(state?.math?.currentStage) || 1)
    );
    const stageOptions = getStageOptions();
    const goalSecCfg = detectGoalSecConfig();
    const dailyGoalSec =
      Number(state?.profile?.dailyStretchGoalSec) || 60;
    const rawSensitivity = state?.stretch?.sensitivity ?? 1;
    const sensCfg = detectSensitivityConfig(rawSensitivity);
    const phaseGoalBounds = detectPhaseGoalBounds();
    const phaseGoalPoints =
      Number(state?.math?.phaseGoalPoints) || 10;
    const phasePoints = Number(state?.math?.phasePoints) || 0;

    const diagnosticSummary = String(state?.math?.diagnosticSummary || '');
    const weaknessMemo = String(state?.math?.weaknessMemo || '');
    const nextWorkbookScope = String(state?.math?.nextWorkbookScope || '');
    const clearedItemsText = formatClearedItemsForTextarea(
      state?.math?.clearedItems
    );
    const stageRecommendedScope = getWorkbookScopeByStage(currentStage);

    const weaknessItems = normalizeWeaknessItems(state?.math?.weaknesses);
    const masteryCfg = detectMasteryBounds(weaknessItems);

    const savedApiKey = String(state?.settings?.geminiApiKey || '');
    const keyStatus = maskApiKeyStatus(savedApiKey);
    const preferredModel = String(
      state?.settings?.preferredModel || GEMINI_PRIMARY_MODEL
    );
    const fallbackModel = String(
      state?.settings?.fallbackModel || GEMINI_FALLBACK_MODEL
    );
    const cachedAiProblemsCount =
      getCachedAiProblems(currentStage)?.items.length || 0;

    container.innerHTML = `
      <div class="space-y-4 view-enter">
        <div class="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
          <div class="flex items-center justify-between gap-2">
            <div>
              <h1 class="text-lg font-bold text-slate-800">設定・カリキュラム管理</h1>
              <p class="text-xs text-slate-500 mt-0.5">進捗ステージ・5大バグ・Gemini省エネ連携・データ保全</p>
            </div>
            <span class="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
              Stage ${escapeHtml(currentStage)}
            </span>
          </div>
          ${
            memoryFallbackActive
              ? `<div class="mt-3 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
                  ブラウザのストレージ制限により一時メモリモードで動作中です。設定変更後は下部「JSONエクスポート」でバックアップを保存してください。
                </div>`
              : ''
          }
        </div>

        <!-- セクションA: 基本進捗＆感度 -->
        <section class="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-4">
          <div class="flex items-center gap-2 border-b border-slate-100 pb-2.5">
            <span class="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-emerald-100 text-emerald-700 text-xs font-bold">A</span>
            <h2 class="text-sm font-bold text-slate-800">基本進捗＆顔ストレッチ感度</h2>
          </div>

          <div class="space-y-3">
            <div>
              <label for="setting-current-stage" class="block text-xs font-semibold text-slate-700 mb-1">
                数学 現在の演習ステージ（Stage 1〜5）
              </label>
              <select
                id="setting-current-stage"
                class="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                ${stageOptions
                  .map(
                    (opt) => `
                    <option value="${escapeHtml(opt.stage)}" ${
                      opt.stage === currentStage ? 'selected' : ''
                    }>
                      Stage ${escapeHtml(opt.stage)}: ${escapeHtml(opt.title)}
                    </option>
                  `
                  )
                  .join('')}
              </select>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label for="setting-phase-goal" class="block text-xs font-semibold text-slate-700 mb-1">
                  ステージ目標ポイント（現在: ${escapeHtml(phasePoints)} pt）
                </label>
                <input
                  id="setting-phase-goal"
                  type="number"
                  min="${escapeHtml(phaseGoalBounds.min)}"
                  max="${escapeHtml(phaseGoalBounds.max)}"
                  value="${escapeHtml(phaseGoalPoints)}"
                  class="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <div class="flex items-center justify-between mb-1">
                  <label for="setting-stretch-goal" class="text-xs font-semibold text-slate-700">
                    顔ストレッチ1日目標時間
                  </label>
                  <span id="label-stretch-goal-val" class="text-xs font-bold text-emerald-700">
                    ${escapeHtml(dailyGoalSec)}秒
                  </span>
                </div>
                <input
                  id="setting-stretch-goal"
                  type="range"
                  min="${escapeHtml(goalSecCfg.min)}"
                  max="${escapeHtml(goalSecCfg.max)}"
                  step="${escapeHtml(goalSecCfg.step)}"
                  value="${escapeHtml(dailyGoalSec)}"
                  class="touch-slider w-full min-h-[44px] accent-emerald-600"
                />
              </div>
            </div>

            <div>
              <div class="flex items-center justify-between mb-1">
                <label for="setting-stretch-sensitivity" class="text-xs font-semibold text-slate-700">
                  カメラ表情認識の感度調整
                </label>
                <span id="label-sensitivity-val" class="text-xs font-bold text-emerald-700">
                  ${escapeHtml(
                    typeof rawSensitivity === 'number' && sensCfg.step < 1
                      ? rawSensitivity.toFixed(1)
                      : rawSensitivity
                  )}
                </span>
              </div>
              ${
                sensCfg.mode === 'preset'
                  ? `<select
                      id="setting-stretch-sensitivity"
                      class="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    >
                      ${['low', 'normal', 'high']
                        .map(
                          (lv) => `
                          <option value="${lv}" ${
                            String(rawSensitivity) === lv ? 'selected' : ''
                          }>
                            ${
                              lv === 'low'
                                ? '低め（しっかり動かす）'
                                : lv === 'high'
                                  ? '高め（軽い動きで反応）'
                                  : '標準'
                            }
                          </option>
                        `
                        )
                        .join('')}
                    </select>`
                  : `<input
                      id="setting-stretch-sensitivity"
                      type="range"
                      min="${escapeHtml(sensCfg.min)}"
                      max="${escapeHtml(sensCfg.max)}"
                      step="${escapeHtml(sensCfg.step)}"
                      value="${escapeHtml(rawSensitivity)}"
                      class="touch-slider w-full min-h-[44px] accent-emerald-600"
                    />`
              }
            </div>

            <div class="pt-1">
              <button
                type="button"
                id="btn-save-section-a"
                class="w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-900 active:bg-slate-950 text-white text-sm font-semibold transition"
              >
                基本進捗・感度を保存
              </button>
            </div>
          </div>
        </section>

        <!-- セクションB: 学習メモ・ワーク範囲・クリア済み項目 -->
        <section class="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-4">
          <div class="flex items-center gap-2 border-b border-slate-100 pb-2.5">
            <span class="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-indigo-100 text-indigo-700 text-xs font-bold">B</span>
            <h2 class="text-sm font-bold text-slate-800">学習メモ・ワーク範囲・クリア済み項目</h2>
          </div>

          <div class="space-y-3">
            <div>
              <div class="flex flex-wrap items-center justify-between gap-2 mb-1">
                <label for="setting-workbook-scope" class="text-xs font-semibold text-slate-700">
                  次回市販ワーク範囲（25分演習モード連動）
                </label>
                ${
                  stageRecommendedScope
                    ? `<button
                        type="button"
                        id="btn-fill-stage-scope"
                        class="min-h-[44px] px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold border border-indigo-200 transition"
                      >
                        Stage ${escapeHtml(currentStage)} 推奨範囲をセット
                      </button>`
                    : ''
                }
              </div>
              <input
                id="setting-workbook-scope"
                type="text"
                value="${escapeHtml(nextWorkbookScope)}"
                placeholder="例: 学校ワーク P.34〜37 連立方程式の加減法・分数係数"
                class="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label for="setting-weakness-memo" class="block text-xs font-semibold text-slate-700 mb-1">
                重点弱点メモ（AI問題生成・添削でも参照）
              </label>
              <textarea
                id="setting-weakness-memo"
                rows="3"
                placeholder="例: 分数の引き算で分子全体にカッコを付け忘れる。回転体の見取り図を先に描く。"
                class="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >${escapeHtml(weaknessMemo)}</textarea>
            </div>

            <div>
              <label for="setting-diagnostic-summary" class="block text-xs font-semibold text-slate-700 mb-1">
                現状診断サマリー・指導方針メモ
              </label>
              <textarea
                id="setting-diagnostic-summary"
                rows="2"
                placeholder="例: 計算手順は理解しているが、1行で暗算処理したときに符号バグが発生しやすい。"
                class="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >${escapeHtml(diagnosticSummary)}</textarea>
            </div>

            <div>
              <label for="setting-cleared-items" class="block text-xs font-semibold text-slate-700 mb-1">
                クリア済み単元・定着項目（改行または読点で区切り）
              </label>
              <textarea
                id="setting-cleared-items"
                rows="3"
                placeholder="例: 正負の四則混合&#10;カッコ付き一次方程式"
                class="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >${escapeHtml(clearedItemsText)}</textarea>
            </div>

            <div class="pt-1">
              <button
                type="button"
                id="btn-save-section-b"
                class="w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white text-sm font-semibold transition"
              >
                学習メモ・ワーク範囲を保存
              </button>
            </div>
          </div>
        </section>

        <!-- セクションC: 5大バグ管理 -->
        <section class="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-4">
          <div class="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
            <div class="flex items-center gap-2">
              <span class="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-amber-100 text-amber-800 text-xs font-bold">C</span>
              <h2 class="text-sm font-bold text-slate-800">5大バグ＆弱点トピック管理</h2>
            </div>
            <span class="text-xs text-slate-500">低い項目を優先出題</span>
          </div>

          <div class="space-y-3">
            ${
              weaknessItems.length === 0
                ? `<p class="text-xs text-slate-500 py-2">登録されているバグ・弱点項目はありません。</p>`
                : weaknessItems
                    .map(
                      (item) => `
                      <div class="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                        <div class="flex items-start justify-between gap-2">
                          <div class="min-w-0">
                            <div class="flex items-center gap-1.5 flex-wrap">
                              <span class="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold ${
                                item.isCore
                                  ? 'bg-indigo-100 text-indigo-700'
                                  : 'bg-slate-200 text-slate-700'
                              }">
                                ${escapeHtml(item.isCore ? item.id.toUpperCase() : '追加')}
                              </span>
                              <span class="text-sm font-semibold text-slate-800 break-words">
                                ${escapeHtml(item.title)}
                              </span>
                              ${
                                item.mistakeCount > 0
                                  ? `<span class="text-[11px] text-rose-600 font-semibold">検知 ${escapeHtml(
                                      item.mistakeCount
                                    )}回</span>`
                                  : ''
                              }
                            </div>
                            ${
                              item.description
                                ? `<p class="text-xs text-slate-500 mt-0.5">${escapeHtml(
                                    item.description
                                  )}</p>`
                                : ''
                            }
                          </div>
                          <div class="flex items-center gap-2 shrink-0">
                            <span
                              data-mastery-label="${escapeHtml(item.id)}"
                              class="text-xs font-bold text-indigo-700 tabular-nums"
                            >
                              ${escapeHtml(item.mastery)}${escapeHtml(masteryCfg.suffix)}
                            </span>
                            ${
                              !item.isCore
                                ? `<button
                                    type="button"
                                    data-remove-weakness="${escapeHtml(item.id)}"
                                    class="min-h-[44px] min-w-[44px] px-2.5 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 text-xs font-semibold transition"
                                    aria-label="弱点トピックを削除"
                                  >
                                    削除
                                  </button>`
                                : ''
                            }
                          </div>
                        </div>

                        <input
                          type="range"
                          data-weakness-slider="${escapeHtml(item.id)}"
                          min="${escapeHtml(masteryCfg.min)}"
                          max="${escapeHtml(masteryCfg.max)}"
                          step="${escapeHtml(masteryCfg.step)}"
                          value="${escapeHtml(item.mastery)}"
                          class="touch-slider w-full min-h-[44px] accent-indigo-600"
                        />
                      </div>
                    `
                    )
                    .join('')
            }
          </div>

          <div class="pt-2 border-t border-slate-100">
            <label for="input-new-weakness" class="block text-xs font-semibold text-slate-700 mb-1.5">
              カスタム弱点トピックを追加
            </label>
            <div class="flex flex-col sm:flex-row gap-2">
              <input
                id="input-new-weakness"
                type="text"
                placeholder="例: 速さ・割合の連立方程式の立式"
                class="flex-1 min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <button
                type="button"
                id="btn-add-weakness"
                class="min-h-[44px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-sm font-semibold shrink-0 transition"
              >
                追加する
              </button>
            </div>
          </div>
        </section>

        <!-- セクションD: Gemini API 設定 -->
        <section class="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-4">
          <div class="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
            <div class="flex items-center gap-2">
              <span class="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-violet-100 text-violet-700 text-xs font-bold">D</span>
              <h2 class="text-sm font-bold text-slate-800">Gemini API 設定（省エネ連携）</h2>
            </div>
            <span class="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold ${
              keyStatus.isSet
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                : 'bg-slate-100 text-slate-600 border border-slate-200'
            }">
              ${escapeHtml(keyStatus.label)}
            </span>
          </div>

          <div class="text-xs text-slate-600 space-y-1 bg-slate-50 p-3 rounded-xl border border-slate-200">
            <p>・優先モデル: <code class="font-mono font-semibold text-slate-800">${escapeHtml(preferredModel)}</code> / フォールバック: <code class="font-mono font-semibold text-slate-800">${escapeHtml(fallbackModel)}</code></p>
            <p>・APIキーはこの端末のブラウザ内にのみ保存され、<code class="font-mono">x-goog-api-key</code> ヘッダーで安全に送信されます。未設定時もローカル問題エンジンで全機能を利用できます。</p>
          </div>

          <div class="space-y-3">
            <div>
              <label for="input-gemini-api-key" class="block text-xs font-semibold text-slate-700 mb-1">
                Gemini API キー
              </label>
              <div class="flex gap-2">
                <input
                  id="input-gemini-api-key"
                  type="${showApiKeyPlain ? 'text' : 'password'}"
                  autocomplete="off"
                  spellcheck="false"
                  value="${escapeHtml(draftApiKey)}"
                  placeholder="${
                    keyStatus.isSet
                      ? '新しいキーで上書きする場合に入力（空欄でも保存済みキーで接続テスト可）'
                      : 'AIza... から始まるAPIキーを入力'
                  }"
                  class="flex-1 min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  type="button"
                  id="btn-toggle-api-visibility"
                  class="min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 shrink-0 transition"
                >
                  ${showApiKeyPlain ? '隠す' : '表示'}
                </button>
              </div>
            </div>

            <div class="flex flex-wrap gap-2">
              <button
                type="button"
                id="btn-save-gemini-api"
                class="min-h-[44px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition"
              >
                APIキーを保存
              </button>

              <button
                type="button"
                id="btn-test-gemini-api"
                ${isTestingApi ? 'disabled' : ''}
                class="min-h-[44px] px-4 py-2 rounded-xl border border-indigo-300 bg-indigo-50 hover:bg-indigo-100 disabled:opacity-60 disabled:cursor-not-allowed text-indigo-800 text-sm font-semibold transition"
              >
                ${isTestingApi ? '接続確認中...' : '接続テスト'}
              </button>

              ${
                keyStatus.isSet
                  ? `<button
                      type="button"
                      id="btn-clear-gemini-api"
                      class="min-h-[44px] px-4 py-2 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 text-sm font-semibold transition"
                    >
                      保存済みキーを削除
                    </button>`
                  : ''
              }
            </div>

            ${
              apiTestResult
                ? apiTestResult.ok
                  ? `<div class="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 space-y-1">
                      <div class="font-bold flex items-center gap-1.5">
                        <span>接続テスト成功</span>
                        <span class="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 text-[11px]">
                          ${escapeHtml(apiTestResult.modelUsed)}
                        </span>
                      </div>
                      <p>フォールバック切替: ${
                        apiTestResult.usedFallback
                          ? 'あり（フォールバックモデルで応答）'
                          : 'なし（優先モデルで応答）'
                      }</p>
                      <p>応答メッセージ: ${escapeHtml(apiTestResult.message || '')}</p>
                    </div>`
                  : `<div class="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-1">
                      <div class="font-bold">接続テスト失敗</div>
                      <p>${escapeHtml(
                        apiTestResult.errorMessage ||
                          '接続確認に失敗しました。APIキーや通信状態を確認してください。'
                      )}</p>
                    </div>`
                : ''
            }

            <div class="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div class="text-xs text-slate-600">
                現在ステージ（Stage ${escapeHtml(currentStage)}）のAI問題キャッシュ:
                <span class="font-bold text-slate-800 ml-1">${escapeHtml(cachedAiProblemsCount)} 問</span>
              </div>
              ${
                cachedAiProblemsCount > 0
                  ? `<button
                      type="button"
                      id="btn-clear-stage-ai-cache"
                      class="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition"
                    >
                      現在StageのAIキャッシュをクリア
                    </button>`
                  : ''
              }
            </div>
          </div>
        </section>

        <!-- セクションE: JSONバックアップ・復元・リセット -->
        <section class="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-4">
          <div class="flex items-center gap-2 border-b border-slate-100 pb-2.5">
            <span class="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-slate-200 text-slate-700 text-xs font-bold">E</span>
            <h2 class="text-sm font-bold text-slate-800">データバックアップ・復元・初期化</h2>
          </div>

          <p class="text-xs text-slate-600">
            学習履歴・ストリーク・5大バグ習熟度・設定をJSONファイルとして保存・復元できます。
          </p>

          <div class="flex flex-wrap gap-2">
            <button
              type="button"
              id="btn-export-json"
              class="min-h-[44px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-sm font-semibold transition"
            >
              JSONバックアップを保存
            </button>

            <label
              for="input-import-json-file"
              class="inline-flex items-center justify-center min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold cursor-pointer transition"
            >
              JSONファイルから復元
            </label>
            <input
              id="input-import-json-file"
              type="file"
              accept="application/json,.json"
              class="hidden"
            />
          </div>

          <div class="pt-3 border-t border-slate-100">
            ${
              !confirmResetOpen
                ? `<button
                    type="button"
                    id="btn-open-reset-confirm"
                    class="min-h-[44px] px-4 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold transition"
                  >
                    全データを初期状態にリセット...
                  </button>`
                : `<div class="p-3.5 rounded-xl bg-rose-50 border border-rose-200 space-y-2.5">
                    <p class="text-xs font-semibold text-rose-800">
                      本当にすべての学習記録・ストリーク・設定を初期化しますか？（この操作は取り消せません）
                    </p>
                    <div class="flex flex-wrap gap-2">
                      <button
                        type="button"
                        id="btn-confirm-reset-all"
                        class="min-h-[44px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition"
                      >
                        初期化する
                      </button>
                      <button
                        type="button"
                        id="btn-cancel-reset-all"
                        class="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition"
                      >
                        キャンセル
                      </button>
                    </div>
                  </div>`
            }
          </div>
        </section>
      </div>
    `;

    bindEvents(signal, { currentStage, sensCfg, masteryCfg, stageRecommendedScope });
  }

  function bindEvents(
    signal,
    { currentStage, sensCfg, masteryCfg, stageRecommendedScope }
  ) {
    const goalSlider = container.querySelector('#setting-stretch-goal');
    const goalLabel = container.querySelector('#label-stretch-goal-val');
    if (goalSlider && goalLabel) {
      goalSlider.addEventListener(
        'input',
        () => {
          goalLabel.textContent = `${goalSlider.value}秒`;
        },
        { signal }
      );
    }

    const sensInput = container.querySelector('#setting-stretch-sensitivity');
    const sensLabel = container.querySelector('#label-sensitivity-val');
    if (sensInput && sensLabel) {
      sensInput.addEventListener(
        'input',
        () => {
          if (sensCfg.mode === 'range' && sensCfg.step < 1) {
            sensLabel.textContent = Number(sensInput.value).toFixed(1);
          } else {
            sensLabel.textContent = String(sensInput.value);
          }
        },
        { signal }
      );
    }

    const btnSaveA = container.querySelector('#btn-save-section-a');
    if (btnSaveA) {
      btnSaveA.addEventListener(
        'click',
        () => {
          const stageEl = container.querySelector('#setting-current-stage');
          const phaseGoalEl = container.querySelector('#setting-phase-goal');
          const nextStage = Math.min(
            5,
            Math.max(1, Number(stageEl?.value) || 1)
          );
          const nextPhaseGoal = Math.max(1, Number(phaseGoalEl?.value) || 10);
          const nextGoalSec = Math.max(15, Number(goalSlider?.value) || 60);
          const nextSens =
            sensCfg.mode === 'preset'
              ? String(sensInput?.value || 'normal')
              : Number(sensInput?.value) || 1;

          updateStretchSensitivity(nextSens);
          updateProgressSettings({
            currentStage: nextStage,
            currentPhase: nextStage,
            stage: nextStage,
            phaseGoalPoints: nextPhaseGoal,
            dailyStretchGoalSec: nextGoalSec,
            sensitivity: nextSens,
          });
          refreshHeader();
          showToast('基本進捗と感度設定を保存しました。', 'success');
          render();
        },
        { signal }
      );
    }

    const btnFillScope = container.querySelector('#btn-fill-stage-scope');
    if (btnFillScope) {
      btnFillScope.addEventListener(
        'click',
        () => {
          const scopeInput = container.querySelector('#setting-workbook-scope');
          if (scopeInput && stageRecommendedScope) {
            scopeInput.value = stageRecommendedScope;
            showToast(
              `Stage ${currentStage} の推奨ワーク範囲を入力欄にセットしました。`,
              'info'
            );
          }
        },
        { signal }
      );
    }

    const btnSaveB = container.querySelector('#btn-save-section-b');
    if (btnSaveB) {
      btnSaveB.addEventListener(
        'click',
        () => {
          const nextWorkbookScope = String(
            container.querySelector('#setting-workbook-scope')?.value || ''
          ).trim();
          const weaknessMemo = String(
            container.querySelector('#setting-weakness-memo')?.value || ''
          ).trim();
          const diagnosticSummary = String(
            container.querySelector('#setting-diagnostic-summary')?.value || ''
          ).trim();
          const clearedRaw = String(
            container.querySelector('#setting-cleared-items')?.value || ''
          );
          const clearedItems = parseClearedItemsInput(clearedRaw);

          updateMathStudyNotes({
            nextWorkbookScope,
            weaknessMemo,
            diagnosticSummary,
            clearedItems,
          });
          showToast('学習メモ・ワーク範囲・クリア済み項目を保存しました。', 'success');
          render();
        },
        { signal }
      );
    }

    const weaknessSliders = container.querySelectorAll('[data-weakness-slider]');
    weaknessSliders.forEach((slider) => {
      const id = slider.getAttribute('data-weakness-slider');
      if (!id) return;

      slider.addEventListener(
        'input',
        () => {
          const labelEl = container.querySelector(
            `[data-mastery-label="${CSS.escape(id)}"]`
          );
          if (labelEl) {
            labelEl.textContent = `${slider.value}${masteryCfg.suffix}`;
          }
        },
        { signal }
      );

      slider.addEventListener(
        'change',
        () => {
          const nextVal = Number(slider.value);
          updateWeaknessMastery(id, nextVal);
          const verifyList = normalizeWeaknessItems(getState()?.math?.weaknesses);
          const updatedItem = verifyList.find((w) => w.id === id);
          if (updatedItem && updatedItem.mastery !== nextVal) {
            updateWeaknessMastery({ id, topicId: id, mastery: nextVal });
          }
          showToast('習熟度を更新しました。', 'success');
        },
        { signal }
      );
    });

    const removeBtns = container.querySelectorAll('[data-remove-weakness]');
    removeBtns.forEach((btn) => {
      btn.addEventListener(
        'click',
        () => {
          const id = btn.getAttribute('data-remove-weakness');
          if (!id) return;
          removeWeaknessTopic(id);
          showToast('弱点トピックを削除しました。', 'info');
          render();
        },
        { signal }
      );
    });

    const btnAddWeakness = container.querySelector('#btn-add-weakness');
    const newWeaknessInput = container.querySelector('#input-new-weakness');
    if (btnAddWeakness && newWeaknessInput) {
      const handleAdd = () => {
        const text = String(newWeaknessInput.value || '').trim();
        if (!text) {
          showToast('追加する弱点トピック名を入力してください。', 'warning');
          return;
        }
        const prevLen = normalizeWeaknessItems(getState()?.math?.weaknesses).length;
        addWeaknessTopic(text);
        const afterLen = normalizeWeaknessItems(getState()?.math?.weaknesses).length;
        if (afterLen === prevLen) {
          addWeaknessTopic({
            title: text,
            topic: text,
            label: text,
            name: text,
          });
        }
        showToast('弱点トピックを追加しました。', 'success');
        render();
      };

      btnAddWeakness.addEventListener('click', handleAdd, { signal });
      newWeaknessInput.addEventListener(
        'keydown',
        (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            handleAdd();
          }
        },
        { signal }
      );
    }

    const apiKeyInput = container.querySelector('#input-gemini-api-key');
    if (apiKeyInput) {
      apiKeyInput.addEventListener(
        'input',
        () => {
          draftApiKey = apiKeyInput.value;
        },
        { signal }
      );
    }

    const btnToggleApiVis = container.querySelector('#btn-toggle-api-visibility');
    if (btnToggleApiVis) {
      btnToggleApiVis.addEventListener(
        'click',
        () => {
          if (apiKeyInput) {
            draftApiKey = apiKeyInput.value;
          }
          showApiKeyPlain = !showApiKeyPlain;
          render();
        },
        { signal }
      );
    }

    const btnSaveApi = container.querySelector('#btn-save-gemini-api');
    if (btnSaveApi) {
      btnSaveApi.addEventListener(
        'click',
        () => {
          const val = String(apiKeyInput?.value || '').trim();
          if (!val) {
            showToast('保存するGemini APIキーを入力してください。', 'warning');
            return;
          }
          saveGeminiApiKey(val);
          draftApiKey = '';
          showApiKeyPlain = false;
          showToast('Gemini APIキーを保存しました。', 'success');
          render();
        },
        { signal }
      );
    }

    const btnClearApi = container.querySelector('#btn-clear-gemini-api');
    if (btnClearApi) {
      btnClearApi.addEventListener(
        'click',
        () => {
          saveGeminiApiKey('');
          draftApiKey = '';
          apiTestResult = null;
          showToast('保存済みのGemini APIキーを削除しました。', 'info');
          render();
        },
        { signal }
      );
    }

    const btnTestApi = container.querySelector('#btn-test-gemini-api');
    if (btnTestApi) {
      btnTestApi.addEventListener(
        'click',
        async () => {
          if (isTestingApi) return;
          const inputVal = String(apiKeyInput?.value || '').trim();
          draftApiKey = apiKeyInput?.value || '';

          isTestingApi = true;
          apiTestResult = null;
          btnTestApi.disabled = true;
          btnTestApi.textContent = '接続確認中...';

          try {
            const result = await testGeminiConnection(inputVal);
            if (isDisposed) return;

            apiTestResult = result;
            if (result?.ok) {
              showToast(`Gemini接続成功（${result.modelUsed}）`, 'success');
            } else {
              showToast('Gemini接続テストに失敗しました。', 'error');
            }
          } catch {
            if (!isDisposed) {
              apiTestResult = {
                ok: false,
                errorCode: 'UNEXPECTED_ERROR',
                errorMessage:
                  '接続テスト中に予期しないエラーが発生しました。時間をおいて再試行してください。',
              };
              showToast('Gemini接続テストに失敗しました。', 'error');
            }
          } finally {
            if (!isDisposed) {
              isTestingApi = false;
              render();
            }
          }
        },
        { signal }
      );
    }

    const btnClearStageCache = container.querySelector('#btn-clear-stage-ai-cache');
    if (btnClearStageCache) {
      btnClearStageCache.addEventListener(
        'click',
        () => {
          clearCachedAiProblems(currentStage);
          showToast(
            `Stage ${currentStage} のAI問題キャッシュをクリアしました。`,
            'success'
          );
          render();
        },
        { signal }
      );
    }

    const btnExportJson = container.querySelector('#btn-export-json');
    if (btnExportJson) {
      btnExportJson.addEventListener(
        'click',
        () => {
          let objectUrl = '';
          try {
            const rawExport = exportStateJson();
            const jsonStr =
              typeof rawExport === 'string'
                ? rawExport
                : JSON.stringify(rawExport, null, 2);
            const blob = new Blob([jsonStr], { type: 'application/json' });
            objectUrl = URL.createObjectURL(blob);

            const dateStr = getLocalDateString(new Date());
            const anchor = document.createElement('a');
            anchor.href = objectUrl;
            anchor.download = `habit-math-backup-${dateStr}.json`;
            document.body.appendChild(anchor);
            anchor.click();
            document.body.removeChild(anchor);

            showToast('バックアップJSONを保存しました。', 'success');
          } catch {
            showToast('バックアップの出力に失敗しました。', 'error');
          } finally {
            if (objectUrl) {
              URL.revokeObjectURL(objectUrl);
            }
          }
        },
        { signal }
      );
    }

    const importFileInput = container.querySelector('#input-import-json-file');
    if (importFileInput) {
      importFileInput.addEventListener(
        'change',
        async () => {
          const file = importFileInput.files?.[0];
          if (!file) return;
          try {
            const jsonText = await file.text();
            if (isDisposed) return;

            const result = importStateJson(jsonText);
            if (
              result === false ||
              (result && typeof result === 'object' && 'ok' in result && !result.ok)
            ) {
              const reason =
                result?.error ||
                result?.message ||
                'JSONデータの形式が正しくありません。';
              showToast(String(reason), 'error');
              importFileInput.value = '';
              return;
            }

            draftApiKey = '';
            apiTestResult = null;
            refreshHeader();
            showToast('バックアップからデータを復元しました。', 'success');
            render();
          } catch {
            if (!isDisposed) {
              showToast('JSONファイルの読み込みに失敗しました。', 'error');
            }
          } finally {
            importFileInput.value = '';
          }
        },
        { signal }
      );
    }

    const btnOpenReset = container.querySelector('#btn-open-reset-confirm');
    if (btnOpenReset) {
      btnOpenReset.addEventListener(
        'click',
        () => {
          confirmResetOpen = true;
          render();
        },
        { signal }
      );
    }

    const btnCancelReset = container.querySelector('#btn-cancel-reset-all');
    if (btnCancelReset) {
      btnCancelReset.addEventListener(
        'click',
        () => {
          confirmResetOpen = false;
          render();
        },
        { signal }
      );
    }

    const btnConfirmReset = container.querySelector('#btn-confirm-reset-all');
    if (btnConfirmReset) {
      btnConfirmReset.addEventListener(
        'click',
        () => {
          resetAllData();
          confirmResetOpen = false;
          draftApiKey = '';
          apiTestResult = null;
          refreshHeader();
          showToast('全データを初期状態にリセットしました。', 'info');
          render();
        },
        { signal }
      );
    }
  }

  render();

  return function cleanup() {
    isDisposed = true;
    detachListeners();
  };
}
