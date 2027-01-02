function longestStreak(days) {
  const present = new Set(days);
  let best = 0;
  for (const day of present) {
    if (present.has(day - 1)) continue; // not the first day of a streak
    let length = 1;
    while (present.has(day + length)) length++;
    best = Math.max(best, length);
  }
  return best;
}

const numbers = input.split(/\s+/).filter(Boolean).map(Number);
const n = numbers[0];
const days = numbers.slice(1, n + 1);
console.log(longestStreak(days));
