---
title: "Gorilloader: building a red team tool from scratch"
description: A custom loader generator for Windows, with indirect syscalls, polymorphic LLVM obfuscation, and a web interface. Built for red team operations.
image: /assets/img/card/gorilloader.png
---
Gorilloader is built to gain time on the tooling phase before engagements. It takes raw shellcode input and produces a Windows PE binary (.exe or .dll) with configurable injection, encryption, and evasion. The output is about 33 KB and bypasses Defender on a fully patched Windows 11 with cloud protection on.

![The Gorilloader web app]({{ '/assets/img/gorilloader/ui.png' | relative_url }})
*Gorilloader's web app. The offensive details are redacted on purpose.*

## Why classic loaders get caught

Modern EDRs combine multiple detection layers. Static analysis flags suspicious IAT imports like `VirtualAllocEx`, `WriteProcessMemory` and `CreateRemoteThread`. Cleartext strings and known byte patterns get matched by YARA rules. Behavioral analysis catches RWX memory allocations and syscalls from non-ntdll modules through dll hooking. Heuristics scans binary size, entropy, and PE metadata.

The challenge is to trigger none of these signals, neither statically nor dynamically. No single technique is enough, you need to combine indirect syscalls, dynamic API resolution, shellcode encryption, polymorphic obfuscation, anti-analysis, and PE metadata spoofing.

## Compilation pipeline

The tech stack is deliberate. Each layer serves the evasion strategy:

```
Nim source --> C (nim compile --cc:clang) --> LLVM IR --> Custom obfuscation pass (.so) --> PE (Clang-19 + MinGW-w64)
```

Nim compiles to C with no heavy runtime. The `-d:useMalloc` flag disables the GC, `--passC:-nostdlib` strips the standard library. Output binaries start at ~27 KB. Nim also provides compile-time macros for string encryption and code-level obfuscation.

Clang-19 produces LLVM IR from the generated C. At this stage, the custom LLVM pass acts on the IR before code generation.

Everything runs in a multi-stage Docker container embedding Nim 2.2.0, Clang-19, LLVM-19 and MinGW-w64 for Linux-to-Windows cross-compilation.

## Syscall layer: Hell's Gate + indirect execution

The loader never calls `Nt*` functions through their normal entry points.

Hell's Gate enumerates `Zw*` exports from ntdll, sorts by address, and assigns SSNs by position. The N-th function in address order has SSN N:

```nim
for i in 0'u32 ..< expDir.NumberOfNames:
  let fname = cast[ptr UncheckedArray[byte]](cast[uint](ntdllBase) + uint(names[i]))
  if fname[0] == byte(ord('Z')) and fname[1] == byte(ord('w')):
    scTable[scCount].address = funcAddr
    scTable[scCount].hash = djb2(fname)
    inc scCount
sortEntries()
for i in 0 ..< scCount:
  scTable[i].ssn = uint32(i)
```

If an EDR has hooked a function (the `4C 8B D1 B8` prologue is patched), Halo's Gate resolves the SSN from unhooked neighbors:

```nim
for j in 1 .. 30:
  if i >= j:
    let nb = cast[ptr UncheckedArray[byte]](scTable[i - j].address)
    if nb[0] == 0x4C and nb[1] == 0x8B and nb[2] == 0xD1 and nb[3] == 0xB8:
      return cast[ptr uint32](addr nb[4])[] + uint32(j)
```

Resolving the SSN is not enough. If the syscall executes from a memory region that is not ntdll, some EDRs detect it via the call stack. The loader scans ntdll's `.text` section for a `syscall; ret` gadget (`0F 05 C3`) and jumps to it, so the return address on the stack points into ntdll:

```nim
for i in 0 ..< int(textSize) - 2:
  if textStart[i] == 0x0F and textStart[i+1] == 0x05 and textStart[i+2] == 0xC3:
    syscallGadget = cast[pointer](addr textStart[i])
    break
```

Hooks are bypassed, and the call stack looks legitimate.

## IAT layer: PEB walking + djb2 hashing

No suspicious imports on our binaries. The IAT contains only standard KERNEL32 and msvcrt entries. All sensitive APIs are resolved at runtime by PEB Walking `InMemoryOrderModuleList`, hashing module and export names with djb2, and comparing against precomputed uint32 constants:

```nim
const
  H_MOD_KERNEL32  = 0x7040EE75'u32
  H_MOD_NTDLL     = 0x22D3B5ED'u32
  H_CreateProcessA = 0xAEB52E19'u32
  H_LoadLibraryW   = 0x5FBFF111'u32
```

Function names never appear in cleartext anywhere in the binary.

## Injection methods

Four methods are implemented. Memory operations should ALWAYS follow the RW -> RX pattern, the binary never requests RWX.

