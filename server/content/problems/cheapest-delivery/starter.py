import sys


def cheapest(n, roads):
    # roads holds triples (a, b, price). Return the prices for the places 1 to n - 1.
    return [-1] * (n - 1)


def main():
    data = [int(x) for x in sys.stdin.read().split()]
    n, m = data[0], data[1]
    rest = data[2 : 2 + 3 * m]
    print(*cheapest(n, list(zip(rest[0::3], rest[1::3], rest[2::3]))))


main()
