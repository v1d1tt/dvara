# Mistake: a line is used only in the direction in which it is written.
import sys
from collections import deque


def fewest_rides(n, lines, start, goal):
    near = [[] for _ in range(n)]
    for a, b in lines:
        near[a].append(b)
    rides = [-1] * n
    rides[start] = 0
    queue = deque([start])
    while queue:
        pier = queue.popleft()
        for other in near[pier]:
            if rides[other] == -1:
                rides[other] = rides[pier] + 1
                queue.append(other)
    return rides[goal]


def main():
    data = [int(x) for x in sys.stdin.read().split()]
    n, m, start, goal = data[:4]
    rest = data[4 : 4 + 2 * m]
    print(fewest_rides(n, list(zip(rest[0::2], rest[1::2])), start, goal))


main()
