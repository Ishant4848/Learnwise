/**
 * Safe Deterministic Math Solver & Answer Verifier
 * Supports arithmetic expressions (order of operations, parentheses, exponents, sqrt),
 * percentages ("25% of 200"), averages ("mean of 4, 8, 12"), and 1-variable linear equations.
 * Uses a pure recursive-descent parser — NEVER uses eval() or Function().
 */

function formatNumber(n) {
  if (!Number.isFinite(n)) return String(n);
  if (Math.abs(n) < 1e-12) return '0';
  const rounded = Math.round(n * 1e10) / 1e10;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

function tokenize(expr, varName = null) {
  const tokens = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }

    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      let dotCount = 0;
      while (i < expr.length && /[0-9.]/.test(expr[i])) {
        if (expr[i] === '.') dotCount += 1;
        if (dotCount > 1) throw new Error('Invalid decimal number format.');
        numStr += expr[i];
        i += 1;
      }
      const value = Number(numStr);
      if (!Number.isFinite(value)) throw new Error(`Invalid number: ${numStr}`);
      tokens.push({ type: 'num', value });
      continue;
    }

    if (/[a-zA-Z]/.test(ch)) {
      let word = '';
      while (i < expr.length && /[a-zA-Z]/.test(expr[i])) {
        word += expr[i];
        i += 1;
      }
      const lower = word.toLowerCase();
      if (['sqrt', 'abs', 'round', 'floor', 'ceil'].includes(lower)) {
        tokens.push({ type: 'func', value: lower });
      } else if (lower === 'pi') {
        tokens.push({ type: 'num', value: Math.PI });
      } else if (varName && lower === varName.toLowerCase()) {
        tokens.push({ type: 'var', value: lower });
      } else if (!varName && word.length === 1) {
        tokens.push({ type: 'var', value: lower });
      } else {
        throw new Error(`Unsupported symbol "${word}". Try standard math operators, sqrt(), or a single variable like x.`);
      }
      continue;
    }

    if ('+-*/^()%'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i += 1;
      continue;
    }

    throw new Error(`Unexpected character "${ch}" in math expression.`);
  }

  // Insert implicit multiplication tokens: e.g. 2x -> 2 * x, 3(4+1) -> 3 * (4+1), (a)(b) -> (a)*(b)
  const expanded = [];
  for (let idx = 0; idx < tokens.length; idx += 1) {
    const curr = tokens[idx];
    const prev = expanded[expanded.length - 1];
    if (prev) {
      const prevIsValue =
        prev.type === 'num' ||
        prev.type === 'var' ||
        (prev.type === 'op' && prev.value === ')');
      const currStartsValue =
        curr.type === 'num' ||
        curr.type === 'var' ||
        curr.type === 'func' ||
        (curr.type === 'op' && curr.value === '(');
      if (prevIsValue && currStartsValue) {
        expanded.push({ type: 'op', value: '*' });
      }
    }
    expanded.push(curr);
  }

  return expanded;
}

/**
 * Evaluates a tokenized expression into a linear form { a, b } representing a*x + b.
 */
