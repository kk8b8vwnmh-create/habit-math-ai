import {
  formatLocalDate,
  getOffsetLocalDate,
  getState,
  getTodayRecord,
  isUsingMemoryFallback,
  setStorageWarningHandler
} from './storage.js';
import { renderDashboardView } from './views/dashboard.js';
import { renderFaceStretchView } from './views/faceStretch.js';
import { renderMathTutorView } from './views/mathTutor.js';
import { renderSettingsView } from './views/settings.js';

const ROUTES = {
  dashboard: renderDashboardView,
  stretch: renderFaceStretchView,
  math: renderMathTutorView,
  settings: renderSettingsView
};

let currentRoute = 'dashboard';
let currentCleanup = null;

/**
 * XSS防止のためのHTMLエスケープ関数
 * @param {unknown} str
 * @returns {string}
 */
export function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * ローカルタイムゾーン基準の YYYY-MM-DD 文字列を返すユーティリティ
 * @param {Date} [date=new Date()]
 * @returns {string}
 */
export function getLocalDateString(date = new Date()) {
  return formatLocalDate(date);
}

/**
 * 共通トースト通知を表示する
 * @param {string} message
 * @param {'success' | 'error' | 'warning' | 'info'} [type='info']
 */
export function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const styles = {
    success: {
      box: 'bg-emerald-600 text-white border-emerald-700',
      icon: `<svg class="w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"></path></svg>`
    },
    error: {
      box: 'bg-rose-600 text-white border-rose-700',
      icon: `<svg class="w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>`
    },
    warning: {
      box: 'bg-amber-500 text-slate-950 border-amber-600',
      icon: `<svg class="w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>`
    },
    info: {
      box: 'bg-slate-800 text-white border-slate-900',
      icon: `<svg class="w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>`
    }
  };

  const conf = styles[type] || styles.info;

  const toastEl = document.createElement('div');
  toastEl.className = `pointer-events-auto flex items-center justify-between gap-3 px-4 py-3 rounded-xl border shadow-lg text-sm font-medium toast-enter ${conf.box}`;

  const contentWrap = document.createElement('div');
  contentWrap.className = 'flex items-center gap-2.5 min-w-0';
  contentWrap.innerHTML = conf.icon;

  const textSpan = document.createElement('span');
  textSpan.className = 'leading-snug break-words';
  textSpan.textContent = message;
  contentWrap.appendChild(textSpan);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'shrink-0 w-7 h-7 rounded-lg flex items-center justify-center opacity-80 hover:opacity-100 transition-opacity';
  closeBtn.setAttribute('aria-label', '通知を閉じる');
  closeBtn.innerHTML = `<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>`;

  let dismissed = false;
  const dismiss = () => {
    if (dismissed) return;
    dismissed = true;
    toastEl.classList.remove('toast-enter');
    toastEl.classList.add('toast-leave');
    window.setTimeout(() => {
      toastEl.remove();
    }, 180);
  };

  closeBtn.addEventListener('click', dismiss);
  toastEl.appendChild(contentWrap);
  toastEl.appendChild(closeBtn);
  container.appendChild(toastEl);

  window.setTimeout(dismiss, 3600);
}

/**
 * 上部ヘッダーの連続日数＆本日達成ミニバッジを更新する
 */
export function refreshHeader() {
  const badgeContainer = document.getElementById('header-streak-badge');
  if (!badgeContainer) return;

  const state = getState();
  const todayRecord = getTodayRecord(state);
  const completed = todayRecord.completed;
  const fallbackWarn = isUsingMemoryFallback();

  const pillStyle = completed
    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
    : 'bg-slate-100 text-slate-700 border-slate-200';

  const statusDot = completed
    ? `<span class="w-2 h-2 rounded-full bg-emerald-500" aria-hidden="true"></span>`
    : `<span class="w-2 h-2 rounded-full bg-amber-400" aria-hidden="true"></span>`;

  badgeContainer.innerHTML = `
    <div class="flex items-center gap-1.5">
      ${
        fallbackWarn
          ? `<span class="px-2 py-1 rounded-lg bg-amber-100 text-amber-800 text-[11px] font-semibold border border-amber-300" title="インメモリ動作中">一時保存</span>`
          : ''
      }
      <div class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border text-xs font-bold ${pillStyle}">
        ${statusDot}
        <span>${escapeHtml(state.streak.currentDays)}日連続</span>
      </div>
    </div>
  `;
}

