function fewestRides(n, lines, start, goal) {
  const near = Array.from({ length: n }, () => []);
  for (const [a, b] of lines) {
    near[a].push(b);
    near[b].push(a);
  }
  const rides = new Array(n).fill(-1);
  rides[start] = 0;
  const queue = [start];
  for (let i = 0; i < queue.length; i++) {
    for (const other of near[queue[i]]) {
      if (rides[other] === -1) {
        rides[other] = rides[queue[i]] + 1;
        queue.push(other);
      }
    }
  }
  return rides[goal];
}

const numbers = input.split(/\s+/).filter(Boolean).map(Number);
const [n, m, start, goal] = numbers;
const lines = Array.from({ length: m }, (_, i) => numbers.slice(4 + 2 * i, 6 + 2 * i));
console.log(fewestRides(n, lines, start, goal));