function parseLinearExpression(tokens) {
  let pos = 0;

  function peek() {
    return tokens[pos] || null;
  }

  function consume() {
    const t = tokens[pos];
    pos += 1;
    return t;
  }

  function add(l, r) {
    return { a: l.a + r.a, b: l.b + r.b };
  }

  function sub(l, r) {
    return { a: l.a - r.a, b: l.b - r.b };
  }

  function mul(l, r) {
    if (l.a !== 0 && r.a !== 0) {
      throw new Error('Only linear equations (degree 1) are supported by the equation solver.');
    }
    if (l.a === 0) return { a: l.b * r.a, b: l.b * r.b };
    return { a: l.a * r.b, b: l.b * r.b };
  }

  function div(l, r) {
    if (r.a !== 0) {
      throw new Error('Dividing by a variable expression is not supported in linear mode.');
    }
    if (Math.abs(r.b) < 1e-12) {
      throw new Error('Division by zero is undefined.');
    }
    return { a: l.a / r.b, b: l.b / r.b };
  }

  function parseAddSub() {
    let left = parseMulDiv();
    while (peek()?.type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const right = parseMulDiv();
      left = op === '+' ? add(left, right) : sub(left, right);
    }
    return left;
  }

  function parseMulDiv() {
    let left = parsePower();
    while (
      peek()?.type === 'op' &&
      (peek().value === '*' || peek().value === '/' || peek().value === '%')
    ) {
      const op = consume().value;
      const right = parsePower();
      if (op === '*') left = mul(left, right);
      else if (op === '/') left = div(left, right);
      else {
        if (left.a !== 0 || right.a !== 0) {
          throw new Error('Modulo (%) is only supported on constant numbers.');
        }
        if (right.b === 0) throw new Error('Modulo by zero is undefined.');
        left = { a: 0, b: left.b % right.b };
      }
    }
    return left;
  }

  function parsePower() {
    const base = parseUnary();
    if (peek()?.type === 'op' && peek().value === '^') {
      consume();
      const exp = parsePower();
      if (base.a !== 0 || exp.a !== 0) {
        throw new Error('Exponents on variables are not supported in linear mode.');
      }
      const val = Math.pow(base.b, exp.b);
      if (!Number.isFinite(val)) throw new Error('Exponent result is out of numeric range.');
      return { a: 0, b: val };
    }
    return base;
  }

  function parseUnary() {
    if (peek()?.type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const val = parseUnary();
      return op === '-' ? { a: -val.a, b: -val.b } : val;
    }
    return parsePrimary();
  }

  function parsePrimary() {
    const t = peek();
    if (!t) throw new Error('Unexpected end of expression.');

    if (t.type === 'num') {
      consume();
      // Handle trailing % percentage (e.g., 25% -> 0.25) when not followed by a value
      if (peek()?.type === 'op' && peek().value === '%') {
        const afterPct = tokens[pos + 1];
        if (!afterPct || (afterPct.type === 'op' && '+-*/^)'.includes(afterPct.value))) {
          consume();
          return { a: 0, b: t.value / 100 };
        }
      }
      return { a: 0, b: t.value };
    }

    if (t.type === 'var') {
      consume();
      return { a: 1, b: 0 };
    }

    if (t.type === 'func') {
      const fn = consume().value;
      if (peek()?.type !== 'op' || peek().value !== '(') {
        throw new Error(`Function ${fn} must be followed by parentheses, e.g. ${fn}(16).`);
      }
      consume(); // '('
      const arg = parseAddSub();
      if (peek()?.type !== 'op' || peek().value !== ')') {
        throw new Error(`Missing closing parenthesis for ${fn}(...).`);
      }
      consume(); // ')'
      if (arg.a !== 0) {
        throw new Error(`Cannot apply ${fn}() to an unknown variable.`);
      }
      if (fn === 'sqrt') {
        if (arg.b < 0) throw new Error('Cannot take real square root of a negative number.');
        return { a: 0, b: Math.sqrt(arg.b) };
      }
      if (fn === 'abs') return { a: 0, b: Math.abs(arg.b) };
      if (fn === 'round') return { a: 0, b: Math.round(arg.b) };
      if (fn === 'floor') return { a: 0, b: Math.floor(arg.b) };
      if (fn === 'ceil') return { a: 0, b: Math.ceil(arg.b) };
    }

    if (t.type === 'op' && t.value === '(') {
      consume();
      const inner = parseAddSub();
      if (peek()?.type !== 'op' || peek().value !== ')') {
        throw new Error('Mismatched parentheses: missing ")".');
      }
      consume();
      return inner;
    }

    throw new Error(`Unexpected token "${t.value}".`);
  }

  const result = parseAddSub();
  if (pos < tokens.length) {
    throw new Error(`Unexpected trailing token "${tokens[pos].value}".`);
  }
  return result;
}

