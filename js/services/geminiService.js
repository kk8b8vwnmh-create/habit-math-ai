import { getState, saveProblemCache, getProblemCache } from '../storage.js';
import { getStageInfo, BUG_DEFINITIONS } from './mathEngine.js';

const DEFAULT_PREFERRED_MODEL = 'gemini-3.8-flash';
const DEFAULT_FALLBACK_MODEL = 'gemini-3.5-flash-lite';
export const GEMINI_PRIMARY_MODEL = DEFAULT_PREFERRED_MODEL;
export const GEMINI_FALLBACK_MODEL = DEFAULT_FALLBACK_MODEL;

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const REQUEST_TIMEOUT_MS = 25000;
const AI_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_FUTURE_CLOCK_SKEW_MS = 24 * 60 * 60 * 1000;

const VALID_BUG_IDS = new Set(['b1', 'b2', 'b3', 'b4', 'b5']);
const VALID_VERDICTS = new Set(['pass', 'needs_polish', 'error_found', 'unreadable']);
const VALID_PROBLEM_KINDS = new Set([
  'equation_x',
  'number',
  'linear_expr',
  'pi_volume',
  'pair_xy',
]);

const MATH_COACH_SYSTEM_INSTRUCTION = [
  'あなたは中学2年生（公立上位〜中堅校志望）専任の数学コーチです。',
  '甘い採点・精神論・過剰な褒め言葉は一切禁止し、論理的・簡潔・厳格に評価してください。',
  '指導・添削時は必ず「できた点・成長点（事実ベースの1文）」を最初に伝えた上で、以下の「減点されない答案作成力」を厳格にチェックしてください：',
  '1. 1行1操作を守り、等号（＝）または式の変形を縦に揃えて書けているか',
  '2. 移項やカッコ展開・分数分子の分配法則における符号ミスがないか',
  '3. 途中および最終結果の約分忘れがないか',
  '4. 負の数の乗除（×と-が並ぶ箇所）でカッコを正しく付けているか',
  '5. 最終行で「x = ○」「y = ax + b」や必要な単位（cm³など）まで正確に書き切っているか',
  '6. 図形・一次関数グラフ・空間図形（回転体）の問題でノートにフリーハンド作図を行っているか',
].join('\n');

const CONNECTION_TEST_SCHEMA = {
  type: 'OBJECT',
  properties: {
    status: {
      type: 'STRING',
      enum: ['ok'],
    },
    message: {
      type: 'STRING',
    },
  },
  required: ['status', 'message'],
};

const NOTEBOOK_REVIEW_SCHEMA = {
  type: 'OBJECT',
  properties: {
    verdict: {
      type: 'STRING',
      enum: ['pass', 'needs_polish', 'error_found', 'unreadable'],
    },
    summaryBadge: {
      type: 'STRING',
    },
    lineChecks: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          lineNumber: { type: 'INTEGER' },
          transcribed: { type: 'STRING' },
          isOk: { type: 'BOOLEAN' },
          comment: { type: 'STRING' },
        },
        required: ['lineNumber', 'transcribed', 'isOk', 'comment'],
      },
    },
    checklistAudit: {
      type: 'OBJECT',
      properties: {
        verticalAlignOk: { type: 'BOOLEAN' },
        signAndParenOk: { type: 'BOOLEAN' },
        reductionOk: { type: 'BOOLEAN' },
        finalFormAndUnitOk: { type: 'BOOLEAN' },
        diagramDrawnOk: { type: 'BOOLEAN' },
      },
      required: [
        'verticalAlignOk',
        'signAndParenOk',
        'reductionOk',
        'finalFormAndUnitOk',
        'diagramDrawnOk',
      ],
    },
    detectedBugIds: {
      type: 'ARRAY',
      items: {
        type: 'STRING',
        enum: ['b1', 'b2', 'b3', 'b4', 'b5'],
      },
    },
    goodPoint: {
      type: 'STRING',
    },
    improvementLines: {
      type: 'ARRAY',
      items: {
        type: 'STRING',
      },
    },
  },
  required: [
    'verdict',
    'summaryBadge',
    'lineChecks',
    'checklistAudit',
    'detectedBugIds',
    'goodPoint',
    'improvementLines',
  ],
};

const PROBLEM_BATCH_SCHEMA = {
  type: 'OBJECT',
  properties: {
    problems: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          kind: {
            type: 'STRING',
            enum: ['equation_x', 'number', 'linear_expr', 'pi_volume', 'pair_xy'],
          },
          title: { type: 'STRING' },
          promptText: { type: 'STRING' },
          promptLatex: { type: 'STRING' },
          keyPoint: { type: 'STRING' },
          targetBugIds: {
            type: 'ARRAY',
            items: {
              type: 'STRING',
              enum: ['b1', 'b2', 'b3', 'b4', 'b5'],
            },
          },
          expectedSpec: {
            type: 'OBJECT',
            properties: {
              num: { type: 'INTEGER' },
              den: { type: 'INTEGER' },
              unit: { type: 'STRING' },
              xNum: { type: 'INTEGER' },
              xDen: { type: 'INTEGER' },
              yNum: { type: 'INTEGER' },
              yDen: { type: 'INTEGER' },
              slopeNum: { type: 'INTEGER' },
              slopeDen: { type: 'INTEGER' },
              interceptNum: { type: 'INTEGER' },
              interceptDen: { type: 'INTEGER' },
              coeffNum: { type: 'INTEGER' },
              coeffDen: { type: 'INTEGER' },
              isCone: { type: 'BOOLEAN' },
            },
            required: [
              'num',
              'den',
              'unit',
              'xNum',
              'xDen',
              'yNum',
              'yDen',
              'slopeNum',
              'slopeDen',
              'interceptNum',
              'interceptDen',
              'coeffNum',
              'coeffDen',
              'isCone',
            ],
          },
          checklistItems: {
            type: 'ARRAY',
            items: { type: 'STRING' },
          },
          solutionSteps: {
            type: 'ARRAY',
            items: { type: 'STRING' },
          },
        },
        required: [
          'kind',
          'title',
          'promptText',
          'promptLatex',
          'keyPoint',
          'targetBugIds',
          'expectedSpec',
          'checklistItems',
          'solutionSteps',
        ],
      },
    },
  },
  required: ['problems'],
};

