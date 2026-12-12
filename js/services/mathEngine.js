/**
 * 中2数学 適応型問題生成・厳格採点・KaTeX安全描画・学習スケジュール推奨エンジン
 * （完全ローカル実行・API消費ゼロ）
 */

export const STAGE_WORKBOOK_SCOPES = {
  1: '臨海テキストまたは学校ワークの「分数・小数を含む一次方程式」',
  2: '臨海テキストまたは学校ワークの「一次方程式・連立方程式の文章題／式の利用」',
  3: '臨海テキストまたは学校ワークの「一次関数の式・変化の割合・グラフと図形」',
  4: '臨海テキストまたは学校ワークの「空間図形（回転体の体積）・データの活用」',
  5: '臨海テキスト・過去模試の「中2総まとめ複合演習（方程式・一次関数・空間図形）」'
};

export const MATH_STAGES = [
  {
    stage: 1,
    title: 'Stage 1：一次方程式の完全定着',
    shortTitle: '一次方程式の完全定着',
    subtitle: '移項・カッコ前のマイナス分配・分数係数・小数を x = ○ まで書き切る',
    targetBugs: ['b1', 'b2'],
    workbookGuide: STAGE_WORKBOOK_SCOPES[1],
    goal: '1行ずつ「＝」を縦に揃え、移項・分数係数・小数を含む計算を最後の x = ○ までミスなく解き切る',
    passRule: '3セッション連続クリーン合格で昇格テスト解放 → 昇格テスト3問連続完全正解でStage 2へ昇格'
  },
  {
    stage: 2,
    title: 'Stage 2：方程式の文章題・式の利用',
    shortTitle: '文章題・式の利用',
    subtitle: 'まず日本語で「何を文字で置くか」「何と何が＝か」を分解してから立式する',
    targetBugs: ['b3', 'b1', 'b2'],
    workbookGuide: STAGE_WORKBOOK_SCOPES[2],
    goal: 'いきなり式を作らず、まず「何を x, y と置くか」「何と何が＝になるか」を言語化してから立式・完答する',
    passRule: '日本語分解ステップ＋単位・変数名の完全記述で3回連続クリーン合格 → 昇格テスト突破'
  },
  {
    stage: 3,
    title: 'Stage 3：一次関数（式・グラフと図形）',
    shortTitle: '一次関数・面積融合',
    subtitle: '前半：負の傾きの増加量と直線の式 ／ 後半：ノート作図による座標・面積・動点',
    targetBugs: ['b4', 'b2', 'b1'],
    workbookGuide: STAGE_WORKBOOK_SCOPES[3],
    goal: '負の傾きでの変化の割合の符号ミスをゼロにし、ノートに座標・長さを書き込んで面積・動点問題を解き切る',
    passRule: 'y = ax + b の厳格記述・ノート作図チェックを含め3回連続クリーン合格 → 昇格テスト突破'
  },
  {
    stage: 4,
    title: 'Stage 4：空間図形・データ（回転体の体積）',
    shortTitle: '空間図形・回転体',
    subtitle: '回転軸・見取り図・半径・高さを紙に描いてから円柱・円錐・複合回転体を求める',
    targetBugs: ['b5', 'b1'],
    workbookGuide: STAGE_WORKBOOK_SCOPES[4],
    goal: '頭の中だけで処理せず、必ずノートに回転軸・断面・半径・高さを描いて π と cm³ まで正確に求める',
    passRule: 'ノート作図＋円錐の1/3・π・単位 cm³ の完全記述で3回連続クリーン合格 → 昇格テスト突破'
  },
  {
    stage: 5,
    title: 'Stage 5：春休み総仕上げ（全単元ランダム複合）',
    shortTitle: '総仕上げ複合演習',
    subtitle: 'Stage 1〜4 の弱点バグを優先ターゲットにした実戦ランダム複合テスト',
    targetBugs: ['b1', 'b2', 'b3', 'b4', 'b5'],
    workbookGuide: STAGE_WORKBOOK_SCOPES[5],
    goal: '一次方程式・文章題・一次関数グラフ面積・回転体の体積がランダムに出ても初見で完答できる状態にする',
    passRule: '異なる3単元から出題される総仕上げテストで3問連続完全正解を達成する'
  }
];

export const BUG_DEFINITIONS = {
  b1: {
    id: 'b1',
    shortName: '途中打ち切りバグ',
    label: '【途中打ち切りバグ】最後の x = ○・単位書き切り忘れ',
    stage: 1,
    tip: '最後の1行で必ず問題文を読み返し、「x = ○」「y = ax + b」「単位（人・cm²・cm³）」まで書き切ってからペンを置く'
  },
  b2: {
    id: 'b2',
    shortName: '符号反転バグ',
    label: '【符号反転バグ】移項・マイナス分配・負の傾きの増加量',
    stage: 1,
    tip: 'カッコ前のマイナスや分子の引き算は2項目以降の符号反転に印をつけ、× と負の数が並ぶときは必ず × (-3) のようにカッコをつける'
  },
  b3: {
    id: 'b3',
    shortName: '立式フリーズ',
    label: '【立式フリーズ】式の利用・方程式文章題の日本語分解',
    stage: 2,
    tip: 'いきなり数式を書かず、①何を文字で置くか ②何と何が等しいかを1行の日本語メモにしてから式に翻訳する'
  },
  b4: {
    id: 'b4',
    shortName: 'グラフと図形の白紙',
    label: '【グラフと図形の白紙】一次関数の座標・面積・動点',
    stage: 3,
    tip: 'フリーハンドで軸と直線をノートに描き、切片・交点の座標と底辺・高さの長さを図に直接書き込む'
  },
  b5: {
    id: 'b5',
    shortName: '立体イメージ不足',
    label: '【立体イメージ不足】回転体の体積（見取り図・断面図作図）',
    stage: 4,
    tip: '回転軸を縦線で描き、線対称に折り返した見取り図に「底面の半径 r」「高さ h」「円錐なら ×1/3」を書き込んでから計算する'
  }
};

const WEEKDAY_NAMES_JA = ['日曜', '月曜', '火曜', '水曜', '木曜', '金曜', '土曜'];

/**
 * XSS防止用HTMLエスケープ
 * @param {unknown} str
 * @returns {string}
 */
function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Stage 1〜5 の定義オブジェクトを返す
 * @param {number} stageNumber
 */
export function getStageInfo(stageNumber) {
  const safeNum = Math.min(5, Math.max(1, Math.round(Number(stageNumber) || 1)));
  return MATH_STAGES.find((s) => s.stage === safeNum) || MATH_STAGES[0];
}

/**
 * ローカル日付（月・曜日）から本日の推奨学習モード（5min / 25min）を算出する
 * @param {Date} [date=new Date()]
 */
export function getRecommendedSchedule(date = new Date()) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  const month = d.getMonth() + 1;
  const dayOfWeek = d.getDay();
  const dayLabel = WEEKDAY_NAMES_JA[dayOfWeek];

  if (month === 12) {
    const isSundayAdjust = dayOfWeek === 0;
    const recommendedMode = isSundayAdjust ? '5min' : '25min';
    return {
      recommendedMode,
      isBoostPeriod: true,
      periodLabel: '12月ブースト期',
      dayLabel,
      badgeText: isSundayAdjust
        ? '12月ブースト期・日曜5分調整日'
        : '12月ブースト期・25分演習推奨日',
      reason: isSundayAdjust
        ? '12月ブースト期（週5〜6日で25分推奨・忙しい日は5分で継続OK）：日曜は5分モードでリズム維持、余裕があれば25分モードも選択できます。'
        : '12月ブースト期（週5〜6日で25分推奨・忙しい日は5分で継続OK）：塾の通常授業が休みのため、25分集中演習で弱点Stageを一気に進めるチャンスです。'
    };
  }

  // 通常期：月(1)・火(2)・金(5)は塾（19:00〜22:00）のため5分推奨、水(3)・木(4)・土(6)・日(0)は25分推奨
  const isCramSchoolDay = dayOfWeek === 1 || dayOfWeek === 2 || dayOfWeek === 5;
  const recommendedMode = isCramSchoolDay ? '5min' : '25min';

  return {
    recommendedMode,
    isBoostPeriod: false,
    periodLabel: '通常期スケジュール',
    dayLabel,
    badgeText: isCramSchoolDay ? `${dayLabel}・塾の日（5分維持推奨）` : `${dayLabel}・25分演習推奨日`,
    reason: isCramSchoolDay
      ? `${dayLabel}は塾（19:00〜22:00）がある日のため、負担なく毎日継続できる「5分クイック演習」が推奨です。`
      : `${dayLabel}は塾のない日のため、アプリ診断＋手元ワークを組み合わせた「25分標準演習」が推奨です。`
  };
}

/**
 * KaTeXによる安全な数式HTML描画（trust: false 厳守・未読込時は安全なモノスペース表示へフォールバック）
 * @param {string} latexStr
 * @param {boolean} [displayMode=false]
 * @returns {string}
 */
export function renderMathHtml(latexStr, displayMode = false) {
  if (typeof latexStr !== 'string' || !latexStr.trim()) {
    return '';
  }
  if (
    typeof window !== 'undefined' &&
    window.katex &&
    typeof window.katex.renderToString === 'function'
  ) {
    try {
      return window.katex.renderToString(latexStr, {
        displayMode: Boolean(displayMode),
        throwOnError: false,
        strict: false,
        trust: false
      });
    } catch (err) {
      return `<span class="font-mono">${escapeHtml(latexStr)}</span>`;
    }
  }
  return `<span class="font-mono">${escapeHtml(latexStr)}</span>`;
}

/**
 * テキスト中の $$...$$ と $...$ を検出し、通常文はHTMLエスケープ、数式はKaTeX変換した上で、
 * 強調記法 **...** を安全に <strong> タグへ変換したHTML文字列を返す
 * @param {string} text
 * @returns {string}
 */
export function renderTextWithMath(text) {
  if (typeof text !== 'string' || text.length === 0) {
    return '';
  }

  const tokenRegex = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;
  let resultHtml = '';
  let lastIndex = 0;
  let match = tokenRegex.exec(text);

  while (match !== null) {
    if (match.index > lastIndex) {
      resultHtml += escapeHtml(text.slice(lastIndex, match.index));
    }

    if (match[1] !== undefined) {
      resultHtml += renderMathHtml(match[1].trim(), true);
    } else if (match[2] !== undefined) {
      resultHtml += renderMathHtml(match[2].trim(), false);
    }

    lastIndex = tokenRegex.lastIndex;
    match = tokenRegex.exec(text);
  }

  if (lastIndex < text.length) {
    resultHtml += escapeHtml(text.slice(lastIndex));
  }

  return resultHtml.replace(
    /\*\*([^*\n]+?)\*\*/g,
    '<strong class="font-semibold text-slate-900">$1</strong>'
  );
}

// ============================================================
// 有理数・文字式フォーマット補助関数群（0除算・1x・+-バグ防止）
// ============================================================

function gcd(a, b) {
  let x = Math.abs(Math.trunc(a));
  let y = Math.abs(Math.trunc(b));
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x === 0 ? 1 : x;
}

function makeFrac(num, den = 1) {
  if (den === 0) {
    throw new Error('Denominator cannot be zero');
  }
  if (num === 0) {
    return { num: 0, den: 1 };
  }
  const sign = (num < 0) !== (den < 0) ? -1 : 1;
  const absN = Math.abs(Math.trunc(num));
  const absD = Math.abs(Math.trunc(den));
  const g = gcd(absN, absD);
  return {
    num: sign * (absN / g),
    den: absD / g
  };
}

function fracToLatex(frac) {
  const { num, den } = makeFrac(frac.num, frac.den);
  if (den === 1) return String(num);
  const sign = num < 0 ? '-' : '';
  return `${sign}\\frac{${Math.abs(num)}}{${den}}`;
}

function fracToPlain(frac) {
  const { num, den } = makeFrac(frac.num, frac.den);
  if (den === 1) return String(num);
  return `${num}/${den}`;
}

function formatVarTermLatex(coeffNum, coeffDen, varName, isLeading = true) {
  const { num, den } = makeFrac(coeffNum, coeffDen);
  if (num === 0) return '';
  const isNeg = num < 0;
  const absN = Math.abs(num);

  let mag = '';
  if (den === 1) {
    mag = absN === 1 ? varName : `${absN}${varName}`;
  } else {
    mag = `\\frac{${absN}}{${den}}${varName}`;
  }

  if (isLeading) {
    return isNeg ? `-${mag}` : mag;
  }
  return isNeg ? ` - ${mag}` : ` + ${mag}`;
}

function formatConstTermLatex(num, den = 1, isLeading = false) {
  const f = makeFrac(num, den);
  if (f.num === 0) return isLeading ? '0' : '';
  const isNeg = f.num < 0;
  const absN = Math.abs(f.num);
  const mag = f.den === 1 ? String(absN) : `\\frac{${absN}}{${f.den}}`;

  if (isLeading) {
    return isNeg ? `-${mag}` : mag;
  }
  return isNeg ? ` - ${mag}` : ` + ${mag}`;
}

function formatLinearPolyLatex(aNum, aDen, varName, bNum, bDen = 1) {
  const varPart = formatVarTermLatex(aNum, aDen, varName, true);
  if (!varPart) {
    return formatConstTermLatex(bNum, bDen, true);
  }
  const constPart = formatConstTermLatex(bNum, bDen, false);
  return `${varPart}${constPart}`;
}

function formatLinearPolyPlain(aNum, aDen, varName, bNum, bDen = 1) {
  const a = makeFrac(aNum, aDen);
  const b = makeFrac(bNum, bDen);
  let varStr = '';
  if (a.num !== 0) {
    const sign = a.num < 0 ? '-' : '';
    const absN = Math.abs(a.num);
    if (a.den === 1) {
      varStr = absN === 1 ? `${sign}${varName}` : `${sign}${absN}${varName}`;
    } else {
      varStr = `${sign}${absN}/${a.den}${varName}`;
    }
  }
  if (b.num === 0) {
    return varStr || '0';
  }
  const bSign = b.num < 0 ? ' - ' : ' + ';
  const absB = Math.abs(b.num);
  const bMag = b.den === 1 ? String(absB) : `${absB}/${b.den}`;
  if (!varStr) {
    return b.num < 0 ? `-${bMag}` : bMag;
  }
  return `${varStr}${bSign}${bMag}`;
}