function cleanPromptPrefix(raw) {
  return String(raw || '')
    .trim()
    .replace(/^(please\s+)?(what\s+is|calculate|compute|evaluate|solve|find)\s+/i, '')
    .replace(/[?]+$/, '')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .trim();
}

function formatLinearSide(coeff, constant, varName) {
  const parts = [];
  if (Math.abs(coeff) > 1e-12) {
    const cStr = formatNumber(coeff);
    if (cStr === '1') parts.push(varName);
    else if (cStr === '-1') parts.push(`-${varName}`);
    else parts.push(`${cStr}${varName}`);
  }
  if (Math.abs(constant) > 1e-12 || parts.length === 0) {
    const kStr = formatNumber(Math.abs(constant));
    if (parts.length === 0) {
      parts.push(formatNumber(constant));
    } else {
      parts.push(constant >= 0 ? `+ ${kStr}` : `- ${kStr}`);
    }
  }
  return parts.join(' ');
}

/**
 * Solves a simple math problem deterministically and returns the exact answer + steps.
 */
export function solveMathProblem(rawProblem) {
  const original = String(rawProblem || '').trim();
  if (!original) {
    throw new Error('Please enter a math expression or equation to solve.');
  }

  const cleaned = cleanPromptPrefix(original);

  // 1. Percentage pattern: "25% of 200"
  const pctMatch = cleaned.match(/^(-?\d+(?:\.\d+)?)\s*%\s+of\s+(-?\d+(?:\.\d+)?)$/i);
  if (pctMatch) {
    const pct = Number(pctMatch[1]);
    const whole = Number(pctMatch[2]);
    const answerNum = (pct / 100) * whole;
    const answer = formatNumber(answerNum);
    return {
      ok: true,
      problem_type: 'percentage',
      normalized_problem: `${pct}% of ${whole}`,
      answer,
      numeric_value: answerNum,
      steps: [
        `Convert ${pct}% into a decimal: ${pct} / 100 = ${formatNumber(pct / 100)}.`,
        `Multiply by ${whole}: ${formatNumber(pct / 100)} × ${whole} = ${answer}.`,
      ],
    };
  }

  // 2. Average / Mean pattern: "average of 4, 8, 12" or "mean of 4 8 12"
  const avgMatch = cleaned.match(/^(?:average|mean)\s+(?:of\s+)?([0-9.,\s-]+)$/i);
  if (avgMatch) {
    const nums = avgMatch[1]
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number);
    if (nums.length === 0 || nums.some((n) => !Number.isFinite(n))) {
      throw new Error('Could not parse numbers for average/mean.');
    }
    const sum = nums.reduce((acc, v) => acc + v, 0);
    const mean = sum / nums.length;
    const answer = formatNumber(mean);
    return {
      ok: true,
      problem_type: 'statistics_mean',
      normalized_problem: `mean(${nums.join(', ')})`,
      answer,
      numeric_value: mean,
      steps: [
        `Add all ${nums.length} numbers: ${nums.join(' + ')} = ${formatNumber(sum)}.`,
        `Divide the sum by ${nums.length}: ${formatNumber(sum)} / ${nums.length} = ${answer}.`,
      ],
    };
  }

  // 3. Linear Equation: "LHS = RHS"
  if (cleaned.includes('=')) {
    const sides = cleaned.split('=');
    if (sides.length !== 2 || !sides[0].trim() || !sides[1].trim()) {
      throw new Error('Equation must have exactly one "=" sign with expressions on both sides.');
    }
    const varMatch = cleaned.match(/[a-zA-Z]+/g)?.find((w) => !['sqrt', 'abs', 'round', 'floor', 'ceil', 'pi'].includes(w.toLowerCase()));
    const varName = varMatch && varMatch.length === 1 ? varMatch.toLowerCase() : 'x';

    const lhs = parseLinearExpression(tokenize(sides[0], varName));
    const rhs = parseLinearExpression(tokenize(sides[1], varName));

    const netA = lhs.a - rhs.a;
    const netConst = rhs.b - lhs.b; // netA * varName = netConst

    if (Math.abs(netA) < 1e-12) {
      const identity = Math.abs(netConst) < 1e-12;
      return {
        ok: true,
        problem_type: 'linear_equation',
        normalized_problem: cleaned,
        answer: identity ? 'Infinitely many solutions (identity)' : 'No solution',
        numeric_value: null,
        steps: [
          `Simplify left side: ${formatLinearSide(lhs.a, lhs.b, varName)}`,
          `Simplify right side: ${formatLinearSide(rhs.a, rhs.b, varName)}`,
          `The ${varName} terms cancel out, leaving ${formatNumber(lhs.b)} = ${formatNumber(rhs.b)}.`,
        ],
      };
    }

    const solutionVal = netConst / netA;
    const solutionStr = formatNumber(solutionVal);
    return {
      ok: true,
      problem_type: 'linear_equation',
      normalized_problem: cleaned,
      variable: varName,
      answer: `${varName} = ${solutionStr}`,
      numeric_value: solutionVal,
      steps: [
        `Original equation: ${sides[0].trim()} = ${sides[1].trim()}`,
        `Simplify both sides: ${formatLinearSide(lhs.a, lhs.b, varName)} = ${formatLinearSide(rhs.a, rhs.b, varName)}`,
        `Group ${varName} terms on the left and constants on the right: ${formatNumber(netA)}${varName} = ${formatNumber(netConst)}`,
        `Divide both sides by ${formatNumber(netA)}: ${varName} = ${solutionStr}`,
      ],
    };
  }

  // 4. Arithmetic Expression
  const expr = parseLinearExpression(tokenize(cleaned, null));
  if (expr.a !== 0) {
    throw new Error('To solve for a variable, include an "=" sign (for example: 2x + 5 = 15).');
  }
  const answer = formatNumber(expr.b);
  return {
    ok: true,
    problem_type: 'arithmetic',
    normalized_problem: cleaned,
    answer,
    numeric_value: expr.b,
    steps: [
      `Expression: ${cleaned}`,
      'Apply standard order of operations: parentheses, exponents/functions, multiplication & division, then addition & subtraction.',
      `Verified exact result: ${answer}`,
    ],
  };
}

