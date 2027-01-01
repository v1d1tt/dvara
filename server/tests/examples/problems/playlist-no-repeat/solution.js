function longestPart(songs) {
  const last = new Map(); // song to the last place where it was seen
  let left = 0;
  let best = 0;
  songs.forEach((song, right) => {
    if (last.has(song)) left = Math.max(left, last.get(song) + 1);
    last.set(song, right);
    best = Math.max(best, right - left + 1);
  });
  return best;
}

const numbers = input.split(/\s+/).filter(Boolean).map(Number);
const n = numbers[0];
const songs = numbers.slice(1, n + 1);
console.log(longestPart(songs));
