/* Simple Calculator
 * - The expression is kept as a plain ASCII string in `state.expr` (e.g. "12*(3+4)%").
 * - It is evaluated by a small recursive-descent parser: no eval() or Function(),
 *   so nothing typed can ever run as code.
 */
(() => {
  'use strict';

  const exprEl = document.getElementById('expression');
  const resultEl = document.getElementById('result');
  const keys = document.querySelector('.keys');

  const OPERATORS = ['+', '-', '*', '/'];
  const PRETTY = { '*': '×', '/': '÷', '-': '−' };
  const MAX_LENGTH = 64;

  const state = {
    expr: '',        // what the user is typing
    error: '',       // friendly message shown instead of a result
    justEvaluated: false,
    lastExpr: '',    // shown above the result after "="
  };

  const isOperator = (ch) => OPERATORS.includes(ch);
  const isDigit = (ch) => ch >= '0' && ch <= '9';
  const last = () => state.expr.slice(-1);
  const count = (str, ch) => str.split(ch).length - 1;

  /* ---------- Parser: expr := term (('+'|'-') term)* ---------- */
  class CalcError extends Error {}

  function evaluate(input) {
    let pos = 0;
    const peek = () => input[pos];

    function number() {
      const start = pos;
      while (pos < input.length && (isDigit(input[pos]) || input[pos] === '.')) pos++;
      const text = input.slice(start, pos);
      if (!text || text === '.' || count(text, '.') > 1) throw new CalcError('Invalid number');
      return parseFloat(text);
    }

    function primary() {
      let value;
      if (peek() === '(') {
        pos++;
        value = expression();
        if (peek() !== ')') throw new CalcError('Missing closing bracket');
        pos++;
      } else if (peek() === '-') {
        pos++;
        value = -primary();
      } else if (peek() === '+') {
        pos++;
        value = primary();
      } else {
        value = number();
      }
      while (peek() === '%') { // postfix percent: 50% -> 0.5, (2+3)% -> 0.05
        pos++;
        value /= 100;
      }
      return value;
    }

    function term() {
      let value = primary();
      while (peek() === '*' || peek() === '/') {
        const op = input[pos++];
        const rhs = primary();
        if (op === '/' && rhs === 0) throw new CalcError("Can't divide by zero");
        value = op === '*' ? value * rhs : value / rhs;
      }
      return value;
    }

    function expression() {
      let value = term();
      while (peek() === '+' || peek() === '-') {
        const op = input[pos++];
        const rhs = term();
        value = op === '+' ? value + rhs : value - rhs;
      }
      return value;
    }

    const result = expression();
    if (pos !== input.length) throw new CalcError('Invalid expression');
    if (!Number.isFinite(result)) throw new CalcError('Number too large');
    return result;
  }

  /** Make an in-progress expression complete enough to evaluate. */
  function normalise(expr) {
    let out = expr;
    while (out && (isOperator(out.slice(-1)) || out.slice(-1) === '.' || out.slice(-1) === '(')) {
      out = out.slice(0, -1);
    }
    return out + ')'.repeat(Math.max(0, count(out, '(') - count(out, ')')));
  }

  function format(n) {
    const rounded = parseFloat(n.toPrecision(12)); // hide float noise like 0.1+0.2
    if (Math.abs(rounded) >= 1e15 || (rounded !== 0 && Math.abs(rounded) < 1e-9)) {
      return rounded.toExponential(11).replace(/\.?0+e/, 'e');
    }
    return rounded.toLocaleString('en-US', { maximumFractionDigits: 10 });
  }

  const pretty = (expr) => expr.replace(/[*/-]/g, (ch) => PRETTY[ch]);

  /* ---------- Input handling ---------- */
  function startFreshIfNeeded(value) {
    if (!state.justEvaluated) return;
    state.justEvaluated = false;
    // After "=", a digit starts a new sum; an operator continues from the result.
    if (isDigit(value) || value === '.' || value === '(') state.expr = '';
  }

  function append(value) {
    state.error = '';
    startFreshIfNeeded(value);
    if (state.expr.length >= MAX_LENGTH) return;

    const prev = last();

    if (isOperator(value)) {
      if (state.expr === '' || prev === '(') {
        if (value === '-') state.expr += '-'; // allow a leading negative sign
        return;
      }
      if (state.expr === '-' || (prev === '-' && state.expr.slice(-2, -1) === '(')) return;
      if (isOperator(prev)) state.expr = state.expr.slice(0, -1); // swap operator
      state.expr += value;
      return;
    }

    if (value === '%') {
      if (isDigit(prev) || prev === ')') state.expr += '%';
      return;
    }

    if (value === '.') {
      const currentNumber = state.expr.split(/[+\-*/()%]/).pop();
      if (currentNumber.includes('.')) return;
      if (!isDigit(prev)) state.expr += (prev === ')' || prev === '%') ? '*0' : '0';
      state.expr += '.';
      return;
    }

    if (isDigit(value)) {
      if (prev === ')' || prev === '%') state.expr += '*'; // (2)3 -> (2)*3
      state.expr += value;
      return;
    }

    if (value === '(') {
      if (isDigit(prev) || prev === ')' || prev === '%') state.expr += '*';
      state.expr += '(';
      return;
    }

    if (value === ')') {
      if (count(state.expr, '(') > count(state.expr, ')') && (isDigit(prev) || prev === ')' || prev === '%')) {
        state.expr += ')';
      }
    }
  }

  /** The "( )" key opens or closes a bracket depending on context. */
  function toggleBracket() {
    const prev = last();
    const canClose = count(state.expr, '(') > count(state.expr, ')')
      && (isDigit(prev) || prev === ')' || prev === '%');
    append(canClose && !state.justEvaluated ? ')' : '(');
  }

  function calculate() {
    const expr = normalise(state.expr);
    if (!expr) return;
    try {
      const value = evaluate(expr);
      state.lastExpr = expr;
      // Plain digits (never "1e+21") so the user can keep calculating from the result.
      state.expr = value.toLocaleString('en-US', { useGrouping: false, maximumSignificantDigits: 12 });
      state.error = '';
    } catch (err) {
      state.error = err instanceof CalcError ? err.message : 'Invalid expression';
    }
    state.justEvaluated = true;
  }

  function clearAll() {
    Object.assign(state, { expr: '', error: '', justEvaluated: false, lastExpr: '' });
  }

  function deleteLast() {
    if (state.error) {
      state.error = '';
      return;
    }
    state.expr = state.expr.slice(0, -1);
    state.justEvaluated = false;
  }

  /* ---------- Rendering ---------- */
  function render() {
    resultEl.classList.toggle('is-error', Boolean(state.error));

    if (state.error) {
      exprEl.textContent = pretty(state.expr);
      resultEl.textContent = state.error;
      return;
    }

    if (state.justEvaluated) {
      exprEl.textContent = `${pretty(state.lastExpr)} =`;
      resultEl.textContent = format(Number(state.expr));
      return;
    }

    // While typing: the big line shows the input, the small line previews the answer.
    let preview = '';
    if (/[+\-*/%]/.test(state.expr.replace(/^-/, ''))) {
      try { preview = `= ${format(evaluate(normalise(state.expr)))}`; } catch { /* incomplete */ }
    }
    exprEl.textContent = preview;
    resultEl.textContent = state.expr ? pretty(state.expr) : '0';
  }

  function press(action, value) {
    switch (action) {
      case 'clear': clearAll(); break;
      case 'delete': deleteLast(); break;
      case 'equals': calculate(); break;
      case 'bracket': toggleBracket(); break;
      default: append(value);
    }
    render();
    resultEl.scrollLeft = resultEl.scrollWidth; // keep the newest characters in view
  }

  /* ---------- Events ---------- */
  keys.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    press(btn.dataset.action, btn.dataset.value);
    flash(btn);
  });

  const KEY_MAP = {
    Enter: ['equals'], '=': ['equals'],
    Backspace: ['delete'], Escape: ['clear'], Delete: ['clear'],
    x: ['input', '*'], X: ['input', '*'],
  };

  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return; // leave browser shortcuts alone
    const key = e.key;
    let mapped = KEY_MAP[key];
    if (!mapped && (isDigit(key) || '+-*/.%()'.includes(key)) && key.length === 1) {
      mapped = ['input', key];
    }
    if (!mapped) return;
    e.preventDefault(); // stops Enter from also "clicking" a focused button
    press(mapped[0], mapped[1]);
    const selector = mapped[0] === 'input'
      ? `button[data-value="${CSS.escape(mapped[1])}"]`
      : `button[data-action="${mapped[0]}"]`;
    flash(document.querySelector(selector));
  });

  /** Brief pressed-state feedback, also for keyboard input. */
  function flash(btn) {
    if (!btn) return;
    btn.classList.remove('is-pressed');
    void btn.offsetWidth; // restart the animation
    btn.classList.add('is-pressed');
  }

  render();
})();
