#include <bits/stdc++.h>
using namespace std;

int longestPart(const vector<int>& songs) {
    unordered_map<int, int> last;  // song to the last place where it was seen
    int left = 0, best = 0;
    for (int right = 0; right < (int)songs.size(); right++) {
        auto seen = last.find(songs[right]);
        if (seen != last.end()) left = max(left, seen->second + 1);
        last[songs[right]] = right;
        best = max(best, right - left + 1);
    }
    return best;
}

int main() {
    int n;
    cin >> n;
    vector<int> songs(n);
    for (int& song : songs) cin >> song;
    cout << longestPart(songs) << "\n";
}
