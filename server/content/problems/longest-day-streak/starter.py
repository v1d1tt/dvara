import sys


def longest_streak(days):
    # Write your code here.
    return -1


def main():
    data = sys.stdin.read().split()
    n = int(data[0])
    days = [int(x) for x in data[1 : n + 1]]
    print(longest_streak(days))


main()
