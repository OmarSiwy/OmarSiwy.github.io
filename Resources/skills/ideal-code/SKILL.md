---
name: ideal-code
description: Ideal code in C, C++, Zig and Rust, easy to read and written so the compiler can turn it into each CPU's best code. Use when writing, changing or reviewing any code in these languages, or when asked to make it faster or cleaner.
---

# Ideal code

Ideal code tells the compiler **facts** and leaves the choice of instructions to it. A fact is true on every CPU: the range of a value, two lengths being equal, which side of an `if` is rare, that a sum may be split into parts. Register widths, instruction names and cache sizes belong to the build, so one source compiles to the best code for each target.

The rules are **triggers**: something you can see in the source, and the form to write for it. They apply to all code, because each form reads about as easily as what it replaces. Where no trigger matches, write **plain** code, the shortest direct version.

Before the first edit, read the file for your language. It has these forms as tested code: [zig.md](zig.md), [rust.md](rust.md), [cpp.md](cpp.md) (C too).

Then make the five passes below, in order, over every construct in the code you are writing or reviewing. Each pass removes work from the next: a flag that becomes a second array is a branch you never write, and a loop without that branch is one the compiler can vectorize.

## 1. Data

Look at every struct, field, array and constant. Apply every row that matches; where two disagree, the upper one wins.

| Trigger | Write |
|---|---|
| A value arrives from outside the program (file, network, user, FFI) | parse it once, at the boundary, into a type that only holds valid values, with range, NaN and infinity checked; code behind the boundary trusts the type |
| A stored number, in a field, an array or a buffer the caller keeps | its range in an assert or a comment, then the narrowest fixed-width type that holds the range. If nobody can tell you the range, keep the wide type and note `range unknown` |
| A total of whole numbers | a type that holds the largest possible total |
| A total of `f32` values with no small limit on how many | an `f64`. An `f32` total is visibly wrong after a few million additions |
| Elements that are removed while something outside keeps their numbers | a pool: freed slots are reused, a bitset marks the slots in use, and a handle is an index plus a generation counter |
| A loop that skips elements on a flag (`if (!x.alive) continue`) | one array per state, and no flag. Changing state moves the element to the other array and fills the hole with the last element. Arrays that share an index move together. Other flags stay as bitsets. When the order matters, keep one array and a bitset of the elements to visit |
| Bools in one struct whose combinations are not all legal | one enum |
| Flags written by several threads, or needing a pointer to one flag | a byte each |
| Any other array of flags | a bitset, processed a word at a time |
| A pass over the whole collection that reads only some fields | one array per field. With no such pass, and none in the requirements, keep the struct |
| A stored pointer to another record | a `u32` index into that record's array |
| An optional index | the maximum value reserved to mean "none" |
| A map with small dense integer keys | an array indexed by the key |
| A map that stays under about 16 entries | an array searched in order |
| A linked list, or a list of lists | one flat array, plus an array of start offsets |
| Neighbouring values written by different threads | each padded to the language's cache-line constant |

Done when every stored number has a range or a `range unknown` note, and every struct and array has been checked against every row.

## 2. Variables and memory

Look at every variable and every allocation. Apply every row that matches; where two disagree, the upper one wins.

| Trigger | Write |
|---|---|
| Nothing reads it | delete it; ask first when it is public and other code may read it |
| A value known at compile time | a compile-time constant |
| A mutable global, or a mutable `static` inside a function | a parameter, passed in by whoever owns the value |
| A field, global or pointed-to value updated inside a loop | a local copy: load before the loop, update the local, store once after |
| A value used by one call | a local, declared at first use, in the natural width: 32-bit, or `usize`/`size_t` when it indexes memory |
| A value used by several calls of one phase | a local of the function that runs the phase, passed down |
| A value used for the whole life of a struct | a field |
| An allocation inside a loop | no allocation, if a slice of existing data will do; otherwise one buffer, allocated before the loop and cleared each time round |
| Appends whose count is known | the capacity reserved first |
| Memory with a small fixed bound | a stack array |
| Allocations that all die together | one arena, freed once |
| Same-sized objects freed at different times | a pool, addressed by index |
| A function that produces a variable amount of data | a buffer or allocator passed in by the caller |
| A read, write, print or flush inside a loop | a buffer, flushed once after the loop, with the result checked |

