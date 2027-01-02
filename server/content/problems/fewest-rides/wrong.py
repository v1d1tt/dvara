# Mistake: a depth first search takes the first way that reaches the goal.
import sys


def fewest_rides(n, lines, start, goal):
    near = [[] for _ in range(n)]
    for a, b in lines:
        near[a].append(b)
        near[b].append(a)
    seen = {start}
    stack = [(start, 0)]
    while stack:
        pier, rides = stack.pop()
        if pier == goal:
            return rides
        for other in near[pier]:
            if other not in seen:
                seen.add(other)
                stack.append((other, rides + 1))
    return -1


def main():
    data = [int(x) for x in sys.stdin.read().split()]
    n, m, start, goal = data[:4]
    rest = data[4 : 4 + 2 * m]
    print(fewest_rides(n, list(zip(rest[0::2], rest[1::2])), start, goal))


main()
