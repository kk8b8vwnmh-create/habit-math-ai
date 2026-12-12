export const VISION_MJS_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/vision_bundle.mjs';
export const VISION_ESM_FALLBACK_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/+esm';
export const WASM_BASE_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm';
export const FACE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

/**
 * 確定版・顔ストレッチ4種目（15秒 × 4種目 ＝ 計60秒コース）
 */
export const STRETCH_EXERCISES = [
  {
    id: 'cheek_balloon',
    stepNumber: 1,
    shortLabel: '①バルーン',
    timeRange: '0:00〜0:15',
    durationSec: 15,
    title: 'チーク・バルーン',
    purpose: '咬筋（エラ）と口周りの緊張を内圧でリセット',
    guide: '奥歯を離し、空気を溜めて両頬をぷくっと膨らませよう（鼻呼吸）',
    thresholdOffset: 0
  },
  {
    id: 'lip_inroll',
    stepNumber: 2,
    shortLabel: '②インロール',
    timeRange: '0:15〜0:30',
    durationSec: 15,
    title: 'リップ・インロール',
    purpose: '顎先（オトガイ筋）を縦に伸ばし、梅干しジワの力みを完全解除',
    guide: '唇を軽く内側に巻き込み、鼻の下と顎先を縦にすーっと伸ばそう',
    thresholdOffset: 0
  },
  {
    id: 'single_cheek_up',
    stepNumber: 3,
    shortLabel: '③片側アップ',
    timeRange: '0:30〜0:45',
    durationSec: 15,
    title: '片側チーク・アップ',
    purpose: '頬の引き上げの左右差リセット（大頬骨筋の独立稼働）',
    guide: '片側ずつ！目元はリラックスしたまま、頬の頂点だけを斜め上へ',
    thresholdOffset: 0.05
  },
  {
    id: 'diagonal_smile',
    stepNumber: 4,
    shortLabel: '④爽やか笑顔',
    timeRange: '0:45〜1:00',
    durationSec: 15,
    title: '斜め上・爽やかスマイル',
    purpose: '口角の真横引き癖を防ぎ、斜め上への理想的な笑顔を定着',
    guide: '口角を真横ではなく『黒目の外側（斜め上）』へ左右均等に引き上げよう',
    thresholdOffset: 0.05
  }
];

const TRACKED_BLENDSHAPES = [
  'cheekPuff',
  'mouthRollLower',
  'mouthRollUpper',
  'mouthSmileLeft',
  'mouthSmileRight',
  'mouthStretchLeft',
  'mouthStretchRight',
  'browInnerUp',
  'jawOpen'
];

const EMA_ALPHA = 0.4;
const COMPENSATION_THRESHOLD = 0.45;

// シングルトンキャッシュ（タブ往復時にモデルやWASMを再ダウンロードしない）
let cachedLandmarker = null;
let cachedDelegate = null;
let initPromise = null;
let lastVideoTimestampMs = -1;

async function loadVisionModule() {
  try {
    const mod = await import(VISION_MJS_URL);
    const FilesetResolver = mod.FilesetResolver || mod.default?.FilesetResolver;
    const FaceLandmarker = mod.FaceLandmarker || mod.default?.FaceLandmarker;
    if (FilesetResolver && FaceLandmarker) {
      return { FilesetResolver, FaceLandmarker };
    }
    throw new Error('Primary module did not export FilesetResolver / FaceLandmarker');
  } catch (primaryErr) {
    const fallbackMod = await import(VISION_ESM_FALLBACK_URL);
    const FilesetResolver = fallbackMod.FilesetResolver || fallbackMod.default?.FilesetResolver;
    const FaceLandmarker = fallbackMod.FaceLandmarker || fallbackMod.default?.FaceLandmarker;
    if (!FilesetResolver || !FaceLandmarker) {
      throw new Error('MediaPipe Vision モジュールの読み込みに失敗しました。ネットワーク接続を確認してください。');
    }
    return { FilesetResolver, FaceLandmarker };
  }
}

async function createLandmarkerWithDelegate(FaceLandmarker, visionFileset, delegate) {
  return FaceLandmarker.createFromOptions(visionFileset, {
    baseOptions: {
      modelAssetPath: FACE_MODEL_URL,
      delegate
    },
    runningMode: 'VIDEO',
    numFaces: 1,
    outputFaceBlendshapes: true,
    outputFacialTransformationMatrixes: false,
    minFaceDetectionConfidence: 0.5,
    minFacePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5
  });
}

/**
 * MediaPipe FaceLandmarker を初期化・キャッシュする
 * @param {(statusText: string) => void} [onStatus]
 * @returns {Promise<'GPU' | 'CPU'>} 実際に起動したデリゲート種別
 */
