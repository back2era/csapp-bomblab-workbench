import type { BombPreset } from './types';

export const BOMB_PRESETS: BombPreset[] = [
  {
    id: 'bomb-phase-1',
    titleZh: 'Bomb-Phase 1',
    titleEn: 'Bomb-Phase 1',
    subtitleZh: '来自 D:\\bomb 原文件：比较输入与 .rodata 字符串 (0x80497c0)',
    subtitleEn: 'From D:\\bomb: compares input against .rodata string at 0x80497c0',
    defaultInput: 'Public speaking is very easy.',
    answerHintZh: '答案位于 .rodata 0x80497c0："Public speaking is very easy."',
    answerHintEn: 'Expected string at 0x80497c0: "Public speaking is very easy."',
    rodata: [
      {
        address: '0x80497c0',
        label: 'phase1_str',
        kind: 'string',
        value: 'Public speaking is very easy.',
      },
    ],
    assembly: `08048b20 <phase_1>:
  8048b20:   55                      pushl   %ebp
  8048b21:   89 e5                   movl    %esp,%ebp
  8048b23:   83 ec 08                subl    $0x8,%esp
  8048b26:   8b 45 08                movl    0x8(%ebp),%eax
  8048b29:   83 c4 f8                addl    $-0x8,%esp
  8048b2c:   68 c0 97 04 08          pushl   $0x80497c0
  8048b31:   50                      pushl   %eax
  8048b32:   e8 f9 04 00 00          calll   8049030 <strings_not_equal>
  8048b37:   83 c4 10                addl    $0x10,%esp
  8048b3a:   85 c0                   testl   %eax,%eax
  8048b3c:   74 05                   je      8048b43 <phase_1+0x23>
  8048b3e:   e8 b9 09 00 00          calll   80494fc <explode_bomb>
  8048b43:   89 ec                   movl    %ebp,%esp
  8048b45:   5d                      popl    %ebp
  8048b46:   c3                      retl`,
  },
  {
    id: 'bomb-phase-2',
    titleZh: 'Bomb-Phase 2',
    titleEn: 'Bomb-Phase 2',
    subtitleZh: '来自 D:\\bomb 原文件：read_six_numbers + 循环检验 a[i] == (i+1) * a[i-1]',
    subtitleEn: 'From D:\\bomb: read_six_numbers + loop checking a[i] == (i+1) * a[i-1]',
    defaultInput: '1 2 6 24 120 720',
    answerHintZh: 'a[0]=1，之后第 i 项等于 (i+1)*a[i-1]，即阶乘序列：1 2 6 24 120 720',
    answerHintEn: 'Factorial sequence: "1 2 6 24 120 720"',
    rodata: [],
    assembly: `08048b48 <phase_2>:
  8048b48:   55                      pushl   %ebp
  8048b49:   89 e5                   movl    %esp,%ebp
  8048b4b:   83 ec 20                subl    $0x20,%esp
  8048b4e:   56                      pushl   %esi
  8048b4f:   53                      pushl   %ebx
  8048b50:   8b 55 08                movl    0x8(%ebp),%edx
  8048b53:   83 c4 f8                addl    $-0x8,%esp
  8048b56:   8d 45 e8                leal    -0x18(%ebp),%eax
  8048b59:   50                      pushl   %eax
  8048b5a:   52                      pushl   %edx
  8048b5b:   e8 78 04 00 00          calll   8048fd8 <read_six_numbers>
  8048b60:   83 c4 10                addl    $0x10,%esp
  8048b63:   83 7d e8 01             cmpl    $0x1,-0x18(%ebp)
  8048b67:   74 05                   je      8048b6e <phase_2+0x26>
  8048b69:   e8 8e 09 00 00          calll   80494fc <explode_bomb>
  8048b6e:   bb 01 00 00 00          movl    $0x1,%ebx
  8048b73:   8d 75 e8                leal    -0x18(%ebp),%esi
  8048b76:   8d 43 01                leal    0x1(%ebx),%eax
  8048b79:   0f af 44 9e fc          imull   -0x4(%esi,%ebx,4),%eax
  8048b7e:   39 04 9e                cmpl    %eax,(%esi,%ebx,4)
  8048b81:   74 05                   je      8048b88 <phase_2+0x40>
  8048b83:   e8 74 09 00 00          calll   80494fc <explode_bomb>
  8048b88:   43                      incl    %ebx
  8048b89:   83 fb 05                cmpl    $0x5,%ebx
  8048b8c:   7e e8                   jle     8048b76 <phase_2+0x2e>
  8048b8e:   8d 65 d8                leal    -0x28(%ebp),%esp
  8048b91:   5b                      popl    %ebx
  8048b92:   5e                      popl    %esi
  8048b93:   89 ec                   movl    %ebp,%esp
  8048b95:   5d                      popl    %ebp
  8048b96:   c3                      retl`,
  },
  {
    id: 'bomb-phase-3',
    titleZh: 'Bomb-Phase 3',
    titleEn: 'Bomb-Phase 3',
    subtitleZh: '来自 D:\\bomb 原文件：sscanf("%d %c %d") + 0x80497e8 跳转表分支校验',
    subtitleEn: 'From D:\\bomb: sscanf("%d %c %d") + jump table at 0x80497e8',
    defaultInput: '0 q 777',
    answerHintZh: '格式 "%d %c %d"，共有 8 个合法分支：如 "0 q 777"、"1 b 214"、"2 b 755"、"3 k 251"、"4 o 160"、"5 t 458"、"6 v 780"、"7 b 524"',
    answerHintEn: 'Format "%d %c %d": e.g. "0 q 777", "1 b 214", "2 b 755", etc.',
    rodata: [
      { address: '0x80497de', label: 'fmt_phase3', kind: 'string', value: '%d %c %d' },
      {
        address: '0x80497e8',
        label: 'jump_table',
        kind: 'int32_array',
        value: '0x8048be0, 0x8048c00, 0x8048c16, 0x8048c28, 0x8048c40, 0x8048c52, 0x8048c64, 0x8048c76',
      },
    ],
    assembly: `08048b98 <phase_3>:
  8048b98:   55                      pushl   %ebp
  8048b99:   89 e5                   movl    %esp,%ebp
  8048b9b:   83 ec 14                subl    $0x14,%esp
  8048b9e:   53                      pushl   %ebx
  8048b9f:   8b 55 08                movl    0x8(%ebp),%edx
  8048ba2:   83 c4 f4                addl    $-0xc,%esp
  8048ba5:   8d 45 fc                leal    -0x4(%ebp),%eax
  8048ba8:   50                      pushl   %eax
  8048ba9:   8d 45 fb                leal    -0x5(%ebp),%eax
  8048bac:   50                      pushl   %eax
  8048bad:   8d 45 f4                leal    -0xc(%ebp),%eax
  8048bb0:   50                      pushl   %eax
  8048bb1:   68 de 97 04 08          pushl   $0x80497de
  8048bb6:   52                      pushl   %edx
  8048bb7:   e8 a4 fc ff ff          calll   8048860 <sscanf>
  8048bbc:   83 c4 20                addl    $0x20,%esp
  8048bbf:   83 f8 02                cmpl    $0x2,%eax
  8048bc2:   7f 05                   jg      8048bc9 <phase_3+0x31>
  8048bc4:   e8 33 09 00 00          calll   80494fc <explode_bomb>
  8048bc9:   83 7d f4 07             cmpl    $0x7,-0xc(%ebp)
  8048bcd:   0f 87 b5 00 00 00       ja      8048c88 <phase_3+0xf0>
  8048bd3:   8b 45 f4                movl    -0xc(%ebp),%eax
  8048bd6:   ff 24 85 e8 97 04 08    jmpl    *0x80497e8(,%eax,4)
  8048be0:   b3 71                   movb    $0x71,%bl
  8048be2:   81 7d fc 09 03 00 00    cmpl    $0x309,-0x4(%ebp)
  8048be9:   0f 84 a0 00 00 00       je      8048c8f <phase_3+0xf7>
  8048bef:   e8 08 09 00 00          calll   80494fc <explode_bomb>
  8048bf4:   e9 96 00 00 00          jmp     8048c8f <phase_3+0xf7>
  8048c00:   b3 62                   movb    $0x62,%bl
  8048c02:   81 7d fc d6 00 00 00    cmpl    $0xd6,-0x4(%ebp)
  8048c09:   0f 84 80 00 00 00       je      8048c8f <phase_3+0xf7>
  8048c0f:   e8 e8 08 00 00          calll   80494fc <explode_bomb>
  8048c14:   eb 79                   jmp     8048c8f <phase_3+0xf7>
  8048c16:   b3 62                   movb    $0x62,%bl
  8048c18:   81 7d fc f3 02 00 00    cmpl    $0x2f3,-0x4(%ebp)
  8048c1f:   74 6e                   je      8048c8f <phase_3+0xf7>
  8048c21:   e8 d6 08 00 00          calll   80494fc <explode_bomb>
  8048c26:   eb 67                   jmp     8048c8f <phase_3+0xf7>
  8048c28:   b3 6b                   movb    $0x6b,%bl
  8048c2a:   81 7d fc fb 00 00 00    cmpl    $0xfb,-0x4(%ebp)
  8048c31:   74 5c                   je      8048c8f <phase_3+0xf7>
  8048c33:   e8 c4 08 00 00          calll   80494fc <explode_bomb>
  8048c38:   eb 55                   jmp     8048c8f <phase_3+0xf7>
  8048c40:   b3 6f                   movb    $0x6f,%bl
  8048c42:   81 7d fc a0 00 00 00    cmpl    $0xa0,-0x4(%ebp)
  8048c49:   74 44                   je      8048c8f <phase_3+0xf7>
  8048c4b:   e8 ac 08 00 00          calll   80494fc <explode_bomb>
  8048c50:   eb 3d                   jmp     8048c8f <phase_3+0xf7>
  8048c52:   b3 74                   movb    $0x74,%bl
  8048c54:   81 7d fc ca 01 00 00    cmpl    $0x1ca,-0x4(%ebp)
  8048c5b:   74 32                   je      8048c8f <phase_3+0xf7>
  8048c5d:   e8 9a 08 00 00          calll   80494fc <explode_bomb>
  8048c62:   eb 2b                   jmp     8048c8f <phase_3+0xf7>
  8048c64:   b3 76                   movb    $0x76,%bl
  8048c66:   81 7d fc 0c 03 00 00    cmpl    $0x30c,-0x4(%ebp)
  8048c6d:   74 20                   je      8048c8f <phase_3+0xf7>
  8048c6f:   e8 88 08 00 00          calll   80494fc <explode_bomb>
  8048c74:   eb 19                   jmp     8048c8f <phase_3+0xf7>
  8048c76:   b3 62                   movb    $0x62,%bl
  8048c78:   81 7d fc 0c 02 00 00    cmpl    $0x20c,-0x4(%ebp)
  8048c7f:   74 0e                   je      8048c8f <phase_3+0xf7>
  8048c81:   e8 76 08 00 00          calll   80494fc <explode_bomb>
  8048c86:   eb 07                   jmp     8048c8f <phase_3+0xf7>
  8048c88:   b3 78                   movb    $0x78,%bl
  8048c8a:   e8 6d 08 00 00          calll   80494fc <explode_bomb>
  8048c8f:   3a 5d fb                cmpb    -0x5(%ebp),%bl
  8048c92:   74 05                   je      8048c99 <phase_3+0x101>
  8048c94:   e8 63 08 00 00          calll   80494fc <explode_bomb>
  8048c99:   8b 5d e8                movl    -0x18(%ebp),%ebx
  8048c9c:   89 ec                   movl    %ebp,%esp
  8048c9e:   5d                      popl    %ebp
  8048c9f:   c3                      retl`,
  },
  {
    id: 'bomb-phase-4',
    titleZh: 'Bomb-Phase 4',
    titleEn: 'Bomb-Phase 4',
    subtitleZh: '来自 D:\\bomb 原文件：嵌套递归子函数 func4(n) == 0x37 (55)',
    subtitleEn: 'From D:\\bomb: nested recursive func4(n) == 0x37 (55)',
    defaultInput: '9',
    answerHintZh: 'func4 计算斐波那契数：func4(1)=1, func4(2)=2, ..., func4(9)=55 (0x37)，因此答案是 9',
    answerHintEn: 'func4(x) computes Fibonacci: func4(9) == 55 (0x37). Answer: "9"',
    rodata: [{ address: '0x8049808', label: 'fmt_phase4', kind: 'string', value: '%d' }],
    assembly: `08048ce0 <phase_4>:
  8048ce0:   55                      pushl   %ebp
  8048ce1:   89 e5                   movl    %esp,%ebp
  8048ce3:   83 ec 18                subl    $0x18,%esp
  8048ce6:   8b 55 08                movl    0x8(%ebp),%edx
  8048ce9:   83 c4 fc                addl    $-0x4,%esp
  8048cec:   8d 45 fc                leal    -0x4(%ebp),%eax
  8048cef:   50                      pushl   %eax
  8048cf0:   68 08 98 04 08          pushl   $0x8049808
  8048cf5:   52                      pushl   %edx
  8048cf6:   e8 65 fb ff ff          calll   8048860 <sscanf>
  8048cfb:   83 c4 10                addl    $0x10,%esp
  8048cfe:   83 f8 01                cmpl    $0x1,%eax
  8048d01:   75 06                   jne     8048d09 <phase_4+0x29>
  8048d03:   83 7d fc 00             cmpl    $0x0,-0x4(%ebp)
  8048d07:   7f 05                   jg      8048d0e <phase_4+0x2e>
  8048d09:   e8 ee 07 00 00          calll   80494fc <explode_bomb>
  8048d0e:   83 c4 f4                addl    $-0xc,%esp
  8048d11:   8b 45 fc                movl    -0x4(%ebp),%eax
  8048d14:   50                      pushl   %eax
  8048d15:   e8 86 ff ff ff          calll   8048ca0 <func4>
  8048d1a:   83 c4 10                addl    $0x10,%esp
  8048d1d:   83 f8 37                cmpl    $0x37,%eax
  8048d20:   74 05                   je      8048d27 <phase_4+0x47>
  8048d22:   e8 d5 07 00 00          calll   80494fc <explode_bomb>
  8048d27:   89 ec                   movl    %ebp,%esp
  8048d29:   5d                      popl    %ebp
  8048d2a:   c3                      retl

08048ca0 <func4>:
  8048ca0:   55                      pushl   %ebp
  8048ca1:   89 e5                   movl    %esp,%ebp
  8048ca3:   83 ec 10                subl    $0x10,%esp
  8048ca6:   56                      pushl   %esi
  8048ca7:   53                      pushl   %ebx
  8048ca8:   8b 5d 08                movl    0x8(%ebp),%ebx
  8048cab:   83 fb 01                cmpl    $0x1,%ebx
  8048cae:   7e 20                   jle     8048cd0 <func4+0x30>
  8048cb0:   83 c4 f4                addl    $-0xc,%esp
  8048cb3:   8d 43 ff                leal    -0x1(%ebx),%eax
  8048cb6:   50                      pushl   %eax
  8048cb7:   e8 e4 ff ff ff          calll   8048ca0 <func4>
  8048cbc:   89 c6                   movl    %eax,%esi
  8048cbe:   83 c4 f4                addl    $-0xc,%esp
  8048cc1:   8d 43 fe                leal    -0x2(%ebx),%eax
  8048cc4:   50                      pushl   %eax
  8048cc5:   e8 d6 ff ff ff          calll   8048ca0 <func4>
  8048cca:   01 f0                   addl    %esi,%eax
  8048ccc:   eb 07                   jmp     8048cd5 <func4+0x35>
  8048cd0:   b8 01 00 00 00          movl    $0x1,%eax
  8048cd5:   8d 65 e8                leal    -0x18(%ebp),%esp
  8048cd8:   5b                      popl    %ebx
  8048cd9:   5e                      popl    %esi
  8048cda:   89 ec                   movl    %ebp,%esp
  8048cdc:   5d                      popl    %ebp
  8048cdd:   c3                      retl`,
  },
  {
    id: 'bomb-phase-5',
    titleZh: 'Bomb-Phase 5',
    titleEn: 'Bomb-Phase 5',
    subtitleZh: '来自 D:\\bomb 原文件：循环取低 4 位查 array.123 拼出 "giants"',
    subtitleEn: 'From D:\\bomb: loop masks low 4 bits into array.123 to spell "giants"',
    defaultInput: 'opekma',
    answerHintZh: '长度 6 字符，各自 ASCII 低 4 位索引 array.123 ("isrveawhobpnutfg") 拼出 "giants"（索引 15,0,5,11,13,1，如 "opekma"）',
    answerHintEn: '6 chars whose low 4 bits are [15,0,5,11,13,1] into "isrveawhobpnutfg" -> "giants" (e.g. "opekma")',
    rodata: [
      { address: '0x804b220', label: 'array.123', kind: 'string', value: 'isrveawhobpnutfg' },
      { address: '0x804980b', label: 'target_giants', kind: 'string', value: 'giants' },
    ],
    assembly: `08048d2c <phase_5>:
  8048d2c:   55                      pushl   %ebp
  8048d2d:   89 e5                   movl    %esp,%ebp
  8048d2f:   83 ec 10                subl    $0x10,%esp
  8048d32:   56                      pushl   %esi
  8048d33:   53                      pushl   %ebx
  8048d34:   8b 5d 08                movl    0x8(%ebp),%ebx
  8048d37:   83 c4 f4                addl    $-0xc,%esp
  8048d3a:   53                      pushl   %ebx
  8048d3b:   e8 d8 02 00 00          calll   8049018 <string_length>
  8048d40:   83 c4 10                addl    $0x10,%esp
  8048d43:   83 f8 06                cmpl    $0x6,%eax
  8048d46:   74 05                   je      8048d4d <phase_5+0x21>
  8048d48:   e8 af 07 00 00          calll   80494fc <explode_bomb>
  8048d4d:   31 d2                   xorl    %edx,%edx
  8048d4f:   8d 4d f8                leal    -0x8(%ebp),%ecx
  8048d52:   be 20 b2 04 08          movl    $0x804b220,%esi
  8048d57:   8a 04 1a                movb    (%edx,%ebx),%al
  8048d5a:   24 0f                   andb    $0xf,%al
  8048d5c:   0f be c0                movsbl  %al,%eax
  8048d5f:   8a 04 30                movb    (%eax,%esi),%al
  8048d62:   88 04 0a                movb    %al,(%edx,%ecx)
  8048d65:   42                      incl    %edx
  8048d66:   83 fa 05                cmpl    $0x5,%edx
  8048d69:   7e ec                   jle     8048d57 <phase_5+0x2b>
  8048d6b:   c6 45 fe 00             movb    $0x0,-0x2(%ebp)
  8048d6f:   83 c4 f8                addl    $-0x8,%esp
  8048d72:   68 0b 98 04 08          pushl   $0x804980b
  8048d77:   8d 45 f8                leal    -0x8(%ebp),%eax
  8048d7a:   50                      pushl   %eax
  8048d7b:   e8 b0 02 00 00          calll   8049030 <strings_not_equal>
  8048d80:   83 c4 10                addl    $0x10,%esp
  8048d83:   85 c0                   testl   %eax,%eax
  8048d85:   74 05                   je      8048d8c <phase_5+0x60>
  8048d87:   e8 70 07 00 00          calll   80494fc <explode_bomb>
  8048d8c:   8d 65 e8                leal    -0x18(%ebp),%esp
  8048d8f:   5b                      popl    %ebx
  8048d90:   5e                      popl    %esi
  8048d91:   89 ec                   movl    %ebp,%esp
  8048d93:   5d                      popl    %ebp
  8048d94:   c3                      retl`,
  },
  {
    id: 'bomb-phase-6',
    titleZh: 'Bomb-Phase 6',
    titleEn: 'Bomb-Phase 6',
    subtitleZh: '来自 D:\\bomb 原文件：包含嵌套 for 循环校验互异 1..6，按节点值降序重排链表',
    subtitleEn: 'From D:\\bomb: nested loops validate 1..6 permutation and sort node1..node6 descending',
    defaultInput: '4 2 6 3 1 5',
    answerHintZh: 'node1=253, node2=725, node3=301, node4=997, node5=212, node6=432。按节点值降序排列节点编号：4 2 6 3 1 5',
    answerHintEn: 'Sort node1..node6 descending by value (997,725,432,301,253,212): "4 2 6 3 1 5"',
    rodata: [
      { address: '0x804b230', label: 'node6', kind: 'int32_array', value: '432, 6, 0x0' },
      { address: '0x804b23c', label: 'node5', kind: 'int32_array', value: '212, 5, 0x804b230' },
      { address: '0x804b248', label: 'node4', kind: 'int32_array', value: '997, 4, 0x804b23c' },
      { address: '0x804b254', label: 'node3', kind: 'int32_array', value: '301, 3, 0x804b248' },
      { address: '0x804b260', label: 'node2', kind: 'int32_array', value: '725, 2, 0x804b254' },
      { address: '0x804b26c', label: 'node1', kind: 'int32_array', value: '253, 1, 0x804b260' },
    ],
    assembly: `08048d98 <phase_6>:
  8048d98:   55                      pushl   %ebp
  8048d99:   89 e5                   movl    %esp,%ebp
  8048d9b:   83 ec 4c                subl    $0x4c,%esp
  8048d9e:   57                      pushl   %edi
  8048d9f:   56                      pushl   %esi
  8048da0:   53                      pushl   %ebx
  8048da1:   8b 55 08                movl    0x8(%ebp),%edx
  8048da4:   c7 45 cc 6c b2 04 08    movl    $0x804b26c,-0x34(%ebp)
  8048dab:   83 c4 f8                addl    $-0x8,%esp
  8048dae:   8d 45 e8                leal    -0x18(%ebp),%eax
  8048db1:   50                      pushl   %eax
  8048db2:   52                      pushl   %edx
  8048db3:   e8 20 02 00 00          calll   8048fd8 <read_six_numbers>
  8048db8:   31 ff                   xorl    %edi,%edi
  8048dba:   83 c4 10                addl    $0x10,%esp
  8048dc0:   8d 45 e8                leal    -0x18(%ebp),%eax
  8048dc3:   8b 04 b8                movl    (%eax,%edi,4),%eax
  8048dc6:   48                      decl    %eax
  8048dc7:   83 f8 05                cmpl    $0x5,%eax
  8048dca:   76 05                   jbe     8048dd1 <phase_6+0x39>
  8048dcc:   e8 2b 07 00 00          calll   80494fc <explode_bomb>
  8048dd1:   8d 5f 01                leal    0x1(%edi),%ebx
  8048dd4:   83 fb 05                cmpl    $0x5,%ebx
  8048dd7:   7f 23                   jg      8048dfc <phase_6+0x64>
  8048dd9:   8d 04 bd 00 00 00 00    leal    (,%edi,4),%eax
  8048de0:   89 45 c8                movl    %eax,-0x38(%ebp)
  8048de3:   8d 75 e8                leal    -0x18(%ebp),%esi
  8048de6:   8b 55 c8                movl    -0x38(%ebp),%edx
  8048de9:   8b 04 32                movl    (%edx,%esi),%eax
  8048dec:   3b 04 9e                cmpl    (%esi,%ebx,4),%eax
  8048def:   75 05                   jne     8048df6 <phase_6+0x5e>
  8048df1:   e8 06 07 00 00          calll   80494fc <explode_bomb>
  8048df6:   43                      incl    %ebx
  8048df7:   83 fb 05                cmpl    $0x5,%ebx
  8048dfa:   7e ea                   jle     8048de6 <phase_6+0x4e>
  8048dfc:   47                      incl    %edi
  8048dfd:   83 ff 05                cmpl    $0x5,%edi
  8048e00:   7e be                   jle     8048dc0 <phase_6+0x28>
  8048e02:   31 ff                   xorl    %edi,%edi
  8048e04:   8d 4d e8                leal    -0x18(%ebp),%ecx
  8048e07:   8d 45 d0                leal    -0x30(%ebp),%eax
  8048e0a:   89 45 c4                movl    %eax,-0x3c(%ebp)
  8048e10:   8b 75 cc                movl    -0x34(%ebp),%esi
  8048e13:   bb 01 00 00 00          movl    $0x1,%ebx
  8048e18:   8d 04 bd 00 00 00 00    leal    (,%edi,4),%eax
  8048e1f:   89 c2                   movl    %eax,%edx
  8048e21:   3b 1c 08                cmpl    (%eax,%ecx),%ebx
  8048e24:   7d 12                   jge     8048e38 <phase_6+0xa0>
  8048e26:   8b 04 0a                movl    (%edx,%ecx),%eax
  8048e30:   8b 76 08                movl    0x8(%esi),%esi
  8048e33:   43                      incl    %ebx
  8048e34:   39 c3                   cmpl    %eax,%ebx
  8048e36:   7c f8                   jl      8048e30 <phase_6+0x98>
  8048e38:   8b 55 c4                movl    -0x3c(%ebp),%edx
  8048e3b:   89 34 ba                movl    %esi,(%edx,%edi,4)
  8048e3e:   47                      incl    %edi
  8048e3f:   83 ff 05                cmpl    $0x5,%edi
  8048e42:   7e cc                   jle     8048e10 <phase_6+0x78>
  8048e44:   8b 75 d0                movl    -0x30(%ebp),%esi
  8048e47:   89 75 cc                movl    %esi,-0x34(%ebp)
  8048e4a:   bf 01 00 00 00          movl    $0x1,%edi
  8048e4f:   8d 55 d0                leal    -0x30(%ebp),%edx
  8048e52:   8b 04 ba                movl    (%edx,%edi,4),%eax
  8048e55:   89 46 08                movl    %eax,0x8(%esi)
  8048e58:   89 c6                   movl    %eax,%esi
  8048e5a:   47                      incl    %edi
  8048e5b:   83 ff 05                cmpl    $0x5,%edi
  8048e5e:   7e f2                   jle     8048e52 <phase_6+0xba>
  8048e60:   c7 46 08 00 00 00 00    movl    $0x0,0x8(%esi)
  8048e67:   8b 75 cc                movl    -0x34(%ebp),%esi
  8048e6a:   31 ff                   xorl    %edi,%edi
  8048e70:   8b 56 08                movl    0x8(%esi),%edx
  8048e73:   8b 06                   movl    (%esi),%eax
  8048e75:   3b 02                   cmpl    (%edx),%eax
  8048e77:   7d 05                   jge     8048e7e <phase_6+0xe6>
  8048e79:   e8 7e 06 00 00          calll   80494fc <explode_bomb>
  8048e7e:   8b 76 08                movl    0x8(%esi),%esi
  8048e81:   47                      incl    %edi
  8048e82:   83 ff 04                cmpl    $0x4,%edi
  8048e85:   7e e9                   jle     8048e70 <phase_6+0xd8>
  8048e87:   8d 65 a8                leal    -0x58(%ebp),%esp
  8048e8a:   5b                      popl    %ebx
  8048e8b:   5e                      popl    %esi
  8048e8c:   5f                      popl    %edi
  8048e8d:   89 ec                   movl    %ebp,%esp
  8048e8f:   5d                      popl    %ebp
  8048e90:   c3                      retl`,
  },
];
