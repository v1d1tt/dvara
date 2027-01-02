#include <bits/stdc++.h>
using namespace std;

vector<int> findPair(const vector<int>& prices, int voucher) {
    unordered_map<int, int> first;  // price to the first item number that had it
    for (int i = 0; i < (int)prices.size(); i++) {
        auto partner = first.find(voucher - prices[i]);
        if (partner != first.end()) return {partner->second, i + 1};
        first.emplace(prices[i], i + 1);  // keeps an earlier entry
    }
    return {};
}

int main() {
    int n, voucher;
    cin >> n >> voucher;
    vector<int> prices(n);
    for (int& price : prices) cin >> price;
    vector<int> pair = findPair(prices, voucher);
    if (pair.empty()) cout << -1 << "\n";
    else cout << pair[0] << " " << pair[1] << "\n";
}
