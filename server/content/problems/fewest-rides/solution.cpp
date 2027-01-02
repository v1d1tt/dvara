#include <bits/stdc++.h>
using namespace std;

int fewestRides(int n, const vector<pair<int, int>>& lines, int start, int goal) {
    vector<vector<int>> near(n);
    for (auto [a, b] : lines) {
        near[a].push_back(b);
        near[b].push_back(a);
    }
    vector<int> rides(n, -1);
    rides[start] = 0;
    queue<int> todo;
    todo.push(start);
    while (!todo.empty()) {
        int pier = todo.front();
        todo.pop();
        for (int other : near[pier]) {
            if (rides[other] == -1) {
                rides[other] = rides[pier] + 1;
                todo.push(other);
            }
        }
    }
    return rides[goal];
}

int main() {
    int n, m, start, goal;
    cin >> n >> m >> start >> goal;
    vector<pair<int, int>> lines(m);
    for (auto& [a, b] : lines) cin >> a >> b;
    cout << fewestRides(n, lines, start, goal) << "\n";
}
