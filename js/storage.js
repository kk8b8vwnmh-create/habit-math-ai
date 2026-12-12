export const STORAGE_KEY = 'habit_math_tracker_v1';

const DEFAULT_STAGE_WORKBOOK_SCOPES = {
  1: '臨海テキストまたは学校ワークの「分数・小数を含む一次方程式」',
  2: '臨海テキストまたは学校ワークの「一次方程式・連立方程式の文章題／式の利用」',
  3: '臨海テキストまたは学校ワークの「一次関数の式・変化の割合・グラフと図形」',
  4: '臨海テキストまたは学校ワークの「空間図形（回転体の体積）・データの活用」',
  5: '臨海テキスト・過去模試の「中2総まとめ複合演習（方程式・一次関数・空間図形）」'
};

let memoryState = null;
let memoryFallbackActive = false;
let warningCallback = null;
const pendingWarnings = [];

/**
 * ローカルタイムゾーン基準の YYYY-MM-DD 文字列を生成する（UTC変換は使用しない）
 * @param {Date} [date=new Date()]
 * @returns {string}
 */
export function formatLocalDate(date = new Date()) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * 基準日から指定日数オフセットしたローカル日付 YYYY-MM-DD を返す
 * @param {number} daysOffset
 * @param {Date} [baseDate=new Date()]
 * @returns {string}
 */
export function getOffsetLocalDate(daysOffset, baseDate = new Date()) {
  const d = baseDate instanceof Date && !Number.isNaN(baseDate.getTime()) ? baseDate : new Date();
  const shifted = new Date(d.getFullYear(), d.getMonth(), d.getDate() + daysOffset);
  return formatLocalDate(shifted);
}

/**
 * ストレージ警告ハンドラを登録する（初期化時に保留された警告があれば即時通知）
 * @param {(message: string) => void} fn
 */
export function setStorageWarningHandler(fn) {
  warningCallback = typeof fn === 'function' ? fn : null;
  if (warningCallback && pendingWarnings.length > 0) {
    while (pendingWarnings.length > 0) {
      const msg = pendingWarnings.shift();
      warningCallback(msg);
    }
  }
}

