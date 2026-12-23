# BombScope — CS:APP Assembly, Web GDB & C Decompiler

**English** | [简体中文](./README.zh-CN.md)

An interactive web workbench for **CS:APP BombLab** and x86 / x86-64 assembly reverse engineering, designed with a clean macOS / Debian desktop-inspired UI.

- **Online Demo**: <https://back2era.github.io/csapp-bomblab-workbench/>

## Features

- **Paste or Upload Disassembly**: Supports `objdump -d`, `gdb disassemble`, and local `.s` / `.asm` / `.txt` files. Includes built-in **Bomb-Phase 1 ~ 6** presets and a blank **Custom** workspace.
- **Button & Keyboard Web GDB**: One-click **Run**, **Continue (`Space`)**, **ni (`→`)**, **si**, **finish**, **Step Back**, and gutter **Breakpoints**. Inspect live Registers, `EFLAGS` (`ZF/SF/CF/OF`), Stack frames, `.rodata` memory, and built-in BombLab routines (`explode_bomb`, `strings_not_equal`, `string_length`, `read_six_numbers`, `sscanf`).
- **Nested Loop & Function Color Coding**: Automatically highlights outer loops, inner nested loops, and callee functions with matching indent rails and colors, plus hex (`<+0x39>`) and GDB decimal (`<+57>`) offset toggles.
- **Toggleable Explain Mode**: Turn **Explain Mode** on to click any register, memory operand, address, opcode, or C stack variable (e.g. `v_52`, `v_24`) and inspect its meaning alongside live GDB values.
- **One-Click C Decompilation**: Synchronized side-by-side C view sharing the exact same scope colors and bidirectional hover highlighting.
- **Adjustable Typography & Themes**: Bundled **JetBrains Mono**, **IBM Plex Mono**, and **Inter** with font family, size, and line-height controls, plus Light / Dark themes and `EN / ZH` UI switching.

## Keyboard Shortcuts

| Key | Action |
| :--- | :--- |
| `→` (Right Arrow) | Step over (`ni`) |
| `Space` | Continue (`c`) |
| `Esc` | Close modal or explanation popover |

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
