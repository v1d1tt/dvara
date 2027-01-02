// JavaScript has no heap of its own, so here is a small one for [price, place].
function push(heap, item) {
  let i = heap.length;
  heap.push(item);
  while (i > 0 && heap[(i - 1) >> 1][0] > item[0]) {
    heap[i] = heap[(i - 1) >> 1];
    i = (i - 1) >> 1;
  }
  heap[i] = item;
}

function pop(heap) {
  const top = heap[0];
  const last = heap.pop();
  if (heap.length > 0) {
    let i = 0;
    while (2 * i + 1 < heap.length) {
      let child = 2 * i + 1;
      if (child + 1 < heap.length && heap[child + 1][0] < heap[child][0]) child++;
      if (heap[child][0] >= last[0]) break;
      heap[i] = heap[child];
      i = child;
    }
    heap[i] = last;
  }
  return top;
}

function cheapest(n, roads) {
  const near = Array.from({ length: n }, () => []);
  for (const [a, b, price] of roads) {
    near[a].push([b, price]);
    near[b].push([a, price]);
  }
  const best = new Array(n).fill(-1);
  const heap = [[0, 0]];
  while (heap.length > 0) {
    const [price, place] = pop(heap);
    if (best[place] !== -1) continue; // an old entry with a higher price
    best[place] = price;
    for (const [other, road] of near[place]) {
      if (best[other] === -1) push(heap, [price + road, other]);
    }
  }
  return best.slice(1);
}

const numbers = input.split(/\s+/).filter(Boolean).map(Number);
const [n, m] = numbers;
const roads = Array.from({ length: m }, (_, i) => numbers.slice(2 + 3 * i, 5 + 3 * i));
console.log(cheapest(n, roads).join(" "));