export async function initFaceLandmarker(onStatus) {
  if (cachedLandmarker && cachedDelegate) {
    return cachedDelegate;
  }

  if (initPromise) {
    if (typeof onStatus === 'function') {
      onStatus('AI顔認識エンジンを準備中...');
    }
    return initPromise;
  }

  initPromise = (async () => {
    try {
      if (typeof onStatus === 'function') {
        onStatus('AIランタイム（MediaPipe WASM）を読み込み中...');
      }
      const { FilesetResolver, FaceLandmarker } = await loadVisionModule();
      const visionFileset = await FilesetResolver.forVisionTasks(WASM_BASE_URL);

      try {
        if (typeof onStatus === 'function') {
          onStatus('顔ランドマークモデルを初期化中（GPU高速推論）...');
        }
        cachedLandmarker = await createLandmarkerWithDelegate(
          FaceLandmarker,
          visionFileset,
          'GPU'
        );
        cachedDelegate = 'GPU';
        return 'GPU';
      } catch (gpuErr) {
        if (typeof onStatus === 'function') {
          onStatus('GPU初期化非対応のためCPU推論へ自動切替中...');
        }
        cachedLandmarker = await createLandmarkerWithDelegate(
          FaceLandmarker,
          visionFileset,
          'CPU'
        );
        cachedDelegate = 'CPU';
        return 'CPU';
      }
    } finally {
      initPromise = null;
    }
  })();

  return initPromise;
}

/**
 * 現在アクティブな推論デリゲート（'GPU' | 'CPU' | null）を返す
 */
export function getActiveDelegate() {
  return cachedDelegate;
}

/**
 * 未反転の生 <video> 要素から1フレーム推論を実行する
 * @param {HTMLVideoElement} videoEl
 */
export function detectVideoFrame(videoEl) {
  if (
    !cachedLandmarker ||
    !videoEl ||
    videoEl.readyState < 2 ||
    videoEl.videoWidth === 0 ||
    videoEl.videoHeight === 0
  ) {
    return null;
  }

  const now = performance.now();
  const timestampMs = now > lastVideoTimestampMs ? now : lastVideoTimestampMs + 1;
  lastVideoTimestampMs = timestampMs;

  return cachedLandmarker.detectForVideo(videoEl, timestampMs);
}

function clamp(val, min, max) {
  const num = Number(val);
  if (!Number.isFinite(num)) return min;
  return Math.min(max, Math.max(min, num));
}

function round2(val) {
  return Number((Number(val) || 0).toFixed(2));
}