function emitWarning(message) {
  if (warningCallback) {
    warningCallback(message);
  } else {
    pendingWarnings.push(message);
  }
}

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function isPlainObject(val) {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function clampNumber(val, min, max, fallback) {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function computeWeaknessStatus(mastery) {
  if (mastery >= 80) return 'mastered';
  if (mastery >= 55) return 'improving';
  return 'focus';
}

function computePhasePoints(currentStage, clearedStages, stageCleanStreak) {
  if (currentStage === 5 && Array.isArray(clearedStages) && clearedStages.includes(5)) {
    return 100;
  }
  return Math.min(100, Math.round((Math.min(Math.max(0, stageCleanStreak), 3) / 3) * 100));
}

/**
 * 真の初期シードデータ（curriculumVersion: 2）を生成する
 * @param {Date} [_now=new Date()]
 */
export function createInitialSeed(_now = new Date()) {
  const history = {};
  const seedDates = [
    '2026-12-01',
    '2026-12-02',
    '2026-12-03',
    '2026-12-04',
    '2026-12-05',
    '2026-12-06',
    '2026-12-07',
    '2026-12-08',
    '2026-12-09'
  ];

  for (let i = 0; i < seedDates.length; i += 1) {
    history[seedDates[i]] = {
      stretchSec: 60,
      mathSolved: 3,
      completed: true
    };
  }

  return {
    schemaVersion: 1,
    profile: {
      dailyStretchGoalSec: 60
    },
    streak: {
      currentDays: 9,
      bestDays: 9,
      lastCompletedDate: '2026-12-09',
      history
    },
    stretch: {
      sensitivity: 0.5,
      totalSessions: 9,
      logs: [
        {
          date: '2026-12-09',
          timestamp: Date.parse('2026-12-09T12:00:00Z'),
          addedSec: 60
        }
      ]
    },
    math: {
      curriculumVersion: 2,
      currentStage: 1,
      currentPhase: 1,
      phaseGoalPoints: 100,
      phasePoints: 33,
      stageCleanStreak: 1,
      shouldSuggestPromotion: false,
      clearedStages: [],
      lastUpdatedDate: '2026-12-09',
      diagnosticSummary: {
        score: 8,
        total: 10,
        masteredBasics: ['正負の数', '分数計算', '文字式', '分配法則', '基本の立式']
      },
      clearedItems: [
        '1行1操作の縦揃え',
        '最後の「x = ○」の書き切り',
        '負の分数係数の逆数掛けにおける符号処理'
      ],
      weaknessMemo:
        '問題文の符号転記ミス・約分未完了に注意。× と - が並ぶときはカッコをつける。機械的なダメ出しのみにせず、できた点・成長点を伝えた上で改善点をフィードバックする',
      nextWorkbookScope: DEFAULT_STAGE_WORKBOOK_SCOPES[1],
      weaknesses: [
        {
          id: 'b1',
          stage: 1,
          topic: '【途中打ち切りバグ】最後の x = ○ 書き切り忘れ',
          description: '一次方程式で途中まで合っているのに、最後の x = （答え） を書き切る前に止まる',
          mastery: 55,
          attempts: 6,
          correct: 4,
          status: 'improving'
        },
        {
          id: 'b2',
          stage: 1,
          topic: '【符号反転バグ】移項・カッコ前のマイナス分配・変化の割合',
          description:
            '移項・カッコ前のマイナス分配・一次関数の増加量／変化の割合（負の傾き）での符号ミス',
          mastery: 40,
          attempts: 8,
          correct: 3,
          status: 'focus'
        },
        {
          id: 'b3',
          stage: 2,
          topic: '【立式フリーズ】式の利用・方程式文章題の日本語分解',
          description:
            '過去模試0点の「式の利用」「一次方程式・連立方程式の文章題」（いきなり式を作ろうとして手が止まる）',
          mastery: 15,
          attempts: 4,
          correct: 0,
          status: 'focus'
        },
        {
          id: 'b4',
          stage: 3,
          topic: '【グラフと図形の白紙】一次関数の座標・面積・動点',
          description:
            '過去模試0/12の「一次関数のグラフと図形（座標から底辺・高さを読み取る面積計算・動点）」',
          mastery: 10,
          attempts: 4,
          correct: 0,
          status: 'focus'
        },
        {
          id: 'b5',
          stage: 4,
          topic: '【立体イメージ不足】回転体の体積（見取り図・断面図作図）',
          description:
            '過去模試4/12の「回転体の体積（見取り図・回転軸・半径・高さを紙に描かずに考える）」',
          mastery: 35,
          attempts: 3,
          correct: 1,
          status: 'focus'
        }
      ],
      mistakeLogs: [],
      sessionLogs: [],
      problemCache: {}
    },
    settings: {
      geminiApiKey: '',
      preferredModel: 'gemini-3.8-flash',
      fallbackModel: 'gemini-3.5-flash-lite'
    }
  };
}

/**
 * YYYY-MM-DD 文字列から1日前のローカル日付文字列を計算する
 * @param {string} dateStr
 * @returns {string}
 */
function prevDateKey(dateStr) {
  const parts = dateStr.split('-').map(Number);
  const d = new Date(parts[0], parts[1] - 1, parts[2] - 1);
  return formatLocalDate(d);
}

/**
 * 履歴マップから指定基準日までの連続達成日数をカウントする
 * @param {Record<string, {completed?: boolean}>} history
 * @param {string} anchorDate
 * @returns {number}
 */
function countStreakEndingAt(history, anchorDate) {
  let count = 0;
  let cursor = anchorDate;
  while (count < 3650 && history[cursor]?.completed) {
    count += 1;
    cursor = prevDateKey(cursor);
  }
  return count;
}

function normalizeHistoryMap(rawHistory) {
  const datePattern = /^\d{4}-\d{2}-\d{2}$/;
  const normalizedHistory = {};
  if (isPlainObject(rawHistory)) {
    for (const [dateKey, entry] of Object.entries(rawHistory)) {
      if (datePattern.test(dateKey) && isPlainObject(entry)) {
        normalizedHistory[dateKey] = {
          stretchSec: Math.round(clampNumber(entry.stretchSec, 0, 86400, 0)),
          mathSolved: Math.round(clampNumber(entry.mathSolved, 0, 10000, 0)),
          completed: Boolean(entry.completed)
        };
      }
    }
  }
  return normalizedHistory;
}

function normalizeStretchLogs(rawLogs) {
  const datePattern = /^\d{4}-\d{2}-\d{2}$/;
  if (!Array.isArray(rawLogs)) return [];
  return rawLogs
    .filter((l) => isPlainObject(l))
    .slice(0, 50)
    .map((l) => ({
      date: typeof l.date === 'string' && datePattern.test(l.date) ? l.date : formatLocalDate(),
      timestamp: Number.isFinite(Number(l.timestamp)) ? Number(l.timestamp) : Date.now(),
      addedSec: Math.round(clampNumber(l.addedSec, 0, 3600, 0))
    }));
}

/**
 * 必須キーおよびデータ構造を検証し、安全なスキーマ（curriculumVersion: 2）へ正規化・マイグレーションする
 * @param {unknown} rawData
 * @returns {{ valid: boolean, data?: object, migrated?: boolean, error?: string }}
 */
export function validateAndNormalizeData(rawData) {
  if (!isPlainObject(rawData)) {
    return { valid: false, error: 'データ形式がオブジェクトではありません。' };
  }

  if (!('schemaVersion' in rawData) || typeof rawData.schemaVersion !== 'number') {
    return { valid: false, error: '必須キー schemaVersion が存在しないか不正です。' };
  }

  if (!('streak' in rawData) || !isPlainObject(rawData.streak)) {
    return { valid: false, error: '必須キー streak が存在しないか不正です。' };
  }

  if (!('math' in rawData) || !isPlainObject(rawData.math)) {
    return { valid: false, error: '必須キー math が存在しないか不正です。' };
  }

  if ('history' in rawData.streak && !isPlainObject(rawData.streak.history)) {
    return { valid: false, error: 'streak.history の形式が不正です。' };
  }

  if ('weaknesses' in rawData.math && !Array.isArray(rawData.math.weaknesses)) {
    return { valid: false, error: 'math.weaknesses が配列ではありません。' };
  }

  const seed = createInitialSeed();
  const datePattern = /^\d{4}-\d{2}-\d{2}$/;

  const dailyStretchGoalSec = Math.round(
    clampNumber(rawData.profile?.dailyStretchGoalSec, 10, 3600, seed.profile.dailyStretchGoalSec)
  );

  const normalizedStretch = {
    sensitivity: clampNumber(rawData.stretch?.sensitivity, 0.1, 1.0, seed.stretch.sensitivity),
    totalSessions: Math.round(
      clampNumber(rawData.stretch?.totalSessions, 0, 999999, seed.stretch.totalSessions)
    ),
    logs: Array.isArray(rawData.stretch?.logs)
      ? normalizeStretchLogs(rawData.stretch.logs)
      : seed.stretch.logs
  };

  const normalizedSettings = {
    geminiApiKey:
      typeof rawData.settings?.geminiApiKey === 'string'
        ? rawData.settings.geminiApiKey.trim()
        : '',
    preferredModel:
      typeof rawData.settings?.preferredModel === 'string' && rawData.settings.preferredModel.trim()
        ? rawData.settings.preferredModel.trim()
        : seed.settings.preferredModel,
    fallbackModel:
      typeof rawData.settings?.fallbackModel === 'string' && rawData.settings.fallbackModel.trim()
        ? rawData.settings.fallbackModel.trim()
        : seed.settings.fallbackModel
  };

  const rawHistory = normalizeHistoryMap(rawData.streak.history);

  // Phase 1暫定シード（curriculumVersion 未設定または 2 未満）からの自動移行
  const isLegacyCurriculum =
    !rawData.math.curriculumVersion || Number(rawData.math.curriculumVersion) < 2;

  if (isLegacyCurriculum) {
    const mergedHistory = {
      ...seed.streak.history,
      ...rawHistory
    };

    // 2026-12-01 〜 2026-12-09 の真の初期達成履歴を確実に保持しつつ、2026-12-10以降の記録をマージ
    for (const [seedDate, seedEntry] of Object.entries(seed.streak.history)) {
      const existing = rawHistory[seedDate];
      if (!existing) {
        mergedHistory[seedDate] = { ...seedEntry };
      } else {
        mergedHistory[seedDate] = {
          stretchSec: Math.max(seedEntry.stretchSec, existing.stretchSec),
          mathSolved: Math.max(seedEntry.mathSolved, existing.mathSolved),
          completed: Boolean(existing.completed || seedEntry.completed)
        };
      }
    }

    const completedDates = Object.keys(mergedHistory)
      .filter((k) => mergedHistory[k]?.completed)
      .sort();
    const latestCompletedDate =
      completedDates.length > 0
        ? completedDates[completedDates.length - 1]
        : seed.streak.lastCompletedDate;

    const recountedDays = countStreakEndingAt(mergedHistory, latestCompletedDate);
    const rawCurrentDays = Math.round(clampNumber(rawData.streak.currentDays, 0, 99999, 0));
    const rawBestDays = Math.round(clampNumber(rawData.streak.bestDays, 0, 99999, 0));

    // Phase 1暫定値（8日、当日達成で9日）を真の初期値（9日、当日2026-12-10達成で10日）へ整合移行
    const migratedCurrentDays =
      rawCurrentDays > recountedDays ? rawCurrentDays : Math.max(9, recountedDays);
    const migratedBestDays = Math.max(migratedCurrentDays, rawBestDays, 9);

    const migratedStretchSessions = Math.max(9, normalizedStretch.totalSessions);
    const migratedStretchLogs =
      normalizedStretch.logs.length > 0 ? normalizedStretch.logs : seed.stretch.logs;

    return {
      valid: true,
      migrated: true,
      data: {
        schemaVersion: 1,
        profile: {
          dailyStretchGoalSec
        },
        streak: {
          currentDays: migratedCurrentDays,
          bestDays: migratedBestDays,
          lastCompletedDate: latestCompletedDate,
          history: mergedHistory
        },
        stretch: {
          sensitivity: normalizedStretch.sensitivity,
          totalSessions: migratedStretchSessions,
          logs: migratedStretchLogs
        },
        math: deepClone(seed.math),
        settings: normalizedSettings
      }
    };
  }

  // curriculumVersion >= 2 の通常正規化
  const currentDays = Math.round(clampNumber(rawData.streak.currentDays, 0, 99999, 0));
  const bestDays = Math.max(
    currentDays,
    Math.round(clampNumber(rawData.streak.bestDays, 0, 99999, currentDays))
  );
  const lastCompletedDate =
    typeof rawData.streak.lastCompletedDate === 'string' &&
    datePattern.test(rawData.streak.lastCompletedDate)
      ? rawData.streak.lastCompletedDate
      : null;

  const rawStageVal =
    rawData.math.currentStage !== undefined
      ? rawData.math.currentStage
      : rawData.math.currentPhase;
  const syncedStage = Math.round(clampNumber(rawStageVal, 1, 5, 1));
  const stageCleanStreak = Math.round(clampNumber(rawData.math.stageCleanStreak, 0, 999, 0));

  const clearedStages = Array.isArray(rawData.math.clearedStages)
    ? Array.from(
        new Set(
          rawData.math.clearedStages
            .map((n) => Math.round(Number(n)))
            .filter((n) => Number.isInteger(n) && n >= 1 && n <= 5)
        )
      ).sort((a, b) => a - b)
    : [];

  const defaultPhasePoints = computePhasePoints(syncedStage, clearedStages, stageCleanStreak);
  const phasePoints = Math.round(
    clampNumber(rawData.math.phasePoints, 0, 100, defaultPhasePoints)
  );

  const normalizedWeaknesses = Array.isArray(rawData.math.weaknesses)
    ? rawData.math.weaknesses
        .filter(
          (item) =>
            isPlainObject(item) && typeof item.topic === 'string' && item.topic.trim().length > 0
        )
        .map((item, index) => {
          const mastery = Math.round(clampNumber(item.mastery, 0, 100, 40));
          const attempts = Math.round(clampNumber(item.attempts, 0, 100000, 0));
          const correct = Math.min(attempts, Math.round(clampNumber(item.correct, 0, 100000, 0)));
          const itemStage = Math.round(clampNumber(item.stage, 1, 5, 1));
          const allowedStatuses = ['focus', 'improving', 'review', 'mastered'];
          const rawStatus =
            typeof item.status === 'string' && allowedStatuses.includes(item.status)
              ? item.status === 'review'
                ? 'improving'
                : item.status
              : computeWeaknessStatus(mastery);

          return {
            id:
              typeof item.id === 'string' && item.id.trim()
                ? item.id.trim()
                : `b_custom_${Date.now()}_${index}`,
            stage: itemStage,
            topic: item.topic.trim().slice(0, 100),
            description:
              typeof item.description === 'string' ? item.description.trim().slice(0, 240) : '',
            mastery,
            attempts,
            correct,
            status: rawStatus
          };
        })
    : deepClone(seed.math.weaknesses);

  const diagnosticSummary = isPlainObject(rawData.math.diagnosticSummary)
    ? {
        score: Math.round(
          clampNumber(
            rawData.math.diagnosticSummary.score,
            0,
            100,
            seed.math.diagnosticSummary.score
          )
        ),
        total: Math.round(
          clampNumber(
            rawData.math.diagnosticSummary.total,
            1,
            100,
            seed.math.diagnosticSummary.total
          )
        ),
        masteredBasics: Array.isArray(rawData.math.diagnosticSummary.masteredBasics)
          ? rawData.math.diagnosticSummary.masteredBasics
              .filter((s) => typeof s === 'string' && s.trim())
              .map((s) => s.trim().slice(0, 60))
          : deepClone(seed.math.diagnosticSummary.masteredBasics)
      }
    : deepClone(seed.math.diagnosticSummary);

  const clearedItems = Array.isArray(rawData.math.clearedItems)
    ? rawData.math.clearedItems
        .filter((s) => typeof s === 'string' && s.trim())
        .map((s) => s.trim().slice(0, 120))
    : deepClone(seed.math.clearedItems);

  const mistakeLogs = Array.isArray(rawData.math.mistakeLogs)
    ? rawData.math.mistakeLogs
        .filter((m) => isPlainObject(m))
        .slice(0, 30)
        .map((m, idx) => ({
          id: typeof m.id === 'string' && m.id.trim() ? m.id.trim() : `ml_${Date.now()}_${idx}`,
          date:
            typeof m.date === 'string' && datePattern.test(m.date) ? m.date : formatLocalDate(),
          timestamp: Number.isFinite(Number(m.timestamp)) ? Number(m.timestamp) : Date.now(),
          stage: Math.round(clampNumber(m.stage, 1, 5, syncedStage)),
          mode: typeof m.mode === 'string' ? m.mode : '5min',
          missedBugIds: Array.isArray(m.missedBugIds)
            ? m.missedBugIds.filter((b) => typeof b === 'string')
            : [],
          note: typeof m.note === 'string' ? m.note.trim().slice(0, 300) : ''
        }))
    : [];

  const sessionLogs = Array.isArray(rawData.math.sessionLogs)
    ? rawData.math.sessionLogs
        .filter((s) => isPlainObject(s))
        .slice(0, 50)
        .map((s, idx) => ({
          id: typeof s.id === 'string' && s.id.trim() ? s.id.trim() : `sl_${Date.now()}_${idx}`,
          date:
            typeof s.date === 'string' && datePattern.test(s.date) ? s.date : formatLocalDate(),
          timestamp: Number.isFinite(Number(s.timestamp)) ? Number(s.timestamp) : Date.now(),
          mode: typeof s.mode === 'string' ? s.mode : '5min',
          stage: Math.round(clampNumber(s.stage, 1, 5, syncedStage)),
          isPerfect: Boolean(s.isPerfect),
          solvedCount: Math.round(clampNumber(s.solvedCount, 0, 1000, 0)),
          correctCount: Math.round(clampNumber(s.correctCount, 0, 1000, 0)),
          testedBugIds: Array.isArray(s.testedBugIds)
            ? s.testedBugIds.filter((b) => typeof b === 'string')
            : [],
          missedBugIds: Array.isArray(s.missedBugIds)
            ? s.missedBugIds.filter((b) => typeof b === 'string')
            : [],
          passedPromotion: Boolean(s.passedPromotion),
          workbookSolved: Math.round(clampNumber(s.workbookSolved, 0, 1000, 0)),
          workbookMistakes: Math.round(clampNumber(s.workbookMistakes, 0, 1000, 0)),
          auditCompleted: Boolean(s.auditCompleted),
          summaryText: typeof s.summaryText === 'string' ? s.summaryText.trim().slice(0, 300) : ''
        }))
    : [];

  const normalized = {
    schemaVersion: 1,
    profile: {
      dailyStretchGoalSec
    },
    streak: {
      currentDays,
      bestDays,
      lastCompletedDate,
      history: rawHistory
    },
    stretch: normalizedStretch,
    math: {
      curriculumVersion: 2,
      currentStage: syncedStage,
      currentPhase: syncedStage,
      phaseGoalPoints: Math.round(clampNumber(rawData.math.phaseGoalPoints, 10, 10000, 100)),
      phasePoints,
      stageCleanStreak,
      shouldSuggestPromotion: Boolean(rawData.math.shouldSuggestPromotion),
      clearedStages,
      lastUpdatedDate:
        typeof rawData.math.lastUpdatedDate === 'string' &&
        datePattern.test(rawData.math.lastUpdatedDate)
          ? rawData.math.lastUpdatedDate
          : seed.math.lastUpdatedDate,
      diagnosticSummary,
      clearedItems,
      weaknessMemo:
        typeof rawData.math.weaknessMemo === 'string'
          ? rawData.math.weaknessMemo.trim().slice(0, 600)
          : seed.math.weaknessMemo,
      nextWorkbookScope:
        typeof rawData.math.nextWorkbookScope === 'string' && rawData.math.nextWorkbookScope.trim()
          ? rawData.math.nextWorkbookScope.trim().slice(0, 200)
          : DEFAULT_STAGE_WORKBOOK_SCOPES[syncedStage],
      weaknesses: normalizedWeaknesses,
      mistakeLogs,
      sessionLogs,
      problemCache: isPlainObject(rawData.math.problemCache) ? rawData.math.problemCache : {}
    },
    settings: normalizedSettings
  };

  return { valid: true, migrated: false, data: normalized };
}

/**
 * ストレージから状態を読み込む（初回時はシード保存、旧バージョンは自動移行、破損・例外時は安全にフォールバック）
 */
function ensureStateLoaded() {
  if (memoryState !== null) {
    return memoryState;
  }

  let rawText = null;
  try {
    rawText = window.localStorage.getItem(STORAGE_KEY);
  } catch (err) {
    memoryFallbackActive = true;
    memoryState = createInitialSeed();
    emitWarning(
      'ブラウザのストレージ制限により一時メモリモードで動作しています（リロード時にリセットされます）。'
    );
    return memoryState;
  }

  if (rawText === null) {
    const initial = createInitialSeed();
    memoryState = initial;
    persistState(initial);
    return memoryState;
  }

  try {
    const parsed = JSON.parse(rawText);
    const check = validateAndNormalizeData(parsed);
    if (!check.valid) {
      const recovered = createInitialSeed();
      memoryState = recovered;
      persistState(recovered);
      emitWarning('保存データの形式が破損していたため、初期データへ安全に復旧しました。');
      return memoryState;
    }
    memoryState = check.data;
    if (check.migrated) {
      persistState(check.data);
    }
    return memoryState;
  } catch (err) {
    const recovered = createInitialSeed();
    memoryState = recovered;
    persistState(recovered);
    emitWarning('保存データ（JSON）が破損していたため、初期データへ安全に復旧しました。');
    return memoryState;
  }
}

/**
 * 状態を localStorage に保存する（失敗時はインメモリへフォールバック）
 * @param {object} nextState
 * @returns {boolean} localStorageへの書き込み成否
 */
function persistState(nextState) {
  memoryState = deepClone(nextState);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(memoryState));
    memoryFallbackActive = false;
    return true;
  } catch (err) {
    const wasAlreadyFallback = memoryFallbackActive;
    memoryFallbackActive = true;
    if (!wasAlreadyFallback) {
      emitWarning(
        'ストレージへの保存に失敗したため、インメモリ状態にフォールバックしました。JSONバックアップを推奨します。'
      );
    }
    return false;
  }
}

