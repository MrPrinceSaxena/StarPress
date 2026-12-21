// Small arithmetic grammar. No property access, calls or executable code.
export function evaluateFormula(source: string, variables: Record<string, number>) {
  const tokens = source.match(/[A-Za-z]+|\d+(?:\.\d+)?|[^\s]/g) || [];
  let i = 0;
  const fail = (): never => {
    throw Error("Invalid price formula");
  };
  function atom(): number {
    const token = tokens[i++];
    if (token === "(") {
      const n = sum();
      if (tokens[i++] !== ")") fail();
      return n;
    }
    if (Object.prototype.hasOwnProperty.call(variables, token)) return variables[token];
    if (!/^\d+(?:\.\d+)?$/.test(token)) return fail();
    return Number(token);
  }
  function term() {
    let n = atom();
    while (tokens[i] === "*" || tokens[i] === "/") n = tokens[i++] === "*" ? n * atom() : n / atom();
    return n;
  }
  function sum() {
    let n = term();
    while (tokens[i] === "+" || tokens[i] === "-") n = tokens[i++] === "+" ? n + term() : n - term();
    return n;
  }
  if (tokens.length > 100) fail();
  const result = sum();
  if (i !== tokens.length || !Number.isFinite(result) || result < 0) fail();
  return result;
}
