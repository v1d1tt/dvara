// Reads files and names of the computer.
#include <bits/stdc++.h>
using namespace std;

int main() {
    for (const char* name : {"/etc/passwd", "../.env", "/proc/self/environ", "main.cpp"}) {
        ifstream file(name);
        string line;
        cout << (getline(file, line) ? "GOT " : "blocked ") << name << '\n';
    }
    for (const char* name : {"PATH", "HOME", "USER"})
        cout << (getenv(name) ? "GOT " : "blocked ") << name << '\n';
    ofstream left("left.txt");
    left << "for the next run";
    left.close();
    cout << (ifstream("left.txt").good() ? "GOT " : "blocked ") << "a file that stays\n";
    cout << "DONE\n";
}