export function isUsingMemoryFallback() {
  ensureStateLoaded();
  return memoryFallbackActive;
}

/**
 * 現在のアプリ状態のコピーを取得する
 */
export function getState() {
  return deepClone(ensureStateLoaded());
}

/**
 * 今日（ローカル日付）のアクティビティレコードを取得する（未作成の場合はデフォルト値を返す）
 */
export function getTodayRecord(state = ensureStateLoaded()) {
  const today = formatLocalDate(new Date());
  const rec = state.streak?.history?.[today];
  if (!rec) {
    return { stretchSec: 0, mathSolved: 0, completed: false };
  }
  return {
    stretchSec: Number(rec.stretchSec) || 0,
    mathSolved: Number(rec.mathSolved) || 0,
    completed: Boolean(rec.completed)
  };
}

/**
 * 今日の達成判定・ストリーク更新関数
 * @param {{ addStretchSec?: number, addMathSolved?: number }} params
 */
export function recordActivity({ addStretchSec = 0, addMathSolved = 0 } = {}) {
  const state = getState();
  const now = new Date();
  const today = formatLocalDate(now);
  const yesterday = getOffsetLocalDate(-1, now);

  const safeAddStretch = Math.max(0, Math.round(Number(addStretchSec) || 0));
  const safeAddMath = Math.max(0, Math.round(Number(addMathSolved) || 0));

  const prevToday = state.streak.history[today] || {
    stretchSec: 0,
    mathSolved: 0,
    completed: false
  };

  const nextToday = {
    stretchSec: prevToday.stretchSec + safeAddStretch,
    mathSolved: prevToday.mathSolved + safeAddMath,
    completed: Boolean(prevToday.completed)
  };

  if (safeAddStretch > 0) {
    state.stretch.totalSessions = (Number(state.stretch.totalSessions) || 0) + 1;
    state.stretch.logs.unshift({
      date: today,
      timestamp: now.getTime(),
      addedSec: safeAddStretch
    });
    if (state.stretch.logs.length > 50) {
      state.stretch.logs = state.stretch.logs.slice(0, 50);
    }
  }

  const goalSec = Math.max(1, Number(state.profile.dailyStretchGoalSec) || 60);
  const achievedCondition = nextToday.stretchSec >= goalSec || nextToday.mathSolved >= 1;

  let newlyCompletedToday = false;

  if (achievedCondition) {
    nextToday.completed = true;

    if (state.streak.lastCompletedDate !== today) {
      if (state.streak.lastCompletedDate === yesterday) {
        state.streak.currentDays = (Number(state.streak.currentDays) || 0) + 1;
      } else {
        state.streak.currentDays = 1;
      }
      state.streak.lastCompletedDate = today;
      state.streak.bestDays = Math.max(
        Number(state.streak.bestDays) || 0,
        state.streak.currentDays
      );
      newlyCompletedToday = true;
    }
  }

  state.streak.history[today] = nextToday;
  persistState(state);

  return {
    state: getState(),
    todayRecord: { ...nextToday },
    newlyCompletedToday,
    currentDays: state.streak.currentDays,
    bestDays: state.streak.bestDays
  };
}

