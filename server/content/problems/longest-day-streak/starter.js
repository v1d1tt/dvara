function longestStreak(days) {
  // Write your code here.
  return -1;
}

const numbers = input.split(/\s+/).filter(Boolean).map(Number);
const n = numbers[0];
const days = numbers.slice(1, n + 1);
console.log(longestStreak(days));
