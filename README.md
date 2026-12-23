# BombScope — CS:APP Assembly, Web GDB & C Decompiler

An interactive web workbench for **CS:APP BombLab** and x86 / x86-64 assembly reverse engineering, featuring a clean macOS / Debian desktop-inspired UI.

## Features

- **Paste or Upload Disassembly**: Supports `objdump -d`, `gdb disassemble`, and local `.s` / `.asm` / `.txt` files, plus built-in **Bomb-Phase 1 ~ 6** presets and a blank **Custom** workspace.
- **Button & Keyboard-Driven Web GDB**:
  - One-click controls for **Run**, **Continue (`Space`)**, **ni (`→`)**, **si**, **finish**, **Step Back**, and gutter **Breakpoints**.
  - Live Registers, `EFLAGS` (`ZF/SF/CF/OF`), Stack frames, `.rodata` memory inspection, and built-in BombLab intrinsics (`explode_bomb`, `strings_not_equal`, `string_length`, `read_six_numbers`, `sscanf`).
- **Nested Loop & Function Color Coding**: Automatically detects nested loops and callee functions, rendering matching indent rails and distinct colors in both Assembly and C.
- **Toggleable Explain Mode**: Enable **Explain Mode** and click any register, memory slot, address, instruction, or C stack variable (e.g. `v_52`, `v_24`) to inspect its meaning and live GDB value.
- **One-Click C Decompilation**: Synchronized side-by-side C view with matching scope colors and bidirectional hover highlighting.
- **Typography Controls**: Bundled **JetBrains Mono**, **IBM Plex Mono**, and **Inter** with adjustable code font family, size, and line height, plus Light / Dark themes and ZH / EN UI.

## Local Development

```bash
npm install
npm run dev
```

## Testing & Build

```bash
npm test
npm run build
```
