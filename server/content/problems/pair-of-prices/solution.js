function findPair(prices, voucher) {
  const first = new Map(); // price to the first item number that had it
  for (let i = 0; i < prices.length; i++) {
    const partner = voucher - prices[i];
    if (first.has(partner)) return [first.get(partner), i + 1];
    if (!first.has(prices[i])) first.set(prices[i], i + 1);
  }
  return [];
}

const numbers = input.split(/\s+/).filter(Boolean).map(Number);
const [n, voucher] = numbers;
const pair = findPair(numbers.slice(2, n + 2), voucher);
console.log(pair.length ? pair.join(" ") : "-1");
