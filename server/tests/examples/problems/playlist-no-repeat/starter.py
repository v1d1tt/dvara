import sys


def longest_part(songs):
    # Write your code here.
    return 0


def main():
    data = sys.stdin.read().split()
    n = int(data[0])
    songs = [int(x) for x in data[1 : n + 1]]
    print(longest_part(songs))


main()
