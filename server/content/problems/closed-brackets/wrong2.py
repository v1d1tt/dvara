# Mistake: each kind of bracket has its own stack, so crossing pairs are accepted.
import sys


def first_wrong_place(formula):
    partner = {")": "(", "]": "[", "}": "{"}
    stacks = {"(": [], "[": [], "{": []}
    for place, char in enumerate(formula, 1):
        if char in stacks:
            stacks[char].append(place)
        elif char in partner:
            if not stacks[partner[char]]:
                return place
            stacks[partner[char]].pop()
    left = [stack[0] for stack in stacks.values() if stack]
    return min(left) if left else 0


def main():
    print(first_wrong_place(sys.stdin.read().strip()))


main()
