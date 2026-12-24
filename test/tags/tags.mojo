from math import sqrt
#    ^ reference.module

struct Point:
#      ^ definition.class
    fn norm(self) -> Float64:
#      ^ definition.method
        return sqrt(self.dot())
#              ^ reference.call
#                        ^ reference.call

    @staticmethod
    fn origin() -> Int:
#      ^ definition.method
        return 0


fn add(a: Int, b: Int) -> Int:
#  ^ definition.function
    return a + b


def main():
#   ^ definition.function
    print(add(1, 2))
#   ^ reference.call
#         ^ reference.call


struct Counter:
#      ^ definition.class
    fn __init__(out self, owned start: Int) raises:
#      ^ definition.method
        self.count = start