function formatScaledDecimal(intVal, scale) {
  const sign = intVal < 0 ? '-' : '';
  const absVal = Math.abs(intVal);
  if (scale === 10) {
    const whole = Math.floor(absVal / 10);
    const frac = absVal % 10;
    return frac === 0 ? `${sign}${whole}` : `${sign}${whole}.${frac}`;
  }
  if (scale === 100) {
    const whole = Math.floor(absVal / 100);
    const rem = absVal % 100;
    if (rem === 0) return `${sign}${whole}`;
    if (rem % 10 === 0) return `${sign}${whole}.${rem / 10}`;
    return `${sign}${whole}.${String(rem).padStart(2, '0')}`;
  }
  return `${intVal}`;
}

function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function makeUniqueId(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

// ============================================================
// Stage 1〜4 パターン別 逆算問題ジェネレーター（全16パターン）
// ============================================================

function buildS1ParenMinus(stage) {
  const xAns = pickRandom([-6, -5, -4, -3, -2, 2, 3, 4, 5, 6]);
  const a = randInt(4, 8);
  const b = randInt(2, 4);
  const c = randInt(2, 3);
  const d = pickRandom([-5, -4, -3, -2, 2, 3, 4, 5]);
  const f = randInt(1, 4);
  const g = pickRandom([-6, -5, -4, -3, -2, 2, 3, 4, 5, 6]);

  let effA = a;
  if (effA - b * c + f === 0 || Math.abs(effA - b * c + f) === 1) {
    effA += 3;
  }
  const netCoeff = effA - b * c + f;
  const lhsAtX = effA * xAns - b * (c * xAns + d);
  let effD = d;
  let e = lhsAtX + f * xAns + g;
  if (e === 0) {
    effD += 1;
    e = effA * xAns - b * (c * xAns + effD) + f * xAns + g;
  }

  const inner1 = formatLinearPolyLatex(c, 1, 'x', effD, 1);
  const inner2 = formatLinearPolyLatex(f, 1, 'x', g, 1);
  const eqLatex = `${effA}x - ${b}(${inner1}) = ${e} - (${inner2})`;

  const expandedConstL = -b * effD;
  const expandedConstR = -g;
  const rhsTotal = e + expandedConstR - expandedConstL;
  const solFrac = makeFrac(xAns, 1);

  return {
    id: makeUniqueId('s1_paren_minus'),
    stage,
    originStage: 1,
    patternId: 's1_paren_minus',
    title: '一次方程式（カッコ前のマイナス分配と移項）',
    targetBugs: ['b2', 'b1'],
    promptText: '次の一次方程式を解きなさい。ノートに1行1操作で「$=$」を縦に揃え、最後の $x = \\bigcirc$ まで書き切ること。',
    promptLatex: eqLatex,
    requiresNotebookDiagram: false,
    diagramInstruction: '',
    decompositionPrompts: null,
    inputConfig: {
      kind: 'equation_x',
      variable: 'x',
      requireEquationPrefix: true,
      unit: '',
      acceptedUnits: [],
      requireUnit: false,
      placeholder: '例: x = -3',
      inputHint: '必ず「x = ○」の形で入力してください（数値のみは不可）。'
    },
    checklistItems: [
      { id: 'chk_align', label: 'ノートの「＝」を縦に揃えて1行1操作で書いた' },
      { id: 'chk_sign', label: 'カッコ前のマイナスをカッコ内の第2項まで分配した' },
      { id: 'chk_finish', label: '最後の行を「x = ○」の形で書き切った' }
    ],
    expected: {
      kind: 'equation_x',
      variable: 'x',
      value: solFrac,
      display: `x = ${fracToPlain(solFrac)}`,
      latex: `x = ${fracToLatex(solFrac)}`
    },
    solutionSteps: [
      {
        note: 'カッコを外す（カッコ前のマイナスによる符号反転に注意）',
        latex: `${effA}x - ${b * c}x ${formatConstTermLatex(expandedConstL, 1, false)} = ${e} - ${f === 1 ? 'x' : `${f}x`} ${formatConstTermLatex(expandedConstR, 1, false)}`
      },
      {
        note: '$x$ の項を左辺へ、定数項を右辺へ移項してまとめる',
        latex: `${formatVarTermLatex(netCoeff, 1, 'x', true)} = ${rhsTotal}`
      },
      {
        note: '両辺を係数で割り、最後まで $x =$ の形で書き切る',
        latex: `x = ${fracToLatex(solFrac)}`
      }
    ],
    pitfallFocus: 'カッコの前のマイナスを外すとき、カッコ内の後ろの項の符号反転を忘れないこと。'
  };
}

function buildS1NegFracCoeff(stage) {
  const pqPairs = [
    [2, 3],
    [3, 4],
    [2, 5],
    [3, 5],
    [4, 3],
    [5, 6],
    [4, 5]
  ];
  const [p, q] = pickRandom(pqPairs);
  const m = pickRandom([-6, -4, -3, -2, 2, 3, 4, 6]);
  let c = pickRandom([-7, -5, -4, -3, 2, 3, 5, 7]);
  if (m + c === 0) {
    c += 2;
  }
  const d = m + c;
  const solFrac = makeFrac(-m * q, p);

  const eqLatex = `-\\frac{${p}}{${q}}x ${formatConstTermLatex(c, 1, false)} = ${d}`;

  return {
    id: makeUniqueId('s1_neg_frac_coeff'),
    stage,
    originStage: 1,
    patternId: 's1_neg_frac_coeff',
    title: '一次方程式（負の分数係数と逆数の符号処理）',
    targetBugs: ['b2', 'b1'],
    promptText:
      '次の一次方程式を解きなさい。負の逆数を掛けるときは必ずカッコをつけ、約分と最後の $x = \\bigcirc$ まで完結させること。',
    promptLatex: eqLatex,
    requiresNotebookDiagram: false,
    diagramInstruction: '',
    decompositionPrompts: null,
    inputConfig: {
      kind: 'equation_x',
      variable: 'x',
      requireEquationPrefix: true,
      unit: '',
      acceptedUnits: [],
      requireUnit: false,
      placeholder: '例: x = -8/3 または x = 6',
      inputHint: '既約分数または整数で「x = ○」と入力（約分未完了は不正解）。'
    },
    checklistItems: [
      { id: 'chk_trans', label: '定数項の移項で符号を正しく反転させた' },
      { id: 'chk_paren', label: '負の逆数を掛ける式で × (-q/p) のカッコをつけた' },
      { id: 'chk_reduce', label: '約分できるか確認し、「x = ○」まで書き切った' }
    ],
    expected: {
      kind: 'equation_x',
      variable: 'x',
      value: solFrac,
      display: `x = ${fracToPlain(solFrac)}`,
      latex: `x = ${fracToLatex(solFrac)}`
    },
    solutionSteps: [
      {
        note: '定数項を右辺へ移項する',
        latex: `-\\frac{${p}}{${q}}x = ${d} ${formatConstTermLatex(-c, 1, false)} = ${m}`
      },
      {
        note: `両辺に逆数 $\\left(-\\frac{${q}}{${p}}\\right)$ を掛ける（× と - の間にカッコ必須）`,
        latex: `x = ${m < 0 ? `(${m})` : m} \\times \\left(-\\frac{${q}}{${p}}\\right)`
      },
      {
        note: '符号を確定し、約分して答えを書き切る',
        latex: `x = ${fracToLatex(solFrac)}`
      }
    ],
    pitfallFocus: '負の分数係数を払うときは「負の逆数」を掛け、符号と約分の両方を確認すること。'
  };
}

function buildS1FracPolyDiff(stage) {
  const denomSets = [
    [2, 3, 6],
    [3, 4, 12],
    [2, 5, 10],
    [3, 6, 6]
  ];
  const [p, q, lcmVal] = pickRandom(denomSets);
  const m1 = lcmVal / p;
  const m2 = lcmVal / q;

  let a = randInt(1, 3);
  const c = randInt(1, 3);
  if (m1 * a - m2 * c === 0 || Math.abs(m1 * a - m2 * c) > 6) {
    a = a === 1 ? 2 : 1;
  }
  const netA = m1 * a - m2 * c;

  const b = pickRandom([-5, -3, -2, -1, 1, 2, 3, 5]);
  const d = pickRandom([-5, -4, -2, -1, 1, 2, 4, 5]);
  let k = pickRandom([-3, -2, -1, 1, 2, 3]);

  let rhsNumerator = k * lcmVal - m1 * b + m2 * d;
  if (rhsNumerator === 0) {
    k = k > 0 ? k + 1 : k - 1;
    rhsNumerator = k * lcmVal - m1 * b + m2 * d;
  }

  const solFrac = makeFrac(rhsNumerator, netA);
  const num1Latex = formatLinearPolyLatex(a, 1, 'x', b, 1);
  const num2Latex = formatLinearPolyLatex(c, 1, 'x', d, 1);
  const eqLatex = `\\frac{${num1Latex}}{${p}} - \\frac{${num2Latex}}{${q}} = ${k}`;

  return {
    id: makeUniqueId('s1_frac_poly_diff'),
    stage,
    originStage: 1,
    patternId: 's1_frac_poly_diff',
    title: '一次方程式（分子が多項式の分数引き算）',
    targetBugs: ['b2', 'b1'],
    promptText:
      '次の一次方程式を解きなさい。分母を払う際、必ず分子全体にカッコをつけてから展開すること。',
    promptLatex: eqLatex,
    requiresNotebookDiagram: false,
    diagramInstruction: '',
    decompositionPrompts: null,
    inputConfig: {
      kind: 'equation_x',
      variable: 'x',
      requireEquationPrefix: true,
      unit: '',
      acceptedUnits: [],
      requireUnit: false,
      placeholder: '例: x = 7/2 または x = -4',
      inputHint: '既約分数または整数で「x = ○」と入力してください。'
    },
    checklistItems: [
      { id: 'chk_lcm', label: `右辺の整数 ${k} にも最小公倍数 ${lcmVal} を忘れずに掛けた` },
      { id: 'chk_num_paren', label: '引き算の後ろの分子全体にカッコをつけて符号反転した' },
      { id: 'chk_finish', label: '約分を確認し、「x = ○」まで書き切った' }
    ],
    expected: {
      kind: 'equation_x',
      variable: 'x',
      value: solFrac,
      display: `x = ${fracToPlain(solFrac)}`,
      latex: `x = ${fracToLatex(solFrac)}`
    },
    solutionSteps: [
      {
        note: `両辺に最小公倍数 $${lcmVal}$ を掛け、分子にカッコをつける`,
        latex: `${m1}(${num1Latex}) - ${m2}(${num2Latex}) = ${k * lcmVal}`
      },
      {
        note: 'カッコを外して同類項をまとめる（第2項の定数の符号に注意）',
        latex: `${formatVarTermLatex(netA, 1, 'x', true)} ${formatConstTermLatex(m1 * b - m2 * d, 1, false)} = ${k * lcmVal}`
      },
      {
        note: '移項して整理し、既約分数（または整数）で $x =$ を求める',
        latex: `${formatVarTermLatex(netA, 1, 'x', true)} = ${rhsNumerator} \\implies x = ${fracToLatex(solFrac)}`
      }
    ],
    pitfallFocus: '分数前のマイナスは分子全体にかかるため、カッコをつけずに外すと必ず第2項で符号反転バグが起きる。'
  };
}

function buildS1Decimal(stage) {
  const scale = pickRandom([10, 100]);
  const xAns = pickRandom([-5, -4, -3, -2, 2, 3, 4, 5]);

  let aInt;
  let bInt;
  let cInt;
  if (scale === 10) {
    aInt = pickRandom([2, 3, 4, 6, 7, 8]);
    cInt = pickRandom([-4, -3, -2, 1, 2, 5]);
    if (aInt === cInt) aInt += 2;
    bInt = pickRandom([-16, -14, -9, -7, -4, 4, 6, 8, 12, 15]);
  } else {
    aInt = pickRandom([12, 15, 18, 24]);
    cInt = pickRandom([-6, -4, 3, 5, 8]);
    // 1桁小数（例: 0.3 -> 30）を混ぜて 100倍時の桁ミスを防ぐ
    bInt = pickRandom([-30, -20, -15, 10, 20, 30, 25]);
  }

  const netA = aInt - cInt;
  let dInt = netA * xAns + bInt;
  if (dInt === 0) {
    bInt += scale === 10 ? 3 : 10;
    dInt = netA * xAns + bInt;
  }

  const aDec = formatScaledDecimal(aInt, scale);
  const bAbsDec = formatScaledDecimal(Math.abs(bInt), scale);
  const cDec = formatScaledDecimal(cInt, scale);
  const dAbsDec = formatScaledDecimal(Math.abs(dInt), scale);

  const lhsLatex = `${aDec}x ${bInt < 0 ? '-' : '+'} ${bAbsDec}`;
  const rhsLatex = `${cDec}x ${dInt < 0 ? '-' : '+'} ${dAbsDec}`;
  const eqLatex = `${lhsLatex} = ${rhsLatex}`;
  const solFrac = makeFrac(xAns, 1);

  return {
    id: makeUniqueId('s1_decimal'),
    stage,
    originStage: 1,
    patternId: 's1_decimal',
    title: `一次方程式（小数を含む方程式・両辺${scale}倍）`,
    targetBugs: ['b1', 'b2'],
    promptText: `次の一次方程式を解きなさい。すべての項を同じ倍率（$${scale}$倍）で整数に直してから計算すること。`,
    promptLatex: eqLatex,
    requiresNotebookDiagram: false,
    diagramInstruction: '',
    decompositionPrompts: null,
    inputConfig: {
      kind: 'equation_x',
      variable: 'x',
      requireEquationPrefix: true,
      unit: '',
      acceptedUnits: [],
      requireUnit: false,
      placeholder: '例: x = 4',
      inputHint: '必ず「x = ○」の形で入力してください。'
    },
    checklistItems: [
      { id: 'chk_scale', label: `すべての項に漏れなく ${scale} を掛けて整数化した` },
      { id: 'chk_sign', label: '移項するときの符号反転を確認した' },
      { id: 'chk_finish', label: '最後の「x = ○」まで書き切った' }
    ],
    expected: {
      kind: 'equation_x',
      variable: 'x',
      value: solFrac,
      display: `x = ${fracToPlain(solFrac)}`,
      latex: `x = ${fracToLatex(solFrac)}`
    },
    solutionSteps: [
      {
        note: `両辺のすべての項を $${scale}$ 倍して小数をなくす`,
        latex: `${formatLinearPolyLatex(aInt, 1, 'x', bInt, 1)} = ${formatLinearPolyLatex(cInt, 1, 'x', dInt, 1)}`
      },
      {
        note: '移項して同類項をまとめる',
        latex: `${formatVarTermLatex(netA, 1, 'x', true)} = ${dInt - bInt}`
      },
      {
        note: '両辺を係数で割って $x =$ を求める',
        latex: `x = ${fracToLatex(solFrac)}`
      }
    ],
    pitfallFocus: scale === 100
      ? '両辺を100倍するとき、0.3 のような小数第1位の項を 3 ではなく 30 にする桁合わせに注意。'
      : '一部の項だけ10倍し忘れるミスを防ぎ、整数化してから移項を行うこと。'
  };
}

function buildS2ExcessShortage(stage) {
  const itemNames = ['折り紙', 'あめ', '鉛筆', '画用紙'];
  const itemUnit = pickRandom(itemNames);
  const countUnit = itemUnit === '鉛筆' ? '本' : itemUnit === 'あめ' ? '個' : '枚';

  const childrenAns = randInt(8, 16);
  const perChildA = randInt(3, 6);
  const diff = pickRandom([2, 3]);
  const perChildB = perChildA + diff;
  const surplus = randInt(4, 12);
  const totalItems = perChildA * childrenAns + surplus;
  const shortage = perChildB * childrenAns - totalItems;

  const solFrac = makeFrac(childrenAns, 1);

  return {
    id: makeUniqueId('s2_excess_shortage'),
    stage,
    originStage: 2,
    patternId: 's2_excess_shortage',
    title: '一次方程式の文章題（過不足の問題）',
    targetBugs: ['b3', 'b1'],
    promptText: `何人かの子どもに${itemUnit}を分けます。1人に $${perChildA}$ ${countUnit}ずつ分けると $${surplus}$ ${countUnit}余り、1人に $${perChildB}$ ${countUnit}ずつ分けると $${shortage}$ ${countUnit}足りません。子どもの人数を求めなさい。`,
    promptLatex: '',
    requiresNotebookDiagram: false,
    diagramInstruction: '',
    decompositionPrompts: [
      {
        id: 'decomp_var',
        label: '① 何を x と置くか（単位つきで書く）',
        placeholder: '例: 子どもの人数を x 人とする'
      },
      {
        id: 'decomp_eq',
        label: '② 「何と何が＝になるか」を日本語または式で書く',
        placeholder: `例: (${perChildA}x + ${surplus}) と (${perChildB}x - ${shortage}) がともに${itemUnit}の総数で等しい`
      }
    ],
    inputConfig: {
      kind: 'number',
      variable: null,
      requireEquationPrefix: false,
      unit: '人',
      acceptedUnits: ['人'],
      requireUnit: true,
      placeholder: '例: 12人',
      inputHint: '数値と単位「人」をセットで入力してください（単位抜けは不合格）。'
    },
    checklistItems: [
      { id: 'chk_let', label: 'ノート1行目に「子どもの人数を x 人とする」と書いた' },
      { id: 'chk_sign_short', label: `「${shortage}${countUnit}足りない」を引き算（-${shortage}）で表した` },
      { id: 'chk_unit', label: '求めた解が自然数か確認し、単位「人」をつけて答えた' }
    ],
    expected: {
      kind: 'number',
      value: solFrac,
      unit: '人',
      display: `${childrenAns}人`,
      latex: `${childrenAns}\\text{ 人}`
    },
    solutionSteps: [
      {
        note: `子どもの人数を $x$ 人とおき、${itemUnit}の総数を2通りで表して等号で結ぶ`,
        latex: `${perChildA}x + ${surplus} = ${perChildB}x - ${shortage}`
      },
      {
        note: '移項して方程式を解く',
        latex: `${perChildA - perChildB}x = -${shortage + surplus} \\implies x = ${childrenAns}`
      },
      {
        note: '問題に適していることを確認し、単位をつけて答える',
        latex: `${childrenAns}\\text{ 人}`
      }
    ],
    pitfallFocus: 'いきなり式を書かず、「全体の個数＝全体の個数」という等量関係を日本語で確認してから立式する。'
  };
}

function buildS2ChaseSpeed(stage) {
  const presets = [
    { v1: 60, gap: 10, xAns: 6, v2: 160 },
    { v1: 60, gap: 12, xAns: 8, v2: 150 },
    { v1: 70, gap: 9, xAns: 7, v2: 160 },
    { v1: 80, gap: 9, xAns: 6, v2: 200 },
    { v1: 80, gap: 10, xAns: 8, v2: 180 },
    { v1: 75, gap: 8, xAns: 5, v2: 195 }
  ];
  const { v1, gap, xAns, v2 } = pickRandom(presets);
  const solFrac = makeFrac(xAns, 1);

  return {
    id: makeUniqueId('s2_chase_speed'),
    stage,
    originStage: 2,
    patternId: 's2_chase_speed',
    title: '一次方程式の文章題（速さ・追いつきの問題）',
    targetBugs: ['b3', 'b1'],
    promptText: `弟が家を出発して分速 $${v1}\\text{ m}$ で歩いて駅へ向かいました。その $${gap}$ 分後に、兄が同じ家を自転車で出発し、分速 $${v2}\\text{ m}$ で弟を追いかけました。兄が出発してから何分後に弟に追いつきますか。`,
    promptLatex: '',
    requiresNotebookDiagram: false,
    diagramInstruction: '',
    decompositionPrompts: [
      {
        id: 'decomp_var',
        label: '① 何を x と置くか（そのときの弟の歩いた時間も確認）',
        placeholder: `例: 兄が出発してから x 分後とする（弟は x + ${gap} 分歩いた）`
      },
      {
        id: 'decomp_eq',
        label: '② 追いついた瞬間に「何と何が＝になるか」を書く',
        placeholder: '例: 弟が進んだ道のり ＝ 兄が進んだ道のり'
      }
    ],
    inputConfig: {
      kind: 'number',
      variable: null,
      requireEquationPrefix: false,
      unit: '分後',
      acceptedUnits: ['分後', '分'],
      requireUnit: true,
      placeholder: '例: 8分後',
      inputHint: '数値と単位「分後」（または「分」）をつけて入力してください。'
    },
    checklistItems: [
      { id: 'chk_time', label: `弟が歩いた時間を (${gap} + x) 分とカッコつきで表した` },
      { id: 'chk_dist', label: '「速さ×時間＝道のり」で両者の道のりを等号で結んだ' },
      { id: 'chk_unit', label: '単位「分後」を忘れずに書き切った' }
    ],
    expected: {
      kind: 'number',
      value: solFrac,
      unit: '分後',
      display: `${xAns}分後`,
      latex: `${xAns}\\text{ 分後}`
    },
    solutionSteps: [
      {
        note: `兄が出発して $x$ 分後に追いつくとすると、弟は $(${gap} + x)$ 分間歩いている`,
        latex: `${v1}(${gap} + x) = ${v2}x`
      },
      {
        note: 'カッコを展開して移項し、$x$ について解く',
        latex: `${v1 * gap} + ${v1}x = ${v2}x \\implies ${v2 - v1}x = ${v1 * gap} \\implies x = ${xAns}`
      },
      {
        note: '問題の条件に適することを確認して答える',
        latex: `${xAns}\\text{ 分後}`
      }
    ],
    pitfallFocus: '「追いつく＝家からの道のりが等しい」。先に出発した弟の時間は (x + 先行分) になる点が急所。'
  };
}

function buildS2SimultaneousItems(stage) {
  const itemSets = [
    { nameA: 'りんご', nameB: 'みかん', pA: 150, pB: 80 },
    { nameA: 'ケーキ', nameB: 'シュークリーム', pA: 220, pB: 130 },
    { nameA: 'メロンパン', nameB: 'クロワッサン', pA: 180, pB: 120 },
    { nameA: 'オレンジ', nameB: 'キウイ', pA: 140, pB: 90 }
  ];
  const { nameA, nameB, pA, pB } = pickRandom(itemSets);
  const xAns = randInt(3, 8);
  let yAns = randInt(3, 9);
  if (yAns === xAns) yAns += 1;

  const totalCount = xAns + yAns;
  const totalCost = pA * xAns + pB * yAns;

  const xFrac = makeFrac(xAns, 1);
  const yFrac = makeFrac(yAns, 1);

  return {
    id: makeUniqueId('s2_simultaneous_items'),
    stage,
    originStage: 2,
    patternId: 's2_simultaneous_items',
    title: '連立方程式の文章題（個数と代金）',
    targetBugs: ['b3', 'b1', 'b2'],
    promptText: `$1$ 個 $${pA}$ 円の${nameA}と、$1$ 個 $${pB}$ 円の${nameB}を合わせて $${totalCount}$ 個買ったところ、代金の合計は $${totalCost}$ 円でした。${nameA}を $x$ 個、${nameB}を $y$ 個買ったとして、それぞれの個数を求めなさい（$x = \\bigcirc,\\ y = \\triangle$ の形で答えること）。`,
    promptLatex: '',
    requiresNotebookDiagram: false,
    diagramInstruction: '',
    decompositionPrompts: [
      {
        id: 'decomp_count',
        label: '① 「個数の合計」についての等式を作る',
        placeholder: `例: x + y = ${totalCount}`
      },
      {
        id: 'decomp_price',
        label: '② 「代金の合計」についての等式を作る',
        placeholder: `例: ${pA}x + ${pB}y = ${totalCost}`
      }
    ],
    inputConfig: {
      kind: 'pair_xy',
      variable: 'xy',
      requireEquationPrefix: true,
      unit: '',
      acceptedUnits: [],
      requireUnit: false,
      placeholder: '例: x = 4, y = 7',
      inputHint: '必ず「x = ○, y = △」の形で両方入力してください。'
    },
    checklistItems: [
      { id: 'chk_two_eq', label: '個数の式と代金の式の2本を正しく立てた' },
      { id: 'chk_sub_sign', label: '加減法で引き算をするとき下の式の符号反転に注意した' },
      { id: 'chk_both_xy', label: 'x だけで終わらず、y も求めて元の式で検算した' }
    ],
    expected: {
      kind: 'pair_xy',
      x: xFrac,
      y: yFrac,
      display: `x = ${xAns}, y = ${yAns}`,
      latex: `x = ${xAns},\\ y = ${yAns}`
    },
    solutionSteps: [
      {
        note: '個数の合計と代金の合計から連立方程式を立てる',
        latex: `\\begin{cases} x + y = ${totalCount} \\\\ ${pA}x + ${pB}y = ${totalCost} \\end{cases}`
      },
      {
        note: `$1$本目の式を $${pB}$ 倍して引き、$x$ を求める`,
        latex: `(${pA} - ${pB})x = ${totalCost} - ${pB * totalCount} \\implies ${pA - pB}x = ${totalCost - pB * totalCount} \\implies x = ${xAns}`
      },
      {
        note: `$x = ${xAns}$ を $x + y = ${totalCount}$ に代入して $y$ を求め、両方書き切る`,
        latex: `y = ${totalCount} - ${xAns} = ${yAns} \\quad \\therefore x = ${xAns},\\ y = ${yAns}`
      }
    ],
    pitfallFocus: '連立方程式の文章題は「個数の合計」と「金額の合計」の2行に分けて整理すれば必ず立式できる。'
  };
}

function buildS2ConsecutiveSum(stage) {
  const isEvenMode = Math.random() < 0.5;
  let smallestAns;
  let totalSum;
  let typeWord;
  let repText;
  let eqStepLatex;

  if (isEvenMode) {
    smallestAns = randInt(6, 20) * 2;
    totalSum = smallestAns + (smallestAns + 2) + (smallestAns + 4);
    typeWord = '連続する $3$ つの偶数';
    repText = 'n, n + 2, n + 4';
    eqStepLatex = `n + (n + 2) + (n + 4) = ${totalSum} \\implies 3n + 6 = ${totalSum}`;
  } else {
    smallestAns = randInt(12, 34);
    totalSum = smallestAns + (smallestAns + 1) + (smallestAns + 2);
    typeWord = '連続する $3$ つの整数';
    repText = 'n, n + 1, n + 2';
    eqStepLatex = `n + (n + 1) + (n + 2) = ${totalSum} \\implies 3n + 3 = ${totalSum}`;
  }

  const solFrac = makeFrac(smallestAns, 1);

  return {
    id: makeUniqueId('s2_consecutive_sum'),
    stage,
    originStage: 2,
    patternId: 's2_consecutive_sum',
    title: '式の利用（連続する整数の和）',
    targetBugs: ['b3', 'b1'],
    promptText: `${typeWord}の和が $${totalSum}$ になるとき、これら $3$ つの数のうち**最も小さい数**を求めなさい。`,
    promptLatex: '',
    requiresNotebookDiagram: false,
    diagramInstruction: '',
    decompositionPrompts: [
      {
        id: 'decomp_rep',
        label: '① 最も小さい数を n としたとき、3つの数を n を使って表す',
        placeholder: `例: ${repText}`
      },
      {
        id: 'decomp_sum_eq',
        label: '② 「3つの数の和 ＝ 合計」の式を作る',
        placeholder: `例: (${repText.split(', ').join(') + (')}) = ${totalSum}`
      }
    ],
    inputConfig: {
      kind: 'number',
      variable: null,
      requireEquationPrefix: false,
      unit: '',
      acceptedUnits: [],
      requireUnit: false,
      placeholder: '例: 24',
      inputHint: '求めた「最も小さい数」を整数で入力してください。'
    },
    checklistItems: [
      { id: 'chk_rep', label: `最も小さい数を文字で置き、3つの数を（${repText}）と表した` },
      { id: 'chk_target', label: '求めたいのが「最も小さい数」であることを問題文で再確認した' },
      { id: 'chk_check_sum', label: `連続する3つの数を実際に足して ${totalSum} になるか検算した` }
    ],
    expected: {
      kind: 'number',
      value: solFrac,
      unit: '',
      display: `${smallestAns}`,
      latex: `${smallestAns}`
    },
    solutionSteps: [
      {
        note: `最も小さい数を $n$ とすると、$3$ つの数は $${repText}$ と表せる`,
        latex: eqStepLatex
      },
      {
        note: '移項して $n$ を求める',
        latex: `3n = ${isEvenMode ? totalSum - 6 : totalSum - 3} \\implies n = ${smallestAns}`
      },
      {
        note: `検算：$${smallestAns} + ${smallestAns + (isEvenMode ? 2 : 1)} + ${smallestAns + (isEvenMode ? 4 : 2)} = ${totalSum}$ で適する`,
        latex: `${smallestAns}`
      }
    ],
    pitfallFocus: isEvenMode
      ? '連続する偶数は 2 ずつ増えるため n, n+2, n+4 と置くこと（n+1 にしないよう注意）。'
      : '何を文字で置いたか（最小の数か中央の数か）を明確にし、最後に3数を足して検算すること。'
  };
}

function buildS3RateOfChange(stage) {
  const a = pickRandom([-5, -4, -3, -2]);
  const b = pickRandom([-7, -4, -2, 1, 3, 5, 8]);
  const x1 = pickRandom([-6, -5, -4, -3, -2, -1]);
  const x2 = pickRandom([2, 3, 4, 5, 6, 7]);

  const deltaX = x2 - x1;
  const deltaY = a * deltaX;
  const solFrac = makeFrac(deltaY, 1);

  const funcLatex = `y = ${formatLinearPolyLatex(a, 1, 'x', b, 1)}`;

  return {
    id: makeUniqueId('s3_rate_of_change'),
    stage,
    originStage: 3,
    patternId: 's3_rate_of_change',
    title: '一次関数（負の傾きと y の増加量）',
    targetBugs: ['b2', 'b4'],
    promptText: `一次関数 $${funcLatex}$ について、$x$ の値が $${x1}$ から $${x2}$ まで増加するときの **$y$ の増加量**を求めなさい。`,
    promptLatex: funcLatex,
    requiresNotebookDiagram: false,
    diagramInstruction: '',
    decompositionPrompts: null,
    inputConfig: {
      kind: 'number',
      variable: null,
      requireEquationPrefix: false,
      unit: '',
      acceptedUnits: [],
      requireUnit: false,
      placeholder: '例: -24',
      inputHint: '符号（＋／−）に注意して整数で入力してください。'
    },
    checklistItems: [
      { id: 'chk_dx', label: `x の増加量を ${x2} - (${x1}) としてカッコつきで計算した` },
      { id: 'chk_slope_neg', label: `傾きが負（${a}）なので y の増加量も負になることを確認した` },
      { id: 'chk_paren_mul', label: '負の数を掛ける式で × と - の間にカッコをつけた' }
    ],
    expected: {
      kind: 'number',
      value: solFrac,
      unit: '',
      display: `${deltaY}`,
      latex: `${deltaY}`
    },
    solutionSteps: [
      {
        note: '$x$ の増加量を求める（負の数を引くので足し算になる点に注意）',
        latex: `(${x2}) - (${x1}) = ${x2} + ${Math.abs(x1)} = ${deltaX}`
      },
      {
        note: '（$y$ の増加量）$=$（変化の割合）$\\times$（$x$ の増加量）を計算する',
        latex: `(${a}) \\times ${deltaX} = ${deltaY}`
      }
    ],
    pitfallFocus: '負の数からの増加量 x2 - (-|x1|) の符号ミスと、負の傾き a を掛けたときのマイナス付け忘れが二大失点原因。'
  };
}

function buildS3LineTwoPoints(stage) {
  const slopeCandidates = [
    { num: -3, den: 1 },
    { num: -2, den: 1 },
    { num: -1, den: 1 },
    { num: -2, den: 3 },
    { num: -3, den: 2 },
    { num: -1, den: 2 },
    { num: 2, den: 3 }
  ];
  const slope = pickRandom(slopeCandidates);
  const interceptB = pickRandom([-6, -5, -4, -3, -2, 2, 3, 4, 5, 6]);

  const k1 = pickRandom([-2, -1]);
  const k2 = pickRandom([1, 2]);
  const x1 = k1 * slope.den;
  const x2 = k2 * slope.den;
  const y1 = (slope.num * x1) / slope.den + interceptB;
  const y2 = (slope.num * x2) / slope.den + interceptB;

  const bFrac = makeFrac(interceptB, 1);
  const rhsLatex = formatLinearPolyLatex(slope.num, slope.den, 'x', bFrac.num, bFrac.den);
  const rhsPlain = formatLinearPolyPlain(slope.num, slope.den, 'x', bFrac.num, bFrac.den);

  return {
    id: makeUniqueId('s3_line_two_points'),
    stage,
    originStage: 3,
    patternId: 's3_line_two_points',
    title: '一次関数（2点を通る直線の式）',
    targetBugs: ['b2', 'b1'],
    promptText: `$2$ 点 $(${x1},\\ ${y1})$、$(${x2},\\ ${y2})$ を通る直線の式を求めなさい。`,
    promptLatex: '',
    requiresNotebookDiagram: false,
    diagramInstruction: '',
    decompositionPrompts: null,
    inputConfig: {
      kind: 'linear_expr',
      variable: 'x',
      requireEquationPrefix: true,
      unit: '',
      acceptedUnits: [],
      requireUnit: false,
      placeholder: '例: y = -2x + 3 または y = -2/3x + 4',
      inputHint: '必ず「y = ax + b」の形で入力してください（1x や +- は不可）。'
    },
    checklistItems: [
      { id: 'chk_slope', label: '傾き a = (yの増加量)/(xの増加量) の符号と約分を確認した' },
      { id: 'chk_check_pt', label: '求めた式にもう一方の点の座標を代入して成り立つか検算した' },
      { id: 'chk_y_eq', label: '先頭の「y =」を忘れずに書き切った' }
    ],
    expected: {
      kind: 'linear_expr',
      slope: makeFrac(slope.num, slope.den),
      intercept: bFrac,
      display: `y = ${rhsPlain}`,
      latex: `y = ${rhsLatex}`
    },
    solutionSteps: [
      {
        note: '$2$ 点間の変化の割合から傾き $a$ を求める',
        latex: `a = \\frac{${y2} - (${y1})}{${x2} - (${x1})} = \\frac{${y2 - y1}}{${x2 - x1}} = ${fracToLatex(slope)}`
      },
      {
        note: `$y = ${formatVarTermLatex(slope.num, slope.den, 'x', true)} + b$ に点 $(${x2},\\ ${y2})$ を代入して切片 $b$ を求める`,
        latex: `${y2} = ${(slope.num * x2) / slope.den} + b \\implies b = ${interceptB}`
      },
      {
        note: '$y = ax + b$ の形で直線の式を書き切る',
        latex: `y = ${rhsLatex}`
      }
    ],
    pitfallFocus: '傾きの引き算は y と x の引く順番を揃え、最後に必ず2点目を代入して検算すること。'
  };
}

function buildS3GraphTriangleArea(stage) {
  const xp = pickRandom([2, 4, 6]);
  const yp = pickRandom([2, 3, 4, 5, 6]);
  const a1 = pickRandom([1, 2]);
  const a2 = pickRandom([-2, -1]);

  const b1 = yp - a1 * xp;
  const b2 = yp - a2 * xp;
  const baseLen = b2 - b1;
  const areaVal = (baseLen * xp) / 2;

  const line1Latex = `y = ${formatLinearPolyLatex(a1, 1, 'x', b1, 1)}`;
  const line2Latex = `y = ${formatLinearPolyLatex(a2, 1, 'x', b2, 1)}`;
  const solFrac = makeFrac(areaVal, 1);

  return {
    id: makeUniqueId('s3_graph_triangle_area'),
    stage,
    originStage: 3,
    patternId: 's3_graph_triangle_area',
    title: '一次関数のグラフと図形（2直線と y 軸が囲む三角形の面積）',
    targetBugs: ['b4', 'b2', 'b1'],
    promptText: `座標平面上に直線 $\\ell: ${line1Latex}$ と直線 $m: ${line2Latex}$ があります。この $2$ 直線と $y$ 軸によって囲まれる三角形の面積を求めなさい。ただし、座標軸の $1$ 目盛りを $1\\text{ cm}$ とします。`,
    promptLatex: `\\ell: ${line1Latex}, \\quad m: ${line2Latex}`,
    requiresNotebookDiagram: true,
    diagramInstruction: `ノートに $x$ 軸・$y$ 軸を描き、直線 $\\ell$ の切片 $(0,\\ ${b1})$、直線 $m$ の切片 $(0,\\ ${b2})$、および $2$ 直線の交点 $P$ の座標を求めて図に直接書き込んでから底辺と高さを読み取ること。`,
    decompositionPrompts: null,
    inputConfig: {
      kind: 'number',
      variable: null,
      requireEquationPrefix: false,
      unit: 'cm²',
      acceptedUnits: ['cm²', 'cm2', '平方cm', '平方センチメートル'],
      requireUnit: true,
      placeholder: '例: 12cm² または 12cm2',
      inputHint: '数値と単位「cm²」（cm2 も可）をつけて入力してください。'
    },
    checklistItems: [
      { id: 'chk_draw_axes', label: 'ノートに2直線と y 軸上の2つの切片座標を図示した' },
      { id: 'chk_intersect', label: '連立方程式で交点の座標を求め、図に書き込んだ' },
      { id: 'chk_half_unit', label: '三角形の「× 1/2」と単位「cm²」を忘れずに書いた' }
    ],
    expected: {
      kind: 'number',
      value: solFrac,
      unit: 'cm²',
      display: `${areaVal}cm²`,
      latex: `${areaVal}\\text{ cm}^2`
    },
    solutionSteps: [
      {
        note: '$y$ 軸との交点（切片）から底辺の長さを求める（大きい $y$ 座標 $-$ 小さい $y$ 座標）',
        latex: `\\text{底辺} = ${b2} - (${b1}) = ${baseLen}\\text{ cm}`
      },
      {
        note: '$2$ 直線の式を連立して交点 $P$ の座標を求める（高さは交点の $x$ 座標の大きさ）',
        latex: `${formatLinearPolyLatex(a1, 1, 'x', b1, 1)} = ${formatLinearPolyLatex(a2, 1, 'x', b2, 1)} \\implies ${a1 - a2}x = ${b2 - b1} \\implies x = ${xp},\\ y = ${yp}`
      },
      {
        note: '底辺 $\\times$ 高さ $\\times \\frac{1}{2}$ で面積を計算し、単位をつける',
        latex: `\\frac{1}{2} \\times ${baseLen} \\times ${xp} = ${areaVal}\\text{ cm}^2`
      }
    ],
    pitfallFocus: '頭の中だけで考えず、必ず切片と交点座標を図に書き込む。底辺は「上の y 座標 − 下の y 座標」、高さは交点の x 座標の絶対値。'
  };
}

function buildS3MovingPointArea(stage) {
  const presets = [
    { h: 6, w: 8, v: 2, xAns: 9 },
    { h: 6, w: 10, v: 2, xAns: 11 },
    { h: 8, w: 10, v: 2, xAns: 12 },
    { h: 4, w: 8, v: 1, xAns: 15 },
    { h: 6, w: 8, v: 1, xAns: 18 }
  ];
  const { h, w, v, xAns } = pickRandom(presets);
  const totalPathLen = 2 * w + h;
  const apLen = totalPathLen - v * xAns;
  const targetArea = (h * apLen) / 2;
  const timeEnterDA = (w + h) / v;
  const timeArriveA = totalPathLen / v;

  const solFrac = makeFrac(xAns, 1);

  return {
    id: makeUniqueId('s3_moving_point_area'),
    stage,
    originStage: 3,
    patternId: 's3_moving_point_area',
    title: '一次関数の利用（長方形上の動点と面積）',
    targetBugs: ['b4', 'b3', 'b1'],
    promptText: `縦 $AB = ${h}\\text{ cm}$、横 $BC = ${w}\\text{ cm}$ の長方形 $ABCD$ があります。点 $P$ は頂点 $B$ を出発し、毎秒 $${v}\\text{ cm}$ の速さで辺上を $B \\to C \\to D \\to A$ の順に頂点 $A$ まで動きます。点 $P$ が**辺 $DA$ 上**にあるとき、$\\triangle ABP$ の面積が $${targetArea}\\text{ cm}^2$ になるのは、点 $P$ が $B$ を出発してから何秒後ですか。`,
    promptLatex: '',
    requiresNotebookDiagram: true,
    diagramInstruction: `ノートに長方形 $ABCD$（左上が $A$、左下が $B$、右下が $C$、右上が $D$）を描き、辺 $DA$ 上に点 $P$ をとって、$B \\to C \\to D \\to A$ の全長（$${totalPathLen}\\text{ cm}$）から進んだ距離 $${v === 1 ? 'x' : `${v}x`}\\text{ cm}$ を引いた残り $AP$ の長さを図に書き込むこと。`,
    decompositionPrompts: null,
    inputConfig: {
      kind: 'number',
      variable: null,
      requireEquationPrefix: false,
      unit: '秒後',
      acceptedUnits: ['秒後', '秒'],
      requireUnit: true,
      placeholder: '例: 9秒後',
      inputHint: '数値と単位「秒後」（または「秒」）をつけて入力してください。'
    },
    checklistItems: [
      { id: 'chk_rect_draw', label: 'ノートに長方形 ABCD と辺 DA 上の点 P を描いた' },
      { id: 'chk_ap_len', label: `辺 DA 上での底辺 AP の長さを (${totalPathLen} - ${v === 1 ? 'x' : `${v}x`}) cm と表した` },
      { id: 'chk_range', label: `求めた秒数が辺 DA 上の変域（${timeEnterDA} ≦ x ≦ ${timeArriveA}）に入っているか確認し単位をつけた` }
    ],
    expected: {
      kind: 'number',
      value: solFrac,
      unit: '秒後',
      display: `${xAns}秒後`,
      latex: `${xAns}\\text{ 秒後}`
    },
    solutionSteps: [
      {
        note: `出発から $x$ 秒後に進んだ道のりは $${v === 1 ? 'x' : `${v}x`}\\text{ cm}$。$B \\to C \\to D \\to A$ の合計は $${w} + ${h} + ${w} = ${totalPathLen}\\text{ cm}$ なので、残り $AP$ を表す`,
        latex: `AP = ${totalPathLen} - ${v === 1 ? 'x' : `${v}x`}\\text{ (cm)}`
      },
      {
        note: `$\\triangle ABP$ の面積（底辺 $AP$、高さ $AB = ${h}\\text{ cm}$）が $${targetArea}$ になる式を立てる`,
        latex: `\\frac{1}{2} \\times ${h} \\times (${totalPathLen} - ${v === 1 ? 'x' : `${v}x`}) = ${targetArea}`
      },
      {
        note: `方程式を解き、変域（$${timeEnterDA} \\le x \\le ${timeArriveA}$）に適することを確認する`,
        latex: `${(h / 2) * totalPathLen} - ${(h / 2) * v}x = ${targetArea} \\implies x = ${xAns}\\text{ 秒後}`
      }
    ],
    pitfallFocus: '辺 DA 上の動点では「全体の道のりの和 − 進んだ距離 vx」で残りの辺 AP を表すのが鉄則。'
  };
}

function buildS4Cylinder(stage) {
  const radius = randInt(2, 6);
  const height = randInt(4, 9);
  const volCoeff = radius * radius * height;
  const coeffFrac = makeFrac(volCoeff, 1);

  return {
    id: makeUniqueId('s4_cylinder'),
    stage,
    originStage: 4,
    patternId: 's4_cylinder',
    title: '空間図形（回転体の体積：円柱）',
    targetBugs: ['b5', 'b1'],
    promptText: `縦 $AB = ${height}\\text{ cm}$、横 $BC = ${radius}\\text{ cm}$ の長方形 $ABCD$ を、辺 $AB$ を軸として $1$ 回転させてできる立体の体積を求めなさい。円周率は $\\pi$ とします。`,
    promptLatex: '',
    requiresNotebookDiagram: true,
    diagramInstruction: `ノートに回転軸 $AB$（長さ $${height}\\text{ cm}$）を縦に描き、横幅 $BC = ${radius}\\text{ cm}$ の長方形を軸の反対側へ折り返してできる「円柱の見取り図」を描き、底面の半径と高さを書き込むこと。`,
    decompositionPrompts: null,
    inputConfig: {
      kind: 'pi_volume',
      variable: null,
      requireEquationPrefix: false,
      unit: 'cm³',
      acceptedUnits: ['cm³', 'cm3', '立方cm', '立方センチメートル'],
      requireUnit: true,
      placeholder: '例: 72π cm³ または 72pi cm3',
      inputHint: '円周率 π（pi も可）と単位「cm³」（cm3 も可）を必ず含めて入力してください。'
    },
    checklistItems: [
      { id: 'chk_axis_sketch', label: 'ノートに回転軸 AB と円柱の見取り図を描いた' },
      { id: 'chk_rh', label: `半径 r = ${radius} cm と高さ h = ${height} cm を逆にせず書き込んだ` },
      { id: 'chk_pi_unit', label: 'π のつけ忘れ・単位 cm³ の書き忘れがないか確認した' }
    ],
    expected: {
      kind: 'pi_volume',
      coeff: coeffFrac,
      unit: 'cm³',
      display: `${volCoeff}π cm³`,
      latex: `${volCoeff}\\pi\\text{ cm}^3`
    },
    solutionSteps: [
      {
        note: `辺 $AB$ を軸に回転させると、底面の半径 $${radius}\\text{ cm}$、高さ $${height}\\text{ cm}$ の円柱ができる`,
        latex: `\\text{底面積} = \\pi \\times ${radius}^2 = ${radius * radius}\\pi\\text{ (cm}^2\\text{)}`
      },
      {
        note: '（底面積）$\\times$（高さ）を計算し、単位をつける',
        latex: `${radius * radius}\\pi \\times ${height} = ${volCoeff}\\pi\\text{ cm}^3`
      }
    ],
    pitfallFocus: '「どの辺が回転軸か」を図で確かめ、軸に垂直な辺が半径 r、軸に沿う辺が高さ h になることを確認する。'
  };
}

function buildS4Cone(stage) {
  const radius = pickRandom([3, 4, 5, 6]);
  const height = pickRandom([3, 6, 9, 12]);
  const volCoeff = (radius * radius * height) / 3;
  const coeffFrac = makeFrac(volCoeff, 1);

  return {
    id: makeUniqueId('s4_cone'),
    stage,
    originStage: 4,
    patternId: 's4_cone',
    title: '空間図形（回転体の体積：円錐）',
    targetBugs: ['b5', 'b1'],
    promptText: `$\\angle B = 90^\\circ$、$AB = ${height}\\text{ cm}$、$BC = ${radius}\\text{ cm}$ の直角三角形 $ABC$ を、辺 $AB$ を軸として $1$ 回転させてできる立体の体積を求めなさい。円周率は $\\pi$ とします。`,
    promptLatex: '',
    requiresNotebookDiagram: true,
    diagramInstruction: `ノートに回転軸 $AB$（高さ $${height}\\text{ cm}$）を描き、直角をはさむ辺 $BC = ${radius}\\text{ cm}$ を回転させてできる「円錐の見取り図」を描き、半径・高さ・$\\times \\frac{1}{3}$ をメモすること。`,
    decompositionPrompts: null,
    inputConfig: {
      kind: 'pi_volume',
      variable: null,
      requireEquationPrefix: false,
      unit: 'cm³',
      acceptedUnits: ['cm³', 'cm3', '立方cm', '立方センチメートル'],
      requireUnit: true,
      placeholder: '例: 48π cm³ または 48pi cm3',
      inputHint: '円錐の ×1/3、円周率 π、単位 cm³（cm3 可）を忘れずに入力してください。'
    },
    checklistItems: [
      { id: 'chk_cone_sketch', label: 'ノートに回転軸 AB と円錐の見取り図を描いた' },
      { id: 'chk_one_third', label: '錐体の体積公式の「× 1/3」を最初に式へ書いた' },
      { id: 'chk_pi_unit', label: 'π と単位 cm³ を最後まで書き切った' }
    ],
    expected: {
      kind: 'pi_volume',
      coeff: coeffFrac,
      unit: 'cm³',
      isCone: true,
      display: `${volCoeff}π cm³`,
      latex: `${volCoeff}\\pi\\text{ cm}^3`
    },
    solutionSteps: [
      {
        note: `底面の半径 $${radius}\\text{ cm}$、高さ $${height}\\text{ cm}$ の円錐ができる`,
        latex: `V = \\frac{1}{3} \\times \\pi \\times ${radius}^2 \\times ${height}`
      },
      {
        note: '先に $3$ で約分して計算し、$\\pi$ と単位をつける',
        latex: `V = ${volCoeff}\\pi\\text{ cm}^3`
      }
    ],
    pitfallFocus: '円錐の体積で最も多いミスは 1/3 の掛け忘れ。見取り図の横に「錐だから ×1/3」と書いてから立式する。'
  };
}

function buildS4CompositeConeCyl(stage) {
  const radius = pickRandom([2, 3, 4, 5]);
  const hCyl = pickRandom([3, 4, 5, 6]);
  const hCone = pickRandom([3, 6, 9]);
  const bcTotal = hCyl + hCone;

  const cylVol = radius * radius * hCyl;
  const coneVol = (radius * radius * hCone) / 3;
  const totalVol = cylVol + coneVol;
  const coeffFrac = makeFrac(totalVol, 1);

  return {
    id: makeUniqueId('s4_composite_cone_cyl'),
    stage,
    originStage: 4,
    patternId: 's4_composite_cone_cyl',
    title: '空間図形（回転体の体積：円柱＋円錐の複合立体）',
    targetBugs: ['b5', 'b1'],
    promptText: `$AD \\parallel BC$、$\\angle A = \\angle B = 90^\\circ$、$AB = ${radius}\\text{ cm}$、$AD = ${hCyl}\\text{ cm}$、$BC = ${bcTotal}\\text{ cm}$ の台形 $ABCD$ があります。この台形を**辺 $BC$ を軸として** $1$ 回転させてできる立体の体積を求めなさい。円周率は $\\pi$ とします。`,
    promptLatex: '',
    requiresNotebookDiagram: true,
    diagramInstruction: `ノートに回転軸 $BC$（全長 $${bcTotal}\\text{ cm}$）を描き、頂点 $D$ から辺 $BC$ に垂線を下ろして「長方形（半径 $${radius}\\text{ cm}$・高さ $${hCyl}\\text{ cm}$）」と「直角三角形（半径 $${radius}\\text{ cm}$・高さ $${hCone}\\text{ cm}$）」に分割した断面図・見取り図を描くこと。`,
    decompositionPrompts: null,
    inputConfig: {
      kind: 'pi_volume',
      variable: null,
      requireEquationPrefix: false,
      unit: 'cm³',
      acceptedUnits: ['cm³', 'cm3', '立方cm', '立方センチメートル'],
      requireUnit: true,
      placeholder: '例: 63π cm³ または 63pi cm3',
      inputHint: '円柱部分＋円錐部分の和を「○π cm³」の形で入力してください。'
    },
    checklistItems: [
      { id: 'chk_split', label: `台形を垂線で分け、円柱の高さ ${hCyl} cm と円錐の高さ ${hCone} cm を図に書いた` },
      { id: 'chk_cone_third', label: '円錐部分にだけ × 1/3 を掛けて計算した' },
      { id: 'chk_pi_unit', label: '2つの体積を足し合わせ、π と cm³ を書き切った' }
    ],
    expected: {
      kind: 'pi_volume',
      coeff: coeffFrac,
      unit: 'cm³',
      display: `${totalVol}π cm³`,
      latex: `${totalVol}\\pi\\text{ cm}^3`
    },
    solutionSteps: [
      {
        note: `点 $D$ から軸 $BC$ に垂線を下ろすと、半径 $${radius}\\text{ cm}$・高さ $${hCyl}\\text{ cm}$ の円柱と、半径 $${radius}\\text{ cm}$・高さ $${bcTotal} - ${hCyl} = ${hCone}\\text{ cm}$ の円錐に分かれる`,
        latex: `V_{\\text{円柱}} = \\pi \\times ${radius}^2 \\times ${hCyl} = ${cylVol}\\pi`
      },
      {
        note: '円錐部分の体積を求める（$\\frac{1}{3}$ を忘れない）',
        latex: `V_{\\text{円錐}} = \\frac{1}{3} \\times \\pi \\times ${radius}^2 \\times ${hCone} = ${coneVol}\\pi`
      },
      {
        note: '両方を足して全体の体積を求める',
        latex: `${cylVol}\\pi + ${coneVol}\\pi = ${totalVol}\\pi\\text{ cm}^3`
      }
    ],
    pitfallFocus: '台形の回転体は必ず頂点から回転軸へ垂線を下ろし、「円柱」と「円錐」の2パーツに分けて図に長さを書き込む。'
  };
}

function buildS4HollowCylinder(stage) {
  const gapD = pickRandom([1, 2, 3]);
  const widthW = pickRandom([2, 3, 4]);
  const heightH = pickRandom([4, 5, 6, 8]);

  const outerR = gapD + widthW;
  const innerR = gapD;
  const outerVol = outerR * outerR * heightH;
  const innerVol = innerR * innerR * heightH;
  const netVol = outerVol - innerVol;
  const coeffFrac = makeFrac(netVol, 1);

  return {
    id: makeUniqueId('s4_hollow_cylinder'),
    stage,
    originStage: 4,
    patternId: 's4_hollow_cylinder',
    title: '空間図形（軸から離れた長方形の回転体：中空円柱）',
    targetBugs: ['b5', 'b1'],
    promptText: `直線 $\\ell$ から $${gapD}\\text{ cm}$ 離れた位置に、縦（$\\ell$ に平行な辺）が $${heightH}\\text{ cm}$、横（$\\ell$ に垂直な辺）が $${widthW}\\text{ cm}$ の長方形があります。この長方形を直線 $\\ell$ を軸として $1$ 回転させてできる立体の体積を求めなさい。円周率は $\\pi$ とします。`,
    promptLatex: '',
    requiresNotebookDiagram: true,
    diagramInstruction: `ノートに回転軸 $\\ell$ と $${gapD}\\text{ cm}$ 離れた長方形を描き、外側の円柱の半径が $${gapD} + ${widthW} = ${outerR}\\text{ cm}$、内側の空洞の円柱の半径が $${innerR}\\text{ cm}$ になる見取り図を描くこと。`,
    decompositionPrompts: null,
    inputConfig: {
      kind: 'pi_volume',
      variable: null,
      requireEquationPrefix: false,
      unit: 'cm³',
      acceptedUnits: ['cm³', 'cm3', '立方cm', '立方センチメートル'],
      requireUnit: true,
      placeholder: '例: 80π cm³ または 80pi cm3',
      inputHint: '（外側の円柱）−（内側の空洞）を計算し、「○π cm³」で入力してください。'
    },
    checklistItems: [
      { id: 'chk_outer_r', label: `外側の半径を ${widthW} cm ではなく ${gapD} + ${widthW} = ${outerR} cm として図に描いた` },
      { id: 'chk_sub_cyl', label: '「大きい円柱の体積 − 空洞の円柱の体積」で立式した' },
      { id: 'chk_pi_unit', label: 'π と単位 cm³ を正確に書き切った' }
    ],
    expected: {
      kind: 'pi_volume',
      coeff: coeffFrac,
      unit: 'cm³',
      display: `${netVol}π cm³`,
      latex: `${netVol}\\pi\\text{ cm}^3`
    },
    solutionSteps: [
      {
        note: `外側の円柱の半径は $${gapD} + ${widthW} = ${outerR}\\text{ cm}$、内側の空洞の半径は $${innerR}\\text{ cm}$、高さはともに $${heightH}\\text{ cm}$`,
        latex: `V_{\\text{外}} = \\pi \\times ${outerR}^2 \\times ${heightH} = ${outerVol}\\pi,\\quad V_{\\text{内}} = \\pi \\times ${innerR}^2 \\times ${heightH} = ${innerVol}\\pi`
      },
      {
        note: '外側の円柱から内側の空洞を引いて求める',
        latex: `${outerVol}\\pi - ${innerVol}\\pi = ${netVol}\\pi\\text{ cm}^3`
      }
    ],
    pitfallFocus: '軸から離れた図形の回転体は「長方形の横幅そのものを半径にするミス」に注意。必ず軸からの距離を足して外径を求める。'
  };
}

const STAGE_GENERATORS = {
  1: [
    { patternId: 's1_paren_minus', targetBugs: ['b2', 'b1'], build: buildS1ParenMinus },
    { patternId: 's1_neg_frac_coeff', targetBugs: ['b2', 'b1'], build: buildS1NegFracCoeff },
    { patternId: 's1_frac_poly_diff', targetBugs: ['b2', 'b1'], build: buildS1FracPolyDiff },
    { patternId: 's1_decimal', targetBugs: ['b1', 'b2'], build: buildS1Decimal }
  ],
  2: [
    { patternId: 's2_excess_shortage', targetBugs: ['b3', 'b1'], build: buildS2ExcessShortage },
    { patternId: 's2_chase_speed', targetBugs: ['b3', 'b1'], build: buildS2ChaseSpeed },
    { patternId: 's2_simultaneous_items', targetBugs: ['b3', 'b1', 'b2'], build: buildS2SimultaneousItems },
    { patternId: 's2_consecutive_sum', targetBugs: ['b3', 'b1'], build: buildS2ConsecutiveSum }
  ],
  3: [
    { patternId: 's3_rate_of_change', targetBugs: ['b2', 'b4'], build: buildS3RateOfChange },
    { patternId: 's3_line_two_points', targetBugs: ['b2', 'b1'], build: buildS3LineTwoPoints },
    { patternId: 's3_graph_triangle_area', targetBugs: ['b4', 'b2', 'b1'], build: buildS3GraphTriangleArea },
    { patternId: 's3_moving_point_area', targetBugs: ['b4', 'b3', 'b1'], build: buildS3MovingPointArea }
  ],
  4: [
    { patternId: 's4_cylinder', targetBugs: ['b5', 'b1'], build: buildS4Cylinder },
    { patternId: 's4_cone', targetBugs: ['b5', 'b1'], build: buildS4Cone },
    { patternId: 's4_composite_cone_cyl', targetBugs: ['b5', 'b1'], build: buildS4CompositeConeCyl },
    { patternId: 's4_hollow_cylinder', targetBugs: ['b5', 'b1'], build: buildS4HollowCylinder }
  ]
};

function buildMasteryMap(weaknesses) {
  const map = { b1: 55, b2: 40, b3: 15, b4: 10, b5: 35 };
  if (Array.isArray(weaknesses)) {
    for (let i = 0; i < weaknesses.length; i += 1) {
      const w = weaknesses[i];
      if (w && typeof w.id === 'string' && Number.isFinite(Number(w.mastery))) {
        map[w.id] = Math.min(100, Math.max(0, Number(w.mastery)));
      }
    }
  }
  return map;
}

function chooseWeightedEntry(entries, masteryMap) {
  if (entries.length === 1) return entries[0];

  const weights = entries.map((entry) => {
    const bugScores = (entry.targetBugs || []).map((bId) => masteryMap[bId] ?? 50);
    const minMastery = bugScores.length > 0 ? Math.min(...bugScores) : 50;
    // マスタリーが低いバグを含むパターンほど優先出題する重み（最低重み 15）
    return Math.max(15, 115 - minMastery);
  });

  const totalWeight = weights.reduce((acc, w) => acc + w, 0);
  let r = Math.random() * totalWeight;
  for (let i = 0; i < entries.length; i += 1) {
    r -= weights[i];
    if (r <= 0) {
      return entries[i];
    }
  }
  return entries[entries.length - 1];
}

/**
 * 指定Stage・弱点状況に応じて1問を動的生成する
 * @param {{ stage?: number, weaknesses?: Array<object>, excludePatternIds?: Array<string> }} [options]
 */
export function generateProblem({
  stage = 1,
  weaknesses = [],
  excludePatternIds = []
} = {}) {
  const safeStage = Math.min(5, Math.max(1, Math.round(Number(stage) || 1)));
  const excludeSet = new Set(Array.isArray(excludePatternIds) ? excludePatternIds : []);
  const masteryMap = buildMasteryMap(weaknesses);

  let pool = [];
  if (safeStage >= 1 && safeStage <= 4) {
    pool = STAGE_GENERATORS[safeStage];
  } else {
    pool = [
      ...STAGE_GENERATORS[1],
      ...STAGE_GENERATORS[2],
      ...STAGE_GENERATORS[3],
      ...STAGE_GENERATORS[4]
    ];
  }

  let available = pool.filter((entry) => !excludeSet.has(entry.patternId));
  if (available.length === 0) {
    available = pool;
  }

  const chosen = chooseWeightedEntry(available, masteryMap);
  return chosen.build(safeStage);
}

/**
 * 演習セット（複数問）をパターン重複なしで生成する
 * Stage 5（特に昇格テスト）では Stage 1〜4 の異なる単元から必ず組み合わせて出題する
 * @param {{ stage?: number, count?: number, weaknesses?: Array<object>, isPromotionTest?: boolean }} [options]
 */
export function generatePracticeSet({
  stage = 1,
  count = 3,
  weaknesses = [],
  isPromotionTest = false
} = {}) {
  const safeStage = Math.min(5, Math.max(1, Math.round(Number(stage) || 1)));
  const safeCount = Math.min(12, Math.max(1, Math.round(Number(count) || 3)));
  const masteryMap = buildMasteryMap(weaknesses);
  const usedPatternIds = [];
  const problems = [];

  if (safeStage === 5 && (isPromotionTest || safeCount >= 2)) {
    // Stage 1〜4 を弱点マスタリー順＋ランダムゆらぎで並べ、異なる単元から順番に選出
    const stageScores = [1, 2, 3, 4].map((originStg) => {
      const stgDef = getStageInfo(originStg);
      const minBugMastery = Math.min(
        ...stgDef.targetBugs.map((bId) => masteryMap[bId] ?? 50)
      );
      return {
        originStg,
        sortScore: minBugMastery + Math.random() * 12
      };
    });
    stageScores.sort((a, b) => a.sortScore - b.sortScore);

    for (let i = 0; i < safeCount; i += 1) {
      const originStg = stageScores[i % stageScores.length].originStg;
      const pool = STAGE_GENERATORS[originStg];
      let candidates = pool.filter((entry) => !usedPatternIds.includes(entry.patternId));
      if (candidates.length === 0) {
        candidates = pool;
      }
      const chosen = chooseWeightedEntry(candidates, masteryMap);
      usedPatternIds.push(chosen.patternId);
      problems.push(chosen.build(5));
    }
    return problems;
  }

  for (let i = 0; i < safeCount; i += 1) {
    const prob = generateProblem({
      stage: safeStage,
      weaknesses,
      excludePatternIds: usedPatternIds
    });
    usedPatternIds.push(prob.patternId);
    problems.push(prob);
  }

  return problems;
}

// ============================================================
// 厳格採点エンジン（gradeAnswer）
// ============================================================

/**
 * 全角英数字・全角数学記号・空白を半角・統一形式へ正規化する
 * @param {string} raw
 * @returns {string}
 */
function normalizeMathInput(raw) {
  if (typeof raw !== 'string') return '';
  let s = raw
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[Ａ-Ｚａ-ｚ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/＝/g, '=')
    .replace(/＋/g, '+')
    .replace(/[−ー－–—]/g, '-')
    .replace(/[／÷]/g, '/')
    .replace(/．/g, '.')
    .replace(/[，、]/g, ',')
    .replace(/（/g, '(')
    .replace(/）/g, ')')
    .replace(/[Ππ]/g, 'π')
    .replace(/\^2|＾2/g, '²')
    .replace(/\^3|＾3/g, '³')
    .replace(/　/g, ' ');

  // 英字の pi（単位の後ろ等と干渉しない位置）を π に統一
  s = s.replace(/pi(?![a-zA-Z])/gi, 'π');
  return s.trim();
}

function normalizeWorkMemoForScan(memo) {
  if (typeof memo !== 'string') return '';
  return memo
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[Ａ-Ｚａ-ｚ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[＊]/g, '*')
    .replace(/[✕✖]/g, '×')
    .replace(/[−ー－–—]/g, '-')
    .replace(/（/g, '(')
    .replace(/）/g, ')')
    .replace(/　/g, ' ');
}

/**
 * 整数・既約分数・小数の厳格パーサー（約分未完了・分母1・分母マイナスを厳密検出）
 * @param {string} token
 */
function parseStrictRational(token) {
  const cleaned = token.replace(/\s+/g, '');
  if (!cleaned) {
    return { valid: false };
  }

  // カッコで全体を囲んでいる場合（例: (-3/4)）は1段外す
  let inner = cleaned;
  if (inner.startsWith('(') && inner.endsWith(')')) {
    const candidate = inner.slice(1, -1);
    if (!candidate.includes('(') && !candidate.includes(')')) {
      inner = candidate;
    }
  }

  // 分数 a/b 形式
  if (inner.includes('/')) {
    const parts = inner.split('/');
    if (parts.length !== 2) {
      return { valid: false };
    }
    let sign = 1;
    let numPart = parts[0];
    if (numPart.startsWith('+')) {
      numPart = numPart.slice(1);
    } else if (numPart.startsWith('-')) {
      sign = -1;
      numPart = numPart.slice(1);
    }
    if (numPart.startsWith('(') && numPart.endsWith(')')) {
      numPart = numPart.slice(1, -1);
    }
    let denPart = parts[1];
    if (denPart.startsWith('(') && denPart.endsWith(')')) {
      denPart = denPart.slice(1, -1);
    }

    if (!/^[+-]?\d+$/.test(numPart) || !/^[+-]?\d+$/.test(denPart)) {
      return { valid: false };
    }

    const rawNum = sign * Number(numPart);
    const rawDen = Number(denPart);
    if (rawDen === 0) {
      return { valid: false };
    }

    const hasNegDen = rawDen < 0;
    const g = gcd(Math.abs(rawNum), Math.abs(rawDen));
    const isDenOne = Math.abs(rawDen) === 1;
    const isUnreduced = g > 1 || isDenOne || hasNegDen;
    const reduced = makeFrac(rawNum, rawDen);

    return {
      valid: true,
      isFractionInput: true,
      unreduced: isUnreduced,
      hasNegDen,
      isDenOne,
      frac: reduced
    };
  }

  // 整数形式
  if (/^[+-]?\d+$/.test(inner)) {
    return {
      valid: true,
      isFractionInput: false,
      unreduced: false,
      frac: makeFrac(Number(inner), 1)
    };
  }

  // 小数形式
  if (/^[+-]?\d+\.\d+$/.test(inner)) {
    const [intPart, decPart] = inner.split('.');
    const scale = 10 ** decPart.length;
    const sign = inner.startsWith('-') ? -1 : 1;
    const absInt = Math.abs(Number(intPart));
    const totalNum = sign * (absInt * scale + Number(decPart));
    return {
      valid: true,
      isFractionInput: false,
      isDecimalInput: true,
      unreduced: false,
      frac: makeFrac(totalNum, scale)
    };
  }

  return { valid: false };
}

function isSameFrac(a, b) {
  if (!a || !b) return false;
  return a.num === b.num && a.den === b.den;
}

function isOppositeSignFrac(actual, expected) {
  if (!actual || !expected || expected.num === 0) return false;
  return actual.num === -expected.num && actual.den === expected.den;
}

/**
 * 末尾の単位を切り出す（長い単位候補から優先マッチ）
 */
function extractTrailingUnit(normalizedStr, acceptedUnits = []) {
  const sortedUnits = [...acceptedUnits].sort((a, b) => b.length - a.length);
  const trimmed = normalizedStr.trim();

  for (let i = 0; i < sortedUnits.length; i += 1) {
    const u = normalizeMathInput(sortedUnits[i]);
    if (u && trimmed.toLowerCase().endsWith(u.toLowerCase())) {
      return {
        hasValidUnit: true,
        matchedUnit: u,
        valuePart: trimmed.slice(0, trimmed.length - u.length).trim()
      };
    }
  }

  // 想定外の単位文字が末尾についているかを判定（72picm2 のような pi 付き入力も考慮）
  const trailingUnitMatch = trimmed.match(
    /^([+-]?(?:[\d./π()\s]|pi)+)\s*([a-zA-Zぁ-んァ-ヶ一-龠][a-zA-Z0-9²³ぁ-んァ-ヶ一-龠]*)$/i
  );
  if (trailingUnitMatch) {
    return {
      hasValidUnit: false,
      wrongUnit: trailingUnitMatch[2],
      valuePart: trailingUnitMatch[1].trim()
    };
  }

  return {
    hasValidUnit: false,
    wrongUnit: '',
    valuePart: trimmed
  };
}

/**
 * 一次関数の右辺 ax + b を厳格解析する
 * （-2/3x + 4, (-2/3)x + 4, -(2/3)x + 4 に加え、-2x/3 + 4, x/2 - 3, -x/3 + 1 形式にも対応）
 */
function parseLinearExpression(rhsRaw) {
  const compact = rhsRaw.replace(/\s+/g, '');
  if (!compact) {
    return { valid: false };
  }

  // 未整理符号（+-, -+, ++, --）の検出
  const hasUnsimplifiedSign = /\+-|-\+|\+\+|--/.test(compact);
  // 1x, -1x, 1x/3, -1x/3 のような係数1の省略忘れ検出（11x や 1/2x は除外）
  const hasExplicitOneCoeff = /(?:^|[+\-(])1x(?:$|[+\-\/])/i.test(compact);
  // +0 や -0 の書き残し検出
  const hasTrailingZero = /[+-]0$/i.test(compact);

  // x を含むか判定
  const xIndex = compact.toLowerCase().indexOf('x');
  if (xIndex === -1) {
    const constParsed = parseStrictRational(compact);
    if (!constParsed.valid) return { valid: false };
    return {
      valid: true,
      slope: makeFrac(0, 1),
      intercept: constParsed.frac,
      unreducedSlope: false,
      unreducedIntercept: constParsed.unreduced,
      hasUnsimplifiedSign,
      hasExplicitOneCoeff,
      hasTrailingZero
    };
  }

  // x が複数回出現する未整理式（例: 2x + x + 3）は未整理として扱う
  if (compact.toLowerCase().indexOf('x', xIndex + 1) !== -1) {
    return { valid: false, unsimplifiedLikeTerms: true };
  }

  const coeffStrRaw = compact.slice(0, xIndex);
  const afterX = compact.slice(xIndex + 1);

  let slopeParsed;
  let restAfterSlope = afterX;

  // 分子に x がある分数係数パターン（例: -2x/3 + 4, x/2 - 3, -x/3 + 1, (-2x)/3 + 4, -(2x)/3 + 4）
  let numeratorCoeffRaw = null;
  let slashTail = null;

  if (afterX.startsWith('/')) {
    numeratorCoeffRaw = coeffStrRaw;
    slashTail = afterX;
  } else if (
    afterX.startsWith(')/') &&
    (coeffStrRaw.startsWith('(') || coeffStrRaw.startsWith('-(') || coeffStrRaw.startsWith('+('))
  ) {
    if (coeffStrRaw.startsWith('-(')) {
      const inner = coeffStrRaw.slice(2);
      if (inner === '' || inner === '+') {
        numeratorCoeffRaw = '-1';
      } else if (inner === '-') {
        numeratorCoeffRaw = '1';
      } else if (inner.startsWith('-')) {
        numeratorCoeffRaw = inner.slice(1);
      } else if (inner.startsWith('+')) {
        numeratorCoeffRaw = `-${inner.slice(1)}`;
      } else {
        numeratorCoeffRaw = `-${inner}`;
      }
    } else {
      const inner = coeffStrRaw.startsWith('+(') ? coeffStrRaw.slice(2) : coeffStrRaw.slice(1);
      numeratorCoeffRaw = inner;
    }
    slashTail = afterX.slice(1);
  }

  if (slashTail !== null) {
    const denomMatch = slashTail.match(/^\/(\([+-]?\d+\)|[+-]?\d+)(.*)$/);
    if (!denomMatch) {
      return { valid: false };
    }
    const denStr = denomMatch[1];
    restAfterSlope = denomMatch[2];

    let cleanedNum = numeratorCoeffRaw.replace(/\*|×/g, '');
    if (cleanedNum.startsWith('-(') && cleanedNum.endsWith(')')) {
      cleanedNum = `-${cleanedNum.slice(2, -1)}`;
    } else if (cleanedNum.startsWith('(') && cleanedNum.endsWith(')')) {
      cleanedNum = cleanedNum.slice(1, -1);
    }

    let numStr;
    if (cleanedNum === '' || cleanedNum === '+') {
      numStr = '1';
    } else if (cleanedNum === '-') {
      numStr = '-1';
    } else {
      numStr = cleanedNum;
    }

    slopeParsed = parseStrictRational(`${numStr}/${denStr}`);
  } else if (coeffStrRaw === '' || coeffStrRaw === '+') {
    slopeParsed = { valid: true, frac: makeFrac(1, 1), unreduced: false };
  } else if (coeffStrRaw === '-') {
    slopeParsed = { valid: true, frac: makeFrac(-1, 1), unreduced: false };
  } else {
    const cleanedCoeff = coeffStrRaw.replace(/\*|×/g, '');
    if (cleanedCoeff.startsWith('-(') && cleanedCoeff.endsWith(')')) {
      const innerFrac = parseStrictRational(cleanedCoeff.slice(2, -1));
      if (!innerFrac.valid) return { valid: false };
      slopeParsed = {
        valid: true,
        frac: makeFrac(-innerFrac.frac.num, innerFrac.frac.den),
        unreduced: innerFrac.unreduced
      };
    } else {
      slopeParsed = parseStrictRational(cleanedCoeff);
    }
  }

  if (!slopeParsed || !slopeParsed.valid) {
    return { valid: false };
  }

  let interceptParsed = { valid: true, frac: makeFrac(0, 1), unreduced: false };
  if (restAfterSlope.length > 0) {
    if (!restAfterSlope.startsWith('+') && !restAfterSlope.startsWith('-')) {
      return { valid: false };
    }
    // +-3 のような未整理符号ケースも数値自体は読み取って原因特定できるようにする
    const normalizedConst = restAfterSlope
      .replace(/^\+-/, '-')
      .replace(/^-\+/, '-')
      .replace(/^--/, '+');
    interceptParsed = parseStrictRational(normalizedConst);
    if (!interceptParsed.valid) {
      return { valid: false };
    }
  }

  return {
    valid: true,
    slope: slopeParsed.frac,
    intercept: interceptParsed.frac,
    unreducedSlope: Boolean(slopeParsed.unreduced),
    unreducedIntercept: Boolean(interceptParsed.unreduced),
    hasUnsimplifiedSign,
    hasExplicitOneCoeff,
    hasTrailingZero
  };
}

/**
 * ユーザーの解答・途中式メモ・チェックリスト・日本語分解を厳格採点する
 * @param {object} problem
 * @param {{ rawAnswer?: string, workMemo?: string, checkedItemIds?: Array<string>, decompositionAnswers?: Array<string> }} [submission]
 */
export function gradeAnswer(
  problem,
  {
    rawAnswer = '',
    workMemo = '',
    checkedItemIds = [],
    decompositionAnswers = []
  } = {}
) {
  const normalizedAns = normalizeMathInput(rawAnswer);
  const detectedBugSet = new Set();
  const notationWarnings = [];
  const diagnosticNotes = [];

  // 1. 途中式メモ（workMemo）の答案作法スキャン（× と - がカッコなしで隣接）
  const scannedMemo = normalizeWorkMemoForScan(workMemo);
  const scannedAnsForMult = normalizeWorkMemoForScan(rawAnswer);
  if (
    /(?:×|\*)\s*-\s*[0-9a-zA-Z(]/.test(scannedMemo) ||
    /(?:×|\*)\s*-\s*[0-9a-zA-Z(]/.test(scannedAnsForMult)
  ) {
    notationWarnings.push(
      '式の中で「×」と「-」がカッコなしで並んでいます。負の数を掛けるときは × (-3) のように必ずカッコをつけましょう。'
    );
  }

  // 2. 自己チェックリスト未確認数の集計
  const totalCheckItems = Array.isArray(problem?.checklistItems)
    ? problem.checklistItems.length
    : 0;
  const checkedSet = new Set(Array.isArray(checkedItemIds) ? checkedItemIds : []);
  let uncheckedCount = 0;
  if (totalCheckItems > 0) {
    for (let i = 0; i < problem.checklistItems.length; i += 1) {
      if (!checkedSet.has(problem.checklistItems[i].id)) {
        uncheckedCount += 1;
      }
    }
  }

  // 3. Stage 2 日本語分解ステップの記入チェック
  let missingDecomposition = false;
  if (Array.isArray(problem?.decompositionPrompts) && problem.decompositionPrompts.length > 0) {
    for (let i = 0; i < problem.decompositionPrompts.length; i += 1) {
      const ansText = decompositionAnswers[i];
      if (typeof ansText !== 'string' || ansText.trim().length === 0) {
        missingDecomposition = true;
      }
    }
    if (missingDecomposition) {
      detectedBugSet.add('b3');
    }
  }

  // 4. 問題タイプ別の厳格解答検証
  const cfg = problem?.inputConfig || {};
  const exp = problem?.expected || {};
  let isCorrect = false;
  let coreValueMatchedButIncomplete = false;
  let signFlipDetected = false;

  if (!normalizedAns) {
    isCorrect = false;
    detectedBugSet.add(problem?.targetBugs?.[0] || 'b1');
    diagnosticNotes.push('解答欄が空欄です。最後まで答えを書き切ってから採点してください。');
  } else if (cfg.kind === 'equation_x') {
    const varName = cfg.variable || 'x';
    const eqMatch = normalizedAns.match(/^([a-zA-Z])\s*=\s*(.+)$/);

    if (!eqMatch) {
      const bareParsed = parseStrictRational(normalizedAns);
      if (bareParsed.valid && isSameFrac(bareParsed.frac, exp.value)) {
        coreValueMatchedButIncomplete = true;
        detectedBugSet.add('b1');
        diagnosticNotes.push(
          `数値（${fracToPlain(exp.value)}）は合っていますが、先頭の「${varName} =」が抜けています（途中打ち切りバグ）。必ず「${exp.display}」まで書き切ってください。`
        );
      } else if (bareParsed.valid && isOppositeSignFrac(bareParsed.frac, exp.value)) {
        signFlipDetected = true;
        detectedBugSet.add('b1');
        detectedBugSet.add('b2');
        diagnosticNotes.push(
          `「${varName} =」が抜けており、さらに符号が逆（正負反転）になっています。移項やマイナス分配の符号を確認してください。`
        );
      } else {
        detectedBugSet.add('b1');
        diagnosticNotes.push(`方程式の解は「${varName} = ○」の形式で入力してください。`);
      }
    } else {
      const lhsVar = eqMatch[1].toLowerCase();
      const rhsStr = eqMatch[2].trim();

      if (lhsVar !== varName.toLowerCase()) {
        detectedBugSet.add('b1');
        diagnosticNotes.push(`文字が「${eqMatch[1]}」になっています。「${varName} = ○」の形で答えてください。`);
      } else {
        const rhsParsed = parseStrictRational(rhsStr);
        if (!rhsParsed.valid) {
          diagnosticNotes.push('右辺の数値・分数の形式が正しく読み取れません。計算結果を一つの整数または既約分数にまとめてください。');
        } else if (isSameFrac(rhsParsed.frac, exp.value)) {
          if (rhsParsed.unreduced) {
            coreValueMatchedButIncomplete = true;
            diagnosticNotes.push(
              rhsParsed.isDenOne
                ? `分母が 1 のまま残っています。「${exp.display}」のように整数まで整理してください。`
                : `値は等しいですが約分が完了していません。「${exp.display}」まで既約分数に約分してください。`
            );
          } else {
            isCorrect = true;
          }
        } else if (isOppositeSignFrac(rhsParsed.frac, exp.value)) {
          signFlipDetected = true;
          detectedBugSet.add('b2');
          diagnosticNotes.push(
            `絶対値は合っていますが符号（＋／−）が逆です。カッコ前のマイナス分配または移項した項の符号反転を見直してください。`
          );
        } else {
          for (let i = 0; i < (problem.targetBugs || []).length; i += 1) {
            detectedBugSet.add(problem.targetBugs[i]);
          }
          diagnosticNotes.push(
            `計算結果が一致しません（正解: ${exp.display}）。ノートの何行目で移項・通分・掛け算のズレが生じたか途中式と照合しましょう。`
          );
        }
      }
    }
  } else if (cfg.kind === 'pair_xy') {
    const xMatch = normalizedAns.match(/x\s*=\s*([^,;\s/]+(?:\/[^,;\s]+)?)/i);
    const yMatch = normalizedAns.match(/y\s*=\s*([^,;\s/]+(?:\/[^,;\s]+)?)/i);

    if (!xMatch || !yMatch) {
      const bareNums = normalizedAns.split(/[,/\s]+/).filter(Boolean);
      if (bareNums.length === 2) {
        const p1 = parseStrictRational(bareNums[0]);
        const p2 = parseStrictRational(bareNums[1]);
        if (p1.valid && p2.valid && isSameFrac(p1.frac, exp.x) && isSameFrac(p2.frac, exp.y)) {
          coreValueMatchedButIncomplete = true;
          detectedBugSet.add('b1');
          diagnosticNotes.push(
            `2つの数値は合っていますが、「x = ○, y = △」の変数表記が抜けています。どちらが何の個数か明確に書き切ってください。`
          );
        } else {
          detectedBugSet.add('b1');
          diagnosticNotes.push('連立方程式の解は「x = ○, y = △」の形で両方書いてください。');
        }
      } else {
        detectedBugSet.add('b1');
        diagnosticNotes.push('x だけで終わらず、「x = ○, y = △」の形で x と y の両方を答えてください。');
      }
    } else {
      const xParsed = parseStrictRational(xMatch[1]);
      const yParsed = parseStrictRational(yMatch[1]);

      if (!xParsed.valid || !yParsed.valid) {
        diagnosticNotes.push('x または y の数値形式が正しくありません。');
      } else {
        const xValOk = isSameFrac(xParsed.frac, exp.x);
        const yValOk = isSameFrac(yParsed.frac, exp.y);

        if (xValOk && yValOk) {
          if (xParsed.unreduced || yParsed.unreduced) {
            coreValueMatchedButIncomplete = true;
            diagnosticNotes.push(`約分が未完了です。「${exp.display}」まで整理してください。`);
          } else {
            isCorrect = true;
          }
        } else {
          if (isOppositeSignFrac(xParsed.frac, exp.x) || isOppositeSignFrac(yParsed.frac, exp.y)) {
            signFlipDetected = true;
            detectedBugSet.add('b2');
            diagnosticNotes.push('加減法の引き算または代入で符号反転ミスが起きています。');
          } else if (isSameFrac(xParsed.frac, exp.y) && isSameFrac(yParsed.frac, exp.x)) {
            detectedBugSet.add('b3');
            diagnosticNotes.push('x と y の値が入れ替わっています。最初に何を x, y と置いたか確認しましょう。');
          } else {
            detectedBugSet.add('b3');
            diagnosticNotes.push(`値が一致しません（正解: ${exp.display}）。元の2つの式に代入して検算しましょう。`);
          }
        }
      }
    }
  } else if (cfg.kind === 'linear_expr') {
    const eqIdx = normalizedAns.indexOf('=');
    if (eqIdx === -1) {
      const bareLine = parseLinearExpression(normalizedAns);
      if (
        bareLine.valid &&
        isSameFrac(bareLine.slope, exp.slope) &&
        isSameFrac(bareLine.intercept, exp.intercept)
      ) {
        coreValueMatchedButIncomplete = true;
        detectedBugSet.add('b1');
        diagnosticNotes.push(
          `右辺の式は合っていますが、先頭の「y =」が抜けています。直線の式は必ず「${exp.display}」と書き切ってください。`
        );
      } else {
        detectedBugSet.add('b1');
        diagnosticNotes.push('直線の式は「y = ax + b」の形で入力してください。');
      }
    } else {
      const lhs = normalizedAns.slice(0, eqIdx).trim();
      const rhs = normalizedAns.slice(eqIdx + 1).trim();

      if (lhs.toLowerCase() !== 'y') {
        detectedBugSet.add('b1');
        diagnosticNotes.push('左辺は「y =」として直線の式を表してください。');
      } else {
        const parsedLine = parseLinearExpression(rhs);
        if (!parsedLine.valid) {
          diagnosticNotes.push(
            parsedLine.unsimplifiedLikeTerms
              ? '同類項が整理されていません。「y = ax + b」の形までまとめてください。'
              : '右辺の一次式が読み取れません。「y = ax + b」の形で入力してください。'
          );
        } else {
          const slopeMatch = isSameFrac(parsedLine.slope, exp.slope);
          const interceptMatch = isSameFrac(parsedLine.intercept, exp.intercept);

          if (slopeMatch && interceptMatch) {
            if (parsedLine.hasUnsimplifiedSign) {
              coreValueMatchedButIncomplete = true;
              detectedBugSet.add('b2');
              diagnosticNotes.push(
                `「+ -」のような未整理の符号が残っています。「${exp.display}」のように符号を1つに整理してください。`
              );
            } else if (parsedLine.hasExplicitOneCoeff) {
              coreValueMatchedButIncomplete = true;
              diagnosticNotes.push(`文字の前の係数 1 は省略し、「${exp.display}」と書いてください。`);
            } else if (parsedLine.hasTrailingZero) {
              coreValueMatchedButIncomplete = true;
              diagnosticNotes.push(`末尾の「+ 0」は省略して整理してください。`);
            } else if (parsedLine.unreducedSlope || parsedLine.unreducedIntercept) {
              coreValueMatchedButIncomplete = true;
              diagnosticNotes.push(`分数係数または切片の約分が未完了です。「${exp.display}」まで約分してください。`);
            } else {
              isCorrect = true;
            }
          } else {
            if (
              isOppositeSignFrac(parsedLine.slope, exp.slope) ||
              isOppositeSignFrac(parsedLine.intercept, exp.intercept)
            ) {
              signFlipDetected = true;
              detectedBugSet.add('b2');
              diagnosticNotes.push(
                !slopeMatch && isOppositeSignFrac(parsedLine.slope, exp.slope)
                  ? '傾き a の符号が逆になっています。(y2 - y1)/(x2 - x1) の引き算の向きと負の数の処理を確認してください。'
                  : '傾きは合っていますが、切片 b の符号が逆です。座標を代入して移項する際の符号を確認してください。'
              );
            } else {
              detectedBugSet.add('b2');
              diagnosticNotes.push(
                `式が一致しません（正解: ${exp.display}）。求めた式に問題文の2点を代入して両方成り立つか検算しましょう。`
              );
            }
          }
        }
      }
    }
  } else if (cfg.kind === 'pi_volume') {
    const unitInfo = extractTrailingUnit(normalizedAns, cfg.acceptedUnits || ['cm³', 'cm3']);
    const bodyStr = unitInfo.valuePart.replace(/\s+/g, '').replace(/pi/gi, 'π');
    const hasPi = bodyStr.includes('π');
    const numStr = bodyStr.replace(/π/g, '').replace(/\*|×/g, '');

    let coeffParsed;
    if (hasPi && (numStr === '' || numStr === '+')) {
      coeffParsed = { valid: true, frac: makeFrac(1, 1), unreduced: false };
    } else if (hasPi && numStr === '-') {
      coeffParsed = { valid: true, frac: makeFrac(-1, 1), unreduced: false };
    } else {
      coeffParsed = parseStrictRational(numStr);
    }

    if (!coeffParsed.valid) {
      detectedBugSet.add('b5');
      diagnosticNotes.push('体積の数値が正しく読み取れません。「○π cm³」の形で入力してください。');
    } else {
      const coeffMatches = isSameFrac(coeffParsed.frac, exp.coeff);
      const threeTimesCone =
        exp.isCone &&
        coeffParsed.frac.den === exp.coeff.den &&
        coeffParsed.frac.num === exp.coeff.num * 3;

      if (coeffMatches) {
        if (!hasPi) {
          coreValueMatchedButIncomplete = true;
          detectedBugSet.add('b5');
          detectedBugSet.add('b1');
          diagnosticNotes.push(
            `数値（${fracToPlain(exp.coeff)}）は合っていますが、円周率「π」が抜けています。「${exp.display}」と書いてください。`
          );
        } else if (!unitInfo.hasValidUnit) {
          coreValueMatchedButIncomplete = true;
          detectedBugSet.add('b1');
          diagnosticNotes.push(
            unitInfo.wrongUnit
              ? `単位が「${unitInfo.wrongUnit}」になっています。体積なので「cm³」（cm3 可）をつけてください。`
              : `「${fracToPlain(exp.coeff)}π」の数値計算は正解ですが、単位「cm³」が抜けています（書き切り不備）。`
          );
        } else if (coeffParsed.unreduced) {
          coreValueMatchedButIncomplete = true;
          diagnosticNotes.push(`係数の約分が完了していません。「${exp.display}」まで整理してください。`);
        } else {
          isCorrect = true;
        }
      } else if (threeTimesCone) {
        detectedBugSet.add('b5');
        diagnosticNotes.push(
          `ちょうど3倍の値になっています。円錐の体積公式の「× 1/3」を掛け忘れていないか確認してください（正解: ${exp.display}）。`
        );
      } else if (isOppositeSignFrac(coeffParsed.frac, exp.coeff)) {
        signFlipDetected = true;
        detectedBugSet.add('b2');
        diagnosticNotes.push('体積は正の値になります。引き算の順序（大きい立体 − 小さい立体）を確認してください。');
      } else {
        detectedBugSet.add('b5');
        diagnosticNotes.push(
          `体積の値が一致しません（正解: ${exp.display}）。ノートに描いた見取り図の「半径 r（2乗する値）」と「高さ h」を取り違えていないか確認しましょう。`
        );
      }
    }
  } else {
    // kind === 'number'
    let valueToken = normalizedAns;
    if (cfg.requireUnit) {
      const unitInfo = extractTrailingUnit(normalizedAns, cfg.acceptedUnits || [cfg.unit]);
      valueToken = unitInfo.valuePart;
      const numParsed = parseStrictRational(valueToken);

      if (!numParsed.valid) {
        for (let i = 0; i < (problem?.targetBugs || []).length; i += 1) {
          detectedBugSet.add(problem.targetBugs[i]);
        }
        diagnosticNotes.push(`数値と単位（${cfg.unit}）を正しく入力してください（例: ${cfg.placeholder.replace('例: ', '')}）。`);
      } else if (isSameFrac(numParsed.frac, exp.value)) {
        if (!unitInfo.hasValidUnit) {
          coreValueMatchedButIncomplete = true;
          detectedBugSet.add('b1');
          diagnosticNotes.push(
            unitInfo.wrongUnit
              ? `数値は正解ですが単位が「${unitInfo.wrongUnit}」になっています。正しくは「${exp.display}」です。`
              : `数値（${fracToPlain(exp.value)}）は正解ですが、単位「${cfg.unit}」が抜けています（途中打ち切りバグ）。必ず単位まで書き切ってください。`
          );
        } else if (numParsed.unreduced) {
          coreValueMatchedButIncomplete = true;
          diagnosticNotes.push(`約分が未完了です。「${exp.display}」の形まで整理してください。`);
        } else {
          isCorrect = true;
        }
      } else if (isOppositeSignFrac(numParsed.frac, exp.value)) {
        signFlipDetected = true;
        detectedBugSet.add('b2');
        diagnosticNotes.push('絶対値は合っていますが符号が逆です。増加量や移項の符号を確認してください。');
      } else {
        for (let i = 0; i < (problem?.targetBugs || []).length; i += 1) {
          detectedBugSet.add(problem.targetBugs[i]);
        }
        diagnosticNotes.push(
          `答えが一致しません（正解: ${exp.display}）。途中式と図の条件を1つずつ確認しましょう。`
        );
      }
    } else {
      const numParsed = parseStrictRational(valueToken);
      if (!numParsed.valid) {
        for (let i = 0; i < (problem?.targetBugs || []).length; i += 1) {
          detectedBugSet.add(problem.targetBugs[i]);
        }
        diagnosticNotes.push('整数または既約分数で数値を入力してください。');
      } else if (isSameFrac(numParsed.frac, exp.value)) {
        if (numParsed.unreduced) {
          coreValueMatchedButIncomplete = true;
          diagnosticNotes.push(`約分が未完了です。「${exp.display}」まで整理してください。`);
        } else {
          isCorrect = true;
        }
      } else if (isOppositeSignFrac(numParsed.frac, exp.value)) {
        signFlipDetected = true;
        detectedBugSet.add('b2');
        diagnosticNotes.push(
          `絶対値（${Math.abs(exp.value.num)}）は合っていますが、符号（＋／−）が反転しています（正解: ${exp.display}）。`
        );
      } else {
        for (let i = 0; i < (problem?.targetBugs || []).length; i += 1) {
          detectedBugSet.add(problem.targetBugs[i]);
        }
        diagnosticNotes.push(`計算結果が一致しません（正解: ${exp.display}）。途中式の符号と数値を確認しましょう。`);
      }
    }
  }

  // 5. クリーン合格判定とステータス決定
  const isCleanPass =
    isCorrect &&
    notationWarnings.length === 0 &&
    uncheckedCount === 0 &&
    !missingDecomposition;

  const status = !isCorrect ? 'wrong' : isCleanPass ? 'perfect' : 'needs_polish';

  // 6. できた点（goodPoint：事実ベース1文）と改善点（improvementLines：最大3行以内）の組み立て
  let goodPoint = '';
  const improvementLines = [];

  if (status === 'perfect') {
    if (cfg.kind === 'equation_x') {
      goodPoint = '符号処理・約分から最後の「x = ○」の書き切り、途中式チェックまで完璧に完結できています。';
    } else if (problem.originStage === 2) {
      goodPoint = '問題文の日本語分解から立式・計算・単位（変数）の記述まで、手順を飛ばさず完答できています。';
    } else if (problem.requiresNotebookDiagram) {
      goodPoint = 'ノート作図による条件整理から計算・単位の書き切りまで、実戦で減点されない答案が作れています。';
    } else {
      goodPoint = '符号ミスしやすい急所を正確に処理し、答案の形式チェックまでミスなく解き切れています。';
    }
    improvementLines.push('この「1行1操作・最後の形式確認」の手順を維持して次の問題へ進みましょう。');
  } else if (status === 'needs_polish') {
    goodPoint = `答えの「${exp.display}」自体は正確に導き出せています。`;
    if (missingDecomposition) {
      improvementLines.push(
        '【立式フリーズ予防】初見の応用問題でも手が止まらないよう、①何を文字で置くか ②何と何が＝になるかの日本語分解欄も埋める習慣をつけましょう。'
      );
    }
    for (let i = 0; i < notationWarnings.length; i += 1) {
      improvementLines.push(notationWarnings[i]);
    }
    if (uncheckedCount > 0) {
      improvementLines.push(
        `途中式・作図の自己チェック項目が ${uncheckedCount} 個未確認です。クリーン合格には全項目の確認が必要です。`
      );
    }
  } else {
    // status === 'wrong'
    if (coreValueMatchedButIncomplete) {
      goodPoint = '途中の数値計算そのものは合っており、正解まであと1ステップのところまで到達しています。';
    } else if (signFlipDetected) {
      goodPoint = '数値の絶対値（大きさ）は正しく計算できており、解法の方針は合っています。';
    } else if (
      Array.isArray(problem?.decompositionPrompts) &&
      !missingDecomposition
    ) {
      goodPoint = 'いきなり式を作らず、問題文を日本語で分解して整理するステップを実行できています。';
    } else if (totalCheckItems > 0 && uncheckedCount === 0) {
      goodPoint = '途中式や作図のチェックポイントを意識しながら最後まで解答を書き出せています。';
    } else {
      goodPoint = '白紙にせず自分の手で計算を進めて解答を入力できています。';
    }

    for (let i = 0; i < diagnosticNotes.length; i += 1) {
      improvementLines.push(diagnosticNotes[i]);
    }
    if (missingDecomposition && improvementLines.length < 3) {
      improvementLines.push(
        '先に「①何を文字で置くか」「②何と何が＝か」を日本語分解欄に書き出してから立式しましょう。'
      );
    }
    for (let i = 0; i < notationWarnings.length && improvementLines.length < 3; i += 1) {
      improvementLines.push(notationWarnings[i]);
    }
    if (problem?.pitfallFocus && improvementLines.length < 3) {
      improvementLines.push(problem.pitfallFocus);
    }
  }

  return {
    isCorrect,
    isCleanPass,
    status,
    detectedBugIds: Array.from(detectedBugSet),
    notationWarnings,
    uncheckedCount,
    goodPoint,
    improvementLines: improvementLines.slice(0, 3),
    expectedDisplay: exp.display || '',
    expectedLatex: exp.latex || ''
  };
}