Done when every field and global has a reader outside the call that wrote it, and every allocation has a named point where it is freed.

## 3. Branches

Look at every `if`, `switch`, `match` and `?:` that can run repeatedly: inside a loop, or in a function other code calls. Code that runs once, such as startup, stays plain.

- A side is **rare** when it handles an error, an early exit, the end of the input, or a buffer growing.
- A side is **cheap** when it is safe to run even if its result is thrown away and costs at most five simple integer operations, or one multiply or float operation. Calls, divisions, loops, and loads that the condition protects are never cheap.

Take the first row that matches.

| Trigger | Write |
|---|---|
| The condition is the same on every iteration | the decision made once, before the loop: as a value when it only picks one (`factor = metric ? 1 : 453.6`), as two loops when the work differs |
| One side is rare | a branch that handles the rare side first and leaves. Mark it cold when it does more than return |
| The loop keeps some elements and drops others, and the output can be made as long as the input | store every element, then advance the output index by the condition: `out[n] = x; n += keep;` |
| Each side only picks a value, and both are cheap | one value expression: `min`, `max`, `clamp`, `x = c ? a : b`, `count += c` |
| Each case maps to a constant | a table indexed by the case |
| Each case does different work on the elements | the elements grouped by case, and one loop per group |
| Anything else | the branch |

The cutoff comes from the cost of a wrong guess, roughly 10 to 25 cycles on current CPUs. Doing a few extra operations every time beats that gamble; doing a long computation every time does not.

A compiler may still turn a select back into a branch. Where the condition is a coin flip and the result decides the next step, as in a search, mark it with the language's unpredictable hint. The language file shows the spelling that works.

Done when every repeated branch has been matched to a row.

## 4. Loops

Look at every loop. What matters first is what is **carried**: a value one iteration hands to the next.

Take the first row that matches.

| Trigger | Write |
|---|---|
| It never reaches 32 elements | a plain loop |
| Nothing is carried | a plain loop, with the lengths asserted equal before it |
| It carries an integer total, count, minimum or maximum, or a bitwise OR | a plain loop into a local |
| It carries a float total, minimum or maximum | the **block** form. Float minimum and maximum skip NaN, so test for NaN separately when it must be caught |
| It stops at the first match | the library's search when looking for one exact value (`memchr`, `indexOfScalar`); otherwise the block form: test a whole block, stop, then find the element with a plain loop |
| Each step needs the previous step's result (a parser state, a recurrence) | a plain loop; when there are many independent streams, advance all of them together in the inner loop |

A **block** is 128 bytes of the widest type the loop computes in, handled per step: 16 `f64`, 32 `f32`, 128 `u8`. It is not a register width. Every CPU's registers divide it evenly, and the compiler does the dividing. Float loops need it because compilers must keep the order of float operations, which leaves the plain loop doing one at a time. Fixing the count also gives the same result on every CPU.

Write every loop once and let the compiler choose how far to unroll it. Zig 0.16 and 0.17 need the block form in the plain rows too; zig.md says when.

Then look at how the loop reaches memory. A CPU fetches ahead by itself while addresses advance in steady steps. When they jump, the code has to say early where it goes next. Apply every row that matches.