| Method | Technique | Detection status |
|---|---|---|
| **Thread Pool** | TpAllocWork -> TpPostWork -> TpReleaseWork | Passes Defender |
| **Early Bird APC** | CreateProcess(SUSPENDED) -> NtQueueApcThread -> NtResumeThread | Passes Defender |
| **Module Stomping** | LoadLibraryW -> overwrite .text -> execute | Passes Defender |
| **CreateRemoteThread** | VirtualAllocEx -> WriteProcessMemory -> CreateRemoteThread | Detected |

Module stomping is the stealthiest: it loads a legitimate Windows DLL, changes its `.text` section from RX to RW, writes shellcode over it, then sets permissions back to RX. The executable memory corresponds to a legitimately loaded module, no `VirtualAlloc`, no new allocation. CreateRemoteThread is not optimal for OPSEC, it is the most monitored injection primitive but the most basic injection technique and you'll be surprised how often it works.

## Polymorphic LLVM obfuscation

The centerpiece. The LLVM pass is a plugin compiled as a `.so` that operates on IR, after the C frontend and before machine code generation. It combines three transformations, each polymorphic thanks to `std::random_device`:

**Instruction substitution** : ~75% of arithmetic/logic operations (ADD, SUB, XOR, AND, OR) are replaced with equivalent expressions chosen randomly from 2-3 variants. Example: `a + b` becomes `(a ^ b) + 2*(a & b)`.

**Opaque predicates** : always-true conditions like `x*(x+1) % 2 == 0` are injected into the control flow. Four forms, randomly selected, with random constants. A disassembler cannot prove them statically.

**Control flow flattening** : function CFGs are collapsed into a single `while/switch` dispatch loop with randomized case indices and shuffled block order:

```
Before:  A -> B -> C -> D
After:   while(1) { switch(state) { case 23471: A; state=8923; case 8923: B; ... } }
```

Each build is seeded with `std::random_device`. Two builds from the same source produce different binaries with different signatures. All three transformations are independently configurable via environment variables (`OBF_INSTSUB`, `OBF_OPAQUE`, `OBF_FLATTEN`).

## Nim-level obfuscation

In addition to the LLVM pass, the Nim code includes its own obfuscation layer:

- **Encrypted strings**: an `encStr` macro encrypts strings at compile time with XOR and decrypts them at runtime
- **Junk code**: useless computation blocks inserted via opaque predicates that are always false (`opaqueFalse()`)
- **Switch dispatch**: `flatDispatch3`/`flatDispatch4` templates that linearize instruction sequences into a switch-case
- **Arithmetic substitutions**: `obfAdd`, `obfSub`, `obfXor`, templates that replace operations with bitwise equivalences

## Anti-debug and anti-sandbox

**Anti-debug**: PEB.BeingDebugged flag (GS segment, offset 0x60 on x64), NtQueryInformationProcess (DebugPort + DebugFlags), QueryPerformanceCounter timing check (>50ms on a trivial loop = single-stepping), hardware breakpoint detection (DR0-DR3 via NtGetContextThread).

**Anti-sandbox**: CPU cores >= 2, RAM >= 2 GB, disk >= 60 GB, uptime >= 20 min, username blacklist, recent files count >= 10. Thresholds that eliminate most automated analysis VMs.

All checks use indirect syscalls. The layer is independently toggleable for this project but should always be included on your loader.

## Results

| Configuration | Binary size | Windows Defender (Win11 24H2, cloud on) |
|---|---|---|
| No obfuscation, no anti-analysis | ~27 KB | Blocked |
| Full obfuscation + anti-debug + anti-sandbox | ~33 KB | Bypass |

The 33 KB binary is remarkably small. For comparison, a standard Cobalt Strike loader is 200-400 KB. Less code, fewer patterns to match, less suspicious entropy.

Shellcode encryption uses ChaCha20 (RFC 8439, 256-bit key) or XOR 16 bytes. The shellcode is decrypted in memory just before injection and never appears in cleartext on disk minimizing greatly the chances of it being flagged.

## Operator interface

The tool is deployed as a Docker webapp (FastAPI backend, single-page frontend):

- Upload raw shellcode (.bin)
- Select injection method, encryption, obfuscation passes, anti-analysis options
- Generate and download the binary
- Built-in test mode with embedded calc.exe shellcode
- Profile system for saving and sharing configurations


## Known limitations

- **No sleep obfuscation** : the shellcode runs immediately after injection. Adding encrypted sleep with timer-based decryption would improve persistency but this was not the goal of this project.
- **No ETW patching** : the djb2 hash for `EtwEventWrite` is already resolved in the codebase but not called. Patching ETW would reduce telemetry sent to the EDR.
- **No post-injection memory scan evasion** : once the shellcode is running, periodic memory scans can find it.
- **Static signature lifespan** : the polymorphic output changes per build, but the obfuscation patterns themselves could be fingerprinted over time.

---

The code is private. This page is here to show the project exists and what it covers. If you are hiring and want to see it in action, I am happy to give a walkthrough: [malicexyz@ik.me](mailto:malicexyz@ik.me).
