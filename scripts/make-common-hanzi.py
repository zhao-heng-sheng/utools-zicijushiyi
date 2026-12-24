import json, pathlib
chars=[]
for hi in range(0xB0,0xF8):
    for lo in range(0xA1,0xFF):
        try:
            c=bytes([hi,lo]).decode('gb2312')
            if len(c)==1 and '\u4e00' <= c <= '\u9fff': chars.append(c)
        except UnicodeDecodeError:
            pass
assert len(chars)==6763, len(chars)
text=''.join(chars)
p=pathlib.Path(__file__).resolve().parent.parent/'plugin'/'core'/'common-hanzi.js'
p.write_text('// 通用汉字基线（GB2312 一级与二级汉字，6763 字）；仅作「生僻字」提示的轻量基线，不标常见字。\n' + 'const COMMON_HANZI = '+json.dumps(text,ensure_ascii=False)+';\n' + 'module.exports = { COMMON_HANZI, COMMON_SET: new Set(Array.from(COMMON_HANZI)) };\n',encoding='utf-8',newline='\n')
print('已生成', len(chars), '个常用及次常用汉字')