function clampStage(stage) {
  const num = Math.round(Number(stage) || 1);
  return Math.min(5, Math.max(1, num));
}

function getAiCacheKey(stage) {
  return `ai_stage_${clampStage(stage)}_v1`;
}

function sanitizeTextWithoutSecrets(text, apiKey = '') {
  let result = String(text || '');
  if (apiKey && typeof apiKey === 'string' && apiKey.trim().length > 0) {
    result = result.split(apiKey.trim()).join('[REDACTED]');
  }
  result = result.replace(/AIza[0-9A-Za-z_-]{12,}/g, '[REDACTED]');
  return result;
}

function getGeminiConfig(apiKeyOverride = null) {
  const state = getState();
  const settings = state?.settings || {};

  const overrideTrimmed =
    typeof apiKeyOverride === 'string' ? apiKeyOverride.trim() : '';
  const savedTrimmed =
    typeof settings.geminiApiKey === 'string' ? settings.geminiApiKey.trim() : '';

  const apiKey = overrideTrimmed.length > 0 ? overrideTrimmed : savedTrimmed;
  const preferredModel =
    typeof settings.preferredModel === 'string' && settings.preferredModel.trim().length > 0
      ? settings.preferredModel.trim()
      : DEFAULT_PREFERRED_MODEL;
  const fallbackModel =
    typeof settings.fallbackModel === 'string' && settings.fallbackModel.trim().length > 0
      ? settings.fallbackModel.trim()
      : DEFAULT_FALLBACK_MODEL;

  return {
    apiKey,
    preferredModel,
    fallbackModel,
  };
}

function stripJsonCodeFence(rawText) {
  const trimmed = String(rawText || '').trim();
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenceMatch) {
    return fenceMatch[1].trim();
  }
  return trimmed;
}

function parseGeminiJsonText(rawText) {
  const cleaned = stripJsonCodeFence(rawText);
  try {
    return JSON.parse(cleaned);
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
    }
    throw new Error('JSON parse failed');
  }
}

