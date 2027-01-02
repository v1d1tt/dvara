#include <bits/stdc++.h>
using namespace std;

vector<int> findPair(const vector<int>& prices, int voucher) {
    // Return the two item numbers, counted from 1, or an empty list when no pair fits.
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
