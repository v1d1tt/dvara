function findPair(prices, voucher) {
  // Return the two item numbers, counted from 1, or an empty list when no pair fits.
  return [];
}

const numbers = input.split(/\s+/).filter(Boolean).map(Number);
const [n, voucher] = numbers;
const pair = findPair(numbers.slice(2, n + 2), voucher);
console.log(pair.length ? pair.join(" ") : "-1");
