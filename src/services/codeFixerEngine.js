import vm from 'node:vm';

/**
 * Safe Static Code Analyzer & Common-Bug Fixer.
 * Parses / inspects code WITHOUT executing any learner-submitted code.
 * Works alongside Gemini AI (and provides deterministic fallback fixes when offline).
 */

function checkJavaScriptSyntax(code) {
  try {
    // Compiling a vm.Script checks syntax only — it is NEVER executed.
    new vm.Script(code);
    return { valid: true, error: null };
  } catch (err) {
    return { valid: false, error: err?.message || 'JavaScript syntax error' };
  }
}

export function detectProblemIntent(inputText, requestedMode = 'auto') {
  if (requestedMode && requestedMode !== 'auto') {
    return requestedMode;
  }
  const text = String(inputText || '').trim();
  const hasCodeIndicators =
    /\n/.test(text) ||
    /\b(function|def|const|let|var|return|for|while|if|elif|print|console\.log|public\s+class|#include|int\s+main|System\.out)\b/.test(
      text
    ) ||
    /[;{}]/.test(text);

  if (hasCodeIndicators) {
    return 'code';
  }

  const looksLikeMath =
    /^(?:please\s+)?(?:what\s+is|calculate|compute|evaluate|solve|find|average|mean)\b/i.test(text) ||
    /\d+\s*%\s+of\s+\d+/i.test(text) ||
    /\bsqrt\s*\(/i.test(text) ||
    (/^[\d\sa-zA-Z+\-*/^().%=]+$/.test(text) && /[\d]/.test(text) && /[+\-*/^=]/.test(text));

  if (looksLikeMath) {
    return 'math';
  }

  return 'concept';
}

function fixJavaScriptCode(code) {
  const issues = [];
  const lines = code.split('\n');
  const fixedLines = [];

  for (let i = 0; i < lines.length; i += 1) {
    let line = lines[i];
    const lineNum = i + 1;

    // 1. Assignment inside if/while condition: if (x = 5) -> if (x === 5)
    if (/\b(if|while)\s*\(([^()]*[^=!<>])=([^=][^()]*)\)/.test(line)) {
      line = line.replace(/\b(if|while)\s*\(([^()]*[^=!<>])=([^=][^()]*)\)/g, '$1 ($2===$3)');
      issues.push(`Line ${lineNum}: Replaced assignment '=' with strict equality '===' inside condition.`);
    }

    // 2. Binary search off-by-one: high = arr.length -> high = arr.length - 1
    if (/\b(high|right|end)\s*=\s*([a-zA-Z_]\w*)\.length\s*;?\s*$/.test(line)) {
      line = line.replace(
        /\b(high|right|end)\s*=\s*([a-zA-Z_]\w*)\.length(\s*;?\s*)$/,
        '$1 = $2.length - 1$3'
      );
      issues.push(
        `Line ${lineNum}: Arrays are 0-indexed, so the last valid index is '.length - 1' (using '.length' causes an out-of-bounds access).`
      );
    }

    // 3. Binary search infinite loop: low = mid -> low = mid + 1
    if (/\blow\s*=\s*mid\s*;?\s*$/.test(line)) {
      line = line.replace(/\blow\s*=\s*mid(\s*;?\s*)$/, 'low = mid + 1$1');
      issues.push(`Line ${lineNum}: Changed 'low = mid' to 'low = mid + 1' so binary search does not loop infinitely.`);
    }

    // 4. Binary search float mid: (low + high) / 2 without Math.floor
    if (/=\s*\(?\s*low\s*\+\s*high\s*\)?\s*\/\s*2\b/.test(line) && !/Math\.floor/.test(line)) {
      line = line.replace(
        /=\s*\(?\s*low\s*\+\s*high\s*\)?\s*\/\s*2/,
        '= low + Math.floor((high - low) / 2)'
      );
      issues.push(
        `Line ${lineNum}: Used integer floor division 'low + Math.floor((high - low) / 2)' so 'mid' is always a valid integer index.`
      );
    }

    // 5. Loop off-by-one: i <= arr.length -> i < arr.length
    if (/(\w+)\s*<=\s*([a-zA-Z_]\w*)\.length\b/.test(line)) {
      line = line.replace(/(\w+)\s*<=\s*([a-zA-Z_]\w*)\.length\b/g, '$1 < $2.length');
      issues.push(`Line ${lineNum}: Changed '<= .length' to '< .length' to prevent reading past the last element.`);
    }

    // 6. Security: element.innerHTML = ... -> element.textContent = ...
    if (/\.innerHTML\s*=/.test(line)) {
      line = line.replace(/\.innerHTML\s*=/g, '.textContent =');
      issues.push(`Line ${lineNum}: Replaced '.innerHTML' with '.textContent' to prevent XSS script injection.`);
    }

    fixedLines.push(line);
  }

  let fixedCode = fixedLines.join('\n');
  let syntaxBefore = checkJavaScriptSyntax(code);
  let syntaxAfter = checkJavaScriptSyntax(fixedCode);

  // Try balancing missing closing braces if syntax error mentions unexpected end
  if (!syntaxAfter.valid && /Unexpected end|missing \}/i.test(syntaxAfter.error || '')) {
    const opens = (fixedCode.match(/\{/g) || []).length;
    const closes = (fixedCode.match(/\}/g) || []).length;
    if (opens > closes) {
      fixedCode += '\n' + '}'.repeat(opens - closes);
      issues.push(`Added ${opens - closes} missing closing brace(s) '}'.`);
      syntaxAfter = checkJavaScriptSyntax(fixedCode);
    }
  }

  if (!syntaxBefore.valid && issues.length === 0) {
    issues.push(`Syntax check failed: ${syntaxBefore.error}`);
  }

  return {
    language: 'javascript',
    syntaxBefore,
    syntaxAfter,
    issues,
    fixedCode,
  };
}

