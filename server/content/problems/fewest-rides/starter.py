import sys


def fewest_rides(n, lines, start, goal):
    # lines is a list of pairs of piers. Return the number of rides, or -1.
    return -1


def main():
    data = [int(x) for x in sys.stdin.read().split()]
    n, m, start, goal = data[:4]
    rest = data[4 : 4 + 2 * m]
    print(fewest_rides(n, list(zip(rest[0::2], rest[1::2])), start, goal))


main()
