cmake_minimum_required(VERSION 3.20) # expect: release-build-not-tuned, warnings-not-strict
project(fixture CXX)
add_executable(app main.cpp)
target_compile_options(app PRIVATE -O3 -march=native) # expect: native-cpu-in-build
target_compile_options(app PRIVATE -ffast-math) # expect: fast-math-global
