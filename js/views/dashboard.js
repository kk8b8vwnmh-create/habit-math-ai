import {
  getState,
  getTodayRecord,
  isUsingMemoryFallback
} from '../storage.js';
import {
  MATH_STAGES,
  STAGE_WORKBOOK_SCOPES,
  getStageInfo,
  getRecommendedSchedule
} from '../services/mathEngine.js';

const WEEKDAY_LABELS = ['日', '月', '火', '水', '木', '金', '土'];

/**
 * YYYY-MM-DD 文字列をローカル日付として分解し、表示用の曜日・日付ラベルを作る
 * @param {string} dateKey
 */
function parseLocalDateKey(dateKey) {
  const parts = String(dateKey).split('-').map(Number);
  const year = parts[0] || 2026;
  const month = parts[1] || 1;
  const day = parts[2] || 1;
  const d = new Date(year, month - 1, day);
  return {
    weekday: WEEKDAY_LABELS[d.getDay()] || '',
    shortMd: `${month}/${day}`,
    dayNumber: day
  };
}

/**
 * 直近7日間（offset: -6 〜 0）の習慣カレンダー配列を生成する（ローカル日付基準）
 */
function buildRecentSevenDays(history, getOffsetLocalDate) {
  const now = new Date();
  const days = [];

  for (let offset = -6; offset <= 0; offset += 1) {
    const dateKey = getOffsetLocalDate(offset, now);
    const parsed = parseLocalDateKey(dateKey);
    const rec = history?.[dateKey];
    days.push({
      dateKey,
      weekday: parsed.weekday,
      shortMd: parsed.shortMd,
      dayNumber: parsed.dayNumber,
      isToday: offset === 0,
      completed: Boolean(rec?.completed),
      stretchSec: Number(rec?.stretchSec) || 0,
      mathSolved: Number(rec?.mathSolved) || 0
    });
  }

  return days;
}

/**
 * ホーム画面（ダッシュボード）を描画する
 * @param {HTMLElement} container
 * @param {object} ctx
 */
