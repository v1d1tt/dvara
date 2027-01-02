function fewestRides(n, lines, start, goal) {
  // lines is a list of pairs of piers. Return the number of rides, or -1.
  return -1;
}

const numbers = input.split(/\s+/).filter(Boolean).map(Number);
const [n, m, start, goal] = numbers;
const lines = Array.from({ length: m }, (_, i) => numbers.slice(4 + 2 * i, 6 + 2 * i));
console.log(fewestRides(n, lines, start, goal));
