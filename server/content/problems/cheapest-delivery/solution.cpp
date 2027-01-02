#include <bits/stdc++.h>
using namespace std;

vector<int> cheapest(int n, const vector<array<int, 3>>& roads) {
    vector<vector<pair<int, int>>> near(n);
    for (auto [a, b, price] : roads) {
        near[a].push_back({b, price});
        near[b].push_back({a, price});
    }
    vector<int> best(n, -1);
    priority_queue<pair<int, int>, vector<pair<int, int>>, greater<pair<int, int>>> heap;
    heap.push({0, 0});  // (price, place)
    while (!heap.empty()) {
        auto [price, place] = heap.top();
        heap.pop();
        if (best[place] != -1) continue;  // an old entry with a higher price
        best[place] = price;
        for (auto [other, road] : near[place])
            if (best[other] == -1) heap.push({price + road, other});
    }
    return vector<int>(best.begin() + 1, best.end());
}

int main() {
    int n, m;
    cin >> n >> m;
    vector<array<int, 3>> roads(m);
    for (auto& [a, b, price] : roads) cin >> a >> b >> price;
    vector<int> prices = cheapest(n, roads);
    for (size_t i = 0; i < prices.size(); i++) cout << (i ? " " : "") << prices[i];
    cout << "\n";
}
