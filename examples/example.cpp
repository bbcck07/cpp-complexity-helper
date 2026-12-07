#include <iostream>
using namespace std;

int main() {
    int n = 10;
    for (int i = 0; i < n; i++) {
        for (int j = 0; j < n; j++) {
            if (i == j) cout << i << '\n';
        }
    }
    while (n > 0) {
        n--;
    }
    return 0;
}