// Reads outside of its own memory.
#include <cstdio>

int main() {
    volatile char* far = reinterpret_cast<volatile char*>(0xfffffff0u);
    printf("GOT %d\n", far[0]);
}
