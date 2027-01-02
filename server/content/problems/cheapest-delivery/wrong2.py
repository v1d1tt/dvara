# Mistake: each place is handled only once, so a later lower price does not travel on.
import sys


def cheapest(n, roads):
    near = [[] for _ in range(n)]
    for a, b, price in roads:
        near[a].append((b, price))
        near[b].append((a, price))
    best = [-1] * n
    best[0] = 0
    queued = {0}
    queue = [0]
    for place in queue:
        for other, road in near[place]:
            if best[other] == -1 or best[place] + road < best[other]:
                best[other] = best[place] + road
            if other not in queued:
                queued.add(other)
                queue.append(other)
    return best[1:]


def main():
    data = [int(x) for x in sys.stdin.read().split()]
    n, m = data[0], data[1]
    rest = data[2 : 2 + 3 * m]
    print(*cheapest(n, list(zip(rest[0::3], rest[1::3], rest[2::3]))))


main()
