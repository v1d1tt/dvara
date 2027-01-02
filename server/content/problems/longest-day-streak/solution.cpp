#include <bits/stdc++.h>
using namespace std;

int longestStreak(const vector<int>& days) {
    unordered_set<int> present(days.begin(), days.end());
    int best = 0;
    for (int day : present) {
        if (present.count(day - 1)) continue;  // not the first day of a streak
        int length = 1;
        while (present.count(day + length)) length++;
        best = max(best, length);
    }
    return best;
}

int main() {
    int n;
    cin >> n;
    vector<int> days(n);
    for (int& day : days) cin >> day;
    cout << longestStreak(days) << "\n";
}
