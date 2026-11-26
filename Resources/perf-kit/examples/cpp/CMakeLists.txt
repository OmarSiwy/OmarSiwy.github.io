cmake_minimum_required(VERSION 3.22)
project(fundamentals CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)
set(CMAKE_EXPORT_COMPILE_COMMANDS ON)

if(NOT CMAKE_BUILD_TYPE)
  set(CMAKE_BUILD_TYPE Release)
endif()

# snip:flags
# One include turns on: warnings as errors, clang-tidy on every translation
# unit, perf_tidy.py before every build, and link-time optimization.
include(../../lint/cpp/PerfLint.cmake)
# endsnip

find_package(Threads REQUIRED)

add_library(fundamentals STATIC fundamentals.cpp)
target_link_libraries(fundamentals PUBLIC Threads::Threads)

add_executable(tests tests.cpp)
target_link_libraries(tests PRIVATE fundamentals)

add_executable(bench bench.cpp)
target_link_libraries(bench PRIVATE fundamentals)

add_executable(checksum checksum_main.cpp)
target_link_libraries(checksum PRIVATE fundamentals)

foreach(target fundamentals tests bench checksum)
  perf_lint(${target})
endforeach()

enable_testing()
add_test(NAME tests COMMAND tests)