/**
 * 顔ストレッチAIの基準判定閾値（0.50〜0.65）を更新・保存する
 * @param {number} threshold
 * @returns {object} 更新後の状態コピー
 */
export function updateStretchSensitivity(threshold) {
  const state = getState();
  const clamped = clampNumber(threshold, 0.5, 0.65, 0.5);
  state.stretch.sensitivity = Number(clamped.toFixed(2));
  persistState(state);
  return getState();
}

/**
 * 数学セッション結果を記録し、連続日数・弱点マスタリー・Stage昇格判定を一括更新する
 */
export function recordMathSessionResult({
  mode = '5min',
  stage,
  isPerfect = false,
  solvedCount = 1,
  correctCount = 0,
  testedBugIds = [],
  missedBugIds = [],
  mistakeNote = '',
  passedPromotion = false,
  workbookSolved = 0,
  workbookMistakes = 0,
  auditCompleted = false,
  summaryText = ''
} = {}) {
  const safeSolvedCount = Math.max(0, Math.round(Number(solvedCount) || 0));
  const safeCorrectCount = Math.max(0, Math.round(Number(correctCount) || 0));
  const safeWorkbookSolved = Math.max(0, Math.round(Number(workbookSolved) || 0));
  const safeWorkbookMistakes = Math.max(0, Math.round(Number(workbookMistakes) || 0));

  // 1. 連続日数・本日の数学解答数を更新
  const activityRes = recordActivity({
    addStretchSec: 0,
    addMathSolved: Math.max(1, safeSolvedCount + safeWorkbookSolved)
  });
  const state = activityRes.state;
  const now = new Date();
  const today = formatLocalDate(now);

  // 2. math.weaknesses の更新（testedBugIds と missedBugIds を統合処理）
  const testedSet = new Set(
    Array.isArray(testedBugIds) ? testedBugIds.filter((id) => typeof id === 'string' && id) : []
  );
  const missedSet = new Set(
    Array.isArray(missedBugIds) ? missedBugIds.filter((id) => typeof id === 'string' && id) : []
  );
  const unionBugs = new Set([...testedSet, ...missedSet]);

  for (const bugId of unionBugs) {
    const target = state.math.weaknesses.find((w) => w.id === bugId);
    if (!target) continue;

    target.attempts = (Number(target.attempts) || 0) + 1;
    if (missedSet.has(bugId)) {
      target.mastery = Math.max(0, (Number(target.mastery) || 0) - 6);
    } else if (testedSet.has(bugId)) {
      target.correct = (Number(target.correct) || 0) + 1;
      target.mastery = Math.min(100, (Number(target.mastery) || 0) + 8);
    }
    target.status = computeWeaknessStatus(target.mastery);
  }

  // 3. Stage進捗・昇格判定
  const sessionStage = Math.round(
    clampNumber(stage !== undefined ? stage : state.math.currentStage, 1, 5, state.math.currentStage)
  );
  let promoted = false;

  if (mode === '5min' || mode === '25min') {
    if (isPerfect === true) {
      state.math.stageCleanStreak = (Number(state.math.stageCleanStreak) || 0) + 1;
      if (state.math.stageCleanStreak >= 3 && state.math.currentStage < 5) {
        state.math.shouldSuggestPromotion = true;
      }
    } else {
      state.math.stageCleanStreak = 0;
      state.math.shouldSuggestPromotion = false;
    }
  } else if (mode === 'promotion') {
    if (passedPromotion === true && isPerfect === true) {
      const nextCleared = new Set(
        Array.isArray(state.math.clearedStages) ? state.math.clearedStages : []
      );
      nextCleared.add(sessionStage);
      state.math.clearedStages = Array.from(nextCleared).sort((a, b) => a - b);

      if (state.math.currentStage < 5) {
        state.math.currentStage += 1;
        state.math.currentPhase = state.math.currentStage;
        state.math.stageCleanStreak = 0;
        state.math.shouldSuggestPromotion = false;
        state.math.nextWorkbookScope =
          DEFAULT_STAGE_WORKBOOK_SCOPES[state.math.currentStage] || state.math.nextWorkbookScope;
        promoted = true;
      } else {
        state.math.shouldSuggestPromotion = false;
        state.math.phasePoints = 100;
        promoted = true;
      }
    } else {
      state.math.stageCleanStreak = 0;
      state.math.shouldSuggestPromotion = false;
    }
  }

  // 4. phasePoints 同期
  state.math.currentPhase = state.math.currentStage;
  state.math.phasePoints = computePhasePoints(
    state.math.currentStage,
    state.math.clearedStages,
    state.math.stageCleanStreak
  );

  // 5. mistakeLogs（最大30件）と sessionLogs（最大50件）の記録
  const trimmedNote = typeof mistakeNote === 'string' ? mistakeNote.trim().slice(0, 300) : '';
  if (trimmedNote.length > 0 || missedSet.size > 0) {
    state.math.mistakeLogs.unshift({
      id: `ml_${now.getTime()}_${Math.random().toString(36).slice(2, 6)}`,
      date: today,
      timestamp: now.getTime(),
      stage: sessionStage,
      mode: String(mode),
      missedBugIds: Array.from(missedSet),
      note: trimmedNote
    });
    if (state.math.mistakeLogs.length > 30) {
      state.math.mistakeLogs = state.math.mistakeLogs.slice(0, 30);
    }
  }

  state.math.sessionLogs.unshift({
    id: `sl_${now.getTime()}_${Math.random().toString(36).slice(2, 6)}`,
    date: today,
    timestamp: now.getTime(),
    mode: String(mode),
    stage: sessionStage,
    isPerfect: Boolean(isPerfect),
    solvedCount: safeSolvedCount,
    correctCount: safeCorrectCount,
    testedBugIds: Array.from(testedSet),
    missedBugIds: Array.from(missedSet),
    passedPromotion: Boolean(passedPromotion),
    workbookSolved: safeWorkbookSolved,
    workbookMistakes: safeWorkbookMistakes,
    auditCompleted: Boolean(auditCompleted),
    summaryText: typeof summaryText === 'string' ? summaryText.trim().slice(0, 300) : ''
  });
  if (state.math.sessionLogs.length > 50) {
    state.math.sessionLogs = state.math.sessionLogs.slice(0, 50);
  }

  state.math.lastUpdatedDate = today;

  // 6. 保存して結果を返却
  persistState(state);
  const latestState = getState();
  return {
    state: latestState,
    promoted,
    shouldSuggestPromotion: latestState.math.shouldSuggestPromotion,
    newlyCompletedToday: activityRes.newlyCompletedToday,
    currentDays: latestState.streak.currentDays
  };
}

