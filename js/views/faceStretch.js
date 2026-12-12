import {
  getState,
  getTodayRecord,
  recordActivity,
  updateStretchSensitivity
} from '../storage.js';
import {
  STRETCH_EXERCISES,
  createStretchEvaluator,
  detectVideoFrame,
  getActiveDelegate,
  initFaceLandmarker
} from '../services/faceDetector.js';

const TOTAL_COURSE_SEC = 60;

// 種目1・2で控えめに表示する顔輪郭の間引きインデックス
const SUBTLE_FACE_OVAL_INDICES = [
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288,
  397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136,
  172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109
];

/**
 * Web Audio API による軽量チャイム生成器（外部音声ファイル不要）
 */
function createChimePlayer() {
  let audioCtx = null;

  function ensureContext() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return null;
    if (!audioCtx) {
      audioCtx = new AudioContextClass();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playTone(freq, startOffsetSec, durationSec, peakGain = 0.08) {
    const ctx = ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + startOffsetSec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  return {
    unlock() {
      try {
        ensureContext();
      } catch (err) {
        // 音声非対応環境では無視
      }
    },
    playStepSwitch() {
      try {
        playTone(659.25, 0, 0.14, 0.07); // E5
      } catch (err) {}
    },
    playHalfSwitch() {
      try {
        playTone(587.33, 0, 0.12, 0.06); // D5
      } catch (err) {}
    },
    playCourseComplete() {
      try {
        playTone(523.25, 0, 0.16, 0.08);    // C5
        playTone(659.25, 0.11, 0.18, 0.08); // E5
        playTone(783.99, 0.22, 0.32, 0.09); // G5
      } catch (err) {}
    },
    dispose() {
      if (audioCtx && audioCtx.state !== 'closed') {
        audioCtx.close().catch(() => {});
      }
      audioCtx = null;
    }
  };
}

/**
 * object-cover クロップと X軸ミラー反転（1 - lm.x）を正確に投影する
 * ※ <video> のみ -scale-x-100、描画用 <canvas> には反転CSSを付けないため文字が裏返らない
 * @param {{ x: number, y: number }} lm 正規化ランドマーク座標
 * @param {HTMLVideoElement} videoEl
 * @param {number} canvasW CSSピクセル幅
 * @param {number} canvasH CSSピクセル高さ
 */
export function projectToMirroredCanvas(lm, videoEl, canvasW, canvasH) {
  const videoW = videoEl.videoWidth || canvasW || 1;
  const videoH = videoEl.videoHeight || canvasH || 1;
  const scale = Math.max(canvasW / videoW, canvasH / videoH);
  const drawnW = videoW * scale;
  const drawnH = videoH * scale;
  const offsetX = (drawnW - canvasW) / 2;
  const offsetY = (drawnH - canvasH) / 2;

  const mirroredNormX = 1 - lm.x;
  return {
    x: mirroredNormX * drawnW - offsetX,
    y: lm.y * drawnH - offsetY
  };
}

function midpoint(a, b) {
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2
  };
}

function getEyeIrisLandmarks(landmarks) {
  // 被写体本人の左黒目中心: 473（フォールバック: 263 と 362 の中点）
  const leftIris =
    landmarks[473] ||
    (landmarks[263] && landmarks[362] ? midpoint(landmarks[263], landmarks[362]) : null);

  // 被写体本人の右黒目中心: 468（フォールバック: 33 と 133 の中点）
  const rightIris =
    landmarks[468] ||
    (landmarks[33] && landmarks[133] ? midpoint(landmarks[33], landmarks[133]) : null);

  return { leftIris, rightIris };
}

function drawDashedArrow(ctx2d, fromPt, toPt, color, lineWidth = 2) {
  const dx = toPt.x - fromPt.x;
  const dy = toPt.y - fromPt.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 10) return;

  const ux = dx / dist;
  const uy = dy / dist;
  const startX = fromPt.x + ux * 6;
  const startY = fromPt.y + uy * 6;
  const endX = toPt.x - ux * 8;
  const endY = toPt.y - uy * 8;

  ctx2d.save();
  ctx2d.strokeStyle = color;
  ctx2d.fillStyle = color;
  ctx2d.lineWidth = lineWidth;
  ctx2d.setLineDash([4, 4]);
  ctx2d.beginPath();
  ctx2d.moveTo(startX, startY);
  ctx2d.lineTo(endX, endY);
  ctx2d.stroke();

  // 矢印ヘッド
  ctx2d.setLineDash([]);
  const headLen = 8;
  const angle = Math.atan2(endY - startY, endX - startX);
  ctx2d.beginPath();
  ctx2d.moveTo(endX, endY);
  ctx2d.lineTo(
    endX - headLen * Math.cos(angle - Math.PI / 6),
    endY - headLen * Math.sin(angle - Math.PI / 6)
  );
  ctx2d.lineTo(
    endX - headLen * Math.cos(angle + Math.PI / 6),
    endY - headLen * Math.sin(angle + Math.PI / 6)
  );
  ctx2d.closePath();
  ctx2d.fill();
  ctx2d.restore();
}

function drawTargetRing(ctx2d, pt, labelText, isQualified, pulsePhase) {
  const pulseRadius = 15 + Math.sin(pulsePhase) * 3.2;
  const accentStroke = isQualified ? 'rgba(16, 185, 129, 0.96)' : 'rgba(34, 211, 238, 0.95)';
  const outerGlow = isQualified ? 'rgba(16, 185, 129, 0.32)' : 'rgba(34, 211, 238, 0.28)';

  ctx2d.save();

  // 外側パルスリング
  ctx2d.strokeStyle = outerGlow;
  ctx2d.lineWidth = 4;
  ctx2d.beginPath();
  ctx2d.arc(pt.x, pt.y, pulseRadius, 0, Math.PI * 2);
  ctx2d.stroke();

  // 内側ターゲットリング
  ctx2d.strokeStyle = accentStroke;
  ctx2d.lineWidth = 2.2;
  ctx2d.beginPath();
  ctx2d.arc(pt.x, pt.y, 9.5, 0, Math.PI * 2);
  ctx2d.stroke();

  // 中心ドット
  ctx2d.fillStyle = '#ffffff';
  ctx2d.beginPath();
  ctx2d.arc(pt.x, pt.y, 2.8, 0, Math.PI * 2);
  ctx2d.fill();

  // 正向き日本語ラベル（canvas自体は非反転のため鏡文字にならない）
  if (labelText) {
    ctx2d.font = '700 11px system-ui, -apple-system, sans-serif';
    const textW = ctx2d.measureText(labelText).width;
    const pillW = textW + 12;
    const pillH = 20;
    const pillX = pt.x - pillW / 2;
    const pillY = pt.y - 34;

    ctx2d.fillStyle = 'rgba(15, 23, 42, 0.82)';
    ctx2d.beginPath();
    if (typeof ctx2d.roundRect === 'function') {
      ctx2d.roundRect(pillX, pillY, pillW, pillH, 6);
    } else {
      ctx2d.rect(pillX, pillY, pillW, pillH);
    }
    ctx2d.fill();

    ctx2d.fillStyle = isQualified ? '#6ee7b7' : '#67e8f9';
    ctx2d.textAlign = 'center';
    ctx2d.textBaseline = 'middle';
    ctx2d.fillText(labelText, pt.x, pillY + pillH / 2);
  }

  ctx2d.restore();
}

function drawRelaxedDot(ctx2d, pt) {
  ctx2d.save();
  ctx2d.fillStyle = 'rgba(148, 163, 184, 0.45)';
  ctx2d.strokeStyle = 'rgba(226, 232, 240, 0.5)';
  ctx2d.lineWidth = 1.2;
  ctx2d.beginPath();
  ctx2d.arc(pt.x, pt.y, 4.5, 0, Math.PI * 2);
  ctx2d.fill();
  ctx2d.stroke();
  ctx2d.restore();
}

/**
 * 顔ストレッチ画面（Phase 2：MediaPipe 4種目×15秒＝60秒コース＋代償動作防止ガード）
 * @param {HTMLElement} container
 * @param {object} ctx
 */
