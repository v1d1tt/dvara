# Mistake: a later item with the same price replaces the earlier one in the map.
import sys


def find_pair(prices, voucher):
    first = {}  # price to the first item number that had it
    for number, price in enumerate(prices, 1):
        partner = voucher - price
        if partner in first:
            return [first[partner], number]
        first[price] = number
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