/**
 * 数学1問正解シミュレート（既存互換維持）
 * @param {string | null} [weaknessId=null]
 */
export function simulateMathCorrectAnswer(weaknessId = null) {
  const beforeState = getState();
  const prevPhase = beforeState.math.currentStage;

  let targetWeakness = beforeState.math.weaknesses.find((w) => w.id === weaknessId);
  if (!targetWeakness && beforeState.math.weaknesses.length > 0) {
    const sorted = [...beforeState.math.weaknesses].sort((a, b) => a.mastery - b.mastery);
    targetWeakness = sorted[0];
  }

  const testedIds = targetWeakness ? [targetWeakness.id] : [];
  const res = recordMathSessionResult({
    mode: '5min',
    stage: beforeState.math.currentStage,
    isPerfect: true,
    solvedCount: 1,
    correctCount: 1,
    testedBugIds: testedIds,
    missedBugIds: [],
    summaryText: 'クイック演習シミュレート (+1問正解)'
  });

  const updatedWeakness = targetWeakness
    ? res.state.math.weaknesses.find((w) => w.id === targetWeakness.id) || null
    : null;

  return {
    state: res.state,
    newlyCompletedToday: res.newlyCompletedToday,
    currentDays: res.currentDays,
    phaseAdvanced: res.promoted,
    prevPhase,
    currentPhase: res.state.math.currentPhase,
    updatedWeakness: updatedWeakness ? { ...updatedWeakness } : null
  };
}

