import sys


def find_pair(prices, voucher):
    # Return the two item numbers, counted from 1, or an empty list when no pair fits.
    return []


def main():
    data = sys.stdin.read().split()
    n, voucher = int(data[0]), int(data[1])
    prices = [int(x) for x in data[2 : n + 2]]
    pair = find_pair(prices, voucher)
    if pair:
        print(pair[0], pair[1])
    else:
        print(-1)


main()
