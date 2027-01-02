# Mistake: the last open bracket is reported instead of the leftmost one.
import sys


def first_wrong_place(formula):
    partner = {")": "(", "]": "[", "}": "{"}
    open_places = []  # places of the brackets that are still open
    for place, char in enumerate(formula, 1):
        if char in "([{":
            open_places.append(place)
        elif char in partner:
            if not open_places or formula[open_places[-1] - 1] != partner[char]:
                return place
            open_places.pop()
    return open_places[-1] if open_places else 0


def main():
    print(first_wrong_place(sys.stdin.read().strip()))


main()
