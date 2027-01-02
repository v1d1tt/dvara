#include <bits/stdc++.h>
using namespace std;

// Returns the first wrong place (counted from 1), or 0.
int firstWrongPlace(const string& formula) {
    const string opening = "([{", closing = ")]}";
    vector<int> open;  // places of the brackets that are still open
    for (int i = 0; i < (int)formula.size(); i++) {
        if (opening.find(formula[i]) != string::npos) {
            open.push_back(i);
            continue;
        }
        size_t kind = closing.find(formula[i]);
        if (kind == string::npos) continue;  // a letter
        if (open.empty() || formula[open.back()] != opening[kind]) return i + 1;
        open.pop_back();
    }
    return open.empty() ? 0 : open.front() + 1;
}

int main() {
    string formula;
    cin >> formula;
    cout << firstWrongPlace(formula) << "\n";
}