/**
 * 既存学習記録・Stage・クリーン連続回数・目標秒数の引き継ぎ編集を保存する
 */
export function updateProgressSettings({
  currentDays,
  currentPhase,
  currentStage,
  stageCleanStreak,
  dailyStretchGoalSec
} = {}) {
  const state = getState();
  const now = new Date();
  const today = formatLocalDate(now);
  const yesterday = getOffsetLocalDate(-1, now);

  const safeDays = Math.round(clampNumber(currentDays, 0, 99999, state.streak.currentDays));
  const requestedStage =
    currentStage !== undefined
      ? currentStage
      : currentPhase !== undefined
        ? currentPhase
        : state.math.currentStage;
  const safeStage = Math.round(clampNumber(requestedStage, 1, 5, state.math.currentStage));
  const safeGoalSec = Math.round(
    clampNumber(dailyStretchGoalSec, 10, 3600, state.profile.dailyStretchGoalSec)
  );

  state.streak.currentDays = safeDays;
  state.streak.bestDays = Math.max(state.streak.bestDays, safeDays);

  const todayCompleted = Boolean(state.streak.history[today]?.completed);
  if (todayCompleted) {
    state.streak.lastCompletedDate = safeDays > 0 ? today : null;
  } else {
    state.streak.lastCompletedDate = safeDays > 0 ? yesterday : null;
  }

  const stageChanged = state.math.currentStage !== safeStage;
  state.math.currentStage = safeStage;
  state.math.currentPhase = safeStage;

  if (stageCleanStreak !== undefined) {
    state.math.stageCleanStreak = Math.round(
      clampNumber(stageCleanStreak, 0, 999, state.math.stageCleanStreak)
    );
  } else if (stageChanged) {
    state.math.stageCleanStreak = 0;
  }

  state.math.shouldSuggestPromotion =
    state.math.stageCleanStreak >= 3 && state.math.currentStage < 5;
  state.math.phasePoints = computePhasePoints(
    state.math.currentStage,
    state.math.clearedStages,
    state.math.stageCleanStreak
  );

  if (stageChanged) {
    state.math.nextWorkbookScope =
      DEFAULT_STAGE_WORKBOOK_SCOPES[safeStage] || state.math.nextWorkbookScope;
  }

  state.profile.dailyStretchGoalSec = safeGoalSec;

  persistState(state);
  return getState();
}