async function requestSingleModel({
  model,
  apiKey,
  systemInstruction,
  userParts,
  responseSchema,
  temperature,
  maxOutputTokens,
}) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort();
  }, REQUEST_TIMEOUT_MS);

  const endpoint = `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent`;

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemInstruction }],
        },
        contents: [
          {
            role: 'user',
            parts: userParts,
          },
        ],
        generationConfig: {
          temperature,
          maxOutputTokens,
          responseMimeType: 'application/json',
          responseSchema,
        },
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const status = response.status;
      let serverDetail = '';
      try {
        const errPayload = await response.json();
        serverDetail = sanitizeTextWithoutSecrets(
          errPayload?.error?.message || errPayload?.error?.status || '',
          apiKey
        );
      } catch {
        serverDetail = '';
      }

      if (status === 401 || status === 403) {
        return {
          ok: false,
          retryable: false,
          errorCode: `HTTP_${status}`,
          errorMessage:
            'APIキーが無効、または権限がありません。設定画面でキーを確認してください。',
        };
      }

      if (status === 400) {
        const isInvalidKey = /api[_ ]?key|key not valid|invalid_argument/i.test(
          serverDetail
        );
        return {
          ok: false,
          retryable: false,
          errorCode: 'HTTP_400',
          errorMessage: isInvalidKey
            ? 'APIキーが無効、またはリクエスト設定に誤りがあります。設定画面でキーを確認してください。'
            : 'リクエスト形式エラー（HTTP 400）が発生しました。入力内容またはAPI設定を確認してください。',
        };
      }

      if (status === 429 || (status >= 500 && status <= 599)) {
        const message =
          status === 429
            ? 'API利用上限（レート制限: HTTP 429）に達しました。しばらく待ってから再試行してください。'
            : `Geminiサーバーが一時的に混雑または応答不能です（HTTP ${status}）。時間をおいて再試行してください。`;
        return {
          ok: false,
          retryable: true,
          errorCode: `HTTP_${status}`,
          errorMessage: message,
        };
      }

      return {
        ok: false,
        retryable: false,
        errorCode: `HTTP_${status}`,
        errorMessage: `Gemini APIエラーが発生しました（HTTP ${status}）。設定画面のモデル・キー設定を確認してください。`,
      };
    }

    const payload = await response.json();
    const parts = payload?.candidates?.[0]?.content?.parts;
    const rawText = Array.isArray(parts)
      ? parts
          .map((part) => (typeof part?.text === 'string' ? part.text : ''))
          .join('\n')
          .trim()
      : '';

    if (!rawText) {
      return {
        ok: false,
        retryable: false,
        errorCode: 'EMPTY_CANDIDATE',
        errorMessage:
          'AIから有効な応答テキストを取得できませんでした。別の画像または条件で再試行してください。',
      };
    }

    try {
      const parsed = parseGeminiJsonText(rawText);
      return {
        ok: true,
        data: parsed,
      };
    } catch {
      return {
        ok: false,
        retryable: false,
        errorCode: 'JSON_PARSE_ERROR',
        errorMessage:
          'AI応答のJSON解析に失敗しました。もう一度実行してください。',
      };
    }
  } catch (err) {
    const isAbort =
      err?.name === 'AbortError' ||
      /aborted|timeout/i.test(String(err?.message || ''));

    return {
      ok: false,
      retryable: isAbort,
      errorCode: isAbort ? 'TIMEOUT' : 'NETWORK_ERROR',
      errorMessage: isAbort
        ? 'Gemini APIへの通信がタイムアウトしました（25秒）。通信環境を確認して再試行してください。'
        : 'ネットワーク通信エラーが発生しました。インターネット接続を確認してください。',
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

async function callGeminiJson({
  apiKey,
  preferredModel = DEFAULT_PREFERRED_MODEL,
  fallbackModel = DEFAULT_FALLBACK_MODEL,
  systemInstruction = MATH_COACH_SYSTEM_INSTRUCTION,
  userParts = [],
  responseSchema,
  temperature = 0.2,
  maxOutputTokens = 2048,
}) {
  try {
    const cleanKey = typeof apiKey === 'string' ? apiKey.trim() : '';
    if (!cleanKey) {
      return {
        ok: false,
        errorCode: 'NO_API_KEY',
        errorMessage:
          'Gemini APIキーが未設定です。設定画面でAPIキーを入力・保存してください。',
      };
    }

    const primaryModel =
      typeof preferredModel === 'string' && preferredModel.trim().length > 0
        ? preferredModel.trim()
        : DEFAULT_PREFERRED_MODEL;
    const secondaryModel =
      typeof fallbackModel === 'string' && fallbackModel.trim().length > 0
        ? fallbackModel.trim()
        : '';

    const firstAttempt = await requestSingleModel({
      model: primaryModel,
      apiKey: cleanKey,
      systemInstruction,
      userParts,
      responseSchema,
      temperature,
      maxOutputTokens,
    });

    if (firstAttempt.ok) {
      return {
        ok: true,
        data: firstAttempt.data,
        modelUsed: primaryModel,
        usedFallback: false,
      };
    }

    if (
      firstAttempt.retryable &&
      secondaryModel &&
      secondaryModel !== primaryModel
    ) {
      const fallbackAttempt = await requestSingleModel({
        model: secondaryModel,
        apiKey: cleanKey,
        systemInstruction,
        userParts,
        responseSchema,
        temperature,
        maxOutputTokens,
      });

      if (fallbackAttempt.ok) {
        return {
          ok: true,
          data: fallbackAttempt.data,
          modelUsed: secondaryModel,
          usedFallback: true,
        };
      }

      return {
        ok: false,
        errorCode: fallbackAttempt.errorCode,
        errorMessage: sanitizeTextWithoutSecrets(
          fallbackAttempt.errorMessage,
          cleanKey
        ),
      };
    }

    return {
      ok: false,
      errorCode: firstAttempt.errorCode,
      errorMessage: sanitizeTextWithoutSecrets(
        firstAttempt.errorMessage,
        cleanKey
      ),
    };
  } catch {
    return {
      ok: false,
      errorCode: 'UNEXPECTED_ERROR',
      errorMessage:
        'Gemini通信処理中に予期しないエラーが発生しました。時間をおいて再試行してください。',
    };
  }
}

function getBugDefSummaryLines() {
  const entries = Array.isArray(BUG_DEFINITIONS)
    ? BUG_DEFINITIONS
    : BUG_DEFINITIONS && typeof BUG_DEFINITIONS === 'object'
      ? Object.entries(BUG_DEFINITIONS).map(([id, def]) => ({
          id: def?.id || id,
          ...(def && typeof def === 'object' ? def : { title: String(def) }),
        }))
      : [];

  if (entries.length === 0) {
    return [
      '- b1: 符号ミス（移項・カッコ展開・分数分子の分配）',
      '- b2: 約分忘れ・通分ミス',
      '- b3: 負の数や式の乗除におけるカッコ抜け（×と-の連続など）',
      '- b4: 等号（＝）縦揃え崩れ・1行複数操作による途中式ジャンプ',
      '- b5: 最終形（x = ○ / y = ax + b / 単位）の書き切り漏れ・作図省略',
    ].join('\n');
  }

  return entries
    .map((item) => {
      const id = String(item?.id || '');
      const label = String(item?.title || item?.label || item?.name || id);
      const desc = String(item?.description || item?.detail || '');
      return desc ? `- ${id}: ${label}（${desc}）` : `- ${id}: ${label}`;
    })
    .join('\n');
}

function gcdInt(a, b) {
  let x = Math.abs(Math.trunc(a));
  let y = Math.abs(Math.trunc(b));
  while (y !== 0) {
    const r = x % y;
    x = y;
    y = r;
  }
  return x || 1;
}

function normalizeRational(rawNum, rawDen) {
  if (!Number.isInteger(rawNum) || !Number.isInteger(rawDen) || rawDen === 0) {
    return null;
  }
  if (Math.abs(rawNum) > 1000000 || Math.abs(rawDen) > 100000) {
    return null;
  }
  if (rawNum === 0) {
    return { num: 0, den: 1 };
  }
  const sign = rawDen < 0 ? -1 : 1;
  const num = rawNum * sign;
  const den = Math.abs(rawDen);
  const divisor = gcdInt(num, den);
  return {
    num: num / divisor,
    den: den / divisor,
  };
}

function formatFracDisplay(frac) {
  if (frac.den === 1) {
    return `${frac.num}`;
  }
  return `${frac.num}/${frac.den}`;
}

function formatFracLatex(frac) {
  if (frac.den === 1) {
    return `${frac.num}`;
  }
  if (frac.num < 0) {
    return `-\\frac{${Math.abs(frac.num)}}{${frac.den}}`;
  }
  return `\\frac{${frac.num}}{${frac.den}}`;
}

function buildLinearExprStrings(slope, intercept) {
  if (slope.num === 0) {
    return {
      display: `y = ${formatFracDisplay(intercept)}`,
      latex: `y = ${formatFracLatex(intercept)}`,
    };
  }

  let slopeDisplay = '';
  let slopeLatex = '';

  if (slope.den === 1 && slope.num === 1) {
    slopeDisplay = 'x';
    slopeLatex = 'x';
  } else if (slope.den === 1 && slope.num === -1) {
    slopeDisplay = '-x';
    slopeLatex = '-x';
  } else if (slope.den === 1) {
    slopeDisplay = `${slope.num}x`;
    slopeLatex = `${slope.num}x`;
  } else {
    slopeDisplay = `${slope.num}/${slope.den}x`;
    slopeLatex = `${formatFracLatex(slope)}x`;
  }

  if (intercept.num === 0) {
    return {
      display: `y = ${slopeDisplay}`,
      latex: `y = ${slopeLatex}`,
    };
  }

  const absIntercept = {
    num: Math.abs(intercept.num),
    den: intercept.den,
  };
  const op = intercept.num > 0 ? '+' : '-';

  return {
    display: `y = ${slopeDisplay} ${op} ${formatFracDisplay(absIntercept)}`,
    latex: `y = ${slopeLatex} ${op} ${formatFracLatex(absIntercept)}`,
  };
}

function stripOuterMathDelimiters(latex) {
  let cleaned = String(latex || '').trim();
  if (!cleaned) return '';
  if (cleaned.startsWith('$$') && cleaned.endsWith('$$') && cleaned.length > 4) {
    cleaned = cleaned.slice(2, -2).trim();
  } else if (
    cleaned.startsWith('$') &&
    cleaned.endsWith('$') &&
    cleaned.length > 2 &&
    !cleaned.slice(1, -1).includes('$')
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  } else if (cleaned.startsWith('\\[') && cleaned.endsWith('\\]')) {
    cleaned = cleaned.slice(2, -2).trim();
  } else if (cleaned.startsWith('\\(') && cleaned.endsWith('\\)')) {
    cleaned = cleaned.slice(2, -2).trim();
  }
  return cleaned;
}

function normalizeExpectedAndInputConfig(kind, spec) {
  if (!spec || typeof spec !== 'object') {
    return null;
  }

  if (kind === 'equation_x') {
    const reduced = normalizeRational(spec.num, spec.den);
    if (!reduced) return null;
    const display = `x = ${formatFracDisplay(reduced)}`;
    const latex = `x = ${formatFracLatex(reduced)}`;
    return {
      expected: {
        kind: 'equation_x',
        variable: 'x',
        value: reduced,
        display,
        latex,
      },
      inputConfig: {
        label: '最終解答',
        placeholder: '例: x = -3/2',
        helperText: '「x = ○」の形で最後まで書き切ること（既約分数 a/b または整数）',
        hint: '「x = ○」の形で最後まで書き切ること（既約分数 a/b または整数）',
        unit: '',
        requireEquationPrefix: true,
        requireUnit: false,
      },
    };
  }

  if (kind === 'number') {
    const reduced = normalizeRational(spec.num, spec.den);
    if (!reduced) return null;
    const unit = typeof spec.unit === 'string' ? spec.unit.trim().slice(0, 16) : '';
    const display = `${formatFracDisplay(reduced)}${unit}`;
    const latex = unit
      ? `${formatFracLatex(reduced)}\\text{ ${unit}}`
      : formatFracLatex(reduced);
    const helperText = unit
      ? `約分しきった値に単位（${unit}）を付けて入力`
      : '約分しきった既約分数（a/b）または整数で入力';
    return {
      expected: {
        kind: 'number',
        value: reduced,
        unit,
        display,
        latex,
      },
      inputConfig: {
        label: '最終解答',
        placeholder: unit ? `例: 24${unit}` : '例: -5/6',
        helperText,
        hint: helperText,
        unit,
        requireEquationPrefix: false,
        requireUnit: Boolean(unit),
      },
    };
  }

  if (kind === 'pair_xy') {
    const reducedX = normalizeRational(spec.xNum, spec.xDen);
    const reducedY = normalizeRational(spec.yNum, spec.yDen);
    if (!reducedX || !reducedY) return null;
    const display = `x = ${formatFracDisplay(reducedX)}, y = ${formatFracDisplay(reducedY)}`;
    const latex = `x = ${formatFracLatex(reducedX)},\\; y = ${formatFracLatex(reducedY)}`;
    return {
      expected: {
        kind: 'pair_xy',
        x: reducedX,
        y: reducedY,
        display,
        latex,
      },
      inputConfig: {
        label: '最終解答（x, y）',
        placeholder: '例: x = 2, y = -3',
        helperText: '「x = ○, y = △」の形で両方の解を書き切ること',
        hint: '「x = ○, y = △」の形で両方の解を書き切ること',
        unit: '',
        requireEquationPrefix: false,
        requireUnit: false,
      },
    };
  }

  if (kind === 'linear_expr') {
    const reducedSlope = normalizeRational(spec.slopeNum, spec.slopeDen);
    const reducedIntercept = normalizeRational(spec.interceptNum, spec.interceptDen);
    if (!reducedSlope || !reducedIntercept || reducedSlope.num === 0) {
      return null;
    }
    const { display, latex } = buildLinearExprStrings(
      reducedSlope,
      reducedIntercept
    );
    return {
      expected: {
        kind: 'linear_expr',
        slope: reducedSlope,
        intercept: reducedIntercept,
        display,
        latex,
      },
      inputConfig: {
        label: '一次関数の式',
        placeholder: '例: y = 2x - 3',
        helperText: '「y = ax + b」の形で入力（分数は a/b x + c/d）',
        hint: '「y = ax + b」の形で入力（分数は a/b x + c/d）',
        unit: '',
        requireEquationPrefix: false,
        requireUnit: false,
      },
    };
  }

  if (kind === 'pi_volume') {
    const reducedCoeff = normalizeRational(spec.coeffNum, spec.coeffDen);
    if (!reducedCoeff || reducedCoeff.num <= 0) return null;
    const isCone = Boolean(spec.isCone);
    const coeffDisplay =
      reducedCoeff.num === 1 && reducedCoeff.den === 1
        ? ''
        : formatFracDisplay(reducedCoeff);
    const coeffLatex =
      reducedCoeff.num === 1 && reducedCoeff.den === 1
        ? ''
        : formatFracLatex(reducedCoeff);
    const display = `${coeffDisplay}π cm³`;
    const latex = `${coeffLatex}\\pi\\text{ cm}^3`;
    return {
      expected: {
        kind: 'pi_volume',
        coeff: reducedCoeff,
        unit: 'cm³',
        isCone,
        display,
        latex,
      },
      inputConfig: {
        label: '体積（πと単位つき）',
        placeholder: '例: 36π cm³（36pi cm3 も可）',
        helperText: '円周率 π（pi）と単位 cm³（cm3）まで正確に書き切ること',
        hint: '円周率 π（pi）と単位 cm³（cm3）まで正確に書き切ること',
        unit: 'cm³',
        requireEquationPrefix: false,
        requireUnit: true,
      },
    };
  }

  return null;
}

function normalizeNotebookReview(raw) {
  const verdict = VALID_VERDICTS.has(raw?.verdict)
    ? raw.verdict
    : 'needs_polish';

  const defaultBadgeMap = {
    pass: '途中式・答案形式クリア',
    needs_polish: '記述・形式に改善点あり',
    error_found: '途中式にミスあり',
    unreadable: '画像が不鮮明のため再撮影推奨',
  };

  const summaryBadge =
    typeof raw?.summaryBadge === 'string' && raw.summaryBadge.trim().length > 0
      ? raw.summaryBadge.trim().slice(0, 60)
      : defaultBadgeMap[verdict];

  const lineChecks = Array.isArray(raw?.lineChecks)
    ? raw.lineChecks
        .filter((item) => item && typeof item === 'object')
        .slice(0, 20)
        .map((item, idx) => ({
          lineNumber:
            Number.isInteger(item.lineNumber) && item.lineNumber > 0
              ? item.lineNumber
              : idx + 1,
          transcribed: String(item.transcribed ?? '').trim(),
          isOk: Boolean(item.isOk),
          comment: String(item.comment ?? '').trim() || '確認済み',
        }))
    : [];

  const rawAudit =
    raw?.checklistAudit && typeof raw.checklistAudit === 'object'
      ? raw.checklistAudit
      : {};

  const checklistAudit = {
    verticalAlignOk: Boolean(rawAudit.verticalAlignOk),
    signAndParenOk: Boolean(rawAudit.signAndParenOk),
    reductionOk: Boolean(rawAudit.reductionOk),
    finalFormAndUnitOk: Boolean(rawAudit.finalFormAndUnitOk),
    diagramDrawnOk: Boolean(rawAudit.diagramDrawnOk),
  };

  const detectedBugIds = Array.isArray(raw?.detectedBugIds)
    ? Array.from(
        new Set(
          raw.detectedBugIds
            .map((id) => String(id || '').trim())
            .filter((id) => VALID_BUG_IDS.has(id))
        )
      )
    : [];

  const goodPoint =
    typeof raw?.goodPoint === 'string' && raw.goodPoint.trim().length > 0
      ? raw.goodPoint.trim()
      : 'ノートの途中式を撮影し、客観的な添削確認に取り組めています。';

  const improvementLines = Array.isArray(raw?.improvementLines)
    ? raw.improvementLines
        .map((line) => String(line ?? '').trim())
        .filter((line) => line.length > 0)
        .slice(0, 3)
    : [];

  return {
    verdict,
    summaryBadge,
    lineChecks,
    checklistAudit,
    detectedBugIds,
    goodPoint,
    improvementLines,
  };
}

export function hasGeminiApiKey() {
  const { apiKey } = getGeminiConfig();
  return typeof apiKey === 'string' && apiKey.trim().length > 0;
}

export async function prepareImageForGemini(
  file,
  { maxEdge = 1280, quality = 0.82 } = {}
) {
  const friendlyError =
    '画像を読み込めませんでした。カメラ撮影またはJPEG/PNG形式の写真をお試しください。';

  if (
    !file ||
    typeof file !== 'object' ||
    typeof file.size !== 'number' ||
    file.size <= 0
  ) {
    return {
      ok: false,
      errorMessage: friendlyError,
    };
  }

  let objectUrl = '';
  try {
    objectUrl = URL.createObjectURL(file);

    const img = await new Promise((resolve, reject) => {
      const imageEl = new Image();
      imageEl.onload = () => resolve(imageEl);
      imageEl.onerror = () => reject(new Error('Image decode failed'));
      imageEl.src = objectUrl;
    });

    const srcWidth = Number(img.naturalWidth || img.width || 0);
    const srcHeight = Number(img.naturalHeight || img.height || 0);

    if (srcWidth <= 0 || srcHeight <= 0) {
      return {
        ok: false,
        errorMessage: friendlyError,
      };
    }

    const safeMaxEdge = Math.max(320, Math.min(2560, Number(maxEdge) || 1280));
    const safeQuality = Math.max(0.4, Math.min(0.95, Number(quality) || 0.82));
    const longestEdge = Math.max(srcWidth, srcHeight);
    const scale = longestEdge > safeMaxEdge ? safeMaxEdge / longestEdge : 1;

    const width = Math.max(1, Math.round(srcWidth * scale));
    const height = Math.max(1, Math.round(srcHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return {
        ok: false,
        errorMessage: friendlyError,
      };
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const dataUrl = canvas.toDataURL('image/jpeg', safeQuality);
    canvas.width = 0;
    canvas.height = 0;

    const prefix = 'data:image/jpeg;base64,';
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith(prefix)) {
      return {
        ok: false,
        errorMessage: friendlyError,
      };
    }

    const base64Data = dataUrl.slice(prefix.length);
    if (!base64Data) {
      return {
        ok: false,
        errorMessage: friendlyError,
      };
    }

    const padding = base64Data.endsWith('==')
      ? 2
      : base64Data.endsWith('=')
        ? 1
        : 0;
    const byteLength = Math.max(
      0,
      Math.floor((base64Data.length * 3) / 4) - padding
    );

    return {
      ok: true,
      mimeType: 'image/jpeg',
      base64Data,
      width,
      height,
      byteLength,
      dataUrl,
    };
  } catch {
    return {
      ok: false,
      errorMessage: friendlyError,
    };
  } finally {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

export async function testGeminiConnection(apiKeyOverride = null) {
  const { apiKey, preferredModel, fallbackModel } =
    getGeminiConfig(apiKeyOverride);

  if (!apiKey) {
    return {
      ok: false,
      errorCode: 'NO_API_KEY',
      errorMessage:
        'APIキーが未入力です。Gemini APIキーを入力するか保存してからテストしてください。',
    };
  }

  const res = await callGeminiJson({
    apiKey,
    preferredModel,
    fallbackModel,
    systemInstruction:
      'あなたは疎通確認用のアシスタントです。指定されたJSONスキーマに従い簡潔に応答してください。',
    userParts: [
      {
        text: '疎通確認テストです。statusに"ok"、messageに12文字以内の短い日本語（「接続確認OK」など）を返してください。',
      },
    ],
    responseSchema: CONNECTION_TEST_SCHEMA,
    temperature: 0.1,
    maxOutputTokens: 64,
  });

  if (!res.ok) {
    return {
      ok: false,
      errorCode: res.errorCode,
      errorMessage: res.errorMessage,
    };
  }

  const message =
    typeof res.data?.message === 'string' && res.data.message.trim().length > 0
      ? res.data.message.trim()
      : 'Gemini APIとの疎通確認に成功しました。';

  return {
    ok: true,
    modelUsed: res.modelUsed,
    usedFallback: Boolean(res.usedFallback),
    message,
  };
}

export async function reviewNotebookPhoto({
  imageFile,
  preparedImage = null,
  contextType = 'result',
  problem = null,
  userAnswer = '',
  stage = 1,
  noteText = '',
} = {}) {
  const { apiKey, preferredModel, fallbackModel } = getGeminiConfig();
  if (!apiKey) {
    return {
      ok: false,
      errorCode: 'NO_API_KEY',
      errorMessage:
        'Gemini APIキーが未設定です。設定画面からAPIキーを保存してください。',
    };
  }

  let targetImage = null;
  if (
    preparedImage &&
    typeof preparedImage === 'object' &&
    typeof preparedImage.base64Data === 'string' &&
    preparedImage.base64Data.length > 0
  ) {
    targetImage = {
      mimeType: preparedImage.mimeType || 'image/jpeg',
      base64Data: preparedImage.base64Data,
    };
  } else {
    const prepResult = await prepareImageForGemini(imageFile);
    if (!prepResult.ok) {
      return {
        ok: false,
        errorCode: 'IMAGE_PREPARE_FAILED',
        errorMessage: prepResult.errorMessage,
      };
    }
    targetImage = {
      mimeType: prepResult.mimeType,
      base64Data: prepResult.base64Data,
    };
  }

  const safeStage = clampStage(problem?.stage || stage);
  const stageInfo =
    typeof getStageInfo === 'function' ? getStageInfo(safeStage) : null;
  const stageTitle = String(stageInfo?.title || `Stage ${safeStage}`);

  const modeDescription =
    contextType === 'audit'
      ? '【検査モード: audit（25分ワーク演習 Step 3 全問正解報告時の抜き打ちノート監査）】\n市販ワークを解いたノート写真を厳格に監査し、答えの丸写しや途中式省略・符号のごまかし・作図漏れがないかを1行ずつ判定してください。'
      : '【検査モード: result（アプリ出題問題のノート途中式・作図1行ずつ厳格添削）】\n下記出題問題に対する手書きノート写真を1行目から順に読み取り、途中式・符号・約分・カッコ・最終形・作図を厳格に添削してください。';

  const problemLines = [];
  if (problem && typeof problem === 'object') {
    const checklistSummary = Array.isArray(problem.checklistItems)
      ? problem.checklistItems
          .map((item) => String(item?.label || item?.text || item || '').trim())
          .filter(Boolean)
          .join(' / ')
      : '';
    problemLines.push(
      '【出題問題の条件】',
      `- タイトル: ${String(problem.title || '数学問題')}`,
      `- 問題文: ${String(problem.promptText || '')}`,
      `- 数式(LaTeX): ${String(problem.promptLatex || 'なし')}`,
      `- 模範正解: ${String(problem.expected?.display || problem.expected?.latex || '')}`,
      `- 重点急所・チェック観点: ${String(problem.keyPoint || checklistSummary || '1行1操作・符号・約分・最終形書き切り')}`
    );
  } else {
    problemLines.push(
      '【出題問題の条件】',
      '- 市販ワーク演習ノート（写真内の問題番号・元の式・図形条件を読み取って監査すること）'
    );
  }

  const promptBody = [
    modeDescription,
    `【現在ステージ】Stage ${safeStage}: ${stageTitle}`,
    ...problemLines,
    `【ユーザーの入力解答】${String(userAnswer || '（未入力・ノート写真参照）')}`,
    `【補足メモ】${String(noteText || 'なし')}`,
    '【5大バグコード定義（detectedBugIdsには該当するもののみ配列で指定）】',
    getBugDefSummaryLines(),
    '【判定基準】',
    '- 画像がぼやけて式が判読不能な場合は verdict を "unreadable" とすること。',
    '- 計算・符号・約分・最終値に誤りがある場合は verdict を "error_found" とすること。',
    '- 答えは合っていても、途中式ジャンプ・＝縦揃え崩れ・×と-のカッコ抜け・x=や単位の書き切り不足・必要な作図省略がある場合は甘やかさず verdict を "needs_polish" とすること。',
    '- 途中式・形式・最終解答すべて減点要素がない場合のみ verdict を "pass" とすること。',
    '- diagramDrawnOk は、作図不要な純粋計算問題であれば true、図形・グラフ・回転体問題で作図が確認できない場合は false とすること。',
    '- goodPoint は事実ベースのできた点・成長点を1文で記述し、improvementLines は具体的な改善アクションを最大3行以内で記述すること。',
  ].join('\n');

  const res = await callGeminiJson({
    apiKey,
    preferredModel,
    fallbackModel,
    systemInstruction: MATH_COACH_SYSTEM_INSTRUCTION,
    userParts: [
      { text: promptBody },
      {
        inlineData: {
          mimeType: targetImage.mimeType,
          data: targetImage.base64Data,
        },
      },
    ],
    responseSchema: NOTEBOOK_REVIEW_SCHEMA,
    temperature: 0.15,
    maxOutputTokens: 2048,
  });

  if (!res.ok) {
    return {
      ok: false,
      errorCode: res.errorCode,
      errorMessage: res.errorMessage,
    };
  }

  const normalizedReview = normalizeNotebookReview(res.data);

  return {
    ok: true,
    review: normalizedReview,
    modelUsed: res.modelUsed,
    usedFallback: Boolean(res.usedFallback),
  };
}

export function getCachedAiProblems(stage) {
  const safeStage = clampStage(stage);
  const cacheKey = getAiCacheKey(safeStage);

  const cachedRaw = getProblemCache(cacheKey);
  const items = Array.isArray(cachedRaw)
    ? cachedRaw
    : Array.isArray(cachedRaw?.items)
      ? cachedRaw.items
      : Array.isArray(cachedRaw?.problems)
        ? cachedRaw.problems
        : [];

  if (items.length === 0) {
    return null;
  }

  const state = getState();
  const cacheMeta = state?.math?.problemCache?.[cacheKey];
  const rawUpdatedAt =
    cacheMeta?.updatedAt ??
    cacheMeta?.savedAt ??
    cacheMeta?.timestamp ??
    cachedRaw?.updatedAt;

  if (rawUpdatedAt === undefined || rawUpdatedAt === null) {
    return null;
  }

  let updatedMs = NaN;
  if (typeof rawUpdatedAt === 'number' && Number.isFinite(rawUpdatedAt)) {
    updatedMs = rawUpdatedAt;
  } else if (typeof rawUpdatedAt === 'string' && rawUpdatedAt.trim().length > 0) {
    const trimmed = rawUpdatedAt.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      const [y, m, d] = trimmed.split('-').map(Number);
      updatedMs = new Date(y, m - 1, d, 0, 0, 0, 0).getTime();
    } else {
      updatedMs = Date.parse(trimmed);
    }
  }

  if (!Number.isFinite(updatedMs)) {
    return null;
  }

  const ageMs = Date.now() - updatedMs;
  if (ageMs > AI_CACHE_TTL_MS || ageMs < -MAX_FUTURE_CLOCK_SKEW_MS) {
    return null;
  }

  return {
    items,
    updatedAt: rawUpdatedAt,
  };
}

export function clearCachedAiProblems(stage) {
  saveProblemCache(getAiCacheKey(stage), []);
}

function summarizeWeaknessesForPrompt(weaknesses) {
  const list = Array.isArray(weaknesses)
    ? weaknesses
    : weaknesses && typeof weaknesses === 'object'
      ? Object.entries(weaknesses).map(([id, val]) => ({
          id: val?.id || id,
          ...(val && typeof val === 'object' ? val : { mastery: Number(val) || 0 }),
        }))
      : [];

  if (list.length === 0) {
    return '特記事項なし（5大バグ全般をバランスよく警戒）';
  }

  const sorted = [...list].sort(
    (a, b) => (Number(a?.mastery) || 0) - (Number(b?.mastery) || 0)
  );

  return sorted
    .slice(0, 5)
    .map((w) => {
      const id = String(w?.id || '');
      const label = String(w?.title || w?.label || w?.topic || w?.name || id);
      const mastery = Number.isFinite(Number(w?.mastery))
        ? `${Number(w.mastery)}`
        : '未計測';
      return `- ${id ? `[${id}] ` : ''}${label}（習熟度: ${mastery}）`;
    })
    .join('\n');
}

function getStageKindGuidance(stage) {
  switch (stage) {
    case 1:
      return 'Stage 1（中1土台・正負の数・文字式・一次方程式・分数方程式）: 主に kind="equation_x" または kind="number" を使用。負の符号・カッコ展開・分母はらい（分子へのカッコ付け）を重点出題。';
    case 2:
      return 'Stage 2（中2式の計算・多項式・単項式の乗除・式の値・等式変形）: 主に kind="number"（式の値・係数計算）または kind="equation_x" を使用。分数多項式の減法（分子全体の符号反転）や乗除の逆数・約分を重点出題。';
    case 3:
      return 'Stage 3（連立方程式・加減法・代入法・分数係数・文章題）: 主に kind="pair_xy" を使用。係数を揃える際の符号処理・分数や小数の整理・立式条件を重点出題。';
    case 4:
      return 'Stage 4（一次関数・変化の割合・直線の式・2直線の交点・座標平面図形）: 直線の式を求める問題は kind="linear_expr"（傾きa≠0必須）、交点座標は kind="pair_xy"、面積や座標値は kind="number" を使用。座標条件は必ず文章で明示し、ノートへのグラフ作図を促すこと。';
    case 5:
      return 'Stage 5（平面図形の角・平行線と多角形・空間図形・柱体/錐体/回転体の体積）: 角度や面積・長さは kind="number"（unitに"°"や"cm²"等）、円柱・円錐・回転体の体積は kind="pi_volume" を使用。図形の頂点・平行関係・長さ・回転軸はアスキーアートを使わず文章で完全に明示すること。';
    default:
      return '現在ステージの単元に適した kind を選択すること。';
  }
}

export async function generateAndCacheProblemBatch({
  stage = 1,
  weaknesses = [],
  weaknessMemo = '',
  count = 4,
  forceRefresh = false,
} = {}) {
  const safeStage = clampStage(stage);
  const safeCount = Math.min(8, Math.max(1, Math.round(Number(count) || 4)));
  const cacheKey = getAiCacheKey(safeStage);

  if (forceRefresh === false) {
    const cached = getCachedAiProblems(safeStage);
    if (cached && Array.isArray(cached.items) && cached.items.length > 0) {
      return {
        ok: true,
        problems: cached.items,
        fromCache: true,
        modelUsed: 'cache',
      };
    }
  }

  const { apiKey, preferredModel, fallbackModel } = getGeminiConfig();
  if (!apiKey) {
    return {
      ok: false,
      errorCode: 'NO_API_KEY',
      errorMessage:
        'Gemini APIキーが未設定のためローカル問題エンジンを使用します。',
    };
  }

  const state = getState();
  const effectiveWeaknesses =
    Array.isArray(weaknesses) && weaknesses.length > 0
      ? weaknesses
      : state?.math?.weaknesses || [];
  const effectiveMemo =
    typeof weaknessMemo === 'string' && weaknessMemo.trim().length > 0
      ? weaknessMemo.trim()
      : String(state?.math?.weaknessMemo || '').trim();

  const stageInfo =
    typeof getStageInfo === 'function' ? getStageInfo(safeStage) : null;
  const stageTitle = String(stageInfo?.title || `Stage ${safeStage}`);
  const stageDesc = String(
    stageInfo?.description || stageInfo?.subtitle || stageInfo?.workbookScope || ''
  );

  const generationPrompt = [
    `中学2年生（公立上位〜中堅校志望）向けの実戦演習問題を ${safeCount} 問、一括生成してください。`,
    `【対象ステージ】Stage ${safeStage}: ${stageTitle}`,
    stageDesc ? `【ステージ詳細】${stageDesc}` : '',
    `【出題形式ガイド】${getStageKindGuidance(safeStage)}`,
    '【生徒の弱点バグ状況】',
    summarizeWeaknessesForPrompt(effectiveWeaknesses),
    `【生徒の弱点・学習メモ】${effectiveMemo || '特になし'}`,
    '【5大バグ定義】',
    getBugDefSummaryLines(),
    '【厳守ルール（採点エンジン互換のため絶対厳守）】',
    '1. アスキーアート（AAによる図形表現）は絶対に含めないこと。座標・角度・辺の長さ・平行条件・回転軸条件はすべて promptText の日本語文章で曖昧さなく明示すること。',
    '2. promptText および solutionSteps 内の数式は $...$ で囲むこと。promptLatex にはメインの数式のみを純粋なLaTeX（前後に $ を付けない）で入れ、文章問題等で独立式が不要なら空文字 "" にすること。',
    '3. kind は "equation_x" | "number" | "linear_expr" | "pi_volume" | "pair_xy" の5種のみ使用し、expectedSpec には必ず厳密な整数（分母 den / xDen / yDen / slopeDen / interceptDen / coeffDen は絶対に 0 にしないこと。未使用フィールドの分子は 0、分母は 1、unit は ""、isCone は false）を設定すること：',
    '   - kind="equation_x": xについての方程式。解 x = num / den を num, den に設定。',
    '   - kind="number": 数値・式の値・角度・面積など。値 num / den と単位 unit（無単位なら ""、角度なら "°"、面積なら "cm²" 等）を設定。',
    '   - kind="pair_xy": x, y の連立方程式や交点座標。x = xNum / xDen, y = yNum / yDen を設定。',
    '   - kind="linear_expr": 一次関数 y = ax + b（傾き a ≠ 0 必須、slopeNum ≠ 0）。傾き a = slopeNum / slopeDen, 切片 b = interceptNum / interceptDen を設定。',
    '   - kind="pi_volume": 円周率 π を含む体積（単位 cm³ 固定）。体積 = (coeffNum / coeffDen)π cm³（coeffNum > 0）と、錐体・円錐系かどうか isCone を設定。',
    '4. 問題文と solutionSteps の計算結果が expectedSpec の有理数値と100%一致するよう検算すること。',
    '5. checklistItems にはその問題で減点を防ぐ具体的チェック項目を3件前後、solutionSteps には1行1操作の模範途中式を3〜5ステップで記述すること。',
  ]
    .filter(Boolean)
    .join('\n');

  const res = await callGeminiJson({
    apiKey,
    preferredModel,
    fallbackModel,
    systemInstruction: MATH_COACH_SYSTEM_INSTRUCTION,
    userParts: [{ text: generationPrompt }],
    responseSchema: PROBLEM_BATCH_SCHEMA,
    temperature: 0.35,
    maxOutputTokens: 4096,
  });

  if (!res.ok) {
    return {
      ok: false,
      errorCode: res.errorCode,
      errorMessage: res.errorMessage,
    };
  }

  const rawProblems = Array.isArray(res.data?.problems) ? res.data.problems : [];
  const batchStamp = Date.now().toString(36);
  const normalizedProblems = [];

  rawProblems.forEach((raw, idx) => {
    if (!raw || typeof raw !== 'object') return;

    const kind = String(raw.kind || '').trim();
    if (!VALID_PROBLEM_KINDS.has(kind)) return;

    const title = String(raw.title || '').trim();
    const promptText = String(raw.promptText || '').trim();
    if (!title || !promptText) return;

    const normalizedSpec = normalizeExpectedAndInputConfig(
      kind,
      raw.expectedSpec
    );
    if (!normalizedSpec) return;

    const problemId = `ai_s${safeStage}_${batchStamp}_${idx + 1}`;
    const patternId = `ai_pat_s${safeStage}_${batchStamp}_${idx + 1}`;

    const rawCheckItems = Array.isArray(raw.checklistItems)
      ? raw.checklistItems
          .map((item) => String(item ?? '').trim())
          .filter((item) => item.length > 0)
          .slice(0, 5)
      : [];

    const rawSteps = Array.isArray(raw.solutionSteps)
      ? raw.solutionSteps
          .map((step) => String(step ?? '').trim())
          .filter((step) => step.length > 0)
          .slice(0, 8)
      : [];

    if (rawCheckItems.length === 0 || rawSteps.length === 0) return;

    const checklistItems = rawCheckItems.map((label, cIdx) => ({
      id: `${problemId}_chk_${cIdx + 1}`,
      label,
      text: label,
      required: true,
    }));

    const targetBugIds = Array.isArray(raw.targetBugIds)
      ? Array.from(
          new Set(
            raw.targetBugIds
              .map((id) => String(id || '').trim())
              .filter((id) => VALID_BUG_IDS.has(id))
          )
        )
      : [];

    const promptLatex = stripOuterMathDelimiters(raw.promptLatex);
    const keyPoint =
      typeof raw.keyPoint === 'string' && raw.keyPoint.trim().length > 0
        ? raw.keyPoint.trim()
        : rawCheckItems[0];

    normalizedProblems.push({
      id: problemId,
      patternId,
      source: 'gemini',
      stage: safeStage,
      kind,
      category: stageTitle,
      title,
      promptText,
      promptLatex,
      keyPoint,
      targetBugIds,
      bugIds: targetBugIds,
      inputConfig: normalizedSpec.inputConfig,
      expected: normalizedSpec.expected,
      checklistItems,
      solutionSteps: rawSteps,
    });
  });

  if (normalizedProblems.length === 0) {
    return {
      ok: false,
      errorCode: 'INVALID_BATCH',
      errorMessage:
        'AI問題の検証に失敗したため、ローカル生成問題へ切り替えます。',
    };
  }

  saveProblemCache(cacheKey, normalizedProblems);

  return {
    ok: true,
    problems: normalizedProblems,
    fromCache: false,
    modelUsed: res.modelUsed,
    usedFallback: Boolean(res.usedFallback),
  };
}