export function renderFaceStretchView(container, ctx) {
  const { navigateTo, showToast, escapeHtml, refreshHeader } = ctx;

  const initialState = getState();
  const initialSens = Number(initialState.stretch?.sensitivity);
  let baseThreshold =
    Number.isFinite(initialSens) && initialSens >= 0.5 && initialSens <= 0.65
      ? Number(initialSens.toFixed(2))
      : 0.5;

  let activeMode = 'ai'; // 'ai' | 'manual'
  let showGuideOverlay = true;
  let enableChime = true;
  let enableCheekAssist = true;
  let isDisposed = false;

  // コース進行状態（4種目 × 15秒 ＝ 60秒）
  let currentStepIndex = 0;
  const stepElapsedMs = [0, 0, 0, 0];
  let courseCompleted = false;
  let prevSideInStep3 = 'left';

  // セッション中の未保存秒数管理（整数秒単位で欠損なく recordActivity にフラッシュ）
  let sessionAccumulatedMs = 0;
  let sessionFlushedSec = 0;

  // カメラ＆ループ管理
  let isCameraRunning = false;
  let isCameraStarting = false;
  let cameraErrorMsg = '';
  let mediaStream = null;
  let rafId = null;
  let lastFrameTimeMs = 0;
  let latestLandmarks = null;

  // 手動タイマー管理
  let isManualRunning = false;
  let manualIntervalId = null;
  let manualLastTickMs = 0;

  const evaluator = createStretchEvaluator();
  const chime = createChimePlayer();

  // 高頻度更新用DOM参照キャッシュ
  let domRefs = {};

  function getTotalCourseSec() {
    const totalMs = stepElapsedMs.reduce((sum, ms) => sum + ms, 0);
    return Math.min(TOTAL_COURSE_SEC, totalMs / 1000);
  }

  /**
   * セッション中に溜まった未保存の整数秒を storage へ即時反映する
   * @param {{ silentToast?: boolean }} [opts]
   */
  function flushPendingStretchSeconds({ silentToast = true } = {}) {
    const wholeSec = Math.floor(sessionAccumulatedMs / 1000);
    const pendingSec = wholeSec - sessionFlushedSec;
    if (pendingSec < 1) {
      return null;
    }

    sessionFlushedSec += pendingSec;
    const res = recordActivity({ addStretchSec: pendingSec });
    refreshHeader();
    updateTodaySummaryDom(res.state);

    if (!silentToast) {
      if (res.newlyCompletedToday) {
        showToast(
          `本日の目標達成！連続記録が ${res.currentDays} 日連続に更新されました！`,
          'success'
        );
      } else {
        showToast(`顔ストレッチを +${pendingSec}秒 記録しました！`, 'success');
      }
    } else if (res.newlyCompletedToday) {
      showToast(
        `本日の目標達成！連続記録が ${res.currentDays} 日連続になりました！`,
        'success'
      );
    }
    return res;
  }

  function stopCameraAndLoop({ flush = true, silentToast = true } = {}) {
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    isCameraRunning = false;
    isCameraStarting = false;
    lastFrameTimeMs = 0;
    latestLandmarks = null;

    const videoEl = domRefs.videoEl;
    if (videoEl) {
      try {
        videoEl.pause();
      } catch (err) {}
      videoEl.srcObject = null;
    }

    if (mediaStream) {
      mediaStream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch (err) {}
      });
      mediaStream = null;
    }

    clearCanvasOverlay();

    if (flush) {
      flushPendingStretchSeconds({ silentToast });
    }
  }

  function stopManualTimer({ flush = true, silentToast = true } = {}) {
    if (manualIntervalId !== null) {
      window.clearInterval(manualIntervalId);
      manualIntervalId = null;
    }
    isManualRunning = false;
    manualLastTickMs = 0;

    if (flush) {
      flushPendingStretchSeconds({ silentToast });
    }
  }

  function resetCourseState() {
    currentStepIndex = 0;
    for (let i = 0; i < stepElapsedMs.length; i += 1) {
      stepElapsedMs[i] = 0;
    }
    courseCompleted = false;
    prevSideInStep3 = 'left';
    sessionAccumulatedMs = 0;
    sessionFlushedSec = 0;
    evaluator.reset();
  }

  function clearCanvasOverlay() {
    const canvas = domRefs.canvasEl;
    if (!canvas) return;
    const ctx2d = canvas.getContext('2d');
    if (ctx2d) {
      ctx2d.clearRect(0, 0, canvas.width, canvas.height);
    }
  }

  function drawFaceOverlay(landmarks, exercise, evalResult, nowMs) {
    const canvas = domRefs.canvasEl;
    const videoEl = domRefs.videoEl;
    if (!canvas || !videoEl) return;

    const cssW = canvas.clientWidth || 320;
    const cssH = canvas.clientHeight || 240;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);

    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx2d = canvas.getContext('2d');
    if (!ctx2d) return;
    ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx2d.clearRect(0, 0, cssW, cssH);

    if (!showGuideOverlay || !Array.isArray(landmarks) || landmarks.length < 468) {
      return;
    }

    const pulsePhase = nowMs / 240;

    if (exercise.id === 'cheek_balloon' || exercise.id === 'lip_inroll') {
      // 種目1・2: 視覚ノイズを抑えた控えめな顔輪郭ドットのみ表示
      ctx2d.save();
      ctx2d.fillStyle = evalResult.isQualified
        ? 'rgba(52, 211, 153, 0.65)'
        : 'rgba(226, 232, 240, 0.45)';
      for (let i = 0; i < SUBTLE_FACE_OVAL_INDICES.length; i += 2) {
        const idx = SUBTLE_FACE_OVAL_INDICES[i];
        const lm = landmarks[idx];
        if (!lm) continue;
        const pt = projectToMirroredCanvas(lm, videoEl, cssW, cssH);
        ctx2d.beginPath();
        ctx2d.arc(pt.x, pt.y, 1.8, 0, Math.PI * 2);
        ctx2d.fill();
      }
      ctx2d.restore();
      return;
    }

    // 種目3・4: 黒目真下（頬骨トップ）ターゲットマーカー＆口角ガイド矢印
    const { leftIris, rightIris } = getEyeIrisLandmarks(landmarks);
    const noseTip = landmarks[4];
    const leftMouthCorner = landmarks[291];
    const rightMouthCorner = landmarks[61];

    if (!leftIris || !rightIris || !noseTip || !leftMouthCorner || !rightMouthCorner) {
      return;
    }

    const leftTargetNorm = {
      x: leftIris.x,
      y: leftIris.y + (noseTip.y - leftIris.y) * 0.74
    };
    const rightTargetNorm = {
      x: rightIris.x,
      y: rightIris.y + (noseTip.y - rightIris.y) * 0.74
    };

    const leftTargetPt = projectToMirroredCanvas(leftTargetNorm, videoEl, cssW, cssH);
    const rightTargetPt = projectToMirroredCanvas(rightTargetNorm, videoEl, cssW, cssH);
    const leftMouthPt = projectToMirroredCanvas(leftMouthCorner, videoEl, cssW, cssH);
    const rightMouthPt = projectToMirroredCanvas(rightMouthCorner, videoEl, cssW, cssH);
    const nosePt = projectToMirroredCanvas(noseTip, videoEl, cssW, cssH);

    const arrowColor = evalResult.isCompensating
      ? 'rgba(251, 113, 133, 0.9)'
      : evalResult.isQualified
        ? 'rgba(52, 211, 153, 0.92)'
        : 'rgba(103, 232, 249, 0.88)';

    if (exercise.id === 'single_cheek_up') {
      if (evalResult.activeSide === 'left') {
        // 前半7.5秒: ミラー画面左側（被写体左頬）をハイライト、右側を半透明グレー点
        drawRelaxedDot(ctx2d, rightTargetPt);
        drawDashedArrow(ctx2d, leftMouthPt, leftTargetPt, arrowColor);
        drawTargetRing(ctx2d, leftTargetPt, '左頬ここへ', evalResult.isQualified, pulsePhase);
      } else {
        // 後半7.5秒: ミラー画面右側（被写体右頬）をハイライト、左側を半透明グレー点
        drawRelaxedDot(ctx2d, leftTargetPt);
        drawDashedArrow(ctx2d, rightMouthPt, rightTargetPt, arrowColor);
        drawTargetRing(ctx2d, rightTargetPt, '右頬ここへ', evalResult.isQualified, pulsePhase);
      }
    } else if (exercise.id === 'diagonal_smile') {
      // 種目4: 両頬骨トップのターゲットリング＋両口角から黒目外側（斜め上）への対称矢印
      const leftOutDir = leftTargetPt.x < nosePt.x ? -1 : 1;
      const rightOutDir = rightTargetPt.x > nosePt.x ? 1 : -1;

      const leftOuterDiagonalPt = {
        x: leftTargetPt.x + leftOutDir * 6,
        y: leftTargetPt.y
      };
      const rightOuterDiagonalPt = {
        x: rightTargetPt.x + rightOutDir * 6,
        y: rightTargetPt.y
      };

      drawDashedArrow(ctx2d, leftMouthPt, leftOuterDiagonalPt, arrowColor);
      drawDashedArrow(ctx2d, rightMouthPt, rightOuterDiagonalPt, arrowColor);
      drawTargetRing(ctx2d, leftTargetPt, '斜め上へ', evalResult.isQualified, pulsePhase);
      drawTargetRing(ctx2d, rightTargetPt, '斜め上へ', evalResult.isQualified, pulsePhase);
    }
  }

  /**
   * 有効時間 dtMs を現在の種目に積算し、種目切替・左右切替・60秒完走を処理する
   */
  function advanceValidTime(dtMs) {
    if (dtMs <= 0 || courseCompleted) return;

    const currentEx = STRETCH_EXERCISES[currentStepIndex];
    const targetMs = currentEx.durationSec * 1000;
    const prevElapsedSec = stepElapsedMs[currentStepIndex] / 1000;

    const remainingInStepMs = Math.max(0, targetMs - stepElapsedMs[currentStepIndex]);
    const appliedMs = Math.min(dtMs, remainingInStepMs);

    stepElapsedMs[currentStepIndex] += appliedMs;
    sessionAccumulatedMs += appliedMs;

    const nextElapsedSec = stepElapsedMs[currentStepIndex] / 1000;

    // 種目3: 前半7.5秒（左頬）→ 後半7.5秒（右頬）の自動切替チャイム
    if (
      currentEx.id === 'single_cheek_up' &&
      prevElapsedSec < 7.5 &&
      nextElapsedSec >= 7.5 &&
      prevSideInStep3 === 'left'
    ) {
      prevSideInStep3 = 'right';
      if (enableChime) {
        chime.playHalfSwitch();
      }
      showToast('後半 7.5秒：右頬（画面右）へスイッチ！', 'info');
    }

    // 種目完了（15.0秒到達）判定
    if (stepElapsedMs[currentStepIndex] >= targetMs) {
      stepElapsedMs[currentStepIndex] = targetMs;
      flushPendingStretchSeconds({ silentToast: true });

      const allDone = stepElapsedMs.every(
        (ms, idx) => ms >= STRETCH_EXERCISES[idx].durationSec * 1000
      );

      if (allDone) {
        courseCompleted = true;
        if (enableChime) {
          chime.playCourseComplete();
        }
        stopCameraAndLoop({ flush: true, silentToast: true });
        stopManualTimer({ flush: true, silentToast: true });
        showToast('60秒・全4種目コンプリート！お疲れさまでした！', 'success');
        renderFullView();
        return;
      }

      // 次の未完了種目へ自動進行
      let nextIdx = (currentStepIndex + 1) % STRETCH_EXERCISES.length;
      for (let offset = 1; offset <= STRETCH_EXERCISES.length; offset += 1) {
        const candidate = (currentStepIndex + offset) % STRETCH_EXERCISES.length;
        if (stepElapsedMs[candidate] < STRETCH_EXERCISES[candidate].durationSec * 1000) {
          nextIdx = candidate;
          break;
        }
      }

      currentStepIndex = nextIdx;
      prevSideInStep3 = stepElapsedMs[2] < 7500 ? 'left' : 'right';
      evaluator.reset();
      if (enableChime) {
        chime.playStepSwitch();
      }
      syncStepCardsAndGuidesDom();
    }
  }

  async function startAiCameraSession() {
    if (isCameraRunning || isCameraStarting || isDisposed) return;

    cameraErrorMsg = '';
    if (courseCompleted) {
      resetCourseState();
    }

    if (
      !window.isSecureContext &&
      window.location.hostname !== 'localhost' &&
      window.location.hostname !== '127.0.0.1'
    ) {
      cameraErrorMsg =
        'カメラ機能は HTTPS または localhost 環境でのみ利用可能です。下のボタンから手動タイマーをご利用ください。';
      renderFullView();
      return;
    }

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      cameraErrorMsg =
        'お使いのブラウザはカメラ取得APIに対応していません。手動タイマーモードをご利用ください。';
      renderFullView();
      return;
    }

    chime.unlock();
    isCameraStarting = true;
    renderFullView();

    const setLoadingText = (txt) => {
      if (domRefs.loadingTextEl) {
        domRefs.loadingTextEl.textContent = txt;
      }
    };

    try {
      setLoadingText('インカメラへのアクセスを要求しています...');
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 }
        },
        audio: false
      });

      if (isDisposed) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      mediaStream = stream;
      await initFaceLandmarker(setLoadingText);

      if (isDisposed) {
        stopCameraAndLoop({ flush: false });
        return;
      }

      isCameraStarting = false;
      isCameraRunning = true;
      evaluator.reset();
      renderFullView();

      const videoEl = domRefs.videoEl;
      if (!videoEl) {
        throw new Error('カメラプレビュー要素の初期化に失敗しました。');
      }

      videoEl.srcObject = mediaStream;
      await videoEl.play();

      lastFrameTimeMs = performance.now();
      runInferenceLoop();
    } catch (err) {
      stopCameraAndLoop({ flush: false });
      const errName = err?.name || '';
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        cameraErrorMsg =
          'カメラのアクセス権限が拒否されました。ブラウザの権限設定を許可するか、手動タイマーをご利用ください。';
      } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        cameraErrorMsg =
          '利用可能なカメラが見つかりませんでした。手動タイマーモードで60秒コースを実施できます。';
      } else {
        cameraErrorMsg = err?.message || 'カメラまたはAIモデルの起動中にエラーが発生しました。';
      }
      renderFullView();
    }
  }

  function runInferenceLoop() {
    if (!isCameraRunning || isDisposed) return;

    const now = performance.now();
    const dt = Math.min(250, Math.max(0, now - lastFrameTimeMs));
    lastFrameTimeMs = now;

    const currentEx = STRETCH_EXERCISES[currentStepIndex];
    const exElapsedSec = stepElapsedMs[currentStepIndex] / 1000;
    const videoEl = domRefs.videoEl;

    const detection = detectVideoFrame(videoEl);
    if (detection) {
      const landmarks = detection.faceLandmarks?.[0] || null;
      latestLandmarks = landmarks;
      const evalResult = evaluator.evaluateFrame({
        exerciseId: currentEx.id,
        exerciseElapsedSec: exElapsedSec,
        blendshapes: detection.faceBlendshapes,
        landmarks,
        baseThreshold,
        enableCheekAssist
      });

      if (evalResult.faceDetected && evalResult.isQualified && !evalResult.isCompensating) {
        advanceValidTime(dt);
      }

      // コース完走で停止した場合はループ終了
      if (!isCameraRunning || courseCompleted) {
        return;
      }

      drawFaceOverlay(landmarks, STRETCH_EXERCISES[currentStepIndex], evalResult, now);
      updateLiveHudDom(evalResult);
    }

    rafId = window.requestAnimationFrame(runInferenceLoop);
  }

  function toggleManualTimer() {
    chime.unlock();
    if (isManualRunning) {
      stopManualTimer({ flush: true, silentToast: false });
      renderFullView();
      return;
    }

    if (courseCompleted) {
      resetCourseState();
    }

    isManualRunning = true;
    manualLastTickMs = performance.now();
    renderFullView();

    manualIntervalId = window.setInterval(() => {
      if (!isManualRunning || isDisposed) return;
      const now = performance.now();
      const dt = Math.min(250, Math.max(0, now - manualLastTickMs));
      manualLastTickMs = now;
      advanceValidTime(dt);
      if (isManualRunning && !courseCompleted) {
        updateManualProgressDom();
      }
    }, 100);
  }

  function updateTodaySummaryDom(latestState = getState()) {
    const todayRec = getTodayRecord(latestState);
    const goalSec = Math.max(1, Number(latestState.profile.dailyStretchGoalSec) || 60);
    const pct = Math.min(100, Math.round((todayRec.stretchSec / goalSec) * 100));

    if (domRefs.todaySecBadgeEl) {
      domRefs.todaySecBadgeEl.textContent = `本日累計 ${todayRec.stretchSec} / ${goalSec} 秒`;
    }
    if (domRefs.todayProgressBarEl) {
      domRefs.todayProgressBarEl.style.width = `${pct}%`;
    }
  }

  function syncStepCardsAndGuidesDom() {
    const ex = STRETCH_EXERCISES[currentStepIndex];

    if (domRefs.guideOverlayTextEl) {
      domRefs.guideOverlayTextEl.textContent = ex.guide;
    }
    if (domRefs.currentExTitleEl) {
      domRefs.currentExTitleEl.textContent = `${ex.stepNumber}. ${ex.title}`;
    }
    if (domRefs.currentExPurposeEl) {
      domRefs.currentExPurposeEl.textContent = ex.purpose;
    }

    STRETCH_EXERCISES.forEach((item, idx) => {
      const btn = container.querySelector(`[data-step-btn="${idx}"]`);
      const fill = container.querySelector(`[data-step-fill="${idx}"]`);
      const secTxt = container.querySelector(`[data-step-sec="${idx}"]`);
      const pct = Math.min(100, (stepElapsedMs[idx] / (item.durationSec * 1000)) * 100);
      const isDone = stepElapsedMs[idx] >= item.durationSec * 1000;
      const isCurrent = idx === currentStepIndex;

      if (fill) {
        fill.style.width = `${pct.toFixed(1)}%`;
      }
      if (secTxt) {
        secTxt.textContent = isDone
          ? '完了'
          : `${(stepElapsedMs[idx] / 1000).toFixed(0)}/${item.durationSec}s`;
      }
      if (btn) {
        btn.className = isCurrent
          ? 'p-2 rounded-xl border-2 border-emerald-500 bg-emerald-50/80 text-left transition-all cursor-pointer min-h-[54px]'
          : isDone
            ? 'p-2 rounded-xl border border-emerald-200 bg-emerald-50/30 text-left transition-all cursor-pointer min-h-[54px]'
            : 'p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-left transition-all cursor-pointer min-h-[54px]';
      }
    });
  }

  function updateManualProgressDom() {
    const ex = STRETCH_EXERCISES[currentStepIndex];
    const stepSec = stepElapsedMs[currentStepIndex] / 1000;
    const courseSec = getTotalCourseSec();

    if (domRefs.stepTimerTextEl) {
      domRefs.stepTimerTextEl.textContent = `${stepSec.toFixed(1).padStart(4, '0')} / ${ex.durationSec.toFixed(1)} 秒`;
    }
    if (domRefs.courseTimerTextEl) {
      domRefs.courseTimerTextEl.textContent = `コース合計 ${Math.floor(courseSec)} / ${TOTAL_COURSE_SEC} 秒`;
    }
    if (domRefs.manualSideBadgeEl) {
      if (ex.id === 'single_cheek_up') {
        domRefs.manualSideBadgeEl.classList.remove('hidden');
        domRefs.manualSideBadgeEl.textContent =
          stepSec < 7.5 ? '前半 7.5秒：左頬を引き上げ' : '後半 7.5秒：右頬を引き上げ';
      } else {
        domRefs.manualSideBadgeEl.classList.add('hidden');
      }
    }
    syncStepCardsAndGuidesDom();
  }

  function updateLiveHudDom(evalResult) {
    const ex = STRETCH_EXERCISES[currentStepIndex];
    const stepSec = stepElapsedMs[currentStepIndex] / 1000;
    const courseSec = getTotalCourseSec();

    // 1. カメラ枠リング色
    if (domRefs.cameraFrameEl) {
      const baseFrameCls =
        'relative rounded-2xl bg-slate-900 aspect-[4/3] overflow-hidden transition-shadow duration-150 ';
      if (evalResult.isCompensating) {
        domRefs.cameraFrameEl.className = `${baseFrameCls} ring-4 ring-rose-500`;
      } else if (evalResult.faceDetected && evalResult.isQualified) {
        domRefs.cameraFrameEl.className = `${baseFrameCls} ring-4 ring-emerald-500`;
      } else {
        domRefs.cameraFrameEl.className = `${baseFrameCls} ring-2 ring-slate-300`;
      }
    }

    // 2. 上部ステータスバッジ＆代償動作警告
    if (domRefs.topStatusBadgeEl) {
      const sideInfo =
        ex.id === 'single_cheek_up'
          ? evalResult.activeSide === 'left'
            ? '（前半：左頬 7.5s）'
            : '（後半：右頬 7.5s）'
          : '';

      if (!evalResult.faceDetected) {
        domRefs.topStatusBadgeEl.className =
          'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-slate-900/80 text-amber-300 border border-amber-400/50 backdrop-blur-xs';
        domRefs.topStatusBadgeEl.textContent = '顔を探しています...';
      } else if (evalResult.isCompensating) {
        domRefs.topStatusBadgeEl.className =
          'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-extrabold bg-rose-600 text-white border border-rose-300 shadow-md';
        domRefs.topStatusBadgeEl.textContent = `⚠ ${evalResult.warnings.join(' ／ ')}`;
      } else if (evalResult.isQualified) {
        domRefs.topStatusBadgeEl.className =
          'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold bg-emerald-600/95 text-white border border-emerald-300 shadow-sm';
        domRefs.topStatusBadgeEl.innerHTML = `<span class="w-2 h-2 rounded-full bg-white animate-ping"></span><span>計測中 ${escapeHtml(sideInfo)}</span>`;
      } else {
        domRefs.topStatusBadgeEl.className =
          'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-slate-900/75 text-slate-100 border border-slate-600 backdrop-blur-xs';
        domRefs.topStatusBadgeEl.textContent = `待機中 ${sideInfo}`;
      }
    }

    // 3. タイマー表示＆ステップバー更新
    if (domRefs.stepTimerTextEl) {
      domRefs.stepTimerTextEl.textContent = `${stepSec.toFixed(1).padStart(4, '0')} / ${ex.durationSec.toFixed(1)} 秒`;
    }
    if (domRefs.courseTimerTextEl) {
      domRefs.courseTimerTextEl.textContent = `コース合計 ${Math.floor(courseSec)} / ${TOTAL_COURSE_SEC} 秒`;
    }

    STRETCH_EXERCISES.forEach((item, idx) => {
      const fill = container.querySelector(`[data-step-fill="${idx}"]`);
      const secTxt = container.querySelector(`[data-step-sec="${idx}"]`);
      const pct = Math.min(100, (stepElapsedMs[idx] / (item.durationSec * 1000)) * 100);
      const isDone = stepElapsedMs[idx] >= item.durationSec * 1000;
      if (fill) fill.style.width = `${pct.toFixed(1)}%`;
      if (secTxt) {
        secTxt.textContent = isDone
          ? '完了'
          : `${(stepElapsedMs[idx] / 1000).toFixed(0)}/${item.durationSec}s`;
      }
    });

    // 4. リアルタイム強度メーター＆閾値マーカー＆Blendshape数値
    const scorePct = Math.min(100, Math.round(evalResult.score * 100));
    const threshPct = Math.min(100, Math.round(evalResult.enterThreshold * 100));

    if (domRefs.liveScoreBarEl) {
      domRefs.liveScoreBarEl.style.width = `${scorePct}%`;
      domRefs.liveScoreBarEl.className = evalResult.isCompensating
        ? 'h-full bg-rose-500 rounded-full transition-[width] duration-75'
        : evalResult.isQualified
          ? 'h-full bg-emerald-500 rounded-full transition-[width] duration-75'
          : 'h-full bg-indigo-500 rounded-full transition-[width] duration-75';
    }
    if (domRefs.thresholdMarkerEl) {
      domRefs.thresholdMarkerEl.style.left = `${threshPct}%`;
    }
    if (domRefs.liveScoreValueEl) {
      domRefs.liveScoreValueEl.textContent = `${evalResult.score.toFixed(2)} / 閾値 ${evalResult.enterThreshold.toFixed(2)}`;
    }
    if (domRefs.liveStatusSubEl) {
      domRefs.liveStatusSubEl.textContent = evalResult.statusText;
      domRefs.liveStatusSubEl.className = evalResult.isCompensating
        ? 'text-xs font-bold text-rose-600'
        : evalResult.isQualified
          ? 'text-xs font-bold text-emerald-700'
          : 'text-xs text-slate-600';
    }
    if (domRefs.metricsTextEl) {
      const metricPairs = Object.entries(evalResult.metrics).map(
        ([k, v]) => `${k}: ${Number(v).toFixed(2)}`
      );
      domRefs.metricsTextEl.textContent =
        metricPairs.length > 0 ? metricPairs.join(' / ') : 'Blendshape 待機中';
    }
  }

  function renderFullView() {
    if (isDisposed) return;

    const state = getState();
    const todayRec = getTodayRecord(state);
    const goalSec = Math.max(1, Number(state.profile.dailyStretchGoalSec) || 60);
    const todayPct = Math.min(100, Math.round((todayRec.stretchSec / goalSec) * 100));

    const currentEx = STRETCH_EXERCISES[currentStepIndex];
    const stepSec = stepElapsedMs[currentStepIndex] / 1000;
    const courseSec = getTotalCourseSec();
    const enterThreshStep12 = baseThreshold.toFixed(2);
    const enterThreshStep34 = Math.min(0.65, baseThreshold + 0.05).toFixed(2);
    const currentEnterThresh = Math.min(
      0.65,
      Number((baseThreshold + currentEx.thresholdOffset).toFixed(2))
    );
    const activeDelegate = getActiveDelegate();

    const stepBarHtml = STRETCH_EXERCISES.map((item, idx) => {
      const pct = Math.min(100, (stepElapsedMs[idx] / (item.durationSec * 1000)) * 100);
      const isDone = stepElapsedMs[idx] >= item.durationSec * 1000;
      const isCurrent = idx === currentStepIndex;
      const cardCls = isCurrent
        ? 'border-2 border-emerald-500 bg-emerald-50/80'
        : isDone
          ? 'border border-emerald-200 bg-emerald-50/30'
          : 'border border-slate-200 bg-white hover:bg-slate-50';

      return `
        <button
          type="button"
          data-step-btn="${idx}"
          class="p-2 rounded-xl ${cardCls} text-left transition-all cursor-pointer min-h-[54px]"
        >
          <div class="flex items-center justify-between gap-1 mb-1">
            <span class="text-[11px] font-bold text-slate-800 truncate">${escapeHtml(item.shortLabel)}</span>
            <span data-step-sec="${idx}" class="text-[10px] font-bold ${isDone ? 'text-emerald-700' : 'text-slate-500'} shrink-0">
              ${isDone ? '完了' : `${Math.floor(stepElapsedMs[idx] / 1000)}/${item.durationSec}s`}
            </span>
          </div>
          <div class="w-full h-1.5 bg-slate-200/80 rounded-full overflow-hidden">
            <div data-step-fill="${idx}" class="h-full bg-emerald-500 rounded-full transition-all duration-150" style="width: ${pct.toFixed(1)}%"></div>
          </div>
        </button>
      `;
    }).join('');

    const preStartTipsCardHtml =
      !isCameraRunning && !isManualRunning && !courseCompleted
        ? `
          <section class="bg-amber-50/80 border border-amber-200/90 rounded-2xl p-3.5 space-y-2">
            <p class="text-xs font-extrabold text-amber-900">開始前ワンポイント</p>
            <div class="flex items-start gap-2 text-xs text-slate-700">
              <svg class="w-4 h-4 text-amber-600 shrink-0 mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <rect x="5" y="2" width="14" height="20" rx="2" ry="2"></rect>
                <line x1="12" y1="18" x2="12.01" y2="18"></line>
              </svg>
              <span>スマホを目線の高さに上げよう（下を向くと力みやすくなります）</span>
            </div>
            <div class="flex items-start gap-2 text-xs text-slate-700">
              <svg class="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"></path>
              </svg>
              <span>乾燥による小ジワ防止のため、保湿してから行おう</span>
            </div>
          </section>
        `
        : '';

    const completionCardHtml = courseCompleted
      ? `
        <section class="bg-emerald-50 border-2 border-emerald-400 rounded-2xl p-5 shadow-xs space-y-4">
          <div class="flex items-start justify-between gap-3">
            <div>
              <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-emerald-600 text-white mb-1.5">
                COMPLETE
              </span>
              <h3 class="text-lg font-extrabold text-slate-900">60秒・全4種目コンプリート！</h3>
              <p class="text-xs text-slate-600 mt-0.5">
                現在 <strong class="text-emerald-700">${escapeHtml(state.streak.currentDays)}日連続</strong> 達成中（本日累計 ${escapeHtml(todayRec.stretchSec)} 秒）
              </p>
            </div>
            <div class="w-11 h-11 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <svg class="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M20 6L9 17l-5-5"></path>
              </svg>
            </div>
          </div>

          <div class="bg-white/90 rounded-xl p-3.5 border border-emerald-200 space-y-1.5 text-xs text-slate-700">
            <p class="font-semibold text-emerald-900">✨ 完了後のアフターケア</p>
            <p>・お疲れさま！仕上げの保湿ケア＆肩・目元の力を抜いてリラックスしよう</p>
            <p>・次回もスマホを目線の高さで続けよう</p>
          </div>

          <div class="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              data-action="restart-course"
              class="min-h-[46px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors cursor-pointer"
            >
              もう1セット行う
            </button>
            <button
              type="button"
              data-action="go-home"
              class="min-h-[46px] px-4 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 text-xs font-bold transition-colors cursor-pointer"
            >
              ホームへ戻る
            </button>
          </div>
        </section>
      `
      : '';

    const aiModeBodyHtml = `
      ${
        cameraErrorMsg
          ? `
            <div class="bg-rose-50 border border-rose-200 rounded-2xl p-4 space-y-3">
              <p class="text-xs font-bold text-rose-800 leading-relaxed">${escapeHtml(cameraErrorMsg)}</p>
              <button
                type="button"
                data-action="switch-manual"
                class="min-h-[44px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors cursor-pointer"
              >
                手動タイマーを使う
              </button>
            </div>
          `
          : ''
      }

      <!-- カメラプレビュー領域（aspect-[4/3]） -->
      <section class="bg-white rounded-2xl border border-slate-200/90 p-3 shadow-xs space-y-3">
        <div
          id="stretch-camera-frame"
          class="relative rounded-2xl bg-slate-900 aspect-[4/3] overflow-hidden ring-2 ring-slate-300 transition-shadow duration-150"
        >
          <!-- 生カメラ映像は左右鏡像（-scale-x-100）で表示 -->
          <video
            id="stretch-video"
            playsinline
            muted
            autoplay
            class="w-full h-full object-cover -scale-x-100 ${isCameraRunning ? 'block' : 'hidden'}"
          ></video>

          <!-- オーバーレイCanvasには -scale-x-100 を付けず projectToMirroredCanvas で座標反転投影 -->
          <canvas
            id="stretch-overlay-canvas"
            class="absolute inset-0 w-full h-full pointer-events-none ${isCameraRunning ? 'block' : 'hidden'}"
          ></canvas>

          ${
            !isCameraRunning
              ? `
                <div class="absolute inset-0 flex flex-col items-center justify-center p-5 text-center text-white">
                  <div class="camera-guide-pulse w-24 h-30 rounded-full border-2 border-dashed border-emerald-400/80 flex items-center justify-center mb-3" aria-hidden="true">
                    <svg class="w-11 h-11 text-emerald-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                      <circle cx="12" cy="12" r="9"></circle>
                      <path d="M8 14s1.5 2 4 2 4-2 4-2"></path>
                      <line x1="9" y1="9" x2="9.01" y2="9"></line>
                      <line x1="15" y1="9" x2="15.01" y2="9"></line>
                    </svg>
                  </div>
                  <p id="stretch-loading-text" class="text-sm font-bold text-white">
                    ${isCameraStarting ? 'AIカメラを起動しています...' : 'ブラウザ内AI推論（映像の外部送信なし）'}
                  </p>
                  <p class="text-xs text-slate-300 mt-1">
                    下の開始ボタンを押すと4種目・60秒コースが始まります
                  </p>
                </div>
              `
              : ''
          }

          <!-- 上部ステータス＆代償動作警告バッジ -->
          <div class="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2 pointer-events-none">
            <div
              id="stretch-top-status-badge"
              class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-slate-900/75 text-slate-100 border border-slate-600 backdrop-blur-xs"
            >
              ${isCameraRunning ? '顔を認識中...' : `種目 ${escapeHtml(currentEx.stepNumber)} / 4 待機中`}
            </div>
            ${
              activeDelegate
                ? `<span class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-900/70 text-emerald-300 border border-slate-700">${escapeHtml(activeDelegate)} WASM</span>`
                : ''
            }
          </div>

          <!-- 下部 1行ガイドオーバーレイ（黒半透明ピル） -->
          <div class="absolute bottom-2.5 left-2.5 right-2.5 pointer-events-none">
            <div class="bg-slate-950/80 backdrop-blur-xs border border-white/15 rounded-xl px-3.5 py-2 text-center shadow-md">
              <p id="stretch-guide-overlay-text" class="text-xs sm:text-sm font-bold text-white leading-snug">
                ${escapeHtml(currentEx.guide)}
              </p>
            </div>
          </div>
        </div>

        <!-- 現在種目のタイトル・目的 -->
        <div class="px-1 flex items-start justify-between gap-2">
          <div>
            <h3 id="stretch-current-ex-title" class="text-sm font-extrabold text-slate-900">
              ${escapeHtml(currentEx.stepNumber)}. ${escapeHtml(currentEx.title)}
            </h3>
            <p id="stretch-current-ex-purpose" class="text-xs text-slate-500 mt-0.5">
              ${escapeHtml(currentEx.purpose)}
            </p>
          </div>
          <span class="shrink-0 px-2 py-0.5 rounded-md bg-slate-100 text-[11px] font-semibold text-slate-600">
            ${escapeHtml(currentEx.timeRange)}
          </span>
        </div>
      </section>

      <!-- タイマー＆ライブ判定メーターカード -->
      <section class="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs space-y-3.5">
        <div class="flex items-baseline justify-between gap-2">
          <div>
            <span class="block text-[11px] font-semibold text-slate-500">現在の種目タイマー</span>
            <span id="stretch-step-timer-text" class="text-2xl font-extrabold text-slate-900 font-mono">
              ${escapeHtml(stepSec.toFixed(1).padStart(4, '0'))} / ${escapeHtml(currentEx.durationSec.toFixed(1))} 秒
            </span>
          </div>
          <div class="text-right">
            <span id="stretch-course-timer-text" class="block text-xs font-extrabold text-emerald-700">
              コース合計 ${escapeHtml(Math.floor(courseSec))} / ${TOTAL_COURSE_SEC} 秒
            </span>
            <span id="stretch-today-sec-badge" class="text-[11px] text-slate-500">
              本日累計 ${escapeHtml(todayRec.stretchSec)} / ${escapeHtml(goalSec)} 秒
            </span>
          </div>
        </div>

        <!-- 本日の累計ストレッチ進捗バー -->
        <div class="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
          <div
            id="stretch-today-progress-bar"
            class="h-full bg-emerald-500 rounded-full transition-all duration-300"
            style="width: ${escapeHtml(todayPct)}%"
          ></div>
        </div>

        <!-- リアルタイム強度バー（0.00〜1.00）＋合格閾値ラインマーカー -->
        <div class="pt-1 space-y-1.5">
          <div class="flex items-center justify-between text-xs">
            <span id="stretch-live-status-sub" class="text-xs text-slate-600">
              ${isCameraRunning ? 'フォーム判定中...' : 'カメラ開始でリアルタイム強度を表示します'}
            </span>
            <span id="stretch-live-score-value" class="font-mono text-[11px] font-bold text-slate-700 shrink-0">
              0.00 / 閾値 ${escapeHtml(currentEnterThresh.toFixed(2))}
            </span>
          </div>

          <div class="relative w-full h-3.5 bg-slate-100 rounded-full overflow-visible border border-slate-200/80">
            <div class="w-full h-full rounded-full overflow-hidden">
              <div id="stretch-live-score-bar" class="h-full bg-indigo-500 rounded-full transition-[width] duration-75" style="width: 0%"></div>
            </div>
            <!-- 合格閾値縦ラインマーカー -->
            <div
              id="stretch-threshold-marker"
              class="absolute -top-1 -bottom-1 w-0.5 bg-amber-500 shadow-xs pointer-events-none"
              style="left: ${Math.round(currentEnterThresh * 100)}%"
              title="合格閾値ライン"
            ></div>
          </div>

          <p id="stretch-metrics-text" class="text-[11px] font-mono text-slate-400 truncate">
            Blendshape 実測値: 待機中
          </p>
        </div>
      </section>

      <!-- コントロール＆微調整パネル -->
      <section class="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs space-y-4">
        <button
          type="button"
          data-action="toggle-camera"
          ${isCameraStarting ? 'disabled' : ''}
          class="w-full min-h-[50px] px-4 py-3 rounded-xl ${
            isCameraRunning
              ? 'bg-slate-800 hover:bg-slate-900 text-white'
              : 'bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white'
          } text-sm font-extrabold flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer disabled:opacity-60"
        >
          ${
            isCameraRunning
              ? `<span>一時停止して記録</span>`
              : `<span>${isCameraStarting ? 'AIカメラ起動中...' : 'AIカメラで60秒コース開始'}</span>`
          }
        </button>

        <!-- 補助コントロールボタン群（最小タップ領域44px以上） -->
        <div class="grid grid-cols-3 gap-2">
          <button
            type="button"
            data-action="skip-step"
            class="min-h-[44px] px-2.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
          >
            次の種目へスキップ
          </button>
          <button
            type="button"
            data-action="calibrate-neutral"
            class="min-h-[44px] px-2.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
          >
            真顔リセット
          </button>
          <button
            type="button"
            data-action="toggle-guide"
            class="min-h-[44px] px-2.5 py-2 rounded-xl border ${
              showGuideOverlay
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-slate-100 border-slate-200 text-slate-600'
            } text-xs font-bold transition-colors cursor-pointer"
          >
            ガイド点 ${showGuideOverlay ? 'ON' : 'OFF'}
          </button>
        </div>

        <!-- 70%フォーム判定ライン閾値スライダー -->
        <div class="pt-2 border-t border-slate-100">
          <div class="flex items-center justify-between gap-2 text-xs mb-0.5">
            <label for="slider-stretch-threshold" class="font-bold text-slate-700">
              70%フォーム判定ライン
            </label>
            <span id="label-threshold-detail" class="font-mono text-[11px] font-extrabold text-indigo-700">
              種目1・2: ${escapeHtml(enterThreshStep12)} / 種目3・4: ${escapeHtml(enterThreshStep34)}
            </span>
          </div>
          <input
            id="slider-stretch-threshold"
            type="range"
            min="0.50"
            max="0.65"
            step="0.01"
            value="${escapeHtml(baseThreshold.toFixed(2))}"
            class="touch-slider"
          >
          <div class="flex justify-between text-[10px] text-slate-400 -mt-1">
            <span>0.50（標準・70%推奨）</span>
            <span>0.65（しっかり負荷）</span>
          </div>
        </div>

        <!-- 詳細トグル（チャイム音 / 2Dカメラ頬ふくらみ補正） -->
        <div class="pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            data-action="toggle-chime"
            class="min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-between transition-colors cursor-pointer ${
              enableChime
                ? 'bg-indigo-50/60 border-indigo-200 text-indigo-900'
                : 'bg-slate-50 border-slate-200 text-slate-500'
            }"
          >
            <span>達成・切替チャイム音</span>
            <span class="font-extrabold">${enableChime ? 'ON' : 'OFF'}</span>
          </button>

          <button
            type="button"
            data-action="toggle-cheek-assist"
            class="min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-between transition-colors cursor-pointer ${
              enableCheekAssist
                ? 'bg-emerald-50/60 border-emerald-200 text-emerald-900'
                : 'bg-slate-50 border-slate-200 text-slate-500'
            }"
          >
            <span>2Dカメラ頬ふくらみ補正</span>
            <span class="font-extrabold">${enableCheekAssist ? 'ON' : 'OFF'}</span>
          </button>
        </div>
      </section>
    `;

    const manualModeBodyHtml = `
      <!-- 手動タイマーモード（カメラなしでも4種目×15秒を実施可能） -->
      <section class="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs space-y-4">
        <div class="bg-slate-900 text-white rounded-2xl p-5 text-center space-y-2.5">
          <span class="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
            種目 ${escapeHtml(currentEx.stepNumber)} / 4（${escapeHtml(currentEx.timeRange)}）
          </span>
          <h3 id="stretch-current-ex-title" class="text-lg font-extrabold">
            ${escapeHtml(currentEx.title)}
          </h3>
          <p id="stretch-guide-overlay-text" class="text-xs sm:text-sm text-emerald-200 font-semibold leading-relaxed">
            ${escapeHtml(currentEx.guide)}
          </p>
          <p id="stretch-current-ex-purpose" class="text-[11px] text-slate-400">
            ${escapeHtml(currentEx.purpose)}
          </p>

          <div
            id="stretch-manual-side-badge"
            class="${currentEx.id === 'single_cheek_up' ? '' : 'hidden'} pt-1 text-xs font-extrabold text-cyan-300"
          >
            ${stepSec < 7.5 ? '前半 7.5秒：左頬を引き上げ' : '後半 7.5秒：右頬を引き上げ'}
          </div>

          <div class="pt-2">
            <span id="stretch-step-timer-text" class="text-3xl font-extrabold font-mono text-white">
              ${escapeHtml(stepSec.toFixed(1).padStart(4, '0'))} / ${escapeHtml(currentEx.durationSec.toFixed(1))} 秒
            </span>
            <span id="stretch-course-timer-text" class="block text-xs text-slate-300 mt-1">
              コース合計 ${escapeHtml(Math.floor(courseSec))} / ${TOTAL_COURSE_SEC} 秒
            </span>
          </div>
        </div>

        <!-- 本日の累計バー -->
        <div>
          <div class="flex items-center justify-between text-xs mb-1">
            <span class="font-semibold text-slate-600">本日のストレッチ累計</span>
            <span id="stretch-today-sec-badge" class="font-bold text-emerald-700">
              本日累計 ${escapeHtml(todayRec.stretchSec)} / ${escapeHtml(goalSec)} 秒
            </span>
          </div>
          <div class="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              id="stretch-today-progress-bar"
              class="h-full bg-emerald-500 rounded-full transition-all duration-300"
              style="width: ${escapeHtml(todayPct)}%"
            ></div>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            data-action="toggle-manual"
            class="min-h-[48px] px-4 py-3 rounded-xl ${
              isManualRunning
                ? 'bg-slate-800 hover:bg-slate-900 text-white'
                : 'bg-emerald-600 hover:bg-emerald-700 text-white'
            } text-sm font-extrabold transition-colors cursor-pointer"
          >
            ${isManualRunning ? '手動タイマーを一時停止して記録' : '手動60秒コースタイマー開始'}
          </button>

          <button
            type="button"
            data-action="skip-step"
            class="min-h-[48px] px-4 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
          >
            次の種目へスキップ
          </button>
        </div>

        <!-- クイック+30秒記録（フォールバック維持） -->
        <div class="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
          <span class="text-xs text-slate-500">タイマーを使わず今すぐ記録する場合</span>
          <button
            type="button"
            data-action="quick-add-30"
            class="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold shrink-0 transition-colors cursor-pointer"
          >
            +30秒クイック記録
          </button>
        </div>
      </section>
    `;

    container.innerHTML = `
      <!-- 1. モード切替タブ -->
      <div class="bg-slate-200/75 p-1 rounded-2xl grid grid-cols-2 gap-1">
        <button
          type="button"
          data-mode-tab="ai"
          class="min-h-[44px] px-3 py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
            activeMode === 'ai'
              ? 'bg-white text-emerald-700 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }"
        >
          AIカメラ（4種目・60秒）
        </button>
        <button
          type="button"
          data-mode-tab="manual"
          class="min-h-[44px] px-3 py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
            activeMode === 'manual'
              ? 'bg-white text-emerald-700 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }"
        >
          手動タイマー（カメラなし）
        </button>
      </div>

      <!-- 2. 開始前ワンポイント -->
      ${preStartTipsCardHtml}

      <!-- 3. 60秒完了サマリー（完了時表示） -->
      ${completionCardHtml}

      <!-- 4. 4種目ステッププログレスバー（タップで任意の種目へ移動可能） -->
      <section class="space-y-1.5" aria-label="4種目ステップ進捗">
        <div class="flex items-center justify-between px-0.5">
          <span class="text-xs font-bold text-slate-700">60秒・4種目プログラム（タップで種目切替）</span>
          <span class="text-[11px] text-slate-400">15秒 × 4</span>
        </div>
        <div class="grid grid-cols-4 gap-1.5">
          ${stepBarHtml}
        </div>
      </section>

      <!-- 5. モード別メインパネル -->
      ${activeMode === 'ai' ? aiModeBodyHtml : manualModeBodyHtml}
    `;

    // DOM参照の再キャッシュ
    domRefs = {
      cameraFrameEl: container.querySelector('#stretch-camera-frame'),
      videoEl: container.querySelector('#stretch-video'),
      canvasEl: container.querySelector('#stretch-overlay-canvas'),
      loadingTextEl: container.querySelector('#stretch-loading-text'),
      topStatusBadgeEl: container.querySelector('#stretch-top-status-badge'),
      guideOverlayTextEl: container.querySelector('#stretch-guide-overlay-text'),
      currentExTitleEl: container.querySelector('#stretch-current-ex-title'),
      currentExPurposeEl: container.querySelector('#stretch-current-ex-purpose'),
      stepTimerTextEl: container.querySelector('#stretch-step-timer-text'),
      courseTimerTextEl: container.querySelector('#stretch-course-timer-text'),
      todaySecBadgeEl: container.querySelector('#stretch-today-sec-badge'),
      todayProgressBarEl: container.querySelector('#stretch-today-progress-bar'),
      liveScoreBarEl: container.querySelector('#stretch-live-score-bar'),
      thresholdMarkerEl: container.querySelector('#stretch-threshold-marker'),
      liveScoreValueEl: container.querySelector('#stretch-live-score-value'),
      liveStatusSubEl: container.querySelector('#stretch-live-status-sub'),
      metricsTextEl: container.querySelector('#stretch-metrics-text'),
      manualSideBadgeEl: container.querySelector('#stretch-manual-side-badge')
    };

    bindUiEvents();
  }

  function bindUiEvents() {
    // モード切替タブ
    container.querySelectorAll('[data-mode-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextMode = btn.getAttribute('data-mode-tab');
        if (!nextMode || nextMode === activeMode) return;
        stopCameraAndLoop({ flush: true, silentToast: false });
        stopManualTimer({ flush: true, silentToast: false });
        activeMode = nextMode;
        cameraErrorMsg = '';
        renderFullView();
      });
    });

    // 手動モードへのインラインフォールバックボタン
    const switchManualBtn = container.querySelector('[data-action="switch-manual"]');
    if (switchManualBtn) {
      switchManualBtn.addEventListener('click', () => {
        stopCameraAndLoop({ flush: true, silentToast: true });
        activeMode = 'manual';
        cameraErrorMsg = '';
        renderFullView();
      });
    }

    // 4種目ステップボタン（任意の種目へ移動・再練習可能）
    container.querySelectorAll('[data-step-btn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-step-btn'));
        if (!Number.isInteger(idx) || idx < 0 || idx >= STRETCH_EXERCISES.length) return;
        courseCompleted = false;
        currentStepIndex = idx;
        if (stepElapsedMs[idx] >= STRETCH_EXERCISES[idx].durationSec * 1000) {
          stepElapsedMs[idx] = 0;
        }
        prevSideInStep3 = stepElapsedMs[2] < 7500 ? 'left' : 'right';
        evaluator.reset();
        syncStepCardsAndGuidesDom();
        if (!isCameraRunning) {
          renderFullView();
        }
      });
    });

    // AIカメラ開始／一時停止
    const toggleCamBtn = container.querySelector('[data-action="toggle-camera"]');
    if (toggleCamBtn) {
      toggleCamBtn.addEventListener('click', () => {
        if (isCameraRunning) {
          stopCameraAndLoop({ flush: true, silentToast: false });
          renderFullView();
        } else {
          startAiCameraSession();
        }
      });
    }

    // 次の種目へスキップ
    const skipBtn = container.querySelector('[data-action="skip-step"]');
    if (skipBtn) {
      skipBtn.addEventListener('click', () => {
        currentStepIndex = (currentStepIndex + 1) % STRETCH_EXERCISES.length;
        prevSideInStep3 = stepElapsedMs[2] < 7500 ? 'left' : 'right';
        evaluator.reset();
        if (enableChime) {
          chime.playStepSwitch();
        }
        if (isCameraRunning) {
          syncStepCardsAndGuidesDom();
        } else {
          renderFullView();
        }
      });
    }

    // 真顔リセット（ニュートラル基準再取得）
    const calibrateBtn = container.querySelector('[data-action="calibrate-neutral"]');
    if (calibrateBtn) {
      calibrateBtn.addEventListener('click', () => {
        evaluator.reset();
        if (latestLandmarks && evaluator.calibrateNeutral(latestLandmarks)) {
          showToast('現在の真顔をニュートラル基準として再設定しました。', 'info');
        } else {
          showToast('判定スムージングをリセットしました（真顔でカメラを見てください）。', 'info');
        }
      });
    }

    // ガイド点描画 ON/OFF
    const toggleGuideBtn = container.querySelector('[data-action="toggle-guide"]');
    if (toggleGuideBtn) {
      toggleGuideBtn.addEventListener('click', () => {
        showGuideOverlay = !showGuideOverlay;
        if (!showGuideOverlay) {
          clearCanvasOverlay();
        }
        toggleGuideBtn.textContent = `ガイド点 ${showGuideOverlay ? 'ON' : 'OFF'}`;
        toggleGuideBtn.className = `min-h-[44px] px-2.5 py-2 rounded-xl border ${
          showGuideOverlay
            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
            : 'bg-slate-100 border-slate-200 text-slate-600'
        } text-xs font-bold transition-colors cursor-pointer`;
      });
    }

    // 判定閾値スライダー（0.50〜0.65）
    const thresholdSlider = container.querySelector('#slider-stretch-threshold');
    const thresholdDetailLabel = container.querySelector('#label-threshold-detail');
    if (thresholdSlider) {
      thresholdSlider.addEventListener('input', () => {
        const val = Number(thresholdSlider.value);
        if (!Number.isFinite(val)) return;
        baseThreshold = Number(Math.min(0.65, Math.max(0.5, val)).toFixed(2));
        const t12 = baseThreshold.toFixed(2);
        const t34 = Math.min(0.65, baseThreshold + 0.05).toFixed(2);
        if (thresholdDetailLabel) {
          thresholdDetailLabel.textContent = `種目1・2: ${t12} / 種目3・4: ${t34}`;
        }
        const curEx = STRETCH_EXERCISES[currentStepIndex];
        const curThresh = Math.min(0.65, baseThreshold + curEx.thresholdOffset);
        if (domRefs.thresholdMarkerEl) {
          domRefs.thresholdMarkerEl.style.left = `${Math.round(curThresh * 100)}%`;
        }
      });

      thresholdSlider.addEventListener('change', () => {
        updateStretchSensitivity(baseThreshold);
        showToast(`基準判定ラインを ${baseThreshold.toFixed(2)} に保存しました。`, 'info');
      });
    }

    // チャイム音 ON/OFF
    const chimeBtn = container.querySelector('[data-action="toggle-chime"]');
    if (chimeBtn) {
      chimeBtn.addEventListener('click', () => {
        enableChime = !enableChime;
        if (enableChime) chime.unlock();
        if (isCameraRunning) {
          chimeBtn.className = `min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-between transition-colors cursor-pointer ${
            enableChime
              ? 'bg-indigo-50/60 border-indigo-200 text-indigo-900'
              : 'bg-slate-50 border-slate-200 text-slate-500'
          }`;
          chimeBtn.innerHTML = `<span>達成・切替チャイム音</span><span class="font-extrabold">${enableChime ? 'ON' : 'OFF'}</span>`;
        } else {
          renderFullView();
        }
      });
    }

    // 2Dカメラ頬ふくらみ補正 ON/OFF
    const assistBtn = container.querySelector('[data-action="toggle-cheek-assist"]');
    if (assistBtn) {
      assistBtn.addEventListener('click', () => {
        enableCheekAssist = !enableCheekAssist;
        if (isCameraRunning) {
          assistBtn.className = `min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-between transition-colors cursor-pointer ${
            enableCheekAssist
              ? 'bg-emerald-50/60 border-emerald-200 text-emerald-900'
              : 'bg-slate-50 border-slate-200 text-slate-500'
          }`;
          assistBtn.innerHTML = `<span>2Dカメラ頬ふくらみ補正</span><span class="font-extrabold">${enableCheekAssist ? 'ON' : 'OFF'}</span>`;
        } else {
          renderFullView();
        }
      });
    }

    // 手動タイマー開始／一時停止
    const toggleManualBtn = container.querySelector('[data-action="toggle-manual"]');
    if (toggleManualBtn) {
      toggleManualBtn.addEventListener('click', toggleManualTimer);
    }

    // +30秒クイック記録
    const quick30Btn = container.querySelector('[data-action="quick-add-30"]');
    if (quick30Btn) {
      quick30Btn.addEventListener('click', () => {
        const res = recordActivity({ addStretchSec: 30 });
        refreshHeader();
        renderFullView();
        if (res.newlyCompletedToday) {
          showToast(
            `+30秒記録！本日の目標達成＆連続記録が ${res.currentDays} 日連続になりました！`,
            'success'
          );
        } else {
          showToast('顔ストレッチを +30秒 クイック記録しました！', 'success');
        }
      });
    }

    // 60秒完了後の「もう1セット行う」／「ホームへ戻る」
    const restartBtn = container.querySelector('[data-action="restart-course"]');
    if (restartBtn) {
      restartBtn.addEventListener('click', () => {
        resetCourseState();
        renderFullView();
      });
    }

    const goHomeBtn = container.querySelector('[data-action="go-home"]');
    if (goHomeBtn) {
      goHomeBtn.addEventListener('click', () => {
        navigateTo('dashboard');
      });
    }
  }

  // バックグラウンド移行時は未保存秒数を自動フラッシュしてカメラ・タイマーを安全停止
  function handleVisibilityChange() {
    if (document.hidden && (isCameraRunning || isManualRunning)) {
      stopCameraAndLoop({ flush: true, silentToast: true });
      stopManualTimer({ flush: true, silentToast: true });
      if (!isDisposed) {
        renderFullView();
      }
    }
  }

  document.addEventListener('visibilitychange', handleVisibilityChange);
  renderFullView();

  // タブ遷移時のライフサイクルクリーンアップ（未保存秒数の保存＋MediaStream完全解放）
  return () => {
    isDisposed = true;
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    stopCameraAndLoop({ flush: true, silentToast: true });
    stopManualTimer({ flush: true, silentToast: true });
    chime.dispose();
  };
}
