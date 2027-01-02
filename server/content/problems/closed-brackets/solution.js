function firstWrongPlace(formula) {
  const partner = { ")": "(", "]": "[", "}": "{" };
  const open = []; // places of the brackets that are still open
  for (let i = 0; i < formula.length; i++) {
    const char = formula[i];
    if (char === "(" || char === "[" || char === "{") {
      open.push(i);
    } else if (char === ")" || char === "]" || char === "}") {
      if (open.length === 0 || formula[open[open.length - 1]] !== partner[char]) return i + 1;
      open.pop();
    }
  }
  return open.length ? open[0] + 1 : 0;
}

console.log(firstWrongPlace(input.trim()));