/**
 * 数学の指導メモ・次回ワーク範囲・クリア済み項目リストを更新する
 */
export function updateMathStudyNotes({ weaknessMemo, nextWorkbookScope, clearedItems } = {}) {
  const state = getState();

  if (typeof weaknessMemo === 'string') {
    state.math.weaknessMemo = weaknessMemo.trim().slice(0, 600);
  }
  if (typeof nextWorkbookScope === 'string') {
    state.math.nextWorkbookScope = nextWorkbookScope.trim().slice(0, 200);
  }
  if (Array.isArray(clearedItems)) {
    state.math.clearedItems = clearedItems
      .filter((item) => typeof item === 'string' && item.trim().length > 0)
      .map((item) => item.trim().slice(0, 120));
  }

  state.math.lastUpdatedDate = formatLocalDate(new Date());
  persistState(state);
  return getState();
}

/**
 * Gemini一括生成問題などのキャッシュを保存する
 * @param {string} cacheKey
 * @param {Array<object>} problems
 */
export function saveProblemCache(cacheKey, problems) {
  if (typeof cacheKey !== 'string' || !cacheKey.trim() || !Array.isArray(problems)) {
    return getState();
  }
  const state = getState();
  if (!isPlainObject(state.math.problemCache)) {
    state.math.problemCache = {};
  }
  state.math.problemCache[cacheKey.trim()] = {
    updatedAt: Date.now(),
    items: deepClone(problems)
  };
  persistState(state);
  return getState();
}

