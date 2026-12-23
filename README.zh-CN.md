# BombScope — CS:APP 汇编解析、Web GDB 调试与 C 语言对照工作台

[English](./README.md) | **简体中文**

面向 **CS:APP BombLab** 与 x86 / x86-64 汇编逆向学习的交互式网页工作台，界面采用简洁的 macOS / Debian 桌面风格设计。

- **在线地址**：<https://back2era.github.io/csapp-bomblab-workbench/>

## 核心功能

- **粘贴或上传汇编代码**：支持直接粘贴 `objdump -d`、`gdb disassemble` 输出，或上传本地 `.s` / `.asm` / `.txt` 文件；内置 **Bomb-Phase 1 ~ 6** 示例与默认空白的 **自定义** 工作区。
- **按钮 + 快捷键 Web GDB 调试**：提供 **重置 (Run)**、**继续 (`Space`)**、**ni (`→`)**、**si**、**finish**、**回退** 与左侧地址栏 **断点** 开关；右侧实时展示寄存器、`EFLAGS`（`ZF/SF/CF/OF`）、栈帧与 `.rodata` 数据，并内置常见 BombLab 库函数模拟（`explode_bomb`、`strings_not_equal`、`string_length`、`read_six_numbers`、`sscanf`）。
- **嵌套循环与子函数颜色区分**：自动识别外层循环、内层嵌套循环和嵌套子函数，在汇编与 C 代码中以不同字体配色和左侧缩进色带清晰区分；支持十六进制（`<+0x39>`）与 GDB 十进制（`<+57>`）函数内偏移一键切换。
- **可开关的点击解释模式**：开启 **解释模式** 后，点击任意寄存器、内存操作数、地址、指令或 C 语言栈变量（如 `v_52`、`v_24`），即可弹窗查看含义与当前 GDB 实时数值/数据预览。
- **一键转 C（同色联动）**：一键生成并列对照的 C 语言程序，保持与汇编完全一致的作用域配色，支持悬停双向高亮对应代码。
- **字体与主题调节**：内置 **JetBrains Mono**、**IBM Plex Mono** 与 **Inter** 字体，支持切换等宽字体、调节字号与行距，支持浅色 / 深色主题与中英文界面切换。

## 常用快捷键

| 按键 | 功能 |
| :--- | :--- |
| `→`（右方向键） | 单步步过（`ni`） |
| `Space`（空格键） | 继续运行（`c`） |
| `Esc` | 关闭弹窗或解释卡片 |

## 本地运行

```bash
npm install
npm run dev
```

## 测试与构建

```bash
npm test
npm run build
```
