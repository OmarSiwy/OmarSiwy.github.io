# PerfLint.cmake: build-time enforcement for C++.
#
#   include(path/to/lint/cpp/PerfLint.cmake)
#   perf_lint(my_target)            # warnings as errors + clang-tidy + perf_tidy
#   perf_sanitize(my_tests address) # or: undefined, thread
#
# A finding from any of the three layers fails the build:
#   1. compiler warnings promoted to errors,
#   2. clang-tidy with the .clang-tidy next to this file's project root,
#   3. perf_tidy.py, the cross-language rules no compiler checks.
#
# Options:
#   -DPERF_LINT_TIDY=OFF       skip clang-tidy (it roughly doubles compile time)
#   -DPERF_LINT_PERF_TIDY=OFF  skip perf_tidy.py

option(PERF_LINT_TIDY "Run clang-tidy on every translation unit" ON)
option(PERF_LINT_PERF_TIDY "Run perf_tidy.py before building each linted target" ON)

set(PERF_LINT_DIR "${CMAKE_CURRENT_LIST_DIR}" CACHE INTERNAL "")
set(PERF_TIDY_SCRIPT "${CMAKE_CURRENT_LIST_DIR}/../perf_tidy.py" CACHE FILEPATH "Path to perf_tidy.py")

# Inlining across translation units: without it, a function defined in another
# .cpp file is always a call.
set(CMAKE_INTERPROCEDURAL_OPTIMIZATION_RELEASE ON)
set(CMAKE_EXPORT_COMPILE_COMMANDS ON)

set(PERF_LINT_WARNINGS
    -Wall -Wextra -Wpedantic -Werror
    -Wconversion -Wsign-conversion  # silent narrowing and sign changes
    -Wdouble-promotion              # float math that quietly runs in double
    -Wfloat-conversion
    -Wshadow
    -Wcast-align                    # casts that raise the alignment requirement
    -Wold-style-cast
    -Wnon-virtual-dtor -Woverloaded-virtual
    -Wimplicit-fallthrough
    -Wswitch-enum                   # a new enumerator must be handled, not defaulted
    -Wformat=2
    -Wundef
    -Wvla                           # stack use must be bounded at compile time
    -Wnull-dereference)
set(PERF_LINT_WARNINGS_GNU
    -Wduplicated-cond -Wduplicated-branches -Wlogical-op -Wuseless-cast
    -Wno-error=null-dereference)    # GCC reports this one from inlined std code
set(PERF_LINT_WARNINGS_CLANG
    -Wshorten-64-to-32
    -Wrange-loop-analysis           # a range-for that copies each element
    -Wloop-analysis
    -Wunreachable-code
    -Wthread-safety)

find_program(PERF_LINT_CLANG_TIDY NAMES clang-tidy clang-tidy-20 clang-tidy-19 clang-tidy-18)
find_package(Python3 COMPONENTS Interpreter QUIET)

function(perf_lint target)
    get_target_property(type ${target} TYPE)
    if(type STREQUAL "INTERFACE_LIBRARY")
        set(scope INTERFACE)
    else()
        set(scope PRIVATE)
    endif()
    target_compile_options(${target} ${scope} ${PERF_LINT_WARNINGS}
        $<$<CXX_COMPILER_ID:GNU>:${PERF_LINT_WARNINGS_GNU}>
        $<$<CXX_COMPILER_ID:Clang,AppleClang>:${PERF_LINT_WARNINGS_CLANG}>)

    if(PERF_LINT_TIDY AND PERF_LINT_CLANG_TIDY AND NOT type STREQUAL "INTERFACE_LIBRARY")
        # clang-tidy parses the compiler's command line, so it must tolerate GCC-only flags.
        set_target_properties(${target} PROPERTIES CXX_CLANG_TIDY
            "${PERF_LINT_CLANG_TIDY};--extra-arg=-Wno-unknown-warning-option")
    endif()

    if(PERF_LINT_PERF_TIDY AND Python3_Interpreter_FOUND AND NOT type STREQUAL "INTERFACE_LIBRARY")
        get_target_property(source_dir ${target} SOURCE_DIR)
        add_custom_command(TARGET ${target} PRE_BUILD
            COMMAND ${Python3_EXECUTABLE} ${PERF_TIDY_SCRIPT} ${source_dir}
            COMMENT "perf_tidy: ${source_dir}"
            VERBATIM)
    endif()
endfunction()

# Sanitizer builds are how the assertions and fuzz targets earn their keep.
# Use a separate build directory per sanitizer: they do not combine with each
# other (except address + undefined) or with LTO-only optimizations.
function(perf_sanitize target kind)
    if(kind STREQUAL "address")
        set(flags -fsanitize=address,undefined -fno-sanitize-recover=all -fno-omit-frame-pointer)
    elseif(kind STREQUAL "undefined")
        set(flags -fsanitize=undefined -fno-sanitize-recover=all)
    elseif(kind STREQUAL "thread")
        set(flags -fsanitize=thread)
    else()
        message(FATAL_ERROR "perf_sanitize: unknown sanitizer '${kind}'")
    endif()
    target_compile_options(${target} PRIVATE ${flags} -g)
    target_link_options(${target} PRIVATE ${flags})
endfunction()