/**
 * Checks whether a learner's math answer matches the exact solution.
 */
export function verifyMathAnswer(problemOrSolution, learnerResponse) {
  const solved =
    typeof problemOrSolution === 'string'
      ? solveMathProblem(problemOrSolution)
      : problemOrSolution;

  const text = String(learnerResponse || '').trim();
  if (!text) {
    return { isCorrect: false, parsedValue: null, expectedAnswer: solved.answer };
  }

  // Extract numeric value from learner response like "x = 5", "5", "5.0"
  const cleanedResp = text.replace(/^[a-zA-Z]\s*=\s*/, '').trim();
  let learnerNumeric = null;
  try {
    const parsed = parseLinearExpression(tokenize(cleanedResp, null));
    if (parsed.a === 0) {
      learnerNumeric = parsed.b;
    }
  } catch {
    const match = text.match(/-?\d+(?:\.\d+)?/);
    if (match) learnerNumeric = Number(match[0]);
  }

  if (solved.numeric_value !== null && learnerNumeric !== null && Number.isFinite(learnerNumeric)) {
    const isCorrect = Math.abs(learnerNumeric - solved.numeric_value) < 1e-6;
    return {
      isCorrect,
      parsedValue: formatNumber(learnerNumeric),
      expectedAnswer: solved.answer,
      solved,
    };
  }

  const normalizedMatch =
    text.toLowerCase().replace(/\s+/g, '') === String(solved.answer).toLowerCase().replace(/\s+/g, '');

  return {
    isCorrect: normalizedMatch,
    parsedValue: text,
    expectedAnswer: solved.answer,
    solved,
  };
}