/**
 * ボトムナビゲーションのアクティブ表示を切り替える
 * @param {string} activeRoute
 */
function updateBottomNavState(activeRoute) {
  const buttons = document.querySelectorAll('.nav-tab-btn[data-nav]');
  buttons.forEach((btn) => {
    const route = btn.getAttribute('data-nav');
    const isActive = route === activeRoute;

    if (isActive) {
      const activeColor =
        route === 'stretch'
          ? 'text-emerald-600 bg-emerald-50/80 font-bold'
          : 'text-indigo-600 bg-indigo-50/80 font-bold';
      btn.className = `nav-tab-btn min-h-[52px] flex flex-col items-center justify-center gap-0.5 rounded-xl text-xs transition-colors ${activeColor}`;
      btn.setAttribute('aria-current', 'page');
    } else {
      btn.className =
        'nav-tab-btn min-h-[52px] flex flex-col items-center justify-center gap-0.5 rounded-xl text-xs font-medium text-slate-500 hover:text-slate-800 hover:bg-slate-100/70 transition-colors';
      btn.removeAttribute('aria-current');
    }
  });
}

/**
 * 指定ルートへ画面遷移する（前回ビューの cleanup() ライフサイクルフックを確実に実行）
 * @param {'dashboard' | 'stretch' | 'math' | 'settings'} route
 * @param {{ syncHash?: boolean }} [options]
 */
export function navigateTo(route, { syncHash = true } = {}) {
  const targetRoute = Object.prototype.hasOwnProperty.call(ROUTES, route) ? route : 'dashboard';
  const mainEl = document.getElementById('app-main');
  if (!mainEl) return;

  // 前回ビューが cleanup() 関数を返していた場合は必ず実行する
  if (typeof currentCleanup === 'function') {
    try {
      currentCleanup();
    } catch (err) {
      console.error('View cleanup error:', err);
    } finally {
      currentCleanup = null;
    }
  }

  currentRoute = targetRoute;
  if (syncHash) {
    const desiredHash = `#${targetRoute}`;
    if (window.location.hash !== desiredHash) {
      window.history.replaceState(null, '', desiredHash);
    }
  }

  updateBottomNavState(targetRoute);
  refreshHeader();

  // ビューコンテナをリセットしフェードアニメーションを再適用
  mainEl.innerHTML = '';
  const viewWrapper = document.createElement('div');
  viewWrapper.className = 'view-enter space-y-4';
  mainEl.appendChild(viewWrapper);

  const renderFn = ROUTES[targetRoute];
  const viewContext = {
    navigateTo,
    showToast,
    escapeHtml,
    getLocalDateString,
    getOffsetLocalDate,
    refreshHeader
  };

  const lifecycleResult = renderFn(viewWrapper, viewContext);
  if (typeof lifecycleResult === 'function') {
    currentCleanup = lifecycleResult;
  } else if (lifecycleResult && typeof lifecycleResult.cleanup === 'function') {
    currentCleanup = lifecycleResult.cleanup;
  }

  window.scrollTo({ top: 0, behavior: 'instant' });
}

function resolveRouteFromHash() {
  const raw = window.location.hash.replace(/^#/, '').trim();
  return Object.prototype.hasOwnProperty.call(ROUTES, raw) ? raw : 'dashboard';
}

function initApp() {
  // ストレージ警告ハンドラを接続（破損復旧やインメモリフォールバック警告を表示）
  setStorageWarningHandler((warningMessage) => {
    showToast(warningMessage, 'warning');
  });

  // ボトムナビゲーションのイベント登録
  const navButtons = document.querySelectorAll('.nav-tab-btn[data-nav]');
  navButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-nav');
      if (target && target !== currentRoute) {
        navigateTo(target);
      }
    });
  });

  // ブラウザのハッシュ変更監視
  window.addEventListener('hashchange', () => {
    const hashRoute = resolveRouteFromHash();
    if (hashRoute !== currentRoute) {
      navigateTo(hashRoute, { syncHash: false });
    }
  });

  // 初回画面描画
  const initialRoute = resolveRouteFromHash();
  navigateTo(initialRoute);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}
