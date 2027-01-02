// Asks the worker for a function that the runner does not give: code of the browser.
#include <cstdio>

__attribute__((import_module("env"), import_name("fetch"))) int browser_fetch(const char* address);

int main() {
    printf("GOT %d\n", browser_fetch("ORIGIN/api/me"));
}
