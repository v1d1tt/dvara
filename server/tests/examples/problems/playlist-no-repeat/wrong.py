# Mistake: the left edge moves back when the last copy of a song stands before the window.
import sys


def longest_part(songs):
    last = {}  # song to the last place where it was seen
    left = best = 0
    for right, song in enumerate(songs):
        if song in last:
            left = last[song] + 1
        last[song] = right
        best = max(best, right - left + 1)
    return best


def main():
    data = sys.stdin.read().split()
    n = int(data[0])
    songs = [int(x) for x in data[1 : n + 1]]
    print(longest_part(songs))


main()
