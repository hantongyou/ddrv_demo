export type GbIndustryItem = {
  code: string
  name: string
  parent?: string
  path: string
}

export type GbIndustryNode = GbIndustryItem & {
  children?: GbIndustryNode[]
}

export const GB_INDUSTRY_OPTIONS: GbIndustryItem[] = [
  { code: 'A', name: '农、林、牧、渔业', path: 'A 农、林、牧、渔业' },
  { code: 'A01', name: '农业', parent: 'A', path: 'A 农、林、牧、渔业 / A01 农业' },
  { code: 'A011', name: '谷物种植', parent: 'A01', path: 'A 农、林、牧、渔业 / A01 农业 / A011 谷物种植' },
  { code: 'A03', name: '林业', parent: 'A', path: 'A 农、林、牧、渔业 / A03 林业' },
  { code: 'A04', name: '畜牧业', parent: 'A', path: 'A 农、林、牧、渔业 / A04 畜牧业' },
  { code: 'A05', name: '渔业', parent: 'A', path: 'A 农、林、牧、渔业 / A05 渔业' },

  { code: 'B', name: '采矿业', path: 'B 采矿业' },
  { code: 'B06', name: '煤炭开采和洗选业', parent: 'B', path: 'B 采矿业 / B06 煤炭开采和洗选业' },
  { code: 'B07', name: '石油和天然气开采业', parent: 'B', path: 'B 采矿业 / B07 石油和天然气开采业' },
  { code: 'B09', name: '非金属矿采选业', parent: 'B', path: 'B 采矿业 / B09 非金属矿采选业' },

  { code: 'C', name: '制造业', path: 'C 制造业' },
  { code: 'C13', name: '农副食品加工业', parent: 'C', path: 'C 制造业 / C13 农副食品加工业' },
  { code: 'C17', name: '纺织业', parent: 'C', path: 'C 制造业 / C17 纺织业' },
  { code: 'C19', name: '皮革、毛皮、羽毛及其制品业', parent: 'C', path: 'C 制造业 / C19 皮革、毛皮、羽毛及其制品业' },
  { code: 'C23', name: '化学纤维制造业', parent: 'C', path: 'C 制造业 / C23 化学纤维制造业' },
  { code: 'C26', name: '化学原料和化学制品制造业', parent: 'C', path: 'C 制造业 / C26 化学原料和化学制品制造业' },
  { code: 'C28', name: '橡胶和塑料制品业', parent: 'C', path: 'C 制造业 / C28 橡胶和塑料制品业' },
  { code: 'C30', name: '通用设备制造业', parent: 'C', path: 'C 制造业 / C30 通用设备制造业' },
  { code: 'C31', name: '专用设备制造业', parent: 'C', path: 'C 制造业 / C31 专用设备制造业' },
  { code: 'C32', name: '汽车制造业', parent: 'C', path: 'C 制造业 / C32 汽车制造业' },
  { code: 'C34', name: '电气机械和器材制造业', parent: 'C', path: 'C 制造业 / C34 电气机械和器材制造业' },
  { code: 'C35', name: '计算机、通信和其他电子设备制造业', parent: 'C', path: 'C 制造业 / C35 计算机、通信和其他电子设备制造业' },
  { code: 'C37', name: '铁路、船舶、航空航天和其他运输设备制造业', parent: 'C', path: 'C 制造业 / C37 运输设备制造业' },
  // 制造业小类（示例，覆盖常见行业，保持层级体验）
  { code: 'C301', name: '锅炉及原动设备制造', parent: 'C30', path: 'C 制造业 / C30 通用设备制造业 / C301 锅炉及原动设备制造' },
  { code: 'C302', name: '金属加工机械制造', parent: 'C30', path: 'C 制造业 / C30 通用设备制造业 / C302 金属加工机械制造' },
  { code: 'C303', name: '物料搬运设备制造', parent: 'C30', path: 'C 制造业 / C30 通用设备制造业 / C303 物料搬运设备制造' },
  { code: 'C311', name: '采矿、冶金、建筑专用设备制造', parent: 'C31', path: 'C 制造业 / C31 专用设备制造业 / C311 采矿、冶金、建筑专用设备制造' },
  { code: 'C312', name: '化工、木材、非金属加工专用设备制造', parent: 'C31', path: 'C 制造业 / C31 专用设备制造业 / C312 化工、木材、非金属加工专用设备制造' },
  { code: 'C314', name: '电子和电工机械专用设备制造', parent: 'C31', path: 'C 制造业 / C31 专用设备制造业 / C314 电子和电工机械专用设备制造' },
  { code: 'C321', name: '汽车整车制造', parent: 'C32', path: 'C 制造业 / C32 汽车制造业 / C321 汽车整车制造' },
  { code: 'C322', name: '汽车车身、挂车制造', parent: 'C32', path: 'C 制造业 / C32 汽车制造业 / C322 汽车车身、挂车制造' },
  { code: 'C323', name: '汽车零部件及配件制造', parent: 'C32', path: 'C 制造业 / C32 汽车制造业 / C323 汽车零部件及配件制造' },
  { code: 'C341', name: '电机制造', parent: 'C34', path: 'C 制造业 / C34 电气机械和器材制造业 / C341 电机制造' },
  { code: 'C343', name: '输配电及控制设备制造', parent: 'C34', path: 'C 制造业 / C34 电气机械和器材制造业 / C343 输配电及控制设备制造' },
  { code: 'C349', name: '电线、电缆、光缆及电工器材制造', parent: 'C34', path: 'C 制造业 / C34 电气机械和器材制造业 / C349 电线、电缆、光缆及电工器材制造' },
  { code: 'C351', name: '计算机制造', parent: 'C35', path: 'C 制造业 / C35 计算机、通信和其他电子设备制造业 / C351 计算机制造' },
  { code: 'C352', name: '通信设备制造', parent: 'C35', path: 'C 制造业 / C35 计算机、通信和其他电子设备制造业 / C352 通信设备制造' },
  { code: 'C354', name: '智能消费设备制造', parent: 'C35', path: 'C 制造业 / C35 计算机、通信和其他电子设备制造业 / C354 智能消费设备制造' },
  { code: 'C371', name: '铁路运输设备制造', parent: 'C37', path: 'C 制造业 / C37 运输设备制造业 / C371 铁路运输设备制造' },
  { code: 'C373', name: '船舶及相关装置制造', parent: 'C37', path: 'C 制造业 / C37 运输设备制造业 / C373 船舶及相关装置制造' },
  { code: 'C374', name: '航空、航天器及设备制造', parent: 'C37', path: 'C 制造业 / C37 运输设备制造业 / C374 航空、航天器及设备制造' },

  { code: 'D', name: '电力、热力、燃气及水生产和供应业', path: 'D 电力、热力、燃气及水生产和供应业' },
  { code: 'D44', name: '电力生产', parent: 'D', path: 'D 电力、热力、燃气及水生产和供应业 / D44 电力生产' },
  { code: 'D45', name: '电力供应', parent: 'D', path: 'D 电力、热力、燃气及水生产和供应业 / D45 电力供应' },
  { code: 'D46', name: '燃气生产和供应业', parent: 'D', path: 'D 电力、热力、燃气及水生产和供应业 / D46 燃气生产和供应业' },
  { code: 'D47', name: '水的生产和供应业', parent: 'D', path: 'D 电力、热力、燃气及水生产和供应业 / D47 水的生产和供应业' },
  { code: 'E', name: '建筑业', path: 'E 建筑业' },
  { code: 'E48', name: '房屋建筑业', parent: 'E', path: 'E 建筑业 / E48 房屋建筑业' },
  { code: 'E49', name: '土木工程建筑业', parent: 'E', path: 'E 建筑业 / E49 土木工程建筑业' },
  { code: 'E50', name: '建筑安装业', parent: 'E', path: 'E 建筑业 / E50 建筑安装业' },
  { code: 'F', name: '批发和零售业', path: 'F 批发和零售业' },
  { code: 'F51', name: '批发业', parent: 'F', path: 'F 批发和零售业 / F51 批发业' },
  { code: 'F52', name: '零售业', parent: 'F', path: 'F 批发和零售业 / F52 零售业' },
  { code: 'G', name: '交通运输、仓储和邮政业', path: 'G 交通运输、仓储和邮政业' },
  { code: 'G53', name: '铁路运输业', parent: 'G', path: 'G 交通运输、仓储和邮政业 / G53 铁路运输业' },
  { code: 'G54', name: '道路运输业', parent: 'G', path: 'G 交通运输、仓储和邮政业 / G54 道路运输业' },
  { code: 'G55', name: '水上运输业', parent: 'G', path: 'G 交通运输、仓储和邮政业 / G55 水上运输业' },
  { code: 'G56', name: '航空运输业', parent: 'G', path: 'G 交通运输、仓储和邮政业 / G56 航空运输业' },
  { code: 'G58', name: '仓储业', parent: 'G', path: 'G 交通运输、仓储和邮政业 / G58 仓储业' },
  { code: 'G59', name: '邮政业', parent: 'G', path: 'G 交通运输、仓储和邮政业 / G59 邮政业' },
  { code: 'H', name: '住宿和餐饮业', path: 'H 住宿和餐饮业' },
  { code: 'H61', name: '住宿业', parent: 'H', path: 'H 住宿和餐饮业 / H61 住宿业' },
  { code: 'H62', name: '餐饮业', parent: 'H', path: 'H 住宿和餐饮业 / H62 餐饮业' },
  { code: 'I', name: '信息传输、软件和信息技术服务业', path: 'I 信息传输、软件和信息技术服务业' },
  { code: 'I63', name: '电信、广播电视和卫星传输服务', parent: 'I', path: 'I 信息传输、软件和信息技术服务业 / I63 电信、广播电视和卫星传输服务' },
  { code: 'I64', name: '互联网和相关服务', parent: 'I', path: 'I 信息传输、软件和信息技术服务业 / I64 互联网和相关服务' },
  { code: 'I65', name: '软件和信息技术服务业', parent: 'I', path: 'I 信息传输、软件和信息技术服务业 / I65 软件和信息技术服务业' },
  { code: 'J', name: '金融业', path: 'J 金融业' },
  { code: 'J66', name: '货币金融服务', parent: 'J', path: 'J 金融业 / J66 货币金融服务' },
  { code: 'J67', name: '资本市场服务', parent: 'J', path: 'J 金融业 / J67 资本市场服务' },
  { code: 'J68', name: '保险业', parent: 'J', path: 'J 金融业 / J68 保险业' },
  { code: 'J69', name: '其他金融业', parent: 'J', path: 'J 金融业 / J69 其他金融业' },
  { code: 'K', name: '房地产业', path: 'K 房地产业' },
  { code: 'K70', name: '房地产业', parent: 'K', path: 'K 房地产业 / K70 房地产业' },
  { code: 'L', name: '租赁和商务服务业', path: 'L 租赁和商务服务业' },
  { code: 'L71', name: '租赁业', parent: 'L', path: 'L 租赁和商务服务业 / L71 租赁业' },
  { code: 'L72', name: '商务服务业', parent: 'L', path: 'L 租赁和商务服务业 / L72 商务服务业' },
  { code: 'M', name: '科学研究和技术服务业', path: 'M 科学研究和技术服务业' },
  { code: 'M73', name: '研究和试验发展', parent: 'M', path: 'M 科学研究和技术服务业 / M73 研究和试验发展' },
  { code: 'M74', name: '专业技术服务业', parent: 'M', path: 'M 科学研究和技术服务业 / M74 专业技术服务业' },
  { code: 'M75', name: '科技推广和应用服务业', parent: 'M', path: 'M 科学研究和技术服务业 / M75 科技推广和应用服务业' },
  { code: 'N', name: '水利、环境和公共设施管理业', path: 'N 水利、环境和公共设施管理业' },
  { code: 'N76', name: '水利管理业', parent: 'N', path: 'N 水利、环境和公共设施管理业 / N76 水利管理业' },
  { code: 'N77', name: '生态保护和环境治理业', parent: 'N', path: 'N 水利、环境和公共设施管理业 / N77 生态保护和环境治理业' },
  { code: 'N78', name: '公共设施管理业', parent: 'N', path: 'N 水利、环境和公共设施管理业 / N78 公共设施管理业' },
  { code: 'O', name: '居民服务、修理和其他服务业', path: 'O 居民服务、修理和其他服务业' },
  { code: 'O79', name: '居民服务业', parent: 'O', path: 'O 居民服务、修理和其他服务业 / O79 居民服务业' },
  { code: 'O80', name: '机动车、电子产品和日用产品修理业', parent: 'O', path: 'O 居民服务、修理和其他服务业 / O80 机动车、电子产品和日用产品修理业' },
  { code: 'O81', name: '其他服务业', parent: 'O', path: 'O 居民服务、修理和其他服务业 / O81 其他服务业' },
  { code: 'P', name: '教育', path: 'P 教育' },
  { code: 'P82', name: '教育', parent: 'P', path: 'P 教育 / P82 教育' },
  { code: 'Q', name: '卫生和社会工作', path: 'Q 卫生和社会工作' },
  { code: 'Q83', name: '卫生', parent: 'Q', path: 'Q 卫生和社会工作 / Q83 卫生' },
  { code: 'Q84', name: '社会工作', parent: 'Q', path: 'Q 卫生和社会工作 / Q84 社会工作' },
  { code: 'R', name: '文化、体育和娱乐业', path: 'R 文化、体育和娱乐业' },
  { code: 'R85', name: '新闻和出版业', parent: 'R', path: 'R 文化、体育和娱乐业 / R85 新闻和出版业' },
  { code: 'R86', name: '广播、电视、电影和录音制作业', parent: 'R', path: 'R 文化、体育和娱乐业 / R86 广播、电视、电影和录音制作业' },
  { code: 'R87', name: '文化艺术业', parent: 'R', path: 'R 文化、体育和娱乐业 / R87 文化艺术业' },
  { code: 'R88', name: '体育', parent: 'R', path: 'R 文化、体育和娱乐业 / R88 体育' },
  { code: 'R89', name: '娱乐业', parent: 'R', path: 'R 文化、体育和娱乐业 / R89 娱乐业' },
  { code: 'S', name: '公共管理、社会保障和社会组织', path: 'S 公共管理、社会保障和社会组织' },
  { code: 'S90', name: '中国共产党机关', parent: 'S', path: 'S 公共管理、社会保障和社会组织 / S90 中国共产党机关' },
  { code: 'S91', name: '国家机构', parent: 'S', path: 'S 公共管理、社会保障和社会组织 / S91 国家机构' },
  { code: 'S93', name: '社会保障', parent: 'S', path: 'S 公共管理、社会保障和社会组织 / S93 社会保障' },
  { code: 'T', name: '国际组织', path: 'T 国际组织' },
]

export const searchGbIndustries = (keyword: string, limit = 12): GbIndustryItem[] => {
  const term = keyword.trim().toLowerCase()
  if (!term) {
    return GB_INDUSTRY_OPTIONS.slice(0, limit)
  }
  return GB_INDUSTRY_OPTIONS.filter((item) => item.path.toLowerCase().includes(term)).slice(0, limit)
}

export const buildGbIndustryTree = (): GbIndustryNode[] => {
  const map = new Map<string, GbIndustryNode>()
  GB_INDUSTRY_OPTIONS.forEach((item) => {
    map.set(item.code, { ...item, children: [] })
  })

  const roots: GbIndustryNode[] = []
  map.forEach((node) => {
    if (node.parent && map.has(node.parent)) {
      map.get(node.parent)!.children!.push(node)
    } else {
      roots.push(node)
    }
  })

  // 只需要前三层展示，按 code 排序提升浏览体验
  const sortTree = (nodes: GbIndustryNode[]) => {
    nodes.sort((a, b) => a.code.localeCompare(b.code))
    nodes.forEach((n) => n.children && sortTree(n.children))
  }
  sortTree(roots)
  return roots
}

