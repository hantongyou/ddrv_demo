@echo off
chcp 65001 >nul
echo ========================================
echo Markdown 转 Word 文档转换工具
echo ========================================
echo.

set MARKDOWN_FILE=万达集团授信尽职调查报告.md
set OUTPUT_FILE=万达集团授信尽职调查报告.docx

if exist "%MARKDOWN_FILE%" (
    echo 正在转换: %MARKDOWN_FILE%
    echo.
    python markdown_to_word.py "%MARKDOWN_FILE%" "%OUTPUT_FILE%"
    echo.
    if exist "%OUTPUT_FILE%" (
        echo ✓ 转换成功！
        echo 输出文件: %OUTPUT_FILE%
    ) else (
        echo ✗ 转换失败，请检查错误信息
    )
) else (
    echo ✗ 错误: 找不到文件 %MARKDOWN_FILE%
    echo.
    echo 使用方法:
    echo   convert_markdown_to_word.bat
    echo   或
    echo   python markdown_to_word.py ^<markdown文件^> [输出文件]
)

echo.
pause