function dist2D(a, b) {
  if (!a || !b) return 0;
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

/**
 * 下頬幅比率 dist(lm[215], lm[435]) / dist(lm[234], lm[454]) を算出する
 */
function computeLowerCheekRatio(landmarks) {
  if (!Array.isArray(landmarks) || landmarks.length < 455) {
    return null;
  }
  const outerFaceWidth = dist2D(landmarks[234], landmarks[454]);
  if (outerFaceWidth < 1e-5) {
    return null;
  }
  const lowerCheekWidth = dist2D(landmarks[215], landmarks[435]);
  return lowerCheekWidth / outerFaceWidth;
}

/**
 * 4種目個別Blendshape直接判定・代償動作ガード評価器を生成する
 */
export function createStretchEvaluator() {
  let emaScores = {};
  let baselineCheekRatio = null;
  let neutralSampleSum = 0;
  let neutralSampleCount = 0;
  let prevQualifiedKey = null;
  let prevWasQualified = false;

  function s(name) {
    return emaScores[name] ?? 0;
  }

  function updateSmoothedBlendshapes(blendshapes) {
    const rawMap = {};
    const categories = blendshapes?.[0]?.categories || blendshapes?.categories || [];
    for (let i = 0; i < categories.length; i += 1) {
      const cat = categories[i];
      if (cat && typeof cat.categoryName === 'string') {
        rawMap[cat.categoryName] = clamp(cat.score, 0, 1);
      }
    }

    for (let i = 0; i < TRACKED_BLENDSHAPES.length; i += 1) {
      const key = TRACKED_BLENDSHAPES[i];
      const rawVal = rawMap[key] ?? 0;
      if (emaScores[key] === undefined) {
        emaScores[key] = rawVal;
      } else {
        emaScores[key] = EMA_ALPHA * rawVal + (1 - EMA_ALPHA) * emaScores[key];
      }
    }
  }

  /**
   * 現在の顔ランドマークをニュートラル（真顔）基準として即時キャリブレーションする
   * @param {Array<{x: number, y: number, z?: number}>} landmarks
   */
  function calibrateNeutral(landmarks) {
    const ratio = computeLowerCheekRatio(landmarks);
    if (ratio !== null) {
      baselineCheekRatio = ratio;
      neutralSampleSum = ratio;
      neutralSampleCount = 1;
      return true;
    }
    baselineCheekRatio = null;
    neutralSampleSum = 0;
    neutralSampleCount = 0;
    return false;
  }

  /**
   * 評価器の内部EMA・チャタリング保持状態をリセットする
   */
  function reset() {
    emaScores = {};
    prevQualifiedKey = null;
    prevWasQualified = false;
  }

  /**
   * 1フレームの表情・代償動作を判定する
   */
  function evaluateFrame({
    exerciseId,
    exerciseElapsedSec = 0,
    blendshapes,
    landmarks,
    baseThreshold = 0.5,
    enableCheekAssist = true
  }) {
    const exercise =
      STRETCH_EXERCISES.find((ex) => ex.id === exerciseId) || STRETCH_EXERCISES[0];
    const clampedBase = clamp(baseThreshold, 0.5, 0.65);
    const enterThreshold = Math.min(
      0.65,
      Number((clampedBase + exercise.thresholdOffset).toFixed(2))
    );
    const exitThreshold = Number(Math.max(0.42, enterThreshold - 0.05).toFixed(2));

    const hasLandmarks = Array.isArray(landmarks) && landmarks.length >= 468;
    if (!hasLandmarks) {
      prevWasQualified = false;
      return {
        faceDetected: false,
        isQualified: false,
        isCompensating: false,
        warnings: [],
        activeSide: exercise.id === 'single_cheek_up'
          ? (exerciseElapsedSec < 7.5 ? 'left' : 'right')
          : null,
        score: 0,
        enterThreshold,
        metrics: {},
        statusText: '顔をカメラ枠の中央に映してください'
      };
    }

    updateSmoothedBlendshapes(blendshapes);

    // 初期ニュートラルフレームから下頬幅比率の基準値を自動取得
    const currentCheekRatio = computeLowerCheekRatio(landmarks);
    const isNeutralMouth =
      s('jawOpen') < 0.12 &&
      s('mouthSmileLeft') < 0.2 &&
      s('mouthSmileRight') < 0.2 &&
      s('mouthRollLower') < 0.2 &&
      s('cheekPuff') < 0.22;

    if (currentCheekRatio !== null) {
      if (baselineCheekRatio === null) {
        baselineCheekRatio = currentCheekRatio;
        neutralSampleSum = currentCheekRatio;
        neutralSampleCount = 1;
      } else if (isNeutralMouth && neutralSampleCount < 15) {
        neutralSampleSum += currentCheekRatio;
        neutralSampleCount += 1;
        baselineCheekRatio = neutralSampleSum / neutralSampleCount;
      }
    }

    const activeSide =
      exercise.id === 'single_cheek_up'
        ? exerciseElapsedSec < 7.5
          ? 'left'
          : 'right'
        : null;

    // 種目または左右フェーズが切り替わったらヒステリシス状態をクリアする
    const stateKey = activeSide ? `${exercise.id}:${activeSide}` : exercise.id;
    if (prevQualifiedKey !== stateKey) {
      prevQualifiedKey = stateKey;
      prevWasQualified = false;
    }

    const targetThreshold = prevWasQualified ? exitThreshold : enterThreshold;
    const warnings = [];
    let isCompensating = false;
    let isQualified = false;
    let score = 0;
    let metrics = {};
    let statusText = '';

    if (exercise.id === 'cheek_balloon') {
      const rawCheekPuff = s('cheekPuff');
      let geoScore = 0;

      if (
        enableCheekAssist &&
        currentCheekRatio !== null &&
        baselineCheekRatio !== null &&
        baselineCheekRatio > 0 &&
        s('jawOpen') < 0.14 &&
        s('mouthSmileLeft') < 0.25 &&
        s('mouthSmileRight') < 0.25 &&
        s('mouthRollLower') < 0.25
      ) {
        const expansionRate = (currentCheekRatio - baselineCheekRatio) / baselineCheekRatio;
        if (expansionRate > 0.008) {
          geoScore = clamp(((expansionRate - 0.008) / 0.048) * 0.85, 0, 0.85);
        }
      }

      const effectiveScore = enableCheekAssist
        ? Math.max(rawCheekPuff, geoScore)
        : rawCheekPuff;

      score = clamp(effectiveScore, 0, 1);
      isQualified = score >= targetThreshold;

      metrics = enableCheekAssist
        ? {
            cheekPuff: round2(rawCheekPuff),
            cheekAssist: round2(geoScore),
            jawOpen: round2(s('jawOpen'))
          }
        : {
            cheekPuff: round2(rawCheekPuff),
            jawOpen: round2(s('jawOpen'))
          };

      statusText = isQualified
        ? 'バッチリ！内圧で咬筋をゆるめています'
        : '口を閉じて空気を溜め、両頬をぷくっと膨らませよう';
    } else if (exercise.id === 'lip_inroll') {
      const lower = s('mouthRollLower');
      const upper = s('mouthRollUpper');
      score = clamp(Math.min(lower, upper), 0, 1);
      isQualified = lower >= targetThreshold && upper >= targetThreshold;

      metrics = {
        mouthRollLower: round2(lower),
        mouthRollUpper: round2(upper),
        jawOpen: round2(s('jawOpen'))
      };

      statusText = isQualified
        ? 'いい感じ！鼻下と顎先が縦に伸びています'
        : '上下の唇を軽く内側へ巻き込み、顎先の力を抜こう';
    } else if (exercise.id === 'single_cheek_up') {
      const activeVal = activeSide === 'left' ? s('mouthSmileLeft') : s('mouthSmileRight');
      const oppositeVal = activeSide === 'left' ? s('mouthSmileRight') : s('mouthSmileLeft');
      const browUp = s('browInnerUp');
      const stretchL = s('mouthStretchLeft');
      const stretchR = s('mouthStretchRight');

      if (browUp >= COMPENSATION_THRESHOLD) {
        warnings.push('目元・おでこリラックス');
      }
      if (stretchL >= COMPENSATION_THRESHOLD || stretchR >= COMPENSATION_THRESHOLD) {
        warnings.push('真横ではなく斜め上へ');
      }
      if (oppositeVal >= COMPENSATION_THRESHOLD) {
        warnings.push('反対側の頬はリラックス');
      }

      isCompensating = warnings.length > 0;
      score = clamp(activeVal, 0, 1);
      isQualified = !isCompensating && activeVal >= targetThreshold;

      metrics =
        activeSide === 'left'
          ? {
              mouthSmileLeft: round2(activeVal),
              mouthSmileRight: round2(oppositeVal),
              mouthStretchLeft: round2(stretchL),
              browInnerUp: round2(browUp)
            }
          : {
              mouthSmileRight: round2(activeVal),
              mouthSmileLeft: round2(oppositeVal),
              mouthStretchRight: round2(stretchR),
              browInnerUp: round2(browUp)
            };

      const sideLabel = activeSide === 'left' ? '左頬（画面左）' : '右頬（画面右）';
      if (isCompensating) {
        statusText = warnings.join(' ／ ');
      } else if (isQualified) {
        statusText = `${sideLabel}が独立して綺麗に上がっています！`;
      } else {
        statusText = `${sideLabel}のターゲット点へ引き上げよう`;
      }
    } else if (exercise.id === 'diagonal_smile') {
      const leftVal = s('mouthSmileLeft');
      const rightVal = s('mouthSmileRight');
      const browUp = s('browInnerUp');
      const stretchL = s('mouthStretchLeft');
      const stretchR = s('mouthStretchRight');

      if (browUp >= COMPENSATION_THRESHOLD) {
        warnings.push('目元・おでこリラックス');
      }
      if (stretchL >= COMPENSATION_THRESHOLD || stretchR >= COMPENSATION_THRESHOLD) {
        warnings.push('真横ではなく斜め上へ');
      }

      isCompensating = warnings.length > 0;
      score = clamp(Math.min(leftVal, rightVal), 0, 1);
      isQualified = !isCompensating && leftVal >= targetThreshold && rightVal >= targetThreshold;

      metrics = {
        mouthSmileLeft: round2(leftVal),
        mouthSmileRight: round2(rightVal),
        mouthStretchMax: round2(Math.max(stretchL, stretchR)),
        browInnerUp: round2(browUp)
      };

      if (isCompensating) {
        statusText = warnings.join(' ／ ');
      } else if (isQualified) {
        statusText = '理想的な斜め上スマイルをキープ中！';
      } else {
        statusText = '両口角を黒目の外側（斜め上）へ均等に引き上げよう';
      }
    }

    prevWasQualified = isQualified;

    return {
      faceDetected: true,
      isQualified,
      isCompensating,
      warnings,
      activeSide,
      score: round2(score),
      enterThreshold,
      metrics,
      statusText
    };
  }

  return {
    evaluateFrame,
    calibrateNeutral,
    reset
  };
}
