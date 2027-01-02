# Mistake: the item is stored before the lookup, so an item of half the value pairs with itself.
import sys


def find_pair(prices, voucher):
    first = {}  # price to the first item number that had it
    for number, price in enumerate(prices, 1):
        first.setdefault(price, number)
        partner = voucher - price
        if partner in first:
            return [first[partner], number]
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
