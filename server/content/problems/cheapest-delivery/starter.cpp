#include <bits/stdc++.h>
using namespace std;

vector<int> cheapest(int n, const vector<array<int, 3>>& roads) {
    // roads holds {a, b, price}. Return the prices for the places 1 to n - 1.
    return vector<int>(n - 1, -1);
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