export function renderDashboardView(container, ctx) {
  const {
    navigateTo,
    escapeHtml,
    getLocalDateString,
    getOffsetLocalDate
  } = ctx;

  let isDisposed = false;

  function render() {
    if (isDisposed) return;

    const state = getState();
    const todayRecord = getTodayRecord(state);
    const memoryFallback = isUsingMemoryFallback();
    const schedule = getRecommendedSchedule(new Date());

    // 顔ストレッチ進捗
    const stretchGoalSec = Math.max(1, Number(state.profile.dailyStretchGoalSec) || 60);
    const stretchSec = todayRecord.stretchSec;
    const stretchPct = Math.min(100, Math.round((stretchSec / stretchGoalSec) * 100));
    const isStretchGoalMet = stretchSec >= stretchGoalSec;

    // 数学 Stage ＆ 昇格提案状態
    const currentStage = state.math.currentStage || 1;
    const stageInfo = getStageInfo(currentStage);
    const clearedSet = new Set(Array.isArray(state.math.clearedStages) ? state.math.clearedStages : []);
    const cleanStreak = Math.max(0, Number(state.math.stageCleanStreak) || 0);
    const cleanStreakClamped = Math.min(3, cleanStreak);
    const cleanStreakPct = Math.round((cleanStreakClamped / 3) * 100);
    const suggestPromotion =
      Boolean(state.math.shouldSuggestPromotion) ||
      (cleanStreak >= 3 && currentStage < 5);

    const workbookScope =
      state.math.nextWorkbookScope || STAGE_WORKBOOK_SCOPES[currentStage] || '';
    const weaknessMemo = state.math.weaknessMemo || '';

    // 直近7日間カレンダー
    const recentDays = buildRecentSevenDays(state.streak.history, getOffsetLocalDate);

    // 重点5大バグ（mastery の低い順＝対策優先度順にソート）
    const sortedWeaknesses = Array.isArray(state.math.weaknesses)
      ? [...state.math.weaknesses].sort((a, b) => a.mastery - b.mastery)
      : [];

    // A. インメモリフォールバック警告バナー
    const fallbackBannerHtml = memoryFallback
      ? `
        <section class="bg-amber-50 border-2 border-amber-400 rounded-2xl p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div class="flex items-start gap-2.5">
            <svg class="w-5 h-5 text-amber-600 shrink-0 mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path>
              <line x1="12" y1="9" x2="12" y2="13"></line>
              <line x1="12" y1="17" x2="12.01" y2="17"></line>
            </svg>
            <div class="space-y-0.5">
              <p class="text-xs font-extrabold text-amber-950">一時メモリモードで動作中</p>
              <p class="text-xs text-amber-900 leading-relaxed">
                ブラウザのストレージ制限により保存データが永続化されません。学習後に設定画面からJSONバックアップを保存してください。
              </p>
            </div>
          </div>
          <button
            type="button"
            data-action="go-settings"
            class="min-h-[44px] px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-extrabold shrink-0 transition-colors cursor-pointer"
          >
            バックアップ画面へ
          </button>
        </section>
      `
      : '';

    // B. 本日達成ステータスバッジ＆7日間カレンダーHTML
    const todayStatusBadgeHtml = todayRecord.completed
      ? `
        <span class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-300">
          <svg class="w-3.5 h-3.5 text-emerald-600 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M20 6L9 17l-5-5"></path>
          </svg>
          <span>本日達成済み</span>
        </span>
      `
      : `
        <span class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-extrabold bg-amber-100 text-amber-900 border border-amber-300">
          <svg class="w-3.5 h-3.5 text-amber-600 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="10"></circle>
            <polyline points="12 6 12 12 16 14"></polyline>
          </svg>
          <span>今日のあと1アクションで連続記録更新！</span>
        </span>
      `;

    const calendarGridHtml = recentDays
      .map((day) => {
        const wrapperStyle = day.isToday
          ? 'bg-indigo-50/90 border-2 border-indigo-500 shadow-xs'
          : 'bg-slate-50 border border-slate-200/80';

        const circleStyle = day.completed
          ? 'bg-emerald-500 text-white border-emerald-500'
          : day.isToday
            ? 'bg-white text-indigo-600 border-2 border-dashed border-indigo-400'
            : 'bg-white text-slate-300 border-slate-200';

        const circleContent = day.completed
          ? `<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6L9 17l-5-5"></path></svg>`
          : `<span class="text-[11px] font-bold">${escapeHtml(day.dayNumber)}</span>`;

        return `
          <div
            class="rounded-xl py-2 px-1 flex flex-col items-center gap-1 ${wrapperStyle}"
            title="${escapeHtml(day.dateKey)}: ${day.completed ? '達成済み' : '未達成'}"
          >
            <span class="text-[10px] font-bold ${day.isToday ? 'text-indigo-700' : 'text-slate-500'}">
              ${day.isToday ? '今日' : escapeHtml(day.weekday)}
            </span>
            <div class="w-7 h-7 rounded-full border flex items-center justify-center ${circleStyle}">
              ${circleContent}
            </div>
            <span class="text-[10px] font-medium ${day.isToday ? 'text-indigo-700 font-bold' : 'text-slate-400'}">
              ${escapeHtml(day.shortMd)}
            </span>
          </div>
        `;
      })
      .join('');

    // D. Stage 1〜5 ステップインジケータHTML
    const stageMapHtml = MATH_STAGES.map((stg) => {
      const isCleared = clearedSet.has(stg.stage);
      const isCurrent = stg.stage === currentStage;

      const pillClass = isCurrent
        ? 'bg-indigo-600 text-white border-indigo-600 ring-2 ring-indigo-200 font-extrabold'
        : isCleared
          ? 'bg-emerald-50 text-emerald-800 border-emerald-300 font-bold'
          : 'bg-slate-100 text-slate-400 border-slate-200 font-semibold';

      return `
        <div class="flex flex-col items-center gap-1">
          <div class="w-full py-2 px-1 rounded-xl border text-center text-xs ${pillClass}">
            ${isCleared && !isCurrent ? '✓ ' : ''}S${escapeHtml(stg.stage)}
          </div>
          <span class="text-[10px] text-center leading-tight ${isCurrent ? 'text-indigo-700 font-bold' : 'text-slate-500'} line-clamp-1">
            ${escapeHtml(stg.shortTitle.slice(0, 6))}
          </span>
        </div>
      `;
    }).join('');

    // E. 重点5大バグ優先度ランキングHTML
    const weaknessRankingHtml =
      sortedWeaknesses.length > 0
        ? sortedWeaknesses
            .map((w, idx) => {
              const masteryVal = Math.min(100, Math.max(0, Number(w.mastery) || 0));
              const barColor =
                masteryVal >= 80
                  ? 'bg-emerald-500'
                  : masteryVal >= 55
                    ? 'bg-indigo-600'
                    : 'bg-amber-500';

              const statusBadge =
                masteryVal >= 80
                  ? '<span class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">定着</span>'
                  : masteryVal >= 55
                    ? '<span class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">改善中</span>'
                    : '<span class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">重点対策</span>';

              return `
                <div class="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2">
                  <div class="flex items-start justify-between gap-2">
                    <div class="min-w-0 space-y-1">
                      <div class="flex flex-wrap items-center gap-1.5">
                        <span class="px-1.5 py-0.5 rounded text-[10px] font-extrabold bg-slate-800 text-white">
                          優先 #${idx + 1}
                        </span>
                        <span class="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-200 text-slate-700">
                          Stage ${escapeHtml(w.stage || 1)}
                        </span>
                        ${statusBadge}
                      </div>
                      <p class="text-xs sm:text-sm font-bold text-slate-900 break-words">
                        ${escapeHtml(w.topic)}
                      </p>
                    </div>
                    <span class="text-xs font-extrabold text-slate-800 shrink-0">
                      ${escapeHtml(masteryVal)}%
                    </span>
                  </div>
                  <div class="w-full h-2 bg-slate-200/80 rounded-full overflow-hidden">
                    <div
                      class="h-full ${barColor} rounded-full transition-all duration-300"
                      style="width: ${escapeHtml(masteryVal)}%"
                    ></div>
                  </div>
                </div>
              `;
            })
            .join('')
        : `
          <p class="text-xs text-slate-500 p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-center">
            登録された弱点項目はありません（設定画面から追加できます）
          </p>
        `;

    container.innerHTML = `
      <div class="space-y-4 view-enter">
        ${fallbackBannerHtml}

        <!-- B. 連続記録＆本日の達成ヒーローカード -->
        <section class="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs space-y-4">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p class="text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">毎日の習慣ストリーク</p>
              <div class="flex items-baseline gap-1.5">
                <span class="text-4xl font-extrabold text-slate-900 tracking-tight">${escapeHtml(state.streak.currentDays)}</span>
                <span class="text-base font-bold text-slate-700">日連続</span>
              </div>
              <p class="text-xs text-slate-500 mt-1">
                過去最高記録：<strong class="text-slate-800">${escapeHtml(state.streak.bestDays)}日</strong>
              </p>
            </div>

            <div class="flex flex-col items-start sm:items-end gap-1.5">
              ${todayStatusBadgeHtml}
              <span class="text-[11px] text-slate-400">
                達成条件：顔ストレッチ${escapeHtml(stretchGoalSec)}秒 または 数学1問以上
              </span>
            </div>
          </div>

          <!-- 直近7日間の習慣カレンダー -->
          <div class="pt-3.5 border-t border-slate-100">
            <div class="flex items-center justify-between mb-2">
              <span class="text-xs font-bold text-slate-700">直近7日間の習慣カレンダー</span>
              <span class="text-[11px] font-mono text-slate-400">${escapeHtml(getLocalDateString(new Date()))}</span>
            </div>
            <div class="grid grid-cols-7 gap-1.5">
              ${calendarGridHtml}
            </div>
          </div>
        </section>

        <!-- C. 今日の2大コア体験 クイックスタートカード -->
        <section class="space-y-3" aria-label="今日のクイックスタート">
          <h2 class="text-sm font-extrabold text-slate-900 px-0.5">今日の2大コア習慣</h2>

          <!-- ① 顔ストレッチ習慣（エメラルド基調） -->
          <article class="bg-white rounded-2xl border border-emerald-200/90 p-4 shadow-xs space-y-3.5">
            <div class="flex items-start justify-between gap-3">
              <div class="flex items-center gap-3 min-w-0">
                <div class="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center justify-center shrink-0" aria-hidden="true">
                  <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                    <circle cx="12" cy="12" r="9"></circle>
                    <path d="M8 14s1.5 2 4 2 4-2 4-2"></path>
                    <line x1="9" y1="9" x2="9.01" y2="9"></line>
                    <line x1="15" y1="9" x2="15.01" y2="9"></line>
                  </svg>
                </div>
                <div class="min-w-0">
                  <h3 class="text-base font-extrabold text-slate-900 truncate">顔ストレッチ習慣</h3>
                  <p class="text-xs text-slate-500">
                    累計セッション：<strong class="text-slate-700">${escapeHtml(state.stretch.totalSessions)}回</strong>
                  </p>
                </div>
              </div>
              <span class="shrink-0 px-2.5 py-1 rounded-lg text-xs font-extrabold ${isStretchGoalMet ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'}">
                ${escapeHtml(stretchSec)} / ${escapeHtml(stretchGoalSec)} 秒
              </span>
            </div>

            <div class="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
              <div
                class="h-full bg-emerald-500 rounded-full transition-all duration-300"
                style="width: ${escapeHtml(stretchPct)}%"
              ></div>
            </div>

            <button
              type="button"
              data-action="go-stretch"
              class="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white text-sm font-extrabold flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
            >
              <span>顔ストレッチを開始（60秒AIコース）</span>
              <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <line x1="5" y1="12" x2="19" y2="12"></line>
                <polyline points="12 5 19 12 12 19"></polyline>
              </svg>
            </button>
          </article>

          <!-- ② 中2数学・弱点克服（インディゴ基調） -->
          <article class="bg-white rounded-2xl border border-indigo-200/90 p-4 shadow-xs space-y-3.5">
            <div class="flex flex-wrap items-center justify-between gap-1.5">
              <span class="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${schedule.isBoostPeriod ? 'bg-amber-100 text-amber-900 border border-amber-300' : 'bg-indigo-100 text-indigo-800'}">
                ${escapeHtml(schedule.badgeText)}
              </span>
              <span class="text-xs font-bold text-slate-600">
                本日解答：<strong class="text-indigo-700">${escapeHtml(todayRecord.mathSolved)}問</strong>
              </span>
            </div>

            <div class="flex items-start gap-3">
              <div class="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-200 flex items-center justify-center shrink-0" aria-hidden="true">
                <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path>
                  <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path>
                  <path d="M9 8h6"></path>
                  <path d="M12 5v6"></path>
                  <path d="M9 14h6"></path>
                </svg>
              </div>
              <div class="min-w-0 flex-1">
                <h3 class="text-base font-extrabold text-slate-900 leading-snug">
                  ${escapeHtml(stageInfo.title)}
                </h3>
                <p class="text-xs text-slate-500 mt-0.5">
                  Stage内連続ミスなし：<strong class="text-indigo-700">${escapeHtml(cleanStreak)} / 3 回</strong>
                </p>
              </div>
            </div>

            <div class="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
              <div
                class="h-full bg-indigo-600 rounded-full transition-all duration-300"
                style="width: ${escapeHtml(cleanStreakPct)}%"
              ></div>
            </div>

            ${
              suggestPromotion
                ? `
                  <div class="p-3 rounded-xl bg-amber-50 border-2 border-amber-400 flex items-center justify-between gap-2">
                    <span class="text-xs font-extrabold text-amber-950">
                      🏆 昇格テスト解放中！3問連続完全正解で次Stageへ
                    </span>
                    <span class="shrink-0 px-2 py-0.5 rounded-md bg-amber-500 text-slate-950 text-[10px] font-extrabold">
                      挑戦可能
                    </span>
                  </div>
                `
                : ''
            }

            <button
              type="button"
              data-action="go-math"
              class="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white text-sm font-extrabold flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
            >
              <span>数学学習を開始する</span>
              <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <line x1="5" y1="12" x2="19" y2="12"></line>
                <polyline points="12 5 19 12 12 19"></polyline>
              </svg>
            </button>
          </article>
        </section>

        <!-- D. Stage 1〜5 進捗マップ ＆ 次回ワーク範囲・弱点メモカード -->
        <section class="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs space-y-3.5">
          <div class="flex items-center justify-between gap-2">
            <h2 class="text-sm font-extrabold text-slate-900">Stage 1〜5 進捗マップ＆学習指針</h2>
            <button
              type="button"
              data-action="go-settings"
              class="min-h-[44px] px-3 py-1.5 rounded-xl text-xs font-bold text-indigo-600 hover:bg-indigo-50 flex items-center gap-1 transition-colors cursor-pointer"
            >
              <span>設定で編集</span>
              <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <polyline points="9 18 15 12 9 6"></polyline>
              </svg>
            </button>
          </div>

          <div class="grid grid-cols-5 gap-1.5">
            ${stageMapHtml}
          </div>

          <div class="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
            <span class="block text-[11px] font-bold text-indigo-700">次回25分モード時の手元問題集範囲</span>
            <p class="text-xs font-bold text-slate-900 break-words">
              ${escapeHtml(workbookScope)}
            </p>
          </div>

          <div class="p-3 rounded-xl bg-amber-50/70 border border-amber-200 space-y-1">
            <span class="block text-[11px] font-bold text-amber-900">最新の弱点メモ</span>
            <p class="text-xs text-slate-800 leading-relaxed break-words">
              ${escapeHtml(weaknessMemo || '弱点メモは未設定です。')}
            </p>
          </div>
        </section>

        <!-- E. 重点5大バグ（弱点克服）優先度ランキングカード -->
        <section class="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs space-y-3">
          <div class="flex items-center justify-between gap-2">
            <div>
              <h2 class="text-sm font-extrabold text-slate-900">重点5大バグ 優先度ランキング</h2>
              <p class="text-[11px] text-slate-500">到達度が低い項目から優先的に出題されます</p>
            </div>
            <span class="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold shrink-0">
              全 ${escapeHtml(sortedWeaknesses.length)} 件
            </span>
          </div>

          <div class="space-y-2.5">
            ${weaknessRankingHtml}
          </div>
        </section>
      </div>
    `;

    bindEvents();
  }

  function bindEvents() {
    const stretchBtn = container.querySelector('[data-action="go-stretch"]');
    if (stretchBtn) {
      stretchBtn.addEventListener('click', () => navigateTo('stretch'));
    }

    const mathBtn = container.querySelector('[data-action="go-math"]');
    if (mathBtn) {
      mathBtn.addEventListener('click', () => navigateTo('math'));
    }

    container.querySelectorAll('[data-action="go-settings"]').forEach((btn) => {
      btn.addEventListener('click', () => navigateTo('settings'));
    });
  }

  render();

  return () => {
    isDisposed = true;
  };
}