function fixPythonCode(code) {
  const issues = [];
  const lines = code.split('\n');
  const fixedLines = [];

  for (let i = 0; i < lines.length; i += 1) {
    let line = lines[i];
    const lineNum = i + 1;
    const trimmed = line.trim();

    // 1. Missing colon on def / if / elif / else / for / while
    if (
      /^(def|if|elif|else|for|while)\b/.test(trimmed) &&
      !trimmed.endsWith(':') &&
      !trimmed.includes('#')
    ) {
      line = line.replace(/\s*$/, ':');
      issues.push(`Line ${lineNum}: Added missing ':' at the end of the Python block header.`);
    }

    // 2. Assignment '=' inside if / elif / while
    if (/^\s*(if|elif|while)\b.*[^=!<>]=[^=]/.test(line)) {
      line = line.replace(/^(\s*(?:if|elif|while)\b[^:=]*?[^=!<>])=([^=])/, '$1==$2');
      issues.push(`Line ${lineNum}: Replaced '=' with '==' for comparison in Python condition.`);
    }

    // 3. Binary search float division (low + high) / 2 -> (low + high) // 2
    if (/=\s*\(?\s*low\s*\+\s*high\s*\)?\s*\/\s*2\b/.test(line) && !/\/\//.test(line)) {
      line = line.replace(/=\s*\(?\s*low\s*\+\s*high\s*\)?\s*\/\s*2/, '= (low + high) // 2');
      issues.push(`Line ${lineNum}: Used integer floor division '// 2' instead of float '/' for list indexing.`);
    }

    // 4. high = len(arr) -> high = len(arr) - 1
    if (/\b(high|right|end)\s*=\s*len\(([a-zA-Z_]\w*)\)\s*$/.test(line)) {
      line = line.replace(/\b(high|right|end)\s*=\s*len\(([a-zA-Z_]\w*)\)\s*$/, '$1 = len($2) - 1');
      issues.push(`Line ${lineNum}: Subtracted 1 from len(...) because Python lists are 0-indexed.`);
    }

    // 5. low = mid -> low = mid + 1
    if (/\blow\s*=\s*mid\s*$/.test(line)) {
      line = line.replace(/\blow\s*=\s*mid\s*$/, 'low = mid + 1');
      issues.push(`Line ${lineNum}: Updated 'low = mid' to 'low = mid + 1' to prevent an infinite loop.`);
    }

    fixedLines.push(line);
  }

  return {
    language: 'python',
    syntaxBefore: null,
    syntaxAfter: null,
    issues,
    fixedCode: fixedLines.join('\n'),
  };
}

function fixCLikeCode(code, language) {
  const issues = [];
  const lines = code.split('\n');
  const fixedLines = [];

  for (let i = 0; i < lines.length; i += 1) {
    let line = lines[i];
    const lineNum = i + 1;
    const trimmed = line.trim();

    if (/\b(if|while)\s*\(([^()]*[^=!<>])=([^=][^()]*)\)/.test(line)) {
      line = line.replace(/\b(if|while)\s*\(([^()]*[^=!<>])=([^=][^()]*)\)/g, '$1 ($2==$3)');
      issues.push(`Line ${lineNum}: Replaced '=' with '==' inside condition.`);
    }

    if (/=\s*\(?\s*low\s*\+\s*high\s*\)?\s*\/\s*2\b/.test(line)) {
      line = line.replace(/=\s*\(?\s*low\s*\+\s*high\s*\)?\s*\/\s*2/, '= low + (high - low) / 2');
      issues.push(`Line ${lineNum}: Used 'low + (high - low) / 2' to prevent signed integer overflow.`);
    }

    if (/\blow\s*=\s*mid\s*;?\s*$/.test(line)) {
      line = line.replace(/\blow\s*=\s*mid(\s*;?\s*)$/, 'low = mid + 1$1');
      issues.push(`Line ${lineNum}: Changed 'low = mid' to 'low = mid + 1' to avoid an infinite loop.`);
    }

    if (
      trimmed &&
      !trimmed.startsWith('//') &&
      !trimmed.startsWith('#') &&
      !trimmed.endsWith(';') &&
      !trimmed.endsWith('{') &&
      !trimmed.endsWith('}') &&
      !/^(if|else|for|while|public|private|class|switch)\b/.test(trimmed) &&
      /\b(return|int|double|float|String|std::cout|System\.out|printf)\b|=/.test(trimmed)
    ) {
      line = `${line};`;
      issues.push(`Line ${lineNum}: Added missing semicolon ';'.`);
    }

    fixedLines.push(line);
  }

  return {
    language,
    syntaxBefore: null,
    syntaxAfter: null,
    issues,
    fixedCode: fixedLines.join('\n'),
  };
}

/**
 * Analyzes and attempts deterministic fixes for common programming errors.
 */
export function analyzeAndFixCode(code, language = 'javascript') {
  const lang = String(language || 'javascript').toLowerCase();
  const normalizedCode = String(code || '').trim();
  if (!normalizedCode) {
    throw new Error('Please enter or paste code to analyze.');
  }

  if (lang === 'javascript' || lang === 'js') {
    return fixJavaScriptCode(normalizedCode);
  }
  if (lang === 'python' || lang === 'py') {
    return fixPythonCode(normalizedCode);
  }
  return fixCLikeCode(normalizedCode, lang);
}
