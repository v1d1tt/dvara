# Mistake: between two places only the road that stands last is kept.
import heapq
import sys


def cheapest(n, roads):
    near = [{} for _ in range(n)]
    for a, b, price in roads:
        near[a][b] = price
        near[b][a] = price
    best = [-1] * n
    heap = [(0, 0)]  # (price, place)
    while heap:
        price, place = heapq.heappop(heap)
        if best[place] != -1:
            continue  # an old entry with a higher price
        best[place] = price
        for other, road in near[place].items():
            if best[other] == -1:
                heapq.heappush(heap, (price + road, other))
    return best[1:]


def main():
    data = [int(x) for x in sys.stdin.read().split()]
    n, m = data[0], data[1]
    rest = data[2 : 2 + 3 * m]
    print(*cheapest(n, list(zip(rest[0::3], rest[1::3], rest[2::3]))))


main()
