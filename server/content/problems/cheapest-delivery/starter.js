function cheapest(n, roads) {
  // roads holds [a, b, price]. Return the prices for the places 1 to n - 1.
  return new Array(n - 1).fill(-1);
}

const numbers = input.split(/\s+/).filter(Boolean).map(Number);
const [n, m] = numbers;
const roads = Array.from({ length: m }, (_, i) => numbers.slice(2 + 3 * i, 5 + 3 * i));
console.log(cheapest(n, roads).join(" "));
