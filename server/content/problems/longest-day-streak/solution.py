import sys


def longest_streak(days):
    present = set(days)
    best = 0
    for day in present:
        if day - 1 in present:  # not the first day of a streak
            continue
        length = 1
        while day + length in present:
            length += 1
        best = max(best, length)
    return best


def main():
    data = sys.stdin.read().split()
    n = int(data[0])
    days = [int(x) for x in data[1 : n + 1]]
    print(longest_streak(days))


main()
