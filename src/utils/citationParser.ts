/**
 * 角标标注解析工具
 * 用于解析文档中的角标标记（如[^1]）并提取引用信息
 */

export interface Citation {
  id: string
  number: number
  content: string
  position: { start: number; end: number }
}

/**
 * 从文档内容中提取所有角标引用
 * 格式：[^1]: 引用内容
 */
export function parseCitations(content: string): Citation[] {
  const citations: Citation[] = []
  // 匹配 [^数字]: 引用内容 格式
  const citationRegex = /\[\^(\d+)\]:\s*(.+?)(?=\n\[\^|\n##|$)/gs
  let match
  
  while ((match = citationRegex.exec(content)) !== null) {
    const number = parseInt(match[1], 10)
    const content = match[2].trim()
    citations.push({
      id: `citation-${number}`,
      number,
      content,
      position: {
        start: match.index,
        end: match.index + match[0].length
      }
    })
  }
  if (citations.length > 0) {
    return citations
  }

  const htmlCitationRegex = /<li[^>]*>\s*\[(\d+)\]\s*([\s\S]*?)<\/li>/gi
  while ((match = htmlCitationRegex.exec(content)) !== null) {
    const number = parseInt(match[1], 10)
    const rawContent = match[2]
    const cleaned = rawContent
      .replace(/<[^>]+>/g, '')
      .replace(/\s+/g, ' ')
      .trim()
    citations.push({
      id: `citation-${number}`,
      number,
      content: cleaned,
      position: {
        start: match.index,
        end: match.index + match[0].length,
      },
    })
  }
  return citations
}

/**
 * 从文档内容中提取所有角标标记
 * 格式：[^1]
 */
export function parseCitationMarks(content: string): Array<{ number: number; position: number }> {
  const marks: Array<{ number: number; position: number }> = []
  // 匹配 [^数字] 格式
  const markRegex = /\[\^(\d+)\]/g
  let match
  
  while ((match = markRegex.exec(content)) !== null) {
    const number = parseInt(match[1], 10)
    marks.push({
      number,
      position: match.index
    })
  }
  
  return marks
}

/**
 * 将角标标记转换为HTML格式，支持悬停显示
 */
export function convertCitationsToHTML(
  content: string,
  citations: Citation[]
): string {
  let html = content
  
  // 创建引用映射
  const citationMap = new Map<number, Citation>()
  citations.forEach(citation => {
    citationMap.set(citation.number, citation)
  })
  
  // 替换角标标记为HTML格式
  html = html.replace(/\[\^(\d+)\]/g, (match, numberStr) => {
    const number = parseInt(numberStr, 10)
    const citation = citationMap.get(number)
    
    if (citation) {
      // 转义HTML特殊字符
      const escapedContent = citation.content
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
      
      return `<sup class="citation-mark" data-citation="${number}" title="${escapedContent}">[${number}]</sup>`
    }
    
    return match
  })
  
  // 移除引用定义部分（已在文档末尾显示）
  citations.forEach(citation => {
    const citationRegex = new RegExp(
      `\\[\\^${citation.number}\\]:\\s*[^\\n]+(?:\\n(?!\\[\\^|##|$)[^\\n]+)*`,
      'g'
    )
    html = html.replace(citationRegex, '')
  })
  
  return html
}

/**
 * 模拟生成引用信息（用于演示）
 */
export function generateMockCitation(number: number, context: string): string {
  const sources = [
    '国家企业信用信息公示系统',
    '艾瑞咨询行业报告',
    '易观分析数据',
    '36氪研究院',
    '企查查企业信息',
    '天眼查工商数据',
    'Wind资讯',
    '同花顺财务数据',
    '东方财富研究报告',
    '公开财务报告'
  ]
  
  const source = sources[number % sources.length]
  const date = new Date().toLocaleDateString('zh-CN')
  
  return `${source}，《${context}》，${date}`
}