| Trigger | Write |
|---|---|
| The inner loop jumps over memory (`a[row * width + col]` with `row` changing fastest) | the loops swapped, so the inner one visits neighbours |
| It reads `table[index[i]]`, the table can exceed about 1 MB, and each step does more than add the value to a total | a **prefetch** of `table[index[i + 16]]` at the top of the body, with `i + 16` clamped to the last index. One per row is enough; rows over about 256 bytes get one per 64 bytes |
| The same, with a second lookup through the first (`b[a[index[i]]]`) | two prefetches: `a`'s entry 32 ahead, `b`'s entry 16 ahead |
| Each step computes the next address (binary search, tree or hash-chain walk) over more than about 1 MB, for many independent queries | 16 queries advanced together, one step each, prefetching each query's next address |
| Addresses in order or in a steady step | the loop alone, since the hardware already fetches ahead |

Any loop, whatever it carries:

- It can run without a visible limit (`while (true)`, a retry, a queue): assert a stated bound.
- It is recursion whose depth depends on the input: use a loop with an explicit stack of stated capacity.

Done when you can name what every loop carries and how it reaches memory, and every loop has a bound.

## 5. Functions, files and docs

Look at every function, public declaration and file. Apply every row that matches.

| Trigger | Write |
|---|---|
| The same logic at a second call site | a helper |
| A run of detail between a function's steps, with at most four inputs and one result | a helper named for what it does |
| Any other step of a function | inline, under a one-line comment naming the step |
| Behaviour with one case today | concrete code |
| Behaviour with a second case today | the first of these that fits: a row in a table, an enum with an exhaustive switch, a compile-time parameter, a function pointer called once per batch, a virtual call at a cold boundary |
| A condition only a bug could break | an assertion on entry, one condition each |
| A failure that is expected (bad input, missing file, no memory) | a named error, returned |
| A lookup that may find nothing | an optional |
| A `bool` parameter that switches what the function does | a two-value enum |
| A number with a unit | the unit at the end of the name: `timeout_ms` |
| A public declaration | a comment at the declaration with the facts its signature leaves out: what the caller must guarantee, what the call invalidates, who frees the result, when it fails |
| A reason the code cannot show | a `//` comment in the body, beside the line |
| A file with public items | a view of them without the bodies: the `.h` in C and C++, a `//!` header with a Contents list in Zig and Rust |
| A file over 500 lines of code, or a folder holding one file | a file per transformation, and the single file moved up beside its siblings |

A Zig or Rust file reads top to bottom: header, imports, public types, private types, public functions, the line `// ---- private ----`, private functions in the order they are called, tests. A C or C++ file puts its private functions first, since they must be declared before use.

In Zig and Rust, run `python3 check_style.py <paths>` from this skill's folder. It compares every Contents entry with the code, so a stale list fails, and it checks the file order and the limits above.

Done when every function body reads as one list of steps, every public declaration names its facts, and `check_style.py` exits 0 (in C and C++, when the `.h` declares every public item).

## Proof

- Every block form, and every loop rewritten to drop a branch, has a test that compares it with the plain loop at every length from 0 to 97.
- Every total with no small limit also has a test over a few million equal values, where a type that is too narrow shows.
- The tests pass in both builds: with safety checks on, and optimized exactly as shipped.
- The build names its CPU baseline. When one binary must serve newer CPUs too, compile the file once per baseline and choose at startup.
- When the task is speed, or before claiming any speedup, follow [measure.md](measure.md).

## Reviewing

Report one line per missing form, worst first: `file:line  trigger -> form`. Wrong results come before slow ones, and slow ones before unclear ones. End with the count for each pass, such as `branches: 14 checked, 3 to change`. Count each declaration, statement or loop the pass looks at once, parameters included. A pass is finished when its count covers all of them. A problem no row covers is reported the same way, with `no row` as the trigger.

When you fix existing code, some behaviour is the owner's to decide: anything that looks wrong but could be intended, and any fix that would reject input the old code accepted. List it under `Questions` and keep the old behaviour until they answer. In new code, take the strict form.

[RESEARCH.md](RESEARCH.md) has the measurements and sources behind each rule. Read it before changing a rule.
