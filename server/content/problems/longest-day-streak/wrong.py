# Mistake: after sorting, a day that is recorded twice starts the count again.
import sys


def longest_streak(days):
    ordered = sorted(days)
    best = length = 0
    for i, day in enumerate(ordered):
        length = length + 1 if i > 0 and day == ordered[i - 1] + 1 else 1
        best = max(best, length)
    return best


def main():
    data = sys.stdin.read().split()
    n = int(data[0])
    days = [int(x) for x in data[1 : n + 1]]
    print(longest_streak(days))


main()
