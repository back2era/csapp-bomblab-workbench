# BombScope

**English** | [简体中文](./README.zh-CN.md)

Stuck staring at `objdump` assembly while doing **CS:APP BombLab**?  
**BombScope** lets you paste your assembly code into the browser, step through it visually like GDB, color-code nested loops, click any register or variable to see what it means, and translate it to C with one click.

- **Try Online**: <https://back2era.github.io/csapp-bomblab-workbench/>

![BombScope Preview](./docs/preview.png)

## What It Helps You Do

1. **Debug Without Memorizing GDB Commands**  
   Click buttons (or press **`→`** for `ni`, **`Space`** for Continue) to step through instructions, click any address to set a breakpoint, and watch registers, stack values, and your input change in real time.
2. **Never Get Lost in Nested Loops & Functions**  
   Outer loops, inner nested loops, and helper functions (like `func4`) are highlighted in different colors with matching indent bars, so you can see the structure at a glance.
3. **Click What You Don't Understand**  
   Turn on **Explain Mode** and click any register (`%rdi`, `%ebp`), address (`-0x34(%ebp)`), instruction (`lea`, `test`, `cmp`), or C variable (`v_52`) to see what it means and what value is stored there right now.
4. **One-Click C Translation**  
   Click **Decompile C** to view a side-by-side C version with the exact same colors—hovering a line in C highlights the matching assembly instructions.
5. **Ready-to-Try Bomb-Phase 1 ~ 6 + Custom Upload**  
   Practice directly with built-in **Bomb-Phase 1 ~ 6**, or switch to **Custom** to paste or upload your own `objdump -d` / `gdb disassemble` output.

## Run Locally

```bash
npm install
npm run dev
```
