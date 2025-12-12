#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
Markdown 转 Word 文档转换工具
支持保留标题、表格、列表、粗体、斜体等格式
"""

import re
from docx import Document
from docx.shared import Pt, RGBColor, Inches
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn
from docx.oxml import OxmlElement
import sys
import os


class MarkdownToWordConverter:
    def __init__(self):
        self.doc = Document()
        self._setup_styles()
        
    def _setup_styles(self):
        """设置文档样式"""
        # 设置中文字体
        styles = self.doc.styles
        style = styles['Normal']
        font = style.font
        font.name = '宋体'
        font.size = Pt(12)
        font._element.rPr.rFonts.set(qn('w:eastAsia'), '宋体')
        
        # 设置段落格式
        paragraph_format = style.paragraph_format
        paragraph_format.line_spacing = 1.5
        paragraph_format.space_after = Pt(6)
        
    def _add_heading(self, text, level):
        """添加标题"""
        # 清理标题文本（移除 # 和空格）
        clean_text = text.strip()
        clean_text = re.sub(r'^#+\s*', '', clean_text)
        
        heading = self.doc.add_heading(clean_text, level=min(level, 9))
        heading_format = heading.paragraph_format
        heading_format.space_before = Pt(12)
        heading_format.space_after = Pt(6)
        
        # 设置标题字体
        for run in heading.runs:
            run.font.name = '黑体'
            run.font.size = Pt(16 - level)
            run.font.bold = True
            run._element.rPr.rFonts.set(qn('w:eastAsia'), '黑体')
    
    def _process_inline_formatting(self, paragraph, text):
        """处理行内格式（粗体、斜体）"""
        # 匹配粗体 **text** 或 __text__
        text = re.sub(r'\*\*([^*]+)\*\*', r'<bold>\1</bold>', text)
        text = re.sub(r'__([^_]+)__', r'<bold>\1</bold>', text)
        
        # 匹配斜体 *text* 或 _text_
        text = re.sub(r'(?<!\*)\*([^*]+)\*(?!\*)', r'<italic>\1</italic>', text)
        text = re.sub(r'(?<!_)_([^_]+)_(?!_)', r'<italic>\1</italic>', text)
        
        # 解析并添加文本
        parts = re.split(r'(<bold>.*?</bold>|<italic>.*?</italic>)', text)
        
        for part in parts:
            if not part:
                continue
                
            if part.startswith('<bold>'):
                content = part.replace('<bold>', '').replace('</bold>', '')
                run = paragraph.add_run(content)
                run.bold = True
            elif part.startswith('<italic>'):
                content = part.replace('<italic>', '').replace('</italic>', '')
                run = paragraph.add_run(content)
                run.italic = True
            else:
                paragraph.add_run(part)
    
    def _parse_table(self, lines):
        """解析表格"""
        if not lines or not lines[0].strip().startswith('|'):
            return 0
        
        table_lines = []
        i = 0
        
        # 收集表格行
        while i < len(lines) and lines[i].strip().startswith('|'):
            table_lines.append(lines[i].rstrip('\n'))
            i += 1
        
        if len(table_lines) < 2:  # 至少需要表头和分隔行
            return 0
        
        # 解析表头 - 更健壮的解析方式
        header_line = table_lines[0].strip()
        # 分割并清理
        header_parts = header_line.split('|')
        # 移除首尾空元素，并清理每个单元格
        headers = []
        for part in header_parts:
            cleaned = part.strip()
            if cleaned:  # 只添加非空单元格
                headers.append(cleaned)
        
        if not headers:
            return 0
        
        num_cols = len(headers)
        
        # 跳过分隔行（包含 --- 的行）
        data_start = 1
        if len(table_lines) > 1 and ('---' in table_lines[1] or '|' in table_lines[1] and all(c in '-|: ' for c in table_lines[1])):
            data_start = 2
        
        # 计算实际数据行数
        num_data_rows = len(table_lines) - data_start
        if num_data_rows <= 0:
            return 0
        
        # 创建表格（包含表头行）
        table = self.doc.add_table(rows=num_data_rows + 1, cols=num_cols)
        table.style = 'Light Grid Accent 1'
        
        # 添加表头
        header_row = table.rows[0]
        for idx, header in enumerate(headers):
            if idx < num_cols:
                cell = header_row.cells[idx]
                # 清空单元格
                cell.paragraphs[0].clear()
                paragraph = cell.paragraphs[0]
                
                # 处理表头文本（移除 markdown 粗体标记，因为表头本身就要加粗）
                header_text = re.sub(r'\*\*([^*]+)\*\*', r'\1', header)
                header_text = re.sub(r'__([^_]+)__', r'\1', header_text)
                
                # 添加表头文本并设置格式
                run = paragraph.add_run(header_text)
                run.bold = True
                run.font.name = '黑体'
                run.font.size = Pt(12)
                run._element.rPr.rFonts.set(qn('w:eastAsia'), '黑体')
        
        # 添加数据行
        row_idx = 0
        for line in table_lines[data_start:]:
            if row_idx >= num_data_rows:
                break
                
            line = line.strip()
            # 解析数据行
            cell_parts = line.split('|')
            cells = []
            for part in cell_parts:
                cleaned = part.strip()
                if cleaned:  # 只添加非空单元格
                    cells.append(cleaned)
            
            # 如果列数匹配，添加数据
            if len(cells) == num_cols:
                data_row = table.rows[row_idx + 1]
                for col_idx, cell_text in enumerate(cells):
                    if col_idx < num_cols:
                        cell = data_row.cells[col_idx]
                        # 处理单元格内的格式
                        self._process_cell_formatting(cell, cell_text)
            elif len(cells) > 0:  # 如果列数不匹配但有数据，尝试填充
                data_row = table.rows[row_idx + 1]
                for col_idx in range(min(len(cells), num_cols)):
                    cell = data_row.cells[col_idx]
                    self._process_cell_formatting(cell, cells[col_idx])
            row_idx += 1
        
        # 调整表格列宽 - 根据列数自动调整
        total_width = Inches(6.5)  # 总宽度
        col_width = total_width / num_cols
        for column in table.columns:
            for cell in column.cells:
                cell.width = col_width
        
        return len(table_lines)
    
    def _process_cell_formatting(self, cell, text):
        """处理单元格内的格式"""
        # 清空默认文本
        if len(cell.paragraphs) > 0:
            cell.paragraphs[0].clear()
        else:
            cell.add_paragraph()
        
        paragraph = cell.paragraphs[0]
        
        # 处理粗体 **text** 或 __text__
        # 先标记粗体部分
        text = re.sub(r'\*\*([^*]+)\*\*', r'<bold>\1</bold>', text)
        text = re.sub(r'__([^_]+)__', r'<bold>\1</bold>', text)
        
        # 分割文本
        parts = re.split(r'(<bold>.*?</bold>)', text)
        
        for part in parts:
            if not part:
                continue
            if part.startswith('<bold>'):
                content = part.replace('<bold>', '').replace('</bold>', '')
                run = paragraph.add_run(content)
                run.bold = True
                run.font.name = '宋体'
                run._element.rPr.rFonts.set(qn('w:eastAsia'), '宋体')
            else:
                run = paragraph.add_run(part)
                run.font.name = '宋体'
                run._element.rPr.rFonts.set(qn('w:eastAsia'), '宋体')
    
    def _parse_list_item(self, line):
        """解析列表项"""
        line = line.strip()
        
        # 无序列表
        if line.startswith('- ') or line.startswith('* '):
            content = line[2:].strip()
            return ('unordered', content)
        # 有序列表
        elif re.match(r'^\d+\.\s+', line):
            match = re.match(r'^(\d+)\.\s+(.+)$', line)
            if match:
                content = match.group(2)
                return ('ordered', content)
        
        return None
    
    def convert(self, markdown_file, output_file=None):
        """转换 markdown 文件为 Word 文档"""
        if not os.path.exists(markdown_file):
            raise FileNotFoundError(f"找不到文件: {markdown_file}")
        
        with open(markdown_file, 'r', encoding='utf-8') as f:
            lines = f.readlines()
        
        i = 0
        in_list = False
        list_type = None
        
        while i < len(lines):
            line = lines[i].rstrip('\n')
            original_line = line
            
            # 跳过空行
            if not line.strip():
                if not in_list:
                    i += 1
                    continue
                else:
                    # 列表结束
                    in_list = False
                    list_type = None
                    i += 1
                    continue
            
            # 检查标题
            if line.strip().startswith('#'):
                if in_list:
                    in_list = False
                    list_type = None
                
                level = len(line) - len(line.lstrip('#'))
                heading_text = line.strip()
                self._add_heading(heading_text, level)
                i += 1
                continue
            
            # 检查表格标题
            if line.strip().startswith('*') and line.strip().endswith('*') and '表：' in line:
                # 检查下一行是否是表格（跳过空行）
                next_idx = i + 1
                while next_idx < len(lines) and not lines[next_idx].strip():
                    next_idx += 1
                next_is_table = next_idx < len(lines) and lines[next_idx].strip().startswith('|')
                
                if next_is_table:
                    # 如果下一行是表格，先添加标题，然后跳过这一行，让表格处理逻辑处理下一行
                    table_caption = line.strip().strip('*')
                    paragraph = self.doc.add_paragraph()
                    paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
                    run = paragraph.add_run(table_caption)
                    run.italic = True
                    run.font.size = Pt(10.5)
                    i += 1  # 跳过标题行
                    # 继续循环，下一轮会处理表格
                    continue
                else:
                    # 独立表格标题，直接输出
                    paragraph = self.doc.add_paragraph()
                    paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
                    run = paragraph.add_run(line.strip().strip('*'))
                    run.italic = True
                    run.font.size = Pt(10.5)
                    i += 1
                    continue
            
            # 检查表格
            if line.strip().startswith('|'):
                if in_list:
                    in_list = False
                    list_type = None
                
                table_lines = []
                j = i
                while j < len(lines) and lines[j].strip().startswith('|'):
                    table_lines.append(lines[j])
                    j += 1
                
                if len(table_lines) >= 2:
                    consumed = self._parse_table(table_lines)
                    i += consumed
                    continue
            
            # 检查列表
            list_info = self._parse_list_item(line)
            if list_info:
                item_type, content = list_info
                
                if not in_list or list_type != item_type:
                    in_list = True
                    list_type = item_type
                
                paragraph = self.doc.add_paragraph(style='List Bullet' if item_type == 'unordered' else 'List Number')
                self._process_inline_formatting(paragraph, content)
                i += 1
                continue
            
            # 检查分隔线
            if line.strip() == '-------' or line.strip().startswith('---'):
                if in_list:
                    in_list = False
                    list_type = None
                i += 1
                continue
            
            # 普通段落
            if in_list:
                in_list = False
                list_type = None
            
            
            # 普通段落
            paragraph = self.doc.add_paragraph()
            self._process_inline_formatting(paragraph, line)
            i += 1
        
        # 保存文档
        if output_file is None:
            base_name = os.path.splitext(markdown_file)[0]
            output_file = f"{base_name}.docx"
        
        self.doc.save(output_file)
        print(f"✓ 转换完成: {output_file}")
        return output_file


def main():
    if len(sys.argv) < 2:
        print("用法: python markdown_to_word.py <markdown文件> [输出文件]")
        print("示例: python markdown_to_word.py report.md report.docx")
        sys.exit(1)
    
    markdown_file = sys.argv[1]
    output_file = sys.argv[2] if len(sys.argv) > 2 else None
    
    try:
        converter = MarkdownToWordConverter()
        converter.convert(markdown_file, output_file)
    except Exception as e:
        print(f"✗ 转换失败: {e}")
        sys.exit(1)


if __name__ == '__main__':
    main()

