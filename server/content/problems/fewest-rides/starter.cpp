#include <bits/stdc++.h>
using namespace std;

int fewestRides(int n, const vector<pair<int, int>>& lines, int start, int goal) {
    // Return the number of rides, or -1.
    return -1;
}

int main() {
    int n, m, start, goal;
    cin >> n >> m >> start >> goal;
    vector<pair<int, int>> lines(m);
    for (auto& [a, b] : lines) cin >> a >> b;
    cout << fewestRides(n, lines, start, goal) << "\n";
}
