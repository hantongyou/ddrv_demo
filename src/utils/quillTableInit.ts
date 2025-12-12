import Quill from 'quill'

// 初始化表格模块
let initialized = false

export const initQuillTable = async () => {
  if (initialized || Quill.imports['modules/table']) {
    return true
  }

  try {
    // 动态导入 quill-table
    const QuillTableModule = await import('quill-table')
    const QuillTable = QuillTableModule.default || QuillTableModule

    if (QuillTable && QuillTable.TableCell && QuillTable.TableRow && QuillTable.Table && QuillTable.Contain && QuillTable.TableModule) {
      Quill.register(QuillTable.TableCell)
      Quill.register(QuillTable.TableRow)
      Quill.register(QuillTable.Table)
      Quill.register(QuillTable.Contain)
      Quill.register('modules/table', QuillTable.TableModule)
      initialized = true
      console.log('Quill 表格模块注册成功')
      return true
    } else {
      console.error('QuillTable 模块结构不正确:', QuillTable)
      return false
    }
  } catch (error) {
    console.error('初始化 Quill 表格模块失败:', error)
    return false
  }
}

// 立即尝试初始化
initQuillTable()