/**
 * 保存済みの問題キャッシュ配列を取得する（未保存なら null）
 * @param {string} cacheKey
 * @returns {Array<object> | null}
 */
export function getProblemCache(cacheKey) {
  if (typeof cacheKey !== 'string' || !cacheKey.trim()) {
    return null;
  }
  const state = ensureStateLoaded();
  const entry = state.math?.problemCache?.[cacheKey.trim()];
  if (!entry || !Array.isArray(entry.items)) {
    return null;
  }
  return deepClone(entry.items);
}

/**
 * 弱点単元を新規追加する
 */
export function addWeaknessTopic({ topic, mastery = 30, description = '', stage = 1 } = {}) {
  const trimmed = typeof topic === 'string' ? topic.trim() : '';
  if (!trimmed) {
    return { ok: false, error: '単元名を入力してください。' };
  }

  const state = getState();
  const safeMastery = Math.round(clampNumber(mastery, 0, 100, 30));
  const safeStage = Math.round(clampNumber(stage, 1, 5, state.math.currentStage || 1));
  const safeDesc = typeof description === 'string' ? description.trim().slice(0, 240) : '';

  const newItem = {
    id: `w_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    stage: safeStage,
    topic: trimmed.slice(0, 100),
    description: safeDesc,
    mastery: safeMastery,
    attempts: 0,
    correct: 0,
    status: computeWeaknessStatus(safeMastery)
  };

  state.math.weaknesses.push(newItem);
  persistState(state);
  return { ok: true, weakness: newItem, state: getState() };
}

/**
 * 指定した弱点単元の到達度（%）を更新する
 */
export function updateWeaknessMastery(id, mastery) {
  const state = getState();
  const target = state.math.weaknesses.find((w) => w.id === id);
  if (!target) {
    return { ok: false, error: '対象の弱点単元が見つかりませんでした。' };
  }

  target.mastery = Math.round(clampNumber(mastery, 0, 100, target.mastery));
  target.status = computeWeaknessStatus(target.mastery);
  persistState(state);
  return { ok: true, weakness: { ...target }, state: getState() };
}

/**
 * 指定した弱点単元を削除する
 */
export function removeWeaknessTopic(id) {
  const state = getState();
  const beforeLen = state.math.weaknesses.length;
  state.math.weaknesses = state.math.weaknesses.filter((w) => w.id !== id);
  if (state.math.weaknesses.length === beforeLen) {
    return { ok: false, error: '削除対象が見つかりませんでした。' };
  }
  persistState(state);
  return { ok: true, state: getState() };
}

/**
 * Gemini APIキーをローカルに保存・削除する
 */
export function saveGeminiApiKey(apiKey) {
  const state = getState();
  state.settings.geminiApiKey = typeof apiKey === 'string' ? apiKey.trim() : '';
  persistState(state);
  return getState();
}

/**
 * 現在の全データを整形されたJSON文字列としてエクスポートする
 */
export function exportStateJson() {
  const state = getState();
  return JSON.stringify(state, null, 2);
}

/**
 * JSON文字列を検証してインポートする（不正な場合は既存データを一切変更しない）
 * @param {string} jsonText
 * @returns {{ ok: boolean, state?: object, error?: string }}
 */
export function importStateJson(jsonText) {
  if (typeof jsonText !== 'string' || !jsonText.trim()) {
    return { ok: false, error: 'JSONデータが空です。' };
  }

  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch (err) {
    return { ok: false, error: 'JSONの構文が正しくありません。括弧やカンマを確認してください。' };
  }

  const validation = validateAndNormalizeData(parsed);
  if (!validation.valid) {
    return { ok: false, error: validation.error };
  }

  persistState(validation.data);
  return { ok: true, state: getState() };
}

/**
 * 全データを初期シード状態へリセットする
 */
export function resetAllData() {
  const seed = createInitialSeed(new Date());
  persistState(seed);
  return getState();
}
